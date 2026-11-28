/**
 * Growth totals of conversations from before dsh-planet was installed (2026-11-28).
 *
 * DSH folds a session projection over a session only once that session is loaded after the projection
 * was registered (dsh-session-projection: "cells build lazily"), and the session list serves a cold
 * row from the projection cache only. A conversation nobody opened since the plugin came keeps no
 * `dshPlanet` value, and its island never grew from it: a project older than the plugin stayed a camp.
 *
 * The host folds the same projection (lib/host-projection.js) over the persisted log of such a session
 * through DSH's read handle (read-only: the session is not migrated or activated, as in
 * lib/host-wallet-usage.js) and keeps its totals per log revision in history-totals-cache.json.
 * Only counts leave this module: no prompts, replies, file paths or tool arguments.
 *
 *   POST /api/dsh-planet/history-totals  { ids: [sessionId, …] }  (at most MAX_IDS)
 *     → { totals: { [id]: { turns, tools: { [family]: n }, files, outTokens } }, pending: n }
 *
 * Unknown ids are left out. A session not folded yet is folded in the background, one at a time
 * (`pending` counts them: ask again later); one whose log changed since keeps its old totals meanwhile.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { def as projectionDef } from "./host-projection.js";
import { atomicWriteJson } from "./host-summary-store.js";

export const MAX_IDS = 600;
const LIST_TTL_MS = 60_000;
/** a changed log (an old-format log's revision changes whenever any live session writes) is folded again at most this often */
const REFOLD_MS = 60 * 60 * 1000;
const CACHE_VERSION = 1;

const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
/** the counts the planet grows by, nothing else */
export function pickTotals(t) {
  const tools = {};
  for (const [k, v] of Object.entries(t?.tools ?? {})) if (count(v) > 0) tools[k] = count(v);
  return { turns: count(t?.turns), tools, files: count(t?.files), outTokens: count(t?.outTokens) };
}
const validTotals = (t) => t && typeof t === "object" && ["turns", "files", "outTokens"].every((k) => Number.isSafeInteger(t[k]) && t[k] >= 0) && t.tools && typeof t.tools === "object";

/** Fold the dshPlanet projection over one persisted session log (read handle, never activated). */
export async function foldPersisted(persistence, id) {
  const handle = await persistence.open(id, "read");
  try {
    // (a fork's inherited events are its parent's: counted on the parent's island, not twice)
    const inherited = handle.inheritedEventCount ?? 0;
    const { events } = await handle.read(inherited);
    let state = projectionDef.init();
    for (const event of events) state = projectionDef.apply(state, event);
    return pickTotals(state.totals);
  } finally { await handle.close(); }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});

/**
 * @param {any} ctx  a context with sessionPersistence, sessions and sessionProjections
 * @param {string} storeDir
 */
export function createHistoryTotals(ctx, storeDir, { warn = () => {}, fold = foldPersisted, now = Date.now } = {}) {
  const file = join(storeDir, "history-totals-cache.json");
  /** id → { id, revision, at, totals } */
  const rows = new Map();
  let loaded = false, dirty = false, revisions = new Map(), listedAt = -Infinity, listing = null;
  const queue = [], queued = new Set(), failed = new Set();
  let draining = null;

  async function load() {
    if (loaded) return;
    loaded = true;
    try {
      const saved = JSON.parse(await readFile(file, "utf8"));
      if (saved?.version === CACHE_VERSION && saved.stateVersion === projectionDef.stateVersion && Array.isArray(saved.rows)) {
        for (const r of saved.rows) if (typeof r?.id === "string" && validTotals(r.totals)) rows.set(r.id, { id: r.id, revision: typeof r.revision === "string" ? r.revision : null, at: Number(r.at) || 0, totals: r.totals });
      }
    } catch { /* no cache yet, or a damaged one: folded again from DSH */ }
  }
  async function save() {
    if (!dirty) return;
    dirty = false;
    try { await atomicWriteJson(file, { version: CACHE_VERSION, stateVersion: projectionDef.stateVersion, rows: [...rows.values()] }); }
    catch (e) { dirty = true; warn(`[dsh-planet] history totals: cache not saved: ${String(e)}`); }
  }
  async function listRevisions() {
    if (now() - listedAt < LIST_TTL_MS) return revisions;
    listing ??= (async () => {
      try {
        const stored = await ctx.sessionPersistence.list();
        revisions = new Map(stored.map(({ header, revision }) => [header?.id, typeof revision === "string" ? revision : null]).filter(([id]) => typeof id === "string"));
        listedAt = now();
      } finally { listing = null; }
    })();
    await listing;
    return revisions;
  }
  function drain() {
    draining ??= (async () => {
      let since = 0;
      while (queue.length) {
        const id = queue.shift();
        queued.delete(id);
        if (ctx.sessions?.get?.(id)) continue; // loaded meanwhile: its own projection counts it
        try {
          const totals = await fold(ctx.sessionPersistence, id);
          rows.set(id, { id, revision: revisions.get(id) ?? null, at: now(), totals });
          dirty = true;
        } catch (e) {
          failed.add(id);
          warn(`[dsh-planet] history totals: session ${id.slice(0, 8)} not folded: ${e?.name ?? "error"}`);
        }
        if (++since >= 25) { since = 0; await save(); }
        await new Promise((r) => setImmediate(r));
      }
      await save();
    })().finally(() => { draining = null; });
    return draining;
  }

  async function totalsFor(ids) {
    await load();
    const revs = await listRevisions();
    const totals = {};
    let pending = 0;
    for (const id of ids) {
      const live = ctx.sessions?.get?.(id);
      if (live) {
        const t = ctx.sessionProjections?.stateOf?.(live, projectionDef.key)?.totals;
        if (t) totals[id] = pickTotals(t);
        continue;
      }
      if (!revs.has(id)) continue;
      const row = rows.get(id);
      if (row) totals[id] = row.totals;
      const fresh = row && (row.revision === revs.get(id) || now() - row.at < REFOLD_MS);
      if (fresh || failed.has(id)) continue;
      pending++;
      if (!queued.has(id)) { queued.add(id); queue.push(id); }
    }
    if (queue.length) drain().catch((e) => warn(`[dsh-planet] history totals: ${String(e)}`));
    return { totals, pending };
  }

  const routes = [{
    path: "/api/dsh-planet/history-totals",
    methods: ["POST"],
    requestBody: "buffered",
    async fetch(request) {
      let body;
      try { body = JSON.parse(await request.text()); } catch { return json({ error: "bad json" }, 400); }
      const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((x) => typeof x === "string" && x.length > 0 && x.length < 200))].slice(0, MAX_IDS) : null;
      if (!ids) return json({ error: "ids: an array of session ids" }, 400);
      try { return json(await totalsFor(ids)); }
      catch (e) { warn(`[dsh-planet] history totals: ${String(e)}`); return json({ error: "failed" }, 500); }
    },
  }];
  return { routes, totalsFor, drain: () => draining ?? Promise.resolve() };
}

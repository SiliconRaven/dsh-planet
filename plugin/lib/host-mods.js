/** The dshPlanet v1 Cordis service (with the "planets" feature) and its two client routes. See docs/mod-api.md. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWriteJson } from "./host-summary-store.js";

export const MOD_ICONS = Object.freeze(["flag", "check", "warn", "work", "clock", "bell", "spark", "gear", "book", "radio"]);
const LEVELS = ["info", "good", "warn"];
const LIMIT = 500;
/** Planets other plugins declare: at most this many per source and in all. */
const PLANETS_PER_SOURCE = 8;
const PLANETS_TOTAL = 16;
const COUNTS = Object.freeze({ notify: 0, bubble: 0, badge: 0, islandNote: 0, planet: 0 });
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function clean(value, max) {
  if (typeof value !== "string") return "";
  const plain = value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim();
  let result = "", length = 0;
  for (const char of plain) {
    if (length++ === max) break;
    result += char;
  }
  return result.trimEnd();
}

const toneOf = (value) => LEVELS.includes(value) ? value : "info";
const iconOf = (value) => MOD_ICONS.includes(value) ? value : undefined;
const expires = (at, ttl, fallback, cap) => {
  if (ttl === undefined) return fallback === null ? null : at + fallback;
  return Number.isFinite(ttl) ? at + Math.min(cap, Math.max(1, Math.floor(ttl))) : NaN;
};
const stateKey = (target, from, key) => JSON.stringify([target, from, key]);

/** A cleaned list of short strings (empty and repeated entries dropped, at most `max`); null when not an array. */
function strings(value, max, length) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const out = [];
  for (const item of value) {
    const text = clean(item, length);
    if (text && !out.includes(text)) out.push(text);
    if (out.length === max) break;
  }
  return out;
}

/** Which islands a planet claims: plain data, always in the full shape; null when invalid. */
function claimOf(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const workspaceIds = strings(raw.workspaceIds, 200, 200), pathPrefixes = strings(raw.pathPrefixes, 32, 512);
  if (!workspaceIds || !pathPrefixes || (raw.posix !== undefined && typeof raw.posix !== "boolean")) return null;
  return { workspaceIds, posix: raw.posix === true, pathPrefixes };
}

/** Sources and content belong to this host lifetime. Only user preferences go to disk. */
export function createModHost(storeDir, { now = Date.now, warn } = {}) {
  const file = join(storeDir, "mods.json");
  let settings = new Map();
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (!saved?.enabled || typeof saved.enabled !== "object" || Array.isArray(saved.enabled)) throw new Error("invalid settings");
    settings = new Map(Object.entries(saved.enabled).filter(([name, enabled]) => name && clean(name, 128) === name && typeof enabled === "boolean"));
  } catch (error) {
    if (error.code !== "ENOENT") warn?.("[dsh-planet] could not read mods.json; mod switches are using their defaults");
  }
  const sources = new Map(), badges = new Map(), notes = new Map(), planets = new Map();
  let events = [], cursor = 0, writes = Promise.resolve();

  function sweep(at = now()) {
    events = events.filter((item) => item.expiresAt > at);
    for (const [key, badge] of badges) {
      if (badge.expiresAt !== null && badge.expiresAt <= at) badges.delete(key);
    }
  }

  // A rolling window per producer includes all accepted mutations, including clears.
  // (whileOff: what a plugin declares — badges, island notes, planets — is kept while its switch is off
  // and only hidden (feed): a plugin declares its planet once, at start, and switching it off and on
  // again in 「Mod 管理」 lost the planet until DSH restarted, its islands back on the home planet as
  // snow islands. 2026-11-28. Momentary events are still refused while off.)
  function accept(from, kind, at, { whileOff = false } = {}) {
    let source = sources.get(from);
    if (!source) {
      source = { times: [], lastSeenAt: null, counts: { ...COUNTS } };
      sources.set(from, source);
    }
    source.lastSeenAt = at;
    if (!whileOff && settings.get(from) === false) return false;
    source.times = source.times.filter((t) => t > at - MINUTE);
    if (source.times.length >= 60) return false;
    source.times.push(at);
    source.counts[kind]++;
    return true;
  }

  function addEvent(kind, raw, fields, at) {
    const from = clean(raw?.from, 128);
    if (!from || !fields.text || !Number.isFinite(fields.expiresAt) || !accept(from, kind, at)) return false;
    sweep(at);
    cursor = Math.max(cursor + 1, at * 1000);
    events.push({ seq: cursor, kind, from, at, ...fields });
    if (events.length > LIMIT) events.shift();
    return true;
  }

  // Replacing a key moves it to the back. Capacity is shared across all targets of that kind.
  function editState(kind, id, raw, fields, at) {
    const target = clean(id, 200), from = clean(raw?.from, 128), key = clean(raw?.key, 64);
    if (!target || !from || !key || !accept(from, kind, at, { whileOff: true })) return false;
    sweep(at);
    const isBadge = kind === "badge";
    const table = isBadge ? badges : notes;
    const index = stateKey(target, from, key);
    table.delete(index);
    if (fields) {
      table.set(index, { [isBadge ? "sessionId" : "workspaceId"]: target, from, key, at, ...fields });
      if (table.size > LIMIT) table.delete(table.keys().next().value);
    }
    return true;
  }

  const service = Object.freeze({
    version: "1",
    /** What this host adds to v1. Plugins check this, or typeof dshPlanet.planet === "function". */
    features: Object.freeze(["planets"]),
    notify(raw) {
      const at = now();
      const fields = { text: clean(raw?.text, 240), level: toneOf(raw?.level), expiresAt: at + 60 * MINUTE };
      for (const id of ["sessionId", "workspaceId"]) {
        if (raw?.[id] === undefined) continue;
        fields[id] = clean(raw[id], 200);
        if (!fields[id]) return false;
      }
      return addEvent("notify", raw, fields, at);
    },
    bubble(id, raw) {
      const at = now(), sessionId = clean(id, 200);
      if (!sessionId) return false;
      return addEvent("bubble", raw, {
        sessionId, text: clean(raw?.text, 30), expiresAt: expires(at, raw?.ttlMs, 5000, MINUTE),
      }, at);
    },
    badge(id, raw) {
      const at = now(), expiresAt = expires(at, raw?.ttlMs, null, DAY);
      if (Number.isNaN(expiresAt)) return false;
      const fields = { icon: iconOf(raw?.icon) ?? "flag", text: clean(raw?.text, 8), tone: toneOf(raw?.tone), expiresAt };
      return editState("badge", id, raw, fields, at);
    },
    clearBadge(id, from, key) {
      return editState("badge", id, { from, key }, null, now());
    },
    islandNote(id, raw) {
      const text = clean(raw?.text, 120);
      if (!text) return false;
      return editState("islandNote", id, raw, { text, icon: iconOf(raw?.icon), expiresAt: null }, now());
    },
    clearIslandNote(id, from, key) {
      return editState("islandNote", id, { from, key }, null, now());
    },
    /** Declare or replace a planet and the islands it claims. A replaced planet keeps its place and its `at`. */
    planet(raw) {
      const at = now();
      const from = clean(raw?.from, 128), key = clean(raw?.key, 64), name = clean(raw?.name, 24), claim = claimOf(raw?.claim);
      const order = raw?.order === undefined ? 0 : Number.isFinite(raw.order) ? Math.max(-1000, Math.min(1000, raw.order)) : NaN;
      if (!from || !key || !name || !claim || Number.isNaN(order)) return false;
      const index = stateKey("", from, key), old = planets.get(index);
      if (!old) {
        let own = 0;
        for (const item of planets.values()) if (item.from === from) own++;
        if (own >= PLANETS_PER_SOURCE || planets.size >= PLANETS_TOTAL) return false;
      }
      if (!accept(from, "planet", at, { whileOff: true })) return false;
      planets.set(index, { from, key, name, icon: iconOf(raw?.icon) ?? null, order, claim, at: old?.at ?? at });
      return true;
    },
    clearPlanet(rawFrom, rawKey) {
      const at = now(), from = clean(rawFrom, 128), key = clean(rawKey, 64);
      if (!from || !key || !accept(from, "planet", at, { whileOff: true })) return false;
      planets.delete(stateKey("", from, key));
      return true;
    },
  });

  const shown = (item) => settings.get(item.from) !== false;
  function group(table, target) {
    const result = Object.create(null);
    for (const item of table.values()) if (shown(item)) (result[item[target]] ??= []).push(item);
    return result;
  }
  function feed(since) {
    sweep();
    return {
      cursor, items: events.filter((item) => item.seq > since),
      state: { badges: group(badges, "sessionId"), notes: group(notes, "workspaceId"), planets: [...planets.values()].filter(shown) },
    };
  }
  function list() {
    return [...new Set([...sources.keys(), ...settings.keys()])].sort().map((name) => ({
      name, enabled: settings.get(name) !== false, lastSeenAt: sources.get(name)?.lastSeenAt ?? null,
      counts: { ...COUNTS, ...sources.get(name)?.counts },
    }));
  }
  function setEnabled(name, enabled) {
    // Each queued change sees the preceding successful snapshot. Publish it only after its rename.
    const write = writes.then(async () => {
      const next = new Map(settings).set(name, enabled);
      await atomicWriteJson(file, { enabled: Object.fromEntries(next) });
      settings = next;
      // (off: its momentary events go; its badges, notes and planets are only hidden, back when on)
      if (!enabled) events = events.filter((item) => item.from !== name);
    });
    writes = write.catch(() => {});
    return write;
  }

  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
  const routes = [{
    path: "/api/dsh-planet/mods/feed", methods: ["GET"], requestBody: "buffered",
    fetch(request) {
      const raw = new URL(request.url).searchParams.get("since") ?? "0";
      const since = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(since)) return json({ error: "invalid cursor" }, 400);
      return json(feed(since));
    },
  }, {
    path: "/api/dsh-planet/mods", methods: ["GET", "PUT"], requestBody: "buffered",
    async fetch(request) {
      if (request.method === "GET") return json({ mods: list() });
      let body;
      try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
      const name = clean(body?.name, 128);
      if (!name || typeof body.enabled !== "boolean") return json({ error: "expected name and enabled" }, 400);
      try { await setEnabled(name, body.enabled); } catch { return json({ error: "could not save mod settings" }, 500); }
      return json({ mods: list() });
    },
  }];
  return { service, routes, sweep };
}

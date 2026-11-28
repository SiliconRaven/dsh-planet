/**
 * dsh-planet — summary store and its route (docs/M3b-world.md §8.1), ported from dsh-agent-pulse
 * lib/host/store.js + routes.js (its docs/contract.md §4).
 *
 *   <storeDir>/summaries/<sessionId>.json   { v: 1, sessionId, items: SummaryRecord[] }  (≤ 200, by turn)
 *   <storeDir>/settings.json                { summary: Partial<SUMMARY_DEFAULTS> }        (optional)
 *   <storeDir>/debug/summary-errors-<platform>.json                                       (last errors)
 *
 *   SummaryRecord = { turn, kind: "turn"|"live", text, source: "model"|"rule", model: "provider/model"|null,
 *                     at: ms epoch, endSeq: number|null }
 *
 * storeDir: config.storeDir, else ~/.dsh/dsh-planet; under WSL the Windows user's ~/.dsh/dsh-planet
 * (the Windows Host answers the routes). Writes are atomic (temp file + rename) and serialized per
 * file. No prompt or summary text is ever logged.
 *
 *   GET /api/dsh-planet/summaries?ids=a,b   (≤ 100 ids)
 *     → { items: { [id]: { text, turn, kind, source, at } } }   ids with no summary are left out
 */
import * as fs from "node:fs/promises";
import * as fsSync from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as crypto from "node:crypto";
import * as childProcess from "node:child_process";
import { mergeSummarySettings, SUMMARY_DEFAULTS } from "./host-settings.js";

export const SUMMARIES_PATH = "/api/dsh-planet/summaries";
export const MAX_ITEMS = 200;
export const MAX_IDS = 100;
/** A live record older than this is left out of the route (a turn that never got its end). */
export const LIVE_STALE_MS = 10 * 60 * 1000;

const SESSION_ID_RE = /^[A-Za-z0-9._-]{1,200}$/;
export const isValidSessionId = (id) => typeof id === "string" && SESSION_ID_RE.test(id);

/**
 * Store directory: config.storeDir (a Windows drive path is translated to /mnt/x/... on linux),
 * else under WSL the Windows home's .dsh/dsh-planet, else $DSH_HOME/dsh-planet on linux, else
 * ~/.dsh/dsh-planet.
 */
export function resolveStoreDir(config, platform = process.platform, env = process.env, windowsHome = detectWslWindowsHome) {
  const raw = typeof config?.storeDir === "string" ? config.storeDir.trim() : "";
  if (raw) {
    const m = platform === "linux" ? /^([A-Za-z]):[/\\](.*)/.exec(raw) : null;
    return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : raw;
  }
  const p = platform === "win32" ? path.win32 : path.posix;
  if (platform === "linux" && typeof windowsHome === "function") {
    const winHome = windowsHome();
    if (winHome) return p.join(winHome, ".dsh", "dsh-planet");
  }
  if (platform === "linux" && env.DSH_HOME) return p.join(env.DSH_HOME, "dsh-planet");
  return p.join(os.homedir(), ".dsh", "dsh-planet");
}

/** The Windows user's home as a WSL path, or null when not under WSL (runs cmd.exe once, ≤ 3 s). */
export function detectWslWindowsHome() {
  try {
    if (!/microsoft/i.test(fsSync.readFileSync("/proc/version", "utf8"))) return null;
    const raw = childProcess.execFileSync("cmd.exe", ["/d", "/c", "echo %USERPROFILE%"], {
      cwd: "/mnt/c", timeout: 3000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const m = /^([A-Za-z]):[\\/](.*)$/.exec(raw);
    if (!m) return null;
    const home = `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}`;
    return fsSync.existsSync(home) ? home : null;
  } catch {
    return null;
  }
}

export async function atomicWriteJson(file, obj) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  try {
    await fs.writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
    // On Windows a rename over a file another process is reading can fail transiently.
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(tmp, file);
        break;
      } catch (err) {
        if (attempt >= 4 || !["EPERM", "EBUSY", "EACCES"].includes(err?.code)) throw err;
        await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
      }
    }
  } catch (err) {
    await fs.unlink(tmp).catch(() => {});
    throw err;
  }
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

const summaryFile = (storeDir, id) => path.join(storeDir, "summaries", `${id}.json`);

/** Per-file promise chains: read-modify-write of one summary file never interleaves. */
const queues = new Map();
function serialized(key, task) {
  const next = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(task);
  queues.set(key, next);
  next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => {});
  return next;
}

/**
 * Insert or replace a record: one per (turn, kind); a turn record drops the live records of that
 * turn and earlier ones; a rule turn record never replaces a model one. ≤ MAX_ITEMS, sorted by turn.
 * @returns {Promise<boolean>} false for an id that cannot be a file name
 */
export function upsertSummary(storeDir, sessionId, record) {
  if (!isValidSessionId(sessionId)) return Promise.resolve(false);
  const file = summaryFile(storeDir, sessionId);
  return serialized(file, async () => {
    const data = await readJson(file, null);
    let items = Array.isArray(data?.items) ? [...data.items] : [];
    if (record.kind === "turn") items = items.filter((it) => !(it.kind === "live" && it.turn <= record.turn));
    const i = items.findIndex((it) => it.turn === record.turn && it.kind === record.kind);
    if (i >= 0) {
      if (items[i].source === "model" && record.source === "rule" && record.kind === "turn") return true;
      items[i] = record;
    } else {
      items.push(record);
    }
    items.sort((a, b) => (a.turn - b.turn) || (a.kind === b.kind ? a.at - b.at : a.kind === "turn" ? -1 : 1));
    await atomicWriteJson(file, { v: 1, sessionId, items: items.slice(-MAX_ITEMS) });
    latestCache.delete(file);
    return true;
  });
}

export async function readSummaries(storeDir, sessionId) {
  if (!isValidSessionId(sessionId)) return { sessionId: String(sessionId ?? ""), items: [] };
  const data = await readJson(summaryFile(storeDir, sessionId), null);
  return { sessionId, items: Array.isArray(data?.items) ? data.items : [] };
}

/** file → { mtimeMs, size, turn: newest turn record, live: newest live record } */
const latestCache = new Map();

async function latestOf(storeDir, id) {
  const file = summaryFile(storeDir, id);
  let st;
  try { st = await fs.stat(file); } catch { latestCache.delete(file); return null; }
  const hit = latestCache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;
  const { items } = await readSummaries(storeDir, id);
  const entry = { mtimeMs: st.mtimeMs, size: st.size, turn: null, live: null };
  for (const it of items) {
    if (!it || typeof it.text !== "string" || !it.text || typeof it.turn !== "number") continue;
    const k = it.kind === "live" ? "live" : "turn";
    if (!entry[k] || it.turn > entry[k].turn || (it.turn === entry[k].turn && (it.at ?? 0) >= (entry[k].at ?? 0))) entry[k] = it;
  }
  if (latestCache.size >= 1000) latestCache.clear();
  latestCache.set(file, entry);
  return entry;
}

/**
 * The latest summary of each id: the record with the highest turn, a live one before the turn one of
 * the same turn; live records older than LIVE_STALE_MS are skipped.
 * @returns {Promise<{ items: Record<string, { text, turn, kind, source, at }> }>}
 */
export async function readLatest(storeDir, ids, now = Date.now()) {
  const items = {};
  const list = (Array.isArray(ids) ? ids : []).filter(isValidSessionId).slice(0, MAX_IDS);
  for (const id of list) {
    const e = await latestOf(storeDir, id);
    if (!e) continue;
    const live = e.live && now - (e.live.at ?? 0) <= LIVE_STALE_MS ? e.live : null;
    const pick = live && (!e.turn || live.turn >= e.turn.turn) ? live : e.turn;
    if (!pick) continue;
    items[id] = {
      text: pick.text,
      turn: pick.turn,
      kind: pick.kind === "live" ? "live" : "turn",
      source: pick.source === "model" ? "model" : "rule",
      at: typeof pick.at === "number" ? pick.at : null,
    };
  }
  return { items };
}

/** storeDir → { settings, statAt, mtimeMs }; the file is re-read at most every 3 s, when it changed. */
const settingsCache = new Map();

/** Summary settings: defaults ← config.summary ← <storeDir>/settings.json `summary`. */
export async function loadSummarySettings(storeDir, configSummary) {
  const now = Date.now();
  const file = path.join(storeDir, "settings.json");
  const cached = settingsCache.get(storeDir);
  if (cached && now - cached.statAt < 3000) return cached.settings;
  const base = mergeSummarySettings(SUMMARY_DEFAULTS, configSummary);
  let mtimeMs = -1;
  let settings = base;
  try {
    const st = await fs.stat(file);
    mtimeMs = st.mtimeMs;
    if (cached && cached.mtimeMs === mtimeMs) settings = cached.settings;
    else settings = mergeSummarySettings(base, (await readJson(file, {}))?.summary);
  } catch { /* no settings file: defaults */ }
  settingsCache.set(storeDir, { settings, statAt: now, mtimeMs });
  return settings;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

/** Fetch handler for GET /api/dsh-planet/summaries?ids=a,b. */
export function createSummariesHandler(storeDir) {
  return async function handle(request) {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method not allowed" }, 405);
    try {
      const url = new URL(request.url, "http://localhost");
      const ids = (url.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      return json(await readLatest(storeDir, ids));
    } catch (err) {
      return json({ error: String(err?.message ?? err) }, 500);
    }
  };
}

/** Routes for ctx.connection.fetch.register (exact path). */
/**
 * GET / POST /api/dsh-planet/summaries/settings: whether a model writes the one-line turn summaries
 * ({ mode: "model" | "rule" }). The planet's settings switch it; it is kept in <storeDir>/settings.json
 * `summary.mode` beside anything else a user put there. "model" sends a piece of each turn to a small
 * model and spends a few tokens, so the player decides.
 */
export function summarySettingsRoute(storeDir) {
  const file = path.join(storeDir, "settings.json");
  return {
    path: `${SUMMARIES_PATH}/settings`,
    methods: ["GET", "POST"],
    requestBody: "buffered",
    async fetch(request) {
      if (request.method === "POST") {
        let body;
        try { body = JSON.parse(await request.text()); } catch { return json({ ok: false, error: "bad json" }, 400); }
        if (body?.mode !== "model" && body?.mode !== "rule") return json({ ok: false, error: "mode must be \"model\" or \"rule\"" }, 400);
        const current = (await readJson(file, {})) ?? {};
        const next = { ...current, summary: { ...(current.summary && typeof current.summary === "object" ? current.summary : {}), mode: body.mode } };
        await fs.mkdir(storeDir, { recursive: true });
        await atomicWriteJson(file, next);
        settingsCache.delete(storeDir);
      }
      const settings = await loadSummarySettings(storeDir);
      return json({ ok: true, mode: settings.mode });
    },
  };
}

export function summaryRoutes(storeDir) {
  return [{ path: SUMMARIES_PATH, methods: ["GET"], requestBody: "buffered", fetch: createSummariesHandler(storeDir) }, summarySettingsRoute(storeDir)];
}

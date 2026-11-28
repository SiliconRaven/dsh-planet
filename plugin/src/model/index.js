// DSH data → World: islands, the people who are outside, the inbox. Pure; see docs/M1-contracts.md §2.
import { ago, hashString, toolFamily } from "../shared/rules.js";
import { DEFAULT_NAME_POOL, normalizeNamePool, roundSuffix } from "../shared/names.js";
import { baseName, isHomeLike, isUnder, isWslPath, normPath } from "./paths.js";
import { ISLAND_R0, clampSize, devPoints, estimateTokens, floorsOf, housesOf as housesFor, islandSizeOf, regionSizeOf, levelAt, levelOf, normGrowth, planetRadius, specialtyOf } from "../shared/growth.js";
import { resolveStyle, shapeOfStyle } from "../shared/styles.js";
import { placeIslands } from "./place.js";
import { HOME_NAME, HOME_PLANET, modPlanetList, planetOfIsland } from "./planets.js";
import { ruleLine } from "../shared/pulse.js";

export const DAY = 86400000;
export const MINUTE = 60000;
export const OUTING_PERIOD = 5 * MINUTE;
export const DEFAULT_FREE_AFTER_MIN = 30;
export const DEFAULT_MAX_FREE = 8;
export const DEFAULT_MIN_OUTDOOR = 4;
/** Stable order numbers for islands (sorting, the roster). Positions are directions now (place.js). */
export const SLOT_COUNT = 1024;
export const PER_ISLAND = 14;
export const MAX_OUTDOOR = 64;
/** people about on an island nobody works on: they take turns (QUIET_OUT), more on the one looked at (FOCUS_OUT) */
export const QUIET_OUT = 2;
export const FOCUS_OUT = 5;
/** The beach and shore slope reach past the island radius (scene islandOuter); for spacing islands. */
const SHORE = 1.35;
const RAFT_SIZE = 0.7;

const WORK = {
  edit: { spot: "workshop", pose: "hammer", prop: "hammer" },
  read: { spot: "workshop", pose: "read", prop: "book" },
  search: { spot: "shore", pose: "lookout", prop: "magnifier" },
  run: { spot: "workshop", pose: "type", prop: "terminal" },
  web: { spot: "workshop", pose: "stand", prop: "antenna" },
  agent: { spot: "workshop", pose: "wave", prop: null },
  other: { spot: "workshop", pose: "carry", prop: "box" },
  think: { spot: "workshop", pose: "think", prop: null },
};
const STROLL = [
  { activity: "stroll", spot: "roam", pose: "walk", prop: null },
  { activity: "fish", spot: "shore", pose: "fish", prop: "rod" },
  { activity: "sit", spot: "plaza", pose: "sit", prop: null },
];
/** Keep order when there are too many people outside: lower is kept first. */
const RANK = { waiting: 0, error: 1, working: 2, done: 3, help: 4, recent: 5, subHome: 6, doze: 7, free: 8, strollOut: 9 };

const titleOf = (row, id) => (row && (row.displayTitle || row.title)) || `会话 ${String(id).slice(0, 6)}`;

/** The session's progress view: this plugin's own projection, else agent-pulse's (docs/M3b-world.md §8.1). */
function pulseOf(row, projections, id) {
  const pv = row?.projectionValues;
  const vs = projections?.[id]?.values;
  return pv?.dshPlanet ?? vs?.dshPlanet ?? pv?.agentPulse ?? vs?.agentPulse ?? null;
}

/** Lifetime totals of a session for island growth: own projection's totals, else derived from turns. */
function totalsFrom(view) {
  if (!view) return { turns: 0, files: 0, tools: 0, tokens: null, byFamily: {} };
  const t = view.totals;
  if (t && typeof t === "object") {
    const byFamily = {};
    let tools = 0;
    for (const [k, v] of Object.entries(t.tools ?? {})) if (Number.isFinite(v) && v > 0) { byFamily[k] = v; tools += v; }
    // (tokens: null when the projection does not count them yet: estimated in growthOf)
    return { turns: Number.isFinite(t.turns) ? t.turns : 0, files: Number.isFinite(t.files) ? t.files : 0, tools, tokens: Number.isFinite(t.outTokens) ? t.outTokens : null, byFamily };
  }
  const turns = Array.isArray(view.turns) ? view.turns : [];
  const byFamily = {};
  let tools = 0;
  const files = new Set();
  for (const tr of turns) {
    for (const [name, n] of Object.entries(tr?.tools ?? {})) {
      if (!Number.isFinite(n) || n <= 0) continue;
      const fam = toolFamily(name);
      byFamily[fam] = (byFamily[fam] ?? 0) + n;
      tools += n;
    }
    for (const f of tr?.files ?? []) files.add(f);
  }
  const count = Math.max(turns.length, view.lastEnd?.turn ?? 0, view.turn ?? 0);
  return { turns: count, files: files.size, tools, tokens: null, byFamily };
}

/** True when the view counts the session's whole life (our own projection's totals), not a window. */
const countsWholeLife = (view) => !!(view?.totals && typeof view.totals === "object" && Number.isFinite(view.totals.outTokens));

/**
 * Totals the host folded from a persisted log (lib/host-history.js): conversations older than the
 * plugin that nobody opened since, which DSH never ran our projection over.
 */
export function totalsFromHistory(h) {
  const byFamily = {};
  let tools = 0;
  for (const [k, v] of Object.entries(h?.tools ?? {})) if (Number.isFinite(v) && v > 0) { byFamily[k] = v; tools += v; }
  const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  return { turns: n(h?.turns), files: n(h?.files), tools, tokens: n(h?.outTokens), byFamily };
}

function stateOf(row, st, pulse, now) {
  if (st?.pendingInteraction) return "waiting";
  if ((st?.running ?? row?.running) === true) return "working";
  const unread = st?.completionUnread === true;
  if (pulse?.lastEnd?.kind === "error" && (unread || now - (row?.updatedAt ?? 0) < DAY)) return "error";
  if (unread) return "done";
  return "idle";
}

function workLine(family, tool, target) {
  const t = target ? ` ${target}` : "";
  switch (family) {
    case "edit": return target ? `改${t}` : "改文件";
    case "read": return target ? `看${t}` : "看文件";
    case "search": return target ? `搜${t}` : "搜索";
    case "run": return target ? `跑${t}` : "跑命令";
    case "web": return target ? `访问${t}` : "上网查";
    case "agent": return `派子代理${t}`;
    case "ask": return "在问你";
    case "think": return "思考中…";
    default: return tool ? `用 ${tool}${t}` : "干活中";
  }
}

function waitLine(p) {
  if (!p) return "在等你";
  if (p.kind === "approval") return p.toolName ? `请示：${p.toolName}` : "请示";
  if (p.kind === "question") return "有话问你";
  if (p.kind === "plan-review") return "交了计划，等你看";
  return "在等你";
}

function reasonOf(pi, resolveText) {
  const d = pi?.displayReason;
  if (typeof d === "string" && d) return d;
  if (d != null && typeof resolveText === "function") {
    try {
      const s = resolveText(d);
      if (typeof s === "string" && s) return s;
    } catch { /* fall back to reason */ }
  }
  return typeof pi?.reason === "string" && pi.reason ? pi.reason : null;
}

/**
 * Decide where a top-level session stands and what it does.
 * @returns {{ outdoor: boolean, rank: string|null, activity, spot, pose, prop, badge, line, family, tool, target }}
 */
function placeTopLevel({ id, state, row, pulse, pending, now, summary }) {
  const tool = pulse?.live?.tool ?? null;
  const target = pulse?.live?.target ?? null;
  const base = { tool, target, family: tool ? toolFamily(tool) : null };
  switch (state) {
    case "waiting":
      return { ...base, outdoor: true, rank: "waiting", activity: "waiting", spot: "dock", pose: "raise-hand", prop: null, badge: "waiting", line: waitLine(pending) };
    case "working": {
      const fam = tool ? (base.family === "ask" ? "other" : base.family) : "think";
      const w = WORK[fam] ?? WORK.other;
      const line = summary || workLine(tool ? base.family : "think", tool, target);
      return { ...base, outdoor: true, rank: "working", activity: fam, spot: w.spot, pose: w.pose, prop: w.prop, badge: fam, line };
    }
    case "error":
      return { ...base, outdoor: true, rank: "error", activity: "error", spot: "house", pose: "panic", prop: null, badge: "error", line: "出事了：上一轮出错" };
    case "done":
      return { ...base, outdoor: true, rank: "done", activity: "done", spot: "plaza", pose: "cheer", prop: "flag", badge: "done", line: "交差了，等你验收" };
    default: {
      const age = now - (row?.updatedAt ?? 0);
      if (age < DAY) {
        const s = STROLL[hashString(id) % STROLL.length];
        return { ...base, outdoor: true, rank: "recent", activity: s.activity, spot: s.spot, pose: s.pose, prop: s.prop, badge: null, line: `歇着 · 上次干活 ${ago(age)}` };
      }
      if (age < 7 * DAY) {
        return { ...base, outdoor: true, rank: "doze", activity: "doze", spot: "door", pose: "sleep", prop: null, badge: "doze", line: `睡觉 · 上次干活 ${ago(age)}` };
      }
      return { ...base, outdoor: false, rank: null, activity: null, spot: null, pose: null, prop: null, badge: null, line: `在家 · 上次干活 ${ago(age)}` };
    }
  }
}

function byRankThenRecent(a, b) {
  return RANK[a.rank] - RANK[b.rank] || b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1);
}

/** Assign stable slots: remembered ones first, then new islands by creation order into the lowest free slot. */
function assignSlots(islands, slotMemory) {
  const mem = {};
  const used = new Set();
  const present = new Set(islands.map((i) => i.id));
  for (const isl of islands) {
    const s = slotMemory?.[isl.id];
    if (Number.isInteger(s) && s >= 0 && s < SLOT_COUNT && !used.has(s)) {
      isl.slot = s;
      used.add(s);
      mem[isl.id] = s;
    }
  }
  // Slots remembered by islands that are gone right now stay reserved while there is room.
  const reserved = new Map();
  for (const [id, s] of Object.entries(slotMemory ?? {})) {
    if (present.has(id) || !Number.isInteger(s) || s < 0 || s >= SLOT_COUNT || used.has(s) || reserved.has(s)) continue;
    reserved.set(s, id);
  }
  const fresh = islands.filter((i) => i.slot == null).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  for (const isl of fresh) {
    let s = -1;
    for (let k = 0; k < SLOT_COUNT; k++) if (!used.has(k) && !reserved.has(k)) { s = k; break; }
    if (s < 0) for (let k = 0; k < SLOT_COUNT; k++) if (!used.has(k)) { s = k; reserved.delete(k); break; }
    isl.slot = s;
    used.add(s);
    mem[isl.id] = s;
  }
  for (const [s, id] of reserved) mem[id] = s;
  return mem;
}

// ---------- names (docs/M3a-game.md section 2) ----------

/**
 * Give every session without a name a free name from the active pool (custom list or default
 * Eastern/Western names). The pick is pseudo-random but seeded by the session id, so the same data
 * always gives the same names. Names already in the table (including renamed ones and those of
 * sessions that are gone) are kept and never handed out again.
 */
export function assignNames(ids, names, customPool = null) {
  const custom = Array.isArray(customPool) && customPool.length ? normalizeNamePool(customPool) : null;
  const pool = custom?.length ? custom : DEFAULT_NAME_POOL;
  const out = { ...(names ?? {}) };
  const used = new Set(Object.values(out));
  for (const id of ids) {
    if (typeof out[id] === "string" && out[id]) continue;
    let name = null;
    for (let round = 1; !name && round < 50; round++) {
      const free = [];
      for (const n of pool) { const c = n + roundSuffix(round); if (!used.has(c)) free.push(c); }
      if (free.length) name = free[hashString(`${id}#${round}`) % free.length];
    }
    name ??= `居民${used.size + 1}`;
    out[id] = name;
    used.add(name);
  }
  return out;
}

/** What a person's speech bubble says (docs/M3a-game.md sections 4 and 6.1). */
export function bubbleOf(p, summary, rule = null) {
  // a written summary first; else what the rules make of the last turn (no model needed)
  const s = typeof summary === "string" && summary.trim() ? summary.trim() : typeof rule === "string" && rule ? rule : null;
  if (p.sub) return p.state === "working" ? { kind: "work", text: s ?? p.line, sticky: false } : null;
  switch (p.state) {
    case "waiting": return { kind: "ask", text: p.line, sticky: true };
    case "working": return { kind: "work", text: (typeof summary === "string" && summary.trim()) || p.line, sticky: false };
    case "error": return { kind: "error", text: s ?? "上一轮出错了", sticky: true };
    case "done": return { kind: "report", text: s ?? "做完了，等你验收", sticky: true };
    default:
      if (p.activity === "doze" || p.place === "sleeping") return { kind: "sleep", text: "z", sticky: false };
      return s ? { kind: "idle", text: s, sticky: false } : null;
  }
}

/**
 * windowsHost: DSH runs on Windows, so a POSIX path is a WSL session (the default). On macOS / Linux
 * every path is POSIX: nothing is WSL there (no 「WSL」 tag, no snowy default).
 * modPlanets: the planets other plugins declared (the mod feed's state.planets, docs/mod-api.md
 * 「多星球」). Each island gets `planet` (the first planet that claims it, else "home"); every planet is
 * sized and laid out on its own (world.planets); world.planet stays the home planet's. Directions on a
 * plugin's planet are remembered in dirMemory under "@planetId/islandId", so an island that goes back
 * home finds its old place.
 */
export function buildWorld({
  workspaces = null, sessions = null, status = null, now = Date.now(), slotMemory = {}, summaries = null, resolveText = null,
  names = {}, namePool = null, islandStyles = {}, dirMemory = {}, islandGrowth = {}, projectSizes = {}, historyTotals = {},
  freeAgentMemory = {}, settings = null, freeAgentAfterMin, maxFreeAgents, minOutdoor, windowsHost = true, modPlanets = null,
  focusIslandId = null, quietOut = QUIET_OUT,
} = {}) {
  const wslPath = (p) => windowsHost && isWslPath(p);
  const clampInt = (v, lo, hi, def) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : def; };
  const freeAfterMin = clampInt(freeAgentAfterMin ?? settings?.freeAgentAfterMin, 1, 1440, DEFAULT_FREE_AFTER_MIN);
  const freeCap = clampInt(maxFreeAgents ?? settings?.maxFreeAgents, 0, 32, DEFAULT_MAX_FREE);
  const floorMin = clampInt(minOutdoor ?? settings?.minOutdoor, 0, 24, DEFAULT_MIN_OUTDOOR);
  const items = Array.isArray(workspaces?.items) ? workspaces.items.filter((w) => w && w.workspaceId) : [];
  const archived = new Set(workspaces?.archivedSessionIds ?? []);
  const byId = sessions?.byId && typeof sessions.byId === "object" ? sessions.byId : {};
  const listed = new Set(Array.isArray(sessions?.ids) ? sessions.ids : []);
  const projections = sessions?.projectionsBySession ?? {};
  const statusMap = status instanceof Map ? status : new Map();
  const stats = {
    workspaces: items.length, listed: listed.size, rows: 0, topLevel: 0, subagents: 0, subagentsOut: 0, freeAgents: 0, outing: 0,
    archived: 0, blank: 0, notListed: 0, outdoor: 0, indoor: 0, cut: 0,
    islands: { workspace: 0, auto: 0, raft: 0, empty: 0 }, raftResidents: 0, mergedToRaft: 0,
    withPulse: 0, cold: 0, pendingNotShown: 0,
  };

  // ---- which sessions take part ----
  const top = [];
  const subs = [];
  for (const [id, row] of Object.entries(byId)) {
    if (!row || typeof row !== "object") continue;
    stats.rows++;
    if (row.origin === "subagent") { subs.push(id); continue; }
    if (!listed.has(id)) { stats.notListed++; continue; }
    if (archived.has(id)) { stats.archived++; continue; }
    if (row.blank) { stats.blank++; continue; }
    top.push(id);
  }
  const topSet = new Set(top);
  const createdOf = (id) => byId[id]?.createdAt ?? byId[id]?.updatedAt ?? 0;
  const nextNames = assignNames([...top].sort((a, b) => createdOf(a) - createdOf(b) || (a < b ? -1 : 1)), names, namePool);

  // ---- islands ----
  const wsIslands = items.map((w) => ({
    id: `ws:${w.workspaceId}`, kind: "workspace", title: w.title || baseName(w.path) || "工作区",
    wsl: wslPath(w.path), path: w.path ?? null, workspaceId: w.workspaceId,
    order: typeof w.createdAt === "number" ? w.createdAt : 0, norm: normPath(w.path),
    fallbackActive: Math.max(w.updatedAt ?? 0, w.createdAt ?? 0), members: [],
  }));
  const wsByKey = new Map(wsIslands.map((i) => [i.id, i]));
  const wsOfSession = new Map();
  for (const w of items) for (const sid of w.sessionIds ?? []) if (!wsOfSession.has(sid)) wsOfSession.set(sid, `ws:${w.workspaceId}`);
  // Longest workspace path first, so a session in a nested workspace lands in the inner one.
  const wsByPath = wsIslands.filter((i) => i.norm).sort((a, b) => b.norm.length - a.norm.length);

  const groups = new Map(); // norm cwd → group
  const raftMembers = [];
  const islandOfSession = new Map();
  for (const id of top) {
    const row = byId[id];
    const direct = wsOfSession.get(id);
    if (direct && wsByKey.has(direct)) { wsByKey.get(direct).members.push(id); islandOfSession.set(id, direct); continue; }
    const norm = normPath(row.cwd);
    const inWs = norm ? wsByPath.find((i) => isUnder(norm, i.norm)) : null;
    if (inWs) { inWs.members.push(id); islandOfSession.set(id, inWs.id); continue; }
    if (isHomeLike(norm)) { raftMembers.push(id); continue; }
    let g = groups.get(norm);
    if (!g) {
      g = { id: `cwd:${norm}`, kind: "auto", title: baseName(row.cwd) || norm, wsl: wslPath(row.cwd), path: row.cwd, workspaceId: null, members: [], order: Infinity, last: 0 };
      groups.set(norm, g);
    }
    g.members.push(id);
    const u = row.updatedAt ?? 0;
    g.order = Math.min(g.order, u);
    g.last = Math.max(g.last, u);
  }
  const autos = [];
  for (const g of groups.values()) {
    if (g.members.length >= 2 || now - g.last < 7 * DAY) autos.push(g);
    else raftMembers.push(...g.members);
  }
  const activeOf = (isl) => {
    let a = 0;
    for (const id of isl.members) a = Math.max(a, byId[id]?.updatedAt ?? 0);
    return a || isl.fallbackActive || 0;
  };
  // Every workspace and auto island stays an island: the planet grows instead (M3b §5).
  const land = [...wsIslands, ...autos];
  for (const isl of land) for (const id of isl.members) islandOfSession.set(id, isl.id);
  for (const id of raftMembers) islandOfSession.set(id, "raft");

  const mods = modPlanetList(modPlanets);
  const islands = land.map((i) => ({
    id: i.id, kind: i.kind, title: i.title, wsl: i.wsl, path: i.path, workspaceId: i.workspaceId,
    members: i.members, order: i.kind === "workspace" ? i.order : 1e15 + (Number.isFinite(i.order) ? i.order : 0),
    planet: planetOfIsland(mods, i),
  }));
  if (raftMembers.length) islands.push({ id: "raft", kind: "raft", title: "漂流木筏", wsl: false, path: null, workspaceId: null, members: raftMembers, order: Infinity, planet: HOME_PLANET });
  const empty = top.length === 0;
  if (empty && islands.length === 0) islands.push({ id: "empty", kind: "empty", title: "开个对话吧", wsl: false, path: null, workspaceId: null, members: [], order: 0, planet: HOME_PLANET });
  const nextSlots = assignSlots(islands, slotMemory);

  // ---- people ----
  const islandById = new Map(islands.map((i) => [i.id, i]));
  const housesOf = (isl) => (isl.kind === "raft" ? 0 : isl.kind === "empty" ? 1 : housesFor(isl.members.length));
  const totalsById = new Map();
  const ruleById = new Map();
  const counts = { working: 0, waiting: 0, error: 0, done: 0, idle: 0 };
  const byState = { working: [], waiting: [], error: [], done: [] };
  const residents = {};
  const candidates = [];
  const topInfo = new Map();
  const coldIds = [];
  /** conversations whose growth our projection does not count (older than the plugin, not opened since) */
  const needHistory = [];
  for (const id of top) {
    const row = byId[id];
    const st = statusMap.get(id);
    const pulse = pulseOf(row, projections, id);
    if (pulse) stats.withPulse++;
    if (countsWholeLife(pulse)) totalsById.set(id, totalsFrom(pulse));
    else {
      needHistory.push(id);
      const h = historyTotals?.[id];
      totalsById.set(id, h ? totalsFromHistory(h) : totalsFrom(pulse));
      if (h) stats.fromHistory = (stats.fromHistory ?? 0) + 1;
    }
    if (pulse) ruleById.set(id, ruleLine(pulse));
    const state = stateOf(row, st, pulse, now);
    const pi = st?.pendingInteraction ?? null;
    const pending = pi ? { kind: pi.kind ?? "unknown", toolName: pi.toolName ?? null, reason: reasonOf(pi, resolveText) } : null;
    const islandId = islandOfSession.get(id) ?? "raft";
    const isl = islandById.get(islandId);
    const houses = housesOf(isl);
    const house = houses > 0 ? hashString(id) % houses : -1;
    const updatedAt = row.updatedAt ?? 0;
    const place = placeTopLevel({ id, state, row, pulse, pending, now, summary: summaries?.[id] ?? null });
    counts[state]++;
    if (byState[state]) byState[state].push(id);
    if (!pulse && now - updatedAt < 7 * DAY) coldIds.push(id);
    const person = {
      id, islandId, parentId: null, sub: false, name: nextNames[id], title: titleOf(row, id), cwd: row.cwd ?? null, updatedAt, state,
      activity: place.activity, spot: place.spot, pose: place.pose, prop: place.prop, badge: place.badge, house,
      tool: place.tool, target: place.target, family: place.family, line: place.line, pending, rank: place.rank,
    };
    topInfo.set(id, person);
    (residents[islandId] ??= []).push({
      id, name: person.name, title: person.title, state, updatedAt, outdoor: place.outdoor, house, line: place.line, cwd: person.cwd,
      place: !place.outdoor ? "indoors" : place.rank === "doze" ? "sleeping" : "outside",
    });
    if (place.outdoor) candidates.push(person);
  }
  for (const k of Object.keys(byState)) byState[k].sort((a, b) => topInfo.get(b).updatedAt - topInfo.get(a).updatedAt);
  stats.topLevel = top.length;
  stats.cold = coldIds.length;

  // Sub-agents: three states —
  //   1. active: working or master is running (subagent identity, wears stainless-steel bowl)
  //   2. home:   idle < freeAfterMin (subagent identity, stays near master's house instead of vanishing)
  //   3. free:   idle >= freeAfterMin (free agent 「大肥鱼」 / 「大肥鱼 N」, up to freeCap, no hat)
  const rootOf = (id) => {
    let cur = id;
    for (let i = 0; i < 16; i++) {
      const p = byId[cur]?.parentId;
      if (!p) return null;
      if (topSet.has(p)) return p;
      cur = p;
    }
    return null;
  };
  const apprentices = new Map(); // root -> sub ids, oldest first
  for (const id of subs) {
    const root = rootOf(id);
    if (!root) continue;
    if (!apprentices.has(root)) apprentices.set(root, []);
    apprentices.get(root).push(id);
  }
  for (const list of apprentices.values()) list.sort((a, b) => createdOf(a) - createdOf(b) || (a < b ? -1 : 1));
  const apprenticesOn = new Map(); // islandId → how many apprentices its conversations ever sent out
  for (const [root, list] of apprentices) {
    const isl = topInfo.get(root)?.islandId;
    if (isl) apprenticesOn.set(isl, (apprenticesOn.get(isl) ?? 0) + list.length);
  }
  const freeThresholdMs = freeAfterMin * MINUTE;
  const freePool = [];
  for (const id of subs) {
    stats.subagents++;
    const root = rootOf(id);
    if (!root) continue;
    const parent = topInfo.get(root);
    const row = byId[id];
    const running = (statusMap.get(id)?.running ?? row.running) === true;
    const parentRunning = (statusMap.get(root)?.running ?? byId[root]?.running) === true;
    const subIdx = apprentices.get(root).indexOf(id) + 1;
    const base = {
      id, islandId: parent.islandId, homeIslandId: parent.islandId, parentId: root, parentName: parent.name,
      sub: true, free: false, name: `${parent.name}·子代理 ${subIdx}`,
      title: titleOf(row, id), cwd: row.cwd ?? parent.cwd, updatedAt: row.updatedAt ?? 0, house: parent.house, pending: null, rank: "help",
    };
    if (running) {
      // what they do themselves (their own projection's tool), else thinking: at the work places by
      // that kind of work, like anyone at work (not all piled up by their master with a box)
      const pulse = pulseOf(row, projections, id);
      const tool = pulse?.live?.tool ?? null;
      const target = pulse?.live?.target ?? null;
      const family = tool ? toolFamily(tool) : null;
      const masterFam = WORK[parent.activity] && parent.activity !== "agent" ? parent.activity : "think";
      const fam = !tool ? masterFam : family === "ask" ? "other" : family;
      const w = WORK[fam] ?? WORK.other;
      candidates.push({
        ...base, subState: "active", state: "working", activity: fam, spot: w.spot, pose: w.pose, prop: w.prop, badge: fam,
        tool, target, family, line: tool ? workLine(family, tool, target) : `帮主代理${workLine(fam, null, null)}`,
      });
    } else if (parentRunning) {
      // done while the master still works: a rest on the island (sit, stroll, fish) till the master is done too
      const s = STROLL[hashString(`rest:${id}`) % STROLL.length];
      candidates.push({
        ...base, subState: "active", state: "idle", activity: s.activity, spot: s.spot, pose: s.pose, prop: s.prop, badge: null,
        tool: null, target: null, family: null, line: "干完了，歇会儿",
      });
    } else {
      const lastActiveAt = row.updatedAt || row.createdAt || parent.updatedAt || 0;
      const idleMs = Math.max(0, now - lastActiveAt);
      if (idleMs < freeThresholdMs) {
        // idle less than N minutes: stay near the master's house in subagent identity (do not disappear)
        candidates.push({
          ...base, subState: "home", state: "idle", activity: "sub-home", spot: "house", pose: "sit", prop: null, badge: null,
          tool: null, target: null, family: null, line: "在主代理家附近歇着", rank: "subHome",
        });
      } else {
        freePool.push({ id, root, parent, row, lastActiveAt, createdAt: createdOf(id) });
      }
    }
  }

  // Free agents: stable numbering (「大肥鱼」, 「大肥鱼 2」, ...), capped by freeCap (0 = off).
  const nextFreeMemory = {};
  const usedFreeNums = new Set();
  if (freeAgentMemory && typeof freeAgentMemory === "object") {
    for (const [id, num] of Object.entries(freeAgentMemory)) {
      if (Number.isInteger(num) && num >= 1 && !usedFreeNums.has(num)) {
        nextFreeMemory[id] = num;
        usedFreeNums.add(num);
      }
    }
  }
  if (freeCap > 0 && freePool.length > 0) {
    // Remembered free agents keep their place first, then the most recently active idle sub-agents fill up to freeCap.
    const picked = [...freePool].sort((a, b) => {
      const ma = nextFreeMemory[a.id] ?? Infinity;
      const mb = nextFreeMemory[b.id] ?? Infinity;
      if (ma !== mb) return ma - mb;
      return b.lastActiveAt - a.lastActiveAt || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);
    }).slice(0, freeCap);
    // Assign numbers to newly freed agents in appearance order (earliest to cross the idle threshold first).
    const needNum = picked.filter((x) => !nextFreeMemory[x.id])
      .sort((a, b) => a.lastActiveAt - b.lastActiveAt || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    let cursor = 1;
    for (const x of needNum) {
      while (usedFreeNums.has(cursor)) cursor++;
      nextFreeMemory[x.id] = cursor;
      usedFreeNums.add(cursor);
    }
    for (const x of picked) {
      const num = nextFreeMemory[x.id];
      const name = num === 1 ? "大肥鱼" : `大肥鱼 ${num}`;
      const s = STROLL[hashString(`free:${x.id}`) % STROLL.length];
      candidates.push({
        id: x.id, islandId: x.parent.islandId, homeIslandId: x.parent.islandId, parentId: x.root, parentName: x.parent.name,
        sub: false, free: true, subState: "free", freeNum: num, name,
        title: titleOf(x.row, x.id), cwd: x.row.cwd ?? x.parent.cwd, updatedAt: x.row.updatedAt ?? 0, house: x.parent.house,
        state: "idle", activity: s.activity, spot: s.spot, pose: s.pose, prop: s.prop, badge: null,
        tool: null, target: null, family: null, line: `自由人 · 原来是 ${x.parent.name} 的子代理`, pending: null, rank: "free",
      });
    }
  }

  // Caps: per island, then the whole planet.
  candidates.sort(byRankThenRecent);
  const perIsland = new Map();
  let people = [];
  for (const p of candidates) {
    const k = perIsland.get(p.islandId) ?? 0;
    if (k >= PER_ISLAND || people.length >= MAX_OUTDOOR) { stats.cut++; continue; }
    perIsland.set(p.islandId, k + 1);
    people.push(p);
  }

  // Population floor: when fewer than floorMin people are outside, rotate indoor residents out for a stroll.
  if (floorMin > 0 && people.length < Math.min(floorMin, MAX_OUTDOOR)) {
    const outSet = new Set(people.map((p) => p.id));
    const indoorPool = top
      .filter((id) => !outSet.has(id) && topInfo.get(id)?.state === "idle")
      .sort((a, b) => hashString(`outing:${a}`) - hashString(`outing:${b}`) || (a < b ? -1 : 1));
    const need = Math.min(floorMin, MAX_OUTDOOR) - people.length;
    if (indoorPool.length > 0 && need > 0) {
      const m = indoorPool.length;
      const slot = Math.floor(now / OUTING_PERIOD);
      const step = Math.min(need, m);
      const start = ((slot * step) % m + m) % m;
      let added = 0;
      for (let i = 0; i < m && added < need && people.length < MAX_OUTDOOR; i++) {
        const id = indoorPool[(start + i) % m];
        const base = topInfo.get(id);
        if (!base) continue;
        const k = perIsland.get(base.islandId) ?? 0;
        if (k >= PER_ISLAND) continue;
        const s = STROLL[hashString(`outing:${id}:${slot}`) % STROLL.length];
        const age = Math.max(0, now - base.updatedAt);
        const line = `出来逛一会儿 · 上次干活 ${ago(age)}`;
        const p = {
          ...base, activity: s.activity, spot: s.spot, pose: s.pose, prop: s.prop,
          badge: null, line, outing: true, rank: "strollOut",
        };
        perIsland.set(base.islandId, k + 1);
        people.push(p);
        added++;
        stats.outing++;
        const r = (residents[base.islandId] ?? []).find((x) => x.id === id);
        if (r) { r.outdoor = true; r.place = "outside"; r.line = line; }
      }
    }
  }

  // Quiet islands (2026-11-28): an island nobody has worked on for days was empty, its people all
  // indoors (or asleep at the door). Now one or two of them take turns out for a stroll, a new pair
  // every OUTING_PERIOD, and the island the camera looks at sends out a few more. Indoor residents go
  // first; on an island where everyone dozes, the dozers take turns to wake up. (Off with the
  // population floor: 「外面至少几个人」 0.)
  if (floorMin > 0) {
    const lively = new Map();
    for (const p of people) if (p.rank !== "doze") lively.set(p.islandId, (lively.get(p.islandId) ?? 0) + 1);
    const slot = Math.floor(now / OUTING_PERIOD);
    const order = [...islands].sort((a, b) => (b.id === focusIslandId) - (a.id === focusIslandId));
    for (const isl of order) {
      if (isl.kind === "raft" || isl.kind === "empty") continue;
      if (people.length >= MAX_OUTDOOR) break;
      const want = isl.id === focusIslandId ? FOCUS_OUT : quietOut;
      const need = want - (lively.get(isl.id) ?? 0);
      if (need <= 0) continue;
      const list = residents[isl.id] ?? [];
      const turn = (rs) => rs.sort((a, b) => hashString(`quiet:${a.id}`) - hashString(`quiet:${b.id}`) || (a.id < b.id ? -1 : 1));
      const indoor = turn(list.filter((r) => r.state === "idle" && !r.outdoor));
      const dozing = turn(list.filter((r) => r.state === "idle" && r.outdoor && r.place === "sleeping"));
      const picked = [];
      for (const pool of [indoor, dozing]) {
        const m = pool.length;
        if (!m || picked.length >= need) continue;
        const k = Math.min(need - picked.length, m);
        const start = ((slot * k) % m + m) % m;
        for (let i = 0; i < k; i++) picked.push(pool[(start + i) % m]);
      }
      for (const r of picked) {
        const base = topInfo.get(r.id);
        if (!base) continue;
        const at = people.findIndex((p) => p.id === r.id);
        if (at < 0 && ((perIsland.get(isl.id) ?? 0) >= PER_ISLAND || people.length >= MAX_OUTDOOR)) continue;
        const s = STROLL[hashString(`quiet:${r.id}:${slot}`) % STROLL.length];
        const line = `出来逛一会儿 · 上次干活 ${ago(Math.max(0, now - base.updatedAt))}`;
        const p = { ...base, activity: s.activity, spot: s.spot, pose: s.pose, prop: s.prop, badge: null, line, outing: true, rank: "strollOut" };
        if (at >= 0) people[at] = p;
        else { people.push(p); perIsland.set(isl.id, (perIsland.get(isl.id) ?? 0) + 1); }
        r.outdoor = true; r.place = "outside"; r.line = line;
        stats.quiet = (stats.quiet ?? 0) + 1;
      }
    }
  }

  const outdoorIds = new Set(people.map((p) => p.id));
  for (const list of Object.values(residents)) {
    for (const r of list) if (!outdoorIds.has(r.id)) { r.outdoor = false; r.place = "indoors"; }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  stats.subagentsOut = people.filter((p) => p.sub).length;
  stats.freeAgents = people.filter((p) => p.free).length;
  stats.outdoor = people.length;
  stats.indoor = top.length - people.filter((p) => !p.sub && !p.free).length;
  people = people.map(({ rank, ...p }) => ({ ...p, bubble: bubbleOf(p, summaries?.[p.id], p.sub || p.free ? null : ruleById.get(p.id)) }));

  // ---- growth (M3b §3, §13): tokens → level, project size → island size, conversations → homes ----
  /** a conversation's output tokens: counted by our projection, else estimated from its turns */
  const tokensOf = (t) => (t ? (t.tokens ?? estimateTokens(t)) : 0);
  const growthOf = (i, res, terrain = null, shape = null) => {
    let turns = 0, files = 0, tools = 0, tokens = 0, estimated = false;
    const byFamily = {};
    for (const r of res) {
      const t = totalsById.get(r.id);
      if (!t) continue;
      turns += t.turns; files += t.files; tools += t.tools; tokens += tokensOf(t);
      if (t.tokens === null && (t.turns > 0 || t.tools > 0)) estimated = true;
      for (const [k, v] of Object.entries(t.byFamily)) byFamily[k] = (byFamily[k] ?? 0) + v;
    }
    // the level: from the tokens its conversations wrote × the player's multiplier, or as the player set it
    const set = normGrowth(islandGrowth?.[i.id]);
    const work = devPoints({ tokens });
    const points = Math.round(work * (set.mode === "auto" ? set.mult : 1));
    const lv = set.mode === "manual" ? levelAt(set.level) : levelOf(points);
    const n = res.length;
    // the homes: one per three conversations; a home's storeys from its longest conversation
    const houses = Array.from({ length: housesOf(i) }, () => ({ floors: 1, residents: [], maxTokens: 0 }));
    for (const r of res) {
      const h = houses[r.house];
      if (!h) continue;
      h.residents.push(r.id);
      h.maxTokens = Math.max(h.maxTokens, tokensOf(totalsById.get(r.id)));
    }
    const mt = set.mode === "auto" ? set.mult : 1;
    for (const h of houses) { h.floors = floorsOf(h.maxTokens * mt, lv.level); delete h.maxTokens; }
    // the size: from its project's files (when known), with room for its homes
    const proj = projectSizes?.[i.id];
    const projFiles = proj && Number.isFinite(proj.files) ? proj.files : null;
    return {
      points, level: lv.level, levelName: lv.name, next: lv.next,
      dev: { mode: set.mode, mult: set.mult, work, tokens, estimated, projectFiles: projFiles, projectSource: proj?.source ?? null, projectError: proj ? proj.error ?? null : "pending" },
      size: i.kind === "raft" ? RAFT_SIZE : islandSizeOf({ files: projFiles, conversations: n, apprentices: apprenticesOn.get(i.id) ?? 0, terrain, level: lv.level, sizeK: set.sizeK, shape }),
      regionSize: i.kind === "raft" ? RAFT_SIZE : regionSizeOf({ files: projFiles, conversations: n, apprentices: apprenticesOn.get(i.id) ?? 0, terrain }), houses, specialty: specialtyOf(byFamily),
      totals: { turns, files, tools, tokens },
    };
  };
  // same parent folder → same group (only when at least two islands on the same planet share it)
  const parentOf = (path) => { const n = normPath(path); const k = n.lastIndexOf("/"); return k > 0 ? n.slice(0, k) : null; };
  const groupCount = new Map();
  const groupKey = (i, g) => (i.planet === HOME_PLANET ? g : `@${i.planet}/${g}`);
  for (const i of islands) { const g = i.kind === "raft" || i.kind === "empty" ? null : parentOf(i.path); if (g) groupCount.set(groupKey(i, g), (groupCount.get(groupKey(i, g)) ?? 0) + 1); }
  const groupOf = (i) => { const g = i.kind === "raft" || i.kind === "empty" ? null : parentOf(i.path); return g && groupCount.get(groupKey(i, g)) >= 2 ? g : null; };

  // ---- island summaries ----
  const outIslands = islands.map((i) => {
    const res = residents[i.id] ?? [];
    let activeAt = 0;
    const smoke = new Set();
    let flag = false;
    let busy = 0;
    for (const r of res) {
      activeAt = Math.max(activeAt, r.updatedAt);
      if (r.state === "waiting" || r.state === "working" || r.state === "error") busy++;
      if (r.state === "error" && r.house >= 0) smoke.add(r.house);
      if (r.state === "done") flag = true;
    }
    if (!activeAt && i.kind === "workspace") activeAt = wsIslands.find((w) => w.id === i.id)?.fallbackActive ?? 0;
    stats.islands[i.kind]++;
    if (i.kind === "raft") stats.raftResidents = res.length;
    const active7d = activeAt > 0 && now - activeAt < 7 * DAY;
    const style = i.kind === "raft" ? null : resolveStyle(i, islandStyles?.[i.id]);
    // (an empty world's one island is a small round one: nothing on it to give room to)
    const growth = { ...growthOf(i, res, style?.terrain ?? null, style && i.kind !== "empty" ? shapeOfStyle(style) : null), lively: active7d };
    return {
      id: i.id, kind: i.kind, title: i.title, wsl: i.wsl, path: i.path, workspaceId: i.workspaceId, slot: i.slot, planet: i.planet,
      residents: res.length, houses: housesOf(i), busy, activeAt, active7d,
      smokeHouses: [...smoke].sort((a, b) => a - b), flag, seed: hashString(i.id),
      growth, style, group: groupOf(i), order: i.order,
    };
  }).sort((a, b) => a.slot - b.slot);

  // ---- where islands sit, how big each planet is (M3b §5, §8.3): home, then the plugins' planets ----
  const sizeById = new Map(outIslands.map((i) => [i.id, i.growth.size]));
  const onEach = new Map([[HOME_PLANET, []], ...mods.map((p) => [p.id, []])]);
  for (const i of outIslands) onEach.get(i.planet).push(i);
  const dirs = {};
  const geometry = new Map();
  for (const [pid, list] of onEach) {
    const radius = planetRadius(list.map((i) => i.growth.size));
    const angular = (id) => (ISLAND_R0 * clampSize(sizeById.get(id) ?? 1) * SHORE) / radius;
    if (pid === HOME_PLANET) {
      // (home keeps every remembered direction, the other planets' ones too)
      Object.assign(dirs, placeIslands(list, { dirs: dirMemory, slots: slotMemory }, angular, 0.025 / radius).dirs);
      for (const i of list) i.dir = dirs[i.id];
    } else {
      const mem = {};
      for (const i of list) { const v = dirMemory?.[`@${pid}/${i.id}`]; if (v) mem[i.id] = v; }
      const placed = placeIslands(list, { dirs: mem }, angular, 0.025 / radius).dirs;
      for (const i of list) { i.dir = placed[i.id]; dirs[`@${pid}/${i.id}`] = i.dir; }
    }
    let islandsArea = 0;
    for (const i of list) { const r = ISLAND_R0 * clampSize(i.growth.size); islandsArea += Math.PI * r * r; }
    geometry.set(pid, { radius, islandsArea });
  }
  for (const i of outIslands) delete i.order;
  const planet = geometry.get(HOME_PLANET);
  const titleById = new Map(outIslands.map((i) => [i.id, i.title]));

  // ---- roster: islands in slot order, then who needs you first, then most recent ----
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const slotOf = new Map(outIslands.map((i) => [i.id, i.slot]));
  const STATE_ORDER = { waiting: 0, error: 1, done: 2, working: 3, idle: 4 };
  const roster = [];
  for (const [islandId, list] of Object.entries(residents)) {
    for (const r of list) {
      const p = peopleById.get(r.id);
      roster.push({
        id: r.id, name: r.name, title: r.title, islandId, islandTitle: titleById.get(islandId) ?? null,
        state: r.state, place: r.place, sub: false, parentId: null, line: r.line,
        bubble: p ? p.bubble : bubbleOf({ state: r.state, place: r.place, line: r.line, sub: false, activity: null }, summaries?.[r.id], ruleById.get(r.id)),
        updatedAt: r.updatedAt,
      });
    }
  }
  for (const p of people) {
    if (!p.sub && !p.free) continue;
    roster.push({
      id: p.id, name: p.name, title: p.title, islandId: p.islandId, islandTitle: titleById.get(p.islandId) ?? null,
      homeIslandId: p.homeIslandId ?? p.islandId,
      state: p.state, place: "outside", sub: p.sub, free: p.free === true, subState: p.subState ?? null,
      parentId: p.parentId, parentName: p.parentName ?? null, line: p.line, bubble: p.bubble, updatedAt: p.updatedAt,
    });
  }
  roster.sort((a, b) => (slotOf.get(a.islandId) ?? 99) - (slotOf.get(b.islandId) ?? 99)
    || (STATE_ORDER[a.state] ?? 9) - (STATE_ORDER[b.state] ?? 9) || b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));

  // ---- inbox ----
  const inbox = [];
  for (const [sid, st] of statusMap) {
    const pi = st?.pendingInteraction;
    if (!pi) continue;
    const row = byId[sid];
    let islandId = islandOfSession.get(sid) ?? null;
    if (!islandId && row?.origin === "subagent") {
      const root = rootOf(sid);
      islandId = root ? (islandOfSession.get(root) ?? null) : null;
    }
    if (!topSet.has(sid)) stats.pendingNotShown++;
    inbox.push({
      sessionId: sid, kind: pi.kind ?? "unknown", title: titleOf(row, sid), islandId, islandTitle: islandId ? (titleById.get(islandId) ?? null) : null,
      toolName: pi.toolName ?? null, reason: reasonOf(pi, resolveText),
      answerable: pi.kind === "approval" && typeof pi.answer === "function", interaction: pi,
    });
  }

  // ---- where to look first ----
  let attention = null;
  for (const reason of ["waiting", "error", "working"]) {
    const id = byState[reason][0];
    if (id) { attention = { islandId: topInfo.get(id).islandId, personId: id, reason }; break; }
  }
  if (!attention && outIslands.length) {
    const best = [...outIslands].sort((a, b) => (b.kind !== "raft") - (a.kind !== "raft") || b.activeAt - a.activeAt)[0];
    attention = { islandId: best.id, personId: null, reason: "recent" };
  }

  // ---- 已归档 (decision 66): archived conversations (not apprentices), newest first, for the
  // roster's list with 恢复; where they lived: their project's name, else their folder's ----
  const wsTitle = new Map(items.map((w) => [`ws:${w.workspaceId}`, w.title || baseName(w.path) || null]));
  const archivedList = [];
  for (const id of archived) {
    const row = byId[id];
    if (!row || typeof row !== "object" || row.origin === "subagent") continue;
    const ws = wsOfSession.get(id) ?? null;
    archivedList.push({
      id, title: titleOf(row, id), name: names?.[id] ?? null, updatedAt: row.updatedAt ?? 0, cwd: row.cwd ?? null,
      islandId: ws, place: (ws && wsTitle.get(ws)) || baseName(row.cwd) || null,
    });
  }
  archivedList.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));

  // ---- the planets, home first: their size and what goes on there (the planet switcher) ----
  const planets = [{ id: HOME_PLANET, name: HOME_NAME, icon: null, from: null, key: null }, ...mods.map((p) => ({ id: p.id, name: p.name, icon: p.icon, from: p.from, key: p.key }))]
    .map((p) => {
      const states = { working: 0, waiting: 0, error: 0, done: 0 };
      let projects = 0;
      for (const i of onEach.get(p.id)) {
        if (i.kind === "workspace" || i.kind === "auto") projects++;
        for (const r of residents[i.id] ?? []) if (r.state in states) states[r.state]++;
      }
      return { ...p, ...geometry.get(p.id), islands: projects, ...states };
    });

  return {
    islands: outIslands, people, residents, roster, inbox, counts, byState, attention, coldIds, needHistory,
    slotMemory: nextSlots, dirMemory: dirs, names: nextNames, freeAgentMemory: nextFreeMemory, planet, planets, empty, stats, archived: archivedList,
  };
}

// Pure helpers for the game HUD (docs/M3a-game.md §5): the words for states, the roster grouped by
// island with search and filters, the alerts list (通报栏), the finder's ranking and short times.
// No React and no DOM, so test/hud.test.js can run them on a real World.
import { STATE_HEX } from "../shared/rules.js";

/** What a person looks like in the HUD: the five states plus two kinds of idle. */
export const LOOK_HEX = { ...STATE_HEX, sleep: "#A3A8D6", home: "#8E97AE" };
export const WORD = { working: "干活", waiting: "请示", error: "出事", done: "交差", idle: "歇着", sleep: "睡觉", home: "在家" };
/** What a 请示 is about (docs/M3a-game.md §1). */
export const ASK_WORD = { approval: "请示", question: "有话问你", "plan-review": "交了计划" };
/** The filters above the roster: key, label. */
export const FILTERS = [["all", "全部"], ["need", "要我处理"], ["working", "干活"], ["idle", "歇着"]];

/**
 * Island order and island filters in 小人管理 (the groups): sort by the planet's order, the island's
 * size, the tokens its conversations wrote or how many conversations it has; filter by activity, where
 * it lives, level, house style, how it develops and whether it has had a makeover.
 */
export const ISLE_SORTS = [["planet", "默认"], ["recent", "最近"], ["size", "大小"], ["tokens", "token"], ["chats", "对话数"]];
export const NO_ISLE_FILTER = Object.freeze({ active: "all", place: "all", levels: [], styles: [], growth: "all", look: "all" });
/** How many island filters are set. */
export function isleFilterCount(f) {
  if (!f) return 0;
  return (f.active !== "all") + (f.place !== "all") + (f.levels?.length ? 1 : 0) + (f.styles?.length ? 1 : 0) + (f.growth !== "all") + (f.look !== "all");
}
/** Does island isl pass filter f? (an island the world does not list — a fallback group — passes) */
export function isleOk(isl, f) {
  if (!f || !isl || isl.growth === undefined) return true;
  if (f.active === "active" && !isl.active7d) return false;
  if (f.active === "quiet" && isl.active7d) return false;
  if (f.place === "win" && isl.wsl) return false;
  if (f.place === "wsl" && !isl.wsl) return false;
  const raft = isl.kind === "raft";
  if (f.levels?.length && (raft || !f.levels.includes(isl.growth?.level))) return false;
  if (f.styles?.length && (raft || !f.styles.includes(isl.style?.houseStyle))) return false;
  if (f.growth !== "all" && (raft || (isl.growth?.dev?.mode ?? "auto") !== f.growth)) return false;
  if (f.look === "custom" && !isl.style?.custom) return false;
  if (f.look === "default" && (raft || isl.style?.custom)) return false;
  return true;
}
/** The number an island is sorted by (and shown with), or null for the planet's order. */
export function isleMetric(isl, sort) {
  const g = isl?.growth;
  if (sort === "recent") return isl?.activeAt ?? 0; // the last time anyone there did something
  if (sort === "size") return g?.size ?? 0;
  if (sort === "tokens") return g?.totals?.tokens ?? 0;
  if (sort === "chats") return isl?.residents ?? 0;
  return null;
}
const NEED = new Set(["waiting", "error", "done"]);
/** Who needs you first, then who works, then the rest. */
const RANK = { waiting: 0, error: 1, done: 2, working: 3, idle: 4 };

/** 'working' | 'waiting' | 'error' | 'done' | 'idle' | 'sleep' | 'home' for a roster entry or person view. */
export function lookOf(e) {
  if (!e) return "idle";
  if (e.state && e.state !== "idle") return e.state;
  if (e.place === "indoors" || e.outdoor === false) return "home";
  if (e.place === "sleeping") return "sleep";
  return "idle";
}

/** The state word: 干活 / 请示 (有话问你, 交了计划) / 出事 / 交差 / 歇着 / 睡觉 / 在家. */
export function wordOf(e, inboxItem = null) {
  const k = lookOf(e);
  if (k === "waiting" && inboxItem) return ASK_WORD[inboxItem.kind] ?? WORD.waiting;
  return WORD[k];
}

/** Harness words that can still come out of the model's one-liners, in game words. */
export function gameText(s) {
  if (typeof s !== "string") return s;
  return s;
}

const norm = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "");

/** Does a roster entry match the search text (name, task, island, original master)? */
export function matches(e, query) {
  const q = norm(query);
  if (!q) return true;
  return [e.name, e.title, e.islandTitle, e.parentName, e.free ? "自由人" : null].some((s) => typeof s === "string" && s.toLowerCase().includes(q));
}

export function passesFilter(e, filter) {
  switch (filter) {
    case "need": return NEED.has(e.state);
    case "working": return e.state === "working";
    case "idle": return e.state === "idle";
    default: return true;
  }
}

/** How many entries each filter keeps (apprentices included). */
export function filterCounts(world) {
  const out = { all: 0, need: 0, working: 0, idle: 0 };
  for (const e of world?.roster ?? []) {
    out.all++;
    for (const f of ["need", "working", "idle"]) if (passesFilter(e, f)) out[f]++;
  }
  return out;
}

/**
 * The roster as the 小人管理 panel shows it: one group per island (slot order), each with
 * { id, title, kind, total, outside, need, rows, home, expanded, homeOpen }.
 *   rows: [{ entry, subs, context }] — masters with their apprentices under them; `context` is a
 *         master shown only because an apprentice matched;
 *   home: the same for 在家 people (indoors and idle), folded into 「在家 n 人」 unless searching.
 * Islands with nothing left after search / filter are left out.
 * open / homeOpen: { [islandId]: boolean } — what the user toggled (else: open if someone there is out).
 */
export function rosterGroups(world, { query = "", filter = "all", open = {}, homeOpen = {}, sort = "planet", desc = true, isles = null } = {}) {
  const q = norm(query);
  const masters = new Map();
  const subsOf = new Map();
  const freeAll = [];
  for (const e of world?.roster ?? []) {
    if (e.free) {
      freeAll.push(e);
    } else if (e.sub) {
      if (!subsOf.has(e.parentId)) subsOf.set(e.parentId, []);
      subsOf.get(e.parentId).push(e);
    } else {
      if (!masters.has(e.islandId)) masters.set(e.islandId, []);
      masters.get(e.islandId).push(e);
    }
  }
  // every planet's islands (docs/mod-api.md 「多星球」): the planet shown first, then the others in the
  // switcher's order; a group on another planet says which (planetName)
  const shownPlanet = world?.planetId ?? "home";
  const planetAt = new Map((world?.planets ?? []).map((p, i) => [p.id, i]));
  const planetName = new Map((world?.planets ?? []).map((p) => [p.id, p.name]));
  const islands = [...(world?.allIslands ?? world?.islands ?? [])];
  if (planetAt.size > 1) {
    const rank = (i) => ((i.planet ?? "home") === shownPlanet ? -1 : planetAt.get(i.planet ?? "home") ?? 0);
    const at = new Map(islands.map((i, k) => [i.id, k]));
    islands.sort((a, b) => rank(a) - rank(b) || at.get(a.id) - at.get(b.id));
  }
  for (const id of masters.keys()) if (!islands.some((i) => i.id === id)) islands.push({ id, title: masters.get(id)[0]?.islandTitle ?? "岛", kind: "auto" });
  const groups = [];
  for (const isl of islands) {
    const list = masters.get(isl.id) ?? [];
    if (!list.length) continue;
    if (!isleOk(isl, isles)) continue;
    const rows = [];
    const home = [];
    for (const e of list) {
      const subs = subsOf.get(e.id) ?? [];
      const selfOk = passesFilter(e, filter) && matches(e, q);
      const subOk = subs.filter((s) => passesFilter(s, filter) && (matches(s, q) || (q && matches(e, q))));
      if (!selfOk && !subOk.length) continue;
      const row = { entry: e, subs: subOk, context: !selfOk };
      if (lookOf(e) === "home" && !subOk.length && !q) home.push(row);
      else rows.push(row);
    }
    if (!rows.length && !home.length) continue;
    const out = list.some((e) => e.state !== "idle" || e.place !== "indoors") || list.some((e) => (subsOf.get(e.id) ?? []).length);
    const filtered = Boolean(q) || filter !== "all";
    const planet = isl.planet ?? "home";
    groups.push({
      id: isl.id, title: isl.title, kind: isl.kind, metric: isleMetric(isl, sort),
      planetName: planet !== shownPlanet ? planetName.get(planet) ?? null : null,
      total: list.length,
      outside: list.filter((e) => e.place !== "indoors").length,
      need: list.filter((e) => NEED.has(e.state)).length,
      rows, home,
      expanded: filtered ? true : (open[isl.id] ?? out),
      homeOpen: q ? true : homeOpen[isl.id] === true,
    });
  }
  // (the planet's order unless sorted; the raft last either way; ties keep the planet's order)
  if (sort !== "planet") {
    const at = new Map(groups.map((g, i) => [g.id, i]));
    groups.sort((a, b) => (a.kind === "raft") - (b.kind === "raft") || (desc ? b.metric - a.metric : a.metric - b.metric) || at.get(a.id) - at.get(b.id));
  }
  // Free agents («大肥鱼»): shown in their own group at the bottom of the roster
  if (freeAll.length && isleFilterCount(isles) === 0) {
    const freeOk = freeAll.filter((e) => passesFilter(e, filter) && matches(e, q));
    if (freeOk.length) {
      const filtered = Boolean(q) || filter !== "all";
      groups.push({
        id: "__free__", title: "自由人", kind: "free", metric: 0,
        total: freeAll.length, outside: freeAll.length, need: 0,
        rows: freeOk.map((e) => ({ entry: e, subs: [], context: false })),
        home: [],
        expanded: filtered ? true : (open.__free__ ?? true),
        homeOpen: false,
      });
    }
  }
  return groups;
}

const byIdCache = new WeakMap();
/** Roster entry by session id (memoised per World). */
export function rosterById(world) {
  if (!world) return new Map();
  let m = byIdCache.get(world);
  if (!m) {
    m = new Map((world.roster ?? []).map((e) => [e.id, e]));
    byIdCache.set(world, m);
  }
  return m;
}

/** One line for what a 请示 asks: DSH's reason, else the tool, else what to do. */
export function askText(it) {
  if (!it) return "";
  if (it.kind === "question") return it.reason ?? "有话问你，要在交谈里回答";
  if (it.kind === "plan-review") return it.reason ?? "交了计划，要在交谈里看";
  return it.reason ?? (it.toolName ? `要用 ${it.toolName}` : "等你发话");
}

/**
 * Everything that needs you, one card each: 请示 (the inbox) > 出事 > 交差, newest first in each.
 * → [{ key, kind: 'ask'|'error'|'report', state, id, name, title, islandTitle, word, text, since, item }]
 */
export function alertsOf(world) {
  if (!world) return [];
  const ix = rosterById(world);
  const asks = [];
  for (const it of world.inbox ?? []) {
    const e = ix.get(it.sessionId);
    asks.push({
      key: `ask|${it.sessionId}|${it.kind}`, kind: "ask", state: "waiting", id: it.sessionId,
      name: e?.name ?? it.title, title: it.title, islandTitle: it.islandTitle ?? e?.islandTitle ?? null,
      word: ASK_WORD[it.kind] ?? WORD.waiting, text: askText(it), since: e?.updatedAt ?? null, item: it, sub: e?.sub === true,
    });
  }
  asks.sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
  const out = [...asks];
  for (const [state, kind, fallback] of [["error", "error", "上一轮出错了"], ["done", "report", "做完了，等你验收"]]) {
    for (const id of world.byState?.[state] ?? []) {
      const e = ix.get(id);
      if (!e) continue;
      out.push({
        key: `${kind}|${id}`, kind, state, id, name: e.name, title: e.title, islandTitle: e.islandTitle,
        word: WORD[state], text: gameText(e.bubble?.text ?? fallback), since: e.updatedAt ?? null, item: null, sub: false,
      });
    }
  }
  return out;
}

/** Space: the alert after the one last visited (wraps; the first when that one is gone). */
export function nextAlertIndex(alerts, lastKey) {
  if (!alerts.length) return -1;
  const i = alerts.findIndex((a) => a.key === lastKey);
  return i < 0 ? 0 : (i + 1) % alerts.length;
}

/**
 * 找人: roster entries ranked for the typed text. Name starts with it > name has it > task > island;
 * then who needs you first; then the most recent. Empty text: who needs you, who works, the rest.
 */
export function finderResults(world, query, limit = 40) {
  const q = norm(query);
  const scored = [];
  for (const e of world?.roster ?? []) {
    let s = 0;
    if (q) {
      const name = (e.name ?? "").toLowerCase();
      if (name.startsWith(q)) s = 0;
      else if (name.includes(q)) s = 1;
      else if ((e.title ?? "").toLowerCase().includes(q)) s = 2;
      else if ((e.islandTitle ?? "").toLowerCase().includes(q)) s = 3;
      else continue;
    }
    scored.push({ e, s });
  }
  scored.sort((a, b) => a.s - b.s || (RANK[a.e.state] ?? 9) - (RANK[b.e.state] ?? 9)
    || (a.e.place === "indoors") - (b.e.place === "indoors") || (b.e.updatedAt ?? 0) - (a.e.updatedAt ?? 0));
  return scored.slice(0, limit).map((x) => x.e);
}

/** "刚刚" / "3 分钟" / "2 小时" / "4 天": how long someone has been waiting. */
export function waitText(ms) {
  if (!Number.isFinite(ms)) return "";
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时`;
  return `${Math.floor(h / 24)} 天`;
}

const WORK_DOING = {
  edit: "在工地干活", run: "在操控机器", read: "在看书", search: "举着放大镜找东西", web: "在守天线",
  agent: "在指挥子代理", think: "托着腮想事情", other: "在搬东西",
};
const IDLE_DOING = { stroll: "在散步", fish: "在钓鱼", sit: "坐着歇会儿", doze: "在门口睡觉" };

/**
 * 「现在在干什么」 for the unit panel. person: the outdoor World person (or null), v: lookup.personView,
 * item: the inbox item when 请示.
 */
export function doingText(v, person, item) {
  if (!v) return "";
  if (v.free) return IDLE_DOING[person?.activity] ? `${IDLE_DOING[person.activity]} · 自由人到处逛` : "自由人 · 在世界里到处逛";
  if (v.sub) {
    if (v.subState === "home" || person?.subState === "home") return "在主代理家附近歇着";
    return v.state === "working" ? "跟着主代理干活" : "在等主代理";
  }
  switch (v.state) {
    case "waiting":
      if (item?.kind === "question") return "在码头举手，有话问你";
      if (item?.kind === "plan-review") return "在码头举手，交了计划等你看";
      return "在码头举手，等你准不准";
    case "working": {
      const what = WORK_DOING[person?.activity] ?? "在干活";
      const line = gameText(v.line);
      return line ? `${what} · ${line}` : what;
    }
    case "error": return "房子冒烟了，在门前着急";
    case "done": return "在广场插旗，等你验收";
    default:
      if (!v.outdoor) return gameText(v.line) || "在家，没出门";
      return `${IDLE_DOING[person?.activity] ?? "在岛上溜达"}${v.line ? ` · ${gameText(v.line).replace(/^(歇着|睡觉) · /, "")}` : ""}`;
  }
}

/** The world's clock for the top bar: "22:40" and 清晨 / 白天 / 黄昏 / 夜. */
export function clockOf(hour) {
  const h = ((Number.isFinite(hour) ? hour : 12) % 24 + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.min(59, Math.round((h - hh) * 60));
  const phase = h >= 5 && h < 7 ? "清晨" : h >= 7 && h < 17 ? "白天" : h >= 17 && h < 19 ? "黄昏" : "夜";
  return { text: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`, phase, night: phase === "夜" || phase === "黄昏" };
}

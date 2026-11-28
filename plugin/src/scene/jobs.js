// M3a: what people do, in turns (docs/M3a-game.md §3). Pure functions of (id, activity, time).
//
// A working person's tool family (person.activity) has 2–3 jobs; every 20–30 s (period and phase from
// hash(id), so a crowd never switches together) they move on to the next one and walk to its place.
// Idle people (activity stroll / fish / sit, the model's starting point) go through the idle list
// every 30–60 s. A job whose station is missing or taken is skipped (the scene tries the next one).
import { hashString } from "../shared/rules.js";

/**
 * pose / prop for the character layer, `pool`: where on the island (islands.js spots; a station
 * kind means one of that station's slots), `station`: only at that station (no fallback spot).
 */
export const JOBS = {
  // M1's jobs (workshop yard, shore)
  hammer: { pose: "hammer", prop: "hammer", pool: "workshop", label: "砌墙" },
  type: { pose: "type", prop: "terminal", pool: "workshop", label: "敲命令" },
  read: { pose: "read", prop: "book", pool: "workshop", label: "看书" },
  lookout: { pose: "lookout", prop: "magnifier", pool: "shore", label: "举放大镜" },
  antenna: { pose: "stand", prop: "antenna", pool: "workshop", label: "守天线" },
  wave: { pose: "wave", prop: null, pool: "workshop", label: "指挥" },
  think: { pose: "think", prop: null, pool: "workshop", label: "踱步想事" },
  carry: { pose: "carry", prop: "box", pool: "workshop", label: "搬箱子" },
  // M3a work at the stations
  build: { pose: "build", prop: "hammer", pool: "site", station: true, label: "盖房子" },
  code: { pose: "code", prop: null, pool: "desk", station: true, label: "写程序" },
  operate: { pose: "operate", prop: null, pool: "machine", station: true, label: "操控机器" },
  blueprint: { pose: "blueprint", prop: null, pool: "blueprint", station: true, label: "看图纸" },
  telescope: { pose: "telescope", prop: null, pool: "telescope", station: true, label: "望远镜" },
  whiteboard: { pose: "whiteboard", prop: "marker", pool: "whiteboard", station: true, label: "画计划" },
  radio: { pose: "radio", prop: "radio", pool: "workshop", label: "收音机" },
  // M3b-2: work at the island's specialty buildings (only where the island has one)
  craft: { pose: "hammer", prop: "hammer", pool: "yard", station: true, label: "工坊干活" },
  tend: { pose: "operate", prop: null, pool: "engine", station: true, label: "看管机器" },
  study: { pose: "read", prop: "book", pool: "library", station: true, label: "图书馆看书" },
  observe: { pose: "telescope", prop: null, pool: "observatory", station: true, label: "天文台观测" },
  broadcast: { pose: "radio", prop: "radio", pool: "radioHut", station: true, label: "电台收发" },
  muster: { pose: "wave", prop: null, pool: "guild", station: true, label: "公会派活" },
  // idle
  stroll: { pose: "walk", prop: null, pool: "loop", label: "散步" },
  fish: { pose: "fish", prop: "rod", pool: "shore", label: "钓鱼" },
  sit: { pose: "sit", prop: null, pool: "sit", label: "坐着" },
  sweep: { pose: "sweep", prop: "broom", pool: "sit", label: "扫地" },
  water: { pose: "water", prop: "can", pool: "flowers", station: true, label: "浇花" },
  stretch: { pose: "stretch", prop: null, pool: "sit", label: "伸懒腰" },
  stargaze: { pose: "stargaze", prop: null, pool: "sit", night: true, label: "看星星" },
  chat: { pose: "chat", prop: null, pool: "chat", pair: true, label: "聊天" },
  treeRead: { pose: "read", prop: "book", pool: "tree", label: "树下看书" },
  // M4: the island's own leisure place (L.leisure: the arcade, the go table, the tavern…); its pose
  // and prop come from the place (leisure.js), assign.js picks one with room (pairs need a mate)
  leisure: { pose: "sit", prop: null, pool: "leisure", label: "休闲" },
  // asleep (doze): at the door, or under a tree
  sleepDoor: { pose: "sleep", prop: null, pool: "door", label: "睡觉" },
  sleepTree: { pose: "sleep", prop: null, pool: "tree", label: "树下睡觉" },
};

/**
 * The work places' own effects, by the island's house style (orrery #7 gives each style its own
 * stations): steam only rises from a steam machine, a code screen pops up only at a modern desk
 * (a scribe's desk or a water wheel must not). No style known: as before (both).
 */
const STEAM_LOOKS = new Set(["steampunk"]);
const SCREEN_LOOKS = new Set(["cyberpunk", "research", "outpost"]);
/** Flipped by orrery #7 together with the styled stations (until then every style has the old ones). */
export const STATION_LOOKS_READY = true;
export function stationFx(look) {
  if (!look || !STATION_LOOKS_READY) return { steam: true, screen: true };
  return { steam: STEAM_LOOKS.has(look), screen: SCREEN_LOOKS.has(look) };
}

/** tool family → jobs, in turn */
export const WORK_TURNS = {
  edit: ["build", "craft", "code", "hammer"],
  run: ["operate", "tend", "type"],
  read: ["read", "study", "blueprint"],
  search: ["lookout", "observe", "telescope"],
  web: ["antenna", "broadcast", "radio"],
  agent: ["wave", "muster", "whiteboard"],
  think: ["think", "whiteboard"],
  other: ["carry", "hammer", "type"],
};
/** idle activities, in turn; a person starts at the model's activity (stroll / fish / sit) */
export const IDLE_TURNS = ["stroll", "fish", "sit", "leisure", "sweep", "water", "stretch", "stargaze", "chat", "leisure", "treeRead"];
/** free agents («大肥鱼»): wander around and visit leisure facilities like lively NPCs */
export const FREE_TURNS = ["leisure", "stroll", "leisure", "chat", "fish", "sit", "water", "stretch", "treeRead"];
const IDLE_START = { stroll: 0, fish: 1, sit: 2 };

export const WORK_PERIOD = [20, 30];
export const IDLE_PERIOD = [30, 60];

/** Period (s) and phase (s) of someone's turns, from hash(id). */
export function turnClock(id, [lo, hi]) {
  const h = hashString(`turns:${id}`);
  const period = lo + ((h % 1000) / 1000) * (hi - lo);
  const phase = (((h >>> 10) % 1000) / 1000) * period;
  return { period, phase };
}

/** How many turns someone has had by time t (seconds). */
export function turnIndex(id, t, range) {
  const { period, phase } = turnClock(id, range);
  return Math.floor((t + phase) / period);
}

/**
 * The jobs to try for a person at time t (seconds, wall clock), the current one first, then the rest
 * of the turn in order. `night`: stargazing is only offered at night. `since` (seconds): when the idle
 * person was last active, so the first idle turn is the model's activity.
 */
export function jobsFor(person, t, { night = false } = {}) {
  const a = person.activity;
  if (a === "help" || a === "sub-home") return null; // sub-agent standing by parent or resting at master's house
  if (person.state === "working" || WORK_TURNS[a]) {
    const list = WORK_TURNS[a] ?? WORK_TURNS.other;
    const k = turnIndex(person.id, t, WORK_PERIOD);
    return rotate(list, k);
  }
  if (a === "doze") return hashString(`doze:${person.id}`) % 2 ? ["sleepTree", "sleepDoor"] : ["sleepDoor"];
  if (person.free) {
    if (night) return ["sleepDoor", "stargaze", "sit"];
    const k = turnIndex(person.id, t, IDLE_PERIOD);
    return rotate(FREE_TURNS, k);
  }
  // (waiting for the player — 请示, 有话问你, 交差 — they no longer stand at the dock or on the plaza
  // waiting: they go on with the idle turns, and the bubble and badge over them do the reminding. The
  // user: 「让等你回答的小人直接去看别的事情，只靠气泡提醒就行了」. 出事 still panics at the door.)
  if (a === "waiting" || a === "done") {
    const list = IDLE_TURNS.filter((j) => night || !JOBS[j].night);
    return rotate(list, turnIndex(person.id, t, IDLE_PERIOD));
  }
  if (a in IDLE_START) {
    const list = IDLE_TURNS.filter((j) => night || !JOBS[j].night);
    const since = Number.isFinite(person.updatedAt) ? person.updatedAt / 1000 : 0;
    const { period, phase } = turnClock(person.id, IDLE_PERIOD);
    // the first turn after they stopped is their own activity; it comes round every list.length turns
    const k = Math.max(0, Math.floor((t - since + phase) / period));
    const start = list.indexOf(IDLE_TURNS[IDLE_START[a]]);
    return rotate(list, start + k);
  }
  return null; // error, helping: no turns
}

function rotate(list, k) {
  const n = list.length;
  const i = ((k % n) + n) % n;
  return [...list.slice(i), ...list.slice(0, i)];
}

/** A key that changes exactly when someone's current turn changes (cheap to compare every second). */
export function turnKey(person, t, opts) {
  const j = jobsFor(person, t, opts);
  return j ? j[0] : "";
}

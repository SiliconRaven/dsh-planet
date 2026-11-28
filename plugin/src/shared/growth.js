/**
 * How an island grows (docs/M3b-world.md §3, §5, §8.2). Shared by the model (what an island is) and
 * the scene (how big it is drawn, how big the planet must be), so both always agree.
 */
import { toolFamily } from "./rules.js";

/** Development levels: points needed, name, what the scene unlocks at that level (M3b §3.2). */
export const LEVELS = [
  { level: 1, name: "营地", min: 0 },
  { level: 2, name: "村落", min: 30 },
  { level: 3, name: "村庄", min: 150 },
  { level: 4, name: "小镇", min: 500 },
  { level: 5, name: "城镇", min: 1500 },
  { level: 6, name: "城市", min: 4000 },
];

/**
 * Three things grow an island, each its own way (docs/M3b-world.md §13):
 *   how much its conversations wrote (the model's output tokens) → its level, the infrastructure;
 *   how big its project is (files)                               → its size;
 *   how many conversations it has                                → its homes.
 */
/** Output tokens worth one development point (about a page of text). */
export const TOKENS_PER_POINT = 2000;
/** Development points from the tokens an island's conversations wrote. */
export function devPoints({ tokens = 0 } = {}) {
  const w = Number.isFinite(tokens) ? Math.max(0, tokens) : 0;
  return Math.round(w / TOKENS_PER_POINT);
}
/**
 * The output tokens of a conversation whose count is not known (the host half older than the token
 * count, or agent-pulse's projection): an estimate from its turns and tool calls.
 */
export function estimateTokens({ turns = 0, tools = 0 } = {}) {
  const t = Number.isFinite(turns) ? Math.max(0, turns) : 0;
  const k = Number.isFinite(tools) ? Math.max(0, tools) : 0;
  return Math.round(t * 3000 + k * 300);
}

/** { level, name, min, next } — next: points still needed for the next level, null at the top. */
export function levelOf(points) {
  const p = Number.isFinite(points) ? points : 0;
  let cur = LEVELS[0];
  for (const l of LEVELS) if (p >= l.min) cur = l;
  const up = LEVELS[cur.level] ?? null;
  return { level: cur.level, name: cur.name, min: cur.min, next: up ? up.min - p : null };
}

/** The level by number (manual development): { level, name, min, next: null } */
export function levelAt(level) {
  const l = LEVELS[Math.min(LEVELS.length, Math.max(1, Math.round(Number(level) || 1))) - 1];
  return { level: l.level, name: l.name, min: l.min, next: null };
}

/**
 * How an island develops, the player's choice per island (docs/M3b-world.md §13):
 *   mode   "auto": from the tokens its conversations wrote × mult; "manual": `level` as set
 *   mult   growth multiplier: points × mult, so a higher one needs fewer tokens for the same level
 */
export const GROWTH_MULTS = [0.5, 1, 2, 4, 8];
/** the player's island size slider: x the size the island's content gives it */
export const SIZE_K_MIN = 0.75, SIZE_K_MAX = 1.5;
/** how far the slider may shrink an island with this many homes: 0.75 for two, 1 from twelve (every home must fit) */
export const sizeKFloor = (homes) => Math.min(1, Math.max(SIZE_K_MIN, SIZE_K_MIN + 0.025 * ((Number(homes) || 0) - 2)));
/** shapes with less land inside their reach than a round island (terrain.js SILHOUETTES): drawn this much bigger */
export const SHAPE_ROOM = Object.freeze({ round: 1, oval: 1.12, kidney: 1.08, peanut: 1.1, clover: 1.1, tail: 1.08, ragged: 1.1 });
export const DEFAULT_GROWTH = Object.freeze({ mode: "auto", mult: 1, level: null, sizeK: 1 });
export function normGrowth(g) {
  if (!g || typeof g !== "object") return DEFAULT_GROWTH;
  const mode = g.mode === "manual" ? "manual" : "auto";
  const mult = GROWTH_MULTS.includes(g.mult) ? g.mult : 1;
  const level = Number.isInteger(g.level) && g.level >= 1 && g.level <= LEVELS.length ? g.level : null;
  const sizeK = Number.isFinite(g.sizeK) ? Math.round(Math.min(SIZE_K_MAX, Math.max(SIZE_K_MIN, g.sizeK)) * 20) / 20 : 1;
  return { mode, mult, level: mode === "manual" ? level ?? 1 : level, sizeK };
}

export const MAX_HOUSES = 18;
/**
 * Homes for n conversations: one each for the first four, then one per two up to twelve, then one
 * per three (a town looks lived in from the start and keeps growing, as fast as its land does):
 * 1→2, 4→4, 6→5, 8→6, 12→8, 18→10, 24→12, 30→14, at most 18 (from 40). An island with somebody on
 * it has two at least; an empty one, one.
 */
export function housesOf(n) {
  const k = Math.max(0, Math.round(Number(n) || 0));
  if (!k) return 1;
  const h = k <= 4 ? k : k <= 12 ? 4 + Math.ceil((k - 4) / 2) : 8 + Math.ceil((k - 12) / 3);
  return Math.max(2, Math.min(MAX_HOUSES, h));
}

/**
 * Dynamic max storeys for city-style towers (cyberpunk): scales with island size so towers stay
 * proportional to island radius (r ≈ 0.2 * size, 16F ≈ 1.0 planet units):
 *   size ~1.0–1.3 -> 8–10F, size ~1.6 -> 11–13F, size >= 2.0 -> 14–16F (at lv 6).
 * Monotonically non-decreasing across levels 1..6 for growth stability.
 */
export function cyberMaxFloors(size = 1.6, level = 6) {
  const s = clampSize(Number.isFinite(size) ? size : 1.6);
  const lv = Math.max(1, Math.min(6, Math.round(Number(level) || 1)));
  // (2026-11-27: the first cut, 8 + 6.7 a size unit, put 12-storey towers on an island of 8 conversations;
  // the island view was all tower walls and the people were lost. The AI city the user liked stands about
  // two thirds of its island's radius and looks tall because its towers are slender. A storey is 57.6 mm,
  // the radius 0.2 × size: the tallest tower now about one radius, 5 storeys on a plain island, 9 at most.)
  const lv6Cap = Math.max(5, Math.min(9, Math.round(1.5 + 2.6 * s)));
  if (lv <= 1) return Math.min(2, lv6Cap);
  const lvScale = [0.16, 0.30, 0.46, 0.64, 0.82, 1.0][lv - 1];
  return Math.max(2, Math.min(lv6Cap, Math.round(lv6Cap * lvScale)));
}

/** Floors of a house from its longest resident conversation (output tokens) and the island's level. */
export function floorsOf(maxTokens, level, opts = null) {
  const isCity = opts?.look === "cyberpunk";
  const top = isCity ? cyberMaxFloors(opts?.size ?? 1.6, level) : (level >= 6 ? 4 : 3);
  let f = 1;
  if (maxTokens > 150000) f++;
  if (maxTokens > 600000) f++;
  if (level >= 6) f++;
  if (isCity && level >= 2) {
    if (maxTokens > 1200000) f++;
    if (maxTokens > 2400000) f++;
  }
  return Math.min(top, f);
}

/**
 * Island size factor from the people who live there (conversations): fast at first, then ever more
 * slowly — 1.0 empty, ~1.25 at 1, ~1.7 at 4, ~1.86 at 6, ~2.1 at 10, ~2.5 at 20, ~2.7 at 30, ~2.9 at
 * 40 (it was √((n + 2) / 5): 1.26 at 6). A handful of conversations is already a little town: a home
 * each, the style's own buildings round them.
 */
export function islandSize(n) {
  return 1 + 0.62 * Math.log(1 + Math.max(0, Number(n) || 0) / 2);
}
/**
 * Island size from its project: 1.0 for an empty folder, ~1.5 at 100 files, ~1.8 at 300, ~1.9 at
 * 500, ~2.2 at 2 000, ~2.6 at 10 000 (it grows ever more slowly: a big repository is not a continent).
 */
export function projectSize(files) {
  return 1 + 0.55 * Math.log10(1 + Math.max(0, Number(files) || 0) / 12);
}
/**
 * Terrains whose main island takes less of the island's room (an archipelago spreads its land over
 * islets, terrain.js): drawn this much bigger, so its town has about the land of any other.
 */
export const TERRAIN_ROOM = Object.freeze({ archipelago: 1.15 });
/**
 * The size an island is drawn at: its project's (files known) and its people's together — a soft
 * maximum of the two (the 4-norm), so the bigger one sets it and the other still adds a little: an
 * island keeps growing as it is used even when its repository is big. Files unknown: its people's.
 * × its terrain's TERRAIN_ROOM.
 */
export function islandSizeOf({ files = null, conversations = 0, apprentices = 0, terrain = null, level = null, sizeK = 1, shape = null } = {}) {
  // (2026-11-27: the size follows what stands on the island, its homes and its level, and the project
  // only adds a little. It used to be the bigger of the project's and the people's, and a big
  // repository with a few conversations was a big island with a ring of houses round an empty middle.)
  const homes = (conversations > 0 ? housesOf(conversations) : 0) + 0.25 * Math.max(0, apprentices);
  const k = (TERRAIN_ROOM[terrain] ?? 1) * (SHAPE_ROOM[shape] ?? 1);
  const proj = Number.isFinite(files) ? Math.min(PROJECT_BONUS, 0.06 * (projectSize(files) - 1)) : 0;
  const player = Number.isFinite(sizeK) ? Math.min(SIZE_K_MAX, Math.max(sizeKFloor(homes), sizeK)) : 1;
  return contentSize(homes, level) * (1 + proj) * k * player;
}

/**
 * The size islands had before 2026-11-27 (the bigger of the project's and the people's, a soft
 * maximum): the continent mode cuts a region's blocks from it, so its maps stay as they were.
 */
export function regionSizeOf({ files = null, conversations = 0, apprentices = 0, terrain = null } = {}) {
  const people = conversations + 0.5 * Math.max(0, apprentices);
  const room = islandSize(people);
  const k = TERRAIN_ROOM[terrain] ?? 1;
  if (!Number.isFinite(files)) return room * k;
  const p = projectSize(files);
  return Math.pow(p ** 4 + room ** 4, 1 / 4) * k;
}

/** the most a big project adds to an island's size */
export const PROJECT_BONUS = 0.08;
/**
 * The size an island's content needs, from its homes: 1.0 for none, ~1.57 for five, ~1.67 for seven,
 * ~1.79 for ten, ~1.91 for fourteen, ~2.0 for eighteen. Not from the level: the planner cuts its lots
 * the same at every level (a level-up must not move a building), so a camp needs a city's room, and
 * an island that grew with its level would shift. `level` is kept for callers and ignored.
 * Measured on the presets (2026-11-27): every home fits on every preset; bigger leaves the middle empty.
 */
export function contentSize(homes, level = null) { // eslint-disable-line no-unused-vars
  const h = Math.max(0, Number(homes) || 0);
  return 1 + 0.4 * Math.log(1 + h / 1.6);
}

/**
 * Island radius in planet units at size 1. The scene draws islands as ISLAND_R0 × size (clamped by
 * ISLAND_SIZE_MIN / MAX); the planet radius below uses the same numbers.
 */
export const ISLAND_R0 = 0.2;
export const ISLAND_SIZE_MIN = 0.85;
export const ISLAND_SIZE_MAX = 3;
export const clampSize = (s) => Math.min(ISLAND_SIZE_MAX, Math.max(ISLAND_SIZE_MIN, s));

/** Share of the planet's surface islands may cover before the planet grows. */
export const COVER = 0.25;
/** An island's land (its beach included) reaches at most this × its radius (the room the model leaves). */
export const ISLAND_SHORE = 1.35;
/**
 * The biggest island's angular radius on the planet (beach included), at most: the island bends with
 * the planet (docs/M3b-world.md §12), and one that covers more than this looks glued on, not part of it.
 */
export const MAX_ISLAND_ANGLE = 0.28;
/** The smallest planet: a world of a few small islands is not mostly empty sea. */
export const PLANET_R_MIN = 0.8;
/**
 * Planet radius, the largest of:
 *   - PLANET_R_MIN;
 *   - room for every island: their total area stays under COVER of the surface,
 *     area_i = π (R0·size_i)², surface = 4π R²  →  R = R0 · √(Σ size² / (4·COVER));
 *   - the biggest island's land (R0 · size · ISLAND_SHORE, measured flat on its tangent plane) seen
 *     from the centre at no more than MAX_ISLAND_ANGLE: R = reach / sin(MAX_ISLAND_ANGLE).
 */
export function planetRadius(sizes) {
  let s2 = 0, top = 0;
  for (const s of sizes) { const c = clampSize(s); s2 += c * c; top = Math.max(top, c); }
  const byArea = ISLAND_R0 * Math.sqrt(s2 / (4 * COVER));
  const byAngle = top ? (ISLAND_R0 * top * ISLAND_SHORE) / Math.sin(MAX_ISLAND_ANGLE) : 0;
  return Math.max(PLANET_R_MIN, byArea, byAngle);
}

/** What a tool family builds on an island (M3b §3.4); ask / other build nothing of their own. */
export const SPECIALTY_OF = { edit: "workshop", run: "machine", read: "library", search: "observatory", web: "radio", agent: "guild" };
export const SPECIALTY_NAMES = { workshop: "工坊区", machine: "机械区", library: "图书馆", observatory: "天文台", radio: "电台", guild: "公会大厅" };

/**
 * Specialties from tool counts per family ({ edit: 12, run: 3, … }) or per tool name
 * ({ str_replace_editor: 12, bash: 3 } — mapped through toolFamily): [{ kind, share }], largest first.
 */
export function specialtyOf(tools) {
  const by = {};
  let total = 0;
  for (const [k, v] of Object.entries(tools ?? {})) {
    if (!Number.isFinite(v) || v <= 0) continue;
    const fam = SPECIALTY_OF[k] ? k : toolFamily(k);
    const kind = SPECIALTY_OF[fam];
    if (!kind) continue;
    by[kind] = (by[kind] ?? 0) + v;
    total += v;
  }
  if (!total) return [];
  return Object.entries(by).map(([kind, v]) => ({ kind, share: v / total })).sort((a, b) => b.share - a.share || (a.kind < b.kind ? -1 : 1));
}

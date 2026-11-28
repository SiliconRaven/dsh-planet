// Pure helpers for the island growth info and the 改造 panel (docs/M3b-world.md §3, §4, §10): the
// level and progress texts, how the points are made, the top specialties, which preset an island
// wears, toggling 点缀, level-up detection, and the icon / colour tables the panel draws with.
// No React and no DOM, so test/island-ui.test.js can run them.
import { LEVELS, SPECIALTY_NAMES, TOKENS_PER_POINT, devPoints } from "../shared/growth.js";
import { BIOMES, EXTRAS, HOUSE_STYLES, PRESETS, TERRAINS } from "../shared/styles.js";

/** At most this many 点缀 on one island (resolveStyle keeps the first 6). */
export const MAX_EXTRAS = 6;
/** localStorage: islandId → the highest level seen, for the level-up notice. */
export const LEVELS_KEY = "dsh-planet:levels:v1";

const num = (v) => (Number.isFinite(v) ? Math.max(0, v) : 0);

/** 「Lv.4 小镇」 */
export const levelText = (g) => (g ? `Lv.${g.level} ${g.levelName}` : "");

/**
 * Progress towards the next level: { pct (0–1), text, top, nextName }.
 * text: 「再 120 点升到 城镇」, or 「已经是最高等级」 at 城市.
 */
export function progressOf(g) {
  if (!g) return null;
  const cur = LEVELS.find((l) => l.level === g.level) ?? LEVELS[0];
  const up = LEVELS.find((l) => l.level === g.level + 1) ?? null;
  if (!up || g.next == null) return { pct: 1, text: "已经是最高等级", top: true, nextName: null, need: 0 };
  const need = Math.max(1, Math.ceil(num(g.next)));
  const span = up.min - cur.min;
  const pct = span > 0 ? Math.min(1, Math.max(0, (num(g.points) - cur.min) / span)) : 0;
  return { pct, text: `再 ${need} 点升到 ${up.name}`, top: false, nextName: up.name, need };
}

/**
 * How the development points are made (M3b §3.2): 回合 + 改过的文件 × 2 + 工具次数 ÷ 10, with this
 * island's totals. Each part's points are whole numbers and add up to the total (only the tool part
 * can be fractional, and the total rounds the same way).
 */
/** 1 234 → 「1234」, 56 789 → 「5.7 万」, 12 345 678 → 「1235 万」 */
export function tokenText(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v < 10000) return String(v);
  const w = v / 10000;
  return `${w < 100 ? w.toFixed(1).replace(/\.0$/, "") : Math.round(w)} 万`;
}

/**
 * How the development points are made (M3b §13): the tokens the conversations wrote ÷ 2000, times the
 * island's growth multiplier. The parts add up to the total.
 */
export function pointsParts(totals, mult = 1) {
  const tokens = num(totals?.tokens);
  const work = devPoints({ tokens });
  const m = Number.isFinite(mult) && mult > 0 ? mult : 1;
  const total = Math.round(work * m);
  const parts = [{ key: "tokens", label: "对话写了", n: `${tokenText(tokens)} token`, op: `÷ ${TOKENS_PER_POINT}`, pts: work }];
  if (m !== 1) parts.push({ key: "mult", label: "成长倍率", n: `×${m}`, op: "", pts: total - work });
  return { parts, total };
}

/** One line: 「对话写了 12.3 万 token ÷ 2000 = 62 点」 (× the multiplier when it is not 1) */
export function pointsFormula(totals, mult = 1) {
  const { parts, total } = pointsParts(totals, mult);
  return `${parts[0].label} ${parts[0].n} ${parts[0].op}${mult !== 1 ? ` × ${mult}` : ""} = ${total} 点`;
}

/** { count, tallest }: how many houses and the most floors any of them has. */
export function housesInfo(g) {
  const list = Array.isArray(g?.houses) ? g.houses : [];
  return { count: list.length, tallest: list.reduce((m, h) => Math.max(m, num(h?.floors)), 0) };
}

/** The first n specialties: [{ kind, name, pct }] (pct: whole percent, at least 1). */
export function topSpecialties(g, n = 2) {
  return (Array.isArray(g?.specialty) ? g.specialty : [])
    .filter((s) => SPECIALTY_NAMES[s?.kind] && num(s.share) > 0)
    .slice(0, n)
    .map((s) => ({ kind: s.kind, name: SPECIALTY_NAMES[s.kind], pct: Math.max(1, Math.round(s.share * 100)) }));
}

/** 热闹 / 冷清, with what it means. */
export function livelyOf(g) {
  return g?.lively
    ? { lively: true, word: "热闹", hint: "7 天内有人干活：烟囱冒烟，夜里亮灯，路上有人" }
    : { lively: false, word: "冷清", hint: "7 天没动静了：窗户暗着，码头上落了海鸟。不会破败，只是安静" };
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * The preset an island wears: the one resolveStyle says (applied, maybe with its colours or 点缀
 * changed), else one whose environment, houses, terrain and 点缀 all match; null otherwise.
 */
export function presetOf(style, presets = PRESETS) {
  if (!style) return null;
  if (style.preset && presets.some((p) => p.id === style.preset)) return style.preset;
  const ex = Array.isArray(style.extras) ? style.extras : [];
  const p = presets.find((x) => x.biome === style.biome && x.houseStyle === style.houseStyle && x.terrain === style.terrain && sameSet(x.extras, ex));
  return p?.id ?? null;
}

/** 「默认样子」 / 「预设：樱花和风町」 / 「自己搭配」 */
export function lookLabel(style, presets = PRESETS) {
  if (!style) return "";
  const id = presetOf(style, presets);
  if (id) return `预设：${presets.find((p) => p.id === id).name}`;
  return style.custom ? "自己搭配" : "默认样子";
}

/** Turn one 点缀 on or off; at most `max` (adding one more does nothing). */
export function toggleExtra(extras, id, max = MAX_EXTRAS) {
  const list = Array.isArray(extras) ? extras : [];
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= max) return list;
  return [...list, id];
}

/**
 * Level-up detection. stored: { [islandId]: level } from localStorage, or null (never run before).
 * → { ups: [{ islandId, title, level, levelName, from }], next, changed }
 *   - nothing stored yet: remember every island, announce nothing (the very first run);
 *   - an island not seen before: remember it, announce nothing;
 *   - each island is remembered at the highest level seen, so a dip (projections still loading,
 *     a conversation archived) never turns into a later "level up";
 *   - the raft never levels up (it stays a raft); silent: remember without announcing.
 */
export function levelUps(stored, islands, { silent = false } = {}) {
  const first = !stored || typeof stored !== "object" || Array.isArray(stored);
  const next = first ? {} : { ...stored };
  let changed = first;
  const ups = [];
  for (const i of islands ?? []) {
    if (!i || i.kind === "raft" || !i.growth || i.growth.preview || !Number.isFinite(i.growth.level)) continue;
    const lv = i.growth.level;
    const prev = first ? undefined : stored[i.id];
    if (!Number.isFinite(prev)) { next[i.id] = lv; changed = true; continue; }
    if (lv > prev) {
      next[i.id] = lv;
      changed = true;
      if (!silent && !first) ups.push({ islandId: i.id, title: i.title, level: lv, levelName: i.growth.levelName, from: prev });
    }
  }
  return { ups, next, changed };
}

/** 「dsh_plugins 升到了 小镇！」 */
export const levelUpText = (u) => `${u.title} 升到了 ${u.levelName}！`;

// ---------- what the panel draws with ----------

/** The rows under the presets: key, label, option table (order = order in the panel). */
export const DIMS = [
  { key: "biome", label: "环境", table: BIOMES },
  { key: "houseStyle", label: "房子", table: HOUSE_STYLES },
  { key: "terrain", label: "地形", table: TERRAINS },
];

/**
 * Colours for the little pictures: the chip icon (readable on the dark panel), sky (top, bottom),
 * ground, the earth under it, the trees and their shape.
 */
export const BIOME_LOOK = {
  meadow: { ic: "#8FD068", sky: ["#8FCBEB", "#DDF1FA"], ground: "#7BBA55", earth: "#9A7650", tree: "#3F8F43", treeKind: "round" },
  forest: { ic: "#62B871", sky: ["#86BEDF", "#D7EDF6"], ground: "#4E9550", earth: "#76603F", tree: "#2A6A3C", treeKind: "pine" },
  sakura: { ic: "#F7A3C4", sky: ["#F2BCD0", "#FCEBF1"], ground: "#8BC169", earth: "#9A7650", tree: "#F08DB0", treeKind: "round" },
  autumn: { ic: "#F29152", sky: ["#EDBE8E", "#FAE6CF"], ground: "#B7A04C", earth: "#8A6843", tree: "#DE6E2C", treeKind: "round" },
  tropical: { ic: "#4FCFA6", sky: ["#6FCDE9", "#D6F4FB"], ground: "#5DBF62", earth: "#E6CF94", tree: "#24945A", treeKind: "palm" },
  snow: { ic: "#DDE9F7", sky: ["#A9C6E4", "#E9F2FA"], ground: "#EEF3F9", earth: "#8796A9", tree: "#4F8270", treeKind: "pine" },
  oasis: { ic: "#EBC984", sky: ["#EFCB8A", "#FBEFD5"], ground: "#E0BE7A", earth: "#B58B52", tree: "#3F9653", treeKind: "palm" },
  jiangnan: { ic: "#86CDB8", sky: ["#B9D9E2", "#EEF6F4"], ground: "#7DB86A", earth: "#8A7458", tree: "#4C8F5E", treeKind: "round" },
  highland: { ic: "#A9C48A", sky: ["#9FB8CC", "#E2EBF1"], ground: "#8FA86A", earth: "#7A7468", tree: "#5E7D55", treeKind: "pine" },
  city: { ic: "#9AA6C8", sky: ["#3A3F6E", "#8C7FB8"], ground: "#9EA3AE", earth: "#6E7380", tree: "#4A8A62", treeKind: "round" },
};

/** Line icons (24×24, stroke = currentColor) for every option of every dimension. */
export const STYLE_ICONS = {
  biome: {
    meadow: "M3 20h18M5 20c.4-3 1.4-5 3-6.5M9 20c0-3.6 1-6.6 3-9M13 20c.3-4 1.6-7.5 4-10M17.5 20c.2-2.4 1-4.3 2.5-5.5",
    forest: "M8 3.5L3.5 11h2.6L3 16h10l-3.1-5h2.6zM8 16v4.5M16.5 7l-3.6 6h2l-2.4 4h8l-2.4-4h2zM16.5 17v3.5",
    sakura: "M12 10.2a1.8 1.8 0 100 3.6 1.8 1.8 0 000-3.6zM12 10.2c-1.6-2.1-1.3-4.6 0-6.2 1.3 1.6 1.6 4.1 0 6.2zM13.7 11.4c1.2-2.4 3.6-3.2 5.6-2.6-.2 2-1.9 4-5.6 2.6zM13.1 13.6c2.6.6 3.8 2.8 3.6 4.9-2-.1-3.9-1.6-3.6-4.9zM10.9 13.6c.3 3.3-1.6 4.8-3.6 4.9-.2-2.1 1-4.3 3.6-4.9zM10.3 11.4c-3.7 1.4-5.4-.6-5.6-2.6 2-.6 4.4.2 5.6 2.6z",
    autumn: "M12 21v-5.5M12 15.5l-6-1 1.2-2.2L4 10.5l3-1-1-3.5 3.2 1.6L10 4l2 3.2L14 4l.8 3.6L18 6l-1 3.5 3 1-3.2 1.8 1.2 2.2z",
    tropical: "M12.5 21c0-4.6.4-8.4 1.2-11.5M13.7 9.5C12 7 8.5 6.6 6 8.5M13.7 9.5c1.7-2.6 5.3-3 7.8-1.2M13.7 9.5c-.6-2.6-2.7-4.6-5.4-5M13.7 9.5c.9-2.4 3-4 5.6-4.2M3 21h18",
    snow: "M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.6 4.6L12 7l2.4-2.4M9.6 19.4L12 17l2.4 2.4",
    oasis: "M2.5 19.5c3-3 6.5-3 9.5 0 3-3 6.5-3 9.5 0M16.5 4a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM7.5 16V9.5M7.5 9.5C6.6 8 4.7 7.8 3.5 8.8M7.5 9.5c.9-1.5 2.8-1.7 4-.7M7.5 9.5c-.2-1.6-1.2-2.8-2.6-3.2M7.5 9.5c.3-1.5 1.4-2.6 2.8-2.9",
    jiangnan: "M3 18.5c2 1.4 4 1.4 6 0s4-1.4 6 0 4 1.4 6 0M12 3.5v11M12 4c-2.6 1-4.2 3.6-4.6 8.5M12 4c2.6 1 4.2 3.6 4.6 8.5M12 6.5c-1.4 1-2.2 2.8-2.4 5.5M12 6.5c1.4 1 2.2 2.8 2.4 5.5",
    highland: "M2 19.5l5-8 3 4 4-7.5 8 11.5zM2 19.5h20M14 8l1.6 2.6M7 11.5l1.2 1.6",
    city: "M3 21V11h4v10M7 21V6h5v15M12 21V9h4v12M16 21v-8h5v8M2 21h20M9 9h1M9 12h1M14 12h1M18.5 16h.1",
  },
  houseStyle: {
    cottage: "M3 11.5L12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5M15.5 6.5V4h2.2v4.3",
    wafu: "M2 10.5c3 0 5.4-1.4 7-4.5h6c1.6 3.1 4 4.5 7 4.5M4.5 10.5V20h15v-9.5M8.5 20v-6.5M12 20v-6.5M15.5 20v-6.5M7 13.5h10",
    nordic: "M12 3L3.5 12.5h2V20h13v-7.5h2zM10 20v-4.5h4V20M12 7.5v2",
    mediterranean: "M4 12h16v8H4zM7 12a5 5 0 0110 0M12 4.5V7M10.2 20v-4.2h3.6V20",
    steampunk: "M3 20.5V12l4.5 2.5V12l4.5 2.5V12l4.5 2.5V5h3v15.5zM18 3.5c.8-.9 2-.9 2.8 0",
    mushroom: "M3 12.5C3 7.5 7 4 12 4s9 3.5 9 8.5zM7.5 12.5V20h9v-7.5M11 20v-3.5h2V20M8 8.5h.1M12 7h.1M16 8.5h.1",
    chinese: "M2 9.5c2.5.3 4-.5 5-2.5h10c1 2 2.5 2.8 5 2.5M5 9.5V20h14V9.5M9.5 20v-5h5v5M4 12.5h16M12 4.5V7",
    outpost: "M3 20.5V10h11v10.5M14 13.5h7v7M3 20.5h18M5.5 13h2.5M9.5 13h2M16 16h3M7 7.5v2.5M7 7.5l2-2M17 10.5V8.5h2",
    cyberpunk: "M6 21V7h9v14M15 11h4v10M6 21h13M9 7V4M8 4h2M8.5 10.5h4M8.5 14h4M16.5 14h1.2M3 9h3v4H3z",
    medieval: "M3 21V11l5-6 5 6v10M13 21V8h5v13M13 8l2.5-3L18 8M3 21h18M6 21v-4h4v4M4.5 13h7M15.5 11v2",
    research: "M3 21v-8h8v8M11 21v-6a5 5 0 0110 0v6M2 21h20M16 10V6M14 6h4M5.5 16h3",
  },
  terrain: {
    plain: "M2.5 15.5h19M5 19.5h14M8 11.5h3M14 11.5h2",
    hills: "M2 19c2.4-6 5.4-9 8-9s4.6 3 6 6c1.2-1.6 2.6-2.5 4-2.5M2 19h20",
    cliffs: "M3 20.5V9h6l2.5 3H15V6h6v14.5M3 20.5h18M6 13h1.5M17.5 10.5H19",
    lake: "M3 15c2 1.4 4 1.4 6 0s4-1.4 6 0 4 1.4 6 0M3 19c2 1.4 4 1.4 6 0s4-1.4 6 0 4 1.4 6 0M7.5 11.5c1.4-3 3.2-4.5 4.5-4.5s3.1 1.5 4.5 4.5z",
    archipelago: "M2 18c1.2-3 2.6-4.4 4-4.4S8.8 15 10 18zM10.5 18c1.6-5 3.6-7.4 5.5-7.4S19.9 13 21.5 18zM2 21h20",
  },
  extras: {
    windmill: "M12 10L7.5 4M12 10l6-2.5M12 10l-4.5 5M12 10l5.5 4.5M10.5 21l1.5-11 1.5 11M8 21h8",
    lighthouse: "M10 21l1.2-12h1.6L14 21zM9 9h6M10 5.5h4V9h-4zM12 3v2.5M4 6l4 1.5M20 6l-4 1.5M7 21h10",
    sakura: "M12 21v-7M12 14l-3.2-2.4M12 14l3-3M12 3.5a4 4 0 00-4 4 3 3 0 00-1 5 3 3 0 004 2h2a3 3 0 004-2 3 3 0 00-1-5 4 4 0 00-4-4z",
    torii: "M3 6c4 1.2 14 1.2 18 0M5 9.8h14M7 6.8V21M17 6.8V21M12 7.2v2.6",
    flowerfield: "M6 21v-5.5M12 21v-7.5M18 21v-5.5M6 11.6a1.9 1.9 0 110 3.8 1.9 1.9 0 010-3.8zM12 9.6a1.9 1.9 0 110 3.8 1.9 1.9 0 010-3.8zM18 11.6a1.9 1.9 0 110 3.8 1.9 1.9 0 010-3.8zM3 21h18",
    balloon: "M12 3a6 6 0 00-6 6c0 3.5 3 6 5 7h2c2-1 5-3.5 5-7a6 6 0 00-6-6zM11 16l-.5 2.5M13 16l.5 2.5M10 18.5h4V21h-4z",
    snowman: "M12 3.5a3 3 0 100 6 3 3 0 000-6zM12 9.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM7 12.5l-3-2M17 12.5l3-2",
    hotspring: "M4 17c0 2.2 3.6 4 8 4s8-1.8 8-4-3.6-4-8-4-8 1.8-8 4zM8 11c-1-1.5 1-2.5 0-4.5M12 11c-1-1.5 1-2.5 0-4.5M16 11c-1-1.5 1-2.5 0-4.5",
    campfire: "M12 3.5c2 3 4 4.6 4 7.6a4 4 0 01-8 0c0-2 1.4-3.2 2-5 1 1 1.6 2.1 2-2.6zM5 21l14-4M5 17l14 4",
    boardwalk: "M3 10h18M3 14h18M6.5 10v4M10.5 10v4M14.5 10v4M18.5 10v4M5 14v5.5M19 14v5.5",
    gearTower: "M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8",
    airship: "M4.5 10c0-2.2 3.4-4 7.5-4s7.5 1.8 7.5 4-3.4 4-7.5 4-7.5-1.8-7.5-4zM19.5 10l2.5-2.5v5zM9.5 14l.8 2.5h3.4l.8-2.5M8 6.8c2.6.8 5.4.8 8 0",
    sailboat: "M12 3v13M12 4.5l7 11h-7M11 7l-5.5 8.5H11M3 18h18l-2 3H5z",
    stoneLantern: "M8 21h8M10 21v-4h4v4M7 17h10M9 17v-6h6v6M7 11h10l-2-3H9zM12 8V5M10.5 13.5h3",
    pagoda: "M12 2.5v2M8 7.5c1.6-.4 2.8-1.4 4-3 1.2 1.6 2.4 2.6 4 3zM9 7.5v3M15 7.5v3M7 13c1.8-.4 3.2-1.4 5-2.5 1.8 1.1 3.2 2.1 5 2.5zM8.5 13v3.5M15.5 13v3.5M6 21c2-.5 4-1.7 6-3.5 2 1.8 4 3 6 3.5",
    archBridge: "M2 17h20M4 17c1-5 4-7.5 8-7.5s7 2.5 8 7.5M8 17c.8-2.4 2.2-3.6 4-3.6s3.2 1.2 4 3.6M6 12.5V10M18 12.5V10",
    redLanterns: "M3 5c6 2.5 12 2.5 18 0M7 6.6V8M17 6.6V8M12 7.4v1.4M5.6 8h2.8c.6 1.5.6 3 0 4.5H5.6c-.6-1.5-.6-3 0-4.5zM15.6 8h2.8c.6 1.5.6 3 0 4.5h-2.8c-.6-1.5-.6-3 0-4.5zM10.6 8.8h2.8c.6 1.5.6 3 0 4.5h-2.8c-.6-1.5-.6-3 0-4.5z",
    pavilion: "M2.5 9c3 .3 5.5-.8 7-3.5h5c1.5 2.7 4 3.8 7 3.5M6 9v11M18 9v11M4 20h16M12 3v2.5M8 14h8",
    moonGate: "M3 21V5h18v16M12 8a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM3 21h18",
    conveyor: "M3 15.5h18M3 18.5h18M4.5 15.5a1.5 1.5 0 000 3M19.5 15.5a1.5 1.5 0 010 3M6 11.5h4v4H6zM13 10.5h5v5h-5z",
    relayTower: "M8.5 21L12 5l3.5 16M9.6 16h4.8M10.6 11h2.8M12 5V3M9 3.5a4 4 0 016 0M7 21h10",
    neonSigns: "M4 21V5M4 6h9v6H4M6.5 9h4M20 21V9M20 10h-6v5h6M16 12.5h2",
    holoTower: "M12 2v3M9 21l1.5-14h3L15 21M8 21h8M7 9a5 5 0 0110 0M5 6a8 8 0 0114 0",
    castleTower: "M6 21V8h12v13M6 8V5h2v2h2V5h4v2h2V5h2v3M10 21v-4a2 2 0 014 0v4M4 21h16M11 11h2",
    bannerPoles: "M6 21V3M18 21V3M6 4h6l-1.5 3L12 10H6M18 4h-5l1.5 3L13 10h5M4 21h4M16 21h4",
    radarDish: "M5 14a7 7 0 0110-8zM9.5 9.5l5-5M14 4.5l1 1M10 13l2 8M7 21h10",
    weatherStation: "M12 21V6M8 21h8M12 6L8 3M12 6l4-3M12 6V3M7 12h10M6 12a1 1 0 102 0 1 1 0 10-2 0M16 12a1 1 0 102 0 1 1 0 10-2 0",
  },
};

/** What each specialty looks like in the card (icon names from ui.jsx). */
export const SPECIALTY_ICON = { workshop: "work", machine: "gear", library: "book", observatory: "scope", radio: "radio", guild: "people" };

/** Every option name, for titles: 「樱花 · 和风町屋 · 丘陵」 */
export function styleSummary(style) {
  if (!style) return "";
  const ex = (style.extras ?? []).map((x) => EXTRAS[x]?.name).filter(Boolean);
  return [BIOMES[style.biome]?.name, HOUSE_STYLES[style.houseStyle]?.name, TERRAINS[style.terrain]?.name].filter(Boolean).join(" · ")
    + (ex.length ? `，点缀：${ex.join("、")}` : "");
}

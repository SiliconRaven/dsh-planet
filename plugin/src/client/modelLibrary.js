// 自定义 → 模型 (CustomModels.jsx): the model library as one list. The player's and the AI's own
// models (the host's asset library) and the built-in ones the planet draws by itself: each style's
// own buildings (scene/fillers.js), leisure places (scene/leisure.js), work stations
// (scene/stations.js, stationLooks.js) and homes (scene/houses.js). Three-free (the client bundle):
// the built-ins come from the id registries; their pictures are drawn by the engine (scene/thumbs.js)
// from the spec each item carries. Here: the catalog, search, filters, sorting, groups, tags, and
// which islands, drafts and presets use a model.
import { HOUSE_STYLES } from "../shared/styles.js";
import { FILLER_IDS, LEISURE_IDS } from "../scene/registryIds.js";
import { FILLER_NAMES, LEISURE_NAMES } from "./planNames.js";

/** The work stations every style draws its own way (scene/stationLooks.js), M1 names. */
export const STATION_KINDS = ["site", "machine", "desk", "blueprint", "whiteboard", "telescope", "flowers"];
export const STATION_NAMES = { site: "工地", machine: "机器", desk: "电脑桌", blueprint: "图纸桌", whiteboard: "白板", telescope: "望远镜", flowers: "花圃" };
/** A style's homes (scene/houses.js): the house from level 2, the tent of level 1. */
export const HOME_KINDS = ["home", "tent"];
export const HOME_NAMES = { home: "住宅", tent: "帐篷" };

/** The categories: the built-ins' four, then the player's own tags. */
export const CATS = [
  { id: "filler", name: "自带建筑" },
  { id: "leisure", name: "休闲设施" },
  { id: "station", name: "工位" },
  { id: "home", name: "房子" },
];
export const CAT_NAMES = Object.fromEntries(CATS.map((c) => [c.id, c.name]));
export const SOURCES = [["all", "全部"], ["mine", "我的"], ["ai", "AI 做的"], ["builtin", "自带"]];
export const SORTS = [["new", "最新"], ["name", "名字"], ["size", "大小"]];
/** The styles, in the editor's order. */
export const LOOKS = Object.keys(HOUSE_STYLES);
export const lookName = (look) => HOUSE_STYLES[look]?.name ?? look;

export const TAG_MAX = 8;
export const TAG_LEN = 16;

const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v) => (typeof v === "string" ? v : "");

/** Who made an asset: the player ("mine") or a DSH conversation's AI ("ai": by agent:<sessionId>). */
export const sourceOf = (asset) => (/^agent:/.test(str(asset?.by)) ? "ai" : "mine");

/** Tags as the host keeps them: trimmed, single spaces, at most TAG_LEN characters, no repeats, at most TAG_MAX. */
export function normTags(list) {
  const out = [];
  const seen = new Set();
  for (const t of Array.isArray(list) ? list : []) {
    if (typeof t !== "string") continue;
    const s = t.replace(/\s+/g, " ").trim().replace(/^#+/, "").trim().slice(0, TAG_LEN);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= TAG_MAX) break;
  }
  return out;
}

const sizeOk = (s) => Array.isArray(s) && s.length === 3 && s.every((n) => Number.isFinite(n) && n >= 0);

/** One of the player's or the AI's models as a library item. */
export function assetItem(a) {
  const source = sourceOf(a);
  return {
    key: `asset:${a.id}`, id: a.id, name: str(a.name) || a.id, source, cat: "own", look: null,
    tags: normTags(a.tags), size: sizeOk(a.size) ? a.size.slice() : null, triangles: Number.isFinite(a.triangles) ? a.triangles : null,
    at: Number.isFinite(a.at) ? a.at : 0, by: str(a.by) || "user", ai: a.ai !== false, type: a.type === "glb" ? "glb" : "blocks", asset: a,
    thumb: { kind: "asset", asset: { id: a.id, type: a.type, url: a.url, at: a.at ?? null } },
    thumbKey: `a:${a.id}:${a.at ?? 0}`,
  };
}

/** The player's and the AI's models (anything without an id is skipped). */
export const ownCatalog = (assets) => (Array.isArray(assets) ? assets : []).filter((a) => isRecord(a) && typeof a.id === "string" && a.id).map(assetItem);

let builtins = null;
/** The built-in models, in the catalog's order: buildings, leisure places, work stations, homes; style by style. */
export function builtinCatalog() {
  if (builtins) return builtins;
  const out = [];
  let n = 0;
  const add = (cat, id, look, name, spec) => out.push({
    key: `b:${cat}:${look}:${id}`, id, name, source: "builtin", cat, look, tags: [], size: null, triangles: null,
    at: 0, order: n++, by: null, ai: true, type: null, asset: null,
    thumb: { kind: cat, id, look, ...spec }, thumbKey: `b:${cat}:${look}:${id}`,
  });
  for (const look of LOOKS) for (const id of FILLER_IDS[look] ?? []) add("filler", id, look, FILLER_NAMES[id] ?? id);
  for (const look of LOOKS) for (const id of LEISURE_IDS[look] ?? []) add("leisure", id, look, LEISURE_NAMES[id] ?? id);
  for (const kind of STATION_KINDS) for (const look of LOOKS) add("station", kind, look, STATION_NAMES[kind]);
  for (const look of LOOKS) for (const kind of HOME_KINDS) add("home", kind, look, HOME_NAMES[kind]);
  builtins = Object.freeze(out.map((x) => Object.freeze(x)));
  return builtins;
}

/** The built-ins with their sizes from the engine ({ id: [w, h, d] mm }, scene/thumbs.js modelSizes) when it has them. */
export function withSizes(items, sizes) {
  if (!isRecord(sizes)) return items;
  return items.map((x) => (x.source === "builtin" && x.cat === "filler" && sizeOk(sizes[x.id]) ? { ...x, size: sizes[x.id] } : x));
}

/** The whole library: own models first, then the built-ins. */
export function catalog(assets, sizes) {
  return [...ownCatalog(assets), ...withSizes(builtinCatalog(), sizes)];
}

/** What a search matches: the name, the id, the tags, the style's and the category's names. */
function haystack(x) {
  return [x.name, x.id, ...x.tags, x.look ? lookName(x.look) : "", CAT_NAMES[x.cat] ?? ""].join("\n").toLowerCase();
}

export const DEFAULT_FILTER = Object.freeze({ q: "", source: "all", cat: "all", look: "all", sort: "new" });

/**
 * The items a filter keeps, sorted: f = { q, source: all|mine|ai|builtin, cat: all|filler|leisure|
 * station|home|tag:<tag>, look: all|<style>, sort: new|name|size }.
 * A built-in category keeps only built-ins; a tag only own models; a style only built-ins.
 */
export function filterModels(items, f = DEFAULT_FILTER) {
  const q = str(f.q).trim().toLowerCase();
  const words = q ? q.split(/\s+/) : [];
  const tag = str(f.cat).startsWith("tag:") ? f.cat.slice(4).toLowerCase() : null;
  const keep = items.filter((x) => {
    if (f.source && f.source !== "all" && x.source !== f.source) return false;
    if (tag != null) { if (!x.tags.some((t) => t.toLowerCase() === tag)) return false; }
    else if (f.cat && f.cat !== "all" && x.cat !== f.cat) return false;
    if (f.look && f.look !== "all" && x.look !== f.look) return false;
    if (words.length) { const h = haystack(x); if (!words.every((w) => h.includes(w))) return false; }
    return true;
  });
  return sortModels(keep, f.sort);
}

const collator = typeof Intl === "object" && Intl.Collator ? new Intl.Collator("zh-Hans-CN", { numeric: true, sensitivity: "base" }) : null;
const byName = (a, b) => (collator ? collator.compare(a.name, b.name) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
/** The biggest side (mm), or -1 when the size is not known (those go last). */
export const sizeKey = (x) => (sizeOk(x.size) ? Math.max(...x.size) : -1);

/** new: the newest own model first, the built-ins in the catalog's order; name: 拼音/字典 order; size: biggest first. */
export function sortModels(items, sort = "new") {
  const out = items.slice();
  const order = (a, b) => (a.order ?? 0) - (b.order ?? 0);
  if (sort === "name") out.sort((a, b) => byName(a, b) || order(a, b));
  else if (sort === "size") out.sort((a, b) => sizeKey(b) - sizeKey(a) || byName(a, b) || order(a, b));
  else out.sort((a, b) => (a.source === "builtin") - (b.source === "builtin") || (b.at ?? 0) - (a.at ?? 0) || order(a, b));
  return out;
}

/** The list in sections: own models, then each built-in category (empty ones left out). */
export function groupModels(items) {
  const groups = [{ id: "own", title: "我的和 AI 做的", items: [] }, ...CATS.map((c) => ({ id: c.id, title: c.name, items: [] }))];
  const by = new Map(groups.map((g) => [g.id, g]));
  for (const x of items) by.get(x.source === "builtin" ? x.cat : "own")?.items.push(x);
  return groups.filter((g) => g.items.length);
}

/** Counts for the filter chips: sources, categories, tags (most used first), styles. */
export function facets(items) {
  const source = { all: items.length, mine: 0, ai: 0, builtin: 0 };
  const cat = { all: items.length };
  const look = {};
  const tags = new Map(); // lower → { name, n }
  for (const x of items) {
    source[x.source] = (source[x.source] ?? 0) + 1;
    if (x.source === "builtin") { cat[x.cat] = (cat[x.cat] ?? 0) + 1; if (x.look) look[x.look] = (look[x.look] ?? 0) + 1; }
    for (const t of x.tags) { const k = t.toLowerCase(); const e = tags.get(k) ?? { name: t, n: 0 }; e.n++; tags.set(k, e); }
  }
  const tagList = [...tags.values()].sort((a, b) => b.n - a.n || (collator ? collator.compare(a.name, b.name) : 0));
  return { source, cat, look, tags: tagList };
}

/**
 * A filter that still makes sense with the choices there are: a tag that is gone goes, a category
 * wins over a source it cannot have, and a style counts only while built-ins can be in the result.
 */
export function tidyFilter(f, fc) {
  const out = { ...DEFAULT_FILTER, ...f };
  if (out.cat.startsWith("tag:") && !fc.tags.some((t) => t.name.toLowerCase() === out.cat.slice(4).toLowerCase())) out.cat = "all";
  if (out.cat.startsWith("tag:") && out.source === "builtin") out.source = "all";
  if (CAT_NAMES[out.cat] && (out.source === "mine" || out.source === "ai")) out.source = "all";
  if (!looksApply(out)) out.look = "all";
  return out;
}

/** Whether the 风格 row applies (some built-ins can be in the result). */
export const looksApply = (f) => f.source !== "mine" && f.source !== "ai" && !str(f.cat).startsWith("tag:");

// ---------------------------------------------------------------- who uses a model

const mentions = (v, id) => { try { return JSON.stringify(v ?? null).includes(id); } catch { return false; } };

/**
 * Where the client sees an asset used: the islands' current blueprints, the AI's drafts, the
 * player's presets → [{ kind: "island"|"draft"|"preset", key?, id?, name }] (the host's 409 usedBy
 * shape). islands: the world's islands (for their names).
 */
export function usesOf(id, state, islands = []) {
  if (typeof id !== "string" || !id) return [];
  const title = new Map((Array.isArray(islands) ? islands : []).map((i) => [i.id, i.title]));
  const out = [];
  for (const [key, rec] of Object.entries(isRecord(state?.blueprints) ? state.blueprints : {})) {
    if (mentions(rec?.current, id)) out.push({ kind: "island", key, name: title.get(key) ?? key });
  }
  for (const [key, d] of Object.entries(isRecord(state?.drafts) ? state.drafts : {})) {
    if (mentions(d?.blueprint, id)) out.push({ kind: "draft", key, name: title.get(key) ?? key });
  }
  for (const p of Array.isArray(state?.presets) ? state.presets : []) {
    if (mentions(p?.blueprint, id)) out.push({ kind: "preset", id: p.id, name: str(p.name) || p.id });
  }
  return out;
}

const USE_KIND = { island: "岛", draft: "草稿", preset: "预设" };
/** One use as a phrase: 岛「港口」、草稿「港口」、预设「霓虹港」 (an island's own name when the host sent only its key). */
export function placeText(u, islands = []) {
  if (!isRecord(u)) return "";
  const title = u.key ? (Array.isArray(islands) ? islands : []).find((i) => i.id === u.key)?.title : null;
  const name = (u.name && u.name !== u.key ? u.name : title ?? u.name ?? u.key ?? u.id ?? "?");
  return `${USE_KIND[u.kind] ?? ""}「${String(name).slice(0, 30)}」`;
}

// ---------------------------------------------------------------- text for the cards and the detail view

export const sizeText = (s) => (sizeOk(s) ? `${s.map((n) => Math.round(n)).join(" × ")} mm` : "");
export const byText = (by) => (!by || by === "user" ? "你" : by.startsWith("agent:") ? "DSH 对话里的 AI" : by.slice(0, 16));

/** The card's second line: where it comes from (a built-in: its style; the section says what it is). */
export function subText(x) {
  if (x.source === "builtin") return lookName(x.look);
  return `${x.source === "ai" ? "AI 做的" : "我的"} · ${x.type === "glb" ? "glb" : "积木"}`;
}

/** When, roughly (the detail view). */
export function whenText(at, now = Date.now()) {
  if (!Number.isFinite(at) || at <= 0) return "";
  const d = Math.max(0, now - at);
  if (d < 60_000) return "刚刚";
  if (d < 3600_000) return `${Math.floor(d / 60_000)} 分钟前`;
  if (d < 86400_000) return `${Math.floor(d / 3600_000)} 小时前`;
  if (d < 30 * 86400_000) return `${Math.floor(d / 86400_000)} 天前`;
  const t = new Date(at);
  return `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`;
}

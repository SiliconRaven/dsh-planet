// An island's blueprint (docs/blueprint-api.md, docs/M4-style-character.md §7) as the scene uses it:
// the planner's knobs (opts.bp), the free placements as lots of their own (opts.extraLots), the
// replacement models, and the player's own models loaded from the host's asset library.
//
// The style part of a blueprint (houseStyle, biome, …) is applied to the world by the client
// (src/client/blueprintWorld.js), so the cards, the filters and the planet agree.
//
// Never let a model take the planet down: a model that does not load is drawn as its question mark
// and named on the island card; a model over the budget is drawn as its bounding box; an island
// that throws while it is built with its blueprint is built again without it (index.js).
import { FILLERS } from "./fillers.js";
import { LEISURE } from "./leisure.js";
import { EXTRA_MODELS } from "./infra.js";
import { assetFootprint, blocksToGeometry, emitAsset, loadGlbAsset } from "./customAssets.js";
import {
  RECIPE_INFRA_KINDS, RECIPE_ZONES, effectiveAnchors,
} from "../shared/recipe.js";

const INFRA_SET = new Set(RECIPE_INFRA_KINDS);

/** Triangles every placed copy of every model on one island may take together; past it the biggest go to boxes. */
export const ISLAND_TRIANGLES = 240_000;
const BLOCKS_LIMIT = 2 * 1024 * 1024;
const LOAD_MS = 10_000;

export const isAssetId = (id) => typeof id === "string" && /^asset-[a-f0-9-]{36}$/.test(id);
export const HOUSE_FLOOR_KEY = /^([1-9]\+?|default)$/;
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const msgOf = (err) => { try { return String(err?.message ?? err).slice(0, 160); } catch { return "出错了"; } };

function pickHousePoolEntry(entry, variant = 0) {
  if (entry == null) return null;
  if (Array.isArray(entry)) {
    const valid = entry.filter((x) => x != null);
    if (!valid.length) return null;
    const idx = Math.abs(Math.trunc(finite(variant) ? variant : 0)) % valid.length;
    return valid[idx];
  }
  return entry;
}

/**
 * Resolve a house replacement spec (single model/string, array pool, OR per-floor map
 * { "1", "2", "3+", "default" } whose entries may be strings/models or arrays) for a home
 * with `floors` storeys and deterministic `variant` index. Returns the matched entry or null.
 */
export function resolveHouseReplacement(housesSpec, floors = 1, variant = 0) {
  if (housesSpec == null) return null;
  if (typeof housesSpec === "string") return housesSpec;
  if (Array.isArray(housesSpec)) return pickHousePoolEntry(housesSpec, variant);
  if (typeof housesSpec !== "object") return null;
  if (typeof housesSpec.build === "function" || (typeof housesSpec.id === "string" && finite(housesSpec.w))) {
    return housesSpec;
  }
  const f = Math.max(1, Math.floor(finite(floors) ? floors : 1));
  const exact = String(f);
  if (Object.hasOwn(housesSpec, exact) && housesSpec[exact] != null) return pickHousePoolEntry(housesSpec[exact], variant);
  for (let k = Math.min(9, f); k >= 1; k--) {
    const plusKey = `${k}+`;
    if (Object.hasOwn(housesSpec, plusKey) && housesSpec[plusKey] != null) return pickHousePoolEntry(housesSpec[plusKey], variant);
  }
  if (Object.hasOwn(housesSpec, "default") && housesSpec.default != null) return pickHousePoolEntry(housesSpec.default, variant);
  return null;
}

// ---------------------------------------------------------------- the built-in models, by id

let builtins = null;
/** A built-in model by id from any style: a filler ({w,d,h} mm) or a leisure piece (its blocks and the people round it). */
export function builtinModel(id) {
  if (!builtins) {
    builtins = new Map();
    for (const list of Object.values(FILLERS)) for (const f of list) {
      if (f?.id && typeof f.build === "function" && !builtins.has(f.id)) builtins.set(f.id, { id: f.id, kind: "filler", w: f.w, d: f.d, h: f.h ?? 30, build: f.build });
    }
    for (const list of Object.values(LEISURE)) for (const e of list) {
      if (!e?.id || typeof e.build !== "function" || builtins.has(e.id)) continue;
      let x = 6, z = 6;
      for (const [bx, bz, br] of e.blocks ?? []) { x = Math.max(x, Math.abs(bx) + br); z = Math.max(z, Math.abs(bz) + br); }
      for (const [sx, sz] of e.slots ?? []) { x = Math.max(x, Math.abs(sx) + 5); z = Math.max(z, Math.abs(sz) + 5); }
      builtins.set(e.id, { id: e.id, kind: "leisure", w: 2 * x, d: 2 * z, h: 20, build: e.build });
    }
  }
  return builtins.get(id) ?? null;
}

// ---------------------------------------------------------------- the player's own models

/**
 * Loads the host's assets once each (again when the asset's file changes), never throws.
 * want(meta) → { state: "loading" | "ok" | "err", result, error }; onChange(id) when one settles.
 */
export function createAssetStore({ onChange, fetchImpl } = {}) {
  const fetchFn = fetchImpl ?? ((...a) => globalThis.fetch(...a));
  const store = new Map();
  async function readBlocks(url) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = setTimeout(() => ctl?.abort(), LOAD_MS);
    try {
      const res = await fetchFn(url, { credentials: "same-origin", signal: ctl?.signal });
      if (!res.ok) throw new Error(`读不到模型文件（HTTP ${res.status}）`);
      const text = await res.text();
      if (text.length > BLOCKS_LIMIT) throw new Error("积木模型超过 2 MB");
      return blocksToGeometry(JSON.parse(text));
    } catch (err) {
      return { ...blocksToGeometry(null), ok: false, error: ctl?.signal?.aborted ? "模型加载超时（10 秒）" : msgOf(err) };
    } finally { clearTimeout(timer); }
  }
  function load(meta) {
    if (meta.type === "glb") return loadGlbAsset(meta.url, { fetchImpl: fetchFn });
    if (meta.type === "blocks") return readBlocks(meta.url);
    return Promise.resolve({ ...blocksToGeometry(null), ok: false, error: `不认识的模型类型 ${String(meta.type).slice(0, 20)}` });
  }
  return {
    want(meta) {
      if (!meta || !isAssetId(meta.id) || typeof meta.url !== "string") return null;
      const sig = `${meta.at ?? ""}|${meta.url}`;
      const had = store.get(meta.id);
      if (had && had.sig === sig) return had;
      const e = { sig, state: "loading", result: null, error: null };
      store.set(meta.id, e);
      Promise.resolve().then(() => load(meta)).catch((err) => ({ ...blocksToGeometry(null), ok: false, error: msgOf(err) })).then((result) => {
        if (store.get(meta.id) !== e) return;
        e.result = result;
        e.state = result?.ok === false ? "err" : "ok";
        e.error = result?.ok === false ? String(result.error ?? "无法加载模型") : null;
        try { onChange?.(meta.id); } catch { /* the scene's business */ }
      });
      return e;
    },
    peek: (id) => store.get(id) ?? null,
    size: () => store.size,
  };
}

/** A plain box of the model's size, for a model over the budget. */
function boundsResult(fp) {
  const r = blocksToGeometry({ parts: [{ shape: "box", size: [Math.max(1, fp.w), Math.max(1, fp.h), Math.max(1, fp.d)], pos: [0, Math.max(1, fp.h) / 2, 0], color: "#9aa4b2" }] });
  return { ...r, quality: "bounds" };
}

/** A build callback (workHelpers' P) drawing a loaded model at `scale`, lifted by `lift` mm. */
function drawer(result, scale = 1, lift = 0) {
  return (P) => {
    const fix = (g) => { if (scale !== 1) g.scale(scale, scale, scale); if (lift) g.translate(0, lift, 0); return g; };
    emitAsset(result, (g, ...a) => P.put(fix(g), ...a), (g, ...a) => P.glass(fix(g), ...a));
  };
}

// ---------------------------------------------------------------- one island

/**
 * What the layout and the build take from island `isl`'s blueprint (isl.blueprint = { rev, current }):
 *   { rev, sig, bp, extraLots, errors, warnings, loading }
 * or null when it has none. `assets`: the host's asset list; `store`: createAssetStore().
 * sig changes when a model it uses finishes loading (the island is built again with it).
 */
export function islandBlueprint(isl, { assets = [], store = null } = {}) {
  const cur = isl?.blueprint?.current;
  if (!cur || typeof cur !== "object") return null;
  const rev = Number.isSafeInteger(isl.blueprint.rev) ? isl.blueprint.rev : 0;
  const byId = new Map((Array.isArray(assets) ? assets : []).filter((a) => a && isAssetId(a.id)).map((a) => [a.id, a]));
  const errors = [], warnings = [];
  let loading = 0;
  const states = [];
  /** id → { w, d, h (mm), tris, result | null, build | null, name, isAi? } */
  const model = (id, what, { allowInfra = false } = {}) => {
    if (isAssetId(id)) {
      const meta = byId.get(id);
      if (!meta) { errors.push(`${what}：资产库里没有 ${id.slice(0, 14)}…`); return null; }
      const e = store?.want(meta) ?? null;
      states.push(`${id.slice(6, 14)}:${e?.state ?? "-"}`);
      if (!e || e.state === "loading") loading++;
      if (e?.state === "err") errors.push(`${what}：「${String(meta.name ?? id).slice(0, 30)}」没加载成：${e.error}`);
      const result = e && e.state !== "loading" ? e.result : null;
      const fp = assetFootprint(result?.ok ? result : meta);
      const door = (result?.door && typeof result.door === "object")
        ? result.door
        : (meta.door && typeof meta.door === "object" ? meta.door : null);
      return {
        id, name: meta.name ?? id, w: fp.w, d: fp.d, h: fp.h,
        tris: result?.triangles ?? (finite(meta.triangles) ? meta.triangles : 0),
        result, isAi: true,
        ...(door ? { door } : {}),
      };
    }
    const b = typeof id === "string" ? builtinModel(id) : null;
    if (b) return { id, name: id, w: b.w, d: b.d, h: b.h, tris: 0, builtin: b, isAi: false };
    if (allowInfra && typeof id === "string" && (INFRA_SET.has(id) || Object.hasOwn(EXTRA_MODELS, id))) {
      const rad = EXTRA_MODELS[id]?.rad ?? 0.022;
      const span = Math.round(rad * 2000);
      return { id, name: id, w: span, d: span, h: Math.max(36, span), tris: 0, infraKind: id, isAi: false };
    }
    warnings.push(`${what}：${String(id).slice(0, 30)} 不能单独摆放，先跳过`);
    return null;
  };

  // ---- the free placements (v2): each a lot of its own, solid like a building
  const placed = [];
  for (const [i, p] of (Array.isArray(cur.placements) ? cur.placements : []).entries()) {
    if (!p || !finite(p.x) || !finite(p.z)) continue;
    const m = model(p.asset ?? p.builtin, `第 ${i + 1} 个摆放`);
    if (!m) continue;
    let scale = finite(p.scale) && p.scale > 0 ? Math.min(10, Math.max(0.1, p.scale)) : 1;
    // (a built-in model is drawn at its own size)
    if (m.builtin && scale !== 1) { warnings.push(`第 ${i + 1} 个摆放：自带模型 ${m.id} 不缩放`); scale = 1; }
    placed.push({ i, p, m, scale });
  }
  // ---- the replacements, anchors, zone pools, vignettes, and the landmark
  const replace = cur.replace && typeof cur.replace === "object" ? cur.replace : {};
  let houses = null;
  let housesPool = null;
  let housesMap = null;
  if (typeof replace.houses === "string") {
    houses = model(replace.houses, "替换住宅");
  } else if (Array.isArray(replace.houses)) {
    const arr = replace.houses
      .filter((id) => typeof id === "string")
      .map((id, idx) => model(id, `替换住宅 #${idx + 1}`))
      .filter(Boolean);
    if (arr.length) housesPool = arr;
  } else if (replace.houses && typeof replace.houses === "object") {
    const entries = [];
    for (const [fk, val] of Object.entries(replace.houses)) {
      if (!HOUSE_FLOOR_KEY.test(fk)) continue;
      if (typeof val === "string") {
        const m = model(val, `替换住宅（${fk} 层）`);
        if (m) entries.push([fk, m]);
      } else if (Array.isArray(val)) {
        const arr = val
          .filter((id) => typeof id === "string")
          .map((id, idx) => model(id, `替换住宅（${fk} 层 #${idx + 1}）`))
          .filter(Boolean);
        if (arr.length) entries.push([fk, arr]);
      }
    }
    if (entries.length) housesMap = entries;
  }
  const fillerSwaps = [];
  for (const [from, to] of Object.entries(replace.fillers && typeof replace.fillers === "object" ? replace.fillers : {})) {
    const m = model(to, `替换 ${from}`);
    if (m) fillerSwaps.push([from, m]);
  }
  const infraSwaps = [];
  for (const [from, to] of Object.entries(replace.infra && typeof replace.infra === "object" ? replace.infra : {})) {
    const m = model(to, `替换设施 ${from}`, { allowInfra: true });
    if (m) infraSwaps.push([from, m]);
  }
  const workSwaps = [];
  for (const [from, to] of Object.entries(replace.works && typeof replace.works === "object" ? replace.works : {})) {
    const m = model(to, `替换专长建筑 ${from}`, { allowInfra: true });
    if (m) workSwaps.push([from, m]);
  }
  // Zone pools (plan.zones.*.pool): supports string ID or { model, weight?, max? }
  const rawZones = cur.plan?.zones && typeof cur.plan.zones === "object" ? cur.plan.zones : null;
  const zonePoolModels = new Map();
  if (rawZones) {
    for (const z of RECIPE_ZONES) {
      const pool = rawZones[z]?.pool;
      if (!Array.isArray(pool) || !pool.length) continue;
      const list = [];
      for (const entry of pool) {
        const isEntryObj = entry && typeof entry === "object" && !Array.isArray(entry);
        const id = typeof entry === "string" ? entry : isEntryObj && typeof entry.model === "string" ? entry.model : null;
        if (!id) continue;
        const m = model(id, `分区 ${z} 模型池`, { allowInfra: true });
        if (m) {
          const weight = isEntryObj && finite(entry.weight) && entry.weight > 0 ? entry.weight : 1;
          const max = isEntryObj && Number.isInteger(entry.max) && entry.max >= 1 ? entry.max : null;
          list.push({ m, weight, max });
        }
      }
      if (list.length) zonePoolModels.set(z, list);
    }
  }
  // Semantic anchors (plus landmark shorthand as plaza.center)
  const effAnchors = effectiveAnchors(cur);
  const anchorModels = [];
  for (const [i, a] of effAnchors.entries()) {
    if (!a || typeof a.model !== "string") continue;
    const label = a.fromLandmark ? "地标" : `第 ${i + 1} 个锚点（${a.at}）`;
    const m = model(a.model, label, { allowInfra: true });
    if (m) anchorModels.push({ a, m });
  }
  // Custom vignettes (vignettes[].parts[].model)
  const rawVignettes = Array.isArray(cur.vignettes) ? cur.vignettes : [];
  const resolvedVignettes = [];
  for (const v of rawVignettes) {
    if (!v || typeof v !== "object" || !Array.isArray(v.parts)) continue;
    const parts = [];
    for (const [pi, pt] of v.parts.entries()) {
      if (!pt || typeof pt.model !== "string") continue;
      const m = model(pt.model, `微簇 ${v.id ?? ""} 部件 ${pi + 1}`, { allowInfra: true });
      if (m) parts.push({ pt, m });
    }
    if (parts.length) resolvedVignettes.push({ v, parts });
  }
  // Data-driven custom block template (blueprint.template)
  const rawTemplate = cur.template && typeof cur.template === "object" && !Array.isArray(cur.template) ? cur.template : null;
  const templateModelEntries = [];
  let resolvedTemplateBlocks = null;
  if (rawTemplate && rawTemplate.blocks && typeof rawTemplate.blocks === "object") {
    resolvedTemplateBlocks = {};
    for (const [bName, blk] of Object.entries(rawTemplate.blocks)) {
      if (!blk || typeof blk !== "object" || !Array.isArray(blk.items)) continue;
      const items = blk.items.map((it, ii) => {
        if (!it || typeof it !== "object") return it;
        if (typeof it.model === "string") {
          const m = model(it.model, `模板 ${bName} 部件 ${ii + 1}`, { allowInfra: true });
          if (m) {
            templateModelEntries.push({ bName, ii, m });
            return { ...it, _resolved: m };
          }
        }
        return it;
      });
      resolvedTemplateBlocks[bName] = { ...blk, items };
    }
  }
  // Per-lot overrides (blueprint.lots)
  const rawLots = cur.lots && typeof cur.lots === "object" && !Array.isArray(cur.lots) ? cur.lots : null;
  const resolvedLotEntries = [];
  if (rawLots) {
    for (const [lotKey, cfg] of Object.entries(rawLots)) {
      if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) continue;
      const m = typeof cfg.model === "string" ? model(cfg.model, `地块 ${lotKey}`, { allowInfra: true }) : null;
      resolvedLotEntries.push({ lotKey, cfg, m });
    }
  }
  const landmark = typeof cur.landmark === "string" ? (isAssetId(cur.landmark) ? model(cur.landmark, "地标") : builtinModel(cur.landmark) ? { id: cur.landmark } : null) : null;
  if (typeof cur.landmark === "string" && !landmark && !isAssetId(cur.landmark) && !INFRA_SET.has(cur.landmark) && !Object.hasOwn(EXTRA_MODELS, cur.landmark)) {
    warnings.push(`地标：没有叫 ${cur.landmark.slice(0, 30)} 的模型`);
  }

  // ---- the island's static single-model ceiling (ISLAND_TRIANGLES): protects against absurdly huge models;
  // per-instance AI triangle budget (120k weighted / 180k raw) is enforced in layoutSteps via pruneAiModelBudget.
  const houseUses = [];
  if (houses) {
    houseUses.push({ m: houses, n: Math.max(1, isl.growth?.houses?.length ?? 8) });
  } else if (housesPool) {
    const counts = new Map();
    const homeCount = Math.max(1, isl.growth?.houses?.length ?? 8);
    for (let idx = 0; idx < homeCount; idx++) {
      const resolved = resolveHouseReplacement(housesPool, 1, idx);
      if (resolved) counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
    }
    for (const m of housesPool) if (!counts.has(m)) counts.set(m, 1);
    for (const [m, n] of counts.entries()) houseUses.push({ m, n });
  } else if (housesMap) {
    const mapObj = Object.fromEntries(housesMap);
    const counts = new Map();
    const homeList = Array.isArray(isl.growth?.houses) && isl.growth.houses.length ? isl.growth.houses : [{ floors: 1 }, { floors: 2 }, { floors: 3 }];
    for (let idx = 0; idx < homeList.length; idx++) {
      const hm = homeList[idx];
      const resolved = resolveHouseReplacement(mapObj, hm?.floors ?? 1, idx);
      if (resolved) counts.set(resolved, (counts.get(resolved) ?? 0) + 1);
    }
    for (const [, val] of housesMap) {
      for (const m of Array.isArray(val) ? val : [val]) {
        if (!counts.has(m)) counts.set(m, 1);
      }
    }
    for (const [m, n] of counts.entries()) houseUses.push({ m, n });
  }
  const uses = [
    ...placed.map((x) => ({ m: x.m, n: 1 })),
    ...houseUses,
    ...fillerSwaps.map(([, m]) => ({ m, n: 2 })),
    ...templateModelEntries.map((x) => ({ m: x.m, n: 1 })),
    ...resolvedLotEntries.filter((x) => x.m).map((x) => ({ m: x.m, n: 1 })),
    ...(landmark?.w ? [{ m: landmark, n: 1 }] : []),
  ];
  let total = uses.reduce((s, u) => s + (u.m.result?.ok ? u.m.tris * u.n : 0), 0);
  const boxed = new Set();
  for (const u of [...uses].sort((a, b) => b.m.tris * b.n - a.m.tris * a.n)) {
    if (total <= ISLAND_TRIANGLES) break;
    if (!u.m.result?.ok || boxed.has(u.m)) continue;
    total -= u.m.tris * u.n;
    boxed.add(u.m);
    warnings.push(`「${String(u.m.name).slice(0, 30)}」三角形太多（这座岛一共不超过 ${ISLAND_TRIANGLES / 1000}k），先画成方块`);
  }
  const buildOf = (m, scale = 1, lift = 0) => {
    if (m.builtin) return (P, ctx) => m.builtin.build(P, ctx);
    if (m.infraKind) return null;
    if (!m.result) return null; // (still loading: the lot is kept, the model comes with the next build)
    return drawer(boxed.has(m) ? boundsResult(m) : m.result, scale, lift);
  };
  const asModel = (m) => {
    if (m.infraKind) return { id: m.id, name: m.name, w: m.w, d: m.d, h: m.h, infraKind: m.infraKind, isAi: false, triangles: 0 };
    const build = buildOf(m);
    if (!build) {
      return m.isAi
        ? { id: m.id, name: m.name, w: m.w, d: m.d, h: m.h, isAi: true, triangles: boxed.has(m) ? 12 : m.tris, loading: true, ...(m.door ? { door: m.door } : {}) }
        : null;
    }
    return {
      id: m.id, name: m.name, build, w: m.w, d: m.d, h: m.h,
      isAi: !!m.isAi, triangles: m.isAi ? (boxed.has(m) ? 12 : m.tris) : 0,
      ...(m.builtin ? { builtin: m.builtin } : {}),
      ...(m.door ? { door: m.door } : {}),
    };
  };

  const extraLots = [];
  for (const { i, p, m, scale } of placed) {
    const lift = finite(p.y) ? p.y * 1000 : 0;
    const build = buildOf(m, scale, lift);
    // (where it stands in people's way: a loaded block model's standing parts, placed and turned like
    // the model; a built-in, a model drawn as a box or one still loading: the whole footprint)
    const yaw = finite(p.yaw) ? p.yaw : 0, cs = Math.cos(yaw), sn = Math.sin(yaw), k = scale * 0.001;
    const solids = !m.builtin && m.result?.ok && Array.isArray(m.result.solids) && !boxed.has(m) && !(lift > 30)
      ? m.result.solids.map((r) => ({ x: p.x + (r.x * cs + r.z * sn) * k, z: p.z + (-r.x * sn + r.z * cs) * k, w: r.w * k, d: r.d * k, yaw }))
      : null;
    const minLevel = Number.isInteger(p.minLevel) && p.minLevel >= 1 && p.minLevel <= 6 ? p.minLevel : null;
    extraLots.push({
      x: p.x, z: p.z, yaw: finite(p.yaw) ? p.yaw : 0,
      y: finite(p.y) ? p.y : 0,
      w: Math.max(0.004, m.w * scale * 0.001), d: Math.max(0.004, m.d * scale * 0.001),
      h: Math.max(0.004, (finite(m.h) && m.h > 0 ? m.h : 24) * scale * 0.001),
      rawW: m.w, rawD: m.d, rawH: finite(m.h) && m.h > 0 ? m.h : 24,
      scale, k: scale, placementIndex: i,
      name: m.name,
      isAi: !!m.isAi,
      triangles: m.isAi ? (boxed.has(m) ? 12 : m.tris) : 0,
      ...(p.asset ? { asset: p.asset } : { builtin: p.builtin }),
      ...(minLevel != null ? { minLevel } : {}),
      id: `bp${i}:${m.id}`, ...(build ? { build } : {}), ...(solids ? { solids } : {}),
    });
  }

  const bp = {};
  for (const k of ["plan", "fillers", "leisure", "terrain"]) if (cur[k] && typeof cur[k] === "object") bp[k] = cur[k];
  if (typeof cur.qualityProfile === "string") bp.qualityProfile = cur.qualityProfile;
  if (rawTemplate) {
    const blocksOut = {};
    for (const [bName, blk] of Object.entries(resolvedTemplateBlocks ?? {})) {
      blocksOut[bName] = {
        ...blk,
        items: blk.items.map((it) => {
          if (!it || typeof it !== "object") return it;
          const { _resolved, ...rest } = it;
          const norm = { ...rest };
          if (finite(it.dx)) norm.dx = Math.max(-500, Math.min(500, it.dx));
          if (finite(it.dz)) norm.dz = Math.max(-500, Math.min(500, it.dz));
          if (finite(it.x)) norm.x = Math.max(-500, Math.min(500, it.x));
          if (finite(it.z)) norm.z = Math.max(-500, Math.min(500, it.z));
          if (!_resolved) return norm;
          const rm = asModel(_resolved);
          return rm ? { ...norm, resolvedModel: rm } : norm;
        }),
      };
    }
    bp.template = { ...rawTemplate, blocks: blocksOut };
  }
  if (resolvedLotEntries.length) {
    const lotsOut = {};
    for (const { lotKey, cfg, m } of resolvedLotEntries) {
      const rm = m ? asModel(m) : null;
      lotsOut[lotKey] = rm ? { ...cfg, resolvedModel: rm } : { ...cfg };
    }
    bp.lots = lotsOut;
  }
  if (rawZones && zonePoolModels.size) {
    const zonesOut = {};
    for (const [z, cfg] of Object.entries(rawZones)) {
      const entries = zonePoolModels.get(z);
      zonesOut[z] = entries
        ? {
            ...cfg,
            resolvedPool: entries
              .map(({ m, weight, max }) => {
                const rm = asModel(m);
                if (!rm) return null;
                return { ...rm, weight, ...(max != null ? { max } : {}) };
              })
              .filter(Boolean),
          }
        : cfg;
    }
    bp.plan = { ...bp.plan, zones: zonesOut };
  }
  if (anchorModels.length) {
    bp.anchors = anchorModels.map(({ a, m }) => ({
      at: a.at,
      modelId: a.model,
      model: asModel(m),
      minLevel: Number.isInteger(a.minLevel) ? a.minLevel : 1,
      ...(a.face ? { face: a.face } : {}),
      ...(Number.isInteger(a.count) ? { count: a.count } : {}),
      ...(a.fromLandmark ? { fromLandmark: true } : {}),
    })).filter((x) => x.model);
  }
  if (cur.stages && typeof cur.stages === "object") bp.stages = cur.stages;
  if (resolvedVignettes.length) {
    bp.vignettes = resolvedVignettes.map(({ v, parts }) => ({
      id: v.id,
      zone: v.zone,
      minLevel: Number.isInteger(v.minLevel) ? v.minLevel : 1,
      parts: parts.map(({ pt, m }) => ({
        modelId: pt.model,
        model: asModel(m),
        dx: finite(pt.dx) ? pt.dx : 0,
        dz: finite(pt.dz) ? pt.dz : 0,
        yaw: finite(pt.yaw) ? pt.yaw : 0,
      })).filter((p) => p.model),
    })).filter((v) => v.parts.length);
  }
  if (typeof cur.coast === "string") bp.coast = cur.coast;
  if (typeof cur.growth === "string") bp.growth = cur.growth;
  if (cur.growth === "preset") {
    const ids = (Array.isArray(cur.placements) ? cur.placements : [])
      .filter((p) => typeof p?.builtin === "string" && !builtinModel(p.builtin))
      .map((p) => (Number.isInteger(p.minLevel) ? { id: p.builtin, minLevel: p.minLevel } : p.builtin));
    if (typeof cur.landmark === "string" && !isAssetId(cur.landmark)) ids.push(cur.landmark);
    for (const a of effAnchors) {
      if (typeof a?.model === "string" && !isAssetId(a.model)) {
        ids.push(Number.isInteger(a.minLevel) ? { id: a.model, minLevel: a.minLevel } : a.model);
      }
    }
    if (rawZones) {
      for (const cfg of Object.values(rawZones)) {
        for (const entry of Array.isArray(cfg?.pool) ? cfg.pool : []) {
          const id = typeof entry === "string" ? entry : entry && typeof entry === "object" ? entry.model : null;
          if (typeof id === "string" && !isAssetId(id)) ids.push(id);
        }
      }
    }
    if (ids.length) bp.presetBuiltins = ids;
  }
  if (Array.isArray(cur.remove) && cur.remove.length) bp.remove = cur.remove;
  if (landmark && !bp.anchors?.some((a) => a.fromLandmark || a.at === "plaza.center")) {
    bp.landmark = landmark.w ? asModel(landmark) ?? undefined : { id: landmark.id };
  }
  if (!bp.landmark) delete bp.landmark;
  const rep = {};
  if (houses) {
    const h = asModel(houses);
    if (h) rep.houses = h;
  } else if (housesPool) {
    const arr = housesPool.map(asModel).filter(Boolean);
    if (arr.length) rep.houses = arr;
  } else if (housesMap) {
    const hm = {};
    for (const [fk, val] of housesMap) {
      if (Array.isArray(val)) {
        const arr = val.map(asModel).filter(Boolean);
        if (arr.length) hm[fk] = arr;
      } else {
        const r = asModel(val);
        if (r) hm[fk] = r;
      }
    }
    if (Object.keys(hm).length) rep.houses = hm;
  }
  const fl = {};
  for (const [from, m] of fillerSwaps) { const r = asModel(m); if (r) fl[from] = r; }
  if (Object.keys(fl).length) rep.fillers = fl;
  const inf = {};
  for (const [from, m] of infraSwaps) { const r = asModel(m); if (r) inf[from] = r; }
  if (Object.keys(inf).length) rep.infra = inf;
  const wk = {};
  for (const [from, m] of workSwaps) { const r = asModel(m); if (r) wk[from] = r; }
  if (Object.keys(wk).length) rep.works = wk;
  if (Object.keys(rep).length) bp.replace = rep;

  return {
    rev, bp, extraLots, errors, warnings, loading,
    sig: `${rev}|${states.join(",")}|${[...boxed].map((m) => m.id.slice(6, 14)).join(",")}`,
  };
}

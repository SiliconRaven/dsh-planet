// Island layout: where the homes, dock, workshop yard, plaza, work stations, level unlocks and trees
// are, and the spots people stand on. Island-local coordinates: +Y is the island's outward normal, the
// walkable ground is designed flat at y = groundY (per island, terrain.js), x/z on the island's tangent
// plane; the built island is bent onto the planet (bend.js, M3b §12): the ground under (x, z) is
// groundY − (R − √(R² − x² − z²)), while every place keeps its x/z.
//
// M3b (docs/M3b-world.md §2–§5): homes are person-sized (scale.js) and as many as growth.houses says;
// the coastline is organic and per terrain type (terrain.js); the level adds props (§3.2), which are
// obstacles like houses and trees.
// M4 (docs/M4-style-character.md §1): each style plans its town first (plan.js: streets, lots, the
// plaza, a landmark, the work district); the homes, the style's own buildings (fillers.js), the
// stations, the props and the trees then go on its lots, and the paint, the routes and the lamps
// follow its streets.
import { ISLAND_R0, clampSize, cyberMaxFloors, housesOf, islandSize } from "../shared/growth.js";
import { plotKey } from "../shared/buildCost.js";
import { defaultStyle, paletteOf, shapeOfStyle, snowyByDefault } from "../shared/styles.js";
import {
  LAMP_STYLES, MAX_AI_MODEL_TRIANGLES, QUALITY_PROFILES, RECIPE_ANCHOR_ATS,
  RECIPE_BUILTIN_VIGNETTES, RECIPE_FACES, RECIPE_SKYLINE_CURVES, RECIPE_WORK_KINDS,
  RECIPE_ZONES, ROAD_MARKINGS, STYLE_GROUNDS, VIGNETTE_OFFSET_MM,
  pruneAiModelBudget,
} from "../shared/recipe.js";
import { BODY_R, makeScale } from "./scale.js";
import { SILHOUETTES, islandShape, normCustomShape, pondContour } from "./terrain.js";
import { homeSize } from "./houses.js";
import { CYBER_SIZE, cyberLotSize } from "./cyberpunk.js";
import { neonSet } from "./cyber-kit.js";
import { STATION_DEFS, placeStationsSteps, stationBudget } from "./stations.js";
import { WORK_OF } from "./works.js";
import { EXTRA_MODELS, infraNone } from "./infra.js";
import { FILLERS, fillerFor } from "./fillers.js";
import { YARD, boxPointDist, boxSegDist, boxesOverlap, finishPlan, lotBox, makePlan, polyDist } from "./plan.js";
import { LEISURE } from "./leisure.js";
import { angleDiff, clamp, hashString, mulberry32, yawOf } from "./util.js";
import { assignNeonColors, cityTowerName, cyberTowerSpec, pickFillerForZone, roadTierOf, skylineProfile, zoneConfigOf } from "./zoning.js";
import { placeVignettes } from "./vignettes.js";
import { layoutTemplateIslandSteps, shouldUseTemplates } from "./templatePlanner.js";

export { BODY_R };
/** The smallest lot the plan lays out (most of the style's own buildings fit it). */
const LOT_MIN = { w: 0.078, d: 0.058 };

// ---- compatibility for dev/style-lab*.js (the art-direction lab, frozen): M1's constants and builder
/** M1's single ground height (islands now have their own: layout.groundY) */
export const GROUND_Y = 0.045;
/** M1's shore slope run */
export const SLOPE_RUN = 0.05;
/** Island-local height of the sea at distance rho, on the unit planet */
export const seaY = (rho) => Math.sqrt(Math.max(0, 1 - rho * rho)) - 1;
export const islandOuter = (r) => r + SLOPE_RUN;
export { buildIslandGeometry } from "./build.js";
/** Tree trunk + the bush at its foot, for clearance. */
const TREE_R = 0.009;
/** Vegetation per biome: how many trees (× the usual), which kinds (share), how close, how deep the band. */
const VEG = {
  meadow: { mul: 1, kinds: [["round", 0.72], ["pine", 0.28]] },
  forest: { mul: 2.1, gap: 0.022, band: 0.11, kinds: [["pine", 0.5], ["tallPine", 0.36], ["round", 0.14]] },
  sakura: { mul: 1.15, kinds: [["round", 0.88], ["pine", 0.12]] },
  autumn: { mul: 1.25, kinds: [["round", 0.8], ["pine", 0.2]] },
  tropical: { mul: 1.25, kinds: [["palm", 0.72], ["round", 0.28]] },
  snow: { mul: 1.2, gap: 0.026, kinds: [["pine", 0.62], ["tallPine", 0.38]] },
  oasis: { mul: 0.75, kinds: [["palm", 0.5], ["cactus", 0.5]] },
  jiangnan: { mul: 1.1, kinds: [["willow", 0.34], ["bamboo", 0.3], ["round", 0.36]] },
  highland: { mul: 0.72, gap: 0.034, kinds: [["shrub", 0.58], ["pine", 0.3], ["round", 0.12]] },
  // 都市: sparse urban street trees (cyberpunk keeps downtown crisp and neon-lit)
  city: { mul: 0.16, gap: 0.055, kinds: [["round", 0.9], ["pine", 0.1]] },
};

/** Nominal radius of an island (planet units): ISLAND_R0 × its size (docs/M3b-world.md §3.1). */
export function islandRadius(isl) {
  if (isl.kind === "raft") return 0.085;
  const size = isl.growth?.size ?? islandSize(isl.residents ?? 0);
  return ISLAND_R0 * clampSize(size);
}

/** What an island looks like: its style (the model's, or the default from its id), level, homes. */
export function islandSpec(isl, over = {}) {
  const style = isl.style ?? (isl.kind === "raft" ? null : defaultStyle(isl));
  const g = isl.growth ?? null;
  const level = clamp(Math.round(over.level ?? g?.level ?? 1), 1, 6);
  let houses = g?.houses?.length ?? isl.houses ?? housesOf(isl.residents ?? 0);
  if (isl.kind === "empty") houses = Math.max(1, houses);
  if (isl.kind === "raft") houses = 0;
  const size = g?.size ?? islandSize(isl.residents ?? 0);
  const look = style?.houseStyle ?? "cottage";
  // (a dev level override takes the city's extra storey away or adds it, as floorsOf would)
  const lvShift = over.level != null && g?.level ? (level >= 6 ? 1 : 0) - (g.level >= 6 ? 1 : 0) : 0;
  const maxFloor = look === "cyberpunk" ? cyberMaxFloors(size, level) : (level >= 6 ? 4 : 3);
  const floors = Array.from({ length: houses }, (_, i) => clamp((g?.houses?.[i]?.floors ?? 1) + lvShift, 1, maxFloor));
  const terrain = over.terrain ?? style?.terrain ?? "plain";
  const groundOverride = typeof style?.ground === "string" && style.ground !== "auto" && STYLE_GROUNDS.includes(style.ground) ? style.ground : null;
  const roadMarkings = typeof style?.roadMarkings === "string" && ROAD_MARKINGS.includes(style.roadMarkings) ? style.roadMarkings : "auto";
  const lampStyle = typeof style?.lampStyle === "string" && LAMP_STYLES.includes(style.lampStyle) ? style.lampStyle : "auto";
  const leisureStyle = typeof style?.leisureStyle === "string" && (style.leisureStyle === "auto" || style.leisureStyle === "none" || Object.hasOwn(LEISURE, style.leisureStyle))
    ? style.leisureStyle : "auto";
  return {
    style, level, houses, floors, terrain, shape: shapeOfStyle(style),
    biome: style?.biome ?? (snowyByDefault(isl) ? "snow" : "meadow"),
    houseStyle: level <= 1 ? "tent" : look,
    // the style the homes are built in (a level-1 tent is pitched in it too)
    look,
    groundOverride, roadMarkings, lampStyle, leisureStyle,
    extras: (style?.extras ?? []).slice(0, 6),
    specialty: g?.specialty ?? [],
    pal: style ? paletteOf(style) : paletteOf({ houseStyle: "cottage", palette: 0 }),
    lively: g?.lively ?? !!isl.active7d,
    size,
    seed: Number.isFinite(isl.seed) ? isl.seed >>> 0 : hashString(String(isl.id)),
  };
}

// ---------- a blueprint (docs/blueprint-api.md, docs/M4-style-character.md §7) ----------

const isObj = (v) => v != null && typeof v === "object" && !Array.isArray(v);
const HOUSE_FLOOR_KEY = /^([1-9]\+?|default)$/;
/** A model of the player's own: { build(P, ctx), w, d, h }, model millimetres, front +Z; else null. */
const userModel = (m) => (isObj(m) && typeof m.build === "function" && [m.w, m.d, m.h].every((v) => Number.isFinite(v) && v > 0) ? m : null);

function pickHousePoolEntry(entry, variant = 0) {
  if (entry == null) return null;
  if (Array.isArray(entry)) {
    const valid = entry.filter((x) => x != null);
    if (!valid.length) return null;
    const idx = Math.abs(Math.trunc(Number.isFinite(variant) ? variant : 0)) % valid.length;
    return valid[idx];
  }
  return entry;
}

/**
 * Resolve a house replacement spec (single model/string, array pool, OR per-floor map
 * { "1", "2", "3+", "default" } whose entries may be strings/models or arrays) for a home
 * of `floors` storeys and deterministic `variant` index. Returns the matched replacement or null.
 */
export function resolveHouseReplacement(housesSpec, floors = 1, variant = 0) {
  if (housesSpec == null) return null;
  if (typeof housesSpec === "string") return housesSpec;
  if (Array.isArray(housesSpec)) return pickHousePoolEntry(housesSpec, variant);
  if (!isObj(housesSpec)) return null;
  if (userModel(housesSpec) || (typeof housesSpec.id === "string" && Number.isFinite(housesSpec.w))) {
    return housesSpec;
  }
  const f = Math.max(1, Math.floor(Number.isFinite(floors) ? floors : 1));
  const exact = String(f);
  if (Object.hasOwn(housesSpec, exact) && housesSpec[exact] != null) return pickHousePoolEntry(housesSpec[exact], variant);
  for (let k = Math.min(9, f); k >= 1; k--) {
    const plusKey = `${k}+`;
    if (Object.hasOwn(housesSpec, plusKey) && housesSpec[plusKey] != null) return pickHousePoolEntry(housesSpec[plusKey], variant);
  }
  if (Object.hasOwn(housesSpec, "default") && housesSpec.default != null) return pickHousePoolEntry(housesSpec.default, variant);
  return null;
}
/** The entries a list of ids names, in its order, unknown ids left out; null when none is left. */
function entriesOf(list, byId) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const id of list) if (typeof id === "string" && byId.has(id) && !out.includes(byId.get(id))) out.push(byId.get(id));
  return out.length ? out : null;
}
/** The plaza a blueprint asks for, × the style's. */
const PLAZA_K = { small: 0.8, normal: 1, big: 1.3 };
const GROWTH_MODES = new Set(["style", "preset", "homes"]);
const INFRA_KINDS = new Set(["windmill", "clockTower", "tallTower", "lighthouse", "crane", "fountain", "well", "garden", "lamp", "pen", "campfire", "stall"]);
const WORK_KINDS = new Set(RECIPE_WORK_KINDS);
const ZONE_SET = new Set(RECIPE_ZONES);
const ANCHOR_AT_SET = new Set(RECIPE_ANCHOR_ATS);
const FACE_SET = new Set(RECIPE_FACES);
const SKYLINE_CURVE_SET = new Set(RECIPE_SKYLINE_CURVES);
const BUILTIN_VIG_SET = new Set(RECIPE_BUILTIN_VIGNETTES);

/**
 * opts.bp (normalized by the host already) read once more, defensively: what is not understood is
 * left out, nothing throws. Fillers and leisure pieces by id from any style; plan.kind and coast are
 * checked by makePlan. null when there is no blueprint.
 */
export function readBlueprint(bp, extraLots = null, level = 6) {
  if (!isObj(bp)) return null;
  const plan = isObj(bp.plan) ? bp.plan : {}, fl = isObj(bp.fillers) ? bp.fillers : {}, le = isObj(bp.leisure) ? bp.leisure : {};
  const rep = isObj(bp.replace) ? bp.replace : {};
  const fById = new Map(), lById = new Map();
  for (const list of Object.values(FILLERS)) for (const f of list) if (!fById.has(f.id)) fById.set(f.id, f);
  for (const list of Object.values(LEISURE)) for (const e of list) if (!lById.has(e.id)) lById.set(e.id, e);
  const num = (v, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : null);

  const resolveModel = (spec) => {
    if (userModel(spec)) {
      return {
        id: typeof spec.id === "string" ? spec.id : "custom",
        name: typeof spec.name === "string" ? spec.name : (typeof spec.id === "string" ? spec.id : "custom"),
        build: spec.build, w: spec.w, d: spec.d, h: spec.h,
        isAi: spec.isAi ?? true,
        triangles: Number.isFinite(spec.triangles) ? spec.triangles : 0,
        ...(spec.builtin ? { builtin: spec.builtin } : {}),
      };
    }
    if (isObj(spec) && spec.loading && Number.isFinite(spec.w) && spec.w > 0 && Number.isFinite(spec.d) && spec.d > 0) {
      return {
        id: typeof spec.id === "string" ? spec.id : "loading",
        name: typeof spec.name === "string" ? spec.name : "loading",
        w: spec.w, d: spec.d, h: Number.isFinite(spec.h) && spec.h > 0 ? spec.h : 24,
        isAi: true, triangles: Number.isFinite(spec.triangles) ? spec.triangles : 0, loading: true,
      };
    }
    if (isObj(spec) && typeof spec.infraKind === "string" && (INFRA_KINDS.has(spec.infraKind) || Object.hasOwn(EXTRA_MODELS, spec.infraKind))) {
      return {
        id: spec.infraKind, name: spec.infraKind,
        w: Number.isFinite(spec.w) ? spec.w : 36, d: Number.isFinite(spec.d) ? spec.d : 36, h: Number.isFinite(spec.h) ? spec.h : 48,
        infraKind: spec.infraKind, isAi: false, triangles: 0,
      };
    }
    if (typeof spec === "string") {
      if (fById.has(spec)) {
        const f = fById.get(spec);
        return { id: f.id, name: f.id, model: f, w: f.w, d: f.d, h: f.h ?? 40, minLevel: f.minLevel ?? 1, minSize: f.minSize ?? 0, weight: f.weight ?? 1, isAi: false, triangles: 0 };
      }
      if (lById.has(spec)) {
        const e = lById.get(spec);
        return { id: e.id, name: e.id, build: e.build, w: 32, d: 32, h: 24, minLevel: 1, minSize: 0, weight: 1, isAi: false, triangles: 0 };
      }
      if (INFRA_KINDS.has(spec) || Object.hasOwn(EXTRA_MODELS, spec)) {
        const rad = EXTRA_MODELS[spec]?.rad ?? 0.022;
        const span = Math.round(rad * 2000);
        return { id: spec, name: spec, w: span, d: span, h: Math.max(36, span), infraKind: spec, isAi: false, triangles: 0 };
      }
    }
    return null;
  };

  // ---- Recipe plan.zones / plan.skyline / plan.green
  let zones = null;
  if (isObj(plan.zones)) {
    const out = {};
    for (const z of RECIPE_ZONES) {
      const cfg = plan.zones[z];
      if (!isObj(cfg)) continue;
      const zOut = {};
      if (Number.isFinite(cfg.share)) zOut.share = clamp(cfg.share, 0, 1);
      if (Array.isArray(cfg.floors) && cfg.floors.length === 2 && Number.isFinite(cfg.floors[0]) && Number.isFinite(cfg.floors[1])) {
        const lo = clamp(Math.round(cfg.floors[0]), 1, 12);
        const hi = clamp(Math.round(cfg.floors[1]), lo, 12);
        zOut.floors = [lo, hi];
      }
      const rawPool = Array.isArray(cfg.resolvedPool) ? cfg.resolvedPool : Array.isArray(cfg.pool) ? cfg.pool : null;
      if (rawPool?.length) {
        const pool = [];
        for (const item of rawPool) {
          const isWeightedObj = isObj(item) && typeof item.model === "string" && !userModel(item) && !item.loading && !item.infraKind;
          const spec = isWeightedObj ? item.model : item;
          const m = resolveModel(spec);
          if (!m || m.infraKind) continue;
          const rawWeight = isObj(item) && Number.isFinite(item.weight) && item.weight > 0 ? item.weight : null;
          const rawMax = isObj(item) && Number.isFinite(item.max) && item.max >= 1 ? Math.floor(item.max) : null;
          pool.push({
            id: m.id, name: m.name, w: m.w, d: m.d, h: m.h,
            minLevel: m.model?.minLevel ?? 1, minSize: m.model?.minSize ?? 0,
            weight: rawWeight ?? m.model?.weight ?? 1,
            ...(rawMax != null ? { max: rawMax } : {}),
            model: m.model ?? null,
            user: m.build ? m : null,
            build: m.build ?? null,
            isAi: !!m.isAi, triangles: m.triangles ?? 0, loading: !!m.loading,
          });
        }
        if (pool.length) zOut.pool = pool;
      }
      if (Object.keys(zOut).length) out[z] = zOut;
    }
    if (Object.keys(out).length) zones = out;
  }
  let skyline = null;
  if (isObj(plan.skyline)) {
    const curve = typeof plan.skyline.curve === "string" && SKYLINE_CURVE_SET.has(plan.skyline.curve) ? plan.skyline.curve : null;
    const max = Number.isFinite(plan.skyline.max) ? clamp(Math.round(plan.skyline.max), 1, 16) : null;
    if (curve || max != null) skyline = { ...(curve ? { curve } : {}), ...(max != null ? { max } : {}) };
  }
  const green = Number.isFinite(plan.green) ? clamp(plan.green, 0, 0.3) : null;

  // ---- Recipe semantic anchors (and string landmark shorthand as plaza.center)
  const anchors = [];
  const hasExplicitAnchors = Array.isArray(bp.anchors);
  if (hasExplicitAnchors) {
    for (const raw of bp.anchors) {
      if (!isObj(raw) || !ANCHOR_AT_SET.has(raw.at)) continue;
      const m = resolveModel(raw.model);
      if (!m) continue;
      anchors.push({
        at: raw.at,
        model: m,
        modelId: typeof raw.modelId === "string" ? raw.modelId : m.id,
        minLevel: Number.isFinite(raw.minLevel) ? clamp(Math.round(raw.minLevel), 1, 6) : 1,
        face: typeof raw.face === "string" && FACE_SET.has(raw.face) ? raw.face : null,
        count: Number.isFinite(raw.count) ? clamp(Math.round(raw.count), 1, 12) : 1,
        fromLandmark: !!raw.fromLandmark,
      });
    }
  }
  // Legacy object landmark ({ id } or userModel) without anchors stays on plan.landmark lot for full v1 compatibility;
  // string landmark or landmark paired with anchors acts as { model, at: "plaza.center" } shorthand.
  const lmUser = userModel(bp.landmark);
  const lmId = typeof bp.landmark === "string" ? bp.landmark : isObj(bp.landmark) ? bp.landmark.id : null;
  let landmark = null;
  if (typeof bp.landmark === "string" || (bp.landmark && hasExplicitAnchors)) {
    if (!anchors.some((a) => a.at === "plaza.center")) {
      const m = resolveModel(bp.landmark);
      if (m) {
        anchors.unshift({
          at: "plaza.center",
          model: m,
          modelId: typeof bp.landmark === "string" ? bp.landmark : m.id,
          minLevel: 1,
          face: "plaza",
          count: 1,
          fromLandmark: true,
        });
      }
    }
  } else {
    landmark = lmUser ? { user: lmUser } : typeof lmId === "string" && fById.has(lmId) ? { model: fById.get(lmId) } : null;
  }

  // ---- Recipe custom vignettes
  const vignettes = [];
  if (Array.isArray(bp.vignettes)) {
    for (const v of bp.vignettes) {
      if (!isObj(v) || typeof v.id !== "string" || !ZONE_SET.has(v.zone) || !Array.isArray(v.parts)) continue;
      const parts = [];
      for (const pt of v.parts) {
        if (!isObj(pt)) continue;
        const m = resolveModel(pt.model);
        if (!m) continue;
        parts.push({
          modelId: typeof pt.modelId === "string" ? pt.modelId : m.id,
          model: m,
          dx: clamp(Number.isFinite(pt.dx) ? pt.dx : 0, -VIGNETTE_OFFSET_MM, VIGNETTE_OFFSET_MM),
          dz: clamp(Number.isFinite(pt.dz) ? pt.dz : 0, -VIGNETTE_OFFSET_MM, VIGNETTE_OFFSET_MM),
          yaw: Number.isFinite(pt.yaw) ? pt.yaw : 0,
        });
      }
      if (parts.length) {
        vignettes.push({
          id: v.id,
          zone: v.zone,
          minLevel: Number.isFinite(v.minLevel) ? clamp(Math.round(v.minLevel), 1, 6) : 1,
          parts,
        });
      }
    }
  }
  const customVigIds = new Set(vignettes.map((v) => v.id));

  // ---- Recipe stages ("1".."6": { unlock?, density?, floors? })
  let stages = null;
  if (isObj(bp.stages)) {
    const unlockedZones = new Set(), allZones = new Set(), zoneUnlockLevel = new Map();
    const unlockedInfra = new Set(), allInfra = new Set();
    const unlockedVignettes = new Set(), allVignettes = new Set();
    let stageDensity = null, stageFloors = null, any = false;
    for (let lv = 1; lv <= 6; lv++) {
      const st = bp.stages[String(lv)];
      if (!isObj(st)) continue;
      any = true;
      if (Array.isArray(st.unlock)) {
        for (const u of st.unlock) {
          if (typeof u !== "string") continue;
          if (ZONE_SET.has(u)) {
            allZones.add(u);
            if (!zoneUnlockLevel.has(u)) zoneUnlockLevel.set(u, lv);
            if (lv <= level) unlockedZones.add(u);
          }
          else if (INFRA_KINDS.has(u)) { allInfra.add(u); if (lv <= level) unlockedInfra.add(u); }
          else if (BUILTIN_VIG_SET.has(u) || customVigIds.has(u)) { allVignettes.add(u); if (lv <= level) unlockedVignettes.add(u); }
        }
      }
      if (lv <= level) {
        if (Number.isFinite(st.density)) stageDensity = clamp(st.density, 0, 1);
        if (Number.isFinite(st.floors)) stageFloors = clamp(Math.round(st.floors), 1, 16);
      }
    }
    if (any) {
      stages = { density: stageDensity, floors: stageFloors, unlockedZones, allZones, zoneUnlockLevel, unlockedInfra, allInfra, unlockedVignettes, allVignettes };
    }
  }

  // ---- Replacements: houses, fillers, infra, works
  const fillerSwap = new Map();
  if (isObj(rep.fillers)) for (const [id, m] of Object.entries(rep.fillers)) if (fById.has(id) && userModel(m)) fillerSwap.set(id, m);
  const infraSwap = new Map();
  if (isObj(rep.infra)) {
    for (const [kind, spec] of Object.entries(rep.infra)) {
      if (!INFRA_KINDS.has(kind)) continue;
      const m = resolveModel(spec);
      if (m) infraSwap.set(kind, m);
    }
  }
  const workSwap = new Map();
  if (isObj(rep.works)) {
    for (const [kind, spec] of Object.entries(rep.works)) {
      if (!WORK_KINDS.has(kind)) continue;
      const m = resolveModel(spec);
      if (m) workSwap.set(kind, m);
    }
  }
  const exOf = (list, byId) => { const e = entriesOf(list, byId); return e ? new Set(e.map((x) => x.id)) : null; };
  const fillerExclude = exOf(fl.exclude, fById), leisureExclude = exOf(le.exclude, lById);
  const remove = Array.isArray(bp.remove) ? new Set(bp.remove.filter((x) => typeof x === "string" && x.trim())) : null;
  const growth = typeof bp.growth === "string" && GROWTH_MODES.has(bp.growth) ? bp.growth : "style";
  let presetFillers = null, presetLeisure = null, presetInfra = null;
  if (growth === "preset") {
    const active = (item) => !(Number.isFinite(item?.minLevel) && level < item.minLevel);
    const zoneBuiltins = [];
    if (zones) {
      for (const zCfg of Object.values(zones)) {
        for (const item of zCfg.pool ?? []) if (item.model?.id) zoneBuiltins.push(item.model.id);
      }
    }
    const rawIds = [
      ...(Array.isArray(bp.presetBuiltins) ? bp.presetBuiltins.filter(active).map((x) => (typeof x === "string" ? x : x?.id)) : []),
      ...(Array.isArray(bp.placements) ? bp.placements.filter(active).map((p) => p?.builtin) : []),
      ...(Array.isArray(extraLots) ? extraLots.filter(active).map((e) => e?.builtin) : []),
      ...anchors.filter((a) => level >= a.minLevel).map((a) => a.modelId),
      ...zoneBuiltins,
      ...(typeof lmId === "string" ? [lmId] : []),
    ].filter((x) => typeof x === "string");
    presetFillers = (entriesOf([...(Array.isArray(fl.only) ? fl.only : []), ...fillerSwap.keys(), ...rawIds], fById) ?? []).filter((f) => !fillerExclude?.has(f.id));
    presetLeisure = (entriesOf([...(Array.isArray(le.only) ? le.only : []), ...rawIds], lById) ?? []).filter((e) => !leisureExclude?.has(e.id));
    presetInfra = new Set([
      ...rawIds.filter((id) => INFRA_KINDS.has(id)),
      ...(stages ? [...stages.unlockedInfra] : []),
    ]);
  }
  const normHouseEntry = (val) => {
    const one = userModel(val);
    if (one) return one;
    if (Array.isArray(val)) {
      const arr = val.map(userModel).filter(Boolean);
      return arr.length ? arr : null;
    }
    return null;
  };
  let housesRep = normHouseEntry(rep.houses);
  if (!housesRep && isObj(rep.houses)) {
    const hm = {};
    for (const [fk, spec] of Object.entries(rep.houses)) {
      if (!HOUSE_FLOOR_KEY.test(fk)) continue;
      const entry = normHouseEntry(spec);
      if (entry) hm[fk] = entry;
    }
    if (Object.keys(hm).length) housesRep = hm;
  }
  // ---- Data-driven custom block template (bp.template)
  let template = null;
  if (isObj(bp.template) && isObj(bp.template.skeleton) && Array.isArray(bp.template.skeleton.slots) && bp.template.skeleton.slots.length) {
    const rawBlocks = isObj(bp.template.blocks) ? bp.template.blocks : {};
    const blocksOut = {};
    for (const [bName, blk] of Object.entries(rawBlocks)) {
      if (!isObj(blk) || !Array.isArray(blk.items)) continue;
      blocksOut[bName] = {
        ...blk,
        items: blk.items.map((it) => {
          if (!isObj(it)) return it;
          const mSpec = it.resolvedModel ?? (typeof it.model === "string" ? it.model : null);
          const rm = mSpec ? resolveModel(mSpec) : null;
          return rm ? { ...it, resolvedModel: rm } : it;
        }),
      };
    }
    template = {
      ground: typeof bp.template.ground === "string" && STYLE_GROUNDS.includes(bp.template.ground) ? bp.template.ground : null,
      skeleton: bp.template.skeleton,
      blocks: blocksOut,
    };
  }
  // ---- Per-lot overrides (bp.lots)
  let lots = null;
  if (isObj(bp.lots)) {
    const lMap = new Map();
    for (const [lotKey, cfg] of Object.entries(bp.lots)) {
      if (!lotKey || !isObj(cfg)) continue;
      const mSpec = cfg.resolvedModel ?? (typeof cfg.model === "string" ? cfg.model : null);
      const m = mSpec ? resolveModel(mSpec) : null;
      lMap.set(lotKey, {
        model: m,
        mergeWith: Array.isArray(cfg.mergeWith) ? cfg.mergeWith.filter((s) => typeof s === "string" && s).slice(0, 4) : [],
        setback: Number.isFinite(cfg.setback) ? clamp(cfg.setback, 0, 40) : 0,
        gap: Number.isFinite(cfg.gap) ? clamp(cfg.gap, 0, 30) : 0,
        scale: Number.isFinite(cfg.scale) ? clamp(cfg.scale, 0.3, 2.0) : null,
        yaw: Number.isFinite(cfg.yaw) ? cfg.yaw : null,
        minLevel: Number.isFinite(cfg.minLevel) ? clamp(Math.round(cfg.minLevel), 1, 6) : 1,
      });
    }
    if (lMap.size) lots = lMap;
  }
  // ---- In-island terrain overrides (bp.terrain)
  let terrain = null;
  if (isObj(bp.terrain)) {
    const tOut = {};
    if (Array.isArray(bp.terrain.roads) && bp.terrain.roads.length) {
      tOut.roads = bp.terrain.roads.filter((r) => isObj(r) && Array.isArray(r.pts) && r.pts.length >= 2).slice(0, 16);
    }
    if (Array.isArray(bp.terrain.water) && bp.terrain.water.length) {
      tOut.water = bp.terrain.water.filter((w) => isObj(w) && Array.isArray(w.pts) && w.pts.length >= 2).slice(0, 8);
    }
    if (isObj(bp.terrain.plaza)) tOut.plaza = bp.terrain.plaza;
    if (isObj(bp.terrain.zoneGround)) {
      const zg = {};
      for (const [z, s] of Object.entries(bp.terrain.zoneGround)) {
        if ((z === "all" || z === "default" || ZONE_SET.has(z)) && typeof s === "string" && s !== "auto" && STYLE_GROUNDS.includes(s)) {
          zg[z] = s;
        }
      }
      if (Object.keys(zg).length) tOut.zoneGround = zg;
    }
    if (Object.keys(tOut).length) terrain = tOut;
  }
  const qualityProfile = typeof bp.qualityProfile === "string" && QUALITY_PROFILES.includes(bp.qualityProfile) ? bp.qualityProfile : "default";
  return {
    kind: typeof plan.kind === "string" ? plan.kind : null,
    // (the island's silhouette, terrain.js SILHOUETTES, or an AI's own outline (normCustomShape);
    // "auto" or anything else: the seed's)
    shape: SILHOUETTES.includes(plan.shape) ? plan.shape : normCustomShape(plan.shape),
    turn: num(plan.turn, -180, 180),
    density: num(plan.density, 0, 1),
    plazaK: typeof plan.plaza === "string" && Object.hasOwn(PLAZA_K, plan.plaza) ? PLAZA_K[plan.plaza] : 1,
    zones, skyline, green,
    anchors: anchors.length ? anchors : null,
    stages,
    vignettes: vignettes.length ? vignettes : null,
    template, lots, terrain, qualityProfile,
    fillerOnly: entriesOf(fl.only, fById), fillerExclude,
    fillerMax: Number.isFinite(fl.max) ? clamp(Math.floor(fl.max), 0, 40) : null,
    leisureOnly: entriesOf(le.only, lById), leisureExclude,
    coast: typeof bp.coast === "string" ? bp.coast : null,
    landmark, houses: housesRep, fillerSwap, infraSwap, workSwap,
    remove: remove?.size ? remove : null,
    growth, presetFillers, presetLeisure, presetInfra,
  };
}
/** fillers.js fillerFor over a pool of entries (a blueprint's): the same weighted draw. */
/** how many times one of the style's own buildings may stand on an island */
export const MAX_SAME = 2;
/** how far one of the style's own buildings may be scaled down to fit a lot */
const SCALE_MIN = 0.72;

function drawFiller(pool, { level, size, rnd }) {
  const eligible = pool.filter((f) => !f.templateOnly && level >= f.minLevel && size >= (f.minSize ?? 0));
  if (!eligible.length) return null;
  let roll = rnd() * eligible.reduce((n, f) => n + (f.weight ?? 1), 0);
  for (const f of eligible) {
    roll -= f.weight ?? 1;
    if (roll < 0) return f;
  }
  return eligible.at(-1);
}
/** How big a model (mm) may be on a w × d footprint (island units), aspect kept: × the model's own size. */
const fitK = (m, w, d) => Math.min(w / (m.w / 1000), d / (m.d / 1000));

// ---------- layout ----------

/**
 * Deterministic layout. opts: { S (scale table), R (planet radius), level, terrain (dev overrides),
 * extraLots (placements from outside the plan), bp (a blueprint: readBlueprint) }.
 */
/** Run a stepping generator to its end (the sync form of a time-sliced job). */
export function runSteps(it) { for (;;) { const r = it.next(); if (r.done) return r.value; } }
export function layoutIsland(isl, opts = {}) { return runSteps(layoutSteps(isl, opts)); }
/** layoutIsland in steps: yields between the costly parts (the engine builds islands across frames). */
export function* layoutSteps(isl, opts = {}) {
  const S = opts.S ?? makeScale();
  const R = opts.R ?? 1;
  const spec = islandSpec(isl, opts);
  if (isl.kind === "raft") return layoutRaft(isl, S);
  const rN = ISLAND_R0 * clampSize(spec.size);
  const rnd = mulberry32(spec.seed ^ 0x9e3779b9);
  const dockA = rnd() * Math.PI * 2;
  rnd(); // (the workshop's angle once: the plan places the works now; the draw keeps the stream as it was)
  // (a blueprint: the player's or an agent's knobs and models, docs/blueprint-api.md)
  const level = spec.level;
  const activeExtraLots = Array.isArray(opts.extraLots) ? opts.extraLots.filter((e) => !(Number.isFinite(e?.minLevel) && level < e.minLevel)) : opts.extraLots;
  const B = readBlueprint(opts.bp, activeExtraLots, level);
  // Block-template planner for medieval, outpost, and steampunk (#34)
  if (shouldUseTemplates(spec, B, { ...opts, extraLots: activeExtraLots })) {
    return yield* layoutTemplateIslandSteps(isl, {
      S, R, spec, B, opts,
      findRoute, walkGrid, spotProblem, addLeisureSpots,
    });
  }
  const noInfra = (kind) => (kind === "lamp" && spec.lampStyle === "none")
    || infraNone(spec.look, kind)
    || (INFRA_KINDS.has(kind) && (
      (B?.stages?.allInfra?.has(kind) && !B.stages.unlockedInfra.has(kind))
      || B?.growth === "homes"
      || (B?.growth === "preset" && !B.presetInfra.has(kind) && !((kind === "windmill" || kind === "lighthouse") && spec.extras.includes(kind)))
    ));
  // (an oasis has its pool, and so has a 江南 island: its lotus pond; the silhouette is the seed's
  // unless a blueprint names one)
  const shape = islandShape({ id: isl.id, seed: spec.seed, rN, R, terrain: spec.terrain, size: spec.size, level: spec.level, dockA, oasis: spec.biome === "oasis" || spec.biome === "jiangnan", silhouette: B?.shape ?? spec.shape });
  if (noInfra("lighthouse") && shape.lightIslet) { shape.lightIslet.light = false; if (shape.lightIslet.purpose === "light") shape.islets.splice(shape.islets.indexOf(shape.lightIslet), 1); shape.lightIslet = null; }
  const { edge, inside, groundY } = shape;

  // ---- plaza, pole (the flag stands at the centre; level 4: on the fountain), cheer ring, stroll loop
  const fountainR = 0.021;
  // (a fountain plaza wants room: a tiny island keeps the small plaza and its pole; a blueprint's plaza
  // is smaller or bigger, and the loop and the rings round it follow. By the land there is — an
  // archipelago's main island is smaller than its room —, the plaza sized to the town round it)
  const land = shape.maxEdge / 1.12;
  const fountain = level >= 4 && land >= 0.21 && !noInfra("fountain");
  const plazaR = (fountain && land >= 0.26 ? S.plaza * 1.5 : S.plaza * (fountain ? 1.25 : 1)) * (B?.plazaK ?? 1);
  const pole = { x: 0, z: 0, rad: fountain ? fountainR : 0.004 };
  const cheerR = Math.max(0.022, pole.rad + BODY_R + 0.006);
  const loopR = Math.max(cheerR + 0.021, plazaR + 0.004);
  const obstacles = [{ kind: fountain ? "fountain" : "pole", ...pole }];
  const spotsAll = []; // every standing spot, for clearance
  const keep = (list) => { for (const s of list) spotsAll.push([s[0], s[1]]); return list; };

  // ---- the dock street
  const dockW = level >= 4 ? S.dock.wBig : S.dock.w;
  const eDock = edge(dockA);
  const dockTo = shape.prof.waterR(dockA) + 0.03;
  const dock = { a: dockA, from: eDock - 0.014, to: dockTo, width: dockW, big: level >= 4 };
  const dockOff = (x, z) => {
    const ca = Math.cos(dockA), sa = Math.sin(dockA);
    const along = x * ca + z * sa, across = Math.abs(-x * sa + z * ca);
    return along < loopR ? Infinity : across;
  };

  // ---- the plan (plan.js, docs/M4-style-character.md §1): streets, lots and what each lot is for
  // Planner 2.0 growth stability: pass level- and floors-invariant planning dimensions (canonical 3-floor
  // lot size, full fountain plaza clearance, full dock width, and level-invariant specialty count) so
  // upgrading an island from lv1 -> lv6 or adding conversations never shifts existing streets or lots.
  const hs = homeSize(S, spec.houseStyle, Math.max(...spec.floors, 1), spec.look);
  const hw = hs.w, hd = hs.d;
  const planHome = spec.look === "cyberpunk" ? cyberLotSize(S, 1, CYBER_SIZE) : homeSize(S, spec.look, 2, spec.look);
  const planFountain = land >= 0.21 && !noInfra("fountain");
  const planPlazaR = (planFountain && land >= 0.26 ? S.plaza * 1.5 : S.plaza * (planFountain ? 1.25 : 1)) * (B?.plazaK ?? 1);
  const planCheerR = Math.max(0.022, (planFountain ? fountainR : 0.004) + BODY_R + 0.006);
  const planLoopR = Math.max(planCheerR + 0.021, planPlazaR + 0.004);
  const halfDiag = Math.hypot(hw, hd) / 2;
  const front = 0.034; // the spots in front of a door reach this far out
  const ring0 = loopR + BODY_R + 0.006 + front + hd / 2;
  // the specialty buildings of the top two lines of work (M3b §3.4), from the village (level 2) on
  const specWorkKinds = spec.specialty.slice(0, 2).filter((x) => x.share > 0.05).map((x) => WORK_OF[x.kind]).filter(Boolean);
  const works = level >= 2 ? specWorkKinds : [];
  const plan = makePlan({
    shape, look: spec.look, biome: spec.biome, level, size: spec.size, S, dockA, dockW: S.dock.wBig,
    plazaR: planPlazaR, loopR: planLoopR,
    lotW: Math.max(planHome.w, LOT_MIN.w), lotD: Math.max(planHome.d, LOT_MIN.d), houses: spec.houses, seed: spec.seed,
    budget: stationBudget(rN), works: works.length, planWorks: specWorkKinds.length, debug: opts.planDebug, extraLots: activeExtraLots,
    kind: B?.kind, turn: B?.turn ? (B.turn * Math.PI) / 180 : 0, density: B?.density, coast: B?.coast,
    zoneOverrides: B?.zones ?? null, greenOverride: B?.green ?? null,
  });
  const workA = plan.workA;
  const yard = plan.yard;
  const pondClear = (x, z, m) => !shape.inPond(x, z, m);

  // ---- Blueprint terrain overrides (roads, water + bridges, plaza, zoneGround)
  const customWater = [];
  const terrainBridgeNodes = [];
  const zoneGroundPatches = [];
  let terrainEffectiveGround = null;
  const unitToWorld = (u, v, margin = 0.008) => {
    const scaleR = shape.maxEdge * 0.90;
    let x = clamp(Number.isFinite(u) ? u : 0, -0.95, 0.95) * scaleR;
    let z = clamp(Number.isFinite(v) ? v : 0, -0.95, 0.95) * scaleR;
    const a = Math.atan2(z, x), rho = Math.hypot(x, z), lim = Math.max(0.02, edge(a) - margin);
    if (rho > lim && rho > 1e-6) { x *= lim / rho; z *= lim / rho; }
    return [x, z];
  };
  const samplePoly = (pts, frac) => {
    const segs = [];
    let total = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len > 1e-6) { segs.push({ ax, az, bx, bz, len, s0: total, s1: total + len }); total += len; }
    }
    if (!segs.length) return null;
    const target = clamp(frac, 0, 1) * total;
    const seg = segs.find((s) => target <= s.s1 + 1e-9) ?? segs[segs.length - 1];
    const u = clamp((target - seg.s0) / seg.len, 0, 1);
    return { x: seg.ax + (seg.bx - seg.ax) * u, z: seg.az + (seg.bz - seg.az) * u, tx: (seg.bx - seg.ax) / seg.len, tz: (seg.bz - seg.az) / seg.len };
  };
  if (B?.terrain) {
    if (B.terrain.plaza) {
      const tp = B.terrain.plaza;
      const [px, pz] = unitToWorld(tp.x ?? 0, tp.z ?? 0, 0.05);
      const pr = Number.isFinite(tp.r) && tp.r > 0
        ? clamp(tp.r > 1 ? tp.r * 0.001 : tp.r * rN, S.plaza * 0.6, shape.maxEdge * 0.35)
        : plan.plaza.r;
      plan.plaza = { ...plan.plaza, x: px, z: pz, r: pr };
    }
    if (B.terrain.roads?.length) {
      for (const rd of B.terrain.roads) {
        const pts = rd.pts.map(([u, v]) => unitToWorld(u, v, 0.008));
        const tier = rd.tier === "arterial" || rd.tier === "alley" ? rd.tier : "street";
        const w = Number.isFinite(rd.w) && rd.w > 0
          ? (rd.w > 1 ? rd.w * 0.001 : rd.w)
          : (tier === "arterial" ? 0.048 : tier === "alley" ? 0.022 : 0.036);
        const st = {
          id: plan.streets.length, pts, w, F: w / 2 + 0.024,
          kind: tier === "arterial" ? "main" : tier === "alley" ? "lane" : "street",
          tier, main: true, customRoad: true,
        };
        plan.streets.push(st);
        for (const l of plan.lots) {
          if (!l || l.use === "extra") continue;
          for (let i = 0; i + 1 < pts.length; i++) {
            if (boxSegDist(l.B, pts[i], pts[i + 1]) < w / 2 + 0.002) {
              l.use = "void"; l.pass1Void = true;
              break;
            }
          }
        }
      }
    }
    if (B.terrain.water?.length) {
      for (const wt of B.terrain.water) {
        const cPts = wt.pts.map(([u, v]) => unitToWorld(u, v, 0.004));
        const cw = Number.isFinite(wt.w) && wt.w > 0
          ? (wt.w > 1 ? wt.w * 0.001 : Math.max(0.016, wt.w * rN))
          : 0.038;
        const bridges = [];
        for (const rawBr of Array.isArray(wt.bridges) ? wt.bridges : []) {
          const br = typeof rawBr === "number" && Number.isFinite(rawBr)
            ? { t: rawBr }
            : (isObj(rawBr) ? rawBr : null);
          if (!br) continue;
          let bx, bz, byaw;
          if (Number.isFinite(br.t)) {
            const sp = samplePoly(cPts, br.t);
            if (!sp) continue;
            bx = sp.x; bz = sp.z;
            byaw = Number.isFinite(br.yaw) ? br.yaw : yawOf(sp.tx, sp.tz);
          } else {
            const bu = Array.isArray(br.at) ? br.at[0] : (br.x ?? 0);
            const bv = Array.isArray(br.at) ? br.at[1] : (br.z ?? 0);
            [bx, bz] = unitToWorld(bu, bv, 0.014);
            byaw = Number.isFinite(br.yaw) ? br.yaw : 0;
          }
          const bw = Number.isFinite(br.w) && br.w > 0 ? (br.w > 1 ? br.w * 0.001 : br.w) : 0.028;
          const blen = Number.isFinite(br.len) && br.len > 0 ? (br.len > 1 ? br.len * 0.001 : br.len) : cw * 1.45;
          bridges.push({ x: bx, z: bz, yaw: byaw, w: bw, len: blen });
          const rx = Math.cos(byaw), rz = -Math.sin(byaw);
          terrainBridgeNodes.push([bx, bz], [bx + rx * (cw * 0.9), bz + rz * (cw * 0.9)], [bx - rx * (cw * 0.9), bz - rz * (cw * 0.9)]);
        }
        customWater.push({ kind: wt.kind ?? "river", pts: cPts, w: cw, bridges });
        for (const l of plan.lots) {
          if (!l || l.use === "extra") continue;
          for (let i = 0; i + 1 < cPts.length; i++) {
            if (boxSegDist(l.B, cPts[i], cPts[i + 1]) < cw * 0.5 + 0.004) {
              l.use = "void"; l.pass1Void = true;
              break;
            }
          }
        }
        for (let i = 0; i + 1 < cPts.length; i++) {
          const [ax, az] = cPts[i], [bx, bz] = cPts[i + 1];
          const len = Math.hypot(bx - ax, bz - az);
          const n = Math.max(1, Math.ceil(len / Math.max(0.012, cw * 0.52)));
          for (let k = 0; k <= n; k++) {
            const px = ax + ((bx - ax) * k) / n, pz = az + ((bz - az) * k) / n;
            if (Math.hypot(px, pz) < loopR + cw * 0.45 + BODY_R + 0.006) continue;
            if (bridges.some((br) => Math.hypot(px - br.x, pz - br.z) < Math.max(br.w * 1.3, cw * 1.2))) continue;
            obstacles.push({ kind: "canal", x: px, z: pz, rad: cw * 0.40 });
          }
        }
      }
    }
    if (B.terrain.zoneGround) {
      terrainEffectiveGround = B.terrain.zoneGround.all ?? B.terrain.zoneGround.default ?? null;
      for (const l of plan.lots) {
        if (!l || l.use === "extra" || !l.zone) continue;
        const surf = B.terrain.zoneGround[l.zone];
        if (surf) {
          zoneGroundPatches.push({ kind: "rect", x: l.x, z: l.z, w: l.w + 0.016, d: l.d + 0.016, yaw: l.yaw, surface: surf, zone: l.zone, layer: 2 });
        }
      }
    }
  }

  // ---- Per-lot overrides (blueprint.lots: mergeWith, setback, gap, model reservation)
  if (B?.lots?.size) {
    const lotByKey = new Map();
    for (const l of plan.lots) {
      if (!l) continue;
      if (l.lotKey) lotByKey.set(l.lotKey, l);
      if (l.id != null) lotByKey.set(String(l.id), l);
    }
    const boxCornersOf = (B0) => [
      [B0.cx + B0.ux * B0.hu + B0.vx * B0.hv, B0.cz + B0.uz * B0.hu + B0.vz * B0.hv],
      [B0.cx + B0.ux * B0.hu - B0.vx * B0.hv, B0.cz + B0.uz * B0.hu - B0.vz * B0.hv],
      [B0.cx - B0.ux * B0.hu - B0.vx * B0.hv, B0.cz - B0.uz * B0.hu - B0.vz * B0.hv],
      [B0.cx - B0.ux * B0.hu + B0.vx * B0.hv, B0.cz - B0.uz * B0.hu + B0.vz * B0.hv],
    ];
    for (const [key, cfg] of B.lots.entries()) {
      const l = lotByKey.get(key);
      if (!l || l.use === "extra" || l.mergedInto) continue;
      if (cfg.mergeWith?.length) {
        const absorbed = cfg.mergeWith
          .map((nk) => lotByKey.get(nk))
          .filter((nb) => nb && nb !== l && nb.use !== "extra" && !nb.mergedInto);
        if (absorbed.length) {
          const ux = l.fx, uz = l.fz;
          const vx = -l.fz, vz = l.fx;
          let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
          for (const item of [l, ...absorbed]) {
            for (const [cx, cz] of boxCornersOf(item.B)) {
              const dx = cx - l.x, dz = cz - l.z;
              const pu = dx * ux + dz * uz;
              const pv = dx * vx + dz * vz;
              if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
              if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
            }
          }
          const cu = (minU + maxU) * 0.5, cv = (minV + maxV) * 0.5;
          l.x = l.x + ux * cu + vx * cv;
          l.z = l.z + uz * cu + vz * cv;
          l.w = Math.max(0.012, maxV - minV);
          l.d = Math.max(0.012, maxU - minU);
          l.B = lotBox(l);
          l.BY = lotBox(l, YARD);
          l.lotMerged = true;
          for (const nb of absorbed) {
            nb.use = "void";
            nb.pass1Void = true;
            nb.mergedInto = l.lotKey ?? String(l.id);
          }
        }
      }
      if (cfg.setback > 0) {
        const sb = cfg.setback * 0.001;
        l.x -= l.fx * sb;
        l.z -= l.fz * sb;
        l.B = lotBox(l);
        l.BY = lotBox(l, YARD);
      }
      if (cfg.gap > 0) {
        const g2 = cfg.gap * 0.002;
        l.w = Math.max(0.012, l.w - g2);
        l.d = Math.max(0.012, l.d - g2);
        l.B = lotBox(l);
        l.BY = lotBox(l, YARD);
      }
      if (cfg.model) {
        if (l.use === "home") l.use = null;
        l.lotOverride = cfg;
        l.lotOverrideReserved = true;
        l.anchorReserved = true;
      }
    }
  }

  // ---- homes on the plan's home lots, the best first (house i on the i-th); anchored at lot centre
  // so upgrading a home in place (tent -> 1F -> 4F) never drifts its (x, z) coordinates
  const homeZonePri = (l) => (spec.look === "cyberpunk" ? ({ residential: 0, commercial: 1, waterfront: 2, core: 3 }[l.zone] ?? 4) : (l.zone === "core" ? 1 : 0));
  const homes = plan.lots.filter((l) => l.use === "home")
    .sort((p, q) => homeZonePri(p) - homeZonePri(q) || (p.hs ?? 0) - (q.hs ?? 0) || (p.lotKey < q.lotKey ? -1 : p.lotKey > q.lotKey ? 1 : p.id - q.id))
    .map((l) => ({ x: l.x, z: l.z, fx: l.fx, fz: l.fz, w: l.w, d: l.d, lot: l.id, lotKey: l.lotKey ?? null, zone: l.zone ?? "residential", radialU: l.radialU ?? 0.5 }));
  // (more homes than the plan has lots for — a tiny island: closer in, wherever there is room, never on a street)
  // Use canonical level- & floor-invariant planning dimensions (planHome, planLoopR, S.dock.wBig) so overflow
  // homes on small islands NEVER drift when upgrading lv1 -> lv3 -> lv6!
  const tentRef = homeSize(S, "tent", 1, spec.look);
  const ovW = Math.max(planHome.w, tentRef.w);
  const ovD = Math.max(planHome.d, tentRef.d);
  const ovHalfDiag = Math.hypot(ovW, ovD) / 2;
  const ovDockW = S.dock.wBig;
  const ovLoopR = planLoopR;
  const ovRing0 = ovLoopR + BODY_R + 0.006 + front + ovD / 2;
  const ovDockOff = (x, z) => {
    const ca = Math.cos(dockA), sa = Math.sin(dockA);
    const along = x * ca + z * sa, across = Math.abs(-x * sa + z * ca);
    return along < ovLoopR ? Infinity : across;
  };
  const lotClear = (x, z, r) => plan.lots.every((l) => !l.use || l.use === "void" || boxPointDist(l.BY, x, z) > r)
    && !(plan.district && Math.hypot(x - plan.district.x, z - plan.district.z) < plan.district.r * 0.7 + r * 0.5);
  const boxClearOfStreets = (B, pad = 0.0015) => plan.streets.every((st) => {
    const lim = st.w / 2 + pad;
    for (let i = 0; i + 1 < st.pts.length; i++) if (boxSegDist(B, st.pts[i], st.pts[i + 1]) < lim) return false;
    return true;
  });
  const boxOnLand = (B, margin = 0.002) => {
    if (!inside(B.cx, B.cz, margin)) return false;
    for (const [su, sv] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const cx = B.cx + B.ux * B.hu * su + B.vx * B.hv * sv;
      const cz = B.cz + B.uz * B.hu * su + B.vz * B.hv * sv;
      if (!inside(cx, cz, margin)) return false;
    }
    return true;
  };
  for (let tries = 0; homes.length < spec.houses && tries < 720; tries++) {
    const a = dockA + Math.PI + (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 0.05;
    const rho = ovRing0 - 0.004 * Math.floor(tries / 120);
    const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
    // (clear of the workshop yard and the work cells round it)
    if (Math.abs(angleDiff(a, dockA)) < 0.5 || Math.hypot(x - yard.x, z - yard.z) < yard.rad * 1.3 + ovHalfDiag) continue;
    const hBox = lotBox({ x, z, fx: -Math.cos(a), fz: -Math.sin(a), w: ovW, d: ovD });
    if (!boxOnLand(hBox, 0.002) || !pondClear(x, z, ovHalfDiag + 0.01) || !lotClear(x, z, ovHalfDiag)) continue;
    if (ovDockOff(x, z) < ovDockW / 2 + ovHalfDiag + 0.012) continue;
    if (boxPointDist(hBox, 0, 0) < ovLoopR + BODY_R + 0.004) continue;
    if (!boxClearOfStreets(hBox, 0.002)) continue;
    if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < ovHalfDiag * 2 + 0.03)) continue;
    homes.push({ x, z, fx: -Math.cos(a), fz: -Math.sin(a), w: ovW, d: ovD, lot: -1 });
  }
  // (placements are solid and never moved: no squeezed-in home goes over one — an AI's city that fills
  // the island leaves fewer homes, and their people share, rather than a house on the AI's ring road)
  const extraBoxes = plan.lots.filter((l) => l.use === "extra").map((l) => l.B);
  const extraClear = (x, z, r) => extraBoxes.every((E) => boxPointDist(E, x, z) > r);
  // (last resort: anywhere on the top a home fits, strictly clear of streets and the stroll loop)
  for (let pass = 0; pass < 2; pass++) for (let gx = -1; homes.length < spec.houses && gx <= 1; gx += 0.05) {
    for (let gz = -1; homes.length < spec.houses && gz <= 1; gz += 0.05) {
      const x = gx * shape.maxEdge, z = gz * shape.maxEdge, rho = Math.hypot(x, z), a = Math.atan2(z, x);
      if (rho < ovLoopR + BODY_R + ovD / 2 + 0.004 || Math.hypot(x - yard.x, z - yard.z) < yard.rad * (pass ? 0.4 : 1.3) + ovHalfDiag * 0.6) continue;
      if (!pass && !lotClear(x, z, ovHalfDiag * 0.6)) continue;
      if (!extraClear(x, z, ovHalfDiag)) continue;
      // (never across the way to the dock or any street)
      if (ovDockOff(x, z) < ovDockW / 2 + ovHalfDiag * (pass ? 0.7 : 1) + 0.01) continue;
      const hBox = lotBox({ x, z, fx: -Math.cos(a), fz: -Math.sin(a), w: ovW, d: ovD });
      if (!boxOnLand(hBox, 0.002) || boxPointDist(hBox, 0, 0) < ovLoopR + BODY_R + 0.004) continue;
      if (!boxClearOfStreets(hBox, 0.002)) continue;
      if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < ovHalfDiag * 2 + 0.02)) continue;
      homes.push({ x, z, fx: -Math.cos(a), fz: -Math.sin(a), w: ovW, d: ovD, lot: -1 });
    }
  }
  // (a full island — many homes on a small top, an archipelago's main island —: packed by their real
  // footprints, the strip before the door kept and a lane between neighbours, on a finer grid)
  if (homes.length < spec.houses) {
    const foot = (h) => lotBox({ x: h.x, z: h.z, fx: h.fx, fz: h.fz, w: h.w ?? ovW, d: h.d ?? ovD }, YARD * 0.6);
    const taken = homes.map(foot);
    // (facing the middle, else square to the plan's axis with the door on the side nearest it: rows pack where fans do not)
    const fa = plan.axis.a;
    for (const [step, stPad, shrink, yardMul] of [[0.025, 0.0015, 1, 0.4], [0.015, 0.0008, 1, 0.4], [0.012, 0.0005, 0.88, 0], [0.012, 0.0005, 0.78, 0]]) {
      const tw = ovW * shrink, td = ovD * shrink;
      for (let gx = -1; homes.length < spec.houses && gx <= 1; gx += step) for (let gz = -1; homes.length < spec.houses && gz <= 1; gz += step) {
        const x = gx * shape.maxEdge, z = gz * shape.maxEdge, rho = Math.hypot(x, z), a = Math.atan2(-z, -x);
        if (rho < ovLoopR + BODY_R + td / 2 + 0.002) continue;
        if (yardMul > 0 && Math.hypot(x - yard.x, z - yard.z) < yard.rad * yardMul + ovHalfDiag * 0.6) continue;
        if (ovDockOff(x, z) < ovDockW / 2 + td * 0.5 + 0.006) continue;
        const faces = [0, 1, 2, 3].map((k) => fa + (k * Math.PI) / 2).sort((p, q) => Math.abs(angleDiff(p, a)) - Math.abs(angleDiff(q, a)));
        for (const f of [a, ...faces.slice(0, 2)]) {
          const h = { x, z, fx: Math.cos(f), fz: Math.sin(f), w: tw, d: td, lot: -1 };
          const B = foot(h);
          const rawB = lotBox({ x: h.x, z: h.z, fx: h.fx, fz: h.fz, w: tw, d: td });
          if (!boxOnLand(rawB, 0.002)) continue;
          if (boxPointDist(rawB, 0, 0) < ovLoopR + BODY_R + 0.004) continue;
          if (!inside(x + h.fx * (td / 2 + 0.01), z + h.fz * (td / 2 + 0.01), 0.004)) continue;
          if (!boxClearOfStreets(rawB, stPad)) continue;
          if (taken.some((T) => boxesOverlap(B, T, 2 * BODY_R + 0.002))) continue;
          if (extraBoxes.some((E) => boxesOverlap(B, E, BODY_R))) continue;
          homes.push(h); taken.push(B);
          break;
        }
      }
    }
  }
  // (a lot a squeezed-in home actually overlaps is nobody else's)
  for (const h of homes) if (h.lot < 0) {
    const hBox = lotBox({ x: h.x, z: h.z, fx: h.fx, fz: h.fz, w: hw, d: h.d }, YARD * 0.5);
    for (const l of plan.lots) if (!l.use && boxesOverlap(hBox, l.BY, 0.004)) l.use = "blocked";
  }
  // Architectural slenderness + island-proportion cap for cyberpunk towers so narrow lots never turn into
  // paper-thin needles and large-person packs (e.g. chibi) keep harmonious tower-to-island proportions.
  const cyberFitFloors = (rawF, lw, ld) => {
    const span = Math.sqrt(Math.max(0.0004, lw * ld));
    const maxRatio = lw >= 0.076 ? 12.6 : lw >= 0.066 ? 10.6 : lw >= 0.054 ? 9.2 : 8.0;
    const aspectCap = Math.max(2, Math.floor((span * maxRatio) / S.storey));
    const islandCap = Math.max(4, Math.floor((shape.maxEdge * 2.65) / S.storey));
    return clamp(Math.min(rawF, aspectCap, islandCap), 1, 16);
  };
  const houses = homes.map((hm, i) => {
    const baseFloors = spec.floors[i] ?? 1;
    let floors = baseFloors;
    let tower = null;
    const zFloors = B?.zones?.[hm.zone ?? "residential"]?.floors;
    const maxF = B?.stages?.floors ?? B?.skyline?.max ?? null;
    if (spec.houseStyle === "cyberpunk") {
      const ct = cyberTowerSpec({
        zone: hm.zone ?? "residential",
        radialU: hm.radialU ?? 0.5,
        level,
        size: spec.size,
        seed: spec.seed,
        lotKey: hm.lotKey ?? `h${i}`,
        baseFloors,
        isHome: true,
      });
      // Respect explicit dev overrides (> 4) while lifting normal 1..4 growth floors via skylineProfile.
      let rawF = baseFloors > 4 ? Math.min(baseFloors, ct.cap) : ct.floors;
      if (Array.isArray(zFloors) && zFloors.length === 2) {
        const capF = maxF != null ? Math.min(zFloors[1], maxF, ct.cap) : Math.min(zFloors[1], ct.cap);
        const minF = Math.min(zFloors[0], capF);
        rawF = clamp(rawF, minF, capF);
      } else if (maxF != null) {
        rawF = clamp(rawF, 1, Math.min(maxF, ct.cap));
      }
      const lw = hm.lot >= 0 && hm.w ? hm.w : cyberLotSize(S, rawF, CYBER_SIZE).w;
      const ld = hm.lot >= 0 && hm.d ? hm.d : cyberLotSize(S, rawF, CYBER_SIZE).d;
      floors = cyberFitFloors(rawF, lw, ld);
      tower = (lw < 0.044 || ld < 0.036 || floors <= 2) ? "slab"
        : (ct.tower === "twin" && lw < 0.066) ? "chamfer" : ct.tower;
    } else if (Array.isArray(zFloors) && zFloors.length === 2) {
      const capF = maxF != null ? Math.min(zFloors[1], maxF, 4) : Math.min(zFloors[1], 4);
      const minF = Math.min(zFloors[0], capF);
      floors = clamp(floors, minF, capF);
    } else if (maxF != null) {
      floors = clamp(floors, 1, Math.min(maxF, 4));
    }
    const own = spec.houseStyle === "cyberpunk" ? cyberLotSize(S, floors, CYBER_SIZE) : homeSize(S, spec.houseStyle, floors, spec.look);
    const w = hm.w ? Math.min(own.w, hm.w) : own.w;
    const d = hm.d ? Math.min(own.d, hm.d) : own.d;
    // Planned & overflow homes stay centred at (hm.x, hm.z) so tent -> 1F -> 3F upgrades happen in place without shifting.
    const back = 0;
    const x = hm.x + hm.fx * back, z = hm.z + hm.fz * back;
    const tx = hm.fx, tz = hm.fz;  // toward the street
    const px = -tz, pz = tx;        // along the front wall
    const at2 = (fwd, lat) => [x + tx * (d / 2 + fwd) + px * lat, z + tz * (d / 2 + fwd) + pz * lat];
    return {
      i, x, z, a: Math.atan2(-tz, -tx), yaw: yawOf(tx, tz), w, d, floors, style: spec.houseStyle, look: spec.look,
      ...(tower ? { tower } : {}),
      lot: hm.lot, lotKey: hm.lotKey ?? null, zone: hm.zone ?? "residential", radialU: hm.radialU ?? 0.5,
      door: at2(S.step, 0),
      front: [at2(0.032, 0.024), at2(0.032, -0.024)],
      side: [at2(0.01, 0.026), at2(0.01, -0.026)],
      faceIn: yawOf(tx, tz), faceOut: yawOf(-tx, -tz),
    };
  });
  // (a blueprint's own home: single model, array pool, or per-floor map { "1", "2", "3+", "default" }
  // whose values may be single models or arrays; scaled down to fit footprint without upscaling)
  if (B?.houses) {
    for (const h of houses) {
      const m = resolveHouseReplacement(B.houses, h.floors, h.i);
      if (!m) continue;
      const k = Math.min(1, fitK(m, h.w, h.d)), w = (m.w / 1000) * k, d = (m.d / 1000) * k, back = (h.d - d) / 2;
      h.custom = {
        id: m.id ?? null, name: m.name ?? m.id ?? null,
        build: m.build, k, w, d, h: (m.h / 1000) * k,
        rawW: m.w, rawD: m.d, rawH: m.h,
        x: h.x - Math.sin(h.yaw) * back, z: h.z - Math.cos(h.yaw) * back,
        isAi: !!m.isAi, triangles: Number.isFinite(m.triangles) ? m.triangles : 0,
        ...(m.door && typeof m.door === "object" ? { door: m.door } : {}),
      };
    }
  }
  // (a blueprint's landmark: on the plan's landmark lot, or the free lot nearest the middle of town if
  // the plan has none; kept from the games, the stations and the props, built with the style's own
  // buildings below)
  if (B?.landmark) {
    const lm = plan.lots.find((l) => l.landmark && !l.use)
      ?? plan.lots.filter((l) => !l.use && !l.extra && l.street != null && l.street >= 0).sort((p, q) => (p.hs ?? 0) - (q.hs ?? 0) || p.id - q.id)[0];
    if (lm) {
      lm.landmark = true; lm.use = "filler"; lm.model = B.landmark.model ?? null; lm.user = B.landmark.user ?? null; lm.fit = true;
      plan.landmark = { x: lm.x, z: lm.z };
    }
  }
  for (const h of houses) {
    // two circles along the front wall cover the house (the door point stays outside both)
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    const rad = Math.hypot(h.w / 4, h.d / 2) + 0.0005;
    for (const lx of [-h.w / 4, h.w / 4]) obstacles.push({ kind: "house", house: h, x: h.x + lx * c, z: h.z - lx * s, rad });
    keep([h.door, ...h.front, ...h.side]);
  }
  // (placements from outside the plan, opts.extraLots: solid like a building, never moved)
  const extraLots = plan.lots.filter((l) => l.use === "extra").map((l) => ({
    x: l.x, z: l.z, y: l.placement.y ?? 0, yaw: l.yaw, w: l.w, d: l.d, h: l.placement.h ?? Math.min(l.w, l.d),
    ...(Number.isFinite(l.placement.rawW) ? { rawW: l.placement.rawW, rawD: l.placement.rawD, rawH: l.placement.rawH } : {}),
    scale: l.placement.scale ?? 1, k: l.placement.k ?? l.placement.scale ?? 1, placementIndex: l.placement.placementIndex ?? null,
    ...(typeof l.placement.name === "string" ? { name: l.placement.name } : {}),
    isAi: !!l.placement.isAi, triangles: Number.isFinite(l.placement.triangles) ? l.placement.triangles : 0,
    ...(l.placement.asset ? { asset: l.placement.asset } : {}), ...(l.placement.builtin ? { builtin: l.placement.builtin } : {}),
    ...(l.placement.minLevel != null ? { minLevel: l.placement.minLevel } : {}),
    id: l.placement.id ?? null, build: l.placement.build ?? null, lot: l.id,
    ...(Array.isArray(l.placement.solids) ? { solids: l.placement.solids } : {}),
  }));
  // (a placed block model is in the way only where it stands up: its roads and plazas are walked on)
  // (each standing part is its own box for spotProblem, so a point on the model's road is not "inside")
  for (const e of extraLots) for (const r of e.solids ?? [e]) {
    const box = e.solids ? { ...r, id: e.id } : e;
    for (const c of rectCircles(r)) obstacles.push({ kind: "extra", extraLot: e, box, ...c });
  }

  // ---- Recipe semantic anchors (level-invariant slot reservation BEFORE stations/props/fillers so
  // upgrading 1 -> 6 never moves existing anchors or buildings)
  const placedAnchors = [];
  const anchorFillers = [];
  const anchorProps = [];
  let centerAnchorActive = false;
  if (B?.anchors?.length) {
    const reservedAnchorBoxes = [];
    const anchorOrient = (face, x, z, defYaw) => {
      if (face === "plaza") {
        return Math.hypot(x, z) < 1e-4 ? yawOf(plan.axis.ux, plan.axis.uz) : yawOf(-x, -z);
      }
      if (face === "sea") {
        return Math.hypot(x, z) < 1e-4 ? yawOf(Math.cos(dockA), Math.sin(dockA)) : yawOf(x, z);
      }
      if (face === "road") {
        let bestD = Infinity, qx = x, qz = z;
        for (const st of plan.streets) {
          if (st.plaza || !st.pts?.length) continue;
          for (let i = 0; i + 1 < st.pts.length; i++) {
            const [ax0, az0] = st.pts[i], [bx0, bz0] = st.pts[i + 1];
            const dx = bx0 - ax0, dz = bz0 - az0, l2 = dx * dx + dz * dz || 1e-12;
            const t = clamp(((x - ax0) * dx + (z - az0) * dz) / l2, 0, 1);
            const px = ax0 + dx * t, pz = az0 + dz * t, d = Math.hypot(px - x, pz - z);
            if (d < bestD) { bestD = d; qx = px; qz = pz; }
          }
        }
        if (bestD < Infinity && Math.hypot(qx - x, qz - z) > 1e-5) return yawOf(qx - x, qz - z);
      }
      return defYaw;
    };
    const anchorSizeOf = (a) => {
      const m = a.model;
      if (m.infraKind) {
        const rad = EXTRA_MODELS[m.infraKind]?.rad ?? 0.022;
        return { w: rad * 2, d: rad * 2, h: Math.max(0.04, rad * 2.4), k: 1, rawW: rad * 2000, rawD: rad * 2000, rawH: Math.max(40, rad * 2400), rad };
      }
      const rawW = m.w / 1000, rawD = m.d / 1000, rawH = m.h / 1000;
      const maxSpan = a.at === "plaza.center"
        ? Math.min(0.16, shape.maxEdge * 0.46)
        : (a.at === "waterfront" || a.at === "coast.tip" || a.at === "dock.side")
          ? Math.min(0.24, shape.maxEdge * 0.64)
          : Math.min(0.115, shape.maxEdge * 0.32);
      const big = Math.max(rawW, rawD);
      const k = big > maxSpan && !m.model ? maxSpan / big : 1;
      const w = rawW * k, d = rawD * k, h = rawH * k;
      return { w, d, h, k, rawW: m.w, rawD: m.d, rawH: m.h, rad: Math.hypot(w, d) * 0.5 };
    };
    const homeBoxes = houses.map((h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d }, 0.01));
    const anchorSpotOk = (x, z, yaw, w, d, { allowCenter = false, allowShore = false, allowDockSide = false } = {}) => {
      const box = lotBox({ x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), w, d });
      const rad = Math.min(w, d) * 0.42;
      if (!allowCenter && Math.hypot(x, z) < planLoopR + Math.min(w, d) * 0.32 + 0.006) return false;
      if (!inside(x, z, allowShore ? Math.max(0.006, rad * 0.32) : Math.max(0.012, rad * 0.55))) return false;
      if (!pondClear(x, z, rad * 0.6 + 0.006)) return false;
      const dockMin = allowDockSide ? S.dock.wBig / 2 + 0.006 : S.dock.wBig / 2 + rad * 0.5 + 0.006;
      if (!allowCenter && dockOff(x, z) < dockMin) return false;
      if (!allowCenter && !boxClearOfStreets(box, 0.001)) return false;
      if (reservedAnchorBoxes.some((b) => boxesOverlap(box, b, 0.006))) return false;
      if (!allowCenter && homeBoxes.some((b) => boxesOverlap(box, b, 0.004))) return false;
      if (extraBoxes.some((b) => boxesOverlap(box, b, 0.004))) return false;
      return true;
    };
    const buildCandidates = (a, sz) => {
      const cands = [];
      const at = a.at;
      const planSlots = plan.anchorsByAt?.[at] ?? [];
      if (at === "plaza.center") {
        cands.push({ x: 0, z: 0, yaw: yawOf(plan.axis.ux, plan.axis.uz), zone: "core", lot: null, allowCenter: true });
        const rRing = Math.max(planLoopR + sz.rad * 0.6 + 0.024, 0.085);
        for (let k = 0; k < 12; k++) {
          const ang = plan.axis.a + (k / 12) * Math.PI * 2;
          cands.push({ x: Math.cos(ang) * rRing, z: Math.sin(ang) * rRing, yaw: yawOf(-Math.cos(ang), -Math.sin(ang)), zone: "core", lot: null });
        }
        return cands;
      }
      if (at === "plaza.ring") {
        const n = Math.max(a.count, 4);
        const rRing = Math.max(planLoopR + Math.min(sz.w, sz.d) * 0.55 + 0.022, 0.095);
        for (const rMul of [1, 1.24, 1.48]) {
          for (const phase of [0, Math.PI / n]) {
            for (let k = 0; k < n; k++) {
              const ang = plan.axis.a + (k / n) * Math.PI * 2 + phase;
              cands.push({ x: Math.cos(ang) * rRing * rMul, z: Math.sin(ang) * rRing * rMul, yaw: yawOf(-Math.cos(ang), -Math.sin(ang)), zone: "core", lot: null });
            }
          }
        }
        for (const s of planSlots) cands.push({ x: s.x, z: s.z, yaw: s.yaw, zone: s.zone ?? "core", lot: null });
        return cands;
      }
      if (at === "coast.tip") {
        const base = planSlots[0];
        const tipA = base ? Math.atan2(base.z, base.x) : (shape.headA ?? dockA + Math.PI);
        const inset = Math.max(0.028, Math.min(sz.w, sz.d) * 0.52);
        const insets = [inset, Math.max(0.014, inset * 0.55), inset + 0.026, inset + 0.054];
        for (const ins of insets) {
          for (let k = 0; k < 24; k++) {
            const step = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.24;
            const ang = tipA + step;
            if (Math.abs(angleDiff(ang, dockA)) < 0.35) continue;
            const r = Math.max(planLoopR + 0.05, edge(ang) - ins);
            cands.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, yaw: yawOf(Math.cos(ang), Math.sin(ang)), zone: "waterfront", lot: null, allowShore: true });
          }
        }
        // Fallback: open waterfront lots sorted nearest to tipA
        const wfLots = plan.lots
          .filter((l) => l && !l.use && !l.anchorReserved && !l.specialtyReserved && !l.landmark && l.zone === "waterfront")
          .sort((p, q) => Math.abs(angleDiff(Math.atan2(p.z, p.x), tipA)) - Math.abs(angleDiff(Math.atan2(q.z, q.x), tipA)));
        for (const l of wfLots) {
          cands.push({ x: l.x, z: l.z, yaw: yawOf(l.x, l.z), zone: "waterfront", lot: l, allowShore: true });
        }
        return cands;
      }
      if (at === "dock.side") {
        for (const s of planSlots) cands.push({ x: s.x, z: s.z, yaw: s.yaw, zone: "waterfront", lot: null, allowShore: true, allowDockSide: true });
        const inset = Math.max(0.030, Math.min(sz.w, sz.d) * 0.48);
        for (const ins of [inset, Math.max(0.016, inset * 0.6), inset + 0.028, inset + 0.054]) {
          for (let k = 0; k < 16; k++) {
            const sd = k % 2 ? -1 : 1;
            const ang = dockA + sd * (0.28 + Math.floor(k / 2) * 0.22);
            const r = Math.max(planLoopR + 0.05, edge(ang) - ins);
            cands.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, yaw: yawOf(Math.cos(dockA), Math.sin(dockA)), zone: "waterfront", lot: null, allowShore: true, allowDockSide: true });
          }
        }
        return cands;
      }
      if (at === "road.main") {
        for (const s of planSlots) cands.push({ x: s.x, z: s.z, yaw: s.yaw, zone: s.zone ?? "commercial", lot: null });
        const mainSts = plan.streets.filter((s) => s.kind === "main" || s.tier === "arterial");
        for (const st of mainSts) {
          if (st.plaza || !st.pts || st.pts.length < 2) continue;
          const p0 = st.pts[0], p1 = st.pts[st.pts.length - 1];
          const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz) || 1;
          const tx = dx / len, tz = dz / len;
          const off = (st.w ?? 0.05) / 2 + Math.min(sz.w, sz.d) * 0.52 + 0.008;
          for (const f of [0.22, 0.28, 0.36, 0.42, 0.58, 0.64, 0.72, 0.78, 0.16, 0.84]) {
            const mx = p0[0] + dx * f, mz = p0[1] + dz * f;
            for (const s of [1, -1]) {
              cands.push({ x: mx - tz * off * s, z: mz + tx * off * s, yaw: yawOf(tz * s, -tx * s), zone: "commercial", lot: null });
            }
          }
        }
        return cands;
      }
      // Zone anchors: core | commercial | residential | waterfront
      const zoneLots = plan.lots
        .filter((l) => l && !l.use && !l.anchorReserved && !l.specialtyReserved && !l.landmark && l.zone === at)
        .sort((p, q) => (p.radialU ?? 0) - (q.radialU ?? 0) || (p.lotKey < q.lotKey ? -1 : p.lotKey > q.lotKey ? 1 : p.id - q.id));
      for (const l of zoneLots) cands.push({ x: l.x, z: l.z, yaw: l.yaw, zone: at, lot: l, allowShore: at === "waterfront" });
      for (const s of planSlots) cands.push({ x: s.x, z: s.z, yaw: s.yaw, zone: at, lot: null, allowShore: at === "waterfront" });
      const [f0, f1] = at === "core" ? [0.28, 0.42] : at === "commercial" ? [0.46, 0.64] : at === "residential" ? [0.62, 0.78] : [0.76, 0.88];
      for (let k = 0; k < 16; k++) {
        const ang = plan.axis.a + (k / 16) * Math.PI * 2 + 0.2;
        const frac = k % 2 ? f1 : f0;
        const r = Math.max(planLoopR + 0.04, edge(ang) * frac);
        cands.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, yaw: yawOf(-Math.cos(ang), -Math.sin(ang)), zone: at, lot: null, allowShore: at === "waterfront" });
      }
      return cands;
    };

    for (const [ai, a] of B.anchors.entries()) {
      const sz = anchorSizeOf(a);
      const cands = buildCandidates(a, sz);
      let got = 0;
      for (const c of cands) {
        if (got >= a.count) break;
        const yaw = anchorOrient(a.face, c.x, c.z, c.yaw ?? 0);
        if (!anchorSpotOk(c.x, c.z, yaw, sz.w, sz.d, { allowCenter: !!c.allowCenter, allowShore: !!c.allowShore, allowDockSide: !!c.allowDockSide })) continue;
        const box = lotBox({ x: c.x, z: c.z, fx: Math.sin(yaw), fz: Math.cos(yaw), w: sz.w, d: sz.d });
        reservedAnchorBoxes.push(box);
        // Reserve overlapping Pass-2 lots deterministically across ALL levels so Lv6 anchors never shift Lv1-5 fillers.
        if (c.lot) c.lot.anchorReserved = true;
        for (const l of plan.lots) {
          if (!l.use && !l.landmark && boxesOverlap(box, l.B, 0.004)) l.anchorReserved = true;
        }
        got++;
        if (level < a.minLevel) continue;
        const rec = {
          index: ai, slotIndex: got - 1, at: a.at, face: a.face ?? null, minLevel: a.minLevel,
          modelId: a.modelId, x: c.x, z: c.z, yaw, w: sz.w, d: sz.d, h: sz.h, k: sz.k,
          zone: c.zone, lot: c.lot?.id ?? -1, isAi: !!a.model.isAi, triangles: a.model.triangles ?? 0,
          fromLandmark: !!a.fromLandmark,
        };
        placedAnchors.push(rec);
        if (a.at === "plaza.center" && got === 1) {
          centerAnchorActive = true;
          for (let oi = obstacles.length - 1; oi >= 0; oi--) {
            if (obstacles[oi].kind === "pole" || obstacles[oi].kind === "fountain") obstacles.splice(oi, 1);
          }
        }
        if (a.model.infraKind) {
          const rad = sz.rad;
          const p = { kind: a.model.infraKind, x: c.x, z: c.z, rad, yaw, fromAnchor: true, anchorAt: a.at };
          anchorProps.push(p);
          obstacles.push({ kind: a.model.infraKind, x: c.x, z: c.z, rad });
        } else {
          const f = {
            x: c.x, z: c.z, yaw, w: sz.w, d: sz.d, h: sz.h,
            rawW: sz.rawW, rawD: sz.rawD, rawH: sz.rawH,
            lot: c.lot?.id ?? -1, lotKey: c.lot?.lotKey ?? `anchor:${ai}:${got - 1}`,
            zone: c.zone, radialU: clamp(Math.hypot(c.x, c.z) / Math.max(0.1, shape.maxEdge), 0, 1),
            skyline: 1, model: a.model.model ?? null,
            id: a.modelId, name: a.model.name ?? a.modelId, central: c.zone === "core" ? 1 : 0.6,
            landmark: a.at === "plaza.center" || !!a.fromLandmark,
            anchor: true, anchorAt: a.at, anchorRec: rec,
            reason: `锚点:${a.at}`,
            isAi: !!a.model.isAi, triangles: a.model.triangles ?? 0,
            variant: hashString(`${spec.seed}:an:${ai}:${got - 1}`) & 0xffff,
            k: sz.k,
            ...(a.model.build ? { build: a.model.build } : {}),
          };
          anchorFillers.push(f);
          const obsKind = a.at === "plaza.center" ? "extra" : "filler";
          for (const cir of rectCircles(f)) obstacles.push({ kind: obsKind, filler: f, box: f, ...cir });
        }
      }
    }
  }
  const houseCircles = obstacles.filter((o) => o.kind === "house");
  const clearOf = (x, z, clear = BODY_R) => obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad + clear);
  const free = (x, z, clear = BODY_R) => clearOf(x, z, clear) && inside(x, z, clear + 0.002);

  // Level-invariant partition for cyberpunk city towers (marked before leisure/stations/props so
  // lv2-6 unlocks never displace existing lv1-3 cityTowers on reserved core & commercial lots).
  // Respect recipe anchor reservations and explicit custom zone pools.
  const cyberCityMode = spec.look === "cyberpunk" && (B?.growth ?? "style") === "style"
    && !B?.fillerOnly;
  if (cyberCityMode) {
    const coreCustomPool = !!B?.zones?.core?.pool?.length;
    const commCustomPool = !!B?.zones?.commercial?.pool?.length;
    for (const l of plan.lots) {
      if (l.pass1Void || l.use || l.landmark || l.civicSlot || l.specialtyReserved || l.leisureSlot || l.anchorReserved || l.green) continue;
      if (l.zone === "core" && !coreCustomPool) l.citySlot = true;
      else if (l.zone === "commercial" && !commCustomPool) {
        const hh = hashString(`${spec.seed}:ctslot:${l.lotKey ?? l.id}`) % 100;
        if (hh < 72) l.citySlot = true;
      }
    }
  }

  // ---- the style's own games on the plan's leisure lots (orrery #9, leisure.js): the furniture at the
  // back of the lot, the people in front of it, toward the street; one per lot, in turn by the seed
  const leisure = [];
  {
    const list = leisureList(spec, shape, B);
    const want = leisureWant(spec, list);
    let k = spec.seed % 997;
    const install = (item) => {
      if (leisure.some(g => g.id === item.id || Math.hypot(g.x - item.x, g.z - item.z) < .05)) return false;
      if (!item.slots.every(([x, z]) => free(x, z, BODY_R) && pondClear(x, z, BODY_R + .004))) return false;
      if (!item.blocks.every(b => inside(b.x, b.z, b.rad) && clearOf(b.x, b.z, b.rad + .002))) return false;
      leisure.push(item);
      for (const b of item.blocks) obstacles.push({ kind: "leisure", leisure: item, x: b.x, z: b.z, rad: b.rad });
      keep(item.slots);
      return true;
    };
    // Put the viewing platform on the actual lip. Ordinary lots can never receive it.
    const waterside = list.find(e => e.needs === "pond");
    if (waterside && (want > 1 || k % list.length === list.indexOf(waterside))) {
      const clear = (x, z, r) => lotClear(x, z, r) && dockOff(x, z) > dockW / 2 + r
        && Math.hypot(x, z) > loopR + BODY_R + r
        && spotsAll.every(q => Math.hypot(x - q[0], z - q[1]) > BODY_R + r)
        && plan.streets.every(st => polyDist(x, z, st.pts) > st.w / 2 + r);
      for (const item of pondsidePieces(waterside, shape, k)) {
        if (item.blocks.every(b => clear(b.x, b.z, b.rad)) && item.slots.every(([x, z]) => clear(x, z, BODY_R)) && install(item)) break;
      }
    }
    const onLot = (l) => {
      for (let i = 0; i < list.length; i++) {
        const entry = list[(k + i) % list.length];
        if (entry.needs === "pond") continue;
        if (install(leisurePiece(entry, l.x, l.z, l.yaw, l.id))) { k += i + 1; return true; }
      }
      k++;
      return false;
    };
    for (const l of plan.lots) if (l.use === "leisure" && (leisure.length >= want || !onLot(l))) l.use = null;
    // (too few — no lot, or the lot was too small: only use non-infill Pass-1 lots here so a lv5-6
    // second leisure piece never steals a Pass-2 infill lot already occupied by a lv1-4 filler;
    // l-leisure-free places any remaining leisure piece cleanly in open space after fillSteps)
    for (const l of [...plan.lots].filter((q) => !q.use && !q.infillLot && !q.landmark && !q.civicSlot && !q.specialtyReserved && !q.citySlot).sort((p, q) => (p.hs ?? 0) - (q.hs ?? 0))) {
      if (leisure.length >= want) break;
      if (leisure.some((g) => Math.hypot(g.x - l.x, g.z - l.z) < 0.12)) continue;
      if (onLot(l)) l.use = "leisure";
    }
  }

  yield "l212";
  // ---- dock spots: on the deck, past the edge, staggered; filled from the far end
  const dockSpots = [];
  for (let k = 0; k < 4; k++) {
    const d = eDock + 0.012 + k * 0.022;
    if (d > dock.to - 0.011) break;
    const off = (k % 2 ? 1 : -1) * Math.min(0.008, dockW / 2 - BODY_R - 0.001);
    dockSpots.push([Math.cos(dockA) * d - Math.sin(dockA) * off, Math.sin(dockA) * d + Math.cos(dockA) * off, yawOf(Math.cos(dockA), Math.sin(dockA))]);
  }
  dockSpots.reverse();
  keep(dockSpots);

  // ---- shore: on the top at the edge, facing the sea (fishing, the lookout)
  const shoreSpots = [];
  for (let k = 0; k < 18 && shoreSpots.length < 14; k++) {
    const a = dockA + 0.45 + (k / 18) * Math.PI * 2;
    if (Math.abs(angleDiff(a, dockA)) < 0.42 || Math.abs(angleDiff(a, workA)) < 0.86) continue;
    const rad = edge(a) - 0.012;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!clearOf(x, z, 0.012) || !inside(x, z, 0.008)) continue;
    if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.006)) continue;
    // islets and their bridges are not to be fished into
    if (shape.islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.22)) continue;
    shoreSpots.push([x, z, yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(shoreSpots);
  // (a placement over the plaza — a tower the player or an AI put in the middle — pushes the cheer ring
  // and the stroll loop out to the first clear radius at each angle, and a corner with none is left
  // out: everyone used to walk into the tower and stand there. Only placements count, so an island
  // without one keeps its rings exactly as before.)
  const extraObs = obstacles.filter((o) => o.kind === "extra");
  const outOfExtras = (a, r0) => {
    if (!extraObs.length) return [Math.cos(a) * r0, Math.sin(a) * r0];
    const rMax = edge(a) - 0.02;
    for (let r = r0; r <= rMax; r += 0.006) {
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (extraObs.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad + BODY_R * 1.2) && inside(x, z, BODY_R)) return [x, z];
    }
    return null;
  };
  // ---- cheer ring round the pole / fountain
  const cheerSpots = [];
  for (let k = 0; k < 6; k++) {
    const a = dockA + (k / 6) * Math.PI * 2 + 0.3;
    const at = outOfExtras(a, cheerR);
    if (at) cheerSpots.push([at[0], at[1], yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(cheerSpots);
  // ---- stroll loop round the plaza
  let loop = [];
  for (let k = 0; k < 12; k++) { const at = outOfExtras((k / 12) * Math.PI * 2, loopR); if (at) loop.push(at); }
  if (loop.length < 3) { loop = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; loop.push([Math.cos(a) * loopR, Math.sin(a) * loopR]); } }
  // ---- sitting spots between the town and the shore (use level-invariant planLoopR so lv4 fountain never shifts sitSpots)
  const sitSpots = [];
  for (let k = 0; k < 14 && sitSpots.length < 10; k++) {
    const a = workA + 1.1 + (k / 14) * Math.PI * 2;
    if (Math.abs(angleDiff(a, dockA)) < 0.4 || Math.abs(angleDiff(a, workA)) < 0.9) continue;
    const rad = Math.max(planLoopR + 0.04, edge(a) - 0.05);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!free(x, z, 0.012) || !pondClear(x, z, 0.014) || !lotClear(x, z, BODY_R)) continue;
    if (spec.look === "cyberpunk" && plan.lots.some((l) => !l.pass1Void && (l.zone === "core" || l.zone === "commercial") && boxPointDist(l.B, x, z) < BODY_R + 0.004)) continue;
    if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.026)) continue;
    sitSpots.push([x, z, yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(sitSpots);

  // ---- the plan's streets (all it drew: what is kept is known once the lots are filled)
  const pathGap = (x, z) => { let m = Infinity; for (const st of plan.streets) m = Math.min(m, polyDist(x, z, st.pts) - st.w / 2); return m; };

  // ---- M3a stations: in the plan's work district, clear of every spot, house, lot, the plaza, the
  // dock street and the stroll loop (placed BEFORE workshopSpots so wide specialty buildings like yard
  // and library always claim their reserved commercial pads & district cleanly across levels 2-6).
  const doorWays = houses.flatMap((h) => [0.014, 0.028].map((d) => [h.door[0] - Math.cos(h.a) * d, h.door[1] - Math.sin(h.a) * d]));
  const pondCircles = shape.pond ? [{ x: shape.pond.x, z: shape.pond.z, rad: Math.max(shape.pond.rx, shape.pond.rz) * 1.1 + 0.006 }] : [];
  // ---- where the default island camera looks from (M3b-2): from one flank of the dock street, the
  // flank whose far side has more front doors facing it; stations turn their workers toward it
  const facingCam = (va) => houses.filter((h) => Math.abs(angleDiff(h.a, va + Math.PI)) < Math.PI / 2).length;
  const viewA = facingCam(dockA - Math.PI / 2) > facingCam(dockA + Math.PI / 2) ? dockA - Math.PI / 2 : dockA + Math.PI / 2;
  // (the lots taken — plus Pass-2 infill lots not reserved for specialty — are kept clear so lv2+ stations
  // never land on top of a lv1 filler lot and evict it during upgrades)
  const lotCircles = plan.lots.filter((l) => ((l.use && l.use !== "home" && l.use !== "specialty") || l.landmark || l.citySlot || (l.infillLot && !l.specialtyReserved))).flatMap((l) => boxCircles(l.BY));
  const stations = yield* placeStationsSteps({ r: rN, edge, inside, dockA, workA, loopR, dock, viewA, pathDist: pathGap, pathW: 0, district: plan.district, specialtySlots: plan.specialtySlots }, {
    spots: [...spotsAll, ...doorWays],
    circles: [...houseCircles, { x: 0, z: 0, rad: Math.max(0.031, plazaR - 0.004) }, ...pondCircles, ...lotCircles,
    ...leisure.filter(g => g.entry.needs === "pond").flatMap(g => g.blocks)],
  }, works);
  // Keep specialty-reserved pads consistently reserved across all levels 1..6 so lv2+ unlocks never
  // free an earlier-indexed lot and shift lv1->lv6 filler lot assignments.
  for (const st of stations) for (const b of st.blocks) obstacles.push({ kind: "station", station: st.kind, x: b.x, z: b.z, rad: b.rad });
  const stationSlots = stations.flatMap((st) => st.slots);
  // ---- workshop: rows of work cells in the yard (around the placed stations), square to grid/axis streets
  const workshopSpots = [];
  {
    let fa = Math.atan2(yard.z, yard.x);
    if (plan.kind === "grid" || plan.kind === "ringGrid" || plan.kind === "axis") fa = plan.axis.a + Math.round(angleDiff(fa, plan.axis.a) / (Math.PI / 2)) * (Math.PI / 2);
    const fx = Math.cos(fa), fz = Math.sin(fa), px = -fz, pz = fx;
    const trySpot = (x, z, yaw) => {
      if (!free(x, z, 0.012) || !pondClear(x, z, 0.015)) return false;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      if (stationSlots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      if (workshopSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      workshopSpots.push([x, z, yaw]);
      return true;
    };
    for (const row of [0, -1, 1, -2, 2]) for (const col of [0, 1, -1, 2, -2, 3, -3]) {
      const x = yard.x + fx * row * 0.028 + px * col * 0.025, z = yard.z + fz * row * 0.028 + pz * col * 0.025;
      if (Math.hypot(x - yard.x, z - yard.z) > yard.rad * 1.45) continue;
      trySpot(x, z, yawOf(fx, fz));
    }
    // Fallback ring around the district/yard on tiny islands so >= 6 walkable work spots are always available.
    if (workshopSpots.length < 6) {
      for (let rad = 0.025; rad <= Math.max(yard.rad * 2.4, 0.16) && workshopSpots.length < 8; rad += 0.016) {
        for (let k = 0; k < 20 && workshopSpots.length < 8; k++) {
          const a = fa + (k / 20) * Math.PI * 2;
          trySpot(yard.x + Math.cos(a) * rad, yard.z + Math.sin(a) * rad, yawOf(fx, fz));
        }
      }
    }
    // Whole-island golden-angle fallback sweep when local yard area is tight so >= 6 reachable work spots exist.
    if (workshopSpots.length < 10) {
      for (const cl of [0.012, BODY_R + 0.002]) {
        for (let k = 0; k < 200 && workshopSpots.length < 10; k++) {
          const a = dockA + 0.5 + k * 2.399963;
          const rr = loopR + 0.02 + Math.max(0.01, edge(a) - loopR - 0.03) * ((k * 0.618034) % 1);
          const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
          if (!free(x, z, cl) || !pondClear(x, z, cl + 0.003)) continue;
          if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          if (stationSlots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          if (workshopSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          workshopSpots.push([x, z, yawOf(-Math.cos(a), -Math.sin(a))]);
        }
      }
    }
  }
  workshopSpots.sort((p, q) => Math.hypot(p[0] - yard.x, p[1] - yard.z) - Math.hypot(q[0] - yard.x, q[1] - yard.z));
  keep(workshopSpots);
  for (const l of plan.lots) {
    if (l.use || l.landmark) continue;
    if (stations.some((st) => st.blocks.some((b) => boxPointDist(l.B, b.x, b.z) < b.rad + 0.003) || st.slots.some(([x, z]) => boxPointDist(l.BY, x, z) < BODY_R + 0.004))) { l.use = "void"; l.fill = true; }
  }
  // (where people stand to work, and the way in to it from the middle of the island: props keep off)
  const stationWay = stationSlots.flatMap(([x, z, yaw]) => {
    const d = Math.hypot(x, z) || 1;
    return [[x, z], [x - Math.sin(yaw) * 0.016, z - Math.cos(yaw) * 0.016], [x - (x / d) * 0.016, z - (z / d) * 0.016], [x - (x / d) * 0.03, z - (z / d) * 0.03]];
  });

  // ---- props (level unlocks, extras, trees): on the plan's free lots (the landmark lot for the town's
  // landmark), the small ones in a free circle somewhere off the lots
  const props = [...anchorProps];
  const ordinary = [...shoreSpots, ...sitSpots, ...workshopSpots, ...dockSpots, ...cheerSpots, ...houses.flatMap((h) => [h.door, ...h.front, ...h.side]), ...doorWays, ...leisure.flatMap((g) => g.slots)];
  /** inLot: the lot it stands on (its own lot does not block it); yards: the strips in front of doors count */
  const propFree = (x, z, rad, { onPath = false, yards = true, inLot = -1 } = {}) => {
    if (!inside(x, z, rad + 0.004)) return false;
    if (!clearOf(x, z, rad + 0.004)) return false;
    if (dockOff(x, z) < dockW / 2 + rad + 0.012) return false;
    if (Math.hypot(x - yard.x, z - yard.z) < yard.rad + rad + 0.002) return false;
    if (Math.abs(Math.hypot(x, z) - loopR) < rad + BODY_R + 0.005) return false;
    if (Math.hypot(x, z) < loopR + rad) return false;
    if (ordinary.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + 0.006)) return false;
    if (stationWay.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + 0.004)) return false;
    if (!onPath && pathGap(x, z) < rad + 0.003) return false;
    // (the lots are the plan's: what stands there is what the plan put there; keep >= 5mm clear of lot boxes
    // so a pre-fillSteps prop never triggers fillSteps' 3mm obstacle check and displaces a lower-level filler)
    for (const l of plan.lots) if (l.id !== inLot && l.use !== "prop" && l.use !== "void" && boxPointDist(yards ? l.BY : l.B, x, z) < rad + 0.005) return false;
    if (props.some((p) => Math.hypot(p.x - x, p.z - z) < p.rad + rad + 0.006)) return false;
    return true;
  };
  /** the best free lot for a prop (score: lower first, Infinity: not this one), the prop in its middle facing the street */
  const SMALL_LOT_PROPS = new Set(["stall", "well", "campfire", "piece", "garden", "flowerfield", "pen", "bonfire", "snowman"]);
  const placeInLot = (kind, rad, score, extra = {}) => {
    const cands = [];
    for (const l of plan.lots) {
      // (a free lot; after the style's own buildings, one of theirs the level left empty too)
      const spare = l.use === "void" && l.fill;
      if ((l.use && !spare) || rad > Math.min(l.w, l.d) / 2 + 0.012) continue;
      // Do not let level-unlocked props steal Pass-2 filler lots before fillSteps (protects lv1->lv6 filler stability;
      // reserved civicSlot/landmark lots and post-fillSteps spare void lots remain available).
      if (!spare && l.citySlot) continue;
      if (!spare && l.infillLot && !l.civicSlot && !l.landmark) continue;
      const s = score(l);
      if (Number.isFinite(s)) cands.push([s, l]);
    }
    cands.sort((p, q) => p[0] - q[0] || p[1].id - q[1].id);
    for (const [, l] of cands) {
      if (!inside(l.x, l.z, rad + 0.002) || !clearOf(l.x, l.z, rad + 0.003)) continue;
      if (ordinary.some(([sx, sz]) => Math.hypot(sx - l.x, sz - l.z) < rad + BODY_R + 0.004)) continue;
      if (stationWay.some(([sx, sz]) => Math.hypot(sx - l.x, sz - l.z) < rad + BODY_R + 0.004)) continue;
      if (props.some((p) => Math.hypot(p.x - l.x, p.z - l.z) < p.rad + rad + 0.004)) continue;
      l.use = "prop"; l.prop = kind;
      const p = { kind, x: l.x, z: l.z, rad, yaw: l.yaw, lot: l.id, ...extra };
      props.push(p);
      obstacles.push({ kind, x: l.x, z: l.z, rad });
      return p;
    }
    return null;
  };
  const dist0 = (l) => Math.hypot(l.x, l.z);
  const near = (l) => dist0(l);
  const far = (l) => -dist0(l);
  const toward = (a) => (l) => Math.abs(angleDiff(Math.atan2(l.z, l.x), a)) + dist0(l) * 0.5;
  const landmarkFirst = (fn) => (l) => (l.landmark ? -100 : 0) + fn(l);
  /**
   * lot: a score for the plan's free lots (the prop goes on the best); lotFirst false: a free circle
   * first (rhoF / rho as before), the lots if none
   */
  const place = (kind, rad, { rhoF = null, rho = null, prefer = null, spread = Math.PI, tries = 72, onPath = false, extra = {}, lot = null, lotFirst = true } = {}) => {
    // (a style that has none of this kind gets none, rather than another style's)
    if (noInfra(kind)) return null;
    if (lot && lotFirst) { const p = placeInLot(kind, rad, lot, extra); if (p) return p; }
    if (rhoF || rho) {
      const cands = [];
      for (let k = 0; k < tries; k++) {
        const a = (prefer ?? rnd() * Math.PI * 2) + (prefer == null ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (spread / tries) * 2);
        const rr = rho != null ? rho[0] + ((k * 0.618) % 1) * (rho[1] - rho[0]) : edge(a) * (rhoF[0] + ((k * 0.618) % 1) * (rhoF[1] - rhoF[0]));
        cands.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      for (const [x, z] of cands) {
        if (!propFree(x, z, rad, { onPath })) continue;
        const p = { kind, x, z, rad, yaw: yawOf(-x, -z), ...extra };
        props.push(p);
        obstacles.push({ kind, x, z, rad });
        return p;
      }
    }
    if (lot && !lotFirst) { const p = placeInLot(kind, rad, lot, extra); if (p) return p; }
    if (rhoF) {
      // (nowhere it would rather be — a narrow island, a lobed one —: anywhere on the land it fits,
      // swept round the island without the random stream)
      for (let k = 0; k < 160; k++) {
        const a = k * 2.399963, rr = edge(a) * (0.28 + 0.66 * ((k * 0.618034) % 1));
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (!propFree(x, z, rad, { onPath })) continue;
        const p = { kind, x, z, rad, yaw: yawOf(-x, -z), ...extra };
        props.push(p);
        obstacles.push({ kind, x, z, rad });
        return p;
      }
    }
    return null;
  };
  const grid = plan.kind === "grid" || plan.kind === "ringGrid";
  const has = (k) => props.some((p) => p.kind === k);
  // (what stands in a free circle rather than on a lot — the windmill, the pen, the garden, the well,
  // the campfire, most extras — comes after the style's own buildings, in the land they leave: the
  // streets are built up first, the open land round the town keeps the rest)
  const late = [];
  const later = (fn) => { late.push(fn); };
  if (fountain && !centerAnchorActive) props.push({ kind: "fountain", x: 0, z: 0, rad: fountainR, yaw: 0, fixed: true });
  // On cyberpunk lv6 (default growth, no blueprint landmark / core pool / non-center skyline / tallTower replacement),
  // the landmark lot is reserved for beaconSpire (the skyline focal point) instead of the legacy short tallTower prop.
  const useCyberBeacon = spec.look === "cyberpunk" && level >= 6
    && !B?.landmark && !centerAnchorActive
    && !B?.zones?.core?.pool?.length
    && !B?.infraSwap?.has("tallTower")
    && !B?.fillerExclude?.has("beaconSpire")
    && (!B?.skyline?.curve || B.skyline.curve === "center")
    && B?.growth !== "homes"
    && (B?.growth !== "preset" || B?.presetFillers?.some((f) => f.id === "beaconSpire"));
  // (the town's landmark & civic tower slots are reserved from level 1 so lv5/lv6 towers rise in place
  // without displacing lv1-4 fillers; if a reserved slot is blocked by a recipe anchor, pick the next clear lot)
  if (level >= 6 && !useCyberBeacon) {
    const lmBlocked = placedAnchors.length > 0 && plan.lots.some((l) => l.landmark && (l.anchorReserved || !clearOf(l.x, l.z, 0.028)));
    const tt = place("tallTower", 0.025, {
      lot: (l) => (l.landmark || l.civicSlot === "tallTower" ? -100 + near(l) : lmBlocked && !l.anchorReserved ? near(l) : Infinity),
      lotFirst: true,
    });
    if (!tt) later(() => place("tallTower", 0.025, { lot: grid ? near : toward(shape.lobe?.a ?? shape.headA), rhoF: [0.55, 0.85], prefer: shape.lobe?.a ?? shape.headA, spread: Math.PI * 0.8 }));
  }
  if (level >= 5) {
    const ct = place("clockTower", 0.02, { lot: (l) => (l.civicSlot === "clockTower" ? -100 + near(l) : Infinity), lotFirst: true });
    if (!ct) later(() => place("clockTower", 0.02, { lot: level >= 6 ? near : landmarkFirst(near), rho: [loopR + 0.05, loopR + 0.12], prefer: dockA + Math.PI * 0.5, spread: Math.PI }));
  }
  if (level >= 6 && !noInfra("crane")) later(() => {
    // the harbour crane stands at the shore beside the dock, its jib out over the water
    // (placed after fillSteps so unlocking the crane at lv6 never displaces an existing waterfront building)
    const side = rnd() < 0.5 ? 1 : -1;
    crane: for (const s of [side, -side]) for (const da of [0.22, 0.3, 0.4, 0.52, 0.66]) for (const inw of [0.017, 0.021, 0.026]) {
      const a = dockA + s * da, rr = edge(a) - inw;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (!propFree(x, z, 0.011, { yards: false })) continue;
      const p = { kind: "crane", x, z, rad: 0.011, yaw: yawOf(Math.cos(dockA), Math.sin(dockA)) };
      props.push(p); obstacles.push({ kind: "crane", x, z, rad: 0.011 });
      break crane;
    }
  });
  if (level >= 3) later(() => place("windmill", 0.02, { lot: far, lotFirst: false, rhoF: [0.6, 0.86], prefer: shape.headA, spread: Math.PI * 0.9 }));
  if (level >= 5 && !shape.lightIslet) later(() => place("lighthouse", 0.016, { lot: far, lotFirst: false, rhoF: [0.8, 0.9], prefer: dockA + Math.PI * 0.62, spread: Math.PI }));
  if (level >= 3) later(() => {
    const g = place("garden", 0.036, { lot: far, lotFirst: false, rhoF: [0.45, 0.8], spread: Math.PI, extra: { w: 0.056, d: 0.04 } });
    if (g && g.lot == null) g.yaw = yawOf(-g.x, -g.z);
  });
  if (level >= 4 && !noInfra("stall")) later(() => {
    // market stalls by the plaza (placed after fillers so unlocking stalls at lv4 never displaces lv1-3 buildings)
    let market = null, inMarket = 0;
    for (let i = 0; i < 3; i++) {
      if (place("stall", 0.017, { rho: [loopR + 0.024, loopR + 0.075], prefer: dockA + Math.PI * (0.35 + i * 0.4), spread: Math.PI * 0.8, tries: 60 })) continue;
      if (!market || inMarket >= 2) {
        market = placeInLot("market", 0.012, near);
        if (!market) break;
        props.splice(props.indexOf(market), 1);
        obstacles.splice(obstacles.findIndex((o) => o.kind === "market"), 1);
        inMarket = 0;
      }
      const L0 = plan.lots[market.lot];
      const s = inMarket ? 1 : -1;
      const x = L0.x - L0.fz * s * L0.w * 0.24, z = L0.z + L0.fx * s * L0.w * 0.24;
      if (!noInfra("stall") && !ordinary.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.017 + BODY_R + 0.004) && !stationWay.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.017 + BODY_R + 0.004)) {
        props.push({ kind: "stall", x, z, rad: 0.017, yaw: L0.yaw, lot: L0.id });
        obstacles.push({ kind: "stall", x, z, rad: 0.017 });
      }
      inMarket++;
    }
  });
  if (level >= 2) later(() => place("well", 0.014, { lot: near, lotFirst: false, rhoF: [0.3, 0.6] }));
  if (level >= 2) later(() => place("pen", 0.032, { lot: far, lotFirst: false, rhoF: [0.55, 0.82] }));
  if (level >= 1) later(() => place("campfire", 0.022, { lot: near, lotFirst: false, rho: [loopR + 0.035, loopR + 0.09], prefer: workA + Math.PI * 0.5, spread: Math.PI }));
  // ---- extras (style.extras, M3b §4.1) and the small pieces of the other lines of work (§3.4).
  // On land they are props like the rest (clear of doors, paths, spots, stations, the dock street);
  // at sea they stand in the shallows off a beach; in the air they float over the island.
  const extras = [];
  const offshore = [];
  const seaSpot = (prefer, clearR) => {
    for (let k = 0; k < 40; k++) {
      const a = prefer + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.16;
      if (Math.abs(angleDiff(a, dockA)) < 0.6) continue;
      if (shape.islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.5)) continue;
      if (offshore.some((o) => Math.abs(angleDiff(a, o)) < 0.55)) continue;
      const w = shape.prof.waterR(a);
      const rho = Math.min(w + clearR + 0.008, shape.room - clearR - 0.004);
      if (rho < w + clearR * 0.6) continue; // no open water before the island's room ends
      return { a, rho, x: Math.cos(a) * rho, z: Math.sin(a) * rho };
    }
    return null;
  };
  const behind = toward(viewA + Math.PI);
  let lanterns = false;
  for (const kind of spec.extras) {
    if (kind === "windmill") later(() => { if (!has("windmill")) place("windmill", 0.02, { lot: far, lotFirst: false, rhoF: [0.6, 0.86], prefer: shape.headA, spread: Math.PI * 0.9 }); });
    else if (kind === "lighthouse") later(() => { if (!has("lighthouse") && !shape.lightIslet) place("lighthouse", 0.016, { lot: far, lotFirst: false, rhoF: [0.8, 0.92], prefer: dockA + Math.PI * 0.62, spread: Math.PI }); });
    else if (kind === "sakura") later(() => place("bigSakura", 0.024, { lot: behind, lotFirst: false, rhoF: [0.4, 0.8], prefer: viewA + Math.PI, spread: Math.PI }));
    else if (kind === "torii") {
      const s = seaSpot(shape.bayA, 0.014);
      if (s) { extras.push({ kind: "torii", ...s, yaw: yawOf(-s.x, -s.z), rad: 0.016, ground: "sea" }); offshore.push(s.a); }
      else place("torii", 0.02, { lot: near, rhoF: [0.5, 0.85] });
    } else if (kind === "flowerfield") later(() => { const g = place("flowerfield", 0.034, { lot: far, lotFirst: false, rhoF: [0.42, 0.82], spread: Math.PI, extra: { w: 0.058, d: 0.04 } }); if (g && g.lot == null) g.yaw = yawOf(-g.x, -g.z); });
    // (the balloon floats over the plaza, clear of the homes round it; both fly above the tallest roofs)
    else if (kind === "balloon") { const a = viewA + Math.PI, rho = Math.min(plazaR, 0.03); extras.push({ kind: "balloon", x: Math.cos(a) * rho, z: Math.sin(a) * rho, y: S.person * (level >= 4 ? 5.2 : 3.9), yaw: 0, ground: "air" }); }
    else if (kind === "snowman") later(() => place("snowman", 0.01, { lot: near, lotFirst: false, rhoF: [0.35, 0.78] }));
    else if (kind === "hotspring") later(() => place("hotspring", 0.026, { lot: far, lotFirst: false, rhoF: [0.42, 0.8] }));
    else if (kind === "campfire") later(() => place("bonfire", 0.024, { lot: far, lotFirst: false, rhoF: [0.45, 0.82] }));
    else if (kind === "gearTower") place("gearTower", 0.019, { lot: near, rhoF: [0.5, 0.86] });
    else if (kind === "airship") extras.push({ kind: "airship", r: shape.maxEdge * 0.78, y: S.person * (level >= 6 ? 8.2 : level >= 4 ? 6.6 : 5.5), ground: "air" });
    else if (kind === "sailboat") {
      const s = seaSpot(shape.headA + 0.9, 0.016);
      if (s) { extras.push({ kind: "sailboat", ...s, yaw: Math.atan2(Math.cos(s.a), -Math.sin(s.a)), ground: "sea" }); offshore.push(s.a); }
    } else if (kind === "boardwalk") {
      if (shape.pond) extras.push({ kind: "pier", ground: "pond" });
      else { const s = seaSpot(shape.bayA + 0.7, 0.004); if (s) { extras.push({ kind: "jetty", a: s.a, ground: "sea" }); offshore.push(s.a); } }
    }
    // ---- M3b §12: the Chinese extras and the outpost's
    else if (kind === "pagoda") place("pagoda", 0.024, { lot: landmarkFirst(behind), rhoF: [0.45, 0.86], prefer: viewA + Math.PI, spread: Math.PI, extra: { storeys: level >= 5 ? 7 : level >= 3 ? 6 : 5 } });
    else if (kind === "pavilion") place("pavilion", 0.026, { lot: toward(viewA + Math.PI * 0.7), rhoF: [0.4, 0.86], prefer: viewA + Math.PI * 0.7, spread: Math.PI });
    else if (kind === "moonGate") place("moonGate", 0.033, { lot: toward(viewA + Math.PI * 1.3), rhoF: [0.42, 0.86], prefer: viewA + Math.PI * 1.3, spread: Math.PI });
    else if (kind === "redLanterns") later(() => {
      // one string by the plaza, a second out among the homes where there is room
      place("redLanterns", 0.03, { lot: near, lotFirst: false, rho: [loopR + 0.03, loopR + 0.09], prefer: viewA, spread: Math.PI, tries: 90 });
      place("redLanterns", 0.03, { rhoF: [0.4, 0.82], tries: 72 });
    });
    else if (kind === "archBridge") {
      // over the lake (the pond's bridge becomes the stone arch), else a garden pool with its own arch
      if (shape.pond) extras.push({ kind: "archBridge", ground: "pond" });
      else later(() => place("archBridge", 0.032, { lot: far, lotFirst: false, rhoF: [0.4, 0.84], extra: { rx: 0.024, rz: 0.016 } }));
    } else if (kind === "conveyor") place("conveyor", 0.036, { lot: (l) => Math.hypot(l.x - yard.x, l.z - yard.z), rhoF: [0.42, 0.86], prefer: workA, spread: Math.PI * 1.2 });
    else if (kind === "relayTower") later(() => place("relayTower", 0.02, { lot: far, lotFirst: false, rhoF: [0.55, 0.9], prefer: shape.headA, spread: Math.PI }));
    // (an extra that comes with a style: infra.js EXTRA_MODELS says how big it is and where it likes to stand)
    else if (kind === "holoTower") place(kind, EXTRA_MODELS[kind].rad, { lot: near, rhoF: EXTRA_MODELS[kind].rhoF ?? [0.42, 0.86], prefer: viewA + Math.PI, spread: Math.PI });
    else if (EXTRA_MODELS[kind]) { const m = EXTRA_MODELS[kind]; later(() => place(kind, m.rad, { lot: far, lotFirst: false, rhoF: m.rhoF ?? [0.42, 0.86], prefer: viewA + Math.PI, spread: Math.PI })); }
    else if (kind === "stoneLantern") lanterns = true; // (along the streets in use: below)
  }
  // small pieces for the lines of work that got no building of their own
  later(() => {
    const built = new Set(stations.filter((st) => st.specialty).map((st) => st.specialty));
    let n = 0;
    for (const sp of spec.specialty) {
      if (built.has(sp.kind) || sp.share < 0.1 || n >= 3) continue;
      for (let k = 0; k < (sp.share >= 0.22 ? 2 : 1) && n < 3; k++) {
        if (place("piece", 0.012, { lot: (l) => Math.hypot(l.x - yard.x, l.z - yard.z), lotFirst: false, rhoF: [0.45, 0.86], extra: { piece: sp.kind } })) n++;
      }
    }
  });
  // 高原: rock outcrops breaking through the grass
  if (spec.biome === "highland") later(() => {
    const want = 3 + Math.floor(rN * 16);
    for (let k = 0, got = 0; k < want * 3 && got < want; k++) {
      const rad = 0.011 + rnd() * 0.011;
      if (place("outcrop", rad, { rhoF: [0.3, 0.92], tries: 24 })) got++;
    }
  });
  yield "l-props";

  // ---- the style's own buildings (orrery #8, fillers.js), not tied to how many people live here: the
  // landmark lot gets the tallest of a few draws if no tower took it; then the streets are lined again
  // with lots as big as the building drawn for each, and the share the level asks for, nearest the
  // middle of town, stays (plan.js fillSteps). A plain block in the island's colours where no model comes.
  // A blueprint: the buildings drawn from those it names (any style's) less those it leaves out — none
  // where none of them is up to the level and size, not even a plain block —, and never more than its max.
  const fillers = [...anchorFillers];
  const cityTowers = [];
  const removedKeepouts = [];
  {
    const frnd = mulberry32((spec.seed ^ 0x1f123bb5) >>> 0);
    const pool = B?.growth === "homes" ? [] : B?.growth === "preset" ? B.presetFillers
      : B && (B.fillerOnly || B.fillerExclude) ? (B.fillerOnly ?? FILLERS[spec.look] ?? []).filter((f) => !B.fillerExclude?.has(f.id)) : null;
    const LEGACY_CYBER_TOWERS = new Set(["capsuleApartments", "terracedMegablock", "haloSpire", "splitCrownTowers", "skybridge"]);
    const rawPool = pool ?? FILLERS[spec.look] ?? [];
    // Never draw beaconSpire randomly in regular filler passes (at most 1 per island, placed explicitly at lv6).
    const filterPool = (list) => list.filter((f) => {
      // (pieces made to be put together by a block template — a wall run, a pipe rack, a fence — never alone)
      if (f.templateOnly) return false;
      if (f.id === "beaconSpire" && !B?.fillerOnly) return false;
      if (cyberCityMode && LEGACY_CYBER_TOWERS.has(f.id)) return false;
      return true;
    });
    const stylePool = filterPool(rawPool);
    // When only excluding specific fillers (no explicit fillerOnly override), draw first against the
    // unexcluded base pool so unchecking one building never reshuffles unrelated lots across the island.
    const stableBasePool = !B?.fillerOnly && B?.fillerExclude?.size && (B?.growth ?? "style") === "style"
      ? filterPool(FILLERS[spec.look] ?? [])
      : null;
    const effMaxFloors = B?.stages?.floors ?? B?.skyline?.max ?? null;
    const storeyMm = S.storey * 1000;
    const usedFillers = new Map();
    const usedZonePoolCounts = new Map();
    const usedZonePoolPlaced = new Map();
    const draw = (l = null, drawLevel = level) => {
      const lrnd = l ? mulberry32(hashString(`${spec.seed}:fl:${l.lotKey ?? l.id}`)) : frnd;
      const zone = l?.zone ?? "commercial";
      const zoneCfg = B?.zones?.[zone] ?? null;
      if (zoneCfg?.pool?.length) {
        let zCounts = usedZonePoolCounts.get(zone);
        if (!zCounts) { zCounts = new Map(); usedZonePoolCounts.set(zone, zCounts); }
        let zPlaced = usedZonePoolPlaced.get(zone);
        if (!zPlaced) { zPlaced = []; usedZonePoolPlaced.set(zone, zPlaced); }
        const picked = pickFillerForZone(zoneCfg.pool, {
          look: spec.look,
          zone,
          radialU: l?.radialU ?? 0.5,
          level: drawLevel,
          size: spec.size,
          rnd: lrnd,
          lotW: l?.w ?? Infinity,
          lotD: l?.d ?? Infinity,
          skylineCurve: B?.skyline?.curve ?? null,
          floorsRange: zoneCfg.floors ?? null,
          maxFloors: effMaxFloors,
          storeyMm,
          customPool: true,
          usedCounts: zCounts,
          recentPlaced: zPlaced,
          lotX: l?.x ?? null,
          lotZ: l?.z ?? null,
          nearDist: 0.13,
        });
        if (picked) {
          zCounts.set(picked.id, (zCounts.get(picked.id) ?? 0) + 1);
          if (l && Number.isFinite(l.x) && Number.isFinite(l.z)) zPlaced.push({ id: picked.id, x: l.x, z: l.z });
          return picked;
        }
        const hasCapped = zoneCfg.pool.some((f) => f && drawLevel >= (f.minLevel ?? 1) && spec.size >= (f.minSize ?? 0) && Number.isFinite(f.max));
        if (hasCapped) return null;
      }
      if (stylePool.length) {
        const pickFrom = (list, r) => pickFillerForZone(list, {
          look: spec.look,
          zone,
          radialU: l?.radialU ?? 0.5,
          level: drawLevel,
          size: spec.size,
          rnd: r,
          lotW: l?.w ?? Infinity,
          lotD: l?.d ?? Infinity,
          skylineCurve: B?.skyline?.curve ?? null,
          floorsRange: zoneCfg?.floors ?? null,
          maxFloors: effMaxFloors,
          storeyMm,
        });
        // (a model at most MAX_SAME times an island: five moon gates or six torii in a row read as a
        // random scatter, not a town; when every model has had its turns the lot stays open)
        if (stableBasePool?.length) {
          const baseFresh = stableBasePool.filter((f) => (usedFillers.get(f.id) ?? 0) < MAX_SAME);
          const first = baseFresh.length ? pickFrom(baseFresh, lrnd) : null;
          if (first && !B.fillerExclude.has(first.id)) {
            usedFillers.set(first.id, (usedFillers.get(first.id) ?? 0) + 1);
            return first;
          }
          const fresh = stylePool.filter((f) => (usedFillers.get(f.id) ?? 0) < MAX_SAME);
          if (!fresh.length) return null;
          const altRnd = l ? mulberry32(hashString(`${spec.seed}:flex:${l.lotKey ?? l.id}`)) : frnd;
          const m = pickFrom(fresh, altRnd);
          if (m) usedFillers.set(m.id, (usedFillers.get(m.id) ?? 0) + 1);
          return m;
        }
        const fresh = stylePool.filter((f) => (usedFillers.get(f.id) ?? 0) < MAX_SAME);
        if (!fresh.length) return null;
        const m = pickFrom(fresh, lrnd);
        if (m) usedFillers.set(m.id, (usedFillers.get(m.id) ?? 0) + 1);
        return m;
      }
      return pool ? drawFiller(pool, { level: drawLevel, size: spec.size, rnd: lrnd }) : fillerFor(spec.look, { level: drawLevel, size: spec.size, rnd: lrnd });
    };
    const fits = (m, l) => m.w / 1000 <= l.w + 0.008 && m.d / 1000 <= l.d + 0.008;
    const cap = B?.fillerMax ?? Infinity;
    let drawn = 0;

    // (clear of level-invariant placements: homes using canonical full lot depth so 1F->3F floor growth
    // never shifts door/front/side clearance, dock spots, reserved specialty pads, yard; ignore
    // level-dependent stations/props/sitSpots/leisure here so lv1->lv6 eligibleCands stays 100% invariant!)
    const canonHomeSpots = homes.flatMap((hm) => {
      const d = hm.d ?? planHome.d;
      const tx = hm.fx, tz = hm.fz, px = -tz, pz = tx;
      const atC = (fwd, lat) => [hm.x + tx * (d / 2 + fwd) + px * lat, hm.z + tz * (d / 2 + fwd) + pz * lat];
      const door = atC(S.step, 0);
      return [
        door,
        atC(0.032, 0.024), atC(0.032, -0.024),
        atC(0.01, 0.026), atC(0.01, -0.026),
        [door[0] + tx * 0.014, door[1] + tz * 0.014],
        [door[0] + tx * 0.028, door[1] + tz * 0.028],
      ];
    });
    const fixedOrdinary = [...dockSpots, ...canonHomeSpots];
    const ok = (l, B, BY, { checkYard = true } = {}) => {
      for (const o of obstacles) {
        if (o.kind === "house" && o.house && o.house.lot >= 0) continue;
        if (o.kind === "fountain" || o.kind === "pole" || o.kind === "station" || o.kind === "leisure" || o.kind === "clockTower" || o.kind === "tallTower") continue;
        if (boxPointDist(B, o.x, o.z) < o.rad + 0.003) return false;
      }
      const spotBox = checkYard ? BY : B;
      for (const [sx, sz] of fixedOrdinary) if (boxPointDist(spotBox, sx, sz) < BODY_R + 0.004) return false;
      if (specWorkKinds.length > 0) {
        for (const sp of plan.specialtySlots ?? []) if (boxPointDist(B, sp.x, sp.z) < (sp.rad ?? 0.05) * 0.65) return false;
      }
      return boxPointDist(B, yard.x, yard.z) > yard.rad + 0.004;
    };

    // Keep the landmark lot reserved for tallTower (lv6) unless tallTower is disabled or a blueprint overrides landmark.
    const lm = plan.lots.find((l) => l.landmark && !l.use && !l.anchorReserved);
    if (lm && level >= 2 && cap > 0 && noInfra("tallTower") && !useCyberBeacon) {
      let best = null;
      const lmPool = stylePool.filter((f) => level >= (f.minLevel ?? 1) && spec.size >= (f.minSize ?? 0) && fits(f, lm));
      if (lmPool.length) {
        lmPool.sort((a, b) => (b.h ?? 0) - (a.h ?? 0));
        best = lmPool[0];
      }
      if (best || (!pool && fillerFor(spec.look, { level, size: spec.size }) == null)) { lm.use = "filler"; lm.model = best; drawn++; }
    }
    // (江南: the water pavilion on the lot by the lotus pond)
    let gallery = spec.biome !== "jiangnan";
    const wg = stylePool.find((f) => f.id === "waterside-gallery" && level >= f.minLevel && spec.size >= (f.minSize ?? 0));
    const size = (l, drawLevel = level) => {
      if (!gallery && wg && drawLevel >= wg.minLevel && shape.pond && shape.inPond(l.x, l.z, 0.1) && fits(wg, l)) { gallery = true; return { w: wg.w / 1000, d: wg.d / 1000, extra: { model: wg } }; }
      const m = draw(l, drawLevel);
      if (m) {
        const fromZonePool = B?.zones?.[l?.zone ?? "commercial"]?.pool?.length ? (l?.zone ?? "commercial") : null;
        if (m.user || m.loading) return { w: Math.min(l.w, m.w / 1000), d: Math.min(l.d, m.d / 1000), extra: { model: null, user: m.user ?? m, fit: true, ...(fromZonePool ? { fromZonePool } : {}) } };
        return { w: (m.model?.w ?? m.w) / 1000, d: (m.model?.d ?? m.d) / 1000, extra: { model: m.model ?? m, ...(fromZonePool ? { fromZonePool } : {}) } };
      }
      // (the planner's lots are cut the same at every level, and most styles' buildings are a little bigger
      // than the small ones: the best-fitting one, scaled down to the lot, down to SCALE_MIN of its size)
      if (l && Number.isFinite(l.w) && Number.isFinite(l.d) && stylePool.length && !B?.zones?.[l.zone ?? "commercial"]?.pool?.length) {
        let best = null, bk = 0;
        for (const f of stylePool) {
          if ((usedFillers.get(f.id) ?? 0) >= MAX_SAME || drawLevel < (f.minLevel ?? 1) || spec.size < (f.minSize ?? 0)) continue;
          const k = Math.min(1, fitK(f, l.w, l.d));
          if (k > bk + 1e-6) { bk = k; best = f; }
        }
        if (best && bk >= SCALE_MIN) {
          usedFillers.set(best.id, (usedFillers.get(best.id) ?? 0) + 1);
          return { w: (best.w / 1000) * bk, d: (best.d / 1000) * bk, extra: { model: best, scaleK: bk } };
        }
      }
      // (no model for the lot: it stays open. A plain block stood in for one here, and once the skyline
      // stretched those blocks, medieval and nordic towns at level 6 were rows of bare pillars, 2026-11-27)
      return null;
    };
    // Stage zone unlocks: if stages mention zones, defer locked zones until their stage level.
    let allowedZones = null;
    if (B?.stages?.allZones?.size) {
      if (B.growth === "preset") {
        allowedZones = new Set(B.stages.unlockedZones);
      } else {
        allowedZones = new Set(RECIPE_ZONES.filter((z) => !B.stages.allZones.has(z) || B.stages.unlockedZones.has(z)));
      }
    }
    // (a blueprint's landmark with no free lot — every lot a home —: the fill pass first lays out one lot
    // its size, up to a landmark lot's, then takes the best lot of the pass for it, below)
    const lmWait = !!B?.landmark && !plan.lots.some((l) => l.fit);
    const lmModel = lmWait ? B.landmark.user ?? B.landmark.model : null;
    const lead = () => {
      if (plan.lots.some((l) => l.bpLandmark)) return null;
      const k = Math.min(1, fitK(lmModel, Math.max(plan.lotW * 1.35, 0.1), plan.lotD * 1.15));
      return { w: (lmModel.w / 1000) * k, d: (lmModel.d / 1000) * k, extra: { model: null, bpLandmark: true } };
    };
    // Place per-lot overrides (blueprint.lots[lotKey].model) BEFORE generic fillSteps so they claim their exact lot.
    for (const l of plan.lots) {
      if (!l?.lotOverride?.model || l.mergedInto) continue;
      const cfg = l.lotOverride;
      if (level < cfg.minLevel) {
        l.use = "void";
        continue;
      }
      const m = cfg.model;
      const yaw = cfg.yaw != null ? cfg.yaw : l.yaw;
      const k = cfg.scale != null ? cfg.scale : Math.min(1, fitK(m, l.w, l.d));
      const w = (m.w / 1000) * k, d = (m.d / 1000) * k, h = (m.h / 1000) * k;
      const radialU = l.radialU ?? clamp(Math.hypot(l.x, l.z) / Math.max(0.1, shape.maxEdge), 0, 1);
      const pk = plotKey("filler", spec.look, m.id ?? "custom", l.x, l.z, spec.seed);
      l.use = "filler";
      l.lotOverridePlaced = true;
      const f = {
        x: l.x, z: l.z, yaw, w, d, h, lot: l.id, lotKey: l.lotKey ?? String(l.id),
        zone: l.zone ?? "commercial", radialU, skyline: 1,
        plotKey: pk, model: m.model ?? null, id: m.id, name: m.name ?? m.id,
        central: 1 - radialU, landmark: !!l.landmark,
        isAi: !!m.isAi, triangles: Number.isFinite(m.triangles) ? m.triangles : 0,
        rawW: m.w, rawD: m.d, rawH: m.h, k,
        reason: l.lotMerged ? "lots合并" : "lots指定",
        variant: hashString(`${spec.seed}:lot:${l.lotKey ?? l.id}`) & 0xffff,
        ...(m.build ? { build: m.build } : {}),
      };
      fillers.push(f);
      for (const c of rectCircles(f)) obstacles.push({ kind: "filler", filler: f, ...c });
    }
    yield* plan.fillSteps({
      size, ok, max: cap - drawn,
      ...(cyberCityMode ? { skipLot: (l) => !!l.citySlot } : {}),
      densityOverride: B?.stages?.density ?? null,
      allowedZones,
      zoneUnlockLevel: B?.stages?.zoneUnlockLevel?.size ? B.stages.zoneUnlockLevel : null,
      singlePass: !!B?.skyline,
      ...(lmWait ? { always: true, lead } : {}),
    });
    // (the best lot of the pass for it: where it comes out biggest, one the pass gave back before one of
    // its buildings, nearest the middle of town; a second lot laid out its size — an axis town's mirror
    // image — builds nothing)
    if (lmWait) {
      const kOf = (l) => Math.min(1, fitK(lmModel, l.w, l.d));
      const lm = plan.lots.filter((l) => l.fill && (l.use === "void" || l.use === "filler"))
        .sort((p, q) => kOf(q) - kOf(p) || (p.use === "void" ? 0 : 1) - (q.use === "void" ? 0 : 1) || (p.fs ?? 0) - (q.fs ?? 0) || p.id - q.id)[0];
      if (lm) {
        lm.landmark = true; lm.use = "filler"; lm.model = B.landmark.model ?? null; lm.user = B.landmark.user ?? null; lm.fit = true;
        plan.landmark = { x: lm.x, z: lm.z };
      }
      for (const l of plan.lots) if (l.bpLandmark && l !== lm && l.use === "filler") l.use = "void";
    }
    for (const l of plan.lots) {
      if (l.use !== "filler" || l.spirePlaced || l.lotOverridePlaced) continue;
      const model = l.model ?? null;
      const radialU = l.radialU ?? clamp(Math.hypot(l.x, l.z) / Math.max(0.1, shape.maxEdge), 0, 1);
      const central = 1 - radialU;
      const zone = l.zone ?? "commercial";
      const zoneFloors = B?.zones?.[zone]?.floors ?? null;
      const sky = skylineProfile({
        look: spec.look, level, houses: spec.houses, size: spec.size, zone, radialU, seed: spec.seed, lotKey: l.lotKey ?? String(l.id),
        skyline: B?.skyline ?? null, zoneFloors, stageFloors: B?.stages?.floors ?? null,
      });
      let w = model ? model.w / 1000 : l.w * 0.94, d = model ? model.d / 1000 : l.d * 0.92;
      // Fallback block height follows the deterministic skyline gradient.
      const storeys = [1, 1.1, 1.5, 2.1, 2.7, 3.5][level - 1] * sky.heightMult;
      let h = model ? model.h / 1000 : Math.max(S.storey, storeys * S.storey);
      // (a blueprint's landmark as big as it is, smaller if its lot is; a building the blueprint swaps for
      // a model of the player's own: that model as big as fits the footprint the building had)
      let k = 1, build = null, isAi = false, triangles = 0, rawW = null, rawD = null, rawH = null, customName = null;
      const own = l.fit ? l.user ?? model : null;
      if (own) {
        k = Math.min(1, fitK(own, l.w, l.d));
        w = (own.w / 1000) * k; d = (own.d / 1000) * k; h = (own.h / 1000) * k;
        rawW = own.w; rawD = own.d; rawH = own.h;
        build = l.user?.build ?? null;
        isAi = !!l.user?.isAi;
        customName = l.user?.name ?? null;
        triangles = Number.isFinite(l.user?.triangles) ? l.user.triangles : 0;
      }
      const swap = model ? B?.fillerSwap.get(model.id) : null;
      if (swap) {
        k = fitK(swap, w, d);
        w = (swap.w / 1000) * k; d = (swap.d / 1000) * k; h = (swap.h / 1000) * k;
        rawW = swap.w; rawD = swap.d; rawH = swap.h;
        build = swap.build;
        isAi = !!swap.isAi;
        customName = swap.name ?? null;
        triangles = Number.isFinite(swap.triangles) ? swap.triangles : 0;
      }
      if (l.scaleK && model && !own && !swap) {
        k = l.scaleK;
        w = (model.w / 1000) * k; d = (model.d / 1000) * k; h = (model.h / 1000) * k;
      }
      // Never let a filler whose raw model slightly exceeds l.w/l.d encroach onto an adjacent street.
      if (model && !own && !swap && !boxClearOfStreets(lotBox({ x: l.x, z: l.z, fx: l.fx, fz: l.fz, w, d }), 0.0005)) {
        const kFit = Math.min(k, fitK(model, l.w, l.d));
        if (kFit < k) { k = kFit; w = (model.w / 1000) * k; d = (model.d / 1000) * k; h = (model.h / 1000) * k; }
      }
      // Anchor at stable lot centre (l.x, l.z) so upgrading a building across levels never drifts its position.
      const fxPos = l.x, fzPos = l.z;
      const pk = plotKey("filler", spec.look, model?.id ?? (typeof l.user?.id === "string" ? l.user.id : "block"), fxPos, fzPos, spec.seed);
      if (B?.remove?.has(pk)) {
        l.use = "void";
        removedKeepouts.push({ x: fxPos, z: fzPos, rad: Math.hypot(w, d) / 2 });
        continue;
      }
      const f = {
        x: fxPos, z: fzPos, yaw: l.yaw, w, d, h, lot: l.id, lotKey: l.lotKey ?? null, zone, radialU,
        skyline: sky.targetScore, targetFloors: sky.targetFloors,
        plotKey: pk, model, id: model?.id ?? (typeof l.user?.id === "string" ? l.user.id : null), central, landmark: !!l.landmark,
        isAi, triangles,
        reason: l.landmark ? "地标" : l.fromZonePool ? `模型池:${l.fromZonePool}` : "默认填充",
        ...(customName ? { name: customName } : {}),
        ...(rawW != null ? { rawW, rawD, rawH } : {}),
        variant: hashString(`${spec.seed}:${l.lotKey ?? l.id}`) & 0xffff,
      };
      // (build.js: build(P, ctx) in place of the model's, k × its millimetres)
      if (k !== 1 || isAi) f.k = k;
      if (build) f.build = build;
      fillers.push(f);
      for (const c of rectCircles(f)) obstacles.push({ kind: "filler", filler: f, ...c });
    }

    // ---- Cyberpunk non-residential city towers: fill remaining open core & commercial lots!
    // Uses cyber-kit.js towers (HOUSE_STYLES.cyberpunk / LOW_HOMES.cyberpunk), no doorplate, no residents.
    // Level-invariant deterministic order so lv1->lv6 upgrades add floors in place without shifting lots.
    if (cyberCityMode) {
      const CITY_SHARE = [0.25, 0.45, 0.65, 0.80, 0.92, 1.0];
      const effCityDensity = Number.isFinite(B?.stages?.density) ? B.stages.density : B?.density;
      const cityShare = Number.isFinite(effCityDensity) ? clamp(effCityDensity, 0, 1) : CITY_SHARE[clamp(level, 1, 6) - 1];
      const zoneOk = (l) => (l.zone === "core" || l.zone === "commercial")
        && (!allowedZones || allowedZones.has(l.zone))
        && !B?.zones?.[l.zone]?.pool?.length;
      const cityPrimary = plan.lots.filter((l) => !l.pass1Void && !l.use && !l.landmark && !l.civicSlot && !l.specialtyReserved && !l.leisureSlot && !l.anchorReserved && !l.green && l.citySlot && zoneOk(l));
      // At lv6, also sweep any remaining empty core/commercial lots (e.g. left void by fillSteps) so no bare asphalt remains.
      const citySweep = level >= 6
        ? plan.lots.filter((l) => !l.pass1Void && !l.citySlot && !l.landmark && !l.civicSlot && !l.specialtyReserved && !l.leisureSlot && !l.anchorReserved && !l.green && zoneOk(l) && (!l.use || (l.use === "void" && l.fill)))
        : [];
      const orderCity = (arr) => arr.sort((a, b) => {
        const za = a.zone === "core" ? 0 : 1, zb = b.zone === "core" ? 0 : 1;
        if (za !== zb) return za - zb;
        const da = Math.hypot(a.x, a.z), db = Math.hypot(b.x, b.z);
        if (Math.abs(da - db) > 1e-6) return da - db;
        return a.lotKey < b.lotKey ? -1 : a.lotKey > b.lotKey ? 1 : a.id - b.id;
      });
      orderCity(cityPrimary);
      orderCity(citySweep);
      const wantPrimary = Math.round(cityShare * cityPrimary.length);
      const cityCands = [...cityPrimary.slice(0, wantPrimary), ...citySweep];
      const occupiedBoxes = [
        ...houses.map((h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d })),
        ...fillers.map((f) => lotBox({ x: f.x, z: f.z, fx: Math.sin(f.yaw), fz: Math.cos(f.yaw), w: f.w, d: f.d })),
      ];
      for (const l of cityCands) {
        if (!ok(l, l.B, l.BY, { checkYard: false })) continue;
        if (removedKeepouts.some((k) => Math.hypot(l.x - k.x, l.z - k.z) < k.rad + Math.hypot(l.w, l.d) * 0.4)) continue;
        const radialU = l.radialU ?? clamp(Math.hypot(l.x, l.z) / Math.max(0.1, shape.maxEdge), 0, 1);
        const zone = l.zone ?? "commercial";
        const ct = cyberTowerSpec({
          zone, radialU, level, size: spec.size, seed: spec.seed, lotKey: l.lotKey ?? String(l.id), isHome: false,
        });
        // Respect recipe zoneFloors / skyline / stage floor bounds when present.
        let rawF = ct.floors;
        const zFloors = B?.zones?.[zone]?.floors;
        if (Array.isArray(zFloors) && zFloors.length === 2) {
          const capF = effMaxFloors != null ? Math.min(zFloors[1], effMaxFloors, ct.cap) : Math.min(zFloors[1], ct.cap);
          const minF = Math.min(zFloors[0], capF);
          rawF = clamp(rawF, minF, capF);
        } else if (effMaxFloors != null) {
          rawF = clamp(rawF, 1, Math.min(effMaxFloors, ct.cap));
        }
        // Enforce architectural slenderness based on actual lot dimensions so narrow lots stay well-proportioned;
        // twin towers need wider lots (>= 66mm) so both shafts and the skybridge stay chunky and legible.
        const floors = cyberFitFloors(rawF, l.w, l.d);
        const tower = (l.w < 0.044 || l.d < 0.036 || floors <= 2) ? "slab"
          : (ct.tower === "twin" && l.w < 0.066) ? "chamfer" : ct.tower;
        const own = cyberLotSize(S, floors, CYBER_SIZE);
        const w = Math.min(own.w, l.w), d = Math.min(own.d, l.d);
        const h = S.storey * floors + CYBER_SIZE.roof * S.person;
        const tBox = lotBox({ x: l.x, z: l.z, fx: l.fx, fz: l.fz, w, d });
        if (occupiedBoxes.some((B0) => boxesOverlap(tBox, B0, 0.001))) continue;
        const pk = plotKey("cityTower", spec.look, tower, l.x, l.z, spec.seed);
        if (B?.remove?.has(pk)) {
          l.use = "void";
          removedKeepouts.push({ x: l.x, z: l.z, rad: Math.hypot(w, d) / 2 });
          continue;
        }
        l.use = "cityTower";
        const variant = hashString(`${spec.seed}:ct:${l.lotKey ?? l.id}`) & 0xffff;
        const t = {
          i: cityTowers.length,
          x: l.x, z: l.z, yaw: l.yaw, w, d, h, floors, tower,
          look: spec.look, zone, radialU, lot: l.id, lotKey: l.lotKey ?? null,
          plotKey: pk, variant, name: cityTowerName(tower, zone, floors),
          nonResidential: true,
        };
        cityTowers.push(t);
        occupiedBoxes.push(tBox);
        for (const c of rectCircles(t)) obstacles.push({ kind: "cityTower", cityTower: t, ...c });
      }
    }

    // Cyberpunk lv6 landmark: place at most 1 beaconSpire on the reserved core landmark lot, scaled with `k`
    // directly above the island's actual tallest skyscraper so it crowns the skyline cleanly.
    if (useCyberBeacon && cap > drawn) {
      const spire = (FILLERS.cyberpunk ?? []).find((f) => f.id === "beaconSpire");
      const spireLot = plan.lots.find((l) => l.landmark && !l.use && !l.anchorReserved)
        ?? plan.lots.find((l) => l.civicSlot === "tallTower" && !l.use && !l.anchorReserved)
        ?? plan.lots.filter((l) => !l.use && !l.pass1Void && !l.anchorReserved && !l.green && l.zone === "core" && ok(l, l.B, l.BY))
          .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || (a.lotKey < b.lotKey ? -1 : 1))[0];
      if (spire && spireLot) {
        const peakTowerH = Math.max(
          ...cityTowers.map((t) => t.h),
          ...houses.map((h) => h.floors * S.storey + CYBER_SIZE.roof * S.person),
          cyberMaxFloors(spec.size, level) * S.storey * 0.75,
        );
        const wantK = clamp((peakTowerH * 1.16) / (spire.h / 1000), 1.2, 3.2);
        const baseKXZ = Math.min(wantK, fitK(spire, spireLot.w, spireLot.d));
        let bestKXZ = baseKXZ;
        const maxTryKXZ = Math.min(wantK, baseKXZ * 1.55);
        for (let step = 1; step <= 6; step++) {
          const tryK = baseKXZ + ((maxTryKXZ - baseKXZ) * step) / 6;
          const tw = (spire.w / 1000) * tryK, td = (spire.d / 1000) * tryK;
          const testBox = lotBox({ x: spireLot.x, z: spireLot.z, fx: spireLot.fx, fz: spireLot.fz, w: tw, d: td });
          if (!inside(spireLot.x, spireLot.z, Math.hypot(tw, td) / 2 + 0.008)) break;
          if (boxPointDist(testBox, 0, 0) < loopR + BODY_R + 0.003) break;
          if (plan.streets.some((st) => polyDist(spireLot.x, spireLot.z, st.pts) < st.w / 2 + Math.max(tw, td) / 2 + 0.003)) break;
          if (ordinary.some(([sx, sz]) => boxPointDist(testBox, sx, sz) < BODY_R + 0.004)) break;
          if (stationWay.some(([sx, sz]) => boxPointDist(testBox, sx, sz) < BODY_R + 0.004)) break;
          if (obstacles.some((o) => o.kind !== "fountain" && o.kind !== "pole" && boxPointDist(testBox, o.x, o.z) < o.rad + 0.003)) break;
          if (plan.lots.some((q) => q !== spireLot && !q.pass1Void && q.use !== "void" && boxesOverlap(testBox, q.B, 0.003))) break;
          bestKXZ = tryK;
        }
        const sw = (spire.w / 1000) * bestKXZ, sd = (spire.d / 1000) * bestKXZ, sh = (spire.h / 1000) * wantK;
        const pk = plotKey("filler", spec.look, spire.id, spireLot.x, spireLot.z, spec.seed);
        if (!B?.remove?.has(pk)) {
          spireLot.use = "filler";
          spireLot.landmark = true;
          spireLot.model = spire;
          spireLot.spirePlaced = true;
          plan.landmark = { x: spireLot.x, z: spireLot.z };
          const radialU = spireLot.radialU ?? clamp(Math.hypot(spireLot.x, spireLot.z) / Math.max(0.1, shape.maxEdge), 0, 1);
          const spireSky = skylineProfile({
            look: spec.look, level, houses: spec.houses, size: spec.size, zone: "core", radialU, seed: spec.seed,
            lotKey: spireLot.lotKey ?? String(spireLot.id), skyline: B?.skyline ?? null, stageFloors: B?.stages?.floors ?? null,
          });
          const f = {
            x: spireLot.x, z: spireLot.z, yaw: spireLot.yaw, w: sw, d: sd, h: sh, k: wantK, kXZ: bestKXZ,
            lot: spireLot.id, lotKey: spireLot.lotKey ?? null, zone: "core", radialU, skyline: spireSky.targetScore,
            plotKey: pk, model: spire, id: spire.id, central: 1 - radialU, landmark: true,
            variant: hashString(`${spec.seed}:${spireLot.lotKey ?? spireLot.id}`) & 0xffff,
          };
          fillers.push(f);
          for (const c of rectCircles(f)) obstacles.push({ kind: "filler", filler: f, ...c });
          drawn++;
        } else {
          spireLot.use = "void";
          removedKeepouts.push({ x: spireLot.x, z: spireLot.z, rad: Math.hypot(sw, sd) / 2 });
        }
      }
    }
  }

  // Assign neon colour indices via spatial adjacency graph colouring across all cyberpunk towers + homes.
  if (spec.look === "cyberpunk") {
    const nColors = neonSet(spec.pal.accent).length;
    const neonTargets = [
      ...houses.filter((h) => h.style === "cyberpunk"),
      ...cityTowers,
    ];
    assignNeonColors(neonTargets, nColors, spec.seed);
  }
  // (the props that stand in the open: in the land the buildings left)
  for (const fn of late) fn();
  yield "l-late";
  // M5a: skip auto-generated homes, leisure places, stations and props listed in blueprint.remove
  let removedLeisure = 0;
  if (B?.remove?.size) {
    const rm = B.remove;
    for (let i = houses.length - 1; i >= 0; i--) {
      const h = houses[i];
      if (!rm.has(plotKey("home", spec.look, String(h.i), h.x, h.z, spec.seed))) continue;
      houses.splice(i, 1);
      removedKeepouts.push({ x: h.x, z: h.z, rad: Math.hypot(h.w, h.d) / 2 });
      if (h.lot >= 0 && plan.lots[h.lot]) plan.lots[h.lot].use = "void";
      for (let j = obstacles.length - 1; j >= 0; j--) if (obstacles[j].house === h) obstacles.splice(j, 1);
    }
    for (let i = leisure.length - 1; i >= 0; i--) {
      const g = leisure[i];
      if (!rm.has(plotKey("leisure", spec.look, g.id, g.x, g.z, spec.seed))) continue;
      leisure.splice(i, 1);
      removedLeisure++;
      if (g.lot >= 0 && plan.lots[g.lot]) plan.lots[g.lot].use = "void";
      for (let j = obstacles.length - 1; j >= 0; j--) if (obstacles[j].leisure === g) obstacles.splice(j, 1);
    }
    for (let i = stations.length - 1; i >= 0; i--) {
      const st = stations[i];
      if (!rm.has(plotKey("station", spec.look, st.kind, st.x, st.z, spec.seed))) continue;
      stations.splice(i, 1);
      for (let j = obstacles.length - 1; j >= 0; j--) {
        if (obstacles[j].kind === "station" && st.blocks.some((b) => b.x === obstacles[j].x && b.z === obstacles[j].z)) obstacles.splice(j, 1);
      }
    }
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i];
      if (p.hidden || p.fixed || !rm.has(plotKey("prop", spec.look, p.kind, p.x, p.z, spec.seed))) continue;
      props.splice(i, 1);
      if (p.lot >= 0 && plan.lots[p.lot]) plan.lots[p.lot].use = "void";
      for (let j = obstacles.length - 1; j >= 0; j--) {
        if (obstacles[j].kind === p.kind && Math.abs(obstacles[j].x - p.x) < 1e-9 && Math.abs(obstacles[j].z - p.z) < 1e-9) obstacles.splice(j, 1);
      }
    }
  }
  // ---- the streets in use, and what goes along them: lamps, lanterns, street trees
  const kept = finishPlan(plan);
  const paths = kept.map((k) => k.pts);
  /** every `step` along each kept street at `off` from its centreline, both sides in turn */
  const alongStreets = (step, offOf, fn, filter = () => true) => {
    for (const st of kept) {
      if (!filter(st)) continue;
      for (let i = 0, n = 0; i + 1 < st.pts.length; i++) {
        const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-6) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        for (let s = step / 2; s < len; s += step, n++) {
          const sd = n % 2 ? 1 : -1, off = offOf(st);
          if (fn(ax + tx * s - tz * off * sd, az + tz * s + tx * off * sd, tx, tz, sd, st) === false) return;
        }
      }
    }
  };
  // a door off the painted street gets a short path to it (compare against ACTUAL painted half-width!)
  const lowK0 = level <= 1 ? 0.62 : level === 2 ? 0.8 : 1;
  const paintHalf = (st) => {
    const tier = roadTierOf(st);
    const tierScale = tier === "arterial" ? 1.06 : tier === "alley" ? 0.78 : 0.94;
    return Math.max(S.path * 0.58, (st.w / 2) * lowK0 * tierScale);
  };
  const spurs = [];
  for (const h of houses) {
    const fx = -Math.cos(h.a), fz = -Math.sin(h.a);
    const ox = h.door[0] + fx * 0.006, oz = h.door[1] + fz * 0.006;
    const reachesStreet = [0.006, 0.02, 0.04, 0.06].some((d) => {
      const px = h.door[0] + fx * d, pz = h.door[1] + fz * d;
      return kept.some((st) => polyDist(px, pz, st.pts) - paintHalf(st) < 0.0025);
    });
    if (reachesStreet) continue;
    let best = null, bestD = Infinity;
    for (const st of kept) {
      const d = polyDist(ox, oz, st.pts) - paintHalf(st);
      if (d < bestD) { bestD = d; best = st; }
    }
    // (to the nearest point of the nearest street; the plaza if there is none near)
    let to = [Math.cos(Math.atan2(oz, ox)) * loopR * 0.9, Math.sin(Math.atan2(oz, ox)) * loopR * 0.9];
    if (best && bestD < 0.24) {
      let m = Infinity;
      for (let i = 0; i + 1 < best.pts.length; i++) {
        const [ax, az] = best.pts[i], [bx, bz] = best.pts[i + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12;
        const t = clamp(((ox - ax) * dx + (oz - az) * dz) / l2, 0, 1);
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - ox, pz - oz);
        if (d < m) { m = d; to = [px, pz]; }
      }
    }
    spurs.push([[ox, oz], to]);
  }
  {
    // street lamps (each style's own): a camp along its main street, a village on, along every street;
    // as many as the island is big
    let n = 0;
    const wide = plan.kind === "grid" || plan.kind === "ringGrid";
    const most = Math.round(12 + rN * 50);
    alongStreets(wide ? 0.085 : 0.095, (st) => Math.min(st.w / 2 + 0.006, st.F - 0.012), (x, z) => {
      if (n >= most || noInfra("lamp")) return false;
      if (!propFree(x, z, 0.004, { onPath: true, yards: false })) return;
      if (props.some((p) => p.kind === "lamp" && Math.hypot(p.x - x, p.z - z) < 0.05)) return;
      props.push({ kind: "lamp", x, z, rad: 0.004, yaw: 0 });
      obstacles.push({ kind: "lamp", x, z, rad: 0.004 });
      n++;
    }, (st) => !st.plaza && st.kind !== "rail" && (level >= 2 || st.kind === "main"));
  }
  if (lanterns) {
    // stone lanterns: along the main street (the approach to the shrine on a wafu island)
    let n = 0;
    alongStreets(0.05, (st) => Math.max(st.w / 2 + 0.01, st.kind === "main" ? dockW / 2 + 0.022 : 0), (x, z, tx, tz, sd) => {
      if (n >= 10) return false;
      if (!propFree(x, z, 0.005, { onPath: true, yards: false })) return;
      props.push({ kind: "stoneLantern", x, z, rad: 0.005, yaw: yawOf(tz * sd, -tx * sd) });
      obstacles.push({ kind: "stoneLantern", x, z, rad: 0.005 });
      n++;
    }, (st) => st.kind === "main" || st.kind === "street" || st.kind === "lane");
  }
  // 江南: red lanterns on posts along the streets (lit at night)
  if (spec.biome === "jiangnan") {
    let n = 0;
    alongStreets(0.07, (st) => st.w / 2 + 0.008, (x, z, tx, tz, sd) => {
      if (n >= 8) return false;
      if (!propFree(x, z, 0.005, { onPath: true, yards: false })) return;
      props.push({ kind: "lanternPost", x, z, rad: 0.005, yaw: yawOf(-tz * sd, tx * sd) });
      obstacles.push({ kind: "lanternPost", x, z, rad: 0.005 });
      n++;
    }, (st) => !st.plaza);
  }
  // hills: grassy mounds out on the rim
  const mounds = [];
  if (spec.terrain === "hills") {
    const approach = [...shoreSpots, ...sitSpots].flatMap(([x, z]) => { const r = Math.hypot(x, z) || 1; return [0.018, 0.032, 0.046].map((d) => [x - (x / r) * d, z - (z / r) * d]); });
    for (let tries = 0; tries < 750 && mounds.length < 5 + Math.floor(rN * 20); tries++) {
      const a = rnd() * Math.PI * 2;
      const rad = Math.max(0.016, Math.min(0.08, rN * (0.14 + rnd() * 0.13)) * (tries > 250 ? 0.72 : 1) * (tries > 450 ? 0.65 : 1) * (tries > 600 ? 0.55 : 1));
      const rr = edge(a) - rad - 0.004 - rnd() * 0.035;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (!propFree(x, z, rad, { yards: tries <= 450 })) continue;
      // (nor across the way in to a spot on the coast)
      if (approach.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + 0.004)) continue;
      const m = { kind: "mound", x, z, rad, h: rad * (0.78 + rnd() * 0.36), yaw: 0, top: rad > 0.03 ? (rnd() < 0.55 ? "tree" : "rock") : null };
      mounds.push(m); props.push(m);
      obstacles.push({ kind: "mound", x, z, rad: rad * 0.92 });
    }
  }
  // Planner 2.0 scene vignettes (micro-clusters along street edges & block corners, never blocking doors or roads),
  // plus recipe stages vignette unlocks and custom 60x60mm recipe vignettes.
  const canPlaceVignette = (x, z, rad, cand = null) => {
    const r = rad * 0.72;
    if (!inside(x, z, r + 0.006) || !pondClear(x, z, r + 0.008)) return false;
    if (!clearOf(x, z, r + 0.003)) return false;
    if (dockOff(x, z) < dockW / 2 + r + 0.008) return false;
    if (Math.hypot(x - yard.x, z - yard.z) < yard.rad + r + 0.004) return false;
    if (Math.hypot(x, z) < loopR + r + 0.006) return false;
    if (ordinary.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < r + BODY_R + 0.004)) return false;
    if (stationWay.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < r + BODY_R + 0.004)) return false;
    if (kept.some((st) => polyDist(x, z, st.pts) < paintHalf(st) + r * 0.45)) return false;
    if (props.some((p) => Math.hypot(p.x - x, p.z - z) < p.rad + r + 0.004)) return false;
    if (cand?.lot == null && plan.lots.some((l) => l.use && l.use !== "void" && l.use !== "green" && boxPointDist(l.B, x, z) < r * 0.6)) return false;
    return true;
  };
  const stageUnlockedBuiltins = B?.stages ? [...B.stages.unlockedVignettes].filter((id) => BUILTIN_VIG_SET.has(id)) : [];
  const stageLockedBuiltins = B?.stages ? [...B.stages.allVignettes].filter((id) => BUILTIN_VIG_SET.has(id) && !B.stages.unlockedVignettes.has(id)) : [];
  const vignettes = [];
  // Place explicit custom recipe vignettes (60x60mm relative offsets) FIRST so they claim prime spots in their target zones.
  if (B?.vignettes?.length && B.growth !== "homes") {
    for (const cv of B.vignettes) {
      if (level < cv.minLevel) continue;
      if (B.stages?.allVignettes?.has(cv.id) && !B.stages.unlockedVignettes.has(cv.id)) continue;
      const rad = 0.021;
      const cands = [];
      for (const l of plan.lots) {
        if (!l || (l.use && l.use !== "void" && l.use !== "green") || l.anchorReserved) continue;
        if (l.zone === cv.zone) cands.push({ x: l.x, z: l.z, yaw: l.yaw ?? 0, lot: l });
      }
      for (const st of kept) {
        if (st.plaza || st.kind === "rail" || !st.pts || st.pts.length < 2) continue;
        const off = (st.w ?? 0.04) / 2 + 0.024;
        for (let i = 0; i + 1 < st.pts.length; i++) {
          const [ax0, az0] = st.pts[i], [bx0, bz0] = st.pts[i + 1];
          const len = Math.hypot(bx0 - ax0, bz0 - az0);
          if (len < 0.04) continue;
          const tx = (bx0 - ax0) / len, tz = (bz0 - az0) / len;
          for (const f of [0.25, 0.5, 0.75]) {
            const mx = ax0 + (bx0 - ax0) * f, mz = az0 + (bz0 - az0) * f;
            for (const s of [1, -1]) {
              cands.push({ x: mx - tz * off * s, z: mz + tx * off * s, yaw: yawOf(tz * s, -tx * s), lot: null });
            }
          }
        }
      }
      for (const s of plan.anchorsByAt?.[cv.zone] ?? []) cands.push({ x: s.x, z: s.z, yaw: s.yaw ?? 0, lot: null });
      const [f0, f1] = cv.zone === "core" ? [0.28, 0.42] : cv.zone === "commercial" ? [0.45, 0.62] : cv.zone === "residential" ? [0.58, 0.78] : cv.zone === "waterfront" ? [0.76, 0.88] : [0.48, 0.72];
      for (let k = 0; k < 32; k++) {
        const ang = plan.axis.a + (k / 32) * Math.PI * 2 + (hashString(`${spec.seed}:cv:${cv.id}`) % 100) * 0.01;
        const r = Math.max(loopR + rad + 0.02, edge(ang) * (k % 2 ? f1 : f0));
        cands.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, yaw: yawOf(-Math.cos(ang), -Math.sin(ang)), lot: null });
      }
      for (const cand of cands) {
        if (vignettes.some((q) => Math.hypot(q.x - cand.x, q.z - cand.z) < q.rad + rad + 0.012)) continue;
        if (!canPlaceVignette(cand.x, cand.z, rad, cand)) continue;
        vignettes.push({
          id: cv.id, zone: cv.zone, x: cand.x, z: cand.z, yaw: cand.yaw, rad,
          custom: true,
          parts: cv.parts.map((pt) => ({ ...pt })),
        });
        break;
      }
    }
  }
  const builtinVignettes = B?.growth === "homes" ? [] : placeVignettes({
    look: spec.look,
    biome: spec.biome,
    level,
    seed: spec.seed,
    lots: plan.lots,
    streets: kept,
    anchorSlots: plan.anchorSlots,
    maxCount: level >= 5 ? 5 : level >= 3 ? 4 : 3,
    onlyIds: B?.growth === "preset" ? stageUnlockedBuiltins : null,
    extraIds: stageUnlockedBuiltins.length ? stageUnlockedBuiltins : null,
    excludeIds: stageLockedBuiltins.length ? stageLockedBuiltins : null,
    canPlace: (x, z, rad, cand) => !vignettes.some((q) => Math.hypot(q.x - x, q.z - z) < q.rad + rad + 0.014) && canPlaceVignette(x, z, rad, cand),
  });
  vignettes.push(...builtinVignettes);
  for (const v of vignettes) obstacles.push({ kind: "vignette", vignette: v, x: v.x, z: v.z, rad: v.rad * 0.65 });

  // Attach recipe infra / works replacement models onto placed props & specialty stations.
  if (B?.infraSwap?.size) {
    for (const p of props) {
      if (p.hidden) continue;
      const rep = B.infraSwap.get(p.kind);
      if (rep) p.custom = rep;
    }
  }
  if (B?.workSwap?.size) {
    for (const st of stations) {
      const rep = B.workSwap.get(st.kind);
      if (rep) st.custom = rep;
    }
  }

  // trees: the big ones the organic plan builds round, a few in the lots left over (a green, an
  // orchard), along the main streets; then the outer band, the biome's kinds (M3b §4.1): dense conifers
  // in a forest, palms in the tropics, palms and cacti round an oasis, pink crowns for sakura, snowy pines
  const trees = [];
  const veg = VEG[spec.biome] ?? VEG.meadow;
  // (the outer band: more on a bigger island, but not as fast as its land — the town has its own trees)
  const target = Math.round((4 + rN * 14) * veg.mul);
  const pick = () => { let r = rnd(); for (const [k, w] of veg.kinds) { if ((r -= w) <= 0) return k; } return veg.kinds[0][0]; };
  const addTree = (x, z, kind, s = 0.8 + rnd() * 0.45, rad = TREE_R, town = false) => {
    trees.push(town ? { x, z, s, kind, town } : { x, z, s, kind });
    obstacles.push({ kind: "tree", x, z, rad });
    props.push({ kind: "treeSpace", x, z, rad, hidden: true });
  };
  for (const g of plan.groves) if (propFree(g.x, g.z, TREE_R * 1.4, { onPath: true, yards: false })) addTree(g.x, g.z, veg.kinds[0][0] === "cactus" ? "palm" : veg.kinds[0][0], 1.55 + rnd() * 0.25, TREE_R * 1.4);
  for (const l of plan.lots) {
    // (a lot left free, or one of the style's own the level left empty: a green; every third
    // a kiosk on the street, every third a planter bed — the style's own stall and garden)
    const spare = l.use === "void" && l.fill;
    if (l.use && l.use !== "green" && !spare) continue;
    if (spare) {
      const k = (l.id + spec.seed) % 3, only = (q) => (q === l ? 0 : Infinity);
      if (k === 0 && !noInfra("stall") && placeInLot("stall", Math.min(0.017, Math.min(l.w, l.d) / 2), only)) continue;
      const pw = l.w * 0.82, pd = l.d * 0.72;
      if (k === 1 && !noInfra("garden") && placeInLot("garden", Math.min(pw, pd) / 2, only, { w: pw, d: pd })) continue;
    }
    // (a spare lot of the style's own is small: one tree; cyberpunk skips extra spare-lot trees to stay crisp urban)
    if (spec.look === "cyberpunk" && spare) continue;
    const n = l.use === "green" ? 2 : grid || spare ? 1 : 2;
    let got = 0;
    for (const [lat, dep] of [[-0.25, 0], [0.25, 0], [0, -0.2], [0, 0.15]]) {
      if (got >= n) break;
      const x = l.x - l.fz * lat * l.w + l.fx * dep * l.d, z = l.z + l.fx * lat * l.w + l.fz * dep * l.d;
      if (!propFree(x, z, TREE_R + 0.002, { yards: false, inLot: l.id })) continue;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.022)) continue;
      addTree(x, z, pick(), undefined, TREE_R, true);
      got++;
    }
    if (got) l.use = "green";
  }
  if (plan.kind !== "harbor" && plan.kind !== "organic") {
    let n = 0;
    alongStreets(0.075, (st) => Math.min(st.w / 2 + 0.008, st.F - 0.014), (x, z) => {
      if (n >= 10) return false;
      if (!propFree(x, z, TREE_R + 0.002, { onPath: true, yards: false })) return;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.04)) return;
      addTree(x, z, pick(), 0.75 + rnd() * 0.2, TREE_R, true);
      n++;
    }, (st) => st.kind === "main" || (grid && st.kind === "street"));
  }
  if (shape.pond && spec.biome === "oasis") {
    // palms round the oasis pond
    const P = shape.pond, c = Math.cos(P.yaw), s = Math.sin(P.yaw);
    for (let k = 0, got = 0; k < 10 && got < 6; k++) {
      const t = (k / 10) * Math.PI * 2 + rnd() * 0.3;
      const lx = Math.cos(t) * (P.rx * 1.08 + 0.013), lz = Math.sin(t) * (P.rz * 1.08 + 0.013);
      const x = P.x + lx * c + lz * s, z = P.z - lx * s + lz * c;
      if (!propFree(x, z, TREE_R + 0.002)) continue;
      if (trees.some((q) => Math.hypot(q.x - x, q.z - z) < 0.026)) continue;
      addTree(x, z, "palm", 0.9 + rnd() * 0.3);
      got++;
    }
  }
  for (let tries = 0, band = 0; tries < 500 && band < target; tries++) {
    const a = rnd() * Math.PI * 2;
    const rad = edge(a) - 0.012 - rnd() * Math.min(veg.band ?? 0.08, edge(a) * 0.45);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!propFree(x, z, TREE_R + 0.002)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < (veg.gap ?? 0.03))) continue;
    addTree(x, z, pick());
    band++;
  }

  yield "l516";
  // ---- graph nodes for routing: along the streets in use, rings scaled to the coast, round every
  // house, behind every station slot (a corner of the stroll loop a big home crowds is no place to
  // route through)
  const nodes = loop.filter(([x, z]) => clearOf(x, z, BODY_R * 0.95));
  for (const bn of terrainBridgeNodes) if (free(bn[0], bn[1], 0.009) && pondClear(bn[0], bn[1], 0.009)) nodes.push(bn);
  for (const p of [...paths, ...spurs]) {
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.04));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (free(x, z, 0.011) && pondClear(x, z, 0.011)) nodes.push([x, z]);
      }
    }
  }
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    const e = edge(a);
    for (const f of [0.3, 0.45, 0.6, 0.72, 0.84, 0.93]) {
      const rr = Math.max(loopR + 0.02, e * f);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (free(x, z, 0.012) && pondClear(x, z, 0.012)) nodes.push([x, z]);
    }
    const x = Math.cos(a) * (e - 0.012), z = Math.sin(a) * (e - 0.012);
    if (clearOf(x, z, 0.011) && inside(x, z, 0.006)) nodes.push([x, z]);
  }
  for (const h of houses) {
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, -1]]) {
      const px = lx * (h.w / 2 + 0.016), pz = lz * (h.d / 2 + 0.016);
      const x = h.x + px * c + pz * s, z = h.z - px * s + pz * c;
      if (free(x, z, 0.011) && pondClear(x, z, 0.011)) nodes.push([x, z]);
    }
    const ox = h.door[0] - Math.cos(h.a) * 0.022, oz = h.door[1] - Math.sin(h.a) * 0.022;
    if (free(ox, oz, 0.01)) nodes.push([ox, oz]);
  }
  for (const f of fillers) {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const px = lx * (f.w / 2 + 0.015), pz = lz * (f.d / 2 + 0.015);
      const x = f.x + px * c + pz * s, z = f.z - px * s + pz * c;
      if (free(x, z, 0.011) && pondClear(x, z, 0.011)) nodes.push([x, z]);
    }
  }
  if (shape.pond) {
    for (let k = 0; k < 12; k++) {
      const t = (k / 12) * Math.PI * 2;
      const c = Math.cos(shape.pond.yaw), s = Math.sin(shape.pond.yaw);
      const lx = Math.cos(t) * (shape.pond.rx * 1.12 + 0.016), lz = Math.sin(t) * (shape.pond.rz * 1.12 + 0.016);
      const x = shape.pond.x + lx * c + lz * s, z = shape.pond.z - lx * s + lz * c;
      if (free(x, z, 0.011) && pondClear(x, z, 0.012)) nodes.push([x, z]);
    }
  }
  nodes.push([Math.cos(dockA) * (eDock - 0.01), Math.sin(dockA) * (eDock - 0.01)]);
  // a way in to the spots near the coast: a step inward from each, two if the first is blocked
  for (const [x, z] of [...shoreSpots, ...sitSpots]) {
    const rho = Math.hypot(x, z) || 1;
    for (const back of [0.016, 0.026, 0.04]) {
      const nx = x - (x / rho) * back, nz = z - (z / rho) * back;
      if (free(nx, nz, 0.011) && pondClear(nx, nz, 0.011)) { nodes.push([nx, nz]); break; }
    }
  }
  for (const [x, z, yaw] of [...stationSlots, ...leisure.flatMap((g) => g.slots)]) {
    // behind the slot, or beside it, or in front (a building may stand behind a specialty slot)
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [bx, bz] of [[0, -0.014], [0, -0.02], [0, -0.026], [0.02, 0], [-0.02, 0], [0.02, 0.014], [-0.02, 0.014]]) {
      const nx = x + bx * c + bz * s, nz = z - bx * s + bz * c;
      if (free(nx, nz, 0.011)) { nodes.push([nx, nz]); if (bz < 0) break; }
    }
  }

  yield "l-nodes";
  // ---- what the ground paint shows (ground mask, build.js): the streets, the plaza, the yard, garden soil
  const ground = { dirt: [], stone: [], soil: [], hw: S.path };
  // (the modern styles pave from the camp on: a narrow asphalt strip, concrete, non-slip plates;
  // 江南 and the new-Chinese style from the first village on: stone slabs; the others at level 3)
  const modern = spec.look === "outpost" || spec.look === "cyberpunk" || spec.look === "research";
  const stoneLv = level >= 3 || modern || ((spec.biome === "jiangnan" || spec.look === "chinese") && level >= 2);
  const lowK = level <= 1 ? 0.62 : level === 2 ? 0.8 : 1;
  for (const st of kept) {
    const tier = roadTierOf(st);
    const tierScale = tier === "arterial" ? 1.06 : tier === "alley" ? 0.78 : 0.94;
    (stoneLv || st.kind === "rail" ? ground.stone : ground.dirt).push({ pts: st.pts, w: Math.max(S.path * 0.58, (st.w / 2) * lowK * tierScale), tier });
  }
  for (const p of spurs) (stoneLv ? ground.stone : ground.dirt).push({ pts: p, w: S.path * 0.72 * lowK });
  // (a modern island's workshop yard is paved too: no patch of sand on asphalt or tiles)
  // (a neon city on its concrete courts paves only its streets, plaza and district with asphalt: a
  // pad of it under a yard, stall, workshop or tower reads as a dark puddle with a glowing rim)
  const courts = spec.look === "cyberpunk" && spec.biome === "city";
  if (!courts) (modern ? ground.stone : ground.dirt).push({ blob: [yard.x, yard.z, yard.rad] });
  if (plan.kind === "square") (stoneLv ? ground.stone : ground.dirt).push({ blob: [0, 0, loopR + 0.008] });
  else if (plan.plaza.square) (stoneLv ? ground.stone : ground.dirt).push({ rect: [0, 0, 2 * plazaR + 0.012, 2 * plazaR + 0.012, yawOf(plan.axis.ux, plan.axis.uz)] });
  else (stoneLv ? ground.stone : ground.dirt).push({ blob: [0, 0, plazaR] });
  if (modern && plan.district) ground.stone.push(plan.district.box ? { rect: [plan.district.x, plan.district.z, plan.district.box.hv * 2, plan.district.box.hu * 2, yawOf(plan.axis.ux, plan.axis.uz)] } : { blob: [plan.district.x, plan.district.z, plan.district.r * 0.85] });
  const padsFrom = ground.stone.length;
  for (const p of props) {
    if (p.kind === "garden") ground.soil.push({ rect: [p.x, p.z, p.w + 0.004, p.d + 0.004, p.yaw] });
    if (p.kind === "campfire") ground.dirt.push({ blob: [p.x, p.z, 0.02] });
    if (p.kind === "well" || p.kind === "clockTower" || p.kind === "stall" || p.kind === "gearTower") ground.stone.push({ blob: [p.x, p.z, p.rad + 0.006] });
    if (p.kind === "flowerfield") ground.soil.push({ rect: [p.x, p.z, p.w + 0.004, p.d + 0.004, p.yaw] });
    if (p.kind === "bonfire" || p.kind === "snowman" || p.kind === "piece") ground.dirt.push({ blob: [p.x, p.z, p.rad + 0.004] });
    if (p.kind === "hotspring" || p.kind === "torii") ground.stone.push({ blob: [p.x, p.z, p.rad + 0.004] });
    if (p.kind === "pagoda" || p.kind === "pavilion" || p.kind === "archBridge") ground.stone.push({ blob: [p.x, p.z, p.rad + 0.004] });
    if (p.kind === "conveyor" || p.kind === "relayTower") ground.dirt.push({ blob: [p.x, p.z, p.rad + 0.003] });
    const xg = EXTRA_MODELS[p.kind]?.ground;
    if (xg === "stone" || xg === "dirt") ground[xg].push({ blob: [p.x, p.z, p.rad + 0.004] });
  }
  for (const st of stations) if (st.specialty) (modern ? ground.stone : ground.dirt).push({ blob: [st.x, st.z, 0.032] });
  // (the buildings stand on a paved plot in a town that paves)
  // (only the modern styles: a village building on its own paved rectangle looked pasted on)
  if (stoneLv && modern) {
    for (const f of fillers) ground.stone.push({ rect: [f.x, f.z, f.w + 0.006, f.d + 0.006, f.yaw] });
    for (const t of cityTowers) ground.stone.push({ rect: [t.x, t.z, t.w + 0.006, t.d + 0.006, t.yaw] });
  }
  if (courts) ground.stone.length = padsFrom;

  // ---- Enforce AI custom model triangle budget (120k weighted / 180k raw; drop farthest from center first).
  const aiInstances = [];
  for (const f of fillers) {
    if (f.isAi && f.triangles > 0) aiInstances.push({ kind: "filler", ref: f, id: f.id, modelId: f.id, x: f.x, z: f.z, triangles: f.triangles, isAi: true });
  }
  for (const e of extraLots) {
    if (e.isAi && e.triangles > 0) aiInstances.push({ kind: "extraLot", ref: e, id: e.id, modelId: e.asset ?? e.id, x: e.x, z: e.z, triangles: e.triangles, isAi: true });
  }
  for (const h of houses) {
    if (h.custom?.isAi && h.custom.triangles > 0) aiInstances.push({ kind: "house", ref: h, id: `house:${h.i}`, modelId: h.custom.id ?? "house", x: h.x, z: h.z, triangles: h.custom.triangles, isAi: true });
  }
  for (const p of props) {
    if (p.custom?.isAi && p.custom.triangles > 0) aiInstances.push({ kind: "prop", ref: p, id: `infra:${p.kind}`, modelId: p.custom.id ?? p.kind, x: p.x, z: p.z, triangles: p.custom.triangles, isAi: true });
  }
  for (const st of stations) {
    if (st.custom?.isAi && st.custom.triangles > 0) aiInstances.push({ kind: "station", ref: st, id: `work:${st.kind}`, modelId: st.custom.id ?? st.kind, x: st.x, z: st.z, triangles: st.custom.triangles, isAi: true });
  }
  for (const v of vignettes) {
    if (!v.custom) continue;
    for (const pt of v.parts ?? []) {
      if (pt.model?.isAi && pt.model.triangles > 0) {
        aiInstances.push({ kind: "vignettePart", ref: pt, id: `vig:${v.id}:${pt.modelId}`, modelId: pt.modelId, x: v.x, z: v.z, triangles: pt.model.triangles, isAi: true });
      }
    }
  }
  const aiBudgetDetail = pruneAiModelBudget(aiInstances, { limit: MAX_AI_MODEL_TRIANGLES, lod: "detail" });
  const aiBudgetOverview = pruneAiModelBudget(aiBudgetDetail.kept, { limit: MAX_AI_MODEL_TRIANGLES, lod: "overview" });
  for (const d of aiBudgetDetail.dropped) {
    if (d.kind === "filler") {
      const idx = fillers.indexOf(d.ref);
      if (idx >= 0) fillers.splice(idx, 1);
      if (d.ref.anchorRec) d.ref.anchorRec.pruned = true;
      for (let oi = obstacles.length - 1; oi >= 0; oi--) if (obstacles[oi].filler === d.ref) obstacles.splice(oi, 1);
    } else if (d.kind === "extraLot") {
      const idx = extraLots.indexOf(d.ref);
      if (idx >= 0) extraLots.splice(idx, 1);
      for (let oi = obstacles.length - 1; oi >= 0; oi--) if (obstacles[oi].extraLot === d.ref) obstacles.splice(oi, 1);
    } else if (d.kind === "house") {
      delete d.ref.custom;
    } else if (d.kind === "prop") {
      delete d.ref.custom;
    } else if (d.kind === "station") {
      delete d.ref.custom;
    } else if (d.kind === "vignettePart") {
      d.ref.pruned = true;
    }
  }
  const aiBudget = {
    limit: aiBudgetDetail.limit,
    originalTriangles: aiBudgetDetail.originalTriangles,
    totalTriangles: aiBudgetDetail.totalTriangles,
    keptCount: aiBudgetDetail.kept.length,
    droppedCount: aiBudgetDetail.dropped.length,
    dropped: aiBudgetDetail.dropped.map((d) => ({ kind: d.kind, id: d.id, x: d.x, z: d.z, triangles: d.triangles })),
    overview: {
      totalTriangles: aiBudgetOverview.totalTriangles,
      usePlaceholderBoxes: aiBudgetOverview.usePlaceholderBoxes,
    },
    warnings: aiBudgetDetail.warnings,
  };

  const effectiveGroundOverride = spec.groundOverride ?? terrainEffectiveGround ?? null;
  const L = {
    kind: isl.kind, r: rN, rN, R, S, spec, level, shape, edge, inside, grassR: shape.maxEdge, groundY, dockA, workA, loopR, plazaR, cheerR,
    houses, cityTowers, trees, drifts: [], snowman: null, dock, pole, obstacles, nodes, props, mounds, paths: [...paths, ...spurs], ground, yard,
    spots: { dock: dockSpots, workshop: workshopSpots, shore: shoreSpots, cheer: cheerSpots, sit: sitSpots },
    loop, stations, chatPairs: [], fountain: fountain && !centerAnchorActive, viewA, extras, offshore,
    // M4 (docs/M4-style-character.md): the plan, the style's own buildings, the streets in use, the
    // leisure lots (orrery #9 builds the style's games there), the coast in segments (#9: coast.js)
    plan, fillers, streets: kept, leisure, coast: plan.coast, coastKind: plan.coastKind, extraLots,
    vignettes, zones: plan.zones, anchorSlots: plan.anchorSlots, anchorsByAt: plan.anchorsByAt,
    anchors: placedAnchors, aiBudget, warnings: aiBudget.warnings,
    rails: kept.filter((k) => k.kind === "rail").map((k) => k.pts),
    customWater, zoneGroundPatches,
    ...(effectiveGroundOverride ? { effectiveGround: effectiveGroundOverride } : {}),
  };
  // a tree, a prop or a building that closes the only way to the dock, a door or a work place is taken
  // away again
  const start = loop[0];
  {
    const must = [...(dockSpots.length ? [dockSpots[dockSpots.length - 1]] : []), ...houses.map((h) => h.door)];
    const targets = [...must, ...stations.flatMap((st) => st.slots), ...L.leisure.flatMap((g) => g.slots)];
    let grid2 = walkGrid(L, start);
    for (const [ti, t] of targets.entries()) {
      if (ti % 4 === 3) yield "l-repair";
      // (a work place or leisure spot the grid reaches is left alone; the dock and the doors are asked of the route graph)
      if (ti >= must.length && grid2.reaches(t[0], t[1])) continue;
      const triedBuildings = new Set();
      for (let guard = 0; guard < 8 && findRoute(L, start, [t[0], t[1]], [], []) === null; guard++) {
        // (trees first, then any other prop: never a home, a station, the pole or the fountain;
        // for optional stations/leisure never delete a placed filler or cityTower so Lv1->Lv6 stays drift-free)
        let best = -1;
        const fixedK = new Set(["house", "station", "pole", "fountain", "crane", "leisure", "extra"]);
        if (ti >= must.length) { fixedK.add("filler"); fixedK.add("cityTower"); }
        // Remove trees first, then movable props/mounds/vignettes (wider detour radius 0.24 so an outer
        // tree blocking the way around a building is cleared before touching any building), and only
        // touch buildings as an absolute last resort.
        for (const pass of [0, 1, 2]) {
          let passBestD = pass < 2 ? 0.24 : 0.14;
          L.obstacles.forEach((o, i) => {
            if (fixedK.has(o.kind)) return;
            if (pass === 0 && o.kind !== "tree") return;
            if (pass === 1 && (o.kind === "filler" || o.kind === "cityTower")) return;
            if (o.filler && triedBuildings.has(o.filler)) return;
            if (o.cityTower && triedBuildings.has(o.cityTower)) return;
            const d = Math.hypot(o.x - t[0], o.z - t[1]) - o.rad;
            if (d < passBestD) { passBestD = d; best = i; }
          });
          if (best >= 0) break;
        }
        if (best < 0) break;
        const o = L.obstacles[best];
        if (o.filler) {
          // Only remove a placed building if removing it actually unblocks the route to `t`.
          const savedObs = L.obstacles;
          L.obstacles = L.obstacles.filter((q) => q.filler !== o.filler);
          L.vis = null;
          if (findRoute(L, start, [t[0], t[1]], [], []) === null) {
            L.obstacles = savedObs;
            L.vis = null;
            triedBuildings.add(o.filler);
            continue;
          }
          // (a building goes as a whole: its lot is left open)
          L.fillers = L.fillers.filter((f) => f !== o.filler);
          L.ground.stone = L.ground.stone.filter((g) => !(g.rect && Math.abs(g.rect[0] - o.filler.x) < 1e-9 && Math.abs(g.rect[1] - o.filler.z) < 1e-9));
          const lot = plan.lots[o.filler.lot];
          if (lot) lot.use = null;
        } else if (o.cityTower) {
          const savedObs = L.obstacles;
          L.obstacles = L.obstacles.filter((q) => q.cityTower !== o.cityTower);
          L.vis = null;
          if (findRoute(L, start, [t[0], t[1]], [], []) === null) {
            L.obstacles = savedObs;
            L.vis = null;
            triedBuildings.add(o.cityTower);
            continue;
          }
          L.cityTowers = L.cityTowers.filter((ct) => ct !== o.cityTower);
          L.ground.stone = L.ground.stone.filter((g) => !(g.rect && Math.abs(g.rect[0] - o.cityTower.x) < 1e-9 && Math.abs(g.rect[1] - o.cityTower.z) < 1e-9));
          const lot = plan.lots[o.cityTower.lot];
          if (lot) lot.use = null;
        } else if (o.vignette) {
          L.obstacles = L.obstacles.filter((q) => q.vignette !== o.vignette);
          L.vignettes = (L.vignettes ?? []).filter((v) => v !== o.vignette);
        } else {
          L.obstacles.splice(best, 1);
          const keep = (q) => !(Math.abs(q.x - o.x) < 1e-9 && Math.abs(q.z - o.z) < 1e-9);
          L.trees = L.trees.filter(keep); L.mounds = L.mounds.filter(keep); L.props = L.props.filter(keep);
        }
        L.vis = null;
        grid2 = walkGrid(L, start);
      }
    }
  }
  yield "l616";
  // a station whose slots cannot be walked to from the plaza is taken away again
  for (const st of [...stations]) {
    yield "l619";
    if (st.slots.every(([x, z]) => findRoute(L, start, [x, z], [], []) !== null)) continue;
    stations.splice(stations.indexOf(st), 1);
    L.obstacles = L.obstacles.filter((o) => !(o.kind === "station" && st.blocks.some((b) => b.x === o.x && b.z === o.z)));
    L.vis = null;
  }
  for (const kind of Object.keys(STATION_DEFS)) L.spots[kind] = stations.find((st) => st.kind === kind)?.slots ?? [];
  // (a game nobody can walk up to goes too)
  for (const g of [...L.leisure]) {
    if (g.slots.every(([x, z]) => findRoute(L, start, [x, z], [], []) !== null)) continue;
    L.leisure.splice(L.leisure.indexOf(g), 1);
    L.obstacles = L.obstacles.filter((o) => o.leisure !== g);
    L.vis = null;
  }
  yield "l627";
  // (a plan with no lot for its games — a small island, a mushroom wood — still gets one, two from
  // level 5: here at the end, on the free spot nearest the plaza, off the paths, kept only if every
  // place the plaza reached before is still reached)
  {
    const list = leisureList(spec, shape, B).filter((e) => e.needs !== "pond");
    const want = Math.max(0, leisureWant(spec, list) - removedLeisure);
    const standing = [...ordinary, ...stations.flatMap((st) => st.slots), ...L.spots.cheer];
    const painted = [...L.ground.stone, ...L.ground.dirt].filter((g) => g.pts);
    let checks = 0, was = null;
    // (candidate middles over the whole top, nearest the plaza first; each piece of the style in turn)
    const cands = [];
    if (L.leisure.length < want) {
      const step = 0.014, m = shape.maxEdge;
      for (let gx = -m; gx <= m; gx += step) for (let gz = -m; gz <= m; gz += step) {
        const rho = Math.hypot(gx, gz);
        if (rho > loopR + 2 * BODY_R + 0.012 && inside(gx, gz, 0.02)) cands.push([gx, gz, rho]);
      }
      cands.sort((p, q) => p[2] - q[2]);
    }
    let tries = 0;
    for (const [x, z] of cands) {
      if (L.leisure.length >= want || checks >= 6) break;
      if (++tries % 40 === 0) yield "l-leisure-free";
      if (L.leisure.some((g) => Math.hypot(g.x - x, g.z - z) < 0.12)) continue;
      const a = Math.atan2(z, x);
      for (let e = 0; e < list.length && L.leisure.length < want && checks < 6; e++) {
        const entry = list[(spec.seed + tries + e) % list.length];
        if (L.leisure.some(g => g.id === entry.id)) continue;
        const r = leisureReach(entry);
        if (!inside(x, z, r) || dockOff(x, z) < dockW / 2 + r + 0.004) continue;
        if (Math.hypot(x - yard.x, z - yard.z) < (yard.rad ?? 0) + r) continue;
        if (removedKeepouts.some((k) => Math.hypot(x - k.x, z - k.z) < k.rad + r)) continue;
        const item = leisurePiece(entry, x, z, yawOf(-Math.cos(a), -Math.sin(a)), -1);
        if (B?.remove?.has(plotKey("leisure", spec.look, entry.id, item.x, item.z, spec.seed))) continue;
        const others = [...standing, ...L.leisure.flatMap((g) => g.slots)];
        if (!item.slots.every(([sx, sz]) => !spotProblem(L, sx, sz) && pondClear(sx, sz, BODY_R + 0.004)
          && L.obstacles.every(o => Math.hypot(o.x - sx, o.z - sz) >= o.rad + BODY_R * .9)
          && others.every(q => Math.hypot(q[0] - sx, q[1] - sz) >= 2 * BODY_R))) continue;
        if (!item.blocks.every((b) => inside(b.x, b.z, b.rad) && L.obstacles.every((o) => Math.hypot(b.x - o.x, b.z - o.z) > o.rad + b.rad + 0.002)
          && others.every((q) => Math.hypot(q[0] - b.x, q[1] - b.z) > b.rad + BODY_R + 0.002)
          && painted.every((g) => polyDist(b.x, b.z, g.pts) > (g.w ?? 0) + b.rad))) continue;
        // (nothing it stands by may be shut off: the dock, the doors, the work places, the M1 places)
        checks++;
        // (the route graph for what nothing checks again later — the dock, the doors, the work places,
        // the other games —, the walk grid for the M1 places, which are checked again below anyway)
        const must = [...(dockSpots.length ? [dockSpots[dockSpots.length - 1]] : []), ...houses.map((h) => h.door), ...stations.flatMap((st) => st.slots), ...L.leisure.flatMap((g) => g.slots)];
        const m1 = [...ordinary, ...L.spots.cheer];
        const routes = () => {
          const grid = walkGrid(L, start);
          return [...must.map((q) => findRoute(L, start, [q[0], q[1]], [], []) !== null), ...m1.map((q) => grid.reaches(q[0], q[1]))];
        };
        was ??= routes(); // (a piece turned down changes nothing)
        yield "l-leisure-check";
        const old = { obstacles: L.obstacles, nodes: L.nodes, vis: L.vis };
        const added = item.blocks.map((b) => ({ kind: "leisure", leisure: item, x: b.x, z: b.z, rad: b.rad }));
        // (a ring of new route nodes round it lets the routes go by)
        const ring = [];
        for (let i = 0; i < 8; i++) {
          const nx = item.x + Math.cos((i * Math.PI) / 4) * (r + 0.01), nz = item.z + Math.sin((i * Math.PI) / 4) * (r + 0.01);
          if (inside(nx, nz, 0.006) && pondClear(nx, nz, 0.011) && [...L.obstacles, ...added].every((o) => Math.hypot(nx - o.x, nz - o.z) > o.rad + 0.011)) ring.push([nx, nz]);
        }
        addObstacles(L, added, ring);
        const now = routes();
        if (was.every((w, i) => !w || now[i]) && item.slots.every(([sx, sz]) => findRoute(L, start, [sx, sz], [], []) !== null)) {
          L.leisure.push(item);
          for (const l of plan.lots) if (!l.use && l.BY && boxPointDist(l.BY, x, z) < r) l.use = "blocked";
          was = null;
        } else {
          L.obstacles = old.obstacles;
          L.nodes = old.nodes;
          L.vis = old.vis;
        }
      }
    }
  }
  // M1's places that cannot be walked to from the plaza or were covered by a higher-level building go
  for (const k of ["shore", "sit", "workshop"]) { L.spots[k] = L.spots[k].filter(([x, z]) => !spotProblem(L, x, z) && findRoute(L, start, [x, z], [], []) !== null); yield "l-reach"; }
  addLeisureSpots(L, [...ordinary, ...stations.flatMap((st) => st.slots)]);
  yield "l-leisure";
  // (big homes squeezed in by the plaza can box in a cheering spot or a seat under a tree: those go too)
  const reach = (q) => findRoute(L, start, [q[0], q[1]], [], []) !== null;
  const byHouse = (q) => L.obstacles.some((o) => o.kind === "house" && Math.hypot(o.x - q[0], o.z - q[1]) < o.rad + BODY_R);
  const bad = (q) => spotProblem(L, q[0], q[1]) || byHouse(q) || !reach(q);
  for (const k of ["cheer", "tree"]) { if (L.spots[k].some(bad)) L.spots[k] = L.spots[k].filter((q) => !bad(q)); yield "l-end"; }
  L.chatPairs = L.chatPairs.filter(([a2, b2]) => reach(a2) && reach(b2));
  return L;
}

/** Circles that cover a box (two along its longer side): for routing and clearance. */
function boxCircles(B) {
  const alongU = B.hu >= B.hv;
  const h = alongU ? B.hu : B.hv, o = alongU ? B.hv : B.hu;
  const ax = alongU ? B.ux : B.vx, az = alongU ? B.uz : B.vz;
  const rad = Math.hypot(h / 2, o) + 0.0005;
  return [-1, 1].map((s) => ({ x: B.cx + ax * s * h / 2, z: B.cz + az * s * h / 2, rad }));
}
/** A building's footprint { x, z, yaw, w, d } as circles. */
function rectCircles(f) {
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  return boxCircles({ cx: f.x, cz: f.z, ux: fx, uz: fz, vx: -fz, vz: fx, hu: f.d / 2, hv: f.w / 2 });
}

/**
 * The style's leisure pieces for this island (leisure.js), or those a blueprint names (any style's), less
 * those it leaves out; one that needs a pond (桥上看鱼 by the water) only where there is one.
 */
function leisureList(spec, shape, B = null) {
  if (B?.growth === "homes" || spec.leisureStyle === "none") return [];
  const lookKey = spec.leisureStyle && spec.leisureStyle !== "auto" ? spec.leisureStyle : spec.look;
  let list = B?.growth === "preset" ? B.presetLeisure : (B?.leisureOnly ?? LEISURE[lookKey] ?? []);
  if (B?.leisureExclude) list = list.filter((e) => !B.leisureExclude.has(e.id));
  return list.filter((e) => e.needs !== "pond" || shape?.pond);
}

/** Try seeded points on the exact pond contour, leaving the narrow-axis crossing to its bridge. */
function* pondsidePieces(entry, shape, seed) {
  const pond = shape.pond, rim = pondContour(pond, 48);
  const c = Math.cos(pond.yaw), s = Math.sin(pond.yaw);
  // Prefer rim points on the town/inland side (closer to the plaza) so a pond near the coast still
  // places its viewing platform with plenty of walkable room behind it.
  const order = rim.map((pt, i) => ({ pt, i, r0: Math.hypot(pt[0], pt[1]) }))
    .sort((a, b) => a.r0 - b.r0 || ((a.i + seed) % rim.length) - ((b.i + seed) % rim.length));
  for (const { pt: [x, z] } of order) {
    const dx = x - pond.x, dz = z - pond.z, dist = Math.hypot(dx, dz);
    if (Math.abs(dx * c - dz * s) < .024) continue;
    const ux = dx / dist, uz = dz / dist;
    // leisurePiece faces the worker away from frontYaw; the resulting slot looks at the water.
    for (const inset of [.016, .018, .021]) {
      const item = leisurePiece(entry, x + ux * inset, z + uz * inset, yawOf(ux, uz), -1);
      const cs = Math.cos(item.yaw), sn = Math.sin(item.yaw);
      // The water mesh ends 2.8 mm inside the lip. Keep the whole shoal inside that contour.
      if ((entry.waterSpots ?? []).every(([lx, lz, r]) => shape.inPond(
        item.x + (lx * cs + lz * sn) * .001, item.z + (lz * cs - lx * sn) * .001, -.0028 - r * .001))) yield item;
    }
  }
}
/** How many leisure places an island gets: one, two from level 5. */
const leisureWant = (spec, list) => (list.length ? (spec.level >= 5 ? 2 : 1) : 0);
/**
 * More obstacles on a finished layout: the route nodes in them go, `ring` comes in, and the route
 * cache (L.vis) is kept for every pair of nodes the new obstacles do not come between.
 */
function addObstacles(L, added, ring) {
  const c = BODY_R * 0.9;
  const n0 = L.nodes.length, old = L.vis && L.vis.length === n0 * n0 ? L.vis : null;
  const idx = new Int32Array(n0).fill(-1);
  const nodes = [];
  L.nodes.forEach((nd, i) => { if (added.every((o) => Math.hypot(nd[0] - o.x, nd[1] - o.z) > o.rad + 0.011)) { idx[i] = nodes.length; nodes.push(nd); } });
  for (const nd of ring) nodes.push(nd);
  const n1 = nodes.length, vis = new Uint8Array(n1 * n1);
  if (old) {
    for (let i = 0; i < n0; i++) {
      const a = idx[i];
      if (a < 0) continue;
      for (let j = i + 1; j < n0; j++) {
        const b = idx[j];
        if (b < 0) continue;
        let v = old[i * n0 + j];
        if (v === 1 && !segClear(nodes[a][0], nodes[a][1], nodes[b][0], nodes[b][1], added, c)) v = 2;
        vis[a * n1 + b] = vis[b * n1 + a] = v;
      }
    }
  }
  L.obstacles = [...L.obstacles, ...added];
  L.nodes = nodes;
  L.vis = vis;
}
/** A leisure piece's reach from its middle (people included), in island units. */
function leisureReach(entry) {
  let m = 0;
  for (const [sx, sz] of entry.slots) m = Math.max(m, Math.hypot(sx, sz) + 9);
  for (const [bx, bz, br] of entry.blocks) m = Math.max(m, Math.hypot(bx, bz) + br);
  return m * 0.001;
}
/** A leisure piece (leisure.js, mm) with its middle at (cx, cz): the furniture behind, the people in front (frontYaw). */
function leisurePiece(entry, cx, cz, frontYaw, lot) {
  // (the piece's own depth, people included, centred on the spot)
  let z0 = Infinity, z1 = -Infinity;
  for (const [, sz] of entry.slots) { z0 = Math.min(z0, sz - 9); z1 = Math.max(z1, sz + 9); }
  for (const [, bz, br] of entry.blocks) { z0 = Math.min(z0, bz - br); z1 = Math.max(z1, bz + br); }
  const yaw = frontYaw + Math.PI, c = Math.cos(yaw), s = Math.sin(yaw);
  const zc = ((z0 + z1) / 2) * 0.001;
  const ox = cx - Math.sin(yaw) * zc, oz = cz - Math.cos(yaw) * zc;
  const at = (lx, lz) => [ox + (lx * c + lz * s) * 0.001, oz + (-lx * s + lz * c) * 0.001];
  const slots = entry.slots.map(([sx, sz, sy]) => [...at(sx, sz), sy + yaw]);
  const blocks = entry.blocks.map(([bx, bz, br]) => { const [x, z] = at(bx, bz); return { x, z, rad: br * 0.001 }; });
  return { id: entry.id, activity: entry.activity, pair: !!entry.pair, pose: entry.pose, prop: entry.prop ?? null, x: ox, z: oz, yaw, lot, slots, blocks, entry };
}

/** Flood fill a 3 mm grid of the walkable top (dock included) with obstacles grown by a body. */
/**
 * Where a person can walk from `start`: a flood fill over a 3 mm grid of the walkable top (the dock
 * included), every obstacle grown by a body. Cheap; used to find what may be boxed in.
 */
function walkGrid(L, start) {
  const cell = 0.003, half = (L.shape?.reach ?? L.r) + 0.06, G = Math.ceil((2 * half) / cell);
  const ci = (v) => Math.floor((v + half) / cell);
  // (the land and the dock never change for a layout: worked out once, kept out of sight on L)
  let land = L.walkLand?.length === G * G ? L.walkLand : null;
  if (!land) {
    land = new Uint8Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell;
      if (L.inside(x, z, 0.002) || onDock(L, x, z)) land[j * G + i] = 1;
    }
    Object.defineProperty(L, "walkLand", { value: land, writable: true, configurable: true, enumerable: false });
  }
  const ok = land.slice();
  const c = BODY_R * 0.9;
  for (const o of L.obstacles) {
    const r = o.rad + c;
    for (let i = Math.max(0, ci(o.x - r)); i <= Math.min(G - 1, ci(o.x + r)); i++) for (let j = Math.max(0, ci(o.z - r)); j <= Math.min(G - 1, ci(o.z + r)); j++) {
      const x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell;
      if (Math.hypot(x - o.x, z - o.z) < r) ok[j * G + i] = 0;
    }
  }
  const seen = new Uint8Array(G * G);
  const q = new Int32Array(G * G);
  let h = 0, t = 0;
  const s0 = ci(start[1]) * G + ci(start[0]);
  if (s0 >= 0 && s0 < G * G) { seen[s0] = 1; q[t++] = s0; }
  while (h < t) {
    const k = q[h++], i = k % G, j = (k - i) / G;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= G || jj >= G) continue;
      const kk = jj * G + ii;
      if (seen[kk] || !ok[kk]) continue;
      seen[kk] = 1;
      q[t++] = kk;
    }
  }
  return {
    /** a target counts as reached when a reached cell lies within a step of it (it may stand by a wall) */
    reaches(x, z) {
      const i0 = ci(x), j0 = ci(z);
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const i = i0 + di, j = j0 + dj;
        if (i >= 0 && j >= 0 && i < G && j < G && seen[j * G + i]) return true;
      }
      return false;
    },
  };
}

/**
 * Spots for idle people (M3a): under the trees (back to the trunk, facing the plaza) and pairs of
 * spots for two people chatting, facing each other. Clear of every other spot and off the loop.
 */
function addLeisureSpots(L, taken) {
  const ok = (x, z, others) => !spotProblem(L, x, z) && L.inside(x, z, 0.008)
    && Math.abs(Math.hypot(x, z) - L.loopR) > 0.012
    && !taken.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)
    && !others.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004);
  const tree = [];
  for (const t of L.trees) {
    const a0 = Math.atan2(-t.z, -t.x); // toward the island centre
    for (const da of [0, 0.45, -0.45, 0.9, -0.9]) {
      const d = TREE_R + BODY_R * 0.6 + 0.0012;
      const x = t.x + Math.cos(a0 + da) * d, z = t.z + Math.sin(a0 + da) * d;
      if (!ok(x, z, tree)) continue;
      tree.push([x, z, yawOf(x - t.x, z - t.z)]);
      break;
    }
  }
  L.spots.tree = tree;
  const pairs = [];
  const used = [...tree];
  const ringR = L.houses.length ? Math.hypot(L.houses[0].x, L.houses[0].z) : L.loopR + 0.08;
  const rings = [L.loopR + 0.026, ringR + 0.06, L.loopR + 0.05, ringR - 0.004];
  for (const rho of rings) {
    for (let k = 0; k < 32 && pairs.length < 3; k++) {
      const a = L.dockA + 0.5 + (k / 32) * Math.PI * 2;
      const cx = Math.cos(a) * rho, cz = Math.sin(a) * rho;
      if (pairs.some(([p]) => Math.hypot(p[0] - cx, p[1] - cz) < 0.06)) continue;
      const tx = -Math.sin(a) * 0.0115, tz = Math.cos(a) * 0.0115;
      const A = [cx + tx, cz + tz], B = [cx - tx, cz - tz];
      if (!ok(A[0], A[1], used) || !ok(B[0], B[1], used)) continue;
      if (L.obstacles.some((o) => Math.hypot(o.x - cx, o.z - cz) < o.rad + 0.004)) continue;
      pairs.push([[A[0], A[1], yawOf(B[0] - A[0], B[1] - A[1])], [B[0], B[1], yawOf(A[0] - B[0], A[1] - B[1])]]);
      used.push(A, B);
    }
  }
  L.chatPairs = pairs;
}

function layoutRaft(isl, S) {
  const spots = [];
  for (let k = 0; k < 8; k++) {
    const x = ((k % 4) - 1.5) * 0.022 - 0.008, z = (Math.floor(k / 4) - 0.5) * 0.026;
    spots.push([x, z, yawOf(0, 1)]);
  }
  const r = 0.085;
  return {
    kind: "raft", r, rN: r, S, grassR: r, groundY: 0.015, dockA: 0, workA: Math.PI, houses: [], trees: [], drifts: [], snowman: null, dock: null, pole: null,
    obstacles: [{ kind: "mast", x: 0.04, z: 0, rad: 0.005 }], nodes: [], loopR: 0, stations: [], chatPairs: [], props: [], mounds: [], paths: [],
    spots: { dock: spots, workshop: spots, shore: spots, cheer: spots, sit: spots, tree: [], ...Object.fromEntries(Object.keys(STATION_DEFS).map((k) => [k, []])) },
    loop: null, raftSpots: spots, inside: (x, z) => Math.abs(x) < 0.065 && Math.abs(z) < 0.045, edge: () => r, flagAt: [0.045, 0.015 + 0.11, 0],
    shape: { islets: [], reach: 0.1, maxEdge: r, pond: null }, level: 1,
  };
}

// ---------- routing ----------

function segClear(ax, az, bx, bz, obstacles, clear) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz || 1e-9;
  // (the segment's box: an obstacle wholly off it is passed over at once)
  const x0 = Math.min(ax, bx) - clear, x1 = Math.max(ax, bx) + clear, z0 = Math.min(az, bz) - clear, z1 = Math.max(az, bz) + clear;
  for (const o of obstacles) {
    if (o.x + o.rad < x0 || o.x - o.rad > x1 || o.z + o.rad < z0 || o.z - o.rad > z1) continue;
    const r2 = (o.rad + clear) ** 2;
    let t = ((o.x - ax) * dx + (o.z - az) * dz) / len2;
    // starting (or ending) inside the clearance, e.g. at a door: fine as long as the way heads away
    if (t <= 0 && (ax - o.x) ** 2 + (az - o.z) ** 2 < r2) continue;
    if (t >= 1 && (bx - o.x) ** 2 + (bz - o.z) ** 2 < r2) continue;
    t = clamp(t, 0, 1);
    const cx = ax + dx * t - o.x, cz = az + dz * t - o.z;
    if (cx * cx + cz * cz < r2) return false;
  }
  return true;
}

/** A straight walk stays on the ground (not over the pond or off the coast). */
function segGround(L, ax, az, bx, bz) {
  if (!L.inside || L.kind === "raft") return true;
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.006));
  for (let i = 1; i < n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
    if (!L.inside(x, z, 0.002) && !onDock(L, x, z)) return false;
    // (the pond with the margin half a sample step more: a way that only grazes its rim between two
    // samples is through the water all the same)
    if (L.shape?.inPond?.(x, z, 0.005)) return false;
  }
  return true;
}

/**
 * Waypoints from `from` to `to` (the end included, the start not) that keep clear of houses, trees and
 * the flag pole: the shortest way through the island's route nodes. `extra` (optional) adds
 * { obstacles: [{ x, z, rad }], nodes: [[x, z]] }: people standing about, and more places to pass
 * through; if there is no way round them, the way round the fixed obstacles is used.
 */
export function routeOn(layout, from, to, extra) {
  const more = extra?.obstacles ?? [];
  if (more.length || extra?.nodes?.length) {
    const r = findRoute(layout, from, to, more, extra.nodes ?? []);
    if (r) return r;
  }
  return findRoute(layout, from, to, [], []) ?? [[to[0], to[1]]];
}

function findRoute(layout, from, to, more, extraNodes) {
  const c = BODY_R * 0.9;
  const fixed = layout.obstacles;
  const segOk = (a, b) => segClear(a[0], a[1], b[0], b[1], fixed, c) && segGround(layout, a[0], a[1], b[0], b[1]);
  const clear = (a, b) => segOk(a, b) && (!more.length || segClear(a[0], a[1], b[0], b[1], more, c));
  if (clear(from, to)) return [[to[0], to[1]]];
  if (!layout.nodes.length) return null;
  // A* over a visibility graph: start, the route nodes, the extra nodes, the end. Edges are checked
  // when first needed; between two fixed route nodes the fixed obstacles' verdict is cached.
  const nodes = layout.nodes;
  const pts = [from, ...nodes, ...extraNodes, to];
  const n = pts.length, goal = n - 1, n0 = nodes.length;
  const vis = layout.vis ?? (layout.vis = new Uint8Array(n0 * n0));
  // (the start's verdicts to the route nodes, kept while the start, the nodes and the fixed obstacles
  // stay the same: the layout asks again and again from the stroll loop's first point)
  let fv = layout.fromVis;
  if (!fv || fv.vis !== vis || fv.x !== from[0] || fv.z !== from[1]) {
    fv = { vis, x: from[0], z: from[1], arr: new Uint8Array(n0) };
    Object.defineProperty(layout, "fromVis", { value: fv, writable: true, configurable: true, enumerable: false });
  }
  const edge = (i, j) => {
    const a = pts[i], b = pts[j];
    if (i >= 1 && i <= n0 && j >= 1 && j <= n0) {
      const k = (i - 1) * n0 + (j - 1);
      if (!vis[k]) vis[k] = vis[(j - 1) * n0 + (i - 1)] = segOk(a, b) ? 1 : 2;
      return vis[k] === 1 && (!more.length || segClear(a[0], a[1], b[0], b[1], more, c));
    }
    if (i === 0 && j >= 1 && j <= n0) {
      if (!fv.arr[j - 1]) fv.arr[j - 1] = segOk(a, b) ? 1 : 2;
      return fv.arr[j - 1] === 1 && (!more.length || segClear(a[0], a[1], b[0], b[1], more, c));
    }
    return clear(a, b);
  };
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const hv = new Float64Array(n);
  for (let i = 0; i < n; i++) hv[i] = Math.hypot(pts[i][0] - to[0], pts[i][1] - to[1]);
  // (the open set: a binary heap of [f, i], stale entries skipped; ties go to the lower index, as the
  // plain scan did)
  const heap = [];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (e) => { heap.push(e); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (!less(heap[k], heap[p])) break; [heap[k], heap[p]] = [heap[p], heap[k]]; k = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && less(heap[l], heap[m])) m = l; if (r < heap.length && less(heap[r], heap[m])) m = r; if (m === k) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; }
    }
    return top;
  };
  g[0] = 0;
  push([hv[0], 0]);
  for (;;) {
    let cur = -1;
    while (heap.length) { const [f, i] = pop(); if (!done[i] && f === g[i] + hv[i]) { cur = i; break; } }
    if (cur < 0) return null;
    if (cur === goal) break;
    done[cur] = 1;
    const [cx, cz] = pts[cur];
    for (let j = 1; j < n; j++) {
      if (done[j]) continue;
      const d = g[cur] + Math.hypot(cx - pts[j][0], cz - pts[j][1]);
      if (d < g[j] && edge(cur, j)) { g[j] = d; prev[j] = cur; push([d + hv[j], j]); }
    }
  }
  const chain = [];
  for (let i = goal; i > 0; i = prev[i]) chain.push(i);
  return chain.reverse().map((i) => [pts[i][0], pts[i][1]]);
}

function onDock(layout, x, z) {
  if (!layout.dock) return false;
  const ca = Math.cos(layout.dock.a), sa = Math.sin(layout.dock.a);
  const along = x * ca + z * sa, across = -x * sa + z * ca;
  return along > layout.dock.from - 0.01 && along < layout.dock.to && Math.abs(across) < layout.dock.width / 2;
}

/** Why a standing point is not a good place for a person, or null. */
export function spotProblem(layout, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return "NaN";
  if (layout.kind === "raft") return Math.abs(x) < 0.065 && Math.abs(z) < 0.045 ? null : "off the raft";
  const dock = onDock(layout, x, z);
  if (!dock && !layout.inside(x, z, 0.002)) {
    if (layout.shape?.inPond?.(x, z, 0.002)) return "in the pond";
    return `in the water (${(Math.hypot(x, z) / layout.edge(Math.atan2(z, x))).toFixed(2)} of the edge)`;
  }
  for (const o of layout.obstacles) {
    if (o.gateTower || o.craneLeg || o.bridgeSide) {
      if (Math.hypot(x - o.x, z - o.z) < o.rad + BODY_R * 0.6) return `inside ${o.filler?.id ?? o.kind}`;
    } else if (o.kind === "house" || o.filler || o.cityTower || o.box) {
      const h = o.house ?? o.filler ?? o.cityTower ?? o.box;
      // into the house's frame (yaw 0 faces +Z)
      const dx = x - h.x, dz = z - h.z;
      const c = Math.cos(-h.yaw), s = Math.sin(-h.yaw);
      const lx = dx * c + dz * s, lz = -dx * s + dz * c;
      if (Math.abs(lx) < h.w / 2 + BODY_R * 0.5 && Math.abs(lz) < h.d / 2 + BODY_R * 0.5) return o.kind === "house" ? `inside house ${h.i}` : `inside ${h.id ?? h.name ?? "a building"}`;
    } else if (Math.hypot(x - o.x, z - o.z) < o.rad + BODY_R * 0.6) return `inside ${o.kind}`;
  }
  return null;
}

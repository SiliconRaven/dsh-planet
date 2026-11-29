/** Shared AI recipe constants and AI model triangle budget helper for the Host half.
 * Keep in sync with src/shared/recipe.js (checked by test/blueprint-recipe.test.js). */

export const BP_PLAN_KINDS = Object.freeze(["grid", "axis", "square", "harbor", "organic", "ringGrid"]);
export const BP_ZONES = Object.freeze(["core", "commercial", "residential", "waterfront", "green"]);
export const BP_ANCHOR_ATS = Object.freeze([
  "plaza.center", "plaza.ring", "core", "commercial", "residential",
  "waterfront", "coast.tip", "dock.side", "road.main",
]);
export const BP_FACES = Object.freeze(["plaza", "sea", "road"]);
export const BP_SKYLINE_CURVES = Object.freeze(["center", "flat", "edge", "wave"]);
export const BP_BUILTIN_VIGNETTES = Object.freeze([
  "night_market", "transit_shelter", "neon_plaza", "cafe_terrace",
  "book_corner", "harbor_crane", "tea_pavilion", "canal_pier", "lantern_courtyard",
  "wafu_tea_bench", "wafu_lantern_shrine", "wafu_canal_dock",
]);
export const BP_INFRA = Object.freeze([
  "windmill", "clockTower", "tallTower", "lighthouse", "crane", "fountain",
  "well", "garden", "lamp", "pen", "campfire", "stall",
]);
export const BP_WORKS = Object.freeze(["yard", "engine", "library", "observatory", "radioHut", "guild"]);
export const STYLE_GROUNDS = Object.freeze([
  "auto", "grass", "asphalt", "concrete", "cobble", "flagstone", "brick", "dirt", "gravel", "cinder",
]);
export const ROAD_MARKINGS = Object.freeze(["auto", "none", "dashed", "neon", "cobble", "brick"]);
export const LAMP_STYLES = Object.freeze([
  "auto", "none", "modern", "cyberpunk", "chinese", "medieval", "nordic",
  "steampunk", "mediterranean", "cottage", "wafu", "outpost", "research", "mushroom",
]);
export const QUALITY_PROFILES = Object.freeze(["default", "denseCity"]);

/** Whether a blueprint contains any v2 recipe / advanced layout / decoupled style fields. */
export function hasRecipeFields(bp) {
  if (!bp || typeof bp !== "object") return false;
  if (bp.plan?.kind === "ringGrid") return true;
  if (bp.plan?.zones && Object.keys(bp.plan.zones).length) return true;
  if (bp.plan?.skyline && Object.keys(bp.plan.skyline).length) return true;
  if (bp.plan?.green !== undefined) return true;
  if (Array.isArray(bp.anchors) && bp.anchors.length) return true;
  if (bp.stages && Object.keys(bp.stages).length) return true;
  if (Array.isArray(bp.vignettes) && bp.vignettes.length) return true;
  if (bp.replace?.infra && Object.keys(bp.replace.infra).length) return true;
  if (bp.replace?.works && Object.keys(bp.replace.works).length) return true;
  if (bp.template && typeof bp.template === "object") return true;
  if (bp.lots && typeof bp.lots === "object" && Object.keys(bp.lots).length) return true;
  if (bp.terrain && typeof bp.terrain === "object" && Object.keys(bp.terrain).length) return true;
  if (bp.qualityProfile) return true;
  if (bp.style && (bp.style.ground || bp.style.roadMarkings || bp.style.lampStyle || bp.style.leisureStyle)) return true;
  return false;
}

/** Maximum weighted combined triangles for all AI-placed custom model instances on one island. */
export const MAX_AI_MODEL_TRIANGLES = 120_000;
/** Hard raw triangle ceiling for AI custom model instances even with repeat-instance weighting. */
export const MAX_AI_RAW_TRIANGLES = 180_000;
/** Vignette part offset limit in model millimetres ([-30, 30] mm → 60×60 mm footprint). */
export const VIGNETTE_OFFSET_MM = 30;
/** Approximate triangle cost of a placeholder bounding box used in far/overview LOD. */
export const LOD_PLACEHOLDER_TRIANGLES = 12;

/**
 * Pure triangle-budget pruner for AI custom model instances on one island.
 * - Non-AI instances (`isAi === false`) are always kept without counting against the AI budget.
 * - In non-detail LOD (`lod !== "detail"`, e.g. `"overview"` or `"coarse"`), every AI instance is
 *   marked `usePlaceholderBox: true` so the renderer draws a lightweight 12-triangle box instead of
 *   the full mesh.
 * - In detail LOD, repeated copies sharing the same `modelId` (or `asset`) count 100% for the 1st
 *   copy and 50% for 2nd+ copies toward `limit` (120,000), while enforcing a hard `rawLimit`
 *   (180,000) safety ceiling on total raw triangles. Excess instances are dropped farthest-first.
 */
export function pruneAiModelBudget(instances, {
  limit = MAX_AI_MODEL_TRIANGLES,
  rawLimit = MAX_AI_RAW_TRIANGLES,
  lod = "detail",
} = {}) {
  const list = Array.isArray(instances) ? instances : [];
  const cap = Number.isFinite(limit) && limit >= 0 ? limit : MAX_AI_MODEL_TRIANGLES;
  const rawCap = Math.max(cap, Number.isFinite(rawLimit) && rawLimit >= 0 ? rawLimit : MAX_AI_RAW_TRIANGLES);
  const farLod = lod !== "detail";
  const trisOf = (item) => (Number.isFinite(item?.triangles) && item.triangles > 0 ? Math.round(item.triangles) : 0);
  const distOf = (item) => {
    const x = Number.isFinite(item?.x) ? item.x : 0;
    const z = Number.isFinite(item?.z) ? item.z : 0;
    return Math.hypot(x, z);
  };
  const modelKeyOf = (item) => (typeof item?.modelId === "string" && item.modelId)
    ? item.modelId
    : (typeof item?.asset === "string" && item.asset ? item.asset : null);

  if (farLod) {
    let originalTriangles = 0;
    let totalTriangles = 0;
    const kept = list.map((item) => {
      if (item?.isAi === false) return item;
      originalTriangles += trisOf(item);
      totalTriangles += LOD_PLACEHOLDER_TRIANGLES;
      return { ...item, usePlaceholderBox: true };
    });
    return {
      kept,
      dropped: [],
      totalTriangles,
      rawTriangles: totalTriangles,
      originalTriangles,
      limit: cap,
      rawLimit: rawCap,
      usePlaceholderBoxes: true,
      warnings: [],
    };
  }

  const aiEntries = [];
  const modelCounts = new Map();
  let originalTriangles = 0;
  let weightedTotal = 0;
  for (let index = 0; index < list.length; index++) {
    const item = list[index];
    if (item?.isAi === false) continue;
    const triangles = trisOf(item);
    const modelKey = modelKeyOf(item);
    originalTriangles += triangles;
    if (modelKey) {
      const prev = modelCounts.get(modelKey) ?? 0;
      weightedTotal += prev === 0 ? triangles : Math.round(triangles * 0.5);
      modelCounts.set(modelKey, prev + 1);
    } else {
      weightedTotal += triangles;
    }
    aiEntries.push({ index, item, triangles, modelKey, dist: distOf(item) });
  }

  let rawTotal = originalTriangles;
  if (weightedTotal <= cap && rawTotal <= rawCap) {
    return {
      kept: list.slice(),
      dropped: [],
      totalTriangles: weightedTotal,
      rawTriangles: rawTotal,
      originalTriangles,
      limit: cap,
      rawLimit: rawCap,
      usePlaceholderBoxes: false,
      warnings: [],
    };
  }

  // Drop farthest from island center first; break ties by heavier mesh, then later index.
  const order = [...aiEntries].sort((a, b) => b.dist - a.dist || b.triangles - a.triangles || b.index - a.index);
  const droppedIndices = new Set();
  for (const entry of order) {
    if (weightedTotal <= cap && rawTotal <= rawCap) break;
    if (entry.triangles <= 0) continue;
    droppedIndices.add(entry.index);
    rawTotal -= entry.triangles;
    if (entry.modelKey) {
      const count = modelCounts.get(entry.modelKey) ?? 1;
      weightedTotal -= count > 1 ? Math.round(entry.triangles * 0.5) : entry.triangles;
      modelCounts.set(entry.modelKey, count - 1);
    } else {
      weightedTotal -= entry.triangles;
    }
  }

  const kept = [];
  const dropped = [];
  for (let index = 0; index < list.length; index++) {
    if (droppedIndices.has(index)) dropped.push(list[index]);
    else kept.push(list[index]);
  }
  const warnings = dropped.length
    ? [`岛上 AI 模型三角形超出预算（加权上限 ${cap} / 原始上限 ${rawCap}，原原始合计 ${originalTriangles}），已按离中心由远及近略过 ${dropped.length} 个实例（剩余加权 ${weightedTotal} / 原始 ${rawTotal} 三角形）。`]
    : [];
  return {
    kept,
    dropped,
    totalTriangles: weightedTotal,
    rawTriangles: rawTotal,
    originalTriangles,
    limit: cap,
    rawLimit: rawCap,
    usePlaceholderBoxes: false,
    warnings,
  };
}

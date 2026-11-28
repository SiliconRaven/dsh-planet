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

/** Maximum combined triangles for all AI-placed custom model instances on one island. */
export const MAX_AI_MODEL_TRIANGLES = 60_000;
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
 * - In detail LOD, if the sum of AI instance triangles exceeds `limit`, instances are dropped from
 *   farthest from the island center (0, 0) to nearest until the remaining total is within `limit`.
 */
export function pruneAiModelBudget(instances, { limit = MAX_AI_MODEL_TRIANGLES, lod = "detail" } = {}) {
  const list = Array.isArray(instances) ? instances : [];
  const cap = Number.isFinite(limit) && limit >= 0 ? limit : MAX_AI_MODEL_TRIANGLES;
  const farLod = lod !== "detail";
  const trisOf = (item) => (Number.isFinite(item?.triangles) && item.triangles > 0 ? Math.round(item.triangles) : 0);
  const distOf = (item) => {
    const x = Number.isFinite(item?.x) ? item.x : 0;
    const z = Number.isFinite(item?.z) ? item.z : 0;
    return Math.hypot(x, z);
  };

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
      originalTriangles,
      limit: cap,
      usePlaceholderBoxes: true,
      warnings: [],
    };
  }

  const aiEntries = [];
  let originalTriangles = 0;
  for (let index = 0; index < list.length; index++) {
    const item = list[index];
    if (item?.isAi === false) continue;
    const triangles = trisOf(item);
    originalTriangles += triangles;
    aiEntries.push({ index, item, triangles, dist: distOf(item) });
  }

  if (originalTriangles <= cap) {
    return {
      kept: list.slice(),
      dropped: [],
      totalTriangles: originalTriangles,
      originalTriangles,
      limit: cap,
      usePlaceholderBoxes: false,
      warnings: [],
    };
  }

  // Drop farthest from island center first; break ties by heavier mesh, then later index.
  const order = [...aiEntries].sort((a, b) => b.dist - a.dist || b.triangles - a.triangles || b.index - a.index);
  const droppedIndices = new Set();
  let remaining = originalTriangles;
  for (const entry of order) {
    if (remaining <= cap) break;
    if (entry.triangles <= 0) continue;
    droppedIndices.add(entry.index);
    remaining -= entry.triangles;
  }

  const kept = [];
  const dropped = [];
  for (let index = 0; index < list.length; index++) {
    if (droppedIndices.has(index)) dropped.push(list[index]);
    else kept.push(list[index]);
  }
  const warnings = dropped.length
    ? [`岛上 AI 模型三角形合计 ${originalTriangles}，超过 ${cap} 上限，已按离中心由远及近略过 ${dropped.length} 个实例（剩余 ${remaining} 三角形）。`]
    : [];
  return {
    kept,
    dropped,
    totalTriangles: remaining,
    originalTriangles,
    limit: cap,
    usePlaceholderBoxes: false,
    warnings,
  };
}

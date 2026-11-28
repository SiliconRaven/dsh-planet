// Shared AI recipe constants, Chinese labels, anchor helpers, and AI triangle-budget pruner
// for the client and scene bundles (Three-free). Keep constants in sync with lib/host-recipe.js.

export const RECIPE_PLAN_KINDS = Object.freeze(["grid", "axis", "square", "harbor", "organic", "ringGrid"]);
export const RECIPE_ZONES = Object.freeze(["core", "commercial", "residential", "waterfront", "green"]);
export const RECIPE_ANCHOR_ATS = Object.freeze([
  "plaza.center", "plaza.ring", "core", "commercial", "residential",
  "waterfront", "coast.tip", "dock.side", "road.main",
]);
export const RECIPE_FACES = Object.freeze(["plaza", "sea", "road"]);
export const RECIPE_SKYLINE_CURVES = Object.freeze(["center", "flat", "edge", "wave"]);
export const RECIPE_BUILTIN_VIGNETTES = Object.freeze([
  "night_market", "transit_shelter", "neon_plaza", "cafe_terrace",
  "book_corner", "harbor_crane", "tea_pavilion", "canal_pier", "lantern_courtyard",
  "wafu_tea_bench", "wafu_lantern_shrine", "wafu_canal_dock",
]);
export const RECIPE_INFRA_KINDS = Object.freeze([
  "windmill", "clockTower", "tallTower", "lighthouse", "crane", "fountain",
  "well", "garden", "lamp", "pen", "campfire", "stall",
]);
export const RECIPE_WORK_KINDS = Object.freeze(["yard", "engine", "library", "observatory", "radioHut", "guild"]);

export const MAX_AI_MODEL_TRIANGLES = 60_000;
export const VIGNETTE_OFFSET_MM = 30;
export const LOD_PLACEHOLDER_TRIANGLES = 12;

export const ZONE_NAMES = Object.freeze({
  core: "核心区",
  commercial: "商业区",
  residential: "住宅区",
  waterfront: "滨海区",
  green: "绿地",
});

export const ANCHOR_AT_NAMES = Object.freeze({
  "plaza.center": "广场中心",
  "plaza.ring": "广场环圈",
  core: "核心区",
  commercial: "商业区",
  residential: "住宅区",
  waterfront: "滨海区",
  "coast.tip": "岬角岸尖",
  "dock.side": "码头旁",
  "road.main": "主街沿线",
});

export const FACE_NAMES = Object.freeze({
  plaza: "朝向广场",
  sea: "面朝大海",
  road: "临街朝路",
});

export const SKYLINE_CURVE_NAMES = Object.freeze({
  center: "中心高四周低",
  flat: "平缓天际线",
  edge: "边缘高挑",
  wave: "波浪起伏",
});

export const VIGNETTE_NAMES = Object.freeze({
  night_market: "夜市摊群",
  transit_shelter: "候车亭",
  neon_plaza: "霓虹广场角",
  cafe_terrace: "露天咖啡座",
  book_corner: "街角书摊",
  harbor_crane: "港岸吊装区",
  tea_pavilion: "品茶亭角",
  canal_pier: "水巷小码头",
  lantern_courtyard: "灯笼庭院",
  wafu_tea_bench: "和风茶座",
  wafu_lantern_shrine: "石灯祠堂角",
  wafu_canal_dock: "水畔小渡口",
});

export const INFRA_NAMES = Object.freeze({
  windmill: "风车",
  clockTower: "钟楼",
  tallTower: "高塔",
  lighthouse: "灯塔",
  crane: "吊车",
  fountain: "喷泉",
  well: "水井",
  garden: "菜园",
  lamp: "路灯",
  pen: "畜栏",
  campfire: "篝火",
  stall: "摊位",
});

export const WORK_NAMES = Object.freeze({
  yard: "工坊区",
  engine: "机械区",
  library: "图书馆",
  observatory: "天文台",
  radioHut: "电台",
  guild: "公会大厅",
});

export const EXTRA_PLAN_NAMES = Object.freeze({
  ringGrid: "环路方格",
});

/** Effective semantic anchors of a blueprint: explicit `anchors` plus legacy `landmark` as `{ model, at: "plaza.center" }`. */
export function effectiveAnchors(blueprint) {
  const list = Array.isArray(blueprint?.anchors) ? blueprint.anchors.map((a) => ({ ...a })) : [];
  if (typeof blueprint?.landmark === "string" && blueprint.landmark.trim()) {
    const hasCenter = list.some((a) => a?.at === "plaza.center");
    if (!hasCenter) list.unshift({ model: blueprint.landmark.trim(), at: "plaza.center", fromLandmark: true });
  }
  return list;
}

/** Whether a blueprint contains any v2 recipe rules that require host feature `blueprint.recipe`. */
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
  return false;
}

/**
 * Pure triangle-budget pruner for AI custom model instances on one island.
 * Mirrors lib/host-recipe.js so client/scene and host share identical behavior.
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

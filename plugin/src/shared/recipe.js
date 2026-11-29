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

export const STYLE_GROUNDS = Object.freeze([
  "auto", "grass", "asphalt", "concrete", "cobble", "flagstone", "brick", "dirt", "gravel", "cinder",
]);
export const ROAD_MARKINGS = Object.freeze(["auto", "none", "dashed", "neon", "cobble", "brick"]);
export const LAMP_STYLES = Object.freeze([
  "auto", "none", "modern", "cyberpunk", "chinese", "medieval", "nordic",
  "steampunk", "mediterranean", "cottage", "wafu", "outpost", "research", "mushroom",
]);
export const QUALITY_PROFILES = Object.freeze(["default", "denseCity"]);

export const MAX_AI_MODEL_TRIANGLES = 120_000;
export const MAX_AI_RAW_TRIANGLES = 180_000;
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
  if (bp.template && typeof bp.template === "object") return true;
  if (bp.lots && typeof bp.lots === "object" && Object.keys(bp.lots).length) return true;
  if (bp.terrain && typeof bp.terrain === "object" && Object.keys(bp.terrain).length) return true;
  if (typeof bp.qualityProfile === "string" && bp.qualityProfile !== "default") return true;
  if (bp.style && typeof bp.style === "object" && (
    bp.style.ground !== undefined || bp.style.roadMarkings !== undefined
    || bp.style.lampStyle !== undefined || bp.style.leisureStyle !== undefined
  )) return true;
  return false;
}

/**
 * Pure triangle-budget pruner for AI custom model instances on one island.
 * Mirrors lib/host-recipe.js so client/scene and host share identical behavior.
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

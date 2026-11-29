import { COAST_NAMES, PLAN_NAMES, SHAPE_NAMES } from "../client/planNames.js";
import { ANCHOR_AT_NAMES, EXTRA_PLAN_NAMES, FACE_NAMES, RECIPE_ZONES, ZONE_NAMES, effectiveAnchors } from "../shared/recipe.js";
import { buildingBox, checkPlacementValid, collectBuildings } from "./inspectBuild.js";
import { boxesOverlap, boxPointDist, polyDist } from "./plan.js";

const GRID = 41;
const MID = (GRID - 1) / 2;
const ROAD_NAMES = { main: "主街", street: "街道", lane: "小巷", ring: "环路", rail: "轨道", path: "步道" };
const SYMBOL = { house: "H", cityTower: "C", station: "W", filler: "F", prop: "F", leisure: "L", placement: "B" };
const isUuidAsset = (id) => typeof id === "string" && /^asset-[a-f0-9-]{36}$/.test(id);
const finite = Number.isFinite;
const validFootprint = (b) => [b.x, b.z, b.w, b.d].every(finite) && b.w > 0 && b.d > 0;
const coord = (n) => Number(n.toFixed(4)).toFixed(4);
const point = ([x, z]) => `(${coord(x)},${coord(z)})`;
const roadPoint = ([x, z]) => `(${x.toFixed(3)},${z.toFixed(3)})`;
const location = ({ x, z, w, d, yaw = 0 }) => `${point([x, z])}  ${coord(w)}×${coord(d)}  yaw=${coord(yaw)}`;

function roadsOf(L) {
  const streets = L.streets ?? L.plan?.kept ?? [];
  const named = new Set(streets.map(({ pts }) => pts));
  const paths = [...(L.ground?.stone ?? []), ...(L.ground?.dirt ?? [])]
    .filter(({ pts, w }) => pts?.length > 1 && !named.has(pts) && finite(w))
    .map(({ pts, w }) => ({ pts, w: 2 * w, kind: "path" }));
  return [...streets, ...paths].filter(({ pts, w }) => pts?.length > 1 && finite(w));
}

// Same outline as the layout's plaza ground paint (square plans use a circular paved ring).
function plazaOf(L) {
  const { x = 0, z = 0, r = L.plazaR, square } = L.plan?.plaza ?? {};
  if (!(finite(r) && r > 0)) return null;
  if (L.plan?.kind === "square") return { x, z, r: (L.loopR ?? r) + 0.008 };
  if (!square) return { x, z, r };
  const { ux, uz } = L.plan.axis;
  const w = 2 * r + 0.012;
  const rect = { x, z, w, d: w, yaw: Math.atan2(ux, uz) };
  return { ...rect, box: buildingBox(rect) };
}

function dockOf(L) {
  if (!L.dock) return null;
  const { a, from, to, width } = L.dock;
  const x = Math.cos(a), z = Math.sin(a);
  const along = (to + from) / 2;
  const rect = { x: x * along, z: z * along, w: width, d: to - from, yaw: Math.atan2(x, z) };
  return { ...rect, box: buildingBox(rect), ends: [[x * from, z * from], [x * to, z * to]] };
}

function plotCheck(L, plaza, candidate, ignorePlacementIndex) {
  const check = checkPlacementValid(L, candidate, { ignorePlacementIndex });
  if (plaza && check.reason !== "water" && check.reason !== "pond" && check.reason !== "plaza") {
    const box = buildingBox(candidate);
    const overlap = plaza.box ? boxesOverlap(box, plaza.box) : boxPointDist(box, plaza.x, plaza.z) < plaza.r;
    if (overlap) return { ok: false, label: "不能挡住中心广场" };
  }
  return check;
}

function placementIndex(lot, fallback) {
  if (Number.isSafeInteger(lot?.placementIndex) && lot.placementIndex >= 0) return lot.placementIndex;
  const match = typeof lot?.id === "string" ? /^bp(\d+):/.exec(lot.id) : null;
  return match ? Number(match[1]) : fallback;
}

/** Advisory checks on the real layout before the proposed placements were added. */
export function placementWarnings(baseLayout, extraLots) {
  if (!baseLayout || !Array.isArray(extraLots) || !extraLots.length) return [];
  const prior = baseLayout.extraLots ?? [];
  const reserved = new Set([...prior, ...extraLots].map((lot) => placementIndex(lot, null)).filter((i) => i !== null));
  let nextIndex = 0;
  const proposed = extraLots.map((lot, i) => {
    const index = placementIndex(lot, null);
    while (reserved.has(nextIndex)) nextIndex++;
    const key = index ?? nextIndex++;
    return { ...lot, placementIndex: key, reportIndex: index ?? i };
  });
  const L = { ...baseLayout, extraLots: [...prior, ...proposed.filter(validFootprint)], streets: roadsOf(baseLayout) };
  const plaza = plazaOf(L);
  const warnings = [];
  for (const lot of proposed) {
    if (!validFootprint(lot)) {
      warnings.push(`摆放 placements[${lot.reportIndex}] 坐标或占地无效`);
      continue;
    }
    const result = plotCheck(L, plaza, lot, lot.placementIndex);
    if (!result.ok) warnings.push(`摆放 placements[${lot.reportIndex}] ${result.label}`);
  }
  return warnings;
}

function spotsOf(L) {
  const s = L.spots ?? {};
  return [
    ["码头候船", s.dock], ["岸边钓鱼", s.shore], ["休息座席", s.sit], ["广场喝彩", s.cheer],
    ["工坊活动", s.workshop], ["树荫阅读", s.tree], ["聊天", L.chatPairs?.flat()], ["散步", L.loop],
  ].filter(([, points]) => points?.length);
}

function sampleLots(L, plaza, step) {
  if (L.kind === "raft") return [];
  const free = [], limit = 8;
  const accept = (lot, label) => {
    // Verify the exact coordinates and dimensions the map will give to the caller.
    const plot = Object.fromEntries(["x", "z", "w", "d", "yaw"].map((key) => [key, Number(coord(lot[key] ?? 0))]));
    const box = buildingBox(plot);
    if (!plotCheck(L, plaza, plot).ok || free.some((old) => boxesOverlap(old.box, box))) return;
    free.push({ ...plot, label, box });
  };
  for (const lot of L.plan?.lots ?? []) {
    if (free.length === limit) break;
    if (lot.use == null || lot.use === "void") accept(lot, `地块 ${lot.id}${lot.lotKey ? ` [${lot.lotKey}]` : ""}`);
  }
  const samples = [];
  for (let q = -16; q <= 16; q += 4) for (let p = -16; p <= 16; p += 4) samples.push([p, q]);
  samples.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [p, q] of samples) {
    if (free.length === limit) break;
    accept({ x: p * step, z: q * step, w: 0.024, d: 0.024, yaw: 0 }, "空地样点");
  }
  return free;
}

function pointRoadClear(x, z, roads, pad = 0.012) {
  for (const st of roads) {
    if (!st?.pts || st.pts.length < 2) continue;
    if (polyDist(x, z, st.pts) < (st.w ?? 0.03) / 2 + pad) return false;
  }
  return true;
}

const BUILDABLE_ANCHOR_ZONES = new Set(["core", "commercial", "residential", "waterfront"]);

function zoneUsabilityOf(L, roads) {
  const stats = new Map();
  const byAt = L.anchorsByAt ?? L.plan?.anchorsByAt ?? null;
  for (const z of BUILDABLE_ANCHOR_ZONES) {
    let buildableLots = 0;
    let firstClearLot = null;
    for (const lot of L.plan?.lots ?? []) {
      if (!lot || lot.zone !== z || lot.use === "extra" || lot.pass1Void) continue;
      if (!(finite(lot.w) && finite(lot.d) && lot.w > 0 && lot.d > 0)) continue;
      if (!pointRoadClear(lot.x, lot.z, roads, 0.002)) continue;
      buildableLots++;
      if (!firstClearLot && (!L.inside || L.inside(lot.x, lot.z, 0.006))) firstClearLot = [lot.x, lot.z];
    }
    let clearAnchorSpot = null;
    for (const s of Array.isArray(byAt?.[z]) ? byAt[z] : []) {
      if (!finite(s?.x) || !finite(s?.z)) continue;
      if (L.inside && !L.inside(s.x, s.z, 0.006)) continue;
      if (pointRoadClear(s.x, s.z, roads, 0.012)) {
        clearAnchorSpot = [s.x, s.z];
        break;
      }
    }
    if (!clearAnchorSpot && firstClearLot && pointRoadClear(firstClearLot[0], firstClearLot[1], roads, 0.010)) {
      clearAnchorSpot = firstClearLot;
    }
    stats.set(z, {
      buildableLots,
      clearAnchorSpot,
      unusable: buildableLots === 0 || !clearAnchorSpot,
    });
  }
  return stats;
}

function semanticAnchorsOf(L, plaza, dock, roads, zoneStats) {
  const byAt = L.anchorsByAt ?? L.plan?.anchorsByAt ?? null;
  const fromPlan = (atId, fallback) => {
    const list = byAt?.[atId];
    if (Array.isArray(list) && list.length && finite(list[0]?.x) && finite(list[0]?.z)) {
      return [list[0].x, list[0].z];
    }
    return fallback;
  };
  const zoneAnchorPos = (zId, desc) => {
    const st = zoneStats?.get(zId);
    if (st?.unusable) return [zId, null, `${desc} (无可用地块，请勿放锚点)`];
    return [zId, st?.clearAnchorSpot ?? fromPlan(zId, [0, 0]), desc];
  };
  const radius = L.rN ?? L.r ?? 0.2;
  const axisA = Number.isFinite(L.plan?.axis?.a) ? L.plan.axis.a : 0;
  const ux = Math.cos(axisA), uz = Math.sin(axisA);
  const pCenter = [plaza?.x ?? 0, plaza?.z ?? 0];
  const pR = Math.max(plaza?.r ?? radius * 0.16, radius * 0.15);
  const clampIn = (angle, frac) => {
    const e = L.edge ? L.edge(angle) : radius;
    const d = Math.max(0, e * frac);
    return [Math.cos(angle) * d, Math.sin(angle) * d];
  };
  // Find the farthest coast tip along 24 directions.
  let tipA = axisA + Math.PI, tipR = -1;
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12;
    const e = L.edge ? L.edge(a) : radius;
    if (e > tipR) { tipR = e; tipA = a; }
  }
  const dockA = Number.isFinite(L.dock?.a) ? L.dock.a : axisA + Math.PI;
  const dockMid = dock ? [(dock.ends[0][0] + dock.ends[1][0]) / 2, (dock.ends[0][1] + dock.ends[1][1]) / 2] : clampIn(dockA, 0.88);
  const mainRoad = roads.find((r) => r.kind === "main") ?? roads[0];
  const roadMid = mainRoad?.pts?.length >= 2
    ? [(mainRoad.pts[0][0] + mainRoad.pts[1][0]) / 2, (mainRoad.pts[0][1] + mainRoad.pts[1][1]) / 2]
    : [pCenter[0] + ux * radius * 0.45, pCenter[1] + uz * radius * 0.45];
  return [
    ["plaza.center", fromPlan("plaza.center", pCenter), "中心广场原点"],
    ["plaza.ring", fromPlan("plaza.ring", [pCenter[0] + ux * (pR + 0.018), pCenter[1] + uz * (pR + 0.018)]), `广场外环（约半径 ${coord(pR + 0.018)}）`],
    zoneAnchorPos("core", "内圈核心区"),
    zoneAnchorPos("commercial", "中圈商业街区"),
    zoneAnchorPos("residential", "中圈住宅区"),
    zoneAnchorPos("waterfront", "临海滨水带"),
    ["coast.tip", fromPlan("coast.tip", clampIn(tipA, 0.86)), `最远岬角方向 ${Math.round(((tipA * 180) / Math.PI + 360) % 360)}°`],
    ["dock.side", fromPlan("dock.side", [dockMid[0] - Math.sin(dockA) * 0.025, dockMid[1] + Math.cos(dockA) * 0.025]), "码头岸侧"],
    ["road.main", fromPlan("road.main", roadMid), "主街沿线"],
  ];
}

function formatPoolEntry(entry) {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object" && typeof entry.model === "string") {
    const wTag = finite(entry.weight) && entry.weight !== 1 ? `×${entry.weight}` : "";
    const mTag = Number.isInteger(entry.max) ? `(≤${entry.max})` : "";
    return `${entry.model}${wTag}${mTag}`;
  }
  return "";
}

function zoneLinesOf(L, blueprint, zoneStats) {
  const radius = L.rN ?? L.r ?? 0.2;
  const lotZones = new Map();
  const lotDims = new Map();
  for (const lot of L.plan?.lots ?? []) {
    if (typeof lot?.zone !== "string") continue;
    lotZones.set(lot.zone, (lotZones.get(lot.zone) ?? 0) + 1);
    if (lot.use !== "extra" && finite(lot.w) && finite(lot.d) && lot.w > 0 && lot.d > 0) {
      let arr = lotDims.get(lot.zone);
      if (!arr) { arr = []; lotDims.set(lot.zone, arr); }
      arr.push([lot.w * 1000, lot.d * 1000]);
    }
  }
  const bands = {
    core: `内圈 0–${coord(radius * 0.35)}`,
    commercial: `中内圈 ${coord(radius * 0.32)}–${coord(radius * 0.62)}`,
    residential: `中圈 ${coord(radius * 0.38)}–${coord(radius * 0.78)}`,
    waterfront: `外沿临海 ${coord(radius * 0.72)}–岸线`,
    green: "广场/街角/外缘留白",
  };
  const bpCur = blueprint?.current ?? blueprint;
  const bpZones = bpCur?.plan?.zones && typeof bpCur.plan.zones === "object" ? bpCur.plan.zones : null;
  const lines = ["分区（可用于 plan.zones / vignettes.zone / stages.unlock）"];
  for (const z of RECIPE_ZONES) {
    const cfg = bpZones?.[z];
    const parts = [bands[z]];
    if (lotZones.has(z)) parts.push(`规划地块 ${lotZones.get(z)}`);
    const dims = lotDims.get(z);
    if (dims?.length) {
      const ws = dims.map(([w]) => w);
      const ds = dims.map(([, d]) => d);
      const avgW = Math.round(ws.reduce((a, b) => a + b, 0) / ws.length);
      const avgD = Math.round(ds.reduce((a, b) => a + b, 0) / ds.length);
      const minW = Math.round(Math.min(...ws)), maxW = Math.round(Math.max(...ws));
      const minD = Math.round(Math.min(...ds)), maxD = Math.round(Math.max(...ds));
      parts.push(minW === maxW && minD === maxD
        ? `地块 约 ${avgW}×${avgD}mm`
        : `地块 约 ${avgW}×${avgD}mm（范围 ${minW}–${maxW} × ${minD}–${maxD}mm）`);
    }
    if (zoneStats?.get(z)?.unusable) {
      parts.push("(无可用地块，请勿放锚点)");
    }
    if (cfg && typeof cfg === "object") {
      if (Number.isFinite(cfg.share)) parts.push(`配比 ${Math.round(cfg.share * 100)}%`);
      if (Array.isArray(cfg.floors) && cfg.floors.length === 2) parts.push(`${cfg.floors[0]}–${cfg.floors[1]} 层`);
      if (Array.isArray(cfg.pool) && cfg.pool.length) {
        const poolStr = cfg.pool.map(formatPoolEntry).filter(Boolean).join(",");
        if (poolStr) parts.push(`模型池 ${poolStr}`);
      }
    }
    lines.push(`Z ${z}（${ZONE_NAMES[z]}）  ${parts.join("  ")}`);
  }
  return lines;
}

function enrichBuildingScale(L, b, assetById) {
  let isAi = false;
  let k = finite(b.scale) ? b.scale : 1;
  let w = b.w, d = b.d, h = b.h;
  let name = b.name;
  let modelId = b.modelId;
  let lotKey = null;
  let reason = null;

  if (b.kind === "house") {
    const src = (L.houses ?? []).find((item) => item.i === b.houseIndex);
    if (src) {
      lotKey = src.lotKey ?? null;
      if (src.custom) {
        isAi = Boolean(src.custom.isAi || isUuidAsset(src.custom.id) || isUuidAsset(b.assetId));
        if (finite(src.custom.k)) k = src.custom.k;
        if (finite(src.custom.w)) w = src.custom.w;
        if (finite(src.custom.d)) d = src.custom.d;
        if (finite(src.custom.h)) h = src.custom.h;
        if (src.custom.id) modelId = src.custom.id;
        const asset = assetById.get(src.custom.id ?? b.assetId);
        if (asset?.name) name = `${b.name}[${asset.name}]`;
      }
    }
  } else if (b.kind === "filler") {
    const src = (L.fillers ?? []).find((f) => Math.abs(f.x - b.x) < 1e-6 && Math.abs(f.z - b.z) < 1e-6 && (f.id ?? "block") === b.modelId);
    if (src) {
      lotKey = src.lotKey ?? null;
      reason = src.reason ?? (src.anchor ? `锚点:${src.anchorAt ?? ""}` : src.fromTemplate ? `模板:${src.templateId ?? ""}` : "默认填充");
      isAi = Boolean(src.isAi || isUuidAsset(src.id) || isUuidAsset(b.assetId));
      if (finite(src.k)) k = src.k;
      if (finite(src.w)) w = src.w;
      if (finite(src.d)) d = src.d;
      if (finite(src.h)) h = src.h;
      const asset = assetById.get(src.id ?? b.assetId);
      if (asset?.name && (name === "街区建筑" || name === "地标建筑")) name = asset.name;
      else if (src.name && (name === "街区建筑" || name === "地标建筑")) name = src.name;
    }
  } else if (b.kind === "placement") {
    const src = (L.extraLots ?? []).find((e) => (b.placementIndex != null && e.placementIndex === b.placementIndex)
      || (Math.abs(e.x - b.x) < 1e-6 && Math.abs(e.z - b.z) < 1e-6));
    if (src) {
      isAi = Boolean(src.isAi || isUuidAsset(src.asset) || isUuidAsset(b.assetId));
      if (finite(src.k ?? src.scale)) k = src.k ?? src.scale;
      if (finite(src.w)) w = src.w;
      if (finite(src.d)) d = src.d;
      if (finite(src.h)) h = src.h;
    }
  }
  return { ...b, name, modelId, lotKey, reason, isAi, k, scale: k, actualW: w, actualD: d, actualH: h };
}

/** Text map and plot rows, in the same island-local coordinates accepted by blueprint placements. */
export function formatIslandMap(L, { assets, blueprint } = {}) {
  if (!L?.edge || !L?.inside) return "暂无岛屿地图。";
  const radius = L.rN ?? L.r;
  const reach = L.shape?.islets?.length ? L.shape.reach : 0;
  const step = Math.ceil((Math.max(radius, L.shape?.maxEdge ?? 0, L.dock?.to ?? 0, reach ?? 0) * 1.04 / MID) * 1e4) / 1e4;
  const roads = roadsOf(L), plaza = plazaOf(L), dock = dockOf(L), groups = spotsOf(L);
  const zoneStats = zoneUsabilityOf(L, roads);
  const assetById = new Map((Array.isArray(assets) ? assets : []).filter((a) => a?.id).map((a) => [a.id, a]));
  const occupied = collectBuildings(L, { assets, blueprint })
    .filter(validFootprint)
    .map((b) => {
      const enriched = enrichBuildingScale(L, b, assetById);
      return { ...enriched, box: buildingBox(b), symbol: SYMBOL[b.kind] ?? "F" };
    });
  const free = sampleLots({ ...L, streets: roads }, plaza, step);
  const edges = Array.from({ length: 12 }, (_, i) => `${i * 30}°=${coord(L.edge(i * Math.PI / 6))}`);
  const plan = L.plan?.kind;
  const shape = L.shape?.silhouette;
  const coast = L.coastKind;
  const islandRadiusMm = Math.max(1, Math.round(radius * 1000));
  const maxBuildingMm = occupied.reduce((mx, b) => Math.max(mx, Math.round((finite(b.actualH) ? b.actualH : (b.h ?? 0)) * 1000)), 0);
  const maxHeightRatio = (maxBuildingMm / islandRadiusMm).toFixed(2);
  const out = [
    "岛屿地图",
    `名义半径 ${coord(radius)}  规划 ${PLAN_NAMES[plan] ?? EXTRA_PLAN_NAMES[plan] ?? plan ?? "无"}  轮廓 ${SHAPE_NAMES[shape] ?? shape ?? "无"}  岸段 ${COAST_NAMES[coast] ?? coast ?? "无"}`,
    `天际线 最高建筑 ${maxBuildingMm}mm / 岛半径 ${islandRadiusMm}mm（高径比 ${maxHeightRatio}，自制楼建议不超过 1.35）`,
    "岛面坐标 (x,z)，右为 +x，下为 +z，0.001 等于 1 模型毫米。边缘角度由 +x 转向 +z，yaw 弧度由 +z 转向 +x。占地按宽×深。",
    "摆放时给广场、街道和住宅门口留通道。住宅用地不足时，住户会挤在一起。",
    `边缘半径（每 30°） ${edges.join("  ")}`,
  ];
  if (plaza) out.push(`广场 ${plaza.box ? location(plaza) : `${point([plaza.x, plaza.z])}  半径 ${coord(plaza.r)}`}`);
  if (dock) out.push(`码头 宽 ${coord(dock.w)}  ${dock.ends.map(point).join(" → ")}`);
  out.push(`道路 ${roads.length} 段`);
  roads.forEach(({ kind, pts, w }, i) => out.push(`R${i} ${ROAD_NAMES[kind] ?? kind ?? "道路"}  宽 ${coord(w)}  ${pts.map(roadPoint).join(" → ")}`));
  out.push(`建筑 ${occupied.length} 座`);
  for (const b of occupied) {
    const id = b.kind === "placement" && b.placementIndex !== null ? ` placements[${b.placementIndex}]` : "";
    const lotTag = b.lotKey ? ` [${b.lotKey}]` : "";
    const reasonTag = b.reason ? `  原因:${b.reason}` : "";
    let scaleSuffix = "";
    if (b.isAi) {
      const k = finite(b.k) ? b.k : 1;
      const wMm = Math.round((finite(b.actualW) ? b.actualW : b.w) * 1000);
      const dMm = Math.round((finite(b.actualD) ? b.actualD : b.d) * 1000);
      const hMm = Math.round((finite(b.actualH) ? b.actualH : (b.h ?? 0.03)) * 1000);
      scaleSuffix = `  缩放 ×${k.toFixed(2)}  最终 ${wMm}×${dMm}×${hMm}mm${k < 0.65 ? "  ⚠ 缩放偏小" : ""}`;
    }
    out.push(`${b.symbol} ${b.typeLabel} ${b.name}${id}  id=${b.modelId}${lotTag}  ${location(b)}${scaleSuffix}${reasonTag}`);
  }
  out.push(`可用空地 ${free.length} 处（按所列占地核对，一处可单独摆放）`);
  for (const lot of free) out.push(`? ${lot.label}  ${location(lot)}`);
  out.push("活动点（每类最多列 4 处）");
  const spots = new Set();
  for (const [name, points] of groups) {
    const count = Math.min(points.length, 4);
    const shown = Array.from({ length: count }, (_, i) => points[Math.floor(i * points.length / count)]);
    out.push(`${name} ${points.length} 处  ${shown.map(point).join("  ")}`);
    for (const [x, z] of shown) spots.add(`${Math.round(z / step) + MID},${Math.round(x / step) + MID}`);
  }
  out.push(...zoneLinesOf(L, blueprint, zoneStats));
  out.push("语义锚点位置（可用于 anchors[].at）");
  for (const [atId, pos, desc] of semanticAnchorsOf(L, plaza, dock, roads, zoneStats)) {
    out.push(pos
      ? `A ${atId}（${ANCHOR_AT_NAMES[atId] ?? atId}）  ${point(pos)}  ${desc}`
      : `A ${atId}（${ANCHOR_AT_NAMES[atId] ?? atId}）  ${desc}`);
  }
  const activeAnchors = effectiveAnchors(blueprint);
  if (activeAnchors.length) {
    out.push(`已配置锚点 ${activeAnchors.length} 项`);
    for (const a of activeAnchors) {
      const extras = [
        a.face ? FACE_NAMES[a.face] ?? a.face : null,
        a.count > 1 ? `×${a.count}` : null,
        a.minLevel ? `Lv.${a.minLevel}+` : null,
        a.fromLandmark ? "来自 landmark" : null,
      ].filter(Boolean);
      out.push(`@ ${a.at}  model=${a.model}${extras.length ? `  ${extras.join(" · ")}` : ""}`);
    }
  }

  out.push(`ASCII 41×41，中心 (0,0)，格距 ${coord(step)}`,
    "~ 海  o 池塘  . 陆地  = 道路  P 广场  D 码头  H 住宅  C 城市楼  W 工位  F 自带建筑  L 休闲  B 摆放  ? 空地  * 活动点",
    "```text");
  for (let row = 0; row < GRID; row++) {
    const z = (row - MID) * step;
    let line = "";
    for (let col = 0; col < GRID; col++) {
      const x = (col - MID) * step;
      const cell = buildingBox({ x, z, w: step, d: step });
      const building = occupied.findLast((b) => boxesOverlap(cell, b.box));
      if (building) line += building.symbol;
      else if (dock && boxesOverlap(cell, dock.box)) line += "D";
      else if (L.shape?.inPond?.(x, z)) line += "o";
      else if (!L.inside(x, z) && !L.shape?.islets?.some((islet) => islet.inside(x, z))) line += "~";
      else if (plaza && (plaza.box ? boxPointDist(plaza.box, x, z) <= 0 : Math.hypot(x - plaza.x, z - plaza.z) <= plaza.r)) line += "P";
      else if (roads.some(({ pts, w }) => polyDist(x, z, pts) <= Math.max(w / 2, step * 0.45))) line += "=";
      else if (free.some(({ box }) => boxesOverlap(cell, box))) line += "?";
      else line += spots.has(`${row},${col}`) ? "*" : ".";
    }
    out.push(line);
  }
  out.push("```");
  return out.join("\n");
}

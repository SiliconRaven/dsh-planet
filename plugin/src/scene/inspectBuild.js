// Inspect & Build pure scene logic (no WebGL context required — fully unit-testable in Node):
//   - collectBuildings(layout, opts): unified table of all pickable/inspectable buildings on an island
//   - pickBuilding(buildings, localX, localZ, rayLocal, groundY): 3D OBB + 2D footprint lookup
//   - snapToGrid(x, z, step): island-local grid snapping
//   - checkPlacementValid(layout, candidate, opts): overlap check vs water, pond, plaza, roads, buildings
import { boxesOverlap, boxPointDist, lotBox } from "./plan.js";
import { resolveHouseReplacement } from "./blueprint.js";
import { cityTowerName } from "./zoning.js";
import { plotKey, costOf } from "../shared/buildCost.js";
import { FILLER_NAMES, LEISURE_NAMES } from "../client/planNames.js";

const STATION_NAMES = {
  site: "工地", machine: "机器", desk: "电脑桌", blueprint: "图纸桌",
  whiteboard: "白板", telescope: "望远镜", flowers: "花圃",
  engine: "动力站", observatory: "天文台", radioHut: "电台小屋", library: "资料馆", greenhouse: "温室工坊",
};

const PROP_NAMES = {
  windmill: "风车", clockTower: "钟楼", tallTower: "地标高塔", lighthouse: "灯塔",
  crane: "港口吊机", garden: "花园", well: "水井", pen: "小牧场", campfire: "篝火",
  stall: "集市摊", lamp: "路灯", bigSakura: "大樱花树", torii: "鸟居",
  flowerfield: "花田", snowman: "雪人", hotspring: "温泉", bonfire: "营火",
  gearTower: "齿轮塔", stoneLantern: "石灯笼", pagoda: "宝塔", pavilion: "凉亭",
  moonGate: "月洞门", redLanterns: "红灯笼", lanternPost: "灯柱", archBridge: "石拱桥",
  conveyor: "传送带", relayTower: "中继塔", outcrop: "岩石", piece: "工作设施",
};

const PROP_LEVEL = {
  tallTower: 6, crane: 6, clockTower: 5, lighthouse: 5, stall: 4,
  windmill: 3, garden: 3, lamp: 3, well: 2, pen: 2, campfire: 1,
};

const PROP_HEIGHT_MUL = {
  tallTower: 5.6, gearTower: 3.5, clockTower: 3.4, pagoda: 3.8, relayTower: 3.5,
  lighthouse: 2.9, windmill: 2.6, crane: 2.6, bigSakura: 2.4, torii: 2.0,
  pavilion: 1.9, moonGate: 1.8, stall: 1.4, well: 1.1, lamp: 1.6,
};

const finite = (v) => typeof v === "number" && Number.isFinite(v);

/** Oriented 2D footprint box (same convention as plan.js lotBox: +Z rotated by yaw is front u). */
export function buildingBox(b, pad = 0) {
  const yaw = finite(b.yaw) ? b.yaw : 0;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return lotBox({ x: b.x, z: b.z, fx, fz, w: Math.max(0.004, b.w), d: Math.max(0.004, b.d) }, 0, pad);
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}

function boxCorners(B) {
  const out = [];
  for (const [su, sv] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    out.push([B.cx + B.ux * B.hu * su + B.vx * B.hv * sv, B.cz + B.uz * B.hu * su + B.vz * B.hv * sv]);
  }
  return out;
}

function boxSamples(B) {
  const c = boxCorners(B);
  const out = [...c, [B.cx, B.cz]];
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4];
    out.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
  }
  return out;
}

function boxSegDist(B, a, b) {
  const loc = (p) => { const dx = p[0] - B.cx, dz = p[1] - B.cz; return [dx * B.ux + dz * B.uz, dx * B.vx + dz * B.vz]; };
  const [x0, y0] = loc(a), [x1, y1] = loc(b);
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  let hit = true;
  for (const [p, q] of [[-dx, x0 + B.hu], [dx, B.hu - x0], [-dy, y0 + B.hv], [dy, B.hv - y0]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) { hit = false; break; } continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) { hit = false; break; } if (r > t0) t0 = r; }
    else { if (r < t0) { hit = false; break; } if (r < t1) t1 = r; }
  }
  if (hit) return 0;
  let m = Math.min(boxPointDist(B, a[0], a[1]), boxPointDist(B, b[0], b[1]));
  for (const [cx, cz] of boxCorners(B)) m = Math.min(m, segDist(cx, cz, a[0], a[1], b[0], b[1]));
  return m;
}

function estimateTris(w, h, d, base = 90) {
  const volMm3 = Math.max(1, (w * 1000) * (h * 1000) * (d * 1000));
  return Math.round(base + Math.pow(volMm3, 0.45) * 2.2);
}

function sourceInfo(by, fallback = "autogen") {
  if (fallback === "autogen") return { source: "autogen", sourceLabel: "规划器自动生成" };
  if (typeof by === "string" && by.startsWith("agent:")) return { source: "ai-draft", sourceLabel: "AI 草稿采用" };
  return { source: "player", sourceLabel: "玩家摆放" };
}

/**
 * Collect every inspectable / editable building on an island layout.
 * Covers: houses (住宅), stations (工位), fillers (自带建筑), leisure (休闲设施),
 * level-unlock/extra props (自带建筑), and blueprint placements (自由摆放 / 玩家模型).
 */
export function collectBuildings(L, { islandId = null, islandTitle = "", assets = [], blueprint = null } = {}) {
  if (!L || L.kind === "raft") return [];
  const out = [];
  const look = L.spec?.look ?? "cottage";
  const seed = L.spec?.seed ?? 0;
  const S = L.S ?? { person: 0.015, storey: 0.015 * 1.6, house: { roof: 0.014 } };
  const assetById = new Map((Array.isArray(assets) ? assets : []).filter((a) => a?.id).map((a) => [a.id, a]));
  const bpCur = blueprint?.current ?? null;
  const bpBy = blueprint?.by ?? null;

  // 1. Houses (住宅)
  for (const h of L.houses ?? []) {
    const pk = plotKey("home", look, String(h.i), h.x, h.z, seed);
    const height = h.custom?.h ?? ((S.storey ?? 0.024) * (h.floors ?? 1) + (S.house?.roof ?? 0.014));
    const isCustom = Boolean(h.custom);
    const repId = isCustom ? (resolveHouseReplacement(bpCur?.replace?.houses, h.floors) ?? h.custom?.id ?? null) : null;
    const repAsset = typeof repId === "string" ? assetById.get(repId) : null;
    const src = isCustom ? sourceInfo(bpBy, "player") : sourceInfo(null, "autogen");
    const rec = {
      id: pk, plotKey: pk, kind: "house", typeLabel: "住宅",
      name: `${h.i + 1} 号${h.style === "tent" ? "帐篷" : "住宅"}${h.floors > 1 ? `（${h.floors} 层）` : ""}`,
      modelId: h.style === "tent" ? "tent" : "home",
      isAsset: Boolean(repAsset), assetId: repAsset?.id ?? null, builtinId: null,
      placementIndex: null, canMove: false, canDelete: true,
      x: h.x, z: h.z, y: 0, w: h.w, d: h.d, h: height, yaw: h.yaw ?? 0, scale: 1,
      style: look, triangles: repAsset?.triangles ?? (140 + (h.floors ?? 1) * 96),
      minLevel: h.style === "tent" ? 1 : 2,
      ...src, houseIndex: h.i, stationKind: null, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 1b. Non-residential city towers (城市建筑：无门牌、不住人，可在查看模式中点选查看)
  for (const t of L.cityTowers ?? []) {
    const pk = t.plotKey ?? plotKey("cityTower", look, t.tower ?? "slab", t.x, t.z, seed);
    const height = t.h ?? ((S.storey ?? 0.0576) * (t.floors ?? 4) + (S.person ?? 0.036) * 0.7);
    const rec = {
      id: pk, plotKey: pk, kind: "cityTower", typeLabel: "城市建筑",
      name: t.name ?? cityTowerName(t.tower, t.zone, t.floors),
      modelId: `cityTower:${t.tower ?? "slab"}`,
      isAsset: false, assetId: null, builtinId: null,
      placementIndex: null, canMove: false, canDelete: true,
      x: t.x, z: t.z, y: 0, w: t.w, d: t.d, h: height, yaw: t.yaw ?? 0, scale: 1,
      style: look, triangles: 420 + (t.floors ?? 4) * 56,
      minLevel: 1,
      ...sourceInfo(null, "autogen"), houseIndex: null, stationKind: null,
      zone: t.zone ?? "commercial", towerKind: t.tower ?? "slab", floors: t.floors ?? 4,
      islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 2. Fillers (自带建筑)
  for (const f of L.fillers ?? []) {
    const mid = f.id ?? "block";
    const pk = f.plotKey ?? plotKey("filler", look, mid, f.x, f.z, seed);
    const swapAssetId = mid && bpCur?.replace?.fillers?.[mid] ? bpCur.replace.fillers[mid] : null;
    const swapAsset = swapAssetId ? assetById.get(swapAssetId) : null;
    const isLmBp = Boolean(f.landmark && bpCur?.landmark);
    const src = swapAsset || isLmBp ? sourceInfo(bpBy, "player") : sourceInfo(null, "autogen");
    const rec = {
      id: pk, plotKey: pk, kind: "filler", typeLabel: "自带建筑",
      name: swapAsset?.name ?? FILLER_NAMES[mid] ?? (f.landmark ? "地标建筑" : "街区建筑"),
      modelId: mid,
      isAsset: Boolean(swapAsset), assetId: swapAsset?.id ?? null, builtinId: f.model?.id ?? null,
      placementIndex: null, canMove: Boolean(swapAsset?.id || f.model?.id), canDelete: true,
      x: f.x, z: f.z, y: 0, w: f.w, d: f.d, h: f.h ?? 0.03, yaw: f.yaw ?? 0, scale: f.k ?? 1,
      style: look, triangles: swapAsset?.triangles ?? estimateTris(f.w, f.h ?? 0.03, f.d, 110),
      minLevel: f.model?.minLevel ?? 1,
      ...src, houseIndex: null, stationKind: null, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 3. Leisure (休闲设施)
  for (const g of L.leisure ?? []) {
    const pk = plotKey("leisure", look, g.id, g.x, g.z, seed);
    let rx = 0.012, rz = 0.012;
    const c = Math.cos(g.yaw ?? 0), s = Math.sin(g.yaw ?? 0);
    for (const b of g.blocks ?? []) {
      const dx = b.x - g.x, dz = b.z - g.z;
      const lx = Math.abs(dx * c - dz * s) + (b.rad ?? 0.008);
      const lz = Math.abs(dx * s + dz * c) + (b.rad ?? 0.008);
      rx = Math.max(rx, lx); rz = Math.max(rz, lz);
    }
    const w = Math.max(0.022, rx * 2), d = Math.max(0.022, rz * 2), h = 0.022;
    const rec = {
      id: pk, plotKey: pk, kind: "leisure", typeLabel: "休闲设施",
      name: LEISURE_NAMES[g.id] ?? g.id,
      modelId: g.id, isAsset: false, assetId: null, builtinId: g.id,
      placementIndex: null, canMove: true, canDelete: true,
      x: g.x, z: g.z, y: 0, w, d, h, yaw: g.yaw ?? 0, scale: 1,
      style: look, triangles: estimateTris(w, h, d, 75),
      minLevel: 1,
      ...sourceInfo(null, "autogen"), houseIndex: null, stationKind: null, leisureId: g.id, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 4. Stations (工位)
  for (const st of L.stations ?? []) {
    const pk = plotKey("station", look, st.kind, st.x, st.z, seed);
    let rx = st.specialty ? 0.026 : 0.016, rz = st.specialty ? 0.022 : 0.014;
    const c = Math.cos(st.yaw ?? 0), s = Math.sin(st.yaw ?? 0);
    for (const b of st.blocks ?? []) {
      const dx = b.x - st.x, dz = b.z - st.z;
      rx = Math.max(rx, Math.abs(dx * c - dz * s) + (b.rad ?? 0.008));
      rz = Math.max(rz, Math.abs(dx * s + dz * c) + (b.rad ?? 0.008));
    }
    const w = Math.max(0.026, rx * 2), d = Math.max(0.024, rz * 2), h = st.specialty ? 0.044 : 0.026;
    const rec = {
      id: pk, plotKey: pk, kind: "station", typeLabel: "工位",
      name: STATION_NAMES[st.kind] ?? st.kind,
      modelId: st.kind, isAsset: false, assetId: null, builtinId: null,
      placementIndex: null, canMove: false, canDelete: true,
      x: st.x, z: st.z, y: 0, w, d, h, yaw: st.yaw ?? 0, scale: 1,
      style: look, triangles: estimateTris(w, h, d, st.specialty ? 180 : 95),
      minLevel: st.specialty ? 2 : 1,
      ...sourceInfo(null, "autogen"), houseIndex: null, stationKind: st.kind, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 5. Level-unlock / extra props (自带建筑)
  for (const p of L.props ?? []) {
    if (p.hidden || p.fixed || p.kind === "mound" || p.kind === "treeSpace" || p.kind === "lamp" || p.kind === "stoneLantern" || p.kind === "lanternPost") continue;
    const pk = plotKey("prop", look, p.kind, p.x, p.z, seed);
    const w = p.w ?? Math.max(0.018, (p.rad ?? 0.012) * 2);
    const d = p.d ?? Math.max(0.018, (p.rad ?? 0.012) * 2);
    const h = (S.person ?? 0.015) * (PROP_HEIGHT_MUL[p.kind] ?? 1.4);
    const rec = {
      id: pk, plotKey: pk, kind: "prop", typeLabel: "自带建筑",
      name: PROP_NAMES[p.kind] ?? p.kind,
      modelId: p.kind, isAsset: false, assetId: null, builtinId: null,
      placementIndex: null, canMove: false, canDelete: true,
      x: p.x, z: p.z, y: 0, w, d, h, yaw: p.yaw ?? 0, scale: 1,
      style: look, triangles: estimateTris(w, h, d, 85),
      minLevel: PROP_LEVEL[p.kind] ?? 1,
      ...sourceInfo(null, "autogen"), houseIndex: null, stationKind: null, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  // 6. ExtraLots / Free Placements (自由摆放 / 玩家模型)
  for (const e of L.extraLots ?? []) {
    const match = typeof e.id === "string" ? /^bp(\d+):(.+)$/.exec(e.id) : null;
    const idx = Number.isInteger(e.placementIndex) ? e.placementIndex : match ? Number(match[1]) : null;
    const rawP = idx != null && Array.isArray(bpCur?.placements) ? bpCur.placements[idx] : null;
    const assetId = e.asset ?? rawP?.asset ?? null;
    const builtinId = e.builtin ?? rawP?.builtin ?? (!assetId && match ? match[2] : null);
    const asset = assetId ? assetById.get(assetId) : null;
    const isAsset = Boolean(assetId);
    const scale = finite(e.scale) ? e.scale : finite(rawP?.scale) ? rawP.scale : 1;
    const h = finite(e.h) && e.h > 0 ? e.h : asset?.size?.[1] ? asset.size[1] * scale * 0.001 : Math.max(0.018, Math.min(e.w, e.d));
    const src = sourceInfo(bpBy ?? asset?.by, "player");
    const rec = {
      id: idx != null ? `placement:${idx}` : (e.id ?? `placement:${out.length}`),
      plotKey: null, kind: "placement",
      typeLabel: isAsset ? "玩家模型" : "自由摆放",
      name: asset?.name ?? FILLER_NAMES[builtinId] ?? LEISURE_NAMES[builtinId] ?? builtinId ?? "自定义建筑",
      modelId: assetId ?? builtinId ?? "placement",
      isAsset, assetId, builtinId,
      placementIndex: idx, canMove: idx != null, canDelete: idx != null,
      x: e.x, z: e.z, y: finite(e.y) ? e.y : (finite(rawP?.y) ? rawP.y : 0),
      w: e.w, d: e.d, h, yaw: e.yaw ?? 0, scale,
      style: isAsset ? (asset?.type === "glb" ? "GLB 模型" : "积木模型") : look,
      triangles: finite(asset?.triangles) ? asset.triangles : estimateTris(e.w, h, e.d, 100),
      minLevel: 1,
      ...src, houseIndex: null, stationKind: null, islandId, islandTitle,
    };
    rec.cost = costOf(rec);
    out.push(rec);
  }

  return out;
}

/**
 * Ray-OBB intersection in building's local frame (slab test).
 * Returns distance `t >= 0` along ray, or `null` if no hit.
 */
function rayHitBuilding(b, ray, groundY = 0, pad = 0.003) {
  const cy = groundY + (b.y ?? 0) + b.h / 2;
  const rx = ray.ox - b.x, ry = ray.oy - cy, rz = ray.oz - b.z;
  const yaw = b.yaw ?? 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // Rotate ray into building's local frame (R_y(-yaw))
  const ox = rx * c - rz * s, oy = ry, oz = rx * s + rz * c;
  const dx = ray.dx * c - ray.dz * s, dy = ray.dy, dz = ray.dx * s + ray.dz * c;
  const hx = b.w / 2 + pad, hy = b.h / 2 + pad, hz = b.d / 2 + pad;
  let tmin = -Infinity, tmax = Infinity;
  for (const [o, d, h] of [[ox, dx, hx], [oy, dy, hy], [oz, dz, hz]]) {
    if (Math.abs(d) < 1e-9) {
      if (o < -h || o > h) return null;
      continue;
    }
    let t0 = (-h - o) / d, t1 = (h - o) / d;
    if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; }
    if (t0 > tmin) tmin = t0;
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

/**
 * Pick the best building hit by an island-local ray and/or ground hit point (localX, localZ).
 * Handles tall buildings via 3D OBB ray intersection, falling back to 2D footprint containment.
 */
export function pickBuilding(buildings, localX, localZ, rayLocal = null, groundY = 0, pad = 0.004) {
  if (!Array.isArray(buildings) || !buildings.length) return null;
  // 1. 3D ray-OBB hits (closest to camera first — handles tall buildings cleanly)
  if (rayLocal && [rayLocal.ox, rayLocal.oy, rayLocal.oz, rayLocal.dx, rayLocal.dy, rayLocal.dz].every(finite)) {
    let best = null, bestT = Infinity, bestArea = Infinity;
    for (const b of buildings) {
      const t = rayHitBuilding(b, rayLocal, groundY, pad);
      if (t == null) continue;
      const area = b.w * b.d;
      if (t < bestT - 0.003 || (Math.abs(t - bestT) <= 0.003 && area < bestArea)) {
        best = b; bestT = t; bestArea = area;
      }
    }
    if (best) return best;
  }
  // 2. 2D footprint lookup on the island plane
  if (!finite(localX) || !finite(localZ)) return null;
  let best = null, bestDist = pad, bestArea = Infinity;
  for (const b of buildings) {
    const dist = boxPointDist(buildingBox(b), localX, localZ);
    if (dist > pad) continue;
    const area = b.w * b.d;
    // Prefer points strictly inside; among containing boxes prefer the smallest footprint
    const insideCur = dist <= 0, insideBest = best != null && bestDist <= 0;
    if (!best
      || (insideCur && !insideBest)
      || (insideCur && insideBest && area < bestArea)
      || (!insideCur && !insideBest && (dist < bestDist - 1e-5 || (Math.abs(dist - bestDist) <= 1e-5 && area < bestArea)))) {
      best = b; bestDist = dist; bestArea = area;
    }
  }
  return best;
}

/** Snap island-local coordinates to a clean grid (default 0.01 = 10 mm). */
export function snapToGrid(x, z, step = 0.01) {
  const s = finite(step) && step > 0 ? step : 0.01;
  return {
    x: Math.round((finite(x) ? x : 0) / s) * s,
    z: Math.round((finite(z) ? z : 0) / s) * s,
  };
}

/**
 * Validate whether a candidate building box `{ x, z, w, d, yaw }` can be placed on `layout`.
 * Rejects water/coastline overhang, ponds, plaza center, streets/dock roads, and overlapping buildings.
 * `ignorePlacementIndex` / `ignorePlotKey` allow moving an existing building without colliding with itself.
 */
export function checkPlacementValid(L, candidate, { ignorePlacementIndex = null, ignorePlotKey = null, margin = 0.001 } = {}) {
  if (!L || L.kind === "raft" || !candidate || ![candidate.x, candidate.z, candidate.w, candidate.d].every(finite)) {
    return { ok: false, reason: "water", label: "这里不能建造" };
  }
  const B = buildingBox(candidate);
  const samples = boxSamples(B);

  // 1. Water / island coast boundary & blueprint radial clamp
  const maxR = 0.3 * (L.spec?.size ?? 1);
  for (const [px, pz] of samples) {
    if (typeof L.inside === "function" && !L.inside(px, pz, 0.004)) {
      return { ok: false, reason: "water", label: "不能放在海里或超出海岸" };
    }
    if (Math.hypot(px, pz) > maxR) {
      return { ok: false, reason: "water", label: "超出岛屿建造范围" };
    }
  }

  // 2. Pond
  if (typeof L.shape?.inPond === "function") {
    for (const [px, pz] of samples) {
      if (L.shape.inPond(px, pz, 0.004)) {
        return { ok: false, reason: "pond", label: "不能放在池塘里" };
      }
    }
  }

  // 3. Plaza center / flagpole
  if (boxPointDist(B, 0, 0) < (L.plazaR ?? 0.04) + 0.002) {
    return { ok: false, reason: "plaza", label: "不能挡住中心广场" };
  }

  // 4. Streets / roads and dock approach
  const streets = L.streets ?? L.plan?.kept ?? [];
  for (const st of streets) {
    if (!Array.isArray(st?.pts) || st.pts.length < 2) continue;
    const lim = (st.w ?? 0.03) / 2 + 0.001;
    for (let i = 0; i + 1 < st.pts.length; i++) {
      if (boxSegDist(B, st.pts[i], st.pts[i + 1]) < lim) {
        return { ok: false, reason: "road", label: "不能压在道路上" };
      }
    }
  }
  if (L.dock && finite(L.dockA)) {
    const ca = Math.cos(L.dockA), sa = Math.sin(L.dockA);
    const dw = (L.dock.width ?? 0.03) / 2 + 0.004;
    const r0 = L.loopR ?? 0.04, r1 = L.dock.to ?? (L.r ?? 0.2);
    if (boxSegDist(B, [ca * r0, sa * r0], [ca * r1, sa * r1]) < dw) {
      return { ok: false, reason: "road", label: "不能堵住码头通路" };
    }
  }

  // 5. Existing buildings (houses, fillers, leisure, stations, props, extraLots)
  const existing = collectBuildings(L);
  for (const b of existing) {
    if (ignorePlotKey && b.plotKey === ignorePlotKey) continue;
    if (ignorePlacementIndex != null && b.placementIndex === ignorePlacementIndex) continue;
    if (boxesOverlap(B, buildingBox(b), margin)) {
      return { ok: false, reason: "building", label: `与「${b.name}」重叠` };
    }
  }

  return { ok: true, reason: null, label: "可以放置" };
}

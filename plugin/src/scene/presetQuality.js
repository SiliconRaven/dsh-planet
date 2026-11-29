/**
 * Shared preset quality-gate evaluator used by both test/preset-quality.test.js and dev/presets-gallery.html.
 * Measures every island against the 8 hard quality criteria:
 *   1. Zero buildings overlapping streets (dist to street centerline >= st.w / 2)
 *   2. Zero building-to-building overlaps
 *   3. Template model placement >= 95% (any skip recorded with reason)
 *   4. Empty land <= 15% (excluding designed plazas, parks, yards)
 *   5. Exact home count matching conversation count
 *   6. Full walkability (spotProblem === null and routeOn reaches from plaza)
 *   7. Zero generic fallback blocks / placeholders
 *   8. Silhouette matches preset.shape
 */
import { housesOf } from "../shared/growth.js";
import { PALETTES } from "../shared/styles.js";
import { routeOn, spotProblem } from "./islands.js";
import { boxPointDist, boxSegDist, boxesOverlap, lotBox, polyDist } from "./plan.js";

export const QUALITY_SIZES = Object.freeze([1.0, 1.6, 2.2, 2.8]);
export const QUALITY_LEVELS = Object.freeze([1, 3, 6]);
export const QUALITY_SEEDS = Object.freeze([42, 137]);

/** Conversation count appropriate for an island size tier. */
export function residentsForSize(size) {
  if (size <= 1.2) return 4;
  if (size <= 1.8) return 10;
  if (size <= 2.4) return 18;
  return 28;
}

/** Build a canonical preset island fixture for testing or gallery rendering. */
export function makePresetIsland(preset, { size = 1.6, level = 6, seed = 42, residents = null } = {}) {
  const n = residents ?? residentsForSize(size);
  const nHomes = housesOf(n);
  const palLen = PALETTES[preset.houseStyle]?.length || 1;
  return {
    id: `preset:${preset.id}:s${size}:lv${level}:sd${seed}`,
    name: preset.name,
    kind: "workspace",
    residents: n,
    seed: ((seed * 2654435761) >>> 0) ^ (preset.id.length * 131),
    slot: 0,
    group: null,
    growth: {
      size,
      level,
      lively: true,
      houses: Array.from({ length: nHomes }, (_, i) => ({
        floors: level <= 1 ? 1 : Math.min(level >= 5 ? 3 : 2, 1 + ((seed + i) % 3)),
      })),
      specialty: [
        { kind: "workshop", share: 0.45 },
        { kind: "library", share: 0.35 },
      ],
    },
    style: {
      biome: preset.biome,
      houseStyle: preset.houseStyle,
      terrain: preset.terrain,
      shape: preset.shape,
      palette: seed % palLen,
      extras: [...(preset.extras ?? [])],
      preset: preset.id,
      custom: false,
    },
  };
}

/** Oriented bounding box of a placed building { x, z, yaw, w, d }. */
export function buildingBox(b) {
  return lotBox({
    x: b.x,
    z: b.z,
    fx: Math.sin(b.yaw),
    fz: Math.cos(b.yaw),
    w: b.w,
    d: b.d,
  });
}

const ROAD_NAMES = { main: "主街", street: "街道", lane: "小巷", ring: "环路", rail: "轨道", path: "步道" };

/** Whether a filler intentionally spans across a road or canal (wall city-gate or canal bridge). */
function isIntentionalSpan(f) {
  return f.id === "canal-bridge" || (f.id === "castle-gate" && !!f.wallPiece);
}

/** Whether a filler is an explicit plaza.center anchor standing inside the central plaza. */
function isPlazaCenterAnchor(f, L) {
  if (!f) return false;
  const explicit = f.anchorAt === "plaza.center" || (!!f.landmark && Math.hypot(f.x, f.z) < 0.01);
  if (!explicit) return false;
  const px = L?.plan?.plaza?.x ?? 0;
  const pz = L?.plan?.plaza?.z ?? 0;
  const pr = Math.max(L?.plazaR ?? 0.05, L?.loopR ?? 0.05) + 0.03;
  return Math.hypot(f.x - px, f.z - pz) <= pr;
}

/** Compute rotated 3D AABB (in mm) for one block part (Three.js Euler XYZ order: Z -> Y -> X). */
function partAabbMm(part) {
  if (!part || !Array.isArray(part.size) || part.size.length !== 3) return null;
  const [sx, sy, sz] = part.size;
  if (![sx, sy, sz].every((n) => Number.isFinite(n) && n > 0)) return null;
  const pos = Array.isArray(part.pos) && part.pos.length === 3 && part.pos.every(Number.isFinite) ? part.pos : [0, 0, 0];
  const rot = Array.isArray(part.rot) && part.rot.length === 3 && part.rot.every(Number.isFinite) ? part.rot : [0, 0, 0];
  const cx = Math.cos(rot[0]), snx = Math.sin(rot[0]);
  const cy = Math.cos(rot[1]), sny = Math.sin(rot[1]);
  const cz = Math.cos(rot[2]), snz = Math.sin(rot[2]);
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const dx of [-hx, hx]) {
    for (const dy of [-hy, hy]) {
      for (const dz of [-hz, hz]) {
        const x1 = dx * cz - dy * snz, y1 = dx * snz + dy * cz, z1 = dz;
        const x2 = x1 * cy + z1 * sny, y2 = y1, z2 = -x1 * sny + z1 * cy;
        const x3 = x2 + pos[0];
        const y3 = y2 * cx - z2 * snx + pos[1];
        const z3 = y2 * snx + z2 * cx + pos[2];
        if (x3 < minX) minX = x3; if (x3 > maxX) maxX = x3;
        if (y3 < minY) minY = y3; if (y3 > maxY) maxY = y3;
        if (z3 < minZ) minZ = z3; if (z3 > maxZ) maxZ = z3;
      }
    }
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/**
 * Inspect a block model's part geometry (in mm) for common AI modeling mistakes:
 * floating base, sunken base, off-center origin, parts extending past declared footprint,
 * and unsupported floating sub-parts.
 */
export function checkBlockModelGeometry(parts, { id = "model", name = null, declaredSize = null } = {}) {
  if (!Array.isArray(parts) || !parts.length) return [];
  const boxes = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < parts.length; i++) {
    const b = partAabbMm(parts[i]);
    if (!b) continue;
    boxes.push({ idx: i, ...b });
    if (b.minX < minX) minX = b.minX; if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY; if (b.maxY > maxY) maxY = b.maxY;
    if (b.minZ < minZ) minZ = b.minZ; if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  if (!boxes.length) return [];

  const reasons = [];
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  if (minY > 2) {
    reasons.push(`底面悬空 ${minY.toFixed(1)}mm（minY > 2mm，应贴着 y=0 地面）`);
  } else if (minY < -4) {
    reasons.push(`底面下沉 ${Math.abs(minY).toFixed(1)}mm（minY=${minY.toFixed(1)} < -4mm）`);
  }

  const offCenterLim = Math.max(6, Math.min(w, d) * 0.3);
  if (Math.hypot(cx, cz) > offCenterLim) {
    reasons.push(`原点偏离水平中心 (${cx.toFixed(1)},${cz.toFixed(1)})mm（超出 ${offCenterLim.toFixed(1)}mm 容差）`);
  }

  if (Array.isArray(declaredSize) && declaredSize.length === 3 && declaredSize.every((n) => Number.isFinite(n) && n > 0)) {
    const [dw, , dd] = declaredSize;
    if (w > dw + 2 || d > dd + 2) {
      reasons.push(`部件超出声明占地 ${Math.round(dw)}×${Math.round(dd)}mm（实际 ${Math.round(w)}×${Math.round(d)}mm）`);
    }
  }

  const floatingParts = [];
  for (let i = 0; i < boxes.length; i++) {
    const p = boxes[i];
    if (p.minY <= 2) continue;
    let supported = false;
    for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue;
      const o = boxes[j];
      if (o.minY >= p.minY) continue;
      if (o.maxY < p.minY - 2) continue;
      if (o.maxX >= p.minX - 2 && o.minX <= p.maxX + 2 && o.maxZ >= p.minZ - 2 && o.minZ <= p.maxZ + 2) {
        supported = true;
        break;
      }
    }
    if (!supported) floatingParts.push(p);
  }
  if (floatingParts.length) {
    const sample = floatingParts.slice(0, 3).map((p) => `#${p.idx}(y=${p.minY.toFixed(1)}mm)`).join("、");
    reasons.push(`含 ${floatingParts.length} 个无支撑悬空部件（${sample}）`);
  }

  if (!reasons.length) return [];
  const label = name && name !== id ? `「${name}」(${id})` : id;
  return [`模型 ${label} 几何异常：${reasons.join("；")}`];
}

function boxCorners(B) {
  return [
    [B.cx + B.ux * B.hu + B.vx * B.hv, B.cz + B.uz * B.hu + B.vz * B.hv],
    [B.cx + B.ux * B.hu - B.vx * B.hv, B.cz + B.uz * B.hu - B.vz * B.hv],
    [B.cx - B.ux * B.hu - B.vx * B.hv, B.cz - B.uz * B.hu - B.vz * B.hv],
    [B.cx - B.ux * B.hu + B.vx * B.hv, B.cz - B.uz * B.hu + B.vz * B.hv],
  ];
}

/** Exact horizontal edge-to-edge gap (island units) between two 2D oriented bounding boxes (0 if overlapping). */
function boxBoxGap(A, B) {
  if (boxesOverlap(A, B, 0)) return 0;
  const ca = boxCorners(A), cb = boxCorners(B);
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    best = Math.min(best, boxSegDist(A, cb[i], cb[(i + 1) % 4]));
    best = Math.min(best, boxSegDist(B, ca[i], ca[(i + 1) % 4]));
  }
  return best;
}

function summarizeAndCheckAiModels(L, { blocks = null, assets = null, bp = null, allBuildings = [], qualityProfile = "default" } = {}) {
  const isDenseCity = qualityProfile === "denseCity";
  const skylineLimit = isDenseCity ? 2.2 : 1.35;
  const crowdPairRatioLim = isDenseCity ? 18 : 8;
  const crowdSingleRatioLim = isDenseCity ? 24 : 10;
  const crowdSingleGapLim = isDenseCity ? 10 : 18;
  const assetById = new Map((Array.isArray(assets) ? assets : []).filter((a) => a?.id).map((a) => [a.id, a]));
  const aiPlaced = [];
  const usedModelMeta = new Map(); // id -> { id, name, declaredSize }

  const registerUsed = (id, name, declaredSize) => {
    if (!id) return;
    const asset = assetById.get(id);
    if (!usedModelMeta.has(id)) {
      usedModelMeta.set(id, {
        id,
        name: asset?.name ?? name ?? id,
        declaredSize: Array.isArray(asset?.size) ? asset.size : declaredSize ?? null,
      });
    }
  };

  for (const h of L.houses ?? []) {
    if (!h.custom?.isAi) continue;
    const id = h.custom.id ?? "custom-house";
    const asset = assetById.get(id);
    const name = asset?.name ?? h.custom.name ?? id;
    const k = Number.isFinite(h.custom.k) ? h.custom.k : 1;
    const decl = Number.isFinite(h.custom.rawW) ? [h.custom.rawW, h.custom.rawH ?? 40, h.custom.rawD] : null;
    registerUsed(id, name, decl);
    aiPlaced.push({
      id, name, role: "house", k,
      w: h.custom.w ?? h.w, d: h.custom.d ?? h.d, h: h.custom.h ?? 0.04,
      x: h.x, z: h.z, yaw: h.yaw ?? 0, zone: h.zone ?? "residential", anchor: false,
      box: buildingBox({ x: h.x, z: h.z, yaw: h.yaw ?? 0, w: h.custom.w ?? h.w, d: h.custom.d ?? h.d }),
    });
  }

  for (const f of L.fillers ?? []) {
    if (!f.isAi) continue;
    const id = f.id ?? "custom-filler";
    const asset = assetById.get(id);
    const name = asset?.name ?? f.name ?? id;
    const k = Number.isFinite(f.k) ? f.k : 1;
    const decl = Number.isFinite(f.rawW) ? [f.rawW, f.rawH ?? 40, f.rawD] : null;
    registerUsed(id, name, decl);
    aiPlaced.push({
      id, name,
      role: f.anchor ? `anchor:${f.anchorAt ?? "custom"}` : `zone:${f.zone ?? "commercial"}`,
      k, w: f.w, d: f.d, h: f.h ?? 0.04,
      x: f.x, z: f.z, yaw: f.yaw ?? 0, zone: f.zone ?? "commercial", anchor: !!f.anchor,
      box: buildingBox(f),
    });
  }

  for (const e of L.extraLots ?? []) {
    if (!e.isAi) continue;
    const id = e.asset ?? e.id ?? "custom-placement";
    const asset = assetById.get(id);
    const name = asset?.name ?? e.name ?? id;
    const k = Number.isFinite(e.k ?? e.scale) ? (e.k ?? e.scale) : 1;
    const decl = Number.isFinite(e.rawW) ? [e.rawW, e.rawH ?? 24, e.rawD] : null;
    registerUsed(id, name, decl);
    aiPlaced.push({
      id, name, role: "placement", k,
      w: e.w, d: e.d, h: e.h ?? 0.024,
      x: e.x, z: e.z, yaw: e.yaw ?? 0, zone: null, anchor: false,
      box: buildingBox(e),
    });
  }

  for (const p of L.props ?? []) {
    if (!p.custom?.isAi) continue;
    const id = p.custom.id ?? `infra:${p.kind}`;
    registerUsed(id, p.custom.name ?? id, Number.isFinite(p.custom.w) ? [p.custom.w, p.custom.h ?? 40, p.custom.d] : null);
  }
  for (const st of L.stations ?? []) {
    if (!st.custom?.isAi) continue;
    const id = st.custom.id ?? `work:${st.kind}`;
    registerUsed(id, st.custom.name ?? id, Number.isFinite(st.custom.w) ? [st.custom.w, st.custom.h ?? 40, st.custom.d] : null);
  }
  for (const v of L.vignettes ?? []) {
    if (!v.custom) continue;
    for (const pt of v.parts ?? []) {
      if (!pt.model?.isAi || pt.pruned) continue;
      const id = pt.modelId ?? pt.model.id;
      registerUsed(id, pt.model.name ?? id, Number.isFinite(pt.model.w) ? [pt.model.w, pt.model.h ?? 20, pt.model.d] : null);
    }
  }

  // Island radius & building height ratio metrics
  const rawRadiusMm = Math.max(1, (L.rN ?? L.r ?? 0.2) * 1000);
  const islandRadiusMm = Math.round(rawRadiusMm);
  const storeyU = L.S?.storey ?? 0.0576;
  const roofU = L.S?.house?.roof ?? 0.034;
  let maxBuildingMm = 0;
  const heightOf = (item) => {
    const b = item.b;
    if (item.kind === "home") {
      if (Number.isFinite(b?.custom?.h)) return b.custom.h * 1000;
      return ((b?.floors ?? 1) * storeyU + roofU) * 1000;
    }
    if (Number.isFinite(b?.h)) return b.h * 1000;
    return 30;
  };
  for (const item of allBuildings) {
    const hm = heightOf(item);
    if (hm > maxBuildingMm) maxBuildingMm = hm;
  }
  let maxCustomHeightMm = 0;
  let tallestCustom = null;
  for (const item of aiPlaced) {
    const hm = item.h * 1000;
    if (hm > maxCustomHeightMm) { maxCustomHeightMm = hm; tallestCustom = item; }
    if (hm > maxBuildingMm) maxBuildingMm = hm;
  }
  const maxHeightRatio = Math.round((maxBuildingMm / rawRadiusMm) * 100) / 100;

  // Build concise modelSummary grouped by (id, role)
  const summaryMap = new Map();
  for (const item of aiPlaced) {
    const key = `${item.id}|${item.role}`;
    const wMm = Math.round(item.w * 1000);
    const hMm = Math.round(item.h * 1000);
    const dMm = Math.round(item.d * 1000);
    let rec = summaryMap.get(key);
    if (!rec) {
      rec = {
        id: item.id, name: item.name, role: item.role, count: 0,
        minScale: item.k, maxScale: item.k, finalMm: [wMm, hMm, dMm],
        finalW: wMm, finalD: dMm, finalH: hMm,
      };
      summaryMap.set(key, rec);
    }
    rec.count++;
    if (item.k < rec.minScale) {
      rec.minScale = item.k;
      rec.finalMm = [wMm, hMm, dMm];
      rec.finalW = wMm;
      rec.finalD = dMm;
      rec.finalH = hMm;
    }
    if (item.k > rec.maxScale) rec.maxScale = item.k;
  }
  const modelSummary = [...summaryMap.values()].map((r) => {
    const sMin = Math.round(r.minScale * 100) / 100;
    const sMax = Math.round(r.maxScale * 100) / 100;
    return {
      ...r,
      minScale: sMin,
      maxScale: sMax,
      scaleMin: sMin,
      scaleMax: sMax,
    };
  });

  if (!aiPlaced.length && !usedModelMeta.size) {
    return {
      scaleWarnings: [], clusterWarnings: [], geometryIssues: [],
      skylineWarnings: [], crowdingWarnings: [],
      islandRadiusMm, maxBuildingMm: Math.round(maxBuildingMm), maxCustomHeightMm: 0, maxHeightRatio,
      modelSummary,
    };
  }

  // a) Severe downscaling (k < 0.55) on any placed custom AI building/house/anchor
  const worstScaleById = new Map();
  for (const item of aiPlaced) {
    if (item.k >= 0.55) continue;
    const prev = worstScaleById.get(item.id);
    if (!prev || item.k < prev.k) worstScaleById.set(item.id, item);
  }
  const scaleWarnings = [];
  for (const item of worstScaleById.values()) {
    const label = item.name && item.name !== item.id ? `「${item.name}」(${item.id})` : item.id;
    const wMm = Math.round(item.w * 1000), dMm = Math.round(item.d * 1000), hMm = Math.round(item.h * 1000);
    scaleWarnings.push(`模型 ${label} 缩放过小（×${item.k.toFixed(2)}，最终 ${wMm}×${dMm}×${hMm}mm），门洞可能矮于 36mm 小人，请按地块尺寸重新设计或调小模型底面`);
  }

  // b) Excessive same-model clustering in a zone with >= 4 custom AI buildings
  const clusterWarnings = [];
  const byZone = new Map();
  for (const item of aiPlaced) {
    if (item.anchor || !item.zone || item.role === "house" || item.role === "placement") continue;
    let list = byZone.get(item.zone);
    if (!list) { list = []; byZone.set(item.zone, list); }
    list.push(item);
  }
  for (const [zone, list] of byZone.entries()) {
    if (list.length < 4) continue;
    const counts = new Map();
    const byModel = new Map();
    for (const item of list) {
      counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
      let arr = byModel.get(item.id);
      if (!arr) { arr = []; byModel.set(item.id, arr); }
      arr.push(item);
    }
    const poolLen = bp?.plan?.zones?.[zone]?.pool?.length ?? 0;
    const multiPool = poolLen > 1 || counts.size > 1;
    for (const [id, arr] of byModel.entries()) {
      const sample = arr[0];
      const label = sample.name && sample.name !== id ? `「${sample.name}」(${id})` : id;
      if (arr.length >= 7) {
        clusterWarnings.push(`分区 ${zone} 中模型 ${label} 重复出现 ${arr.length} 次，建议增加模型池变体或设置 max 上限`);
        continue;
      }
      if (multiPool && arr.length >= 5) {
        // Compute largest spatial cluster (connected component within 0.14) and longest consecutive run
        const seen = new Uint8Array(arr.length);
        let maxCluster = 0;
        for (let i = 0; i < arr.length; i++) {
          if (seen[i]) continue;
          seen[i] = 1;
          const q = [i];
          let comp = 0;
          while (q.length) {
            const cur = q.pop();
            comp++;
            for (let j = 0; j < arr.length; j++) {
              if (!seen[j] && Math.hypot(arr[cur].x - arr[j].x, arr[cur].z - arr[j].z) <= 0.14) {
                seen[j] = 1;
                q.push(j);
              }
            }
          }
          if (comp > maxCluster) maxCluster = comp;
        }
        let maxRun = 0, run = 0;
        for (const item of list) {
          if (item.id === id) { run++; if (run > maxRun) maxRun = run; }
          else run = 0;
        }
        const clustered = Math.max(maxCluster, maxRun);
        if (clustered >= 5) {
          clusterWarnings.push(`分区 ${zone} 中模型 ${label} 连续扎堆出现 ${clustered} 次（同池有多个模型）`);
        }
      }
    }
  }

  // c) Block model geometry issues (when blocks map is passed)
  const geometryIssues = [];
  if (blocks && typeof blocks.get === "function") {
    for (const meta of usedModelMeta.values()) {
      const parts = blocks.get(meta.id);
      if (!Array.isArray(parts) || !parts.length) continue;
      geometryIssues.push(...checkBlockModelGeometry(parts, meta));
    }
  }

  // d) Skyline height ratio check for custom AI models (warn if tallest custom building > skylineLimit × islandRadiusMm)
  const skylineWarnings = [];
  if (tallestCustom && maxCustomHeightMm > skylineLimit * rawRadiusMm) {
    const ratio = (maxCustomHeightMm / rawRadiusMm).toFixed(2);
    const label = tallestCustom.name && tallestCustom.name !== tallestCustom.id ? `「${tallestCustom.name}」(${tallestCustom.id})` : tallestCustom.id;
    skylineWarnings.push(`tall-skyline: 最高自制楼 ${label} 高 ${Math.round(maxCustomHeightMm)}mm，超过岛半径 ${islandRadiusMm}mm 的 ${skylineLimit} 倍（${ratio}）`);
  }

  // e) Crowding / facade occlusion check for tall custom AI buildings (BOTH buildings must be >= 120mm tall;
  // small props like 33mm trees, 20mm benches, or 45mm subway entrances never trigger tall-building crowding!)
  const crowdingWarnings = [];
  const tallCustom = aiPlaced.filter((a) => a.h * 1000 >= 120);
  if (tallCustom.length) {
    const neighbors = allBuildings
      .map((item) => ({
        id: item.id,
        x: Number.isFinite(item.b?.x) ? item.b.x : item.box.cx,
        z: Number.isFinite(item.b?.z) ? item.b.z : item.box.cz,
        hMm: heightOf(item),
        box: item.box,
        ref: item.b,
      }))
      .filter((nb) => nb.hMm >= 120);
    const extremeItems = [];
    const tightPairs = [];
    const seenPairs = new Set();
    for (const a of tallCustom) {
      const hA = a.h * 1000;
      let minGapMm = Infinity;
      let nearest = null;
      for (let ni = 0; ni < neighbors.length; ni++) {
        const nb = neighbors[ni];
        if (Math.hypot(nb.x - a.x, nb.z - a.z) < 1e-5 && Math.abs(nb.hMm - hA) < 1) continue;
        const gapMm = boxBoxGap(a.box, nb.box) * 1000;
        if (gapMm < minGapMm) { minGapMm = gapMm; nearest = nb; }
        const pairRatio = Math.min(hA, nb.hMm) / Math.max(gapMm, 1);
        if (pairRatio > crowdPairRatioLim && gapMm < 45) {
          const pKey = [
            `${a.x.toFixed(3)},${a.z.toFixed(3)}`,
            `${nb.x.toFixed(3)},${nb.z.toFixed(3)}`,
          ].sort().join("|");
          if (!seenPairs.has(pKey)) {
            seenPairs.add(pKey);
            tightPairs.push({ a, nb, hA, hB: nb.hMm, gapMm, ratio: pairRatio });
          }
        }
      }
      if (nearest && minGapMm < crowdSingleGapLim && hA / Math.max(minGapMm, 1) > crowdSingleRatioLim) {
        extremeItems.push({ a, nearest, hA, hB: nearest.hMm, gapMm: minGapMm, ratio: hA / Math.max(minGapMm, 1) });
      }
    }
    extremeItems.sort((p, q) => q.ratio - p.ratio);
    for (const item of extremeItems.slice(0, 3)) {
      const label = item.a.name && item.a.name !== item.a.id ? `「${item.a.name}」(${item.a.id})` : item.a.id;
      crowdingWarnings.push(
        `建筑过密遮挡：${label} @(${item.a.x.toFixed(3)},${item.a.z.toFixed(3)}) 高 ${Math.round(item.hA)}mm 与邻居 ${item.nearest.id} @(${item.nearest.x.toFixed(3)},${item.nearest.z.toFixed(3)})（高 ${Math.round(item.hB)}mm）间距仅 ${Math.round(item.gapMm)}mm（高距比 ${item.ratio.toFixed(1)}）`,
      );
    }
    if (!crowdingWarnings.length && tightPairs.length >= 2) {
      tightPairs.sort((p, q) => q.ratio - p.ratio);
      const sample = tightPairs.slice(0, 2).map((p) =>
        `${p.a.id}@(${p.a.x.toFixed(3)},${p.a.z.toFixed(3)},${Math.round(p.hA)}mm)↔${p.nb.id}@(${p.nb.x.toFixed(3)},${p.nb.z.toFixed(3)},${Math.round(p.hB)}mm) 间距 ${Math.round(p.gapMm)}mm`,
      ).join("；");
      crowdingWarnings.push(`建筑过密遮挡：有 ${tightPairs.length} 对相邻高楼高距比 > ${crowdPairRatioLim}（如 ${sample}）`);
    }
  }

  return {
    scaleWarnings, clusterWarnings, geometryIssues, skylineWarnings, crowdingWarnings,
    islandRadiusMm, maxBuildingMm: Math.round(maxBuildingMm), maxCustomHeightMm: Math.round(maxCustomHeightMm), maxHeightRatio,
    modelSummary,
  };
}

/** Evaluate all quality-gate metrics for a single laid-out island. */
export function evaluateIslandQuality(isl, L, preset = null, { checkWalk = true, blocks = null, assets = null, bp = null, qualityProfile = null } = {}) {
  const homes = L.houses ?? [];
  const fillers = L.fillers ?? [];
  const cityTowers = L.cityTowers ?? [];
  const streets = L.streets ?? [];

  const allBuildings = [
    ...homes.map((h) => ({ kind: "home", id: `home:${h.i}`, b: h, box: buildingBox(h), span: false })),
    ...fillers.map((f, i) => ({
      kind: "filler", id: f.id ?? `filler:${i}`, b: f, box: buildingBox(f),
      span: isIntentionalSpan(f) || isPlazaCenterAnchor(f, L),
    })),
    ...cityTowers.map((t, i) => ({ kind: "cityTower", id: t.name ?? `tower:${i}`, b: t, box: buildingBox(t), span: false })),
    // models an AI placed (blueprint placements: solid like a building; a block model's standing parts)
    ...(L.extraLots ?? []).flatMap((e, i) => (e.solids ?? [e]).map((r, k) => ({
      kind: "placed", id: `placed:${e.asset ?? e.builtin ?? i}${e.solids ? `#${k}` : ""}`, b: r, box: buildingBox(r), span: false,
    }))),
  ];

  // 1. Road overlap check: distance from building footprint to every street centerline >= st.w / 2
  const onRoadDetails = [];
  for (const item of allBuildings) {
    if (item.span) continue;
    for (let si = 0; si < streets.length; si++) {
      const st = streets[si];
      if (!st.pts || st.pts.length < 2) continue;
      let md = Infinity;
      for (let i = 0; i + 1 < st.pts.length; i++) {
        md = Math.min(md, boxSegDist(item.box, st.pts[i], st.pts[i + 1]));
      }
      if (md < st.w / 2 - 0.0005) {
        const overlapMm = Math.max(1, Math.round((st.w / 2 - md) * 1000));
        const roadName = ROAD_NAMES[st.kind] ?? st.kind ?? "道路";
        const bx = Number.isFinite(item.b?.x) ? item.b.x : item.box.cx;
        const bz = Number.isFinite(item.b?.z) ? item.b.z : item.box.cz;
        onRoadDetails.push(`${item.id} @(${bx.toFixed(3)},${bz.toFixed(3)}) 压在 R${si}(${roadName}) 上 ${overlapMm}mm`);
        break;
      }
    }
  }

  // 2. Building-to-building overlap check
  const overlapDetails = [];
  for (let i = 0; i < allBuildings.length; i++) {
    for (let j = i + 1; j < allBuildings.length; j++) {
      if (boxesOverlap(allBuildings[i].box, allBuildings[j].box, -0.001)) {
        const A = allBuildings[i], B = allBuildings[j];
        const ax = Number.isFinite(A.b?.x) ? A.b.x : A.box.cx;
        const az = Number.isFinite(A.b?.z) ? A.b.z : A.box.cz;
        const bx = Number.isFinite(B.b?.x) ? B.b.x : B.box.cx;
        const bz = Number.isFinite(B.b?.z) ? B.b.z : B.box.cz;
        overlapDetails.push(`${A.id} @(${ax.toFixed(3)},${az.toFixed(3)}) <> ${B.id} @(${bx.toFixed(3)},${bz.toFixed(3)})`);
      }
    }
  }

  // 3. Template model placement ratio
  const tplRep = L.templateReport ?? null;
  const templateExpected = tplRep ? tplRep.expected : 0;
  const templatePlaced = tplRep ? tplRep.placed : 0;
  const templateSkipped = tplRep ? tplRep.skipped : [];
  const templateRatio = templateExpected > 0 ? templatePlaced / templateExpected : 1;

  // 4. Empty wasteland ratio (sample walkable land on 25 mm grid; exclude designed plazas/parks/yards)
  const step = 0.025;
  const m = L.shape?.maxEdge ?? L.r ?? 0.3;
  const designed = [
    { x: 0, z: 0, r: (L.loopR ?? 0.05) + 0.055 },
    ...(L.designedSpaces ?? []),
    ...(L.yard ? [{ x: L.yard.x, z: L.yard.z, r: (L.yard.rad ?? 0.045) + 0.055 }] : []),
    ...(L.plan?.district ? [{ x: L.plan.district.x, z: L.plan.district.z, r: (L.plan.district.r ?? 0.08) + 0.04 }] : []),
  ];
  const trees = L.trees ?? [];
  const visibleProps = (L.props ?? []).filter((p) => !p.hidden);
  const stations = L.stations ?? [];
  const leisure = L.leisure ?? [];

  let landPts = 0, emptyPts = 0;
  for (let gx = -m; gx <= m; gx += step) {
    for (let gz = -m; gz <= m; gz += step) {
      if (!L.inside(gx, gz, 0.010)) continue;
      landPts++;
      let covered = false;
      for (const ds of designed) {
        if (Math.hypot(gx - ds.x, gz - ds.z) <= ds.r) { covered = true; break; }
      }
      if (!covered) {
        for (const it of allBuildings) {
          if (boxPointDist(it.box, gx, gz) <= 0.072) { covered = true; break; }
        }
      }
      if (!covered) {
        for (const st of streets) {
          if (polyDist(gx, gz, st.pts) <= st.w * 0.5 + 0.062) { covered = true; break; }
        }
      }
      if (!covered && L.canal?.pts) {
        if (polyDist(gx, gz, L.canal.pts) <= (L.canal.w ?? 0.04) * 0.5 + 0.060) covered = true;
      }
      if (!covered) {
        for (const t of trees) {
          if (Math.hypot(gx - t.x, gz - t.z) <= 0.074) { covered = true; break; }
        }
      }
      if (!covered) {
        for (const p of visibleProps) {
          if (Math.hypot(gx - p.x, gz - p.z) <= (p.rad ?? 0.012) + 0.068) { covered = true; break; }
        }
      }
      if (!covered) {
        for (const st of stations) {
          if (st.blocks?.some((b) => Math.hypot(gx - b.x, gz - b.z) <= b.rad + 0.065)) { covered = true; break; }
        }
      }
      if (!covered) {
        for (const g of leisure) {
          if (Math.hypot(gx - g.x, gz - g.z) <= 0.070) { covered = true; break; }
        }
      }
      if (!covered) emptyPts++;
    }
  }
  const emptyRatio = landPts > 0 ? emptyPts / landPts : 0;

  // 5. Exact home count
  const expectedHomes = isl.growth?.houses?.length ?? 0;
  const homesOk = homes.length === expectedHomes;

  // 6. Walkability check (all doors, dock spots, station slots, leisure slots)
  const walkDetails = [];
  if (checkWalk && L.loop?.length) {
    const start = L.loop[0];
    const assetNameMap = new Map(
      (Array.isArray(assets) ? assets : [])
        .filter((a) => a && typeof a.id === "string" && typeof a.name === "string" && a.name)
        .map((a) => [a.id, a.name]),
    );
    const fmtMmPt = (x, z) => `(${Math.round(x * 1000)}, ${Math.round(z * 1000)})`;
    const spotTitle = (label) => {
      if (label === "dock") return "码头";
      if (label.startsWith("door:")) return `住宅#${label.slice(5)} 门口`;
      if (label.startsWith("st:")) return `工位(${label.slice(3)})`;
      if (label.startsWith("leisure:")) return `休闲位(${label.slice(8)})`;
      return label;
    };
    const buildingTag = (item) => {
      const b = item.b ?? {};
      if (item.kind === "home") {
        const cn = b.custom?.name || (b.custom?.id ? assetNameMap.get(b.custom.id) : null);
        const lk = b.lotKey ? `[${b.lotKey}]` : "";
        return cn ? `「${cn}」(住宅#${b.i})${lk}` : `住宅#${b.i}${lk}`;
      }
      if (item.kind === "cityTower") {
        return `城市楼${b.lotKey ? `[${b.lotKey}]` : ""}`;
      }
      const rawId = b.asset ?? b.id ?? item.id;
      const nm = b.name || assetNameMap.get(rawId) || null;
      const lk = b.lotKey ? `[${b.lotKey}]` : "";
      if (nm && nm !== rawId) return `「${nm}」${lk}`;
      return `${rawId}${lk}`;
    };
    const pointSegDist = (px, pz, a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
      if (l2 < 1e-12) return Math.hypot(px - a[0], pz - a[1]);
      const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
      return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
    };
    const nearestRoadTarget = (pt) => {
      let bestD = Math.hypot(pt[0], pt[1]);
      let best = [0, 0];
      for (const st of streets) {
        for (let i = 0; i + 1 < (st.pts?.length ?? 0); i++) {
          const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
          const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
          const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((pt[0] - ax) * dx + (pt[1] - az) * dz) / l2)) : 0;
          const qx = ax + dx * t, qz = az + dz * t;
          const d = Math.hypot(pt[0] - qx, pt[1] - qz);
          if (d > 0.008 && d < bestD) { bestD = d; best = [qx, qz]; }
        }
      }
      return best;
    };
    const diagnoseWalk = (pt, label, reason, probePt = null) => {
      const refPt = probePt ?? pt;
      const segEnd = nearestRoadTarget(pt);
      const candidates = [];
      for (const item of allBuildings) {
        const b = item.b;
        const bx = Number.isFinite(b?.x) ? b.x : item.box.cx;
        const bz = Number.isFinite(b?.z) ? b.z : item.box.cz;
        const dSpot = boxPointDist(item.box, refPt[0], refPt[1]);
        const dSeg = boxSegDist(item.box, pt, segEnd);
        const dPlaza = boxSegDist(item.box, pt, start);
        const clear = Math.min(dSpot, dSeg, dPlaza);
        if (clear <= 0.12) {
          candidates.push({ clear, text: `${buildingTag(item)} ${fmtMmPt(bx, bz)}（净距 ${Math.max(0, Math.round(clear * 1000))}mm）` });
        }
      }
      for (const st of stations) {
        let best = Infinity;
        for (const bl of st.blocks ?? []) {
          const d1 = Math.max(0, Math.hypot(refPt[0] - bl.x, refPt[1] - bl.z) - bl.rad);
          const d2 = Math.max(0, pointSegDist(bl.x, bl.z, pt, segEnd) - bl.rad);
          if (d1 < best) best = d1;
          if (d2 < best) best = d2;
        }
        if (best <= 0.12) {
          candidates.push({ clear: best, text: `专长建筑(${st.kind}) ${fmtMmPt(st.x, st.z)}（净距 ${Math.max(0, Math.round(best * 1000))}mm）` });
        }
      }
      const waters = [
        ...(Array.isArray(L.customWater) ? L.customWater : []),
        ...(L.canal?.pts && !(L.customWater?.length) ? [{ kind: "canal", pts: L.canal.pts, w: L.canal.w ?? 0.04 }] : []),
      ];
      for (const wt of waters) {
        if (!Array.isArray(wt.pts) || wt.pts.length < 2) continue;
        const hw = (wt.w ?? 0.04) * 0.5;
        let best = Math.max(0, polyDist(refPt[0], refPt[1], wt.pts) - hw);
        for (const f of [0.25, 0.5, 0.75]) {
          const mx = pt[0] + (segEnd[0] - pt[0]) * f;
          const mz = pt[1] + (segEnd[1] - pt[1]) * f;
          const dm = Math.max(0, polyDist(mx, mz, wt.pts) - hw);
          if (dm < best) best = dm;
        }
        if (best <= 0.12) {
          const mid = wt.pts[Math.floor(wt.pts.length / 2)];
          candidates.push({ clear: best, text: `水系(${wt.kind ?? "river"}) ${fmtMmPt(mid[0], mid[1])}（净距 ${Math.max(0, Math.round(best * 1000))}mm）` });
        }
      }
      candidates.sort((a, b) => a.clear - b.clear);
      const top = [];
      const seen = new Set();
      for (const c of candidates) {
        if (seen.has(c.text)) continue;
        seen.add(c.text);
        top.push(c.text);
        if (top.length >= 2) break;
      }
      const title = spotTitle(label);
      const coords = fmtMmPt(pt[0], pt[1]);
      const isWater = /in the water/i.test(String(reason));
      if (isWater) {
        if (top.length) {
          return `${title}不可达 ${coords}：落点过于贴近海岸线/入水（${reason}），且被 ${top.join("、")} 挡住通道`;
        }
        return `${title}落点入水 ${coords}（${reason}）：${label === "dock" ? "码头位置过于贴近海岸线或被岸边挤入海中" : "点位过于贴近海岸线或超出陆地边缘"}`;
      }
      if (top.length) {
        return `${title}不可达 ${coords}：被 ${top.join("、")} 挡住通道`;
      }
      return `${title}不可达 ${coords}（${reason === "unreachable" ? "没有可行通道" : reason}）`;
    };
    const checkPt = (pt, label) => {
      const prob = spotProblem(L, pt[0], pt[1]);
      if (prob) { walkDetails.push(diagnoseWalk(pt, label, prob, pt)); return; }
      const rt = routeOn(L, start, [pt[0], pt[1]]);
      if (!rt || !rt.length) { walkDetails.push(diagnoseWalk(pt, label, "unreachable", pt)); return; }
      let [x, z] = start;
      for (const [nx, nz] of rt) {
        const seg = Math.hypot(nx - x, nz - z);
        const steps = Math.max(1, Math.ceil(seg / 0.002));
        for (let i = 1; i <= steps; i++) {
          const px = x + ((nx - x) * i) / steps, pz = z + ((nz - z) * i) / steps;
          if (Math.hypot(px - pt[0], pz - pt[1]) < 0.012) continue;
          const sp = spotProblem(L, px, pz);
          if (sp) { walkDetails.push(diagnoseWalk(pt, label, `blocked (${sp})`, [px, pz])); return; }
        }
        x = nx; z = nz;
      }
    };
    for (const h of homes) checkPt(h.door, `door:${h.i}`);
    for (const d of (L.spots?.dock ?? []).slice(-1)) checkPt(d, "dock");
    for (const st of stations) for (const sl of st.slots ?? []) checkPt(sl, `st:${st.kind}`);
    for (const g of leisure) for (const sl of g.slots ?? []) checkPt(sl, `leisure:${g.id}`);
  }

  // 7. Zero generic fallback blocks / placeholders
  const genericBlocks = fillers.filter((f) => (!f.model && typeof f.build !== "function") || !!f.placeholder).length;

  // 8. Shape matches preset
  const shapeOk = !preset?.shape || L.shape?.silhouette === preset.shape;

  // 9. AI custom model sanity, geometry, skyline & crowding checks (soft warnings — do NOT fail pass!)
  const effProfile = qualityProfile ?? bp?.qualityProfile ?? isl?.blueprint?.current?.qualityProfile ?? "default";
  const {
    scaleWarnings, clusterWarnings, geometryIssues, skylineWarnings, crowdingWarnings,
    islandRadiusMm, maxBuildingMm, maxCustomHeightMm, maxHeightRatio, modelSummary,
  } = summarizeAndCheckAiModels(L, { blocks, assets, bp, allBuildings, qualityProfile: effProfile });
  const droppedTemplateWarnings = Array.isArray(L.droppedTemplateItems)
    ? L.droppedTemplateItems.map((d) => d.warning).filter(Boolean)
    : [];
  const warnings = [...scaleWarnings, ...clusterWarnings, ...geometryIssues, ...skylineWarnings, ...crowdingWarnings, ...droppedTemplateWarnings];

  const templateOk = !L.templateMode || L.customTemplateMode || (templateRatio >= 0.95 && templateSkipped.every((s) => typeof s.reason === "string" && s.reason.length > 0));
  const errors = [];
  if (onRoadDetails.length > 0) errors.push(`${onRoadDetails.length} 栋楼压在路上（${onRoadDetails.slice(0, 3).join("；")}）`);
  if (overlapDetails.length > 0) errors.push(`${overlapDetails.length} 处楼互相重叠（${overlapDetails.slice(0, 3).map((s) => s.replace(" <> ", " 和 ")).join("；")}）`);
  if (!templateOk) errors.push(`模板里的楼只放下了 ${templatePlaced}/${templateExpected}`);
  if (emptyRatio > 0.15) errors.push(`空地约 ${Math.round(emptyRatio * 100)}%（内置预设不超过 15%）`);
  if (!homesOk) errors.push(`住宅 ${homes.length} 栋，应有 ${expectedHomes} 栋（每栋都要放得下）`);
  if (walkDetails.length > 0) errors.push(`${walkDetails.length} 处人走不到（${walkDetails.slice(0, 2).join("；")}）`);
  if (genericBlocks > 0) errors.push(`${genericBlocks} 个占位方块（模型不存在或没加载好）`);
  if (!shapeOk) errors.push(`岛屿轮廓 ${L.shape?.silhouette} 与目标 ${preset?.shape} 不一致`);
  const pass = errors.length === 0;

  // Compute paved coverage metric (effective ground + non-grass surface patches)
  let pavedArea = 0;
  const effGround = L.effectiveGround ?? L.templateGround ?? "grass";
  if (effGround !== "grass") {
    pavedArea += Math.PI * m * m * 0.85;
  } else {
    for (const sp of L.surfacePatches ?? []) {
      if (sp.surface === "grass") continue;
      if (sp.kind === "rect") pavedArea += (sp.w ?? 0) * (sp.d ?? 0);
      else if (sp.kind === "disc") pavedArea += Math.PI * (sp.r ?? 0) * (sp.r ?? 0);
      else if (sp.kind === "poly" && sp.pts?.length >= 3) {
        let a2 = 0;
        for (let i = 0, j = sp.pts.length - 1; i < sp.pts.length; j = i++) {
          a2 += sp.pts[j][0] * sp.pts[i][1] - sp.pts[i][0] * sp.pts[j][1];
        }
        pavedArea += Math.abs(a2) * 0.5;
      } else if (sp.kind === "ribbon" && sp.pts?.length >= 2) {
        let len = 0;
        for (let i = 0; i + 1 < sp.pts.length; i++) {
          len += Math.hypot(sp.pts[i + 1][0] - sp.pts[i][0], sp.pts[i + 1][1] - sp.pts[i][1]);
        }
        pavedArea += len * (sp.w ?? 0) * 2;
      }
    }
  }

  return {
    pass,
    onRoad: onRoadDetails.length,
    onRoadDetails,
    overlaps: overlapDetails.length,
    overlapDetails,
    templateMode: !!L.templateMode,
    templateExpected,
    templatePlaced,
    templateRatio,
    templateSkipped,
    emptyRatio,
    homes: homes.length,
    expectedHomes,
    homesOk,
    walkIssues: walkDetails.length,
    walkDetails,
    genericBlocks,
    shape: L.shape?.silhouette ?? null,
    shapeOk,
    effectiveGround: effGround,
    patchCount: L.surfacePatches?.length ?? 0,
    pavedArea,
    scaleWarnings,
    clusterWarnings,
    geometryIssues,
    skylineWarnings,
    crowdingWarnings,
    islandRadiusMm,
    maxBuildingMm,
    maxCustomHeightMm,
    maxHeightRatio,
    qualityProfile: effProfile,
    errors,
    warnings,
    modelSummary,
  };
}

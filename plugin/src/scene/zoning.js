/**
 * Planner 2.0 shared zoning, road hierarchy, skyline gradient, concentrated pocket greens,
 * and semantic anchor slots. Three-free so islands (plan.js / islands.js), continent regions
 * (region.js), and future AI recipe planners (#32) share the exact same rules and constants.
 */
import { angleDiff, clamp, hashString, mulberry32, yawOf } from "./util.js";
import { cyberMaxFloors } from "../shared/growth.js";

export { cyberMaxFloors };

/** Five canonical urban zones (shared contract with #32). */
export const ZONE_IDS = Object.freeze(["core", "commercial", "residential", "waterfront", "green"]);

/** Nine semantic anchor slots exposed by plan.anchorSlots / layout.anchorSlots (shared contract with #32). */
export const ANCHOR_SLOTS = Object.freeze([
  "plaza.center",
  "plaza.ring",
  "core",
  "commercial",
  "residential",
  "waterfront",
  "coast.tip",
  "dock.side",
  "road.main",
]);

/** Three-tier street hierarchy: arterial (ring / main axis) -> street -> alley. */
export const ROAD_TIERS = Object.freeze(["arterial", "street", "alley"]);
export const ROAD_TIER_WIDTH = Object.freeze({ arterial: 0.054, street: 0.038, alley: 0.024 });

/** Resolve a street object's hierarchy tier ("arterial" | "street" | "alley"). */
export function roadTierOf(st) {
  if (!st) return "street";
  if (st.tier === "arterial" || st.tier === "street" || st.tier === "alley") return st.tier;
  if (st.kind === "main" || st.kind === "ring" || st.kind === "arterial" || st.main) return "arterial";
  if (st.kind === "lane" || st.kind === "alley" || st.kind === "path") return "alley";
  return "street";
}

/**
 * Per-style Planner 2.0 defaults:
 *   defaultKind   default plan.kind for this style
 *   shares        target zone shares summing to 1.0 (core, commercial, residential, waterfront, green)
 *   greenRange    [min, max] target fraction of buildable lots reserved as concentrated pocket greens
 *   skyline       { steep, minMult, maxMult, jitter, coreBoost } radial height dropoff parameters
 *   roadStyle     { laneLines, crosswalks, neonCurbs } surface details on arterial / street tiers
 *   fillShares    per-level (1..6) share of eligible filler lots built
 */
export const STYLE_ZONES = Object.freeze({
  cyberpunk: Object.freeze({
    defaultKind: "ringGrid",
    shares: Object.freeze({ core: 0.30, commercial: 0.34, residential: 0.24, waterfront: 0.09, green: 0.03 }),
    greenRange: Object.freeze([0.0, 0.04]),
    skyline: Object.freeze({ steep: 2.35, minMult: 0.72, maxMult: 2.45, jitter: 0.26, coreBoost: 2.35 }),
    roadStyle: Object.freeze({ laneLines: true, crosswalks: true, neonCurbs: true }),
    fillShares: Object.freeze([0.34, 0.50, 0.66, 0.80, 0.92, 1.0]),
  }),
  research: Object.freeze({
    defaultKind: "grid",
    shares: Object.freeze({ core: 0.24, commercial: 0.30, residential: 0.28, waterfront: 0.10, green: 0.08 }),
    greenRange: Object.freeze([0.04, 0.12]),
    skyline: Object.freeze({ steep: 1.45, minMult: 0.80, maxMult: 1.60, jitter: 0.20, coreBoost: 1.55 }),
    roadStyle: Object.freeze({ laneLines: true, crosswalks: true, neonCurbs: false }),
    fillShares: Object.freeze([0.28, 0.44, 0.58, 0.74, 0.88, 1.0]),
  }),
  outpost: Object.freeze({
    defaultKind: "grid",
    shares: Object.freeze({ core: 0.20, commercial: 0.34, residential: 0.28, waterfront: 0.12, green: 0.06 }),
    greenRange: Object.freeze([0.02, 0.10]),
    skyline: Object.freeze({ steep: 1.25, minMult: 0.82, maxMult: 1.50, jitter: 0.22, coreBoost: 1.45 }),
    roadStyle: Object.freeze({ laneLines: true, crosswalks: true, neonCurbs: false }),
    fillShares: Object.freeze([0.28, 0.44, 0.58, 0.74, 0.88, 1.0]),
  }),
  chinese: Object.freeze({
    defaultKind: "axis",
    shares: Object.freeze({ core: 0.20, commercial: 0.22, residential: 0.30, waterfront: 0.12, green: 0.16 }),
    greenRange: Object.freeze([0.12, 0.20]),
    skyline: Object.freeze({ steep: 1.35, minMult: 0.78, maxMult: 1.55, jitter: 0.22, coreBoost: 1.50 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  wafu: Object.freeze({
    defaultKind: "axis",
    shares: Object.freeze({ core: 0.18, commercial: 0.22, residential: 0.32, waterfront: 0.12, green: 0.16 }),
    greenRange: Object.freeze([0.12, 0.20]),
    skyline: Object.freeze({ steep: 1.25, minMult: 0.78, maxMult: 1.48, jitter: 0.20, coreBoost: 1.42 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  medieval: Object.freeze({
    defaultKind: "square",
    shares: Object.freeze({ core: 0.22, commercial: 0.26, residential: 0.32, waterfront: 0.10, green: 0.10 }),
    greenRange: Object.freeze([0.06, 0.15]),
    skyline: Object.freeze({ steep: 1.35, minMult: 0.80, maxMult: 1.55, jitter: 0.22, coreBoost: 1.50 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  cottage: Object.freeze({
    defaultKind: "square",
    shares: Object.freeze({ core: 0.14, commercial: 0.18, residential: 0.38, waterfront: 0.12, green: 0.18 }),
    greenRange: Object.freeze([0.12, 0.20]),
    skyline: Object.freeze({ steep: 1.05, minMult: 0.82, maxMult: 1.35, jitter: 0.18, coreBoost: 1.30 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  mediterranean: Object.freeze({
    defaultKind: "harbor",
    shares: Object.freeze({ core: 0.16, commercial: 0.22, residential: 0.32, waterfront: 0.18, green: 0.12 }),
    greenRange: Object.freeze([0.08, 0.16]),
    skyline: Object.freeze({ steep: 1.15, minMult: 0.80, maxMult: 1.40, jitter: 0.20, coreBoost: 1.38 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  nordic: Object.freeze({
    defaultKind: "harbor",
    shares: Object.freeze({ core: 0.14, commercial: 0.18, residential: 0.34, waterfront: 0.18, green: 0.16 }),
    greenRange: Object.freeze([0.12, 0.20]),
    skyline: Object.freeze({ steep: 1.10, minMult: 0.82, maxMult: 1.36, jitter: 0.18, coreBoost: 1.32 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.22, 0.38, 0.52, 0.68, 0.84, 1.0]),
  }),
  mushroom: Object.freeze({
    defaultKind: "organic",
    shares: Object.freeze({ core: 0.12, commercial: 0.16, residential: 0.40, waterfront: 0.12, green: 0.20 }),
    greenRange: Object.freeze([0.12, 0.20]),
    skyline: Object.freeze({ steep: 0.95, minMult: 0.82, maxMult: 1.28, jitter: 0.20, coreBoost: 1.25 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.18, 0.30, 0.42, 0.55, 0.70, 0.88]),
  }),
  steampunk: Object.freeze({
    defaultKind: "organic",
    shares: Object.freeze({ core: 0.20, commercial: 0.30, residential: 0.30, waterfront: 0.12, green: 0.08 }),
    greenRange: Object.freeze([0.04, 0.12]),
    skyline: Object.freeze({ steep: 1.35, minMult: 0.80, maxMult: 1.55, jitter: 0.24, coreBoost: 1.52 }),
    roadStyle: Object.freeze({ laneLines: false, crosswalks: false, neonCurbs: false }),
    fillShares: Object.freeze([0.20, 0.34, 0.48, 0.64, 0.78, 0.92]),
  }),
});

export const STYLE_PLAN_DEFAULTS = STYLE_ZONES;

/** Lookup style zoning profile (falls back to cottage). */
export function zoneConfigOf(look) {
  return STYLE_ZONES[look] ?? STYLE_ZONES.cottage;
}

/**
 * Assign zones ("core" | "commercial" | "residential" | "waterfront" | "green") and normalized
 * radial position `radialU` (0 at plaza edge -> 1 at coast) to a list of lots.
 * Completely independent of `level` and `houses` so zone assignments never shift as an island grows.
 *
 * Pocket greens are concentrated at deterministic block corners or arterial intersections rather
 * than scattered randomly across empty lots.
 */
export function assignZones({
  lots,
  look = "cottage",
  edgeAt,
  maxEdge = 0.3,
  loopR = 0.06,
  streets = [],
  seed = 1,
  waterEdge = null,
  zoneOverrides = null,
  greenOverride = null,
} = {}) {
  const cfg = zoneConfigOf(look);
  const sh = { ...cfg.shares };
  let explicitGreen = false;
  if (zoneOverrides && typeof zoneOverrides === "object") {
    for (const z of ZONE_IDS) {
      const s = zoneOverrides[z]?.share;
      if (Number.isFinite(s) && s >= 0 && s <= 1) {
        sh[z] = s;
        if (z === "green") explicitGreen = true;
      }
    }
  }
  if (Number.isFinite(greenOverride)) {
    sh.green = clamp(greenOverride, 0, 0.3);
    explicitGreen = true;
  }
  const active = lots.filter((l) => l && l.use !== "void" && l.use !== "extra");
  const denomSpan = Math.max(0.08, maxEdge - loopR);

  // 1. Compute radialU for every lot.
  for (const l of active) {
    const rho = Math.hypot(l.x, l.z);
    const e = Math.max(loopR + 0.06, typeof edgeAt === "function" ? edgeAt(l.x, l.z) : maxEdge);
    l.radialU = clamp((rho - loopR) / Math.max(0.06, e - loopR), 0, 1);
    l.edgeDist = Math.max(0, e - rho);
  }

  // 2. Partition into waterfront vs inland rings by area-proportional radial cutoffs.
  const wfShare = clamp(sh.waterfront, 0, 1);
  const wfBand = wfShare <= 0 ? -1 : Math.max(0.048, denomSpan * Math.min(0.28, wfShare * 1.45));
  const inland = [];
  for (const l of active) {
    if (l.green) {
      l.zone = "green";
      continue;
    }
    const isSea = typeof waterEdge === "function" ? !!waterEdge(l) : false;
    if (wfShare > 0 && (isSea || (!l.landmark && (l.edgeDist <= wfBand || l.radialU >= 1 - wfShare * 1.15)))) {
      l.zone = "waterfront";
    } else {
      inland.push(l);
    }
  }

  // Sort inland lots deterministically by radialU (nearest center first), then stable key/id.
  inland.sort((a, b) => a.radialU - b.radialU || (a.lotKey < b.lotKey ? -1 : a.lotKey > b.lotKey ? 1 : (a.id ?? 0) - (b.id ?? 0)));
  const nonWfSum = Math.max(0.01, sh.core + sh.commercial + sh.residential);
  const coreFrac = sh.core / nonWfSum;
  const commFrac = (sh.core + sh.commercial) / nonWfSum;
  const nCore = inland.length && sh.core > 0 ? Math.max(1, Math.round(inland.length * coreFrac)) : 0;
  const nCommEnd = inland.length ? Math.max(nCore, Math.round(inland.length * commFrac)) : 0;

  for (let i = 0; i < inland.length; i++) {
    const l = inland[i];
    if (l.landmark) {
      l.zone = l.radialU < 0.55 ? "core" : "commercial";
    } else if (i < nCore) {
      l.zone = "core";
    } else if (i < nCommEnd) {
      l.zone = "commercial";
    } else {
      l.zone = "residential";
    }
  }

  // 3. Concentrated pocket greens at arterial intersections / block corners.
  const preGreen = active.filter((l) => l.zone === "green").length;
  const targetGreen = Math.round(active.length * sh.green);
  const effectiveGreenRange = explicitGreen ? [sh.green, sh.green] : cfg.greenRange;
  const minGreen = Math.floor(active.length * effectiveGreenRange[0]);
  const maxGreen = Math.ceil(active.length * effectiveGreenRange[1]);
  const wantGreen = explicitGreen ? targetGreen : clamp(targetGreen, minGreen, maxGreen);
  const needGreen = Math.max(0, wantGreen - preGreen);
  const pocketCenters = [];

  if (needGreen > 0 && active.length >= 4) {
    // Find candidate pocket anchors: arterial/street intersections or outer-corner lots.
    const candidates = [];
    const arterials = streets.filter((s) => roadTierOf(s) === "arterial" && !s.plaza);
    const others = streets.filter((s) => !s.plaza);
    for (const a of arterials) {
      for (const b of others) {
        if (b === a) continue;
        for (let i = 0; i + 1 < a.pts.length; i++) {
          const [ax, az] = a.pts[i], [bx, bz] = a.pts[i + 1];
          for (let j = 0; j + 1 < b.pts.length; j++) {
            const [cx, cz] = b.pts[j], [dx, dz] = b.pts[j + 1];
            const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
            if (Math.abs(den) < 1e-10) continue;
            const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
            const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
              const ix = ax + (bx - ax) * t, iz = az + (bz - az) * t;
              if (Math.hypot(ix, iz) > loopR + 0.03) candidates.push([ix, iz]);
            }
          }
        }
      }
    }
    // Fallback corner anchors from residential/commercial boundary lots.
    const greenEligible = active.filter((l) => !l.landmark && l.zone !== "green" && l.zone !== "core" && !l.specialtyReserved);
    if (!candidates.length) {
      for (const l of greenEligible) if (l.corner || l.radialU > 0.35) candidates.push([l.x, l.z]);
    }
    if (!candidates.length) {
      for (const l of greenEligible) candidates.push([l.x, l.z]);
    }

    // Pick 1..3 well-spaced deterministic pocket park centers.
    const prnd = mulberry32((seed ^ 0x5f3759df) >>> 0);
    const nPockets = clamp(Math.ceil(needGreen / 2.5), 1, 3);
    const scored = candidates.map((p, idx) => ({ p, key: hashString(`${seed}:pk:${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}:${idx}`) + Math.floor(prnd() * 17) }))
      .sort((a, b) => a.key - b.key);
    for (const { p } of scored) {
      if (pocketCenters.length >= nPockets) break;
      if (pocketCenters.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.14)) continue;
      pocketCenters.push(p);
    }
    if (!pocketCenters.length && greenEligible.length) pocketCenters.push([greenEligible[0].x, greenEligible[0].z]);

    // Assign nearest eligible lots around pocket centers (clustered!).
    let placed = 0;
    const picked = new Set();
    for (let round = 0; placed < needGreen && round < 6; round++) {
      for (let pi = 0; pi < pocketCenters.length && placed < needGreen; pi++) {
        const [px, pz] = pocketCenters[pi];
        let best = null, bestD = Infinity;
        for (const l of greenEligible) {
          if (picked.has(l)) continue;
          const d = Math.hypot(l.x - px, l.z - pz) + (l.corner ? -0.02 : 0);
          if (d < bestD) { bestD = d; best = l; }
        }
        if (best) {
          picked.add(best);
          best.zone = "green";
          best.green = true;
          best.pocketId = pi;
          placed++;
        }
      }
    }
  }

  // Ensure cyberpunk never leaks excess green lots past its upper bound (unless explicitly requested via recipe or wafu sandō).
  if (look === "cyberpunk" && !explicitGreen) {
    const greens = active.filter((l) => l.zone === "green");
    if (greens.length > maxGreen) {
      greens.sort((a, b) => a.radialU - b.radialU);
      for (let i = maxGreen; i < greens.length; i++) {
        greens[i].zone = greens[i].radialU < 0.45 ? "commercial" : "residential";
        greens[i].green = false;
      }
    }
  }

  const counts = { core: 0, commercial: 0, residential: 0, waterfront: 0, green: 0 };
  for (const l of active) counts[l.zone] = (counts[l.zone] ?? 0) + 1;
  const total = Math.max(1, active.length);
  const shares = Object.fromEntries(ZONE_IDS.map((z) => [z, counts[z] / total]));
  return { counts, shares, greenShare: shares.green, greenRange: effectiveGreenRange, pocketCenters, total: active.length };
}

/**
 * Deterministic skyline profile for one lot:
 *   heightMult   height multiplier for fallback blocks / tower scaling
 *   targetScore  0..1 skyline prominence (core highest, commercial mid, residential/waterfront low)
 *   targetFloors suggested storey count for residential/civic structures
 *
 * Optional recipe overrides:
 *   skyline      { curve?: "center" | "flat" | "edge" | "wave", max?: 1..16 }
 *   zoneFloors   [min, max] storey bounds for this zone
 *   stageFloors  1..16 maximum storeys unlocked at the current level
 */
export function skylineProfile({
  look = "cottage",
  level = 4,
  houses = 6,
  size = 1.6,
  zone = "residential",
  radialU = 0.5,
  seed = 1,
  lotKey = "0",
  skyline = null,
  zoneFloors = null,
  stageFloors = null,
} = {}) {
  const cfg = zoneConfigOf(look);
  const sk = cfg.skyline;
  const lv = clamp(level, 1, 6);
  const u = clamp(radialU, 0, 1);
  const curve = skyline?.curve && ["center", "flat", "edge", "wave"].includes(skyline.curve) ? skyline.curve : "center";

  const zoneBase = { core: 1.0, commercial: 0.66, residential: 0.36, waterfront: 0.28, green: 0.22 }[zone] ?? 0.45;
  let radialVal;
  if (curve === "flat") radialVal = 0.55;
  else if (curve === "edge") radialVal = Math.pow(u, 1.15);
  else if (curve === "wave") radialVal = 0.5 + 0.45 * Math.cos(u * Math.PI * 2.5);
  else radialVal = Math.pow(1 - u, sk.steep * 0.65);

  const hasCustomCurve = skyline?.curve && curve !== "center";
  const rawScore = hasCustomCurve
    ? (curve === "flat" ? 0.55 : curve === "edge" ? clamp(radialVal * 0.92 + 0.08, 0.08, 1) : clamp(radialVal * 0.78 + zoneBase * 0.22, 0.08, 1))
    : clamp(zoneBase * 0.62 + radialVal * 0.38, 0.08, 1);

  // Deterministic per-lot jitter so adjacent buildings in the same block step up and down organically.
  const h = hashString(`${seed}:sky:${lotKey}`);
  const jitterScale = curve === "flat" ? sk.jitter * 0.2 : sk.jitter;
  const jitter = ((h % 1000) / 1000 - 0.5) * 2 * jitterScale;
  const levelK = 0.58 + 0.115 * (lv - 1) + 0.01 * Math.min(18, Math.max(0, houses));
  const coreLift = hasCustomCurve
    ? 1
    : zone === "core" ? 1 + (sk.coreBoost - 1) * ((lv - 1) / 5) * 0.45 : zone === "commercial" ? 1 + (sk.coreBoost - 1) * ((lv - 1) / 5) * 0.16 : 1;

  const zoneSlope = hasCustomCurve ? 1 : (zone === "core" ? 1.12 : zone === "commercial" ? 0.96 : zone === "residential" ? 0.80 : 0.72);
  const baseMult = clamp((0.52 + rawScore * 0.62) * levelK * coreLift, sk.minMult * 0.65, sk.maxMult) * zoneSlope;
  let mult = clamp(baseMult * (1 + jitter * 0.32), sk.minMult * 0.55, sk.maxMult * 1.35);

  const skyMax = Number.isFinite(skyline?.max) ? clamp(Math.round(skyline.max), 1, 16) : null;
  const stgMax = Number.isFinite(stageFloors) ? clamp(Math.round(stageFloors), 1, 16) : null;
  const defaultCap = look === "cyberpunk" ? cyberMaxFloors(size, lv) : (lv >= 6 ? 4 : 3);
  const capFloors = skyMax != null && stgMax != null ? Math.min(skyMax, stgMax) : (stgMax ?? skyMax ?? defaultCap);
  let targetFloors;
  if (Array.isArray(zoneFloors) && zoneFloors.length === 2 && Number.isFinite(zoneFloors[0]) && Number.isFinite(zoneFloors[1])) {
    const zMin = clamp(Math.round(zoneFloors[0]), 1, capFloors);
    const zMax = clamp(Math.round(zoneFloors[1]), zMin, capFloors);
    targetFloors = clamp(Math.round(zMin + rawScore * (zMax - zMin) + jitter * 0.5), zMin, zMax);
  } else if (skyMax != null || stgMax != null || hasCustomCurve) {
    targetFloors = clamp(Math.round(1 + rawScore * (capFloors - 1) + jitter * 0.5), 1, capFloors);
  } else if (look === "cyberpunk") {
    targetFloors = cyberTowerSpec({ zone, radialU: u, level: lv, size, seed, lotKey }).floors;
  } else {
    targetFloors = clamp(Math.round(1 + rawScore * (lv >= 6 ? 3.2 : lv >= 4 ? 2.2 : 1.2) + jitter * 0.7), 1, defaultCap);
  }
  if (skyMax != null || stgMax != null || Array.isArray(zoneFloors)) {
    // Scale heightMult smoothly to reflect custom skyline/floor targets on fallback blocks.
    const refStoreys = [1, 1.1, 1.5, 2.1, 2.7, 3.5][lv - 1];
    mult = clamp(targetFloors / Math.max(0.8, refStoreys), 0.4, 5.0);
  }
  return { heightMult: mult, targetScore: clamp(rawScore + jitter * 0.12, 0.05, 1), targetFloors, jitter, curve };
}

/**
 * Deterministic cyberpunk tower variant & storey count by zone and island size:
 *   core        -> "twin" | "chamfer", 10–16F at full scale
 *   commercial  -> "slab", 4–10F at full scale
 *   residential -> "setback" 3–8F or low "slab" (1–2F street shop houses near outer edge / waterfront)
 * Independent of `houses` and monotonically non-decreasing across levels 1..6 for growth stability.
 */
export function cyberTowerSpec({
  zone = "commercial",
  radialU = 0.5,
  level = 6,
  size = 1.6,
  seed = 1,
  lotKey = "0",
  baseFloors = 1,
  isHome = false,
} = {}) {
  const lv = clamp(Math.round(level || 1), 1, 6);
  const uRad = clamp(radialU, 0, 1);
  const cap = cyberMaxFloors(size, lv);
  const k = cap / 16;
  const h = hashString(`${seed}:ct:${lotKey}`);
  const u = (h % 1000) / 1000;
  const zoneBase = { core: 1.0, commercial: 0.66, residential: 0.36, waterfront: 0.24, green: 0.2 }[zone] ?? 0.45;
  const radialFalloff = Math.pow(1 - uRad, STYLE_ZONES.cyberpunk.skyline.steep * 0.65);
  const score = clamp(zoneBase * 0.62 + radialFalloff * 0.38, 0.08, 1);
  const homeBonus = isHome ? Math.max(0, Math.min(3, (baseFloors ?? 1) - 1)) * 0.45 : 0;

  let tower = "slab";
  let floors = 1;

  if (zone === "core") {
    tower = (h & 1) === 0 ? "twin" : "chamfer";
    const s = clamp((score - 0.55) / 0.45, 0, 1);
    const f16 = 10 + s * 3.5 + u * 2.5 + homeBonus * 0.4;
    floors = clamp(Math.round(f16 * k), lv <= 1 ? 1 : Math.min(cap, 2), cap);
  } else if (zone === "commercial") {
    tower = "slab";
    const s = clamp((score - 0.30) / 0.50, 0, 1);
    const f16 = 4 + s * 3.8 + u * 2.2 + homeBonus * 0.4;
    const commCap = Math.max(lv <= 1 ? 1 : 2, Math.min(cap, Math.round(10 * k)));
    floors = clamp(Math.round(f16 * k), lv <= 1 ? 1 : 2, commCap);
  } else if (zone === "waterfront") {
    tower = "slab";
    const f16 = 1 + u * 1.8 + homeBonus * 0.5;
    floors = clamp(Math.round(f16 * Math.max(0.5, k)), 1, Math.min(cap, 3));
  } else {
    // residential / outer ring: 3–8F setback or low slab; outer/low lots become 1–2F street shop houses
    const shopHouse = u < 0.24 || uRad > 0.84;
    if (shopHouse) {
      tower = "slab";
      const f16 = 1 + u * 1.6 + homeBonus * 0.4;
      floors = clamp(Math.round(f16 * Math.max(0.55, k)), 1, Math.min(cap, 2));
    } else {
      tower = h % 3 === 0 ? "slab" : "setback";
      const s = clamp((score - 0.15) / 0.45, 0, 1);
      const f16 = 3 + s * 3.5 + u * 1.5 + homeBonus;
      const resCap = Math.max(2, Math.min(cap, Math.round(8 * k)));
      floors = clamp(Math.round(f16 * k), lv <= 1 ? 1 : 2, resCap);
    }
  }
  return { floors, tower, cap };
}

/** Clear Chinese display name for an inspectable non-residential city tower. */
export function cityTowerName(tower = "slab", zone = "commercial", floors = 4) {
  let base;
  if (floors <= 2) base = "临街商业楼";
  else if (zone === "core" && tower === "twin") base = "双子摩天大厦";
  else if (zone === "core" && tower === "chamfer") base = "棱角摩天大厦";
  else if (zone === "core") base = "核心摩天楼";
  else if (zone === "commercial") base = "商业写字楼";
  else if (tower === "setback") base = "退台商务楼";
  else base = "城市写字楼";
  return floors > 1 ? `${base}（${floors} 层）` : base;
}

/**
 * Spatial adjacency graph coloring for building neon indices (`b.neon` in 0..nColors-1).
 * Ensures neighbouring towers in the same block / across narrow lanes carry different neon colours.
 * Mutates `b.neon` on each item and returns the array.
 */
export function assignNeonColors(buildings, nColors = 4, seed = 0) {
  const n = Array.isArray(buildings) ? buildings.length : 0;
  const K = Math.max(2, Math.round(nColors || 4));
  if (!n) return buildings;

  // Build oriented boxes & adjacency lists (two towers within gap <= 0.034 are neighbours).
  const boxes = buildings.map((b) => {
    const yaw = b.yaw ?? 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
    return { cx: b.x, cz: b.z, ux: fx, uz: fz, vx: -fz, vz: fx, hu: (b.d ?? 0.05) / 2, hv: (b.w ?? 0.05) / 2 };
  });
  const nearBox = (A, B, pad = 0.034) => {
    for (const [ax, az] of [[A.ux, A.uz], [A.vx, A.vz], [B.ux, B.uz], [B.vx, B.vz]]) {
      const ext = (R) => Math.abs(R.ux * ax + R.uz * az) * R.hu + Math.abs(R.vx * ax + R.vz * az) * R.hv;
      if (Math.abs((B.cx - A.cx) * ax + (B.cz - A.cz) * az) > ext(A) + ext(B) + pad) return false;
    }
    return true;
  };

  const adj = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (nearBox(boxes[i], boxes[j], 0.034)) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  // Deterministic ordering by lotKey / spatial coordinate (highest-degree nodes first within close stability).
  const keys = buildings.map((b, i) => String(b.lotKey ?? `${Math.round(b.x * 1000)},${Math.round(b.z * 1000)}:${i}`));
  const order = Array.from({ length: n }, (_, i) => i)
    .sort((a, b) => adj[b].length - adj[a].length || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b));

  const col = new Int32Array(n).fill(-1);
  for (const i of order) {
    const used = new Uint8Array(K);
    const counts = new Int32Array(K);
    for (const nb of adj[i]) {
      if (col[nb] >= 0) {
        used[col[nb]] = 1;
        counts[col[nb]]++;
      }
    }
    const pref = hashString(`${seed}:neon:${keys[i]}`) % K;
    let pick = -1;
    for (let step = 0; step < K; step++) {
      const c = (pref + step) % K;
      if (!used[c]) { pick = c; break; }
    }
    if (pick < 0) {
      // Rare K-clique: try recoloring a neighbor that has a free alternative color.
      for (const nb of adj[i]) {
        const nbUsed = new Uint8Array(K);
        for (const nn of adj[nb]) if (col[nn] >= 0) nbUsed[col[nn]] = 1;
        for (let alt = 0; alt < K; alt++) {
          if (alt !== col[nb] && !nbUsed[alt]) {
            const freed = col[nb];
            col[nb] = alt;
            buildings[nb].neon = alt;
            if (!adj[i].some((x) => col[x] === freed)) { pick = freed; break; }
          }
        }
        if (pick >= 0) break;
      }
    }
    if (pick < 0) {
      // Fallback: pick color with fewest adjacent conflicts.
      pick = pref;
      for (let c = 0; c < K; c++) if (counts[c] < counts[pick]) pick = c;
    }
    col[i] = pick;
    buildings[i].neon = pick;
  }
  return buildings;
}

/**
 * Zone- and skyline-aware filler model selector.
 * Preserves blueprint pools (`pool`), minLevel / minSize rules, and footprint fit, while ensuring
 * core lots pick the tallest slender towers, commercial lots pick mid-rise shops/arcades/alleys,
 * and residential/waterfront lots stay low so the city forms a clear center-high silhouette.
 */
export function pickFillerForZone(pool, {
  look = "cottage",
  zone = "commercial",
  radialU = 0.5,
  level = 4,
  size = 1.4,
  rnd = () => 0.5,
  lotW = Infinity,
  lotD = Infinity,
  skylineCurve = null,
  floorsRange = null,
  maxFloors = null,
  storeyMm = 57.6,
  customPool = false,
  usedCounts = null,
  recentPlaced = null,
  lotX = null,
  lotZ = null,
  nearDist = 0.13,
} = {}) {
  if (!Array.isArray(pool) || !pool.length) return null;
  let eligible = pool.filter((f) => {
    if (!f || level < (f.minLevel ?? 1) || size < (f.minSize ?? 0)) return false;
    if (usedCounts && Number.isFinite(f.max) && (usedCounts.get(f.id) ?? 0) >= f.max) return false;
    return true;
  });
  if (!eligible.length) return null;

  // Respect lot dimensions strictly when given so adjacent buildings never overlap;
  // custom zone pools (plan.zones[z].pool) may contain larger AI assets that will be fitted to the lot.
  const fitting = eligible.filter((f) => f.w / 1000 <= lotW + 0.001 && f.d / 1000 <= lotD + 0.001);
  if (fitting.length) eligible = fitting;
  else if (!customPool && Number.isFinite(lotW) && Number.isFinite(lotD)) return null;

  if (eligible.length === 1) return eligible[0];

  const hs = eligible.map((f) => f.h ?? 40);
  const minH = Math.min(...hs), maxH = Math.max(...hs);
  const span = Math.max(1, maxH - minH);

  // Target normalized height [0..1] within the style's eligible pool for this zone or skyline curve.
  const steep = look === "cyberpunk" ? 1 : 0.85;
  let targetH;
  if (skylineCurve === "flat") {
    targetH = 0.5;
  } else if (skylineCurve === "edge") {
    targetH = clamp(0.16 + radialU * 0.80, 0.12, 0.98);
  } else if (skylineCurve === "wave") {
    targetH = clamp(0.5 + 0.42 * Math.cos(radialU * Math.PI * 2.5), 0.08, 0.96);
  } else {
    targetH = zone === "core"
      ? clamp(0.92 - radialU * 0.25 * steep, 0.65, 1.0)
      : zone === "commercial"
        ? clamp(0.56 - radialU * 0.22 * steep, 0.28, 0.78)
        : zone === "waterfront"
          ? 0.12
          : clamp(0.24 - radialU * 0.14 * steep, 0.05, 0.38);
  }

  // If the recipe explicitly constrains floors for this zone or stage, nudge targetH toward that height band (storeyMm ≈ 57.6 mm / storey).
  const mmPerStorey = Number.isFinite(storeyMm) && storeyMm > 0 ? storeyMm : 57.6;
  if (Array.isArray(floorsRange) && floorsRange.length === 2 && span > 1) {
    const capF = Number.isFinite(maxFloors) ? maxFloors : 16;
    const midF = (Math.min(floorsRange[0], capF) + Math.min(floorsRange[1], capF)) * 0.5;
    const wantMm = midF * mmPerStorey;
    targetH = clamp((wantMm - minH) / span, 0.05, 0.98);
  } else if (Number.isFinite(maxFloors) && span > 1) {
    const capMm = maxFloors * mmPerStorey;
    const capNorm = clamp((capMm - minH) / span, 0.05, 1);
    targetH = Math.min(targetH, capNorm);
  }

  const useDiversity = customPool && eligible.length > 1;
  const hasPos = useDiversity && Array.isArray(recentPlaced) && recentPlaced.length > 0 && Number.isFinite(lotX) && Number.isFinite(lotZ);
  let minNormUsage = Infinity;
  if (useDiversity && usedCounts) {
    for (const f of eligible) {
      const bw = Number.isFinite(f.weight) && f.weight > 0 ? f.weight : 1;
      const u = (usedCounts.get(f.id) ?? 0) / bw;
      if (u < minNormUsage) minNormUsage = u;
    }
  }
  if (!Number.isFinite(minNormUsage)) minNormUsage = 0;

  const sigma = look === "cyberpunk" ? (zone === "core" ? 0.26 : zone === "residential" || zone === "waterfront" ? 0.22 : 0.30) : 0.36;
  const weights = eligible.map((f) => {
    const baseW = Number.isFinite(f.weight) && f.weight > 0 ? f.weight : 1;
    const nh = ((f.h ?? 40) - minH) / span;
    if (!customPool && !skylineCurve && look === "cyberpunk" && (zone === "residential" || zone === "waterfront") && (f.h ?? 0) >= 135 && minH < 100) {
      return 0.02 * baseW;
    }
    if (!customPool && !skylineCurve && look === "cyberpunk" && zone === "core" && level >= 4 && maxH >= 135 && (f.h ?? 0) < 75) {
      return 0.08 * baseW;
    }
    const diff = nh - targetH;
    const affinity = Math.exp(-(diff * diff) / (2 * sigma * sigma));
    let w = Math.max(0.03, baseW * (0.12 + affinity * 1.4));
    if (useDiversity) {
      if (hasPos) {
        let nearCount = 0;
        for (const r of recentPlaced) {
          if (r && r.id === f.id && Math.hypot(r.x - lotX, r.z - lotZ) <= nearDist) nearCount++;
        }
        if (nearCount > 0) w *= Math.pow(0.05, nearCount);
      }
      if (usedCounts) {
        const excess = Math.max(0, (usedCounts.get(f.id) ?? 0) / baseW - minNormUsage);
        if (excess > 0) w /= 1 + excess * 1.8;
      }
    }
    return Math.max(1e-4, w);
  });

  let roll = rnd() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < eligible.length; i++) {
    roll -= weights[i];
    if (roll < 0) return eligible[i];
  }
  return eligible[eligible.length - 1];
}

function polyDistLocal(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 1e-12 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
    const d = Math.hypot(ax + dx * t - px, az + dz * t - pz);
    if (d < best) best = d;
  }
  return best;
}

function samplePolyline(pts, frac) {
  const segs = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len > 1e-6) {
      segs.push({ ax, az, bx, bz, len, s0: total, s1: total + len });
      total += len;
    }
  }
  if (!segs.length) return null;
  const target = clamp(frac, 0, 1) * total;
  const seg = segs.find((s) => target <= s.s1 + 1e-9) ?? segs[segs.length - 1];
  const u = clamp((target - seg.s0) / seg.len, 0, 1);
  return {
    x: seg.ax + (seg.bx - seg.ax) * u,
    z: seg.az + (seg.bz - seg.az) * u,
    tx: (seg.bx - seg.ax) / seg.len,
    tz: (seg.bz - seg.az) / seg.len,
  };
}

/**
 * Compute deterministic semantic anchor slots for all 9 ANCHOR_SLOTS names.
 * Returned entries: { at, x, z, yaw, face: [fx, fz], zone, lotKey? }.
 */
export function computeAnchorSlots({
  shape,
  plaza = { x: 0, z: 0, r: 0.05 },
  axis = { a: 0, ux: 1, uz: 0 },
  dockA = 0,
  loopR = 0.06,
  streets = [],
  lots = [],
} = {}) {
  const slots = [];
  const push = (at, x, z, fx, fz, zone, extra = {}) => {
    const l = Math.hypot(fx, fz) || 1;
    const nfx = fx / l, nfz = fz / l;
    slots.push({ at, x, z, yaw: yawOf(nfx, nfz), face: [nfx, nfz], zone, ...extra });
  };

  // 1. plaza.center
  push("plaza.center", plaza.x ?? 0, plaza.z ?? 0, axis.ux, axis.uz, "core");

  // 2. plaza.ring (4 cardinal positions around the plaza facing inward)
  const rRing = loopR + 0.024;
  for (let k = 0; k < 4; k++) {
    const a = axis.a + (k * Math.PI) / 2;
    push("plaza.ring", (plaza.x ?? 0) + Math.cos(a) * rRing, (plaza.z ?? 0) + Math.sin(a) * rRing, -Math.cos(a), -Math.sin(a), "core");
  }

  // 3..6. Zone candidate slots: core, commercial, residential, waterfront (top 4 deterministic lots each)
  const validLots = lots.filter((l) => l && l.use !== "void" && l.use !== "extra");
  for (const zName of ["core", "commercial", "residential", "waterfront"]) {
    const inZone = validLots.filter((l) => l.zone === zName)
      .sort((a, b) => (a.radialU ?? 0) - (b.radialU ?? 0) || (a.id ?? 0) - (b.id ?? 0));
    const pick = inZone.slice(0, 4);
    for (const l of pick) {
      push(zName, l.x, l.z, l.fx ?? Math.sin(l.yaw ?? 0), l.fz ?? Math.cos(l.yaw ?? 0), zName, { lotKey: l.lotKey ?? null });
    }
    // Guarantee at least one fallback slot per zone even on tiny islands/regions.
    if (!pick.length) {
      const rFrac = zName === "core" ? 0.25 : zName === "commercial" ? 0.45 : zName === "residential" ? 0.68 : 0.86;
      const a = axis.a + (zName === "commercial" ? 0.9 : zName === "residential" ? -1.1 : zName === "waterfront" ? 2.1 : 0);
      const e = typeof shape?.edge === "function" ? shape.edge(a) : (shape?.maxEdge ?? 0.24);
      const r = Math.max(loopR + 0.03, e * rFrac);
      push(zName, Math.cos(a) * r, Math.sin(a) * r, -Math.cos(a), -Math.sin(a), zName);
    }
  }

  // 7. coast.tip (headland / farthest shore point)
  {
    let tipA = shape?.headA ?? (dockA + Math.PI);
    let tipE = typeof shape?.edge === "function" ? shape.edge(tipA) : (shape?.maxEdge ?? 0.25);
    if (typeof shape?.edge === "function") {
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2;
        if (Math.abs(angleDiff(a, dockA)) < 0.5) continue;
        const e = shape.edge(a);
        if (e > tipE) { tipE = e; tipA = a; }
      }
    }
    const r = Math.max(loopR + 0.04, tipE - 0.026);
    push("coast.tip", Math.cos(tipA) * r, Math.sin(tipA) * r, Math.cos(tipA), Math.sin(tipA), "waterfront");
  }

  // 8. dock.side (left and right flanks beside the dock head)
  {
    const eDock = typeof shape?.edge === "function" ? shape.edge(dockA) : (shape?.maxEdge ?? 0.25);
    for (const s of [1, -1]) {
      const a = dockA + s * 0.24;
      const e = typeof shape?.edge === "function" ? shape.edge(a) : eDock;
      const r = Math.max(loopR + 0.04, e - 0.028);
      push("dock.side", Math.cos(a) * r, Math.sin(a) * r, Math.cos(dockA), Math.sin(dockA), "waterfront");
    }
  }

  // 9. road.main (points flanking the primary arterial street, clear of cross-street intersections)
  {
    const mainSt = streets.find((s) => s.kind === "main") ?? streets.find((s) => roadTierOf(s) === "arterial") ?? streets[0];
    if (mainSt && mainSt.pts?.length >= 2) {
      const validStreets = streets.filter((st) => st && Array.isArray(st.pts) && st.pts.length >= 2);
      const off = (mainSt.w ?? 0.05) / 2 + 0.024;
      const fracs = [0.32, 0.68, 0.24, 0.40, 0.60, 0.76, 0.28, 0.36, 0.64, 0.72, 0.18, 0.44, 0.56, 0.82, 0.14, 0.86];
      const cands = [];
      for (let fi = 0; fi < fracs.length; fi++) {
        const sp = samplePolyline(mainSt.pts, fracs[fi]);
        if (!sp) continue;
        for (const s of [1, -1]) {
          const cx = sp.x - sp.tz * off * s;
          const cz = sp.z + sp.tx * off * s;
          let minClear = Infinity;
          for (const st of validStreets) {
            const c = polyDistLocal(cx, cz, st.pts) - (st.w ?? 0.04) / 2;
            if (c < minClear) minClear = c;
          }
          const plazaClear = Math.hypot(cx - (plaza.x ?? 0), cz - (plaza.z ?? 0)) - loopR;
          const coastOk = typeof shape?.edge === "function"
            ? Math.hypot(cx, cz) < shape.edge(Math.atan2(cz, cx)) - 0.020
            : true;
          cands.push({
            cx, cz, fx: sp.tz * s, fz: -sp.tx * s,
            minClear, plazaClear, coastOk, pri: fi,
          });
        }
      }
      const clean = cands.filter((c) => c.minClear >= 0.018 && c.plazaClear >= 0.016 && c.coastOk)
        .sort((a, b) => a.pri - b.pri || b.minClear - a.minClear);
      const picked = [];
      const tryAdd = (list, minGap) => {
        for (const c of list) {
          if (picked.length >= 4) break;
          if (picked.some((p) => Math.hypot(p.cx - c.cx, p.cz - c.cz) < minGap)) continue;
          picked.push(c);
        }
      };
      tryAdd(clean, 0.055);
      if (picked.length < 2) {
        const relaxed = cands.filter((c) => c.minClear >= 0.010 && c.plazaClear >= 0.010 && c.coastOk)
          .sort((a, b) => b.minClear - a.minClear || a.pri - b.pri);
        tryAdd(relaxed, 0.045);
      }
      if (!picked.length) {
        const best = [...cands].sort((a, b) => b.minClear - a.minClear || a.pri - b.pri);
        tryAdd(best, 0.04);
      }
      for (const c of picked) {
        push("road.main", c.cx, c.cz, c.fx, c.fz, "commercial");
      }
    } else {
      const r = loopR + 0.05;
      push("road.main", Math.cos(dockA) * r, Math.sin(dockA) * r, -Math.sin(dockA), Math.cos(dockA), "commercial");
    }
  }

  const anchorsByAt = Object.fromEntries(ANCHOR_SLOTS.map((k) => [k, []]));
  for (const s of slots) if (anchorsByAt[s.at]) anchorsByAt[s.at].push(s);
  return { anchorSlots: slots, anchorsByAt };
}

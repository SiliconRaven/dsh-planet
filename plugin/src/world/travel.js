/**
 * Travel & transit system (docs/M5-proposal.md, 「大陆模式」 5): deterministic station placement,
 * distance- & geography-aware transport mode selection, road/sea/air multi-leg trip planning, and
 * duration compression for both normal outings and fast recalls.
 *
 * Pure and deterministic (no three, no DOM; supply `rng` or `seed` for deterministic choice):
 *  - TRAVEL_MODES / TRAVEL_LIMITS / STATION_KINDS — exported constants for tests and 3D integration
 *  - stationsFor(world) — places taxiStand / motorcycleStop / lightRailStation /
 *    highSpeedRailStation / pier / helipad / airport without occupying region house interiors;
 *    supports both continent mode and archipelago mode
 *  - chooseMode(trip, rng) — picks a transport mode by distance, geography, and recall flag
 *  - planTrip(from, to, world, opts) — produces multi-leg polylines and compressed durations
 *  - sampleTripAt(trip, t) — evaluates position, heading, and active leg at elapsed time `t`
 */

import { cellXY, cmpCell, continentRoads, ownerMap } from "./continent.js";

// ---------------------------------------------------------------- constants

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const K = (x, y) => `${x},${y}`;
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Inset from a block edge to its interior house zone (in grid units; a block is 1 × 1). */
export const HOUSE_INSET = 0.1;

/** Duration caps and station placement thresholds. */
export const TRAVEL_LIMITS = Object.freeze({
  /** Maximum duration (seconds) of any single leg during normal travel. */
  maxLegDuration: 60,
  /** Maximum total duration (seconds) of an entire recall trip. */
  maxRecallDuration: 30,
  /** Minimum land blocks on a continent to place 1 high-speed rail station. */
  highSpeedRailMinBlocks: 12,
  /** Minimum land blocks on a continent to place 2 high-speed rail stations. */
  highSpeedRailTwoMinBlocks: 20,
  /** Minimum blocks in a region to receive its own helipad. */
  helipadMinBlocks: 8,
  /** Minimum grid-unit spacing between light rail stations along arterials. */
  lightRailSpacing: 2.5,
  /** Minimum island radius in archipelago mode to receive an airport by default. */
  archipelagoAirportMinRadius: 1.35,
  /** Distance threshold (grid units) above which an access/egress feeder leg uses taxi instead of foot. */
  feederTaxiDistance: 3.5,
});

/** Ordered list of all 7 station kinds (aligned with 3D asset registry). */
export const STATION_KINDS = Object.freeze([
  "taxiStand",
  "motorcycleStop",
  "lightRailStation",
  "highSpeedRailStation",
  "pier",
  "helipad",
  "airport",
]);

/** Bidirectional mapping between station `kind` and transport `mode`. */
export const STATION_MODE_OF_KIND = Object.freeze({
  taxiStand: "taxi",
  motorcycleStop: "motorcycle",
  lightRailStation: "lightRail",
  highSpeedRailStation: "highSpeedRail",
  pier: "ferry",
  helipad: "helicopter",
  airport: "plane",
});

export const STATION_KIND_OF_MODE = Object.freeze({
  taxi: "taxiStand",
  motorcycle: "motorcycleStop",
  lightRail: "lightRailStation",
  highSpeedRail: "highSpeedRailStation",
  ferry: "pier",
  helicopter: "helipad",
  plane: "airport",
});

/**
 * Transport mode definitions: distance bands (in grid units), nominal speed (grid units / s),
 * boarding/startup overhead (s), relative selection weight, whether it is eligible for fast recall,
 * geography scope, surface type, associated station kind, and UI metadata.
 */
export const TRAVEL_MODES = Object.freeze({
  walk: Object.freeze({
    id: "walk",
    label: "走路",
    minDist: 0,
    maxDist: 2.2,
    speed: 0.45,
    overhead: 0,
    weight: 1.4,
    fast: false,
    scope: "nearby",
    surface: "ground",
    stationKind: null,
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#94d2bd",
  }),
  run: Object.freeze({
    id: "run",
    label: "跑步",
    minDist: 0,
    maxDist: 2.4,
    speed: 1.1,
    overhead: 0,
    weight: 0.8,
    fast: true,
    scope: "nearby",
    surface: "ground",
    stationKind: null,
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#52b788",
  }),
  motorcycle: Object.freeze({
    id: "motorcycle",
    label: "摩托",
    minDist: 1.2,
    maxDist: 6.5,
    speed: 2.1,
    overhead: 1.0,
    weight: 1.2,
    fast: false,
    scope: "region",
    surface: "ground",
    stationKind: "motorcycleStop",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#f4a261",
  }),
  taxi: Object.freeze({
    id: "taxi",
    label: "自动驾驶出租车",
    minDist: 1.5,
    maxDist: 16.0,
    speed: 3.0,
    overhead: 1.5,
    weight: 1.3,
    fast: true,
    scope: "continent",
    surface: "ground",
    stationKind: "taxiStand",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#e9c46a",
  }),
  lightRail: Object.freeze({
    id: "lightRail",
    label: "轻轨",
    minDist: 3.5,
    maxDist: 20.0,
    speed: 4.2,
    overhead: 2.5,
    weight: 1.5,
    fast: false,
    scope: "continent",
    surface: "rail",
    stationKind: "lightRailStation",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#4ea8de",
  }),
  highSpeedRail: Object.freeze({
    id: "highSpeedRail",
    label: "高铁",
    minDist: 5.5,
    maxDist: Infinity,
    speed: 7.5,
    overhead: 3.5,
    weight: 1.4,
    fast: true,
    scope: "continent",
    surface: "rail",
    stationKind: "highSpeedRailStation",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#6c63ff",
  }),
  ferry: Object.freeze({
    id: "ferry",
    label: "渡船",
    minDist: 0,
    maxDist: 22.0,
    speed: 2.4,
    overhead: 3.0,
    weight: 1.3,
    fast: false,
    scope: "sea",
    surface: "water",
    stationKind: "pier",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#00b4d8",
  }),
  helicopter: Object.freeze({
    id: "helicopter",
    label: "直升机",
    minDist: 0,
    maxDist: 26.0,
    speed: 6.0,
    overhead: 3.0,
    weight: 1.1,
    fast: true,
    scope: "sea",
    surface: "air",
    stationKind: "helipad",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#f72585",
  }),
  plane: Object.freeze({
    id: "plane",
    label: "飞机",
    minDist: 8.5,
    maxDist: Infinity,
    speed: 11.0,
    overhead: 4.5,
    weight: 1.4,
    fast: true,
    scope: "sea",
    surface: "air",
    stationKind: "airport",
    maxLegDuration: TRAVEL_LIMITS.maxLegDuration,
    color: "#ff595e",
  }),
});

export const FAST_MODES = Object.freeze(
  Object.values(TRAVEL_MODES).filter((m) => m.fast).map((m) => m.id),
);

/** Deterministic PRNG (mulberry32) returning numbers in [0, 1). */
export function createRng(seed = 1) {
  let a = (Number(seed) | 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- geometry helpers

const dist2 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const round4 = (v) => Math.round(v * 1e4) / 1e4;
const roundPt = (p) => [round4(p[0]), round4(p[1])];

/** Total length of a polyline [[x, y], ...]. */
export function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist2(pts[i - 1], pts[i]);
  return len;
}

/** Simplify consecutive duplicate or collinear points along a polyline. */
function simplifyPolyline(pts) {
  if (pts.length <= 2) return pts.map(roundPt);
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    if (dist2(prev, pts[i]) < 1e-6) continue;
    if (out.length >= 2) {
      const a = out[out.length - 2], b = prev, c = pts[i];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      if (Math.abs(cross) < 1e-6 && dot >= 0) {
        out[out.length - 1] = c;
        continue;
      }
    }
    out.push(pts[i]);
  }
  return out.length >= 2 ? out.map(roundPt) : [roundPt(pts[0]), roundPt(pts[pts.length - 1])];
}

/**
 * True if a world-coordinate point lies inside the interior house zone of any owned region block
 * on the given continent. Park cells, road edges (integer lines), and coastal aprons return false.
 */
export function isInHouseZone(pt, continent, inset = HOUSE_INSET) {
  const [ox, oy] = continent.offset ?? [0, 0];
  const lx = pt[0] - ox, ly = pt[1] - oy;
  const cx = Math.floor(lx), cy = Math.floor(ly);
  const state = continent.state ?? continent;
  if (!(K(cx, cy) in (state.cells ?? {}))) return false;
  const fx = lx - cx, fy = ly - cy;
  return fx > inset && fx < 1 - inset && fy > inset && fy < 1 - inset;
}

/**
 * True if segment a->b passes through the interior house zone (x+inset, x+1-inset)² of any owned
 * region block on `continent` (optionally excluding a Set of cell keys, e.g. start/end door cells).
 */
export function segmentHitsHouseZone(a, b, continent, inset = HOUSE_INSET, ignoreCells = null) {
  const [ox, oy] = continent.offset ?? [0, 0];
  const state = continent.state ?? continent;
  const cells = state.cells ?? {};
  const ax = a[0] - ox, ay = a[1] - oy;
  const bx = b[0] - ox, by = b[1] - oy;
  const minX = Math.floor(Math.min(ax, bx));
  const maxX = Math.floor(Math.max(ax, bx));
  const minY = Math.floor(Math.min(ay, by));
  const maxY = Math.floor(Math.max(ay, by));
  const dx = bx - ax, dy = by - ay;
  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      const key = K(cx, cy);
      if (!(key in cells)) continue;
      if (ignoreCells && ignoreCells.has(key)) continue;
      const x0 = cx + inset, x1 = cx + 1 - inset;
      const y0 = cy + inset, y1 = cy + 1 - inset;
      let t0 = 0, t1 = 1;
      const p = [-dx, dx, -dy, dy];
      const q = [ax - x0, x1 - ax, ay - y0, y1 - ay];
      let hit = true;
      for (let i = 0; i < 4; i++) {
        if (Math.abs(p[i]) < 1e-12) {
          if (q[i] <= 1e-9) { hit = false; break; }
        } else {
          const t = q[i] / p[i];
          if (p[i] < 0) { if (t > t0) t0 = t; }
          else { if (t < t1) t1 = t; }
        }
      }
      if (hit && t1 > t0 + 1e-9) return true;
    }
  }
  return false;
}

function segmentHitsBox(a, b, x0, y0, x1, y1) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) { if (t > t0) t0 = t; }
      else { if (t < t1) t1 = t; }
    }
  }
  return t1 >= t0;
}

function segmentHitsCircle(a, b, cx, cy, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 1e-12 ? ((cx - a[0]) * dx + (cy - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a[0] + dx * t - cx, a[1] + dy * t - cy) < r;
}

// ---------------------------------------------------------------- world normalisation

function normalizeWorld(world) {
  if (!world) return { mode: "continent", continents: [], islands: [] };
  if (world.mode === "archipelago" || (Array.isArray(world.islands) && !world.continents && !world.cells)) {
    const islands = (world.islands ?? []).map((isl, idx) => {
      const x = Array.isArray(isl.pos) ? Number(isl.pos[0]) : Number(isl.x ?? 0);
      const y = Array.isArray(isl.pos) ? Number(isl.pos[1]) : Number(isl.y ?? 0);
      const radius = Number(isl.radius ?? (isl.size ? 0.9 + isl.size * 0.55 : 1.5));
      return {
        ...isl,
        id: String(isl.id ?? `island-${idx}`),
        x,
        y,
        pos: [x, y],
        radius: Math.max(0.5, radius),
      };
    }).sort((a, b) => cmpStr(a.id, b.id));
    return { mode: "archipelago", continents: [], islands, stations: world.stations ?? null };
  }
  if (world.cells && world.regions && !world.continents) {
    return {
      mode: "continent",
      continents: [{
        id: String(world.id ?? "c:0"),
        state: world,
        offset: [0, 0],
        roads: continentRoads(world),
        coast: world.coast ?? null,
      }],
      islands: [],
      stations: world.stations ?? null,
    };
  }
  const continents = (world.continents ?? []).map((c, idx) => {
    const state = c.state ?? c;
    const offset = Array.isArray(c.offset) ? [Number(c.offset[0]) || 0, Number(c.offset[1]) || 0] : [0, 0];
    return {
      id: String(c.id ?? `c:${idx}`),
      name: c.name ?? String(c.id ?? `c:${idx}`),
      state,
      offset,
      roads: c.roads ?? continentRoads(state),
      coast: c.coast ?? null,
    };
  }).sort((a, b) => cmpStr(a.id, b.id));
  return { mode: "continent", continents, islands: [], stations: world.stations ?? null };
}

function openSeaCells(state) {
  const own = ownerMap(state);
  if (!own.size) return new Set();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const k of own.keys()) {
    const [x, y] = cellXY(k);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  minX--; minY--; maxX++; maxY++;
  const sea = new Set([K(minX, minY)]);
  const queue = [[minX, minY]];
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of DIRS) {
      const a = x + dx, b = y + dy;
      if (a < minX || a > maxX || b < minY || b > maxY) continue;
      const k = K(a, b);
      if (sea.has(k) || own.has(k)) continue;
      sea.add(k);
      queue.push([a, b]);
    }
  }
  return sea;
}

function cellsCentroid(cells) {
  let sx = 0, sy = 0;
  for (const k of cells) {
    const [x, y] = cellXY(k);
    sx += x + 0.5;
    sy += y + 0.5;
  }
  return cells.length ? [sx / cells.length, sy / cells.length] : [0, 0];
}

function collectContinentEdges(state) {
  const own = ownerMap(state);
  const sea = openSeaCells(state);
  const edgeMap = new Map();
  const addEdge = (x1, y1, x2, y2, kind, a, b, normal = null) => {
    const [ax, ay, bx, by] = (x1 < x2 || (x1 === x2 && y1 < y2)) ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
    const key = `${ax},${ay}|${bx},${by}`;
    if (edgeMap.has(key)) return;
    edgeMap.set(key, {
      key,
      a: [ax, ay],
      b: [bx, by],
      mid: [(ax + bx) / 2, (ay + by) / 2],
      kind, // "street" | "arterial" | "ring" | "park"
      owners: [a, b],
      normal,
      openSea: normal !== null,
    });
  };
  for (const k of [...own.keys()].sort(cmpCell)) {
    const [x, y] = cellXY(k), a = own.get(k);
    const checks = [
      [1, 0, x + 1, y, x + 1, y + 1],
      [0, 1, x, y + 1, x + 1, y + 1],
      [-1, 0, x, y, x, y + 1],
      [0, -1, x, y, x + 1, y],
    ];
    for (const [dx, dy, x1, y1, x2, y2] of checks) {
      const nk = K(x + dx, y + dy);
      const b = own.get(nk);
      if (b === undefined) {
        addEdge(x1, y1, x2, y2, "ring", a, undefined, sea.has(nk) ? [dx, dy] : null);
      } else if (a === null && b === null) {
        addEdge(x1, y1, x2, y2, "park", null, null, null);
      } else if (a === b) {
        addEdge(x1, y1, x2, y2, "street", a, b, null);
      } else {
        addEdge(x1, y1, x2, y2, "arterial", a, b, null);
      }
    }
  }
  return { own, sea, edges: [...edgeMap.values()].sort((u, v) => cmpStr(u.key, v.key)) };
}

// ---------------------------------------------------------------- stationsFor

/**
 * Place all transit stations deterministically across the world (continent mode or archipelago mode).
 * Every station carries both `kind` (taxiStand / motorcycleStop / lightRailStation /
 * highSpeedRailStation / pier / helipad / airport) and `mode` (taxi / motorcycle / lightRail /
 * highSpeedRail / ferry / helicopter / plane), and sits on a public park cell, road edge/vertex,
 * or coastal apron — never inside an owned region's house zone.
 */
export function stationsFor(world) {
  const W = normalizeWorld(world);
  const stations = [];
  const byKind = Object.fromEntries(STATION_KINDS.map((k) => [k, []]));
  const byMode = Object.fromEntries(Object.values(STATION_MODE_OF_KIND).map((m) => [m, []]));
  const byContinent = {};
  const byRegion = {};
  const byIsland = {};

  const pushStation = (st) => {
    stations.push(st);
    byKind[st.kind].push(st);
    byMode[st.mode].push(st);
    if (st.continentId != null) (byContinent[st.continentId] ??= []).push(st);
    if (st.regionId != null) (byRegion[st.regionId] ??= []).push(st);
    if (st.islandId != null) (byIsland[st.islandId] ??= []).push(st);
  };

  if (W.mode === "archipelago") {
    const islands = W.islands;
    if (!islands.length) return { mode: "archipelago", stations, byKind, byMode, byContinent, byRegion, byIsland };
    const meanX = islands.reduce((s, i) => s + i.x, 0) / islands.length;
    const meanY = islands.reduce((s, i) => s + i.y, 0) / islands.length;

    const airportIds = new Set();
    for (const isl of islands) {
      if (isl.hasAirport === true) airportIds.add(isl.id);
      else if (isl.hasAirport !== false && isl.radius >= TRAVEL_LIMITS.archipelagoAirportMinRadius) airportIds.add(isl.id);
    }
    if (islands.length >= 2 && airportIds.size < 2) {
      const sorted = [...islands].filter((i) => i.hasAirport !== false).sort((a, b) => b.radius - a.radius || cmpStr(a.id, b.id));
      for (const isl of sorted.slice(0, 2)) airportIds.add(isl.id);
    }

    for (const isl of islands) {
      const dx = meanX - isl.x, dy = meanY - isl.y;
      const baseAngle = Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : 0;
      const pierR = isl.radius + 0.28;
      const accR = Math.max(0.25, isl.radius * 0.85);
      const pierPos = roundPt([isl.x + Math.cos(baseAngle) * pierR, isl.y + Math.sin(baseAngle) * pierR]);
      const pierAcc = roundPt([isl.x + Math.cos(baseAngle) * accR, isl.y + Math.sin(baseAngle) * accR]);
      pushStation({
        id: `${isl.id}:pier:0`,
        kind: "pier",
        mode: "ferry",
        pos: pierPos,
        localPos: roundPt([pierPos[0] - isl.x, pierPos[1] - isl.y]),
        access: pierAcc,
        localAccess: roundPt([pierAcc[0] - isl.x, pierAcc[1] - isl.y]),
        continentId: null,
        regionId: null,
        islandId: isl.id,
        heading: round4(baseAngle),
      });

      if (isl.hasHelipad !== false) {
        const ha = baseAngle + 2.15;
        const hr = isl.radius * 0.92;
        const hPos = roundPt([isl.x + Math.cos(ha) * hr, isl.y + Math.sin(ha) * hr]);
        pushStation({
          id: `${isl.id}:helipad:0`,
          kind: "helipad",
          mode: "helicopter",
          pos: hPos,
          localPos: roundPt([hPos[0] - isl.x, hPos[1] - isl.y]),
          access: hPos,
          localAccess: roundPt([hPos[0] - isl.x, hPos[1] - isl.y]),
          continentId: null,
          regionId: null,
          islandId: isl.id,
          heading: round4(ha),
        });
      }

      if (airportIds.has(isl.id)) {
        const aa = baseAngle - 2.15;
        const ar = isl.radius + 0.25;
        const aPos = roundPt([isl.x + Math.cos(aa) * ar, isl.y + Math.sin(aa) * ar]);
        const aAcc = roundPt([isl.x + Math.cos(aa) * accR, isl.y + Math.sin(aa) * accR]);
        pushStation({
          id: `${isl.id}:airport:0`,
          kind: "airport",
          mode: "plane",
          pos: aPos,
          localPos: roundPt([aPos[0] - isl.x, aPos[1] - isl.y]),
          access: aAcc,
          localAccess: roundPt([aAcc[0] - isl.x, aAcc[1] - isl.y]),
          continentId: null,
          regionId: null,
          islandId: isl.id,
          heading: round4(aa + Math.PI / 2),
        });
      }
    }
    return { mode: "archipelago", stations, byKind, byMode, byContinent, byRegion, byIsland };
  }

  // Continent mode
  for (const cont of W.continents) {
    const state = cont.state;
    const [ox, oy] = cont.offset;
    const { own, edges } = collectContinentEdges(state);
    if (!own.size) continue;
    const allCells = [...own.keys()].sort(cmpCell);
    const contCen = cellsCentroid(allCells);
    const totalBlocks = allCells.length;
    const regionIds = Object.keys(state.regions ?? {}).sort(cmpStr);
    const placedLocal = []; // [{ kind, pos: [lx, ly] }]

    const minDistToPlaced = (pt, kinds = null) => {
      let best = Infinity;
      for (const p of placedLocal) {
        if (kinds && !kinds.includes(p.kind)) continue;
        const d = dist2(pt, p.pos);
        if (d < best) best = d;
      }
      return best;
    };

    const addContStation = (kind, index, localPos, localAccess, regionId, extra = {}) => {
      const lp = roundPt(localPos);
      const la = roundPt(localAccess);
      placedLocal.push({ kind, pos: lp });
      pushStation({
        id: `${cont.id}:${kind}:${index}`,
        kind,
        mode: STATION_MODE_OF_KIND[kind],
        pos: roundPt([lp[0] + ox, lp[1] + oy]),
        localPos: lp,
        access: roundPt([la[0] + ox, la[1] + oy]),
        localAccess: la,
        continentId: cont.id,
        regionId: regionId ?? null,
        islandId: null,
        ...extra,
      });
    };

    const openSeaEdges = edges.filter((e) => e.openSea);
    const arterialEdges = edges.filter((e) => e.kind === "arterial");
    const parkCells = [...(state.parks ?? [])].sort(cmpCell);

    // 1. Airport: 1 per continent, on a flat open-sea coastal stretch (coastal apron outside blocks)
    {
      const groups = new Map();
      for (const e of openSeaEdges) {
        const horiz = e.a[1] === e.b[1];
        const key = `${horiz ? "H" : "V"}:${horiz ? e.a[1] : e.a[0]}:${e.normal[0]},${e.normal[1]}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(e);
      }
      const runs = [];
      for (const list of groups.values()) {
        const horiz = list[0].a[1] === list[0].b[1];
        list.sort((u, v) => (horiz ? u.a[0] - v.a[0] : u.a[1] - v.a[1]));
        let cur = [list[0]];
        for (let i = 1; i < list.length; i++) {
          const prev = cur[cur.length - 1];
          const contiguous = horiz ? list[i].a[0] === prev.b[0] : list[i].a[1] === prev.b[1];
          if (contiguous) cur.push(list[i]);
          else { runs.push(cur); cur = [list[i]]; }
        }
        runs.push(cur);
      }
      runs.sort((a, b) => {
        const la = Math.min(4, a.length), lb = Math.min(4, b.length);
        if (lb !== la) return lb - la;
        const ma = a[Math.floor(a.length / 2)].mid, mb = b[Math.floor(b.length / 2)].mid;
        const da = dist2(ma, contCen), db = dist2(mb, contCen);
        if (Math.abs(db - da) > 1e-6) return db - da;
        return cmpStr(a[0].key, b[0].key);
      });
      if (runs.length) {
        const bestRun = runs[0];
        const first = bestRun[0], last = bestRun[bestRun.length - 1];
        const midAccess = [(first.a[0] + last.b[0]) / 2, (first.a[1] + last.b[1]) / 2];
        const [nx, ny] = first.normal;
        const localPos = [midAccess[0] + nx * 0.48, midAccess[1] + ny * 0.48];
        const heading = first.a[1] === first.b[1] ? 0 : Math.PI / 2;
        const midEdge = bestRun[Math.floor(bestRun.length / 2)];
        const regId = midEdge.owners.find((o) => typeof o === "string") ?? null;
        addContStation("airport", 0, localPos, midAccess, regId, { heading: round4(heading), normal: [nx, ny] });
      }
    }

    // 2. High-speed rail: 1 or 2 per large continent (on parks or major arterial nodes, far apart)
    {
      const span = Math.hypot(
        (state.bounds?.maxX ?? 0) - (state.bounds?.minX ?? 0) + 1,
        (state.bounds?.maxY ?? 0) - (state.bounds?.minY ?? 0) + 1,
      );
      let hsrCount = 0;
      if (totalBlocks >= TRAVEL_LIMITS.highSpeedRailTwoMinBlocks || (totalBlocks >= TRAVEL_LIMITS.highSpeedRailMinBlocks + 4 && span >= 6.5)) {
        hsrCount = 2;
      } else if (totalBlocks >= TRAVEL_LIMITS.highSpeedRailMinBlocks) {
        hsrCount = 1;
      }
      if (hsrCount > 0) {
        const candidates = [];
        for (const pk of parkCells) {
          const [px, py] = cellXY(pk);
          candidates.push({ pos: [px + 0.5, py + 0.5], access: [px, py + 0.5], regionId: null, bonus: 1.5, key: `p:${pk}` });
        }
        const artVertices = new Map();
        for (const e of arterialEdges) {
          const reg = e.owners.find((o) => typeof o === "string") ?? null;
          candidates.push({ pos: e.mid, access: e.mid, regionId: reg, bonus: 1.0, key: `m:${e.key}` });
          for (const pt of [e.a, e.b]) {
            const vk = K(pt[0], pt[1]);
            const cur = artVertices.get(vk) ?? { pos: pt, count: 0, regionId: reg };
            cur.count++;
            artVertices.set(vk, cur);
          }
        }
        for (const [vk, v] of [...artVertices.entries()].sort((a, b) => cmpStr(a[0], b[0]))) {
          if (v.count >= 2) candidates.push({ pos: v.pos, access: v.pos, regionId: v.regionId, bonus: 1.2 + v.count * 0.1, key: `v:${vk}` });
        }
        // Also include ring road midpoints as secondary outer-hub candidates so large compact continents can fit 2 well-spaced HSR stations
        for (const e of edges.filter((x) => x.kind === "ring")) {
          const reg = e.owners.find((o) => typeof o === "string") ?? null;
          candidates.push({ pos: e.mid, access: e.mid, regionId: reg, bonus: 0.4, key: `r:${e.key}` });
        }
        if (hsrCount === 1 && candidates.length) {
          candidates.sort((a, b) => {
            const sa = a.bonus - dist2(a.pos, contCen) * 0.35 + Math.min(1.5, minDistToPlaced(a.pos)) * 0.5;
            const sb = b.bonus - dist2(b.pos, contCen) * 0.35 + Math.min(1.5, minDistToPlaced(b.pos)) * 0.5;
            return sb - sa || cmpStr(a.key, b.key);
          });
          const c = candidates[0];
          addContStation("highSpeedRailStation", 0, c.pos, c.access, c.regionId);
        } else if (hsrCount === 2 && candidates.length >= 2) {
          let bestPair = null, bestScore = -Infinity;
          for (let i = 0; i < candidates.length; i++) {
            for (let j = i + 1; j < candidates.length; j++) {
              const ca = candidates[i], cb = candidates[j];
              const sep = dist2(ca.pos, cb.pos);
              if (sep < 3.0) continue;
              const clearA = Math.min(1.5, minDistToPlaced(ca.pos));
              const clearB = Math.min(1.5, minDistToPlaced(cb.pos));
              const score = sep * 1.3 + (ca.bonus + cb.bonus) * 1.1 + (clearA + clearB) * 0.5;
              if (score > bestScore + 1e-9) { bestScore = score; bestPair = [ca, cb]; }
            }
          }
          if (bestPair) {
            addContStation("highSpeedRailStation", 0, bestPair[0].pos, bestPair[0].access, bestPair[0].regionId);
            addContStation("highSpeedRailStation", 1, bestPair[1].pos, bestPair[1].access, bestPair[1].regionId);
          } else {
            addContStation("highSpeedRailStation", 0, candidates[0].pos, candidates[0].access, candidates[0].regionId);
          }
        }
      }
    }

    // 3. Light rail: along arterial roads between regions, well-spaced
    if (arterialEdges.length > 0) {
      const lrCands = arterialEdges.map((e) => {
        const reg = e.owners.find((o) => typeof o === "string") ?? null;
        return { pos: e.mid, access: e.mid, regionId: reg, key: e.key, distCen: dist2(e.mid, contCen) };
      });
      lrCands.sort((a, b) => a.distCen - b.distCen || cmpStr(a.key, b.key));
      const chosenLR = [];
      let lrIdx = 0;
      for (const c of lrCands) {
        if (minDistToPlaced(c.pos, ["highSpeedRailStation", "airport"]) < 0.85) continue;
        if (chosenLR.some((p) => dist2(p, c.pos) < TRAVEL_LIMITS.lightRailSpacing)) continue;
        chosenLR.push(c.pos);
        addContStation("lightRailStation", lrIdx++, c.pos, c.access, c.regionId);
      }
      if (chosenLR.length === 1 && lrCands.length >= 2) {
        const far = [...lrCands]
          .filter((c) => minDistToPlaced(c.pos, ["highSpeedRailStation", "airport"]) >= 0.65)
          .sort((a, b) => dist2(b.pos, chosenLR[0]) - dist2(a.pos, chosenLR[0]) || cmpStr(a.key, b.key))[0];
        if (far && dist2(far.pos, chosenLR[0]) >= 1.5) {
          addContStation("lightRailStation", lrIdx++, far.pos, far.access, far.regionId);
        }
      }
    }

    // 4. Pier: every coastal region touching open sea
    {
      let pierIdx = 0;
      for (const regId of regionIds) {
        const regSeaEdges = openSeaEdges.filter((e) => e.owners[0] === regId || e.owners[1] === regId);
        if (!regSeaEdges.length) continue;
        const regCen = cellsCentroid(state.regions[regId].cells);
        regSeaEdges.sort((a, b) => {
          const pa = [a.mid[0] + a.normal[0] * 0.55, a.mid[1] + a.normal[1] * 0.55];
          const pb = [b.mid[0] + b.normal[0] * 0.55, b.mid[1] + b.normal[1] * 0.55];
          const ca = Math.min(2.5, minDistToPlaced(pa, ["airport", "pier"]));
          const cb = Math.min(2.5, minDistToPlaced(pb, ["airport", "pier"]));
          const sa = ca * 2.0 - dist2(a.mid, regCen) * 0.35 + dist2(pa, contCen) * 0.15;
          const sb = cb * 2.0 - dist2(b.mid, regCen) * 0.35 + dist2(pb, contCen) * 0.15;
          return sb - sa || cmpStr(a.key, b.key);
        });
        const best = regSeaEdges[0];
        const [nx, ny] = best.normal;
        const localPos = [best.mid[0] + nx * 0.55, best.mid[1] + ny * 0.55];
        addContStation("pier", pierIdx++, localPos, best.mid, regId, { normal: [nx, ny], heading: round4(Math.atan2(ny, nx)) });
      }
    }

    // 5. Helipad: larger regions (>= helipadMinBlocks), plus at least 1 on the largest region of every continent
    {
      const bigRegions = regionIds.filter((id) => state.regions[id].cells.length >= TRAVEL_LIMITS.helipadMinBlocks);
      if (!bigRegions.length && regionIds.length) {
        const largest = [...regionIds].sort((a, b) => state.regions[b].cells.length - state.regions[a].cells.length || cmpStr(a, b))[0];
        bigRegions.push(largest);
      }
      let heliIdx = 0;
      for (const regId of bigRegions) {
        const reg = state.regions[regId];
        const regSet = new Set(reg.cells);
        const regCen = cellsCentroid(reg.cells);
        const cands = [];
        for (const pk of parkCells) {
          const [px, py] = cellXY(pk);
          const touches = DIRS.some(([dx, dy]) => regSet.has(K(px + dx, py + dy)));
          if (!touches) continue;
          cands.push({ pos: [px + 0.5, py + 0.5], access: [px, py + 0.5], prio: 3, key: `pk:${pk}` });
        }
        for (const e of openSeaEdges) {
          if (e.owners[0] !== regId && e.owners[1] !== regId) continue;
          const [nx, ny] = e.normal;
          cands.push({ pos: [e.mid[0] + nx * 0.35, e.mid[1] + ny * 0.35], access: e.mid, prio: 2, key: `co:${e.key}` });
        }
        const vSeen = new Set();
        for (const e of edges) {
          if (e.owners[0] !== regId && e.owners[1] !== regId) continue;
          if (e.kind !== "arterial" && e.kind !== "ring") continue;
          for (const pt of [e.a, e.b]) {
            const vk = K(pt[0], pt[1]);
            if (vSeen.has(vk)) continue;
            vSeen.add(vk);
            cands.push({ pos: pt, access: pt, prio: 1, key: `vx:${vk}` });
          }
        }
        if (!cands.length) {
          const e = edges.find((x) => x.owners[0] === regId || x.owners[1] === regId);
          if (e) cands.push({ pos: e.mid, access: e.mid, prio: 0, key: `fb:${e.key}` });
        }
        cands.sort((a, b) => {
          const clearA = Math.min(1.6, minDistToPlaced(a.pos));
          const clearB = Math.min(1.6, minDistToPlaced(b.pos));
          const sa = a.prio * 1.2 + clearA * 1.8 - dist2(a.pos, regCen) * 0.25;
          const sb = b.prio * 1.2 + clearB * 1.8 - dist2(b.pos, regCen) * 0.25;
          return sb - sa || cmpStr(a.key, b.key);
        });
        if (cands.length) {
          addContStation("helipad", heliIdx++, cands[0].pos, cands[0].access, regId);
        }
      }
    }

    // 6. Taxi stand & Motorcycle stop: every region has both on its road edges
    {
      let taxiIdx = 0, motoIdx = 0;
      for (const regId of regionIds) {
        const reg = state.regions[regId];
        const regCen = cellsCentroid(reg.cells);
        const regEdges = edges.filter((e) => e.owners[0] === regId || e.owners[1] === regId);
        if (!regEdges.length) continue;

        const taxiCands = [...regEdges].sort((a, b) => {
          const pa = a.kind === "arterial" ? 1.0 : a.kind === "ring" ? 0.7 : 0.2;
          const pb = b.kind === "arterial" ? 1.0 : b.kind === "ring" ? 0.7 : 0.2;
          const ca = Math.min(1.2, minDistToPlaced(a.mid));
          const cb = Math.min(1.2, minDistToPlaced(b.mid));
          const sa = pa + ca * 1.5 - dist2(a.mid, regCen) * 0.4;
          const sb = pb + cb * 1.5 - dist2(b.mid, regCen) * 0.4;
          return sb - sa || cmpStr(a.key, b.key);
        });
        const taxiEdge = taxiCands[0];
        addContStation("taxiStand", taxiIdx++, taxiEdge.mid, taxiEdge.mid, regId);

        const motoCands = [...regEdges].sort((a, b) => {
          const pa = a.kind === "street" ? 1.0 : a.kind === "arterial" ? 0.6 : 0.4;
          const pb = b.kind === "street" ? 1.0 : b.kind === "arterial" ? 0.6 : 0.4;
          const ca = Math.min(1.2, minDistToPlaced(a.mid));
          const cb = Math.min(1.2, minDistToPlaced(b.mid));
          const dtA = Math.min(1.5, dist2(a.mid, taxiEdge.mid));
          const dtB = Math.min(1.5, dist2(b.mid, taxiEdge.mid));
          const sa = pa + ca * 1.2 + dtA * 0.9 - dist2(a.mid, regCen) * 0.35;
          const sb = pb + cb * 1.2 + dtB * 0.9 - dist2(b.mid, regCen) * 0.35;
          return sb - sa || cmpStr(a.key, b.key);
        });
        const motoEdge = motoCands[0];
        addContStation("motorcycleStop", motoIdx++, motoEdge.mid, motoEdge.mid, regId);
      }
    }
  }

  return { mode: "continent", stations, byKind, byMode, byContinent, byRegion, byIsland };
}

// ---------------------------------------------------------------- chooseMode

function weightedPick(items, rng) {
  let total = 0;
  for (const it of items) total += it.w;
  if (total <= 0) return items[0].mode;
  let r = rng() * total;
  for (const it of items) {
    r -= it.w;
    if (r <= 0) return it.mode;
  }
  return items[items.length - 1].mode;
}

/**
 * Choose a transport mode for a trip based on distance, geography, and recall flag.
 *   trip: {
 *     distance: number,
 *     sameRegion?: boolean,
 *     sameContinent?: boolean,
 *     crossSea?: boolean,
 *     archipelago?: boolean,        // or worldMode: "archipelago" | "continent"
 *     recall?: boolean,
 *     availableModes?: string[] | Set<string>,
 *   }
 *   rng:  optional () => [0, 1) (defaults to Math.random)
 * → mode id ("walk" | "run" | "motorcycle" | "taxi" | "lightRail" | "highSpeedRail" | "ferry" | "helicopter" | "plane")
 */
export function chooseMode(trip, rng = Math.random) {
  const dist = Math.max(0, Number(trip?.distance) || 0);
  const recall = Boolean(trip?.recall);
  const archipelago = Boolean(trip?.archipelago || trip?.worldMode === "archipelago");
  const crossSea = Boolean(trip?.crossSea ?? (trip?.sameContinent === false));
  const sameRegion = Boolean(trip?.sameRegion) && !crossSea;
  const avail = trip?.availableModes
    ? (trip.availableModes instanceof Set ? trip.availableModes : new Set(trip.availableModes))
    : null;
  const allowed = (id) => (!avail || avail.has(id)) && (!recall || TRAVEL_MODES[id].fast);

  // Archipelago mode: same island -> walk (or run on recall); across sea -> ferry / helicopter / plane
  if (archipelago && !crossSea) {
    if (recall) return allowed("run") ? "run" : (avail ? [...avail].find((m) => TRAVEL_MODES[m]?.fast) ?? "run" : "run");
    return allowed("walk") ? "walk" : (allowed("run") ? "run" : "walk");
  }

  let pool;
  if (crossSea) {
    pool = ["ferry", "helicopter", "plane"];
  } else if (sameRegion) {
    pool = ["walk", "run", "motorcycle", "taxi"];
  } else {
    pool = ["walk", "run", "motorcycle", "taxi", "lightRail", "highSpeedRail"];
  }

  const inRange = [];
  for (const id of pool) {
    if (!allowed(id)) continue;
    const spec = TRAVEL_MODES[id];
    if (dist >= spec.minDist && dist <= spec.maxDist) {
      let w = spec.weight;
      if (recall) w *= Math.sqrt(spec.speed);
      if (!crossSea && sameRegion && id === "lightRail" && dist < 5.0) w *= 0.25;
      if (!crossSea && !sameRegion && id === "highSpeedRail" && dist >= 8.0) w *= 1.4;
      if (!crossSea && !sameRegion && id === "lightRail" && dist >= 4.5 && dist <= 14.0) w *= 1.25;
      if (crossSea && id === "plane" && dist >= 14.0) w *= 1.6;
      if (crossSea && id === "ferry" && dist > 16.0) w *= 0.45;
      inRange.push({ mode: id, w });
    }
  }

  if (inRange.length) return weightedPick(inRange, rng);

  const eligible = pool.filter(allowed);
  if (eligible.length) {
    eligible.sort((a, b) => {
      const sa = TRAVEL_MODES[a], sb = TRAVEL_MODES[b];
      const da = dist < sa.minDist ? sa.minDist - dist : dist > sa.maxDist ? dist - sa.maxDist : 0;
      const db = dist < sb.minDist ? sb.minDist - dist : dist > sb.maxDist ? dist - sb.maxDist : 0;
      if (Math.abs(da - db) > 1e-6) return da - db;
      return recall ? sb.speed - sa.speed : cmpStr(a, b);
    });
    return eligible[0];
  }

  if (crossSea) return recall ? "helicopter" : "ferry";
  return recall ? "run" : "walk";
}

// ---------------------------------------------------------------- duration compression

/**
 * Smooth C¹ duration compression: linear up to 60% of `cap`, then asymptotically approaches `cap`
 * so the returned duration is strictly <= cap and monotonically increasing with `raw`.
 */
export function compressDuration(raw, cap) {
  if (!(raw > 0)) return 0;
  const knee = cap * 0.6;
  if (raw <= knee) return raw;
  const span = cap - knee;
  const excess = raw - knee;
  return knee + (span * excess) / (excess + span);
}

function rawLegDuration(mode, distance, recall = false) {
  if (!(distance > 1e-6)) return 0;
  const spec = TRAVEL_MODES[mode] ?? TRAVEL_MODES.walk;
  const overhead = recall ? spec.overhead * 0.5 : spec.overhead;
  const raw = distance / spec.speed + overhead;
  return recall ? raw * 0.8 : raw;
}

// ---------------------------------------------------------------- road graph & routing

const graphCache = new WeakMap();

function getRoadGraph(state) {
  let g = graphCache.get(state);
  if (g) return g;
  const { edges } = collectContinentEdges(state);
  const adj = new Map();
  const add = (a, b, kind) => {
    const ka = K(a[0], a[1]), kb = K(b[0], b[1]);
    if (!adj.has(ka)) adj.set(ka, { pt: a, edges: [] });
    if (!adj.has(kb)) adj.set(kb, { pt: b, edges: [] });
    adj.get(ka).edges.push({ to: kb, pt: b, kind });
    adj.get(kb).edges.push({ to: ka, pt: a, kind });
  };
  for (const e of edges) add(e.a, e.b, e.kind);
  g = { adj, edges };
  graphCache.set(state, g);
  return g;
}

function projectToRoad(localPt, graph) {
  let best = null, bestD = Infinity;
  for (const e of graph.edges) {
    const [ax, ay] = e.a, [bx, by] = e.b;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, (localPt[0] - ax) * dx + (localPt[1] - ay) * dy));
    const px = ax + dx * t, py = ay + dy * t;
    const d = Math.hypot(localPt[0] - px, localPt[1] - py);
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && (!best || cmpStr(e.key, best.edge.key) < 0))) {
      bestD = d;
      best = { pt: [px, py], edge: e, t, dist: d };
    }
  }
  return best;
}

function edgeWeight(kind, mode) {
  if (mode === "highSpeedRail") return kind === "arterial" ? 1.0 : kind === "ring" ? 1.1 : kind === "park" ? 1.6 : 4.0;
  if (mode === "lightRail") return kind === "arterial" ? 1.0 : kind === "ring" ? 1.3 : kind === "park" ? 1.8 : 3.2;
  if (mode === "taxi" || mode === "motorcycle") return kind === "arterial" ? 1.0 : kind === "ring" ? 1.05 : kind === "street" ? 1.2 : 1.5;
  return 1.0;
}

function routeOnContinent(localFrom, localTo, continent, mode) {
  const [ox, oy] = continent.offset;
  const graph = getRoadGraph(continent.state);
  if (!graph.edges.length) {
    return simplifyPolyline([[localFrom[0] + ox, localFrom[1] + oy], [localTo[0] + ox, localTo[1] + oy]]);
  }
  const pA = projectToRoad(localFrom, graph);
  const pB = projectToRoad(localTo, graph);

  if (pA.edge.key === pB.edge.key) {
    const pts = [];
    if (pA.dist > 1e-5) pts.push(localFrom);
    pts.push(pA.pt, pB.pt);
    if (pB.dist > 1e-5) pts.push(localTo);
    return simplifyPolyline(pts.map(([x, y]) => [x + ox, y + oy]));
  }

  const START = "__S__", END = "__E__";
  const extra = new Map();
  const linkVirtual = (vKey, proj) => {
    const ka = K(proj.edge.a[0], proj.edge.a[1]);
    const kb = K(proj.edge.b[0], proj.edge.b[1]);
    const w = edgeWeight(proj.edge.kind, mode);
    extra.set(vKey, [
      { to: ka, cost: proj.t * w, pt: proj.edge.a },
      { to: kb, cost: (1 - proj.t) * w, pt: proj.edge.b },
    ]);
    return { ka, kb, w };
  };
  linkVirtual(START, pA);
  const endInfo = linkVirtual(END, pB);

  const dist = new Map([[START, 0]]);
  const prev = new Map();
  const visited = new Set();
  const queue = [{ id: START, d: 0 }];

  while (queue.length) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].d < queue[bi].d) bi = i;
    const { id: u, d } = queue[bi];
    queue[bi] = queue[queue.length - 1];
    queue.pop();
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === END) break;

    const neighbors = [];
    if (u === START) {
      for (const e of extra.get(START)) neighbors.push(e);
    } else if (u !== END) {
      const node = graph.adj.get(u);
      if (node) {
        for (const e of node.edges) neighbors.push({ to: e.to, cost: edgeWeight(e.kind, mode) });
      }
      if (u === endInfo.ka) neighbors.push({ to: END, cost: pB.t * endInfo.w });
      if (u === endInfo.kb) neighbors.push({ to: END, cost: (1 - pB.t) * endInfo.w });
    }

    for (const nb of neighbors) {
      if (visited.has(nb.to)) continue;
      const nd = d + nb.cost;
      if (nd < (dist.get(nb.to) ?? Infinity) - 1e-12) {
        dist.set(nb.to, nd);
        prev.set(nb.to, u);
        queue.push({ id: nb.to, d: nd });
      }
    }
  }

  const localPts = [];
  if (pA.dist > 1e-5) localPts.push(localFrom);
  if (prev.has(END)) {
    const chain = [];
    let cur = END;
    while (cur != null) {
      chain.push(cur);
      cur = prev.get(cur);
    }
    chain.reverse();
    for (const id of chain) {
      if (id === START) localPts.push(pA.pt);
      else if (id === END) localPts.push(pB.pt);
      else localPts.push(graph.adj.get(id).pt);
    }
  } else {
    localPts.push(pA.pt, pB.pt);
  }
  if (pB.dist > 1e-5) localPts.push(localTo);

  return simplifyPolyline(localPts.map(([x, y]) => [x + ox, y + oy]));
}

// ---------------------------------------------------------------- sea & air routing

function buildArc(a, b, bulge = 0.08, segments = 14) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return [roundPt(a), roundPt(b)];
  const mx = (a[0] + b[0]) / 2 - (dy / d) * (d * bulge);
  const my = (a[1] + b[1]) / 2 + (dx / d) * (d * bulge);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    pts.push(roundPt([
      u * u * a[0] + 2 * u * t * mx + t * t * b[0],
      u * u * a[1] + 2 * u * t * my + t * t * b[1],
    ]));
  }
  return pts;
}

function waterSegmentBlocked(a, b, W) {
  if (W.mode === "archipelago") {
    for (const isl of W.islands) {
      if (segmentHitsCircle(a, b, isl.x, isl.y, isl.radius * 0.92)) return true;
    }
    return false;
  }
  for (const cont of W.continents) {
    const [ox, oy] = cont.offset;
    const own = ownerMap(cont.state);
    const bd = cont.state.bounds;
    if (!bd || !segmentHitsBox(a, b, bd.minX + ox - 0.15, bd.minY + oy - 0.15, bd.maxX + 1 + ox + 0.15, bd.maxY + 1 + oy + 0.15)) {
      continue;
    }
    for (const k of own.keys()) {
      const [x, y] = cellXY(k);
      if (segmentHitsBox(a, b, x + ox - 0.08, y + oy - 0.08, x + 1 + ox + 0.08, y + 1 + oy + 0.08)) return true;
    }
  }
  return false;
}

function routeBySea(fromPt, toPt, W) {
  if (!waterSegmentBlocked(fromPt, toPt, W)) {
    for (const sign of [1, -1]) {
      const arc = buildArc(fromPt, toPt, 0.05 * sign, 10);
      let ok = true;
      for (let i = 1; i < arc.length; i++) if (waterSegmentBlocked(arc[i - 1], arc[i], W)) { ok = false; break; }
      if (ok) return arc;
    }
    return [roundPt(fromPt), roundPt(toPt)];
  }

  const nodes = [fromPt, toPt];
  const pad = 0.85;
  if (W.mode === "archipelago") {
    for (const isl of W.islands) {
      const r = isl.radius + 0.65;
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        nodes.push([isl.x + Math.cos(ang) * r, isl.y + Math.sin(ang) * r]);
      }
    }
  } else {
    for (const cont of W.continents) {
      const b = cont.state.bounds;
      if (!b) continue;
      const [ox, oy] = cont.offset;
      const x0 = b.minX + ox - pad, x1 = b.maxX + 1 + ox + pad;
      const y0 = b.minY + oy - pad, y1 = b.maxY + 1 + oy + pad;
      nodes.push([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
      nodes.push([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1], [x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]);
    }
  }

  const n = nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  dist[0] = 0;

  for (let step = 0; step < n; step++) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u === -1 || u === 1) break;
    done[u] = 1;
    for (let v = 0; v < n; v++) {
      if (done[v] || u === v) continue;
      const d = dist2(nodes[u], nodes[v]);
      if (dist[u] + d >= dist[v] - 1e-9) continue;
      if (waterSegmentBlocked(nodes[u], nodes[v], W)) continue;
      dist[v] = dist[u] + d;
      prev[v] = u;
    }
  }

  if (prev[1] === -1) return buildArc(fromPt, toPt, 0.14, 12);
  const raw = [];
  for (let cur = 1; cur !== -1; cur = prev[cur]) raw.push(nodes[cur]);
  raw.reverse();
  if (raw.length >= 3) {
    const smooth = [raw[0]];
    for (let i = 1; i < raw.length - 1; i++) {
      const p0 = raw[i - 1], p1 = raw[i], p2 = raw[i + 1];
      smooth.push([p1[0] * 0.78 + p0[0] * 0.22, p1[1] * 0.78 + p0[1] * 0.22]);
      smooth.push([p1[0] * 0.78 + p2[0] * 0.22, p1[1] * 0.78 + p2[1] * 0.22]);
    }
    smooth.push(raw[raw.length - 1]);
    let ok = true;
    for (let i = 1; i < smooth.length; i++) if (waterSegmentBlocked(smooth[i - 1], smooth[i], W)) { ok = false; break; }
    if (ok) return simplifyPolyline(smooth);
  }
  return simplifyPolyline(raw);
}

// ---------------------------------------------------------------- endpoint resolution

/** Pick a deterministic roadside access point on a region (always on a road edge, outside houses). */
export function regionRoadPoint(continent, regionId, rng = null) {
  const { edges } = collectContinentEdges(continent.state);
  const [ox, oy] = continent.offset ?? [0, 0];
  const regEdges = edges.filter((e) => e.owners[0] === regionId || e.owners[1] === regionId);
  if (!regEdges.length) {
    const cells = continent.state.regions?.[regionId]?.cells ?? [];
    const c = cellsCentroid(cells);
    return roundPt([c[0] + ox, c[1] + oy]);
  }
  const idx = rng ? Math.floor(rng() * regEdges.length) : Math.floor(regEdges.length / 2);
  const e = regEdges[Math.max(0, Math.min(regEdges.length - 1, idx))];
  return roundPt([e.mid[0] + ox, e.mid[1] + oy]);
}

function resolveEndpoint(end, W) {
  if (W.mode === "archipelago") {
    let isl = null;
    if (end?.islandId != null) isl = W.islands.find((i) => i.id === String(end.islandId)) ?? null;
    let pos = null;
    if (Array.isArray(end)) pos = [Number(end[0]), Number(end[1])];
    else if (Array.isArray(end?.pos)) pos = [Number(end.pos[0]), Number(end.pos[1])];
    else if (end && Number.isFinite(end.x) && Number.isFinite(end.y)) pos = [Number(end.x), Number(end.y)];
    if (!isl && pos) {
      let bd = Infinity;
      for (const candidate of W.islands) {
        const d = Math.hypot(pos[0] - candidate.x, pos[1] - candidate.y) - candidate.radius;
        if (d < bd) { bd = d; isl = candidate; }
      }
    }
    if (!pos && isl) pos = [isl.x, isl.y];
    if (!pos) pos = [0, 0];
    return { pos: roundPt(pos), localPos: isl ? roundPt([pos[0] - isl.x, pos[1] - isl.y]) : roundPt(pos), continent: null, continentId: null, regionId: null, island: isl, islandId: isl?.id ?? null };
  }

  let cont = null;
  let regionId = end?.regionId != null ? String(end.regionId) : null;
  if (end?.continentId != null) cont = W.continents.find((c) => c.id === String(end.continentId)) ?? null;
  if (!cont && regionId != null) cont = W.continents.find((c) => c.state.regions?.[regionId]) ?? null;

  let pos = null;
  if (Array.isArray(end)) pos = [Number(end[0]), Number(end[1])];
  else if (Array.isArray(end?.pos)) pos = [Number(end.pos[0]), Number(end.pos[1])];
  else if (end && Number.isFinite(end.x) && Number.isFinite(end.y)) pos = [Number(end.x), Number(end.y)];
  else if (end?.cell && cont) {
    const [cx, cy] = Array.isArray(end.cell) ? end.cell : cellXY(end.cell);
    pos = [cx + cont.offset[0], cy + 0.5 + cont.offset[1]];
  }

  if (!cont && pos) {
    let bestD = Infinity;
    for (const c of W.continents) {
      const [ox, oy] = c.offset;
      const b = c.state.bounds;
      if (!b) continue;
      const dx = Math.max(b.minX + ox - pos[0], 0, pos[0] - (b.maxX + 1 + ox));
      const dy = Math.max(b.minY + oy - pos[1], 0, pos[1] - (b.maxY + 1 + oy));
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; cont = c; }
    }
  }
  if (!cont) cont = W.continents[0] ?? null;

  if (!pos && cont && regionId != null) {
    pos = regionRoadPoint(cont, regionId);
  }
  if (!pos && cont) {
    const firstReg = Object.keys(cont.state.regions ?? {}).sort(cmpStr)[0];
    pos = firstReg ? regionRoadPoint(cont, firstReg) : [cont.offset[0], cont.offset[1]];
  }
  if (!pos) pos = [0, 0];

  const [ox, oy] = cont ? cont.offset : [0, 0];
  const localPos = [pos[0] - ox, pos[1] - oy];

  if (regionId == null && cont) {
    const k = K(Math.floor(localPos[0]), Math.floor(localPos[1]));
    if (cont.state.cells[k]) {
      regionId = cont.state.cells[k];
    } else {
      let bd = Infinity;
      for (const ck of Object.keys(cont.state.cells).sort(cmpCell)) {
        const [cx, cy] = cellXY(ck);
        const d = Math.hypot(localPos[0] - (cx + 0.5), localPos[1] - (cy + 0.5));
        if (d < bd) { bd = d; regionId = cont.state.cells[ck]; }
      }
    }
  }

  return {
    pos: roundPt(pos),
    localPos: roundPt(localPos),
    continent: cont,
    continentId: cont?.id ?? null,
    regionId,
    island: null,
    islandId: null,
  };
}

// ---------------------------------------------------------------- planTrip

function nearestStation(pt, list) {
  let best = null, bd = Infinity;
  for (const s of list) {
    const d = dist2(pt, s.pos);
    if (d < bd - 1e-9 || (Math.abs(d - bd) <= 1e-9 && (!best || cmpStr(s.id, best.id) < 0))) {
      bd = d;
      best = s;
    }
  }
  return best;
}

function makeFeederLeg(fromPt, toPt, continent, W, recall, fromStation, toStation) {
  const direct = dist2(fromPt, toPt);
  if (direct < 1e-4) return null;
  let mode;
  if (W.mode === "archipelago") {
    mode = recall ? "run" : "walk";
  } else {
    const useTaxi = direct > TRAVEL_LIMITS.feederTaxiDistance;
    mode = useTaxi ? "taxi" : (recall ? "run" : "walk");
  }
  let polyline;
  if (W.mode === "continent" && continent) {
    const [ox, oy] = continent.offset;
    polyline = routeOnContinent([fromPt[0] - ox, fromPt[1] - oy], [toPt[0] - ox, toPt[1] - oy], continent, mode);
  } else {
    polyline = [roundPt(fromPt), roundPt(toPt)];
  }
  const distance = polylineLength(polyline);
  return {
    mode,
    surface: TRAVEL_MODES[mode].surface,
    polyline,
    distance: round4(distance),
    duration: 0,
    fromStation: fromStation ?? null,
    toStation: toStation ?? null,
  };
}

/**
 * Plan a complete multi-leg trip from `from` to `to` in `world`.
 *   from, to: { x, y, continentId?, regionId?, islandId? } | { regionId } | { islandId } | [x, y]
 *   world:    continent world ({ mode?: "continent", continents: [{ id, state, offset? }] })
 *             or archipelago world ({ mode: "archipelago", islands: [{ id, x, y, radius }] })
 *   opts:     { recall?: boolean, rng?: () => number, seed?: number, mode?: string, stations?: object }
 */
export function planTrip(from, to, world, opts = {}) {
  const W = normalizeWorld(world);
  const st = opts.stations ?? W.stations ?? stationsFor(W);
  const recall = Boolean(opts.recall);
  const rng = opts.rng ?? (opts.seed != null ? createRng(opts.seed) : Math.random);

  const A = resolveEndpoint(from, W);
  const B = resolveEndpoint(to, W);
  const directDistance = dist2(A.pos, B.pos);
  const sameContinent = W.mode === "archipelago"
    ? (A.islandId != null && A.islandId === B.islandId)
    : (A.continentId != null && A.continentId === B.continentId);
  const crossSea = !sameContinent;
  const sameRegion = W.mode === "continent" && sameContinent && A.regionId != null && A.regionId === B.regionId;

  const stationPairFor = (kind) => {
    if (W.mode === "archipelago") {
      const listA = (st.byIsland[A.islandId] ?? []).filter((s) => s.kind === kind);
      const listB = (st.byIsland[B.islandId] ?? []).filter((s) => s.kind === kind);
      const sA = nearestStation(A.pos, listA), sB = nearestStation(B.pos, listB);
      if (!sA || !sB || sA.id === sB.id) return null;
      return [sA, sB];
    }
    const listA = (st.byContinent[A.continentId] ?? []).filter((s) => s.kind === kind);
    const listB = (st.byContinent[B.continentId] ?? []).filter((s) => s.kind === kind);
    const sA = nearestStation(A.pos, listA), sB = nearestStation(B.pos, listB);
    if (!sA || !sB || sA.id === sB.id) return null;
    if (sameContinent) {
      const railSpan = dist2(sA.pos, sB.pos);
      const feeder = dist2(A.pos, sA.pos) + dist2(B.pos, sB.pos);
      if (railSpan < 1.2 || feeder > directDistance * 1.15) return null;
    }
    return [sA, sB];
  };

  const availableModes = new Set();
  if (crossSea) {
    if (stationPairFor("pier")) availableModes.add("ferry");
    if (stationPairFor("helipad")) availableModes.add("helicopter");
    if (stationPairFor("airport")) availableModes.add("plane");
  } else if (W.mode === "archipelago") {
    availableModes.add("walk");
    availableModes.add("run");
  } else {
    availableModes.add("walk");
    availableModes.add("run");
    availableModes.add("motorcycle");
    availableModes.add("taxi");
    if (stationPairFor("lightRailStation")) availableModes.add("lightRail");
    if (stationPairFor("highSpeedRailStation")) availableModes.add("highSpeedRail");
  }

  const primaryMode = opts.mode && TRAVEL_MODES[opts.mode]
    ? opts.mode
    : chooseMode({
      distance: directDistance,
      sameRegion,
      sameContinent,
      crossSea,
      archipelago: W.mode === "archipelago",
      recall,
      availableModes: availableModes.size ? availableModes : null,
    }, rng);

  const legs = [];

  if (directDistance < 1e-4) {
    legs.push({
      mode: primaryMode,
      surface: TRAVEL_MODES[primaryMode].surface,
      polyline: [A.pos, B.pos],
      distance: 0,
      duration: 0,
      fromStation: null,
      toStation: null,
    });
  } else if (primaryMode === "walk" || primaryMode === "run" || primaryMode === "taxi") {
    const polyline = (W.mode === "continent" && A.continent)
      ? routeOnContinent(A.localPos, B.localPos, A.continent, primaryMode)
      : [A.pos, B.pos];
    legs.push({
      mode: primaryMode,
      surface: TRAVEL_MODES[primaryMode].surface,
      polyline,
      distance: round4(polylineLength(polyline)),
      duration: 0,
      fromStation: null,
      toStation: null,
    });
  } else if (primaryMode === "motorcycle") {
    const motos = (st.byContinent[A.continentId] ?? []).filter((s) => s.kind === "motorcycleStop");
    const mA = nearestStation(A.pos, motos);
    const usePickupStand = mA && dist2(A.pos, mA.pos) > 0.25 && dist2(A.pos, mA.pos) < directDistance * 0.4;
    if (usePickupStand) {
      const accessLeg = makeFeederLeg(A.pos, mA.access, A.continent, W, recall, null, mA.id);
      if (accessLeg) legs.push(accessLeg);
      const ridePoly = routeOnContinent(mA.localAccess, B.localPos, A.continent, "motorcycle");
      legs.push({
        mode: "motorcycle",
        surface: "ground",
        polyline: ridePoly,
        distance: round4(polylineLength(ridePoly)),
        duration: 0,
        fromStation: mA.id,
        toStation: null,
      });
    } else {
      const ridePoly = routeOnContinent(A.localPos, B.localPos, A.continent, "motorcycle");
      legs.push({
        mode: "motorcycle",
        surface: "ground",
        polyline: ridePoly,
        distance: round4(polylineLength(ridePoly)),
        duration: 0,
        fromStation: mA && dist2(A.pos, mA.pos) <= 0.25 ? mA.id : null,
        toStation: null,
      });
    }
  } else if (primaryMode === "lightRail" || primaryMode === "highSpeedRail") {
    const kind = TRAVEL_MODES[primaryMode].stationKind;
    const pair = stationPairFor(kind);
    if (pair) {
      const [sA, sB] = pair;
      const leg1 = makeFeederLeg(A.pos, sA.access, A.continent, W, recall, null, sA.id);
      if (leg1) legs.push(leg1);
      const railPoly = routeOnContinent(sA.localAccess, sB.localAccess, A.continent, primaryMode);
      legs.push({
        mode: primaryMode,
        surface: "rail",
        polyline: railPoly,
        distance: round4(polylineLength(railPoly)),
        duration: 0,
        fromStation: sA.id,
        toStation: sB.id,
      });
      const leg3 = makeFeederLeg(sB.access, B.pos, B.continent, W, recall, sB.id, null);
      if (leg3) legs.push(leg3);
    } else {
      const poly = A.continent ? routeOnContinent(A.localPos, B.localPos, A.continent, "taxi") : [A.pos, B.pos];
      legs.push({
        mode: "taxi",
        surface: "ground",
        polyline: poly,
        distance: round4(polylineLength(poly)),
        duration: 0,
        fromStation: null,
        toStation: null,
      });
    }
  } else if (primaryMode === "ferry" || primaryMode === "helicopter" || primaryMode === "plane") {
    const stKind = TRAVEL_MODES[primaryMode].stationKind;
    const pair = stationPairFor(stKind);
    const sA = pair?.[0] ?? null;
    const sB = pair?.[1] ?? null;
    const startHub = sA ? sA.pos : A.pos;
    const endHub = sB ? sB.pos : B.pos;

    if (sA) {
      const leg1 = makeFeederLeg(A.pos, sA.access, A.continent, W, recall, null, sA.id);
      if (leg1) {
        if (dist2(sA.access, sA.pos) > 1e-4) {
          leg1.polyline = simplifyPolyline([...leg1.polyline, sA.pos]);
          leg1.distance = round4(polylineLength(leg1.polyline));
        }
        legs.push(leg1);
      } else if (dist2(A.pos, sA.pos) > 1e-4) {
        const m = recall ? "run" : "walk";
        legs.push({
          mode: m,
          surface: "ground",
          polyline: [A.pos, sA.pos],
          distance: round4(dist2(A.pos, sA.pos)),
          duration: 0,
          fromStation: null,
          toStation: sA.id,
        });
      }
    }

    let mainPoly;
    if (primaryMode === "ferry") {
      mainPoly = routeBySea(startHub, endHub, W);
    } else if (primaryMode === "helicopter") {
      mainPoly = buildArc(startHub, endHub, 0.06, 12);
    } else {
      mainPoly = buildArc(startHub, endHub, -0.12, 16);
    }
    legs.push({
      mode: primaryMode,
      surface: TRAVEL_MODES[primaryMode].surface,
      polyline: mainPoly,
      distance: round4(polylineLength(mainPoly)),
      duration: 0,
      fromStation: sA?.id ?? null,
      toStation: sB?.id ?? null,
    });

    if (sB) {
      const leg3 = makeFeederLeg(sB.access, B.pos, B.continent, W, recall, sB.id, null);
      if (leg3) {
        if (dist2(sB.pos, sB.access) > 1e-4) {
          leg3.polyline = simplifyPolyline([sB.pos, ...leg3.polyline]);
          leg3.distance = round4(polylineLength(leg3.polyline));
        }
        legs.push(leg3);
      } else if (dist2(sB.pos, B.pos) > 1e-4) {
        const m = recall ? "run" : "walk";
        legs.push({
          mode: m,
          surface: "ground",
          polyline: [sB.pos, B.pos],
          distance: round4(dist2(sB.pos, B.pos)),
          duration: 0,
          fromStation: sB.id,
          toStation: null,
        });
      }
    }
  }

  const raws = legs.map((l) => rawLegDuration(l.mode, l.distance, recall));
  if (recall) {
    const rawTotal = raws.reduce((s, v) => s + v, 0);
    const compressedTotal = compressDuration(rawTotal, TRAVEL_LIMITS.maxRecallDuration);
    const scale = rawTotal > 0 ? compressedTotal / rawTotal : 0;
    legs.forEach((l, i) => { l.duration = round4(raws[i] * scale); });
  } else {
    legs.forEach((l, i) => {
      const cap = TRAVEL_MODES[l.mode]?.maxLegDuration ?? TRAVEL_LIMITS.maxLegDuration;
      l.duration = round4(compressDuration(raws[i], cap));
    });
  }

  const totalDistance = round4(legs.reduce((s, l) => s + l.distance, 0));
  const totalDuration = round4(legs.reduce((s, l) => s + l.duration, 0));

  return {
    mode: primaryMode,
    recall,
    crossSea,
    sameContinent,
    sameRegion,
    from: { pos: A.pos, continentId: A.continentId, regionId: A.regionId, islandId: A.islandId },
    to: { pos: B.pos, continentId: B.continentId, regionId: B.regionId, islandId: B.islandId },
    distance: totalDistance,
    directDistance: round4(directDistance),
    duration: totalDuration,
    legs,
  };
}

// ---------------------------------------------------------------- animation sampling

/** Sample a planned trip at elapsed time `t` (seconds): returns position, heading, active leg, progress. */
export function sampleTripAt(trip, t) {
  const legs = trip?.legs ?? [];
  if (!legs.length) return { pos: [0, 0], heading: 0, legIndex: 0, leg: null, mode: trip?.mode ?? "walk", progress: 1, done: true };
  let rem = Math.max(0, Number(t) || 0);
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const dur = leg.duration;
    if (rem <= dur || i === legs.length - 1) {
      const u = dur > 1e-6 ? Math.min(1, rem / dur) : 1;
      const { pos, heading } = samplePolyline(leg.polyline, u);
      const totalDur = trip.duration || legs.reduce((s, l) => s + l.duration, 0);
      return {
        pos,
        heading,
        legIndex: i,
        leg,
        mode: leg.mode,
        progress: totalDur > 1e-6 ? Math.min(1, Math.max(0, t) / totalDur) : 1,
        done: t >= totalDur && totalDur >= 0,
      };
    }
    rem -= dur;
  }
  const last = legs[legs.length - 1];
  const end = last.polyline[last.polyline.length - 1];
  return { pos: end, heading: 0, legIndex: legs.length - 1, leg: last, mode: last.mode, progress: 1, done: true };
}

function samplePolyline(pts, u) {
  if (!pts.length) return { pos: [0, 0], heading: 0 };
  if (pts.length === 1) return { pos: pts[0], heading: 0 };
  const total = polylineLength(pts);
  if (total < 1e-9) return { pos: pts[0], heading: 0 };
  let target = Math.max(0, Math.min(1, u)) * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const segLen = dist2(a, b);
    if (target <= segLen + 1e-9 || i === pts.length - 1) {
      const f = segLen > 1e-9 ? Math.max(0, Math.min(1, target / segLen)) : 0;
      return {
        pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
        heading: Math.atan2(b[1] - a[1], b[0] - a[0]),
      };
    }
    target -= segLen;
  }
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  return { pos: b, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

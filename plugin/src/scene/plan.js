// Island plans (docs/M4-style-character.md §1): before anything is placed, the island's style lays
// out a town — streets, the lots along them (where, which way they face, how big, what for), the
// plaza, a landmark, the work district — and layoutSteps (islands.js) only fills the lots in.
//
//   grid     cyberpunk, research, outpost: orthogonal streets along the island's main axis (the dock →
//            the far coast) cut it into blocks; lots line the avenues, fronts to the street, two rows
//            back to back in a block; the plaza is the crossing in the middle, the work district a
//            block of its own. Research and the outpost keep their homes on the side away from it.
//   axis     chinese, wafu: an axis from the dock through the plaza to a landmark lot at the far end;
//            lots face it in mirrored pairs, and lanes off it (courtyards) are lined the same way.
//            Wafu keeps the last stretch before the shrine for trees and lanterns (the sandō).
//   square   medieval, cottage: a market square in the middle, its frontage facing in, streets
//            radiating from it (four or eight for the medieval town, a star of 3–8 for a village), a
//            ring road on a big island; lots along all of them facing the street.
//   harbor   mediterranean, nordic: rows of lots following the coast and facing the sea, one behind
//            the other (terraces), the promenade along the water, lanes down to it.
//   organic  mushroom (and anything unknown): clusters of lots round big trees, winding paths to them
//            lined with lots too; steampunk: a rail across the island with the works along it.
//
// Two passes. makePlan lays the streets and lots of home size — and lanes into the land the style's
// streets left empty (infill) — and gives out the homes (nearest the plaza and the streets), the
// landmark lot and the leisure lots; layoutSteps then puts the stations in the district and the props
// that want a lot on one. fillSteps then gives the lots nobody took back to the street and lines the
// streets again with lots as big as the style's own building drawn for each (fillers.js: fillerFor
// decides the model and the lot size), then a row or two behind those where the land goes on, keeping
// the share the level asks for, nearest the middle of town (the rest: greens, kiosks, planters, the
// props that stand in the open); finishPlan keeps the streets something stands on, and the way to them.
//
// The plan is data, island-local x/z (islands.js):
//   plan = {
//     kind, look, axis: { a, ux, uz },                    the main direction: the dock → the landmark
//     plaza: { x, z, r, square },                          (always the island's middle)
//     landmark: { x, z } | null,
//     streets: [{ id, pts: [[x, z]…], w, F, kind, main }]  every street the planner drew; w: paint width,
//                                                          F: centreline → the front walls of its lots
//     kept: [{ pts, w, kind }]                             the streets in use (finishPlan): paint, routes,
//                                                          lamps, lanterns, street trees
//     lots: [{ id, x, z, yaw, a, fx, fz, w, d, use, street, model?, … }]
//          x, z the footprint's centre; (fx, fz) = (sin yaw, cos yaw) its front (toward the street);
//          a = atan2(−fz, −fx) (islands.js houses: the door faces −(cos a, sin a)); w across, d deep;
//          use "home" | "filler" | "leisure" | "green" | "prop" | "extra" (o.extraLots) | "blocked"
//          (a squeezed-in home stands on it) | "void" (given back) | null (free, first pass only).
//          A YARD-deep strip in front of the footprint is the lot's own (door spots), never built on.
//     district: { x, z, r, box? }, yard: { x, z, rad }, workA   the stations' quarter, the workshop yard
//     coast: [{ a0, a1, x0, z0, x1, z1, kind, beach, ramp, steps }], coastKind   (coast.js segments,
//          anticlockwise along the top edge; the dock and the islets' bridges left open)
//     groves: [{ x, z }]                                   big trees the organic plan builds round
//     fillSteps({ size(at) → { w, d, extra } | null, ok(lot, box, boxWithYard), max?, always?, lead? }) → lots   (generator)
//   }
// A blueprint (docs/blueprint-api.md: makePlan's o.kind, o.turn, o.density, o.coast) changes the plan
// kind, turns its main axis, sets the share of the style's buildings and picks the coast.
import { BODY_R } from "./scale.js";
import { angleDiff, clamp, hashString, mulberry32 } from "./util.js";
import { COAST as COAST_MODELS, COAST_OF_LOOK } from "./coast.js";
import {
  ANCHOR_SLOTS,
  ROAD_TIERS,
  STYLE_PLAN_DEFAULTS,
  STYLE_ZONES,
  ZONE_IDS,
  assignZones,
  computeAnchorSlots,
  roadTierOf,
  zoneConfigOf,
} from "./zoning.js";

export { ANCHOR_SLOTS, ROAD_TIERS, STYLE_PLAN_DEFAULTS, STYLE_ZONES, ZONE_IDS, roadTierOf };

/** The plan each house style builds (docs/M4-style-character.md §1); unknown styles grow organically. */
export const PLAN_OF = Object.freeze({
  cyberpunk: "ringGrid", research: "grid", outpost: "grid",
  chinese: "axis", wafu: "axis",
  medieval: "square", cottage: "square",
  mediterranean: "harbor", nordic: "harbor",
  mushroom: "organic", steampunk: "organic",
});
export const planKindOf = (look) => PLAN_OF[look] ?? "organic";
/** Every kind of plan (a blueprint may ask for any of them on any style: docs/blueprint-api.md). */
export const PLAN_KINDS = Object.freeze(["grid", "ringGrid", "axis", "square", "harbor", "organic"]);
/** The coast each style builds (§3): coast.js (orrery #9) models the segments in plan.coast. */
export const COAST_KIND = COAST_OF_LOOK;

export const coastKindOf = (look) => COAST_KIND[look] ?? "beach";

/** Build coast segments along the island's top edge, skipping the dock and islet bridges. */
export function buildCoastSegments({ shape, look, biome, dockA, wMain, coastOverride = null }) {
  const { edge, maxEdge } = shape;
  const eDock = edge(dockA);
  const coastKind = typeof coastOverride === "string" && Object.hasOwn(COAST_MODELS, coastOverride) ? coastOverride : coastKindOf(look);
  const coast = [];
  const nSeg = Math.max(24, Math.round((Math.PI * 2 * maxEdge) / 0.05));
  const dockGap = (wMain / 2 + 0.01) / Math.max(0.05, eDock);
  for (let k = 0; k < nSeg; k++) {
    const a0 = dockA + (k / nSeg) * Math.PI * 2, a1 = dockA + ((k + 1) / nSeg) * Math.PI * 2, am = (a0 + a1) / 2;
    if (Math.abs(angleDiff(a0, dockA)) < dockGap || Math.abs(angleDiff(a1, dockA)) < dockGap) continue;
    if ((shape.islets ?? []).some((q) => Math.abs(angleDiff(am, q.a)) < 0.12)) continue;
    const e0 = edge(a0), e1 = edge(a1);
    coast.push({
      a0, a1, x0: Math.cos(a0) * e0, z0: Math.sin(a0) * e0, x1: Math.cos(a1) * e1, z1: Math.sin(a1) * e1,
      kind: coastKind, beach: shape.beachy ? clamp(shape.beachy(am), 0, 1) : 0, ramp: shape.rampW ? clamp(shape.rampW(am), 0, 1) : 0,
      steps: biome === "jiangnan",
    });
  }
  return { coast, coastKind };
}

/** The strip in front of a door that its spots stand on (islands.js `front`). */
export const YARD = 0.034;
/** Between two lots side by side: a lane one person walks through. */
const SIDE = 2 * BODY_R + 0.004;
/** A lot's corners stay this far in from the coast: the way round the island, the shore spots. */
const COAST = 0.026;
/** A street's centreline to the front walls of its lots: the spots of the two rows stay apart. */
export const FRONT = 0.042;
/** The stroll loop round the plaza to the front walls that face it (islands.js ring0 − hd / 2). */
const PLAZA_F = BODY_R + 0.006 + YARD + 0.002;
/**
 * Share of the lots left over (after homes, landmark, leisure and the props) that get a filler: a camp
 * has a few already, a town half, a city all; the rest are greens (islands.js: trees, a kiosk, a
 * planter), so no lot stays bare. (Each level about 1.3× the last: a bigger plaza, wider homes and the
 * level's own landmarks leave fewer lots as a town grows, and its buildings still have to grow with it.)
 */
const FILL = {
  grid: [0.3, 0.45, 0.6, 0.75, 0.9, 1],
  ringGrid: [0.34, 0.50, 0.66, 0.80, 0.92, 1],
  axis: [0.22, 0.38, 0.52, 0.68, 0.84, 1],
  square: [0.22, 0.38, 0.52, 0.68, 0.84, 1],
  harbor: [0.22, 0.38, 0.52, 0.68, 0.84, 1],
  organic: [0.18, 0.3, 0.42, 0.55, 0.7, 0.88],
};
/** Between two of the style's own buildings side by side: a city builds wall to wall, a village leaves a little room. */
const FILL_GAP = { grid: 0.003, ringGrid: 0.0025, axis: 0.006, square: 0.004, harbor: 0.004, organic: 0.012 };

// ---------------------------------------------------------------- 2D helpers

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}
/** distance from (x, z) to a polyline */
export function polyDist(x, z, pts) {
  let m = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) m = Math.min(m, segDist(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
  return m;
}
function cumOf(pts) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return c;
}
/** point and unit tangent at arc length s */
function pointAt(pts, cum, s) {
  let i = 1;
  while (i < pts.length - 1 && cum[i] < s) i++;
  const a = pts[i - 1], b = pts[i], L = cum[i] - cum[i - 1] || 1e-9, t = clamp((s - cum[i - 1]) / L, 0, 1);
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx: (b[0] - a[0]) / L, tz: (b[1] - a[1]) / L };
}
/** the polyline moved d to its left (left of the way it runs: (−tz, tx)) */
function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * d, p[1] + ((b[0] - a[0]) / l) * d];
  });
}
/** arc positions along `pts` where it crosses `other` (`dirs`: gets [pts's unit direction, other's] at each) */
function crossings(pts, other, dirs = null) {
  const out = [];
  const cum = cumOf(pts);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    for (let j = 0; j + 1 < other.length; j++) {
      const [cx, cz] = other[j], [dx, dz] = other[j + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(den) < 1e-12) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
      const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        out.push(cum[i] + t * (cum[i + 1] - cum[i]));
        if (dirs) { const la = Math.hypot(bx - ax, bz - az) || 1, lb = Math.hypot(dx - cx, dz - cz) || 1; dirs.push([[(bx - ax) / la, (bz - az) / la], [(dx - cx) / lb, (dz - cz) / lb]]); }
      }
    }
  }
  return out;
}
/** the part of a polyline between arc lengths s0 and s1 */
function subLine(pts, cum, s0, s1) {
  const out = [];
  const a = pointAt(pts, cum, s0);
  out.push([a.x, a.z]);
  for (let i = 1; i < pts.length - 1; i++) if (cum[i] > s0 + 1e-6 && cum[i] < s1 - 1e-6) out.push([pts[i][0], pts[i][1]]);
  const b = pointAt(pts, cum, s1);
  out.push([b.x, b.z]);
  return out;
}
/** arc position of the point of a polyline nearest (x, z) */
function project(pts, cum, x, z) {
  let best = Infinity, at = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) { best = d; at = cum[i] + t * (cum[i + 1] - cum[i]); }
  }
  return at;
}

/** A lot's footprint as an oriented box (u: its front, v: across), `fwd` more in front (its yard). */
export function lotBox(l, fwd = 0, grow = 0) {
  return { cx: l.x + l.fx * fwd / 2, cz: l.z + l.fz * fwd / 2, ux: l.fx, uz: l.fz, vx: -l.fz, vz: l.fx, hu: (l.d + fwd) / 2 + grow, hv: l.w / 2 + grow };
}
/** a box grown for spacing: side across (a lane between neighbours), a little front and back */
const grownBox = (B, side) => ({ ...B, hu: B.hu + 0.003, hv: B.hv + side / 2 });
export function boxesOverlap(A, B, m = 0) {
  for (const [ax, az] of [[A.ux, A.uz], [A.vx, A.vz], [B.ux, B.uz], [B.vx, B.vz]]) {
    const ext = (R) => Math.abs(R.ux * ax + R.uz * az) * R.hu + Math.abs(R.vx * ax + R.vz * az) * R.hv;
    if (Math.abs((B.cx - A.cx) * ax + (B.cz - A.cz) * az) > ext(A) + ext(B) + m) return false;
  }
  return true;
}
/** distance from a point to a box (< 0 inside) */
export function boxPointDist(B, x, z) {
  const dx = x - B.cx, dz = z - B.cz;
  const a = Math.abs(dx * B.ux + dz * B.uz) - B.hu, b = Math.abs(dx * B.vx + dz * B.vz) - B.hv;
  return a > 0 || b > 0 ? Math.hypot(Math.max(a, 0), Math.max(b, 0)) : Math.max(a, b);
}
function boxCorners(B) {
  const out = [];
  for (const [su, sv] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) out.push([B.cx + B.ux * B.hu * su + B.vx * B.hv * sv, B.cz + B.uz * B.hu * su + B.vz * B.hv * sv]);
  return out;
}
/** corners, edge middles and the centre: enough to tell a lot is on the land */
function boxSamples(B) {
  const c = boxCorners(B);
  const out = [...c, [B.cx, B.cz]];
  for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; out.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); }
  return out;
}
export function boxSegDist(B, a, b) {
  // into the box frame: an axis-aligned rect [−hu, hu] × [−hv, hv]
  const loc = (p) => { const dx = p[0] - B.cx, dz = p[1] - B.cz; return [dx * B.ux + dz * B.uz, dx * B.vx + dz * B.vz]; };
  const [x0, y0] = loc(a), [x1, y1] = loc(b);
  // Liang–Barsky: does the segment enter the rect?
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  let hit = true;
  for (const [p, q] of [[-dx, x0 + B.hu], [dx, B.hu - x0], [-dy, y0 + B.hv], [dy, B.hv - y0]]) {
    if (Math.abs(p) < 1e-12) { if (q < 0) { hit = false; break; } continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) { hit = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { hit = false; break; } if (r < t1) t1 = r; }
  }
  if (hit) return 0;
  let m = Math.min(boxPointDist(B, a[0], a[1]), boxPointDist(B, b[0], b[1]));
  for (const [cx, cz] of boxCorners(B)) m = Math.min(m, segDist(cx, cz, a[0], a[1], b[0], b[1]));
  return m;
}
const makeLot = (x, z, fx, fz, w, d, extra = {}) => ({ x, z, fx, fz, yaw: Math.atan2(fx, fz), a: Math.atan2(-fz, -fx), w, d, use: null, ...extra });

// ---------------------------------------------------------------- the planner

/**
 * o: { shape (terrain.js islandShape), look, biome, level, size, S, dockA, dockW, plazaR, loopR, lotW,
 *      lotD (the biggest home's footprint, or a filler's), houses (how many homes), seed, budget
 *      (stations.js stationBudget), works (specialty buildings to come) }
 * and from a blueprint (docs/blueprint-api.md; each left out, or not understood, is the style's own):
 *      kind (a PLAN_KINDS entry), turn (radians: the main axis turned off the dock's line, for the plans
 *      that have one — grid, axis, square, the steam rail; the dock street still runs from the dock),
 *      density (0–1: the share of the leftover lots the style's buildings take, in place of FILL),
 *      coast (a COAST key)
 */
export function makePlan(o) {
  const { shape, look, level, dockA, dockW, plazaR, loopR, seed } = o;
  const kind = PLAN_KINDS.includes(o.kind) ? o.kind : planKindOf(look);
  const { edge, inside, maxEdge } = shape;
  const rnd = mulberry32((seed ^ 0x6c8e9cf5) >>> 0);
  const noAxis = kind === "harbor" || (kind === "organic" && look !== "steampunk");
  const turn = !noAxis && Number.isFinite(o.turn) ? clamp(o.turn, -Math.PI, Math.PI) : 0;
  const ax = dockA + Math.PI + turn, ux = Math.cos(ax), uz = Math.sin(ax), vx = -uz, vz = ux;
  const P = (s, t) => [ux * s + vx * t, uz * s + vz * t];
  const lotW = o.lotW, lotD = o.lotD;
  const eDock = edge(dockA);
  const streets = [], lots = [], keepOut = [], groves = [];
  let district = null;
  const wMain = Math.max(dockW + 0.012, 0.05);

  const addStreet = (pts, w, F, skind, extra = {}) => {
    const main = extra.main ?? (skind === "main" || skind === "rail" || skind === "ring");
    const tier = extra.tier ?? roadTierOf({ kind: skind, main });
    const st = { id: streets.length, pts, w, F, kind: skind, main, tier, ...extra };
    streets.push(st);
    return st;
  };
  /** the runs of a straight line (through p0 along d) that lie on the land, m in from the coast */
  const runsOf = (p0, d, m, R = maxEdge * 1.2) => {
    const out = [];
    let start = null;
    for (let s = -R; s <= R + 1e-9; s += 0.004) {
      const ok = inside(p0[0] + d[0] * s, p0[1] + d[1] * s, m);
      if (ok && start === null) start = s;
      if (!ok && start !== null) { out.push([start, s - 0.004]); start = null; }
    }
    if (start !== null) out.push([start, R]);
    return out;
  };
  /** how far the land goes from (x0, z0) along d */
  const reach = (x0, z0, d, m) => { let s = 0; while (s < maxEdge * 2.5 && inside(x0 + d[0] * s, z0 + d[1] * s, m)) s += 0.004; return Math.max(0, s - 0.004); };
  /** the land behind the plaza along the main axis: as far as the dock, unless a blueprint turned the axis off it */
  const eBack = turn ? reach(0, 0, [-ux, -uz], 0.016) + 0.003 : eDock;

  // ---- the district (the stations' quarter): big enough for this island's stations, specialty buildings and yard
  const planSpecCount = clamp(Math.floor(o.planWorks ?? o.works ?? 0), 0, 2);
  const need = (o.budget ?? 5) * 0.003 + planSpecCount * 0.016 + 0.008;
  // (no bigger than its stations need, whatever the island: a big island builds a town round it, not a yard)
  const rD = clamp(Math.sqrt(need / Math.PI) * 1.10, 0.076, Math.min(0.118, Math.max(0.076, maxEdge * 0.28)));
  const circleDistrict = (a, f = 0.55) => {
    const e = edge(a);
    const rho = clamp(e * f, Math.min(loopR + rD * 0.6 + 0.02, e * 0.5), Math.max(loopR + 0.02, e - rD - 0.02));
    return { x: Math.cos(a) * rho, z: Math.sin(a) * rho, r: Math.min(rD, Math.max(0.05, e - rho - 0.01)) };
  };

  /** a lot that fits: on the land, its door yard too, clear of the plaza, the streets and the other lots */
  const why = o.debug ?? null;
  let cur = null;
  const no = (r) => { if (why) { const k = `${cur?.street ?? "-"}/${cur?.side ?? ""} ${cur?.fill ? "F:" : ""}${r}`; why[k] = (why[k] ?? 0) + 1; } return false; };
  let gapNow = SIDE, coastNow = COAST, aroundDistrict = 0, yardNow = YARD;
  const lotOk = (l, { side = gapNow, coast = coastNow, keepDistrict = true, yard = yardNow } = {}) => {
    cur = l;
    const B = lotBox(l), BY = lotBox(l, yard);
    for (const [x, z] of boxSamples(B)) if (!inside(x, z, coast)) return no("land");
    const fr = l.d / 2;
    const doorChecks = yard >= YARD * 0.8
      ? [[fr + 0.0054, 0], [fr + 0.032, 0.024], [fr + 0.032, -0.024]]
      : [[fr + 0.006, 0]];
    for (const [f, s] of doorChecks) {
      const x = l.x + l.fx * f - l.fz * s, z = l.z + l.fz * f + l.fx * s;
      if (!inside(x, z, 0.012)) return no("door");
    }
    if (boxPointDist(BY, 0, 0) < loopR + BODY_R + 0.004) return no("plaza");
    if (district && keepDistrict) {
      if (district.box ? boxesOverlap(B, district.box, 0.004 + aroundDistrict) : boxPointDist(B, district.x, district.z) < district.r + aroundDistrict) return no("district");
    }
    for (const c of keepOut) if (boxPointDist(BY, c.x, c.z) < c.r) return no("keepOut");
    for (const st of streets) {
      const lim = st.w / 2 + 0.004;
      for (let i = 0; i + 1 < st.pts.length; i++) if (boxSegDist(B, st.pts[i], st.pts[i + 1]) < lim) return no(`street:${st.kind}`);
    }
    // (side by side: a lane a person walks through; back to back: just apart)
    const G = grownBox(BY, side);
    for (const q of lots) if (q.use !== "void" && boxesOverlap(G, q.G, 0)) return no("lot");
    if (extraOk && !extraOk(l, B, BY)) return no("taken");
    return true;
  };
  let extraOk = null;
  const addLot = (l, opt) => {
    if (!lotOk(l, opt)) return null;
    l.id = lots.length;
    const yNow = opt?.yard ?? yardNow;
    l.B = lotBox(l); l.BY = lotBox(l, yNow); l.G = grownBox(l.BY, opt?.side ?? gapNow);
    lots.push(l);
    return l;
  };
  /**
   * Candidate lots along one side of a street (side +1: on its left), w × d, fronts on the street's
   * front line, spread evenly between the streets that cross that line.
   */
  const frontage = (st, side, { w = lotW, d = lotD, tag = {}, add = null, size = null } = {}) => {
    const O = offsetLine(st.pts, side * st.F), cum = cumOf(O), len = cum[cum.length - 1];
    const gaps = [];
    for (const q of streets) if (q !== st) {
      // (a street crossing at a slant — a lane down to a coast that runs off at an angle — takes more
      // of the front line, and more again on the side it leans toward over the lots' depth)
      const dirs = [];
      crossings(O, q.pts, dirs).forEach((s, j) => {
        const [[tx, tz], [lx, lz]] = dirs[j];
        const sn0 = Math.abs(tx * lz - tz * lx);
        if (sn0 > 0.94) { gaps.push([s - q.w / 2 - 0.008, s + q.w / 2 + 0.008]); return; }
        const sn = Math.max(0.3, sn0);
        const into = (-tz * lx + tx * lz) * side >= 0 ? 1 : -1; // the crossing street, run toward the lots
        const lean = (d * (into * (lx * tx + lz * tz))) / sn;
        const h = (q.w / 2 + 0.008) / sn;
        gaps.push([s - h + Math.min(0, lean), s + h + Math.max(0, lean)]);
      });
    }
    gaps.sort((p, q) => p[0] - q[0]);
    const free = [];
    let at = 0;
    for (const [g0, g1] of gaps) { if (g0 > at) free.push([at, g0]); at = Math.max(at, g1); }
    if (at < len) free.push([at, len]);
    const lotAt = (s, lw = w, ld = d, extra = null) => {
      const p = pointAt(O, cum, s);
      const nx = -p.tz * side, nz = p.tx * side; // toward the lot
      return makeLot(p.x + nx * ld / 2, p.z + nz * ld / 2, -nx, -nz, lw, ld, { street: st.id, side, ...tag, ...extra });
    };
    if (!add) {
      const out = [];
      for (const [a, b] of free) {
        const usable = b - a;
        const n = Math.floor((usable + SIDE) / (w + SIDE));
        if (n < 1) continue;
        const s0 = a + (usable - (n * (w + SIDE) - SIDE)) / 2 + w / 2;
        for (let k = 0; k < n; k++) out.push(lotAt(s0 + k * (w + SIDE)));
      }
      return out;
    }
    // (packed from the end nearer the middle of town: from the corner out, a lot slides along until it
    // fits — the coast curves away under the far ones. `size(at)` sizes each lot in turn: the style's
    // own building drawn for it decides how big its lot is)
    let n = 0;
    for (const [a, b] of free) {
      if (b - a < 0.03) continue;
      const pa = pointAt(O, cum, a), pb = pointAt(O, cum, b);
      const fromA = Math.hypot(pa.x, pa.z) <= Math.hypot(pb.x, pb.z);
      let pos = 0, cur = null, redraw = 0;
      while (pos < b - a) {
        if (!cur) {
          const p = pointAt(O, cum, fromA ? a + pos + w / 2 : b - pos - w / 2);
          cur = size ? size(p) : { w, d };
          if (!cur) break;
        }
        if (pos + cur.w > b - a + 1e-9) {
          // (the end of the run is too short for this one: a smaller one, or none)
          if (!size || ++redraw > 3) break;
          cur = null;
          continue;
        }
        const s = pos + cur.w / 2;
        const l = lotAt(fromA ? a + s : b - s, cur.w, cur.d, cur.extra);
        if (add(l)) { n++; pos += cur.w + gapNow; cur = null; redraw = 0; } else pos += tag.fixedGrid ? (cur.w + gapNow) * 0.5 : 0.008;
      }
    }
    return n;
  };
  const mirror = (l) => {
    const m = (x, z) => { const s = x * ux + z * uz; return [2 * s * ux - x, 2 * s * uz - z]; };
    const [x, z] = m(l.x, l.z), [fx, fz] = m(l.fx, l.fz);
    return makeLot(x, z, fx, fz, l.w, l.d, { ...l, x, z, fx, fz, yaw: Math.atan2(fx, fz), a: Math.atan2(-fz, -fx), side: -(l.side ?? 1), id: undefined, pair: undefined, B: undefined, BY: undefined, G: undefined, mirrored: true });
  };
  /** a lot and its mirror image across the axis, both or whichever fits */
  const addPair = (l) => {
    const m = mirror(l);
    const a = addLot(l), b = addLot(m);
    if (a && b) { a.pair = b.id; b.pair = a.id; }
    return a ?? b;
  };
  const dot = (l, x, z) => l.x * x + l.z * z;
  /** the streets' sides in the order the plan fills them (the fill pass for the style's buildings goes the same way) */
  const lineup = [];
  const run = (st, side, { tag = {}, add = addLot } = {}) => { lineup.push({ st, side, tag, add }); return frontage(st, side, { tag, add }); };
  /** which lots the style's own buildings take first (lower first) */
  let fsOf = (l) => Math.hypot(l.x, l.z);

  // placements from outside the plan (o.extraLots: [{ x, z, yaw, w, d, build }], island units): lots of
  // their own, use "extra", before anything else — nothing the plan lays out goes over them
  for (const e of o.extraLots ?? []) {
    if (![e?.x, e?.z, e?.w, e?.d].every(Number.isFinite) || e.w <= 0 || e.d <= 0) continue;
    const yaw = Number.isFinite(e.yaw) ? e.yaw : 0;
    const l = makeLot(e.x, e.z, Math.sin(yaw), Math.cos(yaw), e.w, e.d, { use: "extra", street: -1, placement: e });
    l.id = lots.length; l.B = lotBox(l); l.BY = l.B; l.G = grownBox(l.B, SIDE);
    lots.push(l);
  }

  // the dock street: straight from the dock to the plaza (every plan has it)
  const dockStreet = (skind = "main") => addStreet([[Math.cos(dockA) * (eDock - 0.003), Math.sin(dockA) * (eDock - 0.003)], [Math.cos(dockA) * loopR * 0.92, Math.sin(dockA) * loopR * 0.92]], wMain, FRONT, skind);

  let workA = dockA + Math.PI + (rnd() - 0.5) * 0.5;
  let landmark = null;
  const plaza = { x: 0, z: 0, r: plazaR, square: kind === "grid" || kind === "ringGrid" || look === "medieval" };

  if (kind === "grid" || kind === "ringGrid") {
    // ---------------------------------------------------------------- grid & ringGrid
    // Fixed, size- and level-invariant grid pitch anchored at (0, 0) so existing interior lots never
    // drift as the island levels up or grows outward.
    const isRing = kind === "ringGrid";
    const Fgrid = isRing ? 0.030 : FRONT;
    const Fart = isRing ? 0.034 : FRONT;
    const Pt = 2 * (Fgrid + lotD) + (isRing ? 0.004 : 0.006);
    const per = 2;
    const Ps = per * (lotW + (isRing ? 0.014 : SIDE)) - (isRing ? 0.014 : SIDE) + 2 * (isRing ? 0.020 : 0.036);
    const wArt = Math.max(wMain, 0.050);
    const wRing = 0.038;
    const wAve = isRing ? 0.036 : 0.052;
    const wCross = isRing ? 0.032 : 0.042;

    // Work district tucked into the inner-commercial ring on one flank, square to the grid.
    const sideW = rnd() < 0.5 ? 1 : -1;
    workA = ax + sideW * (Math.PI / 2 - 0.5);
    {
      const c = circleDistrict(workA, isRing ? 0.54 : 0.60);
      const hb = c.r * 0.74;
      district = { ...c, box: { cx: c.x, cz: c.z, ux, uz, vx, vz, hu: hb, hv: hb } };
      workA = Math.atan2(c.z, c.x);
    }

    if (turn) dockStreet("main");

    // Outer ring road (ringGrid): hugs the coastal waterfront band so interior blocks stay spacious & full.
    const ringStreets = [];
    if (isRing) {
      const ringInset = clamp(maxEdge * 0.082, 0.028, 0.038);
      const nRing = 48;
      const valid = [];
      for (let k = 0; k < nRing; k++) {
        const a = dockA + (k / nRing) * Math.PI * 2;
        const r = edge(a) - ringInset;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const ok = r > loopR + 0.064 && inside(x, z, 0.014)
          && !(district && Math.hypot(x - district.x, z - district.z) < district.r * 0.66);
        valid.push(ok ? [x, z] : null);
      }
      if (valid.every(Boolean)) {
        const closed = [...valid, valid[0]];
        ringStreets.push(addStreet(closed, wRing, Fart, "ring", { tier: "arterial", main: true, ringRoad: true }));
      } else {
        // Extract contiguous valid arcs on concave / lake silhouettes without crossing water.
        let runPts = [];
        for (let k = 0; k <= nRing; k++) {
          const p = valid[k % nRing];
          if (p) runPts.push(p);
          else if (runPts.length >= 4) {
            ringStreets.push(addStreet(runPts.slice(), wRing, Fart, "ring", { tier: "arterial", main: true, ringRoad: true }));
            runPts = [];
          } else runPts = [];
        }
        if (runPts.length >= 4) ringStreets.push(addStreet(runPts.slice(), wRing, Fart, "ring", { tier: "arterial", main: true, ringRoad: true }));
      }
    }

    const ave = [], cross = [];
    const J = Math.ceil(maxEdge / Pt) + 1, I = Math.ceil(maxEdge / Ps) + 1;
    const margin = isRing ? 0.022 : 0.016;
    for (let j = -J; j <= J; j++) {
      const t = j * Pt;
      for (const [s0, s1] of runsOf(P(0, t), [ux, uz], margin)) {
        if (j === 0 && s0 < 0 && s1 > 0) {
          ave.push(addStreet([P(turn ? s0 : -(eDock - 0.003), 0), P(s1, 0)], wArt, Fart, "main", { j, tier: "arterial" }));
          continue;
        }
        if (s1 - s0 < lotW * 1.05) continue;
        // On ringGrid, skip outer avenues that graze the outer ring road leaving no room for blocks.
        if (isRing && Math.abs(t) > maxEdge - 0.068) continue;
        ave.push(addStreet([P(s0, t), P(s1, t)], wAve, Fgrid, "street", { j, tier: "street" }));
      }
    }
    for (let i = -I; i <= I; i++) {
      const s = i * Ps;
      if (s < -eBack + 0.05) continue;
      for (const [t0, t1] of runsOf(P(s, 0), [vx, vz], margin)) {
        if (t1 - t0 < lotW * 1.05) continue;
        if (isRing && i !== 0 && Math.abs(s) > maxEdge - 0.068) continue;
        const isMainCross = isRing && i === 0 && t0 < 0 && t1 > 0;
        cross.push(addStreet([P(s, t0), P(s, t1)], isMainCross ? wRing : wCross, isMainCross ? Fart : Fgrid, isMainCross ? "main" : "street", { i, tier: isMainCross ? "arterial" : "street" }));
      }
    }
    ave.sort((p, q) => Math.abs(p.j) - Math.abs(q.j));
    cross.sort((p, q) => Math.abs(p.i) - Math.abs(q.i));
    for (const st of [...ave, ...cross]) for (const side of [1, -1]) run(st, side);
    for (const st of ringStreets) {
      // Ring road runs anticlockwise: left (+1) faces inward into the ring boulevard; outside is waterfront.
      run(st, 1, { tag: { onRing: true } });
    }

    // Level-invariant home priority: research/outpost live away from work; cyberpunk keeps core for towers.
    const wx = Math.cos(workA), wz = Math.sin(workA);
    const centreR = loopR + PLAZA_F + lotD + 0.06;
    for (const l of lots) {
      const d = Math.hypot(l.x, l.z);
      l.hs = d
        + ((look === "research" || look === "outpost") && dot(l, wx, wz) > 0.02 ? 0.6 : 0)
        + (look === "cyberpunk" && d < centreR ? 0.55 : 0);
    }
    // Landmark lot: cyberpunk reserves a prime core lot facing the plaza/main avenue; research/outpost at far end.
    if (look !== "cyberpunk") {
      const main = lots.filter((l) => streets[l.street]?.kind === "main" && !l.small);
      main.sort((p, q) => dot(q, ux, uz) - dot(p, ux, uz));
      if (main[0] && dot(main[0], ux, uz) > loopR + 0.05) main[0].landmark = true;
    } else {
      const coreMain = lots.filter((l) => !l.small && l.use !== "extra" && streets[l.street]?.tier === "arterial")
        .sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z) || p.id - q.id);
      if (coreMain[0]) coreMain[0].landmark = true;
    }
  } else if (kind === "axis") {
    // ---------------------------------------------------------------- axis
    const pondSide = shape.pond ? Math.sign(shape.pond.x * vx + shape.pond.z * vz) || 1 : 0;
    const sideW = pondSide ? -pondSide : rnd() < 0.5 ? 1 : -1;
    workA = ax + sideW * (Math.PI / 2 + 0.25);
    district = circleDistrict(workA, 0.56);
    const sFar = reach(0, 0, [ux, uz], COAST);
    const landW = Math.max(lotW * 1.35, 0.1), landD = lotD * 1.15;
    let axisEnd = Math.max(loopR + 0.02, sFar - 0.012);
    let lm = null;
    if (sFar - landD - YARD > loopR + PLAZA_F + 0.03) {
      const s = sFar - landD / 2;
      lm = makeLot(...P(s, 0), -ux, -uz, landW, landD, { landmark: true, street: -1 });
      axisEnd = s - landD / 2 - YARD * 0.5;
    }
    // (an axis a blueprint turned: from the coast behind the plaza; the dock street on its own)
    if (turn) dockStreet("main");
    const axisSt = addStreet([P(-(eBack - 0.003), 0), P(axisEnd, 0)], wMain, FRONT, "main");
    if (lm && addLot(lm)) landmark = { x: lm.x, z: lm.z };
    // side lanes, courtyards between rows of lots facing them
    const Pc = 2 * (FRONT + lotD) + 0.008;
    const lanes = [];
    for (let k = -6; k <= 6; k++) {
      if (!k) continue;
      const s = k * Pc;
      if (s < -eBack + 0.07 || s > axisEnd - 0.05 || Math.abs(s) < loopR + 0.05) continue;
      const run = runsOf(P(s, 0), [vx, vz], 0.016).find(([t0, t1]) => t0 < 0 && t1 > 0);
      if (!run) continue;
      const half = Math.min(-run[0], run[1]);
      const t0 = pondSide ? run[0] : -half, t1 = pondSide ? run[1] : half;
      if (t1 - t0 < 2 * (FRONT + lotW)) continue;
      lanes.push(addStreet([P(s, t0), P(s, t1)], 0.056, FRONT, "lane", { k }));
    }
    // two side streets along the axis, mirrored, closing the courtyards off
    const T = 2 * (FRONT + lotD) + 0.008, sides = [];
    if (lanes.length) {
      const sMin = Math.min(...lanes.map((q) => q.k * Pc)) - 0.02, sMax = Math.max(...lanes.map((q) => q.k * Pc)) + 0.02;
      for (const sg of [1, -1]) {
        const r0 = runsOf(P(0, sg * T), [ux, uz], 0.016).find(([s0, s1]) => s0 < sMax && s1 > sMin);
        if (!r0) continue;
        const s0 = Math.max(r0[0], sMin), s1 = Math.min(r0[1], sMax);
        if (s1 - s0 > lotW * 1.5) sides.push(addStreet([P(s0, sg * T), P(s1, sg * T)], 0.04, FRONT, "street", { sg }));
      }
    }
    run(axisSt, 1, { add: addPair });
    lanes.sort((p, q) => Math.abs(p.k) - Math.abs(q.k));
    // (the half on one side of the axis; the other half is its mirror image)
    for (const st of lanes) for (const side of [1, -1]) run(st, side, { add: (l) => (l.x * vx + l.z * vz < 0 ? null : addPair(l)) });
    for (const st of sides) if (st.sg > 0 || !sides.some((q) => q.sg > 0)) for (const side of [1, -1]) run(st, side, { add: addPair });
    fsOf = (l) => Math.hypot(l.x, l.z) * 0.8 + Math.abs(l.x * vx + l.z * vz) * 0.4;
    const sacred = look === "wafu" ? Math.max(loopR + 0.1, axisEnd * 0.55) : Infinity;
    for (const l of lots) {
      if (l.landmark) continue;
      const s = dot(l, ux, uz), t = Math.abs(l.x * vx + l.z * vz);
      l.hs = Math.hypot(l.x, l.z) + (l.pair == null ? 0.18 : 0);
      // wafu: the last stretch to the shrine is the sandō, lined with trees and lanterns
      if (s > sacred && t < FRONT + lotD + 0.02) { l.green = true; l.hs += 1; }
    }
  } else if (kind === "square") {
    // ---------------------------------------------------------------- square
    // (streets every ~0.2 round the middle of the town: 3 on a tiny island, up to 8; the medieval town square to the axis)
    const N0 = clamp(Math.round((Math.PI * 2 * maxEdge * 0.55) / 0.2), 3, 8);
    const N = look === "medieval" ? (N0 >= 7 ? 8 : N0 >= 4 ? 4 : 3) : N0;
    // (a blueprint's turn turns the star of streets; the dock street then runs on its own)
    const angs = [];
    for (let k = 0; k < N; k++) angs.push(dockA + turn + (k / N) * Math.PI * 2 + (k && look !== "medieval" ? (rnd() - 0.5) * 0.36 : 0));
    // the work district in the sector across from the dock (not the pond's)
    let bestK = 0, bestS = Infinity;
    for (let k = 0; k < N; k++) {
      const m = angs[k] + angleDiff(angs[(k + 1) % N], angs[k]) / 2 + (angleDiff(angs[(k + 1) % N], angs[k]) <= 0 ? Math.PI : 0);
      const s = Math.abs(angleDiff(m, ax)) + (shape.pond && Math.abs(angleDiff(m, Math.atan2(shape.pond.z, shape.pond.x))) < 0.8 ? 2 : 0);
      if (s < bestS) { bestS = s; bestK = k; }
    }
    {
      const spanOf = (i, j) => (angleDiff(angs[j], angs[i]) + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2;
      let a0 = angs[bestK], span = spanOf(bestK, (bestK + 1) % N);
      workA = a0 + span / 2;
      district = circleDistrict(workA, 0.58);
      // (a sector too narrow for the works: the street between it and the next one is not built)
      const rho0 = Math.hypot(district.x, district.z);
      if (N >= 4 && rho0 * Math.sin(span / 2) - 0.02 < rD * 0.9) {
        const drop = (bestK + 1) % N ? (bestK + 1) % N : bestK;
        const keep = drop === bestK ? (bestK + N - 1) % N : bestK;
        span = spanOf(keep, (drop + 1) % N);
        a0 = angs[keep];
        angs.splice(drop, 1);
        workA = a0 + span / 2;
        district = circleDistrict(workA, 0.58);
      }
    }
    // the market square's frontage, the streets out of it, a ring road on a big island
    const ring0 = [];
    for (let k = 0; k <= 64; k++) { const a = dockA + (k / 64) * Math.PI * 2; ring0.push([Math.cos(a) * loopR, Math.sin(a) * loopR]); }
    const sq = addStreet(ring0, 0.02, PLAZA_F, "ring", { plaza: true, main: true });
    if (turn) dockStreet("main");
    const radials = angs.map((a, k) => {
      const e = edge(a), toDock = k === 0 && !turn;
      const end = toDock ? e - 0.003 : Math.max(loopR + 0.02, reach(Math.cos(a) * loopR, Math.sin(a) * loopR, [Math.cos(a), Math.sin(a)], 0.014) + loopR);
      return addStreet([[Math.cos(a) * loopR * 0.92, Math.sin(a) * loopR * 0.92], [Math.cos(a) * end, Math.sin(a) * end]], toDock ? wMain : 0.036, FRONT, toDock ? "main" : "street", { a });
    });
    const R1 = loopR + PLAZA_F + 2 * lotD + FRONT + 0.01;
    const ringRoad = [];
    if (maxEdge > R1 + lotD + FRONT + 0.03) {
      for (let k = 0; k < angs.length; k++) {
        const a = angs[k], b = angs[(k + 1) % angs.length];
        const p = [Math.cos(a) * R1, Math.sin(a) * R1], q = [Math.cos(b) * R1, Math.sin(b) * R1];
        // a ring segment only where it is on the land all the way (and not through the district)
        let ok = true;
        for (let t = 0; t <= 1.0001; t += 0.1) { const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; if (!inside(x, z, 0.02) || (district && Math.hypot(x - district.x, z - district.z) < district.r + 0.01)) ok = false; }
        if (ok) ringRoad.push(addStreet([p, q], 0.032, FRONT, "street", { ring: k }));
      }
    }
    // (the ring polyline runs anticlockwise: its left is the square, its lots are on the right)
    run(sq, -1, { tag: { square: true } });
    for (const st of radials) for (const side of [1, -1]) run(st, side);
    for (const st of ringRoad) for (const side of [1, -1]) run(st, side);
    for (const l of lots) {
      const d = Math.hypot(l.x, l.z);
      l.hs = d + (l.square ? -0.02 : 0);
    }
    // the town hall / clock tower: on the square, across from the dock street
    const onSq = lots.filter((l) => l.square).sort((p, q) => Math.abs(angleDiff(Math.atan2(p.z, p.x), ax)) - Math.abs(angleDiff(Math.atan2(q.z, q.x), ax)));
    if (onSq.length >= 3) onSq[0].landmark = true;
  } else if (kind === "harbor") {
    // ---------------------------------------------------------------- harbor
    district = circleDistrict(workA, 0.42);
    const es = (a) => { let m = Infinity; for (let k = -3; k <= 3; k++) m = Math.min(m, edge(a + k * 0.06)); return m; };
    const ws = dockStreet("main");
    // lanes down to the water every few lots
    const rowW = 0.026, laneW = 0.024;
    // (each row d in from the one before it all along, not just along the radius: where the coast
    // runs off at a slant or curves tight — an elongated or lobed island — further in; tabulated
    // round the island, the row before — the coast, for the promenade — eroded by a disc of radius d)
    const n = 120, angs = Array.from({ length: n + 1 }, (_, k) => dockA + 0.0001 + (k / n) * Math.PI * 2);
    const polar = (T, A) => T.map((r, k) => [Math.cos(A[k]) * r, Math.sin(A[k]) * r]);
    const inward = (T, d, P = polar(T, angs).slice(0, n)) => T.map((r, k) => {
      const ux = Math.cos(angs[k]), uz = Math.sin(angs[k]);
      let m = r - d;
      for (const [px, pz] of P) {
        const t = px * ux + pz * uz, q = px * px + pz * pz - t * t;
        if (t > 0 && q < d * d) m = Math.min(m, t - Math.sqrt(d * d - q));
      }
      return m;
    });
    const coastA = Array.from({ length: 360 }, (_, k) => (k / 360) * Math.PI * 2);
    let rhoS = inward(angs.map(edge), 0.024, polar(coastA.map(edge), coastA)); // the promenade along the water
    // (how far along the promenade each of its angles is: the lanes down to it go at even steps of it,
    // not of the angle — an elongated island's flanks are short for their angle)
    const along = [0];
    { const P = polar(rhoS, angs); for (let k = 1; k <= n; k++) along.push(along[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1])); }
    const rows = [];
    for (let row = 0; row < 6; row++) {
      const Frow = row === 0 ? FRONT : YARD + BODY_R + 0.002;
      const pts = [];
      const runs = [];
      for (let k = 0; k <= n; k++) {
        const a = angs[k];
        const r = rhoS[k];
        const ok = r - Frow - lotD > loopR + BODY_R + 0.02 && Math.abs(angleDiff(a, dockA)) > (wMain / 2 + 0.02) / Math.max(0.05, r);
        if (ok) pts.push([Math.cos(a) * r, Math.sin(a) * r]);
        else if (pts.length) { runs.push(pts.slice()); pts.length = 0; }
      }
      if (pts.length) runs.push(pts.slice());
      let any = false;
      for (const run of runs) if (cumOf(run).at(-1) > lotW * 1.5) { rows.push(addStreet(run, row === 0 ? rowW + 0.008 : rowW, Frow, row === 0 ? "promenade" : "lane", { row })); any = true; }
      if (!any) break;
      rhoS = inward(rhoS, Frow + lotD + 0.008 + rowW / 2);
    }
    const nLanes = clamp(Math.round((Math.PI * 2 * maxEdge * 0.7) / (3.2 * (lotW + SIDE))), 3, 12);
    for (let k = 1; k < nLanes; k++) {
      const s = (k / nLanes) * along[n];
      let j = 1;
      while (j < n && along[j] < s) j++;
      const a = angs[j - 1] + ((angs[j] - angs[j - 1]) * (s - along[j - 1])) / Math.max(1e-9, along[j] - along[j - 1]);
      if (district && Math.abs(angleDiff(a, Math.atan2(district.z, district.x))) < 0.3) continue;
      const e = es(a) - 0.012;
      if (e < loopR + 0.05) continue;
      addStreet([[Math.cos(a) * loopR * 0.92, Math.sin(a) * loopR * 0.92], [Math.cos(a) * e, Math.sin(a) * e]], laneW, FRONT, "lane", { a });
    }
    void ws;
    // (each row runs anticlockwise: its left is inland, where its lots are; they face the sea)
    for (const st of rows) run(st, 1);
    fsOf = (l) => (streets[l.street]?.row ?? 0) * 0.05 + Math.abs(angleDiff(Math.atan2(l.z, l.x), dockA)) * 0.12;
    for (const l of lots) {
      const a = Math.atan2(l.z, l.x), row = streets[l.street]?.row ?? 0;
      l.row = row;
      l.hs = row * 0.12 + Math.abs(angleDiff(a, dockA)) * 0.1;
    }
    // the chapel, the bell tower, the longhouse: at the top of the town, above the harbour
    const top = Math.max(-1, ...lots.map((l) => l.row));
    const lmC = lots.filter((l) => l.row === top && top > 0).sort((p, q) => Math.abs(angleDiff(Math.atan2(p.z, p.x), dockA)) - Math.abs(angleDiff(Math.atan2(q.z, q.x), dockA)));
    if (lmC[0]) lmC[0].landmark = true;
  } else if (look === "steampunk") {
    // ---------------------------------------------------------------- steampunk: the works along a rail
    const sFar = reach(0, 0, [ux, uz], 0.016);
    if (turn) dockStreet("main");
    const main = addStreet([P(-(eBack - 0.003), 0), P(sFar, 0)], wMain, FRONT, "main");
    const crossRuns = runsOf(P(0, 0), [vx, vz], 0.016).find(([t0, t1]) => t0 < 0 && t1 > 0);
    const cross = crossRuns ? addStreet([P(0, crossRuns[0]), P(0, crossRuns[1])], 0.036, FRONT, "street") : null;
    const sR = clamp(sFar * 0.52, loopR + 2 * (FRONT + lotD) + 0.03, sFar - 0.07);
    let rail = null;
    if (sR < sFar - 0.06) {
      const run = runsOf(P(sR, 0), [vx, vz], 0.006).find(([t0, t1]) => t0 < 0 && t1 > 0);
      if (run) {
        rail = addStreet([P(sR, run[0]), P(sR, run[1])], 0.03, FRONT + 0.006, "rail");
        const side = rnd() < 0.5 ? 1 : -1;
        const t = side * Math.min(Math.abs(run[side > 0 ? 1 : 0]) * 0.5, 0.22);
        const [x, z] = P(sR, t);
        district = { x, z, r: rD };
        workA = Math.atan2(z, x);
      }
    }
    if (!district) district = circleDistrict(workA, 0.55);
    for (const st of [main, cross, rail].filter(Boolean)) for (const side of [1, -1]) run(st, side);
    // (the works along the rail first)
    fsOf = (l) => Math.hypot(l.x, l.z) + (rail && l.street === rail.id ? -0.5 : 0);
    for (const l of lots) {
      const d = Math.hypot(l.x, l.z), onRail = rail && l.street === rail.id;
      l.hs = d + (onRail ? 0.5 : 0);
    }
  } else {
    // ---------------------------------------------------------------- organic: clusters round big trees
    district = circleDistrict(workA, 0.55);
    dockStreet("main");
    const K = clamp(Math.round((Math.PI * maxEdge * maxEdge) / 0.05), 1, 7);
    const cands = [];
    for (let k = 0; k < 80; k++) {
      const a = rnd() * Math.PI * 2, e = edge(a);
      const rho = loopR + 0.1 + rnd() * Math.max(0, e - loopR - 0.2);
      const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
      if (Math.abs(angleDiff(a, dockA)) < 0.45 || !inside(x, z, 0.085)) continue;
      if (district && Math.hypot(x - district.x, z - district.z) < district.r + 0.1) continue;
      cands.push([x, z]);
    }
    const centres = [];
    while (centres.length < K) {
      let best = null, bestS = -Infinity;
      for (const c of cands) {
        // (a cluster's lots reach about 0.14 out from its tree: clusters stay clear of each other and the plaza)
        if (Math.hypot(c[0], c[1]) < loopR + 0.15) continue;
        let m = 1;
        for (const q of centres) m = Math.min(m, Math.hypot(c[0] - q[0], c[1] - q[1]));
        if (m < 0.33) continue;
        const s = m - Math.hypot(c[0], c[1]) * 0.25;
        if (s > bestS) { bestS = s; best = c; }
      }
      if (!best) break;
      centres.push(best);
    }
    centres.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
    const rc = 0.042;
    const rings = [];
    for (const [ci, [cx, cz]] of centres.entries()) {
      groves.push({ x: cx, z: cz });
      keepOut.push({ x: cx, z: cz, r: rc + 0.006 });
      const ring = [];
      for (let k = 0; k <= 32; k++) { const a = (k / 32) * Math.PI * 2; ring.push([cx + Math.cos(a) * rc, cz + Math.sin(a) * rc]); }
      rings.push(addStreet(ring, 0.018, YARD + BODY_R + 0.006, "path", { cluster: ci }));
      // a curving path from the plaza
      const d = Math.hypot(cx, cz), dx = cx / d, dz = cz / d;
      const A = [dx * loopR * 0.92, dz * loopR * 0.92], B = [cx - dx * rc, cz - dz * rc];
      const bend = (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.12) * d;
      const C = [(A[0] + B[0]) / 2 - dz * bend, (A[1] + B[1]) / 2 + dx * bend];
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10, m0 = (1 - t) * (1 - t), m1 = 2 * t * (1 - t), m2 = t * t;
        pts.push([A[0] * m0 + C[0] * m1 + B[0] * m2, A[1] * m0 + C[1] * m1 + B[1] * m2]);
      }
      if (pts.every(([x, z]) => inside(x, z, 0.01))) addStreet(pts, 0.022, FRONT, "path", { cluster: ci });
      else addStreet([A, B], 0.022, FRONT, "path", { cluster: ci });
    }
    for (const st of rings) run(st, -1, { tag: { cluster: st.cluster } });
    // (and along the winding paths to them)
    for (const st of streets.filter((q) => q.kind === "path" && q.cluster != null && q.pts.length > 2)) for (const side of [1, -1]) run(st, side, { tag: { cluster: st.cluster } });
    fsOf = (l) => { const c = centres[l.cluster] ?? [0, 0]; return (l.cluster ?? 9) * 0.1 + Math.hypot(c[0], c[1]) * 0.2 + Math.hypot(l.x, l.z) * 0.05; };
    for (const l of lots) {
      const c = centres[l.cluster] ?? [0, 0];
      l.hs = (l.cluster ?? 9) * 0.1 + Math.hypot(c[0], c[1]) * 0.2 + Math.hypot(l.x, l.z) * 0.05;
    }
  }
  if (!streets.some((st) => st.kind === "main")) dockStreet("main");

  // ---- infill: a town grows into the land its streets left empty (a small island's single street, the
  // wedges between radial streets, the far side of an axis town): where the land is farthest from every
  // street, lot and quarter, a lane runs in from the nearest street (square to it on a grid) or from the
  // plaza, lined with lots like the rest; an axis town lays it and its mirror image together
  infill(kind === "organic" ? 6 : 10);
  function infill(maxLanes) {
    const laneW = kind === "grid" || kind === "ringGrid" ? 0.026 : kind === "organic" ? 0.022 : 0.026;
    // (room for a row of lots on one side of a lane: a lot's depth and the lane to its front)
    const need = FRONT + lotD * 0.55;
    const pts = [];
    for (let x = -maxEdge; x <= maxEdge; x += 0.02) for (let z = -maxEdge; z <= maxEdge; z += 0.02) {
      if (Math.hypot(x, z) > loopR + PLAZA_F + 0.03 && inside(x, z, COAST + 0.02)) pts.push([x, z]);
    }
    const tried = [];
    /** how far (x, z) is from the nearest street, lot, quarter, the plaza; stops early under `lim` */
    const clearAt = (x, z, lim) => {
      let d = Math.hypot(x, z) - loopR - PLAZA_F;
      if (d <= lim) return d;
      for (const t of tried) { d = Math.min(d, Math.hypot(x - t[0], z - t[1]) - need); if (d <= lim) return d; }
      if (district) { d = Math.min(d, district.box ? boxPointDist(district.box, x, z) : Math.hypot(x - district.x, z - district.z) - district.r); if (d <= lim) return d; }
      for (const c of keepOut) { d = Math.min(d, Math.hypot(x - c.x, z - c.z) - c.r); if (d <= lim) return d; }
      for (const l of lots) { if (l.use === "void") continue; d = Math.min(d, boxPointDist(l.BY, x, z)); if (d <= lim) return d; }
      for (const st of streets) { d = Math.min(d, polyDist(x, z, st.pts) - st.w / 2); if (d <= lim) return d; }
      return d;
    };
    /**
     * The lane from q along u, cut short before whatever is in its way; its length past `from`. The
     * lots of the street it leaves (nobody's yet) in its first row are in `cut`: it runs between them.
     */
    const laneRun = (q, u, from, parent, cut = new Set()) => {
      const end = reach(q[0], q[1], u, 0.016);
      // (its first row: the street's lots, or out of the plaza the square's frontage, where the streets meet)
      const row = parent ? parent.F + lotD + 0.012 : 0, ring = loopR + PLAZA_F + lotD + 0.012;
      let s = from;
      for (; s <= end; s += 0.006) {
        const x = q[0] + u[0] * s, z = q[1] + u[1] * s, rho = Math.hypot(x, z);
        if (!inside(x, z, 0.014)) break;
        if (rho < loopR + 0.006) break;
        if (district && (district.box ? boxPointDist(district.box, x, z) : Math.hypot(x - district.x, z - district.z) - district.r) < laneW / 2 + 0.006) break;
        if (keepOut.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + laneW / 2)) break;
        const first = parent ? s < row : rho < ring;
        let hit = false;
        for (const l of lots) {
          if (l.use === "void" || boxPointDist(l.BY, x, z) >= laneW / 2 + 0.004) continue;
          if (first && (!parent || l.street === parent.id) && !l.use && !l.landmark) cut.add(l);
          else { hit = true; break; }
        }
        if (hit) break;
        if (!(!parent && rho < loopR + PLAZA_F + 0.006) && streets.some((st) => st !== parent && polyDist(x, z, st.pts) < st.w / 2 + laneW / 2 + 0.004)) break;
      }
      return s - 0.006 - from;
    };
    for (let n = 0; n < maxLanes; n++) {
      let best = null, bestD = need;
      for (const [x, z] of pts) { const d = clearAt(x, z, bestD); if (d > bestD) { bestD = d; best = [x, z]; } }
      if (!best) break;
      // (from a street, at a gap in its frontage — every 0.02 along it — toward the empty land, the
      // nearest first; a grid only square to its street, passing the empty land a little to the side;
      // else from the plaza)
      const cands = [];
      for (const st of streets) {
        if (st.kind === "rail") continue;
        for (let i = 0; i + 1 < st.pts.length; i++) {
          const [ax0, az0] = st.pts[i], [bx0, bz0] = st.pts[i + 1];
          const dx = bx0 - ax0, dz = bz0 - az0, L = Math.hypot(dx, dz);
          if (L < 1e-6) continue;
          const tx = dx / L, tz = dz / L;
          for (let s = 0.03; s < L - 0.03; s += 0.02) {
            const q = [ax0 + tx * s, az0 + tz * s];
            const bx = best[0] - q[0], bz = best[1] - q[1], d = Math.hypot(bx, bz);
            // (not out of the plaza's frontage, where the lots round the square stand)
            if (d < 0.02 || Math.hypot(q[0], q[1]) < loopR + PLAZA_F + 0.03) continue;
            let u = [bx / d, bz / d], off = 0;
            if (kind === "grid" || kind === "ringGrid") {
              const sd = Math.sign(-tz * bx + tx * bz) || 1;
              u = [-tz * sd, tx * sd];
              off = Math.abs(bx * tx + bz * tz);
              if (off > need * 0.6) continue;
            } else if (Math.abs(u[0] * tx + u[1] * tz) > 0.8) continue; // (not off along the street itself)
            cands.push({ q, st, u, d: d + off, reach: Math.max(0, bx * u[0] + bz * u[1]) });
          }
        }
      }
      if (kind !== "grid" && kind !== "ringGrid") {
        const r = Math.hypot(best[0], best[1]) || 1;
        cands.push({ q: [(best[0] / r) * loopR * 0.92, (best[1] / r) * loopR * 0.92], st: null, u: [best[0] / r, best[1] / r], d: r - loopR + 0.05, reach: r - loopR * 0.92 });
      }
      cands.sort((p, q) => p.d - q.d);
      let made = 0;
      for (const c of cands.slice(0, 40)) {
        const u = c.u;
        const from = c.st ? c.st.w / 2 + 0.006 : loopR * 0.08 + 0.012;
        const cut = new Set();
        const len = laneRun(c.q, u, from, c.st, cut);
        // (long enough to reach the empty land and line it)
        if (len + from < Math.min(c.reach - 0.03, c.reach * 0.6 + lotW) || len < lotW + 0.03) continue;
        const pts2 = [c.q, [c.q[0] + u[0] * (from + len), c.q[1] + u[1] * (from + len)]];
        // (an axis town: its mirror image too, where there is room for it)
        let twinPts = null;
        if (kind === "axis") {
          const m = (p) => { const s = p[0] * ux + p[1] * uz; return [2 * s * ux - p[0], 2 * s * uz - p[1]]; };
          const mq = m(c.q), mu = m([c.q[0] + u[0], c.q[1] + u[1]]);
          const mu2 = [mu[0] - mq[0], mu[1] - mq[1]];
          const mParent = c.st && streets.find((q) => polyDist(mq[0], mq[1], q.pts) < q.w / 2 + 0.004);
          const e = pts2[1];
          if (Math.abs(e[0] * vx + e[1] * vz) > 0.05 && (mParent || !c.st)) {
            const cut2 = new Set();
            const mlen = laneRun(mq, mu2, from, mParent ?? null, cut2);
            if (mlen >= len - 0.012) { const ml = Math.min(len, mlen); twinPts = [mq, [mq[0] + mu2[0] * (from + ml), mq[1] + mu2[1] * (from + ml)]]; for (const l of cut2) cut.add(l); }
          }
        }
        // (the first-row lots the lane runs between are given up: a lane needs its corner)
        for (const l of cut) l.use = "void";
        const st = addStreet(pts2, laneW, FRONT, "alley", { infill: true, tier: "alley" });
        const twin = twinPts ? addStreet(twinPts, laneW, FRONT, "alley", { infill: true, tier: "alley" }) : null;
        const before = lots.length, at = lineup.length;
        // (a lot on the lane and its mirror image on the twin, which the mirrored lot fronts)
        const add = twin ? (l) => {
          const m = mirror(l);
          m.street = twin.id;
          const a = addLot(l), b = addLot(m);
          if (a && b) { a.pair = b.id; b.pair = a.id; }
          return a ?? b;
        } : addLot;
        for (const side of [1, -1]) run(st, side, { tag: { infill: true }, add });
        if (twin) for (const side of [1, -1]) run(twin, side, { tag: { infill: true } });
        for (let i = before; i < lots.length; i++) lots[i].hs = Math.hypot(lots[i].x, lots[i].z) + 0.35;
        made = lots.length - before;
        if (made <= cut.size) {
          // (no more along it than it took: the lane goes again — the last streets drawn, so no id moves —
          // and the lots it ran between are back)
          lots.length = before;
          lineup.length = at;
          streets.length = st.id;
          for (const l of cut) l.use = null;
          made = 0;
          continue;
        }
        // (a pair the lane broke up: the other half stands alone)
        for (const l of cut) if (l.pair != null && lots[l.pair]) { lots[l.pair].pair = undefined; l.pair = undefined; }
        break;
      }
      if (!made) tried.push(best);
    }
  }

  // ---- Planner 2.0: deterministic topological lot keys (axis-free plans anchor on dockA so turn is a no-op)
  const kux = noAxis ? Math.cos(dockA) : ux, kuz = noAxis ? Math.sin(dockA) : uz;
  const kvx = -kuz, kvz = kux;
  const seenKeys = new Set();
  const keyFor = (l) => {
    const s = l.x * kux + l.z * kuz, t = l.x * kvx + l.z * kvz;
    let base = `${kind}:${Math.round(s * 120)},${Math.round(t * 120)}`;
    if (!seenKeys.has(base)) { seenKeys.add(base); return base; }
    let n = 1;
    while (seenKeys.has(`${base}#${n}`)) n++;
    seenKeys.add(`${base}#${n}`);
    return `${base}#${n}`;
  };
  const radialOf = (x, z) => clamp((Math.hypot(x, z) - loopR) / Math.max(0.06, edge(Math.atan2(z, x)) - loopR), 0, 1);
  for (const l of lots) if (l.use !== "void") { l.lotKey = keyFor(l); l.radialU = radialOf(l.x, l.z); }

  // ---- Pass 1 allocations (100% level-invariant!): specialty commercial pads, homes, leisure, landmark, civic
  const wantHomes = o.houses ?? 0;
  const freePass1 = () => lots.filter((l) => !l.use && !l.landmark && !l.green).length;
  if (freePass1() < wantHomes) {
    for (let rho = loopR + PLAZA_F + lotD / 2; freePass1() < wantHomes && rho < maxEdge; rho += 0.012) {
      const n = Math.max(8, Math.floor((Math.PI * 2 * (rho - lotD / 2)) / (lotW + BODY_R + 0.004)));
      for (let k = 0; k < n && freePass1() < wantHomes; k++) {
        const a = dockA + 0.3 + (k / n) * Math.PI * 2;
        const l = makeLot(Math.cos(a) * rho, Math.sin(a) * rho, -Math.cos(a), -Math.sin(a), lotW, lotD, { street: -1, extra: true, hs: 5 + rho, fs: 5 + rho });
        const added = addLot(l, { side: BODY_R + 0.004, coast: 2.4 * BODY_R });
        if (added) { added.lotKey = keyFor(added); added.radialU = radialOf(added.x, added.z); }
      }
    }
  }

  // Priority commercial-ring pads for specialty buildings (reserved BEFORE fillers, without starving Pass-1 homes).
  const specialtySlots = [];
  const wantSpec = clamp(Math.floor(o.planWorks ?? o.works ?? 0), 0, 2);
  const reserveSpecialtyFrom = (pool, maxMore) => {
    const specCands = pool
      .filter((l) => !l.use && !l.landmark && !l.green && !l.small)
      .sort((a, b) => {
        const ia = Math.abs((a.radialU ?? 0.5) - 0.45), ib = Math.abs((b.radialU ?? 0.5) - 0.45);
        const da = district ? Math.hypot(a.x - district.x, a.z - district.z) : Math.hypot(a.x, a.z);
        const db = district ? Math.hypot(b.x - district.x, b.z - district.z) : Math.hypot(b.x, b.z);
        return (ia * 0.4 + da) - (ib * 0.4 + db) || (a.lotKey < b.lotKey ? -1 : 1);
      });
    let added = 0;
    for (const l of specCands) {
      if (specialtySlots.length >= wantSpec || added >= maxMore) break;
      if (specialtySlots.some((s) => Math.hypot(s.x - l.x, s.z - l.z) < 0.09)) continue;
      l.use = "specialty";
      l.specialtyReserved = true;
      specialtySlots.push({
        x: l.x, z: l.z, yaw: l.yaw, fx: l.fx, fz: l.fz, w: l.w, d: l.d, rad: 0.06,
        zone: "commercial", lot: l.id, lotKey: l.lotKey,
      });
      added++;
    }
  };
  if (wantSpec > 0) {
    const avail = lots.filter((l) => !l.use && !l.landmark && !l.green).length;
    const surplus = Math.max(0, avail - wantHomes);
    if (surplus > 0) reserveSpecialtyFrom(lots, Math.min(wantSpec, surplus));
  }

  // Homes on Pass-1 lots in stable radial/residential priority (level-invariant!).
  const lm = lots.find((l) => l.landmark);
  if (lm) landmark = { x: lm.x, z: lm.z };
  const homePriPass1 = (l) => {
    if (l.green) return 8;
    const u = l.radialU ?? 0.5;
    if (look === "cyberpunk") {
      // Keep inner core (u < 0.36) for tall skyscrapers; place homes in outer residential/commercial ring.
      if (u >= 0.48 && u <= 0.85) return 0;
      if (u >= 0.34 && u < 0.48) return 1;
      if (u > 0.85) return 2;
      return 3;
    }
    return u < 0.25 ? 1 : 0;
  };
  const homeOrder = lots
    .filter((l) => !l.landmark && !l.use)
    .sort((p, q) => homePriPass1(p) - homePriPass1(q) || (p.hs ?? 0) - (q.hs ?? 0) || (p.lotKey < q.lotKey ? -1 : p.lotKey > q.lotKey ? 1 : p.id - q.id));
  const homes = [];
  for (const l of homeOrder) {
    if (homes.length >= wantHomes) break;
    if (l.use) continue;
    l.use = "home"; homes.push(l);
    const m = l.pair != null ? lots[l.pair] : null;
    if (m && !m.use && homes.length < wantHomes) { m.use = "home"; homes.push(m); }
  }
  if (homes.length < wantHomes && lm && !lm.use) { lm.use = "home"; homes.push(lm); }

  // Leisure lots on Pass-1 lots near the middle of town.
  const nLeisure = lots.length >= 12 ? 2 : lots.length >= 3 ? 1 : 0;
  const leisure = [];
  for (const l of lots.filter((q) => !q.use && !q.landmark && !q.green).sort((p, q) => (p.hs ?? 0) - (q.hs ?? 0) || (p.lotKey < q.lotKey ? -1 : 1))) {
    if (leisure.length >= nLeisure) break;
    if (leisure.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < 0.15)) continue;
    l.use = "leisure"; l.leisureSlot = true; leisure.push(l);
  }
  for (const l of lots) if (l.green && !l.use) l.use = "green";

  // Reserve deterministic civic tower slots before subdividing unused Pass-1 space into slender Pass-2 lots.
  const pickCivic = () => lots
    .filter((l) => !l.use && !l.landmark && !l.civicSlot)
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || (a.lotKey < b.lotKey ? -1 : 1))[0];
  const ctSlot = pickCivic();
  if (ctSlot) ctSlot.civicSlot = "clockTower";
  if (!lm || lm.use) {
    const ttSlot = pickCivic();
    if (ttSlot) ttSlot.civicSlot = "tallTower";
  }

  // ---- Pass 2 (100% level-invariant!): void remaining unused home-sized Pass-1 lots and pack dense,
  // slender urban building lots (towers, shops, corner kiosks, back rows & block interiors) flush to the
  // sidewalk (compact yardNow = 0.008 instead of a 34mm residential front lawn) so blocks pack full!
  // Every Pass-2 lot keeps its exact (x, z, yaw, lotKey, zone) from level 1 through level 6!
  const pass1Unused = lots.filter((l) => !l.use && !l.landmark && !l.civicSlot && !l.specialtyReserved);
  for (const l of pass1Unused) { l.use = "void"; l.fill = true; l.pass1Void = true; }

  {
    const prevGap = gapNow, prevCoast = coastNow, prevDist = aroundDistrict, prevYard = yardNow;
    gapNow = FILL_GAP[kind] ?? 0.004;
    coastNow = Math.max(0.020, COAST - 0.005);
    aroundDistrict = 0.004;
    yardNow = 0.006;
    const curbF = (st) => (st.plaza ? st.F : Math.min(st.F, st.w / 2 + 0.006));
    try {
      const coreW = Math.max(lotW * 1.02, 0.082), coreD = Math.max(lotD * 1.02, 0.066);
      const artW = 0.068, artD = 0.055;
      const medW = kind === "ringGrid" ? 0.058 : 0.056, medD = kind === "ringGrid" ? 0.052 : 0.051;
      const slimW = 0.047, slimD = 0.041;
      const smallW = 0.040, smallD = 0.032;
      // On ringGrid, seed 4-8 prime core skyscraper lots right around the central plaza quadrants FIRST
      // so the downtown core always forms a dense, center-high skyscraper cluster with solid footprints.
      if (kind === "ringGrid") {
        const qOff = loopR + BODY_R + 0.010;
        const mainSt = streets.find((s) => s.kind === "main") ?? streets[0];
        const mainW = mainSt?.w ?? wMain;
        const tryQuad = (su, sv, sizes) => {
          for (const [cw, cd] of sizes) {
            for (const [ds, dt] of [
              [qOff + cd * 0.52, mainW * 0.5 + 0.008 + cw * 0.5],
              [mainW * 0.5 + 0.008 + cw * 0.5, qOff + cd * 0.52],
              [qOff + cd * 0.52 + 0.022, mainW * 0.5 + 0.008 + cw * 0.5 + 0.022],
            ]) {
              const [cx, cz] = P(su * ds, sv * dt);
              const faceMain = ds >= dt;
              const fx = faceMain ? -sv * vx : -su * ux;
              const fz = faceMain ? -sv * vz : -su * uz;
              if (addLot(makeLot(cx, cz, fx, fz, cw, cd, { street: mainSt?.id ?? 0, infillLot: true, fill: true, coreQuad: true }))) return true;
            }
          }
          return false;
        };
        // 4 inner quadrant hero skyscraper lots (prefer wide core footprint, fall back cleanly on tight blocks)
        for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          tryQuad(su, sv, [[coreW, coreD], [artW, artD], [medW, medD]]);
        }
        // 4 secondary core/commercial towers right behind / beside them
        for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          tryQuad(su, sv, [[medW, medD], [slimW, slimD]]);
        }
      }
      // Row 1 along every planned street, right on the sidewalk curb: wider on arterials, slender towers on streets.
      for (const { st, side, tag, add } of lineup) {
        if (st.kind === "rail") continue;
        const isArt = roadTierOf(st) === "arterial";
        frontage({ ...st, F: curbF(st) }, side, { w: isArt ? artW : medW, d: isArt ? artD : medD, tag: { ...tag, infillLot: true, fill: true, fixedGrid: true }, add });
      }
      // Slim urban infill (fits holoBillboard 42x28, maglevPlatform 44x24, arcadeHall 38x30, neonStorefront 38x36).
      for (const { st, side, tag, add } of lineup) {
        if (st.kind === "rail") continue;
        frontage({ ...st, F: curbF(st) }, side, { w: slimW, d: slimD, tag: { ...tag, infillLot: true, fill: true, fixedGrid: true, corner: true }, add });
      }
      // Corner / gap compact lots along streets so blocks pack completely full.
      for (const { st, side, tag, add } of lineup) {
        if (st.kind === "rail") continue;
        frontage({ ...st, F: curbF(st) }, side, { w: smallW, d: smallD, tag: { ...tag, infillLot: true, fill: true, fixedGrid: true, corner: true, small: true }, add });
      }
      // Row 2 & Row 3 depth behind street frontages where blocks have depth.
      for (const [ri, backStep] of [[2, medD + 0.010], [3, 2 * (medD + 0.010)]]) {
        for (const { st, side, tag, add } of lineup) {
          if (st.kind === "rail" || st.plaza) continue;
          frontage({ ...st, F: curbF(st) + backStep }, side, { w: medW, d: medD, tag: { ...tag, infillLot: true, fill: true, fixedGrid: true, row: ri }, add });
        }
      }
      // Block interior fill on a fine grid (nearest center first, facing nearest street; axis-aligned on grid/ringGrid).
      const spots = [];
      const spotMargin = kind === "ringGrid" ? coastNow + 0.004 : COAST + 0.014;
      for (let x = -maxEdge; x <= maxEdge; x += 0.016) for (let z = -maxEdge; z <= maxEdge; z += 0.016) {
        if (inside(x, z, spotMargin) && Math.hypot(x, z) > loopR + BODY_R + 0.016) spots.push([x, z, Math.hypot(x, z)]);
      }
      spots.sort((p, q) => p[2] - q[2]);
      for (const [x, z] of spots) {
        if (lots.some((l) => l.use !== "void" && boxPointDist(l.G, x, z) < 0.005)) continue;
        let best = null, bd = 0.24;
        for (const st of streets) { if (st.kind === "rail") continue; const d = polyDist(x, z, st.pts); if (d < bd) { bd = d; best = st; } }
        if (!best) continue;
        let qx = 0, qz = 0, m = Infinity;
        for (let i = 0; i + 1 < best.pts.length; i++) {
          const [ax0, az0] = best.pts[i], [bx0, bz0] = best.pts[i + 1], dx = bx0 - ax0, dz = bz0 - az0, l2 = dx * dx + dz * dz || 1e-12;
          const t = clamp(((x - ax0) * dx + (z - az0) * dz) / l2, 0, 1), px = ax0 + dx * t, pz = az0 + dz * t, d = Math.hypot(px - x, pz - z);
          if (d < m) { m = d; qx = px; qz = pz; }
        }
        let fx = (qx - x) / (m || 1), fz = (qz - z) / (m || 1);
        if (kind === "grid" || kind === "ringGrid") {
          const s = fx * ux + fz * uz, t = fx * vx + fz * vz;
          [fx, fz] = Math.abs(s) >= Math.abs(t) ? [Math.sign(s) * ux, Math.sign(s) * uz] : [Math.sign(t) * vx, Math.sign(t) * vz];
        }
        if (!addLot(makeLot(x, z, fx, fz, medW, medD, { street: best.id, infillLot: true, fill: true, row: 4 }))) {
          if (!addLot(makeLot(x, z, fx, fz, slimW, slimD, { street: best.id, infillLot: true, fill: true, corner: true, row: 4 }))) {
            addLot(makeLot(x, z, fx, fz, smallW, smallD, { street: best.id, infillLot: true, fill: true, corner: true, small: true, row: 4 }));
          }
        }
      }
    } finally { gapNow = prevGap; coastNow = prevCoast; aroundDistrict = prevDist; yardNow = prevYard; }
    for (const l of lots) {
      if (l.use !== "void" && !l.lotKey) { l.lotKey = keyFor(l); l.radialU = radialOf(l.x, l.z); }
      if (l.hs == null) l.hs = Math.hypot(l.x, l.z) + (l.infillLot ? 1.5 : 0) + (l.small ? 2.5 : 0);
    }
    // If Pass-1 had no spare lots for civic towers, reserve deterministic Pass-2 civic slots now so
    // lv5 clockTower / lv6 tallTower rise in place without displacing lv1-4 fillers.
    if (!lots.some((l) => l.civicSlot === "clockTower")) {
      const c2 = lots.filter((l) => !l.use && !l.landmark && !l.civicSlot && !l.specialtyReserved && !l.small)
        .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || (a.lotKey < b.lotKey ? -1 : 1))[0];
      if (c2) c2.civicSlot = "clockTower";
    }
    if ((!lm || lm.use) && !lots.some((l) => l.civicSlot === "tallTower")) {
      const t2 = lots.filter((l) => !l.use && !l.landmark && !l.civicSlot && !l.specialtyReserved && !l.small)
        .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z) || (a.lotKey < b.lotKey ? -1 : 1))[0];
      if (t2) t2.civicSlot = "tallTower";
    }
    // Also pre-reserve Pass-2 leisure slots (away from the work district) if Pass-1 had fewer than nLeisure,
    // so lv3-5 leisure unlocks never displace lv1-4 fillers or encroach on specialty pads.
    if (leisure.length < nLeisure) {
      const lCands = lots
        .filter((l) => !l.use && !l.landmark && !l.civicSlot && !l.specialtyReserved && !l.small && !l.green)
        .sort((a, b) => {
          const da = district ? Math.hypot(a.x - district.x, a.z - district.z) : 0;
          const db = district ? Math.hypot(b.x - district.x, b.z - district.z) : 0;
          return (a.hs ?? 0) - (b.hs ?? 0) + (db - da) * 0.45 || (a.lotKey < b.lotKey ? -1 : 1);
        });
      for (const l of lCands) {
        if (leisure.length >= nLeisure) break;
        if (leisure.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < 0.14)) continue;
        l.use = "leisure"; l.leisureSlot = true; leisure.push(l);
      }
    }
  }

  // Reserve dedicated commercial-ring specialty pads (wide enough even for 115mm yard / radioHut / observatory)
  // BEFORE fillers claim lots so dense lv6 islands NEVER crowd out or degrade specialty buildings.
  if (wantSpec > 0) {
    // 1. Wide commercial pad anchored in/beside the work district (guaranteed clearance for yard & library).
    if (district) {
      const dd = Math.hypot(district.x, district.z) || 1;
      const dux = district.x / dd, duz = district.z / dd, dvx = -duz, dvz = dux;
      // Place 2 well-separated commercial pads across the district (clear of the workshop yard center on the plaza side).
      const padOffsets = [
        [district.r * 0.36, 0.044],
        [district.r * 0.36, -0.044],
        [district.r * 0.12, 0.064],
        [district.r * 0.12, -0.064],
        [-district.r * 0.15, 0.058],
        [-district.r * 0.15, -0.058],
      ];
      for (const [ds, dt] of padOffsets) {
        if (specialtySlots.length >= wantSpec) break;
        const px = district.x + dux * ds + dvx * dt, pz = district.z + duz * ds + dvz * dt;
        if (shape.pond && shape.inPond(px, pz, 0.055)) continue;
        if (inside(px, pz, 0.048) && !specialtySlots.some((s) => Math.hypot(s.x - px, s.z - pz) < 0.078)) {
          specialtySlots.push({ x: px, z: pz, yaw: Math.atan2(-px, -pz), fx: -dux, fz: -duz, w: 0.118, d: 0.082, rad: 0.062, zone: "commercial", lot: -1, lotKey: null });
        }
      }
    }
    // 2. Also reserve Pass-2 commercial lots as backup pads if needed.
    if (specialtySlots.length < wantSpec) {
      reserveSpecialtyFrom(lots.filter((l) => l.infillLot), wantSpec - specialtySlots.length);
    }
  }

  // Assign zones across ALL active Pass-1 + Pass-2 lots deterministically (level-invariant!).
  const zones = assignZones({
    lots,
    look,
    edgeAt: (x, z) => edge(Math.atan2(z, x)),
    maxEdge,
    loopR,
    streets,
    seed,
    zoneOverrides: o.zoneOverrides ?? null,
    greenOverride: o.greenOverride ?? null,
  });
  for (const l of lots) if (l.green && !l.use) l.use = "green";

  // Semantic anchor slots exposed for #32 and vignettes.
  const { anchorSlots, anchorsByAt } = computeAnchorSlots({
    shape, plaza, axis: { a: ax, ux, uz }, dockA, loopR, streets, lots, district, look,
  });

  // ---- the workshop yard: in the district, on its side toward the plaza
  let yard;
  if (district) {
    const d = Math.hypot(district.x, district.z) || 1;
    const rad = clamp(district.r * 0.5, 0.042, 0.06);
    const back = Math.max(0, Math.min(district.r - rad - 0.008, district.r * 0.4));
    yard = { x: district.x - (district.x / d) * back, z: district.z - (district.z / d) * back, rad };
  } else {
    const e = edge(workA);
    yard = { x: Math.cos(workA) * e * 0.56, z: Math.sin(workA) * e * 0.56, rad: Math.max(0.04, e * 0.25) };
  }

  // ---- the coast, in segments (orrery #9 builds them: coast.js COAST[kind].segment); a blueprint may
  // ask for another style's
  const coastKind = typeof o.coast === "string" && Object.hasOwn(COAST_MODELS, o.coast) ? o.coast : coastKindOf(look);
  const coast = [];
  {
    const nSeg = Math.max(24, Math.round((Math.PI * 2 * maxEdge) / 0.05));
    const dockGap = (wMain / 2 + 0.01) / Math.max(0.05, eDock);
    for (let k = 0; k < nSeg; k++) {
      const a0 = dockA + (k / nSeg) * Math.PI * 2, a1 = dockA + ((k + 1) / nSeg) * Math.PI * 2, am = (a0 + a1) / 2;
      if (Math.abs(angleDiff(a0, dockA)) < dockGap || Math.abs(angleDiff(a1, dockA)) < dockGap) continue;
      if ((shape.islets ?? []).some((q) => Math.abs(angleDiff(am, q.a)) < 0.12)) continue;
      const e0 = edge(a0), e1 = edge(a1);
      coast.push({
        a0, a1, x0: Math.cos(a0) * e0, z0: Math.sin(a0) * e0, x1: Math.cos(a1) * e1, z1: Math.sin(a1) * e1,
        kind: coastKind, beach: shape.beachy ? clamp(shape.beachy(am), 0, 1) : 0, ramp: shape.rampW ? clamp(shape.rampW(am), 0, 1) : 0,
        steps: o.biome === "jiangnan",
      });
    }
  }

  /**
   * The style's own buildings (fillers.js, orrery #8), in steps: the lots nobody took go back to the
   * street, and the streets are lined again, in the plan's order, with lots as big as the building
   * drawn for each (size(at) → { w, d, extra } | null); ok(lot, box, boxWithYard) keeps them off what
   * the island put there since (stations, props, spots). The share nearest the middle of town that
   * the level asks for stays (axis towns: in mirrored pairs; a blueprint's density in place of the
   * level's share), never more than `max`; returns them (use "filler"). For a blueprint's landmark:
   * `always` lines the streets even when none is to stay (the lots given back are there to choose from);
   * lead() → { w, d, extra } | null sizes lots laid out in the plan's order before the others, until it
   * gives null.
   */
  function* fillSteps({ size, ok, max = Infinity, always = false, lead = null, skipLot = null, densityOverride = null, allowedZones = null, zoneUnlockLevel = null, singlePass = false }) {
    const styleFill = zoneConfigOf(look).fillShares ?? FILL[kind] ?? FILL.organic;
    const effDensity = Number.isFinite(densityOverride) ? densityOverride : o.density;
    const share = Number.isFinite(effDensity) ? clamp(effDensity, 0, 1) : styleFill[clamp(level, 1, 6) - 1];
    const cap = Number.isFinite(max) ? Math.max(0, max) : Infinity;

    // Planner 2.0 growth-stable filler pass:
    // Reuse the level-invariant master lots first so existing buildings NEVER move across lv1 -> lv6.
    // Every master lot keeps its stable (x, z, yaw, lotKey, zone); higher levels simply activate a
    // strict superset of the same deterministic lot order.
    const stableCands = [];
    for (const l of lots) {
      if (l.use || l.landmark || l.civicSlot || l.specialtyReserved || l.leisureSlot || l.anchorReserved) continue;
      if (skipLot && skipLot(l)) continue;
      if (ok && !ok(l, l.B, l.BY)) { l.use = "void"; l.fill = true; continue; }
      stableCands.push(l);
    }

    // If a blueprint landmark needs a custom lot (e.g. all master lots taken by homes), run the lead pass.
    if (lead || (always && !stableCands.length)) {
      const first = lots.length;
      extraOk = ok;
      gapNow = FILL_GAP[kind] ?? SIDE;
      coastNow = COAST + 0.008;
      aroundDistrict = 0.02;
      try {
        if (lead) for (const { st, side, tag, add } of lineup) frontage(st, side, { tag: { ...tag, fill: true }, add, size: lead });
        yield "fill";
      } finally { extraOk = null; gapNow = SIDE; coastNow = COAST; aroundDistrict = 0; }
      for (let i = first; i < lots.length; i++) {
        const nl = lots[i];
        nl.lotKey = keyFor(nl);
        nl.zone ??= "commercial";
        nl.radialU = clamp((Math.hypot(nl.x, nl.z) - loopR) / Math.max(0.06, edge(Math.atan2(nl.z, nl.x)) - loopR), 0, 1);
        if (!nl.use) stableCands.push(nl);
      }
    }

    if (!always && (share <= 0 || cap <= 0)) {
      for (const l of stableCands) { l.use = "void"; l.fill = true; }
      return [];
    }

    // Deterministic zone-first priority: when stages unlock zones progressively, fill earlier-unlocked
    // zones first so lv1->lv6 growth is strictly monotonic and never starves earlier buildings;
    // otherwise core -> commercial -> waterfront -> residential.
    const fillZonePri = (l) => {
      const stg = zoneUnlockLevel ? (zoneUnlockLevel.get(l.zone) ?? 9) * 10 : 0;
      return stg + (l.zone === "core" ? 0 : l.zone === "commercial" ? 1 : l.zone === "waterfront" ? 2 : 3);
    };
    for (const l of stableCands) {
      const d = fsOf(l);
      l.fs = fillZonePri(l) * 10 + (l.zone === "residential" ? (1 - (l.radialU ?? 0)) * 2 : d) + ((l.row ?? 1) - 1) * 0.15 + (l.small ? 0.35 : 0);
      l.fill = true;
    }
    stableCands.sort((p, q) => p.fs - q.fs || (p.lotKey < q.lotKey ? -1 : p.lotKey > q.lotKey ? 1 : p.id - q.id));

    // Triangle-safe default cap on huge islands (still grows smoothly with island size and respects explicit blueprint cap).
    const defaultCap = Number.isFinite(effDensity) ? Infinity : Math.round((kind === "ringGrid" ? 20 : 12) * clamp(maxEdge / 0.36, 0.75, 1.35));
    const effCap = Math.min(cap, defaultCap);
    const eligibleCands = allowedZones ? stableCands.filter((l) => allowedZones.has(l.zone)) : stableCands;
    const out = [];
    const curLv = clamp(level, 1, 6);
    // Step progressively lv=1..curLv for standard growth so lots activated at earlier levels always
    // draw with their exact original unlock level & usedFillers quota (zero lv1->lv6 building drift).
    // Lots that couldn't fit any model at an earlier level are deferred and retried at higher levels
    // once taller/new models unlock — without ever disturbing earlier-level buildings.
    const levels = (singlePass || Number.isFinite(effDensity) || allowedZones) ? [curLv] : Array.from({ length: curLv }, (_, i) => i + 1);
    let idx = 0;
    let deferred = [];
    const claimLot = (l, lv) => {
      const sz = size ? size(l, lv) : { w: l.w, d: l.d, extra: null };
      if (!sz) return false;
      if (sz.extra) Object.assign(l, sz.extra);
      l.use = "filler";
      out.push(l);
      const m = l.pair != null ? lots[l.pair] : null;
      if (m && !m.use && !m.civicSlot && !m.specialtyReserved && !m.anchorReserved && (!allowedZones || allowedZones.has(m.zone)) && out.length < effCap) {
        const msz = size ? size(m, lv) : { w: m.w, d: m.d, extra: null };
        if (msz) {
          if (msz.extra) Object.assign(m, msz.extra);
          m.use = "filler";
          out.push(m);
        }
      }
      return true;
    };
    for (const lv of levels) {
      const lvShare = Number.isFinite(effDensity) ? share : styleFill[lv - 1];
      const lvWant = Math.min(Math.round(lvShare * eligibleCands.length), effCap);
      const stillDeferred = [];
      for (const l of deferred) {
        if (l.use) continue;
        if (out.length < lvWant && claimLot(l, lv)) {
          if (out.length % 6 === 0) yield "fill";
        } else {
          stillDeferred.push(l);
        }
      }
      deferred = stillDeferred;
      while (out.length < lvWant && idx < eligibleCands.length) {
        const l = eligibleCands[idx++];
        if (l.use) continue;
        if (claimLot(l, lv)) {
          if (out.length % 6 === 0) yield "fill";
        } else {
          deferred.push(l);
        }
      }
    }
    for (const l of stableCands) if (!l.use) { l.use = "void"; l.fill = true; }
    return out;
  }

  return {
    kind, look, level, axis: { a: ax, ux, uz }, plaza, landmark, streets, lots, district, yard, workA, groves,
    coast, coastKind, kept: null, lotW, lotD, fillSteps,
    zones, anchorSlots, anchorsByAt, specialtySlots, roadStyle: zoneConfigOf(look).roadStyle,
  };
}


/**
 * The streets in use: those with a lot in use on them, the main ones, and the way from the plaza
 * to each (the shortest along the street graph). Sets plan.kept = [{ pts, w, kind, F }] and returns it.
 */
export function finishPlan(plan) {
  const { streets, lots } = plan;
  const R0 = (plan.plaza?.r ?? 0.04) + 0.03;
  // nodes where streets cross or end; edges between them
  const nodes = [];
  const nodeAt = (x, z) => {
    for (let i = 0; i < nodes.length; i++) if (Math.hypot(nodes[i][0] - x, nodes[i][1] - z) < 0.006) return i;
    nodes.push([x, z]);
    return nodes.length - 1;
  };
  const edges = [];
  const byStreet = new Map();
  for (const st of streets) {
    const cum = cumOf(st.pts), len = cum[cum.length - 1];
    const cuts = [0, len];
    for (const q of streets) if (q !== st) for (const s of crossings(st.pts, q.pts)) cuts.push(s);
    // (a street that ends on another, or at the plaza, joins it there)
    for (const end of [0, len]) {
      const p = pointAt(st.pts, cum, end);
      if (Math.hypot(p.x, p.z) < R0 + 0.02) continue;
      for (const q of streets) if (q !== st && polyDist(p.x, p.z, q.pts) < q.w / 2 + 0.012) cuts.push(end);
    }
    cuts.sort((a, b) => a - b);
    const list = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 0.004) continue;
      const a = pointAt(st.pts, cum, cuts[i]), b = pointAt(st.pts, cum, cuts[i + 1]);
      const e = { st, s0: cuts[i], s1: cuts[i + 1], a: nodeAt(a.x, a.z), b: nodeAt(b.x, b.z), len: cuts[i + 1] - cuts[i], keep: !!st.main };
      edges.push(e); list.push(e);
    }
    byStreet.set(st.id, { cum, list });
  }
  // the plaza joins every node near it; also, nodes on another street's line (a T-junction)
  for (const st of streets) {
    const { list } = byStreet.get(st.id);
    for (const e of list) for (const n of [e.a, e.b]) {
      const [x, z] = nodes[n];
      for (const q of streets) {
        if (q === st) continue;
        if (polyDist(x, z, q.pts) > q.w / 2 + 0.012) continue;
        // split q's edge there: join n to the nearer end of q's edge it lies on
        const qc = byStreet.get(q.id);
        const s = project(q.pts, qc.cum, x, z);
        const qe = qc.list.find((f) => s >= f.s0 - 1e-6 && s <= f.s1 + 1e-6);
        if (qe) edges.push({ st: null, a: n, b: s - qe.s0 < qe.s1 - s ? qe.a : qe.b, len: Math.min(s - qe.s0, qe.s1 - s), keep: false, link: qe });
      }
    }
  }
  const N = nodes.length;
  const dist = new Float64Array(N).fill(Infinity), via = new Array(N).fill(null);
  const done = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (Math.hypot(nodes[i][0], nodes[i][1]) < R0 + 0.02) dist[i] = 0;
  const adj = Array.from({ length: N }, () => []);
  for (const e of edges) { adj[e.a].push(e); adj[e.b].push(e); }
  for (;;) {
    let cur = -1, best = Infinity;
    for (let i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; cur = i; }
    if (cur < 0) break;
    done[cur] = 1;
    for (const e of adj[cur]) {
      const o = e.a === cur ? e.b : e.a;
      if (dist[cur] + e.len < dist[o]) { dist[o] = dist[cur] + e.len; via[o] = e; }
    }
  }
  const keepPath = (n) => {
    for (let guard = 0; guard < 200 && n != null && via[n]; guard++) {
      const e = via[n];
      if (e.keep && e.st) { /* already kept: its own way in is kept too */ }
      e.keep = true;
      if (e.link) e.link.keep = true;
      n = e.a === n ? e.b : e.a;
    }
  };
  // the edges with a lot in use on them
  for (const l of lots) {
    if (!l.use || l.use === "void" || l.street == null || l.street < 0) continue;
    const st = streets[l.street], bs = byStreet.get(l.street);
    if (!st || !bs) continue;
    const fx = l.x + l.fx * (l.d / 2 + st.F * 0.5), fz = l.z + l.fz * (l.d / 2 + st.F * 0.5);
    const s = project(st.pts, bs.cum, fx, fz);
    const e = bs.list.find((f) => s >= f.s0 - 1e-6 && s <= f.s1 + 1e-6);
    if (e) e.keep = true;
  }
  for (const e of edges.filter((f) => f.keep && f.st)) { keepPath(dist[e.a] <= dist[e.b] ? e.a : e.b); }
  for (const e of edges.filter((f) => f.keep && f.st)) { keepPath(e.a); keepPath(e.b); }
  // merge each street's kept edges into polylines
  const kept = [];
  for (const st of streets) {
    const { cum, list } = byStreet.get(st.id);
    let run = null;
    for (const e of list) {
      if (e.keep) { if (run && Math.abs(run[1] - e.s0) < 1e-6) run[1] = e.s1; else { if (run) kept.push({ st, run }); run = [e.s0, e.s1]; } }
    }
    if (run) kept.push({ st, run });
    void cum;
  }
  plan.kept = kept.map(({ st, run }) => ({
    pts: subLine(st.pts, byStreet.get(st.id).cum, run[0], run[1]),
    w: st.w, F: st.F, kind: st.kind, tier: st.tier ?? roadTierOf(st), id: st.id, plaza: !!st.plaza, ringRoad: !!st.ringRoad,
  }));
  return plan.kept;
}

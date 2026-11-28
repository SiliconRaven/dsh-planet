/**
 * An island's ground (docs/M3b-world.md §1, §3.1, §4.1 地形): its coastline, its terrain type and the
 * terrain geometry in the style-D look (dev/style-lab-anime.js).
 *
 * Island-local frame: +Y is the island's outward normal, the frame's origin is on the sea surface
 * (planet radius R) under the island's centre. An island is designed flat — the walkable top at
 * y = groundY, the sea at y = 0 — and then bent onto the planet as a whole (bend.js, M3b §12): every
 * point drops by the sphere's sag under it, so the top follows the planet and the coast meets the
 * curved sea everywhere at the height it was designed for.
 *
 *   shape    coastline edge(a) (the top's edge, star-shaped around the centre: a silhouette picked by
 *            the seed — round, oval, kidney, peanut, clover, tail, ragged: SILHOUETTES — under
 *            harmonics, a bay, a headland), the profile down to the sea per angle (grass lip,
 *            stepped rock strata, beach), islets (archipelago, the level-5 lighthouse), a pond (lake),
 *            and how far the land reaches. Everything stays within 1.35 × ISLAND_R0 × size, the
 *            room the model leaves around each island (src/model/index.js SHORE).
 *   terrain  plain   low earth bank and a wide sandy beach
 *            hills   grassy mounds out on the island's rim (outside the walkable places), rounded lip
 *            cliffs  tall stepped strata, cut by sandy ramps and coves so they never read as a wall
 *            lake    a pond off the plaza with a little bridge
 *            archipelago  a smaller main island and 1–3 islets joined by small bridges
 */
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from "three";
import { MAT, TAU, clamp01, facets, lathe, periodic } from "./geo.js";
import { angleDiff, mulberry32 } from "./util.js";

export const SHORE_ROOM = 1.35; // × the island's nominal radius: as far as its land may reach
const SKIRT = 0.014;            // the beach runs on under the sea this far
const OV = 0.0022;              // the grass lip overhangs the rock by this much

/** Island-local height of the sea at distance rho from the centre, on a planet of radius R (bent frame). */
export const seaYOf = (R) => (rho) => Math.sqrt(Math.max(0, R * R - rho * rho)) - R;
/** The sea in the design frame (before the island is bent onto the planet): level at y = 0. */
export const FLAT_SEA = () => 0;

const TERRAIN = {
  //            target drop to the sea, beach height at the cliff foot (min, + by beachy), beach slope (dy/dx), ramps, top size
  // (a little lower than M3b-2's: from afar the coast is a thin shore line, not a layer of cake)
  plain:       { cliff: 0.024, beach: [0.005, 0.006], slope: 0.46, ramps: 0, kMax: 1.12 },
  hills:       { cliff: 0.038, beach: [0.003, 0.005], slope: 0.5, ramps: 1, kMax: 1.12 },
  cliffs:      { cliff: 0.062, beach: [0.002, 0.004], slope: 0.55, ramps: 2, kMax: 1.14 },
  lake:        { cliff: 0.034, beach: [0.003, 0.005], slope: 0.5, ramps: 1, kMax: 1.12 },
  archipelago: { cliff: 0.032, beach: [0.003, 0.005], slope: 0.5, ramps: 1, kMax: 0.8 },
};

function blur(src, sigma) {
  const N = src.length, out = new Float64Array(N), R = Math.ceil(sigma * 3);
  for (let i = 0; i < N; i++) {
    let s = 0, ws = 0;
    for (let j = -R; j <= R; j++) { const w = Math.exp(-(j * j) / (2 * sigma * sigma)); s += src[(i + j + N) % N] * w; ws += w; }
    out[i] = s / ws;
  }
  return out;
}

/** A sampled periodic function of the angle (linear between samples). */
function sampled(arr) {
  const N = arr.length;
  return (a) => {
    const f = ((((a / TAU) * N) % N) + N) % N;
    const i = Math.floor(f), t = f - i;
    return arr[i] * (1 - t) + arr[(i + 1) % N] * t;
  };
}

/**
 * Island silhouettes (picked by the seed, or by a blueprint's plan.shape): the outline the coast is
 * built round before its harmonics, bay and headland go on. Every one stays star-shaped round the
 * plaza (one coast point per angle) with the dock on an ordinary stretch, and keeps to the room like
 * any island. The far side of the island from the dock (where an axis town runs to its landmark) is
 * land: a lobe, a long end, the body or the tail, never a bay. How bold the outline is grows with the
 * island (`bold`, from its size), and the smallest islands keep only a hint of theirs (`tame`), so
 * their homes and work places still find room.
 *   round   a few smooth harmonics, a bay, a headland; a big one a peninsula (as every island was)
 *   oval    elongated along the dock's line (aspect 1.3 … 1.55), the dock at one end
 *   kidney  a deep wide bay on one flank, the horn beside it a headland
 *   peanut  two lobes along the dock's line and a waist at the plaza
 *   clover  three lobes: one across the island from the dock, the dock in the cove between the others
 *   tail    a round body and a long peninsula hooked to one side, away from the dock
 *   ragged  a fjord coast: strong high harmonics and a few narrow coves
 * An archipelago's silhouette is its islets: its main island stays round unless a blueprint asks.
 */
export const SILHOUETTES = Object.freeze(["round", "oval", "kidney", "peanut", "clover", "tail", "ragged"]);
/** shares (%) of the islands each silhouette goes to, in SILHOUETTES order */
const SILHOUETTE_SHARE = [16, 17, 15, 13, 12, 13, 14];
/** The silhouette an island's seed picks (the same at every size: only its boldness grows). */
export function silhouetteOf(seed) {
  const u = mulberry32((seed ^ 0x3c6ef372) >>> 0)() * 100;
  let acc = 0;
  for (let i = 0; i < SILHOUETTES.length; i++) if (u < (acc += SILHOUETTE_SHARE[i])) return SILHOUETTES[i];
  return SILHOUETTES[0];
}
/** How bold a silhouette is on an island this size: 0 (size 0.9 and under) … 1 (size 2.2 and up). */
export const silhouetteBold = (size) => clamp01(((size ?? 1) - 0.9) / 1.3);
/** How much of its silhouette an island this size shows at all: a sixth at the smallest, all from 1.6 on. */
export const silhouetteTame = (size) => clamp01(((size ?? 1) - 0.7) / 0.9);

/** How far the ray from the centre along angle a runs before it leaves an ellipse (−∞: it misses it). */
function ellipseExit(a, { x, z, ra, rb, t }) {
  const c = Math.cos(t), s = Math.sin(t), dx = Math.cos(a), dz = Math.sin(a);
  // in the ellipse's frame, scaled to the unit circle: |p + τ u| = 1
  const ux = (dx * c + dz * s) / ra, uz = (-dx * s + dz * c) / rb;
  const px = (-x * c - z * s) / ra, pz = (x * s - z * c) / rb;
  const A = ux * ux + uz * uz, B = 2 * (px * ux + pz * uz), C = px * px + pz * pz - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return -Infinity;
  const tau = (-B + Math.sqrt(disc)) / (2 * A);
  return tau > 0 ? tau : -Infinity;
}
const blob = (a, d, ra, rb, t = a) => ({ x: Math.cos(a) * d, z: Math.sin(a) * d, ra, rb, t });

/**
 * A silhouette's outline (around 1 at its farthest) and where its bay and headland go. The union of a
 * few ellipses, each seen from the centre (the farthest exit per angle): star-shaped whatever they are.
 * `arnd`: the silhouette's own random stream; b: its boldness.
 */
function silhouetteBase(id, arnd, b, dockA) {
  const far = (p, q) => (Math.abs(angleDiff(p, dockA)) >= Math.abs(angleDiff(q, dockA)) ? p : q);
  const side = arnd() < 0.5 ? 1 : -1;
  let blobs, bayA = null, headA = null, bay = 0.1, dip = null;
  if (id === "oval") {
    const asp = 1.3 + 0.24 * b + 0.06 * (arnd() - 0.5);
    const ax = dockA + (arnd() - 0.5) * 0.9;
    blobs = [blob(0, 0, 1, 1 / asp, ax)];
    headA = ax + Math.PI;
    bayA = ax + side * Math.PI * (0.4 + 0.2 * arnd());
  } else if (id === "kidney") {
    // a bean, a little elongated across its bay (so along the dock's line), the bay a Gaussian bite
    // out of one flank, a horn beside it
    const D = 0.2 + 0.24 * b, w = 0.5 + 0.12 * arnd();
    bayA = dockA + side * Math.PI * (0.42 + 0.26 * arnd());
    const asp = 1.1 + 0.12 * b;
    blobs = [blob(0, 0, 1, 1 / asp, bayA + Math.PI / 2)];
    dip = { a: bayA, D, w };
    headA = far(bayA + 1.35 * w, bayA - 1.35 * w);
    bay = 0;
  } else if (id === "peanut") {
    // two lobes out along the dock's line (the dock on a lobe, never at the waist), wider than they are
    // long, and their waist round the plaza
    const c = 0.3 + 0.1 * b, q = 1 - c, ax = dockA + (arnd() - 0.5) * 0.7;
    blobs = [blob(ax, c, q, q * 1.15), blob(ax + Math.PI, c, q, q * 1.15), blob(0, 0, 0.4, 0.4)];
    headA = ax + Math.PI;
    bayA = headA + side * (0.55 + 0.3 * arnd());
  } else if (id === "clover") {
    // one lobe across the island from the dock, two flanking the dock's cove
    const c = 0.3 + 0.14 * b, q = 1 - c, a0 = dockA + Math.PI + (arnd() - 0.5) * 0.3, spread = Math.PI * (0.58 + 0.06 * arnd());
    blobs = [blob(0, 0, 0.62 - 0.06 * b, 0.62 - 0.06 * b)];
    for (const da of [0, spread, -spread]) blobs.push(blob(a0 + da, c, q, q * 0.92));
    headA = a0 + side * spread;
    bayA = a0 + side * spread * 0.5;
  } else if (id === "tail") {
    // the body a little off the centre, away from the tail; the tail a chain of discs out to a round
    // tip, curling to one side (a hook)
    const tailA = dockA + Math.PI * (0.6 + 0.8 * arnd());
    const R0 = 0.84 - 0.04 * b, s = 0.06 + 0.04 * b, r = 0.2 - 0.03 * b;
    const bend = side * (0.08 + 0.1 * arnd()) * (0.5 + b);
    const from = R0 - s - 0.06, to = 1 - r;
    blobs = [blob(tailA + Math.PI, s, R0, R0 * 0.96, tailA)];
    for (let j = 0; j < 4; j++) {
      const f = j / 3, rr = r * (1.4 - 0.4 * f);
      blobs.push(blob(tailA + bend * f * f, from + (to - from) * f, rr, rr));
    }
    headA = tailA + bend;
    bayA = tailA - side * (0.75 + 0.3 * arnd());
  } else {
    // ragged: the outline round, the coast in its harmonics and coves (coastK)
    blobs = [blob(0, 0, 1, 1)];
    bay = 0.08;
  }
  return { blobs, bayA, headA, bay, dip };
}

/**
 * An outline an AI designed (blueprint plan.shape as an object, decision 154): drawn exactly like the
 * built-in silhouettes, the union of a few ellipses seen from the centre.
 *   blobs   1–6 × { a, d, ra, rb, t? }: a (degrees from the dock's direction, turning from +x to +z like
 *           the island map's angles), d 0–0.85 (its centre's distance from the island's centre), ra, rb
 *           0.15–1 (its radii), t (its axis, degrees; default a)
 *   bay     { a, depth 0–0.35, width 10–90 (degrees) }: a smooth bay bitten out of the coast
 *   head    degrees: where a small headland goes
 *   coast   "ragged": fjord coves and a rough coast; else smooth
 * Units: the farthest point is 1, the island scales it to its size. Anything out of range is clamped;
 * no blob at all: null (the seed's own silhouette).
 */
export const CUSTOM_SHAPE_LIMITS = Object.freeze({ blobs: 6, d: [0, 0.85], r: [0.15, 1], depth: [0, 0.35], width: [10, 90] });
export function normCustomShape(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const L = CUSTOM_SHAPE_LIMITS;
  const num = (x, [lo, hi], d) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  const deg = (x, d = 0) => (Number.isFinite(x) ? Math.round((((x % 360) + 540) % 360 - 180) * 10) / 10 : d);
  const blobs = (Array.isArray(v.blobs) ? v.blobs : []).filter((b) => b && typeof b === "object").slice(0, L.blobs).map((b) => {
    const ra = num(b.ra, L.r, 0.6);
    return { a: deg(b.a), d: num(b.d, L.d, 0), ra, rb: num(b.rb, L.r, ra), ...(Number.isFinite(b.t) ? { t: deg(b.t) } : {}) };
  });
  if (!blobs.length) return null;
  const out = { blobs };
  if (v.bay && typeof v.bay === "object") out.bay = { a: deg(v.bay.a, 180), depth: num(v.bay.depth, L.depth, 0.15), width: num(v.bay.width, L.width, 30) };
  if (Number.isFinite(v.head)) out.head = deg(v.head);
  if (v.coast === "ragged") out.coast = "ragged";
  return out;
}
/** A custom outline's base (silhouetteBase's shape), its angles turned to the dock. */
function customBase(c, dockA) {
  const at = (deg) => dockA + (deg * Math.PI) / 180;
  const blobs = c.blobs.map((b) => blob(at(b.a), b.d, b.ra, b.rb, at(b.t ?? b.a)));
  return {
    blobs, bayA: c.bay ? at(c.bay.a) : null, headA: c.head != null ? at(c.head) : null, bay: 0,
    dip: c.bay && c.bay.depth > 0 ? { a: at(c.bay.a), D: c.bay.depth, w: (c.bay.width * Math.PI) / 180 } : null,
  };
}

/**
 * The coastline factor k(a) (× the nominal radius): a few smooth harmonics, a bay and a headland,
 * big islands a second lobe (a peninsula), the dock leaving from an ordinary stretch of beach.
 * `sil` (a silhouette other than round): its outline under the harmonics, its own bay and headland.
 */
function coastK(rnd, { dockA, lobe, amp = 0.13, sil = null }) {
  const N = 720;
  const ang = (i) => (i / N) * TAU;
  const ragged = sil?.id === "ragged", b = sil?.b ?? 0, tame = sil?.t ?? 1;
  const harm = [];
  if (ragged) for (let n = 3; n <= 16; n++) harm.push([n, (0.2 + 1.3 * rnd()) * Math.pow(n, -0.7), rnd() * TAU]);
  else for (let n = 2; n <= 7; n++) harm.push([n, (0.6 + 0.8 * rnd()) * Math.pow(n, -0.9), rnd() * TAU]);
  // (a silhouette's own wobble is smaller: the outline is the point; a tamed one is between the two)
  if (sil) amp = ragged ? 0.09 + 0.05 * b : 0.13 - 0.06 * tame;
  let k = new Float64Array(N);
  let mx = 0;
  for (let i = 0; i < N; i++) { let s = 0; for (const [n, A, ph] of harm) s += A * Math.sin(n * ang(i) + ph); k[i] = s; mx = Math.max(mx, Math.abs(s)); }
  for (let i = 0; i < N; i++) k[i] = 1 + (amp * k[i]) / mx;
  let bayA = dockA + Math.PI * (0.55 + 0.9 * rnd());
  let headA = bayA + Math.PI * (0.62 + 0.2 * rnd());
  // the silhouette's outline (1 for the round one)
  const base = new Float64Array(N).fill(1);
  if (sil) {
    const S = sil.base;
    for (let i = 0; i < N; i++) {
      let e = 0;
      for (const q of S.blobs) e = Math.max(e, ellipseExit(ang(i), q));
      if (S.dip) e *= 1 - S.dip.D * Math.exp(-((angleDiff(ang(i), S.dip.a) / S.dip.w) ** 2));
      // (tamed: only part of the way from a circle to the outline)
      base[i] = 1 + tame * (e - 1);
    }
    if (S.bayA != null) bayA = S.bayA;
    if (S.headA != null) headA = S.headA;
  }
  const bayD = sil ? sil.base.bay : 0.17, headH = sil ? 0.06 : 0.1;
  for (let i = 0; i < N; i++) {
    const db = angleDiff(ang(i), bayA), dh = angleDiff(ang(i), headA);
    if (!sil) { k[i] += 0.1 * Math.exp(-((dh / 0.38) ** 2)) - 0.17 * Math.exp(-((db / 0.3) ** 2)); continue; }
    k[i] = base[i] * (k[i] + headH * Math.exp(-((dh / 0.38) ** 2)) - bayD * Math.exp(-((db / 0.3) ** 2)));
  }
  if (ragged) {
    // a few narrow coves (fjords), clear of the dock and of each other
    const coves = [];
    for (let t = 0; t < 40 && coves.length < 2 + Math.round(2 * b); t++) {
      const a = dockA + 0.8 + rnd() * (TAU - 1.6);
      if (coves.some((c) => Math.abs(angleDiff(a, c)) < 0.85)) continue;
      coves.push(a);
      const D = (0.13 + 0.1 * b + 0.05 * rnd()) * tame, w = 0.06 + 0.04 * rnd();
      for (let i = 0; i < N; i++) k[i] *= 1 - D * Math.exp(-((angleDiff(ang(i), a) / w) ** 2));
    }
  }
  if (lobe) {
    // a peninsula: the union with a circle of radius q whose centre is c out along lobe.a
    for (let i = 0; i < N; i++) {
      const d = angleDiff(ang(i), lobe.a), s = lobe.c * Math.sin(d);
      if (Math.abs(s) < lobe.q && Math.cos(d) > -0.2) k[i] = Math.max(k[i], lobe.c * Math.cos(d) + Math.sqrt(lobe.q * lobe.q - s * s));
    }
  }
  for (let i = 0; i < N; i++) {
    const w = Math.exp(-((angleDiff(ang(i), dockA) / 0.3) ** 2));
    // (the dock's stretch: the outline's own line, without the wobble)
    const o = base[i];
    k[i] = k[i] * (1 - w) + o * Math.min(1.04, Math.max(0.98, k[i] / o)) * w;
  }
  if (sil) {
    let top = 0;
    for (const v of k) top = Math.max(top, v);
    for (let i = 0; i < N; i++) {
      // (the dock's stretch a little in from the island's farthest reach — as a round island's is —
      // where the room would cut its beach and the dock short)
      const w = Math.exp(-((angleDiff(ang(i), dockA) / 0.45) ** 2));
      k[i] = Math.min(k[i], k[i] * (1 - w) + DOCK_K * top * w);
      // (never closer to the plaza than the floor, before the blur rounds it off)
      k[i] = Math.max(k[i], SIL_FLOOR * top);
    }
  }
  // (a ragged coast and a narrow tail keep their shape: less blur)
  if (ragged) { k = blur(k, 4); k = blur(k, 2); }
  else if (sil?.id === "tail") { k = blur(k, 6); k = blur(k, 3); }
  else { k = blur(k, 9); k = blur(k, 4); }
  return { k, bayA, headA };
}
/** how much of the coast's natural swing a round island keeps */
const ROUND_SWING = 0.15;
/** a silhouette's coast stays this far out (× its farthest point); the round one keeps 0.625 */
const SIL_FLOOR = 0.4;
/** a silhouette's dock at most this far out (× its farthest point) */
const DOCK_K = 0.9;

/**
 * Everything about an island's ground that the layout and the geometry share.
 * @param o { id, seed, rN (nominal radius), R (planet radius), terrain, size, level, dockA, raft,
 *            silhouette (a SILHOUETTES id, or an AI's outline: normCustomShape; anything else: the seed's) }
 */
export function islandShape(o) {
  const { rN, R } = o;
  // (designed flat: the sea is level here; the whole island bends onto the planet afterwards)
  const seaY = FLAT_SEA;
  const drop = (rho) => -seaY(rho);
  const terrain = TERRAIN[o.terrain] ? o.terrain : "plain";
  const P = TERRAIN[terrain];
  const rnd = mulberry32((o.seed ^ 0x51ed270b) >>> 0);
  const dockA = o.dockA;
  // (an archipelago's main island is round unless a blueprint asks, and then a tamer one)
  const custom = typeof o.silhouette === "object" ? normCustomShape(o.silhouette) : null;
  const asked = !!custom || SILHOUETTES.includes(o.silhouette);
  const silhouette = custom ? "custom" : asked ? o.silhouette : terrain === "archipelago" ? "round" : silhouetteOf(o.seed);
  const round = silhouette === "round";
  // (round means round, 2026-11-27: the player picked 圆 and got a lumpy blob with a peninsula. The lobe
  // is gone and the coast keeps ROUND_SWING of its natural swing; the rnd() draw stays so the rest of
  // the island's stream is unchanged.)
  rnd();
  const lobe = null;
  const bold = silhouetteBold(o.size), tame = silhouetteTame(o.size) * (terrain === "archipelago" ? 0.5 : 1);
  const sil = round ? null : custom
    ? { id: custom.coast === "ragged" ? "ragged" : "custom", b: bold, t: tame, base: customBase(custom, dockA) }
    : { id: silhouette, b: bold, t: tame, base: silhouetteBase(silhouette, mulberry32((o.seed ^ 0x2545f491) >>> 0), bold, dockA) };
  const coast = coastK(rnd, { dockA, lobe, sil });
  const { bayA, headA } = coast;
  let kRaw = coast.k;
  if (round) {
    let m = 0;
    for (const v of kRaw) m += v;
    m /= kRaw.length;
    kRaw = kRaw.map((v) => m + (v - m) * ROUND_SWING);
  }
  // per-angle variation of the profile
  const nB = periodic(rnd, 2, 6), nF = periodic(rnd), nC = periodic(rnd, 2, 7), nH = periodic(rnd, 3, 9);
  const f1 = facets(rnd, 70), f2 = facets(rnd, 62), f3 = facets(rnd, 54);
  const ph = rnd() * TAU;
  const scallop = (a) => Math.pow(Math.abs(Math.sin(a * 38 + 1.6 * Math.sin(a * 5 + ph))), 0.6);
  const lipH = (a) => (terrain === "hills" ? 0.0034 : 0.0026) + 0.0026 * scallop(a);
  // ramps and coves: where a cliff gives way to a sandy slope up to the top (never at the dock)
  const ramps = [];
  for (let i = 0; i < P.ramps; i++) {
    let a = bayA + (i ? Math.PI * (0.8 + 0.4 * rnd()) : (rnd() - 0.5) * 0.5);
    if (Math.abs(angleDiff(a, dockA)) < 0.6) a += 1.2;
    ramps.push({ a, w: 0.16 + 0.1 * rnd() });
  }
  const rampW = (a) => { let m = 0; for (const r of ramps) m = Math.max(m, Math.exp(-((angleDiff(a, r.a) / r.w) ** 4))); return m; };
  const beachy = (a) => clamp01(0.18 + 0.32 * (0.5 + 0.5 * nB(a)) + 0.85 * Math.exp(-((angleDiff(a, bayA) / 0.45) ** 2)) + 0.35 * Math.exp(-((angleDiff(a, dockA) / 0.3) ** 2)));

  // the coast is scaled until everything (islets too) fits in the room the model leaves
  const room = SHORE_ROOM * rN - 0.004;
  // (a small archipelago has no room for islets: its main island keeps an ordinary size)
  // (a silhouette is all reach and less bulk: it starts bigger, and the room cuts it back where it
  // has to; an archipelago keeps its room for the islets)
  let kMax = (terrain === "archipelago" && rN < 0.24 ? 1.05 : P.kMax) * (round || terrain === "archipelago" ? 1 : 1.07), shape = null;
  // (a beach squeezed by the room is steeper; past a point the top gives way instead)
  for (let iter = 0; iter < 5; iter++) {
    shape = build(kMax, false);
    const over = shape.prof.want - room;
    if (over <= 0.006 || kMax <= P.kMax * 0.84) break;
    kMax = Math.max(P.kMax * 0.84, kMax * (1 - Math.min(0.06, (over - 0.004) / shape.maxEdge)));
  }
  return build(kMax, true);

  function build(kTop, full) {
    let mx = 0;
    for (const v of kRaw) mx = Math.max(mx, v);
    const kArr = new Float64Array(kRaw.length);
    // (the coast's floor: a silhouette's lower, but never in on the plaza's quarter — on a small
    // island the round one's)
    const floor = round ? 0.7 / 1.12 : Math.max(SIL_FLOOR, Math.min(0.7 / 1.12, 0.15 / (rN * kTop)));
    for (let i = 0; i < kRaw.length; i++) kArr[i] = Math.max(floor * kTop, (kRaw[i] / mx) * kTop);
    const kAt = sampled(kArr);
    const edge = (a) => rN * kAt(a);
    // (a margin in from the coast is kept square to it: where the coast runs out steeply from the
    // centre — a tail's side, a cove's wall — the radial margin grows as 1 / cos of its slant, the
    // steepest within a couple of degrees)
    const NK = kArr.length, sl = new Float64Array(NK), slant = new Float64Array(NK);
    for (let i = 0; i < NK; i++) { const d = ((kArr[(i + 1) % NK] - kArr[(i + NK - 1) % NK]) * NK) / (2 * TAU * kArr[i]); sl[i] = Math.sqrt(1 + d * d); }
    for (let i = 0; i < NK; i++) { let m = 1; for (let j = -4; j <= 4; j++) m = Math.max(m, sl[(i + j + NK) % NK]); slant[i] = m; }
    const slantAt = sampled(slant);
    let maxEdge = 0;
    for (const v of kArr) maxEdge = Math.max(maxEdge, v * rN);
    // ground height: the terrain's own (the sea is level in the design frame)
    const groundY = Math.min(0.07, Math.max(0.016, P.cliff - drop(maxEdge * 0.9)));
    const prof = profile({ edge, groundY, seaY, P, lipH, rampW, beachy, nF, nC, nH, f1, f2, f3, room });
    if (!full) return { prof, maxEdge };
    // islets: archipelago (1–3), and the level-5 lighthouse islet
    const islets = [];
    const isletR = Math.min(0.055, Math.max(0.024, rN * 0.14));
    const want = terrain === "archipelago" ? 1 + (o.seed >>> 7) % 3 : 0;
    const wantLight = o.level >= 5 && !o.raft;
    const tryIslet = (a0, r, purpose, irnd = rnd) => {
      for (let t = 0; t < 24; t++) {
        const a = a0 + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 0.13;
        if (Math.abs(angleDiff(a, dockA)) < 0.7) continue;
        if (islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.9)) continue;
        const e = edge(a);
        const gap = 0.024 + 0.01 * irnd();
        const d = e + gap + r;
        if (d + r * 1.15 + 0.03 > room) continue; // (cheap test first)
        // (clear of the main island all round: a silhouette's coast may reach out beside it)
        const ix = Math.cos(a) * d, iz = Math.sin(a) * d;
        let clear = true;
        for (let j = 0; j < 16 && clear; j++) {
          const t = (j / 16) * TAU, px = ix + Math.cos(t) * r * 1.15, pz = iz + Math.sin(t) * r * 1.15;
          if (Math.hypot(px, pz) < edge(Math.atan2(pz, px)) + gap * 0.5) clear = false;
        }
        if (!clear) continue;
        const isl = makeIslet({ x: ix, z: iz, r, a, gap, purpose, seed: (o.seed + islets.length * 977) >>> 0, groundY, seaY, P, rN });
        if (isl.reachFromCentre > room) continue;
        islets.push(isl);
        return isl;
      }
      return null;
    };
    for (let i = 0; i < want; i++) tryIslet(headA + i * (TAU / Math.max(1, want)) + 0.4, isletR * (i ? 0.85 : 1), "islet");
    let lightIslet = null;
    if (wantLight) {
      const lrnd = mulberry32((o.seed ^ 0x4b1d5a93) >>> 0);
      lightIslet = islets[0] ?? tryIslet(dockA + Math.PI * 0.62, Math.min(0.045, Math.max(0.032, rN * 0.14)), "light", lrnd);
      if (lightIslet) lightIslet.light = true;
    }
    let reach = prof.reach;
    for (const q of islets) reach = Math.max(reach, q.reachFromCentre);
    // the pond (lake): off the plaza, opposite the dock street (level-invariant so growth never moves it)
    let pond = null;
    if (terrain === "lake" || o.oasis) {
      const prnd = mulberry32((o.seed ^ 0x6b2f1c3d) >>> 0);
      const a0 = dockA + Math.PI * (0.5 + (prnd() < 0.5 ? 0 : 1)) + (prnd() - 0.5) * 0.4;
      const near = 0.06 + 0.03; // clear of the full plaza and its stroll loop at every level
      const zk = 0.62 + 0.12 * prnd(), yawJ = (prnd() - 0.5) * 0.5;
      const pondAt = (a) => {
        const e = edge(a);
        // (an oasis that is not a lake island has a smaller pool)
        let rx = terrain === "lake" ? Math.min(0.12, Math.max(0.04, rN * 0.27)) : Math.min(0.075, Math.max(0.034, rN * 0.19));
        rx = Math.max(0.03, Math.min(rx, (e - 0.03 - near) / 2.1));
        const d = Math.max(near + rx * 1.1, Math.min(e - rx * 1.1 - 0.03, rN * 0.55));
        return { x: Math.cos(a) * d, z: Math.sin(a) * d, rx, rz: rx * zk, yaw: a + Math.PI / 2 + yawJ, a, waterY: groundY - 0.0085 };
      };
      // (its rim and a walk round it on the land all the way: on a silhouette's waist or by its bay,
      // the next angle round where it is)
      const fits = (p) => {
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        for (let j = 0; j < 24; j++) {
          const t = (j / 24) * TAU, lx = Math.cos(t) * (p.rx * 1.13 + 0.03), lz = Math.sin(t) * (p.rz * 1.13 + 0.03);
          const x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c;
          if (Math.hypot(x, z) > edge(Math.atan2(z, x))) return false;
        }
        return true;
      };
      pond = pondAt(a0);
      for (let j = 1; !round && !fits(pond) && j <= 16; j++) {
        const a = a0 + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.3;
        if (Math.abs(angleDiff(a, dockA)) < 0.9) continue;
        const p = pondAt(a);
        if (fits(p)) pond = p;
      }
      const wob = periodic(prnd, 2, 5);
      pond.k = (t) => 1 + 0.08 * wob(t);
    }
    const inPond = (x, z, m = 0) => {
      if (!pond) return false;
      const dx = x - pond.x, dz = z - pond.z;
      const c = Math.cos(pond.yaw), s = Math.sin(pond.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const t = Math.atan2(lz / pond.rz, lx / pond.rx);
      const kk = pond.k(t);
      return (lx / (pond.rx * kk + m)) ** 2 + (lz / (pond.rz * kk + m)) ** 2 < 1;
    };
    /** On the walkable top, `m` in from its edge (the dock is the layout's business). */
    const inside = (x, z, m = 0) => {
      const rho = Math.hypot(x, z), a = Math.atan2(z, x);
      if (rho > edge(a) - (m > 0 ? m * slantAt(a) : m)) return false;
      return !inPond(x, z, m);
    };
    return {
      terrain, rN, R, edge, kAt, maxEdge, groundY, seaY, bayA, headA, lobe, islets, lightIslet, pond, inPond, inside, reach, room,
      prof, lipH, rampW, beachy, dockA, silhouette, bold, tame,
    };
  }
}

/**
 * The profile from the top's edge down to the sea, per angle: lip, three rock strata (stepping out),
 * the foot, a beach down to the waterline, the skirt under the sea.
 */
/** f(a) remembered per angle (the lathes ask for the same angles over and over) */
function memo(f) {
  const m = new Map();
  return (a) => { let v = m.get(a); if (v === undefined) { v = f(a); m.set(a, v); } return v; };
}

function profile({ edge, groundY, seaY, P, lipH: lipH0, rampW: rampW0, beachy: beachy0, nF, nC, nH, f1, f2, f3, centre = [0, 0], room = null }) {
  const lipH = memo(lipH0), rampW = memo(rampW0), beachy = memo(beachy0);
  const at = (a, rho) => [centre[0] + Math.cos(a) * rho, centre[1] + Math.sin(a) * rho];
  const seaAt = (a, rho) => { const [x, z] = at(a, rho); return seaY(Math.hypot(x, z)); };
  const yTop = memo((a) => groundY - lipH(a) - 0.0008);
  // the beach at the cliff's foot stands this high over the sea (higher in coves and on the ramps,
  // where a sand slope runs half way up); the rock face takes the rest of the drop
  const dropAt = memo((a) => Math.max(0.006, yTop(a) - seaAt(a, edge(a))));
  const beachH = memo((a) => Math.min(dropAt(a) - 0.003, P.beach[0] + P.beach[1] * beachy(a) * (0.7 + 0.3 * (0.5 + 0.5 * nC(a))) + 0.45 * dropAt(a) * rampW(a)));
  const cliffH = memo((a) => Math.max(0.003, dropAt(a) - beachH(a)));
  const frac = (a) => cliffH(a) / dropAt(a);
  // the strata step out by about a tenth of their height (lab: ≈ 0.009 on a 0.065 cliff)
  const sc = memo((a) => Math.min(1.7, Math.max(0.35, cliffH(a) / 0.05)));
  const footOff = (a) => (0.0088 + 0.0016 * nF(a)) * sc(a);
  const footR = memo((a) => edge(a) + footOff(a));
  const yFoot = memo((a) => Math.max(seaAt(a, footR(a)) + 0.0022, yTop(a) - cliffH(a)) + 0.0008 * nH(a) * (1 - rampW(a)));
  const slope = (a) => P.slope * (1 + 0.6 * rampW(a)) * (0.85 + 0.3 * (1 - beachy(a)));
  const waterR = memo((a) => {
    // the beach runs down at `slope` until it meets the (curving) sea, never past the room left
    const f = footR(a), y0 = yFoot(a);
    let w = f + Math.max(0.003, (y0 - seaAt(a, f)) / slope(a));
    for (let i = 0; i < 2; i++) w = f + Math.max(0.003, (y0 - seaAt(a, w)) / slope(a));
    const [cx, cz] = at(a, 0);
    const maxW = room ? room - Math.hypot(cx, cz) - SKIRT - 0.002 : Infinity;
    return Math.min(w + 0.002, Math.max(f + 0.004, maxW));
  });
  const wantR = (a) => {
    const f = footR(a), y0 = yFoot(a);
    let w = f + Math.max(0.003, (y0 - seaAt(a, f)) / slope(a));
    for (let i = 0; i < 2; i++) w = f + Math.max(0.003, (y0 - seaAt(a, w)) / slope(a));
    return w + 0.002;
  };
  const o1 = memo((a) => (-0.0006 + 0.0011 * f1(a)) * sc(a));
  const w1 = (a) => 0.0018 * sc(a), w2 = (a) => 0.0022 * sc(a);
  const o2 = memo((a) => o1(a) + w1(a) + (0.0005 + 0.0011 * f2(a)) * sc(a));
  const o3 = memo((a) => Math.max(footOff(a), o2(a) + w2(a) + 0.0012 * sc(a)));
  const t1 = (a) => 0.3 + 0.07 * nF(a + 1.3), t2 = (a) => 0.63 + 0.07 * nC(a + 0.7);
  let reach = 0, want = 0;
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * TAU;
    const [x, z] = at(a, waterR(a) + SKIRT);
    reach = Math.max(reach, Math.hypot(x, z));
    const [x2, z2] = at(a, wantR(a) + SKIRT);
    want = Math.max(want, Math.hypot(x2, z2));
  }
  return { want, yTop, cliffH, footR, yFoot, waterR, o1, o2, o3, w1, w2, t1, t2, f1, f2, f3, sc, frac, reach, at, seaAt };
}

function makeIslet({ x, z, r, a, gap, purpose, seed, groundY, seaY, P, rN }) {
  const rnd = mulberry32((seed ^ 0x2c1b3c6d) >>> 0);
  const harm = periodic(rnd, 2, 5);
  const edge = (t) => r * (1 + 0.12 * harm(t));
  const ph = rnd() * TAU;
  const lipH = (t) => 0.0024 + 0.002 * Math.abs(Math.sin(t * 17 + ph));
  const nB = periodic(rnd, 2, 4), nF = periodic(rnd), nC = periodic(rnd, 2, 5), nH = periodic(rnd, 3, 6);
  const f1 = facets(rnd, 24), f2 = facets(rnd, 20), f3 = facets(rnd, 18);
  const Pi = { ...P, slope: Math.max(0.5, P.slope) };
  const prof = profile({ edge, groundY, seaY, P: Pi, lipH, rampW: () => 0, beachy: (t) => clamp01(0.3 + 0.3 * nB(t)), nF, nC, nH, f1, f2, f3, centre: [x, z] });
  return { x, z, r, a, gap, purpose, edge, lipH, prof, reachFromCentre: prof.reach, seed, inside: (px, pz, m = 0) => Math.hypot(px - x, pz - z) < edge(Math.atan2(pz - z, px - x)) - m };
}

// ---------------------------------------------------------------- geometry

const shadeC = (v) => (a, out) => out.setRGB(v, v, v);

/**
 * Longest-edge bisection (Rivara's LEPP) until no edge is longer than maxLen. Only an edge that is the
 * longest of every triangle on it is ever split (both triangles together, at its middle), so the mesh
 * stays watertight and the triangles do not degenerate. faces: [a, b, c] index triples into pts [x, z],
 * both changed in place.
 */
function refine(pts, faces, maxLen) {
  const key = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
  const edges = new Map(); // edge → the faces on it (one or two)
  const len2 = (a, b) => { const dx = pts[a][0] - pts[b][0], dz = pts[a][1] - pts[b][1]; return dx * dx + dz * dz; };
  const link = (f) => { const t = faces[f]; for (let k = 0; k < 3; k++) { const e = key(t[k], t[(k + 1) % 3]); const l = edges.get(e); if (l) l.push(f); else edges.set(e, [f]); } };
  const unlink = (f) => { const t = faces[f]; for (let k = 0; k < 3; k++) { const e = key(t[k], t[(k + 1) % 3]); const l = edges.get(e); if (l) { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); if (!l.length) edges.delete(e); } } };
  /** the face's longest edge as [a, b, length²] (ties broken by the edge key, so neighbours agree) */
  const longest = (f) => {
    const t = faces[f]; let ba = -1, bb = -1, bl = -1, bk = -1;
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3], l = len2(a, b), kk = key(a, b);
      if (l > bl || (l === bl && kk > bk)) { ba = a; bb = b; bl = l; bk = kk; }
    }
    return [ba, bb, bl, bk];
  };
  const bisect = (a, b) => {
    const m = pts.length;
    pts.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2]);
    for (const g of [...(edges.get(key(a, b)) ?? [])]) {
      const q = faces[g];
      const k = q.findIndex((v, i) => key(v, q[(i + 1) % 3]) === key(a, b));
      const t0 = q[k], t1 = q[(k + 1) % 3], t2 = q[(k + 2) % 3]; // the split edge first, winding unchanged
      unlink(g); faces[g] = [t0, m, t2]; link(g);
      const h = faces.length; faces.push([m, t1, t2]); link(h);
    }
  };
  faces.forEach((_, f) => link(f));
  const max2 = maxLen * maxLen;
  let guard = 0;
  for (let f = 0; f < faces.length && guard < 200000; f++) {
    while (guard++ < 200000) {
      const [, , l0] = longest(f);
      if (l0 <= max2) break;
      // walk the longest-edge propagation path to a terminal edge, and bisect it
      let cur = f;
      for (let hop = 0; hop < 64; hop++) {
        const [a, b, , k] = longest(cur);
        const nb = (edges.get(k) ?? []).find((g) => g !== cur);
        if (nb === undefined || longest(nb)[3] === k || hop === 63) { bisect(a, b); break; }
        cur = nb;
      }
    }
  }
}

/**
 * A flat polygon (holes allowed) at height y, normals up: the walkable top. uv(x, z) → aUv.
 * `step`: no edge longer than this, so the top has vertices all over and bends with the planet
 * (bend.js). Without it the top was a few long triangles from coast to coast: bent at their corners
 * only, their middles stayed straight chords and sank under the sea in the island's middle (the sea
 * showed through the grass in wedges and discs).
 */
export function flatPolygon(contour, holes, y, mat, uv, step = 0) {
  const c2 = contour.map(([x, z]) => new Vector2(x, z));
  const h2 = holes.map((h) => h.map(([x, z]) => new Vector2(x, z)));
  const faces = ShapeUtils.triangulateShape(c2, h2);
  const all = [...contour, ...holes.flat()];
  if (step > 0) refine(all, faces, step);
  const n = all.length;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3).fill(1), u = new Float32Array(n * 2);
  all.forEach(([x, z], i) => {
    pos.set([x, y, z], i * 3); nrm.set([0, 1, 0], i * 3);
    if (uv) { const [a, b] = uv(x, z); u[i * 2] = a; u[i * 2 + 1] = b; }
  });
  const idx = [];
  // ShapeUtils winds the triangles for a counter-clockwise shape in x/y; our x/z plane faces +Y the other way
  for (const [A, B, C] of faces) idx.push(A, C, B);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nrm, 3));
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(n).fill(mat), 1));
  g.setAttribute("aUv", new BufferAttribute(u, 2));
  g.setIndex(idx);
  // make sure the top faces up whatever the winding came out as
  const p = g.attributes.position.array;
  if (idx.length >= 3) {
    const [i0, i1, i2] = idx;
    const ux = p[i1 * 3] - p[i0 * 3], uz = p[i1 * 3 + 2] - p[i0 * 3 + 2], vx = p[i2 * 3] - p[i0 * 3], vz = p[i2 * 3 + 2] - p[i0 * 3 + 2];
    if (uz * vx - ux * vz < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } }
  }
  return g;
}

/**
 * The rings from the top's edge to under the sea for one landmass (the main island or an islet).
 * `detail`: full (lip, three strata with ledges, beach) or low (overview LOD). Returns geometry parts.
 */
export function coastRings({ edge, prof, lipH, groundY, NA, low, biomeK, rampW = () => 0, centre = [0, 0], seaY }) {
  const { yTop, footR, yFoot, waterR, o1, o2, o3, w1, w2, t1, t2, f1, f2, f3, sc, at } = prof;
  const P = (a, rho, y) => { const [x, z] = at(a, rho); return [x, y, z]; };
  const yAt = (a, t) => yTop(a) + (yFoot(a) - yTop(a)) * t;
  const DT = 0.018;
  const out = [];
  const M = (m) => m + biomeK;
  const rampUv = (a) => [rampW(a), 0];
  const lip = lathe([
    { p: (a) => P(a, edge(a) + OV, groundY) },
    ...(low ? [] : [{ p: (a) => P(a, edge(a) + OV + 0.0009, groundY - 0.0011) }]),
    { p: (a) => P(a, edge(a) + OV + 0.0005, groundY - lipH(a)), c: shadeC(0.82) },
    { p: (a) => P(a, edge(a) - 0.0016, groundY - lipH(a) - 0.0008), c: shadeC(0.45) },
  ], NA, M(MAT.lip));
  out.push(lip);
  if (low) {
    out.push(lathe([
      { p: (a) => P(a, edge(a) - 0.0016, yTop(a)), uv: rampUv },
      { p: (a) => P(a, footR(a), yFoot(a)), c: shadeC(0.85), uv: rampUv },
    ], NA, M(MAT.rock)));
  } else {
    const face = (offTop, tTop, offBot, tBot, seedK) => lathe([
      { p: (a) => P(a, edge(a) + offTop(a), yAt(a, tTop(a))), uv: rampUv },
      { p: (a) => P(a, edge(a) + (offTop(a) + offBot(a)) / 2 + 0.0005 * seedK(a) * sc(a), yAt(a, (tTop(a) + tBot(a)) / 2)), uv: rampUv },
      { p: (a) => P(a, edge(a) + offBot(a), yAt(a, tBot(a))), c: shadeC(0.8), uv: rampUv },
    ], NA, M(MAT.rock));
    const K0 = () => 0, K1 = () => 1;
    const ledge = (off, w, t) => lathe([
      { p: (a) => P(a, edge(a) + off(a), yAt(a, t(a))), c: shadeC(0.95), uv: rampUv },
      { p: (a) => P(a, edge(a) + off(a) + w(a), yAt(a, t(a) + DT)), uv: rampUv },
    ], NA, M(MAT.rock));
    out.push(face((a) => (-0.0016 + 0.0006 * f1(a)) * sc(a), K0, o1, t1, f2));
    out.push(ledge(o1, w1, t1));
    out.push(face((a) => o1(a) + w1(a), (a) => t1(a) + DT, o2, t2, f3));
    out.push(ledge(o2, w2, t2));
    out.push(face((a) => o2(a) + w2(a), (a) => t2(a) + DT, o3, K1, f1));
  }
  // the beach: aUv.x = height above the sea (wet / dry sand)
  const sandUv = (a, p) => [p[1] - seaY(Math.hypot(p[0], p[2])), 0];
  const footAt = (a) => (low ? footR(a) : edge(a) + o3(a));
  out.push(lathe([
    { p: (a) => P(a, footAt(a), yFoot(a)), uv: sandUv },
    ...(low ? [] : [{ p: (a) => { const fr = footAt(a), wr = waterR(a); const rr = fr + (wr - fr) * 0.45; const [x, z] = at(a, rr); return [x, yFoot(a) + (seaY(Math.hypot(at(a, wr)[0], at(a, wr)[1])) - yFoot(a)) * 0.5, z]; }, uv: sandUv }]),
    { p: (a) => { const wr = waterR(a); const [x, z] = at(a, wr); return [x, seaY(Math.hypot(x, z)), z]; }, uv: sandUv },
    { p: (a) => { const wr = waterR(a) + SKIRT; const [x, z] = at(a, wr); return [x, seaY(Math.hypot(x, z)) - 0.008, z]; }, uv: sandUv },
  ], NA, M(MAT.sand)));
  return out;
}

/** The contour of a landmass's top (at the lip's outer edge), n points. */
export function topContour(edge, n, centre = [0, 0]) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU;
    const rho = edge(a) + OV;
    pts.push([centre[0] + Math.cos(a) * rho, centre[1] + Math.sin(a) * rho]);
  }
  return pts;
}

/** The pond's rim (ellipse with a wobble) as n points, `grow` outward. */
export function pondContour(pond, n, grow = 0) {
  const pts = [];
  const c = Math.cos(pond.yaw), s = Math.sin(pond.yaw);
  for (let j = 0; j < n; j++) {
    const t = -(j / n) * TAU; // clockwise: a hole
    const kk = pond.k(t);
    const lx = Math.cos(t) * (pond.rx * kk + grow), lz = Math.sin(t) * (pond.rz * kk + grow);
    pts.push([pond.x + lx * c + lz * s, pond.z - lx * s + lz * c]);
  }
  return pts;
}

export { OV, SKIRT };

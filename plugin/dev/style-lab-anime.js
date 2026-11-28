/**
 * Style lab D · 二次元三渲二 (and E): island geometry.
 *
 * Same layout and coastline as B/C (layoutIsland, makeCoast with the same objects), new build:
 *   terrain   flat grass top at GROUND_Y out to the coast edge (the character layer has one ground height
 *             per island), a grass lip that overhangs the edge, a stepped rock cliff (three strata with
 *             ledges, vertical facets), a narrow beach at the foot that meets the sea at waterR (the
 *             ocean's foam line follows it). Hard edges between those groups, smooth within.
 *   house     B's house: roof tiles, walls, base stones painted in the shader (aUv), flower boxes,
 *             crease lines (EdgesGeometry, drawn as lines just in front of the faces)
 *   trees     broadleaf: alpha-tested leaf cards around a small core, every normal pointing out from the
 *             crown centre so the cel terminator runs smoothly over the whole crown; pine: drooping
 *             zig-zag tiers with their own outlines
 *   dressing  grass tufts, flowers, pebbles, bushes; none on the plaza, paths, yard or near any spot people
 *             use (spots, doors, the stroll loop, the two maids)
 * Every toon vertex has aMat (which procedural paint the shader applies, MAT) and aUv (paint coordinates).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, EdgesGeometry, IcosahedronGeometry, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GROUND_Y, seaY } from "../src/scene/islands.js";
import { angleDiff, mulberry32 } from "../src/scene/util.js";
import { hullFrom, makeCoast, prep, smoothNormals, T } from "./style-lab-world.js";

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Paint ids, read by the shader (style-lab-anime-fx.js). */
export const MAT = { plain: 0, grass: 1, lip: 2, rock: 3, sand: 4, leaf: 5, roof: 6, wood: 7, bark: 8, wall: 9, stone: 10, card: 11, tuft: 12, boulder: 13 };

export const ANIME = {
  ink: 0x15132a,
  crowns: [[0x4f9f52, 0x9fd469], [0x46964f, 0x93cf64], [0x57a652, 0xa9d96e], [0x4a9a55, 0x99d06c]],
  pine: [0x2c7d66, 0x5daf85], trunk: 0x8f6a58,
  wall: 0xfffaf1, base: 0xcdc6dd, roof: 0x4766d0, ridge: 0xf2c45c, chimney: 0xdcd3e6, door: 0x8a5c44, gold: 0xf2c45c,
  frame: 0x2e3466, sill: 0xffffff, box: 0x9b6a4c,
  plank: [0xd9ae7a, 0xcb9f6c], post: 0x7d5c4a, crate: [0xd6a266, 0xbb8853],
  pebble: 0xd8d2e4, boulder: 0xe3d2bd,
  flowers: [0xffffff, 0xffe27a, 0xff9cc0, 0xa9d8ff, 0xffffff, 0xffb37a],
  tuft: [0x3f8f4e, 0x9fd46a],
  glassDay: 0xa8dcf7, lampDay: 0xf6dc94,
};

const HOUSE_W = 0.034, HOUSE_D = 0.03, HOUSE_H = 0.024;

// ---------------------------------------------------------------- helpers

/** aMat (constant) and aUv (from the part's coordinates now, or zero) */
function tag(g, mat, uv) {
  const p = g.attributes.position, n = p.count;
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(n).fill(mat), 1));
  const a = new Float32Array(n * 2);
  if (uv) for (let i = 0; i < n; i++) { const [u, v] = uv(p.getX(i), p.getY(i), p.getZ(i)); a[i * 2] = u; a[i * 2 + 1] = v; }
  g.setAttribute("aUv", new BufferAttribute(a, 2));
  return g;
}

function colorize(g, col) {
  const p = g.attributes.position, n = p.count, arr = new Float32Array(n * 3), c = new Color();
  for (let i = 0; i < n; i++) {
    if (typeof col === "function") col(p.getX(i), p.getY(i), p.getZ(i), c); else c.set(col);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return g;
}

/** Periodic smooth noise in angle, about −1..1. */
function periodic(rnd, n0 = 2, n1 = 9) {
  const h = [];
  let s = 0;
  for (let n = n0; n <= n1; n++) { const A = (0.5 + rnd()) / n; h.push([n, A, rnd() * TAU]); s += A; }
  return (a) => { let v = 0; for (const [n, A, ph] of h) v += A * Math.sin(n * a + ph); return v / s * 1.6; };
}
/** Piecewise-linear random knots around the circle: vertical rock facets. */
function facets(rnd, K) {
  const v = Array.from({ length: K }, () => rnd() * 2 - 1);
  return (a) => { const f = ((((a / TAU) * K) % K) + K) % K; const i = Math.floor(f), t = f - i; return v[i] * (1 - t) + v[(i + 1) % K] * t; };
}

/**
 * Rings swept around the island axis, triangulated strip by strip. ring.p(a) → [rho, y], ring.c(a, out).
 * Normals smooth within this group only (hard edges to the next group).
 */
function lathe(rings, NA, mat, uv) {
  const c = new Color();
  const V = rings.map((ring) => {
    const row = [];
    for (let j = 0; j <= NA; j++) {
      const a = ((j % NA) / NA) * TAU;
      const [rho, y] = ring.p(a);
      if (ring.c) ring.c(a, c); else c.setRGB(1, 1, 1);
      row.push([Math.cos(a) * rho, y, Math.sin(a) * rho, c.r, c.g, c.b]);
    }
    return row;
  });
  const pos = [], col = [];
  const same = (A, B) => A[0] === B[0] && A[1] === B[1] && A[2] === B[2];
  const tri = (...vs) => { for (const v of vs) { pos.push(v[0], v[1], v[2]); col.push(v[3], v[4], v[5]); } };
  for (let i = 0; i + 1 < V.length; i++) {
    for (let j = 0; j < NA; j++) {
      const A = V[i][j], D = V[i][j + 1], B = V[i + 1][j], C = V[i + 1][j + 1];
      if (!same(A, D)) tri(A, D, C);
      if (!same(B, C)) tri(A, C, B);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  smoothNormals(g);
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  return tag(g, mat, uv);
}

/** Lumpy sphere: an icosphere with a few round lobes. */
function lumpy(rnd, rad, detail = 2, lobes = 9, amp = 0.16) {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.attributes.position, v = new Vector3();
  const L = Array.from({ length: lobes }, () => new Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize());
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    let m = 0;
    for (const l of L) m = Math.max(m, Math.pow(Math.max(0, v.dot(l)), 5));
    v.multiplyScalar(rad * (1 - amp * 0.4 + amp * m));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const out = g.index ? g.toNonIndexed() : g;
  smoothNormals(out);
  return out;
}

/** Normals pulled toward the direction from `c` (crown centre): one smooth terminator over a clump. */
function spherize(g, c, k = 0.75) {
  const p = g.attributes.position, n = g.attributes.normal, v = new Vector3(), w = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - c[0], p.getY(i) - c[1], p.getZ(i) - c[2]).normalize();
    w.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, k).normalize();
    n.setXYZ(i, w.x, w.y, w.z);
  }
  return g;
}

// ---------------------------------------------------------------- the island

/**
 * @returns {{ parts: { terrain, toon, hull, cards, glass, lines }, coast: { waterR }, glowPts, paths,
 *   plaza, yard, rocks: number[][] (x, z, rad in the sea), stats }}
 */
export function buildAnimeIsland(L, isl, extraObjects = []) {
  const r = L.r;
  const rnd = mulberry32((isl.seed ^ 0x51ed270b) >>> 0);
  const parts = { terrain: [], toon: [], hull: [], cards: [], glass: [], lines: [] };
  const C = (hex) => new Color(hex);
  const inkOf = (hex) => C(ANIME.ink).lerp(C(hex).multiplyScalar(0.42), 0.36);
  /** finished part (already transformed): toon list + optional hull */
  const push = (g, { hull = true, ink = 0x777777, w = 1 } = {}) => {
    parts.toon.push(g);
    if (hull) parts.hull.push(hullFrom(hull === true ? g : hull, inkOf(ink), w));
    return g;
  };
  /** prep + colour + tag, in the geometry's current frame (transform afterwards with T) */
  const mk = (geo, col, mat = MAT.plain, uv = null) => tag(colorize(prep(geo), col), mat, uv);

  // ---- the same objects as B, so the coastline is the same
  const h0 = L.houses[0];
  const yard = { x: Math.cos(L.workA) * r * 0.58, z: Math.sin(L.workA) * r * 0.58, rad: r * 0.24 };
  const crateAt = { x: Math.cos(L.workA) * (L.grassR - 0.012), z: Math.sin(L.workA) * (L.grassR - 0.012) };
  const objects = [
    ...L.trees.map((t) => ({ x: t.x, z: t.z, rad: 0.017 * t.s + 0.004 })),
    ...L.houses.map((h) => ({ x: h.x, z: h.z, rad: 0.029 })),
    { x: 0, z: 0, rad: 0.034 }, { ...yard, rad: yard.rad + 0.006 }, { ...crateAt, rad: 0.02 },
    ...extraObjects,
  ];
  const coast = makeCoast(L, isl.seed, objects);
  const edge = (a) => coast.beachR(a);

  // ---- terrain
  const NA = 304;
  const ph = rnd() * TAU;
  const scallop = (a) => Math.pow(Math.abs(Math.sin(a * 38 + 1.6 * Math.sin(a * 5 + ph))), 0.6);
  const lipH = (a) => 0.0026 + 0.0026 * scallop(a);
  const OV = 0.0022;
  const nT1 = periodic(rnd), nT2 = periodic(rnd), nW1 = periodic(rnd), nW2 = periodic(rnd), nB = periodic(rnd, 2, 6), nF = periodic(rnd);
  const f1 = facets(rnd, 70), f2 = facets(rnd, 62), f3 = facets(rnd, 54);
  const beachy = (a) => clamp01(0.18 + 0.32 * (0.5 + 0.5 * nB(a)) + 0.85 * Math.exp(-((angleDiff(a, coast.bayA) / 0.45) ** 2)) + 0.35 * Math.exp(-((angleDiff(a, L.dockA) / 0.3) ** 2)));
  const footOff = (a) => 0.0088 + 0.0016 * nF(a);
  const footR = (a) => edge(a) + footOff(a);
  const yFoot = (a) => seaY(footR(a)) + 0.0028 + 0.0034 * beachy(a);
  const waterR = (a) => footR(a) + 0.0035 + 0.019 * beachy(a);
  const yTop = (a) => GROUND_Y - lipH(a) - 0.0008;
  const yAt = (a, t) => yTop(a) + (yFoot(a) - yTop(a)) * t;
  const t1 = (a) => 0.3 + 0.07 * nT1(a), t2 = (a) => 0.63 + 0.07 * nT2(a);
  const DT = 0.018;
  const w1 = (a) => 0.0013 + 0.0013 * (0.5 + 0.5 * nW1(a)), w2 = (a) => 0.0016 + 0.0016 * (0.5 + 0.5 * nW2(a));
  const o1 = (a) => -0.0006 + 0.0011 * f1(a);
  const o2 = (a) => o1(a) + w1(a) + 0.0005 + 0.0011 * f2(a);
  const o3 = (a) => Math.max(footOff(a), o2(a) + w2(a) + 0.0012);
  const at = (off, t) => (a) => [edge(a) + off(a), yAt(a, t(a))];
  const K = (k) => () => k;
  const shade = (v) => (a, out) => out.setRGB(v, v, v);
  {
    const top = lathe([0, 0.22, 0.42, 0.6, 0.75, 0.86, 0.94, 1].map((f) => ({ p: (a) => [f * edge(a), GROUND_Y] }))
      .concat([{ p: (a) => [edge(a) + OV, GROUND_Y] }]), NA, MAT.grass);
    const nn = top.attributes.normal;
    for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
    const lip = lathe([
      { p: (a) => [edge(a) + OV, GROUND_Y] },
      { p: (a) => [edge(a) + OV + 0.0009, GROUND_Y - 0.0011] },
      { p: (a) => [edge(a) + OV + 0.0005, GROUND_Y - lipH(a)], c: shade(0.82) },
      { p: (a) => [edge(a) - 0.0016, GROUND_Y - lipH(a) - 0.0008], c: shade(0.45) },
    ], NA, MAT.lip);
    const face = (offTop, tTop, offBot, tBot, seedK) => lathe([
      { p: (a) => [edge(a) + offTop(a), yAt(a, tTop(a))], c: shade(1) },
      { p: (a) => [edge(a) + (offTop(a) + offBot(a)) / 2 + 0.0005 * seedK(a), yAt(a, (tTop(a) + tBot(a)) / 2)], c: shade(1) },
      { p: (a) => [edge(a) + offBot(a), yAt(a, tBot(a))], c: shade(0.8) },
    ], NA, MAT.rock);
    const F1 = face((a) => -0.0016 + 0.0006 * f1(a), K(0), o1, t1, f2);
    const L1 = lathe([{ p: at(o1, t1), c: shade(0.95) }, { p: at((a) => o1(a) + w1(a), (a) => t1(a) + DT) }], NA, MAT.rock);
    const F2 = face((a) => o1(a) + w1(a), (a) => t1(a) + DT, o2, t2, f3);
    const L2 = lathe([{ p: at(o2, t2), c: shade(0.95) }, { p: at((a) => o2(a) + w2(a), (a) => t2(a) + DT) }], NA, MAT.rock);
    const F3 = face((a) => o2(a) + w2(a), (a) => t2(a) + DT, o3, K(1), f1);
    const beach = lathe([
      { p: (a) => [edge(a) + o3(a), yFoot(a)] },
      { p: (a) => { const fr = edge(a) + o3(a), wr = waterR(a); const rr = fr + (wr - fr) * 0.45; return [rr, yFoot(a) + (seaY(wr) - yFoot(a)) * 0.5]; } },
      { p: (a) => [waterR(a), seaY(waterR(a))] },
      { p: (a) => [waterR(a) + 0.014, seaY(waterR(a) + 0.014) - 0.008] },
    ], NA, MAT.sand);
    parts.terrain.push(top, lip, F1, L1, F2, L2, F3, beach);
    const all = mergeGeometries([top, lip, F1, L1, F2, L2, F3, beach].map((g) => { const h = new BufferGeometry(); h.setAttribute("position", g.attributes.position.clone()); return h; }), false);
    parts.hull.push(hullFrom(all, inkOf(0x8a7a6a), 1));
  }

  // ---- paths (the shader paints them on the grass): plaza → door, plaza → dock, plaza → yard
  const paths = [];
  const bent = (ax, az, bx, bz, bend) => {
    const mx = (ax + bx) / 2 - (bz - az) * bend, mz = (az + bz) / 2 + (bx - ax) * bend;
    paths.push([ax, az, mx, mz], [mx, mz, bx, bz]);
  };
  const dockIn = [Math.cos(L.dockA) * (edge(L.dockA) + 0.004), Math.sin(L.dockA) * (edge(L.dockA) + 0.004)];
  {
    const tx = -Math.cos(h0.a), tz = -Math.sin(h0.a);
    const doorX = h0.x + tx * (HOUSE_D / 2 + 0.002), doorZ = h0.z + tz * (HOUSE_D / 2 + 0.002);
    bent(Math.cos(h0.a) * 0.028, Math.sin(h0.a) * 0.028, doorX, doorZ, 0.08);
    bent(Math.cos(L.dockA) * 0.028, Math.sin(L.dockA) * 0.028, dockIn[0], dockIn[1], -0.12);
    bent(Math.cos(L.workA) * 0.028, Math.sin(L.workA) * 0.028, yard.x - Math.cos(L.workA) * yard.rad * 0.8, yard.z - Math.sin(L.workA) * yard.rad * 0.8, 0.1);
  }
  const PATH_W = 0.0052;
  const segD = (x, z, [ax, az, bx, bz]) => {
    const dx = bx - ax, dz = bz - az;
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    return Math.hypot(x - ax - dx * t, z - az - dz * t);
  };
  const pathDist = (x, z) => Math.min(...paths.map((s) => segD(x, z, s)));
  const yardPh = rnd() * TAU;

  // ---- crates at the back of the yard
  const wood = (x, y, z) => [x + z, y];
  push(T(mk(new BoxGeometry(0.014, 0.012, 0.014), ANIME.crate[0], MAT.wood, wood), { x: crateAt.x, y: GROUND_Y + 0.006, z: crateAt.z, yaw: L.workA }), { ink: ANIME.crate[0] });
  push(T(mk(new BoxGeometry(0.011, 0.01, 0.011), ANIME.crate[1], MAT.wood, wood), { x: crateAt.x + Math.cos(L.workA + 1.6) * 0.014, y: GROUND_Y + 0.005, z: crateAt.z + Math.sin(L.workA + 1.6) * 0.014, yaw: L.workA + 0.4 }), { ink: ANIME.crate[1] });

  // ---- houses
  const glowPts = [];
  for (const h of L.houses) {
    const W = HOUSE_W, D = HOUSE_D, H = HOUSE_H;
    const local = [];   // [geometry (house space, +Z = front), hull opt]
    const edgesOf = []; // geometries whose hard edges get crease lines
    const glass = [];
    const P = (g, opt) => { local.push([g, opt]); return g; };
    const wall = P(T(mk(new BoxGeometry(W, H, D), ANIME.wall, MAT.wall, (x, y, z) => [x + z, y]), { y: H / 2 }), { ink: 0xb9b2cf });
    edgesOf.push(wall);
    edgesOf.push(P(T(mk(new BoxGeometry(W + 0.0016, 0.0032, D + 0.0016), ANIME.base, MAT.stone, (x, y, z) => [x + z, y]), { y: 0.0016 }), { ink: ANIME.base }));
    const RH = 0.0185, OVR = 0.0038, TH = 0.0024;
    {
      const gb = new BufferGeometry();
      const x0 = -W / 2, x1 = W / 2, zf = D / 2, zb = -D / 2, y0 = H, y1 = H + RH;
      const v = [[x0, y0, zf], [x0, y1, 0], [x0, y0, zb], [x1, y0, zb], [x1, y1, 0], [x1, y0, zf]];
      const arr = [];
      for (const t of [[0, 1, 2], [3, 4, 5], [0, 5, 4], [0, 4, 1], [2, 1, 4], [2, 4, 3]]) for (const i of t) arr.push(...v[i]);
      gb.setAttribute("position", new BufferAttribute(new Float32Array(arr), 3));
      gb.computeVertexNormals();
      P(mk(gb, ANIME.wall, MAT.wall, (x, y, z) => [x + z, y]), { hull: false });
    }
    {
      const th = Math.atan2(RH, D / 2);
      const ez = D / 2 + OVR, ey = H - OVR * Math.tan(th);
      const len = Math.hypot(ez, H + RH - ey) + 0.0012;
      for (const side of [1, -1]) {
        // tile rows run along x; v grows down the slope toward the eave
        const slab = mk(new BoxGeometry(W + 0.0072, TH, len), ANIME.roof, MAT.roof, (x, y, z) => [x, z + len / 2 + (y > 0 ? 0 : 0.0006)]);
        if (side < 0) slab.rotateY(Math.PI);
        const cz = (side * ez) / 2, cy = (ey + H + RH) / 2;
        T(slab, { rx: side * th, y: cy + (Math.cos(th) * TH) / 2, z: cz + (side * Math.sin(th) * TH) / 2 });
        edgesOf.push(P(slab, { ink: ANIME.roof }));
      }
      edgesOf.push(P(T(mk(new BoxGeometry(W + 0.008, 0.0022, 0.0034), ANIME.ridge), { y: H + RH + TH * 0.9 }), { ink: ANIME.ridge, w: 0.8 }));
    }
    {
      const cx = -W * 0.26, cz = -D * 0.2;
      const yRoof = H + RH * (1 - Math.abs(cz) / (D / 2));
      edgesOf.push(P(T(mk(new BoxGeometry(0.0056, 0.015, 0.0056), ANIME.chimney, MAT.stone, (x, y, z) => [x + z, y]), { x: cx, y: yRoof + 0.003, z: cz }), { ink: ANIME.chimney }));
      edgesOf.push(P(T(mk(new BoxGeometry(0.0072, 0.0022, 0.0072), ANIME.chimney), { x: cx, y: yRoof + 0.0105, z: cz }), { ink: ANIME.chimney }));
    }
    const fz = D / 2;
    P(T(mk(new BoxGeometry(0.0106, 0.0154, 0.0011), ANIME.frame), { y: 0.0077, z: fz + 0.00055 }), { hull: false });
    P(T(mk(new BoxGeometry(0.0084, 0.0138, 0.0008), ANIME.door, MAT.wood, (x, y) => [y * 0.2, x * 3]), { y: 0.0069, z: fz + 0.0012 }), { hull: false });
    P(T(mk(new BoxGeometry(0.0013, 0.0013, 0.0008), ANIME.gold), { x: 0.0024, y: 0.0068, z: fz + 0.0019 }), { hull: false });
    // a little awning over the door
    edgesOf.push(P(T(mk(new BoxGeometry(0.0128, 0.0011, 0.0042), ANIME.roof, MAT.roof, (x, y, z) => [x, z + 0.0021]), { rx: 0.32, y: 0.0168, z: fz + 0.0019 }), { ink: ANIME.roof, w: 0.7 }));
    const WY = 0.0148;
    const wins = [[-0.0105, fz, 0], [0.0105, fz, 0], [W / 2, 0, Math.PI / 2], [-W / 2, 0, -Math.PI / 2]];
    for (const [wx, wz, wyaw] of wins) {
      const put = (geo, dz) => { geo.translate(0, 0, dz); geo.rotateY(wyaw); geo.translate(wx, WY, wz); return geo; };
      P(put(mk(new BoxGeometry(0.0082, 0.0082, 0.0008), ANIME.frame), 0.0004), { hull: false });
      const gl = new PlaneGeometry(0.0064, 0.0064);
      gl.deleteAttribute("normal");
      const g2 = gl.toNonIndexed();
      g2.computeVertexNormals();
      colorize(g2, ANIME.glassDay);
      glass.push(put(g2, 0.001));
      P(put(mk(new BoxGeometry(0.0007, 0.0066, 0.0006), ANIME.sill), 0.0011), { hull: false });
      P(put(mk(new BoxGeometry(0.0066, 0.0007, 0.0006), ANIME.sill), 0.0011), { hull: false });
      const sill = put(mk(new BoxGeometry(0.0096, 0.0012, 0.0024), ANIME.sill), 0.001);
      sill.translate(0, -0.0047, 0);
      P(sill, { hull: false });
      // flower box under the front windows, flowers on top
      if (wz === fz) {
        const box = put(mk(new BoxGeometry(0.0092, 0.0024, 0.0028), ANIME.box, MAT.wood, (x, y) => [x, y * 4]), 0.0024);
        box.translate(0, -0.0066, 0);
        P(box, { ink: ANIME.box, w: 0.7 });
        for (let k = 0; k < 5; k++) {
          const fl = put(mk(new IcosahedronGeometry(0.0011 + rnd() * 0.0003, 0), k % 2 ? 0xff8fb8 : 0xfff3f6, MAT.plain), 0.0025);
          fl.translate(Math.cos(wyaw) * (-0.0036 + k * 0.0018), -0.0049 + rnd() * 0.0006, -Math.sin(wyaw) * (-0.0036 + k * 0.0018));
          P(fl, { hull: false });
        }
        const leaves = put(mk(new BoxGeometry(0.0088, 0.0012, 0.0022), 0x5aa35a), 0.0024);
        leaves.translate(0, -0.0052, 0);
        P(leaves, { hull: false });
      }
    }
    const toIsland = (geo) => { geo.rotateY(h.yaw); geo.translate(h.x, GROUND_Y, h.z); return geo; };
    for (const [g, opt] of local) push(toIsland(g), { hull: opt?.hull === false ? false : true, ink: opt?.ink ?? 0x777777, w: opt?.w ?? 1 });
    for (const g of glass) parts.glass.push(toIsland(g));
    // crease lines on the boxes' hard edges (already moved to the island by toIsland)
    for (const g of edgesOf) parts.lines.push(new EdgesGeometry(g, 30));
    for (const [wx, wz] of wins) {
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
      glowPts.push([h.x + wx * c + wz * s, GROUND_Y + WY, h.z - wx * s + wz * c]);
    }
  }

  // ---- trees
  const cardList = []; // [x, y, z, size, nx, ny, nz, roll, color, crownCentre]
  const tuftCol = [C(ANIME.tuft[0]), C(ANIME.tuft[1])];
  for (const [ti, t] of L.trees.entries()) {
    const s = t.s;
    const pine = t.kind === "pine";
    // trunk with a slight lean
    const lean = (rnd() - 0.5) * 0.12;
    const trunk = mk(new CylinderGeometry(0.0017 * s, 0.0029 * s, (pine ? 0.014 : 0.02) * s, 7, 2), ANIME.trunk, MAT.bark, (x, y, z) => [Math.atan2(z, x), y]);
    push(T(trunk, { rz: lean, x: t.x, y: GROUND_Y + (pine ? 0.007 : 0.01) * s, z: t.z }), { ink: ANIME.trunk, w: 0.9 });
    if (pine) {
      // drooping tiers with zig-zag rims, normals pulled toward the axis-out direction
      const tiers = [[0.0118, 0.0095, 0.0108], [0.0094, 0.0158, 0.0094], [0.0068, 0.0214, 0.0082], [0.0042, 0.026, 0.0068]];
      const [cb, ct] = [C(ANIME.pine[0]), C(ANIME.pine[1])];
      for (const [k, [R, y0, hgt]] of tiers.entries()) {
        const n = 11, rot = rnd() * TAU;
        const pos = [];
        const apex = [0, y0 + hgt, 0];
        const rim = [];
        for (let i = 0; i <= n * 2; i++) {
          const a = rot + (i / (n * 2)) * TAU;
          const out = i % 2 === 0;
          const rr = R * (out ? 1 : 0.8);
          rim.push([Math.cos(a) * rr, y0 + (out ? -0.0016 : 0.0006), Math.sin(a) * rr]);
        }
        const under = [0, y0 + hgt * 0.28, 0];
        for (let i = 0; i < n * 2; i++) {
          pos.push(...apex, ...rim[i + 1], ...rim[i]);
          pos.push(...under, ...rim[i], ...rim[i + 1]);
        }
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(new Float32Array(pos.map((v) => v * 1)), 3));
        smoothNormals(g);
        spherize(g, [0, y0 + hgt * 0.15, 0], 0.55);
        colorize(g, (x, y, z, out) => out.copy(cb).lerp(ct, clamp01(0.25 + 0.75 * Math.hypot(x, z) / R) * (k === 3 ? 1 : 0.9)));
        tag(g, MAT.leaf);
        g.scale(s, s, s);
        g.translate(t.x, GROUND_Y, t.z);
        push(g, { ink: ANIME.pine[0], w: 0.9 });
      }
    } else {
      // broadleaf: a small core of lumps plus leaf cards on an ellipsoid, all normals from the crown centre
      const [cb, ct] = ANIME.crowns[ti % 4].map(C);
      const cy = GROUND_Y + 0.0262 * s;
      const centre = [t.x, cy, t.z];
      const R = [0.0122 * s, 0.0098 * s, 0.0122 * s];
      for (const [bx, by, bz, br] of [[0, 0.0005, 0, 0.0082], [0.0042, -0.0016, 0.0018, 0.0062], [-0.0038, -0.0012, -0.0024, 0.0064]]) {
        const g = lumpy(rnd, br * s, 2, 8, 0.2);
        g.translate(bx * s, by * s, bz * s);
        spherize(g, [0, 0, 0], 0.8);
        colorize(g, (x, y, z, out) => out.copy(cb).lerp(ct, clamp01(0.45 + y / (0.02 * s))).multiplyScalar(0.97));
        tag(g, MAT.leaf);
        g.translate(centre[0], centre[1], centre[2]);
        push(g, { ink: cb.getHex(), w: 0.85 });
      }
      const n = 46;
      for (let i = 0; i < n; i++) {
        // more cards on the upper and outer parts
        const u = rnd() * 2 - 1, th = rnd() * TAU;
        let dy = u * 0.85 + 0.15;
        const ring = Math.sqrt(Math.max(0, 1 - dy * dy));
        const f = 0.8 + rnd() * 0.32;
        const d = [Math.cos(th) * ring, dy, Math.sin(th) * ring];
        const p = [centre[0] + d[0] * R[0] * f, centre[1] + d[1] * R[1] * f, centre[2] + d[2] * R[2] * f];
        const col = cb.clone().lerp(ct, clamp01(0.45 + 0.55 * dy + (rnd() - 0.5) * 0.2));
        cardList.push({ p, size: (0.0115 + rnd() * 0.0045) * s, d, roll: rnd() * TAU, col, centre, tilt: rnd() });
      }
    }
  }

  // ---- dock: planks over stringers and posts with cross braces, a lamp at the far end
  {
    const a = L.dockA, ca = Math.cos(a), sa = Math.sin(a), yaw = Math.atan2(ca, sa);
    const from = edge(a) - 0.012, to = waterR(a) + 0.03, len = to - from, width = 0.036;
    const Dk = (geo) => { geo.rotateY(yaw); return geo; };
    const n = Math.round(len / 0.0085);
    for (let i = 0; i < n; i++) {
      const z = from + (i + 0.5) * (len / n);
      push(Dk(T(mk(new BoxGeometry(width, 0.0026, (len / n) * 0.93), ANIME.plank[i % 2], MAT.wood, (x, y, zz) => [zz * 3 + i * 0.37, x]), { y: GROUND_Y - 0.0008, z })), { hull: false });
    }
    parts.hull.push(hullFrom(prep(Dk(T(new BoxGeometry(width, 0.0026, len), { y: GROUND_Y - 0.0008, z: (from + to) / 2 }))), inkOf(ANIME.plank[0]), 1));
    const beach = footR(a);
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.0022);
      push(Dk(T(mk(new BoxGeometry(0.003, 0.004, len), ANIME.post, MAT.wood, (xx, y, z) => [z * 3, y]), { x, y: GROUND_Y - 0.0041, z: (from + to) / 2 })), { hull: false });
      const np = Math.max(1, Math.round((to - 0.004 - beach) / 0.014));
      for (let i = 0; i <= np; i++) {
        const d = beach + ((to - 0.004 - beach) * i) / np;
        const top = GROUND_Y - 0.004;
        const bottom = (d < waterR(a) ? yFoot(a) + (seaY(waterR(a)) - yFoot(a)) * clamp01((d - beach) / (waterR(a) - beach)) : seaY(d)) - 0.006;
        push(Dk(T(mk(new CylinderGeometry(0.0024, 0.0026, top - bottom, 8), ANIME.post, MAT.wood, (xx, y, z) => [Math.atan2(z, xx), y * 3]), { x, y: (top + bottom) / 2, z: d })), { ink: ANIME.post, w: 0.9 });
      }
    }
    // cross braces between the two rows of posts, under the deck
    for (let i = 0; i < 3; i++) {
      const d = beach + ((to - 0.004 - beach) * (i + 0.5)) / 3;
      const brace = mk(new BoxGeometry(width - 0.004, 0.0016, 0.0016), ANIME.post, MAT.wood);
      push(Dk(T(brace, { rz: (i % 2 ? 1 : -1) * 0.5, y: GROUND_Y - 0.016, z: d })), { ink: ANIME.post, w: 0.8 });
    }
    const lx = width / 2 - 0.0035, lz = to - 0.004;
    push(Dk(T(mk(new CylinderGeometry(0.0011, 0.0013, 0.021, 8), ANIME.post), { x: lx, y: GROUND_Y + 0.0105, z: lz })), { ink: ANIME.post, w: 0.8 });
    const lamp = new BoxGeometry(0.0042, 0.0048, 0.0042);
    lamp.deleteAttribute("normal");
    const lg = lamp.toNonIndexed();
    lg.computeVertexNormals();
    colorize(lg, ANIME.lampDay);
    parts.glass.push(Dk(T(lg, { x: lx, y: GROUND_Y + 0.0234, z: lz })));
    push(Dk(T(mk(new ConeGeometry(0.0039, 0.0032, 4), ANIME.roof), { x: lx, y: GROUND_Y + 0.0274, z: lz, yaw: Math.PI / 4 })), { ink: ANIME.roof, w: 0.8 });
    push(Dk(T(mk(new BoxGeometry(0.0046, 0.0008, 0.0046), ANIME.gold), { x: lx, y: GROUND_Y + 0.0208, z: lz })), { ink: ANIME.gold, w: 0.6 });
    const lp = new Vector3(lx, GROUND_Y + 0.0234, lz).applyAxisAngle(new Vector3(0, 1, 0), yaw);
    glowPts.push([lp.x, lp.y, lp.z]);
  }

  // ---- boulders at the cliff foot and a few in the shallows (the ocean draws foam round those)
  const rocks = [];
  for (let n = 0, tries = 0; n < 7 && tries < 80; tries++) {
    const a = rnd() * TAU;
    if (Math.abs(angleDiff(a, L.dockA)) < 0.45) continue;
    if (beachy(a) > 0.55 && n > 2) continue;
    const inSea = n < 3;
    const rho = inSea ? waterR(a) + 0.004 + rnd() * 0.01 : footR(a) + 0.001 + rnd() * 0.003;
    const rad = inSea ? 0.0045 + rnd() * 0.004 : 0.004 + rnd() * 0.0035;
    const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
    if (rocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 0.02)) continue;
    const g = lumpy(rnd, rad, 1, 6, 0.3);
    g.scale(1, 0.7, 1);
    tag(colorize(g, (xx, y, zz, out) => out.set(ANIME.boulder).multiplyScalar(0.9 + 0.1 * clamp01(y / rad + 0.5))), MAT.boulder);
    g.rotateY(rnd() * TAU);
    const base = inSea ? seaY(rho) : Math.max(seaY(rho), yFoot(a) - 0.001);
    g.translate(x, base + rad * 0.25, z);
    push(g, { ink: ANIME.boulder });
    if (inSea) rocks.push([x, z, rad * 0.95]);
    n++;
  }

  // ---- big rocks leaning on the cliff foot, painted with the same strata (MAT.rock)
  for (let n = 0, tries = 0; n < 7 && tries < 90; tries++) {
    const a = rnd() * TAU;
    if (Math.abs(angleDiff(a, L.dockA)) < 0.4) continue;
    const rho = footR(a) - 0.001;
    const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
    if (rocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 0.02)) continue;
    if (parts.buttress && parts.buttress.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 0.045)) continue;
    const rad = 0.009 + rnd() * 0.008;
    const g = lumpy(rnd, rad, 1, 7, 0.32);
    g.scale(1.25, 0.9 + rnd() * 0.5, 0.8);
    g.rotateY(-a - Math.PI / 2);
    tag(colorize(g, 0xffffff), MAT.rock);
    g.translate(x, yFoot(a) + rad * 0.25, z);
    push(g, { ink: 0xc9a88e, w: 0.9 });
    (parts.buttress ??= []).push([x, z]);
    n++;
  }

  // ---- ground dressing: tufts, flower clusters, pebbles, bushes; away from where people are
  const people = [...L.spots.dock, ...L.spots.workshop, ...L.spots.shore, ...L.spots.cheer, ...L.spots.sit].map((s) => [s[0], s[1]]);
  for (const h of L.houses) people.push(h.door, ...h.front, ...h.side);
  if (L.loop) people.push(...L.loop);
  for (const o of extraObjects) people.push([o.x, o.z]);
  const yardR = (a) => yard.rad * (1 + 0.09 * Math.sin(3 * a + yardPh) + 0.05 * Math.sin(5 * a + yardPh * 2));
  const inYard = (x, z) => Math.hypot(x - yard.x, z - yard.z) < yardR(Math.atan2(z - yard.z, x - yard.x)) + 0.004;
  const okAt = (x, z, clear = 0.012) => {
    const a = Math.atan2(z, x), rho = Math.hypot(x, z);
    if (rho > edge(a) - 0.004 || rho < 0.04) return false;
    if (people.some(([px, pz]) => Math.hypot(px - x, pz - z) < clear)) return false;
    if (pathDist(x, z) < PATH_W + 0.003 || inYard(x, z)) return false;
    if (L.houses.some((h) => Math.hypot(h.x - x, h.z - z) < 0.027)) return false;
    if (L.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.004)) return false;
    if (Math.hypot(x - crateAt.x, z - crateAt.z) < 0.02) return false;
    if (Math.abs(angleDiff(a, L.dockA)) < 0.16 && rho > edge(a) - 0.03) return false;
    return true;
  };
  const tufts = [], flowers = [], pebbles = [];
  const sample = () => { const a = rnd() * TAU, rho = Math.sqrt(rnd()) * r; return [Math.cos(a) * rho, Math.sin(a) * rho]; };
  for (let tries = 0; tries < 2000 && tufts.length < 90; tries++) {
    // bias toward tree bases and the cliff edge
    let [x, z] = sample();
    if (tries % 3 === 0 && L.trees.length) { const t = L.trees[tries % L.trees.length]; const a = rnd() * TAU, d = 0.005 + rnd() * 0.008; x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d; }
    if (tries % 3 === 1) { const a = rnd() * TAU, rho = edge(a) - 0.005 - rnd() * 0.012; x = Math.cos(a) * rho; z = Math.sin(a) * rho; }
    if (okAt(x, z) && !tufts.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 0.005)) tufts.push([x, z]);
  }
  for (let tries = 0; tries < 600 && flowers.length < 16; tries++) {
    let [x, z] = sample();
    if (tries % 2 === 0) { const a = rnd() * TAU, rho = edge(a) - 0.006 - rnd() * 0.02; x = Math.cos(a) * rho; z = Math.sin(a) * rho; }
    if (okAt(x, z, 0.014) && !flowers.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 0.014)) flowers.push([x, z, Math.floor(rnd() * ANIME.flowers.length)]);
  }
  for (let tries = 0; tries < 400 && pebbles.length < 10; tries++) {
    const [x, z] = sample();
    const nearPath = pathDist(x, z);
    if (nearPath > PATH_W + 0.002 && nearPath < PATH_W + 0.006 && okAt(x, z, 0.012)) pebbles.push([x, z]);
    else if (tries % 4 === 0 && okAt(x, z, 0.012)) pebbles.push([x, z]);
  }
  for (const [x, z] of pebbles) {
    const rad = 0.0014 + rnd() * 0.0016;
    const g = lumpy(rnd, rad, 0, 4, 0.3);
    g.scale(1, 0.55, 1);
    tag(colorize(g, ANIME.pebble), MAT.boulder);
    g.translate(x, GROUND_Y + rad * 0.2, z);
    push(g, { hull: rad > 0.0022, ink: ANIME.pebble, w: 0.7 });
  }
  // bushes: small card clumps by the house corners
  for (const h of L.houses) {
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    for (const [lx, lz] of [[-HOUSE_W / 2 - 0.004, HOUSE_D / 2 - 0.004], [HOUSE_W / 2 + 0.004, -HOUSE_D / 2 + 0.002]]) {
      const x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c;
      if (people.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.011)) continue;
      const centre = [x, GROUND_Y + 0.0035, z];
      const [cb, ct] = ANIME.crowns[1].map(C);
      for (let i = 0; i < 9; i++) {
        const th = rnd() * TAU, dy = rnd() * 0.9;
        const ring = Math.sqrt(1 - dy * dy);
        const d = [Math.cos(th) * ring, dy, Math.sin(th) * ring];
        cardList.push({ p: [x + d[0] * 0.004, centre[1] + d[1] * 0.0025, z + d[2] * 0.004], size: 0.0062 + rnd() * 0.002, d, roll: rnd() * TAU, col: cb.clone().lerp(ct, 0.35 + 0.5 * dy), centre, tilt: rnd() });
      }
    }
  }

  // ---- the double-sided, alpha-tested mesh: leaf cards, tuft blades, flowers (uv (0.98, 0.02) = opaque)
  {
    const pos = [], nrm = [], uv = [], col = [];
    const v = new Vector3(), ax = new Vector3(), ay = new Vector3(), nn = new Vector3();
    const push1 = (p, n, u, c) => { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); uv.push(u[0], u[1]); col.push(c.r, c.g, c.b); };
    for (const k of cardList) {
      // card plane: facing a direction between "out of the crown" and random, rolled about it
      nn.set(k.d[0], k.d[1], k.d[2]).lerp(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), 0.6).normalize();
      ax.set(0, 1, 0);
      if (Math.abs(nn.y) > 0.95) ax.set(1, 0, 0);
      ax.cross(nn).normalize();
      ay.copy(nn).cross(ax).normalize();
      ax.applyAxisAngle(nn, k.roll); ay.applyAxisAngle(nn, k.roll);
      const hs = k.size / 2;
      const corner = (sx, sy) => [k.p[0] + (ax.x * sx + ay.x * sy) * hs, k.p[1] + (ax.y * sx + ay.y * sy) * hs, k.p[2] + (ax.z * sx + ay.z * sy) * hs];
      const crownN = (p) => { v.set(p[0] - k.centre[0], p[1] - k.centre[1], p[2] - k.centre[2]).normalize(); return [v.x, v.y, v.z]; };
      const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      const us = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) push1(q[i], crownN(q[i]), us[i], k.col);
    }
    const OPAQUE = [0.985, 0.015];
    const up = [0, 1, 0];
    let blades = 0;
    for (const [x, z] of tufts) {
      const nb = 4 + Math.floor(rnd() * 3);
      for (let b = 0; b < nb; b++) {
        const a = rnd() * TAU, off = rnd() * 0.0014;
        const bx = x + Math.cos(a) * off, bz = z + Math.sin(a) * off;
        const hgt = 0.0024 + rnd() * 0.0022, wdt = 0.0006 + rnd() * 0.0003;
        const lean = a + (rnd() - 0.5) * 0.8, lk = 0.35 + rnd() * 0.35;
        const sx = -Math.sin(a) * wdt / 2, sz = Math.cos(a) * wdt / 2;
        const tip = [bx + Math.cos(lean) * hgt * lk, GROUND_Y + hgt, bz + Math.sin(lean) * hgt * lk];
        const c0 = tuftCol[0].clone().lerp(tuftCol[1], 0.15), c1 = tuftCol[0].clone().lerp(tuftCol[1], 0.85 + rnd() * 0.15);
        push1([bx - sx, GROUND_Y - 0.0002, bz - sz], up, OPAQUE, c0);
        push1([bx + sx, GROUND_Y - 0.0002, bz + sz], up, OPAQUE, c0);
        push1(tip, up, OPAQUE, c1);
        blades++;
      }
    }
    for (const [x, z, ci] of flowers) {
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU, d = rnd() * 0.004;
        const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d, fy = GROUND_Y + 0.0018 + rnd() * 0.0014;
        const petal = C(ANIME.flowers[(ci + (i % 2)) % ANIME.flowers.length]);
        const stem = tuftCol[0].clone().lerp(tuftCol[1], 0.4);
        push1([fx - 0.0002, GROUND_Y, fz], up, OPAQUE, stem); push1([fx + 0.0002, GROUND_Y, fz], up, OPAQUE, stem); push1([fx, fy, fz], up, OPAQUE, stem);
        const R = 0.0011 + rnd() * 0.0003, rot = rnd() * TAU;
        for (let k = 0; k < 5; k++) {
          const a0 = rot + (k / 5) * TAU, a1 = a0 + TAU / 5 * 0.5, a2 = a0 + TAU / 5;
          push1([fx, fy, fz], up, OPAQUE, petal);
          push1([fx + Math.cos(a1) * R, fy + 0.0002, fz + Math.sin(a1) * R], up, OPAQUE, petal);
          push1([fx + Math.cos(a0) * R * 0.55, fy + 0.0001, fz + Math.sin(a0) * R * 0.55], up, OPAQUE, petal);
          push1([fx, fy, fz], up, OPAQUE, petal);
          push1([fx + Math.cos(a2) * R * 0.55, fy + 0.0001, fz + Math.sin(a2) * R * 0.55], up, OPAQUE, petal);
          push1([fx + Math.cos(a1) * R, fy + 0.0002, fz + Math.sin(a1) * R], up, OPAQUE, petal);
        }
        const eye = C(0xffc94a);
        for (let k = 0; k < 4; k++) {
          const a0 = (k / 4) * TAU, a1 = ((k + 1) / 4) * TAU, rr = R * 0.3;
          push1([fx, fy + 0.0003, fz], up, OPAQUE, eye);
          push1([fx + Math.cos(a1) * rr, fy + 0.0003, fz + Math.sin(a1) * rr], up, OPAQUE, eye);
          push1([fx + Math.cos(a0) * rr, fy + 0.0003, fz + Math.sin(a0) * rr], up, OPAQUE, eye);
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    tag(g, MAT.card);
    parts.cards.push(g);
    parts.stats = { cards: cardList.length, blades, flowers: flowers.length, tufts: tufts.length };
  }

  const yardInfo = [yard.x, yard.z, yard.rad, yardPh];
  return {
    parts, coast: { waterR, edge }, glowPts, paths, pathW: PATH_W, plaza: [0, 0, 0.03], yard: yardInfo, rocks,
    stats: parts.stats,
  };
}

/** Merge a part list (or null). */
export function mergeList(list) {
  if (!list.length) return null;
  return mergeGeometries(list, false);
}


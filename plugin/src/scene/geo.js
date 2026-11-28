/**
 * Geometry helpers for the style-D world (ported from dev/style-lab-anime.js / style-lab-world.js).
 *
 * Every part is an indexed BufferGeometry with the same attributes, so a whole island (and then the
 * whole planet) merges into one mesh per material:
 *   position, normal, color (vertex colour, multiplied by the paint)
 *   aMat  which procedural paint the toon shader applies (MAT) + 16 × the island's biome (BIOME_IDS)
 *   aUv   paint coordinates (roof tiles, wood grain, …); grass: its place in the ground-mask atlas
 * Outlines are inverted hulls: position, normal (smoothed over hard edges), color (ink), aW (width ×).
 */
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2;
export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** Paint ids, read by the toon shader (toon.js). */
export const MAT = {
  plain: 0, grass: 1, lip: 2, rock: 3, sand: 4, leaf: 5, roof: 6, wood: 7, bark: 8, wall: 9, stone: 10,
  card: 11, tuft: 12, surface: 12, boulder: 13, pond: 14, soil: 15,
};
export const BIOME_IDS = ["meadow", "forest", "sakura", "autumn", "tropical", "snow", "oasis", "jiangnan", "highland", "city"];
export const biomeIndex = (b) => Math.max(0, BIOME_IDS.indexOf(b));
/**
 * Paving of the paths and the plaza, one per house style (M3b §13: the roads fit the style too),
 * followed by explicit procedural ground surfaces used by block templates (MAT.surface = 12).
 * type: 0 cobbles, 1 slabs (long, rows offset), 2 bricks, 3 gravel, 4 wet neon asphalt, 5 stepping
 * stones in moss, 6 square tiles, 7 compacted dirt, 8 concrete slabs, 9 dry industrial asphalt,
 * 10 industrial cinder earth, -1 biome grass. a / b: the two tones, g: grout / pebbles / joints,
 * e: edge line (null: none), s: pattern scale (cells per island unit).
 * The walkable top's material carries the index: MAT.grass/surface + 16·biome + 256·paving.
 */
export const PAVINGS = {
  cottage: { type: 0, a: 0xf4ede2, b: 0xe1d4c2, g: 0xb3a28f, e: null, s: 170 },
  wafu: { type: 3, a: 0xddd8cc, b: 0xc6bfb2, g: 0x8f8a82, e: null, s: 900 },
  nordic: { type: 1, a: 0xcdd1d7, b: 0xb7bdc6, g: 0x878d97, e: null, s: 95 },
  mediterranean: { type: 6, a: 0xe6a06c, b: 0xd58a58, g: 0xf6efe3, e: null, s: 150 },
  steampunk: { type: 2, a: 0xb8664a, b: 0x9a523e, g: 0x6e5a4e, e: null, s: 260 },
  mushroom: { type: 5, a: 0xeae3d5, b: 0xd6cdbd, g: 0x7fb55e, e: null, s: 120 },
  chinese: { type: 1, a: 0xbcc3c7, b: 0xa7afb5, g: 0x6f777d, e: null, s: 78 },
  outpost: { type: 1, a: 0xb8bbbf, b: 0xa6aaaf, g: 0x7b7f84, e: 0xf2c230, s: 58 },
  cyberpunk: { type: 4, a: 0x303746, b: 0x202431, g: 0x151927, e: null, s: 420 },
  medieval: { type: 0, a: 0xa69d8f, b: 0x8c8477, g: 0x5d5850, e: null, s: 118 },
  research: { type: 6, a: 0xeef1f4, b: 0xe0e6ec, g: 0xb4bcc6, e: 0x3a8fd8, s: 110 },
  // Explicit ground / road surfaces for block templates (appended so existing style indices stay unchanged)
  cobble: { type: 0, a: 0xbdb4a4, b: 0xa29a8b, g: 0x7a7266, e: null, s: 200 },
  flagstone: { type: 1, a: 0xdad3c6, b: 0xc0b9ab, g: 0x726c63, e: null, s: 64 },
  dirt: { type: 7, a: 0xc6a374, b: 0x9c7b52, g: 0x785c3c, e: null, s: 92 },
  gravel: { type: 3, a: 0x9d988f, b: 0x807b73, g: 0x4b4742, e: null, s: 440 },
  concrete: { type: 8, a: 0xbcc2c9, b: 0xaab0b8, g: 0x868d96, e: null, s: 42 },
  asphalt: { type: 9, a: 0x3d424b, b: 0x2c3139, g: 0x1f232a, e: null, s: 360 },
  brick: { type: 2, a: 0xbe6548, b: 0x974c37, g: 0x5d4b40, e: null, s: 220 },
  cinder: { type: 10, a: 0x544a42, b: 0x3e3630, g: 0x27211d, e: null, s: 215 },
  grass: { type: -1, a: 0x6bb05b, b: 0x8fcb62, g: 0x4b9a55, e: null, s: 100 },
};
export const GROUND_SURFACES = Object.freeze(["cobble", "flagstone", "dirt", "gravel", "concrete", "asphalt", "brick", "cinder", "grass"]);
export const PAVE_IDS = Object.keys(PAVINGS);
export const paveIndex = (look) => Math.max(0, PAVE_IDS.indexOf(look));
/** Material id for a procedural ground/road surface mesh (MAT.surface + biome + surface paving). */
export const surfaceMat = (surface, biomeK = 0) => MAT.surface + biomeK + 256 * paveIndex(surface);

/** Indexed, with only position (+ normal if it had one). */
export function prep(geo) {
  for (const k of Object.keys(geo.attributes)) if (k !== "position" && k !== "normal") geo.deleteAttribute(k);
  const g = geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  // non-indexed (polyhedra, hand-made triangles): an identity index, flat normals
  if (!g.index) g.setIndex(identityIndex(g.attributes.position.count));
  return g;
}

/** col: hex | Color | (x, y, z, out) => void, in the part's frame at paint time */
export function paint(g, col) {
  const p = g.attributes.position, n = p.count, arr = new Float32Array(n * 3);
  const c = new Color();
  const fn = typeof col === "function";
  if (!fn) c.set(col);
  for (let i = 0; i < n; i++) {
    if (fn) col(p.getX(i), p.getY(i), p.getZ(i), c);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return g;
}

/** aMat (constant) and aUv (from the part's coordinates now, or zero). */
export function tag(g, mat, uv) {
  const p = g.attributes.position, n = p.count;
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(n).fill(mat), 1));
  const a = new Float32Array(n * 2);
  if (uv) for (let i = 0; i < n; i++) { const [u, v] = uv(p.getX(i), p.getY(i), p.getZ(i)); a[i * 2] = u; a[i * 2 + 1] = v; }
  g.setAttribute("aUv", new BufferAttribute(a, 2));
  return g;
}

/** prep + colour + paint id, in the geometry's current frame (move it afterwards with T). */
export const mk = (geo, col, mat = MAT.plain, uv = null) => tag(paint(prep(geo), col), mat, uv);

/** Scale, then rotate (X, Z, then yaw about Y), then move. */
export function T(geo, { x = 0, y = 0, z = 0, yaw = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  if (rx) geo.rotateX(rx);
  if (rz) geo.rotateZ(rz);
  if (yaw) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return geo;
}

/**
 * An inverted-hull outline for a part: the same triangles, normals smoothed over every corner that
 * shares a position (so hard edges do not split the hull), one ink colour, width × w.
 */
export function hullOf(g, ink, w = 1) {
  const pos = g.attributes.position.array, n = pos.length / 3;
  const idx = g.index ? g.index.array : null;
  const nt = idx ? idx.length : n;
  // a numeric key per position (quantised to 1e-6): corners at the same place share a normal
  const keyOf = new Int32Array(n);
  const ids = new Map();
  let u = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.round(pos[i * 3] * 1e6) * 73856093 ^ Math.round(pos[i * 3 + 1] * 1e6) * 19349663 ^ Math.round(pos[i * 3 + 2] * 1e6) * 83492791;
    let id = ids.get(k);
    if (id === undefined) { id = u++; ids.set(k, id); }
    keyOf[i] = id;
  }
  const acc = new Float32Array(u * 3);
  for (let t = 0; t < nt; t += 3) {
    const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { const k = keyOf[v] * 3; acc[k] += cx; acc[k + 1] += cy; acc[k + 2] += cz; }
  }
  const nrm = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = keyOf[i] * 3, x = acc[k], y = acc[k + 1], z = acc[k + 2];
    const l = Math.hypot(x, y, z) || 1;
    nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l;
  }
  const h = new BufferGeometry();
  h.setAttribute("position", new BufferAttribute(pos.slice(), 3));
  h.setAttribute("normal", new BufferAttribute(nrm, 3));
  h.setIndex(idx ? new BufferAttribute(idx.slice(), 1) : identityIndex(n));
  paint(h, ink);
  h.setAttribute("aW", new BufferAttribute(new Float32Array(n).fill(w), 1));
  return h;
}
function identityIndex(n) {
  const a = new Uint32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return new BufferAttribute(a, 1);
}

/**
 * Rings swept around the island (indexed grid; normals smooth within this group only, hard edges to
 * the next group). ring.p(a) → [x, y, z] (island-local), ring.c(a, out) optional vertex colour,
 * ring.uv(a, [x, y, z]) optional paint coordinates. NA segments, the seam is welded for the normals.
 */
export function lathe(rings, NA, mat, { uvOf = null } = {}) {
  const nR = rings.length, cols = NA + 1;
  const pos = new Float32Array(nR * cols * 3), col = new Float32Array(nR * cols * 3), uv = new Float32Array(nR * cols * 2);
  const c = new Color();
  for (let i = 0; i < nR; i++) {
    const ring = rings[i];
    for (let j = 0; j < cols; j++) {
      const a = ((j % NA) / NA) * TAU;
      const p = ring.p(a);
      const k = i * cols + j;
      pos[k * 3] = p[0]; pos[k * 3 + 1] = p[1]; pos[k * 3 + 2] = p[2];
      if (ring.c) ring.c(a, c); else c.setRGB(1, 1, 1);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      const u = ring.uv ? ring.uv(a, p) : uvOf ? uvOf(a, p, i) : null;
      if (u) { uv[k * 2] = u[0]; uv[k * 2 + 1] = u[1]; }
    }
  }
  const idx = [];
  for (let i = 0; i + 1 < nR; i++) for (let j = 0; j < NA; j++) {
    const A = i * cols + j, D = A + 1, B = A + cols, C = B + 1;
    idx.push(A, D, C, A, C, B);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // weld the seam's normals (column 0 and column NA are the same points)
  const n = g.attributes.normal;
  for (let i = 0; i < nR; i++) {
    const a = i * cols, b = a + NA;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(nR * cols).fill(mat), 1));
  g.setAttribute("aUv", new BufferAttribute(uv, 2));
  return g;
}

/** Lumpy sphere: an icosphere with a few round lobes, smooth normals (indexed). */
const SPHERES = new Map();
/** a welded unit icosphere per detail level (made once) */
function unitSphere(detail) {
  let s = SPHERES.get(detail);
  if (!s) {
    const g0 = new IcosahedronGeometry(1, detail);
    g0.deleteAttribute("uv");
    g0.deleteAttribute("normal");
    s = mergeVertices(g0);
    SPHERES.set(detail, s);
  }
  return s;
}
export function lumpy(rnd, rad, detail = 1, lobes = 8, amp = 0.18) {
  const s = unitSphere(detail);
  const g = new BufferGeometry();
  g.setAttribute("position", s.attributes.position.clone());
  g.setIndex(s.index.clone());
  const p = g.attributes.position, v = new Vector3();
  const L = Array.from({ length: lobes }, () => new Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize());
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    let m = 0;
    for (const l of L) m = Math.max(m, Math.pow(Math.max(0, v.dot(l)), 5));
    v.multiplyScalar(rad * (1 - amp * 0.4 + amp * m));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Normals pulled toward the direction from `c` (a crown's centre): one smooth terminator over a clump. */
export function spherize(g, c, k = 0.75) {
  const p = g.attributes.position, n = g.attributes.normal, v = new Vector3(), w = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - c[0], p.getY(i) - c[1], p.getZ(i) - c[2]).normalize();
    w.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, k).normalize();
    n.setXYZ(i, w.x, w.y, w.z);
  }
  return g;
}

/** Periodic smooth noise in angle, about −1..1. */
export function periodic(rnd, n0 = 2, n1 = 9) {
  const h = [];
  let s = 0;
  for (let n = n0; n <= n1; n++) { const A = (0.5 + rnd()) / n; h.push([n, A, rnd() * TAU]); s += A; }
  // tabulated (it is called a lot while the coast is built), linear in between
  const N = 512, tab = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) { const a = (i / N) * TAU; let v = 0; for (const [n, A, ph] of h) v += A * Math.sin(n * a + ph); tab[i] = (v / s) * 1.6; }
  return (a) => { const f = ((((a / TAU) * N) % N) + N) % N; const i = Math.floor(f), t = f - i; return tab[i] * (1 - t) + tab[i + 1] * t; };
}
/** Piecewise-linear random knots around the circle: vertical rock facets. */
export function facets(rnd, K) {
  const v = Array.from({ length: K }, () => rnd() * 2 - 1);
  return (a) => { const f = ((((a / TAU) * K) % K) + K) % K; const i = Math.floor(f), t = f - i; return v[i] * (1 - t) + v[(i + 1) % K] * t; };
}

/** Merge parts that all have the same attributes (null when empty). The inputs are disposed. */
export function mergeParts(list) {
  const parts = list.filter(Boolean);
  if (!parts.length) return null;
  const g = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
  if (!g) throw new Error("mergeParts: attribute mismatch");
  if (parts.length > 1) for (const x of parts) x.dispose();
  return g;
}

/** Triangles of a geometry. */
export const triCount = (g) => (g ? Math.round((g.index ? g.index.count : g.attributes.position.count) / 3) : 0);

/** Give a non-indexed geometry an identity index (so it merges with indexed parts). */
export function indexed(g) {
  if (!g.index) {
    const n = g.attributes.position.count, idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new BufferAttribute(idx, 1));
  }
  return g;
}

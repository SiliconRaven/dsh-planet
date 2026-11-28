/**
 * Everything on an island that is not ground or a home: trees (leaf cards / pine tiers), the dock,
 * rocks, the level unlocks (docs/M3b-world.md §3.2) and the bridges. Each builder models in a local
 * frame with the kit (kit.js) and returns nothing; sizes come from the scale table S (scale.js).
 *
 *   level 1  campfire, small dock          level 4  fountain plaza, market stalls, big dock
 *   level 2  well, fence pen, boardwalks   level 5  lighthouse (islet + stone bridge), clock tower
 *   level 3  street lamps, vegetable garden, windmill        level 6  tall tower, harbour crane
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, Matrix4, Quaternion, SphereGeometry, Vector3 } from "three";
import { MAT, T, TAU, clamp01, indexed, lathe, lumpy, spherize, tag, paint } from "./geo.js";
import { UV } from "./kit.js";
import { bamboo, willow } from "./guofeng.js";
import { shrub } from "./outpost.js";

const C = (hex) => new Color(hex);
const WOOD = [0xd9ae7a, 0xcb9f6c], POST = 0x7d5c4a, STONE = 0xe3dbe9, STONE2 = 0xcdc6dd;

// ---------------------------------------------------------------- trees

/** Crown colours (base, top) by biome; pines likewise. */
export const CROWNS = {
  meadow: [[0x4f9f52, 0x9fd469], [0x46964f, 0x93cf64], [0x57a652, 0xa9d96e], [0x4a9a55, 0x99d06c]],
  forest: [[0x3a8a4c, 0x7fc25e], [0x337f47, 0x74b957], [0x418f4d, 0x86c763]],
  sakura: [[0xe58fb2, 0xffd6e6], [0xec9cbc, 0xffe0ec], [0xf2a7c4, 0xfff0f5], [0xe58fb2, 0xffd6e6], [0x5aa356, 0xa5d56c]],
  autumn: [[0xd9622b, 0xf6b04a], [0xc8452f, 0xf08a3c], [0xd99a2b, 0xf7d25a], [0x7f9a3c, 0xc9cf5c]],
  tropical: [[0x2f9f52, 0x8fe06a], [0x38a95a, 0x9be873], [0x2a944c, 0x7fd65e]],
  snow: [[0x2c7d66, 0x5daf85]],
  oasis: [[0x6e9f3f, 0xb9d870], [0x7aa54a, 0xc4dc7c]],
  // 桂花 (deep glossy green), 梅花 (pink, and white-pink)
  jiangnan: [[0x2f7a4a, 0x6fb060], [0x3a8450, 0x7cbc68], [0xd87a9a, 0xf8d6e2], [0xe9b9c8, 0xfdf3f6]],
  highland: [[0x4f7044, 0x9aae66], [0x5a7a4a, 0xa7b872]],
  city: [[0x3f7f5a, 0x7fc08a], [0x4a8a62, 0x8ccc94]],
};
export const PINES = { snow: [0x2c7d66, 0x5daf85], forest: [0x24705c, 0x4f9f76], highland: [0x2f5a4a, 0x5a8a6a], default: [0x2c7d66, 0x5daf85] };

/**
 * One tree at (x, groundY, z). kind 'round': trunk + a core of lumps + leaf cards (pushed to `cards`,
 * normals out of the crown so the terminator runs smoothly over it); 'pine': drooping zig-zag tiers.
 */
export function tree(kit, cards, rnd, t, { S, groundY, biome, low }) {
  if (t.kind === "palm") return palm(kit, rnd, t, { S, low });
  if (t.kind === "cactus") return cactus(kit, rnd, t, { S, low });
  if (t.kind === "willow") return willow(kit, rnd, t, { S, low, strip });
  if (t.kind === "bamboo") return bamboo(kit, low ? null : cards, rnd, t, { S, low, groundY });
  if (t.kind === "shrub") return shrub(kit, rnd, t, { S, low });
  const ts = (S.tree.h / 0.038) * t.s * (t.kind === "tallPine" ? 1.25 : 1);
  const pine = t.kind === "pine" || t.kind === "tallPine";
  const lean = (rnd() - 0.5) * 0.12;
  const trunkH = (pine ? 0.014 : 0.02) * ts;
  kit.cyl(0.0017 * ts, 0.0029 * ts, trunkH, { rz: lean, y: trunkH / 2 }, 0x8f6a58, low ? 5 : 7, MAT.bark, UV.bark, { ink: 0x8f6a58, w: 0.9 });
  if (pine) {
    const [b, tp] = (PINES[biome] ?? PINES.default).map(C);
    const snow = biome === "snow";
    const tiers = t.kind === "tallPine"
      ? [[0.0106, 0.0085, 0.0098], [0.009, 0.0138, 0.0092], [0.0074, 0.0188, 0.0084], [0.0056, 0.0236, 0.0076], [0.0036, 0.028, 0.0066]].map(([R, y, h]) => [R * 0.88, y * 1.06, h * 1.04])
      : [[0.0118, 0.0095, 0.0108], [0.0094, 0.0158, 0.0094], [0.0068, 0.0214, 0.0082], [0.0042, 0.026, 0.0068]];
    const top = tiers.length - 1;
    for (const [k, [R, y0, hgt]] of tiers.entries()) {
      if (low && k % 2) continue;
      const n = low ? 7 : 11, rot = rnd() * TAU;
      const pos = [];
      const apex = [0, y0 + hgt, 0], under = [0, y0 + hgt * 0.28, 0];
      const rim = [];
      for (let i = 0; i <= n * 2; i++) {
        const a = rot + (i / (n * 2)) * TAU;
        const out = i % 2 === 0;
        const rr = R * (out ? 1 : 0.8) * (low ? 1.15 : 1);
        rim.push([Math.cos(a) * rr, y0 + (out ? -0.0016 : 0.0006), Math.sin(a) * rr]);
      }
      for (let i = 0; i < n * 2; i++) { pos.push(...apex, ...rim[i + 1], ...rim[i]); pos.push(...under, ...rim[i], ...rim[i + 1]); }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.computeVertexNormals();
      const white = C(0xf4f8fc);
      kit.add(indexed(tag(paint(spherizeNI(g, [0, y0 + hgt * 0.15, 0], 0.55), (x, y, z, o) => {
        o.copy(b).lerp(tp, clamp01(0.25 + 0.75 * Math.hypot(x, z) / R) * (k === top ? 1 : 0.9));
        if (snow && y > y0 + hgt * 0.35) o.lerp(white, 0.75);
      }), MAT.leaf)).scale(ts, ts, ts), { ink: b.getHex(), w: 0.9 });
    }
    return;
  }
  const pal = CROWNS[biome] ?? CROWNS.meadow;
  const [cb, ct] = pal[Math.floor(rnd() * pal.length)].map(C);
  const cy = 0.0262 * ts;
  const R = [0.0122 * ts, 0.0098 * ts, 0.0122 * ts];
  const lumps = low ? [[0, 0.001, 0, 0.0118]] : [[0, 0.0005, 0, 0.0082], [0.0042, -0.0016, 0.0018, 0.0062], [-0.0038, -0.0012, -0.0024, 0.0064]];
  for (const [bx, by, bz, br] of lumps) {
    const g = lumpy(rnd, br * ts, low ? 1 : 1, 8, 0.2);
    g.translate(bx * ts, by * ts, bz * ts);
    spherize(g, [0, 0, 0], 0.8);
    paint(g, (x, y, z, out) => out.copy(cb).lerp(ct, clamp01(0.45 + y / (0.02 * ts))).multiplyScalar(0.97));
    tag(g, MAT.leaf);
    g.translate(0, cy, 0);
    kit.add(g, { ink: cb.getHex(), w: 0.85 });
  }
  if (low || !cards) return;
  const n = 40;
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, th = rnd() * TAU;
    const dy = u * 0.85 + 0.15;
    const ring = Math.sqrt(Math.max(0, 1 - dy * dy));
    const f = 0.8 + rnd() * 0.3;
    const d = [Math.cos(th) * ring, dy, Math.sin(th) * ring];
    const p = [t.x + d[0] * R[0] * f, groundY + cy + d[1] * R[1] * f, t.z + d[2] * R[2] * f];
    // the cards on the shadow side are a little darker (no stray bright card on the dark side of a crown)
    const col = cb.clone().lerp(ct, clamp01(0.42 + 0.5 * dy + (rnd() - 0.5) * 0.16));
    cards.push({ p, size: (0.0115 + rnd() * 0.004) * ts, d, roll: rnd() * TAU, col, centre: [t.x, groundY + cy, t.z] });
  }
}

/** A cylinder from a to b (radius r0 at a, r1 at b). */
export function rod(kit, a, b, r0, r1, col, seg = 7, mat = MAT.plain, uv = null, opt = {}) {
  const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const g = new CylinderGeometry(r1, r0, len, seg);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()));
  g.translate(a[0], a[1], a[2]);
  return kit.part(g, col, mat, uv, opt);
}
/** A flat box (w x th) along the segment a to b, its width level with the ground (roll: turned about its length). */
export function strip(a, b, w, th, roll = 0) {
  const z = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = z.length();
  z.normalize();
  const x = new Vector3(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const y = z.clone().cross(x).normalize();
  const g = new BoxGeometry(w, th, len * 1.06);
  if (roll) { g.translate(w / 2, 0, 0); g.rotateZ(roll); }
  g.applyMatrix4(new Matrix4().makeBasis(x, y, z).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
  return g;
}

/** A palm: a ringed trunk curving up, a crown of drooping, folded fronds, coconuts. */
function palm(kit, rnd, t, { S, low }) {
  const ts = (S.tree.h / 0.038) * t.s;
  const H = 0.036 * ts, la = rnd() * TAU, lean = 0.22 + rnd() * 0.18;
  const segs = low ? 3 : 7;
  const pt = (u) => { const off = lean * H * u * u; return [Math.cos(la) * off, H * u, Math.sin(la) * off]; };
  for (let i = 0; i < segs; i++) {
    const a = pt(i / segs), b = pt((i + 1) / segs);
    rod(kit, a, b, 0.0026 * ts * (1 - 0.25 * (i / segs)), 0.0022 * ts * (1 - 0.25 * ((i + 1) / segs)) * (low ? 1 : 1.12), i % 2 ? 0xa88a66 : 0x9a7b58, low ? 5 : 7, MAT.bark, UV.bark, { ink: 0x8a6a4a, w: 0.8, hull: i === 0 ? undefined : false });
  }
  const top = pt(1);
  const nF = low ? 6 : 9;
  const dark = C(0x2f8a47), light = C(0x8fd46a);
  for (let f = 0; f < nF; f++) {
    const phi = (f / nF) * TAU + rnd() * 0.4;
    const L = (0.022 + rnd() * 0.006) * ts;
    let pitch = 0.55 + rnd() * 0.35;
    let p = [...top];
    const n = low ? 2 : 4;
    for (let k = 0; k < n; k++) {
      pitch -= low ? 0.55 : 0.34 + k * 0.06;
      const step = L / n;
      const q = [p[0] + Math.cos(phi) * Math.cos(pitch) * step, p[1] + Math.sin(pitch) * step, p[2] + Math.sin(phi) * Math.cos(pitch) * step];
      const w = 0.0085 * ts * (1 - 0.55 * (k / n)) * (k === 0 ? 0.75 : 1);
      const col = dark.clone().lerp(light, 0.25 + 0.6 * (k / n) + (rnd() - 0.5) * 0.1);
      if (low) kit.part(strip(p, q, w, 0.0012), col.getHex(), MAT.leaf, null, { hull: false });
      else for (const s of [-1, 1]) kit.part(strip(p, q, w * 0.5, 0.0008, s > 0 ? 0.42 : Math.PI - 0.42), col.getHex(), MAT.leaf, null, { hull: false });
      p = q;
    }
  }
  if (!low) for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + la;
    const c = new IcosahedronGeometry(0.0022 * ts, 1);
    T(c, { x: top[0] + Math.cos(a) * 0.0024 * ts, y: top[1] - 0.003 * ts, z: top[2] + Math.sin(a) * 0.0024 * ts });
    kit.part(c, 0x7a5a32, MAT.plain, null, { hull: false });
  }
}

/** A saguaro cactus: a ribbed column, one or two arms, sometimes a flower. */
function cactus(kit, rnd, t, { S, low }) {
  const ts = (S.tree.h / 0.038) * t.s * 0.85;
  const H = 0.026 * ts, r = 0.0042 * ts;
  const green = C(0x4f9a4a), dark = C(0x3a7a3c);
  const ribbedAt = (cx, cz) => (x, y, z, o) => o.copy(green).lerp(dark, 0.5 + 0.5 * Math.cos(Math.atan2(z - cz, x - cx) * 8));
  kit.part(T(new CylinderGeometry(r * 0.92, r, H, low ? 6 : 12), { y: H / 2 }), ribbedAt(0, 0), MAT.leaf, null, { ink: 0x2f6a34, w: 0.8 });
  kit.part(T(new SphereGeometry(r * 0.92, low ? 6 : 12, 4, 0, TAU, 0, Math.PI / 2), { y: H }), ribbedAt(0, 0), MAT.leaf, null, { hull: false });
  const arms = low ? 1 : 1 + (rnd() < 0.6 ? 1 : 0);
  for (let k = 0; k < arms; k++) {
    const a = rnd() * 0.6 + (k ? Math.PI : 0);
    const y0 = H * (0.38 + rnd() * 0.18), out = 0.0068 * ts, up = 0.0085 * ts * (0.8 + rnd() * 0.4), ar = r * 0.62;
    const cx = Math.cos(a) * out, cz = Math.sin(a) * out;
    rod(kit, [0, y0, 0], [cx, y0, cz], ar, ar, green.getHex(), low ? 5 : 8, MAT.leaf, null, { hull: false });
    kit.part(T(new CylinderGeometry(ar * 0.95, ar, up, low ? 5 : 8), { x: cx, y: y0 + up / 2, z: cz }), ribbedAt(cx, cz), MAT.leaf, null, { ink: 0x2f6a34, w: 0.7 });
    kit.part(T(new SphereGeometry(ar * 0.95, low ? 5 : 8, 4, 0, TAU, 0, Math.PI / 2), { x: cx, y: y0 + up, z: cz }), green.getHex(), MAT.leaf, null, { hull: false });
    kit.part(T(new SphereGeometry(ar, low ? 5 : 8, 4), { x: cx, y: y0, z: cz }), green.getHex(), MAT.leaf, null, { hull: false });
  }
  if (!low && rnd() < 0.5) kit.part(T(new IcosahedronGeometry(0.0018 * ts, 0), { y: H + r * 0.85 }), 0xff6f91, MAT.plain, null, { hull: false });
}

/** spherize for a non-indexed geometry (pine tiers) */
function spherizeNI(g, c, k) { return spherize(g, c, k); }

// ---------------------------------------------------------------- the dock

/** Planks over stringers and posts, a lamp at the far end; level 4: wider, with a landing across its end. */
export function dock(kit, rnd, { from, to, width, groundY, groundAt, seaAt, big, S }) {
  const len = to - from;
  const n = Math.round(len / 0.0085);
  const y = groundY - 0.0008;
  for (let i = 0; i < n; i++) {
    const z = from + (i + 0.5) * (len / n);
    kit.box(width, 0.0026, (len / n) * 0.93, { y, z }, WOOD[i % 2], MAT.wood, (xx, yy, zz) => [zz * 3 + i * 0.37, xx], { hull: false });
  }
  // (the one long board under the planks also carries the deck's outline)
  kit.box(width * 0.98, 0.0016, len, { y: y - 0.0022, z: (from + to) / 2 }, POST, MAT.wood, UV.woodAlong, { ink: WOOD[0] });
  const ends = [[from, to]];
  if (big) {
    // a landing across the end
    const lw = width * 2.4, ld = 0.034;
    for (let i = 0; i < 4; i++) kit.box(lw, 0.0026, ld / 4 * 0.92, { y, z: to + (i + 0.5) * (ld / 4) }, WOOD[i % 2], MAT.wood, (xx, yy, zz) => [xx * 3, zz], { hull: false });
    kit.box(lw * 0.99, 0.0016, ld, { y: y - 0.0022, z: to + ld / 2 }, POST, MAT.wood, UV.woodAlong, { ink: WOOD[0] });
    for (const sx of [-lw / 2 + 0.003, lw / 2 - 0.003]) for (const sz of [to + 0.004, to + ld - 0.004]) ends.push([sz, sx]);
  }
  const posts = [];
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 0.0026);
    kit.box(0.0034, 0.0044, len, { x, y: groundY - 0.0045, z: (from + to) / 2 }, POST, MAT.wood, UV.woodAlong, { hull: false });
    const start = from + 0.016;
    const np = Math.max(1, Math.round((to - 0.004 - start) / 0.016));
    for (let i = 0; i <= np; i++) posts.push([x, start + ((to - 0.004 - start) * i) / np]);
  }
  if (big) for (const [z, x] of ends.slice(1)) posts.push([x, z]);
  for (const [x, z] of posts) {
    const top = groundY - 0.004;
    const bottom = Math.min(groundAt(z), seaAt(z)) - 0.006;
    if (top - bottom < 0.004) continue;
    kit.cyl(0.0026, 0.0028, top - bottom, { x, y: (top + bottom) / 2, z }, POST, 8, MAT.wood, (xx, yy, zz) => [Math.atan2(zz, xx), yy * 3], { ink: POST, w: 0.9 });
  }
  // a lamp at the far corner
  const lx = width / 2 - 0.0035, lz = to - 0.004;
  const lh = S.lamp * 0.75;
  kit.cyl(0.0012, 0.0015, lh, { x: lx, y: groundY + lh / 2, z: lz }, POST, 8, MAT.plain, null, { ink: POST, w: 0.8 });
  kit.glow(0.0052, 0.006, 0.0052, { x: lx, y: groundY + lh + 0.003, z: lz }, 0xf6dc94, 2);
  kit.cone(0.0048, 0.004, { x: lx, y: groundY + lh + 0.008, z: lz, yaw: Math.PI / 4 }, 0x4766d0, 4, MAT.plain, null, { ink: 0x4766d0, w: 0.8 });
  return [lx, groundY + lh + 0.003, lz];
}

// ---------------------------------------------------------------- rocks

export function boulder(kit, rnd, rad, { rock = false } = {}) {
  const g = lumpy(rnd, rad, rad < 0.0045 ? 0 : 1, 6, rock ? 0.32 : 0.3);
  if (rock) g.scale(1.25, 0.9 + rnd() * 0.5, 0.8); else g.scale(1, 0.7, 1);
  paint(g, rock ? 0xffffff : (x, y, z, out) => out.set(0xe3d2bd).multiplyScalar(0.9 + 0.1 * clamp01(y / rad + 0.5)));
  tag(g, rock ? MAT.rock : MAT.boulder);
  return kit.add(g, { ink: rock ? 0xc9a88e : 0xe3d2bd, w: 0.9 });
}

// ---------------------------------------------------------------- level 1–2

export function campfire(kit, rnd) {
  // A village hearth with a stepped stone curb and two slatted settles facing the embers.
  const stone = 0x70767d, wood = 0xb58051, iron = 0x47535b;
  kit.cyl(0.0107, 0.0115, 0.0025, { y: 0.00125 }, stone, 10, MAT.stone, UV.stone, { hull: false });
  kit.cyl(0.0088, 0.0095, 0.0021, { y: 0.00315 }, 0x463a36, 10, MAT.boulder, null, { hull: false });
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10, h = 0.0028 + rnd() * 0.0013;
    kit.box(0.0061, h, 0.0033, { x: Math.sin(a) * 0.0099, y: 0.0022 + h / 2, z: Math.cos(a) * 0.0099, yaw: a },
      i % 3 === 0 ? 0xb5967d : 0x958c83, MAT.stone, UV.stone, { hull: false });
  }
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    kit.cyl(0.00135, 0.00165, 0.0104, { x: 0.0029 * Math.sin(a), y: 0.0079, z: 0.0029 * Math.cos(a), rx: -0.57, yaw: a },
      i % 2 ? 0x574034 : 0x78513c, 7, MAT.bark, UV.bark, { hull: false });
    kit.glassGeo(new IcosahedronGeometry(0.00135, 0), { x: Math.cos(a) * 0.0054, y: 0.00435, z: Math.sin(a) * 0.0054, sy: 0.66 }, 0xf26732, 4);
  }
  for (const [x, z, r, h, tilt] of [[0, 0, 0.004, 0.015, -0.16], [-0.003, 0.001, 0.0024, 0.009, 0.29], [0.003, -0.001, 0.0023, 0.011, -0.30]]) {
    const flame = new ConeGeometry(r, h, 8, 4);
    const vertices = flame.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const t = vertices.getY(i) / h + 0.5;
      vertices.setX(i, vertices.getX(i) + r * (1.45 * t * t - 0.80 * Math.sin(t * Math.PI)));
    }
    kit.glassGeo(flame, { x, y: 0.0043 + h / 2, z, rz: tilt }, x === 0 ? 0xffa548 : 0xef7137, 3);
  }
  for (const side of [-1, 1]) {
    const x = side * 0.0160, z = side * 0.0041;
    for (const end of [-1, 1]) kit.box(0.0053, 0.0045, 0.0038, { x, y: 0.00225, z: z + end * 0.0075 }, stone, MAT.stone, UV.stone, { hull: false });
    for (let j = 0; j < 3; j++) kit.box(0.00165, 0.00135, 0.0202, { x: x + (j - 1) * 0.00187, y: 0.0050, z }, wood, MAT.wood, UV.woodAlong, { hull: false });
    for (const end of [-1, 1]) kit.box(0.0011, 0.0097, 0.00125, { x: x + side * 0.0029, y: 0.00555, z: z + end * 0.0081 }, iron, MAT.plain, null, { hull: false });
    kit.box(0.0018, 0.0034, 0.0213, { x: x + side * 0.0031, y: 0.0095, z }, 0x98704f, MAT.wood, UV.woodAlong, { hull: false });
  }
  return [0, 0.009, 0];
}

export function well(kit, S) {
  const r = 0.0105, h = 0.013;
  kit.cyl(r, r * 1.04, h, { y: h / 2 }, STONE, 12, MAT.stone, UV.stone, { ink: STONE2 });
  kit.cyl(r * 0.78, r * 0.78, 0.001, { y: h - 0.0018 }, 0x26407a, 12, MAT.plain, null, { hull: false });
  kit.cyl(r * 1.08, r * 1.08, 0.0018, { y: h }, STONE2, 12, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  const ph = S.person * 0.95;
  for (const s of [-1, 1]) kit.box(0.0022, ph, 0.0022, { x: s * r * 0.92, y: ph / 2 }, POST, MAT.wood, UV.wood, { ink: POST, w: 0.7 });
  kit.cyl(0.0011, 0.0011, r * 1.9, { rz: Math.PI / 2, y: ph * 0.72 }, POST, 6, MAT.wood, UV.bark, { ink: POST, w: 0.6 });
  for (const s of [1, -1]) {
    const roof = new BoxGeometry(r * 2.5, 0.0018, r * 1.3);
    T(roof, { rx: s * 0.62, y: ph + 0.0038, z: s * r * 0.52 });
    kit.part(roof, 0xc2553d, MAT.roof, (x, y, z) => [x, z], { ink: 0xc2553d, lines: true });
  }
  kit.cyl(0.0024, 0.002, 0.0034, { x: r * 0.3, y: ph * 0.52 }, 0x9b6a4c, 8, MAT.wood, UV.bark, { ink: 0x9b6a4c, w: 0.6 });
}

/** A fence along a polyline (local x/z), posts every ~0.012, two rails. */
export function fence(kit, pts, S, color = 0xcaa173) {
  const H = S.rail;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 0.012));
    for (let k = 0; k <= n; k++) {
      if (i > 0 && k === 0) continue;
      const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
      kit.box(0.0022, H, 0.0022, { x, y: H / 2, z }, color, MAT.wood, UV.wood, { ink: color, w: 0.6 });
    }
    const yaw = Math.atan2(bx - ax, bz - az);
    for (const y of [H * 0.45, H * 0.85]) kit.box(0.0012, 0.0016, len, { x: (ax + bx) / 2, y, z: (az + bz) / 2, yaw }, color, MAT.wood, UV.woodAlong, { ink: color, w: 0.5 });
  }
}

/** A small fenced pen with a haystack and a woodpile (level 2). */
export function pen(kit, rnd, S) {
  const w = 0.05, d = 0.036;
  fence(kit, [[-w / 2 + 0.012, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [w / 2 - 0.012, d / 2]], S);
  const hay = new SphereGeometry(0.009, 10, 6, 0, TAU, 0, Math.PI / 2);
  T(hay, { sy: 0.95, x: -0.01, z: -0.004 });
  kit.part(hay, 0xe8c25e, MAT.wood, (x, y) => [x * 4, y * 9], { ink: 0xc8a040 });
  for (let i = 0; i < 6; i++) kit.cyl(0.0018, 0.0018, 0.012, { rz: Math.PI / 2, x: 0.012, y: 0.0018 + Math.floor(i / 3) * 0.0032, z: -0.006 + (i % 3) * 0.0036 + (i >= 3 ? 0.0018 : 0) }, 0x9b6a4c, 6, MAT.bark, UV.bark, { ink: 0x9b6a4c, w: 0.5 });
}

/** Boards laid across a path (level 2): along the segment a → b, half width hw. */
export function boardwalk(kit, a, b, hw, rnd) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.floor(len / 0.0072));
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    kit.box(hw * 2 * (0.92 + rnd() * 0.12), 0.0014, 0.0058, { x: a[0] + (b[0] - a[0]) * t, y: 0.0006, z: a[1] + (b[1] - a[1]) * t, yaw: yaw + (rnd() - 0.5) * 0.08 }, WOOD[i % 2], MAT.wood, (x, y, z) => [x * 3 + i, z], { hull: false });
  }
}

// ---------------------------------------------------------------- level 3

export function lamp(kit, S) {
  const h = S.lamp;
  kit.cyl(0.0013, 0.0017, h, { y: h / 2 }, 0x3e4554, 8, MAT.plain, null, { ink: 0x3e4554, w: 0.7 });
  kit.cyl(0.0028, 0.0034, 0.003, { y: 0.0015 }, 0x3e4554, 8, MAT.plain, null, { hull: false });
  kit.box(0.0062, 0.0016, 0.0062, { y: h + 0.0002 }, 0x3e4554, MAT.plain, null, { hull: false });
  kit.glow(0.005, 0.0062, 0.005, { y: h + 0.004 }, 0xf6dc94, 1);
  kit.cone(0.0052, 0.0042, { y: h + 0.0092, yaw: Math.PI / 4 }, 0x3e4554, 4, MAT.plain, null, { ink: 0x3e4554, w: 0.7 });
  return [0, h + 0.004, 0];
}

/** A vegetable garden (its soil is painted by the ground mask): rows of cabbages and carrot tops, a low fence. */
export function garden(kit, rnd, S, w, d) {
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const z = -d / 2 + ((r + 0.5) / rows) * d;
    const n = Math.max(3, Math.floor(w / 0.011));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) / n) * w;
      if (r === 1) {
        for (let k = 0; k < 3; k++) kit.box(0.0007, 0.005, 0.0016, { x: x + (k - 1) * 0.0014, y: 0.0025, z, rz: (k - 1) * 0.3 }, 0x4f9e45, MAT.plain, null, { hull: false });
        kit.cone(0.0012, 0.0022, { x, y: 0.0008, z, rx: Math.PI }, 0xf08a3c, 5, MAT.plain, null, { hull: false });
      } else {
        const g = lumpy(rnd, 0.0034, 1, 6, 0.3);
        g.scale(1, 0.75, 1);
        g.translate(x, 0.0024, z);
        kit.add(tag(paint(g, r ? 0x8fcf6a : 0x6fb85a), MAT.leaf), { ink: 0x4f9e45, w: 0.6 });
      }
    }
  }
  const m = 0.006;
  fence(kit, [[-w / 2 - m + 0.014, d / 2 + m], [-w / 2 - m, d / 2 + m], [-w / 2 - m, -d / 2 - m], [w / 2 + m, -d / 2 - m], [w / 2 + m, d / 2 + m], [w / 2 + m - 0.014, d / 2 + m]], { rail: S.rail * 0.6 }, 0xe9dcc4);
}

export function windmill(kit, rnd, S, roofC, sails = true) {
  const H = S.person * 2.3, r0 = 0.0165, r1 = 0.0115;
  const overview = !kit.out.hull;
  const hy = H - 0.004, hz = r1 + 0.006;
  if (overview) {
    kit.cyl(r1, r0, H, { y: H / 2 }, 0xf6efe2, 8, MAT.wall, UV.wall);
    kit.cyl(0.01765, 0.017, 0.0022, { y: H * 0.48 }, POST, 8, MAT.wood);
    kit.cone(r1 * 1.3, 0.024, { y: H + 0.012 }, roofC, 8, MAT.roof);
    kit.box(S.door.w * 0.62, S.door.h * 0.77, 0.0014, { y: S.door.h * 0.385, z: r0 }, 0x638889, MAT.wood);
    kit.pane(0.0054, 0.0068, { y: H * 0.66, z: r0 + (r1 - r0) * 0.66 + 0.001 }, 0xa4c6c8, 1);
  } else {
    kit.cyl(r1, r0, H, { y: H / 2 }, 0xf6efe2, 10, MAT.wall, (x, y, z) => [Math.atan2(z, x) * 0.02, y], { ink: 0xb9b2cf, lines: true });
    kit.cyl(r0 * 1.04, r0 * 1.06, 0.004, { y: 0.002 }, STONE2, 10, MAT.stone, UV.stone, { hull: false });
    // A timber curb carries the rotating cap above the white masonry tower.
    kit.cyl(r1 * 1.29, r1 * 1.18, 0.0034, { y: H - 0.0004 }, POST, 10, MAT.wood, UV.wood, { hull: false });
    kit.cyl(r1 * 0.84, r1 * 1.28, 0.010, { y: H + 0.0059 }, roofC, 10, MAT.roof, UV.wall, { ink: roofC });
    kit.cone(r1 * 0.86, 0.013, { y: H + 0.0171 }, roofC, 10, MAT.roof, UV.wall, { ink: roofC });
    const deckY = H * 0.48, deckR = 0.01765;
    kit.cyl(deckR, deckR * 0.93, 0.0021, { y: deckY }, POST, 10, MAT.wood, UV.wood, { hull: false });
    // The balcony opens behind the turning sails. Corbels end in the wall below the deck.
    for (let i = 0; i < 8; i++) {
      const a = 0.75 + i * (TAU - 1.5) / 7, sn = Math.sin(a), cs = Math.cos(a);
      const p = [sn * deckR, deckY + 0.0064, cs * deckR];
      kit.beam([sn * 0.014, deckY - 0.006, cs * 0.014], [sn * deckR, deckY, cs * deckR], 0.0013, POST, MAT.wood, { hull: false });
      kit.beam([p[0], deckY, p[2]], p, 0.00085, POST, MAT.wood, { hull: false });
      if (i < 7) {
        const b = a + (TAU - 1.5) / 7;
        kit.beam(p, [Math.sin(b) * deckR, p[1], Math.cos(b) * deckR], 0.0009, POST, MAT.wood, { hull: false });
      }
    }
    const dw = S.door.w * 0.62, dh = S.door.h * 0.77;
    kit.box(dw + 0.0028, dh + 0.0018, 0.0034, { y: dh / 2, z: r0 - 0.0011 }, POST, MAT.wood, UV.wood, { hull: false });
    kit.box(dw, dh, 0.002, { y: dh / 2, z: r0 + 0.0001 }, 0x638889, MAT.wood, UV.wood, { hull: false });
    for (const y of [dh * 0.26, dh * 0.76]) kit.box(dw * 0.85, 0.0011, 0.0007, { y, z: r0 + 0.0013 }, POST, MAT.plain, null, { hull: false });
    for (const [a, y] of [[0, H * 0.66], [1.55, H * 0.53], [-1.55, H * 0.53]]) {
      const r = r0 + (r1 - r0) * y / H, sn = Math.sin(a), cs = Math.cos(a);
      kit.box(0.0075, 0.0092, 0.0018, { x: sn * r, y, z: cs * r, yaw: a }, POST, MAT.wood, UV.wood, { hull: false });
      kit.pane(0.0054, 0.0068, { x: sn * (r + 0.0011), y, z: cs * (r + 0.0011), yaw: a }, 0xa4c6c8, 1);
    }
  }
  // The low model carries stationary canvas at the same bearing as the animated sails.
  // Stationary bearing closes the gap between the moving axle and the cap.
  kit.cyl(0.0042, 0.0038, 0.009, { rx: Math.PI / 2, y: hy, z: hz - 0.0035 }, POST, 10, MAT.wood, UV.wood, { hull: false });
  if (!sails) return [0, hy, hz];
  kit.cyl(0.003, 0.003, 0.006, { rx: Math.PI / 2, y: hy, z: hz }, 0x7d5c4a, 8, MAT.wood, null, { ink: POST, w: 0.7 });
  const L = S.person * 1.35;
  const turn = 0.35 + rnd() * 0.5;
  for (let i = 0; i < 4; i++) {
    const a = turn + (i * Math.PI) / 2;
    const arm = new BoxGeometry(0.0018, L, 0.0016);
    arm.translate(0, L / 2, 0); arm.rotateZ(a); arm.translate(0, hy, hz + 0.004);
    kit.part(arm, 0x7d5c4a, MAT.wood, UV.wood, { ink: POST, w: 0.6 });
    const sail = new BoxGeometry(0.009, L * 0.78, 0.0007);
    sail.translate(0.0055, L * 0.56, 0); sail.rotateZ(a); sail.translate(0, hy, hz + 0.0048);
    kit.part(sail, 0xfdf8ee, MAT.wall, (x, y) => [x * 6, y * 3], { ink: 0xc9c1d9, w: 0.6 });
    const tip = new BoxGeometry(0.0093, L * 0.072, 0.00085);
    tip.translate(0.0055, L * 0.91, 0.0003); tip.rotateZ(a); tip.translate(0, hy, hz + 0.0048);
    kit.part(tip, 0xab5347, MAT.plain, null, { hull: false });
  }
  return [0, hy, hz];
}

// ---------------------------------------------------------------- level 4

/** The fountain at the plaza's centre; returns where a flag pole can stand on it. */
export function fountain(kit, S) {
  const R = 0.02;
  kit.cyl(R, R * 1.04, 0.007, { y: 0.0035 }, STONE, 20, MAT.stone, UV.stone, { ink: STONE2 });
  kit.cyl(R * 0.86, R * 0.86, 0.001, { y: 0.0062 }, 0x6cc7e8, 20, MAT.pond, null, { hull: false });
  kit.cyl(0.0034, 0.0042, 0.018, { y: 0.009 }, STONE, 10, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  kit.cyl(0.0085, 0.004, 0.004, { y: 0.019 }, STONE, 14, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  kit.cyl(0.0072, 0.0072, 0.0008, { y: 0.0209 }, 0x8fdcf2, 14, MAT.pond, null, { hull: false });
  // falling water: pale sheets from the bowl into the basin
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    kit.box(0.0034, 0.013, 0.0005, { x: Math.cos(a) * 0.0088, y: 0.0135, z: Math.sin(a) * 0.0088, yaw: -a + Math.PI / 2 }, 0xd6f3ff, MAT.plain, null, { hull: false });
  }
  return [0, 0.0215, 0];
}

/** A market stall: counter, posts, a striped canopy, goods. */
export function stall(kit, rnd, S, accent) {
  const w = 0.03, d = 0.016, ch = S.person * 0.4, ph = S.person * 1.45;
  kit.box(w, ch, d, { y: ch / 2 }, 0xcb9f6c, MAT.wood, UV.wood, { ink: 0xcb9f6c, lines: true });
  kit.box(w + 0.002, 0.0016, d + 0.002, { y: ch + 0.0008 }, 0xd9ae7a, MAT.wood, UV.wood, { hull: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0016, ph, 0.0016, { x: sx * (w / 2 - 0.001), y: ph / 2, z: sz * (d / 2 - 0.001) }, POST, MAT.wood, UV.wood, { ink: POST, w: 0.5 });
  const canopy = new BoxGeometry(w + 0.008, 0.0016, d + 0.012);
  T(canopy, { rx: -0.28, y: ph + 0.002, z: 0.002 });
  const a = C(accent), white = C(0xfff8ef);
  kit.part(canopy, (x, y, z, o) => o.copy(Math.floor((x + w) / 0.005) % 2 ? a : white), MAT.plain, null, { ink: accent, lines: true });
  const goods = [0xff6b5b, 0xffc83d, 0x8fd35a, 0xffa94d, 0xb983ff];
  for (let i = 0; i < 7; i++) {
    const g = new IcosahedronGeometry(0.0022 + rnd() * 0.0006, 1);
    g.translate(-w / 2 + 0.004 + (i % 4) * 0.0072, ch + 0.0035 + Math.floor(i / 4) * 0.002, (i >= 4 ? -0.002 : 0.003));
    kit.part(g, goods[(i + Math.floor(rnd() * 5)) % goods.length], MAT.plain, null, { hull: false });
  }
}

// ---------------------------------------------------------------- level 5–6

export function lighthouse(kit, S) {
  const H = S.person * 2.6, r0 = 0.0135, r1 = 0.0095;
  const dark = 0x3e5059, red = 0xbc4e42, cream = 0xf1e8d2;
  if (!kit.out.hull) {
    // A continuous banded shell shares its rings and has no hidden caps between courses.
    const seg = 8, n = 5, pos = [], idx = [], colors = [];
    for (let j = 0; j < n; j++) {
      const c = C(j % 2 ? red : cream);
      for (let level = j; level <= j + 1; level++) for (let i = 0; i < seg; i++) {
        const f = level / n, a = i * TAU / seg, r = r0 + (r1 - r0) * f;
        pos.push(r * Math.sin(a), f * H, r * Math.cos(a)); colors.push(c.r, c.g, c.b);
      }
      for (let i = 0; i < seg; i++) {
        const first = 2 * seg * j, k = first + i, b = first + (i + 1) % seg;
        idx.push(k, b, k + seg, b, b + seg, k + seg);
      }
    }
    const shell = new BufferGeometry();
    shell.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); shell.setIndex(idx);
    kit.part(shell, cream, MAT.wall).setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    kit.cyl(0.01455, r1, 0.0035, { y: H }, dark, 8, MAT.plain);
    kit.glow(r1 * 1.35, 0.0092, r1 * 1.35, { y: H + 0.009 }, 0xffce80, 4);
    kit.cone(r1 * 1.22, 0.009, { y: H + 0.0195 }, red, 8, MAT.roof);
    return [0, H + 0.009, 0];
  }
  // Taper each masonry course separately so the red bands have a clean painted edge.
  const rAt = f => r0 + (r1 - r0) * f;
  for (let i = 0; i < 5; i++) kit.cyl(rAt((i + 1) / 5), rAt(i / 5), H / 5, { y: H * (i + 0.5) / 5 },
    i % 2 ? red : cream, 14, MAT.wall, UV.wall, { hull: false });
  kit.cyl(r0 * 1.04, r0 * 1.08, 0.0054, { y: 0.0027 }, STONE2, 12, MAT.stone, UV.stone, { hull: false });
  const gallery = 0.01455, deckY = H + 0.001, lightY = H + 0.009;
  kit.cyl(gallery, r1, 0.004, { y: H - 0.001 }, dark, 12, MAT.plain, null, { hull: false });
  kit.cyl(gallery, gallery, 0.0015, { y: deckY }, dark, 12, MAT.plain, null, { hull: false });
  for (let i = 0; i < 10; i++) {
    const a = i * TAU / 10, b = (i + 1) * TAU / 10, rr = gallery * 0.95;
    const foot = [rr * Math.cos(a), deckY, rr * Math.sin(a)], top = [foot[0], deckY + 0.0058, foot[2]];
    kit.beam(foot, top, 0.00065, dark, MAT.plain, { hull: false });
    kit.beam(top, [rr * Math.cos(b), top[1], rr * Math.sin(b)], 0.00068, dark, MAT.plain, { hull: false });
  }
  const cage = r1 * 0.87;
  kit.cyl(cage, cage * 1.08, 0.003, { y: deckY + 0.002 }, cream, 8, MAT.plain, null, { hull: false });
  kit.glassGeo(new CylinderGeometry(cage * 0.71, cage * 0.71, 0.0092, 10), { y: lightY }, 0xffce80, 4);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    kit.box(0.0008, 0.010, 0.0008, { x: Math.sin(a) * cage, y: lightY, z: Math.cos(a) * cage }, dark, MAT.plain, null, { hull: false });
  }
  kit.cyl(r1 * 1.20, r1 * 1.20, 0.0015, { y: lightY + 0.0055 }, dark, 10, MAT.plain, null, { hull: false });
  kit.cone(r1 * 1.22, 0.009, { y: lightY + 0.0105 }, red, 10, MAT.roof, UV.wall, { ink: red });
  const dw = S.door.w * 0.62, dh = S.door.h * 0.71;
  kit.box(dw + 0.002, dh + 0.0015, 0.0033, { y: dh / 2, z: r0 - 0.0013 }, STONE2, MAT.stone, UV.stone, { hull: false });
  kit.box(dw, dh, 0.002, { y: dh / 2, z: r0 }, dark, MAT.wood, UV.wood, { hull: false });
  for (const [a, f] of [[0, 0.48], [1.45, 0.68], [-1.2, 0.79]]) {
    const r = rAt(f);
    kit.box(0.005, 0.008, 0.0014, { x: Math.sin(a) * r, y: H * f, z: Math.cos(a) * r, yaw: a }, dark, MAT.plain, null, { hull: false });
    kit.pane(0.0035, 0.006, { x: Math.sin(a) * (r + 0.00085), y: H * f, z: Math.cos(a) * (r + 0.00085), yaw: a }, 0xaad1d3, 1);
  }
  return [0, lightY, 0];
}

export function clockTower(kit, S, roofC) {
  const w = 0.026, H = S.person * 3.2;
  kit.box(w, H, w, { y: H / 2 }, 0xefe6d6, MAT.stone, (x, y, z) => [x + z, y * 0.7], { ink: 0xb9b2cf, lines: true });
  kit.box(w + 0.003, 0.004, w + 0.003, { y: H * 0.62 }, STONE2, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  kit.box(w + 0.003, 0.003, w + 0.003, { y: H }, STONE2, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a);
    const at = (dz, dy) => ({ x: s * (w / 2 + dz), y: H * 0.8 + dy, z: c * (w / 2 + dz), yaw: a });
    kit.cyl(0.0085, 0.0085, 0.0016, { ...at(0.0008, 0), rx: Math.PI / 2 }, 0xfffdf5, 20, MAT.plain, null, { ink: 0x8a84a8, w: 0.7 });
    // hands at ten past ten
    for (const [len, ang, th] of [[0.0062, 0.52, 0.0009], [0.0045, -0.95, 0.0011]]) {
      const hand = new BoxGeometry(th, len, 0.0007);
      hand.translate(0, len / 2 - 0.0006, 0);
      hand.rotateZ(ang);
      const p = at(0.0019, 0);
      hand.rotateY(a);
      hand.translate(p.x, p.y, p.z);
      kit.part(hand, 0x2e3466, MAT.plain, null, { hull: false });
    }
    kit.pane(0.006, 0.01, at(0.0008, -H * 0.42), 0xa8dcf7, 1);
  }
  kit.cone(w * 0.84, 0.03, { y: H + 0.017, yaw: Math.PI / 4 }, roofC, 4, MAT.roof, (x, y, z) => [x + z, -y], { ink: roofC, lines: true });
  kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: w / 2 + 0.0008 }, 0x8a5c44, MAT.wood, (x, y) => [y * 0.2, x * 3], { hull: false });
}

export function tallTower(kit, S, roofC) {
  const H = S.person * 5.4, r = 0.0175;
  const wall = C(0xf1ebe0), band = C(0xd7cfe2);
  const g = new CylinderGeometry(r * 0.86, r, H, 8, 10);
  T(g, { y: H / 2 });
  kit.part(g, (x, y, z, o) => o.copy(Math.floor(y / (H / 10)) % 3 === 2 ? band : wall), MAT.stone, (x, y, z) => [Math.atan2(z, x) * 0.025, y * 0.8], { ink: 0xa8a0c0, lines: true });
  for (let f = 1; f < 8; f++) {
    const y = (f / 8.5) * H;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + f * 0.4;
      const rr = r * (1 - 0.14 * (y / H)) + 0.0008;
      kit.pane(0.0046, 0.008, { x: Math.sin(a) * rr, y, z: Math.cos(a) * rr, yaw: a }, 0xa8dcf7, 1);
    }
  }
  kit.cyl(r * 1.05, r * 0.95, 0.006, { y: H + 0.003 }, STONE2, 8, MAT.stone, UV.stone, { ink: STONE2, w: 0.7 });
  kit.cone(r * 0.95, 0.055, { y: H + 0.0335 }, roofC, 8, MAT.roof, (x, y, z) => [Math.atan2(z, x) * 0.02, -y], { ink: roofC, lines: true });
  kit.cyl(0.0006, 0.0006, 0.014, { y: H + 0.067 }, 0xf2c45c, 4, MAT.plain, null, { hull: false });
  kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: r - 0.0004 }, 0x8a5c44, MAT.wood, (x, y) => [y * 0.2, x * 3], { hull: false });
}

/** A harbour crane: lattice tower, a jib reaching out along +Z over the water, a hook on a cable. */
export function crane(kit, S, reach) {
  const H = S.person * 2.4, w = 0.008;
  const steel = 0xe0a63a;
  kit.box(w * 1.8, 0.004, w * 1.8, { y: 0.002 }, 0x5d6675, MAT.plain, null, { ink: 0x5d6675, w: 0.7 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0016, H, 0.0016, { x: sx * w / 2, y: H / 2, z: sz * w / 2 }, steel, MAT.plain, null, { ink: steel, w: 0.5 });
  for (let k = 0; k < 6; k++) {
    const y0 = (k / 6) * H, y1 = ((k + 1) / 6) * H;
    for (const [a, b] of [[[-w / 2, y0, w / 2], [w / 2, y1, w / 2]], [[w / 2, y0, -w / 2], [-w / 2, y1, -w / 2]], [[w / 2, y0, w / 2], [w / 2, y1, -w / 2]], [[-w / 2, y0, -w / 2], [-w / 2, y1, w / 2]]]) kit.beam(a, b, 0.0009, steel, MAT.plain, { hull: false });
  }
  kit.box(0.011, 0.008, 0.011, { y: H + 0.004 }, 0xf2f0ea, MAT.wall, UV.wall, { ink: 0xa8a0c0, lines: true });
  kit.pane(0.006, 0.004, { y: H + 0.005, z: 0.0058 }, 0xa8dcf7, 1);
  kit.box(0.003, 0.003, reach + 0.02, { y: H + 0.0095, z: (reach - 0.02) / 2 }, steel, MAT.plain, null, { ink: steel, w: 0.6 });
  kit.box(0.009, 0.006, 0.008, { y: H + 0.0085, z: -0.018 }, 0x5d6675, MAT.plain, null, { ink: 0x5d6675, w: 0.6 });
  kit.box(0.0005, H * 0.55, 0.0005, { y: H + 0.0095 - H * 0.275, z: reach - 0.004 }, 0x3e4554, MAT.plain, null, { hull: false });
  kit.box(0.003, 0.004, 0.003, { y: H + 0.0095 - H * 0.55, z: reach - 0.004 }, 0x3e4554, MAT.plain, null, { hull: false });
}

// ---------------------------------------------------------------- bridges, pond, mounds

/**
 * A bridge between two points on land (island-local, at the walkable height y) over water or a pond:
 * planks across, two railings, posts down to `bottomAt(x, z)`. stone: an arched stone bridge.
 */
export function bridge(kit, a, b, { y, width, bottomAt, stone = false, S, arch = 0.006 }) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const ux = dx / len, uz = dz / len, px = uz, pz = -ux;
  const yAt = (t) => y + arch * Math.sin(Math.PI * t) - 0.0006;
  const n = Math.max(2, Math.round(len / (stone ? 0.008 : 0.0072)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const t0 = i / n, t1 = (i + 1) / n;
    const pitch = Math.atan2(yAt(t1) - yAt(t0), len / n);
    const g = new BoxGeometry(width, stone ? 0.004 : 0.0024, (len / n) * (stone ? 1.02 : 0.92));
    T(g, { rx: -pitch, yaw, x: a[0] + dx * t, y: yAt(t) - (stone ? 0.0014 : 0), z: a[1] + dz * t });
    kit.part(g, stone ? STONE : WOOD[i % 2], stone ? MAT.stone : MAT.wood, (xx, yy, zz) => [xx * 3 + zz * 3 + i * 0.37, yy], { hull: false });
  }
  // the outline of the whole deck, and the railings
  const rh = S.rail * 0.9;
  for (const side of [-1, 1]) {
    const sx = px * side * (width / 2 - 0.0012), sz = pz * side * (width / 2 - 0.0012);
    const posts = Math.max(2, Math.round(len / 0.014));
    for (let k = 0; k <= posts; k++) {
      const t = k / posts;
      kit.box(stone ? 0.003 : 0.0018, rh, stone ? 0.003 : 0.0018, { x: a[0] + dx * t + sx, y: yAt(t) + rh / 2, z: a[1] + dz * t + sz, yaw }, stone ? STONE2 : POST, stone ? MAT.stone : MAT.wood, UV.wood, { ink: stone ? STONE2 : POST, w: 0.5 });
    }
    for (let k = 0; k < posts; k++) {
      const t0 = k / posts, t1 = (k + 1) / posts;
      kit.beam([a[0] + dx * t0 + sx, yAt(t0) + rh, a[1] + dz * t0 + sz], [a[0] + dx * t1 + sx, yAt(t1) + rh, a[1] + dz * t1 + sz], stone ? 0.0026 : 0.0014, stone ? STONE2 : 0xcaa173, stone ? MAT.stone : MAT.wood, { w: 0.5 });
    }
  }
  // supports
  const nPost = stone ? 1 : Math.max(1, Math.round(len / 0.03));
  for (let k = 1; k <= nPost; k++) {
    const t = stone ? 0.5 : k / (nPost + 1);
    const x = a[0] + dx * t, z = a[1] + dz * t;
    const top = yAt(t) - 0.002, bot = bottomAt(x, z) - 0.004;
    if (top - bot < 0.003) continue;
    if (stone) kit.box(width * 0.7, top - bot, 0.008, { x, y: (top + bot) / 2, z, yaw }, STONE2, MAT.stone, UV.stone, { ink: STONE2 });
    else for (const side of [-1, 1]) kit.cyl(0.0018, 0.002, top - bot, { x: x + px * side * (width / 2 - 0.002), y: (top + bot) / 2, z: z + pz * side * (width / 2 - 0.002) }, POST, 6, MAT.wood, UV.bark, { ink: POST, w: 0.6 });
  }
}

/** A grassy mound (hills): a smooth dome of radius rad, height h, its base sunk a little. */
export function mound(rad, h, biomeK, NA = 28, low = false) {
  const rings = [];
  const fracs = low ? [0, 0.42, 0.78, 1.02] : [0, 0.2, 0.4, 0.6, 0.78, 0.92, 1.02];
  for (const f of fracs) rings.push({ p: (a) => [Math.cos(a) * rad * f, -0.0015 + h * Math.pow(Math.max(0, 1 - f * f), 0.9), Math.sin(a) * rad * f], uv: () => [-1, -1] });
  return lathe(rings, NA, MAT.grass + biomeK);
}

/** Leaf cards, tuft blades and flowers as one double-sided alpha-tested geometry (position, normal, uv, color, aMat, aUv). */
export function cardGeometry(rnd, cardList, tufts, flowers, groundY, tuftCols, litter = []) {
  const pos = [], nrm = [], uv = [], col = [], anc = [];
  const v = new Vector3(), ax = new Vector3(), ay = new Vector3(), nn = new Vector3(), rv = new Vector3();
  // (each vertex remembers the object it bends with on the planet: a tree's cards tilt with the tree)
  let an = null;
  const push1 = (p, n, u, c) => { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); uv.push(u[0], u[1]); col.push(c.r, c.g, c.b); if (an) anc.push(an[0], an[1], an[2]); else anc.push(NaN, NaN, NaN); };
  for (const k of cardList) {
    an = k.anchor ?? null;
    nn.set(k.d[0], k.d[1], k.d[2]).lerp(rv.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), 0.5).normalize();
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
  an = null;
  const OPAQUE = [0.985, 0.015], up = [0, 1, 0];
  for (const [x, z] of tufts) {
    const nb = 4 + Math.floor(rnd() * 3);
    for (let b = 0; b < nb; b++) {
      const a = rnd() * TAU, off = rnd() * 0.0018;
      const bx = x + Math.cos(a) * off, bz = z + Math.sin(a) * off;
      const hgt = 0.003 + rnd() * 0.0028, wdt = 0.0008 + rnd() * 0.0004;
      const lean = a + (rnd() - 0.5) * 0.8, lk = 0.35 + rnd() * 0.35;
      const sx = (-Math.sin(a) * wdt) / 2, sz = (Math.cos(a) * wdt) / 2;
      const tip = [bx + Math.cos(lean) * hgt * lk, groundY + hgt, bz + Math.sin(lean) * hgt * lk];
      const c0 = tuftCols[0].clone().lerp(tuftCols[1], 0.15), c1 = tuftCols[0].clone().lerp(tuftCols[1], 0.85 + rnd() * 0.15);
      push1([bx - sx, groundY - 0.0002, bz - sz], up, OPAQUE, c0);
      push1([bx + sx, groundY - 0.0002, bz + sz], up, OPAQUE, c0);
      push1(tip, up, OPAQUE, c1);
    }
  }
  for (const [x, z, petalHex] of flowers) {
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, d = rnd() * 0.005;
      const fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d, fy = groundY + 0.0022 + rnd() * 0.0016;
      const petal = C(petalHex), stem = tuftCols[0].clone().lerp(tuftCols[1], 0.4);
      push1([fx - 0.0002, groundY, fz], up, OPAQUE, stem); push1([fx + 0.0002, groundY, fz], up, OPAQUE, stem); push1([fx, fy, fz], up, OPAQUE, stem);
      const R = 0.0013 + rnd() * 0.0004, rot = rnd() * TAU;
      for (let k = 0; k < 5; k++) {
        const a0 = rot + (k / 5) * TAU, a1 = a0 + (TAU / 5) * 0.5, a2 = a0 + TAU / 5;
        push1([fx, fy, fz], up, OPAQUE, petal);
        push1([fx + Math.cos(a1) * R, fy + 0.0002, fz + Math.sin(a1) * R], up, OPAQUE, petal);
        push1([fx + Math.cos(a0) * R * 0.55, fy + 0.0001, fz + Math.sin(a0) * R * 0.55], up, OPAQUE, petal);
        push1([fx, fy, fz], up, OPAQUE, petal);
        push1([fx + Math.cos(a2) * R * 0.55, fy + 0.0001, fz + Math.sin(a2) * R * 0.55], up, OPAQUE, petal);
        push1([fx + Math.cos(a1) * R, fy + 0.0002, fz + Math.sin(a1) * R], up, OPAQUE, petal);
      }
    }
  }
  // fallen leaves (autumn), petals (sakura): little flat diamonds on the ground
  for (const [x, z, hex] of litter) {
    const c = C(hex), r = 0.0016 + rnd() * 0.0009, a = rnd() * TAU, y = groundY + 0.0003 + rnd() * 0.0003;
    const ca = Math.cos(a), sa = Math.sin(a);
    const P = (u, v) => [x + u * ca - v * sa, y, z + u * sa + v * ca];
    const q = [P(-r, 0), P(0, -r * 0.55), P(r, 0), P(0, r * 0.55)];
    for (const i of [0, 1, 2, 0, 2, 3]) push1(q[i], up, OPAQUE, c);
  }
  if (!pos.length) return null;
  const g = new BufferGeometry();
  const n = pos.length / 3;
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(n).fill(MAT.card), 1));
  g.setAttribute("aUv", new BufferAttribute(new Float32Array(n * 2), 2));
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(new BufferAttribute(idx, 1));
  g.userData.anchors = new Float32Array(anc);
  return g;
}

export { ConeGeometry };

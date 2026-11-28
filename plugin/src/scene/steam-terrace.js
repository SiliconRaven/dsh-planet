/**
 * 蒸汽工坊 homes: Victorian brick town houses (houses.js HOUSE_STYLES.steampunk / LOW_HOMES.steampunk).
 * Red or dark brick, white-framed sash windows, a bay window, a slate / zinc / copper mansard roof
 * with dormers, chimney stacks on the party walls with their pots (one smokes), a stuccoed porch
 * with two steps up to the door and a cast-iron balcony on it. Three kinds take turns along a street
 * (h.variant % 3), and every other three put the bay on the other side:
 *
 *   0  double-fronted   a bay either side of the porch, stone quoins, a dormer over each bay (one in
 *                       the middle on a narrow house), the balcony on the porch
 *   1  tall bay         one bay rising two storeys under its own little hipped roof, darker brick,
 *                       cast-iron balconettes at the windows across from it
 *   2  gothic gable     polychrome brick (cream bands), a pointed brick gable rising through the
 *                       mansard over the bay with a lancet window, balconettes across from it
 *
 * The house contract (houses.js): its own frame, +Z the front, y = 0 the ground; the door centred on
 * x = 0 in the front wall at z = d / 2, at least S.door; returns { door, top, glow, chimney }. The
 * main wall stands back from the lot's front line by the depth of the bay and the porch, which come
 * forward to it; only the two steps and the door lamp reach past it (like any doorstep). Nothing is
 * wider than the lot or reaches past its back.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color } from "three";
import { MAT, T } from "./geo.js";
import { UV } from "./kit.js";
import { mix, sashGlass } from "./house-parts.js";

const SNOW = 0xf4f8fd, PANE = 0xa8d2e6, WHITE = 0xf2eee4, STONE = 0xd7cbae, IRON = 0x34383d, POT = 0xb4643f, RED_BRICK = 0xa5472f;
export const TERRACE_SNOW = SNOW;
const hexOf = (c) => new Color(c).getHex();
const thin = { hull: false };
const brickUv = (x, y, z) => [x + z, y * 1.2];

/** a colour nudged by up to ±k in lightness (two houses on one island are never quite the same brick) */
function vary(hex, rnd, k = 0.05) {
  const c = new Color(hex), hsl = {};
  c.getHSL(hsl);
  c.setHSL((hsl.h + (rnd() - 0.5) * 0.02 + 1) % 1, Math.min(1, hsl.s * (0.94 + rnd() * 0.12)), Math.min(0.92, Math.max(0.06, hsl.l + (rnd() - 0.5) * 2 * k)));
  return c.getHex();
}

export const TERRACE_KINDS = ["double-fronted", "tall-bay", "gothic-gable"];
/** The kind (0 double-fronted, 1 tall bay, 2 gothic gable) and the bay's side for h.variant. */
export function terraceKind(variant = 0) {
  const v = Math.abs(Math.round(variant)) || 0;
  return { kind: v % 3, hand: Math.floor(v / 3) % 2 ? -1 : 1 };
}

function brickOf(pal, kind) {
  const base = mix(hexOf(pal.wall ?? 0x8c6b4f), RED_BRICK, 0.55);
  return kind === 1 ? mix(base, 0x3a2a26, 0.32) : kind === 2 ? mix(base, 0xb85a3a, 0.25) : base;
}

/** Push triangle a b c into v, turned so that it faces along `out`. */
function faceTri(v, a, b, c, out) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
  const n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) v.push(...a, ...c, ...b);
  else v.push(...a, ...b, ...c);
}
const solid = (kit, v, col, mat, uv, opt) => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return kit.part(g, col, mat, uv, opt);
};

/**
 * A vertical prism: a convex plan [[x, z], …] from y0 to y1, its sides facing out, a lid on top.
 * (each triangle is turned to face away from the plan's centre, whichever way the plan runs)
 */
function vprism(kit, plan, y0, y1, col, mat = MAT.plain, uv = null, opt = {}) {
  const cx = plan.reduce((s, p) => s + p[0], 0) / plan.length, cz = plan.reduce((s, p) => s + p[1], 0) / plan.length;
  const v = [];
  for (let i = 0; i < plan.length; i++) {
    const [ax, az] = plan[i], [bx, bz] = plan[(i + 1) % plan.length];
    const out = [(ax + bx) / 2 - cx, 0, (az + bz) / 2 - cz];
    faceTri(v, [ax, y0, az], [bx, y0, bz], [bx, y1, bz], out);
    faceTri(v, [ax, y0, az], [bx, y1, bz], [ax, y1, az], out);
  }
  for (let i = 1; i < plan.length - 1; i++) faceTri(v, [plan[0][0], y1, plan[0][1]], [plan[i][0], y1, plan[i][1]], [plan[i + 1][0], y1, plan[i + 1][1]], [0, 1, 0]);
  return solid(kit, v, col, mat, uv, opt);
}

/**
 * A lean-to (pent) roof on a bay's plan [back-left, back-right, front-right, front-left]: the back edge
 * against the wall `rise` higher than the front; the two side triangles close it.
 */
function pentRoof(kit, plan, y, rise, col, opt) {
  const [p0, p1, p2, p3] = plan, hi = (p) => [p[0], y + rise, p[1]], lo = (p) => [p[0], y, p[1]], v = [];
  const up = [0, 1, 0.3], right = Math.sign(p1[0] - p0[0]) || 1;
  faceTri(v, hi(p0), hi(p1), lo(p2), up);
  faceTri(v, hi(p0), lo(p2), lo(p3), up);
  faceTri(v, lo(p1), lo(p2), hi(p1), [right, 0, 0]);
  faceTri(v, lo(p0), hi(p0), lo(p3), [-right, 0, 0]);
  return solid(kit, v, col, MAT.roof, (x, yy, z) => [x * 1.2, (yy + z) * 1.2], opt);
}

/** A rectangular frustum (the mansard's slopes, a hipped roof): w0 × d0 at y, w1 × d1 at y + h, centred on (x, z). */
function frustum(kit, x, z, y, w0, d0, w1, d1, h, col, opt = {}) {
  const a = [x - w0 / 2, x + w0 / 2, z - d0 / 2, z + d0 / 2], b = [x - w1 / 2, x + w1 / 2, z - d1 / 2, z + d1 / 2], y1 = y + h, v = [];
  const quad = (p, q, r, s) => v.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad([a[0], y, a[3]], [a[1], y, a[3]], [b[1], y1, b[3]], [b[0], y1, b[3]]);
  quad([a[1], y, a[2]], [a[0], y, a[2]], [b[0], y1, b[2]], [b[1], y1, b[2]]);
  quad([a[1], y, a[3]], [a[1], y, a[2]], [b[1], y1, b[2]], [b[1], y1, b[3]]);
  quad([a[0], y, a[2]], [a[0], y, a[3]], [b[0], y1, b[3]], [b[0], y1, b[2]]);
  if (opt.lid !== false && w1 > 1e-6 && d1 > 1e-6) quad([b[0], y1, b[3]], [b[1], y1, b[3]], [b[1], y1, b[2]], [b[0], y1, b[2]]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  const { lid, ...rest } = opt;
  return kit.part(g, col, MAT.roof, (px, py, pz) => [px + pz, py * 1.3], { ink: col, ...rest });
}

/** A gable (a triangle w wide and `rise` high, `depth` thick) standing at (x, y, z), turned yaw. */
function gablePrism(kit, w, rise, depth, at, col, mat, uv, opt) {
  const hw = w / 2, f = depth / 2, p = [[-hw, 0], [hw, 0], [0, rise]], v = [];
  for (const i of [0, 1, 2]) v.push(p[i][0], p[i][1], f);
  for (const i of [0, 2, 1]) v.push(p[i][0], p[i][1], -f);
  for (const [i, j] of [[1, 2], [2, 0]]) v.push(p[i][0], p[i][1], f, p[i][0], p[i][1], -f, p[j][0], p[j][1], -f, p[i][0], p[i][1], f, p[j][0], p[j][1], -f, p[j][0], p[j][1], f);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  return kit.part(T(g, at), col, mat, uv, opt);
}

/** A white-framed sash window (two over two) on the wall facing yaw at (x, y centre, z on the wall face). */
function sash(kit, q, x, y, z, w, h, yaw, rnd, { lit, lintel = STONE, sill = STONE } = {}) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (out, dy = 0) => ({ x: x + s * out, y: y + dy, z: z + c * out, yaw });
  kit.box(w + q * 0.07, h + q * 0.07, q * 0.03, at(q * 0.015), WHITE, MAT.plain, null, thin);
  sashGlass(kit.pane(w, h, at(q * 0.034), PANE, lit ?? (rnd() < 0.8 ? 1 : 0)), 0.2 + 0.1 * rnd());
  kit.box(w, q * 0.032, q * 0.03, at(q * 0.045, h * 0.04), WHITE, MAT.plain, null, thin);
  kit.box(q * 0.024, h, q * 0.022, at(q * 0.044), WHITE, MAT.plain, null, thin);
  if (lintel) kit.box(w + q * 0.17, q * 0.075, q * 0.07, at(q * 0.035, h / 2 + q * 0.07), lintel, MAT.stone, UV.stone, thin);
  if (sill) kit.box(w + q * 0.16, q * 0.05, q * 0.12, at(q * 0.06, -h / 2 - q * 0.06), sill, MAT.plain, null, thin);
}

/** A cast-iron railing w wide and rh high standing `depth` out from a wall facing yaw: a floor plate, rails, posts. */
function railing(kit, q, x, y, z, w, rh, yaw, iron, depth, posts = 4) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (out, dy, across = 0) => ({ x: x + s * out + c * across, y: y + dy, z: z + c * out - s * across, yaw });
  kit.box(w, q * 0.035, depth, at(depth / 2, q * 0.0175), iron, MAT.plain, null, thin);
  kit.box(w + q * 0.02, q * 0.03, q * 0.03, at(depth - q * 0.015, rh), iron, MAT.plain, null, thin);
  kit.box(w, q * 0.018, q * 0.018, at(depth - q * 0.015, rh * 0.45), iron, MAT.plain, null, thin);
  for (let i = 0; i <= posts; i++) kit.box(q * 0.022, rh, q * 0.022, at(depth - q * 0.015, rh / 2, w * (i / posts - 0.5)), iron, MAT.plain, null, thin);
}

/** The house's plan, shared by the model and its overview. */
function layout(S, h) {
  const q = S.person, W = h.w, D = h.d, H = S.storey * h.floors, k = 1 + 0.16 * (h.floors - 1);
  // the walls stand in from the lot's sides and back by the eaves' overhang, back from its front by the bay
  const Wb = W - q * 0.12, rec = q * 0.32, zw = D / 2 - rec, zb = -D / 2 + q * 0.06, Db = zw - zb, zc = (zw + zb) / 2;
  const dw = S.door.w, dh = S.door.h, pw = dw + q * 0.1;
  const rh = q * 1.02 * k, y0 = H + q * 0.095, hl = rh * 0.72, il = Math.min(q * 0.13, hl * 0.2);
  const iu = (Db - 2 * il) * 0.32;
  // the room either side of the porch, and a bay in it: canted where there is room, square where not
  const span = Wb / 2 - q * 0.06 - pw / 2 - q * 0.05;
  const bayX = pw / 2 + q * 0.05 + span / 2;
  return { q, W, Wb, D, H, k, rec, zw, zb, zc, Db, dw, dh, pw, rh, y0, hl, il, iu, span, bayX, canted: span >= q * 0.76, stackTop: y0 + rh + q * 0.4 };
}

/** The bay window's plan on side s (±1), from the wall to the lot's front line. */
function bayPlan(L, s) {
  const { bayX, span, zw, D, canted, rec } = L, half = span / 2, cheek = canted ? Math.min(rec * 0.8, half * 0.45) : 0;
  const x0 = s * bayX - half, x1 = s * bayX + half;
  return { plan: [[x0, zw - 0.0006], [x1, zw - 0.0006], [x1 - cheek, D / 2], [x0 + cheek, D / 2]], x0, x1, cheek, front: half * 2 - 2 * cheek };
}

/** Victorian brick town house, 1–4 storeys. */
export function steamTerrace(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const { kind, hand } = terraceKind(h.variant);
  const L = layout(S, h), { q, W, Wb, D, H, rec, zw, zb, zc, Db, dw, dh, pw, rh, y0, hl, il, iu } = L, ST = S.storey;
  const brick = vary(brickOf(pal, kind), rnd, 0.035), brickInk = mix(brick, 0x000000, 0.42);
  const roofC = vary(hexOf(pal.roof ?? 0x4b4e55), rnd, 0.03), roofTop = snow ? SNOW : roofC;
  const iron = mix(hexOf(pal.roof ?? 0x4b4e55), IRON, 0.7), brass = hexOf(pal.trim ?? 0xc9a24a);
  const doorC = vary(mix(hexOf(pal.accent ?? 0x3d6e7a), [0x2f5a3c, 0x6e2a2a, 0x23344f][kind], 0.25), rnd, 0.04);
  const stucco = mix(STONE, 0xf4efe2, 0.4);
  const bayOn = (s) => kind === 0 || s === hand;
  const wh = q * 0.78, ww = q * 0.4;
  // the brick walls on a dark plinth, stone string courses at the floors, the cornice and its gutter
  kit.box(Wb, H, Db, { y: H / 2, z: zc }, brick, MAT.stone, brickUv, { ink: brickInk, lines: true });
  kit.box(Wb + 0.0016, q * 0.09, Db + 0.0016, { y: q * 0.045, z: zc }, mix(brick, 0x1c1614, 0.45), MAT.stone, UV.stone, thin);
  for (let f = 1; f < floors; f++) kit.box(Wb + 0.0016, q * 0.06, Db + 0.0016, { y: f * ST, z: zc }, STONE, MAT.plain, null, thin);
  if (kind === 2) for (let f = 0; f < floors; f++) for (const dy of [0.3, 0.84]) kit.box(Wb + 0.0008, q * 0.045, Db + 0.0008, { y: f * ST + ST * dy, z: zc }, 0xe8d6ae, MAT.plain, null, thin);
  kit.box(Wb + q * 0.1, q * 0.095, Db + q * 0.1, { y: H + q * 0.047, z: zc }, STONE, MAT.plain, null, { ink: STONE });
  kit.box(Wb + q * 0.1, q * 0.04, q * 0.06, { y: H + q * 0.08, z: zw + q * 0.06 }, iron, MAT.plain, null, thin);
  if (kind === 0) for (const sx of [-1, 1]) for (let f = 0; f < floors; f++) for (let i = 0; i < 3; i++) {
    // stone quoins up the front corners, long and short in turn
    const long = (i + f) % 2 === 0, y = f * ST + ST * (i + 0.5) / 3;
    kit.box(long ? q * 0.24 : q * 0.15, ST / 3 - q * 0.03, q * 0.035, { x: sx * (Wb / 2 - (long ? q * 0.12 : q * 0.075)), y, z: zw + q * 0.012 }, STONE, MAT.stone, UV.stone, thin);
  }

  // ---------------------------------------------------------------- the mansard and its dormers
  frustum(kit, 0, zc, y0, Wb + q * 0.12, Db + q * 0.12, Wb - 2 * il, Db - 2 * il, hl, roofC, { lid: false });
  const wt = Wb - 2 * il - 2 * iu * 0.6, dt = Db - 2 * il - 2 * iu;
  frustum(kit, 0, zc, y0 + hl, Wb - 2 * il, Db - 2 * il, wt, dt, rh - hl, roofTop, { ink: roofC });
  const top0 = y0 + rh;
  kit.box(wt - q * 0.05, q * 0.08, q * 0.04, { y: top0 + q * 0.04, z: zc }, iron, MAT.plain, null, thin);
  for (const sx of [-1, 1]) kit.cyl(q * 0.012, q * 0.03, q * 0.2, { x: sx * (wt / 2 - q * 0.05), y: top0 + q * 0.1, z: zc }, brass, 5, MAT.plain, null, thin);
  /** a dormer on the front slope over x: a box in the roof's colour, a white-framed window, a pediment */
  const dormer = (x, w) => {
    const dH = hl * 0.74, dD = il + q * 0.13, zf0 = zw + q * 0.03, yb = y0 + q * 0.01;
    kit.box(w, dH, dD, { x, y: yb + dH / 2, z: zf0 - dD / 2 }, roofC, MAT.plain, null, { ink: roofC });
    sash(kit, q, x, yb + dH * 0.47, zf0, w * 0.6, dH * 0.6, 0, rnd, { lintel: null, sill: null });
    gablePrism(kit, w + q * 0.06, w * 0.32, dD + q * 0.04, { x, y: yb + dH, z: zf0 - dD / 2 }, roofTop, MAT.plain, null, { ink: roofC });
    kit.box(w + q * 0.06, q * 0.05, q * 0.05, { x, y: yb + dH, z: zf0 + q * 0.005 }, WHITE, MAT.plain, null, thin);
  };
  const dW = q * 0.52;
  if (kind === 0) {
    if (W > q * 2.3) for (const s of [-1, 1]) dormer(s * L.bayX, dW);
    else dormer(0, dW);
  } else dormer(-hand * L.bayX, kind === 2 ? dW * 0.9 : dW);

  // ---------------------------------------------------------------- the chimney stacks on the party walls
  const sw = q * 0.21, sd = q * 0.46, sz = zc - Db * 0.1;
  let chimney = null, top = top0 + q * 0.2;
  for (const s of [-1, 1]) {
    if (kind === 2 && s === hand) continue;
    const x = s * (Wb / 2 + q * 0.06 - sw / 2 - q * 0.03), y1 = L.stackTop - (kind === 1 && s === hand ? q * 0.12 : 0);
    kit.box(sw, y1 - (y0 - q * 0.05), sd, { x, y: (y1 + y0 - q * 0.05) / 2, z: sz }, brick, MAT.stone, (xx, y, z) => [z * 1.5, y * 1.2], { ink: brickInk });
    kit.box(sw + q * 0.06, q * 0.07, sd + q * 0.06, { x, y: y1 + q * 0.035, z: sz }, STONE, MAT.plain, null, thin);
    for (let i = 0; i < 3; i++) {
      const pz = sz + (i - 1) * sd * 0.3, ph = q * (0.15 + 0.03 * ((i + kind) % 2));
      kit.cyl(q * 0.04, q * 0.05, ph, { x, y: y1 + q * 0.07 + ph / 2, z: pz }, POT, 6, MAT.plain, null, thin);
      if (!chimney && i === 1 && s === -hand) chimney = [x, y1 + q * 0.07 + ph + q * 0.02, pz];
      top = Math.max(top, y1 + q * 0.07 + ph);
    }
  }

  // ---------------------------------------------------------------- the porch, the door and its steps
  const fz = D / 2, ph = ST + q * 0.02;
  kit.box(pw, ph, rec + 0.0006, { y: ph / 2, z: zw + rec / 2 - 0.0003 }, stucco, MAT.plain, null, { ink: mix(stucco, 0x000000, 0.4) });
  for (const s of [-1, 1]) kit.box(q * 0.075, dh + q * 0.05, q * 0.03, { x: s * (dw / 2 + q * 0.04), y: (dh + q * 0.05) / 2, z: fz + q * 0.012 }, WHITE, MAT.plain, null, thin);
  kit.box(pw + q * 0.1, q * 0.075, rec + q * 0.06, { y: ph, z: zw + rec / 2 + q * 0.01 }, STONE, MAT.plain, null, { ink: STONE });
  kit.box(dw + q * 0.13, q * 0.05, q * 0.04, { y: dh + q * 0.03, z: fz + q * 0.015 }, WHITE, MAT.plain, null, thin);
  sashGlass(kit.pane(dw * 0.92, q * 0.17, { y: dh + q * 0.15, z: fz + 0.0007 }, PANE, 1), 0.3, 0.4, 0.2);
  kit.box(dw, dh, q * 0.03, { y: dh / 2, z: fz - q * 0.012 }, doorC, MAT.wood, UV.wood, thin);
  for (const s of [-1, 1]) for (const [fy, fh] of [[0.28, 0.36], [0.72, 0.38]]) kit.box(dw * 0.34, dh * fh, q * 0.016, { x: s * dw * 0.22, y: dh * fy, z: fz + q * 0.004 }, mix(doorC, 0xffffff, 0.1), MAT.plain, null, thin);
  kit.box(q * 0.06, q * 0.06, q * 0.03, { y: dh * 0.62, z: fz + q * 0.01 }, brass, MAT.plain, null, thin);
  kit.box(q * 0.16, q * 0.03, q * 0.02, { y: dh * 0.48, z: fz + q * 0.008 }, brass, MAT.plain, null, thin);
  // (two treads: the door's foot sits behind the upper one)
  kit.box(pw + q * 0.18, q * 0.055, q * 0.21, { y: q * 0.0275, z: fz + q * 0.105 }, mix(STONE, 0x9a948a, 0.3), MAT.stone, UV.stone, thin);
  kit.box(pw - q * 0.02, q * 0.11, q * 0.105, { y: q * 0.055, z: fz + q * 0.0525 }, STONE, MAT.stone, UV.stone, thin);
  const lx = pw / 2 + q * 0.12, glow = [lx, dh * 0.86, fz + q * 0.08];
  kit.box(q * 0.03, q * 0.03, q * 0.1, { x: lx, y: dh * 0.95, z: fz + q * 0.03 }, iron, MAT.plain, null, thin);
  kit.glow(q * 0.07, q * 0.1, q * 0.07, { x: glow[0], y: glow[1], z: glow[2] }, 0xf6dc94, 1);
  kit.box(q * 0.09, q * 0.025, q * 0.09, { x: lx, y: dh * 0.86 + q * 0.06, z: fz + q * 0.08 }, iron, MAT.plain, null, thin);
  // the balcony on the porch roof (double-fronted, gothic), a French window onto it
  if (floors > 1 && kind !== 1) railing(kit, q, 0, ph + q * 0.04, zw, pw, S.rail * 0.7, 0, iron, rec, 5);

  // ---------------------------------------------------------------- the bays
  for (const s of [-1, 1]) {
    if (!bayOn(s)) continue;
    const B = bayPlan(L, s), tall = kind === 1 && floors > 1, bh = tall ? ST * 2 - q * 0.12 : ST * 0.88, mz = (zw + D / 2) / 2;
    vprism(kit, B.plan, 0, bh, brick, MAT.stone, brickUv, { ink: brickInk });
    for (let f = 0; f < (tall ? 2 : 1); f++) {
      const yc = f * ST + S.sill + wh / 2 - q * 0.05;
      sash(kit, q, s * L.bayX, yc, D / 2, Math.min(ww * 1.3, B.front - q * 0.12), wh, 0, rnd);
      // (the canted bay's cheeks: a narrow light each, facing out to the side and the street)
      if (B.cheek > q * 0.06) for (const e of [-1, 1]) {
        const ax = e < 0 ? B.x0 : B.x1, yaw = Math.atan2(e * rec, B.cheek);
        sash(kit, q, ax - e * B.cheek / 2, yc, mz, Math.max((Math.hypot(B.cheek, rec) - q * 0.1) * 0.7, q * 0.06), wh, yaw, rnd, { lintel: null, sill: null });
      }
    }
    // the bay's top: a stone cornice, then a lean-to lead roof against the wall, or a little hipped
    // roof on the tall bay; a stone plinth at its foot
    const grow = (k) => B.plan.map(([x, z]) => [s * L.bayX + (x - s * L.bayX) * k, Math.min(D / 2 + q * 0.02, mz + (z - mz) * (k + 0.05))]);
    vprism(kit, grow(1.05), bh, bh + q * 0.07, STONE, MAT.plain, null, thin);
    vprism(kit, grow(1.03), 0, q * 0.12, STONE, MAT.stone, UV.stone, thin);
    if (tall) {
      const wB = L.span + q * 0.04, dB = rec + q * 0.04;
      frustum(kit, s * L.bayX, mz, bh + q * 0.07, wB, dB, Math.max(wB - dB, q * 0.05), q * 0.02, q * 0.3, roofTop, { ink: roofC });
    } else pentRoof(kit, grow(1.06), bh + q * 0.07, q * 0.2, roofTop, { ink: roofC });
  }

  // ---------------------------------------------------------------- the windows; balconettes
  for (const s of [-1, 1]) if (!bayOn(s)) sash(kit, q, s * L.bayX, S.sill + wh / 2 - q * 0.05, zw, ww * 1.1, wh, 0, rnd);
  for (let f = 1; f < floors; f++) {
    const yc = f * ST + S.sill + wh / 2;
    for (const s of [-1, 1]) {
      if (kind === 1 && s === hand && f === 1) continue;
      sash(kit, q, s * L.bayX, yc, zw, ww, wh, 0, rnd);
      if (kind !== 0 && s !== hand) railing(kit, q, s * L.bayX, f * ST + S.sill - q * 0.08, zw, ww + q * 0.2, S.rail * 0.55, 0, iron, q * 0.13, 4);
    }
    if (f === 1 && kind !== 1) sash(kit, q, 0, f * ST + q * 0.06 + ST * 0.38, zw, ww * 0.95, ST * 0.76, 0, rnd, { sill: null });
    else sash(kit, q, 0, yc, zw, ww * 0.8, wh, 0, rnd);
  }
  if (kind === 2) {
    // the gothic gable over the bay: brick rising through the mansard, stone coping, a lancet window
    const x = hand * L.bayX, gw = Math.min(L.span, q * 1.05), gH = hl * 0.92, rise = gw * 0.55, gd = q * 0.22, gz = zw + q * 0.07 - gd / 2;
    kit.box(gw, gH, gd, { x, y: y0 - q * 0.02 + gH / 2, z: gz }, brick, MAT.stone, brickUv, { ink: brickInk });
    gablePrism(kit, gw, rise, gd, { x, y: y0 - q * 0.02 + gH, z: gz }, brick, MAT.stone, brickUv, { ink: brickInk });
    const slope = Math.atan2(rise, gw / 2), cl = Math.hypot(gw / 2, rise) + q * 0.08;
    for (const e of [-1, 1]) kit.box(cl, q * 0.06, gd + q * 0.03, { x: x + e * gw / 4, y: y0 - q * 0.02 + gH + rise / 2 + q * 0.03, z: gz, rz: -e * slope }, snow ? SNOW : STONE, MAT.plain, null, thin);
    kit.cyl(q * 0.012, q * 0.035, q * 0.18, { x, y: y0 - q * 0.02 + gH + rise + q * 0.1, z: gz }, STONE, 5, MAT.plain, null, thin);
    const lw = gw * 0.34, lh = gH * 0.58, ly = y0 + gH * 0.42, gf = gz + gd / 2;
    sash(kit, q, x, ly, gf, lw, lh, 0, rnd, { lintel: null });
    const tg = new BufferGeometry(), lt = [[-lw / 2 - q * 0.04, 0], [lw / 2 + q * 0.04, 0], [0, lw * 0.75]];
    tg.setAttribute("position", new BufferAttribute(new Float32Array(lt.flatMap(([a, b]) => [a, b, 0])), 3));
    tg.computeVertexNormals();
    kit.part(T(tg, { x, y: ly + lh / 2 + q * 0.035, z: gf + q * 0.02 }), STONE, MAT.plain, null, thin);
    top = Math.max(top, y0 + gH + rise + q * 0.2);
  }
  // the back: plain sashes
  for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
    sash(kit, q, s * Wb * 0.24, f * ST + S.sill + wh * 0.45, zb, ww * 0.9, wh * 0.9, Math.PI, rnd, { lintel: null, sill: null });
  }
  if (!chimney) chimney = [0, L.stackTop + q * 0.25, sz];
  return { chimney, glow, door: { z: fz + 0.0007, w: dw, h: dh, color: doorC }, top, kind };
}

/** Its overview: brick walls banded where the windows are, the mansard, porch and bays, the stacks. */
export function lowSteamTerrace(kit, S, h, pal, top) {
  const { kind, hand } = terraceKind(h.variant);
  const L = layout(S, h), { q, Wb, D, H, rec, zw, zc, Db, dw, dh, pw, rh, y0, hl, il, iu } = L, ST = S.storey;
  const brick = brickOf(pal, kind), roofC = hexOf(pal.roof ?? 0x4b4e55);
  const wc = new Color(brick), wn = new Color(mix(brick, 0x3d5a7a, 0.5));
  const box = new BoxGeometry(Wb, H, Db, 1, h.floors * 4, 1);
  box.translate(0, H / 2, zc);
  kit.part(box, (x, y, z, o) => { const f = (y / ST) % 1; o.copy(f > S.sill / ST && f < (S.sill + q * 0.78) / ST ? wn : wc); }, MAT.wall);
  frustum(kit, 0, zc, y0 - q * 0.08, Wb + q * 0.12, Db + q * 0.12, Wb - 2 * il, Db - 2 * il, hl + q * 0.08, roofC, { lid: false });
  frustum(kit, 0, zc, y0 + hl, Wb - 2 * il, Db - 2 * il, Wb - 2 * il - 2 * iu * 0.6, Db - 2 * il - 2 * iu, rh - hl, h.snow ? SNOW : roofC);
  kit.box(pw, ST, rec, { y: ST / 2, z: zw + rec / 2 }, mix(STONE, 0xf4efe2, 0.4), MAT.plain);
  kit.box(dw, dh, 0.002, { y: dh / 2, z: D / 2 + 0.001 }, hexOf(pal.accent ?? 0x3d6e7a), MAT.plain);
  for (const s of [-1, 1]) {
    if (kind !== 0 && s !== hand) {
      kit.pane(q * 0.44, q * 0.78, { x: s * L.bayX, y: S.sill + q * 0.34, z: zw + 0.0008 }, PANE, 1);
      continue;
    }
    const B = bayPlan(L, s), bh = kind === 1 && h.floors > 1 ? ST * 2 - q * 0.12 : ST * 0.88;
    kit.box(B.x1 - B.x0, bh, rec, { x: s * L.bayX, y: bh / 2, z: zw + rec / 2 }, brick, MAT.wall);
    kit.pane(B.front * 0.8, q * 0.7, { x: s * L.bayX, y: S.sill + q * 0.35, z: D / 2 + 0.0008 }, PANE, 1);
  }
  if (kind === 2) {
    const x = hand * L.bayX, gw = Math.min(L.span, q * 1.05), gH = hl * 0.92, gd = q * 0.22, gz = zw + q * 0.07 - gd / 2;
    kit.box(gw, gH, gd, { x, y: y0 - q * 0.02 + gH / 2, z: gz }, brick, MAT.wall);
    gablePrism(kit, gw, gw * 0.55, gd, { x, y: y0 - q * 0.02 + gH, z: gz }, brick, MAT.wall, null, {});
  }
  const sw = q * 0.21;
  for (const s of [-1, 1]) {
    if (kind === 2 && s === hand) continue;
    const y1 = L.stackTop + q * 0.2;
    kit.box(sw, y1 - y0 + q * 0.1, q * 0.46, { x: s * (Wb / 2 + q * 0.03 - sw / 2), y: (y1 + y0 - q * 0.1) / 2, z: zc - Db * 0.1 }, brick, MAT.wall);
  }
  for (let f = 1; f < h.floors; f++) for (const x of [-L.bayX, 0, L.bayX]) kit.pane(q * 0.4, q * 0.78, { x, y: f * ST + S.sill + q * 0.39, z: zw + 0.0008 }, PANE, 1);
  kit.pane(q * 0.3, q * 0.35, { y: y0 + hl * 0.45, z: zw + q * 0.02 }, PANE, 1);
  return { kind, top };
}

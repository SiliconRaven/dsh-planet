/**
 * 中世纪住宅（houses.js 的 HOUSE_STYLES.medieval，远景 lowMedieval）：城镇联排的三种房子——半木构山墙屋
 * （石砌底层、逐层外挑的灰泥木框架楼层、陡峭的高山墙）、石砌商人宅（阶梯山墙、山墙老虎窗、凸窗）、茅草
 * 农舍（碎石基座、白灰墙、厚茅草顶，小城用）。零件和尺寸单位见 medieval-parts.js（毫米）。
 * 一级的 croft（茅草小屋）和街道设施（medievalStreets）在下面。
 */
import { TorusGeometry } from "three";
import { MAT, T, TAU } from "./geo.js";
import { UV } from "./kit.js";
import { detail, mix, solidProfile, wallAt, windowBank } from "./house-parts.js";
import { DARK, GILT, GLASS, IRON, archBand, fromKit, gable, hip, pointed, shuttered, tones } from "./medieval-parts.js";

export const MEDIEVAL_SIZE = { w: 2.42, d: 1.74, roof: 1.32 };
export const croftSize = S => ({ w: 2.14 * S.person, d: 1.79 * S.person, h: 2.34 * S.person });

function gate(kit, S, z, stone, wood, low) {
  const q = S.person, { w, h } = S.door, r = w / 2, spring = h - r;
  const outline = [[-r, 0], [r, 0]];
  for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; outline.push([r * Math.cos(a), spring + r * Math.sin(a)]); }
  solidProfile(kit, outline, q * 0.060, { z: z + q * 0.003 }, wood, MAT.wood);
  if (!low) {
    const band = q * 0.105;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * i / 9 + 0.009, b = Math.PI * (i + 1) / 9 - 0.009, outer = r + band * (i === 4 ? 1.22 : 1);
      const point = (angle, rad) => [Math.cos(angle) * rad, spring + Math.sin(angle) * rad];
      solidProfile(kit, [point(a, r), point(a, outer), point(b, outer), point(b, r)], q * 0.112, { z }, mix(stone, i % 2 ? 0x907a64 : 0xffdfaf, 0.22), MAT.stone);
    }
    for (const s of [-1, 1]) {
      kit.box(band, spring, q * 0.105, { x: s * (r + band / 2), y: spring / 2, z }, stone, MAT.stone, UV.stone, detail);
      for (const y of [h * 0.28, h * 0.60]) kit.box(w * 0.39, q * 0.041, q * 0.024, { x: s * w * 0.235, y, z: z + q * 0.039 }, 0x534e49, MAT.plain, null, detail);
    }
    // Individual planks stop under the arch. An iron ring hangs off the central plate.
    for (const t of [-0.34, -0.17, 0.17, 0.34]) {
      const xx = w * t, plankH = spring + Math.sqrt(r * r - xx * xx) - q * 0.021;
      kit.box(q * 0.013, plankH, q * 0.011, { x: xx, y: plankH / 2, z: z + q * 0.038 }, mix(wood, 0x302b29, 0.34), MAT.wood, UV.wood, detail);
    }
    const knocker = new TorusGeometry(q * 0.060, q * 0.012, 4, 10);
    kit.part(T(knocker, { x: w * 0.16, y: h * 0.51, z: z + q * 0.058 }), 0x9b855d, MAT.plain, null, detail);
    kit.box(q * 0.058, q * 0.062, q * 0.025, { x: w * 0.16, y: h * 0.51 + q * 0.058, z: z + q * 0.055 }, 0x74644b, MAT.plain, null, detail);
    kit.box(q * 0.020, spring, q * 0.020, { y: spring / 2, z: z + q * 0.036 }, 0x45342a, MAT.plain, null, detail);
    kit.box(w + band * 2, q * 0.045, q * 0.19, { y: q * 0.0225, z: z + q * 0.065 }, stone, MAT.stone, UV.stone, detail);
  }
  return { w, h, z: z + q * 0.057, color: wood, arch: true };
}

/** Two pitches on each roof face, with a distinct bargeboard and a closed gable. */
function hallRoof(kit, S, x, z, w, d, y, rise, wall, roof, wood, snow, low, thatch = false) {
  const q = S.person, over = w * 0.043, verge = d * 0.052, half = w / 2 + over, knee = half * 0.70;
  const section = [[-half, 0], [half, 0], [knee, rise * 0.43], [0, rise], [-knee, rise * 0.43]];
  solidProfile(kit, section, d, { x, y, z }, wall, thatch ? MAT.wood : MAT.wall);
  const toes = [[half, 0], [knee, rise * 0.43], [0, rise]], thickness = q * (thatch ? 0.116 : 0.077);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    const [a, ya] = toes[i], [b, yb] = toes[i + 1], slope = Math.atan2(yb - ya, a - b);
    const line = Math.hypot(a - b, yb - ya), cx = x + s * (a + b) / 2, cy = y + (ya + yb) / 2;
    kit.box(line + q * 0.016, thickness, d + 2 * verge, { x: cx, y: cy + thickness * 0.36, z, rz: -s * slope },
      snow ? 0xe9e7dc : roof, thatch ? MAT.wood : MAT.roof, (xx, yy, zz) => thatch ? [xx * 0.35, zz * 2.5] : [zz, xx / Math.cos(slope)], detail);
    if (!low) {
      for (const end of [-1, 1]) kit.beam([x + s * a, y + ya, z + end * (d / 2 + verge)], [x + s * b, y + yb, z + end * (d / 2 + verge)], q * 0.065, wood, MAT.wood, detail);
      // Long thatch is held by cross battens; slate has a single capped lower course.
      if (thatch || i === 0) {
        const k = thatch ? 0.57 : 0.79;
        kit.box(q * 0.049, q * 0.041, d + 2 * verge, { x: x + s * (a + (b - a) * k), y: y + ya + (yb - ya) * k + thickness * 0.98, z, rz: -s * slope },
          thatch ? 0x986c43 : mix(roof, wood, 0.37), MAT.wood, UV.woodAlong, detail);
      }
    }
  }
  if (thatch && !low) for (let j = 0; j < 12; j++)for (const s of [-1, 1]) {
    const zz = z + d * ((j + 0.5) / 12 - 0.5);
    const tint = mix(roof, j % 3 === 0 ? 0xe3b66a : 0xb98c4d, j % 2 ? 0.26 : 0.55);
    kit.beam([x + s * (half + q * ((j % 3) * 0.012)), y + q * 0.038, zz], [x + s * knee, y + rise * 0.43 + q * 0.047, zz],
      q * 0.042, tint, MAT.wood, detail);
  }
  kit.box(q * 0.14, q * 0.095, d + 2 * verge + q * 0.043, { x, y: y + rise + thickness * 0.59, z }, snow ? 0xe7e5dc : wood, MAT.wood, UV.wood, detail);
}

function shutterWindow(kit, S, at, w, h, wood, v, low) {
  const q = S.person;
  windowBank(kit, S, at, w, h, wood, 0xa6b8ad, low ? 1 : 2, v + 1, low);
  if (low) return;
  for (const s of [-1, 1]) {
    const sw = w * 0.29, dx = s * (w / 2 + sw / 2 + q * 0.038);
    kit.box(sw, h * 0.99, q * 0.066, at(q * 0.036, 0, dx), mix(wood, 0xa98155, 0.32), MAT.wood, UV.wood, detail);
    for (const y of [-h * 0.28, h * 0.28]) kit.box(sw * 0.89, q * 0.029, q * 0.025, at(q * 0.081, y, dx), 0x55504b, MAT.plain, null, detail);
  }
}

// ---------------------------------------------------------------- the town houses

/**
 * The town house kinds: a half-timbered house with its tall gable to the street, each storey jettied
 * over the one below (gable); a stone merchant's house with crow-stepped gables, a wall dormer and an
 * oriel (merchant); a thatched cottage on a rubble plinth (thatch, the small houses of a young town).
 * h.tower names one; else the floors and the house's place in the row (h.variant) pick.
 */
export const HOUSE_KINDS = Object.freeze(["gable", "merchant", "thatch"]);
export function houseKind(h) {
  if (HOUSE_KINDS.includes(h.tower)) return h.tower;
  const F = Math.max(1, Math.round(h.floors ?? 1)), v = Math.abs(Math.round(h.variant ?? 0));
  if (F >= 3) return v % 3 === 1 ? "merchant" : "gable";
  if (F === 2) return HOUSE_KINDS[v % 3];
  return ["thatch", "gable", "thatch", "merchant"][v % 4];
}

/** the palette's colours for one house: limewash, timber and shutters taking turns along the street */
function houseTones(pal, snow, v) {
  const t = tones(pal, snow);
  return {
    ...t,
    plaster: mix(t.wall, [0xfbf7ee, 0xf3e2bf, 0xf2ddd2, 0xe9edeb][v % 4], 0.6),
    timber: mix(t.trim, [0x2c231e, 0x4b3324, 0x3b302b][v % 3], 0.3),
    shutter: mix(t.accent, t.trim, [0.12, 0.5, 0.3, 0.65][v % 4]),
  };
}

const rect = (w, h, y0 = 0) => [[-w / 2, y0], [w / 2, y0], [w / 2, y0 + h], [-w / 2, y0 + h]];
const LIT = (k) => (k % 4 === 3 ? 0 : 1);
/** the open shop's lamplit back room: dim brown by day, warm at night */
const SHOP = 0x7b5b3c;

/** a stone cross window (Kreuzstock) on a wall facing yaw, centred at (x, y, z) */
function crossWindow(M, x, y, z, yaw, w, h, t, lit = 1) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (o) => [x + s * o, z + c * o];
  const [fx, fz] = at(0.3), [gx, gz] = at(0.45), [mx, mz] = at(0.55);
  M.face(rect(w + 2.2, h + 2.4, -h / 2 - 1.4), fx, y, fz, yaw, t.stoneLt, { mat: MAT.stone });
  M.pane(w, h, gx, y, gz, yaw, GLASS, lit);
  M.flat(0.7, h, mx, y, mz, yaw, t.stoneLt, { mat: MAT.stone });
  M.flat(w, 0.7, mx, y + h * 0.18, mz, yaw, t.stoneLt, { mat: MAT.stone });
}

/** a diagonal timber on a wall facing yaw, from (x0, y0) to (x1, y1) along it, `out` in front of (x, z) */
function brace(M, x, z, yaw, a, b, col, w = 1.2) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), rz = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, s = Math.sin(yaw), c = Math.cos(yaw);
  M.flat(w, L, x + c * mx, my, z - s * mx, yaw, col, { rz });
}

/** the half-timbered gable house: a stone ground floor, jettied plastered storeys, a steep tall gable */
function gableHouse(M, m, t, low) {
  const { q, st, F, W, D, v, dw, dh } = m, side = v % 2 ? -1 : 1, front = D / 2;
  const wg = W * 0.74, jz = q * 0.072, js = q * 0.025, wood = t.timber;
  M.box(wg, st, D, 0, st / 2, 0, t.stone, { mat: MAT.stone, hull: !low, lines: !low, skip: ["ny"] });
  const room = wg / 2 - dw / 2 - 4;
  if (low) {
    M.face(rect(dw, dh), 0, 0, front + 0.3, 0, t.door);
    M.pane(Math.min(room - 3, q * 0.5), st * 0.3, -side * (dw / 2 + 2 + room / 2), st * 0.5, front + 0.3, 0, GLASS, 1);
  } else {
    M.box(wg + 1, 2.4, D + 1, 0, 1.2, 0, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
    // the door in its timber frame under a carved lintel
    M.face(rect(dw + 3, dh + 1.5), 0, 0, front + 0.3, 0, wood, { mat: MAT.wood });
    M.face(rect(dw, dh), 0, 0, front + 0.4, 0, t.door, { mat: MAT.wood });
    for (const x of [-dw / 6, dw / 6]) M.flat(0.5, dh, x, dh / 2, front + 0.48, 0, mix(t.door, 0x000000, 0.35));
    for (const y of [dh * 0.25, dh * 0.75]) M.flat(dw * 0.7, 0.8, -dw * 0.12, y, front + 0.52, 0, IRON, { mat: MAT.plain });
    M.box(dw + 6, 2.4, 1.6, 0, dh + 2.6, front + 0.8, wood, { mat: MAT.wood });
    // the shop window with its counter and the shutter propped up as an awning; a small window the other side
    const sw = Math.min(room - 3, q * 0.5), sx = -side * (dw / 2 + 2 + room / 2);
    if (sw > 6) {
      M.face(rect(sw + 2, st * 0.3 + 2, -st * 0.15 - 1), sx, st * 0.5, front + 0.3, 0, wood, { mat: MAT.wood });
      M.pane(sw, st * 0.3, sx, st * 0.5, front + 0.45, 0, GLASS, 1);
      M.box(sw + 2.4, 1, 4, sx, st * 0.33, front + 2, wood, { mat: MAT.wood });
      M.box(sw + 2.4, 0.8, 5.4, sx, st * 0.7, front + 2.2, t.shutter, { mat: MAT.wood, rx: -0.45 });
    }
    const ow = Math.min(q * 0.26, (room - 1.5) / 2.04);
    if (ow > 4) shuttered(M, side * (dw / 2 + 2 + room / 2), st * 0.56, front, 0, ow, ow * 1.15, { frame: wood, shutter: t.shutter, lit: LIT(v + 1) });
    for (const s of [-1, 1]) {
      M.face(rect(6, 6.6, -3.3), s * (wg / 2 + 0.3), st * 0.55, -D * 0.15, s * Math.PI / 2, t.stoneLt, { mat: MAT.stone });
      M.pane(4.4, 5, s * (wg / 2 + 0.45), st * 0.55, -D * 0.15, s * Math.PI / 2, GLASS, LIT(v + s + 2));
    }
  }
  // the storeys above, each jettied a little further over the street
  let wf = wg, zf = front;
  for (let f = 1; f < F; f++) {
    wf = wg + 2 * js * f; zf = front + jz * f;
    const y = f * st, dep = zf + front, zc = (zf - front) / 2, hw = wf / 2, z = zf + 0.35;
    M.box(wf, st, dep, 0, y + st / 2, zc, t.plaster, { mat: MAT.wall, hull: !low, skip: ["ny"] });
    if (low) {
      for (const i of [-1, 1]) M.pane(q * 0.28, st * 0.34, i * wf / 3, y + st * 0.6, zf + 0.3, 0, GLASS, 1);
      for (const s of [-1, 1]) M.pane(q * 0.28, st * 0.34, s * (hw + 0.3), y + st * 0.6, zc, s * Math.PI / 2, GLASS, 1);
      continue;
    }
    M.box(wf + 0.8, 1.8, 1.6, 0, y + 0.9, zf - 0.5, wood, { mat: MAT.wood });
    for (const x of [-hw + 0.9, hw - 0.9, -wf / 6, wf / 6]) M.flat(1.8, st, x, y + st / 2, z, 0, wood);
    M.flat(wf, 1.6, 0, y + st - 0.8, z, 0, wood);
    M.flat(wf, 1.4, 0, y + st * 0.36, z, 0, wood);
    const bw = wf / 3 - 1.8, ww = Math.min(q * 0.3, (bw - 1.2) / 2.04), wh = st * 0.34, ch = st * 0.36 - 1.4;
    for (const i of [-1, 0, 1]) {
      const x = i * wf / 3, cw = Math.min(bw - 1, ww + 5);
      shuttered(M, x, y + st * 0.62, zf, 0, ww, wh, { frame: wood, shutter: t.shutter, lit: LIT(v + f + i + 1) });
      for (const s of [-1, 1]) brace(M, 0, z + 0.05, 0, [x - s * cw / 2, y + 0.7], [x + s * cw / 2, y + 0.7 + ch], wood);
    }
    // the sides in thirds: braces in the outer two, a window over a cross in the middle one
    for (const s of [-1, 1]) {
      const x = s * (hw + 0.35), yaw = s * Math.PI / 2, a = zc + dep / 6, b = zc - dep / 6, sy = y + st * 0.36;
      for (const zz of [zf - 1, a, b, -front + 1]) M.flat(1.8, st, x, y + st / 2, zz, yaw, wood);
      M.flat(dep, 1.6, x, y + st - 0.8, zc, yaw, wood);
      M.flat(dep, 1.4, x, sy, zc, yaw, wood);
      for (const [z0, z1] of [[zf - 2, a + 1], [-front + 2, b - 1]]) brace(M, x, 0, yaw, [-s * z0, sy + 0.7], [-s * z1, y + st - 1.6], wood);
      const sw = Math.min(ww, (dep / 3 - 2.6) / 2.04), cw = dep / 3 - 2.4;
      shuttered(M, s * hw, y + st * 0.62, zc, yaw, sw, wh * 0.9, { frame: wood, shutter: t.shutter, lit: LIT(v + f + s + 3) });
      for (const k of [-1, 1]) brace(M, x + s * 0.05, 0, yaw, [-s * (zc - k * cw / 2), y + 0.7], [-s * (zc + k * cw / 2), sy - 0.7], wood);
    }
  }
  // the roof: steep, its gable jettied once more over the top storey
  const y0 = F * st, hw = wf / 2, rise = hw * 1.42, back = -front - 1.2, fr = zf + jz * 0.8, zr = (fr + back) / 2;
  let top;
  if (low) {
    M.prism([[-hw - 2, -1], [hw + 2, -1], [0, rise + 2.6]], fr - back + 2.4, 0, y0, zr, t.roof, { mat: MAT.roof });
    top = y0 + rise + 2.6;
  } else {
    top = gable(M, { x: 0, z: zr, y0, len: fr - back, span: wf, rise, ovr: 1.6, side: 1.2, th: 2.2, col: t.roof, wall: t.plaster, wallMat: MAT.wall, yaw: Math.PI / 2 });
    const z = fr + 0.35, cy = y0 + rise * 0.42;
    M.flat(wf - 1, 1.6, 0, y0 + 0.8, z, 0, wood);
    M.flat(wf * 0.58 - 2, 1.4, 0, cy, z, 0, wood);
    M.flat(1.6, rise * 0.46, 0, cy + rise * 0.23, z, 0, wood);
    for (const s of [-1, 1]) brace(M, 0, z, 0, [s * hw * 0.62, y0 + 1.6], [s * hw * 0.26, cy], wood, 1.4);
    const gw = Math.min(q * 0.24, hw * 0.3), gh = Math.min(st * 0.3, rise * 0.42 - 6);
    shuttered(M, 0, y0 + 1.6 + (cy - y0 - 1.6) / 2, fr, 0, gw, gh, { frame: wood, shutter: t.shutter, lit: LIT(v) });
    const tanS = rise / hw, bz = fr + 1.5;
    for (const s of [-1, 1]) M.beam([s * (hw + 1.8), y0 - 1.8 * tanS + 1.4, bz], [0, top + 0.4, bz], 1.5, wood);
  }
  // the chimney through the roof toward the back, the lean-to shed on one side
  const cx = side * wf * 0.22, cz = -D * 0.2, cb = y0 + rise * 0.3, ct = y0 + rise + 5;
  M.box(5, ct - cb, 5.4, cx, (cb + ct) / 2, cz, t.stone, { mat: MAT.stone, hull: !low });
  if (!low) M.box(6.4, 1.4, 6.8, cx, ct + 0.2, cz, t.stoneDk, { mat: MAT.stone });
  const mg = (W - wg) / 2 - 0.8;
  if (mg > 7) {
    const x = side * (wg / 2 + mg / 2 + 0.2), hs = st * 0.62, dd = D * 0.62, z = -D * 0.1;
    M.box(mg, hs, dd, x, hs / 2, z, mix(wood, 0x8f6c48, 0.45), { mat: MAT.wood, skip: ["ny"] });
    if (!low) {
      const a = Math.atan2(4, mg);
      M.box(Math.hypot(mg, 4), 1.2, dd + 2, x, hs + 2.4, z, t.roof, { rz: -side * a, mat: MAT.roof });
      M.box(mg - 1.6, hs * 0.48, 3.2, x, hs * 0.24, z + dd / 2 + 1.6, 0xa9875e, { mat: MAT.wood, skip: ["ny"] });
      for (let i = 0; i < 3; i++) M.flat(mg - 2.4, 0.5, x, hs * (0.1 + 0.14 * i), z + dd / 2 + 3.25, 0, 0x7d5f40);
    }
  }
  return { top: Math.max(top, ct + 0.9), chimney: [cx, ct + 0.9, cz] };
}

/** a crow-stepped gable end at x over a roof span wide and rise tall, n steps a side */
function steppedGable(M, x, y0, span, rise, col, cap, n = 5, thick = 2.6, yaw = 0) {
  const R = rise + 3.5;
  for (let i = 0; i < n; i++) {
    const hd = span / 2 * (1 - i / n) + 1.4, yb = y0 + i * R / n - 0.4, yt = y0 + (i + 1) * R / n;
    if (yaw) M.box(2 * hd, yt - yb, thick, 0, (yb + yt) / 2, x, col, { mat: MAT.stone, skip: ["ny"] });
    else M.box(thick, yt - yb, 2 * hd, x, (yb + yt) / 2, 0, col, { mat: MAT.stone, skip: ["ny"] });
  }
  if (cap != null) M.cone(1.6, 3.4, yaw ? 0 : x, y0 + R, yaw ? x : 0, cap, 4, { open: true, yaw: Math.PI / 4 });
}

/** the stone merchant's house: eaves to the street between crow-stepped gables, a wall dormer, an oriel */
function merchantHouse(M, m, t, low) {
  const { q, st, F, W, D, v, dw, dh } = m, side = v % 2 ? -1 : 1, front = D / 2;
  const wb = W * 0.84, H = F * st, rise = front * 1.2, stone = t.stone, lt = t.stoneLt;
  M.box(wb, H, D, 0, H / 2, 0, stone, { mat: MAT.stone, hull: !low, lines: !low, skip: ["ny"] });
  const hw = dw / 2, drise = hw * 0.95, spring = dh - drise, shopX = -side * wb * 0.3, shw = Math.min(wb * 0.12, 9.5);
  // (the wall dormer's own ridge, rise * 0.45 + wd * 0.45 up, runs back into the main roof before it ends)
  const wd = Math.min(wb * 0.34, 32), dd = D * 0.46, dz = front - dd / 2, dhgt = rise * 0.45;
  if (low) {
    M.prismX([[-front - 1.8, -1], [front + 1.8, -1], [0, rise + 2]], wb - 2.6, 0, H, 0, t.roof, { mat: MAT.roof });
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) M.box(2.6, (rise + 3.5) / 2 + 0.4, D * (1 - i / 2) + 2.8, s * (wb / 2 - 1.3), H + (i + 0.5) * (rise + 3.5) / 2, 0, stone, { mat: MAT.stone, skip: ["ny"] });
    M.box(wd, dhgt + wd * 0.35, dd, 0, H + (dhgt + wd * 0.35) / 2, dz, stone, { mat: MAT.stone, skip: ["ny"] });
    M.face(pointed(hw, spring, drise, 1), 0, 0, front + 0.3, 0, t.door);
    for (let f = 0; f < F; f++) for (const i of f ? [-1, 0, 1] : [1]) M.pane(7, st * 0.38, i * side * wb * 0.3, f * st + st * 0.56, front + 0.3, 0, GLASS, 1);
    M.pane(7, dhgt * 0.5, 0, H + dhgt * 0.45, front + 0.3, 0, GLASS, 1);
  } else {
    M.box(wb + 1, 3, D + 1, 0, 1.5, 0, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
    for (let f = 1; f < F; f++) M.box(wb + 0.8, 1.2, D + 0.8, 0, f * st, 0, lt, { mat: MAT.stone, skip: ["ny", "py"] });
    for (const s of [-1, 1]) M.flat(2.4, H, s * (wb / 2 - 1.2), H / 2, front + 0.3, 0, lt, { mat: MAT.stone });
    // the pointed door in its moulding, the shop's arch with the counter and the lamplit room behind
    M.face(pointed(hw, spring, drise, 3), 0, 0, front + 0.3, 0, t.door, { mat: MAT.wood });
    archBand(M, 0, 0, front + 0.36, 0, hw, hw + 2.2, spring, drise, drise + 2.4, lt, 3);
    for (const y of [dh * 0.2, dh * 0.55]) M.flat(dw * 0.8, 0.8, 0, y, front + 0.42, 0, IRON, { mat: MAT.plain });
    M.face(pointed(shw, 14, shw * 0.8, 2), shopX, 12, front + 0.3, 0, DARK);
    M.pane(shw * 1.5, 12, shopX, 19, front + 0.4, 0, SHOP, 2);
    archBand(M, shopX, 12, front + 0.36, 0, shw, shw + 1.8, 14, shw * 0.8, shw * 0.8 + 2, lt, 2);
    M.box(shw * 2 + 2, 1.2, 4, shopX, 12, front + 2, t.timber, { mat: MAT.wood });
    // the shop's sign hung from an iron bracket over the street
    M.box(0.8, 0.8, 7, shopX, st * 0.86, front + 3.5, IRON, { skip: ["nz"] });
    M.box(6, 4.4, 0.6, shopX, st * 0.86 - 3.4, front + 5.2, t.accent, { mat: MAT.wood });
    M.flat(3.4, 1, shopX, st * 0.86 - 3.4, front + 5.52, 0, GILT, { mat: MAT.plain });
    crossWindow(M, side * wb * 0.3, st * 0.56, front, 0, 8, 11, t, LIT(v + 2));
    // the storeys' windows, one each way on the sides; an oriel on the first floor
    for (let f = 1; f < F; f++) for (const i of [-1, 0, 1]) {
      if (f === 1 && i === -side) continue;
      crossWindow(M, i * wb * 0.31, f * st + st * 0.55, front, 0, 8, st * 0.4, t, LIT(v + f + i));
    }
    for (let f = 0; f < F; f++) for (const s of [-1, 1]) crossWindow(M, s * wb / 2, f * st + st * 0.55, -D * 0.1, s * Math.PI / 2, 7, st * 0.36, t, LIT(v + f + s + 1));
    if (F >= 2) {
      const ox = -side * wb * 0.31, ow = 13, oh = st * 0.62, od = 3.4, oy = st + st * 0.2;
      M.box(ow, oh, od, ox, oy + oh / 2, front + od / 2, t.plaster, { mat: MAT.wall });
      M.prismX([[0, 0], [od, 0], [0, -6]], ow, ox, oy, front, t.timber, { mat: MAT.wood });
      M.box(ow + 1.2, 0.9, od + 1.6, ox, oy + oh + 0.9, front + od / 2, t.roof, { rx: 0.32, mat: MAT.roof });
      M.pane(ow - 2.4, oh * 0.62, ox, oy + oh * 0.55, front + od + 0.05, 0, GLASS, 1);
      for (const s of [-1, 1]) M.pane(od - 1, oh * 0.62, ox + s * (ow / 2 + 0.05), oy + oh * 0.55, front + od / 2, s * Math.PI / 2, GLASS, 1);
      for (const x of [-ow / 2 + 0.6, -ow / 6, ow / 6, ow / 2 - 0.6]) M.flat(1, oh, ox + x, oy + oh / 2, front + od + 0.1, 0, t.timber);
    }
  }
  // the roof between the crow-stepped gables; the wall dormer over the door; the chimney on one gable
  if (!low) {
    gable(M, { x: 0, z: 0, y0: H, len: wb - 2.6, span: D, rise, ovr: 1.8, side: 0, th: 2, col: t.roof });
    for (const s of [-1, 1]) steppedGable(M, s * (wb / 2 - 1.3), H, D, rise, stone, lt);
    M.box(wd, dhgt + 1, dd, 0, H + (dhgt + 1) / 2 - 0.5, dz, stone, { mat: MAT.stone, hull: true });
    // (no outline on the dormer's roof: its back runs into the main roof, where an outline would show)
    gable(M, { x: 0, z: dz - 0.4, y0: H + dhgt, len: dd - 0.8, span: wd, rise: wd * 0.45, ovr: 0.8, side: 0, th: 1.6, col: t.roof, wall: stone, yaw: Math.PI / 2, hull: false });
    steppedGable(M, front - 1.1, H + dhgt, wd, wd * 0.45, stone, lt, 3, 2.2, Math.PI / 2);
    crossWindow(M, 0, H + dhgt * 0.45, front, 0, 7, dhgt * 0.5, t, LIT(v + 3));
    M.box(1.6, 1.6, 4.2, 0, H + dhgt + wd * 0.2, front + 1.6, t.timber, { mat: MAT.wood });
  }
  const cx = side * (wb / 2 - 1.3), cb = H + rise * 0.6, ct = H + rise + 9;
  M.box(4.4, ct - cb, 6, cx, (cb + ct) / 2, -front * 0.25, stone, { mat: MAT.stone, hull: !low });
  if (!low) M.box(5.4, 1.2, 7, cx, ct + 0.2, -front * 0.25, t.stoneDk, { mat: MAT.stone });
  return { top: Math.max(H + rise + 3.5 + 3.4, ct + 0.8), chimney: [cx, ct + 0.8, -front * 0.25] };
}

/** the thatched cottage: whitewashed walls on a rubble plinth under a deep bonnet of thatch */
function thatchHouse(M, m, t, low) {
  const { q, st, F, W, D, v, dw, dh } = m, side = v % 2 ? -1 : 1, front = D / 2;
  // (the storeys over the first live in the roof: a storey and a half of wall, dormers through the eaves)
  const wc = W * 0.8, dc = D * 0.86, zc = front - dc / 2, hw = st * (0.92 + 0.3 * (F - 1)), wood = t.timber;
  const ovr = 3.2, rise = (dc / 2 + ovr) * 1.25, y0 = hw - 1, y1 = y0 + rise, rl = wc * 0.2;
  M.box(wc, hw, dc, 0, hw / 2, zc, t.plaster, { mat: MAT.wall, hull: !low, skip: ["ny"] });
  hip(M, { x: 0, z: zc, y0, y1, w: wc + 2 * ovr, d: dc + 2 * ovr, rl, th: low ? 1.2 : 4.6, col: t.thatch, under: mix(t.thatch, 0x5b4628, 0.32), mat: MAT.wood, hull: !low });
  const cx = side * (wc / 2 + 3), cz = zc - dc * 0.15, ct = y1 + 3;
  M.box(6, ct, 7, cx, ct / 2, cz, t.stone, { mat: MAT.stone, hull: !low, skip: ["ny"] });
  if (low) {
    M.face(rect(dw, dh), 0, 0, front + 0.3, 0, t.door);
    for (const s of [-1, 1]) M.pane(8, 9, s * (dw / 2 + 9), st * 0.55, front + 0.3, 0, GLASS, 1);
    return { top: ct, chimney: [cx, ct, cz] };
  }
  M.box(wc + 1.2, 8, dc + 1.2, 0, 4, zc, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  // the ridge: a block-cut cap of darker straw and its roll; hazel liggers across both long slopes
  const capC = mix(t.thatch, 0x3e2f1c, 0.22), S = Math.atan2(rise, dc / 2 + ovr), a = wc / 2 + ovr;
  M.prismX([[-5.4, -3.2], [5.4, -3.2], [1.8, 0.9], [-1.8, 0.9]], 2 * rl + 7, 0, y1, zc, capC, { mat: MAT.wood });
  M.cyl(1.9, 1.9, 2 * rl + 4, 0, y1 + 1.2, zc, capC, 6, { rz: Math.PI / 2, open: true, mat: MAT.wood });
  for (const s of [-1, 1]) for (const k of [0.16, 0.74]) {
    const half = a - (a - rl) * k - 1.5, zz = zc + s * (dc / 2 + ovr) * (1 - k), yy = y0 + rise * k + 0.25;
    M.flat(2 * half, 0.9, 0, yy, zz + s * 0.2 * Math.sin(S), s > 0 ? 0 : Math.PI, mix(t.thatch, 0x2e2418, 0.4), { rx: -(Math.PI / 2 - S) });
  }
  M.box(7.2, 1.4, 8, cx, ct + 0.3, cz, t.stoneDk, { mat: MAT.stone });
  // the timber frame on the front, the plank door, small shuttered windows
  const z = front + 0.35;
  for (const x of [-wc / 2 + 0.9, wc / 2 - 0.9, -dw / 2 - 2, dw / 2 + 2]) M.flat(1.8, hw - 8, x, 8 + (hw - 8) / 2, z, 0, wood);
  M.flat(wc, 1.4, 0, hw - 1.6, z, 0, wood);
  M.flat(wc, 1.2, 0, 8.6, z, 0, wood);
  for (const s of [-1, 1]) brace(M, 0, z + 0.05, 0, [s * (wc / 2 - 2), 9.5], [s * (wc / 2 - 9), hw - 2.5], wood);
  M.face(rect(dw + 2.4, dh + 1.2), 0, 0, front + 0.4, 0, wood, { mat: MAT.wood });
  M.face(rect(dw, dh), 0, 0, front + 0.5, 0, t.door, { mat: MAT.wood });
  for (const y of [dh * 0.22, dh * 0.7]) M.flat(dw * 0.7, 0.8, -dw * 0.1, y, front + 0.6, 0, IRON, { mat: MAT.plain });
  M.box(dw + 4, 1.2, 3, 0, 0.6, front + 1.5, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  const room = wc / 2 - dw / 2 - 2.6, ww = Math.min(q * 0.24, (room - 2) / 2.04);
  for (const s of [-1, 1]) {
    shuttered(M, s * (dw / 2 + 2.6 + room / 2), st * 0.55, front, 0, ww, ww * 1.1, { frame: wood, shutter: t.shutter, lit: LIT(v + s + 1) });
    if (s !== side) shuttered(M, s * (wc / 2), st * 0.52, zc, s * Math.PI / 2, ww, ww * 1.1, { frame: wood, shutter: t.shutter, lit: LIT(v + 2) });
  }
  // the upper floor under the thatch: dormers with their own thatched hoods
  if (F > 1) for (const s of [-1, 1]) {
    const x = s * wc * 0.26, y = hw + 3, dz = front - 3;
    M.box(10, 11, 9, x, y + 5.5, dz - 4.5, t.plaster, { mat: MAT.wall, skip: ["ny"] });
    M.prism([[-7.4, -1.2], [7.4, -1.2], [0, 7]], 12, x, y + 11, dz - 5, t.thatch, { mat: MAT.wood });
    M.face(rect(7.2, 7.6, -3.8), x, y + 6.5, dz + 0.02, 0, wood, { mat: MAT.wood });
    M.pane(5.6, 6, x, y + 6.5, dz + 0.05, 0, GLASS, LIT(v + s + 2));
  }
  // a water butt by the wall, firewood under the eaves at the back
  const bx = -side * (wc / 2 + 3.6);
  M.cyl(3.4, 3, 7, bx, 3.5, zc + dc * 0.25, mix(wood, 0x8f6c48, 0.5), 8, { mat: MAT.wood });
  for (const y of [1.5, 5.6]) M.cyl(3.45, 3.45, 0.5, bx, y, zc + dc * 0.25, IRON, 8, { open: true });
  M.box(wc * 0.5, 9, 3, -side * wc * 0.12, 4.5, zc - dc / 2 - 1.5, 0xa9875e, { mat: MAT.wood, skip: ["ny"] });
  return { top: Math.max(ct + 1, y1 + 3), chimney: [cx, ct + 1, cz] };
}

/** One medieval town house (houses.js's contract): the door centred on the front wall at z = d / 2. */
function townHouse(kit, S, h, pal, low) {
  const M = fromKit(kit);
  const m = {
    q: S.person * 1000, st: S.storey * 1000, F: Math.max(1, Math.min(8, Math.round(h.floors ?? 1))),
    W: h.w * 1000, D: h.d * 1000, v: Math.abs(Math.round(h.variant ?? 0)), dw: S.door.w * 1000, dh: S.door.h * 1000,
  };
  const t = houseTones(pal, h.snow, m.v), kind = houseKind(h);
  const r = (kind === "merchant" ? merchantHouse : kind === "thatch" ? thatchHouse : gableHouse)(M, m, t, low);
  const k = 0.001, front = m.D / 2;
  return {
    kind,
    door: { w: S.door.w, h: S.door.h, z: (front + 0.6) * k, color: t.door, arch: kind === "merchant" },
    top: r.top * k,
    chimney: r.chimney.map((c) => c * k),
    glow: [0, m.dh * 0.72 * k, (front + 2.4) * k],
  };
}
export const medieval = (kit, S, h) => townHouse(kit, S, h, h.pal, false);
export const lowMedieval = (kit, S, h, pal) => townHouse(kit, S, h, pal, true);


function thatchedCroft(kit, S, h, pal, low) {
  const { w, d, h: top } = croftSize(S), q = S.person, v = h.variant ?? 0, side = v % 2 ? -1 : 1;
  const y = q * 1.46, stone = mix(pal.wall, 0x8d806f, 0.50), reeds = mix(0xc09a5a, pal.roof, 0.14);
  kit.box(w * 0.82, y, d, { y: y / 2 }, stone, MAT.stone, UV.stone, detail);
  hallRoof(kit, S, 0, 0, w * 0.91, d, y, top - y - q * 0.10, pal.wall, reeds, pal.trim, h.snow, low, true);
  const door = gate(kit, S, d / 2, stone, pal.trim, low);
  if (!low) {
    for (const s of [-1, 1]) {
      kit.beam([s * w * 0.395, 0, d / 2], [s * w * 0.30, y, d / 2], q * 0.105, pal.trim, MAT.wood, detail);
    }
    const front = d / 2 + q * 0.012;
    kit.box(w * 0.86, q * 0.10, q * 0.11, { y, z: front }, pal.trim, MAT.wood, UV.woodAlong, detail);
    for (const s of [-1, 1]) kit.beam([s * w * 0.36, y, front], [s * w * 0.085, top - q * 0.29, front], q * 0.065, pal.trim, MAT.wood, detail);
    kit.box(w * 0.202, q * 0.060, q * 0.07, { y: top - q * 0.29, z: front }, pal.trim, MAT.wood, UV.woodAlong, detail);
    kit.box(q * 0.056, q * 0.19, q * 0.075, { y: top - q * 0.195, z: front }, pal.trim, MAT.wood, UV.wood, detail);
    kit.box(q * 0.25, q * 0.20, q * 0.054, { y: y + (top - y) * 0.42, z: front }, pal.trim, MAT.wood, null, detail);
    for (let i = 0; i < 3; i++)kit.box(q * 0.035, q * 0.145, q * 0.019, { x: q * (i - 1) * 0.064, y: y + (top - y) * 0.42, z: front + q * 0.036 }, stone, MAT.stone, null, detail);
    for (const [dx, ly] of [[-0.071, 0.071], [0.071, 0.071], [0, 0.183]]) {
      kit.cyl(q * 0.068, q * 0.072, q * 0.21, { x: side * w * 0.28 + dx * q, y: q * ly, z: front + q * 0.04, rx: Math.PI / 2 }, 0x9c764c, 7, MAT.bark, UV.bark, detail);
    }
    // Short bundles form an uneven straw fringe below the eaves.
    for (let i = 0; i < 9; i++)for (const s of [-1, 1]) kit.box(q * 0.073, q * (0.12 + (i % 3) * 0.018), d * 0.080, { x: s * w * 0.486, y: y - q * 0.019, z: d * ((i + 0.5) / 9 - 0.5) }, reeds, MAT.wood, UV.wood, detail);
  }
  for (const s of [-1, 1]) shutterWindow(kit, S, wallAt(s * w * 0.41, y * 0.52, -d * 0.06, s * Math.PI / 2), q * 0.38, q * 0.43, pal.trim, v + 1, low);
  const cx = side * w * 0.24, cz = -d * 0.24, chimY = y + (top - y) * 0.69;
  kit.cyl(q * 0.11, q * 0.14, q * 0.40, { x: cx, y: chimY, z: cz }, stone, 8, MAT.stone, UV.stone, detail);
  kit.cyl(q * 0.16, q * 0.13, q * 0.073, { x: cx, y: chimY + q * 0.20, z: cz }, pal.trim, 8, MAT.stone, UV.stone, detail);
  return { door: { ...door, tent: true }, top, glow: [0, S.door.h * 0.68, d / 2 + q * 0.07], chimney: [cx, chimY + q * 0.237, cz] };
}
export const croft = (kit, S, h) => thatchedCroft(kit, S, h, h.pal, false);
export const lowCroft = (kit, S, h, pal) => thatchedCroft(kit, S, h, pal, true);

// The market and fortifications share the homes' slate, sandstone and heavy joinery.
const ashlar = 0xa39a85, pale = 0xd0c4a7, timber = 0x67503d, ironwork = 0x505455, gilt = 0xc09b59;
function marketRoof(P, w, d, x, y, z, rise, tile, low = false) {
  P.profile([[-w / 2, 0], [w / 2, 0], [0, rise]], d, x, y, z, pale);
  const pitch = Math.atan2(rise, w / 2), length = Math.hypot(w / 2, rise) + 1.4;
  for (const s of [-1, 1]) {
    P.box(length, 1.3, d + 2.3, x + s * w / 4, y + rise / 2 + .5, z, tile, { rz: -s * pitch, mat: MAT.roof });
    if (!low) P.beam([x + s * (w / 2 + .5), y, z + d / 2 + 1.15], [x, y + rise + .7, z + d / 2 + 1.15], 1.2, timber, MAT.wood);
  }
}
function herald(P, x, y, z, w, h, cloth) {
  P.box(w, h, .55, x, y, z, cloth);
  P.profile([[-w / 2, 0], [0, -w * .38], [w / 2, 0]], .58, x, y - h / 2, z, cloth);
  P.box(w * .83, .65, .3, x, y - h * .31, z + .34, gilt);
  P.box(w * .29, w * .29, .34, x, y + h * .11, z + .36, pale, { rz: Math.PI / 4 });
}
function crenels(P, x, y, z, r, col, n = 8) {
  P.cyl(r, r * .91, 2.3, x, y, z, col, n);
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n;
    P.box(r * .42, 3.2, r * .25, x + Math.sin(a) * r * .88, y + 2.4, z + Math.cos(a) * r * .88, col, { yaw: a, mat: MAT.stone });
  }
}
function bell(P, x, y, z, r) {
  P.cyl(r * .43, r * .67, r * 1.02, x, y + r * .23, z, 0xa27d44, 10);
  P.cyl(r * .65, r, r * .39, x, y - r * .42, z, gilt, 10);
  P.orb(r * .20, r * .21, r * .20, x, y - r * .68, z, ironwork);
}
export const medievalStreets = {
  campfire(P, S, c) {
    P.cyl(12, 14, 3, 0, 1.5, 0, ashlar, 8);
    for (const s of [-1, 1]) {
      P.beam([s * 6, 2.8, -4], [s * 4, 9, -3], 1.4, ironwork);
      P.beam([s * 6, 2.8, 4], [s * 4, 9, 3], 1.4, ironwork);
    }
    P.cyl(8.7, 5.1, 6.7, 0, 10.6, 0, ironwork, 10);
    P.cyl(8.9, 8.9, 1.25, 0, 14.3, 0, gilt, 10);
    for (const [x, z, h] of [[-2, 0, 7], [1, 1.4, 10], [2, -2, 6]]) P.flame(x, 14, z, 2.6, h, 0xf2a04c, x * .62 + 1);
    for (const s of [-1, 1]) {
      P.box(3.4, 3.1, 12, s * 16.6, 1.55, 0, ashlar);
      P.box(5.0, 1.3, 14, s * 16.5, 3.6, 0, timber);
    }
    return { light: [0, .017, 0] };
  },
  well(P, S, c) {
    P.cyl(10.5, 11.2, 2, 0, 1, 0, ashlar, 10);
    P.cyl(8.8, 9.5, 7.5, 0, 5.6, 0, ashlar, 12, { mat: MAT.stone });
    P.cyl(9.9, 9.7, 1.7, 0, 10.1, 0, pale, 12);
    P.cyl(7.55, 7.55, .45, 0, 11, 0, 0x37585a, 12);
    for (const x of [-8.2, 8.2]) P.box(1.7, 21, 2, x, 12, 0, timber);
    marketRoof(P, 20, 15, 0, 22, 0, 6, c.roofC);
    P.cyl(1.35, 1.35, 17.4, 0, 16.4, 0, 0xab8257, 8, { rz: Math.PI / 2 });
    P.beam([2.3, 16, 0], [2.3, 12.3, 1], .45, timber);
    P.cyl(1.7, 1.3, 2.7, 2.3, 11.7, 1, 0xac855a, 8);
  },
  pen(P, S, c) {
    for (const x of [-23, 0, 23]) for (const z of [-16, 16]) P.box(1.7, 8.4, 1.8, x, 4.2, z, timber);
    for (const y of [2.7, 5.9]) {
      P.box(46.5, .95, 1.3, 0, y, -16, 0xb28d63);
      for (const x of [-23, 23]) P.box(1.1, 1.1, 33, x, y, 0, 0xa17d56);
      P.box(28, 1.0, 1.2, -9, y, 16, 0xb28d63);
      P.box(8, 1.0, 1.2, 19, y, 16, 0xb28d63);
    }
    for (const [x, z, yaw] of [[-9, -5, .2], [8, 5, -.4]]) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(1.1, 3.4, 1.1, x + sx * 2, 1.7, z + sz * 2, ironwork);
      P.orb(4.4, 3.4, 5.3, x, 5, z, 0xe6dfc8, { yaw });
      P.orb(2.1, 2.4, 2.0, x, 5.6, z + 4.4, 0x625750);
      P.box(5.8, .7, 1, x, 6.9, z + 4.6, 0x625750);
    }
    P.box(13, 2.2, 4, 4, 1.2, -11, timber);
  },
  garden(P, S, c) {
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w * .30;
      P.box(w * .245, 1.8, d * .91, x, .9, 0, 0x785f45, { mat: MAT.soil });
      for (let j = 0; j < 5; j++) P.orb(2.3, 1.9 + (j % 2), 2.3, x, 2.5, d * (j - 2) * .16, i === 1 ? 0x829a61 : 0x6b8951, { segments: 6, rows: 3 });
      for (const z of [-d * .37, d * .37]) P.beam([x - 3, 1, z], [x, 12, z], .68, timber);
      P.beam([x, 12, -d * .38], [x, 12, d * .38], .8, timber);
    }
  },
  lamp(P, S, c) {
    const H = S.person * 1670;
    P.cyl(2.3, 3.4, 3.8, 0, 1.9, 0, ashlar, 8);
    P.cyl(.85, 1.35, H - 5, 0, (H - 5) / 2 + 3, 0, ironwork, 7);
    P.beam([0, H - 9, 0], [0, H + 1, 4.2], 1, ironwork);
    P.box(1.0, 1, 5.5, 0, H + .7, 2.3, ironwork);
    P.cyl(.6, 2.4, 2.9, 0, H - 1.4, 4.6, ironwork, 6);
    P.light(3.3, 4.8, 3.1, 0, H - 5.2, 4.6, 0xe2aa62);
    for (const x of [-1.6, 1.6]) P.box(.5, 5, .5, x, H - 5.2, 6.1, ironwork);
    P.cyl(2.35, 1.8, 1, 0, H - 8, 4.6, ironwork, 6);
    return { light: [0, (H - 5.2) * .001, .0046] };
  },
  stall(P, S, c) {
    const cloth = c.accent ?? 0x9d5145;
    for (const x of [-10.6, 10.6]) for (const z of [-7, 6.2]) P.box(1.2, 20, 1.2, x, 10, z, timber);
    P.box(23, 1.9, 12, 0, 9, 0, timber);
    P.box(22, 6.5, .8, 0, 5.9, 5.6, cloth);
    for (let k = 0; k < 7; k++) {
      const x = (k - 3) * 3.45, col = k % 2 ? 0xe9d3a8 : cloth;
      P.box(3.44, 1, 9.4, x, 21, -3.55, col, { rx: -.34 });
      P.box(3.44, 1, 9.4, x, 21, 4.3, col, { rx: .34 });
      P.profile([[-1.72, 0], [0, -1.6], [1.72, 0]], .6, x, 19.7, 8.6, col);
    }
    for (const [x, col] of [[-6, 0xac5d45], [0, 0xceb15e], [6, 0x839455]]) {
      P.box(5.7, 1.5, 4.9, x, 10.3, 1, 0xa58055);
      for (const dx of [-1.3, 1.15]) P.orb(1.35, 1.18, 1.35, x + dx, 11.5, 1, col, { segments: 6, rows: 3 });
    }
  },
  fountain(P, S, c) {
    P.cyl(18.5, 20.4, 3, 0, 1.5, 0, ashlar, 10);
    P.cyl(17.8, 18.2, 3.8, 0, 4.5, 0, pale, 10);
    P.cyl(15.4, 15.4, .50, 0, 6.52, 0, 0x71a9af, 10);
    P.cyl(6.4, 8, 3.2, 0, 8, 0, ashlar);
    P.cyl(3.4, 5.2, 10, 0, 14.4, 0, pale, 8);
    P.orb(2.9, 3.3, 2.6, 0, 22.1, 0, pale);
    P.beam([-2, 16, 0], [-5, 19, 2], 1.9, pale);
    P.beam([2, 16, 0], [4.5, 18, 2.2], 1.9, pale);
    P.profile([[-4.0, 0], [4.0, 0], [2.1, 7.8], [-1.6, 8.8]], 4.4, 0, 10.4, -1.1, mix(pale, ashlar, .22));
    for (const s of [-1, 1]) P.box(3.4, .72, 3.9, s * 1.6, 18.9, 3.3, pale, { rz: s * .24, rx: -.22 });
    P.cyl(1.95, 3.1, 2.5, 0, 24.0, -.1, ashlar, 8);
    return { flagY: .0253 };
  },
  windmill(P, S, c) {
    const H = S.person * 2040, hy = H - 2.8, hz = 12.3;
    P.cyl(9, 15.2, H, 0, H / 2, 0, ashlar, c.low ? 8 : 12, { mat: MAT.stone });
    P.cyl(12.1, 10.2, 2.7, 0, H - .15, 0, timber, 8);
    P.cyl(0, 12.4, 16, 0, H + 8, 0, c.roofC, 8, { mat: MAT.roof });
    P.cyl(3.0, 3.3, 6.8, 0, hy, hz - 2.9, timber, 8, { rx: Math.PI / 2 });
    P.box(7.8, 13, 1.3, 0, 6.5, 14.6, timber);
    if (c.low) {
      const l = S.person * 1350;
      for (let i = 0; i < 4; i++) {
        const a = .31 + i * Math.PI / 2;
        P.box(4, l * .75, .85, -Math.sin(a) * l * .56, hy + Math.cos(a) * l * .56, hz + 2, 0xe4d1a5, { rz: a });
      }
      return { tall: true };
    }
    for (const f of [.37, .7]) P.pane(3.4, 6.8, 0, H * f, 15.4 - 6.2 * f, 0xa1b0a6, 1);
    for (const s of [-1, 1]) P.beam([s * 4, H - 11, 10.5], [s * 3, hy, hz], 1.9, timber);
    return { tall: true, hub: [0, hy * .001, hz * .001] };
  },
  clockTower(P, S, c) {
    const H = S.person * 2680;
    P.box(20, H * .64, 20, 0, H * .32, 0, ashlar, { mat: MAT.stone });
    P.box(24, 3.4, 24, 0, H * .64, 0, timber);
    for (const x of [-9, 9]) for (const z of [-9, 9]) P.box(1.65, H * .20, 1.65, x, H * .75, z, timber);
    bell(P, 0, H * .74, 0, 5.2);
    P.cyl(0, 17, H * .31, 0, H * .978, 0, c.roofC, 4, { yaw: Math.PI / 4, mat: MAT.roof });
    if (!c.low) for (const s of [-1, 1]) {
      P.cyl(5.2, 5.2, 1, 0, H * .50, s * 10.2, gilt, 12, { rx: Math.PI / 2 });
      P.box(.59, 4.1, .5, 0, H * .51, s * 10.82, ironwork, { rz: -.29 });
      P.box(2.9, .54, .5, 1, H * .50, s * 10.82, ironwork);
    }
    return { tall: true };
  },
  tallTower(P, S, c) {
    const H = S.person * 3420;
    P.box(28, H, 25, 0, H / 2, 0, ashlar, { mat: MAT.stone });
    P.box(30, 4, 27, 0, H - 1, 0, pale);
    for (const x of [-12.5, 12.5]) for (const z of [-11, 11]) {
      P.cyl(4.8, 5.15, H * 1.05, x, H * .525, z, pale, c.low ? 6 : 9, { mat: MAT.stone });
      if (c.low) P.cyl(5.6, 5.4, 4, x, H * 1.05, z, ashlar, 6);
      else crenels(P, x, H * 1.05, z, 5.5, ashlar, 6);
    }
    P.cyl(0, 12.8, 18, 0, H + 8, 0, c.roofC, 4, { yaw: Math.PI / 4, mat: MAT.roof });
    if (!c.low) {
      for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) P.box(3.1, 3.4, 2.2, i * 7, H + 1.7, s * 12.4, pale, { mat: MAT.stone });
      P.box(10, 3.5, 3.0, 0, 16.2, 13.1, pale, { mat: MAT.stone });
      for (const x of [-4.4, 4.4]) P.box(1.6, 15, 2.3, x, 7.5, 12.9, pale, { mat: MAT.stone });
      herald(P, 0, H * .72, 12.9, 7, 17, c.accent);
      P.box(8, 15, 1.2, 0, 7.5, 12.7, timber);
      for (const y of [.30, .47, .86]) for (const x of [-7, 7]) P.pane(1.7, 4.9, x, H * y, 12.7, 0x9fac9c, 1);
    }
    return { tall: true };
  },
  lighthouse(P, S, c) {
    const H = S.person * 2150;
    P.cyl(11.6, 14.7, 5.2, 0, 2.6, 0, ashlar, 10);
    P.cyl(8.4, 11.2, H * .82, 0, H * .41 + 4, 0, pale, c.low ? 8 : 12, { mat: MAT.stone });
    P.cyl(12, 8.5, 4.2, 0, H * .82 + 5.3, 0, ashlar, 8);
    const y = H * .82 + 7.4;
    P.cyl(7.5, 4.8, 5.3, 0, y + 2.65, 0, ironwork, 8);
    P.flame(-1.6, y + 5.1, .5, 3.0, 10, 0xf1a450, -.7);
    P.flame(2.1, y + 5.1, -.65, 2, 6.9, 0xde8843, 1.1);
    if (!c.low) {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        P.box(1.45, 4.5, 1.6, Math.sin(a) * 9.5, y - 4.1, Math.cos(a) * 9.5, ashlar, { yaw: a });
      }
      P.box(5.8, 13.4, 1.1, 0, 7.1, 10.9, timber);
      for (const f of [.36, .63]) P.pane(2.2, 5.7, 0, H * f, 11.3 - f * 3.1, 0xdcb574, 1);
      herald(P, 0, H * .71, 9.1, 4.8, 7.7, c.accent);
    }
    return { tall: true, light: [0, (y + 8) * .001, 0] };
  },
  crane(P, S, c) {
    const H = S.person * 1680, reach = c.reach * 1000;
    P.box(14, 3, 14, 0, 1.5, 0, ashlar);
    for (const s of [-1, 1]) P.beam([s * 4, 3, -3], [s * 2, H, -2], 2.8, timber, MAT.wood);
    P.beam([0, H - 4, -8], [0, H + 3, reach], 3.1, 0x94734e, MAT.wood);
    P.beam([0, H * .57, -2], [0, H, reach * .56], 1.7, timber);
    const r = 8.2;
    for (const x of [-5.4, 5.4]) {
      P.ring(r, 1.0, x, H * .45, 0, timber, { yaw: Math.PI / 2, segments: c.low ? 8 : 16 });
      if (!c.low) for (let j = 0; j < 4; j++) {
        const a = j * Math.PI / 4;
        P.beam([x, H * .45 - r * Math.sin(a), -r * Math.cos(a)], [x, H * .45 + r * Math.sin(a), r * Math.cos(a)], .72, 0xaf8b5d);
      }
    }
    // The tread staves span both rims. The drum winds the rope around a horizontal axle.
    P.cyl(1.6, 1.6, 13.2, 0, H * .45, 0, timber, 8, { rz: Math.PI / 2 });
    P.cyl(2.7, 2.7, 3.8, 0, H * .45, 0, 0xa07f57, 10, { rz: Math.PI / 2 });
    for (let i = 0; i < (c.low ? 6 : 12); i++) {
      const a = i * TAU / (c.low ? 6 : 12);
      P.box(10.5, 1.05, 2.55, 0, H * .45 + r * Math.cos(a), r * Math.sin(a), i % 2 ? timber : 0x94704c, { rx: a });
    }
    if (!c.low) {
      P.cyl(2.5, 2.5, 3.6, 0, H + 2, reach - 1, ironwork, 10, { rz: Math.PI / 2 });
      P.beam([0, H * .45 + 2.5, 0], [0, H + 1.6, reach - 1], .42, 0x9b845e);
    }
    P.beam([0, H + 2.8, reach], [0, H * .49, reach], .48, ironwork);
    P.box(5, 6, 5, 0, H * .49 - 3, reach, ashlar);
    return { tall: true };
  }
};

export function watchTurret(P, S, c) {
  const H = S.person * 2180;
  P.cyl(15.8, 20.8, 5, 0, 2.5, 0, ashlar, 12);
  P.cyl(12.7, 15.4, H, 0, H / 2 + 3, 0, pale, c.low ? 8 : 12, { mat: MAT.stone });
  if (c.low) P.cyl(16, 13.7, 6, 0, H + 5, 0, ashlar, 8);
  else {
    crenels(P, 0, H + 4, 0, 15, ashlar);
    herald(P, 0, H * .75, 14, 7.8, 14, c.accent);
    for (const a of [-1.2, 0, 1.25]) P.pane(2.5, 8, Math.sin(a) * 14.7, H * .46, Math.cos(a) * 14.7, a === 0 ? 0xe2b677 : 0x899fa3, 1, a);
  }
  return { tall: true };
}
export function standards(P, S, c) {
  const h = S.person * 1260;
  for (const [x, z, f, col] of [[-7.4, -2, 1, c.accent], [6.4, 2, .77, c.roofC]]) {
    P.cyl(2.6, 3, 2.7, x, 1.35, z, ashlar);
    P.cyl(.73, 1.05, h * f, x, h * f / 2, z, timber, 8);
    P.box(8.7, .85, 1.1, x + 2.7, h * f * .92, z, timber);
    herald(P, x + 3, h * f * .73, z + .55, 6.1, h * f * .34, col);
    P.orb(1.1, 1.7, 1.1, x, h * f + .9, z, gilt);
  }
  P.cyl(2.4, 1.8, 4.6, -6, 2.3, 6, ironwork, 6);
  P.light(2.5, 3.4, 2.5, -6, 6.05, 6, 0xd49654);
  return { light: [-.006, .006, .006] };
}

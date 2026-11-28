/**
 * 欧式小屋's level unlocks (infra.js): the village of the cottages — warm limestone, cream plaster in a
 * dark timber frame, the island's tiles (pal.roof) on every roof, flower tubs. Millimetres, the prop's
 * own frame (+Z the front), built with villageKit (village-kit.js); c.low: the overview model.
 */
import { MAT, TAU } from "./geo.js";
import { mix } from "./house-parts.js";
import { snowy } from "./village-kit.js";

const stone = 0xbcae98, stoneDark = 0x988a76, stoneLight = 0xd8cdb9, plank = 0xb38b5e, iron = 0x3b4048, gilt = 0xc9a24a;
const leaf = 0x6c9c4c, leafDark = 0x527f3d, water = 0x5fa8b8, warm = 0xffd9a0;
const FLOWERS = [0xe86a8a, 0xf2d35b, 0xf4f0f6, 0xb47fd6];

/** a terracotta tub of flowers */
function flowerTub(P, x, z, k = 1, low = false) {
  P.cyl(1.9 * k, 1.5 * k, 2.6 * k, x, 1.3 * k, z, 0xb8643f, 6);
  P.orb(2.1 * k, 1.5 * k, 2.1 * k, x, 3.1 * k, z, leaf, { segments: 6, rows: 3 });
  if (!low) for (let i = 0; i < 3; i++) P.orb(0.75 * k, 0.75 * k, 0.75 * k, x + Math.cos(i * 2.1) * 1.1 * k, 3.9 * k, z + Math.sin(i * 2.1) * 1.1 * k, FLOWERS[i], { segments: 4, rows: 2 });
}
/** a half-timbered panel on a wall facing +z at z: posts at the ends, a rail, two braces */
function timberFace(P, w, y0, h, z, x, timber, braces = true) {
  for (const s of [-1, 1]) P.box(1.2, h, 0.6, x + s * (w / 2 - 0.6), y0 + h / 2, z, timber);
  P.box(w, 1.1, 0.6, x, y0 + h * 0.5, z, timber);
  if (braces) for (const s of [-1, 1]) P.beam([x + s * (w / 2 - 1.2), y0 + h * 0.5, z], [x + s * w * 0.12, y0 + h - 0.6, z], 0.9, timber);
}
/** clock face facing +z after yaw: dial, gilt rim, two hands */
export function clockFace(P, x, y, z, yaw, r, low, rim = gilt) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), at = (d) => [x + sn * d, z + cs * d];
  const [rx, rz] = at(0.1), [dx, dz] = at(0.3);
  P.disc(r + 0.7, rx, y, rz, rim, low ? 8 : 12, { yaw });
  P.disc(r, dx, y, dz, 0xfbf6e8, low ? 8 : 12, { yaw });
  if (low) return;
  // hands at ten past ten
  const [hx, hz] = at(0.5);
  P.box(0.5, r * 0.75, 0.3, hx + cs * r * 0.2, y + r * 0.3, hz - sn * r * 0.2, 0x2e3466, { yaw, rz: -0.6 });
  P.box(0.6, r * 0.55, 0.3, hx - cs * r * 0.15, y - r * 0.18, hz + sn * r * 0.15, 0x2e3466, { yaw, rz: 2.2 });
}

export const cottageStreets = {
  campfire(P, S, c) {
    // A stone fire ring in the green: a kettle on an iron tripod, log benches, the woodpile under a tiled lean-to.
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      P.box(4.4, 2.6, 2.8, Math.sin(a) * 7.4, 1.3, Math.cos(a) * 7.4, i % 3 ? stone : stoneDark, { yaw: a, mat: MAT.stone });
    }
    P.cyl(6.4, 6.8, 1.1, 0, 0.55, 0, 0x4b403a, 8);
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.4;
      P.beam([Math.sin(a) * 5.2, 1, Math.cos(a) * 5.2], [Math.sin(a) * 0.8, 7.2, Math.cos(a) * 0.8], 1.5, i % 2 ? 0x6e4f3a : 0x87603f, { mat: MAT.bark });
    }
    P.flame(0, 1.2, 0, 3.4, 9.5, 0xffa548, 0.6);
    P.flame(-1.8, 1.2, 1, 2, 6.5, 0xef7137, -0.8);
    P.flame(1.9, 1.2, -0.6, 2, 7, 0xf08a3c, 0.7);
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + 0.5;
      P.beam([Math.sin(a) * 9.4, 0, Math.cos(a) * 9.4], [0, 22, 0], 0.8, iron, { mat: MAT.plain });
    }
    P.beam([0, 22, 0], [0, 15.5, 0], 0.35, iron, { mat: MAT.plain });
    P.cyl(3, 2.3, 3.4, 0, 13.6, 0, iron, 8);
    P.cyl(3.2, 3.2, 0.7, 0, 15.4, 0, 0x575e66, 8);
    for (const s of [-1, 1]) {
      // a split log on two stumps either side of the fire
      for (const z of [-6, 6]) P.cyl(2, 2.3, 3.6, s * 15.5, 1.8, z, 0x8a6446, 6, { mat: MAT.bark });
      P.box(4.6, 1.6, 18, s * 15.5, 4.4, 0, plank, { mat: MAT.wood, hull: true });
    }
    if (!c.low) {
      // the woodpile and its lean-to behind the fire
      for (let r = 0; r < 2; r++) for (let j = 0; j < 4 - r; j++) P.cyl(1.4, 1.4, 12, -1.5 + (j - 1.5 + r * 0.5) * 2.8, 1.4 + r * 2.5, -16.4, j % 2 ? 0x9a7352 : 0x7d5a40, 6, { rz: Math.PI / 2, mat: MAT.bark });
      for (const s of [-1, 1]) P.box(1.2, 9.5, 1.2, -1.5 + s * 7.6, 4.75, -14.2, c.pal.trim);
      P.box(18, 1.1, 6.6, -1.5, 9.4, -16.6, snowy(c, c.roofC), { rx: -0.32, mat: MAT.roof, hull: true });
      flowerTub(P, 11, -14, 1, c.low);
    }
    return { light: [0, 0.0085, 0] };
  },

  well(P, S, c) {
    // A round stone well under a little half-timbered gable: windlass, crank, bucket, a tub of flowers.
    const top = 27, tile = snowy(c, c.roofC), timber = c.pal.trim;
    P.cyl(8.8, 9.4, 8, 0, 4, 0, stone, 10, { mat: MAT.stone, hull: true });
    P.ring(9.1, 0.8, 0, 8.4, 0, stoneLight, { rx: Math.PI / 2, segments: 10 });
    P.cyl(8.4, 8.4, 0.3, 0, 8.1, 0, water, 10);
    for (const s of [-1, 1]) {
      P.box(1.8, top, 1.8, s * 10.4, top / 2, 0, timber, { mat: MAT.wood, hull: true });
      if (!c.low) for (const t of [-1, 1]) P.beam([s * 10.4, top - 4.5, 0], [s * 10.4, top - 0.8, t * 4.2], 0.9, timber);
    }
    P.box(22.6, 1.6, 1.8, 0, top, 0, timber);
    P.cyl(1.1, 1.1, 19, 0, 18.5, 0, plank, 6, { rz: Math.PI / 2 });
    P.beam([0, 18.5, 0], [0, 11.6, 0], 0.35, 0xcfb38a, { mat: MAT.plain });
    P.cyl(2, 1.6, 2.6, 0, 10.4, 0, plank, 6);
    if (!c.low) {
      P.beam([11.4, 18.5, 0], [11.4, 15.2, 0], 0.7, iron, { mat: MAT.plain });
      P.beam([11.4, 15.2, 0], [13.6, 15.2, 0], 0.7, iron, { mat: MAT.plain });
      P.cyl(2.1, 2.1, 0.4, 0, 11.2, 0, iron, 6);
      flowerTub(P, 6.5, 9.5, 1);
    }
    // the gable: plaster in the frame under the tiles
    P.gable({ w: 21, d: 14, y0: top + 0.8, y1: top + 8, ovr: 2.2, side: 1.6, th: 1.3, col: tile, wall: c.low ? null : c.pal.wall, ridgeCap: c.low ? null : mix(c.roofC, 0x000000, 0.25) });
    if (!c.low) for (const s of [-1, 1]) P.box(0.7, 6, 0.7, s * 10.4, top + 4, 0, timber);
  },

  pen(P, S, c) {
    // A sheepfold: dry-stone walls at the back and the left, post-and-rail with a five-bar gate in front,
    // a lean-to shed in the corner, three sheep.
    const timber = c.pal.trim, W = 48, D = 34;
    P.box(W, 8, 3.4, 0, 4, -D / 2, stone, { mat: MAT.stone, hull: true });
    P.box(3.4, 8, D, -W / 2, 4, 0, stone, { mat: MAT.stone, hull: true });
    if (!c.low) {
      P.box(W + 1, 1.6, 4.2, 0, 8.6, -D / 2, stoneDark, { mat: MAT.stone });
      P.box(4.2, 1.6, D + 1, -W / 2, 8.6, 0, stoneDark, { mat: MAT.stone });
    }
    for (const [x, z] of [[W / 2, -D / 2], [W / 2, -D / 4], [W / 2, 0], [W / 2, D / 4], [W / 2, D / 2], [W / 4, D / 2], [0, D / 2], [-W / 2, D / 2]]) P.box(1.6, 10, 1.6, x, 5, z, timber);
    for (const y of [4, 8]) {
      P.box(1, 1.2, D, W / 2, y, 0, plank, { mat: MAT.wood });
      P.box(W / 4, 1.2, 1, W * 0.375, y, D / 2, plank, { mat: MAT.wood });
    }
    // the five-bar gate (open a little) between the left wall and the front fence
    for (let k = 0; k < (c.low ? 2 : 4); k++) P.box(20, 0.9, 0.8, -W / 2 + 12, 2.5 + k * 1.9, D / 2 + 1.5, plank, { yaw: 0.16 });
    if (!c.low) P.beam([-W / 2 + 2.5, 2.2, D / 2 + 3], [-W / 2 + 21, 8.4, D / 2 - 0.2], 0.9, plank);
    // the shed: a plaster back in its frame, two posts, a tiled roof down to the back wall
    const sx = -W / 2 + 10, sz = -D / 2 + 7;
    P.box(17, 13, 1.2, sx, 6.5, -D / 2 + 1.6, c.pal.wall, { mat: MAT.wall });
    for (const s of [-1, 1]) P.box(1.5, 12, 1.5, sx + s * 7.8, 6, sz + 4, timber);
    P.box(19.5, 1.2, 13.4, sx, 13.4, sz, snowy(c, c.roofC), { rx: 0.2, mat: MAT.roof, hull: true });
    if (!c.low) {
      timberFace(P, 17, 0, 13, -D / 2 + 2.3, sx, timber);
      P.cyl(3.4, 3.6, 5, sx, 2.5, sz - 1, 0xe1c066, 8, { mat: MAT.wood });
    }
    const sheep = c.low ? [[6, -4, 0.4]] : [[6, -4, 0.4], [14, 6, -2.2], [-6, 8, 2.7]];
    for (const [x, z, yaw] of sheep) {
      const cs = Math.cos(yaw), sn = Math.sin(yaw), p = (a, b) => [x + a * cs + b * sn, z - a * sn + b * cs];
      P.orb(3.4, 3, 4.6, x, 6, z, 0xf1ece0, { yaw, segments: 8, rows: 4, hull: true });
      const [hx, hz] = p(0, 4.6);
      P.orb(1.4, 1.6, 2, hx, 7.2, hz, 0x3a3330, { yaw, segments: 6, rows: 3 });
      if (!c.low) for (const [a, b] of [[-1.6, -2.4], [1.6, -2.4], [-1.6, 2.4], [1.6, 2.4]]) { const [lx, lz] = p(a, b); P.box(0.9, 3.6, 0.9, lx, 1.8, lz, 0x3a3330); }
    }
  },

  garden(P, S, c) {
    // A cottage kitchen garden: three plank-edged beds, a bean-cane wigwam, hollyhocks along the back hedge,
    // a white picket fence and gate in front.
    const w = c.p.w * 1000, d = c.p.d * 1000, x0 = -w / 2, z0 = -d / 2;
    for (let i = 0; i < 3; i++) {
      const x = x0 + w * (i + 0.5) / 3 - (i === 2 ? 4 : 0), bw = w / 3 - (i === 2 ? 10 : 4.5);
      P.box(bw, 2.2, d * 0.62, x, 1.1, 2, plank, { mat: MAT.wood });
      P.box(bw - 1.2, 0.6, d * 0.62 - 1.2, x, 2.3, 2, 0x6b4f3a, { mat: MAT.soil });
      const n = c.low ? 2 : 4;
      for (let j = 0; j < n; j++) {
        const z = 2 - d * 0.25 + d * 0.5 * (j + 0.5) / n;
        if (i === 1) for (let k = 0; k < 3; k++) P.box(0.5, 3.4, 1.2, x + (k - 1) * bw * 0.28, 4, z, leafDark, { rz: (k - 1) * 0.3 });
        else for (let k = 0; k < 2; k++) P.orb(2.4, 1.8, 2.4, x + (k - 0.5) * bw * 0.45, 3.4, z, i ? 0x8fbf63 : leaf, { segments: 6, rows: 3 });
      }
    }
    // the bean wigwam in the corner
    const bx = w / 2 - 6, bz = 4;
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.5;
      P.beam([bx + Math.sin(a) * 4, 0, bz + Math.cos(a) * 4], [bx, 17, bz], 0.6, 0xb79a6a);
      if (!c.low) P.orb(1.8, 4.2, 1.8, bx + Math.sin(a) * 2.6, 6.5, bz + Math.cos(a) * 2.6, leaf, { segments: 5, rows: 3 });
    }
    // the hedge along the back, hollyhocks in front of it
    P.box(w + 6, 6, 4, 0, 3, z0 - 1, leafDark, { mat: MAT.leaf, hull: true });
    if (!c.low) for (let i = 0; i < 6; i++) {
      const x = x0 + 4 + i * (w - 8) / 5;
      P.beam([x, 0, z0 + 3], [x, 13 + (i % 2) * 3, z0 + 3], 0.6, leafDark, { mat: MAT.plain });
      for (let k = 0; k < 3; k++) P.orb(1.3, 1.3, 1.3, x, 7 + k * 3 + (i % 2) * 2, z0 + 3.4, FLOWERS[(i + k) % 4], { segments: 4, rows: 2 });
    }
    // the picket fence and its gate along the front, a rail down each side
    const fz = d / 2 + 4, pick = c.low ? 6 : 3.4;
    for (let x = x0 - 3; x <= w / 2 + 3.01; x += pick) {
      if (Math.abs(x - 2) < 4.5) continue;
      P.box(1.4, 6.6, 0.7, x, 3.3, fz, 0xf3efe6);
    }
    for (const y of [2.2, 5]) for (const s of [-1, 1]) {
      P.box(w / 2 - 1.5, 0.8, 0.5, s * (w / 4 + 3.5) + (s < 0 ? 1 : 0), y, fz - 0.6, 0xf3efe6);
      P.box(0.6, 0.8, d + 8, s * (w / 2 + 3), y, 0, 0xf3efe6);
    }
    for (const s of [-1, 1]) P.box(1.6, 8, 1.6, 2 + s * 4.4, 4, fz, 0xf3efe6);
  },

  lamp(P, S, c) {
    // A Victorian lamp post: a fluted foot, a ladder bar, a four-sided lantern with a pyramid cap.
    const H = S.person * 1900;
    P.cyl(1.8, 2.6, 4, 0, 2, 0, iron, 6);
    P.cyl(0.75, 1.1, H - 4, 0, 4 + (H - 4) / 2, 0, iron, 6);
    P.box(6, 0.7, 0.7, 0, H - 5, 0, iron);
    P.box(5.2, 0.8, 5.2, 0, H - 0.2, 0, iron);
    P.light(4, 5.2, 4, 0, H + 2.6, 0, warm);
    P.cyl(0.5, 4, 2.6, 0, H + 6.5, 0, iron, 4, { yaw: Math.PI / 4 });
    if (!c.low) {
      for (const [x, z] of [[-2.1, -2.1], [2.1, -2.1], [-2.1, 2.1], [2.1, 2.1]]) P.box(0.5, 5.4, 0.5, x, H + 2.6, z, iron);
      P.cyl(0.35, 0.6, 1.8, 0, H + 8.6, 0, iron, 4);
    }
    return { light: [0, (H + 2.6) * 0.001, 0] };
  },

  stall(P, S, c) {
    // The flower and bread stall: a plank counter, a tiled pent roof on four posts, a striped valance,
    // baskets on the counter, buckets of flowers in front.
    const timber = c.pal.trim, accent = c.accent, H = S.person * 1450, ch = S.person * 420;
    P.box(26, ch, 11, 0, ch / 2, -1, plank, { mat: MAT.wood, hull: true });
    P.box(27, 1, 12, 0, ch + 0.5, -1, 0x9a744d, { mat: MAT.wood });
    for (const x of [-12.4, 12.4]) for (const z of [-6, 5.4]) P.box(1.4, H + (z > 0 ? 2.5 : 0), 1.4, x, (H + (z > 0 ? 2.5 : 0)) / 2, z, timber);
    P.box(30, 1.2, 16.5, 0, H + 1.6, -0.6, snowy(c, c.roofC), { rx: -0.2, mat: MAT.roof, hull: true });
    for (let k = 0; k < (c.low ? 1 : 7); k++) {
      const x = (k - 3) * 3.9;
      P.box(c.low ? 27 : 3.9, 3.2, 0.5, c.low ? 0 : x, H + 0.4, 7.4, k % 2 ? 0xfbf3e4 : accent);
      if (!c.low) P.profile([[-1.95, 0], [0, -1.5], [1.95, 0]], 0.5, x, H - 1.2, 7.4, k % 2 ? 0xfbf3e4 : accent);
    }
    const goods = [[0xc8553d, -8], [0xd9a24a, 0], [0x8fb35a, 8]];
    for (const [col, x] of goods) {
      P.cyl(3, 2.4, 2.2, x, ch + 2, -1, 0x9b7448, 8, { mat: MAT.wood });
      if (!c.low) for (let k = 0; k < 3; k++) P.orb(1.2, 1.1, 1.2, x + (k - 1) * 1.4, ch + 3.5, -1 + (k % 2) * 0.8, col, { segments: 5, rows: 3 });
    }
    if (!c.low) for (const [x, i] of [[-8, 0], [0, 1], [8, 3]]) {
      P.cyl(2, 1.7, 3.6, x, 1.8, 8.4, 0x8e9aa3, 6);
      P.orb(2.6, 2, 2.6, x, 4.6, 8.4, leaf, { segments: 6, rows: 3 });
      for (let k = 0; k < 3; k++) P.orb(1, 1, 1, x + (k - 1) * 1.3, 6, 8.4 + (k % 2) * 0.8, FLOWERS[(i + k) % 4], { segments: 4, rows: 2 });
    }
  },

  fountain(P, S, c) {
    // The village fountain: an octagonal limestone basin, a column with two bowls, four spouts.
    P.cyl(19, 20, 4.6, 0, 2.3, 0, stone, 8, { mat: MAT.stone, hull: true });
    // (the coping is a ring: the water shows inside it)
    P.ring(18.6, 1, 0, 5, 0, stoneLight, { rx: Math.PI / 2, segments: 8 });
    P.cyl(18, 18, 0.4, 0, 4.75, 0, water, 8, { mat: MAT.pond });
    P.cyl(4.2, 5, 4, 0, 6.8, 0, stoneLight, 8);
    P.cyl(2.2, 2.6, 10, 0, 13.6, 0, stone, 8, { mat: MAT.stone });
    P.cyl(8.6, 3, 3.2, 0, 13.6, 0, stoneLight, 10, { hull: true });
    P.cyl(7.6, 7.6, 0.4, 0, 15.1, 0, water, 10, { mat: MAT.pond });
    P.cyl(4.4, 1.6, 2.2, 0, 20.4, 0, stoneLight, 8);
    P.cyl(3.6, 3.6, 0.3, 0, 21.4, 0, water, 8);
    P.orb(1.6, 2.2, 1.6, 0, 23.2, 0, stoneLight, { segments: 6, rows: 4 });
    if (!c.low) {
      // water falling from the bowl's rim into the basin; a gilt band round the column
      P.cyl(2.5, 2.5, 0.8, 0, 9.4, 0, gilt, 8);
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8;
        P.box(0.9, 6.4, 0.3, Math.sin(a) * 8.3, 11.8, Math.cos(a) * 8.3, 0xbfe6f2, { yaw: a });
      }
    }
    return { flagY: 0.0252 };
  },

  windmill(P, S, c) {
    // A smock mill: a limestone base storey, a cream body in a timber frame, a stage round the back,
    // a tiled cap; the sails turn on the hub (a mover).
    const timber = c.pal.trim, base = S.person * 640, body = S.person * 1350, top = base + body;
    const hy = top + 3, hz = 15.5, n = c.low ? 8 : 8;
    P.cyl(14, 15.4, base, 0, base / 2, 0, stone, n, { mat: MAT.stone, hull: true, yaw: Math.PI / 8 });
    P.cyl(10, 13.4, body, 0, base + body / 2, 0, c.pal.wall, n, { mat: MAT.wall, hull: true, yaw: Math.PI / 8 });
    P.cyl(12.6, 11.2, 4, 0, top + 2, 0, timber, 8, { yaw: Math.PI / 8 });
    P.cone(11.4, 15, 0, top + 4 + 7.5, 0, snowy(c, c.roofC), 8, { mat: MAT.roof, hull: true, yaw: Math.PI / 8 });
    P.cyl(2.6, 3, 9, 0, hy, hz - 4.5, timber, 6, { rx: Math.PI / 2 });
    P.box(8.6, 14.5, 1.2, 0, 7.25, 15.3, timber, { mat: MAT.wood });
    if (c.low) {
      const l = S.person * 1350;
      for (let i = 0; i < 4; i++) {
        const a = 0.31 + i * Math.PI / 2;
        P.box(4, l * 0.75, 0.85, -Math.sin(a) * l * 0.56, hy + Math.cos(a) * l * 0.56, hz + 2, 0xf2e4c8, { rz: a });
      }
      return { tall: true };
    }
    // the frame on the body: a post up each of the eight corners, a rail at mid height
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      P.beam([Math.sin(a) * 13.6, base, Math.cos(a) * 13.6], [Math.sin(a) * 10.2, top, Math.cos(a) * 10.2], 0.9, timber);
    }
    P.cyl(12, 12.2, 1, 0, base + body * 0.48, 0, timber, 8, { yaw: Math.PI / 8 });
    // the stage: a deck round the base's top, its rail only behind the sails
    P.cyl(18.6, 18.6, 1.2, 0, base + 0.6, 0, plank, 8, { mat: MAT.wood, yaw: Math.PI / 8 });
    for (let i = 1; i < 7; i++) {
      const a = Math.PI * 0.35 + i * (Math.PI * 1.3) / 7, b = Math.PI * 0.35 + (i + 1) * (Math.PI * 1.3) / 7;
      const p = [Math.sin(a + Math.PI / 2) * 17.6, base + 6, Math.cos(a + Math.PI / 2) * 17.6], q2 = [Math.sin(b + Math.PI / 2) * 17.6, base + 6, Math.cos(b + Math.PI / 2) * 17.6];
      P.beam([p[0], base + 1, p[2]], p, 0.7, timber);
      if (i < 6) P.beam(p, q2, 0.7, timber);
    }
    for (const [y, a] of [[base + body * 0.3, 0], [base + body * 0.72, 0], [base + body * 0.55, Math.PI * 0.75], [base + body * 0.55, -Math.PI * 0.75]]) {
      const r = 13.4 - 3.4 * (y - base) / body + 0.35;
      P.box(4.4, 5.6, 0.6, Math.sin(a) * r, y, Math.cos(a) * r, timber, { yaw: a });
      P.pane(3.2, 4.4, Math.sin(a) * (r + 0.4), y, Math.cos(a) * (r + 0.4), 0xa4c6c8, 1, a);
    }
    flowerTub(P, 8, 15.5, 1);
    return { tall: true, hub: [0, hy * 0.001, hz * 0.001] };
  },

  clockTower(P, S, c) {
    // The town-hall clock: a limestone ground storey with an arched door, two jettied half-timbered
    // storeys, a clock stage, a tiled spire with a gilt ball.
    const timber = c.pal.trim, plaster = c.pal.wall, q = S.person * 1000;
    const g = q * 0.85, f = q * 0.62, k = q * 0.46, w = 18;
    P.box(w, g, w, 0, g / 2, 0, stone, { mat: MAT.stone, hull: true });
    for (let i = 0; i < 2; i++) {
      const y = g + i * f, ww = w + 1.6 + i * 0.8;
      P.box(ww, f, ww, 0, y + f / 2, 0, plaster, { mat: MAT.wall, hull: true });
      P.box(ww + 1, 1.2, ww + 1, 0, y + 0.6, 0, timber);
      if (c.low) continue;
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(1.3, f, 1.3, x * (ww / 2 - 0.4), y + f / 2, z * (ww / 2 - 0.4), timber);
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const sn = Math.sin(a), cs = Math.cos(a), d = ww / 2 + 0.3;
        for (const s of [-1, 1]) P.beam([sn * d + cs * s * (ww / 2 - 1), y + 1, cs * d - sn * s * (ww / 2 - 1)], [sn * d + cs * s * 3, y + f - 1, cs * d - sn * s * 3], 0.9, timber);
        P.box(4.2, f * 0.44, 0.5, sn * (d + 0.1), y + f * 0.55, cs * (d + 0.1), timber, { yaw: a });
        P.pane(3, f * 0.34, sn * (d + 0.4), y + f * 0.55, cs * (d + 0.4), 0xa4c6c8, 1, a);
      }
    }
    const cy = g + 2 * f, cw = w + 2.6;
    P.box(cw, k, cw, 0, cy + k / 2, 0, plaster, { mat: MAT.wall, hull: true });
    P.box(cw + 1.4, 1.4, cw + 1.4, 0, cy + 0.7, 0, timber);
    P.box(cw + 1.6, 1.2, cw + 1.6, 0, cy + k, 0, timber);
    for (const a of (c.low ? [0, Math.PI / 2] : [0, Math.PI / 2, Math.PI, -Math.PI / 2])) clockFace(P, Math.sin(a) * (cw / 2 + 0.4), cy + k * 0.5, Math.cos(a) * (cw / 2 + 0.4), a, 5.6, c.low);
    const sp = q * 1.05;
    P.cyl(0, cw * 0.78, sp, 0, cy + k + sp / 2, 0, snowy(c, c.roofC), 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    P.cyl(0.35, 0.35, 7, 0, cy + k + sp + 3, 0, iron, 4);
    P.orb(1.3, 1.3, 1.3, 0, cy + k + sp + 1.2, 0, gilt, { segments: 6, rows: 3 });
    // the door: an arch of stone round a plank leaf
    P.box(8.4, 14, 0.8, 0, 7, w / 2 + 0.3, stoneLight, { mat: MAT.stone });
    P.box(6.4, 12, 0.6, 0, 6, w / 2 + 0.7, mix(timber, 0x2a1d18, 0.2), { mat: MAT.wood });
    if (!c.low) {
      P.cyl(3.2, 3.2, 0.6, 0, 12, w / 2 + 0.7, mix(timber, 0x2a1d18, 0.2), 8, { rx: Math.PI / 2 });
      flowerTub(P, -7, w / 2 + 2.4, 1);
      flowerTub(P, 7, w / 2 + 2.4, 1);
    }
    return { tall: true };
  },

  tallTower(P, S, c) {
    // The church steeple: a buttressed limestone tower, louvred belfry, a broach spire, a gilt weathercock.
    const q = S.person * 1000, T = q * 3.4, w = 22, spire = q * 2.3, slate = mix(c.roofC, 0x4a4f5a, 0.4);
    P.box(w, T, w, 0, T / 2, 0, stone, { mat: MAT.stone, hull: true });
    P.box(w + 2, 2.4, w + 2, 0, T - 1.2, 0, stoneLight, { mat: MAT.stone });
    P.box(w + 1.2, 1.6, w + 1.2, 0, T * 0.62, 0, stoneLight);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      P.box(4, T * 0.55, 4, x * (w / 2 + 1), T * 0.275, z * (w / 2 + 1), stoneDark, { mat: MAT.stone });
      if (!c.low) P.box(4, 4, 4, x * (w / 2 + 0.6), T * 0.55 + 1, z * (w / 2 + 0.6), stoneDark, { mat: MAT.stone, rx: x * z > 0 ? 0.5 : -0.5, yaw: Math.PI / 4 });
    }
    for (const a of (c.low ? [0, Math.PI / 2] : [0, Math.PI / 2, Math.PI, -Math.PI / 2])) {
      const sn = Math.sin(a), cs = Math.cos(a), d = w / 2 + 0.2;
      P.box(6, 13, 0.6, sn * d, T * 0.82, cs * d, 0x2f2a33, { yaw: a });
      P.cyl(3, 3, 0.6, sn * d, T * 0.82 + 6.5, cs * d, 0x2f2a33, 8, { rx: Math.PI / 2, yaw: a });
      if (!c.low) {
        for (let k = 0; k < 3; k++) P.box(6.2, 0.7, 1.4, sn * (d + 0.5), T * 0.82 - 4 + k * 3.6, cs * (d + 0.5), stoneLight, { yaw: a, rx: 0.5 });
        P.pane(2.6, 8, sn * (d + 0.3), T * 0.36, cs * (d + 0.3), 0xa4c6c8, 1, a);
      }
    }
    // the spire: an octagon broached onto the square
    P.cone(w * 0.48, spire, 0, T + spire / 2, 0, snowy(c, slate), 8, { mat: MAT.roof, hull: true, yaw: Math.PI / 8 });
    if (!c.low) for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.cyl(0, 4, 7, x * (w / 2 - 3.2), T + 3.5, z * (w / 2 - 3.2), snowy(c, slate), 3, { yaw: Math.atan2(x, z) + Math.PI, mat: MAT.roof });
    P.cyl(0.4, 0.4, 9, 0, T + spire + 3, 0, iron, 4);
    P.orb(1.6, 1.6, 1.6, 0, T + spire + 1, 0, gilt, { segments: 6, rows: 3 });
    if (!c.low) P.profile([[-3, 0], [3.4, 0], [2.2, 2.6], [-1, 3.4], [-2.4, 1.6]], 0.4, 0, T + spire + 5.8, 0, gilt);
    // the west door
    P.box(9, 16, 0.8, 0, 8, w / 2 + 0.3, stoneLight, { mat: MAT.stone });
    P.box(7, 13, 0.6, 0, 6.5, w / 2 + 0.7, mix(c.pal.trim, 0x2a1d18, 0.2), { mat: MAT.wood });
    return { tall: true };
  },

  crane(P, S, c) {
    // A timber derrick on the stone quay: an A-frame mast, a boom out over the water on a topping rope,
    // a barrel on the hook, the winch under a tiled hood.
    const timber = c.pal.trim, H = S.person * 1900, reach = c.reach * 1000;
    P.box(16, 4, 16, 0, 2, 0, stone, { mat: MAT.stone, hull: true });
    if (!c.low) P.box(17, 1.2, 17, 0, 4.2, 0, stoneLight, { mat: MAT.stone });
    for (const s of [-1, 1]) P.beam([s * 6, 4, -5.5], [0, H + 4, -3], 2.2, timber, { hull: true });
    P.beam([0, 4, 5], [0, H + 4, -3], 1.6, timber);
    P.beam([0, 7, 0], [0, H, reach], 2, 0x9a744d, { hull: true });
    P.beam([0, H + 4, -3], [0, H + 0.6, reach - 0.5], 0.35, 0xcfb38a, { mat: MAT.plain });
    P.beam([0, H - 0.6, reach], [0, H * 0.5, reach], 0.35, 0xcfb38a, { mat: MAT.plain });
    P.cyl(2.6, 2.6, 5.4, 0, H * 0.5 - 2.6, reach, 0x8a6446, 8, { mat: MAT.wood });
    if (!c.low) {
      for (const y of [-4.2, -1]) P.cyl(2.8, 2.8, 0.6, 0, H * 0.5 + y, reach, iron, 8);
      P.cyl(1.6, 1.6, 7.5, 0, 8, -5, 0x8a6446, 8, { rz: Math.PI / 2, mat: MAT.wood });
      P.beam([4.2, 8, -5], [4.2, 5.4, -5], 0.6, iron, { mat: MAT.plain });
      P.box(10, 0.9, 6.4, 0, 12, -5.6, snowy(c, c.roofC), { rx: -0.35, mat: MAT.roof });
    }
    return { tall: true };
  },

  lighthouse(P, S, c) {
    // A limestone light: a round tapering tower with string courses, a gallery, a lantern under a tiled cap.
    const H = S.person * 2200, n = c.low ? 8 : 10;
    P.cyl(13.4, 14.4, 4, 0, 2, 0, stoneDark, 8, { mat: MAT.stone });
    P.cyl(8.6, 11.4, H, 0, 4 + H / 2, 0, stone, n, { mat: MAT.stone, hull: true });
    const gy = 4 + H;
    P.cyl(12, 9, 2.6, 0, gy, 0, stoneLight, 8);
    const ly = gy + 6.4;
    P.light(8.6, 8, 8.6, 0, ly, 0, warm, 4);
    P.cyl(0.4, 8.4, 6.4, 0, ly + 7, 0, snowy(c, c.roofC), 8, { mat: MAT.roof, hull: true });
    P.box(6, 11, 0.8, 0, 9.5, 11.2, mix(c.pal.trim, 0x2a1d18, 0.2), { mat: MAT.wood, rx: -0.03 });
    if (!c.low) {
      P.light(8.6, 8, 8.6, 0, ly, 0, warm, 4, { yaw: Math.PI / 4 });
      P.box(9.4, 1.2, 9.4, 0, ly - 4.6, 0, iron);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.box(0.7, 8, 0.7, Math.sin(a) * 6, ly, Math.cos(a) * 6, iron); }
      P.ring(11.6, 0.45, 0, gy + 4.6, 0, iron, { rx: Math.PI / 2, segments: 12 });
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6; P.box(0.5, 3.4, 0.5, Math.sin(a) * 11.4, gy + 2.9, Math.cos(a) * 11.4, iron); }
      P.cyl(9.2, 9.2, 1.2, 0, 4 + H * 0.5, 0, stoneLight, 10);
      for (const [a, f] of [[0, 0.62], [2.2, 0.4], [-2.4, 0.78]]) {
        const r = 11.4 - 2.8 * f + 0.4;
        P.pane(2.6, 4.4, Math.sin(a) * r, 4 + H * f, Math.cos(a) * r, 0xffe2a8, 1, a);
      }
      P.orb(1.1, 1.1, 1.1, 0, ly + 10.6, 0, gilt, { segments: 6, rows: 3 });
    }
    return { tall: true, light: [0, ly * 0.001, 0] };
  },
};

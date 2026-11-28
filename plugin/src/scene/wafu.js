/**
 * 和风町屋's level unlocks (infra.js): a Japanese town — dark kawara (pal.roof) with turned-up eaves,
 * dark timber (pal.trim), white plaster, vermilion at the shrine pieces, grey granite lanterns, bamboo
 * and straw. Millimetres, the prop's own frame (+Z the front), built with villageKit (village-kit.js).
 *
 *   campfire   篝火 brazier, a red-felt bench under a red parasol       well     井桁 well under a little gable
 *   pen        chicken run in a 四つ目垣 bamboo fence                  garden   ridged beds and a 案山子
 *   lamp       石灯籠 stone lantern                                     stall    屋台 under a hipped kawara roof
 *   fountain   手水舎 water basin under a vermilion pavilion           windmill 水車小屋 water-wheel mill (no sails)
 *   clockTower 火の見櫓 fire-watch tower with its bell                 tallTower 五重塔 five-storey pagoda
 *   crane      timber derrick lifting a rice bale                       lighthouse 灯明台 stone lantern light
 */
import { MAT, TAU } from "./geo.js";
import { mix } from "./house-parts.js";
import { snowy } from "./village-kit.js";

const VERM = 0xd24a2e, BLACK = 0x2a2530, stone = 0xbab5ab, stoneDark = 0x8f8a84, paper = 0xf6ecd6;
const bamboo = 0x9fae5c, straw = 0xc9a660, rope = 0xd8c08a, iron = 0x34343a, bronze = 0x6e5a3a, water = 0x5b9fb0, warm = 0xffd28a;
const leaf = 0x5f9448, leafLight = 0x86b85e;

/** a ridge with its end tiles (鬼瓦) raised: length along x after yaw */
function ridge(P, len, x, y, z, col, yaw = 0, k = 1) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  P.box(len, 1.5 * k, 1.6 * k, x, y, z, col, { yaw });
  for (const s of [-1, 1]) P.box(1.6 * k, 3 * k, 2 * k, x + cs * s * len / 2, y + 0.8 * k, z - sn * s * len / 2, col, { yaw });
}
/** a red paper lantern (提灯): glowing, black caps */
function chochin(P, x, y, z, r = 1.8) {
  P.orb(r, r * 1.25, r, x, y, z, 0xe24234, { lit: 4, segments: 8, rows: 5 });
  for (const s of [-1, 1]) P.cyl(r * 0.55, r * 0.55, 0.6, x, y + s * r * 1.25, z, BLACK, 6);
}
/** a white hen with a red comb, facing yaw */
function hen(P, x, z, yaw, low) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), p = (a, b) => [x + a * cs + b * sn, z - a * sn + b * cs];
  P.orb(2.2, 2, 2.9, x, 3.2, z, 0xf6f2ea, { yaw, segments: 6, rows: 4 });
  const [tx, tz] = p(0, -2.6), [hx, hz] = p(0, 2.4);
  P.box(1.4, 2.6, 0.8, tx, 4.6, tz, 0xece6da, { yaw, rx: -0.5 });
  P.orb(1.1, 1.2, 1.1, hx, 5.6, hz, 0xf6f2ea, { segments: 5, rows: 3 });
  if (low) return;
  const [cx, cz] = p(0, 2.3), [bx, bz] = p(0, 3.5);
  P.box(0.5, 1, 1.4, cx, 6.9, cz, 0xd63b2f, { yaw });
  P.cone(0.45, 1, bx, 5.5, bz, 0xf0b43c, 4, { rx: Math.PI / 2, yaw });
}

export const wafuStreets = {
  campfire(P, S, c) {
    // 篝火: an iron basket on three legs, and beside it a red-felt bench under a big red parasol (野点傘).
    const bx = 8, bz = 3;
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + 0.3;
      P.beam([bx + Math.sin(a) * 5.4, 0, bz + Math.cos(a) * 5.4], [bx + Math.sin(a) * 3, 15.6, bz + Math.cos(a) * 3], 0.8, iron, { mat: MAT.plain });
    }
    P.cyl(4.8, 3, 4.6, bx, 17.4, bz, iron, 8, { hull: true });
    if (!c.low) P.ring(3.8, 0.45, bx, 11, bz, iron, { rx: Math.PI / 2, segments: 8 });
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.6;
      P.beam([bx + Math.sin(a) * 1.4, 18.4, bz + Math.cos(a) * 1.4], [bx + Math.sin(a) * 3.8, 21.4, bz + Math.cos(a) * 3.8], 1, 0x6e4f3a, { mat: MAT.bark });
    }
    P.flame(bx, 19.4, bz, 3, 9, 0xffa548, 0.5);
    P.flame(bx - 1.6, 19.4, bz + 0.8, 1.8, 6, 0xef7137, -0.7);
    // the bench (床几) with its red felt, a teapot and two cups
    const ex = -8, ez = 6;
    for (const [x, z] of [[-7, -2.4], [7, -2.4], [-7, 2.4], [7, 2.4]]) P.box(1, 7.4, 1, ex + x, 3.7, ez + z, c.pal.trim);
    P.box(16.6, 0.8, 6.8, ex, 7.8, ez, VERM, { hull: true });
    P.box(16.6, 2.6, 0.4, ex, 6.9, ez + 3.4, VERM);
    if (!c.low) {
      P.orb(1.4, 1.2, 1.4, ex - 3, 9.3, ez, 0x3c4a5a, { segments: 6, rows: 3 });
      for (const x of [1.5, 4]) P.cyl(0.8, 0.6, 1.2, ex + x, 8.8, ez, 0xe9e2d2, 6);
    }
    // the parasol: a long pole, a shallow red canopy
    const px = -7, pz = -4, ph = 37;
    P.beam([px, 0, pz], [px, ph, pz], 0.8, 0xc9a77a);
    P.cone(14, 5.5, px, ph - 1.2, pz, VERM, 12, { hull: true });
    if (!c.low) P.cyl(0.5, 0.9, 2, px, ph + 2.4, pz, BLACK, 6);
    return { light: [bx * 0.001, 0.022, bz * 0.001] };
  },

  well(P, S, c) {
    // 井戸: a stone curb with the crossed timbers of a 井桁 on top, a pulley under a little gable, two buckets.
    const wood = c.pal.trim, woodLight = mix(wood, 0xc8a27a, 0.4), top = 25, tile = snowy(c, c.roofC);
    P.cyl(7, 7.6, 6, 0, 3, 0, stone, 8, { mat: MAT.stone, hull: true });
    P.cyl(6, 6, 0.4, 0, 5.9, 0, water, 8);
    for (const s of [-1, 1]) {
      P.box(20, 2, 2, 0, 7, s * 5.2, woodLight, { mat: MAT.wood, hull: true });
      P.box(2, 2, 20, s * 5.2, 9, 0, woodLight, { mat: MAT.wood, hull: true });
      P.box(1.8, top, 1.8, s * 9.4, top / 2, 0, wood, { mat: MAT.wood });
    }
    P.box(20.6, 1.6, 1.6, 0, top, 0, wood);
    P.cyl(1.8, 1.8, 0.8, 0, 22.4, 0, woodLight, 8, { rx: Math.PI / 2 });
    P.beam([-1.6, 22.4, 0], [-1.6, 12.2, 0], 0.3, rope, { mat: MAT.plain });
    P.beam([1.6, 22.4, 0], [1.6, 19.6, 0], 0.3, rope, { mat: MAT.plain });
    P.cyl(2, 1.7, 2.8, -1.6, 10.8, 0, woodLight, 6, { mat: MAT.wood });
    P.cyl(2, 1.7, 2.8, 1.6, 18.2, 0, woodLight, 6, { mat: MAT.wood });
    P.gable({ w: 19, d: 13, y0: top + 0.8, y1: top + 6.6, ovr: 2, side: 2, th: 1.3, col: tile });
    if (!c.low) {
      ridge(P, 22.4, 0, top + 7.6, 0, mix(c.roofC, BLACK, 0.35));
      for (const s of [-1, 1]) P.cyl(1.9, 1.7, 0.4, s * 2.4, 0.2, 9.6, stoneDark, 6);
    }
  },

  pen(P, S, c) {
    // A chicken run: a 四つ目垣 bamboo lattice fence, the coop on short legs under a kawara gable, hens.
    const W = 46, D = 32, H = 11, woodLight = mix(c.pal.trim, 0xc8a27a, 0.4);
    const sides = [[[-W / 2, -D / 2], [W / 2, -D / 2]], [[W / 2, -D / 2], [W / 2, D / 2]], [[-W / 2, D / 2], [-W / 2, -D / 2]], [[-W / 2, D / 2], [-5, D / 2]], [[5, D / 2], [W / 2, D / 2]]];
    for (const [[ax, az], [bx, bz]] of sides) {
      const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      for (const y of (c.low ? [4, 9] : [3, 6.5, 10])) P.box(0.7, 0.7, len, (ax + bx) / 2, y, (az + bz) / 2, bamboo, { yaw });
      const n = Math.round(len / (c.low ? 11 : 3.4));
      for (let k = 0; k <= n; k++) {
        const t = k / n, post = k === 0 || k === n || (!c.low && k % 3 === 0);
        P.box(post ? 1.3 : 0.6, post ? H + 1 : H, post ? 1.3 : 0.6, ax + (bx - ax) * t, (post ? H + 1 : H) / 2, az + (bz - az) * t, post ? mix(bamboo, 0x5a4a2a, 0.35) : bamboo);
      }
    }
    // the coop
    const cx = 11, cz = -7;
    for (const [x, z] of [[-6, -4], [6, -4], [-6, 4], [6, 4]]) P.box(1, 3.4, 1, cx + x, 1.7, cz + z, c.pal.trim);
    P.box(14, 9, 10, cx, 7.5, cz, woodLight, { mat: MAT.wood, hull: true });
    P.box(3.6, 4.4, 0.4, cx - 3, 5.8, cz + 5.1, 0x2a2224);
    P.box(3.6, 0.6, 8, cx - 3, 1.7, cz + 8.2, woodLight, { rx: 0.42, mat: MAT.wood });
    P.gable({ w: 14, d: 10, y0: 12, y1: 16.4, ovr: 1.6, side: 1.4, th: 1.1, col: snowy(c, c.roofC) });
    if (!c.low) P.box(16.4, 1.2, 1.4, cx, 17, cz, mix(c.roofC, BLACK, 0.35));
    for (const [x, z, yaw] of (c.low ? [[-8, 4, 0.6]] : [[-8, 4, 0.6], [-14, -6, 2.2], [0, 8, -0.9], [4, -1, 2.9]])) hen(P, x, z, yaw, c.low);
    if (!c.low) {
      P.orb(5, 2.4, 4, -13, 0, -9.5, snowy(c, straw), { dome: true, segments: 8, rows: 3, mat: MAT.wood });
      P.box(8, 1.6, 2.4, -3, 0.8, 6, woodLight, { mat: MAT.wood });
    }
  },

  garden(P, S, c) {
    // 畑: four earthed-up ridges (daikon, cabbages, leeks, aubergines), a 案山子 in a straw hat, bamboo edging.
    const w = c.p.w * 1000, d = c.p.d * 1000, n = c.low ? 3 : 6;
    for (let r = 0; r < 4; r++) {
      const z = -d / 2 + 4 + r * (d - 8) / 3;
      P.profile([[-3.4, 0], [3.4, 0], [2.2, 2.6], [-2.2, 2.6]], w - 14, -4, 0, z, 0x6b4f3a, { yaw: Math.PI / 2, mat: MAT.soil });
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + 6 + k * (w - 22) / (n - 1);
        if (r === 0) {
          for (let j = 0; j < 3; j++) P.box(0.6, 4.6, 1.6, x + (j - 1) * 1.1, 4.6, z, leaf, { rz: (j - 1) * 0.45 });
          if (!c.low) P.cyl(0.9, 0.9, 1.2, x, 2.9, z, 0xf2efe6, 6);
        } else if (r === 1) P.orb(2.3, 1.8, 2.3, x, 3.6, z, leafLight, { segments: 6, rows: 3 });
        else if (r === 2) for (let j = 0; j < (c.low ? 1 : 3); j++) P.box(0.5, 5, 0.5, x + (j - 1) * 0.9, 5, z, j % 2 ? leaf : leafLight);
        else {
          P.orb(2, 2.6, 2, x, 4.4, z, 0x4f7f3e, { segments: 6, rows: 3 });
          if (!c.low) P.orb(0.8, 1.3, 0.8, x + 1.4, 3.6, z + 0.8, 0x5a3a6e, { segments: 4, rows: 2 });
        }
      }
    }
    // the scarecrow: a cross of poles, an indigo coat, a straw kasa
    const sx = w / 2 - 6;
    P.beam([sx, 0, 0], [sx, 19, 0], 0.9, c.pal.trim);
    P.beam([sx, 14.6, -6], [sx, 14.6, 6], 0.8, c.pal.trim);
    P.box(2.6, 7, 5.4, sx, 12, 0, c.accent, { hull: true });
    P.orb(1.9, 2.1, 1.9, sx, 17.8, 0, paper, { segments: 6, rows: 4 });
    P.cone(4.2, 2.4, sx, 20.4, 0, snowy(c, straw), 8, { hull: true });
    // bamboo edging along the front and the sides
    for (const [[ax, az], [bx, bz]] of [[[-w / 2 - 2, d / 2 + 2], [w / 2 + 2, d / 2 + 2]], [[-w / 2 - 2, -d / 2 - 2], [-w / 2 - 2, d / 2 + 2]], [[w / 2 + 2, -d / 2 - 2], [w / 2 + 2, d / 2 + 2]]]) {
      const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      for (const y of [2, 4.6]) P.box(0.6, 0.6, len, (ax + bx) / 2, y, (az + bz) / 2, bamboo, { yaw });
      const m = Math.round(len / (c.low ? 20 : 10));
      for (let k = 0; k <= m; k++) P.box(1, 6, 1, ax + (bx - ax) * k / m, 3, az + (bz - az) * k / m, mix(bamboo, 0x5a4a2a, 0.3));
    }
    if (!c.low) P.cyl(2.2, 1.9, 3, sx - 4, 1.5, d / 2 - 3, mix(c.pal.trim, 0xc8a27a, 0.4), 8, { mat: MAT.wood });
  },

  lamp(P, S, c) {
    // 石灯籠 (kasuga): base, shaft, a wide 中台, the lit fire box, a six-sided kasa, the hōju on top.
    const k = S.person / 0.036 * 1.08, y = (v) => v * k;
    P.cyl(3.6 * k, 4.2 * k, y(2.4), 0, y(1.2), 0, stoneDark, 6, { mat: MAT.stone });
    P.cyl(1.5 * k, 1.9 * k, y(17), 0, y(10.9), 0, stone, 6, { mat: MAT.stone });
    P.cyl(3.8 * k, 2.4 * k, y(2.8), 0, y(20.8), 0, stone, 6, { mat: MAT.stone });
    P.light(4.4 * k, y(5.6), 4.4 * k, 0, y(25), 0, warm, 4);
    if (!c.low) for (const s of [-1, 1]) P.box(1 * k, y(5.6), 1 * k, s * 2.6 * k, y(25), 0, stone, { mat: MAT.stone });
    P.cyl(1.4 * k, 5.4 * k, y(3.4), 0, y(29.5), 0, stone, 6, { mat: MAT.stone });
    if (!c.low) P.orb(1.4 * k, 1.9 * k, 1.4 * k, 0, y(32.6), 0, stone, { segments: 6, rows: 3 });
    return { light: [0, y(25) * 0.001, 0] };
  },

  stall(P, S, c) {
    // 屋台: a timber counter, four posts, a hipped kawara roof with its eaves turned up, noren and a lantern.
    const wood = c.pal.trim, woodLight = mix(wood, 0xc8a27a, 0.4), q = S.person * 1000, ch = q * 0.42, H = q * 1.42;
    P.box(22, ch, 11, 0, ch / 2, -1.5, woodLight, { mat: MAT.wood, hull: true });
    P.box(23.4, 1, 12.4, 0, ch + 0.5, -1.5, wood, { mat: MAT.wood });
    if (!c.low) for (let k = 0; k < 6; k++) P.box(0.6, ch - 2, 0.5, -9 + k * 3.6, ch / 2, 4.1, wood);
    for (const x of [-11, 11]) for (const z of [-6.6, 4.6]) P.box(1.4, H, 1.4, x, H / 2, z, wood);
    P.hip({ w: 30, d: 20, y0: H + 0.4, y1: H + 8, ridge: 14, lift: 2.2, col: snowy(c, c.roofC), fascia: wood, z: -1 });
    if (!c.low) ridge(P, 15, 0, H + 8.6, -1, mix(c.roofC, BLACK, 0.35));
    for (let k = 0; k < 3; k++) P.box(6.6, 9, 0.4, (k - 1) * 6.9, H - 4.6, 5.6, c.accent);
    if (!c.low) P.disc(1.4, 0, H - 4.2, 5.85, paper, 10);
    chochin(P, 12.6, H - 6.2, 5.8);
    if (!c.low) {
      P.beam([12.6, H - 0.4, 5.8], [12.6, H - 3.8, 5.8], 0.3, BLACK, { mat: MAT.plain });
      for (const [x, col] of [[-7, 0x2c2a30], [-3.6, 0xb8322a], [0.2, 0xe8e0cf]]) P.cyl(2, 1.2, 1.4, x, ch + 1.7, -1, col, 8);
      for (const x of [5, 8]) { P.cyl(1.2, 1.2, 4, x, ch + 3, -2, 0xece4d2, 6); P.cyl(0.5, 0.7, 1.4, x, ch + 5.6, -2, 0xece4d2, 6); }
    }
    return { light: [0.0126, (H - 6.2) * 0.001, 0.0058] };
  },

  fountain(P, S, c) {
    // 手水舎: a stone trough fed by a bamboo spout, ladles across it, under a vermilion pavilion's kawara roof.
    const wood = c.pal.trim, q = S.person * 1000, H = q * 0.85;
    P.box(30, 2, 24, 0, 1, 0, stoneDark, { mat: MAT.stone, hull: true });
    P.box(18, 6.4, 8, 0, 5.2, 0, stone, { mat: MAT.stone, hull: true });
    P.box(16, 0.4, 6, 0, 8.3, 0, water, { mat: MAT.pond });
    P.beam([0, 2, -5.6], [0, 13.4, -5.6], 1.6, bamboo, { mat: MAT.plain });
    P.beam([0, 12.8, -5.6], [0, 11.2, -1.4], 1.1, bamboo, { mat: MAT.plain });
    P.beam([0, 11, -1.2], [0, 8.5, -0.8], 0.8, 0xcfeaf2, { mat: MAT.plain });
    if (!c.low) for (const x of [-5, 0, 5]) {
      P.beam([x, 8.8, 4.2], [x + 0.6, 9, -2.4], 0.35, 0xd8b98a, { mat: MAT.plain });
      P.cyl(1, 0.9, 1.2, x, 9.3, 4.6, mix(wood, 0xc8a27a, 0.5), 6);
    }
    for (const x of [-13, 13]) for (const z of [-9.6, 9.6]) P.cyl(1, 1.1, H, x, 2 + H / 2, z, VERM, 6, { hull: true });
    for (const z of [-9.6, 9.6]) P.box(29, 1.6, 1.6, 0, H + 1.4, z, VERM);
    for (const x of [-13, 13]) P.box(1.6, 1.6, 22, x, H + 1.4, 0, BLACK);
    P.hip({ w: 32, d: 25, y0: H + 2.6, y1: H + 11, ridge: 15, lift: 2.6, col: snowy(c, c.roofC), fascia: mix(wood, BLACK, 0.2), rows: c.low ? 1 : 2 });
    if (!c.low) ridge(P, 16, 0, H + 11.6, 0, mix(c.roofC, BLACK, 0.35));
    return { flagY: (H + 12.4) * 0.001 };
  },

  windmill(P, S, c) {
    // 水車小屋: a thatched mill house, its wheel turned by a flume on stilts (no sails: a style without wind mills).
    const wood = c.pal.trim, woodLight = mix(wood, 0xc8a27a, 0.4), hx = -2, R = 13, wy = 14, wx = 11.6;
    P.box(18, 10, 15, hx, 5, 0, woodLight, { mat: MAT.wood, hull: true });
    P.box(18.2, 5.6, 15.2, hx, 12.8, 0, c.pal.wall, { mat: MAT.wall });
    P.box(18.6, 1, 15.6, hx, 10, 0, wood);
    P.hip({ w: 25, d: 22, y0: 15, y1: 30, ridge: 10, col: snowy(c, straw), fascia: 0x9e7f48, th: 2.6, x: hx, mat: MAT.wood });
    P.box(12.4, 2.2, 3.4, hx, 30.4, 0, snowy(c, mix(wood, 0x2a1d18, 0.2)));
    P.box(5, 9.4, 0.5, hx - 3, 4.9, 7.6, 0x2a2224);
    if (c.low) {
      P.cyl(R, R, 3, wx, wy, 0, woodLight, 10, { rz: Math.PI / 2, mat: MAT.wood });
      P.box(3.4, 2, 19, wx, 28.6, -9.5, woodLight);
      return { tall: true };
    }
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) P.box(1.2, 0.9, 0.9, hx + s * 3.6 + (k - 1) * 0.1, 13 - k * 1.4 + 1.4, 7.7, wood);
    P.pane(5, 3.4, hx + 3.6, 12.8, 7.7, paper, 1);
    // the wheel: two rims, paddles between them, spokes, the axle into the house
    for (const x of [wx - 1.5, wx + 1.5]) {
      P.ring(R, 0.8, x, wy, 0, mix(wood, 0x2a1d18, 0.15), { yaw: Math.PI / 2, segments: 12 });
      for (let k = 0; k < 2; k++) P.box(0.8, 2 * R, 0.8, x, wy, 0, wood, { rx: k * Math.PI / 2 + 0.4 });
    }
    for (let k = 0; k < 12; k++) {
      const a = k * TAU / 12;
      P.box(4, 3.2, 0.5, wx, wy + Math.cos(a) * (R - 0.6), Math.sin(a) * (R - 0.6), woodLight, { rx: a });
    }
    P.cyl(1.6, 1.6, 8, wx - 3, wy, 0, wood, 8, { rz: Math.PI / 2 });
    // the flume on its stilts, water spilling onto the wheel, the tail race under it
    P.box(3.4, 2, 19, wx, 28.6, -9.5, woodLight, { mat: MAT.wood });
    P.box(2.4, 0.4, 19, wx, 29.5, -9.5, water);
    for (const z of [-17, -9]) for (const s of [-1, 1]) P.box(0.9, 27.6, 0.9, wx + s * 1.4, 13.8, z, wood);
    P.box(2.4, 4.6, 0.4, wx, 26.4, 0.4, 0xcfeaf2);
    P.box(5, 0.5, 30, wx, 0.25, 0, water, { mat: MAT.pond });
    return { tall: true };
  },

  clockTower(P, S, c) {
    // 火の見櫓: four splayed legs braced storey by storey, a ladder, the lookout deck under a little roof,
    // the alarm bell (半鐘) hanging in it.
    const wood = c.pal.trim, H = S.person * 2700, levels = [0, H * 0.34, H * 0.68, H];
    const half = (y) => 9 - 4 * y / H, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [x, z] of corners) P.beam([x * 9, 0, z * 9], [x * 5, H, z * 5], 1.5, wood, { hull: true });
    for (let l = 1; l < levels.length; l++) {
      const y = levels[l], y0 = levels[l - 1], h1 = half(y), h0 = half(y0);
      for (let i = 0; i < 4; i++) {
        const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
        P.beam([ax * h1, y, az * h1], [bx * h1, y, bz * h1], 1, wood);
        if (c.low) continue;
        P.beam([ax * h0, y0 + 1, az * h0], [bx * h1, y - 1, bz * h1], 0.6, wood);
        P.beam([bx * h0, y0 + 1, bz * h0], [ax * h1, y - 1, az * h1], 0.6, wood);
      }
    }
    if (!c.low) {
      for (const s of [-1, 1]) P.beam([s * 1.6, 0, 10.4], [s * 1.6, H, 6.4], 0.6, mix(wood, 0xc8a27a, 0.3));
      for (let k = 1; k < 12; k++) { const t = k / 12; P.box(3.2, 0.5, 0.5, 0, H * t, 10.4 - 4 * t, mix(wood, 0xc8a27a, 0.3)); }
    }
    P.box(14, 1.2, 14, 0, H + 0.6, 0, mix(wood, 0xc8a27a, 0.35), { mat: MAT.wood });
    for (const [x, z] of corners) P.box(0.9, 13, 0.9, x * 6.4, H + 6.5, z * 6.4, wood);
    if (!c.low) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.box(13, 0.8, 0.8, Math.sin(a) * 6.4, H + 5, Math.cos(a) * 6.4, wood, { yaw: a }); }
    P.hip({ w: 17, d: 17, y0: H + 13, y1: H + 19.4, lift: 1.6, col: snowy(c, c.roofC), fascia: wood, thin: c.low });
    P.cyl(0.5, 0.9, 3, 0, H + 20.6, 0, iron, 4);
    P.beam([0, H + 12.6, 0], [0, H + 10.4, 0], 0.4, iron, { mat: MAT.plain });
    P.cyl(1.4, 2.4, 3.6, 0, H + 8.6, 0, bronze, 8);
    // the watchman's lantern hangs at the front corner
    if (!c.low) P.beam([5.6, H + 12.8, 5.6], [5.6, H + 10.6, 5.6], 0.3, BLACK, { mat: MAT.plain });
    chochin(P, 5.6, H + 8.6, 5.6, 1.6);
    return { tall: true, light: [0.0056, (H + 8.6) * 0.001, 0.0056] };
  },

  tallTower(P, S, c) {
    // 五重塔: five storeys on a stone podium, each under a wide kawara roof with its corners turned up,
    // the bronze sōrin (rings and a jewel) on top.
    const q = S.person * 1000, wood = c.pal.trim, tile = snowy(c, c.roofC), brackets = mix(wood, 0x000000, 0.25);
    P.box(30, 3, 30, 0, 1.5, 0, stoneDark, { mat: MAT.stone, hull: true });
    P.box(10, 1.5, 4, 0, 0.75, 16.6, stone, { mat: MAT.stone });
    let y = 3;
    for (let k = 0; k < 5; k++) {
      const s = 17 - 1.2 * k, h = q * (0.46 - 0.02 * k), e = s / 2 + 8.6 - 0.3 * k;
      P.box(s, h, s, 0, y + h / 2, 0, VERM, { mat: MAT.wall, hull: true });
      if (!c.low) P.box(s * 0.42, h * 0.5, 0.4, 0, y + h * 0.48, s / 2 + 0.2, k ? paper : 0x2a2224);
      P.box(s + 2, 2, s + 2, 0, y + h + 0.6, 0, brackets);
      const y0 = y + h + 1.6, last = k === 4, rise = last ? e * 0.95 : e * 0.5, y1 = y0 + rise;
      P.hip({ w: 2 * e, d: 2 * e, y0, y1, lift: 3.6, col: tile, fascia: brackets, th: 1.3, hull: k === 0, thin: c.low });
      const next = 17 - 1.2 * (k + 1);
      y = last ? y1 : y0 + rise * (1 - next / (2 * e)) - 0.4;
    }
    // the sōrin: base, mast, rings, the flame-shaped fin and the jewel
    const sp = q * 1.55;
    P.cyl(2.2, 2.8, 2.6, 0, y + 0.6, 0, bronze, 6);
    P.cyl(0.6, 0.8, sp, 0, y + sp / 2, 0, 0x7d6a45, 6);
    for (let i = 0; i < (c.low ? 2 : 5); i++) P.cyl(2.1 - i * 0.15, 2.1 - i * 0.15, 0.8, 0, y + 6 + i * 3.2, 0, bronze, 6);
    if (!c.low) P.box(3.4, 3.4, 0.4, 0, y + sp - 4, 0, bronze, { rz: Math.PI / 4 });
    P.orb(1.3, 1.6, 1.3, 0, y + sp + 0.6, 0, 0xc9a24a, { segments: 6, rows: 3 });
    return { tall: true };
  },

  crane(P, S, c) {
    // A harbour derrick: a battered stone block, a timber mast and boom, a capstan, a straw rice bale (俵) on the hook.
    const wood = c.pal.trim, woodLight = mix(wood, 0xc8a27a, 0.4), H = S.person * 1700, reach = c.reach * 1000;
    P.cyl(9, 11.2, 7, 0, 3.5, 0, stone, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    P.box(2.6, H - 3, 2.6, 0, 7 + (H - 3) / 2, -2.5, wood, { mat: MAT.wood, hull: true });
    P.beam([0, 12, -1], [0, H, reach], 1.8, woodLight, { hull: true });
    P.beam([0, H + 4, -2.5], [0, H + 0.4, reach - 0.4], 0.35, rope, { mat: MAT.plain });
    P.beam([0, H + 4, -2.5], [0, 7, -7.4], 0.35, rope, { mat: MAT.plain });
    P.beam([0, H - 0.6, reach], [0, H * 0.45 + 2.8, reach], 0.35, rope, { mat: MAT.plain });
    P.cyl(2.8, 2.8, 7.4, 0, H * 0.45, reach, snowy(c, straw), 8, { rz: Math.PI / 2, mat: MAT.wood });
    P.cyl(1.8, 1.8, 4.2, 3.6, 9.1, 3, woodLight, 8, { mat: MAT.wood });
    if (!c.low) {
      for (const x of [-2.2, 2.2]) P.cyl(3, 3, 0.6, x, H * 0.45, reach, rope, 8, { rz: Math.PI / 2 });
      for (const x of [-3.8, 3.8]) P.cyl(2.2, 2.2, 0.4, x, H * 0.45, reach, mix(straw, 0x6e5a3a, 0.3), 8, { rz: Math.PI / 2 });
      for (const a of [0.3, 0.3 + Math.PI / 2]) P.box(9, 0.6, 0.6, 3.6, 10.6, 3, wood, { yaw: a });
    }
    return { tall: true };
  },

  lighthouse(P, S, c) {
    // 灯明台: a battered stone base, a tall stone shaft, the lit lattice fire house, a kawara kasa and jewel.
    const wood = c.pal.trim, sh = S.person * 1400, top = 12 + sh;
    P.cyl(10.4, 14.4, 12, 0, 6, 0, stoneDark, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    P.cyl(4.6, 6.2, sh, 0, 12 + sh / 2, 0, stone, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    P.box(15, 3, 15, 0, top + 1.5, 0, stone, { mat: MAT.stone });
    const ly = top + 8.5;
    P.light(10, 11, 10, 0, ly, 0, warm, 4);
    if (!c.low) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(1.4, 11, 1.4, x * 5, ly, z * 5, wood);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a);
        P.box(10, 0.6, 0.5, sn * 5.1, ly, cs * 5.1, wood, { yaw: a });
        P.box(0.6, 11, 0.5, sn * 5.1, ly, cs * 5.1, wood, { yaw: a });
      }
    }
    P.hip({ w: 21, d: 21, y0: ly + 6, y1: ly + 13.5, lift: 2.2, col: snowy(c, c.roofC), fascia: wood, thin: c.low });
    P.orb(1.8, 2.2, 1.8, 0, ly + 15.4, 0, bronze, { segments: 6, rows: 3 });
    return { tall: true, light: [0, ly * 0.001, 0] };
  },
};

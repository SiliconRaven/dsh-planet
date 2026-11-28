/**
 * 新中式's level unlocks that guofeng.js did not have (infra.js: the pavilion, pagodas, lantern posts and
 * the stall were there): the hearth, well, pen, garden, plaza fountain and harbour crane, in the same
 * language — white stone plinths, dark tile turned up at the corners with slim gold fascias, red
 * columns, red lanterns, light strips that glow at night. Millimetres, the prop's own frame (+Z the
 * front), built with villageKit (village-kit.js).
 *
 *   campfire  a bronze 鼎 burning on a stone terrace, drum stools, a lantern post
 *   well      井亭: a round stone well head and windlass under a red-columned pavilion
 *   pen       鸭栏: ducks and a pond behind low white walls with a round lattice window
 *   garden    菜圃: stone-edged beds either side of a slab path, a bamboo 瓜架 with hanging gourds
 *   fountain  太湖石: a scholar's stone in an octagonal pool with lotus leaves and a light strip
 *   crane     a red mast and dark boom lifting a wine jar, the winch under a little tiled roof
 */
import { MAT, TAU } from "./geo.js";
import { mix } from "./house-parts.js";
import { snowy } from "./village-kit.js";
import { mulberry32 } from "./util.js";
import { GOLD, LAMP, RED, SLATE, STONE_D, STONE_W } from "./guofeng.js";

const bronze = 0x5b4a3a, wood = 0x4a3a32, bamboo = 0x9fae5c, whiteWall = 0xf1f0ea, water = 0x4f9fb8, leaf = 0x5f9a4a;

/** a red lantern: a glowing globe, gold caps */
function lantern(P, x, y, z, r = 1.8) {
  P.orb(r, r * 1.18, r, x, y, z, 0xe24234, { lit: 4, segments: 8, rows: 5 });
  for (const s of [-1, 1]) P.cyl(r * 0.5, r * 0.5, 0.5, x, y + s * r * 1.15, z, GOLD, 6);
}
/** a white duck, facing yaw, its body at y */
function duck(P, x, y, z, yaw, low) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), p = (b) => [x + b * sn, z + b * cs];
  P.orb(2.1, 1.7, 3, x, y + 1.7, z, 0xf8f6f0, { yaw, segments: 6, rows: 4 });
  const [hx, hz] = p(2.4), [bx, bz] = p(3.6);
  P.orb(1.1, 1.2, 1.1, hx, y + 4, hz, 0xf8f6f0, { segments: 5, rows: 3 });
  if (!low) P.box(0.9, 0.5, 1.6, bx, y + 3.8, bz, 0xf09a32, { yaw });
}

export const chineseStreets = {
  campfire(P, S, c) {
    // A bronze tripod cauldron (鼎) burning on a white stone terrace, two drum stools and a bench, a lantern post.
    P.box(26, 1.6, 26, 0, 0.8, 0, STONE_W, { mat: MAT.stone, hull: true });
    P.box(17, 0.6, 17, 0, 1.9, 0, STONE_D, { mat: MAT.stone });
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + Math.PI / 6;
      P.beam([Math.sin(a) * 4.4, 2.2, Math.cos(a) * 4.4], [Math.sin(a) * 3.4, 7.4, Math.cos(a) * 3.4], 1.2, bronze, { mat: MAT.plain });
    }
    P.cyl(5.6, 4.4, 5.4, 0, 9.6, 0, bronze, 10, { hull: true });
    P.cyl(5.9, 5.9, 0.7, 0, 12.4, 0, GOLD, 10);
    for (const s of [-1, 1]) P.ring(1.7, 0.5, s * 3.8, 13.4, 0, GOLD, { arc: Math.PI, segments: 6 });
    P.flame(0, 12.4, 0, 3, 8, 0xffa548, 0.4);
    P.flame(1.6, 12.4, -0.8, 1.8, 5.4, 0xef7137, 0.8);
    for (const s of [-1, 1]) {
      P.cyl(2.6, 2.6, 4.6, s * 9.6, 4.3, 6.6, STONE_D, 8, { mat: MAT.stone });
      if (!c.low) P.cyl(2.7, 2.7, 0.5, s * 9.6, 5.4, 6.6, GOLD, 8);
    }
    P.box(13, 1.2, 4, 0, 5.4, -9.4, STONE_W, { mat: MAT.stone });
    for (const s of [-1, 1]) P.box(2, 3.2, 3.4, s * 5, 3.2, -9.4, STONE_D);
    const lx = 11, lz = -11, H = S.person * 620;
    P.box(1.3, H, 1.3, lx, 1.6 + H / 2, lz, 0x3a3236, { hull: true });
    P.box(4.6, 0.9, 0.9, lx - 1.8, 1.6 + H - 0.4, lz, 0x3a3236);
    lantern(P, lx - 3.4, 1.6 + H - 4.2, lz);
    if (!c.low) P.light(0.5, 6, 0.5, lx + 0.7, 1.6 + H * 0.5, lz, LAMP, 4);
    return { light: [0, 0.0145, 0] };
  },

  well(P, S, c) {
    // 井亭: a round white-stone well head with a windlass, four red columns, a pyramid roof with
    // turned-up corners and a gold finial.
    const H = S.person * 620, tile = snowy(c, c.roofC);
    P.box(22, 1.4, 22, 0, 0.7, 0, STONE_D, { mat: MAT.stone, hull: true });
    P.cyl(5.2, 5.8, 6, 0, 4.4, 0, STONE_W, 8, { mat: MAT.stone, hull: true });
    P.cyl(4.6, 4.6, 0.3, 0, 7.5, 0, water, 8);
    for (const s of [-1, 1]) P.box(1, 9.4, 1, s * 3.6, 6.1, -6.6, wood);
    P.cyl(1.1, 1.1, 6.6, 0, 10, -6.6, mix(wood, 0xb08a5e, 0.4), 6, { rz: Math.PI / 2 });
    P.beam([0, 9.4, -6], [0, 7.2, -1], 0.3, 0xd8c08a, { mat: MAT.plain });
    if (!c.low) {
      P.beam([4.4, 10, -6.6], [4.4, 7.6, -6.6], 0.6, wood);
      P.cyl(1.3, 1.1, 1.8, 0, 7.6, -0.6, mix(wood, 0xb08a5e, 0.4), 6);
    }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      P.cyl(0.85, 0.95, H, x * 8.6, 1.4 + H / 2, z * 8.6, RED, 6);
    }
    const y = 1.4 + H;
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      P.box(18.6, 1.4, 1.4, Math.sin(a) * 8.6, y, Math.cos(a) * 8.6, 0x3e4a52, { yaw: a });
      if (!c.low) P.box(17.4, 0.4, 0.4, Math.sin(a) * 9.4, y - 1.2, Math.cos(a) * 9.4, GOLD, { yaw: a });
    }
    P.hip({ w: 25, d: 25, y0: y + 1, y1: y + 9, lift: 2.6, col: tile, fascia: GOLD, rows: c.low ? 1 : 2, thin: c.low });
    P.cyl(0.6, 1.2, 2.4, 0, y + 10, 0, GOLD, 6);
    P.orb(1.2, 1.2, 1.2, 0, y + 12, 0, GOLD, { segments: 6, rows: 3 });
  },

  pen(P, S, c) {
    // 鸭栏: low white walls with dark tile copings (a round lattice window in the back one), a dark
    // lattice fence and gate in front, a pond, ducks, a little duck house with turned-up eaves.
    const W = 46, D = 32, h = 9.5, cope = mix(c.roofC, 0x000000, 0.1);
    for (const [len, x, z, yaw] of [[W, 0, -D / 2, 0], [D, -W / 2, 0, Math.PI / 2], [D, W / 2, 0, Math.PI / 2]]) {
      P.box(len, h, 2.2, x, h / 2, z, whiteWall, { yaw, mat: MAT.wall, hull: true });
      P.box(len + 1.6, 1.3, 3.8, x, h + 0.65, z, snowy(c, cope), { yaw });
      if (!c.low) P.box(len + 1.2, 0.6, 1.2, x, h + 1.5, z, mix(cope, 0x000000, 0.35), { yaw });
    }
    if (!c.low) {
      P.disc(3.6, 0, h * 0.55, -D / 2 + 1.15, mix(whiteWall, SLATE, 0.55), 12);
      P.ring(3.7, 0.5, 0, h * 0.55, -D / 2 + 1.2, STONE_D, { segments: 12 });
      for (const r of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) P.box(0.4, 7, 0.4, 0, h * 0.55, -D / 2 + 1.3, wood, { rz: r });
      for (const s of [-1, 1]) P.box(2.6, 1, 3.6, s * (W / 2 + 1.4), h + 1.2, -D / 2, snowy(c, cope), { rz: s * 0.45 });
    }
    // the fence and gate in front
    for (const s of [-1, 1]) {
      const x0 = s * 5, x1 = s * W / 2, n = c.low ? 2 : 6;
      for (const y of [3, 7.4]) P.box(Math.abs(x1 - x0), 0.7, 0.7, (x0 + x1) / 2, y, D / 2, wood);
      for (let k = 0; k <= n; k++) P.box(0.8, 8.4, 0.8, x0 + (x1 - x0) * k / n, 4.2, D / 2, wood);
      if (!c.low) P.box(1.4, 10, 1.4, x0, 5, D / 2, RED);
    }
    // the pond and the ducks
    P.cyl(8, 8.4, 0.8, -11, 0.4, 5, STONE_W, 10, { mat: MAT.stone });
    P.cyl(7.2, 7.2, 0.3, -11, 0.9, 5, water, 10, { mat: MAT.pond });
    for (const [x, y, z, yaw] of (c.low ? [[-12, 0.4, 4, 0.5]] : [[-12, 0.4, 4, 0.5], [-8, 0.4, 8, -1.8], [6, 0, 4, 2.4]])) duck(P, x, y, z, yaw, c.low);
    // the duck house
    const hx = 12, hz = -8;
    P.box(12, 1.2, 9, hx, 0.6, hz, STONE_W, { mat: MAT.stone });
    P.box(10, 6, 7, hx, 4.2, hz, whiteWall, { mat: MAT.wall, hull: true });
    P.box(3.2, 3.6, 0.4, hx - 2, 3, hz + 3.6, 0x2a2224);
    P.hip({ w: 13.4, d: 10.4, y0: 7.4, y1: 11.4, ridge: 5, lift: 1.4, col: snowy(c, c.roofC), fascia: GOLD, thin: c.low, x: hx, z: hz });
  },

  garden(P, S, c) {
    // 菜圃: two white-stone-edged beds of greens either side of a slab path, a bamboo 瓜架 over the path
    // hung with gourds, bamboo edging in front.
    const w = c.p.w * 1000, d = c.p.d * 1000, n = c.low ? 2 : 4;
    for (const s of [-1, 1]) {
      const x = s * (w / 4 + 1.5), bw = w / 2 - 9, bd = d - 6;
      for (const t of [-1, 1]) {
        P.box(bw + 1.6, 2.2, 1.6, x, 1.1, t * bd / 2, STONE_W, { mat: MAT.stone });
        P.box(1.6, 2.2, bd, x + t * bw / 2, 1.1, 0, STONE_W, { mat: MAT.stone });
      }
      P.box(bw - 1, 0.6, bd - 1, x, 1.9, 0, 0x5f4636, { mat: MAT.soil });
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        const px = x + (j - 0.5) * bw * 0.5, pz = -bd / 2 + bd * (i + 0.5) / n;
        P.orb(2.1, 2.6, 2.1, px, 3.6, pz, (i + j) % 2 ? 0x9fcf6a : 0x7fb85a, { segments: 6, rows: 3 });
      }
    }
    for (let k = 0; k < (c.low ? 3 : 6); k++) P.box(5.4, 0.8, 4.6, 0, 0.4, -d / 2 + 4 + k * (d - 8) / (c.low ? 2 : 5), STONE_D, { mat: MAT.stone });
    // the trellis: four bamboo posts, rails, leaves on top, gourds hanging
    const th = 21;
    for (const [x, z] of [[-5, -11], [5, -11], [-5, 11], [5, 11]]) P.box(1, th, 1, x, th / 2, z, bamboo);
    for (const x of [-5, 5]) P.box(0.7, 0.7, 25, x, th, 0, bamboo);
    for (const z of (c.low ? [-11, 11] : [-11, -4, 4, 11])) P.box(12, 0.7, 0.7, 0, th + 0.6, z, bamboo);
    for (let k = 0; k < (c.low ? 2 : 5); k++) P.orb(4.6, 1.4, 4.2, (k % 2 ? 2 : -2), th + 1.8, -10 + k * 5, leaf, { segments: 6, rows: 3 });
    if (!c.low) for (const [x, z] of [[-2.6, -6], [2.8, -1], [-1.4, 4], [2, 8.6]]) {
      P.beam([x, th, z], [x, th - 3.4, z], 0.3, leaf, { mat: MAT.plain });
      P.orb(1.1, 1.2, 1.1, x, th - 4.4, z, 0xc8c46a, { segments: 6, rows: 3 });
      P.orb(1.7, 1.8, 1.7, x, th - 7, z, 0xc8c46a, { segments: 6, rows: 3 });
    }
    // bamboo edging along the front
    for (const s of [-1, 1]) {
      for (const y of [2, 4.4]) P.box(w / 2 - 4, 0.6, 0.6, s * (w / 4 + 2), y, d / 2 + 2, bamboo);
      for (let k = 0; k <= (c.low ? 1 : 3); k++) P.box(0.9, 5.6, 0.9, s * (4 + k * (w / 2 - 4) / (c.low ? 1 : 3)), 2.8, d / 2 + 2, mix(bamboo, 0x5a4a2a, 0.3));
    }
    if (!c.low) P.cyl(2, 1.7, 2.8, w / 2 - 3, 1.4, d / 2 - 2, mix(wood, 0xb08a5e, 0.5), 8, { mat: MAT.wood });
  },

  fountain(P, S, c) {
    // 太湖石: a scholar's stone, pitted and tall, rising from an octagonal white-stone pool with lotus
    // leaves; a light strip round the rim glows at night.
    const yaw = Math.PI / 8;
    P.cyl(19, 19.8, 4.6, 0, 2.3, 0, STONE_W, 8, { mat: MAT.stone, hull: true, yaw });
    P.cyl(18.2, 18.2, 0.4, 0, 4.75, 0, c.snow ? 0xdbe9ef : water, 8, { mat: MAT.pond, yaw });
    P.ring(18.6, 0.9, 0, 5, 0, STONE_W, { rx: Math.PI / 2, segments: 8, yaw });
    P.ring(18.6, 0.3, 0, 5.95, 0, LAMP, { rx: Math.PI / 2, segments: 8, lit: 4, yaw });
    P.cyl(5, 6.4, 3, 0, 5.2, 0, STONE_D, 8, { mat: MAT.stone });
    // a tall craggy body leaning one way, knobs breaking out of its sides
    const rnd = mulberry32(c.seed * 7 + 3);
    for (const [r, x, y, z, sy, sz] of [[5.2, 0, 16, 0, 2.05, 0.8], [3.2, 3.8, 22.4, -0.4, 1.3, 0.9], [2.8, -3.4, 10.6, 0.8, 1.5, 0.9]]) P.rock(rnd, r, x, y, z, 0xa7acb3, { sx: 1, sy, sz, amp: 0.55, hull: !c.low });
    if (!c.low) {
      for (const [x, y, z, r] of [[-1, 20.4, 3.6, 1.3], [1.6, 14.2, 3.7, 1], [4.4, 22.8, 2.4, 0.9], [-1.8, 12, -3.8, 1.1]]) P.disc(r, x, y, z, 0x5d6168, 8, { yaw: z < 0 ? Math.PI : 0 });
      for (const [a, r] of [[0.4, 13], [1.9, 11], [3.3, 14], [4.8, 10.5]]) P.disc(2.6, Math.cos(a) * r, 5.1, Math.sin(a) * r, leaf, 8, { rx: -Math.PI / 2 });
      P.cone(1.4, 1.8, Math.cos(1.9) * 11 + 1.4, 6, Math.sin(1.9) * 11, 0xf0a0b8, 6);
    }
    return { flagY: 0.0285 };
  },

  crane(P, S, c) {
    // A red mast with a gold capital on a white-stone quay, a dark boom out over the water with a light
    // strip under it, a wine jar (酒坛) on the hook, the winch under a little tiled roof.
    const H = S.person * 1900, reach = c.reach * 1000;
    P.box(16, 4, 16, 0, 2, 0, STONE_W, { mat: MAT.stone, hull: true });
    if (!c.low) P.box(17, 0.8, 17, 0, 4.4, 0, STONE_D, { mat: MAT.stone });
    P.cyl(1.3, 1.5, H, 0, 4 + H / 2, -3, RED, 8, { hull: true });
    P.box(3.6, 1.4, 3.6, 0, 4 + H, -3, GOLD);
    P.beam([0, 9, -1.4], [0, H + 1, reach], 1.8, wood, { hull: true });
    P.beam([0, H + 4.6, -3], [0, H + 1.4, reach - 0.4], 0.35, 0x2a2226, { mat: MAT.plain });
    P.beam([0, H + 0.2, reach], [0, H * 0.48 + 4.2, reach], 0.35, 0x2a2226, { mat: MAT.plain });
    P.orb(3, 3.4, 3, 0, H * 0.48, reach, 0x7a4a2e, { segments: 8, rows: 4 });
    P.cyl(1.4, 1.8, 1.6, 0, H * 0.48 + 3.4, reach, 0x7a4a2e, 6);
    P.cyl(1.9, 1.9, 0.8, 0, H * 0.48 + 4.4, reach, 0xc8342a, 6);
    if (!c.low) {
      const len = Math.hypot(reach + 1.4, H - 8);
      P.light(0.5, 0.4, len * 0.9, 0, (9 + H + 1) / 2 - 1.3, (reach - 1.4) / 2, LAMP, 4, { rx: -Math.atan2(H - 8, reach + 1.4) });
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(0.9, 7, 0.9, x * 3.4, 7.9, -6 + z * 2.4, RED);
      P.cyl(1.2, 1.2, 6, 0, 7, -6, mix(wood, 0xb08a5e, 0.4), 6, { rz: Math.PI / 2 });
      P.hip({ w: 10, d: 7.6, y0: 11.4, y1: 14.4, ridge: 3, lift: 1, col: snowy(c, c.roofC), fascia: GOLD, z: -6 });
    }
    return { tall: true };
  },
};

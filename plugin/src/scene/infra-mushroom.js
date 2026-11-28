/**
 * 童话蘑菇屋: the level unlocks of a fairy-tale mushroom village (infra.js). Cream stems in the
 * palette's wall colour, dotted caps in its roof colour (dots in the accent), twig and bark timber,
 * moss, warm lantern berries. Millimetres, front +Z; see infra-kit.js.
 */
import { MAT } from "./geo.js";
import { mix } from "./house-parts.js";
import { archTop, glassCyl, roundWin, styleBuilders, toadCap } from "./infra-kit.js";

const bark = 0x7a5a3e, barkD = 0x5e4430, moss = 0x7fb55e, mossD = 0x5f9a48, stone = 0xd6cdbd, leaf = 0x5f9e4a;
const glowW = 0xffc66e, glass = 0x9abab4, water = 0x6fc3cf, foam = 0xdff6fb, wicker = 0xc9a066, acorn = 0x9a6a3e, acornD = 0x7e5432;
const hues = c => {
  const cap = c.roofC ?? 0xd2453d, stem = c.pal?.wall ?? 0xf6eedc;
  return { cap, stem, wood: c.pal?.trim ?? 0x7a5a3a, dot: c.pal?.accent ?? 0xf4e2b8, gill: mix(stem, 0x8c535c, .3) };
};

/** A little toadstool standing at (x, y, z): a stem of height h and a dotted cap of radius r. */
function shroom(P, x, z, h, r, { cap, stem, dot }, spots = 1, low = false, y = 0) {
  P.cyl(r * .32, r * .42, h, x, y + h / 2, z, stem, 6);
  P.orb(r, r * .7, r, x, y + h, z, cap, { dome: true, segments: 7, rows: 2 });
  if (spots && !low) P.orb(r * .3, r * .12, r * .3, x + r * .2, y + h + r * .66, z + r * .1, dot, { segments: 4, rows: 2 });
}

/** An arched wooden door (half width r, h tall) in a frame, on a wall facing +Z at z. */
function door(P, x, z, r, h, wood) {
  P.box(r * 2, h - r, .8, x, (h - r) / 2, z, wood, { mat: MAT.wood });
  P.profile(archTop(r, r), .8, x, h - r, z, wood);
  P.box(.6, .6, .5, x + r * .55, h * .45, z + .5, 0xd9b04a);
}

const models = {
  /** a fairy ring of toadstools round a little stone hearth, two mossy log seats */
  campfire(P, S, c) {
    const h = hues(c);
    for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7; P.orb(2.2, 1.6, 2, Math.sin(a) * 7.4, .9, Math.cos(a) * 7.4, stone, { yaw: a, segments: 6, rows: 3 }); }
    P.cyl(6, 6, .5, 0, .25, 0, 0x4a3a33, 10);
    for (const a of [.4, 2, 3.6, 5.1]) P.beam([Math.sin(a) * 4.6, .6, Math.cos(a) * 4.6], [0, 7, 0], 1.1, bark);
    P.flame(0, .6, 0, 3, 10, 0xffa548, -.5);
    P.flame(1.4, .6, .8, 2, 6.6, 0xef7137, .7);
    for (let i = 0; i < 9; i++) {
      const a = .35 + i * Math.PI * 2 / 9, r = 17.4 + (i % 2) * 1.4;
      if (Math.abs(Math.sin(a)) > .9) continue;
      shroom(P, Math.sin(a) * r, Math.cos(a) * r, 3.4 + (i % 3) * 1.4, 2.4 + (i % 2) * .6, h, 1, c.low);
    }
    for (const s of [-1, 1]) {
      P.cyl(2.6, 2.6, 13, s * 12, 2.6, 0, bark, 8, { rx: Math.PI / 2 });
      if (!c.low) P.orb(2.4, .9, 4.4, s * 12, 5, -1.4, moss, { segments: 6, rows: 3 });
    }
    return { light: [0, .007, 0] };
  },
  /** a mossy stone well under an acorn-cap roof on two crooked twig posts */
  well(P, S, c) {
    const h = hues(c), low = c.low, n = low ? 10 : 12;
    P.cyl(8.6, 9.4, 8, 0, 4, 0, stone, n);
    P.cyl(9.6, 9.6, 1.4, 0, 8.4, 0, moss, n);
    if (!low) P.cyl(7.4, 7.4, .3, 0, 9.2, 0, 0x5b9fb0, 10);
    for (const s of [-1, 1]) {
      P.beam([s * 8.6, 7, 0], [s * 9.6, 18, .6], 1.6, bark);
      P.beam([s * 9.6, 18, .6], [s * 8.4, 28, 0], 1.4, bark);
    }
    P.cyl(.9, .9, 16, 0, 21, 0, h.wood, 6, { rz: Math.PI / 2 });
    P.beam([0, 21, 0], [0, 15.6, 0], .35, 0xa58c66);
    P.orb(13.6, 7, 13.6, 0, 28, 0, acorn, { dome: true, segments: low ? 10 : 12, rows: 3 });
    P.cyl(13.8, 12.8, 1.8, 0, 27.6, 0, acornD, low ? 10 : 12);
    P.cyl(.8, 1.4, 4, 0, 36.6, 0, barkD, 6);
    if (low) return;
    for (let k = 0; k < 4; k++) {
      const a = .4 + k * Math.PI / 2;
      P.orb(2.4, .8, 2.4, Math.sin(a) * 9.6, 32.4, Math.cos(a) * 9.6, acornD, { rx: .95, yaw: a, segments: 6, rows: 3 });
    }
    P.cyl(1.8, 1.4, 2.6, 0, 14.2, 0, h.wood, 8);
    P.beam([8, 21, 0], [8.6, 18, 1.6], .7, h.wood);
    shroom(P, 9.6, 6.4, 4.4, 2.6, h);
  },
  /** a twig fence, a hollow-log hutch with a toadstool on it, two pet snails and a bunny */
  pen(P, S, c) {
    const h = hues(c), low = c.low;
    const posts = [[-22, 15], [-22, 0], [-22, -15], [0, -15], [22, -15], [22, 0], [22, 15], [7, 15], [-7, 15]];
    for (const [i, [x, z]] of posts.entries()) P.beam([x, 0, z], [x + (i % 2 ? .6 : -.5), 9 + (i % 3) * .8, z], 1.4, bark);
    const rails = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [8, 0]];
    for (const [a, b] of rails) P.beam([posts[a][0], 6.4, posts[a][1]], [posts[b][0], 6.8, posts[b][1]], .8, barkD);
    if (!low) for (const [x, z] of [[-22, 15], [22, -15], [7, 15], [-22, -15]]) P.orb(2, 1.6, 2, x, 8.4, z, leaf, { segments: 5, rows: 3 });
    P.cyl(6, 6, 15, -12, 6, -8, bark, 10, { rz: Math.PI / 2 });
    P.cyl(4.8, 4.8, .4, -4.3, 6, -8, 0x3a2a22, 10, { rz: Math.PI / 2 });
    P.orb(5, 1.4, 4, -13, 11.6, -8, moss, { segments: 8, rows: 3 });
    shroom(P, -15, -8, 2.8, 2.6, h, 1, low, 11.4);
    // two snails: a coiled shell (cap and dot colours) on a pale foot, two eye stalks
    for (const [x, z, yaw, shell] of [[3, -5, .5, h.cap], [11, 6, -2.4, mix(h.dot, 0xc98a4a, .35)]]) {
      const s = Math.sin(yaw), co = Math.cos(yaw);
      P.orb(2.7, 2, 7.8, x, 1.7, z, 0xc9c48a, { yaw, segments: 6, rows: 3 });
      P.orb(2.8, 5.4, 5.4, x - s * 1.2, 6.9, z - co * 1.2, shell, { yaw, segments: 8, rows: 4 });
      if (!low) P.ring(2.6, .65, x - s * 1.2 + co * 2.75, 7.2, z - co * 1.2 - s * 2.75, mix(shell, 0x3a2a22, .35), { yaw: yaw + Math.PI / 2, segments: 8 });
      for (const side of [-1, 1]) P.beam([x + s * 6.3 + co * side * .6, 3, z + co * 6.3 - s * side * .6], [x + s * 8.1 + co * side * 1.5, 7.5, z + co * 8.1 - s * side * 1.5], .6, 0xc9c48a);
    }
    P.orb(2.8, 2.6, 3.4, -6, 2.6, 7, 0xf4efe6, { yaw: .6, segments: 6, rows: 3 });
    P.orb(1.9, 1.8, 1.9, -4.3, 5.2, 9.2, 0xf4efe6, { segments: 6, rows: 3 });
    for (const s of [-1, 1]) P.box(.7, 3, .4, -4.3 + s * .8, 8, 9, 0xf4efe6, { rz: -s * .2 });
    if (!low) for (const [x, z, col] of [[14, -10, 0xf2d27a], [-16, 10, 0xe89ab8], [16, 11, 0xf4efe6]]) P.orb(2.2, 1, 2.2, x, .8, z, col, { segments: 5, rows: 3 });
  },
  /** soil beds of pumpkins and lettuces, a log with cultivated toadstools, a sunflower, a twig fence */
  garden(P, S, c) {
    const h = hues(c), low = c.low;
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (const z of [-d * .3, 0, d * .3]) P.box(w * .86, 1.4, d * .2, 0, .7, z, 0x6e4e36, { mat: MAT.soil });
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w * .3, z = -d * .3;
      P.orb(4.2 - i % 2, 3 - (i % 2) * .6, 4.2 - i % 2, x, 3.2, z, 0xe8843a, { segments: 8, rows: 4 });
      P.cyl(.4, .5, 1.6, x, 6.6 - (i % 2) * .6, z, 0x5e7a3a, 5);
      if (!low) P.orb(2.4, .9, 2, x + 3.4, 1.9, z + 2.6, leaf, { segments: 6, rows: 3 });
    }
    for (let i = 0; i < 5; i++) P.orb(2.4, 1.9, 2.4, (i - 2) * w * .18, 2.6, 0, i % 2 ? 0x8fcf6a : 0x6fb85a, { segments: 6, rows: 3 });
    for (const x of [-w * .2, w * .14]) {
      P.cyl(2.2, 2.2, w * .26, x, 3.6, d * .3, bark, 8, { rz: Math.PI / 2 });
      for (let k = 0; k < 4; k++) {
        const mx = x + (k - 1.5) * w * .055, up = k % 2 ? 5.4 : 5;
        P.orb(1.7, 1.1, 1.7, mx, up, d * .3 + (k % 2 ? .8 : -.8), k % 3 ? h.cap : 0xe9dcc4, { dome: true, segments: 6, rows: 2 });
      }
    }
    // the fence round three sides
    const fx = w / 2 + 3, fz = d / 2 + 3;
    for (const [x, z] of [[-fx, fz], [-fx, -fz], [fx, -fz], [fx, fz], [0, -fz]]) P.beam([x, 0, z], [x, 8, z], 1.2, bark);
    for (const y of [3.4, 6.6]) {
      P.beam([-fx, y, -fz], [fx, y, -fz], .7, barkD);
      for (const s of [-1, 1]) P.beam([s * fx, y, -fz], [s * fx, y, fz], .7, barkD);
    }
    // a sunflower at the corner
    const sx = fx - 4, sz = -fz + 4;
    P.beam([sx, 0, sz], [sx + .6, 17, sz], .8, 0x5e8a3a);
    P.cyl(4.2, 4.2, .6, sx + .6, 17.6, sz + .4, 0xf2c23a, 10, { rx: 1.2 });
    P.cyl(2, 2, .8, sx + .6, 17.7, sz + .65, 0x6e4a2a, 10, { rx: 1.2 });
    if (!low) for (const s of [-1, 1]) P.orb(2.2, .5, 1.2, sx + s * 2, 9 + s, sz, leaf, { rz: s * .4, segments: 5, rows: 3 });
  },
  /** a tall slender toadstool lamp: a dotted cap with two glowing berry lanterns under its rim */
  lamp(P, S, c) {
    const h = hues(c), H = S.person * 1600;
    if (!c.low) P.cyl(1.9, 3, 2.4, 0, 1.2, 0, h.stem, 6);
    P.cyl(1.1, 1.6, H, 0, H / 2, 0, h.stem, 6);
    P.orb(7.6, 5, 7.6, 0, H, 0, h.cap, { dome: true, segments: 8, rows: 2 });
    P.cyl(7.4, 1.2, 1.8, 0, H - .9, 0, h.gill, 8);
    for (const s of [-1, 1]) {
      if (!c.low) P.beam([s * 4.6, H - 1, 0], [s * 4.6, H - 3.6, 0], .3, h.wood);
      P.orb(1.6, 1.9, 1.6, s * 4.6, H - 5, 0, glowW, { segments: 5, rows: 3, lit: 4 });
    }
    if (!c.low) for (const [a, e] of [[.5, .7], [2.6, .5], [4.4, .9]]) P.orb(1.3, .4, 1.3, Math.sin(a) * 7.5 * Math.cos(e), H + 4.9 * Math.sin(e), Math.cos(a) * 7.5 * Math.cos(e), h.dot, { rx: Math.atan2(Math.cos(e) / 7.6, Math.sin(e) / 5), yaw: a, segments: 4, rows: 2 });
    return { light: [0, (H - 5) * .001, 0] };
  },
  /** a log counter of berries and honey under a giant toadstool canopy, a lantern berry */
  stall(P, S, c) {
    const h = hues(c), low = c.low;
    P.box(22, 13, 8, 0, 6.5, 3, h.wood, { mat: MAT.wood });
    P.box(23, .9, 9, 0, 13.45, 3, mix(h.wood, 0xffffff, .25), { mat: MAT.wood });
    P.cyl(2.4, 3.2, 43, -5, 21.5, -4, h.stem, 8);
    toadCap(P, -2, 43, -1, 15, 8.5, h.cap, h.gill, h.dot, { seg: 12, rows: 4, spots: 5, stemR: 2.6, low });
    for (const [i, x] of [-7.4, -2, 3.4].entries()) {
      P.cyl(3, 2.4, 2, x, 14.9, 3.6, wicker, 6);
      for (const dx of [-1, 1]) P.orb(1.1, 1, 1.1, x + dx, 16.3, 3.6, [0xc23a4a, 0x4a5aa8, 0xe8843a][i], { segments: 5, rows: 3 });
    }
    for (const x of [7.6, 10]) {
      P.cyl(1.3, 1.3, 2.8, x, 15.3, 2.8, 0xe0a03a, 6);
      if (!low) P.cyl(1.5, 1.5, .6, x, 17, 2.8, h.wood, 6);
    }
    if (!low) {
      P.beam([8, 39.8, 4], [8, 35.6, 4], .3, h.wood);
      P.orb(1.4, 1.7, 1.4, 8, 34.2, 4, glowW, { segments: 5, rows: 3, lit: 4 });
    }
  },
  /** a mossy stone basin with lily pads and a frog, a toadstool fountain spilling over its cap */
  fountain(P, S, c) {
    const h = hues(c), low = c.low, n = low ? 10 : 14;
    P.cyl(18.5, 19.5, 4, 0, 2, 0, stone, n);
    P.cyl(19.4, 19.4, 1.4, 0, 4.2, 0, moss, n);
    P.cyl(17, 17, .4, 0, 5, 0, water, n);
    P.cyl(3, 4.2, 14, 0, 12, 0, h.stem, 10);
    toadCap(P, 0, 18.4, 0, 11, 6, h.cap, h.gill, h.dot, { seg: low ? 10 : 12, rows: 3, spots: low ? 3 : 5, stemR: 3, low });
    P.cyl(1.4, 1.8, 5, 0, 25.6, 0, h.stem, 6);
    P.orb(5, 3.2, 5, 0, 27.6, 0, mix(h.cap, h.dot, .25), { dome: true, segments: 10, rows: 2 });
    if (!low) for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + .3;
      P.box(2.6, 12.6, .4, Math.sin(a) * 10.9, 11.6, Math.cos(a) * 10.9, foam, { yaw: a });
    }
    if (!low) for (const [x, z, r] of [[-12, 8, 2.6], [11, -10, 2.4], [13, 7, 2]]) P.cyl(r, r, .3, x, 5.35, z, 0x5f9e4a, 8);
    if (!low) P.orb(1.5, 1.1, 1.7, -12, 6.4, 8, 0x6fae4a, { segments: 6, rows: 3 });
    if (!low) for (const s of [-.7, .7]) P.orb(.5, .5, .5, -12 + s, 7.4, 8.9, 0x2e3a24, { segments: 4, rows: 2 });
    return { flagY: .03 };
  },
  /** a fairy windmill: a cream stem tower under a big dotted cap, round windows; the sails turn */
  windmill(P, S, c, kit) {
    const h = hues(c), low = c.low, H = S.person * 2000, hy = H + 3, hz = 18.5;
    if (low) P.cyl(10.6, 13.6, H, 0, H / 2, 0, h.stem, 8);
    else {
      P.cyl(12.2, 13.6, H * .5, 0, H * .25, 0, h.stem, 12, { mat: MAT.wall });
      P.cyl(10.6, 12.2, H * .5, 0, H * .75, 0, h.stem, 12, { mat: MAT.wall });
    }
    toadCap(P, 0, H, 0, 17, 12, h.cap, h.gill, h.dot, { seg: low ? 10 : 14, rows: low ? 3 : 4, spots: low ? 3 : 7, stemR: 10, gillH: 3, low });
    P.cyl(2.6, 3, 6, 0, hy, hz - 3, h.wood, 8, { rx: Math.PI / 2 });
    if (low) {
      const l = S.person * 1350;
      for (let i = 0; i < 4; i++) {
        const a = .31 + i * Math.PI / 2;
        P.box(3.6, l * .75, .8, -Math.sin(a) * l * .56, hy + Math.cos(a) * l * .56, hz + 4.5, 0xf2e4c8, { rz: a });
      }
      return { tall: true };
    }
    for (let i = 0; i < 4; i++) {
      const a = .8 + i * Math.PI / 2;
      P.beam([Math.sin(a) * 16, .4, Math.cos(a) * 16], [Math.sin(a) * 12.6, 9, Math.cos(a) * 12.6], 2, mix(h.stem, bark, .45));
    }
    door(P, 0, 13.5, 4, 14, h.wood);
    const rAt = y => y < H / 2 ? 13.6 - 1.4 * y / (H / 2) : 12.2 - 1.6 * (y - H / 2) / (H / 2);
    for (const [a, y] of [[0, 34], [1.3, 24], [-1.4, 50]]) roundWin(P, kit, 2.6, Math.sin(a) * rAt(y), y, Math.cos(a) * rAt(y), a, h.wood, glass);
    shroom(P, 11, 12, 5, 3, h);
    shroom(P, -15, 6, 3.6, 2.4, h);
    return { tall: true, hub: [0, hy * .001, (hz + .5) * .001] };
  },
  /** a toadstool clock tower: a ringed stem, a clock in a wooden bezel, a bell on a branch, a big cap */
  clockTower(P, S, c, kit) {
    const h = hues(c), low = c.low, n = low ? 8 : 12;
    P.cyl(14, 16, 3, 0, 1.5, 0, moss, n);
    P.cyl(9, 12.5, 92, 0, 49, 0, h.stem, n, { mat: MAT.wall });
    P.cyl(10.6, 14, 4, 0, 60, 0, h.gill, n);
    for (const s of low ? [1] : [1, -1]) {
      P.cyl(7.2, 7.2, 1, 0, 80, s * 9.9, h.wood, n, { rx: Math.PI / 2 });
      P.cyl(6.3, 6.3, 1, 0, 80, s * 10.5, 0xfbf3df, n, { rx: Math.PI / 2 });
      if (!low) for (const [len, ang] of [[5, .6], [3.6, -1.7]]) P.box(.7, len, .4, -Math.sin(ang) * len / 2, 80 + Math.cos(ang) * len / 2, s * 11.2, 0x3a2a22, { rz: ang });
    }
    toadCap(P, 0, 95, 0, 20, 15, h.cap, h.gill, h.dot, { seg: low ? 10 : 14, rows: low ? 3 : 4, spots: low ? 4 : 7, stemR: 9, gillH: 4, low });
    if (low) return { tall: true };
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.orb(.6, .6, .3, -Math.sin(a) * 5.2, 80 + Math.cos(a) * 5.2, 11.05, h.dot, { segments: 4, rows: 2 }); }
    shroom(P, 0, 0, 4.4, 3.2, h, 1, false, 109.4);
    door(P, 0, 12.2, 4.2, 15, h.wood);
    for (const [a, y] of [[1.2, 30], [-1.3, 44]]) { const r = 12.5 - 3.5 * (y - 3) / 92; roundWin(P, kit, 2.4, Math.sin(a) * r, y, Math.cos(a) * r, a, h.wood, glass); }
    P.beam([9.6, 52, 0], [16, 58, 0], 1.4, bark);
    P.cyl(1.2, 2.6, 3.4, 16, 54.6, 0, 0xc9a24a, 8);
    P.orb(3.4, 2, 3.4, 16, 58, 0, h.cap, { dome: true, segments: 7, rows: 2 });
    P.beam([-11.6, 3, 4], [-10.8, 22, 5], .8, 0x4f8a3e);
    P.beam([-10.8, 22, 5], [-10, 38, 3], .7, 0x4f8a3e);
    for (const [y, z] of [[12, 4.6], [24, 5.2], [34, 3.6]]) P.orb(2.2, 1.8, 1.6, -10.8, y, z, leaf, { segments: 5, rows: 3 });
    return { tall: true };
  },
  /** the giant mushroom tower: a tall stem with shelf-fungus balconies and round windows, a huge dotted cap */
  tallTower(P, S, c, kit) {
    const h = hues(c), low = c.low, n = low ? 8 : 12, shelf = mix(h.cap, 0xe8b070, .55);
    P.cyl(18, 21, 3, 0, 1.5, 0, moss, n);
    P.cyl(13.5, 16.5, 80, 0, 43, 0, h.stem, n, { mat: MAT.wall });
    P.cyl(11, 13.5, 80, 0, 123, 0, h.stem, n, { mat: MAT.wall });
    for (const [a, y] of [[1, 48], [-1.6, 82], [2.4, 118]]) {
      const r = y < 83 ? 16.5 - 3 * (y - 3) / 80 : 13.5 - 2.5 * (y - 83) / 80;
      P.orb(9, 2.6, 7, Math.sin(a) * r, y, Math.cos(a) * r, shelf, { yaw: a + Math.PI / 2, segments: low ? 6 : 8, rows: low ? 3 : 4 });
    }
    toadCap(P, 0, 163, 0, 25, 19, h.cap, h.gill, h.dot, { seg: 12, rows: low ? 3 : 4, spots: low ? 4 : 5, stemR: 11, gillH: 5, spotR: 3.8, low });
    if (low) {
      for (const y of [30, 100]) P.pane(3.6, 3.6, 0, y, 16.6 - (y > 83 ? 3 : 2.2), glass, 1);
      return { tall: true };
    }
    for (let i = 0; i < 4; i++) {
      const a = .8 + i * Math.PI / 2;
      P.beam([Math.sin(a) * 20, .5, Math.cos(a) * 20], [Math.sin(a) * 15.6, 12, Math.cos(a) * 15.6], 2.6, mix(h.stem, bark, .45));
    }
    door(P, 0, 16.2, 4.4, 16, h.wood);
    for (const [a, y] of [[.3, 36], [-.9, 70], [.7, 104]]) {
      const r = y < 83 ? 16.5 - 3 * (y - 3) / 80 : 13.5 - 2.5 * (y - 83) / 80;
      roundWin(P, kit, 3, Math.sin(a) * r, y, Math.cos(a) * r, a, h.wood, glass);
    }
    return { tall: true };
  },
  /** a tree-trunk derrick: a mast under a toadstool, a leafy branch boom, a wicker basket of the harvest */
  crane(P, S, c) {
    const h = hues(c), low = c.low, H = S.person * 1900, reach = c.reach * 1000, tipY = H * .82, hookY = H * .34;
    P.cyl(8.6, 9.6, 3, 0, 1.5, 0, stone, 8);
    P.cyl(8.2, 8.2, .8, 0, 3.2, 0, moss, 8);
    P.cyl(2.4, 3.6, H, 0, 3 + H / 2, -2, bark, 8);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 1; P.beam([Math.sin(a) * 7.4, 3, -2 + Math.cos(a) * 7.4], [Math.sin(a) * 2.6, 11, -2 + Math.cos(a) * 2.6], 1.6, bark); }
    toadCap(P, 0, 3 + H, -2, 7, 4.4, h.cap, h.gill, h.dot, { seg: 10, rows: 3, spots: low ? 0 : 3, stemR: 2.4 });
    const mid = [0, H * .6, reach * .5];
    P.beam([0, 16, -1], mid, 2.4, bark);
    P.beam(mid, [0, tipY, reach], 1.8, bark);
    P.beam([0, 3 + H, -2], [0, tipY, reach], .45, 0xa58c66);
    P.beam([0, tipY, reach], [0, hookY + 5.6, reach], .4, 0xa58c66);
    P.cyl(4, 2.8, 4.4, 0, hookY, reach, wicker, 8);
    P.cyl(4.3, 4.3, .8, 0, hookY + 2.2, reach, mix(wicker, 0x6e4a2a, .3), 8);
    for (const s of [-1, 1]) P.beam([s * 3.8, hookY + 2.4, reach], [0, hookY + 5.6, reach], .5, h.wood);
    P.cyl(2, 2, 8, 0, 9, 3.4, h.wood, 8, { rz: Math.PI / 2 });
    if (low) return { tall: true };
    for (const [x, dz, col] of [[-1.6, -.8, h.cap], [1.4, .6, acorn], [0, 1.6, 0xe8843a]]) P.orb(1.6, 1.3, 1.6, x, hookY + 2.6, reach + dz, col, { segments: 6, rows: 3 });
    for (const [y, z, r] of [[tipY + 1.6, reach + .6, 2.8], [H * .64, reach * .5 + 2, 2.2]]) P.orb(r, r * .8, r, 1.4, y, z, leaf, { segments: 6, rows: 3 });
    for (const s of [-1, 1]) P.box(.7, 3.6, .7, s * 4.4, 9, 4.6, barkD);
    return { tall: true };
  },
  /** a striped toadstool lighthouse: a cream stem banded in the cap colour, a lantern room under a dotted cap */
  lighthouse(P, S, c, kit) {
    const h = hues(c), low = c.low, n = low ? 8 : 12, H = S.person * 2250, top = 5 + H, ly = top + 6.8;
    const rAt = y => 12 - 3.5 * (y - 5) / H;
    P.cyl(13, 15, 5, 0, 2.5, 0, stone, low ? 6 : 10);
    P.cyl(8.5, 12, H, 0, 5 + H / 2, 0, h.stem, n, { mat: MAT.wall });
    for (const y of low ? [5 + H * .55] : [5 + H * .3, 5 + H * .62]) P.cyl(rAt(y + 4) + .3, rAt(y - 4) + .3, 8, 0, y, 0, h.cap, n);
    if (low) {
      P.light(9, 8, 9, 0, ly, 0, glowW);
      toadCap(P, 0, ly + 4, 0, 14, 9, h.cap, h.gill, h.dot, { seg: 8, rows: 2, spots: 3, stemR: 6, gillH: 2, low: true });
      return { tall: true, light: [0, ly * .001, 0] };
    }
    P.cyl(11.6, 9, 2.4, 0, top + 1.2, 0, h.wood, n);
    P.cyl(11.8, 11.8, .8, 0, top + 2.8, 0, mix(h.wood, 0xffffff, .2), n);
    P.ring(11.2, .45, 0, top + 6.2, 0, h.wood, { rx: Math.PI / 2, segments: 10 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.box(.8, 3.4, .8, Math.sin(a) * 11.2, top + 4.6, Math.cos(a) * 11.2, h.wood); }
    glassCyl(kit, 6, 8, 0, ly, 0, glowW, 8, 4);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.box(.8, 8, .8, Math.sin(a) * 6.1, ly, Math.cos(a) * 6.1, h.wood); }
    toadCap(P, 0, ly + 4, 0, 14, 9, h.cap, h.gill, h.dot, { seg: 12, rows: 3, spots: 5, stemR: 6, gillH: 2 });
    door(P, 0, 12, 3.6, 13, h.wood);
    for (const [a, y] of [[.5, 34], [-2.2, 54], [2.4, 74]]) roundWin(P, kit, 2.2, Math.sin(a) * rAt(y), y, Math.cos(a) * rAt(y), a, h.wood, glass);
    return { tall: true, light: [0, ly * .001, 0] };
  },
};

export const mushroomInfra = styleBuilders(models);

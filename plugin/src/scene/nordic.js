/**
 * 北欧木屋's level unlocks (infra.js): a Nordic village — boards in the island's strong colour (pal.wall)
 * with white trim (pal.trim), green turf roofs (snow on a snowy island), tarred shingles, logs, granite.
 * Millimetres, the prop's own frame (+Z the front), built with villageKit (village-kit.js).
 *
 *   campfire   a fire ring before a turf lean-to (gapahuk)     well      a well sweep over a log-crib well
 *   pen        sheep in a slanted roundpole fence, a turf shed  garden    log beds, rhubarb, a cold frame
 *   lamp       a lantern on a white post's arm                  stall     a market booth with its shutter propped up
 *   fountain   a granite basin, a copper-domed column          windmill  a post mill on its trestle (sails turn)
 *   clockTower a free-standing bell tower (klockstapel)         tallTower a stave church's stacked roofs and dragons
 *   crane      a gallows crane on a log crib                    lighthouse a square timber light on granite
 */
import { MAT, TAU } from "./geo.js";
import { mix } from "./house-parts.js";
import { SNOW, snowy } from "./village-kit.js";
import { clockFace } from "./cottage.js";

const turf = 0x6f8f45, log = 0x9a7552, logDark = 0x6e5238, tar = 0x3b312b, tarWall = 0x664a38, granite = 0x9c9a94, graniteLight = 0xbab8b1;
const iron = 0x2f3338, copper = 0x5f9a86, gilt = 0xc9a24a, water = 0x5b9fb0, warm = 0xffd9a0, leaf = 0x5f8f45;

/** a turf (or snowed-over) gable with white crossed barge boards at both ends; ridge along x after yaw */
function turfRoof(P, c, { w, d, y0, y1, x = 0, z = 0, yaw = 0, ovr = 1.8, side = 1.5, crossed = true }) {
  const top = c.snow ? SNOW : turf;
  P.gable({ w, d, y0, y1, ovr, side, th: 1.8, col: top, x, z, yaw, mat: MAT.plain });
  if (!crossed || c.low) return;
  const cs = Math.cos(yaw), sn = Math.sin(yaw), at = (px, py, pz) => [x + px * cs + pz * sn, py, z - px * sn + pz * cs];
  for (const s of [-1, 1]) for (const t of [-1, 1]) P.beam(at(s * (w / 2 + side), y0 - ovr * (y1 - y0) / (d / 2), t * (d / 2 + ovr)), at(s * (w / 2 + side), y1 + 2.2, -t * 1.8), 0.8, c.pal.trim);
}
/** a sheep with a dark face, facing yaw */
function sheep(P, x, z, yaw, low, wool = 0xdcd7cc) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), p = (a, b) => [x + a * cs + b * sn, z - a * sn + b * cs];
  P.orb(3.3, 2.9, 4.4, x, 5.8, z, wool, { yaw, segments: 8, rows: 4, hull: true });
  const [hx, hz] = p(0, 4.4);
  P.orb(1.3, 1.5, 1.9, hx, 7, hz, 0x2f2b2a, { yaw, segments: 6, rows: 3 });
  if (!low) for (const [a, b] of [[-1.5, -2.3], [1.5, -2.3], [-1.5, 2.3], [1.5, 2.3]]) { const [lx, lz] = p(a, b); P.box(0.9, 3.6, 0.9, lx, 1.8, lz, 0x2f2b2a); }
}

export const nordicStreets = {
  campfire(P, S, c) {
    // A fire ring of round stones, logs and flames, two split-log benches, a turf-roofed lean-to behind.
    const fz = 5;
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7;
      P.orb(1.9, 1.4, 1.9, Math.sin(a) * 5.6, 0.6, fz + Math.cos(a) * 5.6, i % 2 ? granite : graniteLight, { segments: 5, rows: 3, mat: MAT.stone });
    }
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.7;
      P.beam([Math.sin(a) * 4, 0.6, fz + Math.cos(a) * 4], [Math.sin(a) * 0.6, 7, fz + Math.cos(a) * 0.6], 1.4, i % 2 ? logDark : log, { mat: MAT.bark });
    }
    P.flame(0, 0.8, fz, 3.2, 9, 0xffa548, 0.5);
    P.flame(-1.6, 0.8, fz + 1, 1.9, 6, 0xef7137, -0.7);
    for (const s of [-1, 1]) {
      for (const z of [0, 10]) P.cyl(1.8, 2, 3.4, s * 11.5, 1.7, z, logDark, 6, { mat: MAT.bark });
      P.box(4.2, 1.6, 15, s * 11.5, 4.2, 5, log, { mat: MAT.wood, hull: true });
    }
    // the lean-to: three logs at the back, posts, a turf roof sloping down to the back
    for (let k = 0; k < (c.low ? 1 : 3); k++) P.cyl(1.3, 1.3, 24, 0, 1.3 + k * 2.5, -15.6, k % 2 ? logDark : log, 6, { rz: Math.PI / 2, mat: MAT.bark });
    for (const s of [-1, 1]) {
      P.cyl(0.9, 1, 18, s * 11, 9, -4.6, logDark, 6, { mat: MAT.bark });
      P.cyl(0.9, 1, 8, s * 11, 4, -15.6, logDark, 6, { mat: MAT.bark });
    }
    const slope = Math.atan2(10, 11);
    P.box(26, 1.8, Math.hypot(11, 10) + 3, 0, 13.6, -10.1, snowy(c, turf), { rx: -slope, hull: true });
    if (!c.low) P.box(13, 1, 5, 0, 2.2, -12, 0xc9b79a);
    return { light: [0, 0.0075, 0.005] };
  },

  well(P, S, c) {
    // A well sweep (brunnsvipp): a forked post, a long pole with a stone for a counterweight, the bucket
    // on its rod over a log-crib well.
    const wx = 6.5, half = 4.8;
    for (let k = 0; k < 3; k++) {
      const y = 1.3 + k * 2.5, along = k % 2 === 0;
      for (const s of [-1, 1]) P.box(along ? 2 * half + 3 : 2.6, 2.5, along ? 2.6 : 2 * half + 3, wx + (along ? 0 : s * half), y, along ? s * half : 0, k % 2 ? logDark : log, { mat: MAT.wood, hull: true });
    }
    P.box(2 * half - 2.4, 0.4, 2 * half - 2.4, wx, 6.6, 0, water);
    const px = -5.5, py = 21;
    P.cyl(1.1, 1.4, py, px, py / 2, 0, logDark, 6, { mat: MAT.bark, hull: true });
    for (const s of [-1, 1]) P.beam([px, py - 0.5, 0], [px, py + 2.6, s * 1.4], 0.8, logDark);
    const dir = [1, 1.05], n = Math.hypot(...dir), A = [px - 9 * dir[0] / n, py + 1.6 - 9 * dir[1] / n], B = [wx, py + 1.6 + (wx - px) * dir[1] / dir[0]];
    P.beam([A[0], A[1], 0], [B[0], B[1], 0], 1, log, { hull: true });
    P.orb(2.4, 2, 2.4, A[0], A[1] - 1.8, 0, granite, { segments: 6, rows: 3, mat: MAT.stone });
    P.beam([B[0], B[1], 0], [wx, 9.2, 0], 0.4, logDark);
    P.cyl(1.9, 1.6, 2.8, wx, 8, 0, log, 6, { mat: MAT.wood });
    if (!c.low) {
      P.cyl(2, 2, 0.4, wx, 8.6, 0, iron, 6);
      P.box(8, 2.4, 3, -4, 1.2, 8.5, logDark, { mat: MAT.wood });
      P.box(6.8, 0.4, 1.8, -4, 2.3, 8.5, water);
    }
  },

  pen(P, S, c) {
    // Sheep in a gärdesgård — slanted round poles between pairs of upright posts — and a turf-roofed shed.
    const W = 46, D = 32, H = 9.5;
    const sides = [[[-W / 2, -D / 2], [W / 2, -D / 2]], [[W / 2, -D / 2], [W / 2, D / 2]], [[-W / 2, D / 2], [-W / 2, -D / 2]], [[-W / 2, D / 2], [-6, D / 2]], [[6, D / 2], [W / 2, D / 2]]];
    for (const [[ax, az], [bx, bz]] of sides) {
      const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      const at = (t, off = 0) => [ax + ux * t - uz * off, az + uz * t + ux * off];
      const posts = Math.max(1, Math.round(len / (c.low ? 22 : 11)));
      for (let k = 0; k <= posts; k++) for (const o of (c.low ? [0] : [-0.8, 0.8])) { const [x, z] = at(len * k / posts, o); P.box(0.7, H + 1.5, 0.7, x, (H + 1.5) / 2, z, logDark); }
      for (let t = 0; t + 6 <= len; t += (c.low ? 7 : 3.4)) {
        const [x0, z0] = at(t), [x1, z1] = at(t + 6);
        P.beam([x0, 0.5, z0], [x1, H, z1], 0.75, t % 2 < 1 ? log : mix(log, logDark, 0.4), { mat: MAT.bark });
      }
    }
    // the shed: log walls, a turf gable, a dark door
    const sx = -12, sz = -8;
    P.box(14, 9, 10, sx, 4.5, sz, logDark, { mat: MAT.wood, hull: true });
    P.box(4, 6.8, 0.4, sx + 2, 3.4, sz + 5.1, 0x2a2224);
    turfRoof(P, c, { w: 14, d: 10, y0: 9, y1: 14, x: sx, z: sz });
    for (const [x, z, yaw] of (c.low ? [[8, 2, 0.4]] : [[8, 2, 0.4], [14, -8, -2.3], [-4, 8, 2.6]])) sheep(P, x, z, yaw, c.low);
    if (!c.low) P.cyl(3.2, 3.4, 4.4, 4, 2.2, -11, 0xe1c066, 8, { mat: MAT.wood });
  },

  garden(P, S, c) {
    // Three log-framed beds (cabbages, potatoes, rhubarb), a glass cold frame, a split-rail fence in front.
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (let i = 0; i < 3; i++) {
      const x = -w / 2 + 9 + i * 15, bw = 12, bd = d - 12;
      for (const s of [-1, 1]) {
        P.box(bw + 1.6, 2.2, 1.6, x, 1.1, s * bd / 2, log, { mat: MAT.wood });
        P.box(1.6, 2.2, bd, x + s * bw / 2, 1.1, 0, logDark, { mat: MAT.wood });
      }
      P.box(bw - 1, 0.6, bd - 1, x, 1.9, 0, 0x5f4636, { mat: MAT.soil });
      const n = c.low ? 2 : 4;
      for (let j = 0; j < n; j++) {
        const z = -bd / 2 + bd * (j + 0.5) / n;
        if (i === 0) for (const dx of [-2.6, 2.6]) P.orb(2.4, 1.9, 2.4, x + dx, 3.4, z, 0x7fa860, { segments: 6, rows: 3 });
        else if (i === 1) P.orb(4, 2.6, 2.6, x, 3.8, z, leaf, { segments: 6, rows: 3 });
        else for (const s of [-1, 1]) {
          P.beam([x + s * 0.6, 2, z], [x + s * 2.4, 6.4, z + 0.4], 0.5, 0xb8433a, { mat: MAT.plain });
          if (!c.low) P.box(4.6, 0.4, 4, x + s * 3, 6.6, z + 0.4, leaf, { rz: s * 0.35 });
        }
      }
    }
    // the cold frame: a low box, its glazed lid tilted toward the sun
    const fx = w / 2 - 6, fz = -4;
    P.box(9, 3.6, 16, fx, 1.8, fz, c.pal.wall, { mat: MAT.wood, hull: true });
    P.box(9.4, 0.8, 16.4, fx, 3.8, fz, c.pal.trim);
    P.pane(14.6, 8, fx, 5.2, fz, 0xb8d4dc, 0, Math.PI / 2, -1.35);
    if (!c.low) for (const t of [-4, 0, 4]) P.box(8.6, 0.5, 0.5, fx, 5.3, fz + t, c.pal.trim, { rz: -0.22 });
    // the split-rail fence along the front
    const fzz = d / 2 + 3;
    for (let k = 0; k <= (c.low ? 2 : 6); k++) P.box(1.2, 7, 1.2, -w / 2 - 2 + k * (w + 4) / (c.low ? 2 : 6), 3.5, fzz, logDark);
    for (const y of [2.6, 5.6]) P.box(w + 4, 1, 1, 0, y, fzz + 0.6, log, { mat: MAT.wood });
  },

  lamp(P, S, c) {
    // A white timber post on a granite foot, an arm and brace, a black lantern hanging from it.
    const H = S.person * 1750, white = c.pal.trim;
    P.box(3.6, 3, 3.6, 0, 1.5, 0, granite, { mat: MAT.stone });
    P.box(1.6, H, 1.6, 0, H / 2, 0, white, { hull: true });
    P.box(8.4, 1, 1, 3.6, H - 1.6, 0, white);
    P.beam([0, H - 6.4, 0], [5.6, H - 1.8, 0], 0.7, white);
    P.box(0.4, 1.6, 0.4, 7, H - 2.8, 0, iron);
    P.cyl(0.4, 2.8, 1.8, 7, H - 4.4, 0, iron, 4, { yaw: Math.PI / 4 });
    P.light(3.2, 4.4, 3.2, 7, H - 7.4, 0, warm);
    P.box(3.6, 0.6, 3.6, 7, H - 9.8, 0, iron);
    if (!c.low) P.cyl(0.8, 1.2, 1.4, 0, H + 0.7, 0, white, 4, { yaw: Math.PI / 4 });
    return { light: [0.007, (H - 7.4) * 0.001, 0] };
  },

  stall(P, S, c) {
    // A market booth: board walls in the island's colour, a counter with its shutter propped up over it,
    // candles, jam and bread, a lantern at the corner, a little spruce in a pot.
    const wall = c.pal.wall, white = c.pal.trim, q = S.person * 1000, H = q * 1.15, ch = q * 0.42;
    P.box(22, H, 1.2, 0, H / 2, -6, wall, { mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) P.box(1.2, H, 13, s * 10.4, H / 2, 0, wall, { mat: MAT.wood, hull: true });
    P.box(20, ch, 2, 0, ch / 2, 5.4, wall, { mat: MAT.wood });
    P.box(23, 1, 4, 0, ch + 0.5, 5.8, white);
    P.gable({ w: 22, d: 14, y0: H, y1: H + 8, ovr: 2.2, side: 1.6, th: 1.4, col: snowy(c, c.roofC), wall: c.low ? null : wall });
    const hinge = [H - 1.6, 6.6], out = 8, tilt = 0.45;
    P.box(21, 0.8, out, 0, hinge[0] + Math.sin(tilt) * out / 2, hinge[1] + Math.cos(tilt) * out / 2, wall, { rx: -tilt, mat: MAT.wood });
    if (!c.low) {
      for (const s of [-1, 1]) {
        P.box(1, H, 1, s * 10.4, H / 2, 6.4, white);
        P.beam([s * 9, ch + 1, 7.4], [s * 9, hinge[0] + Math.sin(tilt) * out, hinge[1] + Math.cos(tilt) * out - 0.6], 0.5, logDark);
      }
      for (const x of [-7, -5.6, -4.2]) { P.cyl(0.5, 0.5, 3, x, ch + 2.5, 3, 0xf6f0e2, 5); P.light(0.6, 0.9, 0.6, x, ch + 4.4, 3, 0xffc46b, 3); }
      for (const x of [-0.6, 1.4]) P.cyl(1, 1, 2.2, x, ch + 2.1, 3, 0xb8323a, 6);
      P.orb(2.4, 1.4, 1.6, 6, ch + 1.9, 3, 0xc58a4a, { segments: 6, rows: 3 });
      P.cyl(1.6, 1.3, 2.4, -14, 1.2, 4, 0x8e6a4a, 6, { mat: MAT.wood });
      P.cone(4, 7, -14, 6, 4, snowy(c, 0x2f6a4c), 7);
      P.cone(2.8, 5.4, -14, 10, 4, snowy(c, 0x2f6a4c), 7);
    }
    P.cyl(0.4, 2.4, 1.6, 11.6, H - 1.8, 7.6, iron, 4, { yaw: Math.PI / 4 });
    P.light(2.6, 3.6, 2.6, 11.6, H - 4.4, 7.6, warm);
    return { light: [0.0116, (H - 4.4) * 0.001, 0.0076] };
  },

  fountain(P, S, c) {
    // A granite basin, a pedestal and column with four copper spouts, a verdigris dome and a gilt ball.
    const yaw = Math.PI / 8;
    P.cyl(18, 19.4, 5, 0, 2.5, 0, granite, 8, { mat: MAT.stone, hull: true, yaw });
    P.ring(17.6, 1.1, 0, 5.4, 0, graniteLight, { rx: Math.PI / 2, segments: 8, yaw });
    P.cyl(17.4, 17.4, 0.4, 0, 5.15, 0, c.snow ? 0xdbe9ef : water, 8, { mat: MAT.pond, yaw });
    P.cyl(4.6, 5.4, 6, 0, 8, 0, graniteLight, 8, { yaw });
    P.cyl(2.4, 2.8, 11, 0, 16.5, 0, granite, 8, { mat: MAT.stone });
    P.orb(4.6, 3.6, 4.6, 0, 22, 0, snowy(c, copper), { dome: true, segments: 8, rows: 3, hull: true });
    P.cyl(4.8, 4.8, 1, 0, 21.8, 0, granite, 8);
    P.orb(1.2, 1.2, 1.2, 0, 26.6, 0, gilt, { segments: 6, rows: 3 });
    if (!c.low) for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a);
      P.cyl(0.7, 0.8, 3.4, sn * 3.6, 15, cs * 3.6, copper, 5, { rx: Math.PI / 2, yaw: a });
      P.beam([sn * 5.2, 15, cs * 5.2], [sn * 7.2, 14, cs * 7.2], 0.6, 0xbfe6f2, { mat: MAT.plain });
      P.beam([sn * 7.2, 14, cs * 7.2], [sn * 8.4, 5.4, cs * 8.4], 0.6, 0xbfe6f2, { mat: MAT.plain });
    }
    return { flagY: 0.0272 };
  },

  windmill(P, S, c) {
    // A post mill: granite piers, cross-trees and quarter bars carry the post; the board body with its
    // gable, ladder and tail pole turns on it. The sails turn on the hub (a mover).
    const f = S.person / 0.036, y0 = 28 * f, bh = 29 * f, wall = c.pal.wall, white = c.pal.trim;
    const hy = y0 + bh - 3, hz = 14;
    for (const [x, z] of [[-8, 0], [8, 0], [0, -8], [0, 8]]) P.box(4, 3, 4, x, 1.5, z, granite, { mat: MAT.stone });
    P.box(19, 2, 2, 0, 4, 0, logDark, { mat: MAT.wood });
    P.box(2, 2, 19, 0, 4, 0, logDark, { mat: MAT.wood });
    P.box(3.4, y0 - 3, 3.4, 0, 3 + (y0 - 3) / 2, 0, log, { mat: MAT.wood, hull: true });
    for (const [x, z] of [[-8, 0], [8, 0], [0, -8], [0, 8]]) P.beam([x, 5, z], [x * 0.18, y0 * 0.62, z * 0.18], 1.3, logDark);
    P.box(18, bh, 20, 0, y0 + bh / 2, 0, wall, { mat: MAT.wood, hull: true });
    P.gable({ w: 20, d: 18, y0: y0 + bh, y1: y0 + bh + 8, ovr: 1.4, side: 1.2, th: 1.4, col: snowy(c, c.roofC), yaw: Math.PI / 2, wall: c.low ? null : wall });
    P.cyl(1.8, 2.2, 6, 0, hy, hz - 3.4, logDark, 6, { rx: Math.PI / 2 });
    P.beam([0, y0 + 1, -10], [0, 1.5, -19.4], 1.4, log);
    if (c.low) {
      const l = S.person * 1350;
      for (let i = 0; i < 4; i++) {
        const a = 0.31 + i * Math.PI / 2;
        P.box(4, l * 0.75, 0.85, -Math.sin(a) * l * 0.56, hy + Math.cos(a) * l * 0.56, hz + 2, 0xf2e4c8, { rz: a });
      }
      return { tall: true };
    }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(1, bh, 1, x * 8.9, y0 + bh / 2, z * 9.9, white);
    P.box(4.6, 8.6, 0.5, 0, y0 + 4.6, -10.2, 0x2a2224);
    P.pane(3.6, 3.6, 0, y0 + bh * 0.4, 10.3, 0xa4c6c8, 1);
    for (const s of [-1, 1]) P.beam([s * 2.2, y0, -10.4], [s * 2.2, 0, -18], 0.6, log);
    for (let k = 1; k < 8; k++) { const t = k / 8; P.box(4.4, 0.5, 1.2, 0, y0 * (1 - t), -10.4 - 7.6 * t, log); }
    return { tall: true, hub: [0, hy * 0.001, hz * 0.001] };
  },

  clockTower(P, S, c) {
    // A klockstapel: a flared shingled skirt on granite, a board shaft in the island's colour with clocks,
    // an open belfry with its bell, a slender tarred spire, a gilt ball and a weathercock.
    const f = S.person / 0.036, wall = c.pal.wall, white = c.pal.trim, r2 = Math.SQRT2;
    const sk = 30 * f, sh = 26 * f, bf = 15 * f, sp = 34 * f;
    P.box(20, 3, 20, 0, 1.5, 0, granite, { mat: MAT.stone });
    P.cyl(6.6 * r2, 10.4 * r2, sk, 0, 3 + sk / 2, 0, snowy(c, tar), 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    const y1 = 3 + sk;
    P.box(13, sh, 13, 0, y1 + sh / 2, 0, wall, { mat: MAT.wood, hull: true });
    for (const a of (c.low ? [0, Math.PI / 2] : [0, Math.PI / 2, Math.PI, -Math.PI / 2])) clockFace(P, Math.sin(a) * 6.6, y1 + sh * 0.62, Math.cos(a) * 6.6, a, 4, c.low, white);
    if (!c.low) for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(1.1, sh, 1.1, x * 6.3, y1 + sh / 2, z * 6.3, white);
    const y2 = y1 + sh;
    P.box(15, 1.4, 15, 0, y2 + 0.7, 0, white);
    P.box(14, bf, 14, 0, y2 + bf / 2, 0, white, { hull: true });
    for (const a of (c.low ? [0] : [0, Math.PI / 2, Math.PI, -Math.PI / 2])) {
      const sn = Math.sin(a), cs = Math.cos(a);
      P.box(7.4, bf * 0.62, 0.5, sn * 7.05, y2 + bf * 0.5, cs * 7.05, 0x2a2530, { yaw: a });
      if (!c.low) P.cyl(3.7, 3.7, 0.5, sn * 7.05, y2 + bf * 0.81, cs * 7.05, 0x2a2530, 8, { rx: Math.PI / 2, yaw: a });
    }
    P.cyl(1.6, 2.8, 4, 0, y2 + bf * 0.48, 4, 0x8a6a3a, 8);
    const y3 = y2 + bf;
    P.cyl(5.6 * r2, 9.4 * r2, 5, 0, y3 + 2.5, 0, snowy(c, tar), 4, { yaw: Math.PI / 4, mat: MAT.roof });
    P.cone(5.4, sp, 0, y3 + 5 + sp / 2, 0, snowy(c, tar), 8, { mat: MAT.roof, hull: true });
    P.orb(1.3, 1.3, 1.3, 0, y3 + 5 + sp + 0.6, 0, gilt, { segments: 6, rows: 3 });
    P.cyl(0.35, 0.35, 6, 0, y3 + 5 + sp + 3.4, 0, iron, 4);
    if (!c.low) P.profile([[-2.6, 0], [3, 0], [1.8, 2.4], [-0.8, 3], [-2.2, 1.4]], 0.4, 0, y3 + 5 + sp + 4.6, 0, gilt);
    P.box(5.4, 9.4, 0.5, 0, 7.2, 10.6, logDark, { rx: -0.13 });
    return { tall: true };
  },

  tallTower(P, S, c) {
    // A stave church: tier on tier of tarred walls under steep shingle skirts, dragon heads at the
    // corners, a lantern and a tall spire.
    const f = S.person / 0.036, r2 = Math.SQRT2, roofC = snowy(c, tar);
    P.box(28, 2.4, 28, 0, 1.2, 0, granite, { mat: MAT.stone, hull: true });
    // the gallery skirt round the foot
    P.cyl(10.2 * r2, 14.4 * r2, 7 * f, 0, 2.4 + 12 * f, 0, roofC, 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    const tiers = [[20, 28 * f, 14.6, 11 * f], [14, 19 * f, 10.8, 10 * f], [9, 13 * f, 7.8, 8 * f]];
    let y = 2.4;
    const dragons = [];
    for (const [s, h, eave, rise] of tiers) {
      P.box(s, h, s, 0, y + h / 2, 0, tarWall, { mat: MAT.wood, hull: true });
      if (!c.low && s < 20) for (const a of [0, Math.PI]) P.disc(1.4, Math.sin(a) * (s / 2 + 0.1), y + h * 0.55, Math.cos(a) * (s / 2 + 0.1), 0xffd9a0, 8, { yaw: a });
      y += h;
      P.cyl((s / 2 - 3.2) * r2, eave * r2, rise, 0, y + rise / 2 - 1, 0, roofC, 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
      dragons.push([eave, y - 0.6]);
      y += rise - 2;
    }
    P.box(5.6, 9 * f, 5.6, 0, y + 4.5 * f, 0, tarWall, { mat: MAT.wood });
    if (!c.low) for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) P.box(2.4, 5 * f, 0.4, Math.sin(a) * 2.85, y + 4.5 * f, Math.cos(a) * 2.85, 0x2a2530, { yaw: a });
    y += 9 * f;
    const sp = 58 * f;
    P.cyl(0, 5 * r2, sp, 0, y + sp / 2, 0, roofC, 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    P.orb(1.2, 1.2, 1.2, 0, y + sp + 0.6, 0, gilt, { segments: 6, rows: 3 });
    if (!c.low) {
      // dragon heads on the corners of the two upper skirts: a neck rising out, a head turned down
      for (const [eave, dy] of dragons.slice(1)) for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const p0 = [x * (eave - 1.4), dy + 0.4, z * (eave - 1.4)], p1 = [x * (eave + 1.6), dy + 4.4, z * (eave + 1.6)], p2 = [x * (eave + 3.6), dy + 3.2, z * (eave + 3.6)];
        P.beam(p0, p1, 0.9, 0x2e2622);
        P.beam(p1, p2, 1.1, 0x2e2622);
      }
      P.box(6, 10, 0.6, 0, 7.4, 10.2, 0x8a3b2a);
      P.box(4.4, 8.6, 0.5, 0, 6.7, 10.5, 0x2a2224);
    }
    return { tall: true };
  },

  crane(P, S, c) {
    // A jib crane on a log crib: a mast, a level jib on a brace, a capstan, a herring barrel on the hook.
    // (A pale bundle on a bare rope under a level arm read as a gallows from the planet view, 2026-11-26.)
    const H = S.person * 1900, reach = c.reach * 1000;
    for (let k = 0; k < 4; k++) {
      const y = 1.3 + k * 2.4, along = k % 2 === 0;
      for (const s of [-1, 1]) P.box(along ? 15 : 2.6, 2.4, along ? 2.6 : 15, along ? 0 : s * 6, y, along ? s * 6 : 0, k % 2 ? logDark : log, { mat: MAT.wood, hull: true });
    }
    P.box(10, 1, 10, 0, 9.4, 0, granite, { mat: MAT.stone });
    const top = 9.4 + H;
    P.box(3, H, 3, 0, 9.4 + H / 2, -2, log, { mat: MAT.wood, hull: true });
    P.box(2.2, 2.4, reach + 6, 0, top - 2, (reach - 6) / 2, log, { mat: MAT.wood, hull: true });
    P.beam([0, top - 24, -1], [0, top - 3, reach * 0.45], 1.6, logDark);
    const load = top * 0.62;
    P.beam([0, top - 3.2, reach - 1], [0, load + 3.2, reach - 1], 0.35, 0xcfb38a, { mat: MAT.plain });
    P.cyl(2.6, 2.6, 5.6, 0, load, reach - 1, logDark, 8, { mat: MAT.wood });
    if (!c.low) for (const dy of [-1.8, 1.8]) P.cyl(2.75, 2.75, 0.6, 0, load + dy, reach - 1, iron, 8);
    if (!c.low) {
      P.cyl(1.4, 1.4, 1.2, 0, top - 4, reach - 1, iron, 8, { rz: Math.PI / 2 });
      P.cyl(1.6, 1.6, 7, 0, 12.4, -6, logDark, 8, { rz: Math.PI / 2, mat: MAT.wood });
      for (const a of [0, Math.PI / 2]) P.box(0.6, 6.4, 0.6, 3.8, 12.4, -6, log, { rx: a });
    }
    return { tall: true };
  },

  lighthouse(P, S, c) {
    // A square timber light: a granite base, a tapering tower in the island's colour with white corner
    // boards, a white gallery, the lantern under a dark cap.
    const wall = c.pal.wall, white = c.pal.trim, sh = S.person * 1750, r2 = Math.SQRT2, top = 6 + sh;
    P.cyl(11, 13, 6, 0, 3, 0, granite, 8, { mat: MAT.stone, hull: true });
    P.cyl(6 * r2, 9 * r2, sh, 0, 6 + sh / 2, 0, wall, 4, { yaw: Math.PI / 4, mat: MAT.wood, hull: true });
    P.box(16, 1.6, 16, 0, top + 0.8, 0, white);
    const ly = top + 6.4;
    P.light(8.4, 9, 8.4, 0, ly, 0, warm, 4);
    P.cone(7, 6.4, 0, ly + 7.6, 0, snowy(c, c.roofC), 8, { mat: MAT.roof, hull: true });
    P.box(5, 9, 0.6, 0, 10.5, 9 * (1 - 4.5 / sh) + 0.3, logDark, { rx: -0.05 });
    if (!c.low) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        P.beam([x * 8.9, 6, z * 8.9], [x * 5.9, top, z * 5.9], 1.1, white);
        P.box(0.7, 9, 0.7, x * 4.2, ly, z * 4.2, iron);
        P.box(0.7, 4, 0.7, x * 7.6, top + 3, z * 7.6, white);
      }
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) P.box(15.2, 0.7, 0.7, Math.sin(a) * 7.6, top + 4.6, Math.cos(a) * 7.6, white, { yaw: a });
      for (const [a, k] of [[0, 0.55], [Math.PI / 2, 0.75]]) {
        const d = 9 - 3 * k + 0.3;
        P.pane(2.6, 3.8, Math.sin(a) * d, 6 + sh * k, Math.cos(a) * d, 0xffe2a8, 1, a);
      }
      P.orb(1, 1, 1, 0, ly + 11.4, 0, gilt, { segments: 6, rows: 3 });
    }
    return { tall: true, light: [0, ly * 0.001, 0] };
  },
};

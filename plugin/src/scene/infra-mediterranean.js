/**
 * 地中海白墙蓝顶: the level unlocks of a whitewashed island town (infra.js). Lime-white masonry with
 * rounded edges, blue domes and shutters in the palette's colours, terracotta pots and amphorae, sand
 * limestone underfoot. Millimetres, front +Z; see infra-kit.js.
 */
import { MAT } from "./geo.js";
import { mix } from "./house-parts.js";
import { archTop, glassCyl, styleBuilders } from "./infra-kit.js";

const stone = 0xe2d2b4, stoneD = 0xc9b48f, clay = 0xbf6a40, clayL = 0xd88a5e, iron = 0x33383e, timber = 0x8a664b, rope = 0xa58c66;
const leaf = 0x5e8a45, olive = 0x8a9a6a, bloom = 0xd8478a, lemon = 0xf0cf47, orange = 0xec8a2f, sea = 0x6fb8cc, foam = 0xd6f3ff;
const gold = 0xe3b74e, glass = 0x95c0c7, lampC = 0xf6d48a;
const hues = c => ({ white: c.pal?.wall ?? 0xfaf8f1, dome: c.roofC ?? 0x2f6fb8, trim: c.pal?.trim ?? 0x2f6fb8 });

/** A terracotta pot with a flowering shrub, s × its size, standing at (x, y, z). */
function pot(P, x, z, s = 1, flower = bloom, y = 0) {
  P.cyl(1.9 * s, 1.4 * s, 3 * s, x, y + 1.5 * s, z, clay, 7);
  P.orb(2.1 * s, 1.7 * s, 2.1 * s, x, y + 4.2 * s, z, flower, { segments: 5, rows: 3 });
}

/** An amphora: a clay belly, a neck and a lip, h tall, standing at (x, y, z). */
function amphora(P, x, y, z, h = 7, low = false) {
  P.orb(h * .3, h * .38, h * .3, x, y + h * .4, z, clay, { segments: low ? 5 : 7, rows: low ? 3 : 4 });
  if (!low) P.cyl(h * .1, h * .14, h * .3, x, y + h * .82, z, clayL, 5);
}

/** A goat: a body along +Z (turned by yaw), four legs, a head with two swept horns. */
function goat(P, x, z, yaw, coat) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const at = (side, fwd) => [x + c * side + s * fwd, z - s * side + c * fwd];
  P.orb(2.4, 2.7, 4.3, x, 6.4, z, coat, { yaw, segments: 8, rows: 4 });
  for (const f of [-2.6, 2.5]) for (const side of [-1.1, 1.1]) { const [lx, lz] = at(side, f); P.box(.9, 4.6, .9, lx, 2.3, lz, mix(coat, 0x3a3030, .35), { yaw }); }
  const [hx, hz] = at(0, 4.9);
  P.box(1.8, 2.3, 3.2, hx, 8.9, hz, coat, { yaw, rx: .42 });
  for (const side of [-.6, .6]) { const [bx, bz] = at(side, 4.5), [tx, tz] = at(side * 1.6, 2.7); P.beam([bx, 10.2, bz], [tx, 12.4, tz], .55, 0x6e6252); }
}

const models = {
  /** a whitewashed hearth ring with built-in benches and blue cushions */
  campfire(P, S, c) {
    const { white, trim } = hues(c);
    P.cyl(13, 13.6, 1.2, 0, .6, 0, stone, 12);
    P.ring(10.2, 2.3, 0, 2.4, 0, white, { rx: Math.PI / 2, segments: 12 });
    P.ring(10.2, .75, 0, 4.4, 0, trim, { rx: Math.PI / 2, segments: 12 });
    P.cyl(8, 8, .5, 0, 1.45, 0, 0x3d2b26, 10);
    for (const [x, z] of [[-1.6, .8], [1.4, -1.2]]) P.orb(1.5, .8, 1.5, x, 1.8, z, 0xf26732, { segments: 5, rows: 3, lit: 4 });
    for (const a of [.3, 2.4, 4.4]) P.beam([Math.sin(a) * 5, 1.6, Math.cos(a) * 5], [0, 7.6, 0], 1.3, 0x6e4a33);
    P.flame(0, 1.8, 0, 3.2, 10.5, 0xffa548, -.6);
    P.flame(1.6, 1.8, 1, 2.2, 7, 0xef7137, .8);
    for (const s of [-1, 1]) {
      P.box(6, 4.2, 15, s * 16.4, 2.1, 0, white, { mat: MAT.wall });
      P.box(2, 8.4, 15, s * 19.4, 4.2, 0, white, { mat: MAT.wall });
      P.box(5, 1.1, 13, s * 16.2, 4.75, 0, trim);
    }
    if (!c.low) { pot(P, 15.5, 11.6, 1, bloom); pot(P, -15.5, -11.6, .9, 0xe8e2d6); }
    return { light: [0, .008, 0] };
  },
  /** a round well under a whitewashed bell-gable with a blue lintel and a pulley */
  well(P, S, c) {
    const { white, trim } = hues(c);
    const n = c.low ? 10 : 12;
    P.cyl(12.5, 13, 1.4, 0, .7, 0, stone, n);
    P.cyl(9.2, 9.8, 7.6, 0, 5.2, 0, white, n, { mat: MAT.wall });
    P.cyl(10, 10, 1.2, 0, 9.6, 0, trim, n);
    P.cyl(7.6, 7.6, .3, 0, 10.3, 0, 0x3f7f98, n);
    for (const s of [-1, 1]) P.box(2.6, 22, 3.6, s * 8.6, 21.2, 0, white, { mat: MAT.wall });
    P.box(20.4, 3, 3.6, 0, 33.7, 0, white, { mat: MAT.wall });
    P.box(15, .9, 3.8, 0, 32.4, 0, trim);
    P.profile(archTop(8.6, 6, 7), 3.6, 0, 35.2, 0, white);
    P.cyl(1.8, 1.8, 1.4, 0, 30, 0, iron, 8, { rx: Math.PI / 2 });
    P.beam([1.8, 30, 0], [1.8, 17.4, 0], .35, rope);
    if (!c.low) {
      P.cyl(1.9, 1.5, 2.8, 1.8, 15.9, 0, timber, 8);
      pot(P, 8.2, -9.4, 1, bloom);
    }
  },
  /** low white field walls, a blue gate, a lean-to with a tile roof, an olive tree, two goats */
  pen(P, S, c) {
    const { white, trim } = hues(c);
    const wall = (w, d, x, z) => { P.box(w, 8.6, d, x, 4.3, z, white, { mat: MAT.wall }); P.box(w + .6, 1, d + .6, x, 8.9, z, stone); };
    wall(48, 2.4, 0, -17);
    for (const s of [-1, 1]) { wall(2.4, 31.6, s * 23.8, 0); wall(15.6, 2.4, s * 16.8, 17); }
    for (const s of [-1, 1]) {
      P.box(7.6, 7.4, .9, s * 4.4, 4.8, 17, trim);
      P.beam([s * 1.2, 1.6, 17.5], [s * 7.6, 7.8, 17.5], .7, mix(trim, 0xffffff, .35));
    }
    P.box(15, 11.6, 9.6, -15.6, 5.8, -11.4, white, { mat: MAT.wall });
    P.box(17.4, 1.3, 12.6, -15.6, 12.4, -10.4, clay, { rx: .2, mat: MAT.roof });
    P.box(9.4, 3, 3.4, 11, 1.5, -13.2, stone);
    P.box(8.2, .4, 2.4, 11, 3.05, -13.2, sea);
    // an olive: a twisted trunk and two silver-green lumps
    P.beam([15.8, 0, 9.2], [14.6, 7.8, 10.2], 1.7, 0x7a6450);
    P.beam([14.6, 7.8, 10.2], [16.4, 13, 9.4], 1.3, 0x7a6450);
    P.orb(5.6, 3.6, 5, 15.8, 14.6, 9.2, olive, { segments: 7, rows: 4 });
    if (!c.low) P.orb(3.6, 2.8, 3.4, 12.2, 12.2, 11, mix(olive, 0x5f7a52, .4), { segments: 7, rows: 4 });
    goat(P, -4, 3, .9, 0xe9dfcc);
    goat(P, 6, -6, -2.3, 0x8a6248);
  },
  /** a white-walled kitchen garden: tomatoes on canes, lavender, lemon trees in big pots */
  garden(P, S, c) {
    const { white } = hues(c);
    const w = c.p.w * 1000, d = c.p.d * 1000;
    const wall = (ww, dd, x, z) => { P.box(ww, 4, dd, x, 2, z, white, { mat: MAT.wall }); P.box(ww + .4, .8, dd + .4, x, 4.3, z, clayL); };
    wall(w + 4, 1.8, 0, -d / 2 - 1);
    for (const s of [-1, 1]) { wall(1.8, d + 2, s * (w / 2 + 1.1), 0); wall((w - 8) / 2, 1.8, s * (w + 12) / 4, d / 2 + 1); }
    for (const z of [-d * .3, 0, d * .3]) P.box(w * .88, 1.4, d * .2, 0, .7, z, 0x7a5a3e, { mat: MAT.soil });
    const n = Math.max(3, Math.floor(w / 11));
    for (let i = 0; i < n; i++) {
      const x = (i + .5 - n / 2) * w * .86 / n, z = -d * .3;
      P.beam([x, 1, z], [x, 10.5, z], .5, timber);
      P.orb(2.3, 3.6, 2.3, x, 6.2, z, 0x4f8a3e, { segments: 6, rows: 3 });
      if (!c.low) for (const [dx, dy] of [[1.6, 5], [-1.4, 7.4]]) P.orb(1, 1, 1, x + dx, dy, z + .9, 0xd8402e, { segments: 5, rows: 3 });
      P.orb(2.5, 2, 2.5, x + 1.4, 2.6, 0, i % 2 ? 0x9a7cc4 : 0x8a70b8, { segments: 6, rows: 3 });
    }
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * w * .32, z = d * .3;
      P.cyl(3.2, 2.4, 4.6, x, 2.3, z, clay, 8);
      P.cyl(3.6, 3.6, .9, x, 4.6, z, clayL, 8);
      P.cyl(.5, .7, 6, x, 7.6, z, 0x7a6450, 5);
      P.orb(4.6, 4, 4.6, x, 12.4, z, leaf, { segments: 8, rows: 4 });
      for (const [dx, dy, dz] of [[2.8, 11, 2.8], [-3, 12.6, 2], [.6, 10, 3.9]]) P.orb(.95, .8, .8, x + dx, dy, z + dz, (i === 1 ? orange : lemon), { segments: 5, rows: 3 });
    }
  },
  /** a lime-white pillar with a blue band, an iron post and a lantern under a blue hood */
  lamp(P, S, c) {
    const { white, trim } = hues(c);
    const H = S.person * 1700;
    P.box(5, 2.4, 5, 0, 1.2, 0, stone);
    P.box(3.6, 20, 3.6, 0, 12.4, 0, white, { mat: MAT.wall });
    P.box(3.9, 1, 3.9, 0, 21.6, 0, trim);
    P.cyl(.7, .9, H - 26.4, 0, 22.4 + (H - 26.4) / 2, 0, iron, 6);
    P.cyl(2.3, 1, 1.4, 0, H - 3.3, 0, iron, 4, { yaw: Math.PI / 4 });
    P.light(3.2, 4.6, 3.2, 0, H, 0, lampC);
    P.cyl(0, 3.1, 2.8, 0, H + 3.7, 0, trim, 4, { yaw: Math.PI / 4 });
    if (!c.low) P.box(.6, 1.6, .6, 0, H + 5.8, 0, iron);
    return { light: [0, H * .001, 0] };
  },
  /** a white counter with a blue tile band under a blue-and-white striped awning */
  stall(P, S, c) {
    const { white, trim } = hues(c);
    const ch = 14;
    P.box(24, ch, 9, 0, ch / 2, 1.5, white, { mat: MAT.wall });
    P.box(24.4, 1.6, .5, 0, ch - 2.2, 6.05, trim);
    P.box(25, 1, 10, 0, ch + .5, 1.5, stone);
    for (const s of [-1, 1]) { P.box(1, 44, 1, s * 12, 22, -3.5, timber); P.box(1, 39, 1, s * 12, 19.5, 7.5, timber); }
    for (let k = 0; k < 6; k++) {
      const x = (k - 2.5) * 4.2, col = k % 2 ? white : trim;
      P.box(4.15, .7, 13.6, x, 41.85, 2, col, { rx: .43 });
      if (!c.low) P.profile([[-2.1, 0], [0, -1.9], [2.1, 0]], .5, x, 38.8, 8.25, col);
    }
    for (const [x, fruit] of [[-7.4, lemon], [-.6, orange]]) {
      P.cyl(3, 2.4, 2, x, ch + 2, 2.4, 0xc9a066, 6);
      for (const [dx, dz] of [[-1.2, -.6], [1.2, -.4], [0, 1], [.1, -.1]]) P.orb(1.1, 1, 1.1, x + dx, ch + 3.3 + (dx === .1 ? .8 : 0), 2.4 + dz, fruit, { segments: 5, rows: 3 });
    }
    amphora(P, 6.6, ch + 1, 1, 8, c.low);
    for (const x of [10, 11.4]) P.cyl(.7, .9, 4, x, ch + 3, 3.4, 0x3f7a4a, 5);
  },
  /** a white basin with a blue tile band, a pedestal bowl and a terracotta urn spilling water */
  fountain(P, S, c) {
    const { white, trim } = hues(c);
    const n = c.low ? 10 : 16;
    P.cyl(18.6, 19.6, 4.4, 0, 2.2, 0, white, n, { mat: MAT.wall });
    P.cyl(19.75, 19.75, 1.2, 0, 2.6, 0, trim, n);
    P.cyl(19.3, 19.3, .9, 0, 4.85, 0, stone, n);
    P.cyl(17, 17, .3, 0, 5.4, 0, sea, n);
    P.cyl(4.2, 5.4, 9, 0, 9.8, 0, white, 8, { mat: MAT.wall });
    P.cyl(5.35, 5.45, 1.2, 0, 7.4, 0, trim, 8);
    P.cyl(7.6, 3.4, 3, 0, 15.8, 0, white, 12, { mat: MAT.wall });
    P.cyl(6.8, 6.8, .3, 0, 17.4, 0, sea, 12);
    P.cyl(1.6, 2.2, 2.4, 0, 18.6, 0, white, 8);
    amphora(P, 0, 19.4, 0, 8.4);
    if (!c.low) for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      P.box(3.4, 11.6, .4, Math.sin(a) * 7.5, 11.5, Math.cos(a) * 7.5, foam, { yaw: a });
    }
    if (!c.low) for (const s of [-1, 1]) pot(P, s * 13, 13, .9, s > 0 ? bloom : 0xf2efe6, 5.3);
    return { flagY: .027 };
  },
  /** a Cycladic windmill: a white round tower under a cone cap with a tail pole; the sails turn */
  windmill(P, S, c) {
    const { white, dome, trim } = hues(c);
    const H = S.person * 2000, n = c.low ? 8 : 12, hy = H + 4, hz = 14.5;
    P.cyl(14.6, 15.2, 2.4, 0, 1.2, 0, stone, n);
    P.cyl(11, 13.4, H - 2.4, 0, 1.2 + H / 2, 0, white, n, { mat: MAT.wall });
    P.cyl(12, 11.6, 2.6, 0, H + 1.3, 0, timber, n);
    P.cyl(0, 13, 15, 0, H + 10.1, 0, dome, n, { mat: MAT.roof });
    P.cyl(2.6, 3, 7, 0, hy, hz - 3, timber, 8, { rx: Math.PI / 2 });
    P.beam([0, H + 3, -9], [0, 3, -19], 1.4, timber);
    P.box(7.4, 14, 1.2, 0, 9.4, 13.05, trim);
    if (c.low) {
      const l = S.person * 1350;
      for (let i = 0; i < 4; i++) {
        const a = .31 + i * Math.PI / 2;
        P.box(3.6, l * .75, .8, -Math.sin(a) * l * .56, hy + Math.cos(a) * l * .56, hz + 4.5, 0xf2e4c8, { rz: a });
      }
      return { tall: true };
    }
    P.box(9.4, 1.2, 2, 0, 16.8, 13, stone);
    const rAt = y => 13.4 - 2.4 * (y - 2.4) / (H - 2.4);
    for (const [a, y] of [[.95, 38], [-1.5, 54]]) {
      const r = rAt(y) + .3;
      P.box(4.2, 5.6, .8, Math.sin(a) * r, y, Math.cos(a) * r, trim, { yaw: a });
      P.pane(2.6, 4, Math.sin(a) * (r + .45), y, Math.cos(a) * (r + .45), glass, 1, a);
    }
    pot(P, 9.6, 12.6, 1, bloom);
    pot(P, -9.8, 12.2, .8, 0xe8e2d6);
    return { tall: true, hub: [0, hy * .001, (hz + .5) * .001] };
  },
  /** a whitewashed bell tower: blue clock faces, an open belfry with a bronze bell, a blue dome */
  clockTower(P, S, c) {
    const { white, dome, trim } = hues(c);
    const low = c.low, n = low ? 8 : 12;
    P.box(24, 3, 24, 0, 1.5, 0, stone);
    P.box(17, 70, 17, 0, 38, 0, white, { mat: MAT.wall });
    P.box(17.4, .9, 17.4, 0, 72.6, 0, trim);
    P.box(19.6, 2.2, 19.6, 0, 74.1, 0, white);
    for (const s of low ? [1] : [1, -1]) {
      P.cyl(6.8, 6.8, .7, 0, 60, s * 8.6, trim, n, { rx: Math.PI / 2 });
      P.cyl(5.8, 5.8, .9, 0, 60, s * 9.0, 0xfbf6ea, n, { rx: Math.PI / 2 });
      if (!low) for (const [len, ang] of [[4.6, .5], [3.3, -.95]]) P.box(.7, len, .4, Math.sin(-ang) * len / 2 * -1 * s, 60 + Math.cos(ang) * len / 2, s * 9.6, iron, { rz: ang * s });
    }
    for (const x of [-6.6, 6.6]) for (const z of [-6.6, 6.6]) P.box(4.4, 21.8, 4.4, x, 86.1, z, white, { mat: MAT.wall });
    P.box(19.9, .8, 19.9, 0, 97.2, 0, trim);
    P.box(19.6, 2.4, 19.6, 0, 98.2, 0, white);
    if (!low) {
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        P.ring(4.4, 1, Math.sin(a) * 8.8, 92.6, Math.cos(a) * 8.8, white, { yaw: a, segments: 6, arc: Math.PI });
      }
      P.cyl(1.6, 3.6, 4.4, 0, 90, 0, 0xc98f3a, 10);
      P.cyl(3.8, 3.8, .8, 0, 87.6, 0, 0xa8742f, 10);
      P.box(10, 1, 1, 0, 93, 0, timber);
    }
    P.cyl(8.2, 8.6, 3.2, 0, 101, 0, white, n, { mat: MAT.wall });
    P.orb(8.6, 9.4, 8.6, 0, 102.6, 0, dome, { dome: true, segments: low ? 8 : 12, rows: low ? 3 : 4 });
    P.cyl(.5, .6, 5, 0, 114, 0, gold, low ? 4 : 5);
    if (low) return { tall: true };
    P.orb(1, 1, 1, 0, 117, 0, gold, { segments: 5, rows: 3 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.pane(1.6, 2, Math.sin(a) * 8.75, 101, Math.cos(a) * 8.75, glass, 1, a); }
    P.box(9, 15, 1, 0, 10.5, 8.8, trim);
    P.profile(archTop(4.5, 4.5), 1, 0, 18, 8.8, trim);
    P.box(12, 1.2, 3, 0, 3.6, 9.4, stoneD);
    for (const [x, y] of [[0, 36], [0, 48]]) {
      P.pane(2.8, 6.4, x, y, 8.55, glass, 1);
      for (const s of [-1, 1]) P.box(1.7, 6.4, .4, x + s * 2.4, y, 8.7, trim);
    }
    for (const s of [-1, 1]) P.pane(2.8, 6, s * 8.55, 44, 0, glass, 1, s * Math.PI / 2);
    // bougainvillea up the front corner
    P.beam([7.4, 0, 9.4], [8.6, 14, 9.2], .9, 0x6c7752);
    P.beam([8.6, 14, 9.2], [8.2, 26, 9.4], .8, 0x6c7752);
    for (const [y, r] of [[9, 2.6], [17, 3], [25, 2.4]]) P.orb(r, r * .9, r * .8, 8.6, y, 9.3, bloom, { segments: 5, rows: 3 });
    return { tall: true };
  },
  /** a tall tower of stepped white cubes with blue rails, a dovecote band and a blue dome */
  tallTower(P, S, c) {
    const { white, dome, trim } = hues(c);
    const low = c.low;
    const tiers = [[30, 3, 61, 0], [24, 61, 111, -1], [18, 111, 153, -1.5]];
    P.box(34, 3, 34, 0, 1.5, 0, stone);
    for (const [w, y0, y1, z] of tiers) {
      P.box(w, y1 - y0, w, 0, (y0 + y1) / 2, z, white, { mat: MAT.wall });
      P.box(w + .4, .7, w + .4, 0, y1 - 1.1, z, trim);
      P.box(w + 1, 1.4, w + 1, 0, y1 + .5, z, white);
      if (!low) {
        const glassW = w * .2, y = y0 + (y1 - y0) * .5, zf = z + w / 2;
        P.pane(glassW, 8, 0, y, zf + .06, glass, 1);
        for (const s of [-1, 1]) {
          P.box(glassW * .55, 8, .4, s * glassW * .8, y, zf + .2, trim);
          P.pane(glassW, 7, s * (w / 2 + .06), y, z, glass, 1, s * Math.PI / 2);
        }
      } else P.pane(w * .2, 8, 0, y0 + (y1 - y0) * .5, z + w / 2 + .06, glass, 1);
    }
    if (!low) for (let t = 0; t < 2; t++) {
      // terrace rails round the setback in front of the tier above
      const [w, , y, z] = [tiers[t][0], 0, tiers[t][2] + 1.2, tiers[t][3]], up = tiers[t + 1], f = z + w / 2 - .6;
      P.box(w - 1, .7, .7, 0, y + 4.2, f, trim);
      for (const x of [-w * .45, 0, w * .45]) P.box(.6, 4.2, .6, x, y + 2.1, f, trim);
      for (const s of [-1, 1]) P.box(.7, .7, f - (up[3] + up[0] / 2), s * (w / 2 - .6), y + 4.2, (f + up[3] + up[0] / 2) / 2, trim);
      pot(P, (t ? -1 : 1) * w * .3, f - 2.6, .9, t ? 0xe8e2d6 : bloom, y);
    }
    // the dovecote band: rows of little triangles over the top tier's window
    if (!low) for (const [row, dy] of [[0, 0], [1, 3.4]]) for (let i = 0; i < 4 - row; i++) {
      const x = (i - (3 - row) / 2) * 3.6, y = 141 + dy, z = 7.56;
      P.face([[x - 1.4, y, z], [x + 1.4, y, z], [x, y + 2.6, z]], 0x46505c);
    }
    P.cyl(8, 8, 8, 0, 158.4, -1.5, white, low ? 8 : 12, { mat: MAT.wall });
    P.orb(8.4, 10.4, 8.4, 0, 162.4, -1.5, dome, { dome: true, segments: low ? 8 : 12, rows: 3 });
    P.cyl(.5, .6, 6, 0, 175.4, -1.5, gold, 4);
    if (low) return { tall: true };
    P.orb(1.1, 1.1, 1.1, 0, 179, -1.5, gold, { segments: 5, rows: 3 });
    P.box(7, 13, 1, 0, 9.5, 15.2, trim);
    P.profile(archTop(3.5, 3.5), 1, 0, 16, 15.2, trim);
    P.beam([13.6, 0, 15.6], [14.4, 22, 15.6], .9, 0x6c7752);
    for (const [y, r] of [[12, 2.6], [20, 3]]) P.orb(r, r * .9, r * .8, 14.2, y, 15.6, bloom, { segments: 5, rows: 3 });
    return { tall: true };
  },
  /** a timber derrick on a whitewashed quay block, lifting a pallet of amphorae over the water */
  crane(P, S, c) {
    const { white, trim } = hues(c);
    const H = S.person * 2000, reach = c.reach * 1000, tipY = H * .82, cargoY = H * .3;
    P.box(15, 5, 15, 0, 2.5, -1, white, { mat: MAT.wall });
    P.box(15.4, 1, 15.4, 0, 4.2, -1, trim);
    P.box(16, 1, 16, 0, 5.4, -1, stone);
    P.cyl(1.4, 1.9, H * .8, 0, 5.9 + H * .4, -3, trim, 8);
    P.box(3, 2, 3, 0, 6.9 + H * .8, -3, timber);
    for (const s of [-1, 1]) P.beam([0, 5.9 + H * .8, -3], [s * 6.4, 5.9, -8], .6, rope);
    P.beam([0, 9, -1], [0, tipY, reach], 1.7, timber);
    P.beam([0, 5.9 + H * .8, -3], [0, tipY, reach], .45, rope);
    P.beam([0, tipY, reach], [0, cargoY + 6, reach], .4, rope);
    P.box(8, 1, 8, 0, cargoY, reach, timber);
    for (const [x, z] of [[-2.2, -1.6], [2.2, -1.4], [0, 2]]) amphora(P, x, cargoY + .5, reach + z, 6, c.low);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.beam([0, cargoY + 6, reach], [sx * 3.6, cargoY + .5, reach + sz * 3.6], .3, rope);
    P.cyl(2.2, 2.2, 7, 0, 8.4, 3.6, trim, 8, { rz: Math.PI / 2 });
    for (const s of [-1, 1]) P.box(.6, 3.4, .6, s * 4, 8.4, 4.6, iron);
    return { tall: true };
  },
  /** a whitewashed round lighthouse with a blue band, a gallery and a blue-domed lantern */
  lighthouse(P, S, c, kit) {
    const { white, dome, trim } = hues(c);
    const low = c.low, n = low ? 8 : 12, H = S.person * 2350, top = 4 + H;
    P.cyl(13.6, 14.6, 4, 0, 2, 0, stone, low ? 6 : 10);
    P.cyl(9, 12.4, H, 0, 4 + H / 2, 0, white, n, { mat: MAT.wall });
    P.cyl(9.5, 9.6, 2, 0, top - 3, 0, trim, n);
    P.cyl(12, 9, 3.4, 0, top + 1.7, 0, white, n);
    const ly = top + 8.4;
    if (low) {
      P.light(9, 9.2, 9, 0, ly, 0, 0xffd98a);
      P.orb(7.4, 6, 7.4, 0, ly + 4.6, 0, dome, { dome: true, segments: 8, rows: 2 });
      return { tall: true, light: [0, ly * .001, 0] };
    }
    P.cyl(12.4, 12.4, 1, 0, top + 3.9, 0, trim, n);
    P.ring(11.6, .45, 0, top + 8.4, 0, trim, { rx: Math.PI / 2, segments: 10 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.box(.7, 4.2, .7, Math.sin(a) * 11.6, top + 6.4, Math.cos(a) * 11.6, trim); }
    glassCyl(kit, 6.2, 9, 0, ly, 0, 0xffd98a, 8, 4);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.box(.8, 9, .8, Math.sin(a) * 6.3, ly, Math.cos(a) * 6.3, white); }
    P.cyl(7.6, 7.6, 1, 0, ly + 5, 0, white, n);
    P.orb(7.4, 6, 7.4, 0, ly + 5.5, 0, dome, { dome: true, segments: 12, rows: 3 });
    P.cyl(.5, .7, 4, 0, ly + 13.2, 0, gold, 5);
    P.orb(1, 1, 1, 0, ly + 15.6, 0, gold, { segments: 5, rows: 3 });
    P.box(7, 13, 1, 0, 10.5, 12.2, trim);
    P.profile(archTop(3.5, 3.5), 1, 0, 17, 12.2, trim);
    P.box(10, 1.2, 3, 0, 4.6, 13.4, stoneD);
    const rAt = y => 12.4 - 3.4 * (y - 4) / H;
    for (const [a, y] of [[0, 46], [1.9, 32], [-2.1, 62]]) {
      const r = rAt(y) + .2;
      P.box(3.2, 5, .8, Math.sin(a) * r, y, Math.cos(a) * r, trim, { yaw: a });
      P.pane(2, 3.6, Math.sin(a) * (r + .45), y, Math.cos(a) * (r + .45), glass, 1, a);
    }
    return { tall: true, light: [0, ly * .001, 0] };
  },
};

export const mediterraneanInfra = styleBuilders(models);

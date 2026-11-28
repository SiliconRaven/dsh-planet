/**
 * 蒸汽工坊: the level unlocks of a steam-works town (infra.js). Brick in the palette's wall colour,
 * dark riveted iron, brass bands in the trim colour, copper pipes and boilers, gauges and gears (some
 * of them turn: the engine's movers). Millimetres, front +Z; see infra-kit.js.
 */
import { MAT } from "./geo.js";
import { archTop, gear, glassCyl, glassDisc, slopePane, styleBuilders } from "./infra-kit.js";

const iron = 0x3c4146, ironL = 0x5b6166, copper = 0xbb734a, verdigris = 0x5f9a86, cream = 0xeadcb8, soot = 0x2b2b2e;
const stoneD = 0x77716b, wood = 0x7a5a3e, glowO = 0xff9a3c, lampC = 0xf6d48a, glass = 0x90bfc0, water = 0x5e9aa6, foam = 0xd6f3ff;
const hues = c => ({ brick: c.pal?.wall ?? 0x8c6b4f, roof: c.roofC ?? 0x7a5530, brass: c.pal?.trim ?? 0xc9a24a, paint: c.pal?.accent ?? 0x3d6e7a });
const mm = 0.001;

/** A pressure gauge facing yaw: a brass case and a cream dial with a needle. */
function gauge(P, x, y, z, r, yaw, brass) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  P.cyl(r, r, .7, x, y, z, brass, 8, { rx: Math.PI / 2, yaw });
  P.cyl(r * .8, r * .8, .3, x + s * .45, y, z + c * .45, cream, 8, { rx: Math.PI / 2, yaw });
  P.box(r * .12, r * .7, .2, x + s * .65 + c * r * .18, y + r * .2, z + c * .65 - s * r * .18, soot, { yaw, rz: -.7 });
}

/** A turning gear for the engine (MOVER_PARTS gearBig / gearSmall), facing yaw, at (x, y, z) mm. */
const mover = (type, x, y, z, yaw, speed, phase = 0) => ({ type, x: x * mm, y: y * mm, z: z * mm, yaw, speed, phase });

const models = {
  /** an iron brazier on three legs, a copper kettle on a hook, benches with brass gears */
  campfire(P, S, c, kit) {
    const { brass } = hues(c);
    P.cyl(12.5, 13, 1.2, 0, .6, 0, ironL, 12);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + .4; P.beam([Math.sin(a) * 8.6, 1.2, Math.cos(a) * 8.6], [Math.sin(a) * 4.6, 7, Math.cos(a) * 4.6], 1.1, iron); }
    P.cyl(8.4, 5.2, 5.4, 0, 8.7, 0, iron, 10);
    P.cyl(8.9, 8.9, 1.1, 0, 11.6, 0, brass, 10);
    P.cyl(7.6, 7.6, .6, 0, 12.3, 0, 0x3a2a26, 10);
    for (const [x, z] of [[-2.6, 1.4], [2.4, -1.8], [.6, 3.2]]) P.orb(1.4, .7, 1.4, x, 12.7, z, 0xf26732, { segments: 5, rows: 3, lit: 4 });
    P.flame(-.8, 12.6, .4, 2.8, 6.2, 0xffa548, -.5);
    P.flame(1.6, 12.6, -.6, 2, 4.6, 0xef7137, .7);
    // the hook crane: a post, an arm over the fire, a chain and a copper kettle
    P.box(1.3, 25, 1.3, 10.4, 13.7, -3, iron);
    P.beam([10.4, 25.6, -3], [0, 25.6, -1], 1, iron);
    P.beam([0, 25.6, -1], [0, 23, -1], .4, soot);
    P.orb(3.1, 2.6, 3.1, 0, 21, -1, copper, { segments: 8, rows: 4 });
    P.cyl(1.4, 2.2, 1, 0, 23.4, -1, brass, 8);
    P.beam([2.4, 21.4, -1], [5, 23.4, -1], .8, copper);
    if (!c.low) gauge(P, 10.4, 16, -2.2, 1.6, 0, brass);
    for (const s of [-1, 1]) {
      P.box(5, 1, 15, s * 17.2, 5.4, 0, wood, { mat: MAT.wood });
      for (const z of [-6.2, 6.2]) P.box(5.4, 5, 1, s * 17.2, 2.6, z, iron);
      P.box(1, 4.6, 15, s * 19.6, 8.4, 0, wood, { mat: MAT.wood });
      if (!c.low) gear(kit, 3, 8, 1, { x: s * 20.3, y: 8.4, z: 0, yaw: s * Math.PI / 2 }, brass);
    }
    return { light: [0, .014, 0] };
  },
  /** a covered hand pump: a riveted basin, a painted pump column with a flywheel, a copper spout */
  well(P, S, c) {
    const { roof, brass, paint } = hues(c);
    const low = c.low;
    P.box(21, 1.4, 16, 0, .7, 0, stoneD);
    P.cyl(8, 8.6, 5.6, -4, 4.2, 2, iron, 10);
    P.cyl(8.6, 8.6, .9, -4, 7.4, 2, brass, 10);
    if (!low) P.cyl(7.2, 7.2, .3, -4, 7.95, 2, water, 10);
    P.cyl(2.2, 2.8, 20, 4.5, 11.4, -3, paint, 8);
    P.cyl(3, 3, 1.2, 4.5, 8, -3, brass, 8);
    P.cyl(1.6, 3, 2.2, 4.5, 22.5, -3, brass, 8);
    P.beam([4.5, 18, -3], [-2.5, 18, 1.6], 1.4, copper);
    P.beam([-2.5, 18, 1.6], [-3.2, 15.4, 2.2], 1.3, copper);
    P.ring(6.5, .9, 8.6, 13, -3, iron, { yaw: Math.PI / 2, segments: low ? 8 : 12 });
    P.beam([4.5, 13, -3], [8.8, 13, -3], 1, iron);
    if (!low) {
      for (const a of [0, Math.PI / 3, Math.PI * 2 / 3]) P.beam([8.6, 13 + Math.sin(a) * 6.2, -3 + Math.cos(a) * 6.2], [8.6, 13 - Math.sin(a) * 6.2, -3 - Math.cos(a) * 6.2], .7, iron);
      P.cyl(1.2, 1.2, 2, 8.6, 13, -3, brass, 6, { rz: Math.PI / 2 });
      P.beam([9.2, 13, -3], [9.6, 8.4, -6.2], .8, iron);
      P.box(1, 1, 2.2, 9.6, 8.4, -6.2, brass);
      gauge(P, 4.5, 16, -.5, 1.5, 0, brass);
    }
    for (const x of [-10, 11.4]) P.box(1, 25, 1, x, 13.9, -6.8, iron);
    P.box(23.4, .8, 12, .7, 26.4, -1.6, roof, { rx: -.14 });
    P.box(23.6, .9, .7, .7, 25.5, 4.4, brass);
  },
  /** an iron paddock with brass caps, a barrel-roofed brick shed, a copper feed hopper, two sheep */
  pen(P, S, c) {
    const { brick, roof, brass } = hues(c);
    const posts = [[-23, -16], [0, -16], [23, -16], [-23, 0], [23, 0], [-23, 16], [23, 16], [-6, 16], [6, 16]];
    for (const [x, z] of posts) { P.box(1.4, 9, 1.4, x, 4.5, z, iron); P.box(2, 1.2, 2, x, 9.4, z, brass); }
    for (const y of [3.4, 7.2]) {
      P.box(46, .8, .8, 0, y, -16, iron);
      for (const s of [-1, 1]) { P.box(.8, .8, 32, s * 23, y, 0, iron); P.box(17, .8, .8, s * 14.5, y, 16, iron); }
    }
    P.box(15, 9, 11, -14, 4.5, -10, brick, { mat: MAT.wall });
    P.cyl(5.8, 5.8, 16, -14, 9, -10, roof, 10, { rz: Math.PI / 2 });
    if (!c.low) for (const x of [-19, -9]) P.cyl(6.1, 6.1, .7, x, 9, -10, brass, 10, { rz: Math.PI / 2 });
    P.box(4.5, 7, .5, -14, 3.5, -4.4, iron);
    P.cyl(4, 1.2, 5, 11, 11, -10, copper, 8);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; P.beam([11 + Math.sin(a) * 4.6, 0, -10 + Math.cos(a) * 4.6], [11 + Math.sin(a) * 2.6, 9, -10 + Math.cos(a) * 2.6], .8, iron); }
    P.box(10, 2.4, 3.4, 11, 1.2, -4, iron);
    P.box(9, .3, 2.6, 11, 2.5, -4, 0xb59a52);
    for (const [x, z, yaw] of [[-4, 4, .7], [8, 7, -2.2]]) {
      const s = Math.sin(yaw), co = Math.cos(yaw);
      P.orb(3.4, 3.6, 5, x, 6, z, 0xeee6d4, { yaw, segments: 8, rows: 4 });
      P.orb(1.6, 1.8, 2, x + s * 5, 7.6, z + co * 5, 0x3b3433, { yaw, segments: 6, rows: 3 });
      for (const f of [-2.4, 2.4]) for (const side of [-1.4, 1.4]) P.box(.9, 3.6, .9, x + co * side + s * f, 1.8, z - s * side + co * f, 0x3b3433);
    }
  },
  /** riveted iron troughs of greens, an overhead copper sprinkler line, a water tank and a cold frame */
  garden(P, S, c, kit) {
    const { brick, brass } = hues(c);
    const w = c.p.w * 1000, d = c.p.d * 1000, L = w * .6, xc = -w * .16;
    const greens = [0x8fcf6a, 0x6fb85a, 0x8a4f7d];
    for (const [k, z] of [-d * .3, 0, d * .3].entries()) {
      P.box(L, 4, d * .2, xc, 2, z, iron);
      P.box(L + .6, .7, d * .2 + .6, xc, 4.1, z, brass);
      P.box(L - .8, .4, d * .2 - .8, xc, 4.3, z, 0x5c4433, { mat: MAT.soil });
      for (let i = 0; i < 4; i++) P.orb(2.4, 1.9, 2.4, xc + (i - 1.5) * L / 4, 5.6, z, greens[k], { segments: 6, rows: 3 });
    }
    for (const s of [-1, 1]) P.box(1, 14, 1, xc + s * (L / 2 + 1.6), 7, 0, iron);
    P.cyl(.7, .7, L + 3.2, xc, 13.6, 0, copper, 6, { rz: Math.PI / 2 });
    for (let i = 0; i < 3; i++) P.box(1.2, 1.4, 1.2, xc + (i - 1) * L / 3, 12.6, 0, brass);
    // the water tank on legs, a pipe up to the sprinkler line
    const tx = w * .33, tz = -d * .24;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(1, 5, 1, tx + sx * 3.6, 2.5, tz + sz * 3.6, iron);
    P.cyl(5, 5, 9, tx, 9.5, tz, copper, 10);
    P.cyl(2, 5, 2, tx, 15, tz, copper, 10);
    if (!c.low) {
      for (const y of [7, 12]) P.cyl(5.3, 5.3, .8, tx, y, tz, brass, 10);
      gauge(P, tx, 10, tz + 5.2, 1.5, 0, brass);
    }
    P.beam([tx - 4.6, 12, tz], [xc + L / 2 + 1.6, 13.6, 0], .8, copper);
    // a cold frame: a brick kerb, glass roof on an iron ridge
    const fx = w * .33, fz = d * .22;
    P.box(15, 3, 11, fx, 1.5, fz, brick, { mat: MAT.wall });
    P.box(15, .8, .8, fx, 8.6, fz, iron);
    for (const s of [-1, 1]) {
      slopePane(kit, 14.6, 7.4, fx, 5.9, fz + s * 2.75, s * -.82, 0, glass, 0);
      for (const x of [-7, 0, 7]) P.beam([fx + x, 3, fz + s * 5.5], [fx + x, 8.6, fz], .6, iron);
    }
    for (const x of [-3.6, 3.6]) P.orb(2.2, 1.8, 2.2, fx + x, 4.2, fz, 0x8fcf6a, { segments: 6, rows: 3 });
  },
  /** a gas lamp: a cast-iron post with a brass collar and a ladder bar, a copper-hooded lantern */
  lamp(P, S, c) {
    const { brass } = hues(c);
    const H = S.person * 1750;
    P.cyl(2.2, 3, 4, 0, 2, 0, iron, 6);
    P.cyl(.9, 1.3, H - 6, 0, (H - 6) / 2 + 2, 0, iron, 6);
    P.cyl(1.5, 1.5, 1.2, 0, 9, 0, brass, 6);
    P.box(7, .8, .8, 0, H - 9, 0, iron);
    P.cyl(1.2, 2.6, 1.6, 0, H - 3.2, 0, brass, 4, { yaw: Math.PI / 4 });
    P.light(3.6, 5, 3.6, 0, H, 0, lampC);
    P.cyl(0, 3.4, 3.4, 0, H + 4.2, 0, copper, 4, { yaw: Math.PI / 4 });
    P.box(.6, 2, .6, 0, H + 6.6, 0, iron);
    return { light: [0, H * .001, 0] };
  },
  /** a roast-chestnut cart: big iron wheels, a copper roaster with a chimney, a striped canopy */
  stall(P, S, c) {
    const { roof, brass, paint } = hues(c);
    const low = c.low;
    P.box(20, 7, 11, 0, 10.5, 0, paint);
    P.box(20.4, .9, 11.4, 0, 13.8, 0, brass);
    P.box(21, .8, 12, 0, 14.5, 0, wood, { mat: MAT.wood });
    for (const s of [-1, 1]) {
      P.ring(6, .8, -3, 6.5, s * 6.4, iron, { segments: low ? 8 : 12 });
      if (!low) for (const a of [.4, 1.97]) P.beam([-3 + Math.cos(a) * 5.6, 6.5 + Math.sin(a) * 5.6, s * 6.4], [-3 - Math.cos(a) * 5.6, 6.5 - Math.sin(a) * 5.6, s * 6.4], .6, iron);
      P.cyl(1.2, 1.2, 1.5, -3, 6.5, s * 6.4, brass, 6, { rx: Math.PI / 2 });
    }
    P.box(1, 7, 1, 8.4, 3.5, 0, iron);
    for (const s of [-1, 1]) P.beam([9.6, 12, s * 4], [15, 9, s * 4], .8, wood);
    P.cyl(3.6, 3.6, 8, 5, 19, -1, copper, 10);
    P.cyl(3.9, 3.9, .8, 5, 20, -1, brass, 10);
    P.cyl(.8, 1, 9, 5, 27.5, -1, iron, 6);
    P.cyl(1.6, 1, 1.4, 5, 32.6, -1, iron, 6);
    P.light(3.4, 1.8, .4, 5, 17, 2.65, glowO);
    for (const [i, x] of [-6.4, -3.4, -.4].entries()) {
      P.cyl(1.2, 1.2, 3, x, 16.4, 2.6, [0xe0a03a, 0xc9573f, 0x8fb26a][i], 6);
      if (!low) P.cyl(1.4, 1.4, .6, x, 18.2, 2.6, brass, 6);
    }
    for (const x of [-5, -1.6]) P.orb(1.8, .9, 1.4, x, 15.3, -2.6, 0x7a4a2a, { segments: 6, rows: 3 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(.9, 30, .9, sx * 9.8, 29.9, sz * 5.4, iron);
    for (let k = 0; k < 5; k++) {
      const x = (k - 2) * 4.6, col = k % 2 ? cream : roof;
      P.box(4.6, .8, 14.4, x, 45.2 - Math.abs(k - 2) * .7, 0, col, { rz: (2 - k) * .1 });
      if (!low) P.profile([[-2.3, 0], [0, -1.8], [2.3, 0]], .5, x, 44.8 - Math.abs(k - 2) * .7, 7.2, col);
    }
    if (!low) {
      P.beam([-8, 44.6, 3.4], [-8, 39.4, 3.4], .3, soot);
      P.light(1.6, 2.2, 1.6, -8, 38.2, 3.4, lampC);
    }
  },
  /** a riveted basin, a brick plinth and a copper column with four spouts; a brass gear turns at each face */
  fountain(P, S, c) {
    const { brick, brass } = hues(c);
    const n = c.low ? 10 : 14;
    P.cyl(18.4, 19.2, 4.4, 0, 2.2, 0, iron, n);
    P.cyl(19.5, 19.5, .9, 0, 1.4, 0, brass, n);
    P.cyl(19.4, 19.4, 1, 0, 4.9, 0, brass, n);
    P.cyl(17.6, 17.6, .3, 0, 5.5, 0, water, n);
    P.cyl(5.6, 6.6, 7, 0, 8.9, 0, brick, 8, { mat: MAT.wall });
    P.cyl(2.4, 2.8, 14, 0, 19.4, 0, copper, 8);
    if (!c.low) for (const y of [14, 24]) P.cyl(3.1, 3.1, 1, 0, y, 0, brass, 8);
    P.orb(3.4, 2.6, 3.4, 0, 26.4, 0, brass, { dome: true, segments: 8, rows: 3 });
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, s = Math.sin(a), co = Math.cos(a);
      P.beam([s * 2.4, 22, co * 2.4], [s * 9, 22, co * 9], 1.3, copper);
      P.beam([s * 9, 22, co * 9], [s * 10.2, 20.2, co * 10.2], 1.3, copper);
      if (c.low) continue;
      P.box(1.6, 1, 1.6, s * 10.4, 19.6, co * 10.4, brass);
      P.box(1.1, 13.4, .5, s * 10.6, 12.6, co * 10.6, foam, { yaw: a });
    }
    for (const s of [-1, 1]) {
      P.beam([0, 17, s * 2.6], [0, 17, s * 6.6], 1.2, iron);
      P.cyl(2, 2, .5, 0, 17, s * 6, iron, 10, { rx: Math.PI / 2 });
    }
    return { flagY: .0294, movers: [mover("gearSmall", 0, 17, 6.8, 0, .7), mover("gearSmall", 0, 17, -6.8, Math.PI, .7, 1)] };
  },
  /** the engine house: brick under an iron barrel vault, a tall banded chimney, a flywheel and turning gears */
  windmill(P, S, c, kit) {
    const { brick, roof, brass } = hues(c);
    const low = c.low;
    P.box(30, 3, 24, 0, 1.5, 0, stoneD);
    P.box(20, 26, 18, -3, 16, 0, brick, { mat: MAT.wall });
    P.box(20.6, 1.2, 18.6, -3, 28.6, 0, brass);
    P.cyl(9.4, 9.4, 21, -3, 29, 0, roof, low ? 8 : 12, { rz: Math.PI / 2 });
    P.cyl(3.6, 5.2, 92, -9, 49, -5, brick, low ? 8 : 10, { mat: MAT.wall });
    P.cyl(5, 3.8, 3, -9, 96.5, -5, iron, low ? 8 : 10);
    P.ring(12, 1.3, 10.5, 15, 0, iron, { yaw: Math.PI / 2, segments: low ? 8 : 14 });
    P.box(2, 12, 3, 13, 9, 0, iron);
    if (low) return { tall: true };
    for (const x of [-12.6, 6.6]) for (const z of [-8.6, 8.6]) P.box(1.8, 26, 1.8, x, 16, z, iron);
    for (const x of [-11, 5]) P.cyl(9.8, 9.8, .8, x, 29, 0, brass, 12, { rz: Math.PI / 2 });
    for (const y of [40, 70]) P.cyl(5.6 - (y - 3) * .0174, 5.6 - (y - 3) * .0174, 1.4, -9, y, -5, brass, 10);
    for (const a of [0, Math.PI / 3, Math.PI * 2 / 3]) P.beam([10.5, 15 + Math.sin(a) * 11.4, Math.cos(a) * 11.4], [10.5, 15 - Math.sin(a) * 11.4, -Math.cos(a) * 11.4], 1, iron);
    P.cyl(2, 2, 3, 10.5, 15, 0, brass, 8, { rz: Math.PI / 2 });
    P.beam([7, 15, 0], [12.6, 15, 0], 1.2, iron);
    P.box(6, 11, .6, -7, 8.5, 9.1, iron);
    P.box(7, 12, .4, -7, 9, 8.95, brass);
    P.pane(5, 8, 2, 16, 9.06, glass, 1);
    P.box(6, 9, .4, 2, 16, 8.95, brass);
    P.profile(archTop(3, 2.4), .4, 2, 20.5, 8.95, brass);
    P.cyl(.8, .8, 5, 2, 39, 0, brass, 6);
    P.cyl(1.3, .8, 1.6, 2, 42.2, 0, brass, 6);
    P.cyl(10.2, 10.2, .6, -13.4, 13.5, -2.5, iron, 12, { rz: Math.PI / 2 });
    return { tall: true, movers: [mover("gearBig", -13.9, 13.5, -2.5, -Math.PI / 2, .45), mover("gearSmall", -13.9, 23.5, 4, -Math.PI / 2, -.8, .3)] };
  },
  /** a brick clock tower with iron pilasters: brass-ringed clock faces, a gear train turning on its sides */
  clockTower(P, S, c) {
    const { brick, roof, brass } = hues(c);
    const low = c.low, n = low ? 8 : 12;
    P.box(26, 4, 26, 0, 2, 0, stoneD);
    P.box(18, 78, 18, 0, 43, 0, brick, { mat: MAT.wall });
    P.box(22, 22, 22, 0, 93, 0, ironL);
    P.box(24, 1.6, 24, 0, 104.8, 0, iron);
    P.cyl(0, 14.5, 24, 0, 117.6, 0, roof, 4, { yaw: Math.PI / 4, mat: MAT.roof });
    for (const s of low ? [1] : [1, -1]) {
      P.cyl(9.2, 9.2, .8, 0, 93, s * 11.2, brass, n, { rx: Math.PI / 2 });
      P.cyl(8.2, 8.2, .8, 0, 93, s * 11.8, cream, n, { rx: Math.PI / 2 });
      if (!low) for (const [len, ang] of [[6.6, .55], [4.6, -1.9]]) P.box(.8, len, .4, -Math.sin(ang) * len / 2, 93 + Math.cos(ang) * len / 2, s * 12.4, soot, { rz: ang });
    }
    if (low) return { tall: true };
    for (const x of [-8.6, 8.6]) for (const z of [-8.6, 8.6]) P.box(2.6, 78, 2.6, x, 43, z, iron);
    for (const y of [30, 56]) P.box(19.4, 1.4, 19.4, 0, y, 0, brass);
    for (const y of [82.7, 103.3]) P.box(22.8, 1.4, 22.8, 0, y, 0, brass);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.box(.9, 1.8, .3, Math.sin(-a) * 7.2, 93 + Math.cos(a) * 7.2, 12.35, brass, { rz: a }); }
    for (const s of [-1, 1]) P.cyl(10.2, 10.2, .6, s * 11.3, 95, -3, iron, 12, { rz: Math.PI / 2 });
    P.light(3, 4, 3, 0, 131.6, 0, lampC);
    P.cyl(0, 2.4, 3, 0, 135.1, 0, brass, 4, { yaw: Math.PI / 4 });
    P.cyl(.4, .4, 8, 0, 140.6, 0, brass, 4);
    P.box(6, .5, .5, 0, 142.6, 0, brass);
    P.cyl(.9, .9, 76, 10.2, 43, 6, copper, 6);
    for (const y of [14, 44, 74]) P.box(1.4, 1.4, 2.4, 10, y, 6, brass);
    P.box(8, 13, .6, 0, 10.5, 9.1, iron);
    P.box(9.2, 14, .4, 0, 11, 9.0, brass);
    for (const y of [40, 62]) { P.pane(3, 7, 0, y, 9.06, glass, 1); P.box(4.2, .8, .9, 0, y - 3.8, 9.2, brass); }
    return {
      tall: true, movers: [mover("gearBig", 11.6, 95, -3, Math.PI / 2, .35), mover("gearSmall", 11.6, 86, 6, Math.PI / 2, -.62, .2),
        mover("gearBig", -11.6, 95, -3, -Math.PI / 2, .35, 1), mover("gearSmall", -11.6, 86, 6, -Math.PI / 2, -.62, 1.4)],
    };
  },
  /** the observatory: a brick hall, an iron lattice shaft, a copper drum under a brass dome, a telescope */
  tallTower(P, S, c, kit) {
    const { brick, brass } = hues(c);
    const low = c.low;
    P.box(34, 4, 34, 0, 2, 0, stoneD);
    P.box(28, 40, 28, 0, 24, 0, brick, { mat: MAT.wall });
    P.cyl(4.5, 6, 84, 0, 86, 0, iron, low ? 8 : 10);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.beam([sx * 12, 44, sz * 12], [sx * 6, 128, sz * 6], 2.2, iron);
    P.cyl(17, 17, 2, 0, 129, 0, iron, low ? 8 : 12);
    P.cyl(12, 12, 13, 0, 136.5, 0, copper, low ? 8 : 12);
    P.orb(12.4, 11, 12.4, 0, 143, 0, brass, { dome: true, segments: low ? 8 : 12, rows: low ? 3 : 4 });
    P.cyl(1.6, 2.4, 18, 0, 152, 6, copper, low ? 6 : 8, { rx: .85 });
    P.cyl(.4, .4, 14, 0, 160, 0, brass, 4);
    if (low) return { tall: true };
    for (const x of [-13.6, 13.6]) for (const z of [-13.6, 13.6]) P.box(2.6, 40, 2.6, x, 24, z, iron);
    P.box(29, 1.6, 29, 0, 44.4, 0, brass);
    P.box(8, 14, .6, 0, 11, 14.1, iron);
    P.profile(archTop(4, 3.4), .5, 0, 18, 14.1, brass);
    P.cyl(2.6, 2.6, .6, 0, 30, 14.2, brass, 8, { rx: Math.PI / 2 });
    glassDisc(kit, 2, 0, 30, 14.55, 0, glass, 8, 1);
    // X braces on the four faces of the lattice
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, s = Math.sin(a), co = Math.cos(a), at = (u, y, r) => [s * r + co * u, y, co * r - s * u];
      P.beam(at(-10.6, 52, 10.6), at(7.6, 100, 7.6), 1, ironL);
      P.beam(at(10.6, 52, 10.6), at(-7.6, 100, 7.6), 1, ironL);
    }
    P.cyl(9.2, 9.2, 1.6, 0, 86, 0, brass, 10);
    P.cyl(17.4, 17.4, .8, 0, 130.4, 0, brass, 12);
    for (let i = 0; i < 3; i++) { const a = (i - 1) * .9; glassDisc(kit, 1.8, Math.sin(a) * 12.05, 136.5, Math.cos(a) * 12.05, a, glass, 8, 1); }
    P.cyl(2.8, 2.8, 1.2, 0, 148.2, 9.2, brass, 8, { rx: .85 });
    glassDisc(kit, 1.5, 0, 158.9, 12.5, 0, 0xbfe0e6, 8, 1);
    P.orb(1, 1, 1, 0, 167.4, 0, brass, { segments: 5, rows: 3 });
    return { tall: true };
  },
  /** a riveted steam crane: a cab on a brass slewing ring, a vertical boiler, a lattice jib, a barrel */
  crane(P, S, c) {
    const { roof, brass, paint } = hues(c);
    const low = c.low, H = S.person * 2200, reach = c.reach * 1000, tipY = H * .95, hookY = H * .42;
    P.box(16, 4, 16, 0, 2, 0, stoneD);
    P.cyl(7.6, 7.6, 1.6, 0, 4.8, 0, brass, low ? 8 : 12);
    P.box(11, 11, 12, 0, 11.1, -2.5, paint);
    P.box(12.4, 1.2, 13.6, 0, 17.2, -2.5, roof);
    P.cyl(3, 3, 8, 0, 20, -5.5, copper, low ? 8 : 10);
    P.cyl(1, 1.2, 10, 0, 29, -5.5, iron, 6);
    P.cyl(1.8, 1.2, 1.4, 0, 34.6, -5.5, iron, 6);
    for (const s of [-1, 1]) P.beam([s * 2.6, 14, 3], [s * .9, tipY, reach], 1.3, iron);
    P.beam([0, 19.5, 2], [0, tipY + 1.6, reach - 1], 1.1, iron);
    for (let k = 1; k <= 6; k++) {
      const t0 = (k - 1) / 7, t1 = k / 7, s = k % 2 ? 1 : -1;
      const lo = [s * (2.6 - 1.7 * t0), 14 + (tipY - 14) * t0, 3 + (reach - 3) * t0];
      const hi = [0, 19.5 + (tipY + 1.6 - 19.5) * t1, 2 + (reach - 3) * t1];
      P.beam(lo, hi, .6, ironL);
    }
    P.cyl(1.8, 1.8, 2.4, 0, tipY, reach, brass, 8, { rz: Math.PI / 2 });
    P.beam([0, tipY - 1.8, reach], [0, hookY + 4.5, reach], .45, soot);
    P.box(2.4, 3, 1.6, 0, hookY + 3, reach, iron);
    P.cyl(3, 3, 5.4, 0, hookY - 1.2, reach, wood, low ? 8 : 10);
    if (!low) {
      for (const y of [-2.6, .2]) P.cyl(3.15, 3.15, .6, 0, hookY + y, reach, iron, 10);
      for (const s of [-1, 1]) P.beam([s * 3, 17.8, -6], [0, 27, -4], .8, iron);
      P.beam([0, 27, -4], [0, tipY + 1.6, reach - 1], .4, soot);
      P.box(11.4, .7, 12.4, 0, 7, -2.5, brass);
      P.cyl(3.15, 3.15, .8, 0, 18, -5.5, brass, 10);
      for (const s of [-1, 1]) P.pane(6, 3.6, s * 5.56, 13, -2.5, glass, 1, s * Math.PI / 2);
      P.cyl(3, 3, .5, 5.8, 11, -2.5, iron, 10, { rz: Math.PI / 2 });
    }
    return { tall: true, movers: low ? undefined : [mover("gearSmall", 6.3, 11, -2.5, Math.PI / 2, .9)] };
  },
  /** a riveted lighthouse in painted iron plates, brass bands and portholes, a copper lantern, a verdigris dome */
  lighthouse(P, S, c, kit) {
    const { brass, paint } = hues(c);
    const low = c.low, n = low ? 8 : 12, H = S.person * 2300, top = 4 + H, ly = top + 7.8;
    const rAt = y => 12 - 3 * (y - 4) / H;
    P.cyl(13.4, 14.6, 4, 0, 2, 0, stoneD, low ? 6 : 10);
    P.cyl(9, 12, H, 0, 4 + H / 2, 0, paint, n);
    for (const y of low ? [top - 6] : [22, 48, top - 6]) P.cyl(rAt(y) + .4, rAt(y) + .4, 1.4, 0, y, 0, brass, n);
    P.cyl(12, 9.2, 3, 0, top + 1.5, 0, iron, n);
    if (low) {
      P.light(10, 9.6, 10, 0, ly, 0, 0xffcf7a);
      P.orb(7.6, 6.4, 7.6, 0, ly + 4.8, 0, verdigris, { dome: true, segments: 8, rows: 2 });
      return { tall: true, light: [0, ly * .001, 0] };
    }
    P.cyl(12.4, 12.4, 1, 0, top + 3.5, 0, brass, n);
    P.ring(11.8, .45, 0, top + 7.6, 0, iron, { rx: Math.PI / 2, segments: 10 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.box(.7, 4, .7, Math.sin(a) * 11.8, top + 5.6, Math.cos(a) * 11.8, iron); }
    glassCyl(kit, 6.4, 9.6, 0, ly, 0, 0xffcf7a, 8, 4);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P.box(.9, 9.6, .9, Math.sin(a) * 6.5, ly, Math.cos(a) * 6.5, brass); }
    P.cyl(8, 8, 1.2, 0, ly + 5.4, 0, brass, n);
    P.orb(7.6, 6.4, 7.6, 0, ly + 6, 0, verdigris, { dome: true, segments: 12, rows: 3 });
    P.cyl(.4, .8, 6, 0, ly + 14.6, 0, brass, 5);
    P.orb(1.2, 1.2, 1.2, 0, ly + 18, 0, brass, { segments: 5, rows: 3 });
    for (const [a, y] of [[0, 36], [2, 60]]) {
      const r = rAt(y) + .2;
      P.cyl(2, 2, .6, Math.sin(a) * r, y, Math.cos(a) * r, brass, 8, { rx: Math.PI / 2, yaw: a });
      glassDisc(kit, 1.5, Math.sin(a) * (r + .35), y, Math.cos(a) * (r + .35), a, glass, 8, 1);
    }
    P.box(7, 12, .6, 0, 10, 11.9, iron);
    P.box(8.2, 13, .4, 0, 10.5, 11.75, brass);
    P.beam([12.4, 4, 3], [9.4, top - 2, 3], 1.4, copper);
    return { tall: true, light: [0, ly * .001, 0] };
  },
};

export const steampunkInfra = styleBuilders(models);

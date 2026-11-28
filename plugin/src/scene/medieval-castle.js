/**
 * 中世纪城堡（medieval-kit.js 登记进 fillers.js 的中世纪一段）：城墙段 castle-wall、圆塔 castle-tower、
 * 城门楼 castle-gate、主楼 castle-keep。毫米，y = 0 是地面，+Z 朝前。
 *
 * 城墙和城门：+Z 是城外一侧（墙脚斜坡、箭孔、外侧垛口、吊闸），−Z 是城内一侧（走道内沿的矮护墙、门扇向内开）。
 * 给街区模板的拼法（真实毫米，和住宅、小人同比例；括号里是设计毫米 × CASTLE_K = 3.6）：
 *   castle-wall   直段沿 x 从 −108 到 108（±30），厚 43.2（z −21.6..21.6），走道面 y = 152.6，垛口顶 180。
 *                 首尾相接：下一段的中心加 216。截面处处一样，垛口间距 27（216 的八分之一），接缝处垛口节奏
 *                 和轮廓线都连续（两端截面不描边）。
 *   castle-tower  圆心在原点，最大半径 57.6（墙身 49）。转角：两段墙都伸到塔心（端头落在塔里），塔盖住接角；
 *                 墙端可以停在离塔心 0–44 之间任何地方，用来补零头（比如一边 = 4 段 + 城门 180 + 2 × 18）。
 *                 门（30 × 62）在 +Z：放进城墙时把 +Z 转向城里（yaw = atan2(−x, −z)）。
 *   castle-gate   门楼两塔的外侧面在 x = ±90，城墙中线对 z = 0：两侧第一段墙的中心放在 x = ±198。门洞宽 54、
 *                 拱顶 151，人从 ±z 穿过；两塔外侧面在走道高度各有一扇小门（26 × 52）对着城墙走道。
 */
import { MAT } from "./geo.js";
import {
  DARK, GILT, GLASS, IRON, SNOW, archWall, banner, flag, fromP, gable, hip, lancet, merlonRing, merlonsX, mix, pointed, tones,
} from "./medieval-parts.js";

/**
 * The castle pieces are drawn at the table's proportions (design millimetres: a length of wall 60 long)
 * and grown CASTLE_K times to the houses' scale: the wall stands over a two-storey house (175 mm), the
 * gate's passage is a cart's height. The keep has its own KEEP_K. Doors that a person uses are given in
 * real millimetres ÷ K, so they stay a door's size (30 × 62 on a tower, 26 × 52 onto the wall walk).
 * WALL, GATE, TOWER: the real sizes, for the templates.
 */
export const CASTLE_K = 3.6, KEEP_K = 2.6;
const LEN = 60, WALK = 42.4, TR = 13.6;
export const WALL = Object.freeze({ len: LEN * CASTLE_K, thick: 12 * CASTLE_K, h: 50 * CASTLE_K, walk: WALK * CASTLE_K });
export const GATE = Object.freeze({ w: 50 * CASTLE_K, d: 30 * CASTLE_K, side: 25 * CASTLE_K, passage: 15 * CASTLE_K, apex: 42 * CASTLE_K });
export const TOWER = Object.freeze({ r: 16 * CASTLE_K, wallR: TR * CASTLE_K });
/** a real length (mm) in the castle pieces' design millimetres */
const real = (mm, K = CASTLE_K) => mm / K;

const HALF_SEG = Math.PI / 16;

// ---------------------------------------------------------------- castle-wall

/** the wall's section [z, y]: the battered foot on the outside (+z), the walk on top */
const WALL_SECTION = [[-5.6, 0], [6, 0], [4.4, 8], [4.4, 41], [-5.6, 41]];

/** A straight run of curtain wall (60 design mm, WALL.len real): it joins end to end with the next one. */
export function castleWall(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow), h = LEN / 2, stone = t.stone;
  // (the ends are open in the outlined body and closed by faces without an outline: no seam where two meet)
  M.prismX(WALL_SECTION, LEN, 0, 0, 0, stone, { mat: MAT.stone, hull: true, noCaps: true });
  for (const s of [-1, 1]) M.face(WALL_SECTION.map(([z, y]) => [-s * z, y]), s * h, 0, 0, s * Math.PI / 2, t.stoneDk, { mat: MAT.stone });
  M.box(LEN, 1.4, 11.6, 0, 41.7, -0.2, c.snow ? SNOW : t.stoneLt, { mat: MAT.stone, skip: ["ny"] });
  M.box(LEN, 1, 0.9, 0, 38.5, 4.85, t.stoneLt, { mat: MAT.stone, skip: ["px", "nx"] });
  // the parapet on the field side, its merlons (each with a slit), a low lip on the town side
  M.box(LEN, 3.8, 2.4, 0, 44.3, 3.3, stone, { mat: MAT.stone, skip: ["ny"] });
  merlonsX(M, -h, h, 8, 4.4, 3.8, 2.4, 46.2, 3.3, stone, { skip: ["ny"] });
  for (let i = 0; i < 8; i++) M.flat(0.7, 2.4, -h + 7.5 * (i + 0.5), 48.4, 4.56, 0, DARK, { mat: MAT.plain });
  M.box(LEN, 1.8, 1.2, 0, 43.3, -5.3, stone, { mat: MAT.stone, skip: ["ny"] });
  // arrow slits low in the field face; putlog holes left by the builders' scaffold on the town side
  for (const x of [-22.5, -7.5, 7.5, 22.5]) M.flat(0.8, 7, x, 24, 4.46, 0, DARK, { mat: MAT.plain });
  for (const x of [-7.5, 22.5]) M.flat(1.1, 1.1, x, 14, -5.66, Math.PI, DARK, { mat: MAT.plain });
  // a brazier on the walk of each length: a row of fires along the walls at night
  M.cyl(0.3, 0.3, 3, 0, 43.9, -2.6, IRON, 4, { open: true });
  M.cyl(1.4, 0.7, 1.2, 0, 45.9, -2.6, IRON, 6, { open: true });
  M.glow(1.5, 1.5, 1.5, 0, 46.9, -2.6, 0xf2a650, 2);
}

export function lowCastleWall(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow);
  M.prismX([[-6, 0], [5.6, 0], [5.6, WALK], [-6, WALK]], LEN, 0, 0, 0, t.stone, { mat: MAT.stone, noCaps: true });
  merlonsX(M, -LEN / 2, LEN / 2, 4, 7.5, 7.6, 3, WALK, 3.4, t.stone, { skip: ["ny"] });
}

// ---------------------------------------------------------------- castle-tower

/** a flat element on the tower's round face at angle a (0 = +Z), height y, `out` in front of its face */
const onRound = (R, a, out = 0.06) => {
  const r = R * Math.cos(HALF_SEG) + out;
  return [Math.sin(a) * r, Math.cos(a) * r];
};

/** the tower door: 30 × 62 real, a pointed head */
const TD = { hw: real(15), spring: real(40), rise: real(22) };

/** A round flanking tower, Ø32 design (TOWER.r real): a slate cone (even variants) or a crenellated top with a flag. */
export function castleTower(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow), v = c.variant ?? 0, cone = v % 2 === 0, R = TR, stone = t.stone;
  const round = { open: true, mat: MAT.stone, t0: HALF_SEG };
  M.cyl(R, 15, 12, 0, 6, 0, stone, 16, { ...round, hull: true });
  M.cyl(R, R, 48, 0, 36, 0, stone, 16, { ...round, hull: true });
  M.cyl(R + 0.5, R + 0.5, 1.2, 0, 34, 0, t.stoneLt, 16, round);
  M.cyl(15, R, 3.5, 0, 61.75, 0, t.stoneDk, 16, round);
  // corbels under the overhanging parapet, the parapet (its top is the fighting platform)
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * 2 * i / 12, r = R + 0.7;
    M.box(1.6, 3, 1.6, Math.sin(a) * r, 61.5, Math.cos(a) * r, t.stoneDk, { yaw: a, mat: MAT.stone, skip: ["py", "ny"] });
  }
  M.cyl(15, 15, 5.5, 0, 66.25, 0, stone, 16, { mat: MAT.stone, t0: HALF_SEG, hull: true });
  if (cone) {
    // the slate cone overhangs the parapet; a lucarne on its front, a gilt finial and a vane
    M.cone(16, 31, 0, 69, 0, t.slate, 16, { open: true, hull: true, mat: MAT.roof, t0: HALF_SEG });
    M.box(3.6, 5, 4, 0, 78.5, 10.6, t.stoneLt, { mat: MAT.stone, skip: ["ny"] });
    M.prism([[-2.6, 0], [2.6, 0], [0, 3.2]], 5, 0, 81, 10.8, t.slate, { mat: MAT.roof });
    M.pane(2, 3, 0, 78.5, 12.65, 0, GLASS, 1);
    M.cyl(0.35, 0.35, 6, 0, 102.5, 0, IRON, 4, { open: true });
    M.cyl(0.9, 0.9, 1.2, 0, 101, 0, GILT, 6);
    M.prism([[0, 0], [3.4, 0.6], [0, 1.6]], 0.3, 0, 104, 0, GILT);
  } else {
    merlonRing(M, 0, 0, 14.1, 10, 4.4, 4.5, 2.4, 69, stone, Math.PI / 10);
    if (c.snow) M.cyl(14.6, 14.6, 0.3, 0, 69.15, 0, SNOW, 16, { t0: HALF_SEG });
    M.box(1.6, 2, 1.6, 0, 70, 0, t.stoneDk, { skip: ["ny"] });
    flag(M, 0, 71, 0, 26, 9, t.cloth, 0.4);
  }
  // arrow slits round the shaft, three lit windows high up, the door in its stone frame at the front
  for (const [k, y] of [[2, 26], [-2, 26], [4, 32], [-4, 32], [6, 22], [-6, 22], [8, 28], [1, 30], [-1, 30], [5, 44], [-5, 44], [7, 48], [-7, 48]]) {
    const a = k * Math.PI / 8, [x, z] = onRound(R, a);
    M.flat(0.8, 4.2, x, y, z, a, DARK, { mat: MAT.plain });
  }
  for (const k of [3, -3, 8]) {
    const a = k * Math.PI / 8, [x, z] = onRound(R, a, 0.02);
    lancet(M, x, 47, z, a, 2.6, 7.5, { glass: GLASS, lit: 1, frame: t.stoneLt });
  }
  const top = TD.spring + TD.rise;
  M.box(TD.hw * 2 + 3, top + 2.4, 4, 0, (top + 2.4) / 2, 13.3, t.stoneLt, { mat: MAT.stone, skip: ["ny"], hull: true });
  M.face(pointed(TD.hw + 0.9, TD.spring + 0.3, TD.rise + 0.9, 3), 0, 0, 15.33, 0, t.stoneDk, { mat: MAT.stone });
  M.face(pointed(TD.hw, TD.spring, TD.rise, 3), 0, 0, 15.38, 0, t.door, { mat: MAT.wood });
  for (const y of [top * 0.25, top * 0.62]) M.flat(TD.hw * 1.7, 0.6, 0, y, 15.42, 0, IRON, { mat: MAT.plain });
  M.flat(0.4, top - 1, 0, (top - 1) / 2, 15.42, 0, mix(t.door, 0x000000, 0.35));
  banner(M, 0, 56, R * Math.cos(HALF_SEG) + 0.2, 0, 6.4, 14, t.cloth);
}

export function lowCastleTower(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow), cone = (c.variant ?? 0) % 2 === 0;
  M.cyl(TR, 15, 63.5, 0, 31.75, 0, t.stone, 8, { open: true, mat: MAT.stone, t0: Math.PI / 8 });
  M.cyl(15, 15, 5.5, 0, 66.25, 0, t.stone, 8, { mat: MAT.stone, t0: Math.PI / 8 });
  if (cone) M.cone(16, 31, 0, 69, 0, t.slate, 8, { open: true, mat: MAT.roof, t0: Math.PI / 8 });
  else merlonRing(M, 0, 0, 14, 5, 5.6, 4.5, 2.6, 69, t.stone);
  M.face(pointed(TD.hw, TD.spring, TD.rise, 1), 0, 0, 14.0, 0, t.door);
  M.pane(2.6, 7, 0, 51, 13.9, 0, GLASS, 1);
  M.pane(2.6, 7, 0, 51, -13.9, Math.PI, GLASS, 1);
}

// ---------------------------------------------------------------- castle-gate

/** shield outline: flat top, curved to a point */
const SHIELD = [[-3, 6], [-3, 2.4], [-2.2, 0.8], [0, 0], [2.2, 0.8], [3, 2.4], [3, 6]];

/**
 * A gatehouse: two square towers on either side of a pointed passage, a portcullis half raised in it,
 * the gate leaves swung open inward, a machicolated gallery and the lord's arms over the arch.
 */
export function castleGate(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow), v = c.variant ?? 0, roofs = v % 2 === 1, stone = t.stone;
  const wd = real(13), wt = real(52);
  for (const s of [-1, 1]) {
    const x = s * 17;
    M.box(16, 7, 30, x, 3.5, 0, t.stoneDk, { mat: MAT.stone, skip: ["ny"], hull: true });
    M.box(15, 66, 28, x, 33, 0, stone, { mat: MAT.stone, hull: true, lines: true });
    M.box(15.6, 1, 28.6, x, 30, 0, t.stoneLt, { mat: MAT.stone, skip: ["ny", "py"] });
    M.box(16, 4, 29.6, x, 68, 0, stone, { mat: MAT.stone, skip: ["ny"], hull: true });
    if (roofs) {
      hip(M, { x, z: 0, y0: 70, y1: 82, w: 29.6, d: 16, rl: 5, th: 1.2, col: t.slate, yaw: Math.PI / 2 });
      M.cyl(0.3, 0.3, 4, x, 83.5, 0, IRON, 4, { open: true });
      M.cyl(0.8, 0.8, 1, x, 82.6, 0, GILT, 6);
    } else {
      // merlons round the tower top: three to the field and the town, three on the outer side, two inside
      for (const sz of [-1, 1]) merlonsX(M, x - 8, x + 8, 3, 3.6, 4.4, 2, 70, sz * 13.8, stone, { skip: ["ny"] });
      for (const [xx, n] of [[x + s * 7, 3], [x - s * 7, 2]]) {
        for (let i = 0; i < n; i++) M.box(2, 4.4, 3.6, xx, 72.2, -9 + 18 * (i + 0.5) / n, stone, { mat: MAT.stone, skip: ["ny"] });
      }
      if (s > 0 || v % 4 === 0) flag(M, x, 70, 0, 14, 7, s > 0 ? t.cloth : t.cloth2, 0.3);
      if (c.snow) M.box(15.6, 0.3, 29, x, 70.15, 0, SNOW, { skip: ["ny"] });
    }
    // arrow slits to the field and the sides; a lit window to the town; a door onto the wall walk
    for (const y of [20, 44]) M.flat(0.8, 5, x, y, 14.06, 0, DARK, { mat: MAT.plain });
    for (const z of [-6, 6]) M.flat(0.8, 5, s * 24.56, 34, z, s * Math.PI / 2, DARK, { mat: MAT.plain });
    lancet(M, x, 42, -14.02, Math.PI, 2.6, 7, { glass: GLASS, lit: 1, frame: t.stoneLt });
    M.face([[-wd, 0], [wd, 0], [wd, wt - wd], [0, wt], [-wd, wt - wd]], s * 24.53, WALK, 0, s * Math.PI / 2, t.door, { mat: MAT.wood });
    banner(M, x, 60, 14, 0, 7, 16, t.cloth);
  }
  // the passage: a pointed arch through the gate block, its vault, the road through it
  archWall(M, { w: 19, h: 56, z0: -11, z1: 11, arches: [{ x: 0, hw: 7.5, spring: 30, rise: 12 }], col: stone, hull: true, n: 4 });
  M.box(15, 0.3, 22, 0, 0.15, 0, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  M.box(19.4, 3, 23, 0, 57.5, 0, stone, { mat: MAT.stone, skip: ["ny"] });
  for (const z of [-10.6, 10.6]) merlonsX(M, -9.5, 9.5, 3, 3.8, 4.2, 1.8, 59, z, stone, { skip: ["ny"] });
  if (c.snow) M.box(19, 0.3, 22.6, 0, 59.15, 0, SNOW, { skip: ["ny"] });
  // the machicolated gallery on the field side and the arms under it
  M.box(19, 5, 3, 0, 52, 12.5, stone, { mat: MAT.stone, skip: ["px", "nx"] });
  for (const x of [-7.5, -2.5, 2.5, 7.5]) M.box(1.4, 3, 3, x, 48, 12.5, t.stoneDk, { mat: MAT.stone, skip: ["py", "pz"] });
  M.face(SHIELD, 0, 42.6, 11.08, 0, t.cloth);
  M.flat(5.4, 1.1, 0, 46.6, 11.13, 0, GILT, { mat: MAT.plain });
  // the portcullis half raised near the field side, its spikes; the leaves swung back against the passage
  for (const x of [-6, -3, 0, 3, 6]) {
    M.box(0.9, 26, 0.9, x, 28, 8.4, IRON, { skip: ["py"] });
    M.cone(0.6, 2, x, 13, 8.4, IRON, 4, { open: true, rx: Math.PI });
  }
  for (const y of [18, 25, 32]) M.box(15, 0.8, 0.8, 0, y, 8.4, IRON, { skip: ["px", "nx"] });
  for (const s of [-1, 1]) {
    M.box(0.8, 30, 7.2, s * 7, 15, -6.8, t.door, { mat: MAT.wood });
    for (const y of [7, 23]) M.flat(6.6, 0.8, s * 6.55, y, -6.8, -s * Math.PI / 2, IRON, { mat: MAT.plain });
  }
  lancet(M, 0, 44, -11.05, Math.PI, 2.6, 7, { glass: GLASS, lit: 1, frame: t.stoneLt });
}

export function lowCastleGate(P, c) {
  const M = fromP(P, CASTLE_K), t = tones(c.pal, c.snow), roofs = (c.variant ?? 0) % 2 === 1;
  for (const s of [-1, 1]) {
    M.box(16, 70, 30, s * 17, 35, 0, t.stone, { mat: MAT.stone, skip: ["ny"] });
    if (roofs) M.cone(11.3, 12, s * 17, 70, 0, t.slate, 4, { open: true, yaw: Math.PI / 4, mat: MAT.roof });
    else for (const z of [-12, 12]) merlonsX(M, s * 17 - 8, s * 17 + 8, 2, 4.4, 4.4, 2.4, 70, z, t.stone, { skip: ["ny"] });
    M.flat(6, 14, s * 17, 52, 15.012, 0, t.cloth, { mat: MAT.plain });
  }
  M.box(19, 59, 22, 0, 29.5, 0, t.stone, { mat: MAT.stone, skip: ["ny", "px", "nx"] });
  M.face(pointed(7.5, 30, 12, 2), 0, 0, 11.05, 0, DARK);
  M.face(pointed(7.5, 30, 12, 2), 0, 0, -11.05, Math.PI, DARK);
  M.pane(2.6, 6, 0, 47, -11.1, Math.PI, GLASS, 1);
}

// ---------------------------------------------------------------- castle-keep

const KX = -4, KZ = -6, KH = 21.5;

/**
 * The keep: a square stone donjon with flat buttresses, a corbelled parapet and merlons, a slate pyramid
 * roof within them, a round turret up each corner under its cone (flags on the front two), banners;
 * in front the great hall, its porch and pointed door (the way in), its tall lit windows; a stair turret.
 */
export function castleKeep(P, c) {
  const M = fromP(P, KEEP_K), t = tones(c.pal, c.snow), stone = t.stone, v = c.variant ?? 0;
  // (the hall door: 34 × 72 real)
  const dhw = real(17, KEEP_K), dsp = real(48, KEEP_K), dri = real(24, KEEP_K);
  // the donjon
  M.box(2 * KH + 2, 8, 2 * KH + 2, KX, 4, KZ, t.stoneDk, { mat: MAT.stone, skip: ["ny"], hull: true });
  M.box(2 * KH, 100, 2 * KH, KX, 50, KZ, stone, { mat: MAT.stone, hull: true, lines: true });
  for (const y of [36, 70]) M.box(2 * KH + 0.8, 1.2, 2 * KH + 0.8, KX, y, KZ, t.stoneLt, { mat: MAT.stone, skip: ["ny", "py"] });
  for (const d of [-9, 9]) {
    M.box(4, 92, 1.4, KX + d, 46, KZ + KH + 0.7, stone, { mat: MAT.stone, skip: ["ny", "nz"] });
    for (const s of [-1, 1]) M.box(1.4, 92, 4, KX + s * (KH + 0.7), 46, KZ + d, stone, { mat: MAT.stone, skip: ["ny", s > 0 ? "nx" : "px"] });
  }
  M.box(2 * KH + 1.6, 4, 2 * KH + 1.6, KX, 98, KZ, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  M.box(2 * KH + 3, 4.5, 2 * KH + 3, KX, 102.25, KZ, stone, { mat: MAT.stone, skip: ["ny"], hull: true });
  for (let i = 0; i < 6; i++) M.flat(1.6, 2.6, KX - 16 + 6.4 * i, 97.6, KZ + KH + 0.86, 0, DARK, { mat: MAT.plain });
  for (const s of [-1, 1]) {
    merlonsX(M, KX - 16, KX + 16, 5, 4, 4.2, 2, 104.5, KZ + s * (KH + 0.3), stone, { skip: ["ny"] });
    for (let i = 0; i < 5; i++) M.box(2, 4.2, 4, KX + s * (KH + 0.3), 106.6, KZ - 16 + 6.4 * (i + 0.5), stone, { mat: MAT.stone, skip: ["ny"] });
  }
  M.cone(26.5, 20, KX, 104.5, KZ, t.slate, 4, { open: true, yaw: Math.PI / 4, hull: true, mat: MAT.roof });
  // the corner turrets
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = KX + sx * KH, z = KZ + sz * KH;
    M.cyl(6.4, 6.9, 112, x, 56, z, stone, 10, { open: true, hull: true, mat: MAT.stone, t0: Math.PI / 10 });
    M.cyl(7, 7, 4, x, 114, z, stone, 10, { mat: MAT.stone, t0: Math.PI / 10, hull: true });
    M.cone(7.4, 24, x, 116, z, t.slate, 10, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 10 });
    M.cyl(0.8, 0.8, 1, x, 140.3, z, GILT, 6);
    if (sz > 0) flag(M, x, 140, z, 9, 8, sx > 0 ? t.cloth : t.cloth2, 0.5 * sx);
    for (const y of [64, 92]) M.flat(0.8, 4, x + sx * 4.6, y, z + sz * 4.6, Math.atan2(sx, sz), DARK, { mat: MAT.plain });
  }
  // windows: lit pairs up the front, slits low down and windows on the sides
  for (const y of [44, 60, 78]) for (const d of [-4.2, 4.2]) lancet(M, KX + d, y, KZ + KH + 0.02, 0, 2.6, 7.5, { glass: GLASS, lit: 1, frame: t.stoneLt });
  for (const s of [-1, 1]) for (const [d, y] of [[-14, 50], [0, 66], [14, 82]]) {
    const x = KX + s * (KH + 0.05);
    M.face([[-1.6, 0], [1.6, 0], [1.6, 6], [-1.6, 6]], x, y - 0.6, KZ + d, s * Math.PI / 2, t.stoneLt, { mat: MAT.stone });
    M.pane(2, 4.8, x + s * 0.2, y + 2.4, KZ + d, s * Math.PI / 2, GLASS, 1);
  }
  for (const d of [-14, 14]) M.flat(0.8, 5, KX + d, 22, KZ + KH + 0.05, 0, DARK, { mat: MAT.plain });
  for (const d of [-9, 9]) banner(M, KX + d, 94, KZ + KH + 1.4, 0, 6.4, 22, (d < 0) === (v % 2 === 0) ? t.cloth : t.cloth2);

  // the great hall in front of it: its buttresses, roof, porch, door and windows
  const hx = -5, hz = 24, hw = 20, hd = 9;
  M.box(2 * hw, 34, 2 * hd, hx, 17, hz, stone, { mat: MAT.stone, hull: true, lines: true });
  gable(M, { x: hx, z: hz, y0: 34, len: 2 * hw, span: 2 * hd, rise: 14, ovr: 0.6, side: 1.5, col: t.slate, wall: stone });
  for (const x of [-19.6, -13.75, 13.75, 19.6]) M.prism([[0, 0], [2, 0], [2, 22], [0, 30]], 2.6, hx + x, 0, hz + hd, stone, { yaw: -Math.PI / 2, mat: MAT.stone });
  for (const x of [-17, -10.5, 10.5, 17]) lancet(M, hx + x, 12, hz + hd + 0.02, 0, 3.2, 16, { glass: GLASS, lit: 2, frame: t.stoneLt, mullion: t.stoneLt });
  M.box(16, 35, 2, hx, 17.5, hz + hd + 0.8, t.stoneLt, { mat: MAT.stone, skip: ["ny"], hull: true });
  M.prism([[-8.6, 0], [8.6, 0], [0, 8]], 2.4, hx, 35, hz + hd + 0.8, t.slate, { mat: MAT.roof });
  M.face(pointed(dhw + 0.8, dsp + 0.3, dri + 0.8, 3), hx, 0, hz + hd + 1.83, 0, t.stoneDk, { mat: MAT.stone });
  M.face(pointed(dhw, dsp, dri, 3), hx, 0, hz + hd + 1.87, 0, t.door, { mat: MAT.wood });
  for (const y of [0.25, 0.6]) M.flat(dhw * 1.7, 0.6, hx, (dsp + dri) * y, hz + hd + 1.91, 0, IRON, { mat: MAT.plain });
  M.face([[-2.4, 3.6], [-2.4, 1.4], [0, 0], [2.4, 1.4], [2.4, 3.6]], hx, dsp + dri + 2.4, hz + hd + 1.85, 0, t.cloth);
  M.box(4, 16, 4, hx + 13, 44, hz - 3, stone, { mat: MAT.stone });
  M.box(5, 1.2, 5, hx + 13, 52.6, hz - 3, t.stoneDk, { mat: MAT.stone });
  P.smoke?.((hx + 13) * KEEP_K, 54 * KEEP_K, (hz - 3) * KEEP_K);
  // the stair turret at the hall's east end
  M.cyl(6, 6.4, 64, 20, 32, 25, stone, 10, { open: true, hull: true, mat: MAT.stone, t0: Math.PI / 10 });
  M.cone(7, 18, 20, 64, 25, t.slate, 10, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 10 });
  for (const [a, y] of [[0.4, 26], [0.9, 40], [0.2, 54]]) M.pane(1.4, 3.6, 20 + Math.sin(a) * 6.05, y, 25 + Math.cos(a) * 6.05, a, GLASS, 1);
}

export function lowCastleKeep(P, c) {
  const M = fromP(P, KEEP_K), t = tones(c.pal, c.snow);
  M.box(2 * KH, 104.5, 2 * KH, KX, 52.25, KZ, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.cone(26.5, 20, KX, 104.5, KZ, t.slate, 4, { open: true, yaw: Math.PI / 4, mat: MAT.roof });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = KX + sx * KH, z = KZ + sz * KH;
    M.cyl(7, 7, 116, x, 58, z, t.stone, 6, { open: true, mat: MAT.stone });
    M.cone(7.4, 24, x, 116, z, t.slate, 6, { open: true, mat: MAT.roof });
  }
  M.box(40, 34, 18, -5, 17, 24, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.prismX([[-9.6, 0], [9.6, 0], [0, 15]], 41, -5, 34, 24, t.slate, { mat: MAT.roof });
  M.face(pointed(real(17, KEEP_K), real(48, KEEP_K), real(24, KEEP_K), 1), -5, 0, 33.05, 0, t.door);
  for (const x of [-17.5, -9.5, 7.5, 15]) M.pane(3, 16, -5 + x, 20, 33.06, 0, GLASS, 2);
  for (const d of [-4.2, 4.2]) M.pane(2.6, 7, KX + d, 64, KZ + KH + 0.05, 0, GLASS, 1);
  M.cyl(6.4, 6.4, 64, 20, 32, 25, t.stone, 6, { open: true, mat: MAT.stone });
  M.cone(7, 18, 20, 64, 25, t.slate, 6, { open: true, mat: MAT.roof });
}

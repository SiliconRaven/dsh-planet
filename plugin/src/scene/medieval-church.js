/**
 * 中世纪的教堂（medieval-kit.js 登记进 fillers.js 的中世纪一段）：哥特式大教堂 cathedral 和小礼拜堂 chapel。
 * 设计毫米（大教堂 × 2.4、礼拜堂 × 2 才是真实大小，和住宅同比例），y = 0 是地面，+Z 朝前：西立面（正门、
 * 玫瑰窗、双塔）朝街，中殿往 −Z 伸到半圆后殿。
 *
 * 大教堂的平面（设计毫米）：中殿 x ±13，侧廊到 ±25，西面双塔 x 14..43、z 50..72，耳堂 x ±43.5、z −18..8
 * （十字交叉在 z = −5，屋脊上有交叉处尖塔），唱诗堂到 z = −46，后殿半径 13，回廊半径 25（最后到 z = −71）。
 * 真实：216 × 360，塔尖 552，中殿屋脊 260，正门 41 × 108。
 * 窗：尖拱窗 lit 2（夜里总是暖光），玫瑰窗是彩色玻璃 lit 4（夜里按各自颜色透光）。
 */
import { MAT } from "./geo.js";
import {
  BELL, DARK, GILT, GLASS_WARM, IRON, archBand, archWall, fromP, gable, lancet, mix, pinnacle, pointed, ringFace, rose,
  tones,
} from "./medieval-parts.js";

/**
 * Both are drawn at the table's proportions (design mm) and grown to the houses' scale: the cathedral
 * 2.4 times (its spires near twice a four-storey house), the chapel twice (a door 28 × 64 real).
 */
export const CATHEDRAL_K = 2.4, CHAPEL_K = 2;

const STAINED_WARM = [0x3f63b0, 0xc8464c, 0xe9b04a, 0xd77a3c, 0x7c4f9e];
const LANCET = 0x56698f;

/** a stone cross standing on (x, y, z) facing yaw, h tall */
function cross(M, x, y, z, h, col, yaw = 0) {
  M.box(0.9, h, 0.9, x, y + h / 2, z, col, { yaw, skip: ["ny"] });
  M.box(h * 0.56, 0.9, 0.9, x, y + h * 0.68, z, col, { yaw, skip: ["px", "nx"] });
}

/** a flying buttress in the plane z, from the pier top (x0, y0) up to the nave wall at (x1, y1) */
function flyer(M, x0, y0, x1, y1, z, col) {
  const n = 2, top = [], bottom = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, x = x0 + (x1 - x0) * k;
    top.push([x, y0 + (y1 - y0) * k]);
    bottom.push([x, y0 - 7 + (y1 - 4 - (y0 - 7)) * Math.sin(k * Math.PI / 2)]);
  }
  M.strip(top, bottom, z - 1.2, z + 1.2, col, { mat: MAT.stone });
}

/** a buttress pier against a wall facing ±x (s), a sloped top, at z; `h` tall, `out` deep */
function pier(M, x, z, s, h, out, col, thick = 3) {
  M.prism([[0, 0], [out, 0], [out, h - out * 1.2], [out * 0.45, h], [0, h + out * 0.2]], thick, x, 0, z, col, { yaw: s > 0 ? 0 : Math.PI, mat: MAT.stone });
}

// ---------------------------------------------------------------- cathedral

const TX = 28.5, TZ = 61, TOP = 132;

function westTower(M, t, s) {
  const x = s * TX, stone = t.stone;
  M.box(30, 8, 23, x, 4, TZ, t.stoneDk, { mat: MAT.stone, skip: ["ny"], hull: true });
  M.box(29, TOP, 22, x, TOP / 2, TZ, stone, { mat: MAT.stone, hull: true, lines: true });
  for (const y of [46, 92]) M.box(29.8, 1.2, 22.8, x, y, TZ, t.stoneLt, { mat: MAT.stone, skip: ["ny", "py"] });
  // stepped buttresses at the outer corners and beside the portal, a pinnacle on each
  for (const [bx, bz, w, d] of [[s * 43, 72, 4, 4], [s * 43, 50, 4, 4], [s * 16, 73, 4, 3]]) {
    M.box(w, 96, d, bx, 48, bz, stone, { mat: MAT.stone, skip: ["ny"] });
    M.box(w - 1, 30, d - 1, bx - s * 0.5, 111, bz - (bz > 60 ? 0.5 : -0.5), stone, { mat: MAT.stone, skip: ["ny"] });
    M.cone(1.9, 12, bx - s * 0.5, 126, bz - (bz > 60 ? 0.5 : -0.5), t.stoneLt, 4, { open: true, yaw: Math.PI / 4 });
  }
  // the belfry's tall openings, a great window lower down
  for (const dx of [-6, 6]) M.face(pointed(2.6, 15, 5, 2), x + dx, 101, 72.03, 0, DARK);
  M.face(pointed(2.8, 15, 5, 2), s * 43.03, 101, TZ, s * Math.PI / 2, DARK);
  M.face(pointed(2.8, 15, 5, 2), x, 101, 49.97, Math.PI, DARK);
  lancet(M, x, 52, 72.02, 0, 5.6, 24, { glass: LANCET, lit: 2, frame: t.stoneLt, mullion: t.stoneLt });
  lancet(M, s * 43.02, 56, TZ, s * Math.PI / 2, 4, 16, { glass: LANCET, lit: 2, frame: t.stoneLt });
  // the parapet, four pinnacles, the octagonal spire with its lucarnes, ball and cross
  M.box(30, 3, 23, x, TOP + 1.5, TZ, t.stoneLt, { mat: MAT.stone, skip: ["ny"] });
  for (const [px, pz] of [[-12.6, -9.2], [12.6, -9.2], [-12.6, 9.2], [12.6, 9.2]]) pinnacle(M, x + px, TOP + 3, TZ + pz, 2.6, 15, t.stoneLt, t.slate);
  M.cyl(11, 11, 2, x, TOP + 4, TZ, t.stoneLt, 8, { open: true, mat: MAT.stone, t0: Math.PI / 8 });
  M.cone(10.4, 85, x, TOP + 3, TZ, t.slate, 8, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 8 });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, r = 8.1, lx = x + Math.sin(a) * r, lz = TZ + Math.cos(a) * r;
    M.box(3.6, 6, 3.2, lx, TOP + 18, lz, t.stoneLt, { yaw: a, mat: MAT.stone, skip: ["ny"] });
    M.prism([[-2.4, 0], [2.4, 0], [0, 3.6]], 3.6, lx, TOP + 21, lz, t.slate, { yaw: a, mat: MAT.roof });
    M.face(pointed(1, 2.6, 1.4, 1), lx + Math.sin(a) * 1.62, TOP + 16, lz + Math.cos(a) * 1.62, a, DARK);
  }
  M.cyl(1.2, 1.2, 1.6, x, 220.6, TZ, GILT, 6);
  cross(M, x, 221.4, TZ, 8.6, GILT);
}

/**
 * The cathedral: the west front with two towers and spires, a deep portal under a gable, the rose
 * window, the nave over its aisles, flying buttresses, the transept with its own roses, the crossing's
 * flèche, the choir ending in a round apse with an ambulatory round it.
 */
export function cathedral(P, c) {
  const M = fromP(P, CATHEDRAL_K), t = tones(c.pal, c.snow), stone = t.stone, lt = t.stoneLt;
  for (const s of [-1, 1]) westTower(M, t, s);

  // the west front between the towers: the wall, its gable, the gallery, the rose
  M.box(28, 104, 6, 0, 52, 69, stone, { mat: MAT.stone, hull: true, lines: true });
  M.prism([[-14, 0], [14, 0], [0, 24]], 6, 0, 104, 69, stone, { mat: MAT.stone, hull: true });
  cross(M, 0, 128, 69, 9, lt);
  M.box(28.6, 1.4, 1.4, 0, 101.8, 72.4, lt, { mat: MAT.stone, skip: ["px", "nx"] });
  for (let i = 0; i < 7; i++) M.face(pointed(1.3, 4, 2, 1), -11.1 + 3.7 * i, 95, 72.04, 0, DARK);
  rose(M, 0, 82, 72, 0, 11, { stone: lt, tracery: lt, petals: 12, seg: 16, colours: STAINED_WARM });
  // the portal: a deep pointed arch with its archivolts, the door and the tympanum, a gable and pinnacles
  archWall(M, { w: 26, h: 52, z0: 72, z1: 74.6, arches: [{ x: 0, hw: 8.5, spring: 30, rise: 15 }], col: lt, hull: true, n: 4 });
  archBand(M, 0, 0, 74.64, 0, 8.5, 10, 30, 15, 16.6, stone, 4);
  archBand(M, 0, 0, 74.66, 0, 11.4, 12.4, 30, 18, 19.2, lt, 4);
  M.face(pointed(8.5, 30, 15, 4), 0, 0, 72.04, 0, t.door, { mat: MAT.wood });
  M.box(17, 1.4, 0.8, 0, 33.7, 72.4, lt, { mat: MAT.stone });
  M.face(pointed(7.6, 0.1, 11, 3), 0, 34.4, 72.1, 0, lt, { mat: MAT.stone });
  M.face([[-1.6, 0], [1.6, 0], [1.6, 5], [0, 7], [-1.6, 5]], 0, 35.4, 72.16, 0, GILT);
  M.flat(0.8, 33, 0, 16.5, 72.12, 0, IRON, { mat: MAT.plain });
  M.prism([[-12.4, 0], [12.4, 0], [0, 19]], 1.6, 0, 50, 74.0, lt, { mat: MAT.stone });
  M.face([[-2.4, 0], [2.4, 0], [2.4, 2.4], [0, 4.4], [-2.4, 2.4]], 0, 55, 74.84, 0, DARK);
  for (const s of [-1, 1]) pinnacle(M, s * 11.6, 52, 73.6, 2.2, 15, lt, t.slate);

  // nave, transept and choir (one tall body crossed by another), the aisles under lean-to roofs
  M.box(26, 82, 112, 0, 41, 10, stone, { mat: MAT.stone, hull: true, lines: true });
  M.box(87, 82, 26, 0, 41, -5, stone, { mat: MAT.stone, hull: true, lines: true });
  gable(M, { x: 0, z: 10, y0: 82, len: 112, span: 26, rise: 26, ovr: 1.2, side: 0, col: t.slate, yaw: Math.PI / 2 });
  gable(M, { x: 0, z: -5, y0: 82, len: 87, span: 26, rise: 26, ovr: 1.2, side: 0.6, col: t.slate, wall: stone });
  for (const s of [-1, 1]) for (const [z0, z1] of [[8, 50], [-46, -18]]) {
    M.box(12, 40, z1 - z0, s * 19, 20, (z0 + z1) / 2, stone, { mat: MAT.stone, skip: ["ny"], hull: true });
    M.box(17.6, 1.4, z1 - z0, s * 19.4, 46.2, (z0 + z1) / 2, t.slate, { rz: -s * 0.73, mat: MAT.roof });
  }
  // buttress piers along the aisles, their pinnacles and flyers, the windows between them
  for (const s of [-1, 1]) {
    for (const z of [15, 29, 43, -25, -39]) {
      pier(M, s * 25, z, s, 46, 5.5, stone);
      M.cone(1.8, 11, s * 28.2, 44, z, lt, 4, { open: true, yaw: Math.PI / 4 });
      flyer(M, s * 26.5, 47, s * 13, 72, z, stone);
    }
    for (const z of [22, 36, -32]) lancet(M, s * 25.02, 12, z, s * Math.PI / 2, 5, 18, { glass: LANCET, lit: 2, frame: lt });
    for (const z of [22, 36, 47.5, -32, -42]) lancet(M, s * 13.02, 55, z, s * Math.PI / 2, 4.4, 21, { glass: LANCET, lit: 2, frame: lt });
    // the transept arms: a tall window either side, the end wall with its portal and rose
    for (const sz of [-1, 1]) lancet(M, s * 35, 14, -5 + sz * 13.02, sz > 0 ? 0 : Math.PI, 6, 44, { glass: LANCET, lit: 2, frame: lt, mullion: lt });
    const ex = s * 43.5;
    M.face(pointed(7, 28, 11, 3), ex + s * 0.04, 0, -5, s * Math.PI / 2, lt, { mat: MAT.stone });
    M.face(pointed(5.8, 27, 10, 3), ex + s * 0.08, 0, -5, s * Math.PI / 2, t.door, { mat: MAT.wood });
    archBand(M, ex + s * 0.1, 0, -5, s * Math.PI / 2, 7, 8.2, 28, 11, 12.4, stone, 3);
    rose(M, ex - s * 0.6, 62, -5, s * Math.PI / 2, 8, { stone: lt, tracery: lt, petals: 8, seg: 12, colours: STAINED_WARM });
    for (const zz of [9.5, -19.5]) M.box(3, 70, 3, s * 41.5, 35, zz, stone, { mat: MAT.stone, skip: ["ny"] });
  }

  // the apse and the ambulatory round it (five sides each), their windows and buttresses
  const half = { open: true, hull: true, t0: Math.PI / 2, tl: Math.PI }, in5 = Math.cos(Math.PI / 10);
  M.cyl(13, 13, 82, 0, 41, -46, stone, 5, { ...half, mat: MAT.stone });
  M.cone(14.2, 26, 0, 82, -46, t.slate, 5, { ...half, mat: MAT.roof });
  M.cyl(25, 25, 40, 0, 20, -46, stone, 5, { ...half, mat: MAT.stone });
  M.cyl(13, 26.4, 11.6, 0, 45.6, -46, t.slate, 5, { ...half, hull: false, mat: MAT.roof });
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + Math.PI * (k + 0.5) / 5, sa = Math.sin(a), ca = Math.cos(a);
    lancet(M, sa * (13 * in5 + 0.03), 54, -46 + ca * (13 * in5 + 0.03), a, 4, 20, { glass: LANCET, lit: 2, frame: lt });
    lancet(M, sa * (25 * in5 + 0.03), 10, -46 + ca * (25 * in5 + 0.03), a, 4.4, 18, { glass: LANCET, lit: 2, frame: lt });
  }
  for (let k = 1; k < 5; k++) {
    const a = Math.PI / 2 + Math.PI * k / 5;
    M.prism([[-0.4, 0], [4, 0], [4, 32], [-0.4, 40]], 2.6, Math.sin(a) * 25, 0, -46 + Math.cos(a) * 25, stone, { yaw: a - Math.PI / 2, mat: MAT.stone });
  }

  // the flèche over the crossing
  M.cyl(4.6, 4.6, 12, 0, 110, -5, lt, 8, { open: true, mat: MAT.stone, t0: Math.PI / 8 });
  for (let k = 0; k < 4; k++) M.face(pointed(1.1, 5, 2, 1), Math.sin(k * Math.PI / 2) * 4.3, 106, -5 + Math.cos(k * Math.PI / 2) * 4.3, k * Math.PI / 2, DARK);
  M.cone(5.2, 40, 0, 116, -5, t.slate, 8, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 8 });
  M.cyl(0.9, 0.9, 1.2, 0, 156.4, -5, GILT, 6);
  cross(M, 0, 157, -5, 6, GILT);
}

export function lowCathedral(P, c) {
  const M = fromP(P, CATHEDRAL_K), t = tones(c.pal, c.snow);
  for (const s of [-1, 1]) {
    M.box(29, TOP + 3, 22, s * TX, (TOP + 3) / 2, TZ, t.stone, { mat: MAT.stone, skip: ["ny"] });
    M.cone(10.4, 85, s * TX, TOP + 3, TZ, t.slate, 8, { open: true, mat: MAT.roof, t0: Math.PI / 8 });
    M.pane(5, 22, s * TX, 64, 72.05, 0, LANCET, 2);
    M.box(12, 40, 96, s * 19, 20, 2, t.stone, { mat: MAT.stone, skip: ["ny"] });
    M.box(17.6, 1.4, 96, s * 19.4, 46.2, 2, t.slate, { rz: -s * 0.73, mat: MAT.roof });
    for (const z of [22, 36, -32]) M.pane(4.4, 18, s * 13.05, 66, z, s * Math.PI / 2, LANCET, 2);
    M.glassDisc(8, 6, s * 43.6, 62, -5, s * Math.PI / 2, STAINED_WARM[2], 4);
  }
  M.box(28, 104, 6, 0, 52, 69, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.prism([[-14, 0], [14, 0], [0, 24]], 6, 0, 104, 69, t.stone);
  M.glassDisc(11, 8, 0, 82, 72.1, 0, STAINED_WARM[2], 4);
  M.face(pointed(8.5, 30, 15, 1), 0, 0, 72.1, 0, t.door);
  M.box(26, 82, 112, 0, 41, 10, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.box(87, 82, 26, 0, 41, -5, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.prism([[-14.2, 0], [14.2, 0], [0, 27.4]], 112, 0, 82, 10, t.slate, { mat: MAT.roof });
  M.prismX([[-14.2, 0], [14.2, 0], [0, 27.4]], 87, 0, 82, -5, t.slate, { mat: MAT.roof });
  M.cyl(13, 13, 82, 0, 41, -46, t.stone, 3, { open: true, mat: MAT.stone, t0: Math.PI / 2, tl: Math.PI });
  M.cone(14.2, 26, 0, 82, -46, t.slate, 3, { open: true, mat: MAT.roof, t0: Math.PI / 2, tl: Math.PI });
  M.cyl(25, 25, 40, 0, 20, -46, t.stone, 3, { open: true, mat: MAT.stone, t0: Math.PI / 2, tl: Math.PI });
  M.cyl(13, 26.4, 11.6, 0, 45.6, -46, t.slate, 3, { open: true, mat: MAT.roof, t0: Math.PI / 2, tl: Math.PI });
  M.cone(5.2, 50, 0, 106, -5, t.slate, 4, { open: true, mat: MAT.roof });
}

// ---------------------------------------------------------------- chapel

/**
 * A chapel: one nave under a steep roof, buttresses between pointed windows, a round apse, a pointed
 * door under an oculus; a bell gable over the front (even variants) or a timber bell turret on the
 * ridge (odd), whitewashed walls on the odd ones.
 */
export function chapel(P, c) {
  const M = fromP(P, CHAPEL_K), t = tones(c.pal, c.snow), v = c.variant ?? 0, cote = v % 2 === 0;
  const walls = cote ? t.stone : t.plaster, wallMat = cote ? MAT.stone : MAT.wall, lt = t.stoneLt;
  M.box(28, 30, 45, 0, 15, 4.5, walls, { mat: wallMat, hull: true, lines: true });
  gable(M, { x: 0, z: 4.5, y0: 30, len: 45, span: 28, rise: 24, ovr: 1.4, side: 1.6, col: t.roof, wall: walls, wallMat, yaw: Math.PI / 2 });
  // the three-sided apse
  M.cyl(10.6, 10.6, 26, 0, 13, -18, walls, 3, { open: true, hull: true, mat: wallMat, t0: Math.PI / 2, tl: Math.PI });
  M.cone(11.8, 15, 0, 26, -18, t.roof, 3, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 2, tl: Math.PI });
  for (const a of [Math.PI * 2 / 3, Math.PI, Math.PI * 4 / 3]) {
    const r = 10.6 * Math.cos(Math.PI / 6) + 0.03;
    lancet(M, Math.sin(a) * r, 9, -18 + Math.cos(a) * r, a, 3, 12, { glass: LANCET, lit: 2, frame: lt });
  }
  // buttresses and windows along the sides
  for (const s of [-1, 1]) {
    for (const z of [-15.5, -2, 11.5, 25]) pier(M, s * 14, z, s, 20, 3.2, lt, 2.6);
    for (const z of [-8.75, 4.75, 18.25]) lancet(M, s * 14.02, 9, z, s * Math.PI / 2, 4.4, 15, { glass: LANCET, lit: 2, frame: lt });
  }
  // the front: steps, the pointed door in its archivolts, the oculus over it
  M.box(18, 0.7, 2.6, 0, 0.35, 28.3, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  M.box(15, 0.7, 1.3, 0, 1.05, 27.65, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  // (the door 28 × 64 real, in two orders of moulding)
  M.face(pointed(7, 22, 10, 3), 0, 0, 27.04, 0, t.door, { mat: MAT.wood });
  archBand(M, 0, 0, 27.08, 0, 7, 8.3, 22, 10, 11.6, lt, 3);
  archBand(M, 0, 0, 27.1, 0, 9.1, 9.9, 22, 12.6, 13.6, lt, 3);
  for (const y of [9, 21]) M.flat(10, 0.7, 0, y, 27.1, 0, IRON, { mat: MAT.plain });
  M.glassDisc(3.6, 8, 0, 45.5, 27.12, 0, STAINED_WARM[v % 3 + 1], 2);
  ringFace(M, 3.5, 4.6, 8, 0, 45.5, 27.14, 0, lt);
  if (cote) {
    // the bell gable: a stone slab over the front with an arched opening, its bell, a cross on top
    archWall(M, { w: 14, h: 16, z0: -1.6, z1: 1.6, arches: [{ x: 0, hw: 3.2, spring: 6, rise: 5 }], col: walls, hull: true, n: 3 }, 0, 49, 27);
    M.prism([[-7.6, 0], [7.6, 0], [0, 5.4]], 3.6, 0, 65, 27, lt, { mat: MAT.stone });
    M.box(6.8, 0.9, 0.9, 0, 59.4, 27, mix(t.trim, 0x000000, 0.2), { mat: MAT.wood });
    M.cyl(1.2, 2.4, 3.4, 0, 57.4, 27, BELL, 8);
    M.cyl(0.4, 0.4, 0.8, 0, 55.3, 27, IRON, 4);
    cross(M, 0, 70.4, 27, 5.6, lt);
  } else {
    // a timber bell turret astride the ridge near the front, louvred, under a little spire
    const z = 17.5;
    M.box(6.4, 9, 6.4, 0, 58.5, z, t.timber, { mat: MAT.wood, hull: true });
    for (let k = 0; k < 4; k++) M.face(pointed(1.5, 3.2, 1.6, 1), Math.sin(k * Math.PI / 2) * 3.22, 57.6, z + Math.cos(k * Math.PI / 2) * 3.22, k * Math.PI / 2, DARK);
    M.cone(5.6, 9.5, 0, 63, z, t.roof, 4, { open: true, yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    M.cyl(0.8, 0.8, 1, 0, 72.8, z, GILT, 6);
    cross(M, 0, 73.2, z, 3.4, GILT);
    cross(M, 0, 56.2, 27.6, 5, lt);
  }
}

export function lowChapel(P, c) {
  const M = fromP(P, CHAPEL_K), t = tones(c.pal, c.snow), cote = (c.variant ?? 0) % 2 === 0;
  const walls = cote ? t.stone : t.plaster;
  M.box(28, 30, 45, 0, 15, 4.5, walls, { mat: MAT.stone, skip: ["ny"] });
  M.prism([[-15.4, 0], [15.4, 0], [0, 26.4]], 48, 0, 30, 4.5, t.roof, { mat: MAT.roof });
  M.cyl(10.6, 10.6, 26, 0, 13, -18, walls, 3, { open: true, mat: MAT.stone, t0: Math.PI / 2, tl: Math.PI });
  M.cone(11.8, 15, 0, 26, -18, t.roof, 3, { open: true, mat: MAT.roof, t0: Math.PI / 2, tl: Math.PI });
  if (cote) M.prism([[-7, 0], [7, 0], [7, 15], [0, 21], [-7, 15]], 3.2, 0, 49, 27, walls, { mat: MAT.stone });
  else {
    M.box(6.4, 9, 6.4, 0, 58.5, 17.5, t.timber, { mat: MAT.wood });
    M.cone(5.6, 9.5, 0, 63, 17.5, t.roof, 4, { open: true, yaw: Math.PI / 4, mat: MAT.roof });
  }
  M.face(pointed(7, 22, 10, 1), 0, 0, 27.05, 0, t.door);
  for (const s of [-1, 1]) for (const z of [-8.75, 4.75, 18.25]) M.pane(4.4, 15, s * 14.05, 16.5, z, s * Math.PI / 2, LANCET, 2);
  M.glassDisc(3.6, 6, 0, 45.5, 27.1, 0, STAINED_WARM[1], 2);
}

export { GLASS_WARM };

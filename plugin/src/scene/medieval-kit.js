/**
 * 中世纪城镇套件：给 fillers.js 的中世纪一段追加的八座建筑（medievalKitEntries），街区模板按 id 引用。
 *
 *   id             是什么                                解锁  宽×深×高（毫米，真实）   放大 K  文件
 *   cathedral      哥特式大教堂：双塔尖顶、玫瑰窗、飞扶壁    5    216×360×552           2.4    medieval-church.js
 *   chapel         小礼拜堂：单殿、尖拱窗、钟墙或钟楼        2    80×120×152            2      medieval-church.js
 *   castle-keep    城堡主楼：方堡、角楼、垛口、旗、大厅      4    182×182×390           2.6    medieval-castle.js
 *   castle-tower   圆形塔楼：锥顶或垛口平顶、箭孔           3    Ø115×352–380          3.6    medieval-castle.js
 *   castle-wall    城墙直段（只给模板拼：templateOnly）     3    216×43.2×180          3.6    medieval-castle.js
 *   castle-gate    城门楼：双方塔夹拱门、吊闸、门扇、旗      3    180×108×306           3.6    medieval-castle.js
 *   guildhall      行会厅：石拱廊、外挑半木构、双坡屋、钟楼   3    121×88×218            2.2    这里
 *   town-well      广场井：石井圈、木顶或铁架、水桶         1    48×48×92              3      这里
 *
 * 和住宅、36 毫米的小人同一比例（一层住宅 87×63×105，四层 129×78×308；门 26×47.5）：每座按表里的比例画
 * （设计毫米），再整体放大 K 倍；人走的门按真实毫米 ÷ K 给，放大后仍是门的大小。都是毫米、+Z 朝街（城墙、
 * 城门的 +Z 是城外一侧），y = 0 贴地；每座都有 buildLow（远景版，三角形不到近景的三成）。拼法见
 * medieval-castle.js 文件头，尺寸常数 WALL / GATE / TOWER（真实毫米）从这里转出。
 */
import { MAT } from "./geo.js";
import { castleGate, castleKeep, castleTower, castleWall, lowCastleGate, lowCastleKeep, lowCastleTower, lowCastleWall } from "./medieval-castle.js";
import { cathedral, chapel, lowCathedral, lowChapel } from "./medieval-church.js";
import {
  BELL, DARK, GILT, GLASS, IRON, SNOW, archBand, archWall, banner, fromP, gable, mix, pinnacle, pointed, ringFace, shuttered, tones,
} from "./medieval-parts.js";

export { GATE, TOWER, WALL } from "./medieval-castle.js";

// ---------------------------------------------------------------- guildhall

/**
 * The guildhall and the well are drawn at the table's proportions (design mm) and grown to the houses'
 * scale: the hall GUILD_K times (its arcade a passage 84 high, its council chamber a storey of a
 * house), the well WELL_K times (its curb at a person's waist).
 */
export const GUILD_K = 2.2, WELL_K = 3;
const TWX = -20.7, TWZ = 13.2, TWH = 6.2, FRONT = 18.2;
/** the arcade's storey, the council chamber's, the eaves; the belfry tower's shaft */
const G = 40, U = 24, E = G + U, TH = 80;

/**
 * The guildhall: an arcade of four pointed arches on the street (shops and the hall's door in the loggia
 * behind, lanterns under the arches), the council chamber jettied over it in timber and plaster, a
 * double-pile roof with dormers, and the guild's belfry tower at the corner: the main door, a clock,
 * a bell lantern and a spire with a gilt vane. Banners hang from the jetty.
 */
export function guildhall(P, c) {
  const M = fromP(P, GUILD_K), t = tones(c.pal, c.snow), v = c.variant ?? 0, stone = t.stone, lt = t.stoneLt;
  const plaster = t.plaster, wood = t.timber;
  // the ground floor behind the loggia, the arcade in front of it
  M.box(55, G, 25.2, 0, G / 2, -5.6, stone, { mat: MAT.stone, hull: true, lines: true });
  archWall(M, {
    w: 42, h: G, z0: 13, z1: 16.4, col: lt, hull: true, n: 3,
    arches: [-15.75, -5.25, 5.25, 15.75].map((x) => ({ x, hw: 4.1, spring: 28, rise: 10 })),
  }, 6.5, 0, 0);
  M.box(42, 0.5, 9.4, 6.5, 0.25, 11.7, t.stoneDk, { mat: MAT.stone, skip: ["ny"] });
  // in the loggia: the hall's door (18 × 55 real), three lit shop windows, two lanterns
  for (const [i, x] of [-9.25, 1.25, 11.75, 22.25].entries()) {
    if (i === 1) {
      M.face([[-4.2, 0], [4.2, 0], [4.2, 25], [-4.2, 25]], x, 0, 7.04, 0, t.door, { mat: MAT.wood });
      M.flat(9.6, 1.6, x, 25.6, 7.1, 0, wood);
    } else {
      M.face([[-3.6, 0], [3.6, 0], [3.6, 9], [-3.6, 9]], x, 12, 7.04, 0, wood);
      M.pane(6, 7.4, x, 16.6, 7.12, 0, GLASS, 1);
      M.box(8.4, 0.9, 2.4, x, 11.6, 8.2, wood, { mat: MAT.wood });
    }
    if (i % 2) M.glow(1.6, 2.2, 1.6, x, 34.4, 10.6, 0xf2c27a, 2);
  }
  // the council chamber, jettied over the arcade: timber frame on the plaster, a row of lit windows
  M.box(55, U, 36.4, 0, G + U / 2, 0, plaster, { mat: MAT.wall, hull: true });
  M.box(42, 1.6, 1.4, 6.5, G + 0.8, FRONT - 0.5, wood, { mat: MAT.wood });
  const ff = FRONT + 0.3, wy = G + 13;
  for (const x of [-14.3, -3.8, 6.7, 17.2, 26.6]) M.flat(1.4, U, x, G + U / 2, ff, 0, wood);
  M.flat(42, 1.2, 6.5, E - 0.6, ff, 0, wood);
  M.flat(42, 1, 6.5, G + 6, ff, 0, wood);
  for (const x of [-9.05, 1.45, 11.95, 22.45]) {
    M.face([[-3.4, -5.2], [3.4, -5.2], [3.4, 5.4], [-3.4, 5.4]], x, wy, ff + 0.05, 0, wood);
    M.pane(5.6, 9.6, x, wy + 0.1, ff + 0.18, 0, GLASS, 1);
    M.flat(0.5, 9.6, x, wy + 0.1, ff + 0.26, 0, wood);
    M.flat(5.6, 0.5, x, wy + 2.2, ff + 0.26, 0, wood);
    for (const s of [-1, 1]) M.flat(7, 0.8, x, G + 3.2, ff + 0.08, 0, wood, { rz: s * 0.56 });
  }
  // the east end: its frame and a window; two lit windows to the back
  for (const z of [-17.5, 0, 17.5]) M.flat(1.4, U, 27.54, G + U / 2, z, Math.PI / 2, wood);
  M.flat(36, 1.2, 27.54, E - 0.6, 0, Math.PI / 2, wood);
  M.face([[-3.4, -5], [3.4, -5], [3.4, 5], [-3.4, 5]], 27.52, wy, -9, Math.PI / 2, wood);
  M.pane(5.4, 8.6, 27.545, wy, -9, Math.PI / 2, GLASS, 1);
  for (const x of [-12, 12]) M.pane(5, 8.4, x, wy, -18.25, Math.PI, GLASS, 1);
  // the double-pile roof: the front pile against the tower, the back one the full length; dormers
  gable(M, { x: 6.25, z: 8.6, y0: E, len: 42.5, span: 19.2, rise: 12, ovr: 0.4, side: 0, th: 1.5, col: t.roof, wall: plaster, wallMat: MAT.wall });
  gable(M, { x: 0, z: -9.1, y0: E, len: 55, span: 18.2, rise: 12, ovr: 0.4, side: 0, th: 1.5, col: t.roof, wall: plaster, wallMat: MAT.wall });
  for (const x of [3, 17]) {
    M.box(4.6, 6, 4, x, E + 6.6, 13.6, plaster, { mat: MAT.wall, skip: ["ny"] });
    M.prism([[-3, 0], [3, 0], [0, 3.4]], 5, x, E + 9.6, 13.4, t.roof, { mat: MAT.roof });
    M.pane(2.4, 3.4, x, E + 6.4, 15.62, 0, GLASS, 1);
  }
  // the east gable's frame (a collar on two short posts: never a cross on a civic gable)
  for (const [z, w] of [[8.6, 19.2], [-9.1, 18.2]]) {
    M.flat(w * 0.56, 1, 27.56, E + 5.2, z, Math.PI / 2, wood);
    for (const s of [-1, 1]) M.flat(1, 5, 27.56, E + 2.6, z + s * w * 0.2, Math.PI / 2, wood);
  }
  M.box(3.4, 12, 3.4, 18, E + 10, -12, stone, { mat: MAT.stone });
  M.box(4.4, 1.2, 4.4, 18, E + 16.6, -12, t.stoneDk, { mat: MAT.stone });
  P.smoke?.(18 * GUILD_K, (E + 18) * GUILD_K, -12 * GUILD_K);
  // the guild's banners hung from the jetty in front of two piers
  for (const [x, col] of [[1.25 - 5.25, t.cloth], [22.25 - 5.25, t.cloth2]]) banner(M, x, G - 0.4, 16.6, 0, 4.4, 13, col);

  // the belfry tower at the west corner: its door (24 × 68 real), clock, bell lantern and spire
  M.box(13, 5, 13, TWX, 2.5, TWZ, t.stoneDk, { mat: MAT.stone, skip: ["ny"], hull: true });
  M.box(2 * TWH, TH, 2 * TWH, TWX, TH / 2, TWZ, stone, { mat: MAT.stone, hull: true, lines: true });
  M.box(2 * TWH + 1.2, 3, 2 * TWH + 1.2, TWX, TH + 1.5, TWZ, lt, { mat: MAT.stone, skip: ["ny"] });
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pinnacle(M, TWX + px * 5.9, TH + 3, TWZ + pz * 5.9, 1.6, 9, lt, t.slate);
  const tf = TWZ + TWH;
  M.face(pointed(5.4, 22, 9, 3), TWX, 0, tf + 0.04, 0, t.door, { mat: MAT.wood });
  archBand(M, TWX, 0, tf + 0.08, 0, 5.4, 6.1, 22, 9, 10, lt, 3);
  for (const y of [7, 18]) M.flat(8.6, 0.7, TWX, y, tf + 0.1, 0, IRON, { mat: MAT.plain });
  M.face([[-1.8, 0], [1.8, 0], [1.8, 2.6], [0, 4], [-1.8, 2.6]], TWX, 36, tf + 0.05, 0, t.cloth);
  M.flat(2.8, 0.7, TWX, 37.8, tf + 0.1, 0, GILT, { mat: MAT.plain });
  // the clock: a pale dial in a gilt ring, its two hands
  const cy = 64;
  M.face(Array.from({ length: 12 }, (_, k) => [Math.sin(k * Math.PI / 6) * 3.6, Math.cos(k * Math.PI / 6) * 3.6]), TWX, cy, tf + 0.05, 0, 0xf1e6cc);
  ringFace(M, 3.5, 4.3, 12, TWX, cy, tf + 0.1, 0, GILT, { mat: MAT.plain });
  M.flat(0.6, 3, TWX, cy + 1.3, tf + 0.14, 0, DARK, { mat: MAT.plain });
  M.flat(2.2, 0.6, TWX + 0.9, cy, tf + 0.16, 0, DARK, { mat: MAT.plain, rz: 0.3 });
  for (const [x, z, yaw] of [[TWX, tf + 0.04, 0], [TWX - TWH - 0.04, TWZ, -Math.PI / 2]]) {
    M.face(pointed(1.4, 4, 2, 1), x, 70.6, z, yaw, DARK);
  }
  // the bell lantern: eight posts round the bell, then the spire, a gilt ball and a vane
  const L = TH + 3;
  M.cyl(4.4, 4.4, 0.8, TWX, L + 0.4, TWZ, lt, 8, { mat: MAT.stone });
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    M.box(0.8, 6.4, 0.8, TWX + Math.sin(a) * 4, L + 4, TWZ + Math.cos(a) * 4, wood, { skip: ["ny", "py"] });
  }
  M.cyl(1.4, 2.6, 3.2, TWX, L + 4.2, TWZ, BELL, 8);
  M.cyl(4.9, 4.9, 0.8, TWX, L + 7.4, TWZ, wood, 8, { mat: MAT.wood });
  M.cone(5.2, 6.2, TWX, L + 7.8, TWZ, t.slate, 8, { open: true, hull: true, mat: MAT.roof, t0: Math.PI / 8 });
  M.cyl(0.7, 0.7, 0.9, TWX, L + 14.2, TWZ, GILT, 6);
  M.cyl(0.25, 0.25, 2, TWX, L + 15.2, TWZ, IRON, 4, { open: true });
  M.prism([[0, 0], [2.8, 0.4], [2.2, 1.4], [0, 1.2]], 0.3, TWX, L + 14.8, TWZ, GILT, { yaw: v % 2 ? 0.6 : -0.8 });
}

export function lowGuildhall(P, c) {
  const M = fromP(P, GUILD_K), t = tones(c.pal, c.snow);
  M.box(55, G, 25.2, 0, G / 2, -5.6, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.box(42, G, 3.4, 6.5, G / 2, 14.7, t.stoneLt, { mat: MAT.stone, skip: ["ny", "nz"] });
  for (const x of [-9.25, 1.25, 11.75, 22.25]) M.face(pointed(4.1, 28, 10, 1), x, 0, 16.45, 0, DARK);
  M.box(55, U, 36.4, 0, G + U / 2, 0, t.plaster, { mat: MAT.wall });
  for (const x of [-9.05, 1.45, 11.95, 22.45]) M.pane(5.6, 9.6, x, G + 13, 18.25, 0, GLASS, 1);
  M.prismX([[-10.4, 0], [10.4, 0], [0, 13.2]], 42.5, 6.25, E, 8.6, t.roof, { mat: MAT.roof });
  M.prismX([[-9.9, 0], [9.9, 0], [0, 13.2]], 55, 0, E, -9.1, t.roof, { mat: MAT.roof });
  M.box(2 * TWH, TH + 10.8, 2 * TWH, TWX, (TH + 10.8) / 2, TWZ, t.stone, { mat: MAT.stone, skip: ["ny"] });
  M.cone(5.6, 6.4, TWX, TH + 10.8, TWZ, t.slate, 4, { open: true, yaw: Math.PI / 4, mat: MAT.roof });
  M.face(pointed(5.4, 22, 9, 1), TWX, 0, TWZ + TWH + 0.05, 0, t.door);
}

// ---------------------------------------------------------------- town-well

/** The town well: a stone curb on a step, the water in it, a shingled roof on posts with a windlass (even variants) or a wrought-iron arch with a pulley (odd); a bucket on the rope, another on the rim. */
export function townWell(P, c) {
  const M = fromP(P, WELL_K), t = tones(c.pal, c.snow), v = c.variant ?? 0, iron = v % 2 === 1, wood = t.timber;
  const staves = mix(wood, 0x9a7a52, 0.45);
  M.cyl(7.9, 7.9, 1, 0, 0.5, 0, t.stoneDk, 8, { mat: MAT.stone, t0: Math.PI / 8, hull: true });
  M.cyl(6.8, 7.2, 7, 0, 4.5, 0, t.stone, 8, { mat: MAT.stone, t0: Math.PI / 8, hull: true });
  M.cyl(7.4, 7.4, 1.2, 0, 8.6, 0, c.snow ? SNOW : t.stoneLt, 8, { mat: MAT.stone, t0: Math.PI / 8 });
  M.face(Array.from({ length: 8 }, (_, k) => [Math.sin(k * Math.PI / 4 + Math.PI / 8) * 5.4, Math.cos(k * Math.PI / 4 + Math.PI / 8) * 5.4]), 0, 9.24, 0, 0, 0x27424a, { rx: -Math.PI / 2 });
  // a bucket on the rim
  M.cyl(1.5, 1.2, 2.4, 4.3, 10.4, 4.3, staves, 8, { mat: MAT.wood });
  M.cyl(1.55, 1.55, 0.4, 4.3, 10.9, 4.3, IRON, 8, { open: true });
  if (!iron) {
    for (const s of [-1, 1]) M.box(1.4, 18, 1.4, s * 6.3, 16, 0, wood, { mat: MAT.wood, skip: ["ny"], hull: true });
    gable(M, { x: 0, z: 0, y0: 25, len: 13.8, span: 12, rise: 4.6, ovr: 0.7, side: 0.5, th: 0.9, col: t.roof, wall: wood, wallMat: MAT.wood, hull: true });
    M.cyl(1.1, 1.1, 12.6, 0, 19, 0, staves, 8, { rz: Math.PI / 2, mat: MAT.wood });
    M.box(0.6, 3.2, 0.6, 7.3, 17.6, 0, IRON, { skip: ["py"] });
    M.box(0.5, 0.5, 1.8, 7.3, 16.2, 0.9, wood);
    M.box(0.25, 7, 0.25, 0, 15.3, 1.1, 0xc9b38a);
  } else {
    for (const s of [-1, 1]) M.cyl(0.45, 0.55, 13, s * 6.2, 15.4, 0, IRON, 6, { open: true });
    const arc = [0, 1, 2, 3, 4].map((k) => { const a = Math.PI * k / 4; return [Math.cos(a) * 6.2, 21.9 + Math.sin(a) * 6.2, 0]; });
    for (let k = 0; k < 4; k++) M.beam(arc[k], arc[k + 1], 0.9, IRON, { mat: MAT.plain, hull: true });
    M.box(12.4, 0.6, 0.6, 0, 21.9, 0, IRON);
    M.cyl(1.7, 1.7, 0.8, 0, 26.4, 0, staves, 8, { rz: Math.PI / 2 });
    M.cone(0.9, 2.4, 0, 28.1, 0, IRON, 4, { open: true });
    M.cyl(0.6, 0.6, 0.8, 0, 30, 0, GILT, 6);
    M.box(0.25, 12.6, 0.25, 0, 19.1, 1.7, 0xc9b38a);
  }
  // a lantern on a bracket off one post, lit at night
  const lx = iron ? 6.2 : -6.3;
  M.box(0.4, 0.4, 2.8, lx, 22.6, 1.9, IRON, { skip: ["nz"] });
  M.box(0.25, 1, 0.25, lx, 22, 3.1, IRON);
  M.glow(1.3, 1.7, 1.3, lx, 20.6, 3.1, 0xf2c27a, 2);
  M.cone(1.1, 0.9, lx, 21.45, 3.1, IRON, 4, { open: true, yaw: Math.PI / 4 });
  // the bucket on the rope, above the water
  const bz = iron ? 1.7 : 1.1;
  M.cyl(1.5, 1.2, 2.4, 0, 11.4, bz, staves, 8, { mat: MAT.wood });
  for (const y of [10.6, 12.2]) M.cyl(1.56, 1.56, 0.35, 0, y, bz, IRON, 8, { open: true });
  M.beam([-1.4, 12.6, bz], [0, 13.8, bz], 0.25, IRON, { mat: MAT.plain });
  M.beam([1.4, 12.6, bz], [0, 13.8, bz], 0.25, IRON, { mat: MAT.plain });
}

export function lowTownWell(P, c) {
  const M = fromP(P, WELL_K), t = tones(c.pal, c.snow), iron = (c.variant ?? 0) % 2 === 1;
  M.cyl(7.2, 7.9, 9.2, 0, 4.6, 0, t.stone, 6, { mat: MAT.stone });
  if (!iron) {
    for (const s of [-1, 1]) M.box(1.4, 16, 1.4, s * 6.3, 17, 0, t.timber, { skip: ["ny", "py"] });
    M.prismX([[-7.4, 0], [7.4, 0], [0, 5.6]], 14.4, 0, 25, 0, t.roof, { mat: MAT.roof });
  } else {
    M.beam([-6.2, 9, 0], [0, 28, 0], 0.9, IRON, { mat: MAT.plain });
    M.beam([6.2, 9, 0], [0, 28, 0], 0.9, IRON, { mat: MAT.plain });
  }
}

// ---------------------------------------------------------------- the registry

/**
 * The kit's buildings: their real size (mm, at the houses' and the people's scale: the table's
 * proportions grown by the model's K), unlock, triangle budget and builders (+ the templates-only wall).
 * (h: the tallest point; the tower's two tops, cone 380 and battlements 352, share 366)
 */
export const MEDIEVAL_KIT = Object.freeze([
  { id: "cathedral", w: 216, d: 360, h: 552, minLevel: 5, minSize: 1.6, tris: 3500, build: cathedral, buildLow: lowCathedral },
  { id: "chapel", w: 80, d: 120, h: 152, minLevel: 2, minSize: 0, tris: 1500, build: chapel, buildLow: lowChapel },
  { id: "castle-keep", w: 182, d: 182, h: 390, minLevel: 4, minSize: 1.3, tris: 3500, build: castleKeep, buildLow: lowCastleKeep },
  { id: "castle-tower", w: 115.2, d: 115.2, h: 366, minLevel: 3, minSize: 0, tris: 1500, build: castleTower, buildLow: lowCastleTower },
  { id: "castle-wall", w: 216, d: 43.2, h: 180, minLevel: 3, minSize: 0, tris: 250, build: castleWall, buildLow: lowCastleWall, templateOnly: true },
  { id: "castle-gate", w: 180, d: 108, h: 306, minLevel: 3, minSize: 0, tris: 1500, build: castleGate, buildLow: lowCastleGate },
  { id: "guildhall", w: 121.4, d: 88, h: 218, minLevel: 3, minSize: 0, tris: 1500, build: guildhall, buildLow: lowGuildhall },
  { id: "town-well", w: 48, d: 48, h: 92, minLevel: 1, minSize: 0, tris: 1500, build: townWell, buildLow: lowTownWell },
]);

/** fillers.js's entries for the kit (its own entry() keeps the shape the pool expects). */
export function medievalKitEntries(entry) {
  return MEDIEVAL_KIT.map((k) => ({
    ...entry(k.id, k.w, k.d, k.h, k.minLevel, k.build, { minSize: k.minSize }),
    buildLow: k.buildLow,
    ...(k.templateOnly ? { templateOnly: true } : {}),
  }));
}

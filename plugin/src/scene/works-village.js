/**
 * The village styles' own specialty buildings (workLooks.js): 欧式小屋 cottage, 中世纪 medieval,
 * 和风町屋 wafu and 新中式 chinese each build the six works of an island's main lines of work in their own
 * look, instead of works.js's generic brick engine hall, classical library and lattice radio mast.
 *
 * Same frame and contract as works.js: millimetres, the worker at the origin facing +Z, the building
 * behind them at −Z, modelled small and grown by WORK_K about z = WORK_Z (stations.js workHelpers). Below
 * head height each stays inside the generic building's outline, clear of the workers and of the machine
 * or telescope stationLooks.js stands in front of them. Roofs, walls, timber and flags take the island's
 * palette (pal.roof / wall / trim / accent); snow whitens the roofs; windows and lamps go through the
 * glass path (lit at night), chimneys and fires smoke.
 *
 *              cottage                  medieval                  wafu                       chinese
 * yard         carpenter's barn: gable  masons' lodge, a wall     材木屋: 町屋 workshop,      营造坊: workshop hall, a
 *              hoist, open doors, a     going up in scaffold, a   timber stood in a rack,    timber frame going up in a
 *              lumber lean-to           treadwheel crane          a log on the sawhorse      bamboo scaffold, a gin pole
 * engine       watermill: wheel and     smithy: forge arch,       鍛冶屋: a smoke vent on     铸造坊: horse-head gables,
 *              flume, lucam, millstone  anvil, chimney, a wheel   the ridge, forge, bellows  a furnace stack, a 鼎
 * library      reading room: a bay of   scriptorium: lancets, a   文庫蔵 + 寺子屋: a kura    藏书阁: two storeys, double
 *              books, book sign, rack   turret, a giant open book and a reading veranda      eaves, book cases stacked
 * observatory  a domed stone tower      a crenellated tower with  天文台: stone platform,    观星台: stepped platform,
 *              with a telescope         an armillary sphere       stair, 渾天儀, hut          stair, 浑仪, pavilion
 * radioHut     post office, telegraph   messengers' lodge, a      飛脚問屋: roof sign, post  驿站 + 烽火台: post station,
 *              mast, dovecote           beacon tower, pigeons     box, telegraph pole        banner, a beacon tower
 * guild        village hall: jetty,     guildhall: arcade,        寄合所 + 太鼓櫓: hall, a   会馆: double eaves, a big
 *              bell cote, bunting       banners, belfry           drum tower, notice board   drum, stone lions
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { MAT, T, TAU } from "./geo.js";
import { UV } from "./kit.js";
import { mix } from "./house-parts.js";
import { SNOW, villageKit } from "./village-kit.js";
import { GOLD, LAMP, RED, STONE_D, STONE_W } from "./guofeng.js";
import { PALETTES } from "../shared/styles.js";

// ---------------------------------------------------------------- the kit over the station helpers

const KM = 1000;
/**
 * villageKit (hip roofs with turned-up eaves, gables, orbs, flames, rings…) drawing through a station's
 * helpers P: the parts arrive in metres, go back to millimetres and out through P.put / P.glass, so
 * they are grown with the building as everything else.
 */
function kitOver(P) {
  const flag = (opt) => (opt?.hull === false ? { hull: false } : {});
  const out = (g) => g.scale(KM, KM, KM);
  const kit = {
    part(g, col, mat = MAT.plain, uv = null, opt) { P.put(out(g), col, mat, uv, flag(opt)); return g; },
    box(w, h, d, at, col, mat, uv, opt) { return kit.part(T(new BoxGeometry(w, h, d), at), col, mat, uv, opt); },
    cyl(r0, r1, h, at, col, seg = 8, mat, uv, opt) { return kit.part(T(new CylinderGeometry(r0, r1, h, seg), at), col, mat, uv, opt); },
    cone(r, h, at, col, seg = 8, mat, uv, opt) { return kit.part(T(new ConeGeometry(r, h, seg), at), col, mat, uv, opt); },
    beam(a, b, t, col, mat = MAT.wood, opt) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz) || 1e-6;
      const g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
      g.rotateY(Math.atan2(dx, dz));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      return kit.part(g, col, mat, UV.wood, opt);
    },
    pane(w, h, at, col, lit = 1) { const g = T(new PlaneGeometry(w, h), at); P.glass(out(g), col, lit); return g; },
    glow(w, h, d, at, col, lit = 2) { const g = T(new BoxGeometry(w, h, d), at); P.glass(out(g), col, lit); return g; },
    glassGeo(g, at, col, lit = 1) { T(g, at); P.glass(out(g), col, lit); return g; },
    add(g, opt) { P.put(out(g), 0x8a8a8a, MAT.plain, null, flag(opt)); return g; },
  };
  return villageKit(kit);
}

/** a glass triangle (a lancet's head) and a round glass (a rose window), through the glass path */
function glassTri(P, pts, col, lit = 1) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pts.flat()), 3));
  g.computeVertexNormals();
  P.glass(g, col, lit);
}
function glassDisc(P, r, x, y, z, yaw, col, lit = 1, n = 12) {
  const g = new CircleGeometry(r, n);
  g.rotateY(yaw);
  g.translate(x, y, z);
  P.glass(g, col, lit);
}

const hex = (v, d) => (v == null ? d : new Color(v).getHex());
/** the island's colours (strings from paletteOf, or nothing: the style's first palette) as numbers */
function colours(look, pal) {
  const base = PALETTES[look][0];
  const pick = (k) => hex(pal?.[k], hex(base[k]));
  return { roof: pick("roof"), wall: pick("wall"), trim: pick("trim"), accent: pick("accent") };
}
function ctx(P, o, look) {
  const c = colours(look, o?.pal), snow = !!o?.snow;
  return { V: kitOver(P), c, snow, tile: snow ? SNOW : c.roof, cap: snow ? SNOW : mix(c.roof, 0x000000, 0.32) };
}

/** A framed window in a wall facing yaw (0: +z) whose face passes through (x, z): a reveal, the glass, bars. */
function win(V, x, y, z, w, h, frame, glass, { yaw = 0, lit = 1, bars = 1, rows = 0, t = 0.7 } = {}) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw);
  const at = (u, off) => [x + cs * u + sn * off, z - sn * u + cs * off];
  let [px, pz] = at(0, 0.3);
  V.box(w + 2 * t, h + 2 * t, 0.6, px, y, pz, frame, { yaw });
  [px, pz] = at(0, 0.72);
  V.pane(w, h, px, y, pz, glass, lit, yaw);
  for (let i = 1; i <= bars; i++) { const [bx, bz] = at(-w / 2 + (w * i) / (bars + 1), 0.86); V.box(t * 0.55, h, 0.3, bx, y, bz, frame, { yaw }); }
  for (let j = 1; j <= rows; j++) { const [bx, bz] = at(0, 0.86); V.box(w, t * 0.55, 0.3, bx, y - h / 2 + (h * j) / (rows + 1), bz, frame, { yaw }); }
}

/** an arch outline (convex, counterclockwise): half-width r, the springing at `spring`, n segments over the top */
function arch(r, spring, n = 6, point = 0) {
  const pts = [[-r, 0], [r, 0]];
  for (let i = spring ? 0 : 1; i <= (spring ? n : n - 1); i++) {
    const a = Math.PI * i / n;
    pts.push([r * Math.cos(a), spring + r * Math.sin(a) * (1 + point * Math.sin(a))]);
  }
  return pts;
}

/** the readers' cushions where the library's two readers sit (as works.js: modelled 1 : 1 at the slots) */
function cushions(P, col, round = false) {
  P.near(() => {
    for (const x of [-11, 11]) {
      if (round) P.cyl(4.3, 4.5, 1.3, x, 0.65, -0.5, col, { seg: 10, hull: false });
      else P.box(10, 1.2, 9, x, 0.6, -0.5, col, { hull: false });
      P.box(1.2, 0.4, 1.2, x, 1.3, -0.5, mix(col, 0x000000, 0.3), { hull: false });
    }
  });
}

/** an armillary sphere: meridian, equator, horizon and ecliptic rings round a little globe, the polar axis */
function armillary(V, x, y, z, r, col, col2, { yaw = 0.5, lat = 0.62, segments = 16 } = {}) {
  V.ring(r, 0.42, x, y, z, col, { yaw, segments });
  V.ring(r * 1.08, 0.42, x, y, z, col, { rx: Math.PI / 2, segments });
  V.ring(r * 0.94, 0.38, x, y, z, col2, { rx: Math.PI / 2 - lat, yaw, segments });
  V.ring(r * 0.86, 0.32, x, y, z, col2, { rx: Math.PI / 2 - lat - 0.41, rz: 0.3, yaw, segments: 14 });
  const ax = Math.sin(lat) * Math.sin(yaw), ay = Math.cos(lat), az = Math.sin(lat) * Math.cos(yaw);
  V.beam([x - ax * r * 1.15, y - ay * r * 1.15, z - az * r * 1.15], [x + ax * r * 1.15, y + ay * r * 1.15, z + az * r * 1.15], 0.35, col, { mat: MAT.plain });
  V.orb(r * 0.2, r * 0.2, r * 0.2, x, y, z, 0x5d86a8, { segments: 8, rows: 4 });
}

/** a water wheel turning on an axle along x: two rims, spokes, paddles */
function waterWheel(V, x, y, z, R, rim, paddle, { width = 3.2, n = 12, spokes = 3 } = {}) {
  for (const s of [-1, 1]) {
    V.ring(R, 0.65, x + s * width / 2, y, z, rim, { yaw: Math.PI / 2, segments: 16 });
    for (let k = 0; k < spokes; k++) V.box(0.6, 2 * R - 0.6, 0.6, x + s * width / 2, y, z, rim, { yaw: Math.PI / 2, rz: k * Math.PI / spokes + 0.3 });
  }
  for (let k = 0; k < n; k++) {
    const a = k * TAU / n;
    V.box(width + 0.6, 2.4, 0.45, x, y + Math.cos(a) * (R - 1.1), z + Math.sin(a) * (R - 1.1), paddle, { rx: a, mat: MAT.wood });
  }
}

// ---------------------------------------------------------------- 欧式小屋 cottage

const STONE = 0xbcae98, STONE_DK = 0x988a76, STONE_LT = 0xd8cdb9, PLANK = 0xb38b5e, PLANK_LT = 0xd2ad7c, IRON = 0x3b4048;
const GILT = 0xc9a24a, LEAF = 0x6c9c4c, WARM = 0xffd9a0, ROPE = 0xd8c08a, WATER = 0x5fa8b8, DARK = 0x3a2d26, STEEL = 0x9aa3b4;
const PAPER = 0xf4ead2, BRASS = 0xd49a45, SACK = 0xece4d0, GLASS_C = 0xa9bcb4;
const FLOWERS = [0xe86a8a, 0xf2d35b, 0xf4f0f6];
const BOOKS = [0x8f4843, 0x416777, 0x626d53, 0x9a7344, 0x715470, 0x3f5f8a];

function flowerTub(V, x, z, k = 1) {
  V.cyl(1.9 * k, 1.5 * k, 2.6 * k, x, 1.3 * k, z, 0xb8643f, 6);
  V.orb(2.1 * k, 1.5 * k, 2.1 * k, x, 3.1 * k, z, LEAF, { segments: 6, rows: 3 });
  for (let i = 0; i < 3; i++) V.orb(0.75 * k, 0.75 * k, 0.75 * k, x + Math.cos(i * 2.1) * 1.1 * k, 3.9 * k, z + Math.sin(i * 2.1) * 1.1 * k, FLOWERS[i], { segments: 4, rows: 2 });
}
/** a hanging lamp on an iron bracket out from a wall facing +z */
function wallLamp(V, x, y, z, col = WARM) {
  V.beam([x, y + 1.6, z], [x, y + 1.6, z + 2.2], 0.4, IRON, { mat: MAT.plain });
  V.light(1.3, 1.9, 1.3, x, y, z + 2.2, col, 2);
  V.box(1.8, 0.5, 1.8, x, y + 1.2, z + 2.2, IRON);
}

const cottage = {
  yard(P, o) {
    // a carpenter's barn: the gable to the street with its loft door and hoist beam, the great doors
    // folded back on a bench and a wall of tools, timber stacked under a lean-to, a cart wheel, a sign
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, zF = -17, zB = -37, zc = -27, W = 34, H = 22;
    V.box(W + 1.2, 2, 21, 0, 1, zc, STONE, { mat: MAT.stone, hull: true });
    P.box(W, H - 2, 1.4, 0, H / 2 + 1, zB + 0.7, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) {
      P.box(1.4, H - 2, 18.6, s * (W / 2 - 0.7), H / 2 + 1, zc, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
      P.box(8.4, H - 2, 1.4, s * 12.8, H / 2 + 1, zF - 0.7, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    }
    P.box(17.2, 6, 1.4, 0, H - 3, zF - 0.7, pl, { mat: MAT.wall, uv: UV.wall });
    V.gable({ w: 20, d: W, y0: H, y1: H + 14, ovr: 2.4, side: 2, th: 1.4, col: tile, wall: pl, z: zc, yaw: Math.PI / 2, hull: true, ridgeCap: cap });
    // the frame on the street front: corner posts, the door head, the wall plate, the gable's studs and braces
    const zt = zF + 0.3;
    for (const s of [-1, 1]) {
      V.box(1.3, H - 2, 0.7, s * (W / 2 - 0.45), H / 2 + 1, zt, tim, { hull: true });
      V.box(1.1, 10.4, 0.6, s * 3.6, H + 5.2, zt, tim);
      V.beam([s * 15.6, H + 0.6, zt], [s * 8.6, H + 6.4, zt], 0.9, tim);
    }
    V.box(18.6, 1.3, 0.8, 0, 16.6, zt, tim, { hull: true });
    V.box(W + 0.8, 1.3, 0.8, 0, H - 0.4, zt, tim);
    V.box(8.2, 1, 0.7, 0, H + 9.8, zt, tim);
    V.box(6, 7, 0.5, 0, H + 5, zF + 0.1, 0x4a3426);
    // the hoist beam out of the gable, its pulley, a bundle of planks on the rope
    V.box(1.5, 1.5, 9.6, 0, H + 10.6, zF + 3.4, tim, { hull: true });
    V.cyl(1.2, 1.2, 0.9, 0, H + 9.2, -9.6, IRON, 8, { rz: Math.PI / 2 });
    V.beam([0, H + 8.2, -9.6], [0, H + 5.7, -9.6], 0.3, ROPE, { mat: MAT.plain });
    for (const s of [-1, 1]) V.beam([0, H + 5.7, -9.6], [s * 3.8, H + 4.9, -9.6], 0.25, ROPE, { mat: MAT.plain });
    V.box(9, 1.7, 2.6, 0, H + 4, -9.6, PLANK_LT, { mat: MAT.wood, hull: true });
    // the great doors, folded back flat against the front
    for (const s of [-1, 1]) {
      V.box(7.6, 13.4, 0.6, s * 12.6, 8.9, zF + 0.75, PLANK, { mat: MAT.wood, hull: true });
      for (const y of [4, 13.2]) V.box(7.2, 0.9, 0.4, s * 12.6, y, zF + 1.2, mix(PLANK, DARK, 0.35));
      V.beam([s * 9.3, 4.4, zF + 1.2], [s * 15.9, 12.8, zF + 1.2], 0.7, mix(PLANK, DARK, 0.35));
    }
    // inside: the floor boards, the bench just in the doorway with a board being planed and a saw, the
    // tool wall at the back, a lamp
    V.box(W - 2.8, 0.4, 18.4, 0, 2.2, zc, mix(PLANK, DARK, 0.2), { mat: MAT.wood });
    const bz = -23.4;
    V.box(15, 1.2, 4.6, 0, 9.4, bz, PLANK_LT, { mat: MAT.wood, hull: true });
    for (const x of [-6.6, 6.6]) for (const z of [bz + 1.6, bz - 1.6]) V.box(1.1, 6.4, 1.1, x, 5.6, z, DARK);
    V.box(8.6, 0.8, 2.6, 2.4, 10.4, bz, mix(PLANK_LT, 0xffffff, 0.2), { yaw: 0.06, mat: MAT.wood });
    V.box(2.6, 1.1, 1.3, 5, 11.3, bz, BRASS);
    V.box(6.4, 0.3, 1.8, -4.4, 10.15, bz + 0.6, STEEL, { yaw: 0.35 });
    V.box(1.6, 0.6, 1.2, -7.4, 10.3, bz + 1.7, DARK, { yaw: 0.35 });
    V.box(1.8, 3, 1.6, 6.9, 11.4, bz - 1.4, IRON);
    for (const [x, w, h, col] of [[-12, 1.2, 8, STEEL], [-9.4, 4, 1.4, STEEL], [-5.6, 0.8, 6, DARK], [8.4, 1, 7, DARK], [11.4, 3.6, 3.2, STEEL], [14, 0.9, 5.5, STEEL]]) V.box(w, h, 0.4, x, 15.4, zB + 1.65, col);
    V.light(1.6, 2.2, 1.6, -5, 14, -23, WARM, 2);
    V.box(2.2, 0.5, 2.2, -5, 15.4, -23, IRON);
    for (const z of [-21.5, -32.5]) win(V, -W / 2, 12.4, z, 3.6, 4.6, tim, GLASS_C, { yaw: -Math.PI / 2 });
    // the back: its frame and two windows (the planner may turn a building round)
    for (const x of [-16.6, 0, 16.6]) V.box(1.2, H - 2, 0.6, x, H / 2 + 1, zB - 0.3, tim);
    V.box(W + 0.6, 0.9, 0.6, 0, H - 0.4, zB - 0.3, tim);
    for (const x of [-8.4, 8.4]) win(V, x, 12.6, zB, 3.6, 4.6, tim, GLASS_C, { yaw: Math.PI });
    // the lean-to on the right, its planks stacked on bearers
    const lx0 = W / 2, lx1 = 31.5, ly0 = 19, ly1 = 13.4, sl = Math.atan2(ly0 - ly1, lx1 - lx0);
    V.box(Math.hypot(lx1 - lx0, ly0 - ly1) + 1.2, 1, 18.4, (lx0 + lx1) / 2 + 0.3, (ly0 + ly1) / 2 + 0.6, zc, tile, { rz: -sl, mat: MAT.roof, hull: true });
    for (const z of [-35.4, -18.6]) V.box(1.2, ly1, 1.2, lx1 - 0.8, ly1 / 2, z, tim);
    V.box(1, 1, 18, lx1 - 0.8, ly1 - 0.3, zc, tim);
    for (const z of [-33.6, -20.4]) V.box(11, 1, 1.2, 25, 0.5, z, DARK);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) V.box(2.8, 1.2, 15, 20.6 + k * 3.2, 1.6 + r * 1.3, zc, (r + k) % 2 ? PLANK : PLANK_LT, { mat: MAT.wood, hull: r === 0 && k === 1 });
    // a cart wheel leaning on the left wall
    const wx = -W / 2 - 1.2, wy = 6, wz = -27;
    V.ring(5.6, 0.55, wx, wy, wz, DARK, { yaw: Math.PI / 2, segments: 14 });
    for (let k = 0; k < 4; k++) V.box(0.6, 10.6, 0.6, wx, wy, wz, mix(PLANK, DARK, 0.4), { yaw: Math.PI / 2, rz: k * Math.PI / 4 });
    V.cyl(1, 1, 1.6, wx, wy, wz, DARK, 8, { rz: Math.PI / 2 });
    // the sign: a board on an iron bracket off the corner, a saw and a hammer painted on both faces
    const sx = -W / 2 + 0.6;
    V.beam([sx, 19, zF], [sx, 19, zF + 6.8], 0.6, IRON, { mat: MAT.plain });
    for (const z of [zF + 1.8, zF + 6]) V.beam([sx, 19, z], [sx, 17.6, z], 0.25, IRON, { mat: MAT.plain });
    V.box(0.6, 5.6, 6, sx, 14.8, zF + 3.9, PLANK_LT, { mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) {
      const x = sx + s * 0.4;
      V.box(0.2, 1.5, 4, x, 16.2, zF + 3.4, STEEL);
      V.box(0.25, 2.2, 1.1, x, 16.4, zF + 6, DARK);
      V.box(0.25, 0.5, 3.8, x, 13.4, zF + 3.6, DARK);
      V.box(0.25, 1.8, 1.1, x, 13.4, zF + 1.8, IRON);
    }
    // the weathervane on the front of the ridge, a lamp at the corner, a tub of flowers
    V.cyl(0.25, 0.25, 6, 0, H + 18, zF + 1, IRON, 4);
    V.box(5, 0.35, 0.35, 0, H + 19.6, zF + 1, IRON);
    V.cone(0.7, 1.6, 2.8, H + 19.6, zF + 1, IRON, 4, { rz: -Math.PI / 2 });
    V.box(0.2, 1.4, 1.6, -2.4, H + 19.8, zF + 1, IRON);
    V.orb(0.55, 0.55, 0.55, 0, H + 21.2, zF + 1, GILT, { segments: 6, rows: 3 });
    wallLamp(V, 16, 12.6, zF + 0.2);
    flowerTub(V, 19.4, -15.4);
    // a sawhorse out front with a plank across it, the saw left in the cut
    for (const x of [-27.6, -21.4]) for (const s of [-1, 1]) V.beam([x, 0, -12 + s * 2.2], [x, 6.4, -12 - s * 0.5], 0.7, PLANK);
    V.box(10.4, 0.8, 3, -24.5, 6.9, -12, PLANK_LT, { mat: MAT.wood, hull: true });
    V.box(0.2, 2.6, 4.2, -23, 8.2, -12.6, STEEL, { rx: 0.3 });
    V.box(0.6, 1.2, 1.6, -23, 9.6, -15, DARK);
  },

  engine(P, o) {
    // a watermill: a stone ground floor, plaster and timber above, an overshot wheel on its flume at the
    // gable end, the sack hoist's lucam over the street, flour sacks and a spare millstone, the
    // miller's chimney smoking
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, cx = -5, W = 30, zF = -20, D = 22, cz = -31;
    P.box(W, 13, D, cx, 6.5, cz, STONE, { mat: MAT.stone, uv: UV.stone, lines: true });
    P.box(W - 0.6, 12, D - 0.6, cx, 19, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.box(W + 0.8, 1.2, D + 0.8, cx, 13.2, cz, tim);
    V.gable({ w: W, d: D, y0: 25, y1: 37, ovr: 2.2, side: 1.6, th: 1.4, col: tile, wall: pl, x: cx, z: cz, hull: true, ridgeCap: cap });
    // the upper floor's frame: posts either side of the windows, sill and plate
    const zu = zF + 0.15;
    for (const x of [-19.6, -9, 1.2, 9.6]) V.box(1.1, 11.4, 0.6, x, 19.2, zu, tim);
    V.box(W, 0.9, 0.6, cx, 14.2, zu, tim);
    V.box(W, 0.9, 0.6, cx, 24.4, zu, tim);
    for (const x of [-14.3, -3.9]) win(V, x, 19.4, zu, 4, 4.4, tim, GLASS_C);
    win(V, -3.5, 7.6, zF, 4.2, 4.6, STONE_LT, GLASS_C);
    for (const x of [-14.3, -3.9]) win(V, x, 19.4, cz - D / 2 + 0.3, 4, 4.4, tim, GLASS_C, { yaw: Math.PI });
    win(V, 2.6, 7.6, cz - D / 2, 4, 4.4, STONE_LT, GLASS_C, { yaw: Math.PI });
    // the door in a stone surround, a lamp beside it
    V.box(7.4, 10.8, 0.5, -12, 5.4, zF + 0.25, STONE_LT);
    V.box(5.6, 9.6, 0.6, -12, 4.8, zF + 0.75, PLANK, { mat: MAT.wood });
    for (const x of [-13.4, -10.6]) V.box(0.3, 9.2, 0.3, x, 4.8, zF + 1.1, mix(PLANK, DARK, 0.4));
    wallLamp(V, -7.4, 9.6, zF);
    // the lucam: a weatherboarded hoist house over the street, a sack on its rope
    V.box(6.4, 8, 5, 5.2, 27, -18.8, PLANK_LT, { mat: MAT.wood, hull: true });
    V.box(5, 3.4, 0.4, 5.2, 27.4, -16.25, 0x4a3426);
    V.gable({ w: 6.4, d: 7.6, y0: 31, y1: 34, ovr: 0.8, side: 0.6, th: 0.9, col: tile, x: 5.2, z: -19.2, yaw: Math.PI / 2 });
    V.beam([5.2, 23, -17.4], [5.2, 17.6, -17.4], 0.3, ROPE, { mat: MAT.plain });
    V.orb(1.6, 2.1, 1.4, 5.2, 15.8, -17.4, SACK, { segments: 7, rows: 4, hull: true });
    // the wheel at the east gable, the flume on its trestle, the race below
    const wx = 13.4, wy = 12.8, wz = -31, R = 11.4;
    waterWheel(V, wx, wy, wz, R, mix(tim, DARK, 0.3), PLANK, { width: 3, n: 14 });
    V.cyl(1.2, 1.2, 7, wx - 3, wy, wz, IRON, 8, { rz: Math.PI / 2 });
    V.box(3.2, 1.6, 13, wx, 25.6, -38.5, PLANK, { mat: MAT.wood, hull: true });
    V.box(2.4, 0.3, 13, wx, 26.4, -38.5, WATER, { mat: MAT.pond });
    V.box(2.4, 3.4, 0.4, wx, 24.6, -32.2, 0xcfeaf2);
    for (const s of [-1, 1]) V.box(0.9, 25, 0.9, wx + s * 1.3, 12.5, -44.2, tim);
    V.box(5, 0.4, 26, wx, 0.25, wz, WATER, { mat: MAT.pond });
    V.box(0.8, 1.4, 26, wx + 2.9, 0.7, wz, STONE_DK, { mat: MAT.stone });
    // the chimney at the west gable
    V.box(4.2, 40, 4.2, -21.8, 20, -34, STONE, { mat: MAT.stone, hull: true });
    V.box(5, 1, 5, -21.8, 40.5, -34, STONE_DK);
    V.cyl(0.9, 1, 1.8, -21.8, 41.9, -34, 0xb8643f, 6);
    P.smoke(-21.8, 42.8, -34);
    // sacks of flour by the door, a millstone leaning on the wall, a tub of flowers
    for (const [x, z, k] of [[-17.2, -18.4, 1], [-15.4, -17.6, 0.9], [-16.4, -18, 0.8]]) V.orb(1.6 * k, 2 * k, 1.3 * k, x, 2 * k + (k < 0.85 ? 3.4 : 0), z, SACK, { segments: 7, rows: 4 });
    V.cyl(4.4, 4.4, 1.4, 4.6, 4.6, -18.8, STONE_LT, 14, { rx: Math.PI / 2 - 0.2, hull: true });
    V.cyl(0.9, 0.9, 1.5, 4.6, 4.6, -18.8, DARK, 8, { rx: Math.PI / 2 - 0.2 });
    flowerTub(V, -7.4, -17.6, 0.9);
  },

  library(P, o) {
    // a stone reading room: a bay window full of books, a dormer, the fanlit door under a hood, a book
    // hanging on the sign, an outdoor rack of books under its own little roof, the fire lit inside
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, cx = -2, W = 32, zF = -21, D = 19, cz = -30.5, H = 17;
    V.box(W + 0.8, 1.6, D + 0.8, cx, 0.8, cz, STONE_DK, { mat: MAT.stone });
    P.box(W, H, D, cx, H / 2, cz, STONE, { mat: MAT.stone, uv: UV.stone, lines: true });
    V.box(W + 0.6, 1, D + 0.6, cx, H - 0.3, cz, STONE_LT);
    V.gable({ w: W, d: D, y0: H + 0.4, y1: H + 12, ovr: 2, side: 1.4, th: 1.3, col: tile, wall: STONE, x: cx, z: cz, hull: true, ridgeCap: cap });
    // the dormer in the front roof
    V.box(6, 6.4, 5, -2, 23.6, -26.4, pl, { mat: MAT.wall, hull: true });
    win(V, -2, 23.8, -23.9, 3.2, 3.6, tim, GLASS_C);
    V.gable({ w: 6.6, d: 7.2, y0: 26.8, y1: 29.6, ovr: 0.7, side: 0.5, th: 0.9, col: tile, x: -2, z: -26.4, yaw: Math.PI / 2 });
    // the bay: a stone base, three glazed faces, books stood on the sill inside the glass, a lead roof
    const bx = -12, bz = zF + 3.4, bw = 8.4;
    V.box(bw + 1, 3.4, 4, bx, 1.7, zF + 1.6, STONE_LT, { mat: MAT.stone, hull: true });
    V.pane(bw - 0.4, 8.4, bx, 7.6, bz - 0.25, 0xd6c18e, 1);
    for (const s of [-1, 1]) V.pane(3, 8.4, bx + s * bw / 2, 7.6, zF + 1.7, 0xd6c18e, 1, s * Math.PI / 2);
    for (let i = 0; i < 7; i++) V.box(0.95, 3 + (i * 5 % 3) * 0.45, 0.5, bx - 3.4 + i * 1.12, 5.2 + (i * 5 % 3) * 0.22, bz - 0.05, BOOKS[i % 6]);
    for (const s of [-1, 0, 1]) V.box(0.6, 8.8, 0.6, bx + s * bw / 2, 7.6, bz + 0.1, tim);
    V.box(bw + 0.6, 0.6, 0.6, bx, 9.2, bz + 0.15, tim);
    V.box(bw + 1.6, 0.8, 4.6, bx, 12.2, zF + 1.8, 0x6c7480, { rx: 0.28, hull: true });
    // the window between bay and door, the door with its fanlight, its hood
    win(V, -2.4, 8.6, zF, 3.6, 6.4, STONE_LT, GLASS_C, { rows: 1 });
    for (const x of [-10, 4]) win(V, x, 8.6, cz - D / 2, 3.6, 6.4, STONE_LT, GLASS_C, { yaw: Math.PI, rows: 1 });
    V.box(7.6, 12.4, 0.5, 6.6, 6.8, zF + 0.25, STONE_LT);
    V.box(5.6, 9, 0.5, 6.6, 6.1, zF + 0.6, mix(c.accent, DARK, 0.25), { mat: MAT.wood });
    V.box(0.3, 9, 0.3, 6.6, 6.1, zF + 0.95, DARK);
    V.pane(4.8, 1.6, 6.6, 11.8, zF + 0.6, WARM, 1);
    V.box(9, 0.8, 3.2, 6.6, 14.1, zF + 1.4, tile, { rx: -0.3 });
    for (const s of [-1, 1]) V.beam([6.6 + s * 3.8, 12.4, zF + 0.2], [6.6 + s * 3.8, 13.8, zF + 2.4], 0.5, tim);
    // the sign: an open book on a board off the corner bracket
    const sx = cx + W / 2 - 0.6;
    V.beam([sx, 15, zF], [sx, 15, zF + 6.4], 0.6, IRON, { mat: MAT.plain });
    V.box(0.6, 4.6, 5.4, sx, 11.8, zF + 3.6, PLANK_LT, { mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) {
      for (const t of [-1, 1]) V.box(0.2, 2.4, 2.1, sx + s * 0.4, 11.9, zF + 3.6 + t * 1.15, PAPER, { rx: t * 0.22 });
      V.box(0.22, 2.6, 0.3, sx + s * 0.42, 11.8, zF + 3.6, c.accent);
    }
    // the chimney, a lamp on the wall
    V.box(3.6, 19, 3.6, 10.5, 26.5, -34, STONE, { mat: MAT.stone, hull: true });
    V.box(4.4, 0.9, 4.4, 10.5, 36.4, -34, STONE_DK);
    P.smoke(10.5, 37.4, -34);
    // the book rack outside: shelves of spines under a tiled pent roof, a stack on the top
    const rx = 29, rz = -29, rw = 15, rh = 13.6;
    V.box(rw, rh, 0.8, rx, rh / 2, rz - 3.4, PLANK, { mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) V.box(0.9, rh, 7.6, rx + s * (rw / 2 - 0.45), rh / 2, rz, tim, { hull: true });
    for (const y of [0.6, 4.8, 9.2]) V.box(rw - 1.8, 0.6, 6.6, rx, y, rz - 0.1, PLANK_LT, { mat: MAT.wood });
    V.box(rw + 2.4, 0.8, 9.4, rx, rh + 0.8, rz + 0.2, tile, { rx: 0.22, mat: MAT.roof, hull: true });
    for (const [r, y, n] of [[0, 0.9, 8], [1, 5.1, 8], [2, 9.5, 7]]) for (let i = 0; i < n; i++) {
      const h = 2.9 + ((i * 7 + r * 3) % 3) * 0.4;
      V.box(1.3, h, 4.6, rx - rw / 2 + 1.7 + i * 1.6, y + 0.3 + h / 2, rz + 0.3, BOOKS[(i + r * 2) % 6], { rz: i === n - 1 ? -0.25 : 0 });
    }
    // the readers' cushions, a tub of flowers either side of the door
    cushions(P, c.accent);
    for (const x of [2.4, 10.8]) flowerTub(V, x, -19.6, 0.85);
  },

  observatory(P, o) {
    // a round stone tower with a gallery and a dome in the island's tiles, the dome's shutter open on a
    // brass telescope, a gilt star on the finial; a little timber-framed cottage leans on its side
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, tx = 3.5, tz = -32, R = 11, TH = 28;
    V.cyl(R - 0.4, R, TH, tx, TH / 2, tz, STONE, 16, { mat: MAT.stone, hull: true });
    V.cyl(R + 0.4, R + 0.6, 1.6, tx, 0.8, tz, STONE_DK, 16, { mat: MAT.stone });
    V.cyl(R + 0.1, R + 0.2, 1.1, tx, 14.5, tz, STONE_LT, 16);
    V.cyl(R + 1.6, R + 0.6, 1.2, tx, TH + 0.4, tz, STONE_LT, 16, { mat: MAT.stone });
    V.ring(R + 1.3, 0.25, tx, TH + 3, tz, IRON, { rx: Math.PI / 2, segments: 16 });
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2; V.box(0.35, 2.6, 0.35, tx + Math.sin(a) * (R + 1.3), TH + 2, tz + Math.cos(a) * (R + 1.3), IRON); }
    V.orb(R - 0.3, R * 0.82, R - 0.3, tx, TH + 1, tz, tile, { dome: true, segments: 16, rows: 6, hull: true, mat: MAT.roof });
    for (const [e, h] of [[0.32, 4.4], [0.78, 4.4], [1.22, 4]]) {
      const r = R - 0.1;
      V.box(2.8, h, 0.5, tx, TH + 1 + Math.sin(e) * r * 0.82, tz + Math.cos(e) * r, 0x2e3440, { rx: -e });
    }
    V.cyl(1.25, 1.6, 9, tx, TH + 9.6, tz + 7.4, BRASS, 10, { rx: 0.75 });
    V.cyl(1.7, 1.7, 1, tx, TH + 12.6, tz + 10.3, mix(BRASS, DARK, 0.4), 10, { rx: 0.75 });
    V.cyl(0.25, 0.25, 6, tx, TH + 1 + R * 0.82 + 2.6, tz, IRON, 4);
    P.star(2.2, tx, TH + 1 + R * 0.82 + 6.6, tz, GILT);
    // the door and narrow windows in the tower
    V.profile(arch(2.2, 5.4, 5), 0.6, tx, 1.6, tz + R - 0.05, PLANK);
    V.box(5.4, 0.8, 1, tx, 8.4, tz + R + 0.1, STONE_LT);
    for (const [a, y] of [[-0.55, 9], [0.62, 10], [0, 20.5], [-0.75, 21], [Math.PI, 15], [2.3, 21]]) {
      const s = Math.sin(a), co = Math.cos(a);
      V.box(2.6, 5.4, 0.6, tx + s * (R - 0.15), y, tz + co * (R - 0.15), STONE_LT, { yaw: a });
      V.pane(1.6, 4.2, tx + s * (R + 0.25), y, tz + co * (R + 0.25), GLASS_C, 1, a);
    }
    // the cottage annex: plaster in its frame, a gable to the front, a window, its chimney
    const ax = -11.2, az = -32, aw = 10;
    V.box(aw + 0.6, 1.2, 16.6, ax, 0.6, az, STONE_DK, { mat: MAT.stone });
    P.box(aw, 12, 16, ax, 7.2, az, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.gable({ w: 16, d: aw, y0: 13.2, y1: 20.5, ovr: 0.8, side: 1.2, th: 1.2, col: tile, wall: pl, x: ax, z: az, yaw: Math.PI / 2, hull: true, ridgeCap: cap });
    for (const s of [-1, 1]) V.box(1, 12, 0.6, ax + s * (aw / 2 - 0.5), 7.2, az + 8.2, tim, { hull: true });
    V.box(aw, 0.9, 0.6, ax, 13, az + 8.2, tim);
    win(V, ax, 7, az + 8, 4, 4.4, tim, GLASS_C, { rows: 1 });
    V.box(2.4, 8, 2.4, -14.4, 19.5, -36, STONE, { mat: MAT.stone });
    P.smoke(-14.4, 24, -36);
    flowerTub(V, 12.6, -21.4);
    flowerTub(V, -6.6, -22.6, 0.8);
  },

  radioHut(P, o) {
    // a little post and telegraph office: its sign board, a pillar box at the door; a tall timber mast
    // with insulators on its crossarms and a blinking lamp, the wires down to the gable; a dovecote
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, cx = -5.8, W = 24, zF = -18, D = 14, cz = -25, H = 14;
    V.box(W + 0.6, 1.6, D + 0.6, cx, 0.8, cz, STONE, { mat: MAT.stone, hull: true });
    P.box(W, H - 1.6, D, cx, 1.6 + (H - 1.6) / 2, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.gable({ w: W, d: D, y0: H, y1: H + 8.6, ovr: 1.6, side: 0.8, th: 1.2, col: tile, wall: pl, x: cx, z: cz, hull: true, ridgeCap: cap });
    for (const x of [-17.3, -6.4, -1.2, 5.7]) V.box(1.1, H - 1.6, 0.6, x, 1.6 + (H - 1.6) / 2, zF + 0.3, tim, { hull: true });
    V.box(W, 0.9, 0.6, cx, H - 0.4, zF + 0.3, tim);
    win(V, -11.9, 6.6, zF + 0.1, 7.6, 4.6, tim, GLASS_C, { bars: 2 });
    V.box(9.6, 2.4, 0.5, -11.9, 11.2, zF + 0.5, c.accent, { hull: true });
    for (let i = 0; i < 4; i++) V.box(1.2, 1, 0.2, -14.9 + i * 2, 11.2, zF + 0.8, GILT);
    V.box(4, 8.6, 0.5, -3.8, 5.9, zF + 0.4, mix(c.accent, DARK, 0.3), { mat: MAT.wood });
    V.box(0.3, 8.6, 0.3, -3.8, 5.9, zF + 0.75, DARK);
    win(V, 2.3, 7.2, zF + 0.1, 3, 4, tim, GLASS_C, { bars: 0 });
    wallLamp(V, 0.6, 11.4, zF + 0.4);
    win(V, -9, 7.4, cz - D / 2, 4.4, 4, tim, GLASS_C, { yaw: Math.PI });
    V.box(2.6, 8, 2.6, -14, 21.5, -28, STONE, { mat: MAT.stone });
    P.smoke(-14, 26, -28);
    // the pillar box
    V.cyl(1.6, 1.6, 6.4, 8.8, 3.6, -15.8, 0xc0392b, 10, { hull: true });
    V.orb(1.75, 1.1, 1.75, 8.8, 6.8, -15.8, 0xc0392b, { dome: true, segments: 10, rows: 3 });
    V.cyl(1.8, 1.9, 0.8, 8.8, 0.4, -15.8, 0x2e2a2a, 10);
    V.box(1.6, 0.35, 0.3, 8.8, 5.4, -14.2, 0x1e1a1a);
    // the mast: crossarms of insulators, step pegs, guys, the lamp; the wires to the gable
    const mx = 25, mz = -26, MH = 96;
    V.cyl(0.9, 1.5, MH, mx, MH / 2, mz, 0x7a5a42, 8, { mat: MAT.wood, hull: true });
    for (const [y, w] of [[MH - 18, 12], [MH - 10, 10], [MH - 3, 8]]) {
      V.box(w, 0.9, 0.9, mx, y, mz, 0x5f4634);
      for (const s of [-1, 1]) V.cyl(0.35, 0.45, 1.2, mx + s * (w / 2 - 0.6), y + 1.05, mz, 0xf2f0ea, 5);
    }
    for (let k = 0; k < 13; k++) V.box(2.4, 0.4, 0.4, mx, 8 + k * 5, mz, IRON, { yaw: k % 2 ? Math.PI / 2 : 0 });
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.5; V.beam([mx, MH * 0.62, mz], [mx + Math.cos(a) * 6.4, 0, mz + Math.sin(a) * 6.4], 0.25, 0x4a4540, { mat: MAT.plain }); }
    V.light(1.6, 1.8, 1.6, mx, MH + 1.2, mz, 0xff4a3a, 5);
    V.cone(1.4, 1.3, mx, MH + 2.8, mz, IRON, 6);
    for (const s of [-1, 1]) V.beam([mx - 5.4, MH - 16.8, mz + s * 0.2], [cx + W / 2 + 0.6, H + 5.4, cz + s * 1.5], 0.22, 0x2a2a2e, { mat: MAT.plain });
    // the dovecote on its pole, two pigeons on the ledge
    const dx = -16.6, dz = -15;
    V.cyl(0.55, 0.7, 26, dx, 13, dz, tim, 6);
    V.box(5, 4.2, 4, dx, 28, dz, PLANK_LT, { mat: MAT.wood, hull: true });
    V.gable({ w: 5.6, d: 4.6, y0: 30.1, y1: 32.4, ovr: 0.6, side: 0.4, th: 0.7, col: tile, x: dx, z: dz });
    for (const x of [-1.3, 1.3]) V.disc(0.7, dx + x, 28.4, dz + 2.05, DARK, 8);
    V.box(5.6, 0.4, 1.2, dx, 26.6, dz + 2.4, PLANK);
    for (const x of [-0.4, 1.8]) {
      V.orb(0.7, 0.6, 1, dx + x, 27.4, dz + 2.5, 0xeceae6, { segments: 6, rows: 3 });
      V.orb(0.42, 0.42, 0.42, dx + x, 28.1, dz + 3.1, 0xd9d7d4, { segments: 5, rows: 3 });
    }
  },

  guild(P, o) {
    // the village hall: a stone ground floor, the timber-framed upper floor jettied out over the street,
    // a bell cote on the ridge to call everyone in, bunting under the eaves, lamps at the great door, a
    // notice board of errands
    const { V, c, tile, cap } = ctx(P, o, "cottage");
    const tim = c.trim, pl = c.wall, W = 44, zF = -21, D = 21, cz = -31.5, G = 11, U = 11;
    V.box(W + 1, 1.4, D + 1, 0, 0.7, cz, STONE_DK, { mat: MAT.stone });
    P.box(W, G - 1.4, D, 0, 1.4 + (G - 1.4) / 2, cz, STONE, { mat: MAT.stone, uv: UV.stone, lines: true });
    const jz = cz + 0.8, jd = D + 1.6, zU = jz + jd / 2, y0 = G + 1.4 + U;
    V.box(W + 0.6, 1.4, jd + 0.2, 0, G + 0.7, jz, tim, { hull: true });
    P.box(W, U, jd, 0, G + 1.4 + U / 2, jz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.gable({ w: W, d: jd, y0, y1: y0 + 15, ovr: 2, side: 1.4, th: 1.4, col: tile, wall: pl, z: jz, hull: true, ridgeCap: cap });
    // the upper floor's frame: posts, plate, knee braces at the corners; windows between
    for (const x of [-21.6, -11, 0, 11, 21.6]) V.box(1.2, U, 0.6, x, G + 1.4 + U / 2, zU + 0.3, tim);
    V.box(W, 0.9, 0.6, 0, y0 - 0.5, zU + 0.3, tim);
    for (const s of [-1, 1]) V.beam([s * 21, G + 1.6, zU + 0.3], [s * 18.6, G + 5.2, zU + 0.3], 0.8, tim);
    for (const x of [-16.3, -5.5, 5.5, 16.3]) win(V, x, G + 7.2, zU, 4.4, 5, tim, GLASS_C, { rows: 1 });
    for (const x of [-11, 0, 11]) win(V, x, G + 7.2, jz - jd / 2, 4.4, 5, tim, GLASS_C, { yaw: Math.PI, rows: 1 });
    // the great door, its lamps, the ground floor's windows
    V.box(9.6, 9.8, 0.5, 0, 5.9, zF + 0.25, STONE_LT);
    V.box(8, 8.6, 0.6, 0, 5.7, zF + 0.6, mix(PLANK, DARK, 0.35), { mat: MAT.wood });
    V.box(0.35, 8.6, 0.3, 0, 5.7, zF + 1, DARK);
    for (const s of [-1, 1]) {
      for (const y of [3.6, 7.6]) V.box(3, 0.4, 0.3, s * 2, y, zF + 1, IRON);
      wallLamp(V, s * 6, 7.6, zF);
      win(V, s * 14, 6.4, zF, 4.6, 4.4, STONE_LT, GLASS_C);
    }
    // the bell cote astride the ridge, its bell, a gilt ball on top
    const by = y0 + 13.6, bz = jz;
    V.box(6.8, 0.9, 6.8, 0, by + 0.4, bz, tim, { hull: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.box(0.9, 8.4, 0.9, sx * 2.8, by + 4.6, bz + sz * 2.8, tim);
    V.gable({ w: 7.2, d: 7.2, y0: by + 8.8, y1: by + 12.6, ovr: 0.8, side: 0.6, th: 0.8, col: tile, z: bz, hull: true });
    V.cyl(1.2, 2.1, 2.6, 0, by + 5.4, bz, 0xa27d44, 10);
    V.cyl(2.2, 2.2, 0.4, 0, by + 4, bz, GILT, 10);
    V.cyl(0.2, 0.2, 3, 0, by + 14.4, bz, IRON, 4);
    V.orb(0.7, 0.7, 0.7, 0, by + 16.2, bz, GILT, { segments: 6, rows: 3 });
    // bunting under the front eaves
    const flags = [c.accent, PAPER, c.roof, GILT];
    const bzF = zU + 1.4, bTop = y0 - 1.2, sag = 2;
    V.beam([-21.6, bTop, bzF], [0, bTop - sag, bzF], 0.2, 0x2e2a2a, { mat: MAT.plain });
    V.beam([0, bTop - sag, bzF], [21.6, bTop, bzF], 0.2, 0x2e2a2a, { mat: MAT.plain });
    for (let i = 0; i < 11; i++) {
      const x = -18 + i * 3.6, yt = bTop - sag * (1 - Math.abs(x) / 21.6);
      const a = [x - 1.4, yt, bzF], b = [x + 1.4, yt, bzF], d = [x, yt - 3, bzF];
      V.tris([a, d, b, a, b, d], flags[i % 4]);
    }
    // the notice board on its posts, errands pinned to it, a little pent roof
    const nx = 18, nz = -16.6;
    for (const x of [nx - 3.6, nx + 3.6]) V.box(0.9, 11, 0.9, x, 5.5, nz, tim);
    V.box(7.6, 5.4, 0.6, nx, 7.6, nz, PLANK, { mat: MAT.wood, hull: true });
    V.box(9, 0.6, 2.6, nx, 11.2, nz + 0.4, tile, { rx: 0.3 });
    for (const [x, y, col] of [[-2.4, 8.6, PAPER], [0.2, 9, 0xffe07a], [2.4, 8.2, PAPER], [-1, 6.2, 0x9fe0b6], [1.8, 5.9, PAPER]]) V.box(1.7, 2, 0.2, nx + x, y, nz + 0.4, col);
  },
};

// ---------------------------------------------------------------- 中世纪 medieval

const ASHLAR = 0xa39a85, ASHLAR_DK = 0x857d6b, PALE = 0xd0c4a7, TIMBER = 0x67503d, TIMBER_LT = 0x9a7a58, IRONW = 0x505455, GILT_M = 0xc09b59;
const GLASS_WARM = 0xe1bc81, BRONZE_M = 0xa27d44;

/** a heraldic banner: cloth with a swallowtail, a gilt bar, a pale lozenge (medieval.js's herald) */
function herald(V, x, y, z, w, h, cloth) {
  V.box(w, h, 0.5, x, y, z, cloth);
  V.profile([[-w / 2, 0], [0, -w * 0.38], [w / 2, 0]], 0.52, x, y - h / 2, z, cloth);
  V.box(w * 0.83, 0.6, 0.3, x, y - h * 0.31, z + 0.32, GILT_M);
  V.box(w * 0.3, w * 0.3, 0.3, x, y + h * 0.1, z + 0.34, PALE, { rz: Math.PI / 4 });
  V.box(w + 0.8, 0.5, 0.6, x, y + h / 2 + 0.2, z, GILT_M);
}
/** a lancet window in a wall facing +z: a pointed frame, the glass, a mullion */
function lancet(V, P, x, y0, z, w, h, frame, glass, lit = 1) {
  V.profile(arch(w / 2 + 0.7, h, 4, 0.35), 0.6, x, y0 - 0.7, z + 0.3, frame);
  V.pane(w, h, x, y0 + h / 2, z + 0.72, glass, lit);
  glassTri(P, [[x - w / 2, y0 + h, z + 0.72], [x + w / 2, y0 + h, z + 0.72], [x, y0 + h + w * 0.62, z + 0.72]], glass, lit);
  V.box(0.4, h + w * 0.5, 0.3, x, y0 + (h + w * 0.5) / 2, z + 0.88, frame);
}
/** a wall torch: an iron cup on a bracket, its flame */
function torch(V, x, y, z) {
  V.beam([x, y - 1.6, z], [x, y - 0.2, z + 1.8], 0.4, IRONW, { mat: MAT.plain });
  V.cyl(0.8, 0.45, 1.2, x, y, z + 1.8, IRONW, 6);
  V.flame(x, y + 0.5, z + 1.8, 0.9, 3, 0xf2a04c, 0.3);
}
function merlonRing(V, x, y, z, r, n, col) {
  for (let i = 0; i < n; i++) { const a = i * TAU / n; V.box(r * 0.36, 3, 1.4, x + Math.sin(a) * r, y, z + Math.cos(a) * r, col, { yaw: a, mat: MAT.stone }); }
}

const medieval = {
  yard(P, o) {
    // a masons' yard: a lean-to lodge with its stone banker and templates, a wall rising stepped in
    // scaffolding, a treadwheel crane swinging a block up to it, cut stone stacked to the side
    const { V, c, tile } = ctx(P, o, "medieval");
    const wood = c.trim, boards = mix(wood, TIMBER_LT, 0.45);
    // the lodge
    V.box(22, 20, 1, -20, 10, -35.8, boards, { mat: MAT.wood, hull: true });
    V.box(1, 13, 15, -30.6, 6.5, -28.4, boards, { mat: MAT.wood });
    for (const x of [-30.4, -20, -9.6]) V.box(1.4, 14.6, 1.4, x, 7.3, -20.8, wood, { hull: true });
    V.box(22.4, 1.2, 1.4, -20, 14.8, -20.8, wood);
    V.box(23.4, 1.2, 18.4, -20, 17.6, -28.2, tile, { rx: 0.27, mat: MAT.roof, hull: true });
    for (const x of [-25, -17]) V.box(1.8, 6, 3, x, 3, -27.2, PALE, { mat: MAT.stone });
    V.box(10, 1.4, 4, -21, 6.7, -27.2, PALE, { mat: MAT.stone, hull: true });
    V.box(3.6, 3, 2.6, -23.4, 8.9, -27.2, mix(PALE, 0xffffff, 0.2), { mat: MAT.stone });
    V.cyl(1.4, 1.1, 2.4, -19, 8.6, -27.2, mix(PALE, 0xffffff, 0.2), 8);
    V.box(3, 0.9, 3, -19, 10.25, -27.2, mix(PALE, 0xffffff, 0.2));
    V.cyl(0.8, 0.8, 1.8, -16.6, 8, -25.6, TIMBER_LT, 6, { rz: Math.PI / 2 });
    V.beam([-16.6, 8, -25.6], [-16.4, 8.2, -23.2], 0.35, TIMBER);
    V.profile(arch(2.4, 2.4, 5), 0.3, -26, 9.4, -35.1, PALE);
    V.box(3.6, 4.6, 0.3, -14, 11, -35.1, PALE);
    V.light(1.4, 2, 1.4, -20, 12.4, -24, 0xf2c27a, 2);
    // the new wall, stepped where the courses stop, an arched window left in it; the scaffold
    const wz = -33;
    for (const [x0, x1, h] of [[-6, 1, 22], [1, 8, 19], [8, 15, 15], [15, 21, 11]]) P.box(x1 - x0, h, 4, (x0 + x1) / 2, h / 2, wz, ASHLAR, { mat: MAT.stone, uv: UV.stone, lines: true });
    V.profile(arch(2, 13, 5), 0.3, -2.5, 6, wz + 2.05, 0x34302c);
    V.ring(2.5, 0.6, -2.5, 19, wz + 2.2, PALE, { arc: Math.PI, segments: 6 });
    V.box(3.4, 2.2, 2.8, 4.8, 20.1, wz, PALE, { yaw: 0.2 });
    for (const x of [-4.4, 6, 16.4]) V.beam([x, 0, -28.4], [x, 27, -28.4], 0.8, TIMBER_LT);
    for (const y of [9, 18.4]) {
      V.beam([-5.4, y, -28.4], [17.4, y, -28.4], 0.6, TIMBER_LT);
      V.box(22.4, 0.5, 2.8, 6, y + 0.5, -29.6, boards, { mat: MAT.wood });
    }
    V.beam([16.4, 18.6, -28.4], [16.4, 16.8, -27.6], 0.2, IRONW, { mat: MAT.plain });
    V.light(1.2, 1.6, 1.2, 16.4, 15.9, -27.4, 0xf2c27a, 2);
    // a brazier for the masons' hands
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.3; V.beam([-6 + Math.sin(a) * 2, 0, -17 + Math.cos(a) * 2], [-6 + Math.sin(a) * 1.2, 4.6, -17 + Math.cos(a) * 1.2], 0.4, IRONW, { mat: MAT.plain }); }
    V.cyl(1.9, 1.1, 1.6, -6, 5.2, -17, IRONW, 8);
    V.flame(-6, 5.6, -17, 1.3, 3.4, 0xffa548, 0.3);
    for (let k = 0; k < 5; k++) V.box(2.4, 0.35, 0.35, -9.4, 2 + k * 3.4, -27.4 - k * 0.3, TIMBER_LT);
    for (const x of [-10.6, -8.2]) V.beam([x, 0, -27], [x, 18.4, -28.6], 0.5, TIMBER_LT);
    // the treadwheel crane: the wheel on its trestles, a mast and a boom out over the wall, a block on the rope
    const cx2 = 31, cz2 = -24, R = 9, wy = 10.4;
    for (const s of [-1, 1]) {
      V.ring(R, 0.6, cx2 + s * 2.2, wy, cz2, wood, { yaw: Math.PI / 2, segments: 16 });
      for (let k = 0; k < 3; k++) V.box(0.55, 2 * R - 0.4, 0.55, cx2 + s * 2.2, wy, cz2, wood, { yaw: Math.PI / 2, rz: k * Math.PI / 3 });
    }
    for (let k = 0; k < 16; k++) { const a = k * TAU / 16; V.box(4.4, 0.45, 1.3, cx2, wy + Math.cos(a) * (R - 0.3), cz2 + Math.sin(a) * (R - 0.3), boards, { rx: a }); }
    V.cyl(0.8, 0.8, 9, cx2, wy, cz2, IRONW, 8, { rz: Math.PI / 2 });
    for (const x of [cx2 - 3.6, cx2 + 3.6]) for (const s of [-1, 1]) V.beam([x, 0, cz2 + s * 5], [x, wy + 0.6, cz2], 1.1, wood);
    V.beam([cx2, 0, cz2 - 8], [cx2, 30, cz2 - 8], 1.6, wood);
    V.beam([cx2, 4, cz2 - 7.5], [12, 46, -31.5], 1.7, wood);
    V.beam([cx2, 30, cz2 - 8], [12.6, 45.6, -31.4], 0.3, 0xd8c08a, { mat: MAT.plain });
    V.cyl(1, 1, 0.8, 12.6, 45.6, -31.4, IRONW, 8, { rz: Math.PI / 2 });
    V.beam([cx2, wy, cz2], [12.6, 45, -31.4], 0.22, 0xd8c08a, { mat: MAT.plain });
    V.beam([12.6, 45, -31.4], [12.6, 28.6, -31.4], 0.22, 0xd8c08a, { mat: MAT.plain });
    for (const s of [-1, 1]) V.beam([12.6, 28.6, -31.4], [12.6 + s * 1.6, 27.2, -31.4], 0.18, 0xd8c08a, { mat: MAT.plain });
    V.box(4, 2.6, 3, 12.6, 25.9, -31.4, PALE, { mat: MAT.stone, hull: true });
    // cut stone stacked ready
    for (const [x, y, z] of [[33, 1.3, -11], [36.8, 1.3, -11], [33, 1.3, -7.4], [36.8, 1.3, -7.4], [34.9, 3.9, -9.2]]) V.box(3.6, 2.6, 3.4, x, y, z, (x + z) % 2 ? PALE : ASHLAR, { mat: MAT.stone, hull: y < 2 && x < 34 && z < -10 });
  },

  engine(P, o) {
    // a smithy: ashlar walls under a steep roof, the forge glowing in its arched bay, the anvil before it,
    // the quench tub, tongs on the wall, a horseshoe sign; the great chimney smokes; a water wheel at the
    // east gable works the bellows
    const { V, c, tile, cap } = ctx(P, o, "medieval");
    const wood = c.trim, cx = -8, W = 28, zF = -18, D = 23, cz = -29.5, H = 16;
    P.box(W, H, D, cx, H / 2, cz, ASHLAR, { mat: MAT.stone, uv: UV.stone, lines: true });
    V.box(W + 1, 1.4, D + 1, cx, 0.7, cz, ASHLAR_DK, { mat: MAT.stone });
    V.gable({ w: W, d: D, y0: H, y1: H + 15, ovr: 1.6, side: 1.2, th: 1.4, col: tile, wall: PALE, x: cx, z: cz, hull: true, ridgeCap: cap });
    // the forge bay: dark under a voussoir arch, the hearth's embers and flames, a hood
    const fx = -11;
    V.box(10, 9.5, 0.4, fx, 4.75, zF + 0.2, 0x2a2220);
    V.profile(arch(5, 0, 6), 0.4, fx, 9.5, zF + 0.2, 0x2a2220);
    V.ring(5.5, 0.85, fx, 9.5, zF + 0.5, PALE, { arc: Math.PI, segments: 8 });
    for (const s of [-1, 1]) V.box(1.3, 9.5, 1, fx + s * 5.6, 4.75, zF + 0.5, PALE);
    V.box(7, 2.6, 0.6, fx, 1.3, zF + 0.6, ASHLAR_DK);
    V.light(5.4, 1.2, 0.5, fx, 3, zF + 0.7, 0xff7a2a, 4);
    V.flame(fx - 1, 3.2, zF + 0.8, 1.2, 3.2, 0xffa548, 0.4);
    V.flame(fx + 1.2, 3.2, zF + 0.8, 0.9, 2.4, 0xef7137, -0.5);
    V.profile([[-3.4, 0], [3.4, 0], [1.6, 5], [-1.6, 5]], 0.5, fx, 5.2, zF + 0.5, 0x3a3230);
    // the anvil on its stump, the quench tub, the tool rail, a shuttered window
    V.cyl(1.7, 2, 4.4, fx, 2.2, -13.6, TIMBER, 8, { mat: MAT.bark });
    V.box(4, 1.3, 1.7, fx, 5, -13.6, IRONW, { hull: true });
    V.box(2, 1, 1.2, fx, 4, -13.6, IRONW);
    V.cone(0.7, 2.2, fx - 3, 5.1, -13.6, IRONW, 6, { rz: Math.PI / 2 });
    V.box(0.5, 0.5, 3, fx + 1, 5.9, -13.4, TIMBER_LT, { yaw: 0.5 });
    V.cyl(2.2, 2, 2.6, -2.6, 1.3, -15.6, TIMBER_LT, 10, { mat: MAT.wood });
    for (const y of [0.6, 2]) V.cyl(2.25, 2.25, 0.3, -2.6, y, -15.6, IRONW, 10);
    V.cyl(1.9, 1.9, 0.2, -2.6, 2.55, -15.6, 0x4f8a9a, 10);
    V.box(7, 0.6, 0.6, 1.8, 12.6, zF + 0.4, TIMBER);
    for (const [x, h] of [[-0.6, 3.6], [0.8, 3], [2.2, 3.8], [3.8, 2.6]]) V.box(0.4, h, 0.3, x, 12.3 - h / 2, zF + 0.75, IRONW);
    V.box(1.6, 1.2, 0.4, 3.8, 9.4, zF + 0.8, IRONW);
    win(V, 1.8, 5.6, zF, 3.4, 3.8, TIMBER, GLASS_WARM, { bars: 1, rows: 1 });
    win(V, -4, 7, cz - D / 2, 3.4, 3.8, TIMBER, GLASS_WARM, { yaw: Math.PI, bars: 1, rows: 1 });
    for (const s of [-1, 1]) V.box(1.8, 4.6, 0.4, 1.8 + s * 2.9, 5.6, zF + 0.7, mix(wood, TIMBER_LT, 0.3), { yaw: -s * 0.5 });
    // the horseshoe sign on a bracket off the corner
    const sx = cx - W / 2 + 0.4;
    V.beam([sx, 13.4, zF], [sx, 13.4, zF + 4.6], 0.5, IRONW, { mat: MAT.plain });
    V.beam([sx, 13.4, zF + 3.6], [sx, 12.2, zF + 3.6], 0.2, IRONW, { mat: MAT.plain });
    V.ring(1.6, 0.42, sx, 10.6, zF + 3.6, GILT_M, { arc: Math.PI * 1.35, rz: -1.17 * Math.PI, yaw: Math.PI / 2, segments: 9 });
    // the chimney
    V.box(5, 46, 5, -18.2, 23, -32.6, ASHLAR, { mat: MAT.stone, hull: true });
    V.box(6, 1.2, 6, -18.2, 46.6, -32.6, PALE);
    P.smoke(-18.2, 48, -32.6);
    // the water wheel, its flume and race
    const wx = 9.6, wy = 11, wz = -29;
    waterWheel(V, wx, wy, wz, 10, TIMBER, TIMBER_LT, { width: 2.8, n: 12 });
    V.cyl(1, 1, 6, wx - 2.6, wy, wz, IRONW, 8, { rz: Math.PI / 2 });
    V.box(3, 1.5, 13, wx, 25, -38, TIMBER_LT, { mat: MAT.wood, hull: true });
    V.box(2.2, 0.3, 13, wx, 25.8, -38, 0x5f8f9a, { mat: MAT.pond });
    V.box(2.2, 3.2, 0.4, wx, 23.4, -31.6, 0xcfe2e6);
    for (const s of [-1, 1]) V.box(0.9, 24.4, 0.9, wx + s * 1.2, 12.2, -43.6, TIMBER);
    V.box(4.6, 0.4, 25, wx, 0.25, wz, 0x5f8f9a, { mat: MAT.pond });
    V.box(0.8, 1.4, 25, wx + 2.7, 0.7, wz, ASHLAR_DK, { mat: MAT.stone });
  },

  library(P, o) {
    // a scriptorium: an ashlar hall with buttresses and lancet windows lit for the copyists, a pointed
    // porch, a stair turret with a conical roof, a rose window in the gable; outside, the great book open
    // on its stone lectern, chained, and old tomes piled by it
    const { V, c, tile, cap } = ctx(P, o, "medieval");
    const wood = c.trim, cx = -4, W = 32, zF = -22, D = 18, cz = -31, H = 18;
    V.box(W + 1, 1.6, D + 1, cx, 0.8, cz, ASHLAR_DK, { mat: MAT.stone });
    P.box(W, H, D, cx, H / 2, cz, ASHLAR, { mat: MAT.stone, uv: UV.stone, lines: true });
    V.gable({ w: W, d: D, y0: H, y1: H + 12, ovr: 1.6, side: 1.2, th: 1.4, col: tile, wall: PALE, x: cx, z: cz, hull: true, ridgeCap: cap });
    for (const x of [-19.4, -9.2, 1.8]) {
      V.box(2.2, 13, 2.4, x, 6.5, zF + 1.1, ASHLAR_DK, { mat: MAT.stone });
      V.box(2.4, 1, 2.8, x, 13.3, zF + 0.9, PALE, { rx: 0.5 });
    }
    for (const x of [-14.3, 6.3]) lancet(V, P, x, 5, zF, 3.6, 7.6, TIMBER, GLASS_WARM);
    for (const x of [-12, 2]) win(V, x, 9.6, cz - D / 2, 3, 6.4, TIMBER, GLASS_WARM, { yaw: Math.PI, rows: 1 });
    // the porch and its pointed door
    V.box(9, 11, 4, -4, 5.5, zF + 2, ASHLAR, { mat: MAT.stone, hull: true });
    V.profile(arch(2.6, 5.4, 5, 0.3), 0.5, -4, 0, zF + 4.15, 0x4a3628);
    V.ring(3.1, 0.55, -4, 5.4, zF + 4.3, PALE, { arc: Math.PI, segments: 6 });
    V.gable({ w: 4.6, d: 10.4, y0: 11, y1: 15.6, ovr: 0.8, side: 0.6, th: 1, col: tile, wall: PALE, x: -4, z: zF + 2.2, yaw: Math.PI / 2 });
    // the rose window in the west gable
    glassDisc(P, 2.6, cx - W / 2 - 0.25, H + 4.6, cz, -Math.PI / 2, GLASS_WARM, 1, 12);
    V.ring(2.8, 0.45, cx - W / 2 - 0.3, H + 4.6, cz, PALE, { yaw: Math.PI / 2, segments: 12 });
    // the stair turret
    const tx = 12.6, tz = -23;
    V.cyl(4.2, 4.5, 30, tx, 15, tz, ASHLAR, 12, { mat: MAT.stone, hull: true });
    V.cyl(4.6, 4.6, 1, tx, 29.6, tz, PALE, 12);
    V.cone(5.4, 11, tx, 35.6, tz, tile, 12, { mat: MAT.roof, hull: true });
    V.cyl(0.2, 0.2, 3, tx, 42.4, tz, IRONW, 4);
    V.profile([[0, 0], [2.6, 0.7], [0, 1.4]], 0.15, tx + 0.1, 42.6, tz, c.accent);
    for (const [a, y] of [[0.3, 12], [0.3, 22.5], [-0.5, 17]]) V.pane(1, 3.2, tx + Math.sin(a) * 4.5, y, tz + Math.cos(a) * 4.5, GLASS_WARM, 1, a);
    // the great book open on its lectern, chained to it; tomes piled beside
    const bx = 27, bz = -24;
    V.box(4.2, 1.2, 4.2, bx, 0.6, bz, ASHLAR_DK, { mat: MAT.stone });
    V.box(2.4, 9, 2.4, bx, 5.4, bz, PALE, { mat: MAT.stone, hull: true });
    V.box(12.4, 1.2, 9, bx, 10.6, bz, TIMBER, { rx: 0.32, hull: true });
    for (const s of [-1, 1]) {
      V.box(5.9, 0.8, 7.9, bx + s * 3, 11.6, bz, mix(c.accent, 0x000000, 0.2), { rx: 0.32, rz: s * 0.08 });
      V.box(5.4, 1.1, 7.2, bx + s * 2.8, 12.3, bz, 0xf3e8cc, { rx: 0.32, rz: s * 0.12 });
      for (const t of [-1.6, 0, 1.6]) V.box(3.6, 0.1, 0.25, bx + s * 2.8, 12.92 - t * Math.sin(0.32) + s * 0.05, bz + t * Math.cos(0.32), 0xa48f6c, { rx: 0.32, rz: s * 0.12 });
    }
    V.box(0.5, 0.15, 6, bx + 0.2, 12.9, bz + 0.4, 0xb3322b, { rx: 0.32 });
    V.beam([bx - 5.8, 11.4, bz + 1.4], [bx - 1.4, 5.2, bz + 1.4], 0.3, IRONW, { mat: MAT.plain });
    for (const [x, y, w, d, col, yaw] of [[34.4, 1, 5.6, 7, BOOKS[0], 0.1], [34.6, 2.9, 5, 6.4, BOOKS[3], -0.2], [34.2, 4.6, 4.6, 6, BOOKS[1], 0.3]]) {
      V.box(w, 1.9, d, x, y, -21, col, { yaw, hull: y < 2 });
      V.box(w - 0.6, 1.5, d + 0.1, x + 0.2, y, -21, 0xeee2c4, { yaw });
    }
    cushions(P, c.accent);
  },

  observatory(P, o) {
    // the astronomer's tower: a round ashlar keep with a crenellated top, a gilt armillary sphere on the
    // roof platform, a stair turret with a pennant, arrow-slit windows lit at night
    const { V, c, tile } = ctx(P, o, "medieval");
    const tx = 1.5, tz = -32, R = 12, TH = 30;
    V.cyl(R - 0.5, R, TH, tx, TH / 2, tz, ASHLAR, 14, { mat: MAT.stone, hull: true });
    V.cyl(R + 0.4, R + 0.6, 1.6, tx, 0.8, tz, ASHLAR_DK, 14, { mat: MAT.stone });
    V.cyl(R - 0.1, R - 0.1, 1, tx, 15, tz, PALE, 14);
    V.cyl(R + 0.9, R - 0.4, 2.2, tx, TH + 0.6, tz, PALE, 14, { mat: MAT.stone });
    merlonRing(V, tx, TH + 3, tz, R + 0.3, 10, ASHLAR);
    // the armillary sphere on its pedestal
    V.cyl(1.4, 2.4, 5, tx, TH + 2.5, tz, PALE, 8);
    V.cyl(0.5, 0.5, 2.6, tx, TH + 5.6, tz, GILT_M, 6);
    armillary(V, tx, TH + 13, tz, 6.4, GILT_M, BRONZE_M, { yaw: 0.45, lat: 0.85 });
    // windows up the tower, the stair turret beside it, its door, its pennant
    for (const [a, y] of [[0.35, 9], [-0.6, 20], [0.75, 24], [0.05, 26], [Math.PI, 14], [2.4, 22]]) {
      const s = Math.sin(a), co = Math.cos(a);
      V.box(2.2, 5, 0.6, tx + s * (R - 0.35), y, tz + co * (R - 0.35), PALE, { yaw: a });
      V.pane(1, 3.6, tx + s * (R + 0.05), y, tz + co * (R + 0.05), GLASS_WARM, 1, a);
    }
    const sx = -9.6, sz = -22;
    V.cyl(3.9, 4.2, 36, sx, 18, sz, ASHLAR, 10, { mat: MAT.stone, hull: true });
    V.cyl(4.4, 4.4, 1, sx, 36.2, sz, PALE, 10);
    V.cone(5, 10, sx, 41.6, sz, tile, 10, { mat: MAT.roof, hull: true });
    V.cyl(0.2, 0.2, 4, sx, 48.4, sz, IRONW, 4);
    V.profile([[0, 0], [3.4, 0.8], [0, 1.6]], 0.15, sx + 0.1, 48.6, sz, c.accent);
    V.profile(arch(1.8, 4.8, 5), 0.5, sx, 0, sz + 4.05, 0x4a3628);
    V.box(4.4, 0.7, 0.8, sx, 7.1, sz + 4, PALE);
    for (const y of [14, 26]) V.pane(0.9, 3, sx, y, sz + 4.3, GLASS_WARM, 1);
    // a herald on the keep's face, its star picked out in gilt
    const hz = tz + Math.sqrt(R * R - 4.5 * 4.5) - 0.1;
    herald(V, tx + 4.5, 19, hz + 0.35, 4.6, 9, c.accent);
    P.star(1.1, tx + 4.5, 20.2, hz + 0.75, GILT_M);
  },

  radioHut(P, o) {
    // a messengers' lodge with the post horn hung out, and beside it a tall beacon tower: its fire basket
    // burns (and smokes) on the battlements, pigeons nest in its holes and perch on the parapet
    const { V, c, tile, cap } = ctx(P, o, "medieval");
    const wood = c.trim, cx = -7.5, W = 20, zF = -18, D = 14, cz = -25;
    P.box(W, 8, D, cx, 4, cz, ASHLAR, { mat: MAT.stone, uv: UV.stone, lines: true });
    P.box(W, 8, D, cx, 12, cz, c.wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.box(W + 0.6, 1, D + 0.6, cx, 8, cz, wood, { hull: true });
    for (const x of [-17, -11, -4, 2]) V.box(1.1, 8, 0.6, x, 12, zF + 0.3, wood);
    for (const s of [-1, 1]) V.beam([cx + s * 9, 8.6, zF + 0.3], [cx + s * 6.6, 15.4, zF + 0.3], 0.8, wood);
    V.gable({ w: W, d: D, y0: 16, y1: 25, ovr: 1.6, side: 1, th: 1.3, col: tile, wall: c.wall, x: cx, z: cz, hull: true, ridgeCap: cap });
    V.box(5.2, 7.6, 0.5, -2.6, 3.8, zF + 0.25, PALE);
    V.box(4, 6.8, 0.5, -2.6, 3.6, zF + 0.6, mix(wood, 0x000000, 0.2), { mat: MAT.wood });
    win(V, -12, 4.6, zF, 3.2, 3.4, TIMBER, GLASS_WARM, { bars: 1 });
    for (const x of [-14, -7.5]) win(V, x, 12.2, zF, 2.8, 3.6, TIMBER, GLASS_WARM, { bars: 0, rows: 1 });
    win(V, -10, 12.2, cz - D / 2, 2.8, 3.6, TIMBER, GLASS_WARM, { yaw: Math.PI, bars: 0, rows: 1 });
    // the post horn hung on its bracket off the corner
    V.beam([2.4, 13, zF], [2.4, 13, zF + 3.4], 0.5, IRONW, { mat: MAT.plain });
    V.beam([2.4, 13, zF + 2.4], [2.4, 11.8, zF + 2.4], 0.2, IRONW, { mat: MAT.plain });
    V.ring(1.3, 0.35, 2.4, 10.5, zF + 2.4, GILT_M, { yaw: Math.PI / 2, segments: 10 });
    V.cone(0.8, 2, 2.4, 9.3, zF + 1.2, GILT_M, 8, { rx: -Math.PI / 2 });
    // the beacon tower
    const bx = 22.5, bz = -26, BH = 70, s0 = 11, s1 = 9;
    const half = (y) => s0 / 2 - (s0 - s1) / 2 * y / BH;
    V.cyl(s1 / Math.SQRT2, s0 / Math.SQRT2, BH, bx, BH / 2, bz, ASHLAR, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    V.box(s1 + 2, 1.4, s1 + 2, bx, BH + 0.7, bz, PALE, { mat: MAT.stone });
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) V.box(2, 2.6, 2, bx + i * (s1 / 2 + 0.3), BH + 2.7, bz + j * (s1 / 2 + 0.3), ASHLAR, { mat: MAT.stone });
    V.cyl(0.45, 0.45, 3, bx, BH + 2.9, bz, IRONW, 6);
    V.cyl(3, 1.8, 2.6, bx, BH + 5.4, bz, IRONW, 8, { hull: true });
    V.ring(3, 0.3, bx, BH + 6.6, bz, IRONW, { rx: Math.PI / 2, segments: 8 });
    V.flame(bx, BH + 6.2, bz, 2.4, 7.4, 0xffa548, 0.5);
    V.flame(bx - 1.2, BH + 6.2, bz + 0.6, 1.4, 5, 0xef7137, -0.6);
    P.smoke(bx, BH + 13, bz);
    V.profile(arch(1.8, 4.4, 5), 0.5, bx, 0, bz + s0 / 2 + 0.05, 0x4a3628);
    for (const y of [22, 40, 55]) V.pane(0.9, 3.4, bx, y, bz + half(y) + 0.12, GLASS_WARM, 1);
    herald(V, bx, 30, bz + half(30) + 0.35, 5, 11, c.accent);
    for (const x of [-2.4, 0, 2.4]) V.box(1.1, 1.1, 0.3, bx + x, 62.5, bz + half(62.5) + 0.1, 0x2a2624);
    for (const [x, z, yaw] of [[-4.8, 4.8, 0.3], [0, 4.8, -0.4], [4.8, 0, 1.4]]) {
      V.orb(0.8, 0.7, 1.1, bx + x, BH + 4.5, bz + z, 0xe6e4e0, { yaw, segments: 6, rows: 3 });
      V.orb(0.45, 0.45, 0.45, bx + x + Math.sin(yaw) * 0.8, BH + 5.3, bz + z + Math.cos(yaw) * 0.8, 0xc9c8cc, { segments: 5, rows: 3 });
    }
  },

  guild(P, o) {
    // the guildhall: an open arcade of three round arches below (a lamp in each), the timber-framed hall
    // jettied above, heraldic banners on the piers, torches at the middle arch, a belfry with its bell
    // and a slate spire on the ridge
    const { V, c, tile, cap } = ctx(P, o, "medieval");
    const wood = c.trim, W = 42, zF = -20, D = 21, cz = -30.5, G = 12;
    V.box(W + 1, 1.2, D + 1, 0, 0.6, cz, ASHLAR_DK, { mat: MAT.stone });
    P.box(W, G, D, 0, G / 2, cz, ASHLAR, { mat: MAT.stone, uv: UV.stone, lines: true });
    for (const x of [-13, 0, 13]) {
      V.box(8, 7, 0.4, x, 3.5, zF + 0.2, 0x2f2a28);
      V.profile(arch(4, 0, 6), 0.4, x, 7, zF + 0.2, 0x2f2a28);
      V.ring(4.5, 0.9, x, 7, zF + 0.5, PALE, { arc: Math.PI, segments: 8 });
      for (const s of [-1, 1]) V.box(1.3, 7, 1, x + s * 4.6, 3.5, zF + 0.5, PALE);
      V.light(1.2, 1.6, 1.2, x, 8.4, zF + 0.6, 0xf2c27a, 2);
    }
    const jz = cz + 0.9, jd = D + 1.8, zU = jz + jd / 2, U = 12, y0 = G + 1.4 + U;
    V.box(W + 0.6, 1.4, jd + 0.2, 0, G + 0.7, jz, wood, { hull: true });
    P.box(W, U, jd, 0, G + 1.4 + U / 2, jz, c.wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-20.6, -10.5, 0, 10.5, 20.6]) V.box(1.2, U, 0.6, x, G + 1.4 + U / 2, zU + 0.3, wood);
    for (const y of [G + 3.6, y0 - 0.5]) V.box(W, 0.9, 0.6, 0, y, zU + 0.3, wood);
    for (const x of [-15.5, -5.25, 5.25, 15.5]) win(V, x, G + 8.6, zU, 4, 5, TIMBER, GLASS_WARM, { rows: 1 });
    for (const x of [-10.5, 10.5]) win(V, x, G + 8.6, jz - jd / 2, 4, 5, TIMBER, GLASS_WARM, { yaw: Math.PI, rows: 1 });
    V.gable({ w: W, d: jd, y0, y1: y0 + 15.6, ovr: 1.8, side: 1.2, th: 1.4, col: tile, wall: c.wall, z: jz, hull: true, ridgeCap: cap });
    // banners on the outer piers, torches by the middle arch
    for (const s of [-1, 1]) {
      herald(V, s * 19.4, 6.8, zF + 0.55, 3.2, 7, c.accent);
      torch(V, s * 6.2, 8, zF + 0.2);
    }
    // the belfry and spire
    const by = y0 + 14, bz = jz;
    V.box(7, 1, 7, 0, by, bz, wood, { hull: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.box(1, 8, 1, sx * 2.9, by + 4.5, bz + sz * 2.9, wood);
    for (const s of [-1, 1]) for (const y of [by + 5, by + 6.6]) V.box(5, 0.5, 0.4, 0, y, bz + s * 2.9, wood, { rx: s * 0.4 });
    V.cyl(1.2, 2, 2.6, 0, by + 4, bz, BRONZE_M, 10);
    V.cyl(2.1, 2.1, 0.4, 0, by + 2.7, bz, GILT_M, 10);
    V.box(7.6, 0.8, 7.6, 0, by + 8.9, bz, wood);
    V.cyl(0, 5, 10, 0, by + 14.2, bz, tile, 4, { yaw: Math.PI / 4, mat: MAT.roof, hull: true });
    V.orb(0.6, 0.6, 0.6, 0, by + 19.6, bz, GILT_M, { segments: 6, rows: 3 });
  },
};

// ---------------------------------------------------------------- 和風町屋 wafu

const VERM = 0xd24a2e, BLACK = 0x2a2530, W_STONE = 0xbab5ab, W_STONE_DK = 0x8f8a84, W_PAPER = 0xf6ecd6, BAMBOO = 0x9fae5c;
const STRAW = 0xc9a660, W_IRON = 0x34343a, BRONZE = 0x6e5a3a, W_WARM = 0xffd28a, CHAR = 0x3a3236, SHOJI = 0xf3e3c0;

/** a ridge with its end tiles (鬼瓦) raised, along x after yaw (wafu.js) */
function ridge(V, len, x, y, z, col, yaw = 0, k = 1) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  V.box(len, 1.5 * k, 1.6 * k, x, y, z, col, { yaw });
  for (const s of [-1, 1]) V.box(1.6 * k, 3 * k, 2 * k, x + cs * s * len / 2, y + 0.8 * k, z - sn * s * len / 2, col, { yaw });
}
/** a red paper lantern (提灯): glowing, black caps */
function chochin(V, x, y, z, r = 1.6) {
  V.orb(r, r * 1.25, r, x, y, z, 0xe24234, { lit: 4, segments: 6, rows: 4 });
  for (const s of [-1, 1]) V.box(r * 1.05, 0.5, r * 1.05, x, y + s * r * 1.25, z, BLACK);
}
/** a noren: n cloth panels hanging from a rod in a doorway facing +z, a white crest on the middle ones */
function noren(V, x, y, z, w, h, n, col) {
  V.box(w + 1, 0.4, 0.4, x, y + 0.2, z, BAMBOO);
  const pw = w / n;
  for (let i = 0; i < n; i++) {
    const px = x - w / 2 + pw * (i + 0.5);
    V.box(pw - 0.3, h, 0.2, px, y - h / 2, z + 0.1, col);
    if (n > 1 && (i === Math.floor((n - 1) / 2) || i === Math.ceil((n - 1) / 2))) V.disc(Math.min(1.1, pw * 0.3), px + (i < n / 2 ? pw * 0.18 : -pw * 0.18) * (n % 2 ? 0 : 1), y - h * 0.4, z + 0.22, W_PAPER, 10);
  }
}

const wafu = {
  yard(P, o) {
    // 材木屋: a two-storey 町屋 workshop, its shop front open under the 庇 and the noren, a low bench
    // and saws inside, mushiko windows above; timber stood up against a rack under a lean-to; a log on
    // the sawhorses with the big saw (大鋸) in the cut
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, woodL = mix(wood, 0xc8a27a, 0.4), pl = c.wall, cx = -15, W = 26, zF = -18, D = 16, cz = -26;
    V.box(W + 0.6, 0.8, D + 0.6, cx, 0.4, cz, W_STONE_DK, { mat: MAT.stone });
    P.box(W, 12, 1, cx, 6.8, zF - D + 0.5, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) P.box(1, 12, D - 1, cx + s * (W / 2 - 0.5), 6.8, cz - 0.5, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-27.6, -21.4, -15, -8.6, -2.4]) V.box(1.2, 12, 1.2, x, 6.8, zF + 0.4, wood, { hull: true });
    V.box(W + 0.4, 1.2, 1.4, cx, 12.6, zF + 0.4, wood);
    P.box(W, 8, D, cx, 17.2, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.box(W + 0.6, 0.9, D + 0.6, cx, 13.3, cz, wood);
    V.box(W + 2, 0.8, 4.6, cx, 13.9, zF + 1.8, tile, { rx: 0.3, mat: MAT.roof, hull: true });
    for (const x of [-21, -9]) {
      V.box(6.2, 3.6, 0.4, x, 17.4, zF + 0.1, BLACK);
      V.pane(5, 2.6, x, 17.4, zF + 0.35, W_WARM, 1);
      for (let i = 0; i < 4; i++) V.box(0.7, 2.8, 0.7, x - 1.9 + i * 1.27, 17.4, zF + 0.45, pl);
    }
    win(V, cx, 17.4, zF - D, 6, 2.6, wood, W_WARM, { yaw: Math.PI, bars: 4 });
    win(V, cx - 5, 7, zF - D, 4, 3.2, wood, SHOJI, { yaw: Math.PI, bars: 2 });
    V.gable({ w: W, d: D, y0: 21.2, y1: 28, ovr: 2, side: 1.4, th: 1.3, col: tile, wall: pl, x: cx, z: cz, hull: true });
    ridge(V, W + 3, cx, 28.9, cz, cap);
    // inside: the floor, a low bench with a plane and an ink pot, saws on the back wall
    V.box(W - 2, 0.3, D - 2, cx, 0.95, cz, 0x6e5e4c);
    V.box(12, 1, 4.6, cx, 4.2, -29, woodL, { mat: MAT.wood });
    for (const x of [-20.4, -9.6]) V.box(1, 3.4, 4, x, 2.4, -29, wood);
    V.box(2.6, 1, 1.4, -17, 5.2, -28.8, woodL);
    V.box(1.4, 1.2, 1.2, -12, 5.3, -29.4, BLACK);
    for (const [x, w] of [[-20, 5], [-11, 4]]) {
      V.box(w, 2.4, 0.2, x, 9.6, zF - D + 1.1, 0xb9c0c8);
      V.box(0.6, 3, 0.4, x + w / 2 + 0.3, 10.4, zF - D + 1.15, wood);
    }
    noren(V, cx, 12, zF + 1.2, W - 2.4, 4.6, 4, c.accent);
    chochin(V, -1.2, 9.6, zF + 1.6, 1.3);
    // the timber rack under its lean-to
    const rx0 = 6, rx1 = 32, rz = -33;
    for (const x of [rx0, (rx0 + rx1) / 2, rx1]) V.box(1.2, 28, 1.2, x, 14, rz, wood, { hull: true });
    for (const y of [8, 24]) V.box(rx1 - rx0 + 1, 1, 1.2, (rx0 + rx1) / 2, y, rz, wood);
    V.box(rx1 - rx0 + 3, 0.9, 8.4, (rx0 + rx1) / 2, 29, rz + 1.6, tile, { rx: 0.32, mat: MAT.roof, hull: true });
    const tints = [0xd9b88a, 0xc89e6e, 0xe3c79c, 0xb88a5a];
    for (let i = 0; i < 12; i++) {
      const x = rx0 + 1.6 + i * 2.1, len = 25 + ((i * 7) % 5) * 1.2, t = 0.15 + (i % 3) * 0.025;
      const z0 = rz + 1.2 + 24 * Math.tan(t);
      V.beam([x, 0, z0], [x, len * Math.cos(t), z0 - len * Math.sin(t)], 1.5, tints[i % 4], { mat: MAT.wood, hull: i % 4 === 0 });
    }
    // the log on two sawhorses, the big saw standing in its cut
    for (const x of [18, 26]) for (const s of [-1, 1]) V.beam([x, 0, -12 + s * 2.4], [x, 6.6, -12 - s * 0.6], 0.8, woodL);
    V.cyl(1.8, 1.8, 13, 22, 7.6, -12, 0xc49a68, 8, { rz: Math.PI / 2, mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) V.disc(1.75, 22 + s * 6.52, 7.6, -12, 0xe6c894, 8, { yaw: s * Math.PI / 2 });
    V.box(0.25, 4, 6.4, 23.4, 9.6, -12.4, 0xb9c0c8, { rx: 0.1 });
    V.box(0.6, 0.6, 3, 23.4, 11.9, -16, wood);
  },

  engine(P, o) {
    // 鍛冶屋: charred boards below and plaster above, the forge glowing in the open bay with its box
    // bellows and the anvil, a raised smoke vent (越屋根) smoking along the ridge, charcoal bales under the
    // lean-to, a water tub by the door, a lattice window
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, woodL = mix(wood, 0xc8a27a, 0.4), pl = c.wall, cx = -6, W = 28, zF = -20, D = 21, cz = -30.5, H = 15;
    V.box(W + 0.6, 0.8, D + 0.6, cx, 0.4, cz, W_STONE_DK, { mat: MAT.stone });
    P.box(W, H, 1, cx, 0.8 + H / 2, zF - D + 0.5, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) {
      P.box(1, H, D - 2, cx + s * (W / 2 - 0.5), 0.8 + H / 2, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
      V.box(0.4, 6, D - 1, cx + s * (W / 2 + 0.2), 3.8, cz, CHAR, { mat: MAT.wood });
    }
    for (const [x0, x1] of [[-20, -17], [-3, 8]]) {
      P.box(x1 - x0, H, 1, (x0 + x1) / 2, 0.8 + H / 2, zF - 0.5, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
      V.box(x1 - x0, 6, 0.4, (x0 + x1) / 2, 3.8, zF + 0.2, CHAR, { mat: MAT.wood });
    }
    P.box(14, 4.4, 1, -10, H - 1.4, zF - 0.5, pl, { mat: MAT.wall, uv: UV.wall });
    for (const x of [-19.8, -17, -3, 7.8]) V.box(1.2, H, 1.2, x, 0.8 + H / 2, zF + 0.1, wood, { hull: true });
    V.box(W + 0.4, 1, 1.2, cx, H + 0.3, zF + 0.1, wood);
    V.gable({ w: W, d: D, y0: H + 0.8, y1: H + 10, ovr: 2, side: 1.4, th: 1.3, col: tile, wall: pl, x: cx, z: cz, hull: true });
    ridge(V, W + 2, cx, H + 10.9, cz, cap);
    // the smoke vent astride the ridge
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.box(0.8, 3.4, 0.8, cx + sx * 7.6, H + 12.7, cz + sz * 2.2, wood);
    V.light(16, 2.6, 4.4, cx, H + 12.8, cz, 0x4a2a20, 4);
    V.gable({ w: 16, d: 6, y0: H + 14.4, y1: H + 17, ovr: 1.2, side: 0.8, th: 1, col: tile, x: cx, z: cz, hull: true });
    ridge(V, 17.6, cx, H + 17.7, cz, cap, 0, 0.7);
    P.smoke(cx - 3, H + 15.6, cz);
    // inside the bay: the earth floor, the clay hearth with its coals near the door, the box bellows,
    // the anvil; the forge's glow shows in the vent above at night
    V.box(W - 2, 0.2, D - 2, cx, 0.9, cz, 0x6e5e4c);
    V.box(6.4, 4.4, 4.6, -13.4, 3, -25.4, 0x8a6a4a, { mat: MAT.stone, hull: true });
    V.light(4.2, 1, 2.8, -13.4, 5.6, -25.2, 0xff7a2a, 4);
    V.flame(-14, 5.8, -24.8, 1.1, 2.6, 0xffa548, 0.4);
    V.flame(-12.6, 5.8, -25.4, 0.8, 2, 0xef7137, -0.4);
    V.box(4, 9, 3.4, -13.4, 11.4, -26.4, 0x6e5a48);
    V.box(4.6, 3.4, 3, -7.4, 2.6, -26, woodL, { mat: MAT.wood });
    V.box(0.5, 0.5, 4, -7.4, 3.4, -23.8, wood);
    V.box(2.6, 3.4, 2.6, -8.6, 2.5, -22.4, woodL, { mat: MAT.wood });
    V.box(3.6, 1.2, 1.8, -8.6, 4.8, -22.4, W_IRON);
    noren(V, -10, H - 3.6, zF + 0.8, 13, 2.4, 3, c.accent);
    // the lattice window on the right, lit at night
    V.box(7.6, 4, 0.4, 2.6, 9.4, zF + 0.2, wood);
    V.pane(6.8, 3.2, 2.6, 9.4, zF + 0.45, W_WARM, 1);
    for (let i = 0; i < 6; i++) V.box(0.45, 3.4, 0.45, -0.3 + i * 1.16, 9.4, zF + 0.6, wood);
    win(V, cx + 2, 9.6, zF - D, 7, 3, wood, W_WARM, { yaw: Math.PI, bars: 5 });
    // the charcoal lean-to on the east side, the water tub
    V.box(9.4, 0.9, 15.4, 12.4, 11.4, -31, tile, { rz: -0.42, mat: MAT.roof, hull: true });
    for (const z of [-37.6, -24.4]) V.box(1, 9.6, 1, 16, 4.8, z, wood);
    for (const [x, y, z] of [[10.6, 2.6, -34], [10.6, 2.6, -29.6], [14.2, 2.6, -32], [12.4, 5.8, -32], [14.2, 2.6, -27.6]]) V.cyl(1.7, 1.7, 4, x, y, z, STRAW, 8, { rx: Math.PI / 2, mat: MAT.wood });
    V.cyl(2, 1.8, 2.8, 4.6, 1.4, -17.6, woodL, 10, { mat: MAT.wood });
    for (const y of [0.6, 2.1]) V.cyl(2.05, 2.05, 0.3, 4.6, y, -17.6, BLACK, 10);
    V.cyl(1.75, 1.75, 0.2, 4.6, 2.7, -17.6, 0x5b9fb0, 10);
    V.beam([4.6, 3.1, -17.6], [6.8, 4, -15.6], 0.3, woodL);
  },

  library(P, o) {
    // 文庫蔵 + 寺子屋: the books kept in a white kura (namako tiles below, a heavy roof on its own, the fire
    // doors open, the family crest in the gable), the reading room beside it with its shoji lit and the
    // veranda's low desks, open books and stacked 和本; a stone lantern in the garden
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, woodL = mix(wood, 0xc8a27a, 0.4), pl = c.wall;
    const kx = -11.5, kz = -33, KW = 16, KD = 17, KH = 20, kf = kz + KD / 2;
    V.box(KW + 1.2, 1.4, KD + 1.2, kx, 0.7, kz, W_STONE_DK, { mat: MAT.stone, hull: true });
    P.box(KW, KH, KD, kx, 1.4 + KH / 2, kz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    // namako: grey tiles in a white diagonal grid either side of the door and along the west wall
    const namako = (mx, mz, w, yaw = 0) => {
      const sn = Math.sin(yaw), cs = Math.cos(yaw), y0 = 2.2, y1 = 8.6, hw = w / 2 - 0.2;
      const at = (u, y, off) => [mx + cs * u + sn * off, y, mz - sn * u + cs * off];
      const [px, , pz] = at(0, 0, 0.15);
      V.box(w, 7, 0.3, px, 5.4, pz, 0x5a5c64, { yaw });
      // white joints at 45°, clipped to the panel
      for (let c0 = -hw - (y1 - y0); c0 < hw; c0 += 3.4) for (const s of [-1, 1]) {
        const ua = s > 0 ? c0 : -c0, ub = ua + s * (y1 - y0);
        const t0 = Math.max(0, s > 0 ? (-hw - ua) / (ub - ua) : (ua - hw) / (ua - ub)), t1 = Math.min(1, s > 0 ? (hw - ua) / (ub - ua) : (ua + hw) / (ua - ub));
        if (t1 - t0 < 0.12) continue;
        const p = (t) => at(ua + (ub - ua) * t, y0 + (y1 - y0) * t, 0.35);
        V.beam(p(t0), p(t1), 0.45, W_PAPER, { mat: MAT.plain });
      }
    };
    namako(-17, kf, 4.2);
    namako(-6, kf, 4.2);
    namako(kx - KW / 2, kz, KD - 1.2, -Math.PI / 2);
    V.box(5.2, 8, 0.3, kx, 5.4, kf + 0.15, 0x2a2224);
    for (const s of [-1, 1]) V.box(1.4, 8.4, 2.6, kx + s * 3.3, 5.6, kf + 1.2, pl, { mat: MAT.wall });
    V.box(8, 0.6, 2.2, kx, 10.4, kf + 0.9, tile, { rx: 0.3 });
    V.box(KW + 0.4, 0.7, KD + 0.4, kx, KH + 1.75, kz, BLACK);
    V.gable({ w: KD, d: KW, y0: KH + 2.1, y1: KH + 9, ovr: 0.9, side: 1.4, th: 1.8, col: tile, wall: pl, x: kx, z: kz, yaw: Math.PI / 2, hull: true });
    ridge(V, KD + 3, kx, KH + 10.1, kz, cap, Math.PI / 2);
    win(V, kx, 15, kf, 3, 3, pl, W_WARM, { bars: 1, t: 1.1 });
    win(V, kx, 15, kz - KD / 2, 3, 3, pl, W_WARM, { yaw: Math.PI, bars: 1, t: 1.1 });
    V.disc(1.8, kx, KH + 5.4, kf + 0.3, BLACK, 12);
    V.disc(1.1, kx, KH + 5.4, kf + 0.4, W_PAPER, 10);
    V.disc(0.5, kx, KH + 5.4, kf + 0.5, BLACK, 8);
    // the reading room: raised floor, shoji to the veranda, a hip roof, the veranda's desks and books
    const hx = 9.5, hz = -33;
    V.box(24, 2.4, 19, hx, 1.2, -30.9, W_STONE_DK, { mat: MAT.stone, hull: true });
    V.box(23.4, 0.5, 4.6, hx, 2.65, -23.7, woodL, { mat: MAT.wood });
    P.box(23, 9.6, 1, hx, 7.2, -39.5, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) P.box(1, 9.6, 13, hx + s * 11, 7.2, hz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (let i = 0; i < 5; i++) V.pane(4.4, 8, -2 + 2.3 + 4.6 * i, 7.1, -25.9, SHOJI, 1);
    for (const y of [4.8, 7, 9.2]) V.box(23, 0.35, 0.35, hx, y, -25.75, wood);
    for (let i = 0; i <= 5; i++) V.box(0.7, 9.6, 0.7, -2 + 4.6 * i, 7.2, -25.8, wood);
    for (const x of [-1.5, hx, 20.5]) V.box(1, 10, 1, x, 7.6, -21.8, wood);
    for (const x of [4, 15]) win(V, x, 7.6, -40, 5, 3.4, wood, SHOJI, { yaw: Math.PI, bars: 2 });
    V.hip({ w: 27, d: 22, y0: 12.6, y1: 19.5, ridge: 12, lift: 1.8, col: tile, fascia: wood, rows: 2, x: hx, z: -31, hull: true });
    ridge(V, 12.6, hx, 20.2, -31, cap);
    for (const x of [4, 15]) {
      V.box(5, 0.5, 2.6, x, 4.6, -23.4, woodL, { mat: MAT.wood });
      for (const s of [-1, 1]) V.box(0.4, 1.6, 2.4, x + s * 2.2, 3.7, -23.4, wood);
      for (const s of [-1, 1]) V.box(1.1, 0.2, 1.6, x + s * 0.6, 4.95, -23.3, W_PAPER, { rz: s * 0.12 });
      V.box(0.9, 0.4, 1.2, x + 1.9, 5, -23.6, BLACK);
    }
    for (const [x, n] of [[19.4, 5], [-0.2, 3]]) for (let i = 0; i < n; i++) V.box(2.8, 0.5, 2.1, x, 3.15 + i * 0.52, -23.4, i % 2 ? 0x2f466a : 0x3c5578, { yaw: (i % 3) * 0.08 });
    V.box(3.4, 1.2, 2.2, hx, 0.6, -20.4, W_STONE, { mat: MAT.stone });
    // the stone lantern in the garden
    const lx = 30, lz = -30;
    V.cyl(2.4, 2.8, 1.6, lx, 0.8, lz, W_STONE_DK, 6, { mat: MAT.stone });
    V.cyl(1, 1.3, 11, lx, 7.1, lz, W_STONE, 6, { mat: MAT.stone, hull: true });
    V.cyl(2.6, 1.6, 1.8, lx, 13.5, lz, W_STONE, 6);
    V.light(2.8, 3.4, 2.8, lx, 16.1, lz, W_WARM, 4);
    V.cyl(1, 3.6, 2.2, lx, 18.9, lz, W_STONE, 6, { hull: true });
    V.orb(0.9, 1.2, 0.9, lx, 20.6, lz, W_STONE, { segments: 6, rows: 3 });
    cushions(P, c.accent);
  },

  observatory(P, o) {
    // 天文台 after the Edo star platforms: a battered stone platform climbed by a stair across its face,
    // a railing round the top, the bronze 渾天儀 on its pedestal, the watchers' hut under a little kawara
    // roof, a 吹き流し streaming from a pole to read the wind
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, woodL = mix(wood, 0xc8a27a, 0.4), pl = c.wall, cz = -32, H = 20, B = 30, Tp = 24, top = H + 1;
    V.cyl(Tp / Math.SQRT2, B / Math.SQRT2, H, 0, H / 2, cz, W_STONE, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    V.box(Tp + 0.4, 1, Tp + 0.4, 0, H + 0.5, cz, W_STONE_DK, { mat: MAT.stone });
    const face = (y) => cz + B / 2 - (B - Tp) / 2 * y / H;
    for (let k = 0; k < 10; k++) {
      const y = k * 2 + 1, x = -12.6 + k * 2.4;
      V.box(2.6, 2, 3, x, y, face(y + 1) + 1.2, W_STONE_DK, { mat: MAT.stone });
    }
    V.beam([-13.8, 3.6, face(0) + 2.4], [10.6, 23.6, face(20) + 2.4], 0.6, wood);
    for (const k of [0, 5, 9]) V.box(0.6, 3.4, 0.6, -13.8 + k * 2.4, k * 2 + 3.6, face(k * 2 + 2) + 2.4, wood);
    // the railing round the top
    for (const s of [-1, 1]) {
      V.box(Tp, 0.5, 0.5, 0, top + 3, cz + s * (Tp / 2 - 0.3), wood);
      V.box(0.5, 0.5, Tp, s * (Tp / 2 - 0.3), top + 3, cz, wood);
      for (const t of [-1, 0, 1]) {
        V.box(0.6, 3, 0.6, t * (Tp / 2 - 0.3), top + 1.5, cz + s * (Tp / 2 - 0.3), wood);
        if (t) V.box(0.6, 3, 0.6, s * (Tp / 2 - 0.3), top + 1.5, cz + t * 5, wood);
      }
    }
    // the armillary sphere
    const ax = -3.6, az = cz + 4;
    V.box(3.6, 3, 3.6, ax, top + 1.5, az, W_STONE, { mat: MAT.stone });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.beam([ax + sx * 1.6, top + 3, az + sz * 1.6], [ax + sx * 4.2, top + 9.4, az + sz * 4.2], 0.5, BRONZE);
    armillary(V, ax, top + 9.6, az, 5.6, mix(BRONZE, 0xc9a24a, 0.35), mix(BRONZE, 0x5f9e8a, 0.4), { yaw: 0.5, lat: 0.62 });
    // the hut
    const hx = 5.5, hz = cz - 6.5;
    P.box(9, 7, 7, hx, top + 3.5, hz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.box(9.4, 2.4, 7.4, hx, top + 1.2, hz, CHAR, { mat: MAT.wood });
    for (const sx of [-1, 1]) V.box(0.8, 7, 0.8, hx + sx * 4.4, top + 3.5, hz + 3.5, wood);
    V.pane(4.6, 3, hx, top + 4.4, hz + 3.6, SHOJI, 1);
    for (const x of [-1.15, 1.15]) V.box(0.3, 3, 0.3, hx + x, top + 4.4, hz + 3.75, wood);
    V.hip({ w: 12, d: 10, y0: top + 7.2, y1: top + 11, ridge: 4, lift: 1.2, col: tile, fascia: wood, x: hx, z: hz, hull: true });
    ridge(V, 4.6, hx, top + 11.5, hz, cap, 0, 0.6);
    chochin(V, hx + 4.4, top + 5.4, hz + 4.4, 0.9);
    // the wind-streamer pole
    const px = -9.6, pz = cz - 8.6;
    V.cyl(0.35, 0.5, 30, px, top + 15, pz, woodL, 6);
    V.orb(0.7, 0.7, 0.7, px, top + 30.4, pz, 0xc9a24a, { segments: 6, rows: 3 });
    // (the streamer's wide mouth on the pole, its tail drooping off downwind)
    const droop = { rz: -Math.PI / 2 - 0.3 };
    V.cyl(0.45, 1.2, 7, px + 3.5, top + 27.4, pz, c.accent, 8, droop);
    for (const t of [-0.45, 0.05]) V.cyl(1.06 - 0.5 * t, 1.06 - 0.5 * t, 0.8, px + 3.5 + 7 * t * Math.cos(0.3), top + 27.4 - 7 * t * Math.sin(0.3), pz, W_PAPER, 8, droop);
  },

  radioHut(P, o) {
    // 飛脚問屋 in the telegraph age: a lattice shop front and a noren door, a sign board standing on the
    // roof, a red pillar post box, a chochin; a tall telegraph pole with its crossarms of insulators, step
    // pegs, a street lamp, the wires down to the house
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, pl = c.wall, cx = -6.5, W = 23, zF = -18, D = 14, cz = -25, H = 11;
    V.box(W + 0.6, 0.8, D + 0.6, cx, 0.4, cz, W_STONE_DK, { mat: MAT.stone });
    P.box(W, H, D, cx, 0.8 + H / 2, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.box(W + 0.2, 4.6, 0.4, cx, 3.1, zF + 0.2, CHAR, { mat: MAT.wood });
    for (const x of [-17.4, -10, -3.4, 4.4]) V.box(1.1, H, 1.1, x, 0.8 + H / 2, zF + 0.2, wood, { hull: true });
    V.box(W + 0.4, 1, 1.2, cx, H + 0.3, zF + 0.2, wood);
    V.pane(6, 6.4, -13.7, 6.4, zF + 0.5, W_WARM, 1);
    for (let i = 0; i < 7; i++) V.box(0.4, 6.6, 0.4, -16.5 + i * 0.93, 6.4, zF + 0.65, wood);
    V.box(5.6, 8.6, 0.3, -6.7, 5.1, zF + 0.45, 0x2a2224);
    noren(V, -6.7, 9.3, zF + 0.7, 5.2, 4, 2, c.accent);
    V.pane(5, 3.6, 0.5, 7, zF + 0.5, SHOJI, 1);
    for (const x of [-1.2, 0.5, 2.2]) V.box(0.3, 3.6, 0.3, x, 7, zF + 0.65, wood);
    win(V, -10, 7, cz - D / 2, 5, 3.4, wood, SHOJI, { yaw: Math.PI, bars: 2 });
    V.gable({ w: W, d: D, y0: H + 0.8, y1: H + 7.6, ovr: 2, side: 0.7, th: 1.2, col: tile, wall: pl, x: cx, z: cz, hull: true });
    ridge(V, W, cx, H + 8.5, cz, cap);
    // the sign board on the roof
    for (const x of [-10.5, -2.5]) V.box(0.6, 3.2, 0.6, x, H + 4.6, zF - 2.4, wood);
    V.box(11.4, 3.8, 0.5, -6.5, H + 6.4, zF - 1.9, c.accent, { hull: true });
    V.box(12, 0.5, 1.2, -6.5, H + 8.5, zF - 1.9, wood);
    V.disc(1.3, -9.9, H + 6.4, zF - 1.6, W_PAPER, 10);
    for (const [x, w] of [[-6.1, 3.6], [-2.7, 2.4]]) V.box(w, 0.5, 0.2, x, H + 6.4, zF - 1.6, W_PAPER);
    V.box(0.5, 2.4, 0.2, -4.5, H + 6.4, zF - 1.6, W_PAPER);
    chochin(V, -2.4, 8.8, zF + 1.2, 1.3);
    // the red post box
    V.cyl(1.4, 1.4, 6, 8.4, 3.8, -15.6, 0xc8322a, 10, { hull: true });
    V.cyl(1.9, 1.6, 0.7, 8.4, 7.15, -15.6, BLACK, 10);
    V.cyl(1.2, 1.3, 0.8, 8.4, 0.4, -15.6, BLACK, 8);
    V.box(1.2, 0.3, 0.2, 8.4, 5.6, -14.2, BLACK);
    // the telegraph pole
    const px = 24, pz = -26, PH = 92;
    V.cyl(0.8, 1.3, PH, px, PH / 2, pz, 0x6a5444, 7, { mat: MAT.wood, hull: true });
    for (const [y, w] of [[PH - 20, 13], [PH - 12, 11], [PH - 5, 9]]) {
      V.box(w, 0.9, 0.9, px, y, pz, 0x5a4636);
      for (const s of [-1, 1]) V.cyl(0.4, 0.5, 1.2, px + s * (w / 2 - 0.7), y + 1.05, pz, 0xf2f0ea, 5);
    }
    for (let k = 0; k < 12; k++) V.box(2.6, 0.35, 0.35, px, 12 + k * 5, pz, W_IRON, { yaw: k % 2 ? Math.PI / 2 : 0 });
    V.beam([px, 31.6, pz], [px, 31.6, pz + 4], 0.4, W_IRON, { mat: MAT.plain });
    V.cone(1.6, 1, px, 30.9, pz + 4, W_IRON, 8);
    V.light(1, 1.2, 1, px, 29.8, pz + 4, W_WARM, 2);
    for (const s of [-1, 1]) V.beam([px - 5.8, PH - 18.9, pz + s * 0.2], [cx + W / 2 + 0.4, H + 6.2, cz + s * 1.4], 0.2, BLACK, { mat: MAT.plain });
  },

  guild(P, o) {
    // 寄合所 + 太鼓櫓: the meeting hall on its stone base, shoji lit along the veranda, a row of chochin
    // under the eaves, the noren at the door, a great irimoya roof; the drum tower whose taiko calls
    // everyone in; the 高札場 notice board under its little roof
    const { V, c, tile, cap } = ctx(P, o, "wafu");
    const wood = c.trim, woodL = mix(wood, 0xc8a27a, 0.4), pl = c.wall, cx = -7.5, W = 32, zF = -22, D = 20, cz = -32, F = 2.4;
    V.box(W + 1, F, D + 1, cx, F / 2, cz, W_STONE_DK, { mat: MAT.stone, hull: true });
    P.box(W, 11, D, cx, F + 5.5, cz, pl, { mat: MAT.wall, uv: UV.wall, lines: true });
    const posts = [-23.5, -17.1, -10.7, -4.3, 2.1, 8.5];
    for (const x of posts) V.box(1.1, 11, 1.1, x, F + 5.5, zF + 0.1, wood);
    for (let i = 0; i < 5; i++) {
      const x = (posts[i] + posts[i + 1]) / 2;
      if (i === 2) continue;
      V.pane(5.2, 7.6, x, F + 4.6, zF + 0.4, SHOJI, 1);
      for (const y of [F + 2.6, F + 4.6, F + 6.6]) V.box(5.2, 0.3, 0.3, x, y, zF + 0.5, wood);
    }
    V.box(5.4, 8.6, 0.3, -7.5, F + 4.3, zF + 0.3, 0x2a2224);
    noren(V, -7.5, F + 8.4, zF + 0.6, 5.2, 4, 3, c.accent);
    for (const x of [-16, 1]) win(V, x, F + 5.6, cz - D / 2, 5.6, 3.6, wood, SHOJI, { yaw: Math.PI, bars: 2 });
    V.box(W, 0.5, 3.4, cx, F + 0.25, zF + 1.7, woodL, { mat: MAT.wood });
    for (const x of [-23.5, 8.5]) V.box(1, 11.4, 1, x, F + 5.7, -18.9, wood);
    V.box(W + 0.4, 1, 1, cx, F + 11.2, -18.9, wood);
    V.hip({ w: 36, d: 28, y0: F + 11.6, y1: F + 22, ridge: 16, lift: 2.8, col: tile, fascia: wood, rows: 2, x: cx, z: cz, hull: true });
    for (const s of [-1, 1]) V.profile([[-2.6, 0], [2.6, 0], [0, 2.6]], 0.4, cx + s * 8.4, F + 19.6, cz, pl, { yaw: Math.PI / 2 });
    ridge(V, 18, cx, F + 22.8, cz, cap);
    for (const x of [-20.3, -13.9, -1.1, 5.3]) {
      V.beam([x, F + 11, -18.6], [x, F + 9.6, -18.6], 0.2, BLACK, { mat: MAT.plain });
      chochin(V, x, F + 8.2, -18.6, 1.1);
    }
    // the drum tower
    const tx = 17.5, tz = -31;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.box(1.1, 22, 1.1, tx + sx * 3.6, 11, tz + sz * 3.6, wood);
    for (const sx of [-1, 1]) for (const s of [-1, 1]) V.beam([tx + sx * 3.6, 2, tz + s * 3.6], [tx + sx * 3.6, 12, tz - s * 3.6], 0.6, wood);
    V.box(9, 0.8, 9, tx, 21.6, tz, woodL, { mat: MAT.wood, hull: true });
    for (const s of [-1, 1]) {
      V.box(9, 0.5, 0.5, tx, 24.2, tz + s * 4.3, wood);
      V.box(0.5, 0.5, 9, tx + s * 4.3, 24.2, tz, wood);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.box(0.7, 8.6, 0.7, tx + sx * 3.6, 26.3, tz + sz * 3.6, wood);
    V.box(2.6, 1.6, 4.6, tx, 22.8, tz, wood);
    V.cyl(3, 3, 4.4, tx, 26.4, tz, 0x9a3b2b, 12, { rx: Math.PI / 2, hull: true });
    for (const s of [-1, 1]) V.disc(2.85, tx, 26.4, tz + s * 2.22, 0xe8d9b5, 12, { yaw: s > 0 ? 0 : Math.PI });
    V.disc(1.3, tx, 26.4, tz + 2.26, VERM, 10);
    V.hip({ w: 13, d: 13, y0: 30.4, y1: 35.6, ridge: 2, lift: 1.6, col: tile, fascia: wood, x: tx, z: tz, hull: true });
    V.orb(0.8, 1, 0.8, tx, 36.4, tz, BRONZE, { segments: 6, rows: 3 });
    // the notice board
    const nx = -20.5, nz = -15.6;
    for (const x of [-4.2, 4.2]) V.box(0.9, 13, 0.9, nx + x, 6.5, nz, wood);
    V.box(8.6, 5.4, 0.5, nx, 9.4, nz, woodL, { mat: MAT.wood, hull: true });
    for (const [x, h] of [[-2.6, 4], [0, 3.6], [2.6, 4.2]]) V.box(2.2, h, 0.2, nx + x, 9.6, nz + 0.35, W_PAPER);
    V.gable({ w: 9.6, d: 2.6, y0: 13, y1: 14.6, ovr: 0.6, side: 0.4, th: 0.6, col: tile, x: nx, z: nz, hull: true });
  },
};

// ---------------------------------------------------------------- 新中式 chinese

const WOOD_CN = 0x4a3a32, RAW = 0xcf9f6a, RAW_D = 0xb3844f, BRONZE_CN = 0x5b4a3a, KILN = 0x6e6560, PANE_CN = 0xbcdfe6, LAMP_GLASS = 0xffe8bf;

/** a red lantern: a glowing globe with gold caps */
function lantern(V, x, y, z, r = 1.5) {
  V.orb(r, r * 1.18, r, x, y, z, 0xe24234, { lit: 4, segments: 6, rows: 4 });
  for (const s of [-1, 1]) V.box(r * 0.95, 0.45, r * 0.95, x, y + s * r * 1.15, z, GOLD);
}
/** a red column on its white stone base */
function column(V, x, z, y0, h) {
  V.box(2.2, 0.8, 2.2, x, y0 + 0.4, z, STONE_W);
  V.cyl(0.75, 0.82, h - 0.8, x, y0 + 0.8 + (h - 0.8) / 2, z, RED, 6);
}
/** a glazed lattice panel in a wall facing +z: dark frame, the glass, a cross of glazing bars */
function lattice(V, x, y, z, w, h, glass = LAMP_GLASS, lit = 1) {
  V.box(w + 1, h + 1, 0.5, x, y, z + 0.25, WOOD_CN);
  V.pane(w, h, x, y, z + 0.62, glass, lit);
  V.box(0.3, h, 0.3, x, y, z + 0.72, GOLD);
  V.box(w, 0.3, 0.3, x, y + h * 0.18, z + 0.72, WOOD_CN);
}
/** a hip roof with turned-up corners and a slim gold fascia, its ridge with raised ends */
function cnRoof(V, { w, d, y0, y1, ridge: rl, lift = 2.6, x = 0, z = 0, col, cap, rows = 2 }) {
  V.hip({ w, d, y0, y1, ridge: rl, lift, col, fascia: GOLD, rows, x, z, hull: true });
  if (!rl) return;
  V.box(rl + 1, 1, 1.1, x, y1 + 0.4, z, cap);
  for (const s of [-1, 1]) V.box(1, 2.2, 1.3, x + s * (rl / 2 + 0.4), y1 + 1.2, z, cap, { rz: -s * 0.35 });
}
/** a dark name board in a gold frame (匾额) facing +z, its four gold characters */
function plaque(V, x, y, z, w, h) {
  V.box(w + 0.8, h + 0.8, 0.3, x, y, z, GOLD);
  V.box(w, h, 0.3, x, y, z + 0.2, 0x26252e);
  for (let i = 0; i < 4; i++) V.box(h * 0.42, h * 0.42, 0.2, x - w * 0.33 + i * w * 0.22, y, z + 0.38, GOLD);
}

const chinese = {
  yard(P, o) {
    // 营造坊: an open hall of red columns over the long workbench and the racked timbers; beside it a
    // pavilion's mortise-and-tenon frame going up in a bamboo scaffold, a gin-pole derrick lifting its
    // next beam, logs stacked
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const wall = c.wall, cx = -19, W = 24, zF = -20, D = 15, cz = -27.5;
    V.box(W + 1, 1.4, D + 1, cx, 0.7, cz, STONE_W, { mat: MAT.stone, hull: true });
    P.box(W, 12, 1, cx, 7.4, zF - D + 0.5, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) P.box(1, 12, D - 1, cx + s * (W / 2 - 0.5), 7.4, cz - 0.5, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-30.4, -22.9, -15.1, -7.6]) column(V, x, zF - 0.4, 1.4, 12);
    V.box(W + 0.8, 1.2, 1.2, cx, 13.8, zF - 0.4, WOOD_CN);
    V.box(W, 0.35, 0.3, cx, 13.05, zF + 0.3, GOLD);
    V.light(W - 1, 0.4, 0.4, cx, 12.5, zF + 0.2, LAMP, 4);
    cnRoof(V, { w: 26.6, d: 19, y0: 14.4, y1: 21, ridge: 11, x: cx, z: cz, col: tile, cap });
    // the bench with a beam on it, an ink line reel, a plane; timbers racked on the back wall
    V.box(15, 1, 4, cx, 6.4, -29.6, RAW, { mat: MAT.wood });
    for (const x of [-25.4, -12.6]) V.box(1, 5, 3.4, x, 3.9, -29.6, WOOD_CN);
    V.box(12, 1.6, 1.6, cx + 0.6, 7.7, -29.2, RAW_D, { mat: MAT.wood });
    V.box(1.6, 1.2, 1, -13.6, 7.5, -28.2, WOOD_CN);
    V.cyl(0.6, 0.6, 0.5, -13.6, 7.6, -27.6, RED, 8, { rx: Math.PI / 2 });
    V.box(2.6, 0.9, 1.1, -23.4, 7.3, -28.4, RAW_D);
    for (const y of [8.4, 10.4, 12.2]) V.box(W - 3, 1.2, 1.2, cx, y, zF - D + 1.8, y > 10 ? RAW_D : RAW, { mat: MAT.wood });
    for (const x of [cx - 6, cx + 6]) win(V, x, 8.4, zF - D, 4.6, 4.4, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 1, rows: 1 });
    lantern(V, -7, 11.2, zF + 0.6, 1.2);
    // the frame going up: column bases, columns, bracket sets, the beams of two sides, the ridge, rafters
    const fx = 13, fz = -26.5, fs = 8.5, FH = 17;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = fx + sx * fs, z = fz + sz * 6.5;
      V.cyl(1.2, 1.3, 0.9, x, 0.45, z, STONE_W, 8);
      V.cyl(0.8, 0.85, FH, x, 0.9 + FH / 2, z, RAW, 8, { hull: true });
      V.box(2.2, 1, 2.2, x, FH + 1.4, z, RAW_D);
      V.box(3.8, 0.8, 1, x, FH + 2.3, z, RAW);
      V.box(1, 0.8, 3.8, x, FH + 2.3, z, RAW);
    }
    for (const sz of [-1, 1]) V.box(2 * fs + 2, 1.4, 1.2, fx, FH + 3.3, fz + sz * 6.5, RAW_D, { mat: MAT.wood });
    V.box(1.2, 1.4, 15, fx + fs, FH + 3.3, fz, RAW_D, { mat: MAT.wood });
    V.box(1, 6, 1, fx, FH + 7, fz, RAW);
    V.box(2 * fs + 3, 1, 1, fx, FH + 10.4, fz, RAW_D, { mat: MAT.wood });
    for (let i = 0; i < 5; i++) V.beam([fx - fs + i * 4.25, FH + 4, fz + 7.4], [fx - fs + i * 4.25, FH + 10.4, fz], 0.7, RAW);
    // the bamboo scaffold round it, a plank walk at the beam level
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.cyl(0.4, 0.45, 30, fx + sx * (fs + 2.4), 15, fz + sz * 9, BAMBOO, 5);
    for (const y of [9, 19]) for (const sz of [-1, 1]) V.box(2 * fs + 6, 0.5, 0.5, fx, y, fz + sz * 9, BAMBOO);
    for (const sx of [-1, 1]) V.box(0.5, 0.5, 18.6, fx + sx * (fs + 2.4), 19, fz, BAMBOO);
    V.box(2 * fs + 4, 0.4, 2.4, fx, 19.45, fz + 7.8, RAW, { mat: MAT.wood });
    // the gin pole: two legs to an apex, a guy, the rope and the beam it lifts, a red ribbon
    const apex = [19, 46, -26];
    for (const z of [-31, -21]) V.beam([27.6, 0, z], apex, 1, WOOD_CN, { hull: true });
    V.beam(apex, [34, 0, -26], 0.25, 0xd8c08a, { mat: MAT.plain });
    V.beam(apex, [19, 32.2, -26], 0.25, 0xd8c08a, { mat: MAT.plain });
    for (const s of [-1, 1]) V.beam([19, 32.2, -26], [19 + s * 3.4, 31.4, -26 - s * 1.06], 0.2, 0xd8c08a, { mat: MAT.plain });
    V.box(14, 1.4, 1.4, 19, 30.8, -26, RAW_D, { yaw: 0.3, mat: MAT.wood, hull: true });
    V.box(0.2, 2.6, 1, 19, 44.6, -26.8, RED);
    // logs stacked by the yard
    for (const [x, y] of [[32.2, 1.4], [35.2, 1.4], [33.7, 4]]) V.cyl(1.4, 1.4, 12, x, y, -12, RAW, 8, { rx: Math.PI / 2, mat: MAT.wood, hull: y < 2 && x < 34 });
  },

  engine(P, o) {
    // 铸造坊: a white hall between stepped horse-head gable walls, the furnace glowing through its great
    // door under the name board, lattice glass lit; outside, the furnace's kiln and its tall stack
    // smoking, a bronze 鼎 on a plinth, ingots stacked, red lanterns
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const wall = c.wall, cx = -6, W = 26, zF = -20, D = 21, cz = -30.5, H = 15;
    V.box(W + 1, 1.2, D + 1, cx, 0.6, cz, STONE_W, { mat: MAT.stone, hull: true });
    P.box(W, H, D, cx, 1.2 + H / 2, cz, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    V.gable({ w: W - 1.6, d: D, y0: H + 1.2, y1: H + 10.4, ovr: 1.8, side: 0, th: 1.2, col: tile, x: cx, z: cz, hull: true, ridgeCap: cap });
    // the horse-head walls: three steps a side, each capped in dark tile with its tips turned up
    const capC = mix(c.roof, 0x000000, 0.25);
    for (const s of [-1, 1]) {
      const x = cx + s * (W / 2 - 0.8);
      for (const [a, b, top] of [[7, D / 2 + 0.3, H + 5], [3.5, 7, H + 8.4], [0, 3.5, H + 11.8]]) {
        const zs = a ? [-1, 1] : [0];
        for (const t of zs) {
          const w = a ? b - a : 2 * b, z = cz + t * (a + b) / 2, h = top - (H + 1.2);
          V.box(1.6, h, w, x, H + 1.2 + h / 2, z, wall, { mat: MAT.wall, hull: true });
          V.box(2.6, 0.8, w + 1, x, top + 0.4, z, snowCap(o, capC), { hull: true });
          if (a) V.box(1, 0.8, 1.6, x, top + 0.9, z + t * (w / 2 + 0.4), snowCap(o, capC), { rx: -t * 0.5 });
        }
      }
    }
    // the front: the great door with the furnace glowing in it, the name board, lattice windows, a light strip
    V.box(7.4, 10.4, 0.3, -1.5, 6.4, zF + 0.15, 0x2a2224);
    V.light(5, 4.6, 0.3, -1.5, 4.4, zF + 0.35, 0xff8a3a, 4);
    V.flame(-1.5, 2.6, zF + 0.5, 1.3, 3.4, 0xffa548, 0.3);
    for (const s of [-1, 1]) V.box(0.5, 10.6, 0.5, -1.5 + s * 3.85, 6.5, zF + 0.4, GOLD);
    V.box(8.2, 0.5, 0.5, -1.5, 11.75, zF + 0.4, GOLD);
    plaque(V, -1.5, 13.8, zF + 0.2, 6, 1.8);
    for (const x of [-15, -8.6]) lattice(V, x, 8.4, zF, 4.4, 6);
    for (const x of [-12, 0]) win(V, x, 8.4, cz - D / 2, 4.4, 6, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 1, rows: 1 });
    V.light(W, 0.4, 0.4, cx, H + 0.6, zF + 0.5, LAMP, 4);
    for (const x of [-5.6, 2.6]) lantern(V, x, 11, zF + 1.2, 1.2);
    // the kiln and its stack
    const fx = 15.4, fz = -32;
    V.cyl(5, 6.8, 15, fx, 7.5, fz, KILN, 10, { mat: MAT.stone, hull: true });
    for (const y of [4.5, 10.5]) V.cyl(6.9 - y * 0.12, 6.9 - y * 0.12, 0.6, fx, y, fz, GOLD, 10);
    V.cyl(5.4, 5.2, 1.2, fx, 15.6, fz, STONE_W, 10);
    V.cyl(2.6, 3.6, 40, fx, 36.2, fz, KILN, 10, { mat: MAT.stone, hull: true });
    V.cyl(3.1, 3, 1.4, fx, 56.6, fz, mix(KILN, 0x000000, 0.3), 10);
    V.cyl(2.75, 2.75, 0.4, fx, 40, fz, GOLD, 10);
    P.smoke(fx, 57.6, fz);
    V.box(4.6, 4.4, 0.6, fx, 3.4, fz + 6.25, 0x2a2224, { rx: -0.11 });
    V.light(3.4, 3, 0.4, fx, 3.2, fz + 6.5, 0xff7a2a, 4);
    V.cyl(0.9, 0.9, 6, 9.8, 9, fz, mix(KILN, 0x000000, 0.2), 8, { rz: Math.PI / 2 });
    // the 鼎 on its plinth, ingots
    const dx = -15.6, dz = -16.4;
    V.box(5, 2, 5, dx, 1, dz, STONE_W, { mat: MAT.stone, hull: true });
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.4; V.cyl(0.35, 0.45, 1.8, dx + Math.sin(a) * 1.4, 2.9, dz + Math.cos(a) * 1.4, BRONZE_CN, 5); }
    V.cyl(2.5, 2, 3.2, dx, 5.4, dz, BRONZE_CN, 10, { hull: true });
    V.cyl(2.7, 2.7, 0.4, dx, 7.1, dz, GOLD, 10);
    for (const s of [-1, 1]) V.ring(0.9, 0.25, dx + s * 1.8, 7.3, dz, BRONZE_CN, { arc: Math.PI, segments: 6 });
    for (const [x, y, z, yaw] of [[3.4, 0.5, -17.4, 0], [5.6, 0.5, -17.4, 0], [4.5, 1.5, -17.4, 0.4], [4.4, 0.5, -15.4, 0.2]]) V.box(2, 1, 1.1, x, y, z, y > 1 ? GOLD : 0xb88a3e, { yaw });
  },

  library(P, o) {
    // 藏书阁: a two-storey book tower on a white plinth, red columns and lit lattice doors below, a lower
    // eave all round, the upper floor's windows and its gold-framed name board, the upper roof's corners
    // turned up; outside, book cases in blue cloth stacked high; round 蒲团 for the readers
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const wall = c.wall, cx = -3, cz = -30.5;
    V.box(34, 2, 23, cx, 1, cz, STONE_W, { mat: MAT.stone, hull: true });
    V.box(10, 1, 2.4, cx, 0.5, -17.8, STONE_D, { mat: MAT.stone });
    V.light(34, 0.4, 0.4, cx, 1.9, -18.8, LAMP, 4);
    P.box(28, 11, 15, cx, 7.5, cz - 1, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-17, -10, -3, 4, 11]) column(V, x, -21, 2, 11);
    for (const x of [-13.5, -6.5, 0.5, 7.5]) lattice(V, x, 6.8, -24, 4.8, 7.6);
    V.box(30, 1, 1, cx, 13.4, -21, WOOD_CN);
    V.box(28.6, 0.35, 0.3, cx, 12.7, -20.4, GOLD);
    V.hip({ w: 36, d: 25, y0: 13.4, y1: 17.6, ridge: 18, lift: 2, col: tile, fascia: GOLD, rows: 1, x: cx, z: cz - 0.5, hull: true });
    P.box(24, 8, 12, cx, 21, cz - 1.5, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const s of [-1, 1]) V.box(1, 8, 1, cx + s * 11.6, 21, -25.6, RED);
    for (const x of [-11.6, 5.6]) lattice(V, x, 20.6, -25.5, 4.4, 4.6);
    for (const x of [-10, 4]) win(V, x, 7, cz - 1 - 7.5, 4.6, 6.4, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 1, rows: 1 });
    win(V, cx, 21, cz - 1.5 - 6, 6, 4, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 2 });
    plaque(V, cx, 22.8, -25.3, 7, 2.2);
    cnRoof(V, { w: 32, d: 21, y0: 25, y1: 34, ridge: 14, lift: 3.2, x: cx, z: cz - 1.5, col: tile, cap });
    for (const x of [-18.6, 12.6]) lantern(V, x, 11.2, -19.4, 1.3);
    // the book cases stacked by the tower
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const w = 11.4 - i * 0.55, d = 8 - i * 0.3, h = 3.6 + (i % 2) * 0.5, ry = Math.sin(i * 2.3) * 0.22, sn = Math.sin(ry), cs = Math.cos(ry);
      const at = (u, v) => [29 + cs * u + sn * v, -25 - sn * u + cs * v];
      V.box(w, h, d, 29, y + h / 2, -25, i % 2 ? 0x2f4a78 : 0x3a5a86, { yaw: ry, hull: i === 0 });
      V.box(w + 0.1, h - 0.8, d - 0.8, 29, y + h / 2, -25, 0xefe6d2, { yaw: ry });
      const [lx, lz] = at(-w * 0.3, d / 2 + 0.08), [kx2, kz2] = at(w * 0.28, d / 2 + 0.12);
      V.box(1.6, h * 0.62, 0.15, lx, y + h / 2, lz, 0xf4eedf, { yaw: ry });
      for (const t of [-1, 1]) V.box(0.5, 0.8, 0.3, kx2, y + h / 2 + t * h * 0.24, kz2, 0xf4eedf, { yaw: ry });
      y += h;
    }
    cushions(P, c.accent, true);
  },

  observatory(P, o) {
    // 观星台: a battered platform of grey brick with a white coping, a gold edge and a light strip, a
    // steep stair up its face between stone rails; on top, the bronze 浑仪, a sundial, and a little
    // pavilion of red columns and lit glass under turned-up eaves
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const cz = -33, H = 22, B = 30, Tp = 22, top = H + 1.2;
    V.cyl(Tp / Math.SQRT2, B / Math.SQRT2, H, 0, H / 2, cz, 0xa79d92, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    V.box(Tp + 1.2, 1.2, Tp + 1.2, 0, H + 0.6, cz, STONE_W, { mat: MAT.stone, hull: true });
    V.box(Tp + 1.4, 0.4, 0.3, 0, H + 0.1, cz + Tp / 2 + 0.75, GOLD);
    const face = (y) => cz + B / 2 - (B - Tp) / 2 * y / H;
    V.light(Tp - 1, 0.45, 0.4, 0, H - 0.7, face(H - 0.7) + 0.3, LAMP, 4);
    // the stair: eleven steep steps between two stone rails
    for (let k = 0; k < 11; k++) {
      const t = (k + 1) * 2, zk = -14.6 - k * 0.55, back = face(t - 2) - 0.6;
      V.box(6, 2, zk - back, 0, t - 1, (zk + back) / 2, STONE_D, { mat: MAT.stone });
    }
    for (const s of [-1, 1]) {
      V.beam([s * 3.5, 2.2, -14.4], [s * 3.5, H + 1.6, face(H) - 0.2], 0.9, STONE_W, { mat: MAT.stone });
      V.box(1.4, 2.6, 1.4, s * 3.5, 1.3, -14.2, STONE_W);
    }
    // the armillary on its crossed feet
    const ax = 0, az = cz + 5;
    for (const yaw of [Math.PI / 4, -Math.PI / 4]) V.box(8.4, 0.8, 1, ax, top + 0.4, az, BRONZE_CN, { yaw });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.beam([ax + sx * 2.8, top + 0.6, az + sz * 2.8], [ax + sx * 3.4, top + 7.4, az + sz * 3.4], 0.6, BRONZE_CN);
    armillary(V, ax, top + 8.4, az, 4.8, mix(BRONZE_CN, GOLD, 0.55), mix(BRONZE_CN, 0x4f9a86, 0.45), { yaw: 0.5, lat: 0.6 });
    V.cyl(0.35, 0.35, 10, ax, top + 8.4, az, mix(BRONZE_CN, GOLD, 0.3), 6, { rx: 0.9, yaw: 0.5 });
    // the sundial at the front corner
    V.box(1.6, 2.4, 1.6, -8.4, top + 1.2, cz + 8, STONE_W, { mat: MAT.stone });
    V.cyl(2.4, 2.4, 0.5, -8.4, top + 3, cz + 8, STONE_W, 12, { rx: 0.85 });
    V.cyl(0.12, 0.12, 3.6, -8.4, top + 3, cz + 8, GOLD, 4, { rx: 0.85 });
    // the pavilion
    const px = 0, pz = cz - 5;
    V.box(13, 0.8, 9.6, px, top + 0.4, pz, STONE_W, { mat: MAT.stone });
    P.box(10, 6.6, 1, px, top + 4.1, pz - 3.6, c.wall, { mat: MAT.wall, uv: UV.wall });
    for (const s of [-1, 1]) {
      V.pane(6.4, 5.6, px + s * 5.05, top + 4, pz, PANE_CN, 1, s * Math.PI / 2);
      for (const z of [-3.6, 3.6]) column(V, px + s * 5.4, pz + z, top + 0.8, 7.4);
    }
    lattice(V, px, top + 4, pz + 2.6, 6.4, 5);
    V.box(12, 0.9, 8.4, px, top + 8.6, pz, WOOD_CN);
    cnRoof(V, { w: 15, d: 12, y0: top + 9, y1: top + 14, ridge: 4, lift: 2.4, x: px, z: pz, col: tile, cap });
    V.orb(0.8, 1, 0.8, px, top + 16.6, pz, GOLD, { segments: 6, rows: 3 });
    V.cyl(0.15, 0.4, 2, px, top + 18.4, pz, GOLD, 5);
  },

  radioHut(P, o) {
    // 驿站 + 烽火台: the post station's hall (red columns, lattice glass, a name board, lanterns) with its
    // banner flying from a pole; beside it the beacon tower, its fire burning and smoking in a bronze
    // brazier on the parapet
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const wall = c.wall, cx = -6.6, W = 23, zF = -18.5, D = 14, cz = -25.5;
    V.box(W + 0.6, 1.2, D + 1, cx, 0.6, cz, STONE_W, { mat: MAT.stone, hull: true });
    P.box(W - 1, 10, D - 3, cx, 6.2, cz - 1, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-17.2, -11.2, -2, 4]) column(V, x, zF - 0.6, 1.2, 10.4);
    V.box(W + 0.4, 1, 1, cx, 11.8, zF - 0.6, WOOD_CN);
    V.box(W - 1, 0.35, 0.3, cx, 11.1, zF, GOLD);
    for (const x of [-14.2, 1]) lattice(V, x, 6.4, -20, 3.8, 5.6);
    win(V, cx, 6.4, cz - 1 - (D - 3) / 2, 4.6, 4.6, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 1, rows: 1 });
    V.box(4.6, 8, 0.4, cx, 5.2, -19.8, mix(RED, 0x000000, 0.25), { mat: MAT.wood });
    for (const y of [3.4, 5.4, 7.4]) for (const s of [-1, 1]) V.orb(0.25, 0.25, 0.2, cx + s * 1.1, y, -19.5, GOLD, { segments: 4, rows: 2 });
    plaque(V, cx, 10.4, -19.6, 5, 1.4);
    cnRoof(V, { w: 24.4, d: 17.5, y0: 12.2, y1: 18.4, ridge: 11, lift: 2.4, x: cx, z: cz, col: tile, cap });
    for (const x of [-17.2, 4]) lantern(V, x, 9.6, zF + 0.4, 1.2);
    // the banner pole
    const fx = -17.8, fz = -14.6;
    V.cyl(0.4, 0.5, 30, fx, 15, fz, WOOD_CN, 6);
    V.cyl(0.6, 0.9, 1.2, fx, 0.6, fz, STONE_W, 6);
    V.orb(0.6, 1, 0.6, fx, 30.6, fz, GOLD, { segments: 6, rows: 3 });
    V.box(5.6, 8.4, 0.2, fx + 3.1, 24.6, fz, c.accent, { hull: true });
    V.disc(1.7, fx + 3.1, 25, fz + 0.15, 0xf4eedf, 12);
    for (const [x, y, w, h] of [[0, 25.7, 2, 0.4], [0, 24.4, 2.2, 0.4], [-0.3, 25, 0.4, 2.2]]) V.box(w, h, 0.2, fx + 3.1 + x, y, fz + 0.25, mix(c.accent, 0x000000, 0.4));
    // the beacon tower
    const bx = 22, bz = -26.5, BH = 66, s0 = 12, s1 = 8.4, r0 = s0 / Math.SQRT2, r1 = s1 / Math.SQRT2;
    const rAt = (y) => r0 + (r1 - r0) * y / BH;
    V.cyl(r1, r0, BH, bx, BH / 2, bz, 0xc2b49a, 4, { yaw: Math.PI / 4, mat: MAT.stone, hull: true });
    for (const y of [22, 44]) V.cyl(rAt(y) + 0.2, rAt(y) + 0.2, 0.8, bx, y, bz, GOLD, 4, { yaw: Math.PI / 4 });
    V.cyl(r1 + 1, r1 + 0.6, 2.4, bx, BH + 1.2, bz, STONE_W, 4, { yaw: Math.PI / 4, hull: true });
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3; V.cyl(0.25, 0.3, 2, bx + Math.sin(a) * 1.6, BH + 3.4, bz + Math.cos(a) * 1.6, BRONZE_CN, 4); }
    V.cyl(3, 1.8, 2.4, bx, BH + 5.4, bz, BRONZE_CN, 10, { hull: true });
    V.cyl(3.1, 3.1, 0.35, bx, BH + 6.6, bz, GOLD, 10);
    V.flame(bx, BH + 6.2, bz, 2.6, 8, 0xffa548, 0.4);
    V.flame(bx + 1.3, BH + 6.2, bz - 0.6, 1.5, 5.4, 0xef7137, 0.7);
    P.smoke(bx, BH + 14, bz);
    V.profile(arch(1.9, 4.6, 5), 0.5, bx, 0, bz + s0 / 2 + 0.05, 0x2a2224);
    for (const y of [30, 52]) V.pane(1.2, 2.4, bx, y, bz + rAt(y) / Math.SQRT2 + 0.15, LAMP_GLASS, 1);
  },

  guild(P, o) {
    // 会馆: a great hall on a white plinth with steps, six red columns and lit lattice doors, double
    // eaves with the name board between them, red lanterns; the big drum on its stand by the steps
    // (beaten to call the members in), a pair of stone lions
    const { V, c, tile, cap } = ctx(P, o, "chinese");
    const wall = c.wall, cz = -32, F = 2.4;
    V.box(44, F, 24, 0, F / 2, cz, STONE_W, { mat: MAT.stone, hull: true });
    V.box(12, 0.8, 3, 0, 0.4, -18.5, STONE_D, { mat: MAT.stone });
    V.box(12, 1.6, 1.6, 0, 0.8, -19.2, STONE_D, { mat: MAT.stone });
    V.light(44, 0.4, 0.4, 0, F - 0.3, -19.8, LAMP, 4);
    P.box(36, 12, 15, 0, F + 6, cz - 2, wall, { mat: MAT.wall, uv: UV.wall, lines: true });
    for (const x of [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5]) column(V, x, -22, F, 12);
    for (const x of [-14, -7, 0, 7, 14]) lattice(V, x, F + 5, cz + 5.5, x ? 4.6 : 5.4, 8.6);
    for (const x of [-9, 9]) win(V, x, F + 6, cz - 9.5, 5, 5, WOOD_CN, LAMP_GLASS, { yaw: Math.PI, bars: 1, rows: 1 });
    V.box(37, 1, 1, 0, F + 12.4, -22, WOOD_CN);
    V.box(36, 0.35, 0.3, 0, F + 11.7, -21.4, GOLD);
    V.hip({ w: 44, d: 26, y0: F + 12.6, y1: F + 16.6, ridge: 24, lift: 2.2, col: tile, fascia: GOLD, rows: 1, x: 0, z: cz, hull: true });
    P.box(30, 6.4, 12, 0, F + 19.2, cz - 1, mix(wall, RED, 0.12), { mat: MAT.wall, uv: UV.wall, lines: true });
    plaque(V, 0, F + 19.4, cz + 5.2, 8, 2.4);
    cnRoof(V, { w: 38, d: 22, y0: F + 22, y1: F + 32, ridge: 16, lift: 3.4, x: 0, z: cz - 1, col: tile, cap });
    for (const x of [-14, 14]) lantern(V, x, F + 10.2, -20.6, 1.3);
    // the drum on its stand
    const dx = 15, dz = -16.4, dy = 6.4;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) V.beam([dx + sx * 3, 0, dz + sz * 1.8], [dx + sx * 2.2, dy - 1, dz - sz * 0.6], 0.6, WOOD_CN);
    V.box(6, 0.6, 1, dx, dy - 2.8, dz, WOOD_CN);
    V.cyl(3.2, 3.2, 4.2, dx, dy, dz, RED, 14, { rx: Math.PI / 2, hull: true });
    for (const s of [-1, 1]) V.disc(3, dx, dy, dz + s * 2.12, 0xe9dcc0, 14, { yaw: s > 0 ? 0 : Math.PI });
    V.disc(1.1, dx, dy, dz + 2.16, GOLD, 8);
    for (const s of [-1, 1]) V.beam([dx + s * 0.8, dy + 3.4, dz - 0.4], [dx + s * 2.2, dy + 3.1, dz + 2.6], 0.35, RED);
    // the stone lions
    for (const s of [-1, 1]) {
      const lx = s * 8.4, lz = -18, lion = 0xd9d6cf;
      V.box(3.4, 2.2, 4, lx, 1.1, lz, STONE_W, { mat: MAT.stone });
      V.orb(1.6, 2, 2, lx, 3.9, lz - 0.3, lion, { segments: 6, rows: 3 });
      V.orb(1.7, 1.5, 1.1, lx, 5.7, lz + 0.3, mix(lion, 0x000000, 0.12), { segments: 6, rows: 3 });
      V.orb(1.3, 1.3, 1.2, lx, 6.2, lz + 0.9, lion, { segments: 6, rows: 3 });
    }
  },
};

/** a dark coping that turns white on a snowy island */
const snowCap = (o, col) => (o?.snow ? SNOW : col);

/** look → kind → builder (workLooks.js) */
export const VILLAGE_WORKS = { cottage, medieval, wafu, chinese };

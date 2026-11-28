/**
 * 蒸汽工坊 street kit: the buildings a steam-works block template puts together (fillers.js appends
 * them to the style's own buildings). Victorian industrial building language only: red brick, cast
 * iron, glass on iron, brass. Model millimetres, the lot centred on x / z, the ground at y = 0, the
 * front (the street) at +Z, through the work helpers' P (stations.js workHelpers) like every filler.
 *
 * They are at the people's scale, like the town houses (steam-terrace.js): the doors take a 36 mm
 * person (≥ S.door, 26 × 47.5 mm), the mill and the foundry stand as tall as a two- or three-storey
 * town house, a person stands under the tram stop's canopy and in the tram. Each is modelled in kit
 * units and grown KS × to millimetres (grow below), so a door of 13 × 24 units is 26 × 48 mm.
 *
 *   id               w × d × h (mm)   lv  what it is
 *   brick-factory    160 × 100 × 300   2  a three-storey red-brick mill: arched windows in bays, a cart
 *                                         gate, a gabled iron roof with a ridge vent, a stair tower, a
 *                                         cast-iron sign on the eaves, an engine house, the tall stack
 *   gasometer        140 × 140 × 144   3  a gas holder (⌀ 120): eight cast-iron columns and the ring
 *                                         girder on top round a telescoping bell (variant: how full) in a
 *                                         brick tank; a valve house with double doors on the front corner
 *   foundry          160 × 120 × 300   4  a casting hall under a sawtooth roof with a great arched
 *                                         doorway, the furnace house with two glowing furnace mouths, two
 *                                         cupola stacks and a brick stack; a gantry crane over the yard
 *                                         pours from a ladle into the sand moulds
 *   brick-warehouse  110 × 70 × 140    1  a two-storey brick warehouse: an iron ground door, a loading
 *                                         door above, the hoist housing on the eaves with its jib and a
 *                                         crate on the rope, iron shutters, crates and barrels
 *   tram-stop        120 × 48 × 68     2  a glass canopy on cast-iron columns over the platform (−Z), a
 *                                         bench, the stop sign, a gas lamp; a tram waits at the kerb on
 *                                         its own rails (+Z)
 *   airship-mast     80 × 80 × 320     5  a lattice iron tower, a booking office at its foot, a gallery,
 *                                         the turning mooring head and a boarding gangway; two variants
 *                                         in three have a small airship moored nose-on (it lies along the
 *                                         lot's back-right diagonal, so it stays over the lot)
 *   canal-bridge     140 × 40 × 84     3  a riveted iron arch over a canal running along Z: brick
 *                                         abutments with ramps at x = ±30…±69, the water clear between
 *                                         x = −30 and 30 (60 mm), parapets at a person's waist, two gas
 *                                         lamps. templateOnly: a bridge needs a canal
 *
 * Colours come from the island's palette: brick from pal.wall, roofs and the iron from pal.roof,
 * brass from pal.trim, paint (doors, signs, the tram, the bridge, the gas holder) from pal.accent; a
 * snowy island whitens the roofs. Each has an overview model (buildLow, under 30 % of its triangles).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, PlaneGeometry, RingGeometry, SphereGeometry } from "three";
import { MAT } from "./geo.js";

export const STEAM_SNOW = 0xe9eff3;
/** millimetres a kit unit */
export const KS = 2;
const hexOf = (c) => new Color(c).getHex();
export const mixHex = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();

const IRON = 0x3b4045, SOOT = 0x29292b, STONE = 0xd3c5a3, CREAM = 0xebe0c6, TIMBER = 0x7d5b3d, TIMBER_D = 0x5e4430;
const GLASS = 0x8db3b6, CANOPY = 0xb2d0cc, LAMP = 0xf7d58c, FURNACE = 0xff4a1a, MOLTEN = 0xffa438, SAND = 0x66574a;
const COKE = 0x353131, RED_BRICK = 0xa5472f, WHEEL = 0x2d2f33;
/** brick courses (the stone paint draws coursed blocks) about as big as the town houses' (the uv is read in mm × 0.001) */
const BRICK = { mat: MAT.stone, uv: (x, y, z) => [(x + z) * 1.2, y * 1.2] };
const roofUv = (alongZ) => ({ mat: MAT.roof, uv: alongZ ? (x, y, z) => [z * 1.3, (x + y) * 1.3] : (x, y, z) => [x * 1.3, (y + z) * 1.3] });
const paved = { mat: MAT.stone, uv: (x, y, z) => [(x + z) * 2, z * 2], hull: false };
const thin = { hull: false };

/** The island palette as the kit's colours. */
export function steamTones(pal = {}, snow = false) {
  const wall = hexOf(pal.wall ?? 0x8c6b4f), roof = hexOf(pal.roof ?? 0x7a5530);
  const brick = mixHex(wall, RED_BRICK, 0.55);
  return {
    brick, brickD: mixHex(brick, 0x281c1a, 0.35),
    roof: snow ? STEAM_SNOW : roof, roofRaw: roof,
    iron: mixHex(roof, IRON, 0.72), ironL: mixHex(roof, 0x6c7277, 0.6),
    brass: hexOf(pal.trim ?? 0xc9a24a), paint: hexOf(pal.accent ?? 0x3d6e7a),
    snow: !!snow,
  };
}

/**
 * The work helpers' P (the subset the kit uses) in kit units: every part is grown k × about the lot's
 * centre on the ground before it goes to the real P, the smoke points too.
 */
function grow(P, k = KS) {
  const put = (g, ...a) => P.put(g.scale(k, k, k), ...a);
  const glass = (g, ...a) => P.glass(g.scale(k, k, k), ...a);
  const rot = (g, o) => { if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); return g; };
  const opt = (o) => ({ hull: o.hull, lines: o.lines });
  return {
    put, glass,
    smoke: (x, y, z) => P.smoke(x * k, y * k, z * k),
    box(w, h, d, x, y, z, hex, o = {}) { put(rot(new BoxGeometry(w, h, d), o).translate(x, y, z), hex, o.mat, o.uv, opt(o)); },
    cyl(r0, r1, h, x, y, z, hex, o = {}) { put(rot(new CylinderGeometry(r0, r1, h, o.seg ?? 8), o).translate(x, y, z), hex, o.mat, o.uv, opt(o)); },
    beam(a, b, t, hex, hull = true) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      const g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
      g.rotateY(Math.atan2(dx, dz));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      put(g, hex, MAT.wood, null, { hull: hull ? undefined : false });
    },
    tri(pts, hex) {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pts.flat()), 3));
      g.computeVertexNormals();
      put(g, hex, MAT.wall, (x, y, z) => [x + z, y], { hull: false });
    },
    pane(w, h, x, y, z, yaw, hex, lit = 1) { glass(new PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z), hex, lit); },
    glow(w, h, d, x, y, z, hex, lit = 2) { glass(new BoxGeometry(w, h, d).translate(x, y, z), hex, lit); },
  };
}

// ---------------------------------------------------------------- shapes (kit units)

/** A convex, counter-clockwise outline (x, y) extruded `depth` along z, then turned (rx, rz, ry) and moved. */
function prism(P, pts, depth, at, col, o = {}) {
  const f = depth / 2, v = [], p = (i, z) => [pts[i][0], pts[i][1], z];
  for (let i = 1; i < pts.length - 1; i++) v.push(...p(0, f), ...p(i, f), ...p(i + 1, f), ...p(0, -f), ...p(i + 1, -f), ...p(i, -f));
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    v.push(...p(i, f), ...p(i, -f), ...p(j, -f), ...p(i, f), ...p(j, -f), ...p(j, f));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  if (at.rx) g.rotateX(at.rx);
  if (at.rz) g.rotateZ(at.rz);
  if (at.ry) g.rotateY(at.ry);
  g.translate(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  g.computeVertexNormals();
  P.put(g, col, o.mat ?? MAT.plain, o.uv ?? null, { hull: o.hull ?? false });
}

/** A rectangular frustum (a hipped roof): w0 × d0 at y, w1 × d1 at y + h, centred on (x, z). */
function frustum(P, x, y, z, w0, d0, w1, d1, h, col, o = {}) {
  const a = [x - w0 / 2, x + w0 / 2, z - d0 / 2, z + d0 / 2], b = [x - w1 / 2, x + w1 / 2, z - d1 / 2, z + d1 / 2], y1 = y + h;
  const v = [];
  const quad = (p, q, r, s) => v.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad([a[0], y, a[3]], [a[1], y, a[3]], [b[1], y1, b[3]], [b[0], y1, b[3]]);
  quad([a[1], y, a[2]], [a[0], y, a[2]], [b[0], y1, b[2]], [b[1], y1, b[2]]);
  quad([a[1], y, a[3]], [a[1], y, a[2]], [b[1], y1, b[2]], [b[1], y1, b[3]]);
  quad([a[0], y, a[2]], [a[0], y, a[3]], [b[0], y1, b[3]], [b[0], y1, b[2]]);
  if (w1 > 0 && d1 > 0) quad([b[0], y1, b[3]], [b[1], y1, b[3]], [b[1], y1, b[2]], [b[0], y1, b[2]]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  g.computeVertexNormals();
  P.put(g, col, o.mat ?? MAT.roof, o.uv ?? ((px, py, pz) => [(px + pz) * 1.3, py * 1.3]), { hull: o.hull });
}

/** A rectangle with a half-round head (a door or window opening), standing on y = 0. */
function archPts(hw, rect, n = 6) {
  const pts = [[-hw, 0], [hw, 0]];
  for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; pts.push([hw * Math.cos(a), rect + hw * Math.sin(a)]); }
  return pts;
}

/** A half disc of glass (a fanlight, a window head) on a wall facing yaw. */
function halfGlass(P, r, x, y, z, yaw, col, lit, seg = 6) {
  P.glass(new CircleGeometry(r, seg, 0, Math.PI).rotateY(yaw).translate(x, y, z), col, lit);
}
/** A flat half disc in a solid colour (the stone ring round an arched window). */
function halfDisc(P, r, x, y, z, yaw, col, seg = 6) {
  P.put(new CircleGeometry(r, seg, 0, Math.PI).rotateY(yaw).translate(x, y, z), col, MAT.plain, null, thin);
}

/**
 * A gabled roof on a block w × d whose eaves are at y: the gable ends in the wall colour, two roof
 * slabs that overhang the eaves, a ridge cap. alongZ: the ridge runs along z. Returns the ridge's y.
 */
function gableRoof(P, x, z, w, d, y, rise, wallC, roofC, { alongZ = false, over = 1.4, t = .9, mat } = {}) {
  const span = alongZ ? w : d, len = alongZ ? d : w, half = span / 2;
  prism(P, [[-half, 0], [half, 0], [0, rise]], len, alongZ ? { x, y, z } : { x, y, z, ry: Math.PI / 2 }, wallC, mat ?? BRICK);
  const a = Math.atan2(rise, half), Ls = Math.hypot(half, rise);
  for (const s of [-1, 1]) {
    // (the slab's upper edge meets the ridge; the overhang goes down past the eaves)
    const along = half / 2 + Math.cos(a) * over / 2 + Math.sin(a) * t / 2, up = rise / 2 - Math.sin(a) * over / 2 + Math.cos(a) * t / 2;
    if (alongZ) P.box(Ls + over, t, len + over * 1.4, x + s * along, y + up, z, roofC, { rz: -s * a, ...roofUv(true) });
    else P.box(len + over * 1.4, t, Ls + over, x, y + up, z + s * along, roofC, { rx: s * a, ...roofUv(false) });
  }
  if (alongZ) P.box(1.5, t, len + over * 1.4, x, y + rise + t * .55, z, roofC, thin);
  else P.box(len + over * 1.4, t, 1.5, x, y + rise + t * .55, z, roofC, thin);
  return y + rise + t;
}

/** An arched window on a wall facing yaw, its sill at (x, y, z) on the wall face: stone sill and head ring, iron bars. */
function archWindow(P, x, y, z, w, h, yaw, col, lit, bars = 2, sill = true) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (out) => [x + s * out, z + c * out];
  const r = w / 2;
  let [px, pz] = at(.14);
  halfDisc(P, r + .75, px, y + h, pz, yaw, STONE);
  [px, pz] = at(.28);
  P.pane(w, h, px, y + h / 2, pz, yaw, GLASS, lit);
  halfGlass(P, r, px, y + h, pz, yaw, GLASS, lit);
  [px, pz] = at(.5);
  if (sill) P.box(w + 1.3, .7, 1, px, y - .35, pz, STONE, { ry: yaw, hull: false });
  if (bars > 0) {
    [px, pz] = at(.4);
    P.box(.32, h + r * .8, .25, px, y + (h + r * .8) / 2, pz, col, { ry: yaw, hull: false });
    if (bars > 1) P.box(w, .32, .25, px, y + h * .56, pz, col, { ry: yaw, hull: false });
  }
}

/** A cast-iron gas lamp H tall standing at (x, y0, z): a post, the ladder bar, the lantern (warm at night), its cap. */
function gasLamp(P, x, y0, z, H, T) {
  P.box(1.7, 1.5, 1.7, x, y0 + .75, z, T.iron, thin);
  P.cyl(.36, .5, H - 3.9, x, y0 + 1.5 + (H - 3.9) / 2, z, T.iron, { seg: 5, hull: false });
  P.box(2.6, .3, .3, x, y0 + H - 4.9, z, T.iron, thin);
  P.glow(1.8, 2.4, 1.8, x, y0 + H - 2.4, z, LAMP, 2);
  P.cyl(.2, 1.5, 1.2, x, y0 + H - .6, z, T.iron, { seg: 5, hull: false });
}

/** A brick stack: a square plinth to y0, a round tapered shaft to `top` with iron bands, a corbelled cap; smoke. */
function brickStack(P, x, z, y0, base, top, rBot, rTop, T, bands = [.3, .6, .87]) {
  if (y0 > 0) {
    P.box(base, y0, base, x, y0 / 2, z, T.brick, BRICK);
    P.box(base + .8, .8, base + .8, x, y0 + .4, z, STONE, thin);
  }
  const h = top - y0 - 2.6;
  P.cyl(rTop, rBot, h, x, y0 + h / 2, z, T.brick, { seg: 10, ...BRICK });
  for (const t of bands) { const r = rBot + (rTop - rBot) * t + .22; P.cyl(r, r, .7, x, y0 + h * t, z, T.iron, { seg: 10, hull: false }); }
  P.cyl(rTop + .9, rTop + .15, 2.6, x, top - 1.3, z, T.brickD, { seg: 10 });
  P.cyl(rTop + .35, rTop + .35, .3, x, top + .15, z, SOOT, { seg: 10, hull: false });
  P.smoke(x, top + 1.2, z);
}

/** Crates [dx, dz, size, y] and barrels [dx, dz] near (x, z). */
function cargo(P, x, z, T, crates, barrels) {
  for (const [dx, dz, s, y] of crates) P.box(s, s, s, x + dx, y + s / 2, z + dz, mixHex(TIMBER, 0xc49a62, .35), { mat: MAT.wood, uv: (px, py, pz) => [px + pz, py], hull: false });
  for (const [dx, dz] of barrels) {
    P.cyl(2.5, 2.5, 6.4, x + dx, 3.2, z + dz, TIMBER, { seg: 8, hull: false });
    P.cyl(2.65, 2.65, .6, x + dx, 4.4, z + dz, T.iron, { seg: 8, hull: false });
  }
}

// ---------------------------------------------------------------- 红砖工厂 brick-factory

function brickFactory(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  const x0 = -38, W = 56, cx = x0 + W / 2, zf = 8, D = 30, cz = zf - D / 2, H = 84;
  // the mill: a dark plinth, the brick walls, stone string courses at each floor and the cornice
  P.box(W + 1, 3, D + 1, cx, 1.5, cz, T.brickD, BRICK);
  P.box(W, H, D, cx, H / 2, cz, T.brick, { ...BRICK, lines: true });
  for (const y of [30, 57]) P.box(W + .9, .9, D + .9, cx, y, cz, STONE, thin);
  P.box(W + 1.6, 1.4, D + 1.6, cx, H + .7, cz, STONE);
  // seven bays between brick piers, the middle one wide for the cart gate; arched windows on three floors
  const edges = [0, 6.6, 13.2, 19.8, 36.2, 42.8, 49.4, 56], bayX = (i) => x0 + (edges[i] + edges[i + 1]) / 2;
  for (const e of edges) P.box(1.4, H, .9, x0 + e, H / 2, zf + .45, T.brick, BRICK);
  const floors = [[6, 15, 2], [34, 15, 1], [61, 15, 1]];
  for (const [f, [y, h, lit]] of floors.entries()) {
    // (a continuous stone sill band a floor, broken only by the gate)
    if (f) P.box(W + .4, .7, 1.5, cx, y - .35, zf + .75, STONE, thin);
    else for (const x of [x0 + 9.8, x0 + 46.2]) P.box(20, .7, 1.5, x, y - .35, zf + .75, STONE, thin);
    for (let i = 0; i < 7; i++) {
      if (f === 0 && i === 3) continue;
      archWindow(P, bayX(i), y, zf, i === 3 ? 9 : 4.8, h, 0, T.iron, (i + f + variant) % 5 === 0 ? 0 : lit, i === 3 || f === 0 ? 2 : 1, false);
    }
  }
  // the cart gate (13 × 24 units: a person walks in), lamps on the piers either side
  const gx = cx;
  prism(P, archPts(7.6, 17.6, 6), .5, { x: gx, z: zf + .3 }, STONE);
  prism(P, archPts(6.6, 17.6, 6), .5, { x: gx, z: zf + .6 }, mixHex(T.paint, IRON, .45));
  P.box(.4, 24, .3, gx, 12, zf + .95, T.iron, thin);
  for (const y of [5, 12]) P.box(13, .4, .3, gx, y, zf + .95, T.brass, thin);
  for (const s of [-1, 1]) {
    P.box(.5, .5, 2.2, gx + s * 8.2, 21, zf + 1.1, T.iron, thin);
    P.glow(1.3, 1.8, 1.3, gx + s * 8.2, 19.8, zf + 2, LAMP, 2);
  }
  // side windows on the street end (−X) and the back
  for (const [y, h] of floors) for (const z of [cz - 7, cz + 7]) archWindow(P, x0, y, z, 4.2, h, -Math.PI / 2, T.iron, 1, 0);
  for (const [y, h] of floors) for (let i = 0; i < 7; i += 2) P.pane(4.2, h, bayX(i), y + h / 2, cz - D / 2 - .1, Math.PI, GLASS, 1);
  // the gabled iron roof with a louvred ridge vent
  const ridge = gableRoof(P, cx, cz, W, D, H + 1.4, 12, T.brick, T.roof);
  P.box(W * .62, 2.6, 3.2, cx - 3, ridge + 1.1, cz, T.iron, thin);
  P.box(W * .64, .7, 4.4, cx - 3, ridge + 2.7, cz, T.roof, thin);
  for (let i = 0; i < 6; i++) P.box(.3, 1.6, .2, cx - 3 - W * .27 + i * W * .108, ridge + 1.1, cz + 1.65, T.ironL, thin);
  // the cast-iron sign on the eaves: a painted board, a brass rim, raised letters, two gooseneck lamps
  const sy = H + 6.2, sz = zf - 1;
  for (const s of [-1, 1]) P.box(.7, 6, .7, cx + s * 11, H + 3, sz, T.iron, thin);
  P.box(25, 5, .7, cx, sy, sz, T.paint);
  P.box(26, .6, .9, cx, sy + 2.7, sz, T.brass, thin);
  P.box(26, .6, .9, cx, sy - 2.7, sz, T.brass, thin);
  for (let i = 0; i < 7; i++) P.box(i % 3 === 1 ? 1.4 : 1.9, 2.6, .3, cx - 9.6 + i * 3.2, sy, sz + .45, i % 2 ? CREAM : T.brass, thin);
  for (const s of [-1, 1]) {
    P.beam([cx + s * 8, sy + 3.2, sz], [cx + s * 8, sy + 3.2, sz + 2.2], .35, T.iron, false);
    P.glow(1.1, .8, 1.1, cx + s * 8, sy + 2.7, sz + 2.4, LAMP, 2);
  }
  // the stair tower at the east end: taller than the roof, a pyramid cap (or a sprinkler tank)
  const tx = x0 + W + 5.5, tz = zf - 7, tw = 11, td = 13, th = 112;
  P.box(tw + .8, 3, td + .8, tx, 1.5, tz, T.brickD, BRICK);
  P.box(tw, th, td, tx, th / 2, tz, T.brick, { ...BRICK, lines: true });
  P.box(tw + 1.4, 1.4, td + 1.4, tx, th + .7, tz, STONE);
  for (const [f, y] of [6, 34, 61, 88].entries()) archWindow(P, tx, y, tz + td / 2, 3.6, f ? 13 : 15, 0, T.iron, f % 2 ? 1 : 2, 1);
  P.cyl(1.9, 1.9, .6, tx, th - 5, tz + td / 2 + .2, T.brass, { seg: 10, rx: Math.PI / 2, hull: false });
  P.glass(new CircleGeometry(1.4, 10).translate(tx, th - 5, tz + td / 2 + .55), GLASS, 1);
  if (variant % 2) {
    P.cyl(4.4, 4.4, 6.5, tx, th + 4.6, tz, T.iron, { seg: 10 });
    for (const y of [th + 2.6, th + 6.6]) P.cyl(4.6, 4.6, .5, tx, y, tz, T.brass, { seg: 10, hull: false });
    P.cyl(.4, 4.6, 1.6, tx, th + 8.6, tz, T.roof, { seg: 10 });
  } else {
    P.cyl(0, (tw + 1.4) * .74, 8.5, tx, th + 5.65, tz, T.roof, { seg: 4, ry: Math.PI / 4, ...roofUv(false) });
    P.cyl(.2, .5, 3, tx, th + 11.4, tz, T.brass, { seg: 5, hull: false });
  }
  // the engine house: a tall arched window, a hipped roof; the stack behind it, a coal heap
  const ex = x0 + W + 14.6, ez = zf - 4.5, ew = 7.2, ed = 15, eh = 40;
  P.box(ew, eh, ed, ex, eh / 2, ez, T.brick, BRICK);
  P.box(ew + .9, .9, ed + .9, ex, eh + .4, ez, STONE, thin);
  frustum(P, ex, eh + .8, ez, ew + 1.6, ed + 1.6, 1.2, ed * .55, 5, T.roof);
  archWindow(P, ex, 5, ez + ed / 2, 4.2, 26, 0, T.iron, 2, 2);
  brickStack(P, 31, -18, 16, 9, 150, 4.6, 3.2, T);
  P.cyl(0, 6, 6, 33, 3, 18, COKE, { seg: 7 });
  P.box(5, 2.4, 3.4, 24, 1.2, 19.5, T.iron, thin);
  // downpipes; a gas lamp by the yard
  for (const x of [x0 + .6, x0 + W - .6]) P.box(.6, H, .6, x, H / 2, zf + 1.2, T.iron, thin);
  gasLamp(P, -32, 0, 18, 38, T);
}

function brickFactoryLow(P0, { pal }) {
  const P = grow(P0), T = steamTones(pal, false);
  const x0 = -38, W = 56, cx = x0 + W / 2, zf = 8, D = 30, cz = zf - D / 2, H = 84;
  P.box(W, H, D, cx, H / 2, cz, T.brick);
  prism(P, [[-D / 2 - 1, 0], [D / 2 + 1, 0], [0, 12]], W + 2, { x: cx, y: H, z: cz, ry: Math.PI / 2 }, T.roof);
  for (const [y, lit] of [[14, 2], [42, 1], [69, 1]]) P.pane(W - 3, 13, cx, y, zf + .1, 0, GLASS, lit);
  P.box(25, 5, 1, cx, H + 6, zf - 1, T.paint);
  P.box(11, 112, 13, x0 + W + 5.5, 56, zf - 7, T.brick);
  P.cyl(0, 8.5, 8.5, x0 + W + 5.5, 112 + 4.25, zf - 7, T.roof, { seg: 4, ry: Math.PI / 4 });
  P.box(7.2, 40, 15, x0 + W + 14.6, 20, zf - 4.5, T.brick);
  P.cyl(3.2, 4.6, 150, 31, 75, -18, T.brick, { seg: 6 });
}

// ---------------------------------------------------------------- 储气柜 gasometer

function gasometer(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  const bell = mixHex(T.paint, 0x6a6e6b, .4), bellD = mixHex(bell, IRON, .45);
  const open = (r0, r1, h, x, y, z, col, seg = 20, o = {}) => {
    P.put(new CylinderGeometry(r0, r1, h, seg, 1, true).translate(x, y, z), col, o.mat ?? MAT.plain, o.uv ?? null, { hull: o.hull });
  };
  // the brick tank the bell floats in, its stone coping
  const fill = [.55, .85, .3][variant % 3];
  open(27.6, 28, 7, 0, 3.5, 0, T.brick, 20, BRICK);
  const cop = new RingGeometry(fill > .5 ? 25.2 : 24.3, 28.3, 20, 1);
  cop.rotateX(-Math.PI / 2);
  P.put(cop.translate(0, 7, 0), STONE, MAT.plain, null, thin);
  // the bell: two lifts (the lower one shows when it is fuller), grip rings, a shallow crown
  const top = 9 + fill * 52, mid = 7 + (top - 7) * .48;
  if (fill > .5) {
    open(25, 25, mid - 6.5, 0, (mid + 6.5) / 2, 0, bell);
    open(25.35, 25.35, 1.1, 0, mid, 0, bellD, 20, thin);
  }
  const y0 = fill > .5 ? mid : 6.5;
  open(24.1, 24.1, top - y0, 0, (top + y0) / 2, 0, bell);
  open(24.45, 24.45, 1.1, 0, top - .4, 0, bellD, 20, thin);
  open(9, 24.1, 3.4, 0, top + 1.7, 0, T.roof);
  const cap = new CircleGeometry(9, 12);
  cap.rotateX(-Math.PI / 2);
  P.put(cap.translate(0, top + 3.4, 0), T.roof, MAT.plain, null, thin);
  P.box(2.4, 1.6, 2.4, 0, top + 4.2, 0, T.iron, thin);
  // the guide frame: eight columns with brass capitals, two tiers of girders, the ring girder on
  // top (two rails), cross bracing in every other bay; rollers on the bell run in the columns
  const R = 28.4, N = 8, col = (k) => { const a = (k + .5) * Math.PI * 2 / N; return [Math.sin(a) * R, Math.cos(a) * R]; };
  for (let k = 0; k < N; k++) {
    const [x, z] = col(k), [nx, nz] = col(k + 1);
    P.box(2.8, 2, 2.8, x, 1, z, STONE, thin);
    P.cyl(1.05, 1.3, 68, x, 35, z, T.iron, { seg: 6 });
    P.box(2.8, 1.4, 2.8, x, 69.7, z, T.brass, thin);
    for (const [y, t] of [[26, .9], [48, .9], [68.4, 1.1], [71.8, 1.6]]) P.beam([x, y, z], [nx, y, nz], t, T.iron, false);
    if (k % 2 === 0) {
      P.beam([x, 26, z], [nx, 48, nz], .7, T.ironL, false);
      P.beam([nx, 26, nz], [x, 48, z], .7, T.ironL, false);
    }
    const a = (k + .5) * Math.PI * 2 / N;
    P.beam([Math.sin(a) * 24.3, top - .6, Math.cos(a) * 24.3], [Math.sin(a) * (R - 1.2), top - .6, Math.cos(a) * (R - 1.2)], .6, T.ironL, false);
  }
  // the valve house on the front corner: double doors a person walks through, a lit window, a lamp
  const hx = 27, hz = 28.3, hw = 15, hd = 10.6, hh = 26;
  P.box(hw, hh, hd, hx, hh / 2, hz, T.brick, BRICK);
  P.box(hw + .8, .8, hd + .8, hx, hh + .4, hz, STONE, thin);
  frustum(P, hx, hh + .8, hz, hw + .8, hd + .8, 4, 2, 3, T.roof);
  P.box(14, 24.8, .4, hx, 12.4, hz + hd / 2 + .2, STONE, thin);
  P.box(13, 24, .4, hx, 12, hz + hd / 2 + .45, mixHex(T.paint, IRON, .4), thin);
  P.box(.3, 24, .3, hx, 12, hz + hd / 2 + .75, T.iron, thin);
  for (const s of [-1, 1]) P.box(.8, .8, .3, hx + s * 1.2, 12, hz + hd / 2 + .8, T.brass, thin);
  P.pane(3, 4, hx + hw / 2 + .05, 18, hz, Math.PI / 2, GLASS, 1);
  gasLamp(P, 12, 0, 31, 38, T);
}

function gasometerLow(P0, { pal, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, false);
  const bell = mixHex(T.paint, 0x6a6e6b, .4);
  const top = 9 + [.55, .85, .3][variant % 3] * 52;
  P.put(new CylinderGeometry(28, 28, 7, 12, 1, true).translate(0, 3.5, 0), T.brick, MAT.plain, null, thin);
  P.cyl(24.2, 24.2, top - 6.5, 0, (top + 6.5) / 2, 0, bell, { seg: 12 });
  P.cyl(9, 24.2, 3.4, 0, top + 1.7, 0, T.roofRaw, { seg: 12 });
  for (let k = 0; k < 8; k++) {
    const a = (k + .5) * Math.PI / 4, b = (k + 1.5) * Math.PI / 4;
    P.box(1.8, 70, 1.8, Math.sin(a) * 28.4, 35, Math.cos(a) * 28.4, T.iron);
    P.beam([Math.sin(a) * 28.4, 71, Math.cos(a) * 28.4], [Math.sin(b) * 28.4, 71, Math.cos(b) * 28.4], 1.8, T.iron);
  }
  P.box(15, 26, 10.6, 27, 13, 28.3, T.brick);
  P.glow(2, 2.4, 2, 12, 36.6, 31, LAMP, 2);
}

// ---------------------------------------------------------------- 铸造厂 foundry (sawtooth casting hall)

function foundry(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  // the casting hall: brick walls, a sawtooth roof of three bays glazed toward +X
  const hx0 = -38, hw = 50, hcx = hx0 + hw / 2, hzf = 10, hd = 37, hcz = hzf - hd / 2, hh = 62, rise = 12;
  P.box(hw + 1, 3, hd + 1, hcx, 1.5, hcz, T.brickD, BRICK);
  P.box(hw, hh, hd, hcx, hh / 2, hcz, T.brick, { ...BRICK, lines: true });
  P.box(hw + 1.4, 1.2, hd + 1.4, hcx, hh + .6, hcz, STONE, thin);
  const tooth = hw / 3, a = Math.atan2(rise, tooth);
  for (let i = 0; i < 3; i++) {
    const x = hx0 + (i + .5) * tooth;
    prism(P, [[-tooth / 2, 0], [tooth / 2, 0], [tooth / 2, rise]], hd, { x, y: hh + 1.2, z: hcz }, T.brick, BRICK);
    P.box(Math.hypot(tooth, rise) + .8, .8, hd + 1.6, x - Math.sin(a) * .4, hh + 1.2 + rise / 2 + Math.cos(a) * .4, hcz, T.roof, { rz: a, ...roofUv(true) });
    P.pane(hd - 2, rise - 2, x + tooth / 2 + .08, hh + 1.2 + rise / 2 - .3, hcz, Math.PI / 2, GLASS, 1);
    for (let k = 1; k < 5; k++) P.box(.3, rise - 1.6, .35, x + tooth / 2 + .2, hh + 1.2 + rise / 2 - .3, hcz - hd / 2 + k * hd / 5, T.iron, thin);
  }
  // the hall's great arched doorway (22 × 32 units): dark inside, the glow of the casting floor
  const ox = hcx;
  prism(P, archPts(12, 22, 8), .5, { x: ox, z: hzf + .25 }, STONE);
  prism(P, archPts(10.8, 21.4, 8), .5, { x: ox, z: hzf + .45 }, 0x1d1716);
  P.glow(20, 2.2, .4, ox, 1.6, hzf + .55, MOLTEN, 4);
  P.glow(9, 5, .4, ox - 3, 7, hzf + .6, FURNACE, 4);
  P.box(21.6, 1, .6, ox, 21.4, hzf + .8, T.iron, thin);
  for (const s of [-1, 1]) archWindow(P, ox + s * 17.5, 8, hzf, 6, 30, 0, T.iron, 2, 2);
  for (let i = 0; i < 5; i++) archWindow(P, ox + (i - 2) * 8.6, 47, hzf, 3, 7, 0, T.iron, 1, 0);
  for (const z of [hcz - 11, hcz, hcz + 11]) archWindow(P, hx0, 8, z, 5.4, 28, -Math.PI / 2, T.iron, 1, 2);
  for (const x of [hx0 + .6, hx0 + hw - .6]) P.box(1.3, hh, .9, x, hh / 2, hzf + .45, T.brick, BRICK);
  // the furnace house: two arched furnace mouths glowing red under raised iron doors, a hipped roof
  const fx0 = 12, fw = 26, fcx = fx0 + fw / 2, fzf = 6, fd = 25, fcz = fzf - fd / 2, fh = 86;
  P.box(fw + 1, 3, fd + 1, fcx, 1.5, fcz, T.brickD, BRICK);
  P.box(fw, fh, fd, fcx, fh / 2, fcz, T.brick, { ...BRICK, lines: true });
  P.box(fw + 1.4, 1.2, fd + 1.4, fcx, fh + .6, fcz, STONE, thin);
  frustum(P, fcx, fh + 1.2, fcz, fw + 2, fd + 2, fw * .5, fd * .3, 6, T.roof);
  for (const s of [-1, 1]) {
    const mx = fcx + s * 6.2;
    prism(P, archPts(5, 9, 6), .6, { x: mx, z: fzf + .3 }, STONE);
    prism(P, archPts(4, 8.4, 6), .4, { x: mx, z: fzf + .55 }, 0x3a1410);
    P.glow(7, 5.4, .3, mx, 3.8, fzf + .78, FURNACE, 4);
    P.glow(4.6, 2.6, .3, mx, 9.6, fzf + .7, MOLTEN, 4);
    P.box(10.4, 5, .9, mx, 20, fzf + 1.1, T.iron);
    for (const y of [18.4, 21.6]) P.box(10, .4, .3, mx, y, fzf + 1.6, T.brass, thin);
    P.beam([mx, 22.5, fzf + 1.1], [mx, 30, fzf + .4], .4, SOOT, false);
  }
  for (let i = 0; i < 4; i++) archWindow(P, fx0 + 4 + i * 6, 44, fzf, 3.6, 16, 0, T.iron, 1, 1);
  // two iron cupola stacks through the roof, spark arrestor caps; the tall brick stack behind
  for (const x of [fx0 + 7, fx0 + 19]) {
    const z = fcz - 2;
    P.cyl(2.7, 2.9, 32, x, fh + 16, z, T.iron, { seg: 10 });
    P.cyl(3.2, 3.2, .8, x, fh + 8, z, T.brass, { seg: 10, hull: false });
    P.cyl(1.3, 3.7, 2.6, x, fh + 33.3, z, T.iron, { seg: 10 });
    P.smoke(x, fh + 35.5, z);
  }
  brickStack(P, 31, -24.5, 14, 9.5, 150, 4.6, 3.2, T);
  // the gantry crane over the yard (people walk under it): four iron columns, two runway girders,
  // the bridge and trolley, the hook and the ladle pouring a glowing stream into the sand moulds
  const gy = 48, cols = [[-36, 13.5], [-36, 28.5], [8, 13.5], [8, 28.5]];
  for (const [x, z] of cols) {
    P.box(1.8, gy, 1.8, x, gy / 2, z, T.iron);
    P.box(2.6, 1, 2.6, x, .5, z, STONE, thin);
  }
  for (const z of [13.5, 28.5]) {
    P.box(46, 2.4, 1.6, -14, gy + 1.2, z, T.iron);
    for (const x of [-36, 8]) P.beam([x, gy - 6, z], [x + (x < 0 ? 6 : -6), gy, z], .7, T.iron, false);
  }
  const bx = -16 + (variant % 3) * 3;
  P.box(2.6, 2.6, 16.8, bx, gy + 3.7, 21, mixHex(T.paint, IRON, .3));
  P.box(4.2, 2, 4, bx, gy + 6, 21, T.iron, thin);
  const ly = 12, lz = 21;
  for (const s of [-1, 1]) P.beam([bx + s * .6, gy + 2.4, lz], [bx + s * 3.6, ly + 9.8, lz], .4, SOOT, false);
  P.box(8, .7, .7, bx, ly + 9.8, lz, T.iron, thin);
  for (const s of [-1, 1]) P.box(.6, 4.4, .6, bx + s * 3.9, ly + 7.8, lz, T.iron, thin);
  P.cyl(4.6, 3.4, 6.6, bx, ly + 3.3, lz, T.iron, { seg: 10 });
  P.cyl(4.85, 4.85, .7, bx, ly + 6.3, lz, T.brass, { seg: 10, hull: false });
  P.glass(new CircleGeometry(4.2, 10).rotateX(-Math.PI / 2).translate(bx, ly + 6.7, lz), MOLTEN, 4);
  P.box(2.2, .9, 1.4, bx + 5, ly + 6, lz, T.iron, { rz: -.4, hull: false });
  P.glow(.9, ly + 4.1, .9, bx + 6.1, (ly + 6.4 + 2.2) / 2 - .1, lz, MOLTEN, 4);
  for (const [x, z, w] of [[bx + 6.1, lz, 7], [bx - 2, lz + 4.6, 6], [bx - 9, lz - 1, 7]]) {
    P.box(w, 2.2, 5, x, 1.1, z, SAND, thin);
    P.box(w * .5, .3, 2.6, x, 2.3, z, SOOT, thin);
  }
  P.glow(2.2, .3, 1.6, bx + 6.1, 2.35, lz, FURNACE, 4);
  // pig iron by the furnace house, a coke heap, a lamp at the gate
  for (let i = 0; i < 4; i++) P.box(6, 1.1, 1.6, 26, .55 + (i >> 1) * 1.1, 15 + (i % 2) * 2.2 + (i >> 1) * 1.1, mixHex(IRON, 0x7a4a36, .3), thin);
  P.cyl(0, 5.4, 6, 30, 3, 24, COKE, { seg: 7 });
  gasLamp(P, 16, 0, 27.5, 38, T);
}

function foundryLow(P0, { pal }) {
  const P = grow(P0), T = steamTones(pal, false);
  P.box(50, 62, 37, -13, 31, -8.5, T.brick);
  for (let i = 0; i < 3; i++) prism(P, [[-8.33, 0], [8.33, 0], [8.33, 12]], 37, { x: -38 + (i + .5) * 16.67, y: 62, z: -8.5 }, T.roof);
  P.glow(21, 30, .4, -13, 15, 10.2, MOLTEN, 4);
  P.box(26, 86, 25, 25, 43, -6.5, T.brick);
  P.glow(16, 8, .4, 25, 4.5, 6.2, FURNACE, 4);
  for (const x of [19, 31]) P.cyl(2.8, 2.8, 36, x, 86 + 16, -8.5, T.iron, { seg: 6 });
  P.cyl(3.2, 4.6, 150, 31, 75, -24.5, T.brick, { seg: 6 });
  for (const z of [13.5, 28.5]) {
    P.box(46, 2.4, 1.6, -14, 49.2, z, T.iron);
    for (const x of [-36, 8]) P.box(1.8, 48, 1.8, x, 24, z, T.iron);
  }
}

// ---------------------------------------------------------------- 砖砌仓库 brick-warehouse

function brickWarehouse(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  const x0 = -25, W = 42, cx = x0 + W / 2, zf = 9, D = 24, cz = zf - D / 2, H = 54;
  P.box(W + 1, 2.4, D + 1, cx, 1.2, cz, T.brickD, BRICK);
  P.box(W, H, D, cx, H / 2, cz, T.brick, { ...BRICK, lines: true });
  P.box(W + .8, .8, D + .8, cx, 28, cz, STONE, thin);
  gableRoof(P, cx, cz, W, D, H, 10, T.brick, T.roof, { over: 1.2 });
  // four narrow bays and the wide loading bay in the middle
  const edges = [0, 6.5, 13, 29, 35.5, 42], bayX = (i) => x0 + (edges[i] + edges[i + 1]) / 2;
  for (const e of edges) P.box(1.3, H, .8, x0 + e, H / 2, zf + .4, T.brick, BRICK);
  // windows with iron shutters (swung open off the pier, or shut over the glass), stone heads and sills
  for (const i of [0, 1, 3, 4]) {
    const x = bayX(i);
    for (const [f, y] of [6, 33].entries()) {
      const shut = (i + f + variant) % 3 === 0;
      P.pane(4.4, 13, x, y + 6.5, zf + .12, 0, GLASS, f === 0 && (i + variant) % 2 ? 0 : 1);
      P.box(5.6, 1.4, .7, x, y + 13.7, zf + .35, STONE, thin);
      P.box(5.4, .6, .9, x, y - .3, zf + .45, STONE, thin);
      if (shut) P.box(4.6, 13.2, .3, x, y + 6.5, zf + .5, T.iron, thin);
      else P.box(2.2, 13, .3, x - 2.6, y + 6.5, zf + 1, T.iron, { ry: 1.1, hull: false });
    }
  }
  // the painted name board on the street end (+X), the side windows
  const ex = x0 + W;
  for (const z of [cz - 6, cz + 6]) P.pane(4.4, 12, ex + .1, 40, z, Math.PI / 2, GLASS, 1);
  P.box(.5, 3, 19, ex + .3, 49.5, cz, T.paint, thin);
  for (let i = 0; i < 5; i++) P.box(.25, 1.8, 1.8, ex + .6, 49.5, cz - 6.4 + i * 3.2, CREAM, thin);
  // the loading bay: an iron ground door on its rail (13 × 24 units: a person walks in), the loading
  // door above with its gate, the hoist housing (a timber lucam) on the eaves, its jib, a crate
  const lx = cx;
  P.box(15.4, 26, .6, lx, 13, zf + .3, STONE, thin);
  P.box(13.4, 24.6, .5, lx, 12.3, zf + .62, mixHex(T.paint, IRON, .5));
  P.beam([lx - 6.2, 1, zf + .95], [lx + 6.2, 23.4, zf + .95], .4, T.iron, false);
  P.beam([lx + 6.2, 1, zf + .95], [lx - 6.2, 23.4, zf + .95], .4, T.iron, false);
  P.box(17, .5, .5, lx + 1.6, 25.6, zf + 1, T.iron, thin);
  P.box(8.4, 15.6, .5, lx, 40.6, zf + .45, STONE, thin);
  P.box(7.2, 14.6, .4, lx, 40.3, zf + .75, TIMBER_D, { mat: MAT.wood, uv: (x, y, z) => [x + z, y], hull: false });
  P.box(8, .5, 2.4, lx, 32.6, zf + 1.6, T.iron, thin);
  for (const s of [-1, 1]) P.box(.3, 4, .3, lx + s * 3.7, 34.8, zf + 2.6, T.iron, thin);
  P.box(7.6, .3, .3, lx, 36.7, zf + 2.6, T.iron, thin);
  const ly = 49, ld = 4.6, lucam = mixHex(TIMBER, 0xd8c39a, .25), wood = { mat: MAT.wood, uv: (x, y, z) => [x + z, y] };
  P.box(10, 13, ld + 1, lx, ly + 6.5, zf + ld / 2 - .5, lucam, wood);
  gableRoof(P, lx, zf + ld / 2 - .5, 10, ld + 1, ly + 13, 4, lucam, T.roof, { alongZ: true, over: .9, t: .7, mat: wood });
  P.box(5.6, 7, .3, lx, ly + 4.5, zf + ld + .05, TIMBER_D, thin);
  const hook = zf + ld + 1.6;
  P.beam([lx, ly + 14.4, zf + 1], [lx, ly + 14.4, hook + .8], .9, T.iron);
  P.cyl(1.1, 1.1, .6, lx, ly + 13.4, hook, T.brass, { seg: 8, rz: Math.PI / 2, hull: false });
  P.beam([lx, ly + 13.2, hook], [lx, 44.5, hook], .22, 0xb9a77f, false);
  P.box(4, 4, 4, lx, 42.5, hook, mixHex(TIMBER, 0xc49a62, .35), { mat: MAT.wood, uv: (x, y, z) => [x + z, y], hull: false });
  // a small office stove stack (smoke), a wall lamp by the door; crates and barrels out front
  P.box(3, 14, 3, x0 + 6, H + 7, cz - 5, T.brick, BRICK);
  P.box(3.6, .7, 3.6, x0 + 6, H + 14.35, cz - 5, STONE, thin);
  P.smoke(x0 + 6, H + 15.6, cz - 5);
  P.box(.4, .4, 1.8, x0 + 29, 23, zf + 1.6, T.iron, thin);
  P.glow(1.3, 1.7, 1.3, x0 + 29, 22, zf + 2.6, LAMP, 2);
  cargo(P, 21, 1, T, [[0, 0, 6.5, 0], [1, 7.5, 5.5, 0], [.5, 1, 5, 6.5]], [[2.6, 12.5], [-2, 12.8], [3, -7]]);
  cargo(P, -21, 13.2, T, [[0, 0, 5, 0], [5.6, .3, 4.4, 0], [2.4, .1, 4, 5]], []);
}

function brickWarehouseLow(P0, { pal }) {
  const P = grow(P0), T = steamTones(pal, false);
  P.box(42, 54, 24, -4, 27, -3, T.brick);
  prism(P, [[-13, 0], [13, 0], [0, 10.5]], 44, { x: -4, y: 54, z: -3, ry: Math.PI / 2 }, T.roof);
  for (const y of [12.5, 39.5]) P.pane(36, 12, -4, y, 9.1, 0, GLASS, 1);
  P.box(10, 15, 5.6, -4, 56.5, 11.3, mixHex(TIMBER, 0xd8c39a, .25));
  P.box(3, 14, 3, -19, 61, -8, T.brick);
  P.box(13.4, 24.6, .6, -4, 12.3, 9.3, mixHex(T.paint, IRON, .5));
  P.box(8, 10, 8, 21, 5, 3, TIMBER);
}

// ---------------------------------------------------------------- 有轨电车站 tram-stop

function tramStop(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  // the platform on the pavement (−Z), its granite kerb
  P.box(58, 1.2, 11.4, 0, .6, -6.3, 0xb8b0a2, { mat: MAT.stone, uv: (x, y, z) => [(x + z), y], hull: false });
  P.box(58, 1.4, .8, 0, .7, -.4, 0x8f887d, thin);
  // the canopy: three cast-iron columns, brackets, a glass roof sloping to the street, a fretted
  // valance; high enough for a person under it, over the tram's roof
  const yb = 30, yf = 29.2, yk = 31.6, cw = 46, zc = -8.4, dz = 10.8;
  for (const x of [-18, 0, 18]) {
    P.cyl(1.05, 1.2, 1.6, x, 2, zc, T.iron, { seg: 6, hull: false });
    P.cyl(.55, .62, yb - 2.8, x, 2.8 + (yb - 2.8) / 2, zc, T.iron, { seg: 6, hull: false });
    P.cyl(1.05, .6, 1, x, yb + .2, zc, T.brass, { seg: 6, hull: false });
    P.beam([x, yb - 3, zc], [x, yf, -.8], .45, T.iron, false);
    P.beam([x, yb - 1.5, zc], [x, yk, -11.6], .45, T.iron, false);
  }
  for (const [z, y] of [[-.8, yf], [-11.6, yk]]) P.box(cw + 1, .7, .7, 0, y, z, T.iron, thin);
  const slope = Math.atan2(yk - yf, dz), glassG = new PlaneGeometry(cw, Math.hypot(dz, yk - yf));
  glassG.rotateX(-Math.PI / 2 + slope);
  P.glass(glassG.translate(0, (yf + yk) / 2 + .45, -6.2), CANOPY, 0);
  if (snow) P.box(cw, .5, dz - .4, 0, (yf + yk) / 2 + .85, -6.2, STEAM_SNOW, { rx: slope, hull: false });
  for (let i = 0; i < 6; i++) P.box(.4, .45, dz + .4, -cw / 2 + i * cw / 5, (yf + yk) / 2 + .55, -6.2, T.iron, { rx: slope, hull: false });
  P.box(cw + 1.4, 1.4, .3, 0, yf - .9, -.45, T.paint, thin);
  for (let i = 0; i < 12; i++) {
    const x = -cw / 2 + 1.7 + i * (cw - 3.4) / 11;
    P.tri([[x - 1.8, yf - 1.6, -.28], [x + 1.8, yf - 1.6, -.28], [x, yf - 3, -.28]], T.paint);
  }
  P.box(cw + 1.6, .9, .6, 0, yk + .8, -11.6, T.brass, thin);
  // a bench, the timetable board on a column, the stop sign (an enamel disc on a post), a gas lamp
  P.box(14, .8, 3, -9, 6.5, -8.8, TIMBER, { mat: MAT.wood, uv: (x, y, z) => [x, z], hull: false });
  P.box(14, 3.2, .6, -9, 9.4, -10.3, TIMBER, { mat: MAT.wood, uv: (x, y, z) => [x, y], hull: false });
  for (const s of [-1, 1]) P.box(.7, 5.8, 3.2, -9 + s * 6, 4.1, -9.2, T.iron, thin);
  P.box(5, 6.5, .5, 18, 13, zc + .65, CREAM, thin);
  P.box(5.4, .7, .7, 18, 16.6, zc + .65, T.paint, thin);
  P.cyl(.45, .55, 21, 26, 11.7, -4, T.iron, { seg: 5, hull: false });
  P.cyl(3.4, 3.4, .5, 26, 19.4, -4, T.paint, { seg: 12, rx: Math.PI / 2, hull: false });
  P.box(6, 1.6, .3, 26, 19.4, -3.6, CREAM, thin);
  P.cyl(.2, .5, 1.4, 26, 22.9, -4, T.brass, { seg: 5, hull: false });
  gasLamp(P, -27.6, 1.2, -4, 32, T);
  // the tram at the kerb: rails, a single truck on four wheels, the livery (paint below, cream round
  // the windows, a brass line), open end platforms a person stands on under the roof, dash panels and
  // headlamps, a clerestory roof, the destination boxes, the trolley pole up to the (unmodelled) wire
  const tz = 6, tl = 34, tw = 10, liv = T.paint, cream = CREAM;
  for (const z of [tz - 3, tz + 3]) P.box(58, .3, .6, 0, .15, z, 0x6d6a66, thin);
  for (const x of [-8, 8]) for (const z of [tz - 3, tz + 3]) P.cyl(2.4, 2.4, .6, x, 2.4, z + Math.sign(z - tz) * .2, WHEEL, { seg: 8, rx: Math.PI / 2, hull: false });
  P.box(24, 2, tw - 3.6, 0, 3.4, tz, WHEEL, thin);
  P.box(tl, 8.5, tw, 0, 8.75, tz, liv);
  P.box(tl + .2, .5, tw + .2, 0, 13.1, tz, T.brass, thin);
  P.box(tl, 9.8, tw, 0, 18.1, tz, cream);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) P.pane(4.4, 6.6, -13.75 + i * 5.5, 18.3, tz + s * (tw / 2 + .06), s > 0 ? 0 : Math.PI, GLASS, 1);
  P.box(tl + 11, .9, tw + 1.2, 0, 23.45, tz, snow ? STEAM_SNOW : mixHex(cream, IRON, .2));
  P.box(tl - 8, 2, tw * .5, 0, 24.9, tz, cream, thin);
  for (const s of [-1, 1]) P.pane(tl - 9, 1.2, 0, 24.9, tz + s * (tw * .25 + .05), s > 0 ? 0 : Math.PI, GLASS, 1);
  for (const s of [-1, 1]) {
    P.box(5.5, .7, tw - .4, s * (tl / 2 + 2.75), 4.4, tz, WHEEL, thin);
    P.box(.8, 6.5, tw - .6, s * (tl / 2 + 5.1), 7.6, tz, liv, thin);
    P.box(.45, 18.6, .45, s * (tl / 2 + 4.9), 14.1, tz - tw / 2 + .7, T.brass, thin);
    P.glow(.4, 1.3, 1.3, s * (tl / 2 + 5.55), 8.6, tz, 0xfff1c2, 4);
    P.box(.7, 1.6, 4.6, s * (tl / 2 + 4.8), 25, tz, IRON, thin);
    P.glass(new PlaneGeometry(4, 1.1).rotateY(s * Math.PI / 2).translate(s * (tl / 2 + 5.17), 25, tz), 0xf3e3b0, 4);
  }
  const tip = [(variant % 2 ? 1 : -1) * 18, 32.8, tz];
  P.beam([0, 26.2, tz], tip, .4, IRON, false);
  P.cyl(.6, .6, .3, tip[0], tip[1], tip[2], T.brass, { seg: 6, rx: Math.PI / 2, hull: false });
  P.box(1.8, .8, 1.8, 0, 26.2, tz, IRON, thin);
}

function tramStopLow(P0, { pal }) {
  const P = grow(P0), T = steamTones(pal, false);
  P.box(58, 1.2, 11.4, 0, .6, -6.3, 0xb8b0a2);
  for (const x of [-18, 0, 18]) P.box(1, 29, 1, x, 15.5, -8.4, T.iron);
  P.box(46, .8, 11, 0, 30.8, -6.2, CANOPY, { rx: .22 });
  P.box(34, 18.6, 10, 0, 13.6, 6, T.paint);
  P.pane(32, 6.6, 0, 18.3, 11.1, 0, GLASS, 1);
  P.box(45, .9, 11.2, 0, 23.45, 6, CREAM);
  P.box(.8, 30, .8, -27.6, 16.2, -4, T.iron);
  P.glow(1.8, 2.4, 1.8, -27.6, 31.6, -4, LAMP, 2);
}

// ---------------------------------------------------------------- 飞艇系泊铁塔 airship-mast

function airshipMast(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  const levels = [3, 22, 41, 60, 79, 98, 117, 136], top = 136;
  /** the half-width of the tower at height y: the legs splay out toward the ground in a curve */
  const half = (y) => 4.6 + 11 * Math.pow(1 - (y - 3) / (top - 3), 1.7);
  const corner = (y, sx, sz) => [sx * half(y), y, sz * half(y)];
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [sx, sz] of C) P.box(6, 3, 6, sx * 15.6, 1.5, sz * 15.6, STONE, { mat: MAT.stone, uv: (x, y, z) => [(x + z), y] });
  for (let l = 0; l < levels.length - 1; l++) {
    const y0 = levels[l], y1 = levels[l + 1];
    for (let k = 0; k < 4; k++) {
      const [sx, sz] = C[k], [nx, nz] = C[(k + 1) % 4];
      P.beam(corner(y0, sx, sz), corner(y1, sx, sz), l < 2 ? 1.9 : 1.6, T.iron);
      P.beam(corner(y1, sx, sz), corner(y1, nx, nz), 1.05, T.iron, false);
      // (one diagonal a face a bay, alternating: the lattice reads as a zigzag up each face; none
      // across the front of the booking office's door)
      if (l === 0 && k === 3) continue;
      if ((l + k) % 2) P.beam(corner(y0, sx, sz), corner(y1, nx, nz), .7, T.ironL, false);
      else P.beam(corner(y0, nx, nz), corner(y1, sx, sz), .7, T.ironL, false);
    }
  }
  // the lift shaft up the middle, the booking office at its foot (a door a person walks in, a lamp)
  P.box(2.6, top - 8, 2.6, 0, 8 + (top - 8) / 2, 0, mixHex(T.iron, 0x14161a, .3));
  P.box(20, 28, 12, 0, 14, 3, T.brick, BRICK);
  P.box(21, .9, 13, 0, 28.45, 3, STONE, thin);
  frustum(P, 0, 28.9, 3, 21.4, 13.4, 6, 3, 3.2, T.roof);
  P.box(14, 24.8, .4, -2.6, 12.4, 9.1, STONE, thin);
  P.box(13.2, 24, .4, -2.6, 12, 9.35, mixHex(T.paint, IRON, .4), thin);
  P.box(.3, 24, .3, -2.6, 12, 9.65, T.iron, thin);
  P.pane(3, 4.4, 7.2, 17, 9.05, 0, GLASS, 1);
  P.box(.4, .4, 1.6, 6.4, 22, 9.6, T.iron, thin);
  P.glow(1.2, 1.6, 1.2, 6.4, 21, 10.3, LAMP, 2);
  // the gallery: a deck, a railing, the machinery house (lit windows), lamps on two corners
  const gy = top + .6;
  P.box(15.4, 1.2, 15.4, 0, gy, 0, T.iron);
  for (let k = 0; k < 4; k++) {
    const [sx, sz] = C[k], [nx, nz] = C[(k + 1) % 4];
    P.beam([sx * 7.4, gy + 3.2, sz * 7.4], [nx * 7.4, gy + 3.2, nz * 7.4], .5, T.brass, false);
    P.box(.5, 2.8, .5, sx * 7.4, gy + 1.9, sz * 7.4, T.iron, thin);
  }
  P.box(8, 6, 8, 0, gy + 3.6, 0, T.brick, BRICK);
  P.box(9, .8, 9, 0, gy + 7, 0, T.roof, thin);
  for (const yaw of [0, Math.PI / 2, Math.PI]) P.pane(3.4, 2.4, Math.sin(yaw) * 4.06, gy + 4, Math.cos(yaw) * 4.06, yaw, GLASS, 1);
  for (const [sx, sz] of [[1, -1], [-1, 1]]) P.glow(1.2, 1.6, 1.2, sx * 7.4, gy + 4.4, sz * 7.4, LAMP, 2);
  // the upper mast, the boarding ring, the turning mooring head (a brass turntable, the head, its arm)
  const my = gy + 7.4, hy = my + 10;
  // (the airship lies along the lot's back-right diagonal: side-on to the usual three-quarter view)
  const u = [Math.SQRT1_2, 0, -Math.SQRT1_2], ry = Math.atan2(u[0], u[2]), sideYaw = Math.atan2(-u[2], u[0]), arm = 2.6, ay = hy + 2.2;
  const L = 21, r = 4.4, nose = arm + 1.1, cy = ay - .4, at = (s, dy = 0, side = 0) => [u[0] * s - u[2] * side, cy + dy, u[2] * s + u[0] * side];
  const gondola = cy - r - 1.1, walk = gondola - 1.35;
  P.cyl(1.5, 2.2, 10, 0, my + 5, 0, T.iron, { seg: 8 });
  P.cyl(4, 4, .7, 0, walk - .2, 0, T.iron, { seg: 8, hull: false });
  P.cyl(4.3, 4.3, .3, 0, walk + 2, 0, T.brass, { seg: 8, hull: false });
  P.cyl(3.2, 3.2, 1.1, 0, hy + .55, 0, T.brass, { seg: 10 });
  P.cyl(1, 2.5, 3.4, 0, hy + 2.8, 0, T.iron, { seg: 8 });
  P.glow(1.3, 1.8, 1.3, 0, hy + 5.4, 0, 0xff3b30, 5);
  P.cyl(.2, .8, .9, 0, hy + 6.75, 0, T.brass, { seg: 5, hull: false });
  P.beam([0, ay, 0], [u[0] * arm, ay, u[2] * arm], .9, T.iron, false);
  P.cyl(.9, .5, 1.2, u[0] * (arm + .5), ay, u[2] * (arm + .5), T.brass, { seg: 6, rx: Math.PI / 2, ry, hull: false });
  if (variant % 3 === 2) {
    // (no airship in: the gangway is drawn in against the mast)
    P.box(1.6, .4, 3, u[0] * 4.6, walk, u[2] * 4.6, T.iron, { ry, hull: false });
    return;
  }
  // a small airship moored nose-on: the envelope, a paint band, four tail fins, the gondola (lit
  // windows, a propeller) and the boarding gangway
  const env = new SphereGeometry(1, 10, 6);
  env.scale(L / 2, r, r);
  env.rotateY(ry - Math.PI / 2);
  const [ex, ey, ez] = at(nose + L / 2);
  P.put(env.translate(ex, ey, ez), mixHex(CREAM, 0xb9c2c6, .35), MAT.plain, null, {});
  const band = new CylinderGeometry(r * .93, r * .93, 1, 10, 1, true);
  band.rotateZ(Math.PI / 2);
  band.rotateY(ry - Math.PI / 2);
  const [bx, by, bz] = at(nose + L * .3);
  P.put(band.translate(bx, by, bz), T.paint, MAT.plain, null, thin);
  for (const [dy, side] of [[2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6]]) {
    const [fx, fy, fz] = at(nose + L - 3.2, dy, side);
    P.box(dy ? .3 : 3.4, dy ? 3.4 : .3, 3.4, fx, fy, fz, T.paint, { ry, hull: false });
  }
  const gs = nose + L * .42, [gx, , gz] = at(gs);
  P.box(2.2, 1.8, 6, gx, gondola, gz, T.iron, { ry });
  for (const s of [-1, 1]) {
    const [px, , pz] = at(gs, 0, s * 1.15);
    P.pane(3.6, .9, px, gondola + .15, pz, sideYaw + (s > 0 ? 0 : Math.PI), GLASS, 1);
    const [sx2, sy2, sz2] = at(gs + s * 1.8, -r + .5);
    P.beam([sx2, sy2, sz2], [sx2, gondola + .9, sz2], .25, T.iron, false);
  }
  const [qx, , qz] = at(gs + 3.4);
  P.box(.3, 2.6, .3, qx, gondola, qz, T.brass, { ry, hull: false });
  P.beam(at(3.4, walk - cy), at(gs - 1.6, walk - cy), .9, T.iron, false);
  for (const s of [-1, 1]) P.beam(at(3.4, walk + 1.4 - cy, s * .6), at(gs - 1.6, walk + 1.4 - cy, s * .6), .22, T.brass, false);
}

function airshipMastLow(P0, { pal, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, false);
  const half = (y) => 4.6 + 11 * Math.pow(1 - (y - 3) / 133, 1.7);
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [sx, sz] of C) {
    P.box(4, 2, 4, sx * half(3), 1, sz * half(3), STONE);
    P.beam([sx * half(3), 1.6, sz * half(3)], [sx * half(60), 60, sz * half(60)], 2, T.iron);
    P.beam([sx * half(60), 60, sz * half(60)], [sx * half(136), 136, sz * half(136)], 1.8, T.iron);
  }
  for (const y of [41, 98]) for (let k = 0; k < 4; k++) {
    const [sx, sz] = C[k], [nx, nz] = C[(k + 1) % 4];
    P.beam([sx * half(y), y, sz * half(y)], [nx * half(y), y, nz * half(y)], 1.2, T.iron);
  }
  P.box(20, 28, 12, 0, 14, 3, T.brick);
  P.box(15.4, 1.2, 15.4, 0, 136.6, 0, T.iron);
  P.box(8, 6, 8, 0, 140.2, 0, T.brick);
  P.cyl(1.5, 2.2, 14, 0, 151, 0, T.iron, { seg: 6 });
  P.glow(1.3, 1.8, 1.3, 0, 159.4, 0, 0xff3b30, 5);
  if (variant % 3 !== 2) {
    const env = new SphereGeometry(1, 6, 4);
    env.scale(10.5, 4.4, 4.4);
    env.rotateY(Math.PI / 4);
    P.put(env.translate(Math.SQRT1_2 * 14.2, 155.8, -Math.SQRT1_2 * 14.2), mixHex(CREAM, 0xb9c2c6, .35), MAT.plain, null, {});
  }
}

// ---------------------------------------------------------------- 运河铁桥 canal-bridge

function canalBridge(P0, { pal, snow = false, variant = 0 }) {
  const P = grow(P0), T = steamTones(pal, snow);
  const paint = mixHex(T.paint, IRON, .3), deckC = snow ? STEAM_SNOW : 0x8a8075;
  // span: the canal's half width; ab / mid: the deck on the abutments and over the middle; pr: the
  // parapets' height over the deck (a person's waist)
  const span = 15, ab = 6.2, mid = 8.4, wz = 8.5, pr = 9;
  /** the deck's height at x: the ramps from the ends, flat on the abutments, a camber over the canal */
  const deckY = (x) => {
    const a = Math.abs(x);
    if (a >= 25) return ab * (34.6 - a) / 9.6;
    if (a >= span) return ab;
    return ab + (mid - ab) * (1 - (a / span) ** 2);
  };
  for (const s of [-1, 1]) {
    // the brick abutment with its ramp, the paved walk on it, stone newel piers at the canal edge
    const pts = s > 0 ? [[span, 0], [34.6, 0], [34.6, .5], [25, ab], [span, ab]] : [[-34.6, 0], [-span, 0], [-span, ab], [-25, ab], [-34.6, .5]];
    prism(P, pts, wz * 2, { z: 0 }, T.brick, BRICK);
    P.box(10, .5, wz * 2 - .4, s * 20, ab + .25, 0, deckC, paved);
    const ra = Math.atan2(ab, 9.6), rl = Math.hypot(9.6, ab) - .9;
    P.box(rl, .5, wz * 2 - .4, s * 29.6, ab / 2 + .35, 0, deckC, { ...paved, rz: -s * ra });
    for (const sz of [-1, 1]) {
      // the brick parapet along the ramp and the abutment, coped in stone
      const wall = [[25, ab], [34.4, .4], [34.4, 4.4], [25, ab + pr]].map(([x, y]) => [s * x, y]);
      prism(P, s > 0 ? wall : [wall[1], wall[0], wall[3], wall[2]], 1, { z: sz * (wz - .5) }, T.brick, BRICK);
      P.box(9.2, pr, 1, s * 20.6, ab + pr / 2, sz * (wz - .5), T.brick, { ...BRICK, hull: false });
      P.box(9.4, .5, 1.4, s * 20.6, ab + pr + .25, sz * (wz - .5), STONE, thin);
      P.box(2.4, ab + pr + 3, 2.4, s * (span + 1.3), (ab + pr + 3) / 2, sz * (wz - .5), STONE, { mat: MAT.stone, uv: (x, y, z) => [(x + z) * 1.6, y * 1.6] });
      P.box(3, .7, 3, s * (span + 1.3), ab + pr + 3.35, sz * (wz - .5), STONE, thin);
    }
  }
  // two riveted iron arch ribs springing from the abutments (the canal clear beneath them), the
  // spandrel posts up to the deck girders, a brass plaque on the key, the cambered deck
  const rise = 4.6, R = (span * span + rise * rise) / (2 * rise), yc = 2.4 + rise - R, a0 = Math.asin(span / R);
  const arc = (t) => { const a = -a0 + 2 * a0 * t; return [R * Math.sin(a), yc + R * Math.cos(a)]; };
  for (const sz of [-1, 1]) {
    const z = sz * (wz - 1.1);
    for (let i = 0; i < 6; i++) {
      const [ax, ay] = arc(i / 6), [bx, by] = arc((i + 1) / 6);
      P.beam([ax, ay, z], [bx, by, z], 1.3, paint, false);
    }
    for (const x of [-11, -6.5, 6.5, 11]) P.beam([x, yc + Math.sqrt(R * R - x * x), z], [x, deckY(x) - .9, z], .55, paint, false);
    for (let i = 0; i < 4; i++) {
      const xa = -span + i * span / 2, xb = xa + span / 2, ya = deckY(xa) - .7, yb = deckY(xb) - .7, lean = Math.atan2(yb - ya, xb - xa);
      P.box(Math.hypot(xb - xa, yb - ya) + .1, 1.5, .7, (xa + xb) / 2, (ya + yb) / 2, sz * (wz - .7), paint, { rz: lean, hull: false });
      P.box(span / 2 + .1, .6, wz * 2 - 1.2, (xa + xb) / 2, (ya + yb) / 2 + .55, 0, deckC, { ...paved, rz: lean });
      // the parapet over the iron span: a brass-capped top rail over a lattice of crossing bars
      const ta = ya + .7 + pr, tb = yb + .7 + pr, pz = sz * (wz - .55);
      P.beam([xa, ta, pz], [xb, tb, pz], .5, T.brass, false);
      P.beam([xa, ya + .8, pz], [xb, tb - .3, pz], .3, paint, false);
      P.beam([xa, ta - .3, pz], [xb, yb + .8, pz], .3, paint, false);
    }
    P.box(2.6, 1.4, .4, 0, mid - .75, sz * (wz - .3), T.brass, thin);
  }
  for (const x of [-9, 0, 9]) P.box(.8, .9, wz * 2 - 2.4, x, deckY(x) - 1.2, 0, paint, thin);
  // gas lamps on two of the newel piers
  const lp = variant % 2 ? [[-1, 1], [1, -1]] : [[-1, -1], [1, 1]], lb = ab + pr + 3.7;
  for (const [sx, sz] of lp) gasLamp(P, sx * (span + 1.3), lb, sz * (wz - .5), 42 - lb, T);
}

function canalBridgeLow(P0, { pal }) {
  const P = grow(P0), T = steamTones(pal, false);
  const paint = mixHex(T.paint, IRON, .3);
  for (const s of [-1, 1]) {
    const pts = s > 0 ? [[15, 0], [34.6, 0], [34.6, .5], [25, 6.2], [15, 6.2]] : [[-34.6, 0], [-15, 0], [-15, 6.2], [-25, 6.2], [-34.6, .5]];
    prism(P, pts, 17, { z: 0 }, T.brick);
  }
  P.box(30.4, 1.6, 17, 0, 7.4, 0, 0x8a8075, thin);
  for (const sz of [-1, 1]) {
    P.box(50, 9, .6, 0, 11.2, sz * 8, paint);
    P.beam([-15, 2.4, sz * 7.4], [0, 7, sz * 7.4], 1.3, paint);
    P.beam([0, 7, sz * 7.4], [15, 2.4, sz * 7.4], 1.3, paint);
    P.box(2.4, 18.2, 2.4, sz * 16.3, 9.1, sz * 8, STONE);
    P.box(.7, 21, .7, sz * 16.3, 29, sz * 8, T.iron);
    P.glow(1.8, 2.4, 1.8, sz * 16.3, 40.4, sz * 8, LAMP, 2);
  }
}

// ---------------------------------------------------------------- the entries

/**
 * The kit as fillers.js entries ({ id, w, d, h, minLevel, minSize, weight, build, buildLow }), in
 * millimetres. maxTris: its near triangle budget (toon + glass); templateOnly: never drawn on a lot at
 * random; door: where a person goes in (the middle of its foot on the front, mm) and how big it is.
 */
const kitEntry = (id, w, d, h, minLevel, build, buildLow, { weight = 1, minSize = 0, maxTris = 1500, ...rest } = {}) =>
  ({ id, w, d, h, minLevel, minSize, weight, build, buildLow, maxTris, kit: "steam", ...rest });

export const STEAM_KIT = [
  kitEntry("brick-factory", 160, 100, 300, 2, brickFactory, brickFactoryLow, { weight: 2, maxTris: 2500, door: { x: -20, z: 17.7, w: 26.4, h: 48.4 } }),
  kitEntry("gasometer", 140, 140, 144, 3, gasometer, gasometerLow, { minSize: 1.05, door: { x: 54, z: 67.8, w: 26, h: 48 } }),
  kitEntry("foundry", 160, 120, 300, 4, foundry, foundryLow, { weight: 1.5, maxTris: 2500, door: { x: -26, z: 20.9, w: 43.2, h: 64.4 } }),
  kitEntry("brick-warehouse", 110, 70, 140, 1, brickWarehouse, brickWarehouseLow, { weight: 2, door: { x: -8, z: 19.7, w: 26.8, h: 49.2 } }),
  kitEntry("tram-stop", 120, 48, 68, 2, tramStop, tramStopLow),
  kitEntry("airship-mast", 80, 80, 320, 5, airshipMast, airshipMastLow, { minSize: 1.2, weight: .6, maxTris: 2500, door: { x: -5.2, z: 18.7, w: 26.4, h: 48 } }),
  kitEntry("canal-bridge", 140, 40, 84, 3, canalBridge, canalBridgeLow, { templateOnly: true }),
];
export const STEAM_KIT_IDS = STEAM_KIT.map((f) => f.id);

/**
 * For the block templates and the street demo (mm, the model's own frame): the tram stop's kerb and
 * its rails (they run along x); the canal under the bridge (it runs along z, clear between ±clear),
 * where the ramps land on the ground, the deck's height on the abutments and in the middle.
 */
export const STEAM_KIT_GUIDE = {
  tramStop: { kerbZ: -.4 * KS, railZ: [3 * KS, 9 * KS], canopyY: 29.2 * KS },
  canalBridge: { clear: 15 * KS, rampEnd: 34.6 * KS, deckY: [6.2 * KS, 8.4 * KS], archSpring: 2.4 * KS },
};

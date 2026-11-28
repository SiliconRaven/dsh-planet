/**
 * 工业前哨厂区套件 (the outpost's industrial kit): the buildings the block templates put together into a
 * plant — a sawtooth factory hall, a silo cluster, a tank farm, pipe racks, a smokestack, container
 * stacks, a gantry crane, chain-link fence runs, a power pylon, a cooling tower and a control room.
 *
 * Each is a filler (fillers.js: { id, w, d, h, minLevel, build, buildLow }) in millimetres at the
 * people's scale (a person 36 mm, a home's storey 57.6: SCALE below): the plot centred on x / z, y = 0
 * the ground, its street side (doors, the crane's cab, the stair) facing +Z. `buildLow` is the
 * overview model (build.js draws it from afar). pipe-rack and chain-fence are `templateOnly` (never
 * drawn at random): straight runs 120 mm long along x whose ends sit exactly on x = ±60, so they join
 * end to end into a run of any length (both repeat every 120 mm).
 *
 * Real industrial architecture, nothing from a game: north-light roofs, corrugated cladding, roller
 * doors, slipformed silos with a head house, bunded tanks with spiral stairs, painted flue stacks,
 * a rail-mounted gantry, lattice towers, a hyperbolic shell on its raking columns.
 *
 * Night: skylights, windows and cab glazing are windows (warm on lively islands), floodlights and
 * strips are lights in their own colour, the stack, the pylon, the cooling tower and the silo head
 * carry blinking red aviation lights.
 */
import { MAT } from "./geo.js";
import {
  AVIATION, BLINK, STRIP, WINDOW, acUnit, beacon, container, dim, flood, fromP, hazard, kitColors, ladder, mix,
  onWall, railing, solarPanel, stair, statusLamp,
} from "./outpost-parts.js";

const flat = { hull: false };
const TAU = Math.PI * 2;

/** A small integer hash: the same plot always builds the same way. */
function hash(...n) {
  let h = 2166136261;
  for (const v of n) { h ^= (v * 2654435761) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; }
  return h >>> 0;
}
const vOf = (ctx) => (Number.isFinite(ctx?.variant) ? Math.abs(Math.round(ctx.variant)) : 0);

/**
 * Each model is drawn in its own units and grown to the people's size: the factory hall stands as tall
 * as a two-storey dormitory and its roller door takes a truck; the silos, the stack, the cooling tower
 * and the pylon stand well over a four-storey one (266 mm); a container is a little taller than a
 * person, the fence a head taller. The entries' w × d × h are the grown sizes.
 */
export const SCALE = {
  "factory-hall": 2.4, "silo-cluster": 2.4, "tank-farm": 2.4, "pipe-rack": 2, smokestack: 2.6, "container-stack": 4.5,
  "gantry-crane": 3, "chain-fence": 1, "power-pylon": 3, "cooling-tower": 2.8, "control-room": 1.6,
};

// ================================================================ factory-hall 锯齿顶厂房

const FH = { x0: -40, x1: 40, z0: -28, z1: 20, E: 42, R: 11, teeth: 4 };

/** Sawtooth factory: portal-framed, corrugated walls, four north lights glazed to +x, a roller door, a roof stair. */
function factoryHall(P, ctx) {
  const K = fromP(P, SCALE["factory-hall"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const { x0, x1, z0, z1, E, R, teeth } = FH, W = x1 - x0, D = z1 - z0, zc = (z0 + z1) / 2, pitch = W / teeth;
  const clad = v % 3 === 1 ? c.cladAlt : c.clad;
  // the apron in front, the plinth, the clad box up to the eaves
  K.box(84, 0.6, 9.4, 0, 0.3, 25.2, c.concrete, flat);
  for (const x of [-26, 26]) K.box(0.5, 0.05, 8, x, 0.62, 25.2, c.accent, flat);
  // (the front 5 mm is built round the door: the opening is a real recess with jambs and a soffit)
  const R5 = 5, DW = 17, DH = 38;
  K.box(W + 1, 4, D + 1 - R5, 0, 2, zc - R5 / 2, c.concrete, { mat: MAT.wall });
  K.box(W, E - 4, D - R5, 0, 4 + (E - 4) / 2, zc - R5 / 2, clad, K.ribbed);
  for (const s of [-1, 1]) {
    const w = W / 2 - DW, x = s * (DW + w / 2);
    K.box(w + 0.5, 4, R5 + 0.5, x + s * 0.25, 2, z1 - R5 / 2 + 0.25, c.concrete, { mat: MAT.wall });
    K.box(w, E - 4, R5, x, 4 + (E - 4) / 2, z1 - R5 / 2, clad, K.ribbed);
  }
  K.box(2 * DW, E - DH, R5, 0, DH + (E - DH) / 2, z1 - R5 / 2, clad, K.ribbed);
  // the teeth: a triangle of cladding each, a roof sheet up the slope, the glazed north light facing +x
  const th = Math.atan2(R, pitch), L = Math.hypot(R, pitch);
  for (let k = 0; k < teeth; k++) {
    const a = x0 + k * pitch, b = a + pitch;
    K.prism([[a, E], [b, E], [b, E + R]], D, 0, 0, zc, clad);
    K.box(L + 1.1, 1, D + 2, (a + b) / 2 - 0.5 * Math.sin(th), E + R / 2 + 0.5 * Math.cos(th), zc, c.top(c.roof), { rz: th });
    K.box(1.6, 1.1, D + 2, a + 0.1, E + 0.55, zc, c.steel, flat);
    // the glazing: a dark frame, one long pane (lit at night), mullions
    K.box(0.6, R - 1.2, D - 1.4, b + 0.3, E + R / 2, zc, c.dark, flat);
    K.pane(D - 3, R - 2.8, b + 0.65, E + R / 2 - 0.1, zc, Math.PI / 2, c.glass, WINDOW);
    for (let m = 1; m < 6; m++) K.box(0.5, R - 2.2, 0.5, b + 0.75, E + R / 2, z0 + 1.5 + (m / 6) * (D - 3), c.dark, flat);
  }
  // the steel frame shows on the walls: columns, the eave beams, downpipes at the front corners
  for (const x of [-40, -20, 20, 40]) K.box(1.8, E, 1.2, Math.max(-40.3, Math.min(40.3, x)), E / 2, z1 + 0.6, c.steel);
  for (const x of [-20, 0, 20]) K.box(1.8, E, 1.2, x, E / 2, z0 - 0.6, c.steel);
  for (const s of [-1, 1]) {
    for (const z of [z0, -12, 4]) K.box(1.2, E, 1.8, s * (W / 2 + 0.6), E / 2, z === z0 ? z0 + 0.3 : z, c.steel);
    K.box(1, E - 1, 1, s * 40.9, (E - 1) / 2, z1 + 1.6, c.steelLight, flat);
  }
  K.box(W + 1.2, 1.6, 0.8, 0, E - 0.8, z1 + 0.5, c.steel);
  K.box(W + 1.2, 1.6, 0.8, 0, E - 0.8, z0 - 0.5, c.steel);
  // the roller door, open: its steel frame round the recess, the dim hall inside (columns, a machine, a
  // light under the roof), the raised curtain's bottom bar in the soffit, the coil box outside, bollards
  const inside = mix(c.trim, c.clad, 0.16), zi = z1 - R5 + 0.12;
  for (const s of [-1, 1]) K.box(1.2, DH, R5 + 0.3, s * (DW + 0.6), DH / 2, z1 - R5 / 2 + 0.15, c.dark, flat);
  K.box(2 * DW + 2.4, 1.2, R5 + 0.3, 0, DH + 0.6, z1 - R5 / 2 + 0.15, c.dark, flat);
  K.box(2 * DW, DH, 0.2, 0, DH / 2, zi, inside, flat);
  for (const x of [-9, 9]) K.box(1.4, DH - 2, 0.4, x, DH / 2 - 1, zi + 0.3, mix(inside, c.steel, 0.45), flat);
  K.box(9, 6, 3, -6, 3.6, zi + 1.7, c.accent);
  K.box(6, 0.6, 3.6, -6, 6.9, zi + 1.7, c.dark, flat);
  K.box(5.4, 3.4, 3.4, 8, 2.3, zi + 1.8, c.alu, flat);
  K.glow(2 * DW - 6, 0.5, 0.3, 0, DH - 3, zi + 0.4, c.flood, STRIP);
  K.box(2 * DW, 1.2, 0.8, 0, DH - 0.6, z1 - 1.2, c.accent, flat);
  K.box(36, 3.4, 2.6, 0, 39.9, z1 + 1.3, c.steel);
  for (const s of [-1, 1]) {
    K.cyl(0.9, 0.9, 7, s * 18.6, 3.5, z1 + 2.4, c.accent, { seg: 6, ...flat });
    K.cyl(0.95, 0.95, 1.6, s * 18.6, 5.2, z1 + 2.4, c.dark, { seg: 6, ...flat });
    hazard(K, c, 12, 1.8, s * 30, 2.8, z1 + 0.55, 0, 3);
    flood(K, c, s * 23.5, 34, z1 + 0.3);
    // ribbon windows high in the outer bays
    K.box(15, 6.8, 0.5, s * 30, 26, z1 + 0.3, c.dark, flat);
    K.pane(14, 5.8, s * 30, 26, z1 + 0.6, 0, c.glass, WINDOW);
    for (const m of [-1, 1]) K.box(0.5, 6, 0.4, s * 30 + m * 3.6, 26, z1 + 0.75, c.dark, flat);
  }
  // ribbon windows down the sides
  for (const s of [-1, 1]) {
    K.box(0.5, 6.6, 36, s * (W / 2 + 0.25), 27, -6, c.dark, flat);
    K.pane(35, 5.6, s * (W / 2 + 0.55), 27, -6, s * Math.PI / 2, c.glass, WINDOW);
    for (const m of [-9, 0, 9]) K.box(0.4, 5.8, 0.5, s * (W / 2 + 0.7), 27, -6 + m, c.dark, flat);
  }
  // the hall's number on a plate, an electrical cabinet on the -x side with its riser
  K.box(9, 5.4, 0.4, -33, 35.6, z1 + 0.4, c.dark, flat);
  K.box(6.6, 3.2, 0.2, -33, 35.6, z1 + 0.65, c.accent, flat);
  K.box(3.6, 10, 8, -42.6, 5, 6, c.steelLight);
  K.cyl(0.7, 0.7, E - 10, -41.6, 10 + (E - 10) / 2, 6, c.dark, { seg: 6, ...flat });
  statusLamp(K, c, -44.4, 8, 6, -Math.PI / 2);
  // the roof stair up the +x side to the eaves, a landing and its rail
  stair(K, c, [42.9, 1, 18.5], [42.9, E, -22], 3.8, 18, { rail: 1, railH: 8.5 });
  K.box(4, 0.6, 5, 42.9, E - 0.3, -24.6, c.steel, flat);
  railing(K, c, [44.6, E, -22], [44.6, E, -27], 8.5, 2);
  // roof ventilators on the slopes
  for (const [k, z] of [[1, -14], [2, 8]]) {
    const x = x0 + k * pitch + 7, y = E + R * 7 / pitch;
    K.cyl(1.8, 1.8, 3.6, x, y + 1.2, z, c.steelLight, { seg: 8 });
    K.cone(2.4, 1.6, x, y + 3.8, z, c.top(c.steel), { seg: 8 });
  }
  // pallets of stock by the door
  for (const [x, z] of [[27, 25], [33, 26.5]]) {
    K.box(5, 0.8, 4, x, 0.4 + 0.6, z, c.rust, flat);
    K.box(4.4, 3.4, 3.6, x, 3.1, z, x > 30 ? c.cladWarm : c.alu);
  }
}

function factoryHallLow(P, ctx) {
  const K = fromP(P, SCALE["factory-hall"]), c = kitColors(ctx.pal, ctx.snow);
  const { x0, x1, z0, z1, E, R, teeth } = FH, W = x1 - x0, D = z1 - z0, zc = (z0 + z1) / 2, pitch = W / teeth;
  K.box(W, E, D, 0, E / 2, zc, c.clad);
  const th = Math.atan2(R, pitch), L = Math.hypot(R, pitch);
  for (let k = 0; k < teeth; k++) {
    const a = x0 + k * pitch, b = a + pitch;
    K.prism([[a, E], [b, E], [b, E + R]], D, 0, 0, zc, c.clad);
    K.box(L + 1.1, 1, D + 2, (a + b) / 2 - 0.5 * Math.sin(th), E + R / 2 + 0.5 * Math.cos(th), zc, c.top(c.roof), { rz: th });
    K.pane(D - 3, R - 2.8, b + 0.4, E + R / 2, zc, Math.PI / 2, c.glass, WINDOW);
  }
  K.box(34, 38, 0.4, 0, 19, z1 + 0.2, c.hole);
  K.box(36, 3.4, 2.6, 0, 39.9, z1 + 1.3, c.steel);
  for (const s of [-1, 1]) K.pane(14, 5.8, s * 30, 26, z1 + 0.3, 0, c.glass, WINDOW);
  K.bar([42.9, 1, 18.5], [42.9, E, -22], 3.8, 1.2, c.steel);
}

// ================================================================ silo-cluster 筒仓群

/** Three slipformed silos with a gallery over them, a smaller corrugated bin, a head house, an inclined conveyor. */
function siloCluster(P, ctx) {
  const K = fromP(P, SCALE["silo-cluster"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const silo = mix(c.concrete, c.wall, 0.35), band = v % 2 ? c.accent : c.rust;
  K.box(50, 1.4, 40, 0, 0.7, 0, c.concreteDark, { mat: MAT.wall });
  K.box(50, 4, 18, 0, 3.4, -10, c.concrete, { mat: MAT.wall });
  // the silos: slipform lines, a band near the top, a low cone roof, a ladder up the front
  for (const x of [-16, 0, 16]) {
    K.cyl(8, 8, 45, x, 5.4 + 22.5, -10, silo, { seg: 14, open: true, ...K.slatted });
    K.cyl(8.15, 8.15, 2.6, x, 44, -10, band, { seg: 14, open: true });
    K.cone(8.3, 4, x, 52.4, -10, c.top(c.concreteDark), { seg: 14, open: true });
    ladder(K, c, x, -2, 5.4, 50.2, 0, 2.2);
  }
  // the gallery along the tops, a cross gallery to the head house, lit window strips
  K.box(48, 5.2, 5, 0, 55.8, -10, c.clad, K.ribbed);
  K.box(48.6, 0.6, 5.6, 0, 58.7, -10, c.top(c.roof));
  K.pane(44, 1.6, 0, 56.4, -7.45, 0, c.glass, WINDOW);
  K.box(5, 5.2, 21, 19, 55.8, 1.5, c.clad, K.ribbed);
  K.box(5.6, 0.6, 21.6, 19, 58.7, 1.5, c.top(c.roof));
  K.pane(18, 1.6, 21.55, 56.4, 1.5, Math.PI / 2, c.glass, WINDOW);
  // the elevator leg up to the head house, its ladder, the boot at the foot
  K.box(4, 74, 4, 19, 1.4 + 37, 12, c.steel);
  ladder(K, c, 21, 12, 7.4, 74, Math.PI / 2, 2);
  K.box(6, 6, 6, 19, 4.4, 12, c.steelLight);
  K.box(10, 8, 9, 19, 78, 11, c.clad, K.ribbed);
  K.box(10.6, 0.6, 9.6, 19, 82.3, 11, c.top(c.roof));
  K.pane(6, 2.6, 19, 79, 15.55, 0, c.glass, WINDOW);
  flood(K, c, 19, 75.2, 15.5);
  K.cyl(0.35, 0.45, 5.4, 22, 85.3, 8, c.steel, { seg: 4, ...flat });
  beacon(K, c, 22, 89.2, 8);
  // the smaller corrugated bin in front
  K.cyl(5.5, 5.5, 28.6, -18, 1.4 + 14.3, 6, c.alu, { seg: 12, open: true, ...K.slatted });
  K.cone(5.8, 3, -18, 31.5, 6, c.top(c.alu), { seg: 12, open: true });
  ladder(K, c, -12.4, 6, 1.4, 30, Math.PI / 2, 1.8);
  // the inclined conveyor from the truck hopper up to the leg, on two trestles
  const a = [-20.5, 9, 16], b = [17, 40, 12.5];
  K.bar(a, b, 4.4, 4.2, c.cladAlt, K.ribbed);
  K.bar([a[0], a[1] + 2.3, a[2]], [b[0], b[1] + 2.3, b[2]], 5, 0.5, c.top(c.roof), flat);
  K.bar([a[0], a[1] - 2.3, a[2]], [b[0], b[1] - 2.3, b[2]], 4.8, 0.5, c.steel, flat);
  for (const f of [0.33, 0.66]) {
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 1.8, a[2] + (b[2] - a[2]) * f];
    for (const s of [-1, 1]) K.beam([p[0], 1.4, p[2] + s * 2.4], [p[0], p[1], p[2] + s * 1.2], 0.8, c.steel, flat);
    K.beam([p[0], p[1] * 0.45, p[2] - 2], [p[0], p[1] * 0.45, p[2] + 2], 0.6, c.steel, flat);
  }
  K.cone(4, 4.4, -20.5, 6.2, 16, c.steelLight, { seg: 4, rx: Math.PI, ry: Math.PI / 4 });
  for (const s of [-1, 1]) K.box(0.8, 4, 0.8, -20.5 + s * 2.4, 3.4, 16, c.steel, flat);
  // the truck stop in front of the hopper, striped
  K.box(8, 1, 1.2, -20.5, 1.9, 19.2, c.concrete, flat);
  hazard(K, c, 8, 0.9, -20.5, 1.9, 19.7, 0, 3);
}

function siloClusterLow(P, ctx) {
  const K = fromP(P, SCALE["silo-cluster"]), c = kitColors(ctx.pal, ctx.snow);
  const silo = mix(c.concrete, c.wall, 0.35);
  K.box(50, 5.4, 18, 0, 2.7, -10, c.concrete);
  for (const x of [-16, 0, 16]) {
    K.cyl(8, 8, 45, x, 5.4 + 22.5, -10, silo, { seg: 8, open: true });
    K.cone(8.3, 4, x, 52.4, -10, c.top(c.concreteDark), { seg: 8, open: true });
  }
  K.box(48, 5.2, 5, 0, 55.8, -10, c.clad);
  K.box(5, 5.2, 21, 19, 55.8, 1.5, c.clad);
  K.box(4, 74, 4, 19, 38.4, 12, c.steel);
  K.box(10, 8.6, 9, 19, 78.3, 11, c.clad);
  K.cyl(5.5, 5.5, 30, -18, 15, 6, c.alu, { seg: 8 });
  K.bar([-20.5, 9, 16], [17, 40, 12.5], 4.4, 4.2, c.cladAlt);
  K.pane(44, 1.6, 0, 56.4, -7.45, 0, c.glass, WINDOW);
  K.box(0.8, 6, 0.8, 22, 85.6, 8, c.steel);
  K.bulb(0.8, 22, 89.2, 8, AVIATION, BLINK);
}

// ================================================================ tank-farm 储罐区

/** A helical stair round a tank (centre cx, cz): from angle a0 to a1 rising y0 → y1, inner radius r. */
function spiral(K, c, cx, cz, r, a0, a1, y0, y1, n) {
  const w = 2.6, list = [], at = (a, rr, y) => [cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr];
  const tread = [], under = [], stringer = [];
  for (let i = 0; i < n; i++) {
    const ta = a0 + (a1 - a0) * (i / n), tb = a0 + (a1 - a0) * ((i + 1) / n);
    const ya = y0 + (y1 - y0) * (i / n), yb = y0 + (y1 - y0) * ((i + 1) / n);
    const A = at(ta, r, ya), B = at(tb, r, yb), C = at(tb, r + w, yb), D = at(ta, r + w, ya);
    // (the climb goes counterclockwise seen from above when a1 > a0: wind the top face upward)
    const up = a1 > a0;
    tread.push(up ? [A, B, C] : [A, C, B], up ? [A, C, D] : [A, D, C]);
    under.push(up ? [A, C, B] : [A, B, C], up ? [A, D, C] : [A, C, D]);
    const D2 = [D[0], D[1] - 0.9, D[2]], C2 = [C[0], C[1] - 0.9, C[2]];
    stringer.push(up ? [D2, D, C] : [D2, C, D], up ? [D2, C, C2] : [D2, C2, C]);
    const am = (ta + tb) / 2;
    list.push([at(ta, r + w - 0.15, ya + 8), at(tb, r + w - 0.15, yb + 8), [Math.cos(am), 0, Math.sin(am)]]);
  }
  K.tris(tread, c.steelLight, K.slatted);
  K.tris(under, c.steel);
  K.tris(stringer, c.steel);
  // the handrail: a band seen from both sides, posts at the ends and the middle
  K.strips(list, 0.5, [0, 1, 0], c.accent);
  for (const f of [0, 0.5, 1]) {
    const a = a0 + (a1 - a0) * f, y = y0 + (y1 - y0) * f, p = at(a, r + w - 0.15, y);
    K.box(0.35, 8, 0.35, p[0], y + 4, p[2], c.steel, flat);
  }
}

/** One upright tank: shell courses, a band, a low cone roof, the roof rail and its posts. */
function tank(K, c, x, z, r, y0, H, col, band, seg, rail = true) {
  K.cyl(r, r, H, x, y0 + H / 2, z, col, { seg, open: true, ...K.slatted });
  K.cyl(r + 0.12, r + 0.12, 2.6, x, y0 + H * 0.78, z, band, { seg, open: true });
  K.cone(r + 0.3, r * 0.27, x, y0 + H + r * 0.135, z, c.top(mix(col, c.roof, 0.25)), { seg, open: true });
  if (!rail) return;
  K.hoop(r - 0.4, 0.22, x, y0 + H + 4.2, z, c.accent, { seg });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    K.box(0.3, 4.2, 0.3, x + Math.cos(a) * (r - 0.4), y0 + H + 2.1, z + Math.sin(a) * (r - 0.4), c.steel, flat);
  }
}

/** Two bunded storage tanks with spiral stairs, a bullet tank on saddles, pipes on sleepers, a pump house. */
function tankFarm(P, ctx) {
  const K = fromP(P, SCALE["tank-farm"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const shell = mix(c.wall, 0xffffff, 0.2), shell2 = v % 2 ? mix(c.wall, c.roof, 0.18) : shell;
  // the floor of the bund and its walls; the stile up and over the front wall
  K.box(70, 0.8, 60, 0, 0.4, 0, c.concreteDark, { mat: MAT.wall });
  for (const s of [-1, 1]) K.box(70, 5, 1.6, 0, 3.3, s * 28.4, c.concrete, { mat: MAT.wall });
  for (const s of [-1, 1]) K.box(1.6, 5, 55.2, s * 34.2, 3.3, 0, c.concrete, { mat: MAT.wall });
  stair(K, c, [22, 1.2, 21.4], [22, 6, 26.4], 4, 4, { rail: 0 });
  K.box(4.4, 0.5, 3.4, 22, 6.05, 28.3, c.steel, flat);
  railing(K, c, [19.9, 6.3, 29.6], [24.1, 6.3, 29.6], 8, 2);
  hazard(K, c, 9, 1.4, -24, 3.3, 29.35, 0, 3);
  // the tanks
  tank(K, c, -14, -6, 16, 0.8, 33.2, shell, c.accent, 16);
  tank(K, c, 17, -10, 12, 0.8, 24, shell2, c.rust, 14);
  spiral(K, c, -14, -6, 16.1, 0.55, 2.35, 0.8, 34, 10);
  spiral(K, c, 17, -10, 12.1, 0.25, 1.85, 0.8, 24.8, 8);
  // the bullet tank on two saddles
  K.cyl(4.5, 4.5, 16, 17, 7.3, 18, mix(c.wall, 0xffffff, 0.3), { seg: 10, rz: Math.PI / 2 });
  for (const s of [-1, 1]) {
    K.cone(4.5, 2.2, 17 + s * 9.1, 7.3, 18, mix(c.wall, 0xffffff, 0.3), { seg: 10, open: true, rz: -s * Math.PI / 2 });
    K.box(2, 3.2, 7, 17 + s * 5, 2.4, 18, c.concrete, flat);
  }
  // pipes on sleepers into the pump house; one climbs over the bund wall to the road
  const py = 2.8;
  for (const x of [0, 10]) K.box(1.2, 1, 4, x, 1.3, 12, c.concrete, flat);
  K.pipe([-22, py, 7.6], [-22, py, 16], 0.9, c.steel);
  K.pipe([17, py, 1.8], [17, py, 12], 0.8, c.rust);
  K.pipe([17, py, 12], [-12, py, 12], 0.8, c.rust);
  K.pipe([-12, py, 12], [-12, py, 19], 0.8, c.rust);
  K.pipe([-12, py, 19], [-18, py, 19], 0.8, c.rust);
  K.pipe([-25, py, 24], [-25, 8.4, 24], 1, c.accent);
  K.pipe([-25, 8.4, 24], [-25, 8.4, 29.9], 1, c.accent);
  for (const [x, z] of [[-22, 12], [5, 12]]) K.cyl(1.4, 1.4, 0.4, x, py + 1.8, z, c.signal, { seg: 8, ...flat });
  // the pump house: louvres, a lit window, a status light, a vent on the roof
  K.box(12, 9, 8, -24, 0.8 + 4.5, 20, c.clad, K.ribbed);
  K.box(12.8, 0.7, 8.8, -24, 10.15, 20, c.top(c.roof));
  K.box(4.6, 4, 0.3, -27.5, 4.2, 24.1, c.dark, { ...K.slatted, ...flat });
  K.box(4.4, 3, 0.3, -21.5, 6.2, 24.1, c.dark, flat);
  K.pane(3.8, 2.4, -21.5, 6.2, 24.35, 0, c.glass, WINDOW);
  statusLamp(K, c, -24.6, 8.4, 24.05);
  K.box(2.4, 1.8, 2.4, -20, 11.4, 18, c.steelLight, flat);
  // a fire monitor, the floodlight mast at the back corner
  K.cyl(0.9, 1.1, 5, 3, 3.3, 22, c.signal, { seg: 6, ...flat });
  K.beam([3, 5.8, 22], [4.6, 7.2, 23.6], 0.9, c.signal, flat);
  K.cyl(0.45, 0.6, 37, 31, 0.8 + 18.5, -25, c.steel, { seg: 6, ...flat });
  K.box(6, 0.6, 0.6, 31, 37.8, -25, c.steel, flat);
  for (const s of [-1, 1]) flood(K, c, 31 + s * 2.2, 37.2, -24.6, -Math.PI * 0.25);
}

function tankFarmLow(P, ctx) {
  const K = fromP(P, SCALE["tank-farm"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const shell = mix(c.wall, 0xffffff, 0.2), shell2 = v % 2 ? mix(c.wall, c.roof, 0.18) : shell;
  K.box(70, 5.8, 60, 0, 2.9, 0, c.concrete);
  tank(K, c, -14, -6, 16, 0.8, 33.2, shell, c.accent, 10, false);
  tank(K, c, 17, -10, 12, 0.8, 24, shell2, c.rust, 8, false);
  K.cyl(4.5, 4.5, 20, 17, 7.3, 18, mix(c.wall, 0xffffff, 0.3), { seg: 6, rz: Math.PI / 2 });
  K.box(12, 10, 8, -24, 5.8, 20, c.clad);
  K.box(1, 37, 1, 31, 19.3, -25, c.steel);
  K.glow(5, 1, 1, 31, 37.8, -25, c.flood, STRIP);
}

// ================================================================ pipe-rack 管廊（直段，可拼接）

/**
 * A run of pipe rack along x (120 mm grown): two bents every 60 mm (at ±30), two tiers — the lower one
 * over a person's head (46 mm) — and four pipes running end to end.
 */
function pipeRack(P, ctx) {
  const K = fromP(P, SCALE["pipe-rack"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  for (const x of [-15, 15]) {
    for (const z of [-6, 6]) K.box(1.2, 33.4, 1.2, x, 16.7, z, c.steel);
    K.box(1.4, 1.4, 14, x, 32.7, 0, c.steel);
    K.box(1.2, 1.2, 14, x, 23.6, 0, c.steel);
  }
  const cols = [c.alu, c.accent, c.rust, c.green];
  const pick = (i) => cols[(i + v) % cols.length];
  K.pipe([-30, 35.7, -3.6], [30, 35.7, -3.6], 2.3, pick(0), { seg: 8 });
  K.pipe([-30, 35, 1], [30, 35, 1], 1.6, pick(1), { seg: 6 });
  K.pipe([-30, 34.5, 4.6], [30, 34.5, 4.6], 1.1, pick(2), { seg: 5 });
  K.pipe([-30, 25.5, -2.5], [30, 25.5, -2.5], 1.3, pick(3), { seg: 5 });
}

function pipeRackLow(P, ctx) {
  const K = fromP(P, SCALE["pipe-rack"]), c = kitColors(ctx.pal, ctx.snow);
  for (const x of [-15, 15]) K.box(1.2, 33.4, 13.2, x, 16.7, 0, c.steel);
  K.box(60, 4.4, 11, 0, 35.6, 0, c.alu);
  K.box(60, 2.6, 2.6, 0, 25.5, -2.5, c.green);
}

// ================================================================ smokestack 高烟囱

const STACK = { y0: 3, y1: 146, r0: 7, r1: 4.4 };
const stackR = (y) => STACK.r0 + (STACK.r1 - STACK.r0) * (y - STACK.y0) / (STACK.y1 - STACK.y0);

/** A tapered flue stack: concrete below, red and white bands above (all banded on odd variants), two galleries, beacons. */
function smokestack(P, ctx) {
  const K = fromP(P, SCALE["smokestack"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const { y0, y1 } = STACK, conc = mix(c.concrete, c.wall, 0.2);
  K.cyl(8, 8, 3, 0, 1.5, 0, c.concreteDark, { seg: 8 });
  // the shaft: open sections, each from one radius to the next
  const seg = 14, part = (a, b, col) => K.cyl(stackR(b), stackR(a), b - a, 0, (a + b) / 2, 0, col, { seg, open: true });
  const split = v % 2 ? y0 : 96;
  if (split > y0) part(y0, split, conc);
  const n = v % 2 ? 9 : 5, bh = (y1 - split) / n;
  for (let i = 0; i < n; i++) part(split + i * bh, split + (i + 1) * bh, i % 2 ? c.white : c.signal);
  // the soot-dark crown and the flue opening
  K.cyl(stackR(y1) + 0.3, stackR(y1) + 0.3, 2.4, 0, y1 + 0.2, 0, c.dark, { seg, open: true });
  K.disc(stackR(y1), 0, y1 + 0.6, 0, c.hole, { seg });
  // the entrance at the foot (its door people-high), a ladder from its roof all the way up
  K.box(11.8, 19.6, 4.2, 0, 3 + 9.8, 5.5, conc, { mat: MAT.wall });
  K.box(12.4, 0.8, 4.6, 0, 23.2, 5.5, c.top(c.dark), flat);
  K.box(10.8, 19, 0.3, 0, 3 + 9.5, 7.75, c.dark, flat);
  K.box(10, 18.3, 0.2, 0, 3 + 9.15, 7.9, c.steelLight, flat);
  K.glow(6, 0.4, 0.2, 0, 21.6, 7.85, c.flood, STRIP);
  for (const s of [-1, 1]) K.beam([s * 1.1, 24, stackR(24) + 0.5], [s * 1.1, y1, stackR(y1) + 0.5], 0.35, c.steel, flat);
  K.bar([0, 24, stackR(24) + 0.3], [0, y1, stackR(y1) + 0.3], 2.2, 0.2, c.dark, { ...K.slatted, ...flat });
  // two galleries with rails and their beacons
  for (const y of [98, 140]) {
    const R = stackR(y) + 2.2;
    K.cyl(R, R, 0.8, 0, y, 0, c.steel, { seg });
    K.hoop(R - 0.25, 0.2, 0, y + 8, 0, c.accent, { seg });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      K.box(0.3, 8, 0.3, Math.cos(a) * (R - 0.25), y + 4, Math.sin(a) * (R - 0.25), c.steel, flat);
    }
    const lamps = y > 120 ? [0.2, 2.3, 4.4] : [1.2, 4.3];
    for (const a of lamps) K.bulb(0.75, Math.cos(a) * (R - 0.9), y + 1.2, Math.sin(a) * (R - 0.9), AVIATION, BLINK);
  }
  K.cyl(0.15, 0.2, 2.2, stackR(y1), y1 + 2.5, 0, c.dark, { seg: 4, ...flat });
  K.bulb(0.75, -stackR(y1) - 0.1, y1 + 2.1, 0, AVIATION, BLINK);
  K.smoke(0, y1 + 1.5, 0);
}

function smokestackLow(P, ctx) {
  const K = fromP(P, SCALE["smokestack"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const { y0, y1 } = STACK, conc = mix(c.concrete, c.wall, 0.2);
  const part = (a, b, col) => K.cyl(stackR(b), stackR(a), b - a, 0, (a + b) / 2, 0, col, { seg: 8, open: true });
  K.cyl(8, 8, 3, 0, 1.5, 0, c.concreteDark, { seg: 6 });
  const split = v % 2 ? 50 : 96;
  part(y0, split, v % 2 ? c.signal : conc);
  for (let i = 0; i < 3; i++) part(split + (i * (y1 - split)) / 3, split + ((i + 1) * (y1 - split)) / 3, i % 2 ? c.white : c.signal);
  for (const y of [98, 140]) K.cyl(stackR(y) + 2.2, stackR(y) + 2.2, 0.8, 0, y, 0, c.steel, { seg: 8 });
  K.bulb(0.9, 0, y1 + 1.8, 0, AVIATION, BLINK);
}

// ================================================================ container-stack 集装箱堆

const BOX = { w: 9.6, h: 9.9, l: 22 };
const STACK_PLANS = [[2, 3, 3, 2, 1], [3, 2, 1, 2, 3], [1, 2, 3, 3, 2], [3, 3, 2, 1, 2]];

/** Five rows of 20-ft containers stacked two or three high, staggered, in the palette's colours. */
function containerStack(P, ctx) {
  const K = fromP(P, SCALE["container-stack"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const plan = STACK_PLANS[v % STACK_PLANS.length], cols = [c.accent, c.rust, c.blue, c.green, mix(c.wall, 0xffffff, 0.3)];
  K.box(50, 0.6, 24, 0, 0.3, 0, c.concreteDark, flat);
  for (const x of [-15, -5, 5, 15]) K.box(0.35, 0.04, 22, x, 0.62, 0, c.accent, flat);
  for (let i = 0; i < 5; i++) {
    const x = -20 + i * 10;
    for (let k = 0; k < plan[i]; k++) {
      const hsh = hash(v, i, k), dz = ((hsh % 5) - 2) * 0.25;
      const ci = (hsh >>> 3) % cols.length;
      // (the white ones are reefers: their machinery end faces the street)
      container(K, c, x, 0.6 + k * BOX.h, dz, BOX.w, BOX.h, BOX.l, cols[ci], { top: k === plan[i] - 1, reefer: ci === 4 });
    }
  }
  // the yard's light: a floodlight on the roof of the tallest row, facing the street
  const tall = plan.indexOf(Math.max(...plan)), ty = 0.6 + plan[tall] * BOX.h + 0.3;
  const lz = ((hash(v, tall, plan[tall] - 1) % 5) - 2) * 0.25 + BOX.l / 2 - 1.6, lx = -20 + tall * 10 + 2.4;
  K.box(2.4, 1.2, 1.6, lx, ty + 0.6, lz, c.dark, flat);
  K.glow(2, 0.8, 0.3, lx, ty + 0.6, lz + 0.85, c.flood, STRIP);
}

function containerStackLow(P, ctx) {
  const K = fromP(P, SCALE["container-stack"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const plan = STACK_PLANS[v % STACK_PLANS.length], cols = [c.accent, c.rust, c.blue, c.green, mix(c.wall, 0xffffff, 0.3)];
  K.box(50, 0.6, 24, 0, 0.3, 0, c.concreteDark);
  for (let i = 0; i < 5; i++) for (let k = 0; k < plan[i]; k++) {
    const hsh = hash(v, i, k);
    K.box(BOX.w, BOX.h, BOX.l, -20 + i * 10, 0.6 + k * BOX.h + BOX.h / 2, ((hsh % 5) - 2) * 0.25, cols[(hsh >>> 3) % cols.length]);
  }
}

// ================================================================ gantry-crane 龙门吊

/** A rail-mounted gantry: A-frame legs on bogies, twin box girders, a trolley, the cab under the girder, the hook. */
function gantryCrane(P, ctx) {
  const K = fromP(P, SCALE["gantry-crane"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const paint = c.accent, tx = v % 2 ? -8 : 6;
  for (const s of [-1, 1]) {
    const x = s * 36;
    // the rail on its ground beam, the sill, two bogies, the A-frame legs, a tie
    K.box(4, 1, 30, x, 0.5, 0, c.concrete, flat);
    K.box(0.8, 0.8, 30, x, 1.4, 0, c.steelLight, flat);
    K.box(3, 2.4, 25, x, 3.8, 0, paint);
    for (const z of [-10.5, 10.5]) K.box(3.6, 2, 4, x, 2.6, z, c.dark, flat);
    for (const z of [-1, 1]) K.beam([x, 5, z * 11], [x, 54, z * 3], 2.4, paint);
    K.beam([x, 30, -6.6], [x, 30, 6.6], 1.4, paint);
    hazard(K, c, 2.6, 1.6, x, 3.8, 12.56, 0, 2);
  }
  // the girders, the end carriages, the walkway rail, hazard bands at the ends
  for (const z of [-3, 3]) K.box(80, 5, 2, 0, 56.5, z, paint);
  for (const s of [-1, 1]) K.box(3, 5.4, 8.4, s * 37, 56.5, 0, c.steel);
  K.box(74, 0.4, 2.2, 0, 59.2, 5.2, c.steel, flat);
  railing(K, c, [-36.5, 59.4, 6.1], [36.5, 59.4, 6.1], 7, 5);
  for (const s of [-1, 1]) hazard(K, c, 8, 2.2, s * 31, 56.5, 4.05, 0, 3);
  // the trolley and its machinery house
  K.box(12, 3, 10, tx, 60.5, 0, c.steel);
  K.box(10, 5, 8, tx, 64.5, -0.5, c.clad, K.ribbed);
  K.box(10.6, 0.6, 8.6, tx, 67.3, -0.5, c.top(c.roof));
  K.pane(6, 2, tx, 64.8, 3.55, 0, c.glass, WINDOW);
  beacon(K, c, tx + 3.5, 68.4, -3);
  // the operator's cab under the front girder, glazed on three sides
  const cx = tx - 9;
  K.box(8, 13, 8, cx, 47.5, 7, c.clad);
  K.box(8.4, 0.6, 8.4, cx, 41.3, 7, c.steel, flat);
  K.pane(7, 7.4, cx, 48.6, 11.05, 0, c.glass, WINDOW, { rx: -0.1 });
  for (const s of [-1, 1]) K.pane(6.6, 7.4, cx + s * 4.05, 48.6, 7, s * Math.PI / 2, c.glass, WINDOW);
  // the hoist ropes, the hook block and its hook
  for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) K.box(0.22, 31.6, 0.22, tx + dx, 43.2, dz, c.dark, flat);
  K.box(5, 4, 3.4, tx, 25.4, 0, paint);
  hazard(K, c, 5, 1.2, tx, 25.4, 1.72, 0, 3);
  K.beam([tx, 23.4, 0], [tx, 20.6, 0], 0.9, c.dark, flat);
  K.beam([tx, 20.6, 0], [tx + 1.8, 19.4, 0], 0.9, c.dark, flat);
  K.beam([tx + 1.8, 19.4, 0], [tx + 2.4, 21.2, 0], 0.9, c.dark, flat);
  // the ladder up the -x side, the cable reel on the +x sill, floodlights under the girders
  ladder(K, c, -37.6, 0, 5, 54, -Math.PI / 2, 2);
  K.cyl(3, 3, 2, 38.6, 7.8, 0, c.dark, { seg: 10, rz: Math.PI / 2 });
  for (const x of [-18, 18]) {
    K.box(2.4, 1.2, 1.8, x, 53.4, 3.4, c.dark, flat);
    K.glow(2, 0.4, 1.4, x, 52.7, 3.4, c.flood, STRIP);
  }
}

function gantryCraneLow(P, ctx) {
  const K = fromP(P, SCALE["gantry-crane"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const tx = v % 2 ? -8 : 6;
  for (const s of [-1, 1]) {
    K.box(4, 1.8, 30, s * 36, 0.9, 0, c.concrete);
    K.box(3, 2.4, 25, s * 36, 3.8, 0, c.accent);
    for (const z of [-1, 1]) K.beam([s * 36, 5, z * 11], [s * 36, 54, z * 3], 2.4, c.accent);
  }
  K.box(80, 5, 8, 0, 56.5, 0, c.accent);
  K.box(10, 8, 8, tx, 63, -0.5, c.clad);
  K.box(8, 13, 8, tx - 9, 47.5, 7, c.clad);
  K.pane(7, 7.4, tx - 9, 48.6, 11.05, 0, c.glass, WINDOW);
  K.box(0.8, 31.6, 0.8, tx, 43.2, 0, c.dark);
  K.box(5, 4, 3.4, tx, 25.4, 0, c.accent);
  K.bulb(0.9, tx + 3.5, 68.4, -3, AVIATION, BLINK);
}

// ================================================================ chain-fence 铁丝网围栏（直段，可拼接）

const FENCE = { L: 120, y0: 2, top: 42, pitch: 15 };

/**
 * 120 mm of chain-link fence along x, a head taller than a person: half posts at the ends (two make one
 * where runs join), a mid post, the diamond mesh, barbed wire on arms leaning out (+z).
 */
function chainFence(P, ctx) {
  const K = fromP(P, SCALE["chain-fence"]), c = kitColors(ctx.pal, ctx.snow);
  const post = c.steelLight, mesh = mix(c.alu, c.trim, 0.3);
  const L = FENCE.L / 2;
  for (const [x, w] of [[-L + 0.6, 1.2], [0, 2.4], [L - 0.6, 1.2]]) {
    K.box(w, 44, 2.4, x, 22, 0, post);
    K.beam([x, 43, 0], [x, 49.6, 3.2], Math.min(w, 1), c.steel, flat);
  }
  K.box(FENCE.L, 1.2, 1.2, 0, 42.6, 0, post, flat);
  K.box(FENCE.L, 0.5, 0.5, 0, 46.2, 1.5, c.dark, flat);
  K.box(FENCE.L, 0.5, 0.5, 0, 49, 2.8, c.dark, flat);
  // the mesh: two families of 45° wires 15 mm apart, from just over the ground to the top rail; the
  // pattern repeats every 120 mm, so runs join seamlessly
  const { y0, top, pitch } = FENCE, H = top - y0, list = [];
  for (let k = 0; k * pitch < FENCE.L + H; k++) {
    const x0 = -L - H + pitch * (k + 0.5);
    for (const dir of [1, -1]) {
      // the wire y = y0 + (x − x0) (up to the right), mirrored for the other family
      // (a wire cut at the end of the run stops 0.25 short: its 45° edge stays inside x = ±60)
      const xa = Math.max(-L + 0.25, x0), xb = Math.min(L - 0.25, x0 + H);
      if (xb - xa < 1e-6) continue;
      const pa = [xa, y0 + (xa - x0), 0], pb = [xb, y0 + (xb - x0), 0];
      list.push(dir > 0 ? [pa, pb] : [[-pa[0], pa[1], 0], [-pb[0], pb[1], 0]]);
    }
  }
  K.strips(list, 0.6, [0, 0, 1], mesh);
}

function chainFenceLow(P, ctx) {
  const K = fromP(P, SCALE["chain-fence"]), c = kitColors(ctx.pal, ctx.snow);
  for (const [x, w] of [[-59.4, 1.2], [0, 2.4], [59.4, 1.2]]) K.box(w, 48, 2.4, x, 24, 0, c.steelLight);
  K.box(FENCE.L, 1.6, 1.2, 0, 42.6, 0, c.steelLight);
}

// ================================================================ power-pylon 输电塔

const PYL = { base: 8.4, top: 2.2, y0: 2, y1: 112, levels: [2, 14, 26, 38, 50, 62, 74, 86, 98, 106, 112] };
const pylW = (y) => PYL.base + (PYL.top - PYL.base) * (y - PYL.y0) / (PYL.y1 - PYL.y0);
const ARMS = [[80, 8.8, 7], [92, 9.2, 6.5], [103, 8.2, 6]];

/** A lattice transmission tower: four legs, braced faces, three pairs of arms, insulator strings, an earth peak. */
function powerPylon(P, ctx) {
  const K = fromP(P, SCALE["power-pylon"]), c = kitColors(ctx.pal, ctx.snow);
  const steel = mix(c.steelLight, c.alu, 0.4), brace = mix(steel, c.trim, 0.12);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) {
    K.box(3, 2, 3, sx * PYL.base, 1, sz * PYL.base, c.concrete, flat);
    K.beam([sx * pylW(PYL.y0), PYL.y0, sz * pylW(PYL.y0)], [sx * PYL.top, PYL.y1, sz * PYL.top], 0.9, steel);
  }
  // the faces: a horizontal and a cross at every panel, flat bracing seen from both sides
  for (let f = 0; f < 4; f++) {
    const [ax, az] = corners[f], [bx, bz] = corners[(f + 1) % 4];
    const pt = (s, y) => { const w = pylW(y); return [(ax + (bx - ax) * s) * w, y, (az + (bz - az) * s) * w]; };
    const n = [ax + bx, 0, az + bz];
    const list = [];
    for (let i = 0; i < PYL.levels.length - 1; i++) {
      const ya = PYL.levels[i], yb = PYL.levels[i + 1];
      list.push([pt(0, yb), pt(1, yb)], [pt(0, ya), pt(1, yb)]);
      if (ya < 90) list.push([pt(1, ya), pt(0, yb)]);
    }
    K.strips(list, 0.5, n, brace);
  }
  // the arms (both sides along x), each a top and a bottom chord to the tip; the strings hang from the tips
  for (const [y, reach, rise] of ARMS) for (const s of [-1, 1]) {
    const w = pylW(y), tip = [s * reach, y, 0];
    for (const z of [-1, 1]) K.beam([s * w, y, z * w], [tip[0], y, z * 0.5], 0.6, steel, flat);
    K.beam([s * pylW(y + rise), y + rise, 0], [tip[0], y + 0.3, 0], 0.5, steel, flat);
    const x = s * (reach - 0.4);
    K.cyl(0.22, 0.22, 7, x, y - 3.5, 0, c.dark, { seg: 4, ...flat });
    for (let k = 0; k < 2; k++) K.cyl(0.85, 0.85, 0.6, x, y - 2.4 - k * 2.4, 0, 0x7fb0b8, { seg: 6, ...flat });
    K.box(1.2, 0.9, 1.2, x, y - 7.2, 0, c.dark, flat);
  }
  // the earth-wire peak, its beacon; a danger plate at head height
  for (const z of [-1, 1]) K.beam([-PYL.top, PYL.y1, z * PYL.top], [0, 118.6, z * 0.3], 0.6, steel, flat);
  for (const z of [-1, 1]) K.beam([PYL.top, PYL.y1, z * PYL.top], [0, 118.6, z * 0.3], 0.6, steel, flat);
  K.bulb(0.8, 0, 119.2, 0, AVIATION, BLINK);
  K.bulb(0.7, 0, 92.6, 0, AVIATION, BLINK);
  K.box(3, 3, 0.3, 0, 14, pylW(14) + 0.3, c.accent, flat);
  K.box(1.2, 1.4, 0.2, 0, 14.2, pylW(14) + 0.5, c.dark, flat);
}

function powerPylonLow(P, ctx) {
  const K = fromP(P, SCALE["power-pylon"]), c = kitColors(ctx.pal, ctx.snow);
  const steel = mix(c.steelLight, c.alu, 0.4);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.beam([sx * PYL.base, 0, sz * PYL.base], [sx * PYL.top, PYL.y1, sz * PYL.top], 1.1, steel);
  for (const [y, reach] of ARMS) {
    K.box(reach * 2, 1, 1.4, 0, y, 0, steel);
    for (const s of [-1, 1]) K.box(0.8, 7, 0.8, s * (reach - 0.4), y - 3.5, 0, 0x7fb0b8);
  }
  K.beam([0, PYL.y1, 0], [0, 118.6, 0], 1, steel);
  K.bulb(0.9, 0, 119.2, 0, AVIATION, BLINK);
}

// ================================================================ cooling-tower 冷却塔

const CT = { y0: 9, throat: 82, a: 20, b: 55.6, top: 108 };
const ctR = (y) => CT.a * Math.sqrt(1 + ((y - CT.throat) / CT.b) ** 2);
const CT_ROWS = [9, 18, 28, 40, 52, 64, 76, 88, 98, 108];

/** A hyperbolic natural-draught tower: its shell on raking columns over the basin, the dark inside, white steam. */
function coolingTower(P, ctx) {
  const K = fromP(P, SCALE["cooling-tower"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const shell = mix(c.concrete, c.wall, 0.3), inner = mix(c.concreteDark, 0x000000, 0.25), seg = 28;
  K.cyl(35, 35, 1.6, 0, 0.8, 0, c.concrete, { seg, mat: MAT.wall });
  K.cyl(30, 30, 7.6, 0, 1.6 + 3.8, 0, c.hole, { seg, open: true });
  // the raking columns, crossing in pairs
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, d = Math.PI / n;
    for (const s of [-1, 1]) {
      const p0 = [Math.cos(a + s * d) * 33.4, 1.6, Math.sin(a + s * d) * 33.4], p1 = [Math.cos(a - s * d) * (ctR(CT.y0) - 0.6), CT.y0 + 0.6, Math.sin(a - s * d) * (ctR(CT.y0) - 0.6)];
      K.beam(p0, p1, 1.1, shell, flat);
    }
  }
  // the shell outside, its inside down to where the dark fill shows, the lip
  K.lathe(CT_ROWS.map((y) => [ctR(y), y]), seg, 0, 0, 0, shell, { mat: MAT.wall });
  K.lathe([108, 98, 88, 78].map((y) => [ctR(y) - 0.8, y]), seg, 0, 0, 0, inner);
  K.disc(ctR(78) - 0.8, 0, 78, 0, mix(inner, 0x000000, 0.3), { seg });
  K.disc(ctR(CT.top), 0, CT.top, 0, c.top(shell), { seg, inner: ctR(CT.top) - 0.8 });
  // a ladder up the shell on the street side, aviation lights round the rim
  const ladderPts = CT_ROWS.map((y) => [ctR(y) + 0.3, y]);
  const lad = [], a0 = Math.PI / 2 + 0.28, w = 1.1;
  for (let i = 0; i < ladderPts.length - 1; i++) {
    const [ra, ya] = ladderPts[i], [rb, yb] = ladderPts[i + 1];
    const P0 = (r, y, s) => [Math.cos(a0 + s * w / r) * r, y, Math.sin(a0 + s * w / r) * r];
    lad.push([P0(ra, ya, -1), P0(rb, yb, -1), P0(rb, yb, 1)], [P0(ra, ya, -1), P0(rb, yb, 1), P0(ra, ya, 1)]);
  }
  K.tris(lad, c.dark, K.slatted);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4, r = ctR(CT.top) - 0.4;
    K.bulb(0.8, Math.cos(a) * r, CT.top + 0.8, Math.sin(a) * r, AVIATION, BLINK);
  }
  // the pump house in the street corner, its pipe into the basin
  K.box(8, 6, 8, 29, 3, 29, c.clad, K.ribbed);
  K.box(8.6, 0.6, 8.6, 29, 6.3, 29, c.top(c.roof));
  K.pane(3.4, 2, 29, 3.6, 33.05, 0, c.glass, WINDOW);
  K.pipe([26, 2.4, 26], [23.6, 2.4, 23.6], 1.6, c.steel, { seg: 8 });
  // the steam: white lumps rising out of the top (and the engine's smoke over them)
  const steam = c.white, k = v % 2 ? 1 : -1;
  K.blob(14, 0, 112.5, 0, steam, 0.5);
  K.blob(9.5, k * 5, 115.5, -3, steam, 0.52);
  K.blob(7.5, -k * 7, 114, 4, steam, 0.5);
  K.smoke(0, 118, 0);
}

function coolingTowerLow(P, ctx) {
  const K = fromP(P, SCALE["cooling-tower"]), c = kitColors(ctx.pal, ctx.snow);
  const shell = mix(c.concrete, c.wall, 0.3), seg = 16;
  K.cyl(35, 35, 1.6, 0, 0.8, 0, c.concrete, { seg });
  K.cyl(31.5, 31.5, 7.6, 0, 5.4, 0, mix(c.hole, shell, 0.35), { seg, open: true });
  K.lathe([9, 40, 76, 98, 108].map((y) => [ctR(y), y]), seg, 0, 0, 0, shell);
  K.disc(ctR(CT.top) - 0.5, 0, 100, 0, mix(c.concreteDark, 0x000000, 0.45), { seg });
  K.blob(14, 0, 112.5, 0, c.white, 0.5, 1);
  K.bulb(0.9, 0, CT.top + 0.9, ctR(CT.top) - 0.4, AVIATION, BLINK);
}

// ================================================================ control-room 控制室

/**
 * Two storeys of container modules: the ground module with the door (people-high) and a big window,
 * the glazed control cab set back over it with a terrace in front, a switchback stair on the +x side,
 * the radar and the antenna on the roof.
 */
function controlRoom(P, ctx) {
  const K = fromP(P, SCALE["control-room"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const body = v % 2 ? c.cladWarm : c.clad, cab = v % 2 ? c.clad : c.cladAlt;
  // (grown 1.6 ×: the ground storey 57.6 high like a home's, the door 26 × 48, the cab 43 high)
  const G = { x0: -21.5, x1: 14, z0: -12, z1: 10, y0: 1, y1: 37 }, C = { x0: -17, x1: 9, z0: -12, z1: 2, y1: 64 };
  const gx = (G.x0 + G.x1) / 2, gz = (G.z0 + G.z1) / 2, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2;
  K.box(45, 1, 30, 0, 0.5, 0, c.concreteDark, { mat: MAT.wall });
  // the ground module: corrugated, corner posts and rails, the door, a big window, an AC unit on the side
  K.box(G.x1 - G.x0, G.y1 - G.y0, G.z1 - G.z0, gx, (G.y0 + G.y1) / 2, gz, body, K.ribbed);
  for (const x of [G.x0, G.x1]) for (const z of [G.z0, G.z1]) K.box(1.4, G.y1 - G.y0, 1.4, x + (x < 0 ? 0.5 : -0.5), (G.y0 + G.y1) / 2, z + (z < 0 ? 0.5 : -0.5), c.trim);
  for (const y of [G.y0 + 0.6, G.y1 - 0.6]) K.box(G.x1 - G.x0 + 0.2, 1.2, G.z1 - G.z0 + 0.2, gx, y, gz, c.trim, flat);
  const dx = -11, wx = 6.2, DW = 16.2, DH = 30;
  K.box(DW + 2.4, DH + 1.4, 0.4, dx, G.y0 + (DH + 1.4) / 2, G.z1 + 0.2, c.dark, flat);
  K.box(DW, DH, 0.4, dx, G.y0 + DH / 2, G.z1 + 0.45, mix(body, c.steel, 0.4), flat);
  K.pane(6, 7, dx - 3, G.y0 + 22, G.z1 + 0.7, 0, c.glass, WINDOW);
  K.box(DW + 4, 0.8, 4.4, dx, G.y0 + DH + 1.8, G.z1 + 2.2, c.steel, { rx: 0.1 });
  K.glow(DW - 2, 0.4, 0.4, dx, G.y0 + DH + 1.2, G.z1 + 4.1, c.flood, STRIP);
  statusLamp(K, c, dx + 4.6, G.y0 + 16, G.z1 + 0.5);
  // the big window of the operators' room, the sign over it
  K.box(12.9, 15, 0.4, wx, 22, G.z1 + 0.2, c.dark, flat);
  K.pane(12, 14, wx, 22, G.z1 + 0.5, 0, c.glass, WINDOW);
  for (const x of [wx - 3.6, wx, wx + 3.6]) K.box(0.6, 14.4, 0.5, x, 22, G.z1 + 0.65, c.dark, flat);
  K.box(12.9, 3.4, 0.3, wx, 32.6, G.z1 + 0.25, c.dark, flat);
  K.box(11, 2.2, 0.2, wx, 32.6, G.z1 + 0.45, c.accent, flat);
  acUnit(K, c, gx + 8, 20, G.z0, Math.PI, 0.7);
  hazard(K, c, 12, 1.4, wx, G.y0 + 1.6, G.z1 + 0.35, 0, 3);
  // the terrace on its roof in front of the cab: a rail along the front and the -x end
  K.box(G.x1 - G.x0 + 0.6, 0.8, G.z1 - G.z0 + 0.6, gx, G.y1 + 0.4, gz, c.top(c.roof));
  railing(K, c, [G.x0 + 0.4, G.y1 + 0.8, G.z1 - 0.2], [G.x1, G.y1 + 0.8, G.z1 - 0.2], 12, 4);
  railing(K, c, [G.x0 + 0.4, G.y1 + 0.8, G.z1 - 0.2], [G.x0 + 0.4, G.y1 + 0.8, C.z1], 12, 2);
  // the cab: corrugated back, the glazed front leaning out, side windows, a parapet, the roof gear
  K.box(C.x1 - C.x0, C.y1 - G.y1, C.z1 - C.z0, cx, (G.y1 + C.y1) / 2, cz, cab, K.ribbed);
  for (const x of [C.x0, C.x1]) K.box(1.4, C.y1 - G.y1, 1.4, x + (x < 0 ? 0.5 : -0.5), (G.y1 + C.y1) / 2, C.z1 - 0.5, c.trim);
  K.box(C.x1 - C.x0 - 2, 18, 0.4, cx, G.y1 + 13.5, C.z1 + 0.25, c.dark, flat);
  K.pane(C.x1 - C.x0 - 3, 17, cx, G.y1 + 13.5, C.z1 + 0.6, 0, c.glass, WINDOW, { rx: -0.08 });
  for (let i = 1; i < 4; i++) K.box(0.6, 17.5, 0.5, C.x0 + 1.5 + (i / 4) * (C.x1 - C.x0 - 3), G.y1 + 13.5, C.z1 + 0.85, c.dark, flat);
  for (const s of [-1, 1]) {
    const x = s > 0 ? C.x1 : C.x0;
    K.box(0.4, 14, 9, x + s * 0.2, G.y1 + 13.5, cz + 1, c.dark, flat);
    K.pane(8, 13, x + s * 0.45, G.y1 + 13.5, cz + 1, s * Math.PI / 2, c.glass, WINDOW);
  }
  K.box(C.x1 - C.x0 + 1, 1.4, C.z1 - C.z0 + 1, cx, C.y1 + 0.7, cz, c.top(c.roof));
  K.box(C.x1 - C.x0 + 1.4, 1.2, 0.6, cx, C.y1 - 0.4, C.z1 + 0.5, c.accent, flat);
  acUnit(K, c, cx + 7, C.y1 + 3.8, cz - 2, 0, 0.9);
  // the radar on its mast, the whip antenna with its beacon, a small dish
  K.cyl(0.6, 0.8, 6, cx - 6, C.y1 + 4.4, cz - 2, c.steel, { seg: 6, ...flat });
  K.cyl(1.4, 1.6, 1.4, cx - 6, C.y1 + 8, cz - 2, c.dark, { seg: 8, ...flat });
  K.box(10, 1.2, 1.4, cx - 6, C.y1 + 9.3, cz - 2, c.white, { ry: 0.4 + v * 0.9 });
  K.cyl(0.15, 0.25, 9, C.x0 + 2, C.y1 + 5.9, C.z0 + 2, c.dark, { seg: 4, ...flat });
  beacon(K, c, C.x0 + 2, C.y1 + 11, C.z0 + 2, 0.6);
  K.dish(2.4, cx + 7, C.y1 + 8.6, cz - 3, c.white, { tilt: 0.55, yaw: 0.5 });
  K.box(0.6, 6.4, 0.6, cx + 7, C.y1 + 4.6, cz - 3.6, c.steel, flat);
  // the switchback stair on the +x side: up to a back landing, back up to the terrace
  const xa = 17.1, xb = 20.4, yl = 19;
  stair(K, c, [xa, G.y0, 13.4], [xa, yl, -9.6], 3.2, 7, { rail: 0 });
  stair(K, c, [xb, yl, -9.6], [xb, G.y1, 6.4], 3.2, 6, { rail: -1, railH: 12 });
  K.box(7, 0.7, 3.4, 18.75, yl - 0.35, -11.3, c.steel, flat);
  K.box(8.6, 0.7, 6.6, 18.2, G.y1 + 0.35, 9.4, c.steel, flat);
  railing(K, c, [22.2, yl, -9.6], [22.2, yl, -12.8], 12, 2);
  railing(K, c, [22.2, G.y1 + 0.7, 6.4], [22.2, G.y1 + 0.7, 12.6], 12, 2);
  for (const [x, z] of [[15, 12.6], [22.2, 12.6], [22.2, -12.8]]) K.box(0.6, z > 0 ? G.y1 : yl, 0.6, x, (z > 0 ? G.y1 : yl) / 2, z, c.steel, flat);
}

function controlRoomLow(P, ctx) {
  const K = fromP(P, SCALE["control-room"]), c = kitColors(ctx.pal, ctx.snow), v = vOf(ctx);
  const body = v % 2 ? c.cladWarm : c.clad, cab = v % 2 ? c.clad : c.cladAlt;
  K.box(35.5, 37, 22, -3.75, 18.5, -1, body);
  K.box(26, 27, 14, -4, 50.5, -5, cab);
  K.box(27, 1.4, 15, -4, 64.7, -5, c.top(c.roof));
  K.pane(23, 17, -4, 50.5, 2.3, 0, c.glass, WINDOW);
  K.pane(12, 14, 6.2, 22, 10.3, 0, c.glass, WINDOW);
  K.box(16.2, 30, 0.4, -11, 16, 10.3, c.steel);
  K.bar([18.75, 1, 13.4], [18.75, 37, -9.6], 6.6, 1.2, c.steel);
  K.box(0.5, 9, 0.5, -15, 69.9, -10, c.steel);
  K.bulb(0.7, -15, 75, -10, AVIATION, BLINK);
}

// ================================================================ the entries

/**
 * id, footprint w × d and height h (mm, the bounds of the model), the level that unlocks it, the
 * builders, and the triangle budget the tests hold it to (near; the overview at most 30 % of it).
 */
function kitEntry(id, w, d, h, minLevel, build, buildLow, { weight = 1, minSize = 0, budget = 1500, templateOnly = false, front = "+z", joins = null } = {}) {
  const e = { id, w, d, h, minLevel, minSize, weight, build, buildLow, budget, front, kit: "outpost" };
  if (templateOnly) e.templateOnly = true;
  if (joins) e.joins = joins;
  return e;
}

export const OUTPOST_KIT = [
  kitEntry("factory-hall", 216, 144, 132, 2, factoryHall, factoryHallLow, { budget: 2500, weight: 1.4 }),
  kitEntry("silo-cluster", 120, 96, 216, 2, siloCluster, siloClusterLow),
  kitEntry("tank-farm", 168, 144, 96, 3, tankFarm, tankFarmLow),
  kitEntry("pipe-rack", 120, 28, 76, 2, pipeRack, pipeRackLow, { budget: 200, templateOnly: true, joins: { axis: "x", length: 120 } }),
  kitEntry("smokestack", 41.6, 41.6, 390, 3, smokestack, smokestackLow, { weight: 0.6 }),
  kitEntry("container-stack", 225, 108, 140, 1, containerStack, containerStackLow, { weight: 1.4 }),
  kitEntry("gantry-crane", 240, 90, 210, 4, gantryCrane, gantryCraneLow, { minSize: 1.05 }),
  kitEntry("chain-fence", 120, 8, 50, 1, chainFence, chainFenceLow, { budget: 200, templateOnly: true, joins: { axis: "x", length: 120 } }),
  kitEntry("power-pylon", 60, 60, 360, 3, powerPylon, powerPylonLow, { weight: 0.5 }),
  kitEntry("cooling-tower", 196, 196, 310, 5, coolingTower, coolingTowerLow, { budget: 2500, minSize: 1.1, weight: 0.6 }),
  kitEntry("control-room", 72, 48, 121, 2, controlRoom, controlRoomLow),
];

/** The ids in the order of the table (the block templates refer to them). */
export const OUTPOST_KIT_IDS = OUTPOST_KIT.map((e) => e.id);

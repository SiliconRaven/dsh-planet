/**
 * The specialty buildings of the three technical styles (workLooks.js, docs/M3b-world.md §3.4). Same
 * frame and contract as works.js: millimetres, the worker at the origin facing +Z, the building behind
 * them at −Z, grown by WORK_K about z = WORK_Z (stations.js workHelpers); P.near models the worker's own
 * things at 1 : 1. Below head height each stays inside the generic building's footprint (what the
 * planner reserved) and leaves the workers, and the machine or telescope in front of them, the same room.
 *
 *              赛博朋克 cyberpunk               工业前哨 outpost                  研究所 research
 *   yard       fab garage: robot arm, gantry   container workshop, jib crane    prototyping lab, a satellite on the hook
 *   engine     power hall: intake fan, stacks  generator house: tank, stacks     turbine hall, two cooling towers
 *   library    data archive: lit spines        records depot: giant binders      glazed reading room: journals
 *   observatory  scanner dome with a lens       radar deck: radome, searchlight  radio telescope on a control drum
 *   radioHut   relay mast, rooftop neon sign   comms container, lattice mast     uplink lab: radome, dish mast
 *   guild      contract hall: holo job board   crew hall: mission board, horns   briefing centre: task wall, flags
 *
 * Their windows, signs and status lights are glass (P.pane / P.glow / P.glass): lit at night.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, SphereGeometry } from "three";
import { MAT, TAU } from "./geo.js";
import { solidProfile } from "./house-parts.js";

const LIT = 4, BLINK = 5, SNOW = 0xf4f8fd, RED = 0xff3b30, GO = 0x4cff9a;
const flat = { hull: false };
const uvWall = (x, y, z) => [x + z, y];
const wall = { mat: MAT.wall, uv: uvWall, lines: true };
// (flat steel and membrane roofs, as on these styles' houses: no tile or plank paint)
const roofMat = { mat: MAT.plain, lines: true };
const hexOf = (c, d) => (c == null ? d : new Color(c).getHex());
const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();

// ---------------------------------------------------------------- shared helpers

/** A light box (a lit strip, a status lamp), turned rx, rz, then ry about its centre. */
function lightBox(P, w, h, d, x, y, z, hex, o = {}) {
  const g = new BoxGeometry(w, h, d);
  if (o.rx) g.rotateX(o.rx);
  if (o.rz) g.rotateZ(o.rz);
  if (o.ry) g.rotateY(o.ry);
  g.translate(x, y, z);
  P.glass(g, hex, o.lit ?? LIT);
}
/** A flat light facing +Z (a screen, a card, a glyph), turned rz in its plane, then rx, then ry. */
function lightPlane(P, w, h, x, y, z, hex, o = {}) {
  const g = new PlaneGeometry(w, h);
  if (o.rz) g.rotateZ(o.rz);
  if (o.rx) g.rotateX(o.rx);
  if (o.ry) g.rotateY(o.ry);
  g.translate(x, y, z);
  P.glass(g, hex, o.lit ?? LIT);
}
/** A lit cylinder (a lens, a band round a stack). */
function lightCyl(P, r0, r1, h, x, y, z, hex, o = {}) {
  const g = new CylinderGeometry(r0, r1, h, o.seg ?? 8);
  if (o.rx) g.rotateX(o.rx);
  if (o.rz) g.rotateZ(o.rz);
  if (o.ry) g.rotateY(o.ry);
  g.translate(x, y, z);
  P.glass(g, hex, o.lit ?? LIT);
}
/** A lit bar from a to b, square section t. */
function lightBeam(P, a, b, t, hex, lit = LIT) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  const g = new BoxGeometry(t, len, t);
  g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
  g.rotateY(Math.atan2(dx, dz));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  P.glass(g, hex, lit);
}
/** A flat lit ring (radius r, band w) lying level at (x, y, z); rx π/2 stands it up facing +Z. */
function lightRing(P, x, y, z, r, w, n, hex, o = {}) {
  const pos = [], at = (a, rr) => [rr * Math.cos(a), 0, rr * Math.sin(a)];
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, b = (i + 1) * TAU / n;
    const A = at(a, r - w / 2), B = at(b, r - w / 2), C = at(b, r + w / 2), D = at(a, r + w / 2);
    pos.push(...A, ...B, ...D, ...B, ...C, ...D);
    if (o.both) pos.push(...A, ...D, ...B, ...B, ...D, ...C);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  if (o.rx) g.rotateX(o.rx);
  if (o.rz) g.rotateZ(o.rz);
  g.translate(x, y, z);
  P.glass(g, hex, o.lit ?? LIT);
}
/** A flat toon plate facing +Z (turned ry): book spines, cards, labels. */
function plate(P, w, h, x, y, z, hex, ry = 0) {
  const g = new PlaneGeometry(w, h);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  P.put(g, hex, MAT.plain, null, flat);
}
/** Hand-made triangles as one toon part. */
function mesh(P, tris, hex, opt = flat) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(tris.flat(2)), 3));
  g.computeVertexNormals();
  P.put(g, hex, MAT.plain, null, opt);
}
/** A cable from a to b sagging by `sag` in the middle. */
function wire(P, a, b, sag, t, hex) {
  let from = a;
  for (const k of [.25, .5, .75, 1]) {
    const to = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 4 * sag * k * (1 - k), a[2] + (b[2] - a[2]) * k];
    P.beam(from, to, t, hex, false);
    from = to;
  }
}
/**
 * A parabolic dish: its vertex at v, opening along the unit axis ax, radius r, depth `depth`; the
 * concave face `front`, the back `back`. Returns the focus (where its feed goes).
 */
function dish(P, v, ax, r, depth, n, front, back) {
  const up = Math.abs(ax[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
  const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const u0 = cr(up, ax), ul = Math.hypot(...u0), u = u0.map((k) => k / ul), w = cr(ax, u);
  const pt = (a, f) => [0, 1, 2].map((i) => v[i] + (u[i] * Math.cos(a) + w[i] * Math.sin(a)) * r * f + ax[i] * depth * f * f);
  const fr = [], bk = [];
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, b = (i + 1) * TAU / n, O = pt(a, 0);
    const A = pt(a, .5), B = pt(b, .5), C = pt(b, 1), D = pt(a, 1);
    fr.push([O, A, B], [A, D, C], [A, C, B]);
    bk.push([O, B, A], [A, C, D], [A, B, C]);
  }
  mesh(P, fr, front);
  mesh(P, bk, back);
  return { focus: [0, 1, 2].map((i) => v[i] + ax[i] * r * r / (4 * depth)), rim: (a) => pt(a, 1) };
}
/** A faceted (geodesic-looking) sphere: a radome. */
function radome(P, r, x, y, z, hex) {
  const g = new IcosahedronGeometry(r, 1);
  g.computeVertexNormals();
  g.translate(x, y, z);
  P.put(g, hex, MAT.plain, null, {});
}
/**
 * A stack of giant books at (cx, cz): page blocks between two covers, the spine toward the worker
 * (as works.js). `deco(i, b)` adds a book's own details; returns the top of the stack.
 */
function bookStack(P, cx, cz, covers, pages, { n = 5, w0 = 20, d0 = 14.6, h0 = 5.6, deco } = {}) {
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = w0 - i * .8, d = d0 - i * .5, h = h0 + (i % 2) * .8, ry = Math.sin(i * 2.2) * .22, cs = Math.cos(ry), sn = Math.sin(ry);
    const col = covers[i % covers.length], y0 = y;
    const at = (lx, ly, lz) => [cx + cs * lx + sn * lz, y0 + ly, cz - sn * lx + cs * lz];
    const part = (bw, bh, bd, lx, ly, lz, hex) => P.box(bw, bh, bd, ...at(lx, ly, lz), hex, { ry, hull: false });
    part(w - 1, h - 1.3, d - 1.2, 0, h / 2, -.1, pages);
    for (const cy of [.36, h - .36]) P.box(w, .72, d, ...at(0, cy, 0), col, { ry });
    part(w - .15, h, 1.45, 0, h / 2, d / 2 - .6, col);
    deco?.(i, { w, h, d, ry, at, part, col });
    y += h;
  }
  return y;
}
/** An open book lying on top of a stack (pages `paper`, or lit when `glow`). */
function openBook(P, cx, y, cz, cover, paper, line, glow = false) {
  for (const sign of [-1, 1]) {
    const rz = sign * .23;
    P.box(9.3, .85, 13.2, cx + sign * 4.5, y + 1.18, cz, cover, { rz, hull: false });
    if (glow) lightBox(P, 8.8, 1.15, 12.6, cx + sign * 4.45, y + 1.91, cz, paper, { rz });
    else P.box(8.8, 1.15, 12.6, cx + sign * 4.45, y + 1.91, cz, paper, { rz, hull: false });
    for (const k of [-3, 0, 3]) P.box(5.8, .16, .28, cx + sign * 4.25, y + 2.56, cz + k, line, { rz, hull: false });
  }
}

// ---------------------------------------------------------------- 赛博朋克 cyberpunk

/** The apartments' materials (cyberpunk.js): dark enamel, concrete shells, steel, neon in the palette's accent. */
function cyberKit(pal = {}, snow = false) {
  const wallC = hexOf(pal.wall, 0x3a3f58), roof = hexOf(pal.roof, 0x2b2d42), trim = hexOf(pal.trim, 0x14161f);
  return {
    neon: hexOf(pal.accent, 0xff3ea5), cyan: 0x61d3d0, warm: 0xf6c788, mint: 0x9fe0b6, white: 0xe6f2ff,
    concrete: mix(wallC, 0xb3bdc4, .39), steel: mix(trim, 0x707a89, .42), shadow: mix(roof, 0x252c3e, .54),
    graphite: 0x323947, alloy: 0x687687, copper: 0xbb8978, pane: 0x6492aa,
    top: snow ? SNOW : mix(roof, 0x7e8894, .48), snow,
  };
}
const GLYPHS = [[-.01, .3, .55, 0], [.09, .2, .58, 1.1], [-.05, .04, .63, -.38], [.18, -.06, .62, 1.05], [-.03, -.24, .47, .47], [.09, -.36, .49, -.67]];
/**
 * A blade sign facing yaw: a dark slab, a lit edge stripe and a stack of unbranded line glyphs (on both
 * faces when `both`: a sign standing free on a roof is seen from behind too).
 */
function blade(P, c, x, y, z, w, h, neon, yaw = 0, both = false) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), at = (lx, lz) => [x + cs * lx + sn * lz, z - sn * lx + cs * lz];
  P.box(w, h, 1.2, x, y, z, c.shadow, { ry: yaw, hull: false });
  for (const side of both ? [1, -1] : [1]) {
    const [ex, ez] = at(-w * .4 * side, .66 * side);
    lightBox(P, w * .09, h * .86, .3, ex, y, ez, neon, { ry: yaw });
    for (const [dx, dy, len, rz] of GLYPHS) {
      const [gx, gz] = at((w * dx + w * .06) * side, .72 * side);
      lightPlane(P, w * len, w * .1, gx, y + h * dy, gz, neon, { rz, ry: side > 0 ? yaw : yaw + Math.PI });
    }
  }
}

const CYBER = {
  yard(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    // the fab garage: concrete side walls, a dark back wall, a steel roof, the front open under a half-raised shutter
    P.box(41, 1, 21, 0, .5, -26.5, c.concrete, flat);
    P.box(44, 30, 3, 0, 15, -36.5, c.shadow, wall);
    for (const s of [-1, 1]) P.box(3, 30, 21, s * 20.5, 15, -25.5, c.concrete, wall);
    P.box(46, 2.4, 24, 0, 31.2, -26.5, c.steel, roofMat);
    if (snow) P.box(45, .8, 23, 0, 32.8, -26.5, SNOW, flat);
    // the back wall: vent grilles and a lit band, so the garage reads from behind too
    for (const x of [-12, 0, 12]) {
      P.box(7, 4.4, .3, x, 9, -38.15, c.graphite, flat);
      for (const y of [7.6, 9, 10.4]) P.box(6.2, .4, .3, x, y, -38.35, c.alloy, flat);
    }
    lightBox(P, 40, .5, .3, 0, 26.5, -38.15, c.neon);
    P.box(41, 4.4, 2.4, 0, 27.8, -15.8, c.steel, flat);
    P.cyl(1.7, 1.7, 38, 0, 25.1, -16.4, c.graphite, { rz: Math.PI / 2, seg: 8, hull: false });
    P.box(37.6, 6.4, .8, 0, 21.4, -16.1, c.alloy, flat);
    for (const y of [19.4, 21.4, 23.4]) P.box(37.6, .35, .5, 0, y, -15.6, c.graphite, flat);
    lightBox(P, 37, .5, .5, 0, 18.1, -15.7, c.neon);
    // inside: a lit schematic on the back wall, a work light, the bench where a robot arm welds a part
    P.box(16, 9.4, .6, -9, 11, -34.7, c.graphite, flat);
    lightPlane(P, 14.6, 8, -9, 11, -34.28, c.cyan);
    for (const [x, y, w] of [[-12.5, 13.2, 5], [-7.5, 10.6, 7], [-4.8, 13.6, 3], [-11, 8.2, 6]]) plate(P, w, .45, x, y, -34.18, c.white);
    for (const x of [-1, 9]) P.box(.3, 12.6, .3, x, 23.7, -27.5, c.graphite, flat);
    lightBox(P, 12, .5, 1.6, 4, 17.2, -27.5, c.cyan);
    P.box(20, 1.4, 7, 5, 10.5, -28, c.alloy);
    for (const x of [-4, 14]) P.box(1.4, 9.8, 6, x, 4.9, -28, c.graphite, flat);
    const arm = mix(c.neon, 0xd8dbe2, .55);
    P.cyl(2.2, 2.8, 2, 11, 12.2, -29, c.graphite, { seg: 8, hull: false });
    P.beam([11, 13, -29], [8, 21, -26.5], 2.1, arm, false);
    P.cyl(1.5, 1.5, 2.8, 8, 21, -26.5, c.graphite, { rz: Math.PI / 2, seg: 8, hull: false });
    P.beam([8, 21, -26.5], [2.6, 15.6, -25], 1.6, arm, false);
    P.box(2, 2.4, 2, 2.2, 14.2, -25, c.graphite, flat);
    P.box(8, 1.6, 5, -2, 12, -27, c.steel, flat);
    lightBox(P, 1.5, 1.5, 1.5, 1.8, 12.5, -25, 0xffb04a);
    // a vertical neon blade on the front corner
    blade(P, c, -24.2, 22, -15.1, 5.4, 19, c.neon);
    // on the roof: a condenser, a fume stack
    P.box(9, 4, 6, 10, 34.4, -31, c.alloy);
    for (const x of [7.8, 12.2]) P.disc(1.6, x, 34.4, -27.95, c.graphite);
    P.cyl(1.4, 1.7, 8, -12, 36.4, -33, c.steel, { seg: 8 });
    P.cyl(2.2, 1.8, 1.5, -12, 41, -33, c.graphite, { seg: 8, hull: false });
    P.smoke(-12, 41.8, -33);
    // parts crates where the generic yard stacks its lumber, each with a lit tag
    for (const [x, y, z, w, h, d, col, tag] of [
      [28, 0, -16, 7, 6, 9, 0x918d74, c.neon], [35.5, 0, -16, 7, 6, 9, 0x6f7d8c, c.cyan], [28, 0, -5, 7, 6, 9, 0x6f7d8c, c.warm],
      [35.5, 0, -5, 7, 5, 9, 0xb59264, c.cyan], [31.5, 6, -14, 8, 5, 8, 0xb59264, c.neon],
    ]) {
      P.box(w, h, d, x, y + h / 2, z, col);
      P.box(w + .4, .7, d + .4, x, y + h - .35, z, c.graphite, flat);
      for (const s of [-1, 1]) P.box(.6, h, d + .3, x + s * w * .32, y + h / 2, z, c.alloy, flat);
      lightBox(P, w * .34, .55, .3, x, y + h * .45, z + d / 2 + .15, tag);
    }
    // the gantry crane: a steel mast with a cab, a truss boom over the garage, a pod body on the hook
    const mx = -29.4, mz = -22, top = 62;
    P.box(5.4, 3, 5.4, mx, 1.5, mz, c.graphite);
    P.box(3.2, top, 3.2, mx, top / 2, mz, c.steel);
    lightBox(P, .5, top * .62, .3, mx, top * .42, mz + 1.75, c.neon);
    P.box(6, 5, 5, mx + 2, top - 7, mz + 1, c.shadow);
    P.pane(4, 2.4, mx + 2.6, top - 6.6, mz + 3.62, 0, c.cyan, 1);
    const heel = [-38, top, -25], tip = [10, top, -9.5];
    const at = (t, dy) => [heel[0] + (tip[0] - heel[0]) * t, top + dy, heel[2] + (tip[2] - heel[2]) * t];
    P.beam(at(0, 0), at(1, 0), 2.2, c.alloy);
    P.beam(at(0, 3.6), at(.86, 3.6), 1.3, c.graphite, false);
    for (let i = 0; i < 6; i++) P.beam(at(i * .86 / 6, 0), at((i + 1) * .86 / 6, 3.6), .8, c.graphite, false);
    lightBeam(P, at(.06, -1.25), at(.97, -1.25), .45, c.neon);
    P.box(7, 6, 6, -38.5, top + .6, -25, c.graphite);
    P.box(4.4, 2, 3.6, 7, top - 1.6, -10.5, c.alloy, flat);
    P.cyl(.3, .3, 23.7, 7, 47.55, -10.5, c.graphite, { seg: 4, hull: false });
    P.box(11, 4.4, 6, 7, 33.5, -10.5, c.concrete);
    P.box(7, 1.6, 6.3, 6, 34.7, -10.5, c.graphite, flat);
    lightBox(P, 10, .4, .4, 7, 31.7, -7.4, c.cyan);
    P.glow(1.4, 1.4, 1.4, mx, top + 1, mz, RED, BLINK);
  },

  engine(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    // the power hall: a dark block on a concrete course, a steel roof
    P.box(44, 3, 28, 0, 1.5, -30, c.concrete, wall);
    P.box(42, 22, 26, 0, 14, -30, c.shadow, wall);
    P.box(43.4, 2, 27.4, 0, 26, -30, c.steel, roofMat);
    if (snow) P.box(42.4, .7, 26.4, 0, 27.3, -30, SNOW, flat);
    // the intake: a steel ring round a dark fan, a lit ring inside it
    const fy = 13.5;
    P.cyl(8.4, 8.4, 2.2, 0, fy, -16.4, c.steel, { rx: Math.PI / 2, seg: 16 });
    P.disc(7, 0, fy, -15.18, c.graphite);
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6;
      P.box(1.8, 6, .4, Math.sin(a) * 3.4, fy + Math.cos(a) * 3.4, -15.05, c.alloy, { rz: -a + .4, hull: false });
    }
    P.cyl(1.6, 1.6, 1.2, 0, fy, -14.9, c.steel, { rx: Math.PI / 2, seg: 8, hull: false });
    lightRing(P, 0, fy, -15.1, 7.4, .5, 20, c.neon, { rx: Math.PI / 2 });
    for (const s of [-1, 1]) {
      P.box(2.4, 20, 1.2, s * 12, 13, -16.6, c.steel, flat);
      lightBox(P, .7, 18, .4, s * 12, 13, -15.9, c.cyan);
      P.box(7.4, 4.2, .6, s * 17, 20.6, -16.8, c.graphite, flat);
      P.pane(6.4, 3.2, s * 17, 20.6, -16.38, 0, c.pane, 1);
    }
    P.box(6, 11, .6, 17, 8.5, -16.8, c.steel, flat);
    lightBox(P, 6.4, .45, .45, 17, 14.4, -16.3, c.neon);
    lightBox(P, .9, .9, .5, 19, 10, -16.3, GO);
    blade(P, c, -17, 9.5, -16.3, 5, 10, c.neon);
    // two roof fans, lit inside their rims
    for (const x of [-10, 10]) {
      P.cyl(6, 6.4, 3, x, 28.5, -31, c.alloy, { seg: 12 });
      P.cyl(5.2, 5.2, .3, x, 30.1, -31, c.graphite, { seg: 12, hull: false });
      for (const r of [0, Math.PI / 2]) P.box(10, .5, 1.2, x, 30.4, -31, c.steel, { ry: r + .4, hull: false });
      lightRing(P, x, 30.3, -31, 5.5, .4, 16, c.cyan);
    }
    // the exhaust stacks (where the generic hall has its chimneys), neon bands, smoking
    for (const [x, z, h] of [[-17, -39.5, 64], [17, -40.5, 54]]) {
      P.cyl(3.2, 3.8, h, x, h / 2, z, c.steel, { seg: 8, ry: Math.PI / 8 });
      for (const f of [.55, .8]) lightCyl(P, 3.85 - .6 * f, 3.85 - .6 * f, 1, x, h * f, z, f > .6 ? c.neon : c.cyan, { ry: Math.PI / 8 });
      P.cyl(4.4, 3.6, 2.4, x, h + 1.2, z, c.graphite, { seg: 8, ry: Math.PI / 8 });
      P.smoke(x, h + 2.6, z);
    }
    // coolant lines along one side, a transformer with cooling fins on the other
    for (const y of [7, 10, 13]) P.cyl(.9, .9, 24, 22, y, -30, y === 10 ? c.copper : c.alloy, { rx: Math.PI / 2, seg: 6, hull: false });
    for (const z of [-40, -20]) P.box(1.6, 9, 1.6, 22, 10, z, c.graphite, flat);
    lightBox(P, .4, .4, 19, 22.95, 11.5, -30, c.cyan);
    P.box(3, 14, 12, -22.5, 10, -30, c.alloy);
    for (let i = 0; i < 5; i++) P.box(.5, 12, .5, -24.2, 10, -35 + i * 2.5, c.graphite, flat);
    lightBox(P, .3, 1.2, 1.2, -24.3, 15, -25, GO);
    // a cable tray from the hall over the worker's right to the server racks (overhead)
    P.near(() => {
      const t = c.graphite;
      P.box(2.6, 32, 2.6, 15, 30, -17.4, t);
      P.box(2.8, 1.6, 41.4, 15, 46.8, 2.1, t);
      P.box(2.6, 16, 2.6, 15, 39, 21.5, t);
      P.box(9, 1.6, 2.6, 10.7, 31.4, 21.5, t, flat);
      lightBox(P, .5, .5, 38, 15, 45.85, 2.3, c.neon);
    });
  },

  library(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    // the archive: a dark block on a concrete step, a stepped top, shelf walls of lit data spines
    P.box(42, 2, 30, 0, 1, -30, c.concrete, { mat: MAT.stone, uv: uvWall });
    P.box(38, 24, 22, 0, 14, -33, c.shadow, wall);
    P.box(39, 1.6, 23, 0, 26.8, -33, c.top, flat);
    P.box(28, 7, 15, -2, 31, -35.5, c.concrete, wall);
    P.box(28.6, .8, 15.6, -2, 34.8, -35.5, c.top, flat);
    const spines = [c.neon, c.cyan, c.warm, c.mint, 0x8f9bd8, c.white];
    for (const s of [-1, 1]) {
      const x = s * 11;
      P.box(13, 18, .6, x, 12.5, -21.8, c.graphite, flat);
      for (const y of [4, 8.5, 13, 17.5]) P.box(12.4, .5, 1.4, x, y, -21.2, c.steel, flat);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
        const k = (i * 5 + r * 3 + (s > 0 ? 2 : 0)) % 6, h = 3.1 + ((i + r) % 3) * .35, w = .95 + (k % 3) * .25;
        const sx = x - 5.2 + i * 2.05, sy = 4.25 + r * 4.5 + h / 2;
        if ((i + r) % 2) lightPlane(P, w, h, sx, sy, -21.36, spines[k]);
        else plate(P, w, h, sx, sy, -21.36, mix(spines[k], c.graphite, .45));
      }
      for (const dx of [-6.4, -2.1, 2.1, 6.4]) P.box(.55, 18, .6, x + dx, 12.5, -20.6, c.alloy, flat);
    }
    P.box(8.4, 13, .8, 0, 8.5, -21.6, c.steel, flat);
    P.pane(7, 11.4, 0, 8.2, -21.08, 0, c.pane, 1);
    P.box(.4, 11.4, .4, 0, 8.2, -20.9, c.steel, flat);
    // the canopy on two lit pillars; a hologram of an open book over the door
    P.box(42, 1.6, 8, 0, 23.6, -18.2, c.steel);
    if (snow) P.box(41, .6, 7.4, 0, 24.7, -18.2, SNOW, flat);
    lightBox(P, 41, .45, .45, 0, 22.7, -14.4, c.neon);
    for (const s of [-1, 1]) {
      P.box(1.6, 21, 1.6, s * 19.5, 12.3, -15.4, c.alloy, flat);
      lightBox(P, .4, 18, .4, s * 19.5, 12, -14.5, c.cyan);
    }
    P.box(6, 1.4, 3, 0, 25.1, -17, c.graphite, flat);
    lightBeam(P, [0, 25.8, -17], [0, 29, -17], .5, c.cyan);
    for (const s of [-1, 1]) {
      const ry = -s * .38, x = s * 3.1;
      lightPlane(P, 6.4, 4.6, x, 31.4, -17, c.neon, { ry });
      for (const k of [0, 1, 2]) lightPlane(P, 4.2, .35, x + Math.sin(ry) * .12, 32.7 - k * 1.15, -17 + Math.cos(ry) * .12, c.white, { ry });
    }
    // the stack of giant books, dark covers with lit titles and glowing page edges, an open data slate on top
    const covers = [c.shadow, mix(c.neon, c.shadow, .6), c.alloy, mix(c.cyan, c.shadow, .55), c.graphite];
    const y = bookStack(P, 30, -22, covers, 0xc9d3de, {
      n: 5, w0: 20, d0: 14.6, h0: 5.6,
      deco: (i, b) => {
        const [tx, ty, tz] = b.at(-b.w * .12, b.h / 2, b.d / 2 + .16), [ex, ey, ez] = b.at(b.w / 2 - .45, b.h / 2, -.1);
        lightBox(P, b.w * .5, .55, .3, tx, ty, tz, i % 2 ? c.cyan : c.neon, { ry: b.ry });
        lightBox(P, .3, b.h - 1.6, b.d - 2, ex, ey, ez, c.cyan, { ry: b.ry });
      },
    });
    openBook(P, 30, y, -22, c.shadow, snow ? SNOW : c.cyan, c.white, !snow);
    // the readers' floor cushions
    P.near(() => {
      for (const x of [-11, 11]) {
        P.box(11, 1.2, 9, x, .6, -.5, mix(c.neon, 0x8a8fa8, .5), flat);
        P.box(11.2, .3, 1, x, 1.2, 3.6, c.graphite, flat);
      }
    });
  },

  observatory(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    const cz = -30, R = 17, oct = { seg: 8, ry: Math.PI / 8 }, ap = R * Math.cos(Math.PI / 8);
    // an octagonal drum on a concrete course, a steel rim
    P.cyl(R + 1, R + 1.2, 2, 0, 1, cz, c.concrete, { ...oct, mat: MAT.stone, uv: uvWall });
    P.cyl(R, R, 19, 0, 11.5, cz, c.shadow, { ...oct, ...wall });
    P.cyl(R + .8, R + .8, 1.8, 0, 21.4, cz, c.steel, oct);
    for (const a of [-Math.PI / 2, -Math.PI / 4, Math.PI / 4, Math.PI / 2]) {
      P.box(7.6, 3.6, .6, Math.sin(a) * ap, 15, cz + Math.cos(a) * ap, c.graphite, { ry: a, hull: false });
      P.pane(6.6, 2.6, Math.sin(a) * (ap + .42), 15, cz + Math.cos(a) * (ap + .42), a, c.pane, 1);
    }
    blade(P, c, Math.sin(-Math.PI / 4) * (ap + .7), 7.5, cz + Math.cos(-Math.PI / 4) * (ap + .7), 4.2, 8, c.neon, -Math.PI / 4);
    P.box(8, 13, 2, 0, 8.5, cz + ap + .2, c.steel, flat);
    P.pane(6, 11, 0, 7.8, cz + ap + 1.32, 0, c.pane, 1);
    lightBox(P, 8.4, .5, .5, 0, 15.3, cz + ap + 1.3, c.neon);
    // a faceted dome in two halves, its slot edged in neon
    const base = 22.3, r = 16, gap = .2, arcs = 6, rings = 3;
    const out = [], inn = [], shell = mix(c.steel, c.concrete, .45);
    for (const side of [-1, 1]) {
      const pt = (j, k) => {
        const lo = gap + (Math.PI / 2 - gap) * j / rings, ar = Math.PI * k / arcs;
        return [side * r * Math.sin(lo), base + r * Math.cos(lo) * Math.sin(ar), cz + r * Math.cos(lo) * Math.cos(ar)];
      };
      for (let k = 0; k < arcs; k++) {
        for (let j = 0; j < rings; j++) {
          const a = pt(j, k), b = pt(j + 1, k), cc = pt(j + 1, k + 1), d = pt(j, k + 1);
          const tris = j < rings - 1 ? [[a, b, cc], [a, cc, d]] : [[a, cc, d]];
          for (const t of tris) {
            const o = side > 0 ? t : [...t].reverse();
            out.push(o);
            inn.push([...o].reverse());
          }
        }
        lightBeam(P, pt(0, k), pt(0, k + 1), .55, c.neon);
      }
    }
    mesh(P, out, snow ? SNOW : shell, {});
    mesh(P, inn, c.graphite);
    // the scanner: a barrel out of the slot with a glowing lens; a holographic scan ring round the dome
    const tilt = .7, dir = [Math.cos(tilt), Math.sin(tilt)];
    const at = (t) => [0, base + 2 + dir[0] * t, cz + dir[1] * t];
    P.cyl(3, 3.4, 20, ...at(12), c.graphite, { rx: tilt, seg: 8, hull: false });
    P.cyl(4, 4, 2.4, ...at(22), c.steel, { rx: tilt, seg: 10, hull: false });
    lightCyl(P, 3.4, 3.4, .5, ...at(23.4), c.cyan, { rx: tilt, seg: 12 });
    P.cyl(4.5, 5, 4, 0, base + 1.5, cz, c.steel, { seg: 10, hull: false });
    lightRing(P, 0, 31, cz, 17.8, .6, 28, c.cyan, { rx: .1 });
    lightRing(P, 0, 36.5, cz, 13.5, .45, 22, c.neon, { rx: -.12 });
  },

  radioHut(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    // the booth: a concrete box under a chamfered steel cap, a lit window band, a neon-framed door
    P.box(28, 15, 17, -2, 7.5, -25, c.concrete, wall);
    P.profile([[-14.6, 0], [14.6, 0], [12.6, 3], [-12.6, 3]], 18.2, -2, 15, -25, c.steel);
    if (snow) P.box(25, .6, 17.6, -2, 18.3, -25, SNOW, flat);
    P.box(15, 6.6, .8, -8.5, 9.5, -16.3, c.graphite, flat);
    P.pane(13.6, 5.2, -8.5, 9.5, -15.78, 0, c.pane, 1);
    for (const x of [-11.8, -5.2]) P.box(.5, 5.2, .5, x, 9.5, -15.6, c.alloy, flat);
    P.box(6.4, 12, .8, 7, 6, -16.3, c.steel, flat);
    lightBox(P, 7, .45, .45, 7, 12.4, -15.8, c.neon);
    lightBox(P, .9, .9, .5, 11, 8, -16.2, GO);
    // the rooftop sign: a neon blade on a post and a lit signal mark above it
    P.box(1.2, 3, 1.2, -10, 19, -20.6, c.graphite, flat);
    blade(P, c, -10, 28, -19.6, 6, 16, c.neon, 0, true);
    lightBox(P, 1.3, 1.3, .6, -10, 38.6, -19.6, c.cyan);
    for (const rr of [2.6, 4.6]) {
      let prev = null;
      for (let i = 0; i <= 4; i++) {
        const a = Math.PI * (.22 + .56 * i / 4), p = [-10 + rr * Math.cos(a), 38.6 + rr * Math.sin(a), -19.6];
        if (prev) lightBeam(P, prev, p, .5, c.cyan);
        prev = p;
      }
    }
    P.box(6, 3, 4, 3, 19.5, -29, c.alloy, flat);
    P.dish(3.6, 6, 21, -24, -.6, .5, 0xd8dbe2);
    // the relay mast: a three-legged lattice, lit rings, sector antennas, a dish, a blinking light
    const mx = 26, mz = -26, H = 104, B = 5.4, T = 1.2;
    const leg = (k, h) => {
      const a = k * TAU / 3 + .4, rr = B - (B - T) * h / H;
      return [mx + Math.cos(a) * rr, h, mz + Math.sin(a) * rr];
    };
    for (let k = 0; k < 3; k++) P.beam(leg(k, 0), leg(k, H), 1.3, k ? c.steel : c.graphite);
    for (let y = 12; y < H - 8; y += 16) {
      for (let k = 0; k < 3; k++) {
        P.beam(leg(k, y), leg(k + 1, y), .7, c.alloy, false);
        P.beam(leg(k, y), leg(k + 1, y + 16), .55, c.graphite, false);
      }
    }
    for (const y of [36, 68]) for (let k = 0; k < 3; k++) lightBeam(P, leg(k, y), leg(k + 1, y), .5, y > 50 ? c.neon : c.cyan);
    for (let k = 0; k < 3; k++) {
      const a = k * TAU / 3 + .4 + Math.PI / 3;
      P.box(2.4, 9, 1, mx + Math.cos(a) * 2.6, H - 11, mz + Math.sin(a) * 2.6, 0xc9ced8, { ry: Math.PI / 2 - a, hull: false });
    }
    P.dish(7, mx - 3, 72, mz + 3, -.55, .55, 0xd8dbe2);
    P.glow(2.4, 2.4, 2.4, mx, H + 1.5, mz, RED, BLINK);
    wire(P, [mx - 1, 62, mz], [-2, 18, -25], 4, .4, c.graphite);
    wire(P, [mx - 1, 46, mz + 1], [8, 18, -20], 3, .35, c.graphite);
  },

  guild(P, { pal, snow }) {
    const c = cyberKit(pal, snow);
    // the contract hall: a dark block on a concrete course, a steel roof, a lighter upper block
    P.box(46.6, 2.2, 26.6, 0, 1.1, -33, c.concrete, flat);
    P.box(46, 22, 26, 0, 11, -33, c.shadow, wall);
    P.box(47.4, 2, 27.4, 0, 23, -33, c.steel, roofMat);
    P.box(30, 8, 15, 0, 28, -37, c.concrete, wall);
    if (snow) {
      P.box(46.4, .6, 26.4, 0, 24.3, -33, SNOW, flat);
      P.box(29.4, .6, 14.4, 0, 32.3, -37, SNOW, flat);
    }
    // the job board: a dark frame of glowing contract cards over the door
    P.box(34, 9.8, 1.2, 0, 17.2, -19.6, c.graphite);
    const cards = [c.neon, c.cyan, c.warm, c.mint, c.white];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) {
      const x = -13 + i * 6.5, y = 19.4 - r * 4.5, col = cards[(i + r * 2) % cards.length];
      lightPlane(P, 5.4, 3.5, x, y, -18.88, col);
      plate(P, 3.6, .4, x - .6, y + .8, -18.78, c.graphite);
      plate(P, 2.4, .4, x - 1.2, y - .3, -18.78, c.graphite);
    }
    lightBox(P, 34.4, .5, .5, 0, 22.2, -18.9, c.neon);
    // the door under a lit canopy, neon banners either side
    P.box(14, 9.4, .8, 0, 6.9, -19.8, c.steel, flat);
    P.pane(12.4, 8, 0, 6.4, -19.28, 0, c.pane, 1);
    P.box(.5, 8, .4, 0, 6.4, -19.1, c.steel, flat);
    P.box(18, 1, 5, 0, 11.6, -17.6, c.steel);
    lightBox(P, 18, .4, .4, 0, 11, -15.2, c.cyan);
    for (const s of [-1, 1]) blade(P, c, s * 19.6, 16.5, -19.3, 4.4, 9, s < 0 ? c.neon : c.cyan);
    // a lit ring emblem on the upper block, condensers on the roof
    lightRing(P, 0, 28, -29.4, 2.6, .55, 16, c.neon, { rx: Math.PI / 2 });
    lightBox(P, 1.2, 1.2, .4, 0, 28, -29.3, c.cyan);
    for (const s of [-1, 1]) {
      P.box(6, 3.4, 5, s * 19, 25.7, -40, c.alloy);
      P.cyl(2, 2, .3, s * 19, 27.5, -40, c.graphite, { seg: 10, hull: false });
    }
    P.cyl(.4, .6, 12, 11, 38, -40, c.steel, { seg: 5, hull: false });
    P.glow(1.2, 1.2, 1.2, 11, 44.4, -40, RED, BLINK);
    // the job kiosk: a pedestal projecting three floating contract cards
    P.box(5, 6, 3.4, 18.5, 3, -15.8, c.graphite);
    lightBox(P, 4, .4, 2.6, 18.5, 6.2, -15.8, c.cyan);
    for (const [dx, dy, rz, col] of [[-1.6, 9.2, .12, c.neon], [1.2, 10.4, -.1, c.warm], [.2, 7.9, .05, c.cyan]]) lightPlane(P, 3, 2.2, 18.5 + dx, dy, -15.4, col, { rz });
  },
};

// ---------------------------------------------------------------- 工业前哨 outpost

/** The prefab modules' materials (outpost.js): light panels, dark frames, hazard stripes in the accent. */
function outpostKit(pal = {}, snow = false) {
  const panel = hexOf(pal.wall, 0xe9ecef), roof = hexOf(pal.roof, 0x4a5058);
  return {
    panel, frame: hexOf(pal.trim, 0x2e3238), roof, accent: hexOf(pal.accent, 0xf2c230),
    seam: mix(panel, 0x2a2f36, .5), rib: mix(panel, 0x5a6070, .25), door: mix(panel, 0x9aa3ad, .35),
    steel: 0x30353c, steel2: 0x4a525c, dark: 0x262a2f, concrete: 0xb9bcbf, solar: 0x24365a, grid: 0x8fa8d0,
    glass: 0x8fc4d6, copper: 0xc7773f, pipe: 0x9aa3ad,
    top: snow ? SNOW : mix(roof, 0x8a929c, .3), snow,
  };
}
/** A prefab module w × h × d standing at (x, y0, z): panels, frame rails and corner posts. */
function pod(P, c, w, h, d, x, y0, z) {
  P.box(w, h, d, x, y0 + h / 2, z, c.panel, wall);
  P.box(w + .8, 1, d + .8, x, y0 + .5, z, c.frame, flat);
  P.box(w + .8, .9, d + .8, x, y0 + h - .45, z, c.frame, flat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(1.3, h, 1.3, x + sx * (w / 2 - .25), y0 + h / 2, z + sz * (d / 2 - .25), c.frame, flat);
}
/** Yellow-and-black hazard stripes on a band facing +Z. */
function hazard(P, c, w, h, x, y, z) {
  P.box(w, h, .5, x, y, z, c.dark, flat);
  const n = Math.max(2, Math.round(w / (h * 1.6))), step = w / n;
  for (let i = 0; i < n; i++) P.box(step * .42, h * .9, .3, x - w / 2 + (i + .5) * step, y, z + .35, c.accent, { rz: -.4, hull: false });
}
/** A ribbon window facing +Z: a dark frame, the pane (lit at night), mullions. */
function ribbon(P, c, w, h, x, y, z, n = 3) {
  P.box(w + 1.2, h + 1.2, .6, x, y, z, c.frame, flat);
  P.pane(w, h, x, y, z + .42, 0, c.glass, 1);
  for (let i = 1; i < n; i++) P.box(.45, h, .45, x - w / 2 + i * w / n, y, z + .58, c.frame, flat);
}
/** A door in a hazard-striped frame with an awning and its lit strip, a green status light. */
function hatch(P, c, x, z, w = 6.4, h = 11) {
  P.box(w + 1, h + .8, .6, x, (h + .8) / 2 + 1, z - .1, c.dark, flat);
  P.box(w, h, .6, x, h / 2 + 1, z + .2, c.door, flat);
  P.pane(w * .5, 2.2, x - w * .1, h * .72 + 1, z + .62, 0, c.glass, 1);
  hazard(P, c, w + 1, 1.2, x, h + 2.2, z);
  P.box(w + 2.4, .5, 3.6, x, h + 3.4, z + 1.8, c.steel2, { rx: .12, hull: false });
  P.glow(w + 1.6, .4, .4, x, h + 3, z + 3.5, mix(c.accent, 0xffffff, .3), LIT);
  P.glow(1.1, 1.1, .5, x + w / 2 + 1.6, h * .6, z + .2, GO, LIT);
}
/** A solar array tilted toward the front on two back legs. */
function solarPanel(P, c, w, d, x, y, z, tilt = .4) {
  P.box(w, .5, d, x, y, z, c.solar, { rx: tilt, hull: false });
  for (let i = 1; i < 4; i++) P.box(.25, .55, d, x - w / 2 + i * w / 4, y + .05, z, c.grid, { rx: tilt, hull: false });
  const lift = d / 2 * Math.sin(tilt);
  for (const s of [-1, 1]) P.box(.6, lift * 2, .6, x + s * w * .4, y - .1, z - d / 2 * Math.cos(tilt) + .6, c.steel, flat);
}
const status = (P, x, y, z, col) => P.glow(1.1, 1.1, .5, x, y, z, col, LIT);

const OUTPOST = {
  yard(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    // the workshop container along the back, ribbed, a hazard band, a tool board
    P.box(43, 1, 10, 0, .5, -33, c.steel, flat);
    P.box(42, 11, 9, 0, 6.5, -33, c.panel, wall);
    for (const y of [1.45, 11.55]) P.box(42.6, .9, 9.6, 0, y, -33, c.frame, flat);
    for (let i = 0; i < 9; i++) P.box(.6, 9.2, .5, -19 + i * 4.75, 6.5, -28.35, c.rib, flat);
    hazard(P, c, 14, 1.3, 13, 10.2, -28.2);
    P.box(12, 6.4, .4, -9, 6.8, -28.1, 0xb9a57a, flat);
    for (const [x, h, col] of [[-13, 3.4, c.steel2], [-11, 2.6, c.accent], [-8.6, 3.8, c.steel2], [-6, 2.2, c.copper]]) P.box(.7, h, .4, x, 7.6, -27.75, col, flat);
    // a steel canopy over the yard on four posts, a corrugated roof with a lit fascia
    for (const x of [-20.5, 20.5]) for (const z of [-16, -28]) P.box(1.6, 24, 1.6, x, 12, z, c.frame, flat);
    for (const z of [-16, -28]) P.box(42.6, 1.8, 1.8, 0, 24.1, z, c.steel2);
    P.box(46, 1, 26, 0, 25.6, -26, c.roof, { rx: .05, ...roofMat });
    if (snow) P.box(45, .5, 25, 0, 26.3, -26, SNOW, { rx: .05, hull: false });
    else for (let i = 0; i < 9; i++) P.box(.5, .5, 26, -20 + i * 5, 26.2, -26, c.top, { rx: .05, hull: false });
    P.box(46, 1, .4, 0, 24.9, -13.1, c.accent, flat);
    P.glow(42, .4, .4, 0, 24.2, -13.3, mix(c.accent, 0xffffff, .3), LIT);
    // the hoist on its rail with a part on the chain, the bench and a welding spark under it
    P.box(40, 1.2, 1.2, 0, 23, -22, c.steel2, flat);
    P.box(3, 2, 2.4, -6, 21.6, -22, c.accent, flat);
    P.cyl(.25, .25, 6, -6, 17.6, -22, c.steel, { seg: 4, hull: false });
    P.box(5, 3.2, 3.6, -6, 13, -22, c.steel2, flat);
    P.box(2, 1, 3.8, -6, 15, -22, c.accent, flat);
    P.box(18, 1.4, 6, 6, 10, -23.5, c.steel2);
    for (const x of [-2, 14]) P.box(1.2, 9.4, 5, x, 4.7, -23.5, c.frame, flat);
    P.box(2.4, 2, 2.4, 13, 11.7, -21.6, c.steel, flat);
    P.box(6, 1.2, 3, 4, 11.3, -24, c.pipe, flat);
    P.glow(1.4, 1.4, 1.4, 1.6, 11.6, -22.6, 0xffb04a, LIT);
    // pallets of crates where the generic yard stacks its lumber
    for (const z of [-15, -4]) {
      P.box(14, 1.2, 9.6, 31.5, .6, z, 0xb08a5a, flat);
      for (const [dx, h, col] of [[-3.6, 6, 0xc98f4a], [3.6, 4.6, c.panel]]) {
        P.box(6, h, 8, 31.5 + dx, 1.2 + h / 2, z, col);
        P.box(2.2, 1.4, .3, 31.5 + dx, 1.2 + h * .6, z + 4.1, c.accent, flat);
      }
    }
    P.box(6, 4, 7, 27.9, 9.2, -15, 0xc98f4a);
    // the jib crane: a yellow mast with a cab, a truss boom, a module on the hook, a beacon
    const mx = -29.4, mz = -22, top = 60;
    P.box(5.4, 2.4, 5.4, mx, 1.2, mz, c.concrete);
    P.box(3.2, top, 3.2, mx, top / 2 + 1, mz, c.accent);
    for (const y of [5, 8]) P.box(3.4, 1.2, 3.4, mx, y, mz, c.dark, flat);
    P.box(5.6, 5, 5, mx + 2.2, top - 6, mz + 1.2, c.panel);
    P.pane(3.8, 2.2, mx + 2.8, top - 5.6, mz + 3.82, 0, c.glass, 1);
    const heel = [-38, top, -25], tip = [10, top, -9.5];
    const at = (t, dy) => [heel[0] + (tip[0] - heel[0]) * t, top + dy, heel[2] + (tip[2] - heel[2]) * t];
    P.beam(at(0, 0), at(1, 0), 2, c.accent);
    P.beam(at(0, 3.4), at(.86, 3.4), 1.2, c.accent, false);
    for (let i = 0; i < 6; i++) P.beam(at(i * .86 / 6, 0), at((i + 1) * .86 / 6, 3.4), .7, c.steel, false);
    P.box(7, 6, 6, -38.5, top + .6, -25, c.concrete);
    P.box(4.2, 2, 3.4, 7, top - 1.6, -10.5, c.steel2, flat);
    P.cyl(.3, .3, 24.1, 7, 46.35, -10.5, c.steel, { seg: 4, hull: false });
    P.box(10, 4.6, 5.6, 7, 32, -10.5, c.panel);
    P.box(10.6, .8, 6.2, 7, 34.5, -10.5, c.frame, flat);
    hazard(P, c, 6, 1.1, 7, 31.8, -7.6);
    P.glow(1.4, 1.4, 1.4, mx, top + 1.8, mz, RED, BLINK);
  },

  engine(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    // the generator house: a prefab module on a steel skid
    P.box(45, 1.4, 29, 0, .7, -30, c.steel, flat);
    pod(P, c, 42, 20, 26, 0, 1.4, -30);
    P.box(42.6, .8, 26.6, 0, 21.8, -30, c.top, flat);
    // the radiator grille, the roll-up door, a hazard band, an accent band with the unit number
    P.box(18, 12, .8, -9, 9.6, -16.7, c.steel2, flat);
    for (let i = 0; i < 8; i++) P.box(16.8, .6, 1.1, -9, 4.6 + i * 1.45, -16.2, c.steel, { rx: .5, hull: false });
    P.box(10.4, 13.4, .5, 10, 8.1, -16.8, c.frame, flat);
    P.box(9.6, 12.6, .6, 10, 7.7, -16.5, c.door, flat);
    for (let i = 0; i < 4; i++) P.box(9.6, .3, .3, 10, 2.8 + i * 2.4, -16.1, c.seam, flat);
    P.box(7.2, 2.4, .4, 10, 11.5, -16.1, c.frame, flat);
    P.pane(6.4, 1.6, 10, 11.5, -15.78, 0, c.glass, 1);
    hazard(P, c, 10.4, 1.3, 10, 15.6, -16.7);
    P.box(14, 2, .4, -13, 18.6, -16.85, c.accent, flat);
    P.box(2.4, 1.5, .3, -8.4, 18.6, -16.6, c.frame, flat);
    status(P, 16.6, 12, -16.6, GO);
    status(P, 16.6, 10, -16.6, c.accent);
    // on the roof: a fuel tank on saddles, the radiator fan
    P.cyl(4.2, 4.2, 22, -7, 27, -31, c.panel, { rz: Math.PI / 2, seg: 12 });
    for (const x of [-15, 1]) P.box(2, 3, 7, x, 23.4, -31, c.steel2, flat);
    for (const x of [-12, -2]) P.cyl(4.35, 4.35, 1.2, x, 27, -31, c.accent, { rz: Math.PI / 2, seg: 12, hull: false });
    if (snow) P.box(18, .6, 3.6, -7, 31.2, -31, SNOW, flat);
    P.box(10, 3, 10, 13, 23.7, -27, c.steel2);
    P.cyl(4, 4, .4, 13, 25.4, -27, c.dark, { seg: 12, hull: false });
    for (const r of [0, Math.PI / 2]) P.box(8, .4, .9, 13, 25.7, -27, c.steel, { ry: r + .3, hull: false });
    // two exhaust stacks with yellow bands and rain caps, smoking
    for (const [x, z, h] of [[-17, -40, 66], [17, -40.5, 56]]) {
      P.cyl(2.4, 2.8, h, x, h / 2, z, c.steel2, { seg: 10 });
      for (const f of [.45, .7]) P.cyl(2.85 - .4 * f, 2.85 - .4 * f, 1.4, x, h * f, z, c.accent, { seg: 10, hull: false });
      P.cyl(3.4, 2.4, 1.6, x, h + .8, z, c.steel, { seg: 10, hull: false });
      P.smoke(x, h + 1.6, z);
    }
    // pipes up one side, an electrical cabinet with its lights on the other
    for (const [z, col] of [[-24, c.copper], [-27, c.pipe]]) P.cyl(.9, .9, 18, 22.3, 10.4, z, col, { seg: 6, hull: false });
    P.cyl(.9, .9, 9, 22.3, 18.6, -28.5, c.pipe, { rx: Math.PI / 2, seg: 6, hull: false });
    P.box(2.6, 12, 9, -22.4, 7.4, -27, c.panel);
    status(P, -23.8, 11, -24.5, GO);
    status(P, -23.8, 11, -26.5, c.accent);
    // a fuel line from the house over the worker's right to the compressor (overhead)
    P.near(() => {
      P.cyl(1.5, 1.5, 30, 15, 30, -17.6, c.pipe, { seg: 8 });
      P.cyl(1.5, 1.5, 39.2, 15, 45, 2, c.pipe, { seg: 8, rx: Math.PI / 2 });
      P.cyl(1.5, 1.5, 28, 15, 31, 21.6, c.pipe, { seg: 8 });
      P.cyl(1.5, 1.5, 9, 10.5, 15, 21.6, c.pipe, { seg: 8, rz: Math.PI / 2 });
      for (const [y, z] of [[45, -17.6], [45, 21.6], [15, 21.6]]) P.box(4, 4, 4, 15, y, z, c.accent, flat);
    });
  },

  library(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    // the records depot: two stacked modules on a skid
    P.box(40, 1.2, 24, 0, .6, -33, c.steel, flat);
    pod(P, c, 38, 13, 22, 0, 1.2, -33);
    P.box(38.6, .5, 22.6, 0, 14.45, -33, c.top, flat);
    pod(P, c, 30, 11, 18, -3, 14.2, -35);
    P.box(30.6, .6, 18.6, -3, 25.5, -35, c.top, flat);
    // an open stack bay under a rolled-up shutter: shelves of binders, a reading light
    const bx = -5, bw = 24;
    P.box(bw, 9, .6, bx, 6.8, -21.6, c.dark, flat);
    for (const y of [2.6, 6.8]) P.box(bw, .5, 1.6, bx, y, -21.2, c.steel2, flat);
    const spines = [c.accent, 0x4a7fa8, 0x6c7a5a, 0xd9822b, 0x8a5a9a, c.door];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 10; i++) {
      const h = 3.2 + ((i + r) % 3) * .3, w = 1.6 + ((i * 3 + r) % 2) * .4;
      plate(P, w, h, bx - 10.6 + i * 2.35, 2.85 + r * 4.2 + h / 2, -21.18, spines[(i + r * 2) % spines.length]);
    }
    P.box(bw + 1, 2.6, .6, bx, 12.4, -21.3, c.door, flat);
    P.box(bw + 1.4, .8, 1.2, bx, 11, -21.2, c.frame, flat);
    for (const s of [-1, 1]) P.box(1, 11, 1.2, bx + s * (bw / 2 + .5), 6.8, -21.3, c.frame, flat);
    P.glow(bw - 2, .5, .5, bx, 10.3, -21.1, 0xffe2b0, LIT);
    hatch(P, c, 13, -21.8, 6, 10.4);
    // the upper module's ribbon window, its band, a solar array and an antenna
    ribbon(P, c, 18.4, 3.8, -3, 20, -25.9, 3);
    P.box(8, 1.6, .4, -15, 23.4, -25.75, c.accent, flat);
    solarPanel(P, c, 14, 8, -8, 27.6, -37);
    P.cyl(.4, .6, 12, 8, 31.5, -40, c.steel2, { seg: 5, hull: false });
    P.glow(1.3, 1.3, 1.3, 8, 38.1, -40, RED, BLINK);
    // the stack of giant ring binders, an open manual on top
    const covers = [c.accent, 0x4a7fa8, 0x6c7a5a, 0xd9822b, 0x8a5a9a];
    const y = bookStack(P, 30, -22, covers, 0xf4f1e6, {
      n: 5, w0: 19, d0: 13.8, h0: 5,
      deco: (i, b) => {
        for (const lx of [-b.w * .26, b.w * .26]) b.part(1.3, b.h * .56, .5, lx, b.h / 2, b.d / 2 + .2, 0xc4c9cf);
        b.part(b.w * .22, b.h * .4, .25, 0, b.h / 2, b.d / 2 + .2, 0xf4f5f2);
      },
    });
    openBook(P, 30, y, -22, c.steel2, snow ? SNOW : 0xf4f1e6, 0x8a929c);
    // pallets where the readers sit
    P.near(() => {
      for (const x of [-11, 11]) {
        P.box(11, .5, 9, x, .25, -.5, 0x9a7a52, flat);
        for (const dz of [-3.4, 0, 3.4]) P.box(11, .7, 1.8, x, .85, -.5 + dz, 0xc9a46a, flat);
      }
    });
  },

  observatory(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    const cz = -30;
    // the sensor module on its skid: a ribbon window, side ports, the door, a ladder up to the deck
    P.box(33, 1.2, 31, 0, .6, cz, c.steel, flat);
    pod(P, c, 30, 14, 28, 0, 1.2, cz);
    ribbon(P, c, 11.6, 3.4, -6, 10.4, -15.9, 3);
    hatch(P, c, 8, -15.8, 6, 10);
    for (const s of [-1, 1]) {
      P.box(.6, 4.6, 11, s * 15.2, 10.4, cz - 4, c.frame, flat);
      P.pane(10, 3.4, s * 15.62, 10.4, cz - 4, s * Math.PI / 2, c.glass, 1);
    }
    for (const dz of [-1.6, 1.6]) P.box(.5, 15, .5, 15.9, 8.7, cz + 8 + dz, c.steel2, flat);
    for (let i = 0; i < 6; i++) P.box(.4, .4, 3.2, 15.9, 2.6 + i * 2.4, cz + 8, c.steel2, flat);
    status(P, -14.2, 13.6, -15.7, c.accent);
    // the deck on the roof: a grating and a yellow rail
    P.box(31, .8, 29, 0, 15.6, cz, snow ? SNOW : c.steel2, flat);
    for (const s of [-1, 1]) {
      P.box(31, .5, .5, 0, 19.6, cz + s * 14.2, c.accent, flat);
      P.box(.5, .5, 29, s * 15.2, 19.6, cz, c.accent, flat);
      for (const t of [-1, 0, 1]) {
        P.box(.5, 3.6, .5, t * 15.2, 17.8, cz + s * 14.2, c.steel, flat);
        if (t) P.box(.5, 3.6, .5, s * 15.2, 17.8, cz + t * 7, c.steel, flat);
      }
    }
    // the radome on its cradle, a mast with the beacon
    P.cyl(8.6, 9.4, 3, 2, 17.5, cz - 2, c.steel2, { seg: 12 });
    radome(P, 12, 2, 29.4, cz - 2, mix(c.panel, 0xffffff, .35));
    P.cyl(.3, .4, 4, 2, 43, cz - 2, c.steel2, { seg: 5, hull: false });
    P.glow(1.2, 1.2, 1.2, 2, 45.4, cz - 2, RED, BLINK);
    P.cyl(.4, .55, 30, -12.5, 31, cz - 11.5, c.steel2, { seg: 5, hull: false });
    for (const y of [38, 43]) P.box(4, .4, .4, -12.5, y, cz - 11.5, c.steel2, flat);
    P.glow(1.2, 1.2, 1.2, -12.5, 46.6, cz - 11.5, RED, BLINK);
    // the searchlight at the front of the deck
    const sx = -9.5, sz = -20.5, tilt = .9;
    P.box(3, 2, 3, sx, 17, sz, c.steel2, flat);
    for (const s of [-1, 1]) P.box(.6, 4, 1.4, sx + s * 2.5, 19.4, sz, c.steel, flat);
    P.cyl(2.2, 2.5, 4.4, sx, 21, sz, c.steel, { rx: tilt, seg: 10, hull: false });
    lightCyl(P, 2.1, 2.1, .4, sx, 21 + Math.cos(tilt) * 2.3, sz + Math.sin(tilt) * 2.3, 0xfff2c4, { rx: tilt, seg: 10 });
    hazard(P, c, 30, 1, 0, .6, -14.45);
  },

  radioHut(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    // the comms container on its skid: frame rails, ribs, a window, the door, an air conditioner
    P.box(29, 1.2, 17.4, -2, .6, -25, c.steel, flat);
    P.box(28, 12.6, 16, -2, 7.5, -25, c.panel, wall);
    for (const y of [1.65, 13.35]) P.box(28.6, .9, 16.6, -2, y, -25, c.frame, flat);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(1.6, 12.6, 1.6, -2 + sx * 13.6, 7.5, -25 + sz * 7.6, c.frame, flat);
    for (const x of [-1.6, .2, 2]) P.box(.5, 11, .5, x, 7.5, -16.85, c.rib, flat);
    ribbon(P, c, 10, 4.2, -9, 8.6, -16.8, 2);
    hatch(P, c, 6.2, -16.8, 5.6, 10);
    P.box(1.8, 4.4, 5.4, -16.9, 6, -23, c.panel);
    P.cyl(1.7, 1.7, .3, -17.85, 6, -23, c.dark, { rz: Math.PI / 2, seg: 10, hull: false });
    P.box(28.4, .5, 16.4, -2, 14.05, -25, c.top, flat);
    solarPanel(P, c, 11, 7, -8, 16.4, -27);
    P.dish(3.2, 5, 16.6, -26.5, -.6, .4, 0xe9ecef);
    P.box(9.4, .8, 1.8, 17, 12, -26, c.steel2, flat);
    // the lattice mast: four legs in red and white, a platform, a dish, two yagis, the beacon
    const mx = 26, mz = -26, H = 106, B = 4.4, T = 1;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const leg = (sx, sz, t) => [mx + sx * (B + (T - B) * t), 1.2 + H * t, mz + sz * (B + (T - B) * t)];
    P.box(11, 1.2, 11, mx, .6, mz, c.concrete, flat);
    for (const [sx, sz] of corners) P.beam(leg(sx, sz, 0), leg(sx, sz, 1), 1, 0xd8dadd);
    const levels = 6;
    for (let i = 0; i < levels; i++) {
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4], t0 = i / levels, t1 = (i + 1) / levels;
        P.beam(leg(ax, az, t1), leg(bx, bz, t1), .55, i % 2 ? 0xd8dadd : 0xd23c2c, false);
        P.beam(leg(ax, az, t0), leg(bx, bz, t1), .42, 0xb9bcc2, false);
      }
    }
    const pt = .66, pw = (B + (T - B) * pt) * 2 + 4;
    P.box(pw, .5, pw, mx, 1.2 + H * pt, mz, c.steel2, flat);
    for (const s of [-1, 1]) {
      P.box(pw, .4, .4, mx, 4.4 + H * pt, mz + s * pw / 2, c.accent, flat);
      P.box(.4, .4, pw, mx + s * pw / 2, 4.4 + H * pt, mz, c.accent, flat);
    }
    P.dish(5, mx - 2.5, H * .55, mz + 2.5, -.4, .5, 0xf2f3f5);
    for (const [y, ry] of [[H * .9, 0], [H * .96, Math.PI / 2]]) {
      P.box(.4, .4, 9, mx, y, mz, c.steel2, { ry, hull: false });
      for (let i = 0; i < 4; i++) {
        const o = -3.4 + i * 2.2;
        P.box(5 - i * .6, .3, .3, mx + Math.sin(ry) * o, y, mz + Math.cos(ry) * o, c.steel2, { ry, hull: false });
      }
    }
    P.cyl(.3, .4, 6, mx, H + 4.2, mz, c.steel2, { seg: 5, hull: false });
    P.glow(1.8, 1.8, 1.8, mx, H + 7.6, mz, RED, BLINK);
    wire(P, [mx - 2, 70, mz], [-2, 15, -25], 3, .35, c.steel);
  },

  guild(P, { pal, snow }) {
    const c = outpostKit(pal, snow);
    // the crew hall: two modules on a skid, a walkway with a yellow rail, a stair up the side
    P.box(42, 1.2, 26, -2, .6, -33, c.steel, flat);
    pod(P, c, 40, 13.5, 24, -2, 1.2, -33);
    P.box(40.6, .5, 24.6, -2, 14.95, -33, c.top, flat);
    pod(P, c, 34, 11.5, 19, -4, 14.7, -35.5);
    P.box(34.6, .6, 19.6, -4, 26.5, -35.5, c.top, flat);
    P.box(36, .6, 5, -4, 15.3, -23.5, c.steel2, flat);
    P.box(38, .6, .6, -3, 20.8, -21.2, c.accent, flat);
    for (let k = 0; k <= 8; k++) P.box(.5, 5.6, .5, -22 + k * 4.75, 18, -21.2, c.steel, flat);
    P.glow(36, .45, .45, -3, 14.2, -20.8, c.accent, LIT);
    for (let i = 0; i < 8; i++) P.box(5, .6, 2, 21, 1.6 + i * 1.75, -22 - i * 1.95, c.steel2, flat);
    P.beam([23.6, .6, -21], [23.6, 15.2, -37.6], .8, c.steel, false);
    P.beam([23.8, 6, -21], [23.8, 20.4, -37.6], .5, c.accent, false);
    P.box(5.4, .6, 5, 21, 14.9, -40, c.steel2, flat);
    // the double door, the mission board with its cards and the crew band over it
    hatch(P, c, -2, -20.8, 8.4, 11);
    P.box(.4, 11, .3, -2, 6.5, -20.2, c.dark, flat);
    P.box(11, 8, .6, -15, 7.4, -20.6, c.frame, flat);
    P.box(10, 7, .4, -15, 7.4, -20.3, 0xf2f4f6, flat);
    P.box(11, 1.4, .4, -15, 12.2, -20.4, c.accent, flat);
    for (const [x, y, col] of [[-18, 9, 0xffe07a], [-15.2, 9.4, 0x9fe0b6], [-12.2, 8.8, 0xfff4d6], [-17.6, 5.6, 0xffb3a1], [-14.6, 5.4, 0xfff4d6], [-11.8, 5.8, 0x9fc8f0]]) {
      plate(P, 2.2, 1.8, x, y, -19.98, col);
      P.box(.5, .5, .3, x, y + .7, -19.9, 0xd23c2c, flat);
    }
    ribbon(P, c, 8, 4, 11, 8.4, -20.8, 2);
    // the upper module's windows and band, the roll-call light, horns and a solar array
    ribbon(P, c, 22, 4, -4, 20.6, -25.9, 4);
    P.box(9, 1.6, .4, -15.5, 24.4, -25.75, c.accent, flat);
    P.cyl(1.2, 1.2, 1.4, 6, 27.5, -30, c.steel2, { seg: 8, hull: false });
    P.glow(1.8, 1.6, 1.8, 6, 29, -30, c.accent, BLINK);
    P.cyl(.4, .5, 12, -18, 32.8, -27.6, c.steel2, { seg: 5, hull: false });
    for (const [ry, dx, dz] of [[0, 0, 1.6], [-Math.PI / 2, -1.6, 0]]) P.cyl(.45, 1.9, 3.6, -18 + dx, 36.4, -27.6 + dz, c.panel, { rx: Math.PI / 2, ry, seg: 8, hull: false });
    solarPanel(P, c, 12, 7, -8, 28.8, -40);
    // the crew flag at the front corner
    P.cyl(.4, .5, 44, -24.2, 22, -21, c.steel2, { seg: 5, hull: false });
    for (const tri of [[[-24.2, 44, -21], [-24.2, 38, -21], [-16, 41, -21]], [[-24.2, 44, -21], [-16, 41, -21], [-24.2, 38, -21]]]) P.tri(tri, c.accent);
    P.glow(1, 1, 1, -24.2, 44.6, -21, RED, BLINK);
  },
};

// ---------------------------------------------------------------- 研究所 research

/** The laboratories' materials (research.js): white galleries, a blue-grey steel, porcelain instruments. */
function researchKit(pal = {}, snow = false) {
  const wallC = hexOf(pal.wall, 0xf7f9fb), roof = hexOf(pal.roof, 0xdde3ea), trim = hexOf(pal.trim, 0x3a6fb0);
  return {
    white: mix(wallC, 0xbdcdd5, .32), edge: mix(roof, 0xa2b6c3, .41), steel: mix(trim, 0x4d6877, .43), trim, accent: hexOf(pal.accent, 0x36c2e0),
    glass: 0x89bac8, porcelain: 0xe2eaec, gasket: 0x455e6a, brushed: 0x98a8ac, inner: 0x536b77, solar: 0x365983, paper: 0xf4f1e6,
    top: snow ? SNOW : mix(roof, 0xa2b6c3, .41), snow,
  };
}
/** A slab with rounded plan corners (the research galleries), its middle at (x, y, z). */
function slab(P, w, h, d, r, x, y, z, col) {
  const outline = [], corners = [[w / 2 - r, -d / 2 + r, -Math.PI / 2], [w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI]];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= 3; i++) {
    const a = a0 + i * Math.PI / 6;
    outline.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  solidProfile({ part: P.put }, outline, h, { x, y, z, rx: -Math.PI / 2 }, col, MAT.plain);
}
/** A glazed band facing +Z: panes (some unlit) between white mullions. */
function glazing(P, c, w, h, x, y, z, n, k = 0) {
  for (let i = 0; i < n; i++) P.pane(w / n - .5, h, x - w / 2 + (i + .5) * w / n, y, z + .2, 0, c.glass, (i + k) % 4 === 3 ? 0 : 1);
  for (let i = 0; i <= n; i++) P.box(.5, h + .4, .5, x - w / 2 + i * w / n, y, z + .4, c.white, flat);
}
/** A collector array tilted toward the front. */
function collector(P, c, w, d, x, y, z) {
  P.box(w, .6, d, x, y, z, c.steel, { rx: .4, hull: false });
  for (let i = 0; i < 4; i++) P.box(w * .23, .3, d * .9, x + (i - 1.5) * w / 4, y + .4, z, i % 2 ? 0x27456e : c.solar, { rx: .4, hull: false });
  for (const s of [-1, 1]) P.box(.6, d * .4 + .6, .6, x + s * w * .38, y - .2, z - d * .4, c.brushed, flat);
}

const RESEARCH = {
  yard(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    // the prototyping lab: white galleries round a dark glazed core, an open bay on the right
    slab(P, 44, 3.5, 22, 3, 0, 1.75, -27, c.white);
    slab(P, 21, 17, 20, 2.6, -10.5, 12, -27, c.inner);
    slab(P, 21, 17, 10, 2.6, 10.5, 12, -32, c.inner);
    P.box(1.6, 17, 10, 20.2, 12, -22, c.white);
    slab(P, 45, 4.5, 22.4, 3.2, 0, 22.75, -27, c.white);
    slab(P, 43.6, .7, 21.6, 3, 0, 25.35, -27, c.top);
    glazing(P, c, 18, 12, -10.5, 11, -17, 4);
    P.glow(30, .6, .3, -4, 21.2, -15.6, c.accent, LIT);
    // inside the bay: a printer with a lit build chamber, a bench, the raised glass door, a light strip
    P.box(9, 11, 7, 9, 9, -24, c.porcelain);
    P.pane(5.6, 4.6, 9, 8.6, -20.38, 0, 0xffb36b, LIT);
    P.box(9.4, .8, .8, 9, 13.2, -21, c.steel, flat);
    P.box(1.4, 2, 1.4, 7.4, 12, -21, c.gasket, flat);
    P.box(5, 1, 8, 17, 8.5, -24, c.brushed, flat);
    P.box(20, 2.4, 1, 10.5, 19.2, -17.4, c.white, flat);
    P.glow(17, .5, 1, 10.5, 17.6, -24, 0xe6f6ff, LIT);
    // the jib crane: a white mast, a slim truss boom, a satellite on the hook
    const mx = -29.4, mz = -22, top = 60;
    P.cyl(2.8, 3, 2, mx, 1, mz, c.brushed, { seg: 10 });
    P.cyl(1.5, 2.2, top, mx, top / 2 + 1, mz, c.porcelain, { seg: 10 });
    for (const y of [14, 40]) P.cyl(2.3 - y * .012, 2.3 - y * .012, 1.4, mx, y, mz, c.trim, { seg: 10, hull: false });
    const heel = [-38, top, -25], tip = [10, top, -9.5];
    const at = (t, dy) => [heel[0] + (tip[0] - heel[0]) * t, top + dy, heel[2] + (tip[2] - heel[2]) * t];
    P.beam(at(0, 0), at(1, 0), 1.8, c.porcelain);
    P.beam(at(0, 3), at(.86, 3), 1, c.trim, false);
    for (let i = 0; i < 6; i++) P.beam(at(i * .86 / 6, 0), at((i + 1) * .86 / 6, 3), .6, c.brushed, false);
    P.box(6, 5, 5, -38.5, top + .5, -25, c.white);
    P.box(3.6, 1.8, 3, 7, top - 1.4, -10.5, c.trim, flat);
    P.cyl(.25, .25, 21.5, 7, 46.95, -10.5, c.gasket, { seg: 4, hull: false });
    P.box(4.4, 4.4, 4.4, 7, 34, -10.5, 0xd9a441);
    for (const s of [-1, 1]) {
      P.box(9, .4, 3.6, 7 + s * 7.4, 34, -10.5, c.solar, flat);
      P.box(1.4, .5, .5, 7 + s * 2.6, 34, -10.5, c.brushed, flat);
    }
    P.dish(2.4, 7, 30.6, -9, -.3, 0, c.porcelain);
    P.glow(1.2, 1.2, 1.2, mx, top + 1.8, mz, RED, BLINK);
    // gas bottles in a rack, sealed crates
    P.box(15, 1, 10, 32, .5, -9, c.brushed, flat);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = 26.5 + i * 3.6, z = -11.4 + j * 4.8, col = [c.porcelain, c.accent, c.porcelain, c.trim][(i + j) % 4];
      P.cyl(1.5, 1.5, 9, x, 5.5, z, col, { seg: 8 });
      P.cyl(.9, 1.4, 1.4, x, 10.7, z, c.gasket, { seg: 8, hull: false });
    }
    P.box(15, .6, .6, 32, 8, -4.3, c.brushed, flat);
    P.box(13, 5, 6.5, 32, 2.5, -18, c.porcelain);
    P.box(13.2, .8, .3, 32, 3.6, -14.65, c.accent, flat);
    P.box(8, 3.6, 5, 30, 6.8, -18, c.white);
    // on the roof: a collector, a fume stack
    collector(P, c, 16, 9, -8, 27.6, -30);
    P.cyl(1.2, 1.4, 8, 12, 29.5, -32, c.porcelain, { seg: 8 });
    P.cyl(1.8, 1.4, 1.2, 12, 34, -32, c.gasket, { seg: 8, hull: false });
    P.smoke(12, 34.6, -32);
  },

  engine(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    // the turbine hall: a white gallery in front of two cooling towers
    slab(P, 44, 3, 15, 2.6, 0, 1.5, -23.5, c.white);
    slab(P, 42, 15, 13.6, 2.2, 0, 10.5, -23.6, c.inner);
    slab(P, 45, 4.4, 15.6, 3, 0, 20.2, -23.5, c.white);
    slab(P, 44.4, .7, 15, 2.8, 0, 22.75, -23.5, c.top);
    glazing(P, c, 14, 9, -13.5, 11, -16.8, 4);
    // the reactor window: a white ring round a dark port, the plasma ring lit inside it
    P.cyl(6.6, 6.6, 1.6, 0, 10.8, -16.4, c.white, { rx: Math.PI / 2, seg: 16 });
    P.disc(5.4, 0, 10.8, -15.48, c.gasket);
    lightRing(P, 0, 10.8, -15.4, 3.4, 1.3, 20, c.accent, { rx: Math.PI / 2 });
    P.box(7, 11, .6, 13, 8.5, -16.7, c.steel, flat);
    P.pane(5.6, 9.6, 13, 8.3, -16.28, 0, c.glass, 1);
    P.glow(4, .5, .5, 13, 14.6, -16.2, c.accent, LIT);
    P.glow(20, .5, .3, -11, 20.4, -15.6, c.accent, LIT);
    for (const z of [-27, -29.5]) P.cyl(1, 1, 30, 0, 24.2, z, c.brushed, { rz: Math.PI / 2, seg: 8, hull: false });
    // the cooling towers, their mouths dark inside a trim band, steaming; a slim stack between them
    for (const [x, z, h] of [[-12.5, -38, 42], [12.5, -38.2, 36]]) {
      const waist = h * .72;
      P.cyl(7.2, 7.2, 1.2, x, .6, z, c.brushed, { seg: 16, hull: false });
      P.cyl(4.8, 7, waist, x, waist / 2, z, c.porcelain, { seg: 16 });
      P.cyl(5.7, 4.8, h - waist, x, waist + (h - waist) / 2, z, c.porcelain, { seg: 16 });
      P.cyl(5.9, 5.9, 1.2, x, h - .3, z, c.trim, { seg: 16, hull: false });
      P.cyl(5.3, 5.3, .2, x, h + .1, z, c.gasket, { seg: 16, hull: false });
      if (snow) P.cyl(6.2, 7, 1, x, waist * .55, z, SNOW, { seg: 16, hull: false });
      P.smoke(x, h + .5, z);
    }
    P.cyl(1.6, 2.2, 64, 0, 32, -40, c.porcelain, { seg: 10 });
    for (const f of [.72, .9]) P.cyl(2.3 - .6 * f, 2.3 - .6 * f, 2, 0, 64 * f, -40, c.trim, { seg: 10, hull: false });
    P.glow(1.2, 1.2, 1.2, 0, 64.8, -40, RED, BLINK);
    // a steam line from the hall over the worker's right to the test chamber (overhead)
    P.near(() => {
      P.cyl(1.5, 1.5, 28, 15, 30, -17.2, c.brushed, { seg: 8 });
      P.cyl(1.5, 1.5, 38.2, 15, 44, 1.9, c.brushed, { seg: 8, rx: Math.PI / 2 });
      P.cyl(1.5, 1.5, 17, 15, 35.5, 21, c.brushed, { seg: 8 });
      P.cyl(1.5, 1.5, 13.1, 8.45, 27, 21, c.brushed, { seg: 8, rz: Math.PI / 2 });
      P.cyl(1.2, 1.2, 1.8, 1.9, 26.1, 21, c.brushed, { seg: 8, hull: false });
      for (const [x, y, z] of [[15, 44, -17.2], [15, 44, 21], [15, 27, 21]]) P.box(3.8, 3.8, 3.8, x, y, z, c.trim, flat);
    });
  },

  library(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    // the reading room: a white gallery on a plinth, a glazed upper gallery set back
    slab(P, 41, 3, 25, 3, 0, 1.5, -32.5, c.white);
    slab(P, 39, 11, 23, 2.6, 0, 8.5, -32.6, c.inner);
    slab(P, 41.6, 3, 25.4, 3.2, 0, 15.5, -32.5, c.white);
    slab(P, 41, .5, 25, 3, 0, 17.25, -32.5, c.top);
    slab(P, 31, 9, 17, 2.4, -2, 21.5, -35.5, c.inner);
    slab(P, 33, 2.6, 18.6, 3, -2, 27.3, -35.5, c.white);
    slab(P, 32.4, .6, 18, 2.8, -2, 28.9, -35.5, c.top);
    glazing(P, c, 26, 6, -2, 21.6, -27, 5);
    // through the glass: shelves of coloured spines, a reading light over them
    const spines = [c.trim, c.accent, 0xc87f5a, 0x9db8c4, c.steel, 0xd9b56a, 0x7aa37a];
    for (const s of [-1, 1]) {
      const x = s * 10.5;
      for (const y of [4, 8.2]) P.box(14, .45, 1.2, x, y, -20.6, c.porcelain, flat);
      for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) {
        const h = 3.1 + ((i + r) % 3) * .3, w = 1.35 + ((i * 2 + r) % 3) * .2;
        plate(P, w, h, x - 5.6 + i * 1.85, 4.25 + r * 4.2 + h / 2, -20.9, spines[(i + r * 3 + (s > 0 ? 2 : 0)) % spines.length]);
      }
      P.glow(13, .4, .6, x, 12.6, -20.7, 0xeaf6ff, LIT);
      for (const dx of [-7, -2.3, 2.3, 7]) P.box(.5, 11, .5, x + dx, 8.5, -20.2, c.white, flat);
    }
    P.box(6.4, 10, .5, 0, 8, -20.9, c.steel, flat);
    P.pane(5, 8.8, 0, 7.6, -20.55, 0, c.glass, 1);
    slab(P, 11, .9, 6, 1.5, 0, 13.2, -18.2, c.white);
    P.glow(5, .4, .4, 0, 12.5, -15.5, c.accent, LIT);
    // on the roof: a collector, an antenna
    collector(P, c, 14, 7, -6, 30.8, -38);
    P.cyl(.35, .5, 12, 11, 35, -40, c.gasket, { seg: 5, hull: false });
    P.glow(1.1, 1.1, 1.1, 11, 41.4, -40, RED, BLINK);
    // a stack of giant journals with banded spines, an open one on top
    const covers = [c.trim, c.porcelain, c.accent, 0x9db8c4, c.steel];
    const y = bookStack(P, 30, -22, covers, c.paper, {
      n: 5, w0: 20, d0: 14.4, h0: 5.4,
      deco: (i, b) => {
        b.part(b.w - .3, .45, .25, 0, b.h * .3, b.d / 2 + .2, i === 1 ? c.trim : c.porcelain);
        b.part(b.w * .3, b.h * .32, .25, b.w * .2, b.h * .62, b.d / 2 + .2, c.paper);
      },
    });
    openBook(P, 30, y, -22, c.trim, snow ? SNOW : c.paper, 0xa9b4bc);
    // round mats where the readers sit
    P.near(() => { for (const x of [-11, 11]) P.cyl(4.6, 4.6, 1.2, x, .6, -.5, mix(c.accent, 0xffffff, .55), { seg: 12, hull: false }); });
  },

  observatory(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    const cz = -30, R = 15.6, n = 16, ap = R * Math.cos(Math.PI / n), chord = 2 * R * Math.sin(Math.PI / n);
    // the control drum: a white ring of glazed chords on a brushed plinth, a door under a canopy
    P.cyl(16.6, 16.8, 2, 0, 1, cz, c.brushed, { seg: n });
    P.cyl(R, R, 13, 0, 8.5, cz, c.white, { seg: n, ...wall });
    for (let i = 0; i < n; i++) {
      const a = (i + .5) * TAU / n;
      if (Math.cos(a) < -.3 || Math.abs(Math.sin(a)) < .2) continue;
      P.pane(chord * .8, 4, Math.sin(a) * (ap + .14), 9.4, cz + Math.cos(a) * (ap + .14), a, c.glass, i % 3 ? 1 : 0);
    }
    P.cyl(R + .15, R + .15, .6, 0, 12, cz, c.gasket, { seg: n, hull: false });
    P.cyl(16.1, 16.1, 1.6, 0, 15.8, cz, c.top, { seg: n });
    P.box(7, 11, 1.4, 0, 7.5, cz + ap + .2, c.steel, flat);
    P.pane(5.6, 9.4, 0, 7.2, cz + ap + 1.02, 0, c.glass, 1);
    P.box(10, .8, 2.4, 0, 13.4, cz + ap + 1.2, c.white, flat);
    P.glow(4, .4, .4, 0, 12.8, cz + ap + 2.1, c.accent, LIT);
    // the mount: a turntable, a pedestal, the elevation axle
    P.cyl(7, 8, 2.4, 0, 17.8, cz - 2, c.steel, { seg: 12 });
    P.box(6, 9, 6, 0, 23.5, cz - 4, c.porcelain);
    P.cyl(1.8, 1.8, 11, 0, 28, cz - 4, c.steel, { rz: Math.PI / 2, seg: 10, hull: false });
    // the dish turned up to the sky, its rim, the feed legs and receiver
    const tilt = .75, ax = [0, Math.cos(tilt), Math.sin(tilt)], v = [0, 28 + ax[1] * 3.2, cz - 4 + ax[2] * 3.2];
    const d = dish(P, v, ax, 17, 4.8, 16, snow ? SNOW : c.porcelain, c.brushed);
    P.cyl(4.5, 2, 3, 0, v[1] - ax[1] * 1.5, v[2] - ax[2] * 1.5, c.brushed, { rx: tilt, seg: 10, hull: false });
    for (let i = 0; i < 16; i++) P.beam(d.rim(i * TAU / 16), d.rim((i + 1) * TAU / 16), .7, c.trim, false);
    for (let i = 0; i < 3; i++) P.beam(d.rim(Math.PI / 2 + i * TAU / 3), d.focus, .55, c.gasket, false);
    P.cyl(1.3, 1.7, 3, ...d.focus, c.accent, { rx: tilt, seg: 8, hull: false });
    P.cyl(.3, .45, 14, -14.2, 23.6, cz - 6.5, c.gasket, { seg: 5, hull: false });
    P.glow(1.1, 1.1, 1.1, -14.2, 31, cz - 6.5, RED, BLINK);
  },

  radioHut(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    // the uplink lab: a white gallery, a glazed band and a door
    slab(P, 28.5, 2.5, 18, 2.6, -2, 1.25, -25, c.white);
    slab(P, 27, 12, 16.6, 2.2, -2, 8.5, -25.1, c.inner);
    slab(P, 29, 3, 18.4, 2.8, -2, 16, -25, c.white);
    slab(P, 28.4, .6, 17.8, 2.6, -2, 17.8, -25, c.top);
    glazing(P, c, 15, 7, -8, 9, -16.8, 3);
    P.box(6, 10, .6, 6.5, 7.5, -16.7, c.steel, flat);
    P.pane(4.6, 8.4, 6.5, 7.3, -16.28, 0, c.glass, 1);
    P.glow(3.4, .5, .5, 6.5, 13.4, -16.2, c.accent, LIT);
    P.glow(1, 1, .5, 10.4, 9, -16.3, c.accent, LIT);
    // a radome and an uplink dish on the roof
    P.cyl(4, 4.4, 1.6, -8, 18.9, -27, c.brushed, { seg: 10 });
    radome(P, 4.6, -8, 23.2, -27, c.porcelain);
    P.cyl(.8, 1, 4, 5, 20, -27, c.steel, { seg: 6, hull: false });
    const up = [0, Math.cos(.55), Math.sin(.55)];
    const u = dish(P, [5, 22.2, -27], up, 5, 1.6, 12, snow ? SNOW : c.porcelain, c.brushed);
    P.beam([5, 22.2, -27], u.focus, .45, c.gasket, false);
    // the white mast with trim bands, two dishes, horns, a whip with the red light
    const mx = 26, mz = -26, H = 100;
    P.cyl(4.6, 5, 2, mx, 1, mz, c.brushed, { seg: 10 });
    P.cyl(1.1, 2.4, H, mx, H / 2 + 2, mz, c.porcelain, { seg: 8 });
    for (const f of [.3, .55, .8]) P.cyl(2.5 - 1.3 * f, 2.5 - 1.3 * f, 1.6, mx, 2 + H * f, mz, c.trim, { seg: 8, hull: false });
    P.cyl(4, 3.2, 1, mx, H * .62, mz, c.brushed, { seg: 10, hull: false });
    P.dish(6, mx - 3, H * .55, mz + 3, -.5, .6, c.porcelain);
    P.dish(4.5, mx + 2.5, H * .78, mz - 1, -.3, -1.2, c.porcelain);
    for (let k = 0; k < 3; k++) {
      const a = k * TAU / 3 + .3;
      P.box(1.6, 5, 1.2, mx + Math.cos(a) * 2.2, H * .7, mz + Math.sin(a) * 2.2, c.white, { ry: Math.PI / 2 - a, hull: false });
    }
    P.cyl(.25, .35, 12, mx, H + 8, mz, c.gasket, { seg: 5, hull: false });
    P.glow(1.4, 1.4, 1.4, mx, H + 14.6, mz, RED, BLINK);
    wire(P, [mx - 1.5, 34, mz], [12.6, 16, -25], 2, .45, c.gasket);
  },

  guild(P, { pal, snow }) {
    const c = researchKit(pal, snow);
    // the briefing centre: a white gallery, a round assembly hall on its roof under a low dome
    slab(P, 47, 3, 27, 3, 0, 1.5, -33, c.white);
    slab(P, 45, 15, 25, 2.6, 0, 10.5, -33, c.inner);
    slab(P, 47.4, 4, 27.2, 3.2, 0, 20, -33, c.white);
    slab(P, 47, .6, 26.8, 3, 0, 22.3, -33, c.top);
    P.cyl(10, 10, 7, 0, 25.6, -37, c.inner, { seg: 16 });
    for (let i = 0; i < 16; i++) {
      const a = (i + .5) * TAU / 16;
      if (Math.cos(a) < -.2) continue;
      P.pane(3.1, 4.4, Math.sin(a) * 9.9, 25.6, -37 + Math.cos(a) * 9.9, a, c.glass, i % 4 ? 1 : 0);
    }
    P.cyl(10.5, 10.5, 1.4, 0, 29.8, -37, c.white, { seg: 16 });
    const dome = new SphereGeometry(10.4, 16, 4, 0, TAU, 0, Math.PI / 2);
    dome.scale(1, .42, 1);
    dome.translate(0, 30.5, -37);
    P.put(dome, snow ? SNOW : c.edge, MAT.plain, null, {});
    P.cyl(1.2, 1.4, 1, 0, 35.2, -37, c.trim, { seg: 8, hull: false });
    P.cyl(.3, .4, 7, 0, 39, -37, c.gasket, { seg: 5, hull: false });
    P.glow(1, 1, 1, 0, 42.8, -37, RED, BLINK);
    // the task wall: a dark screen of lit task cards; the door under a canopy; a glazed band
    P.box(15, 10.4, 1, -13.5, 10.6, -20.2, c.gasket);
    const cards = [c.accent, 0xeaf6ff, 0xffc56b, 0x9fe0b6, c.accent, 0xeaf6ff];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
      const x = -18.2 + i * 4.7, y = 13.1 - r * 4.8;
      lightPlane(P, 4, 3.6, x, y, -19.58, cards[i + r * 3]);
      plate(P, 2.6, .35, x - .3, y + .9, -19.48, c.gasket);
    }
    P.glow(15.4, .4, .4, -13.5, 16, -19.6, c.accent, LIT);
    P.box(9, 11, .6, 0, 7.5, -20.7, c.steel, flat);
    P.pane(3.8, 9.6, -2, 7.3, -20.28, 0, c.glass, 1);
    P.pane(3.8, 9.6, 2, 7.3, -20.28, 0, c.glass, 1);
    slab(P, 14, .9, 6, 1.5, 0, 14.4, -18, c.white);
    P.glow(6, .4, .4, 0, 13.8, -15.3, c.accent, LIT);
    glazing(P, c, 14, 8, 13.5, 10, -20.5, 4, 1);
    // flags either side of the front, a lit kiosk by the door
    for (const s of [-1, 1]) {
      P.cyl(.35, .45, 32, s * 22.4, 16, -17.6, c.brushed, { seg: 5, hull: false });
      P.box(6.4, 4.2, .3, s * 19.2, 29.4, -17.6, s < 0 ? c.accent : c.trim, flat);
    }
    P.box(3.6, 9, 2.6, 17, 4.5, -15.8, c.porcelain);
    lightPlane(P, 2.8, 4.4, 17, 6.4, -14.38, c.accent);
    for (const [y, col] of [[7.4, 0xeaf6ff], [5.6, 0xffc56b]]) plate(P, 2, 1, 17, y, -14.3, col);
  },
};

/** look → { kind → builder } (workLooks.js) */
export const cyberpunkWorks = CYBER;
export const outpostWorks = OUTPOST;
export const researchWorks = RESEARCH;

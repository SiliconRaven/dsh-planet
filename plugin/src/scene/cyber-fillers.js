/**
 * 赛博朋克 street buildings for the planner's lots (fillers.js registers them): two low shop buildings
 * that line a commercial street, and the neon landmark spire. Model millimetres, the lot centred on
 * x / z, the ground at y = 0, the street at +Z (the work helpers' P, as every filler).
 *
 *   neonArcadeShops    霓虹骑楼商铺   upper storeys over an arcade, a lit shop front a bay, hanging signs
 *   cornerScreenMall   转角屏幕商场   a cut corner carrying a big screen, glass bands, a set-back top storey
 *   beaconSpire        天际信标塔     a slender tapering spire, neon down its corners, an observation ring,
 *                                    two halo rings round the needle and a beacon on top (level 6)
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, PlaneGeometry, TorusGeometry } from "three";
import { MAT } from "./geo.js";
import { LIT_STRIP } from "./guofeng.js";
import { LIT_BLINK } from "./outpost.js";
import { mix } from "./house-parts.js";
import { dim, neonSet, secondNeon, windowOf } from "./cyber-kit.js";

const SNOW = 0xd9e2e6, INK = 0x1b1828, PAVE = 0x3d4352, STEEL = 0x5d6a7c, AQUA = 0x65e1dc, GOLD = 0xe8ba76, CORAL = 0xec877d;
const SHOP = 0xbfd4e0, BEACON = 0xff3b52;
const wallUv = (x, y, z) => [x + z, y];
const hexOf = (c) => (typeof c === "number" ? c : parseInt(String(c).replace("#", ""), 16));

/**
 * The shops are drawn SHOP_K × the size their numbers say (fillers.js registers their lots × it too).
 * 1: the scale of the style's other buildings, about half the people's; at 1.45 the arcade clears a
 * person's head, but the old planner then fits a third fewer buildings on a town (plan.test.js) — the
 * planner can also grow one where it stands (a filler's k). The subset of the work helpers they use,
 * scaled about the lot's centre on the ground.
 */
export const SHOP_K = 1;
function scaled(P, k) {
  const put = (g, hex, mat, uv, opt = {}) => P.put(k === 1 ? g : g.scale(k, k, k), hex, mat, uv, opt);
  const glass = (g, hex, lit) => P.glass(k === 1 ? g : g.scale(k, k, k), hex, lit);
  const rot = (g, o) => { if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); return g; };
  return {
    put, glass,
    box(w, h, d, x, y, z, hex, o = {}) { put(rot(new BoxGeometry(w, h, d), o).translate(x, y, z), hex, o.mat, o.uv, { hull: o.hull }); },
    cyl(r0, r1, h, x, y, z, hex, o = {}) { put(rot(new CylinderGeometry(r0, r1, h, o.seg ?? 8), o).translate(x, y, z), hex, o.mat, o.uv, { hull: o.hull }); },
    pane(w, h, x, y, z, yaw, hex, lit = 1) {
      // (window strips take a corner of the glass sheet with no glint line: a long strip would show it as a white slash)
      const g = new PlaneGeometry(w, h), uv = g.attributes.uv;
      if (lit < 2) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.06 + uv.getX(i) * 0.12, 0.25 + uv.getY(i) * 0.2);
      glass(g.rotateY(yaw).translate(x, y, z), hex, lit);
    },
    glow(w, h, d, x, y, z, hex, lit = 2) { glass(new BoxGeometry(w, h, d).translate(x, y, z), hex, lit); },
  };
}

/** neon / neonB: the building's two line neons, dimmed, taking turns with the variant like the towers' */
function colours(pal, snow, variant = 0) {
  const accent = hexOf(pal.accent), set = neonSet(accent), v = Math.abs(Math.round(variant)) || 0;
  return {
    accent, neon2: secondNeon(accent), neon: set[v % set.length], neonB: set[(v + 1) % set.length],
    body: mix(hexOf(pal.roof), 0x181725, 0.3),
    shop: mix(hexOf(pal.wall), 0x26243a, 0.4),
    trim: hexOf(pal.trim),
    roof: snow ? SNOW : mix(hexOf(pal.roof), 0x4a4f5e, 0.4),
  };
}

/** A prism standing on the ground plan `pts` ([x, z], round the outside: +x along the front first), y0 to y1; the top scaled by k. */
function prism(P, pts, y0, y1, col, k = 1, cx = 0, cz = 0) {
  const v = [], n = pts.length, top = pts.map(([x, z]) => [cx + (x - cx) * k, cz + (z - cz) * k]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = [pts[i][0], y0, pts[i][1]], b = [pts[j][0], y0, pts[j][1]], c = [top[j][0], y1, top[j][1]], d = [top[i][0], y1, top[i][1]];
    v.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  for (let i = 1; i < n - 1; i++) v.push(top[0][0], y1, top[0][1], top[i][0], y1, top[i][1], top[i + 1][0], y1, top[i + 1][1]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
  P.put(g, col, MAT.wall, wallUv, {});
}

/** An octagon of half-width a with corners cut by c, round the outside as prism() wants it. */
const octagon = (a, c, cx = 0, cz = 0) => [[-a + c, a], [a - c, a], [a, a - c], [a, -a + c], [a - c, -a], [-a + c, -a], [-a, -a + c], [-a, a - c]].map(([x, z]) => [cx + x, cz + z]);

/** A neon tube from a to b (glass in its own colour), square section t. */
function neonBeam(P, a, b, t, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  const g = new BoxGeometry(t, len, t);
  g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
  g.rotateY(Math.atan2(dx, dz));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  P.glass(g, col, LIT_STRIP);
}

/** Neon along a closed outline at height y. */
function neonOutline(P, pts, y, t, col) {
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
    const ex = (x1 - x0) / Math.hypot(x1 - x0, z1 - z0) * t / 2, ez = (z1 - z0) / Math.hypot(x1 - x0, z1 - z0) * t / 2;
    neonBeam(P, [x0 - ex, y, z0 - ez], [x1 + ex, y, z1 + ez], t, col);
  }
}

/** Window bands on one wall: `rows` rows from y0 every `pitch`, `bays` panes across `len`, at the wall (x, z) facing yaw. */
function bands(P, x, z, yaw, len, y0, rows, pitch, bays, h, seed, face) {
  const c = Math.cos(yaw), s = Math.sin(yaw), w = len / bays;
  for (let r = 0; r < rows; r++) for (let i = 0; i < bays; i++) {
    const along = (i + 0.5) * w - len / 2, [col, lit] = windowOf(seed, r, face, i);
    P.pane(w - 1, h, x + c * along, y0 + r * pitch, z - s * along, yaw, col, lit);
  }
}

/** A blade sign standing off the street face on an arm: lit faces with line glyphs, both sides. */
function blade(P, x, y, z, h, col, glyph) {
  P.box(1.1, 1.1, 2.4, x, y + h * 0.36, z + 1.2, INK);
  P.box(1.2, h, 4, x, y, z + 3.6, INK);
  for (const s of [-1, 1]) {
    P.pane(3.4, h * 0.9, x + s * 0.62, y, z + 3.6, s * Math.PI / 2, mix(col, INK, 0.5), LIT_STRIP);
    for (let k = 0; k < 3; k++) P.pane(1.6 + ((k + glyph) % 2) * 1.2, h * 0.07, x + s * 0.64, y + (0.25 - k * 0.25) * h, z + 3.6, s * Math.PI / 2, col, LIT_STRIP);
  }
}

// ---------------------------------------------------------------- 霓虹骑楼商铺

/** Two storeys over an arcade on five columns: a lit shop front each bay, a sign over each, blades above. */
export function neonArcadeShops(P0, { pal, snow, variant = 0 }) {
  const P = scaled(P0, SHOP_K), C = colours(pal, snow, variant), signs = [C.accent, AQUA, GOLD, C.neon2, CORAL];
  P.box(64, 1.4, 36, 0, 0.7, 0, PAVE);
  // the shops, behind the arcade; the upper storeys reach out over it to the columns
  P.box(62, 19, 21, 0, 10.9, -6.5, C.shop, { mat: MAT.wall, uv: wallUv });
  P.box(64, 22, 30, 0, 31.4, -2, C.body, { mat: MAT.wall, uv: wallUv });
  for (let i = 0; i < 5; i++) P.box(2.4, 19, 2.4, -30.8 + i * 15.4, 10.9, 11.6, C.trim);
  const doorBay = variant % 4;
  for (let i = 0; i < 4; i++) {
    const x = -23.1 + i * 15.4, col = signs[(i + variant) % signs.length];
    if (i === doorBay) {
      P.box(5.2, 11, 0.8, x - 3.4, 6.9, 4.3, INK);
      P.pane(4.2, 8.4, x - 3.4, 6.6, 4.75, 0, SHOP, 2);
      P.pane(6.2, 10, x + 3, 8, 4.05, 0, SHOP, 2);
    } else P.pane(12, 10.5, x, 8.2, 4.05, 0, i % 2 ? SHOP : mix(col, SHOP, 0.55), i % 2 ? 2 : LIT_STRIP);
    // a lit board hangs under the arcade edge over each shop
    P.box(11.6, 3.2, 0.9, x, 17.6, 12.6, INK);
    P.pane(10, 1.9, x, 17.6, 13.1, 0, col, LIT_STRIP);
  }
  P.glow(63, 0.4, 0.4, 0, 20.1, 12.9, C.neonB, LIT_STRIP);
  // two storeys of window bands round the upper block, neon up one front corner and round the roof
  bands(P, 0, 13.05, 0, 60, 26.5, 2, 9.5, 8, 3.4, variant * 13 + 1, 0);
  for (const s of [-1, 1]) bands(P, s * 32.05, -2, s * Math.PI / 2, 26, 26.5, 2, 9.5, 4, 3.4, variant * 13 + 2, s > 0 ? 1 : 3);
  bands(P, 0, -17.05, Math.PI, 60, 26.5, 2, 9.5, 3, 3.4, variant * 13 + 3, 2);
  P.glow(0.5, 22, 0.5, (variant % 2 ? -1 : 1) * 32, 31.4, 13, C.neon, LIT_STRIP);
  P.box(64.6, 1.4, 30.6, 0, 43.1, -2, C.roof);
  neonOutline(P, [[-32.3, 13.3], [32.3, 13.3], [32.3, -17.3], [-32.3, -17.3]], 43.9, 0.45, C.neon);
  // blade signs off the upper front, a billboard and plant on the roof
  blade(P, -26, 33, 12.4, 13, signs[(variant + 1) % 5], variant);
  blade(P, 26, 31.5, 12.4, 16, signs[(variant + 3) % 5], variant + 1);
  for (const x of [-9, 9]) P.box(1.2, 5.5, 1.2, x, 46.5, -4, STEEL);
  P.box(26, 9, 1.4, 0, 53.3, -4, INK);
  P.pane(24, 7.4, 0, 53.3, -3.25, 0, C.neon2, LIT_STRIP);
  for (const [dy, k] of [[2, 0.62], [-1.5, 0.42]]) P.pane(24 * k, 0.9, -24 * (1 - k) * 0.4, 53.3 + dy, -3.2, 0, INK, LIT_STRIP);
  P.box(7, 3.4, 5.5, 20, 45.5, -10, STEEL);
  P.box(5, 2.6, 4.5, -21, 45.1, -11, STEEL);
}

// ---------------------------------------------------------------- 转角屏幕商场

/** A mall with its street corner cut off for a big screen, glass bands round it, a set-back top storey. */
export function cornerScreenMall(P0, { pal, snow, variant = 0 }) {
  const P = scaled(P0, SHOP_K), C = colours(pal, snow, variant), side = variant % 2 ? -1 : 1;
  const X = (x) => x * side;
  P.box(56, 1.4, 50, 0, 0.7, 0, PAVE);
  // (mirrored with the variant: the cut corner on the right or on the left; the outline kept running
  // round the outside, so a mirrored one is read backwards)
  const plan = [[-27, 18], [10, 18], [27, 1], [27, -24], [-27, -24]].map(([x, z]) => [X(x), z]);
  if (side < 0) plan.reverse();
  prism(P, plan, 1.4, 43, C.body);
  prism(P, plan, 43, 44.2, C.roof);
  // glass bands: shop windows either side of the door, then the upper storey round the front, both sides, the back
  P.pane(12, 10, X(3), 8.4, 18.05, 0, SHOP, 2);
  P.pane(6.5, 10, X(-23), 8.4, 18.05, 0, mix(C.accent, SHOP, 0.5), LIT_STRIP);
  bands(P, X(-8.5), 18.05, 0, 35, 32, 1, 0, 6, 6.5, variant * 7 + 1, 0);
  bands(P, X(27.05), -11.5, side * Math.PI / 2, 23, 13, 2, 19, 4, 6.5, variant * 7 + 2, 1);
  bands(P, X(-27.05), -3, -side * Math.PI / 2, 40, 13, 2, 19, 6, 6.5, variant * 7 + 3, 3);
  bands(P, 0, -24.05, Math.PI, 50, 13, 2, 19, 2, 6.5, variant * 7 + 4, 2);
  // the screen on the cut corner, framed, with scan bars; neon up its two edges
  const yaw = side * Math.PI / 4, cx = X(18.5), cz = 9.5, nx = Math.sin(yaw), nz = Math.cos(yaw);
  P.box(22, 32, 1.2, cx + nx * 0.4, 25, cz + nz * 0.4, INK, { ry: yaw });
  P.pane(20, 29, cx + nx * 1.05, 25, cz + nz * 1.05, yaw, dim(C.neon2, 0.8), LIT_STRIP);
  for (const [dy, k] of [[9, 0.7], [4, 0.45], [-6, 0.6], [-10, 0.35]]) P.pane(20 * k, 1.4, cx + nx * 1.1, 25 + dy, cz + nz * 1.1, yaw, INK, LIT_STRIP);
  for (const [x, z] of [[X(10), 18], [X(27), 1]]) P.glow(0.55, 41.6, 0.55, x, 22.2, z, C.neon, LIT_STRIP);
  neonOutline(P, [[-27, 18], [10, 18], [27, 1], [27, -24], [-27, -24]].map(([x, z]) => [X(x), z]), 44.3, 0.5, C.neon);
  // the entrance: glass doors, a canopy on two posts, lit along its edge
  const ex = X(-12);
  P.box(13, 13, 0.8, ex, 7.9, 18.3, INK);
  P.pane(11.4, 11, ex, 7.4, 18.75, 0, SHOP, 2);
  P.box(20, 1.2, 6.6, ex, 15.6, 21.4, C.trim);
  if (snow) P.box(19.4, 0.5, 6.2, ex, 16.4, 21.4, SNOW);
  P.glow(19.6, 0.4, 0.4, ex, 15, 24.6, C.neonB, LIT_STRIP);
  for (const s of [-1, 1]) P.box(0.9, 15, 0.9, ex + s * 9, 8.4, 24, STEEL);
  // the top storey, set back from the street, a lit ring sign on its front
  P.box(40, 18, 30, X(-6), 52, -8.5, mix(C.body, C.shop, 0.4), { mat: MAT.wall, uv: wallUv });
  P.box(41, 1.3, 31, X(-6), 61.6, -8.5, C.roof);
  bands(P, X(-6), 6.55, 0, 36, 52, 1, 0, 6, 6, variant * 7 + 5, 0);
  for (const s of [-1, 1]) bands(P, X(-6) + s * 20.05, -8.5, s * Math.PI / 2, 26, 52, 1, 0, 4, 6, variant * 7 + 6, s > 0 ? 1 : 3);
  P.glow(40.4, 0.45, 0.45, X(-6), 62.3, 6.6, C.neonB, LIT_STRIP);
  const ring = new TorusGeometry(6.2, 0.8, 3, 16);
  ring.translate(X(-6), 69.5, 3);
  P.glass(ring, dim(C.accent, 0.8), LIT_STRIP);
  for (const s of [-1, 1]) P.box(0.9, 7, 0.9, X(-6) + s * 4.5, 65.4, 3, STEEL);
  P.box(8, 3, 6, X(6), 63.7, -16, STEEL);
}

// ---------------------------------------------------------------- 天际信标塔

/** The neon landmark: a slender tapering spire, observation ring, halo rings round the needle, a beacon on top. */
export function beaconSpire(P0, { pal, snow, variant = 0, low = false }) {
  const P = scaled(P0, 1), C = colours(pal, snow, variant), dark = mix(C.body, 0x101018, 0.3);
  P.box(48, 2, 48, 0, 1, 0, PAVE);
  // the plinth: an octagonal drum with a lit band, the door under a canopy on the street side
  P.cyl(19, 21.5, 14, 0, 9, 0, C.shop, { seg: 8, ry: Math.PI / 8, mat: MAT.wall, uv: wallUv });
  const band = new CylinderGeometry(19.3, 19.3, 1.3, low ? 6 : 8, 1, true);
  band.rotateY(Math.PI / 8);
  band.translate(0, 13.2, 0);
  P.glass(band, C.neon, LIT_STRIP);
  if (!low) {
    P.pane(7, 8.5, 0, 6.6, 20.3, 0, SHOP, 2);
    P.box(14, 1, 4.4, 0, 12, 21.8, C.trim);
    P.glow(13.6, 0.4, 0.4, 0, 11.5, 23.8, C.neonB, LIT_STRIP);
  } else P.pane(7, 8.5, 0, 6.6, 20.3, 0, SHOP, 2);
  // three tapering octagonal stages, a ledge between them, window rows on their four main faces
  const stages = [[16, 130, 12.5, 10.6], [132, 205, 9.8, 8.1], [207, 248, 7.4, 6.1]];
  for (const [i, [y0, y1, a0, a1]] of stages.entries()) {
    const k = a1 / a0;
    prism(P, octagon(a0, a0 * 0.32), y0, y1, i === 1 ? mix(C.body, dark, 0.5) : C.body, k);
    if (i < 2) prism(P, octagon(a1 + 1.4, (a1 + 1.4) * 0.32), y1, y1 + 2, C.roof);
    const pitch = low ? 30 : 10, rows = Math.floor((y1 - y0 - 6) / pitch);
    for (let r = 0; r < rows; r++) {
      const y = y0 + 6 + r * pitch, t = (y - y0) / (y1 - y0), a = a0 + (a1 - a0) * t;
      for (let f = 0; f < 4; f++) {
        const yaw = f * Math.PI / 2, [col, lit] = windowOf(variant * 31 + i, r, f, 0);
        P.pane(a * 1.1, low ? 4 : 2.8, Math.sin(yaw) * (a + 0.12), y, Math.cos(yaw) * (a + 0.12), yaw, col, low ? LIT_STRIP : lit);
      }
    }
    // neon down the four cut corners (the stage's taper with them)
    if (!low || i === 0) for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const c0 = a0 * (1 - 0.16) + 0.25, c1 = a1 * (1 - 0.16) + 0.25;
      neonBeam(P, [sx * c0, y0, sz * c0], [sx * c1, y1, sz * c1], low ? 0.8 : 0.5, i === 1 ? C.neonB : C.neon);
    }
  }
  // the observation ring: a drum of cool glass with a neon belt
  P.cyl(15, 10.5, 11, 0, 254, 0, dark, { seg: 8, ry: Math.PI / 8 });
  const deck = new CylinderGeometry(14.6, 13.4, 3.6, low ? 6 : 8, 1, true);
  deck.rotateY(Math.PI / 8);
  deck.translate(0, 255.5, 0);
  P.glass(deck, 0x8fe3f0, LIT_STRIP);
  if (!low) {
    const belt = new CylinderGeometry(15.25, 15.25, 0.9, 8, 1, true);
    belt.rotateY(Math.PI / 8);
    belt.translate(0, 259.2, 0);
    P.glass(belt, C.neon, LIT_STRIP);
  }
  // the needle, its two halo rings and the beacon (the landmark's crown keeps its full light)
  P.cyl(0.4, 3.2, 30, 0, 274.5, 0, STEEL, { seg: low ? 4 : 6 });
  for (const [r, y, col] of low ? [[9.5, 267, C.accent]] : [[9.5, 267, C.accent], [6, 276.5, C.neon2]]) {
    const ring = new TorusGeometry(r, 0.7, 3, low ? 10 : 16);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, y, 0);
    P.glass(ring, col, LIT_STRIP);
  }
  P.glow(1.6, 1.6, 1.6, 0, 290.4, 0, BEACON, LIT_BLINK);
}

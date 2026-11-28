/**
 * 赛博朋克住宅塔楼：the planner asks for a home by storeys and footprint (h.floors, h.w × h.d) and gets
 * a slim tower on a one- or two-storey podium. The podium fills the lot and keeps the street front
 * (door, canopy, lit shop windows, signs); the tower above it is narrower than the lot, so a tall one
 * stays slim however wide the lot grows. Windows are ribbons of flat panes (two rows a storey up the
 * tower, one on the podium), so a storey more costs a few dozen triangles; the vertical corners and
 * every roof edge carry a thin neon line in the palette's accent.
 *
 * Kinds (h.tower, else by the house's variant):
 *   slab     板楼     a broad thin slab, continuous window ribbons, a light slot and a roof billboard
 *   setback  退台     the tower steps back every few storeys, a neon ring on each terrace, a lantern crown
 *   twin     双塔     two towers of different heights joined by a glazed skybridge
 *   chamfer  切角     an octagonal tower, neon down the cut corners, a stepped cap and a needle spire
 *
 * Same contract as houses.js: +Z is the street, y = 0 the ground, the door centred in the front wall at
 * z = d / 2. Storeys are S.storey; the top is floors × S.storey plus the crown. Light: windows are
 * glass (aLit 1 lively at night, 2 always warm, 0 dark), neon and signs LIT_STRIP, beacons LIT_BLINK.
 */
import { CircleGeometry, Color, ConeGeometry } from "three";
import { MAT, T } from "./geo.js";
import { UV } from "./kit.js";
import { LIT_STRIP } from "./guofeng.js";
import { LIT_BLINK } from "./outpost.js";
import { detail, mix, panelDoor, sashGlass, solidProfile, wallAt } from "./house-parts.js";

export const TOWER_KINDS = ["slab", "setback", "twin", "chamfer"];
export const TOWER_NAMES = { slab: "板楼", setback: "退台塔楼", twin: "双塔连廊", chamfer: "切角塔楼" };

const SNOW = 0xdce4e8;
// (lit in their own colour, ×1.75 at night: amber and orange stay apart only below full red)
const GLASS = 0x8db0d2, DARK_GLASS = 0x323d57, AMBER = 0xd9a24e, ORANGE = 0xc96a2a, COOL = 0x6fcde8, BEACON = 0xff3b52;
const hex = (c) => new Color(c).getHex();
// Window strips glow in their own colour (×1.75 at night); at full colour a strip seen up close went over the
// bloom threshold and smeared into a slab of light. Rooms behind glass stay under it; neon and signs do not.
const ROOM = 0.56;
// (the big side screens and roof billboards: a whole face of light; at 0.8 a tall one bloomed into a pillar)
const SCREEN_DIM = 0.5;
const W_AMBER = new Color(AMBER).multiplyScalar(ROOM).getHex(), W_ORANGE = new Color(ORANGE).multiplyScalar(ROOM).getHex(), W_COOL = new Color(COOL).multiplyScalar(ROOM).getHex();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A small integer hash: the same house always lights the same windows. */
function hash(...n) {
  let h = 2166136261;
  for (const v of n) { h ^= (v * 2654435761) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; }
  return h >>> 0;
}

/** The contrasting neon next to the palette's accent: magenta beside a cyan accent, cyan beside the rest. */
export function secondNeon(accent) {
  const hsl = {};
  new Color(accent).getHSL(hsl);
  return hsl.h > 0.4 && hsl.h < 0.62 ? 0xff4fd8 : 0x45e6ff;
}

const CYAN = 0x45e6ff, MAGENTA = 0xff4fd8, NEON_AMBER = 0xffb347;
const hueOf = (c) => { const hsl = {}; new Color(c).getHSL(hsl); return hsl.h; };
/**
 * The neons a district's towers take turns in: the palette's accent, then cyan, magenta and amber
 * (a colour too near the accent left out). Dimmed: the window bands are what lights the city, the
 * neon lines draw it (×0.62 in light, under the bloom).
 */
export function neonSet(accent) {
  const a = hex(accent), out = [a];
  for (const c of [CYAN, MAGENTA, NEON_AMBER]) {
    const d = Math.abs(hueOf(c) - hueOf(a));
    if (Math.min(d, 1 - d) > 0.08) out.push(c);
  }
  return out.map((c) => dim(c));
}
/** a light's colour at k of its brightness (in light, not in the hex digits) */
export const dim = (c, k = 0.62) => new Color(c).multiplyScalar(k).getHex();

/**
 * How a home wears its neon (h.neon: an index into neonSet overrides the colour, so the planner can
 * keep neighbours apart): the colour by its variant (one after another in the set), and up its street
 * corners none (four in ten: a roof line and maybe a band or two across the front), one or both.
 */
export function neonStyle(h, set) {
  const v = Number.isFinite(h?.variant) ? Math.abs(Math.round(h.variant)) : 0;
  const i = Number.isInteger(h?.neon) ? h.neon : v;
  const r = hash(v, 17) % 10;
  return { color: set[i % set.length], next: set[(i + 1) % set.length], corners: r < 4 ? 0 : r < 7 ? 1 : 2, bands: r < 4 ? hash(v, 29) % 3 : 0 };
}

/** Which kind a home is: h.tower if it names one, else from its variant (neighbours differ). */
export function towerKind(h) {
  if (TOWER_KINDS.includes(h?.tower)) return h.tower;
  const v = Number.isFinite(h?.variant) ? Math.abs(Math.round(h.variant)) : 0;
  const a = h?.pal?.accent != null ? hex(h.pal.accent) : 0;
  return TOWER_KINDS[(v + (a >>> 5)) % TOWER_KINDS.length];
}

/**
 * A footprint the planner can reserve for an f-storey tower (planet units). The home's lot from
 * houses.js homeSize grows 16 % wider a storey (a 16-storey lot is 7.5 people wide); a tower needs far
 * less: this one grows 6 % wider and 5 % deeper a storey. Either works: the model fits the lot it gets.
 */
export function cyberLotSize(S, floors, size = { w: 2.2, d: 1.74, roof: 0.7 }) {
  const f = Math.max(1, Math.round(floors || 1)), q = S.person;
  return { w: size.w * q * (1 + 0.06 * (f - 1)), d: size.d * q * (1 + 0.05 * (f - 1)), h: S.storey * f + size.roof * q };
}

/**
 * The massing shared by the model and its overview: the podium and the tower blocks above it.
 * A block: { x, z, w, d, y0, n (storeys), f0 (first storey's index), cut (chamfer, 0: a box), role }.
 */
export function towerPlan(S, h) {
  const q = S.person, st = S.storey;
  const F = clamp(Math.round(h.floors ?? 1), 1, 40);
  const W = h.w, D = h.d, front = D / 2;
  const kind = towerKind(h);
  const pf = F >= 10 ? 2 : 1, upper = F - pf;
  // (the podium's deck and neon stand a little proud of its walls: all of it inside the lot)
  const pw = W - q * 0.1, pd = D - q * 0.1;
  const podium = { x: 0, z: front - pd / 2, w: pw, d: pd, y0: 0, n: pf, f0: 0, cut: 0, role: "podium" };
  const setback = q * 0.26, room = pd - setback - q * 0.08, back = front - pd;
  const side = (h.variant ?? 0) % 2 ? -1 : 1;
  const blocks = [];
  let bridge = null;
  const at = (w, d, x, n, y0 = pf * st, f0 = pf, role = "main", push = 0) =>
    ({ x, z: Math.max(back + q * 0.04 + d / 2, front - setback - push - d / 2), w, d, y0, n, f0, cut: 0, role });
  if (upper > 0) {
    if (kind === "slab") {
      const w = Math.min(pw * 0.92, q * (2.2 + 0.17 * F)), d = Math.min(room, q * (1.05 + 0.05 * F));
      blocks.push(at(w, d, side * (pw - w) * 0.12, upper));
    } else if (kind === "setback") {
      const w0 = Math.min(pw * 0.82, q * (1.6 + 0.13 * F)), d0 = Math.min(room, q * (1.3 + 0.08 * F));
      const nt = upper >= 9 ? 3 : upper >= 4 ? 2 : 1;
      const split = nt === 3 ? [0.45, 0.32] : nt === 2 ? [0.6] : [];
      let left = upper, f0 = pf;
      const z0 = front - setback - d0;
      for (let i = 0; i < nt; i++) {
        const n = i === nt - 1 ? left : Math.max(1, Math.round(upper * split[i]));
        const w = w0 * (1 - 0.17 * i), d = d0 * (1 - 0.2 * i);
        blocks.push({ x: side * i * q * 0.08, z: z0 + d / 2, w, d, y0: f0 * st, n, f0, cut: 0, role: i ? "tier" : "main" });
        left -= n; f0 += n;
      }
    } else if (kind === "twin") {
      const wa = Math.min(pw * 0.4, q * (0.95 + 0.07 * F)), da = Math.min(room, q * (1.2 + 0.075 * F));
      const wb = wa * 0.9, db = Math.min(room, da * 0.92);
      const nb = Math.max(1, Math.round(upper * 0.7));
      const xa = side * (pw / 2 - wa / 2 - q * 0.06), xb = -side * (pw / 2 - wb / 2 - q * 0.06);
      const A = at(wa, da, xa, upper), B = at(wb, db, xb, nb, pf * st, pf, "twin", Math.min(q * 0.22, Math.max(0, room - db)));
      blocks.push(A, B);
      if (upper >= 3 && nb >= 2) {
        const k = clamp(Math.round(nb * 0.62), 1, nb - 1);
        const x0 = Math.min(xa, xb) + (xa < xb ? wa : wb) / 2, x1 = Math.max(xa, xb) - (xa < xb ? wb : wa) / 2;
        const dz = Math.min(da, db) * 0.5, zf = Math.min(A.z + da / 2, B.z + db / 2) - q * 0.1;
        if (x1 - x0 > q * 0.2) bridge = { x: (x0 + x1) / 2, z: zf - dz / 2, w: x1 - x0, d: dz, y0: (pf + k) * st, h: st * 0.82 };
      }
    } else {
      const w = Math.min(pw * 0.74, q * (1.55 + 0.11 * F)), d = Math.min(room, q * (1.35 + 0.09 * F));
      const b = at(w, d, 0, upper);
      b.cut = Math.min(w, d) * 0.2;
      blocks.push(b);
    }
  }
  return { F, pf, W, D, front, kind, side, podium, blocks, bridge };
}

// ---------------------------------------------------------------- parts

/** An octagonal prism (a box with its vertical corners cut by `cut`), base at y0, h tall. */
function prism(kit, b, y0, h, color, mat = MAT.wall, opt = undefined, grow = 0) {
  const w = b.w / 2 + grow, d = b.d / 2 + grow, c = b.cut;
  if (!c) return kit.box(w * 2, h, d * 2, { x: b.x, y: y0 + h / 2, z: b.z }, color, mat, mat === MAT.wall ? UV.wall : null, opt);
  // (an outline in x, -z, extruded along y: rotated up from solidProfile's z)
  const pts = [[-w + c, -d], [w - c, -d], [w, -d + c], [w, d - c], [w - c, d], [-w + c, d], [-w, d - c], [-w, -d + c]];
  solidProfile(kit, pts, h, { x: b.x, y: y0 + h / 2, z: b.z, rx: -Math.PI / 2 }, color, mat);
  return null;
}

/** The faces of a block a storey's windows go round: centre, outward yaw, usable width. */
function facesOf(b, q) {
  const c = b.cut, m = q * 0.1;
  const faces = [
    { x: b.x, z: b.z + b.d / 2, yaw: 0, len: b.w - 2 * c - m },
    { x: b.x + b.w / 2, z: b.z, yaw: Math.PI / 2, len: b.d - 2 * c - m },
    { x: b.x, z: b.z - b.d / 2, yaw: Math.PI, len: b.w - 2 * c - m },
    { x: b.x - b.w / 2, z: b.z, yaw: -Math.PI / 2, len: b.d - 2 * c - m },
  ];
  if (c) for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    faces.push({ x: b.x + sx * (b.w / 2 - c / 2), z: b.z + sz * (b.d / 2 - c / 2), yaw: Math.atan2(sx, sz), len: c * Math.SQRT2 - m * 0.6, cut: true });
  }
  return faces;
}

/** How one window of the house is lit: [colour, aLit]. */
export function windowOf(seed, floor, face, bay) {
  const r = hash(seed, floor, face, bay) % 100;
  // (a storey now and then is all dark or all lit: offices after hours, a party)
  const mood = hash(seed, floor, 77) % 11;
  if (mood === 0) return r < 85 ? [DARK_GLASS, 0] : [GLASS, 2];
  if (mood === 1) return r < 60 ? [W_AMBER, LIT_STRIP] : [W_ORANGE, LIT_STRIP];
  if (r < 30) return [GLASS, 1];
  if (r < 40) return [GLASS, 2];
  if (r < 68) return [DARK_GLASS, 0];
  if (r < 82) return [W_AMBER, LIT_STRIP];
  if (r < 92) return [W_ORANGE, LIT_STRIP];
  return [W_COOL, LIT_STRIP];
}

/** Most panes map to a corner of the glass sheet with no glint line; one in seventeen catches the sky. */
function sash(g, n, bays) {
  if (n % 17 === 0) sashGlass(g, 0.5, 0.25 / bays + 0.08, 0.25);
  else sashGlass(g, 0.05 + 0.04 * (n % 5), 0.12, 0.2);
}

/**
 * The window ribbons of a block: a row a storey on every face, `bays` panes a row with the dark wall
 * between them for mullions (the overview: one pane a row). The cut corners of a chamfered block
 * get no windows: their neon runs there.
 */
function ribbons(kit, S, b, seed, low, k = 0.34, skip = null, rows = 1) {
  const q = S.person, st = S.storey, sh = st * (low ? k + 0.06 : k);
  for (const [fi, f] of facesOf(b, q).entries()) {
    if (f.cut || f.len < q * 0.2) continue;
    // (long strips, three to five times as wide as tall: light bands, not square windows)
    const bays = low ? 1 : clamp(Math.round(f.len / (q * 1.5)), 1, 6);
    const pitch = f.len / bays, gap = low ? 0 : q * 0.07;
    const wall = wallAt(f.x, 0, f.z, f.yaw);
    for (let s = 0; s < b.n; s++) {
      if (skip?.(fi, s)) continue;
      for (let r = 0; r < rows; r++) {
        const row = (b.f0 + s) * rows + r, y = b.y0 + (s + (r + 0.54) / rows) * st;
        for (let i = 0; i < bays; i++) {
          const [color, lit] = low ? windowOf(seed, row, fi, 9) : windowOf(seed, row, fi, i);
          const g = kit.pane(pitch - gap, sh, { ...wall(q * 0.012, y, (i + 0.5) * pitch - f.len / 2) }, color, lit);
          if (!low && lit < 3) sash(g, i * 7 + row * 3 + fi, bays);
        }
      }
    }
  }
}

/** Thin neon up the street-side vertical corners of a block (the cut faces of a chamfered one): sxs, which of them (±1). */
function neonCorners(kit, S, b, color, t, sxs = [1, -1], y0 = b.y0, y1 = b.y0 + b.n * S.storey) {
  const h = y1 - y0;
  if (h <= 0) return;
  for (const [sx, sz] of sxs.map((sx) => [sx, 1])) {
    const x = b.cut ? b.x + sx * (b.w / 2 - b.cut / 2 + t * 0.2) : b.x + sx * b.w / 2;
    const z = b.cut ? b.z + sz * (b.d / 2 - b.cut / 2 + t * 0.2) : b.z + sz * b.d / 2;
    kit.glow(t, h, t, { x, y: y0 + h / 2, z, yaw: b.cut ? Math.atan2(sx, sz) : 0 }, color, LIT_STRIP);
  }
}

/** Neon round the top edge of a block (or of any w × d rectangle at height y); the overview leaves out the cut corners'. */
function neonRing(kit, b, y, color, t, low = false) {
  const c = b.cut, hw = b.w / 2, hd = b.d / 2;
  kit.glow(b.w - 2 * c + t, t, t, { x: b.x, y, z: b.z + hd }, color, LIT_STRIP);
  kit.glow(b.w - 2 * c + t, t, t, { x: b.x, y, z: b.z - hd }, color, LIT_STRIP);
  kit.glow(t, t, b.d - 2 * c - t, { x: b.x + hw, y, z: b.z }, color, LIT_STRIP);
  kit.glow(t, t, b.d - 2 * c - t, { x: b.x - hw, y, z: b.z }, color, LIT_STRIP);
  if (c && !low) for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    kit.glow(c * Math.SQRT2 + t * 0.6, t, t, { x: b.x + sx * (hw - c / 2), y, z: b.z + sz * (hd - c / 2), yaw: Math.atan2(sx, sz) }, color, LIT_STRIP);
  }
}

/** A mast with a crossbar and a blinking beacon on top; returns its top. */
function mast(kit, S, x, y, z, h, steel, low) {
  const q = S.person;
  kit.cyl(q * 0.016, q * 0.03, h, { x, y: y + h / 2, z }, steel, low ? 4 : 5, MAT.plain, null, detail);
  if (!low) kit.box(q * 0.26, q * 0.02, q * 0.02, { x, y: y + h * 0.68, z }, steel, MAT.plain, null, detail);
  kit.glow(q * 0.075, q * 0.075, q * 0.075, { x, y: y + h + q * 0.03, z }, BEACON, LIT_BLINK);
  return y + h + q * 0.07;
}

/** A vertical blade sign standing off a wall on two arms: a glowing face of line glyphs. */
function bladeSign(kit, S, x, y, z, h, color, frame, variant, low) {
  const q = S.person, w = q * 0.3, out = q * 0.3;
  if (low) { kit.glow(q * 0.08, h, w, { x, y, z: z + out }, color, LIT_STRIP); return; }
  for (const f of [-0.36, 0.36]) kit.box(q * 0.05, q * 0.05, out, { x, y: y + f * h, z: z + out / 2 }, frame, MAT.plain, null, detail);
  kit.box(q * 0.09, h, w, { x, y, z: z + out + w / 2 - q * 0.04 }, frame, MAT.plain, null, detail);
  for (const s of [-1, 1]) {
    const face = x + s * q * 0.047, yaw = s * Math.PI / 2, zc = z + out + w / 2 - q * 0.04;
    kit.pane(w * 0.86, h * 0.92, { x: face, y, z: zc, yaw }, mix(color, 0x1a1626, 0.55), LIT_STRIP);
    for (let i = 0; i < 4; i++) {
      const gy = y + h * (0.32 - i * 0.2), len = w * (0.42 + 0.3 * ((i + variant) % 3) / 2);
      kit.pane(len, h * 0.06, { x: face + s * q * 0.002, y: gy, z: zc + w * 0.05 * ((i % 2) * 2 - 1), yaw }, color, LIT_STRIP);
    }
  }
  kit.glow(q * 0.1, q * 0.03, w, { x, y: y + h / 2 + q * 0.015, z: z + out + w / 2 - q * 0.04 }, color, LIT_STRIP);
}

/** A big LED screen on a wall (at: the wall's at(out, up, across)): a frame, a lit face and dark scan bars. */
function screen(kit, S, at, w, h, color, frame, low) {
  const q = S.person;
  if (!low) kit.box(w + q * 0.08, h + q * 0.08, q * 0.05, at(q * 0.025), frame, MAT.plain, null, detail);
  kit.pane(w, h, at(q * 0.055), color, LIT_STRIP);
  if (low) return;
  for (const [dy, k] of [[0.28, 0.7], [0.1, 0.45], [-0.22, 0.62]]) kit.pane(w * k, h * 0.07, at(q * 0.058, dy * h, (k - 1) * w * 0.3), 0x221a33, LIT_STRIP);
}

/** An air-conditioning unit on a roof: casing and a fan disc. */
function acUnit(kit, S, x, y, z, steel, dark, low) {
  const q = S.person;
  kit.box(q * 0.5, q * 0.26, q * 0.36, { x, y: y + q * 0.13, z }, steel, MAT.plain, null, detail);
  if (!low) kit.part(T(new CircleGeometry(q * 0.12, 8), { x, y: y + q * 0.262, z, rx: -Math.PI / 2 }), dark, MAT.plain, null, detail);
}

// ---------------------------------------------------------------- the tower

function colours(pal, snow) {
  const accent = hex(pal.accent);
  return {
    accent, neon2: secondNeon(accent),
    body: mix(hex(pal.roof), 0x181725, 0.35),
    body2: mix(hex(pal.wall), 0x1d1c2b, 0.55),
    podium: mix(hex(pal.wall), 0x2b2a3a, 0.3),
    trim: hex(pal.trim),
    steel: mix(hex(pal.wall), 0x7d8898, 0.45),
    roof: snow ? SNOW : mix(hex(pal.roof), 0x4a4f5e, 0.4),
    deck: snow ? SNOW : mix(hex(pal.roof), 0x3b3f4d, 0.25),
  };
}

function tower(kit, S, h, pal, low) {
  const q = S.person, st = S.storey;
  // (the overview is handed the palette apart from h: the kind has to come out the same as the model's)
  const P = towerPlan(S, { ...h, pal }), { F, pf, front, kind, side, podium, blocks, bridge } = P;
  const C = colours(pal, h.snow);
  // (the lights go by the house and its kind, not its height: a storey added keeps the rest as they were)
  const v = h.variant ?? 0, seed = hash(v, TOWER_KINDS.indexOf(kind)) ^ (C.accent >>> 3);
  const N = neonStyle(h, neonSet(C.accent));
  const t = q * (low ? 0.034 : 0.02), tTop = q * (low ? 0.036 : 0.024);

  // ---- the podium: shop fronts, the door under its canopy, a neon line along its street edge, windows round the sides
  const PH = pf * st;
  kit.box(podium.w, PH, podium.d, { x: 0, y: PH / 2, z: podium.z }, C.podium, MAT.wall, UV.wall);
  kit.box(podium.w + q * 0.04, q * 0.08, podium.d + q * 0.04, { y: PH + q * 0.04, z: podium.z }, C.deck, MAT.plain, null, detail);
  // (a shop house's podium is its roof: neon all round; under a tower, along the street edge only)
  if (blocks.length) kit.glow(podium.w + q * 0.04, tTop, tTop, { y: PH + q * 0.085, z: front + q * 0.02 }, N.color, LIT_STRIP);
  else neonRing(kit, { ...podium, w: podium.w + q * 0.04, d: podium.d + q * 0.04 }, PH + q * 0.085, N.color, tTop);
  const doorW = S.door.w, shopW = Math.min(q * 1.15, podium.w / 2 - doorW / 2 - q * 0.36);
  const shopX = doorW / 2 + q * 0.2 + shopW / 2;
  let door;
  if (low) {
    kit.box(doorW, S.door.h, q * 0.04, { y: S.door.h / 2, z: front + q * 0.02 }, C.trim, MAT.plain);
    door = { w: doorW, h: S.door.h, z: front + q * 0.058, color: C.trim };
    if (shopW > q * 0.25) for (const s of [-1, 1]) kit.pane(shopW, q * 0.9, { x: s * shopX, y: q * 0.68, z: front + q * 0.012 }, 0xbfd4e0, 2);
    kit.box(doorW * 1.9, q * 0.07, q * 0.4, { y: S.door.h + q * 0.12, z: front + q * 0.2 }, C.trim, MAT.plain);
  } else {
    door = panelDoor(kit, S, front, C.trim, mix(C.podium, 0x8b9eb5, 0.3), 0x9ec4d6, false);
    // the canopy over the door: a thin slab on two hangers, lit along its edge
    const cy = S.door.h + q * 0.12, cw = doorW * 1.9;
    kit.box(cw, q * 0.07, q * 0.42, { y: cy, z: front + q * 0.21 }, C.trim, MAT.plain, null, detail);
    if (h.snow) kit.box(cw * 0.96, q * 0.03, q * 0.38, { y: cy + q * 0.05, z: front + q * 0.21 }, SNOW, MAT.plain, null, detail);
    kit.glow(cw * 0.94, q * 0.03, q * 0.03, { y: cy - q * 0.045, z: front + q * 0.41 }, N.next, LIT_STRIP);
    for (const s of [-1, 1]) kit.beam([s * cw * 0.42, cy, front + q * 0.36], [s * cw * 0.42, cy + q * 0.13, front + q * 0.01], q * 0.025, C.steel, MAT.plain, detail);
    if (shopW > q * 0.25) for (const s of [-1, 1]) {
      // a shop window each side: frame, warm glass, a sign board over it in its own neon
      const x = s * shopX;
      kit.box(shopW + q * 0.08, q * 1.0, q * 0.03, { x, y: q * 0.66, z: front + q * 0.005 }, C.trim, MAT.plain, null, detail);
      sashGlass(kit.pane(shopW, q * 0.9, { x, y: q * 0.66, z: front + q * 0.024 }, 0xbfd4e0, 2), s < 0 ? 0.08 : 0.3, 0.3, 0.3);
      kit.box(shopW * 0.92, q * 0.15, q * 0.06, { x, y: q * 1.3, z: front + q * 0.03 }, 0x1b1828, MAT.plain, null, detail);
      kit.pane(shopW * 0.78, q * 0.08, { x, y: q * 1.3, z: front + q * 0.062 }, s === side ? C.accent : C.neon2, LIT_STRIP);
    }
  }
  // (round the sides and back of the podium: its storeys' windows)
  ribbons(kit, S, { ...podium, n: pf, f0: 0 }, seed + 1, low, 0.3, (face, s) => face === 0 && s === 0);

  // ---- the tower blocks
  let top = PH + q * 0.08, crown = null;
  for (const [i, b] of blocks.entries()) {
    const H = b.n * st, bodyC = b.role === "twin" ? C.body2 : i % 2 ? mix(C.body, C.body2, 0.5) : C.body;
    prism(kit, b, b.y0, H, bodyC);
    // (the tower's storeys show three thin bands each: the fine banding of a night skyline; the
    // podium keeps one a storey, at the people's scale)
    ribbons(kit, S, b, seed + 7 * (i + 2), low, low ? 0.34 : 0.13, null, low ? 1 : 3);
    const edge = b.role === "twin" ? N.next : N.color;
    // (up one or both street corners, or none; the slab's one is the light slot up its face)
    const corners = N.corners === 2 ? [1, -1] : N.corners === 1 && kind !== "slab" ? [side] : [];
    neonCorners(kit, S, b, edge, t, corners);
    // the roof: a slab, neon round its edge (snow on it in the snow)
    const capY = b.y0 + H;
    prism(kit, b, capY, q * 0.09, C.roof, MAT.plain, detail, q * 0.025);
    neonRing(kit, { ...b, w: b.w + q * 0.05, d: b.d + q * 0.05, cut: b.cut ? b.cut + q * 0.01 : 0 }, capY + q * 0.09, edge, tTop, low);
    if (capY + q * 0.09 > top) { top = capY + q * 0.09; crown = b; }
  }

  // ---- what makes each kind its own
  const main = blocks[0];
  if (main) {
    const mtop = main.y0 + main.n * st + q * 0.09;
    if (kind === "slab") {
      // (its one street neon: a light slot up the face) a billboard standing on the roof
      if (N.corners === 1) kit.glow(t * 1.6, main.n * st, t, { x: main.x - side * main.w * 0.18, y: main.y0 + main.n * st / 2, z: main.z + main.d / 2 + t * 0.4 }, N.color, LIT_STRIP);
      const bw = Math.min(main.w * 0.55, q * 1.4), bh = q * (0.3 + 0.015 * F), bz = main.z + main.d * 0.32;
      if (!low) for (const s of [-1, 1]) kit.box(q * 0.05, q * 0.2, q * 0.05, { x: main.x + s * bw * 0.4, y: mtop + q * 0.1, z: bz }, C.steel, MAT.plain, null, detail);
      screen(kit, S, wallAt(main.x, mtop + q * 0.2 + bh / 2, bz, 0), bw, bh, dim(C.neon2, SCREEN_DIM), C.trim, low);
      const my = mast(kit, S, main.x - side * main.w * 0.36, mtop, main.z - main.d * 0.2, q * (0.4 + 0.03 * F), C.steel, low);
      top = Math.max(top, mtop + q * 0.24 + bh, my);
    } else if (kind === "setback") {
      // (each terrace has its roof slab and neon ring, snow on it in the snow) the top tier carries a lit lantern crown
      const c = crown ?? main, cy = c.y0 + c.n * st + q * 0.09, lw = c.w * 0.46, ld = c.d * 0.46, lh = q * 0.5;
      kit.box(lw, lh, ld, { x: c.x, y: cy + lh / 2, z: c.z }, C.body2, MAT.plain, null, detail);
      kit.glow(lw + q * 0.02, q * 0.05, ld + q * 0.02, { x: c.x, y: cy + lh * 0.62, z: c.z }, N.color, LIT_STRIP);
      top = Math.max(top, mast(kit, S, c.x + c.w * 0.12, cy + lh, c.z - c.d * 0.1, q * (0.5 + 0.05 * F), C.steel, low));
    } else if (kind === "twin") {
      const a = blocks[0], b = blocks[1];
      const ay = a.y0 + a.n * st + q * 0.09;
      if (!low) {
        // a helipad ring on the tall one, plant on the short one
        kit.part(T(new CircleGeometry(Math.min(a.w, a.d) * 0.34, 12), { x: a.x, y: ay + q * 0.005, z: a.z, rx: -Math.PI / 2 }), 0x2a2838, MAT.plain, null, detail);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) kit.glow(q * 0.06, q * 0.03, q * 0.06, { x: a.x + dx * Math.min(a.w, a.d) * 0.36, y: ay + q * 0.02, z: a.z + dz * Math.min(a.w, a.d) * 0.36 }, 0xffe08a, LIT_STRIP);
      }
      top = Math.max(top, mast(kit, S, a.x - side * a.w * 0.3, ay, a.z - a.d * 0.3, q * (0.35 + 0.04 * F), C.steel, low));
      if (b) acUnit(kit, S, b.x, b.y0 + b.n * st + q * 0.09, b.z, C.steel, C.trim, low);
    } else {
      // a stepped octagonal cap with a lit band, a needle spire
      const c = main, cy = mtop, cap = { ...c, w: c.w * 0.62, d: c.d * 0.62, cut: c.cut * 0.62 };
      const ch = q * (0.45 + 0.02 * F);
      prism(kit, cap, cy, ch, C.body2, MAT.plain, detail);
      if (!low) neonRing(kit, cap, cy + ch * 0.8, N.color, tTop);
      const sh = q * (0.7 + 0.07 * F);
      kit.part(T(new ConeGeometry(q * 0.07, sh, low ? 4 : 6), { x: c.x, y: cy + ch + sh / 2, z: c.z }), C.steel, MAT.plain, null, detail);
      kit.glow(q * 0.06, q * 0.06, q * 0.06, { x: c.x, y: cy + ch + sh * 0.55, z: c.z }, BEACON, LIT_BLINK);
      top = Math.max(top, cy + ch + sh);
    }
    // a blade sign on the street face (from three storeys), a big screen on a side (from six)
    if (F >= 3) {
      const sh = Math.min(main.n * st * 0.55, st * 2.1), sx = main.x + side * (main.w / 2 - q * 0.2);
      bladeSign(kit, S, sx, main.y0 + sh / 2 + q * 0.3, main.z + main.d / 2, sh, C.accent, C.trim, v, low);
    }
    if (F >= 6 && kind !== "twin") {
      const yaw = -side * Math.PI / 2, sw = Math.min(main.d * 0.66, q * 1.25), sH = Math.min(main.n * st * 0.4, st * 3.2);
      const wall = wallAt(main.x - side * main.w / 2, main.y0 + main.n * st * 0.62, main.z, yaw);
      screen(kit, S, wall, sw, sH, dim(C.neon2, SCREEN_DIM), C.trim, low);
    }
    // (a tower with no neon up its corners may carry a band or two of it across its street face)
    for (let k = 0; k < N.bands; k++) {
      kit.glow(main.w - 2 * main.cut, tTop, tTop, { x: main.x, y: main.y0 + main.n * st * [0.38, 0.72][k], z: main.z + main.d / 2 + tTop * 0.3 }, N.color, LIT_STRIP);
    }
  } else {
    // ---- a one-storey shop house: a roof billboard and plant instead of a tower
    const bw = Math.min(podium.w * 0.42, q * 1.1), bh = q * 0.32, bz = podium.z - podium.d * 0.1;
    if (!low) for (const s of [-1, 1]) kit.box(q * 0.05, q * 0.24, q * 0.05, { x: s * bw * 0.4, y: PH + q * 0.2, z: bz }, C.steel, MAT.plain, null, detail);
    screen(kit, S, wallAt(0, PH + q * 0.3 + bh / 2, bz, 0), bw, bh, dim(C.neon2, SCREEN_DIM), C.trim, low);
    acUnit(kit, S, -side * podium.w * 0.33, PH + q * 0.08, podium.z - podium.d * 0.22, C.steel, C.trim, low);
    top = Math.max(top, mast(kit, S, side * podium.w * 0.36, PH + q * 0.08, podium.z - podium.d * 0.3, q * 0.7, C.steel, low), PH + q * 0.3 + bh);
  }
  // ---- plant on the podium roof beside the tower
  if (main && !low) {
    const free = podium.w / 2 - (Math.abs(main.x) + main.w / 2), ax = main.x > 0 ? -1 : 1;
    if (kind === "twin") {
      const gap = podium.w - blocks.reduce((n, b) => n + b.w, 0) - q * 0.12;
      if (gap > q * 0.7) acUnit(kit, S, (blocks[0].x + blocks[1].x) / 2, PH + q * 0.08, podium.z - podium.d * 0.22, C.steel, C.trim, low);
    } else if (free > q * 0.75) acUnit(kit, S, ax * (podium.w / 2 - q * 0.42), PH + q * 0.08, podium.z - podium.d * 0.18, C.steel, C.trim, low);
  }

  // ---- the twin towers' skybridge
  if (bridge) {
    const b = bridge;
    kit.box(b.w, b.h * 0.22, b.d, { x: b.x, y: b.y0 + b.h * 0.11, z: b.z }, C.trim, MAT.plain, null, detail);
    kit.box(b.w, b.h * 0.12, b.d, { x: b.x, y: b.y0 + b.h * 0.94, z: b.z }, C.trim, MAT.plain, null, detail);
    for (const s of low ? [1] : [1, -1]) kit.pane(b.w, b.h * 0.6, { x: b.x, y: b.y0 + b.h * 0.52, z: b.z + s * b.d / 2, yaw: s > 0 ? 0 : Math.PI }, COOL, LIT_STRIP);
    if (!low) kit.box(b.w, b.h * 0.6, b.d * 0.9, { x: b.x, y: b.y0 + b.h * 0.52, z: b.z }, 0x2a3148, MAT.plain, null, detail);
    kit.glow(b.w, tTop, tTop, { x: b.x, y: b.y0, z: b.z + b.d / 2 }, N.color, LIT_STRIP);
  }

  const ay = S.door.h + q * 0.12;
  return { door, top, glow: [0, ay - q * 0.045, front + q * 0.41], chimney: null, kind };
}

export const cyberTower = (kit, S, h) => tower(kit, S, h, h.pal, false);
export const lowCyberTower = (kit, S, h, pal) => tower(kit, S, h, pal, true);

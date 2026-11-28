/**
 * 工业前哨 (frontier industrial outpost, docs/M3b-world.md §12): the home is a modular container
 * dormitory (corrugated modules on dark frames, staggered or split by the variant, steel walkways and a
 * switchback stair, AC units, numbers, solar and a water tank on the roof; parts in outpost-parts.js);
 * the plant's buildings are outpost-kit.js. Level 1 is a deployable container shelter. Also the 高原 outcrops and shrubs, and the outpost
 * extras: a relay tower with a blinking light, a conveyor whose crates move (movers).
 *
 * Same contracts as houses.js / extras.js.
 */
import { Color, SphereGeometry } from "three";
import { MAT, T, TAU, clamp01, lumpy, paint, tag } from "./geo.js";
import { UV } from "./kit.js";
import { LIT_STRIP } from "./guofeng.js";
import {
  AVIATION, BLINK, STRIP, WINDOW, acUnit, beacon, fromKit, hazard as hazardMM, kitColors, ladder, mix, onWall, railing, solarPanel, stair, statusLamp,
} from "./outpost-parts.js";

const C = (hex) => new Color(hex);
const mixHex = (a, b, t) => C(a).lerp(C(b), t).getHex();
const STEEL = 0x30353c, STEEL2 = 0x4a525c, YELLOW = 0xf2c230, HAZ_DARK = 0x262a2f, SOLAR = 0x24365a, CONCRETE = 0xb9bcbf;
/** glass that blinks (a beacon) */
export const LIT_BLINK = 5;

function vary(hex, rnd, k = 0.03) {
  const c = C(hex), hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(0.96, Math.max(0.04, hsl.l + (rnd() - 0.5) * 2 * k)));
  return c.getHex();
}

/** Yellow-and-black hazard stripes on a band w × h facing +Z at `at` (slanted bars). */
export function hazard(kit, w, h, at, accent = YELLOW, d = 0.0008) {
  kit.box(w, h, d, at, HAZ_DARK, MAT.plain, null, { hull: false });
  const n = Math.max(2, Math.round(w / (h * 1.6)));
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * step;
    const c = Math.cos(at.yaw ?? 0), s = Math.sin(at.yaw ?? 0);
    kit.box(step * 0.42, h * 1.05, d * 1.2, { x: (at.x ?? 0) + x * c, y: at.y, z: (at.z ?? 0) - x * s + Math.cos(at.yaw ?? 0) * 0.0002, yaw: at.yaw ?? 0, rz: 0 }, accent, MAT.plain, null, { hull: false });
  }
}

/** A status light: a tiny lamp in its own colour (always on), on a dark housing. */
export function statusLight(kit, at, col, blink = false, r = 0.0013) {
  kit.box(r * 2.6, r * 2.6, 0.0012, { ...at, z: (at.z ?? 0) - 0.0004 }, STEEL, MAT.plain, null, { hull: false });
  const g = new SphereGeometry(r, 8, 6);
  kit.glassGeo(g, at, col, blink ? LIT_BLINK : LIT_STRIP);
}

/** A tilted solar array on legs, its cells drawn as a light grid. */
export function solar(kit, w, d, at, tilt = 0.42) {
  kit.box(w, 0.0012, d, { ...at, rx: -tilt }, SOLAR, MAT.plain, null, { ink: 0x1a2440, w: 0.6 });
  const c = Math.cos(tilt), s = Math.sin(tilt);
  for (let i = 1; i < 4; i++) kit.box(0.0004, 0.0013, d, { x: (at.x ?? 0) - w / 2 + (i / 4) * w, y: at.y + 0.0002, z: at.z, rx: -tilt }, 0x8fa8d0, MAT.plain, null, { hull: false });
  kit.box(w, 0.0013, 0.0004, { x: at.x, y: at.y + 0.0002, z: at.z, rx: -tilt }, 0x8fa8d0, MAT.plain, null, { hull: false });
  for (const sx of [-1, 1]) kit.box(0.001, d * s * 0.5 + 0.004, 0.001, { x: (at.x ?? 0) + sx * w * 0.4, y: at.y - (d * s * 0.25 + 0.002), z: (at.z ?? 0) - d * c * 0.3 }, STEEL, MAT.plain, null, { hull: false });
}

/** An antenna mast with cross arms, a little dish, a blinking red beacon on top. Returns the light. */
export function antenna(kit, at, H, dish = true) {
  kit.cyl(0.0006, 0.0009, H, { x: at.x, y: at.y + H / 2, z: at.z }, STEEL2, 5, MAT.plain, null, { hull: false });
  for (const f of [0.55, 0.8]) kit.box(0.007 * (1.1 - f), 0.0006, 0.0006, { x: at.x, y: at.y + H * f, z: at.z }, STEEL2, MAT.plain, null, { hull: false });
  if (dish) {
    const d = new SphereGeometry(0.0034, 10, 5, 0, TAU, 0, Math.PI / 3);
    d.rotateX(-Math.PI / 2 + 0.4);
    T(d, { x: at.x, y: at.y + H * 0.42, z: (at.z ?? 0) + 0.0016 });
    kit.part(d, 0xe9ecef, MAT.plain, null, { hull: false });
  }
  kit.glassGeo(new SphereGeometry(0.0011, 6, 4), { x: at.x, y: at.y + H + 0.0008, z: at.z }, 0xff3b30, LIT_BLINK);
  return [at.x, at.y + H, at.z];
}

// ---------------------------------------------------------------- the home: a container dormitory

export const OUTPOST_SIZE = { w: 2.1, d: 1.75, roof: 0.55 };

/**
 * The dormitory's kinds, by h.variant % 3 (the stair's end flips every third house):
 *   gallery  走廊式  one long module a storey, a walkway along the front of each upper one
 *   stagger  错层式  the upper modules shifted left and right of each other
 *   split    拼箱式  two modules a storey in different colours, a smaller penthouse with a roof terrace
 */
export const DORM_KINDS = ["gallery", "stagger", "split"];

/**
 * The massing in millimetres, shared by the model and its overview: the modules (storey f, x0..x1,
 * z0..z1 from y0), the stair zone at one end (stairX), walkways g deep in front of the upper storeys.
 * The ground module fills the front line (the door at x = 0); the upper ones step back for the walkway.
 */
export function dormPlan(S, h) {
  const q = S.person * 1000, ST = S.storey * 1000;
  const F = Math.max(1, Math.min(12, Math.round(h.floors ?? 1)));
  const W = h.w * 1000, D = h.d * 1000;
  const v = Number.isFinite(h.variant) ? Math.abs(Math.round(h.variant)) : 0;
  const kind = DORM_KINDS[v % 3], side = Math.floor(v / 3) % 2 ? -1 : 1;
  const sw = F >= 2 ? Math.min(0.36 * q, W * 0.18) : 0, g = 0.3 * q;
  // (the modules keep m off the lot's sides: the air conditioner and the ladder on their end walls stay on the lot)
  const m = 0.12 * q, ends = F >= 2 ? sw : m;
  const zx0 = side > 0 ? -W / 2 + m : -W / 2 + ends, zx1 = side > 0 ? W / 2 - ends : W / 2 - m, zw = zx1 - zx0;
  const mods = [];
  for (let f = 0; f < F; f++) {
    // (the back wall stands 0.9 in from the lot's back line: its window and frame stay on the lot)
    const y0 = f * ST, z0 = -D / 2 + 0.9, z1 = f ? D / 2 - g : D / 2;
    if (f === 0 && F === 1 && kind !== "gallery") {
      // one storey: the door module and a second one at the stair's end — a lower store set back
      // (stagger) or a narrow utility module flush with it in another colour (split)
      const dw = S.door.w * 1000, cut = side > 0 ? Math.max(dw / 2 + 3.4, zx0 + zw * 0.72) : Math.min(-dw / 2 - 3.4, zx1 - zw * 0.72);
      const main = side > 0 ? { x0: zx0, x1: cut } : { x0: cut, x1: zx1 }, rest = side > 0 ? { x0: cut + 0.8, x1: zx1 } : { x0: zx0, x1: cut - 0.8 };
      mods.push({ f, i: 0, ...main, z0, z1, y0 });
      mods.push(kind === "stagger" ? { f, i: 1, ...rest, z0, z1: D / 2 - g, y0, h: ST * 0.72 } : { f, i: 1, ...rest, z0, z1, y0 });
    } else if (f === 0 || kind === "gallery") mods.push({ f, i: 0, x0: zx0, x1: zx1, z0, z1, y0 });
    else if (kind === "stagger") {
      const dl = zw * 0.16, s = f % 2 ? 1 : -1;
      mods.push({ f, i: 0, x0: s > 0 ? zx0 + dl : zx0, x1: s > 0 ? zx1 : zx1 - dl, z0, z1, y0 });
    } else {
      const cut = zx0 + zw * (side > 0 ? 0.56 : 0.44);
      const a = { f, i: 0, x0: zx0, x1: cut - 0.5, z0, z1, y0 }, b = { f, i: 1, x0: cut + 0.5, x1: zx1, z0, z1, y0 };
      // (the penthouse keeps the half away from the stair; the other half is its roof terrace)
      if (f < F - 1) mods.push(a, b);
      else mods.push(side > 0 ? a : b);
    }
  }
  const stairX = side > 0 ? [W / 2 - sw, W / 2] : [-W / 2, -W / 2 + sw];
  return { q, ST, F, W, D, v, kind, side, sw, g, zx0, zx1, mods, stairX };
}

/** A module's cladding colour from the palette (the overview takes the same). */
function dormColor(P, c, m) {
  if (P.kind === "gallery") return m.f % 2 ? c.cladAlt : c.clad;
  return [c.clad, c.cladAlt, c.cladWarm][(m.f + m.i * 2 + P.v) % 3];
}

/** A framed window on a wall facing yaw: the frame, the pane (lit at night), a mullion (26 triangles). */
function dormWindow(K, c, x, y, z, yaw, w, h) {
  const [fx, fz] = onWall(x, z, yaw, 0, 0.2), [px, pz] = onWall(x, z, yaw, 0, 0.5), [mx, mz] = onWall(x, z, yaw, 0, 0.62);
  K.box(w + 1.4, h + 1.4, 0.4, fx, y, fz, c.trim, { ry: yaw, hull: false });
  K.pane(w, h, px, y, pz, yaw, c.glass, WINDOW);
  K.box(0.5, h, 0.3, mx, y, mz, c.trim, { ry: yaw, hull: false });
}

/** A people-high steel door in the front wall (z the wall): frame, leaf, a small pane, the handle bar. */
function dormDoor(K, c, x, y0, z, dw, dh, col) {
  K.box(dw + 2.4, dh + 1.4, 0.5, x, y0 + (dh + 1.4) / 2, z + 0.25, c.trim, { hull: false });
  K.box(dw, dh, 0.4, x, y0 + dh / 2, z + 0.55, col, { hull: false });
  K.pane(dw * 0.42, dh * 0.2, x - dw * 0.12, y0 + dh * 0.74, z + 0.8, 0, c.glass, WINDOW);
  K.box(0.5, dh * 0.42, 0.3, x + dw * 0.3, y0 + dh * 0.5, z + 0.85, c.trim, { hull: false });
}

/**
 * 工业前哨住宅 — a modular container dormitory: corrugated modules on dark frames stacked (straight,
 * staggered or split, by the variant), steel walkways with yellow rails along the upper storeys, a
 * switchback steel stair at one end, air-conditioner units, numbered modules, solar panels and a
 * water tank on the roof, an antenna with a blinking light. The door is in the middle of the front
 * wall; everything stays on the lot except the door canopy.
 */
export function outpost(kit, S, h) {
  const P = dormPlan(S, h), { q, ST, F, W, D, kind, side, sw, g, mods, stairX, v } = P;
  const K = fromKit(kit), c = kitColors(h.pal, h.snow);
  const dw = S.door.w * 1000, dh = S.door.h * 1000, sill = S.sill * 1000, wh = S.win.h * 1000, ww = 0.6 * q;
  const fz = D / 2, doorC = mix(c.clad, c.steel, 0.45);
  const flat = { hull: false };
  // the modules: corrugated box, the frame (skid, top rail, corner posts), windows, a door, the number
  for (const m of mods) {
    const w = m.x1 - m.x0, dep = m.z1 - m.z0, x = (m.x0 + m.x1) / 2, z = (m.z0 + m.z1) / 2, y0 = m.y0, H = m.h ?? ST;
    K.box(w, H - 0.8, dep, x, y0 + H / 2, z, dormColor(P, c, m), K.ribbed);
    K.box(w + 0.4, 1.2, dep + 0.4, x, y0 + 0.6, z, c.trim, flat);
    K.box(w + 0.4, 1, dep + 0.4, x, y0 + H - 0.5, z, c.trim, flat);
    const posts = m.f ? [[-1, 1], [1, 1]] : [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const [sx, sz] of posts) K.box(1.4, H - 2.2, 1.4, x + sx * (w / 2 - 0.5), y0 + H / 2, z + sz * (dep / 2 - 0.5), c.trim, flat);
    const wy = y0 + sill + wh / 2;
    if (m.f === 0 && m.i) {
      // the one-storey house's second module: a louvred store, or a utility module with a small window
      if (m.h) K.box(Math.min(w - 4, 10), 7, 0.3, x, y0 + H * 0.5, m.z1 + 0.15, c.dark, { ...K.slatted, ...flat });
      else dormWindow(K, c, x, wy + 4, m.z1, 0, Math.min(ww * 0.6, w - 6), wh * 0.6);
      hazardMM(K, c, w - 3, 2.4, x, 2.6, m.z1 + 0.3, 0, 2);
      continue;
    }
    if (m.f === 0) continue;
    // an upper module: its door onto the walkway, a window beside it when there is room
    const left = (m.f + v) % 2 === 0, room = w >= dw + ww + 12;
    const xd = room ? m.x0 + w * (left ? 0.28 : 0.72) : x, xw = m.x0 + w * (left ? 0.72 : 0.28);
    if (w >= dw + 6) dormDoor(K, c, xd, y0, m.z1, dw, dh, doorC);
    else dormWindow(K, c, x, wy, m.z1, 0, Math.min(ww, w - 6), wh);
    if (room) dormWindow(K, c, xw, wy, m.z1, 0, ww, wh);
    dormWindow(K, c, x, wy, m.z0, Math.PI, Math.min(ww, w - 6), wh * 0.8);
    K.box(6, 4, 0.3, m.x0 + 5, y0 + ST - 5.5, m.z1 + 0.2, c.accent, flat);
    K.box(2, 2.8, 0.2, m.x0 + 6.2, y0 + ST - 5.5, m.z1 + 0.4, c.dark, flat);
    if ((m.f + m.i) % 2) acUnit(K, c, room ? (xd + xw) / 2 : m.x0 + 5, y0 + ST - 14, m.z1, 0, 0.85);
  }
  // the ground module's front: the door in the middle, windows either side, striped kick plates
  const g0 = mods[0];
  dormDoor(K, c, 0, 0, fz, dw, dh, doorC);
  K.box(dw + 9, 0.8, 6.4, 0, dh + 3.4, fz + 3.2, c.top(c.steel), { rx: 0.12 });
  K.glow(dw + 4, 0.4, 0.4, 0, dh + 2.6, fz + 6, c.flood, STRIP);
  statusLamp(K, c, dw / 2 + 3.2, dh * 0.62, fz + 0.4);
  K.box(dw + 6, 1, 3, 0, 0.5, fz + 1.5, c.concrete, flat);
  for (const s of [-1, 1]) {
    const a = s < 0 ? g0.x0 + 1.6 : dw / 2 + 1.6, b = s < 0 ? -dw / 2 - 1.6 : g0.x1 - 1.6;
    if (b - a > 8) hazardMM(K, c, b - a, 2.4, (a + b) / 2, 2.6, fz + 0.3, 0, 3);
    const room = b - a - 3;
    if (room >= 12) dormWindow(K, c, (a + b) / 2, sill + wh / 2, fz, 0, Math.min(ww, room), wh);
  }
  K.box(7, 4.4, 0.3, g0.x0 + 6, ST - 7, fz + 0.2, c.accent, flat);
  K.box(2.2, 3, 0.2, g0.x0 + 7.2, ST - 7, fz + 0.4, c.dark, flat);
  // its far side: a window and the air conditioner; its back: a window
  const sideX = side > 0 ? g0.x0 : g0.x1, sideYaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  dormWindow(K, c, sideX, sill + wh / 2, -D * 0.12, sideYaw, ww * 0.8, wh);
  acUnit(K, c, sideX, ST * 0.3, D * 0.22, sideYaw, 0.9);
  dormWindow(K, c, (g0.x0 + g0.x1) / 2, sill + wh / 2, g0.z0, Math.PI, ww, wh * 0.8);
  // the walkways: a steel deck at each upper storey across the whole front, its rail and a light strip
  for (let f = 1; f < F; f++) {
    const y = f * ST;
    K.box(W, 0.8, g, 0, y - 0.4, fz - g / 2, c.steel);
    railing(K, c, [-W / 2 + 0.4, y, fz - 0.4], [W / 2 - 0.4, y, fz - 0.4], 0.55 * q, 3);
    K.glow(W * 0.8, 0.4, 0.4, 0, y - 1.1, fz - 0.35, c.flood, STRIP);
    if (f >= 2) for (const s of [-1, 1]) K.box(0.9, ST - 0.8, 0.9, s * (W / 2 - 0.6), y - ST / 2, fz - 0.6, c.steel, flat);
  }
  // the switchback stair: up the outer lane to a back landing, back up the inner lane to the walkway
  if (F >= 2) {
    const [sx0, sx1] = stairX, lane = (sw - 0.6) / 2, Lb = 0.22 * q;
    const outer = side > 0 ? sx1 - 0.3 - lane / 2 : sx0 + 0.3 + lane / 2, inner = side > 0 ? sx0 + 0.3 + lane / 2 : sx1 - 0.3 - lane / 2;
    const zFront = fz - g, zBack = -fz + Lb;
    for (let f = 0; f < F - 1; f++) {
      const y0 = f * ST, ym = y0 + ST / 2;
      stair(K, c, [outer, f ? y0 : 1.3, f ? zFront : fz - 1.5], [outer, ym, zBack], lane, 3, { rail: side, railH: 0.55 * q });
      K.box(sw, 0.8, Lb, (sx0 + sx1) / 2, ym - 0.4, -fz + Lb / 2, c.steel, flat);
      stair(K, c, [inner, ym, zBack], [inner, y0 + ST, zFront], lane, 3, { rail: 0 });
    }
  }
  // the roof: a slab on every exposed top (the split's terrace gets a rail), then the gear on the top module
  const top = mods.filter((m) => m.f === F - 1);
  if (kind === "split" && F >= 2) {
    const below = mods.find((m) => m.f === F - 2 && !top.some((t) => Math.abs(t.x0 - m.x0) < 1e-6));
    if (below) {
      const w = below.x1 - below.x0, x = (below.x0 + below.x1) / 2;
      K.box(w - 0.6, 0.6, below.z1 - below.z0 - 0.6, x, below.y0 + ST + 0.3, (below.z0 + below.z1) / 2, c.top(c.roof), flat);
      railing(K, c, [below.x0 + 0.6, below.y0 + ST + 0.6, below.z1 - 0.6], [below.x1 - 0.6, below.y0 + ST + 0.6, below.z1 - 0.6], 0.55 * q, 2);
    }
  }
  const m = top[0], tw = m.x1 - m.x0, td = m.z1 - m.z0, tx = (m.x0 + m.x1) / 2, tz = (m.z0 + m.z1) / 2, roofY = F * ST;
  for (const t of top) K.box(t.x1 - t.x0 - 0.6, 0.6, t.z1 - t.z0 - 0.6, (t.x0 + t.x1) / 2, t.y0 + (t.h ?? ST) + 0.3, (t.z0 + t.z1) / 2, c.top(c.roof), flat);
  const sgn = side > 0 ? -1 : 1;
  solarPanel(K, c, tw * 0.34, td * 0.36, tx + sgn * tw * 0.22, roofY + 0.6, tz + td * 0.08);
  if (tw > 2.2 * q || kind !== "split") solarPanel(K, c, tw * 0.26, td * 0.36, tx - sgn * tw * 0.06, roofY + 0.6, tz + td * 0.08);
  const kx = tx - sgn * tw * 0.33, kz = tz - td * 0.22;
  if (kind === "stagger") acUnit(K, c, kx, roofY + 3.6, kz - 2, 0, 0.9);
  else {
    K.box(9, 1.6, 9, kx, roofY + 1.4, kz, c.steel, flat);
    K.cyl(4.2, 4.2, 8, kx, roofY + 6.2, kz, mix(c.alu, c.accent, 0.15), { seg: 10 });
    K.cone(4.4, 1.4, kx, roofY + 10.9, kz, c.top(c.alu), { seg: 10, open: true });
  }
  const vx = tx + sgn * tw * 0.38, vz = tz - td * 0.3;
  K.cyl(1.3, 1.3, 9, vx, roofY + 4.5, vz, c.steel, { seg: 6, ...flat });
  K.cone(2, 1.4, vx, roofY + 9.7, vz, c.dark, { seg: 6, ...flat });
  const ax = m.x0 + (sgn < 0 ? 2.2 : tw - 2.2), az = m.z0 + 2.2, aH = 0.62 * q + 0.08 * q * F;
  K.cyl(0.35, 0.5, aH, ax, roofY + aH / 2, az, c.steel, { seg: 4, ...flat });
  for (const f of [0.55, 0.8]) K.box(4 * (1.1 - f), 0.4, 0.4, ax, roofY + aH * f, az, c.steel, flat);
  beacon(K, c, ax, roofY + aH + 0.9, az, 0.8);
  // a ladder to the roof: by the top walkway's end, or up the side of a single storey
  if (F >= 2) {
    const lx = side > 0 ? Math.max(...top.map((t) => t.x1)) : Math.min(...top.map((t) => t.x0));
    ladder(K, c, lx, fz - g - 2.4, (F - 1) * ST, roofY + 2, side > 0 ? Math.PI / 2 : -Math.PI / 2, 2.2);
  } else ladder(K, c, side > 0 ? g0.x0 + 5 : g0.x1 - 5, g0.z0, 0.6, roofY + 2, Math.PI, 2.2);
  const mm = (p) => p.map((k) => k / 1000);
  return {
    chimney: mm([vx, roofY + 10.4, vz]),
    glow: mm([dw / 2 + 3.2, dh * 0.62, fz + 0.8]),
    door: { z: (fz + 0.75) / 1000, w: S.door.w, h: S.door.h, color: doorC },
    top: (roofY + aH + 1.7) / 1000,
    kind,
  };
}

/** Footprint of the level-1 container shelter. */
export const shelterSize = (S) => ({ w: S.tent.w * 1.45, d: S.tent.w * 1.02, h: S.person * 1.9 });

/** Level 1: a deployable container shelter — ribbed steel box, striped door, a fold-out awning, a panel and an antenna. */
export function outpostShelter(kit, S, h) {
  const { pal, rnd, snow } = h;
  const { w: W, d: D } = shelterSize(S);
  const q = S.person, H = q * 1.52, fz = D / 2, dw = S.door.w, dh = S.door.h;
  const body = vary(pal.wall ?? 0xe9ecef, rnd, 0.02), accent = pal.accent ?? YELLOW;
  kit.box(W + 0.004, 0.003, D + 0.004, { y: 0.0015 }, STEEL, MAT.plain, null, { ink: STEEL, w: 0.6 });
  kit.box(W, H, D, { y: 0.003 + H / 2 }, body, MAT.wall, UV.wall, { ink: mixHex(body, 0x5a6070, 0.6), lines: true });
  // the ribs of a container (sides and back), its corner castings
  for (const [len, yaw, off] of [[D, Math.PI / 2, W / 2], [D, -Math.PI / 2, W / 2], [W, Math.PI, D / 2]]) {
    const n = Math.round(len / 0.005);
    for (let i = 1; i < n; i++) {
      const t = -len / 2 + (i / n) * len;
      const x = Math.sin(yaw) * (off + 0.0004) + Math.cos(yaw) * t, z = Math.cos(yaw) * (off + 0.0004) - Math.sin(yaw) * t;
      kit.box(0.0011, H - 0.004, 0.0011, { x, y: 0.003 + H / 2, z, yaw }, mixHex(body, 0x5a6070, 0.25), MAT.plain, null, { hull: false });
    }
  }
  for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) kit.box(0.0034, 0.0034, 0.0034, { x: sx * (W / 2 - 0.0012), y: 0.003 + (sy ? H - 0.0017 : 0.0017), z: sz * (D / 2 - 0.0012) }, STEEL, MAT.plain, null, { hull: false });
  // the door in a hazard frame, a little window, the awning on struts
  kit.box(dw + 0.0044, dh + 0.003, 0.0012, { y: (dh + 0.003) / 2 + 0.002, z: fz + 0.0006 }, HAZ_DARK, MAT.plain, null, { hull: false });
  hazard(kit, dw + 0.0044, 0.0018, { y: dh + 0.0036, z: fz + 0.0012 }, accent);
  kit.box(dw, dh, 0.0012, { y: dh / 2 + 0.002, z: fz + 0.0014 }, mixHex(body, 0x9aa3ad, 0.4), MAT.plain, null, { hull: false });
  kit.pane(0.0086, 0.0052, { x: dw / 2 + 0.0092, y: S.sill + 0.006, z: fz + 0.0008 }, 0x8fc4d6, 1);
  kit.box(0.0102, 0.0068, 0.0008, { x: dw / 2 + 0.0092, y: S.sill + 0.006, z: fz + 0.0004 }, STEEL, MAT.plain, null, { hull: false });
  kit.box(W * 0.86, 0.0012, 0.012, { y: dh + 0.0078, z: fz + 0.006, rx: 0.16 }, snow ? 0xf4f8fd : accent, MAT.plain, null, { ink: mixHex(accent, 0x000000, 0.4), w: 0.6 });
  for (const s of [-1, 1]) kit.beam([s * W * 0.4, dh * 0.62, fz + 0.0004], [s * W * 0.4, dh + 0.0072, fz + 0.0115], 0.0008, STEEL, MAT.plain, { hull: false });
  kit.glow(W * 0.6, 0.0006, 0.0006, { y: dh + 0.0066, z: fz + 0.0112 }, mixHex(accent, 0xffffff, 0.35), LIT_STRIP);
  statusLight(kit, { x: -(dw / 2 + 0.0058), y: dh * 0.7, z: fz + 0.0012 }, 0x4cff9a);
  // on the roof: a solar panel, an antenna with its beacon
  solar(kit, W * 0.42, D * 0.5, { x: -W * 0.16, y: H + 0.009, z: 0 });
  antenna(kit, { x: W * 0.34, y: H + 0.003, z: -D * 0.25 }, q * 0.9, false);
  return { chimney: null, glow: [dw / 2 + 0.0092, S.sill + 0.006, fz + 0.002], door: { z: fz + 0.0014, w: dw, h: dh, color: 0x3a3f46, tent: true }, top: H + q * 0.9 + 0.003 };
}

/** Overview of the dormitory: the same modules as boxes with a lit window band, the walkways, the stair, the roof gear. */
export function lowOutpost(kit, S, h, pal) {
  const P = dormPlan(S, h), { ST, F, W, D, g, mods, stairX, side } = P;
  const K = fromKit(kit), c = kitColors(pal, h.snow), fz = D / 2;
  for (const m of mods) {
    const w = m.x1 - m.x0, dep = m.z1 - m.z0, x = (m.x0 + m.x1) / 2, H = m.h ?? ST;
    K.box(w, H, dep, x, m.y0 + H / 2, (m.z0 + m.z1) / 2, dormColor(P, c, m));
    if (!m.h) K.pane(w * 0.7, S.win.h * 1000, x, m.y0 + (S.sill + S.win.h / 2) * 1000, m.z1 + 0.6, 0, c.glass, WINDOW);
  }
  for (let f = 1; f < F; f++) K.box(W, 1.2, g, 0, f * ST - 0.6, fz - g / 2, c.steel);
  if (F >= 2) for (let f = 0; f < F - 1; f++) K.bar([(stairX[0] + stairX[1]) / 2, f * ST + 0.8, fz - g], [(stairX[0] + stairX[1]) / 2, (f + 1) * ST, -fz + 8], stairX[1] - stairX[0], 1.2, c.steel);
  const top = mods.filter((m) => m.f === F - 1), m = top[0], roofY = F * ST;
  for (const t of top) K.box(t.x1 - t.x0 + 0.4, 1.2, t.z1 - t.z0 + 0.4, (t.x0 + t.x1) / 2, t.y0 + (t.h ?? ST) + 0.6, (t.z0 + t.z1) / 2, c.top(c.roof));
  const tw = m.x1 - m.x0, tx = (m.x0 + m.x1) / 2, sgn = side > 0 ? -1 : 1;
  K.box(tw * 0.4, 0.8, (m.z1 - m.z0) * 0.36, tx + sgn * tw * 0.18, roofY + 3, (m.z0 + m.z1) / 2, 0x24365a, { rx: -0.38 });
  const aH = 0.62 * P.q + 0.08 * P.q * F;
  K.box(0.8, aH, 0.8, m.x0 + (sgn < 0 ? 2.2 : tw - 2.2), roofY + aH / 2, m.z0 + 2.2, c.steel);
  K.bulb(1, m.x0 + (sgn < 0 ? 2.2 : tw - 2.2), roofY + aH + 0.9, m.z0 + 2.2, AVIATION, BLINK);
  K.box(S.door.w * 1000, S.door.h * 1000, 0.6, 0, S.door.h * 500, fz + 0.3, mix(c.clad, c.steel, 0.45));
}

/** Overview of the container shelter. */
export function lowShelter(kit, S, h, pal) {
  const { w: W, d: D } = shelterSize(S);
  const H = S.person * 1.52;
  kit.box(W, H, D, { y: 0.003 + H / 2 }, pal.wall ?? 0xe9ecef, MAT.wall);
  kit.box(W * 0.86, 0.0012, 0.012, { y: S.door.h + 0.0078, z: D / 2 + 0.006 }, h.snow ? 0xf4f8fd : pal.accent ?? YELLOW, MAT.plain);
  kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: D / 2 + 0.001 }, 0x3a3f46, MAT.plain);
}

// ---------------------------------------------------------------- extras

/** 中继塔: a four-legged lattice tower, braced, with platforms, an antenna array and a blinking red light. Returns the light. */
export function relayTower(kit, S, { low = false, accent = YELLOW } = {}) {
  const q = S.person, H = q * 3.6, B = q * 0.34, Tp = q * 0.09;
  // the concrete pad, a hazard band round it
  kit.box(B * 2.6, 0.003, B * 2.6, { y: 0.0015 }, CONCRETE, MAT.stone, UV.stone, { ink: 0x8a8d92, w: 0.6 });
  if (!low) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) hazard(kit, B * 2.2, 0.0016, { x: Math.sin(yaw) * B * 1.31, y: 0.0016, z: Math.cos(yaw) * B * 1.31, yaw }, accent);
  const leg = (sx, sz, t) => [sx * (B + (Tp - B) * t), 0.003 + H * t, sz * (B + (Tp - B) * t)];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) kit.beam(leg(sx, sz, 0), leg(sx, sz, 1), low ? 0.0014 : 0.0012, 0xd8dadd, MAT.plain, { hull: low ? false : undefined, w: 0.5 });
  if (!low) {
    const levels = 7;
    for (let i = 0; i < levels; i++) {
      const t0 = i / levels, t1 = (i + 1) / levels;
      for (let k = 0; k < 4; k++) {
        const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
        // a horizontal and a cross brace on each face
        kit.beam(leg(ax, az, t1), leg(bx, bz, t1), 0.0006, i % 2 ? 0xd8dadd : 0xd23c2c, MAT.plain, { hull: false });
        kit.beam(leg(ax, az, t0), leg(bx, bz, t1), 0.0005, 0xb9bcc2, MAT.plain, { hull: false });
      }
    }
    // a platform two thirds up with a rail, the antenna array at the top
    const pt = 0.68, pw = (B + (Tp - B) * pt) * 2 + 0.008;
    kit.box(pw, 0.0009, pw, { y: 0.003 + H * pt }, STEEL2, MAT.plain, null, { hull: false });
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) kit.box(pw, 0.0007, 0.0007, { x: Math.sin(yaw) * pw / 2, y: 0.003 + H * pt + 0.006, z: Math.cos(yaw) * pw / 2, yaw }, accent, MAT.plain, null, { hull: false });
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      kit.box(0.0014, 0.012, 0.0024, { x: Math.cos(a) * 0.004, y: 0.003 + H * 0.92, z: Math.sin(a) * 0.004, yaw: -a }, 0xe9ecef, MAT.plain, null, { hull: false });
    }
    const d = new SphereGeometry(0.0062, 12, 6, 0, TAU, 0, Math.PI / 3);
    d.rotateX(-Math.PI / 2 + 0.25);
    T(d, { y: 0.003 + H * 0.78, z: 0.0052 });
    kit.part(d, 0xf2f3f5, MAT.plain, null, { ink: 0x8a8d92, w: 0.5 });
    // a little equipment cabinet at the foot with its status light
    kit.box(0.009, 0.011, 0.006, { x: B * 1.05, y: 0.0085, z: -B * 0.4 }, 0xe2e5e8, MAT.wall, UV.wall, { ink: 0x8a8d92, w: 0.5 });
    statusLight(kit, { x: B * 1.05, y: 0.0115, z: -B * 0.4 + 0.0032 }, 0x4cff9a);
  }
  kit.cyl(0.0005, 0.0007, q * 0.5, { y: 0.003 + H + q * 0.25 }, STEEL2, 4, MAT.plain, null, { hull: false });
  kit.glassGeo(new SphereGeometry(0.0018, 8, 6), { y: 0.003 + H + q * 0.5 + 0.001 }, 0xff3b30, LIT_BLINK);
  return [0, 0.003 + H + q * 0.5, 0];
}

/** One end of the conveyor: a machine box with a hopper, a hazard band, a status light. */
function machine(kit, at, yaw, accent, low) {
  const w = 0.016, h = 0.019, d = 0.015;
  kit.box(w, h, d, { ...at, y: h / 2, yaw }, 0xdfe2e6, MAT.wall, UV.wall, { ink: 0x6a7280, w: 0.6, lines: !low });
  kit.box(w + 0.0016, 0.0024, d + 0.0016, { ...at, y: 0.0012, yaw }, STEEL, MAT.plain, null, { hull: false });
  if (low) return;
  hazard(kit, w * 0.9, 0.0016, { x: at.x + Math.sin(yaw) * (d / 2 + 0.0004), y: h - 0.003, z: at.z + Math.cos(yaw) * (d / 2 + 0.0004), yaw }, accent);
  kit.cyl(0.004, 0.0024, 0.005, { ...at, y: h + 0.0025 }, STEEL2, 8, MAT.plain, null, { hull: false });
  statusLight(kit, { x: at.x + Math.sin(yaw) * (d / 2 + 0.0006) + Math.cos(yaw) * 0.005, y: h * 0.55, z: at.z + Math.cos(yaw) * (d / 2 + 0.0006) - Math.sin(yaw) * 0.005, yaw }, 0x4cff9a);
}

/**
 * 传送带: two machines and a belt between them along local x (from −L/2 to L/2), on legs. The crates
 * riding it are movers (returned: the belt's ends, island-local after the flush, and how many).
 */
export function conveyor(kit, S, { low = false, accent = YELLOW } = {}) {
  const L = 0.054, beltY = 0.0085, bw = 0.0082;
  machine(kit, { x: -L / 2, z: 0 }, Math.PI / 2, accent, low);
  machine(kit, { x: L / 2, z: 0 }, -Math.PI / 2, accent, low);
  const len = L - 0.014;
  kit.box(len, 0.0016, bw, { y: beltY }, 0x2c3036, MAT.plain, null, { ink: STEEL, w: 0.6 });
  if (!low) {
    for (const s of [-1, 1]) kit.box(len, 0.0024, 0.0009, { y: beltY + 0.0006, z: s * (bw / 2 + 0.0004) }, accent, MAT.plain, null, { hull: false });
    const n = 5;
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + ((i + 0.5) / n) * len;
      for (const s of [-1, 1]) kit.box(0.0011, beltY, 0.0011, { x, y: beltY / 2, z: s * (bw / 2 - 0.0004) }, STEEL2, MAT.plain, null, { hull: false });
    }
    for (let i = 0; i <= 10; i++) kit.cyl(0.0007, 0.0007, bw, { x: -len / 2 + (i / 10) * len, y: beltY - 0.0011, rx: Math.PI / 2 }, 0x8a929c, 6, MAT.plain, null, { hull: false });
    kit.glow(len * 0.9, 0.0006, 0.0006, { y: beltY - 0.0024, z: bw / 2 + 0.0006 }, accent, LIT_STRIP);
  }
  return { from: [-len / 2, beltY + 0.0008 + 0.0026, 0], to: [len / 2, beltY + 0.0008 + 0.0026, 0], n: 4 };
}

// ---------------------------------------------------------------- 高原 ground

/** A rock outcrop: a few big grey boulders, partly sunk, painted as rock strata. */
export function outcrop(kit, rnd, rad, { low = false } = {}) {
  const n = low ? 2 : 2 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const r = rad * (i ? 0.45 + rnd() * 0.3 : 0.75);
    const a = rnd() * TAU, d = i ? rad * (0.3 + rnd() * 0.4) : 0;
    const g = lumpy(rnd, r, low ? 0 : 1, 6, 0.36);
    g.scale(1.15, 0.85 + rnd() * 0.55, 0.9);
    g.rotateY(rnd() * TAU);
    g.translate(Math.cos(a) * d, r * 0.25, Math.sin(a) * d);
    paint(g, 0xffffff);
    tag(g, MAT.rock);
    kit.add(g, { ink: 0x6a6e78, w: 0.9 });
  }
}

/** A hardy shrub: two or three dark olive lumps, no trunk. */
export function shrub(kit, rnd, t, { S, low }) {
  const ts = (S.tree.h / 0.038) * t.s;
  const cb = C(0x4f7044), ct = C(0x9aae66);
  const n = low ? 1 : 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const r = (0.0058 + rnd() * 0.003) * ts * (i ? 0.75 : 1);
    const a = rnd() * TAU, d = i ? 0.004 * ts : 0;
    const g = lumpy(rnd, r, low ? 0 : 1, 6, 0.26);
    g.scale(1.2, 0.8, 1.2);
    g.translate(Math.cos(a) * d, r * 0.62, Math.sin(a) * d);
    paint(g, (x, y, z, o) => o.copy(cb).lerp(ct, clamp01(0.3 + y / (0.012 * ts))));
    tag(g, MAT.leaf);
    kit.add(g, { ink: 0x3a5434, w: 0.8 });
  }
  if (!low && rnd() < 0.5) for (let k = 0; k < 3; k++) {
    const f = new SphereGeometry(0.0007, 5, 3);
    T(f, { x: (rnd() - 0.5) * 0.008 * ts, y: 0.009 * ts + rnd() * 0.002, z: (rnd() - 0.5) * 0.008 * ts });
    kit.part(f, rnd() < 0.5 ? 0xb58fd6 : 0xf2f0f6, MAT.plain, null, { hull: false });
  }
}

/** The crate a conveyor carries (a mover part): a small wooden crate with a stencil. */
export function crateParts(kit) {
  kit.box(0.0052, 0.0046, 0.0052, { y: 0 }, 0xc98f4a, MAT.wood, (x, y, z) => [x + z, y * 3], { ink: 0x7a5228, w: 0.6 });
  for (const s of [-1, 1]) kit.box(0.0055, 0.0008, 0.0055, { y: s * 0.0016 }, 0x8a5a2a, MAT.plain, null, { hull: false });
  kit.box(0.002, 0.0014, 0.0003, { y: 0, z: 0.0027 }, YELLOW, MAT.plain, null, { hull: false });
}


/** Research residences: terraced white galleries and a round glazed lab under a ribbed instrument dome. */
import { SphereGeometry } from "three";
import { MAT, T, TAU } from "./geo.js";
import { UV } from "./kit.js";
import { antenna } from "./outpost.js";
import { detail, mix, panelDoor, sashGlass, solidProfile, wallAt, windowBank } from "./house-parts.js";

export const RESEARCH_SIZE = { w: 2.50, d: 1.85, roof: 0.64 };
export const fieldStationSize = S => ({ w: 2.20 * S.person, d: 1.85 * S.person, h: 1.91 * S.person });

/** Round the plan corners, keeping long straight surfaces for glazing. */
function gallerySlab(kit, w, h, d, r, x, y, z, color, low) {
  const outline = [], corners = [[w / 2 - r, -d / 2 + r, -Math.PI / 2], [w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI]];
  const n = low ? 1 : 3;
  for (const [cx, cy, start] of corners) for (let i = 0; i <= n; i++) {
    const a = start + i * Math.PI / (2 * n);
    outline.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  solidProfile(kit, outline, h, { x, y, z, rx: -Math.PI / 2 }, color, MAT.plain);
}

/** Glazing on the planar chords of a circular wall, slightly ahead of its backing. */
function drumWindows(kit, S, x, z, r, y, h, count, frame, glass, variant, low) {
  const q = S.person, step = TAU / count, chord = 2 * r * Math.sin(step / 2), dist = r * Math.cos(step / 2);
  for (let i = 0; i < count; i++) {
    const a = (i + 0.5) * step, at = wallAt(x + Math.sin(a) * dist, y, z + Math.cos(a) * dist, a);
    sashGlass(kit.pane(chord * 0.89, h, at(q * 0.013), glass, (i + variant) % 4 === 0 ? 0 : 1), 0.10 + 0.12 * (i % 3), 0.19, 0.25);
    if (!low) kit.box(chord * 0.063, h + q * 0.024, q * 0.054, at(q * 0.011, 0, -chord * 0.476), frame, MAT.plain, null, detail);
  }
}

/** Ribs share the ellipsoid's meridians and meet under a small crown cap. */
function instrumentDome(kit, x, y, z, rx, ry, rz, color, frame, low) {
  const segments = low ? 10 : 16, levels = low ? 3 : 6;
  const shell = new SphereGeometry(1, segments, levels, 0, TAU, 0, Math.PI / 2);
  kit.part(T(shell, { x, y, z, sx: rx, sy: ry, sz: rz }), color, MAT.plain, null, detail);
  if (!low) {
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      const point = t => [x + Math.cos(a) * rx * Math.cos(t), y + ry * Math.sin(t), z + Math.sin(a) * rz * Math.cos(t)];
      for (let j = 0; j < levels; j++)kit.beam(point(j * Math.PI / (2 * levels)), point((j + 1) * Math.PI / (2 * levels)), rx * 0.043, frame, MAT.plain, detail);
    }
    kit.cyl(rx * 0.125, rx * 0.145, ry * 0.062, { x, y: y + ry, z }, frame, 10, MAT.plain, null, detail);
  }
}

/** A tilted collector with individual cells and four legs that reach its underside. */
function collector(kit, S, x, base, z, w, d, trim, low) {
  const q = S.person, tilt = 0.40, s = Math.sin(tilt), c = Math.cos(tilt), th = q * 0.047, cy = base + d * s / 2 + q * 0.090;
  const at = (dx, dz, lift = 0) => ({ x: x + dx, y: cy - s * dz + c * lift, z: z + c * dz + s * lift, rx: tilt });
  kit.box(w, th, d, at(0, 0), low ? 0x334e74 : trim, MAT.plain, null, detail);
  if (low) return;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p = at(sx * w * 0.36, sz * d * 0.33, -th / 2), height = p.y - base;
    kit.box(q * 0.038, height, q * 0.038, { x: p.x, y: base + height / 2, z: p.z }, trim, MAT.plain, null, detail);
  }
  for (let i = 0; i < 4; i++)for (let j = 0; j < 2; j++)kit.box(w * 0.232, q * 0.015, d * 0.46,
    at(w * ((i + 0.5) / 4 - 0.5), d * ((j + 0.5) / 2 - 0.5), th * 0.64), i % 2 ? 0x27456e : 0x365983, MAT.plain, null, detail);
}

function laboratories(kit, S, h, pal, low) {
  const { w: W, d: D, floors, snow } = h, q = S.person, st = S.storey, H = st * floors, v = h.variant ?? 0, side = v % 2 ? -1 : 1;
  const white = mix(pal.wall, 0xbdcdd5, 0.32), edge = mix(pal.roof, 0xa2b6c3, 0.41);
  const steel = mix(pal.trim, 0x4d6877, 0.43), glass = 0x89bac8, accent = pal.accent;
  const cx = side * W * 0.288, cz = D * (v % 3 === 2 ? 0.11 : 0.25), r = Math.min(W * 0.210, D * 0.279);
  const podFloors = floors > 1 && v % 3 !== 1 ? floors - 1 : floors, podH = podFloors * st;
  const n = low ? 8 : 12;
  // Stacked rings are eclipsed by the main gallery at the junction; the exposed arc stays transparent-looking.
  if (low) kit.cyl(r, r, podH, { x: cx, y: podH / 2, z: cz }, white, n, MAT.plain, null, detail);
  for (let f = 0; f < podFloors; f++) {
    const base = f * st, gy = base + st * 0.565, gh = st * 0.54;
    if (!low) kit.cyl(r * 0.97, r * 0.97, st, { x: cx, y: base + st / 2, z: cz }, 0x54717f, n, MAT.plain, null, detail);
    if (!low) kit.cyl(r * 1.005, r * 0.99, st * 0.29, { x: cx, y: base + st * 0.145, z: cz }, white, n, MAT.plain, null, detail);
    drumWindows(kit, S, cx, cz, r, gy, gh, n, steel, glass, v + f, low);
    if (!low) kit.cyl(r * 1.028, r, st * 0.171, { x: cx, y: base + st * 0.915, z: cz }, white, n, MAT.plain, null, detail);
  }
  kit.cyl(r * 1.012, r * 1.024, q * 0.060, { x: cx, y: podH + q * 0.030, z: cz }, steel, n, MAT.plain, null, detail);
  instrumentDome(kit, cx, podH + q * 0.060, cz, r * 0.95, r * 0.65, r * 0.95, mix(0x70a7be, edge, 0.24), edge, low);

  let roofX = 0, roofZ = 0, roofW = 0, roofD = 0;
  for (let f = 0; f < floors; f++) {
    const base = f * st, retreat = f > 0 && (f + v) % 3 === 0;
    const w = W * (retreat ? 0.63 : 0.735), d = D * (f === 0 ? 1 : retreat ? 0.76 : 0.89), x = -side * W * (retreat ? 0.13 : 0.117), z = f === 0 ? 0 : -D * 0.035;
    const front = z + d / 2, rad = Math.min(w, d) * 0.129;
    if (low) gallerySlab(kit, w, st, d, rad, x, base + st / 2, z, white, true);
    else {
      gallerySlab(kit, w * 0.92, st, d * 0.93, rad * 0.82, x, base + st / 2, z, 0x536b77, false);
      const joint = f === 0 ? 0 : q * 0.048;
      if (joint) gallerySlab(kit, w, joint, d, rad, x, base + joint / 2, z, steel, false);
      gallerySlab(kit, w, st * 0.27 - joint, d, rad, x, base + (st * 0.27 + joint) / 2, z, white, false);
      gallerySlab(kit, w * 1.016, st * 0.19, d * 1.012, rad, x, base + st * 0.905, z, white, false);
      gallerySlab(kit, w * 0.990, q * 0.035, d * 0.992, rad, x, base + st * 0.805, z, steel, false);
    }
    const yy = base + st * 0.54, hh = st * 0.52, facade = z + d * (low ? 0.5 : 0.465), halfWidth = w * (low ? 0.5 : 0.46);
    if (f === 0) {
      // The entrance airlock projects as far as the layout front, between the glass wings.
      const doorW = S.door.w + q * 0.17;
      kit.box(doorW, S.door.h + q * 0.11, q * 0.22, { y: (S.door.h + q * 0.11) / 2, z: front - q * 0.11 }, white, MAT.wall, UV.wall, detail);
      const lo = x - w * 0.425, hi = x + w * 0.425;
      for (const [l, rim] of [[lo, -doorW / 2 - q * 0.04], [doorW / 2 + q * 0.04, hi]]) if (rim - l > q * 0.14) {
        windowBank(kit, S, wallAt((l + rim) / 2, yy, facade, 0), rim - l, hh, steel, glass, low ? 1 : 2, v + 1, low);
      }
    } else windowBank(kit, S, wallAt(x, yy, facade, 0), w * 0.75, hh, steel, glass, low ? 2 : 4, v + f, low);
    const flank = wallAt(x - side * halfWidth, yy, z, -side * Math.PI / 2);
    windowBank(kit, S, flank, d * 0.71, hh, steel, glass, low ? 1 : 4, v + f + 2, low);
    if (f >= podFloors || !low) {
      // Above the annex the return is completely exposed; below it, glazing stops before the junction.
      const open = f >= podFloors, along = open ? z : z - d * 0.28;
      const returnWall = wallAt(x + side * halfWidth, yy, along, side * Math.PI / 2);
      windowBank(kit, S, returnWall, d * (open ? 0.68 : 0.25), hh, steel, glass, low ? 1 : open ? 3 : 2, v + f + 2, low);
    }
    if (!low) {
      windowBank(kit, S, wallAt(x, yy, z - d * 0.465, Math.PI), w * 0.64, hh, steel, glass, 3, v + f + 1);
      // A structural blade at each end ties the soffit to the lower spandrel.
      for (const s of [-1, 1]) kit.box(q * 0.068, st * 0.57, q * 0.10, { x: x + s * w * 0.405, y: yy, z: facade + q * 0.025 }, edge, MAT.plain, null, detail);
      for (const dx of [-0.22, 0.21]) {
        kit.box(q * 0.018, st * 0.14, q * 0.017, { x: x + dx * w, y: base + st * 0.915, z: front + q * 0.016 }, edge, MAT.plain, null, detail);
      }
      kit.box(w * 0.36, q * 0.036, q * 0.026, { x: x - side * w * 0.19, y: base + st * 0.198, z: front + q * 0.015 }, pal.trim, MAT.plain, null, detail);
    }
    roofX = x; roofZ = z; roofW = w; roofD = d;
  }
  const roofY = H + q * 0.032;
  gallerySlab(kit, roofW * 0.975, q * 0.06, roofD * 0.976, roofW * 0.13, roofX, roofY - q * 0.03, roofZ, snow ? 0xe8f0f4 : edge, low);
  collector(kit, S, roofX, H + q * 0.036, roofZ - roofD * 0.15, roofW * 0.77, roofD * 0.48, steel, low);
  const ax = roofX - side * roofW * 0.34, az = roofZ + roofD * 0.28, top = H + RESEARCH_SIZE.roof * W / RESEARCH_SIZE.w;
  if (!low) {
    antenna(kit, { x: ax, y: H + q * 0.032, z: az }, top - H - q * 0.050, false);
    for (let i = 0; i < 2; i++) {
      const xx = roofX + side * roofW * (0.08 + 0.18 * i);
      kit.cyl(q * 0.086, q * 0.10, q * 0.21, { x: xx, y: H + q * 0.136, z: az }, steel, 10, MAT.plain, null, detail);
      kit.cyl(q * 0.108, q * 0.10, q * 0.055, { x: xx, y: H + q * 0.249, z: az }, edge, 10, MAT.plain, null, detail);
    }
  }
  else kit.cyl(q * 0.012, q * 0.024, top - H, { x: ax, y: (H + top) / 2, z: az }, steel, 4, MAT.plain, null, detail);
  const front = D / 2, door = panelDoor(kit, S, front, steel, mix(white, steel, 0.44), glass, low);
  gallerySlab(kit, S.door.w + q * 0.31, q * 0.095, q * 0.28, q * 0.085, 0, S.door.h + q * 0.115, front + q * 0.061, edge, low);
  if (!low) {
    for (const sign of [-1, 1]) {
      const xx = sign * (S.door.w / 2 + q * 0.107);
      kit.beam([xx, S.door.h - q * 0.20, front], [xx, S.door.h + q * 0.081, front + q * 0.13], q * 0.042, steel, MAT.plain, detail);
    }
    const at = wallAt(-side * (S.door.w / 2 + q * 0.063), S.door.h * 0.63, front, 0);
    kit.box(q * 0.112, q * 0.22, q * 0.055, at(q * 0.028), steel, MAT.plain, null, detail);
    kit.glow(q * 0.066, q * 0.054, q * 0.024, at(q * 0.065, q * 0.047), accent, 4);
  }
  kit.glow(S.door.w * 0.57, q * 0.029, q * 0.027, { y: S.door.h + q * 0.074, z: front + q * 0.185 }, accent, 4);
  return { door, top, glow: [0, S.door.h + q * 0.07, front + q * 0.18], chimney: null };
}

export const research = (kit, S, h) => laboratories(kit, S, h, h.pal, false);
export const lowResearch = (kit, S, h, pal) => laboratories(kit, S, h, pal, true);

function fieldDome(kit, S, h, pal, low) {
  const { w, d, h: top } = fieldStationSize(S), q = S.person, v = h.variant ?? 0, side = v % 2 ? -1 : 1;
  const cz = -d * 0.060, rx = w * 0.46, rz = d * 0.425, base = q * 0.51, cap = q * 1.31;
  const steel = mix(pal.trim, 0x465e6c, 0.40), shell = mix(pal.wall, 0xe0e7e7, 0.22), n = low ? 10 : 16;
  kit.cyl(rx, rx, base, { y: base / 2, z: cz, sz: rz / rx }, steel, n, MAT.plain, null, detail);
  kit.cyl(rx * 1.025, rx * 1.015, q * 0.12, { y: q * 0.06, z: cz, sz: rz / rx }, shell, n, MAT.plain, null, detail);
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) * TAU / n, normal = Math.atan2(Math.sin(a) / rx, Math.cos(a) / rz), s = Math.sin(a), c = Math.cos(a), k = Math.cos(Math.PI / n);
    const chord = 2 * Math.sin(Math.PI / n) * Math.hypot(c * rx, s * rz);
    const at = wallAt(s * rx * k, base * 0.62, cz + c * rz * k, normal);
    sashGlass(kit.pane(chord * 0.78, base * 0.46, at(q * 0.022), 0x8fb6bf, (i + v) % 3 ? 1 : 0), 0.21, 0.22, 0.25);
  }
  instrumentDome(kit, 0, base, cz, rx, cap, rz, shell, steel, low);
  const pw = S.door.w + q * 0.28, ph = S.door.h + q * 0.19, front = d / 2, depth = d * 0.52;
  const arch = [[-pw / 2, 0], [pw / 2, 0], [pw / 2, ph * 0.83], [pw * 0.34, ph], [-pw * 0.34, ph], [-pw / 2, ph * 0.83]];
  solidProfile(kit, arch, depth, { z: front - depth / 2 }, mix(shell, 0xabbfc9, 0.26));
  const door = panelDoor(kit, S, front, steel, mix(shell, steel, 0.35), 0x90b9c9, low);
  kit.glow(pw * 0.5, q * 0.036, q * 0.022, { y: ph - q * 0.08, z: front + q * 0.02 }, pal.accent, 4);
  if (!low) {
    for (const s of [-1, 1]) kit.box(q * 0.060, ph * 0.76, q * 0.15, { x: s * (pw / 2 - q * 0.023), y: ph * 0.38, z: front - q * 0.05 }, pal.trim, MAT.plain, null, detail);
    // An exterior sampling port and its awning are reachable beside the pressure door.
    const wx = -side * pw * 0.44, wy = ph * 0.56;
    kit.box(q * 0.15, q * 0.35, q * 0.115, { x: wx, y: wy, z: front + q * 0.035 }, steel, MAT.plain, null, detail);
    kit.glow(q * 0.09, q * 0.064, q * 0.023, { x: wx, y: wy + q * 0.092, z: front + q * 0.102 }, pal.accent, 4);
    const labX = side * rx * 0.78, labZ = front - q * 0.365;
    kit.box(q * 0.27, q * 0.38, q * 0.66, { x: labX, y: q * 0.20, z: labZ }, steel, MAT.plain, null, detail);
    kit.box(q * 0.34, q * 0.060, q * 0.73, { x: labX, y: q * 0.402, z: labZ }, pal.trim, MAT.plain, null, detail);
    for (const off of [-0.16, 0.16]) kit.cyl(q * 0.09, q * 0.098, q * 0.23, { x: labX, y: q * 0.535, z: labZ + off * q }, shell, 8, MAT.plain, null, detail);
    // Transverse stays make a triangulated shell between the dome's meridian ribs.
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8, b = (i + 1) * TAU / 8, t = Math.PI / 6;
      const point = (angle, el) => [rx * Math.cos(angle) * Math.cos(el), base + cap * Math.sin(el), cz + rz * Math.sin(angle) * Math.cos(el)];
      kit.beam(point(a, t), point(b, t), q * 0.023, mix(shell, pal.trim, 0.45), MAT.plain, detail);
    }
    const mastX = side * rx * 0.57, mastZ = cz - rz * 0.34;
    const surface = base + cap * Math.sqrt(1 - 0.57 ** 2 - 0.34 ** 2);
    antenna(kit, { x: mastX, y: surface - q * 0.015, z: mastZ }, top - surface, false);
  }
  return { door: { ...door, tent: true }, top, glow: [0, ph - q * 0.08, front + q * 0.04], chimney: null };
}
export const fieldStation = (kit, S, h) => fieldDome(kit, S, h, h.pal, false);
export const lowFieldStation = (kit, S, h, pal) => fieldDome(kit, S, h, pal, true);

// Laboratory infrastructure: ceramic shells, recessed panes, instrument mounts and service plinths.
const porcelain = 0xe2eaec, gasket = 0x455e6a, brushed = 0x98a8ac, water = 0x78b4c3;
function labPanel(P, x, y, z, w, h, accent) {
  P.box(w, h, 1.7, x, y, z, gasket);
  P.pane(w * .75, h * .55, x, y + .1, z + .96, water, 1);
  P.light(w * .30, .55, .4, x + w * .18, y - h * .39, z + .98, accent);
}
function panelArray(P, x, y, z, w, d) {
  P.box(w, 1, d, x, y, z, gasket, { rx: .32 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const dz = (j - .5) * d / 2;
    P.box(w * .236, .35, d * .46, x + (i - 1.5) * w / 4, y - dz * Math.sin(.32) + .63, z + dz * Math.cos(.32) + .20, 0x385778, { rx: .32 });
  }
}

/** Shared rotor pivot and radius; both the research and outpost turbines use this one instanced blade set. */
export function turbine(P, S, c, industrial = false) {
  const H = S.person * (industrial ? 2130 : 2480), r = Math.min(42, S.person * 880);
  P.cyl(industrial ? 10.9 : 9.5, industrial ? 14 : 12, 3.6, 0, 1.8, 0, industrial ? 0x657076 : brushed, industrial ? 8 : 12);
  P.cyl(industrial ? 6 : 2.0, industrial ? 8 : 4.1, H - 5, 0, (H + 2) / 2, 0, industrial ? 0x68777c : porcelain, industrial ? 8 : 12);
  P.box(industrial ? 9.4 : 6.3, 7.2, 15, 0, H, -1, industrial ? 0x48565f : porcelain);
  P.cyl(3.1, 3.5, 5, 0, H, 7.4, industrial ? 0xddaa43 : c.accent, 9, { rx: Math.PI / 2 });
  const hubZ = 10.5;
  if (c.low) {
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + .23;
      P.beam([-Math.sin(a) * r * .1, H + Math.cos(a) * r * .1, hubZ], [-Math.sin(a) * r, H + Math.cos(a) * r, hubZ], 2.1, porcelain);
    }
  } else {
    if (industrial) {
      for (const f of [.21, .54, .76]) P.cyl(8.1 - 2 * f, 8.1 - 2 * f, 1.7, 0, H * f, 0, 0xd2a345, 8);
      P.box(8, 15, 6, 5, 9, 0, 0x495660);
      P.light(4.6, 1, .5, 5, 13, 3.4, 0xe7af4d);
    } else {
      P.cyl(4.7, 5, 1.7, 0, H * .16, 0, c.pal.trim, 10);
      P.box(3.8, 5.9, .85, 0, 7, 4.1, gasket);
    }
  }
  return { tall: true, movers: c.low ? [] : [{ type: 'turbineRotor', x: 0, y: H * .001, z: hubZ * .001, speed: industrial ? .86 : .65, phase: .23 }] };
}

export const researchStreets = {
  campfire(P, S, c) {
    P.cyl(12.3, 14.5, 2.2, 0, 1.1, 0, brushed, 12);
    P.cyl(6.1, 7.2, 6, 0, 4.5, 0, porcelain, 12);
    P.cyl(5.6, 5.6, 1.6, 0, 8.1, 0, gasket, 12);
    P.ring(4.4, .64, 0, 9.1, 0, 0xd6a16b, { rx: Math.PI / 2, lit: 4 });
    P.ring(2.5, .50, 0, 9.1, 0, 0xeab677, { rx: Math.PI / 2, lit: 4 });
    for (const s of [-1, 1]) {
      P.cyl(2.2, 3, 3.8, s * 14, 1.9, 0, brushed);
      P.box(5, 1.1, 12, s * 14, 4.1, 0, porcelain);
    }
    return { light: [0, .009, 0] };
  },
  well(P, S, c) {
    P.cyl(10.9, 12.4, 2.3, 0, 1.15, 0, brushed, 10);
    for (const [x, h] of [[-4.5, 16], [4.3, 13]]) {
      P.cyl(3.7, 4, h, x, h / 2 + 2, 0, porcelain, 10);
      P.cyl(3.83, 3.83, h * .49, x, h * .54 + 2, 0, water, 10);
      P.cyl(4.15, 4.05, 1.4, x, h + 2.5, 0, gasket, 10);
      P.box(3.0, 2.8, 4.2, x, 6.3, 4.0, brushed);
    }
    P.beam([-4.5, 19.5, 0], [4.3, 16.5, 0], 1.35, c.pal.trim);
  },
  pen(P, S, c) {
    P.box(41, 1.3, 27, 0, .65, 0, brushed);
    for (const x of [-14, 0, 14]) {
      P.box(9, 2, 16, x, 2, 0, gasket);
      for (const z of [-4.7, 4.7]) {
        P.cyl(2.75, 2.8, 7.5, x, 6.6, z, porcelain, 10);
        P.cyl(2.82, 2.82, 1.6, x, 8.7, z, c.accent, 10);
      }
    }
    for (const x of [-21, 21]) P.box(1.3, 11.5, 1.3, x, 6, -11, brushed);
    P.box(43, .9, 1.5, 0, 11.3, -11, gasket);
  },
  garden(P, S, c) {
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (const s of [-1, 1]) {
      const x = s * w * .238;
      P.box(w * .42, 3.1, d * .86, x, 1.55, 0, porcelain);
      for (let i = 0; i < 4; i++) for (const dx of [-.08, .08]) P.orb(2.7, 2.5, 3, x + dx * w, 3.6, (i - 1.5) * d * .18, 0x74a271, { segments: 6, rows: 3 });
      for (const z of [-d * .38, 0, d * .38]) {
        P.beam([x - w * .17, 3, z], [x - w * .10, 13, z], .68, brushed);
        P.beam([x - w * .10, 13, z], [x + w * .10, 13, z], .68, brushed);
        P.beam([x + w * .10, 13, z], [x + w * .17, 3, z], .68, brushed);
      }
      P.box(1.7, .9, d * .8, x, 13, 0, c.pal.trim);
    }
  },
  windmill: (P, S, c) => turbine(P, S, c, false),
  lamp(P, S, c) {
    const H = S.person * 1750;
    P.cyl(2.4, 3.5, 3, 0, 1.5, 0, brushed, 9);
    P.cyl(.85, 1.7, H, 0, H / 2 + 1, 0, porcelain, 8);
    P.beam([0, H - 6, 0], [0, H + 1, 4], 1.8, porcelain);
    P.box(5.7, 1.7, 5, 0, H + 1.1, 4.8, gasket);
    P.light(5.2, .6, 4.4, 0, H + .10, 4.8, 0xb8dbe0);
    P.box(1.9, 4.5, 1.9, 0, H * .27, 0, c.pal.trim);
    return { light: [0, H * .001, .0048] };
  },
  stall(P, S, c) {
    P.box(25, 1.9, 16, 0, .95, 0, brushed);
    P.box(19, 17, 10, -1, 10, -2.0, porcelain);
    P.box(22, 1.6, 14, 0, 19.3, -1.0, c.pal.trim);
    P.box(15.4, 7.5, 1.4, -1, 12, 3.4, gasket);
    P.pane(13, 5.6, -1, 12.2, 4.19, water, 1);
    P.box(16.8, 1.3, 5.1, -1, 8.4, 4.9, porcelain);
    P.box(4, 9, 4.6, 10.6, 6.2, 1, brushed);
    P.box(8.3, 1.0, 5.5, -3, 21.1, -2, gasket, { rx: .25 });
    P.light(11, .85, .5, -1, 17.3, 3.3, c.accent);
  },
  fountain(P, S, c) {
    P.cyl(15.6, 19, 3, 0, 1.5, 0, brushed, 14);
    P.cyl(8.5, 11, 4, 0, 5, 0, porcelain, 12);
    P.cyl(2.1, 3.7, 6, 0, 10, 0, gasket, 9);
    const r = 8.2, y = 19.2;
    P.orb(r, r, r, 0, y, 0, 0x619aac, { segments: 16, rows: 8 });
    for (const [x, dy, z, sz] of [[-3.7, 2.7, 6.2, 3.5], [2.4, -2.5, 7, 2.7], [5.9, 3.8, 2.3, 2.4]]) P.orb(sz, sz * .6, .8, x, y + dy, z, 0xb2c88b, { segments: 8, rows: 4 });
    P.ring(r + 1.3, .72, 0, y, 0, c.pal.trim, { rz: .34 });
    P.ring(r + .25, .37, 0, y, 0, brushed, { rx: 1.23 });
    return { flagY: (y + r + 1) * .001, light: [0, .009, 0] };
  },
  clockTower(P, S, c) {
    const H = S.person * 3120, t = H * .76;
    P.cyl(9.7, 14.7, 4.7, 0, 2.35, 0, brushed, 12);
    P.cyl(5.1, 8.5, t, 0, t / 2 + 2, 0, porcelain, c.low ? 8 : 12);
    P.cyl(16.4, 6, 7, 0, t + 3.1, 0, brushed, 12);
    P.cyl(15.9, 15.9, H * .14, 0, t + 6 + H * .07, 0, 0x749baa, 12);
    if (!c.low) for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10;
      P.pane(6.0, H * .092, Math.sin(a) * 15.8, t + 6 + H * .078, Math.cos(a) * 15.8, 0x94c6cf, i % 3 ? 1 : 0, a);
      P.box(1.0, H * .14, 1.0, Math.sin(a + .25) * 15.85, t + 6 + H * .07, Math.cos(a + .25) * 15.85, porcelain);
    }
    P.cyl(17, 17, 2, 0, t + 7 + H * .14, 0, porcelain, 12);
    P.cyl(.55, .95, 12, 0, t + 14 + H * .14, 0, gasket, 6);
    if (!c.low) {
      P.box(5.6, 12.6, 1.8, 0, 8.3, 7.4, gasket);
      P.pane(3.4, 4.8, 0, 10.1, 8.38, water, 1);
      P.beam([4.35, 8, -4.6], [3.1, t - 3, -3.4], 1.20, c.pal.trim);
      for (const a of [0, 2.1, 4.2]) P.beam([Math.sin(a) * 6.0, t - 6, Math.cos(a) * 6.0], [Math.sin(a) * 14, t + 3.6, Math.cos(a) * 14], 1.0, brushed);
    }
    return { tall: true };
  },
  tallTower(P, S, c) {
    const H = S.person * 3260;
    P.cyl(20, 22, H * .54, 0, H * .27, 0, porcelain, c.low ? 8 : 14);
    P.cyl(20.7, 20.7, H * .16, 0, H * .39, 0, 0x799ea8, c.low ? 8 : 14);
    P.cyl(21, 21, 2.1, 0, H * .49, 0, c.pal.trim, 12);
    P.cyl(13.4, 14.5, H * .36, 0, H * .70, 0, porcelain, c.low ? 8 : 12);
    P.cyl(14, 14, 2, 0, H * .88, 0, gasket, 12);
    P.orb(13.6, 12, 13.6, 0, H * .88 + .8, 0, 0x8cb7c4, { dome: true, segments: c.low ? 8 : 16, rows: c.low ? 3 : 6 });
    if (!c.low) {
      for (let i = 0; i < 10; i++) {
        const a = i * TAU / 10;
        P.pane(7, H * .112, Math.sin(a) * 20.65, H * .39, Math.cos(a) * 20.65, water, i % 3 ? 1 : 0, a);
      }
      P.box(10, 17.2, 3.5, 0, 8.6, 20.7, brushed);
      P.box(8, 15.8, .84, 0, 7.9, 22.7, gasket);
      P.pane(5.7, 6.4, 0, 10.6, 23.19, water, 1);
      P.box(8.8, .92, 2.0, 0, .46, 23.0, brushed);
      panelArray(P, -8, H * .55 + 3, -5, 11, 8);
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 8;
        P.ring(13.8, .54, 0, H * .88 + 1, 0, brushed, { yaw: a, arc: Math.PI, segments: 12 });
      }
    }
    return { tall: true };
  },
  lighthouse(P, S, c) {
    const H = S.person * 2250;
    P.cyl(11, 14.6, 4.3, 0, 2.15, 0, brushed, 12);
    P.cyl(5.6, 9.2, H * .78, 0, 3.2 + H * .39, 0, porcelain, c.low ? 8 : 14);
    P.cyl(9.8, 5.8, 4, 0, H * .80 + 2, 0, c.pal.trim, 10);
    const y = H * .80 + 9;
    P.cyl(6.2, 6.7, 9.3, 0, y, 0, brushed, 10);
    P.light(9.8, 6.8, 9.8, 0, y + .4, 0, 0xb7d9d5);
    for (const s of [-1, 1]) P.box(.88, 9.7, .88, s * 5.2, y, s * 4.9, gasket);
    P.orb(8.4, 4.8, 8.4, 0, y + 4.8, 0, porcelain, { dome: true, segments: c.low ? 8 : 12, rows: 4 });
    if (!c.low) {
      P.box(4, 11, 1, 0, 7.6, 8.9, gasket);
      P.cyl(8.1, 8.3, 2, 0, H * .32, 0, c.pal.trim, 12);
      P.cyl(.48, .65, 7, 0, y + 12.4, 0, gasket, 5);
    }
    return { tall: true, light: [0, (y + .4) * .001, 0] };
  },
  crane(P, S, c) {
    const H = S.person * 1700, reach = c.reach * 1000;
    P.box(14, 3, 13, 0, 1.5, 0, brushed);
    for (const x of [-5.7, 5.7]) {
      P.box(2, H, 4, x, H / 2, 0, porcelain);
      P.beam([x, H * .56, 0], [x, H - 1, reach * .36], 1.6, brushed);
    }
    P.box(14, 3.7, reach + 7, 0, H, reach * .5 - 2, c.pal.trim);
    P.box(9, 4, 5.5, 0, H - 2.8, reach * .8, gasket);
    P.beam([0, H - 4, reach * .8], [0, H * .41, reach * .8], .49, brushed);
    P.box(5.5, 5.8, 5.5, 0, H * .41 - 2.8, reach * .8, porcelain);
    if (!c.low) P.light(3, .75, .5, 0, H * .41 - 1.9, reach * .8 + 2.9, c.accent);
    return { tall: true };
  }
};

/** An open parabolic reflector rather than a solid ball. Its feed is suspended above the focus. */
export function radioDish(P, S, c) {
  const H = S.person * 860, r = 16, cy = H + 4, tilt = .67, co = Math.cos(tilt), sn = Math.sin(tilt);
  const transform = ([x, y, z]) => [x, cy + co * y + sn * z, co * z - sn * y];
  const dishPoint = (a, f) => transform([r * f * Math.cos(a), r * f * Math.sin(a), 4.5 * f * f - 2]);
  P.cyl(10, 15.4, 3, 0, 1.5, 0, brushed, 10);
  P.cyl(3.4, 5.6, H * .73, 0, H * .365 + 3, 0, porcelain, 10);
  for (const s of [-1, 1]) P.beam([s * 3, H * .65, 0], [s * 7, cy, -1], 2.3, gasket);
  P.cyl(4.7, 5.8, 2.2, 0, H * .73 + 3.3, 0, c.pal.trim, 10);
  if (!c.low) {
    for (const s of [-1, 1]) P.cyl(2.65, 2.65, 2.25, s * 6.8, cy, -1, gasket, 10, { rz: Math.PI / 2 });
    P.box(6, 7, 4.5, -6.7, 5.5, -3, porcelain);
    P.light(2.9, .7, .45, -6.7, 6.3, -.52, c.accent);
  }
  const n = c.low ? 10 : 18, mid = .47;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, b = (i + 1) * TAU / n, A = dishPoint(a, 1), B = dishPoint(b, 1), C = dishPoint(b, mid), D = dishPoint(a, mid), origin = dishPoint(a, 0);
    P.face([origin, D, C], porcelain);
    P.face([D, A, B, C], i % 3 === 0 ? 0xc9dbe0 : porcelain);
    if (!c.low && i % 3 === 0) P.beam(origin, A, .64, brushed);
    if (!c.low) P.beam(A, B, .64, c.pal.trim);
  }
  const feed = transform([0, 0, 12]);
  for (let i = 0; i < 3; i++) P.beam(dishPoint(i * TAU / 3, .88), feed, .73, gasket);
  P.orb(1.4, 1.4, 1.4, ...feed, c.accent);
  return { tall: true };
}
export function weatherMast(P, S, c) {
  const H = S.person * 1740;
  P.cyl(7.3, 9.3, 2.6, 0, 1.3, 0, brushed, 8);
  P.cyl(.9, 1.5, H, 0, H / 2 + 1, 0, gasket, 8);
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3;
    P.beam([Math.sin(a) * 8, 1, Math.cos(a) * 8], [0, H * .32, 0], .9, brushed);
  }
  P.box(7.8, 6.7, 6.1, -1.2, H * .30, 1, porcelain);
  if (!c.low) for (let i = 0; i < 4; i++) P.box(8.3, .62, 6.6, -1.2, H * .30 - 2.4 + i * 1.5, 1, brushed);
  if (!c.low) {
    P.beam([0, H * .35, 0], [-5.1, H * .43, 0], .75, gasket);
    panelArray(P, -5.2, H * .45, 0, 8, 4.3);
    P.cyl(2.2, 1.9, 4.9, 4.7, 4.6, 2.1, porcelain, 10);
    P.cyl(2.65, 2.2, 1.2, 4.7, 7.45, 2.1, brushed, 10);
  }
  P.beam([-7, H * .69, 0], [7, H * .69, 0], .86, gasket);
  P.profile([[-1.1, -2.4], [3.8, 0], [-1.1, 2.4]], .75, 5, H * .69, 0, c.accent);
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3, x = Math.cos(a) * 5.4, z = Math.sin(a) * 5.4;
    P.beam([0, H, 0], [x, H, z], .60, brushed);
    P.orb(1.55, 1.05, 1.55, x, H, z, gasket, { segments: 8, rows: 4 });
  }
  P.light(1.5, 1.7, 1.5, 0, H + 1.4, 0, 0xc68553);
  return { tall: true, light: [0, (H + 1.4) * .001, 0] };
}

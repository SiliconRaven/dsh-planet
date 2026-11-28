/**
 * 赛博朋克: the homes are towers on a podium (cyber-kit.js: the planner asks by storeys and footprint),
 * a level-1 home is a sleeping capsule; the street infrastructure in the same enamel and neon.
 */
import { CircleGeometry } from "three";
import { MAT, T } from "./geo.js";
import { LIT_STRIP } from "./guofeng.js";
import { detail, mix, panelDoor, sashGlass, solidProfile, wallAt } from "./house-parts.js";
import { cyberTower, lowCyberTower } from "./cyber-kit.js";

export { TOWER_KINDS, TOWER_NAMES, cyberLotSize, towerKind, towerPlan } from "./cyber-kit.js";
/** The home's footprint by houses.js homeSize (× person, wider and deeper a storey); the tower fits any lot it gets. */
export const CYBER_SIZE = { w: 2.20, d: 1.74, roof: 0.70 };
export const capsuleSize = S => ({ w: 2.36 * S.person, d: 1.60 * S.person, h: 1.83 * S.person });

function chamferedSection(w, h, cut) {
  const r = w / 2;
  return [[-r + cut, 0], [r - cut, 0], [r, cut], [r, h - cut], [r - cut, h], [-r + cut, h], [-r, h - cut], [-r, cut]];
}

/** A caged condenser on a side wall; its return lines terminate on the casing. */
function condenser(kit, S, at, steel, vents, low = false) {
  const q = S.person, w = q * 0.48, h = q * 0.32, dep = q * 0.14;
  kit.box(w, h, dep, at(dep / 2), steel, MAT.plain, null, detail);
  if (low) {
    kit.part(T(new CircleGeometry(q * .117, 8), at(dep + q * .004, 0, w * .15)), vents, MAT.plain, null, detail);
    return;
  }
  for (const s of [-1, 1]) {
    const p = at(dep + q * 0.010, 0, s * w * 0.235);
    kit.part(T(new CircleGeometry(q * .105, 10), p), vents, MAT.plain, null, detail);
    for (const t of [-1, 0, 1]) kit.box(q * 0.15, q * 0.014, q * 0.018, at(dep + q * 0.028, t * q * 0.041, s * w * 0.235), steel, MAT.plain, null, detail);
    kit.box(q * 0.052, q * 0.065, dep, at(dep / 2, -h / 2, s * w * 0.36), vents, MAT.plain, null, detail);
  }
}

export const cyberpunk = cyberTower;
export const lowCyberpunk = lowCyberTower;

function sleepPod(kit, S, h, pal, low) {
  const q = S.person, { w, d, h: height } = capsuleSize(S), top = height - q * 0.164, fz = d / 2, v = h.variant ?? 0, side = v % 2 ? -1 : 1;
  const chassis = mix(pal.roof, 0x47546b, 0.30), shell = mix(pal.wall, 0xa5b6bb, 0.51), cut = q * 0.36;
  solidProfile(kit, chamferedSection(w, top, cut), d, { y: 0 }, shell);
  for (const sign of [-1, 1]) {
    const z = sign * (d / 2 - q * 0.075);
    solidProfile(kit, chamferedSection(w * 1.015, top + q * 0.025, cut), q * 0.12, { z }, chassis, MAT.plain);
  }
  // A pressure seal surrounds the recessed faceplate of the street capsule.
  solidProfile(kit, chamferedSection(w * 0.954, top * 0.96, cut), q * 0.025, { y: top * 0.017, z: fz + q * 0.002 }, chassis, MAT.plain);
  solidProfile(kit, chamferedSection(w * 0.885, top * 0.87, cut * 0.86), q * 0.014, { y: top * 0.056, z: fz + q * 0.014 }, shell);
  if (!low) {
    for (const s of [-1, 1]) {
      const xx = s * w * 0.377;
      for (let j = 0; j < 4; j++)kit.box(q * 0.25, q * 0.038, q * 0.062, { x: xx, y: q * (0.34 + j * 0.099), z: fz + q * 0.045 }, chassis, MAT.plain, null, detail);
      kit.glow(q * 0.25, q * 0.038, q * 0.027, { x: s * w * 0.36, y: top * 0.817, z: fz + q * 0.047, rz: -s * 0.61 }, pal.accent, LIT_STRIP);
      kit.box(w * 0.18, q * 0.11, d * 0.93, { x: s * w * 0.33, y: q * 0.057 }, chassis, MAT.plain, null, detail);
    }
    const rx = side * w * 0.23;
    kit.box(q * 0.64, q * 0.145, q * 0.39, { x: rx, y: top + q * 0.055, z: -d * 0.16 }, chassis, MAT.plain, null, detail);
    for (let j = 0; j < 5; j++)kit.box(q * 0.068, q * 0.033, q * 0.29, { x: rx + q * (j - 2) * 0.107, y: top + q * 0.142, z: -d * 0.16 }, shell, MAT.plain, null, detail);
  }
  if (low) kit.box(q * 0.64, q * 0.145, q * 0.39, { x: side * w * 0.23, y: top + q * 0.055, z: -d * 0.16 }, chassis, MAT.plain, null, detail);
  // The second roof rail carries a coolant line and a beacon, opposite the condenser.
  const ux = -side * w * .296;
  solidProfile(kit, chamferedSection(q * .24, q * .105, q * .033), d * .80,
    { x: ux, y: top - q * .004, z: 0 }, 0x647483, MAT.plain);
  kit.box(q * .068, q * .068, d * .65, { x: ux, y: top + q * .105 }, 0xc59b82, MAT.plain, null, detail);
  kit.glow(q * .162, q * .066, q * .103, { x: ux, y: top + q * .103, z: d * .34 }, 0x62ddda, LIT_STRIP);
  const door = panelDoor(kit, S, fz, chassis, mix(pal.roof, shell, 0.40), 0x8098aa, low);
  for (const s of [-1, 1]) {
    const x = s * w * 0.347;
    kit.glow(q * 0.049, top * 0.24, q * 0.023, { x, y: top * 0.58, z: fz + q * 0.052 }, pal.accent, LIT_STRIP);
  }
  const flank = wallAt(side * w / 2, top * .56, 0, side * Math.PI / 2);
  kit.box(d * .77, q * .49, q * .041, flank(q * .015), chassis, MAT.plain, null, detail);
  for (let j = 0; j < 3; j++) {
    const n = (v + j) % 3;
    sashGlass(kit.pane(d * .185, q * .32, flank(q * .04, 0, d * (j - 1) * .24),
      [0x495b70, 0xe1b393, 0x89c3c3][n], [0,2,1][n]), .16 + j * .17, .24, .48);
  }
  kit.pane(d * .54, q * .03, flank(q * .042, -q * .208), 0x65d4cb, LIT_STRIP);
  kit.box(w * 0.47, q * 0.13, q * 0.17, { y: top - q * 0.15, z: fz + q * 0.046 }, chassis, MAT.plain, null, detail);
  kit.glow(w * 0.34, q * 0.043, q * 0.02, { y: top - q * 0.15, z: fz + q * 0.143 }, pal.accent, LIT_STRIP);
  const ac = wallAt(-side * w / 2, top * .52, -d * .13, -side * Math.PI / 2);
  condenser(kit, S, ac, shell, chassis, low);
  return { door: { ...door, tent: true }, top: height, glow: [0, top - q * 0.15, fz + q * 0.143], chimney: null };
}

export const capsule = (kit, S, h) => sleepPod(kit, S, h, h.pal, false);
export const lowCapsule = (kit, S, h, pal) => sleepPod(kit, S, h, pal, true);

// Infrastructure uses the same enamel, dark risers and edge-lit panels as the apartments.
const graphite = 0x323947, alloy = 0x687687, cool = 0x45cede;
function utilityWire(P, a, b, sag, gauge, color, low = false) {
  let from = a;
  for (const t of low ? [.5, 1] : [.25, .5, .75, 1]) {
    const next = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    P.beam(from, next, gauge, color);
    from = next;
  }
}

function transitCrate(P, x, bottom, z, w, h, d, paint, low) {
  P.box(w, h, d, x, bottom + h/2, z, paint);
  P.box(w + .3, .75, d + .3, x, bottom + h - .25, z, graphite);
  for (const s of [-1,1]) P.box(.72, h + .25, d + .45, x + s * w * .33, bottom + h/2, z, alloy);
  if (!low) P.box(w * .32, .95, .36, x, bottom + h * .55, z + d/2, 0xe3c176);
}

/** Side-on electric courier bike: two tyres, kickstand, battery belly and a swept front fork. */
function courierBike(P, x, z, paint, low) {
  for (const s of [-1,1]) {
    const cx = x + s * 6.35;
    P.cyl(3.25, 3.25, 2.15, cx, 4.55, z, 0x30323e, low ? 7 : 10, { rx: Math.PI/2 });
    P.cyl(1.55, 1.55, 2.32, cx, 4.55, z, alloy, low ? 5 : 8, { rx: Math.PI/2 });
  }
  P.profile([[-5.8,4.7],[-2,3.6],[2.4,4.7],[4.2,8.3],[1.2,9.0],[-2.7,7.2],[-5.6,7]], 3.75, x, 0, z, paint);
  P.box(5.6, 1.25, 3.3, x - 3.2, 8.15, z, graphite, { rz: -.12 });
  P.beam([x + 6.35,4.55,z], [x + 3.75,10.4,z], .92, alloy);
  P.box(1, .85, 4.65, x + 3.65, 10.5, z, graphite);
  P.light(1.12, 1.5, 2.1, x + 4.48, 8.2, z, 0xffe8a4);
  P.beam([x-.8,4.7,z], [x-1.6,1.48,z+2.4], .64, graphite);
  if (!low) {
    P.light(4.7, .4, .32, x - .3, 5.6, z+1.94, cool);
    P.light(.65, .85, 1.8, x - 6, 7.1, z, 0xf17a75);
  }
}
function lightPanel(P, x, y, z, w, h, neon, back = graphite) {
  P.box(w, h, 1.65, x, y, z, back);
  P.light(w * 0.79, h * 0.08, 0.30, x, y + h * 0.32, z + 0.94, neon);
  for (const s of [-1, 1]) P.light(w * 0.22, h * 0.09, 0.32, x + s * w * 0.12, y, z + 0.96, neon, 4, { rz: -s * 0.61 });
  P.box(w * 0.42, h * 0.04, 0.38, x, y - h * 0.29, z + 0.97, cool);
}

export const cyberStreets = {
  campfire(P, S, c) {
    P.cyl(10, 12, 2.4, 0, 1.2, 0, graphite);
    P.cyl(6.5, 5.8, 12, 0, 8.3, 0, 0x95644f, 12);
    for (const y of [4.4, 11.1, 14.4]) P.cyl(6.8, 6.8, 0.85, 0, y, 0, alloy, 12);
    for (const s of [-1, 1]) {
      P.light(4, 2.4, 0.5, 0, 9, s * 6.25, 0xd6743b);
      P.box(6.5, 4.5, 12, s * 15, 2.25, 0, graphite);
      P.box(7, 1.2, 12.6, s * 15, 5.0, 0, c.accent);
    }
    for (const [x, z, r, h, lean] of [[-2.2, .8, 2.45, 8, -1.7], [.4, -.3, 3.2, 13.3, 2], [2.5, 1.6, 1.7, 6.5, .7]]) P.flame(x, 14, z, r, h, 0xe89546, lean);
    P.box(5.2, 4, .55, 0, 7.5, 6.12, 0x48505b);
    for (const x of [-1.5, 0, 1.5]) P.light(.51, 2.4, .3, x, 7.5, 6.52, 0xdf8647);
    for (const x of [-15, 15]) P.box(4.7, .65, 10.1, x, 5.8, 0, alloy);
    return { light: [0, .016, 0] };
  },
  well(P, S, c) {
    for (const [i, [x, h, col]] of [[-5.0, 25, 0x577a88], [5.0, 20.1, 0xb07a72]].entries()) {
      P.box(9.1, h, 9.6, x, h / 2, 0, col);
      P.box(9.6, 1.35, 10, x, h + 0.5, 0, c.roofC);
      P.box(6.1, h * .51, .65, x - .65, h * .585, 4.95, 0x273846);
      const colors = [0xe8aa7d, 0x77d8cf, 0xa9bacc, 0xdb7795];
      for (let row = 0; row < 2; row++) {
        const y = h * (.43 + .205 * row);
        for (let k = 0; k < 3; k++) {
          const xx = x - 2.5 + k * 1.82;
          P.box(1.18, h * .103, .49, xx, y + 1, 5.36, colors[(i + row * 2 + k) % 4]);
          if (!c.low) P.box(.72, .50, .42, xx, y + h * .052 + 1.32, 5.31, 0xc2cad0);
        }
        P.light(5.55, .29, .34, x-.64, y-.48, 5.38, cool);
      }
      P.light(6.9, h * .063, .4, x, h * .905, 4.98, i ? cool : c.accent);
      P.box(1.2, 4.45, .68, x+3.22, h*.55, 4.98, graphite);
      P.light(.67, .70, .28, x+3.22, h*.55+.81, 5.43, 0x91dbc3);
      P.box(5.3, 2.25, .72, x-.35, h * .17, 5.12, 0x232a36);
    }
  },
  pen(P, S, c) {
    P.box(43, 1.4, 27, 0, .7, 0, graphite);
    // The charging cable crosses the parking bay. Both ends land on insulators on the poles.
    for (const [x,h] of [[-17.7,28.5],[17.7,24.6]]) {
      P.box(3.2, 2.6, 3.2, x, 2.65, -9, alloy);
      P.cyl(.80, 1.1, h - 3, x, (h + 3)/2, -9, graphite, 6);
      P.box(1.5, 1.3, 5.8, x, h, -9, alloy);
      for (const zz of [-11,-7]) P.cyl(.65, .90, 1.5, x, h+.85, zz, 0xacb9b0, 5);
    }
    utilityWire(P, [-17.7,29.75,-11], [17.7,25.85,-11], 5.7, .46, 0x343441, c.low);
    utilityWire(P, [-17.7,29.75,-7], [17.7,25.85,-7], 3.6, .54, graphite, c.low);
    for (const x of [-15,0,15]) P.box(1.4, 7, 1.5, x, 4.75, -5.4, alloy);
    P.box(32.5, 1.35, 1.5, 0, 7.75, -5.4, 0xadb6ad);
    for (const x of [-12,0,12]) P.light(3, .7, .32, x, 7.82, -4.55, 0xf0b66b);
    courierBike(P, -5.9, 5.75, c.accent, c.low);
    transitCrate(P, 10.5, 1.4, 4.3, 8.7, 4.8, 6.3, 0x918d74, c.low);
    transitCrate(P, 10.1, 6.3, 4.1, 6.9, 3.4, 5.1, 0xb59264, c.low);
  },
  garden(P, S, c) {
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (const s of [-1, 1]) {
      const xx = s * w * .24;
      P.box(w * .41, 3.2, d * .88, xx, 1.6, 0, graphite);
      for (let row = 0; row < 4; row++) for (let j = 0; j < 2; j++) P.orb(2.5, 3.1, 2.25, xx + (j - .5) * w * .185, 4.1, d * (row - 1.5) * .21, 0x78a96c, { segments: 6, rows: 3 });
      for (const zz of [-d * .40, d * .40]) P.box(1.3, 15, 1.3, xx, 8, zz, alloy);
      P.box(3.8, 1.4, d * .84, xx, 15.9, 0, c.roofC);
      P.light(2.5, .6, d * .8, xx, 15.1, 0, c.accent);
    }
  },
  lamp(P, S, c) {
    const H = S.person * 1740;
    P.cyl(2, 3.6, 4, 0, 2, 0, alloy, 8);
    P.box(2.35, H * .78, 2.45, 0, 4 + H * .39, 0, graphite);
    P.box(3.1, H * .16, 3.1, 0, 4 + H * .08, 0, alloy);
    // A short red-facing signal and a longer white pedestrian light share one cranked mast.
    P.beam([0, H*.78, 0], [2.95, H-.7, 3.65], 1.85, alloy);
    P.beam([0, H*.83, 0], [-2.8, H*.92, -1.95], 1.55, alloy);
    P.box(3.8, 1.65, 5.65, 2.9, H, 4.25, graphite);
    P.light(3.2, .95, 4.7, 2.9, H-1.08, 4.25, 0xb3f2e5);
    P.box(3.6, 2.6, 3.5, -2.75, H*.92, -2.05, graphite);
    P.light(2.5, 1.2, .35, -2.75, H*.92, -.18, c.accent);
    P.light(.55, H * .51, .38, .70, H * .48, 1.28, cool);
    if (!c.low) for (const y of [H*.29,H*.66]) P.box(2.8, .8, 2.85, 0, y, 0, alloy);
    return { light: [.0029, (H - 1.08) * .001, .00425] };
  },
  stall(P, S, c) {
    P.box(24, 2.0, 16, 0, 1, 0, graphite);
    P.box(22, 10.4, 7, 0, 6.8, -3.5, alloy);
    for (const s of [-1, 1]) P.box(1.6, 22, 1.6, s * 10.6, 12, -5.8, graphite);
    P.box(25, 2.2, 15.5, 0, 23, -.8, c.roofC, { rx: .10 });
    P.light(23, 1.2, .45, 0, 22.6, 7.15, c.accent);
    P.box(23.4, 1.5, 7, 0, 12.0, 1.5, graphite);
    for (const x of [-7.8, -3]) {
      P.cyl(1.95, 1.6, 1.3, x, 13.3, 2.6, 0xc5a77d, 8);
      P.cyl(1.55, 1.55, .3, x, 14, 2.6, 0x805944, 8);
    }
    lightPanel(P, 6, 16, -4.7, 6.3, 4.6, c.accent);
    for (const x of [-6, 6]) {
      P.cyl(1.0, 1.6, 4.6, x, 2.3, 9.3, alloy, 6);
      P.cyl(2.9, 2.9, 1.1, x, 5.1, 9.3, c.accent, 8);
    }
  },
  windmill(P, S, c) {
    const H = S.person * 2160, r = Math.min(16, S.person * 430), baseY = H * .66;
    P.cyl(11.5, 16, 4.0, 0, 2, 0, graphite, 8);
    P.cyl(5.2, 8.2, baseY - 4, 0, (baseY + 4) / 2, 0, alloy, 6);
    P.cyl(10, 6.0, 5, 0, baseY, 0, c.roofC, 8);
    for (const s of [-1, 1]) {
      P.beam([s * 6, baseY, 0], [s * (r + 1), H - 2, 0], 2.2, alloy);
      P.box(2.8, 6.5, 4.0, s * (r + 1), H, 0, graphite);
    }
    if (c.low) P.ring(r, 1, 0, H, 0, cool, { segments: 12 });
    else {
      P.light(1.1, baseY * .63, 1.0, 0, baseY * .51, 6.9, c.accent);
      P.cyl(2.3, 3.4, 7, 0, baseY + 5.5, 0, graphite, 8);
    }
    return { tall: true, movers: c.low ? [] : [{ type: 'signalSweep', x: 0, y: H * .001, z: 0, speed: .61, phase: .23 }] };
  },
  fountain(P, S, c) {
    P.cyl(15, 19, 2.5, 0, 1.25, 0, graphite, 12);
    P.cyl(8, 13, 4, 0, 4.4, 0, alloy, 8);
    P.ring(8.4, .8, 0, 6.7, 0, c.accent, { rx: Math.PI / 2, lit: 4 });
    for (let i = 0; i < 3; i++) {
      const a = 2 * Math.PI * i / 3;
      P.beam([Math.sin(a) * 12, 2, Math.cos(a) * 12], [Math.sin(a) * 7, 14, Math.cos(a) * 7], 1.8, graphite);
      P.light(1.6, 2.7, 1.6, Math.sin(a) * 7, 14, Math.cos(a) * 7, cool);
    }
    // Three towers share a floating projection grid; thin scan lines break up their faces.
    for (const s of [-1,1]) P.beam([0,8.3,0], [s*5.8,16.1,0], .55, cool);
    P.light(14, .45, 9.2, 0, 16.2, 0, 0x70c6cd, 4);
    for (const [x,z,w,d,h] of [[-4.3,.7,3.25,4.4,6.4],[.1,-1.4,4.35,4.1,12.6],[4.3,1.5,3.3,3.5,8.8]]) {
      P.box(w, h, d, x, 16.4+h/2, z, 0x518895);
      P.light(w+.35, .55, d+.35, x, 16.5+h, z, cool);
      P.light(.38, h*.87, .38, x+w*.46, 16.6+h*.45, z+d*.49, cool);
      if (!c.low) for (const f of [.28,.56,.82]) P.light(w*.68, .4, .3, x, 16.4+h*f, z+d*.51, 0x91d5ce);
    }
    return { flagY: .029, light: [0, .014, 0] };
  },
  clockTower(P, S, c) {
    const H = S.person * 3070;
    P.box(19, 4, 17, 0, 2, 0, graphite);
    for (const s of [-1, 1]) P.beam([s * 6.2, 4, 0], [s * 8.3, H * .66, 0], 2.7, alloy);
    P.box(29, H * .47, 6.2, 0, H * .77, 0, c.roofC);
    if (!c.low) {
      for (const s of [-1, 1]) {
        const z = s * 3.4;
        P.light(22, H * .31, .45, 0, H * .77, z, cool, 4);
        P.box(16, H * .24, .50, 0, H * .77, z + s * .46, graphite, { rz: -.18 });
        P.box(9, H * .055, .52, 1.7, H * .77, z + s * .75, c.accent, { rz: .55 });
      }
      P.box(31, 1.3, 9.3, 0, H * .51, 0, alloy);
      for (const s of [-1, 1]) P.beam([s * 6.5, H * .31, 0], [-s * 7.4, H * .50, 0], 1.4, graphite);
    }
    return { tall: true };
  },
  tallTower(P, S, c) {
    const H = S.person * 4970;
    for (const [i, [w, d, lo, hi, x]] of [[31, 26, 0, .38, 0], [26, 23, .38, .72, -2.3], [18, 18, .72, .93, -3.9]].entries()) {
      const cy = H * (lo + hi) / 2;
      P.box(w, H * (hi - lo), d, x, cy, 0, i === 1 ? alloy : c.roofC);
      P.box(w + 1.4, 1.7, d + 1.4, x, H * hi, 0, graphite);
      if (!c.low) {
        const rows = i === 0 ? 4 : 3;
        for (let j = 0; j < rows; j++) {
          const y = H * (lo + (j + .55) * (hi - lo) / rows);
          P.pane(w * .74, H * .016, x, y, d / 2 + .15, 0x739baa, (i + j) % 3 ? 1 : 0);
          P.pane(d * .72, H * .013, x - w / 2 - .15, y, 0, 0x69909e, j % 3 ? 0 : 1, -Math.PI / 2);
        }
        for (const sy of [.17, .73]) P.box(w * .19, 1.4, d * .86, x - w * .30, H * (lo + sy * (hi - lo)), 0, alloy);
        P.light(.9, H * (hi - lo) * .86, 1, x + w * .40, cy, d / 2 + .35, c.accent);
      }
    }
    P.cyl(.85, 1.7, H * .085, -4, H * .967, 0, alloy, 5);
    return { tall: true };
  },
  lighthouse(P, S, c) {
    const H = S.person * 2350;
    P.cyl(9.7, 14.6, 4, 0, 2, 0, alloy, 8);
    P.cyl(6.3, 9.4, H * .69, 0, 4 + H * .345, 0, graphite, 6);
    for (const s of [-1, 1]) {
      P.beam([s * 6, H * .48, 0], [s * 10.4, H * .84, 0], 2.2, alloy);
      P.box(2.4, H * .21, 3.4, s * 10.4, H * .92, 0, graphite);
      if (!c.low) P.light(.8, H * .16, .65, s * 10.4, H * .92, 1.9, c.accent);
    }
    P.cyl(5.4, 7.4, 3.2, 0, H * .72, 0, alloy, 8);
    P.cyl(3.1, 3.5, H * .18, 0, H * .82, 0, graphite, 8);
    P.light(7.1, 5.2, 7.1, 0, H * .92, 0, 0x77d9cb);
    P.cyl(5.5, 5.0, 1.55, 0, H * .92 + 3.25, 0, alloy, 8);
    if (!c.low) for (const z of [-1, 1]) P.light(1.15, H * .43, .55, 0, H * .34, z * 7.5, c.accent);
    return { tall: true, light: [0, H * .00092, 0] };
  },
  crane(P, S, c) {
    const H = S.person * 1310, reach = Math.min(c.reach * 1000, 73);
    P.cyl(8.4, 10.5, 3.8, 0, 1.9, 0, graphite, 8);
    P.box(8, H, 7, 0, H / 2, -1, alloy);
    P.beam([0, H * .62, 0], [0, H, reach * .37], 3, graphite);
    P.box(6, 3.2, reach * .62, 0, H, reach * .27, c.roofC);
    const z = reach * .49;
    P.cyl(9.2, 7, 2, 0, H + 1.8, z, alloy, 8);
    for (const x of [-2.9, 2.9]) P.box(.8, 1.8, 5.7, x, H + 3.9, z, alloy);
    P.profile([[-3.5, 0], [3.5, 0], [3.8, 2.1], [2.4, 3.5], [-2.4, 3.5], [-3.8, 2.1]], 9, 0, H + 4.1, z, graphite);
    P.pane(4.6, 1.1, 0, H + 6.0, z + 4.65, 0x8bb3bf, 1);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      P.beam([0, H + 5, z], [sx * 5.8, H + 6.4, z + sz * 5.5], 1.1, alloy);
      P.ring(2.7, .59, sx * 5.8, H + 6.4, z + sz * 5.5, alloy, { rx: Math.PI / 2, segments: 10 });
      P.box(4.8, .36, .77, sx * 5.8, H + 6.47, z + sz * 5.5, c.accent, { yaw: sx * .63 });
      P.cyl(.61, .55, .65, sx * 5.8, H + 6.65, z + sz * 5.5, graphite, 7);
    }
    if (!c.low) {
      P.box(6, 7.2, 6, 0, H - 5, z, alloy);
      P.light(3.7, .65, .55, 0, H - 4.7, z + 3.15, cool);
      for (const x of [-2.1, 2.1]) P.box(.55, 7.4, 6.3, x, H - 5, z, graphite);
      P.box(6.25, 11.4, 1.1, 0, 9.5, 2.9, graphite);
      P.light(3.8, .68, .36, 0, 13.3, 3.6, c.accent);
      for (const f of [.30, .63]) P.box(9, 1.25, 8.1, 0, H * f, -1, graphite);
    }
    return { tall: true };
  }
};

export function neonSigns(P, S, c) {
  const H = S.person * 1150;
  for (const [x, z, k] of [[-8.5, -2, .82], [1, 1, 1], [9.5, -3, .60]]) {
    const h = H * k;
    P.box(5.3, 2.5, 6, x, 1.25, z, alloy);
    P.box(1.6, h, 1.7, x, h / 2, z, graphite);
    lightPanel(P, x, h * .66, z + 1.0, 7.8, h * .56, x < 1 ? c.accent : cool);
    P.box(8.4, 1.1, 2.6, x, h * .96, z + 1, alloy);
  }
  P.box(1.45, 2.45, 3.9, -8.5, H * .82, -2, alloy);
  P.box(1.45, 2.45, 4.1, 9.5, H * .60, -3, alloy);
  utilityWire(P, [-8.5, H*.82, -3.6], [9.5, H*.60, -4.6], 5.4, .52, graphite, c.low);
  utilityWire(P, [-8.5, H*.82, -1.0], [9.5, H*.60, -2.2], 3.75, .4, 0x65707a, c.low);
  P.ring(2.2, .45, -8.5, H * .88, -.95, cool, { segments: 12, lit: 4 });
  return { light: [.001, H * .00066, .002] };
}

export function holoTower(P, S, c) {
  const H = S.person * 2500;
  P.cyl(14, 20, 4, 0, 2, 0, graphite, 8);
  P.cyl(9, 14, 7, 0, 7, 0, alloy, 8);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3, x = Math.cos(a), z = Math.sin(a);
    P.beam([x * 12, 3, z * 12], [x * 15, H * .56, z * 15], 2.4, alloy);
    P.beam([x * 15, H * .56, z * 15], [x * 10, H * .71, z * 10], 2, graphite);
    if (!c.low) P.light(1.7, 4, 1.7, x * 10, H * .72, z * 10, c.accent);
  }
  P.ring(11, 1.2, 0, H * .18, 0, cool, { rx: Math.PI / 2, lit: c.low ? 0 : 4, segments: c.low ? 8 : 20 });
  P.cyl(5.7, 7.5, 5.5, 0, 12.1, 0, graphite, 10);
  if (!c.low) {
    P.cyl(3.6, 4.2, 2.6, 0, 15.9, 0, 0x708e99, 10);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      P.box(2.2, H * .12, 2.3, Math.cos(a) * 14, H * .48, Math.sin(a) * 14, graphite);
    }
  }
  // The projector has a visible optical path to the floating nested polyhedra.
  P.light(.8, H * .67, .8, 0, H * .52, 0, cool, 4);
  P.orb(7, H * .13, 7, 0, H * .83, 0, cool, { segments: 4, rows: 2, lit: 4 });
  if (!c.low) P.ring(9, .65, 0, H * .83, 0, c.accent, { rx: 1.06, rz: .42, lit: 4 });
  return { tall: true, light: [0, H * .00083, 0] };
}

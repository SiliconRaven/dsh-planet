// M3a work stations and garden bits on an island: a construction site, a steam machine, a computer
// desk, a blueprint table, a telescope, a whiteboard and a flower bed. layoutIsland() places them
// (placeStations), buildIslandGeometry() merges them into the island mesh (buildStations).
//
// Each station is a template in its own frame: the people working at it stand at `slots` (they all
// face +Z, toward the station), its solid parts are `blocks` (circles that go into the island's
// obstacles: nobody is routed through them or stands in them). Lengths in planet millimetres; the
// numbers the poses reach for are in characters/stationDims.js (ST).
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, IcosahedronGeometry, Matrix4, PlaneGeometry, SphereGeometry, Vector3 } from "three";
import { ST, panelZ } from "./characters/stationDims.js";
import { angleDiff, yawOf } from "./util.js";
import { MAT } from "./geo.js";
import { solidProfile } from "./house-parts.js";
import { STATION_LOOKS } from "./stationLooks.js";
import { PIECES, WORKS } from "./works.js";
import { workFor } from "./workLooks.js";

const MM = 0.001;
const BODY_R = 0.009; // same as islands.js (kept local to avoid an import cycle)

/**
 * Templates: slots [x, z] (mm), blocks [x, z, rad] (mm), depth = how far the station reaches out (mm).
 * face: which way the workers turn (M3b-2: so they do not show the default camera their backs)
 *   side   the work is in front of them: they stand three-quarters on to the camera
 *   front  self-contained work (their props come with the pose), the building behind them: they face it
 *   sea    the telescope looks out to sea: put on the coast nearest the camera
 * specialty: the M3b §3.4 buildings (works.js), one per top-two line of work.
 */
const grown = (list) => list.map(([x, z, r]) => [x * 1.5, -14 + (z + 14) * 1.5, r * 1.5]);
export const STATION_DEFS = {
  site: { slots: [[11.5, 0], [-11.5, 0]], blocks: [[8.5, 24, 11], [-8.5, 24, 11]], depth: 36, work: true, face: "side" },
  machine: { slots: [[0, 0]], blocks: [[1, 19.5, 10.5]], depth: 31, work: true, face: "side" },
  // (the floor chair behind the slot is not a block: a slot boxed in from both sides cannot be walked to)
  desk: { slots: [[0, 0]], blocks: [[0, 14, 8.5]], depth: 23, work: true, face: "side" },
  blueprint: { slots: [[11, 0], [-11, 0]], blocks: [[8, 16, 8.5], [-8, 16, 8.5]], depth: 25, work: true, face: "side" },
  telescope: { slots: [[0, 0]], blocks: [[0, 19, 7.5]], depth: 30, work: true, shore: true, face: "sea" },
  whiteboard: { slots: [[0, 0]], blocks: [[-14, 14.6, 4.5], [-6, 14.6, 4.5], [2, 14.6, 4.5], [10, 14.6, 4.5]], depth: 18, work: true, face: "side" },
  flowers: { slots: [[11, 0], [-11, 0]], blocks: [[-9, 14.5, 6], [0, 14.5, 6], [9, 14.5, 6]], depth: 21, work: false, face: "side" },
  // specialty buildings: the hammer's brick walls (yard), the M3a machine (engine) and telescope (observatory) in front
  yard: { slots: [[-12, 0], [12, 0]], blocks: [[-14.5, 16, 7], [9.5, 16, 7], ...grown([[-12, -26, 13.5], [12, -26, 13.5], [-31, -22, 5], [32, -10, 9]])], depth: 23, work: true, face: "front", specialty: "workshop" },
  engine: { slots: [[0, 0]], blocks: [[1, 19.5, 10.5], ...grown([[-11.5, -30, 14.5], [11.5, -30, 14.5]])], depth: 31, work: true, face: "side", specialty: "machine" },
  library: { slots: [[-11, 0], [11, 0]], blocks: grown([[-11, -30, 15.5], [11, -30, 15.5], [30, -22, 11]]), depth: 8, work: true, face: "front", specialty: "library" },
  observatory: { slots: [[0, 0]], blocks: [[0, 19, 7.5], ...grown([[0, -30, 19]])], depth: 30, work: true, face: "side", specialty: "observatory" },
  radioHut: { slots: [[0, 0]], blocks: [[0, 11, 5.5], ...grown([[-2, -25, 14], [26, -26, 7]])], depth: 17, work: true, face: "front", specialty: "radio" },
  guild: { slots: [[-11, 0], [11, 0]], blocks: grown([[-12, -32, 17], [12, -32, 17]]), depth: 8, work: true, face: "front", specialty: "guild" },
};
/** Which stations an island gets, most wanted first; small islands stop early (see budget). */
// (works.js models the specialty buildings small; they are grown by WORK_K about z = WORK_Z, the small pieces by PIECE_K)
export const WORK_K = 1.5, WORK_Z = -14, PIECE_K = 1.25;
export const STATION_ORDER = ["site", "machine", "desk", "flowers", "blueprint", "whiteboard", "telescope"];
export const stationBudget = (r) => (r < 0.145 ? 4 : r < 0.165 ? 5 : r < 0.18 ? 6 : 7);

/** island-local point of a template point (mm) for a station at (x, z) facing yaw */
function toIsland(st, lx, lz) {
  const c = Math.cos(st.yaw), s = Math.sin(st.yaw);
  return [st.x + (lx * c + lz * s) * MM, st.z + (-lx * s + lz * c) * MM];
}

/** A coarse spatial hash of circles (points have r = 0): "is anything within d of (x, z)?" fast. */
function circleHash(cell = 0.02) {
  const map = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  return {
    add(x, z, r, item) {
      for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) {
        const k = key(i, j);
        let l = map.get(k);
        if (!l) map.set(k, (l = []));
        l.push(item);
      }
    },
    /** true when some item has dist(x, z) < item.r + d */
    hit(x, z, d, maxR = 0.07) {
      const q = d + maxR;
      for (let i = Math.floor((x - q) / cell); i <= Math.floor((x + q) / cell); i++) for (let j = Math.floor((z - q) / cell); j <= Math.floor((z + q) / cell); j++) {
        const l = map.get(key(i, j));
        if (!l) continue;
        for (const o of l) { const dx = o.x - x, dz = o.z - z, rr = o.r + d; if (dx * dx + dz * dz < rr * rr) return true; }
      }
      return false;
    },
  };
}

/**
 * Place the stations (budget by island size, priority order; the specialty buildings after the first
 * three work stations). `L`: { r, edge(a), inside(x, z, margin), loopR, dock, workA, dockA, viewA,
 * district? (plan.js: { x, z, r }, where they gather) }; `taken`: what must stay clear: { spots:
 * [[x, z]], circles: [{ x, z, rad }] (houses, pole, plaza, the pond's shore, the plan's lots) };
 * `works`: station kinds of the island's top two lines of work.
 * Returns [{ kind, x, z, yaw, slots: [[x, z, yaw]], blocks: [{ x, z, rad }] }] in island units.
 */
export function placeStations(L, taken, works = []) {
  const it = placeStationsSteps(L, taken, works);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
export function* placeStationsSteps(L, taken, works = []) {
  const out = [];
  const budget = stationBudget(L.r);
  // Planner 2.0: place specialty buildings FIRST (on reserved commercial pads when available) so dense
  // level-6 islands never crowd them out or degrade them into small pieces.
  const specWorks = works.filter((k) => STATION_DEFS[k]);
  const order = [...specWorks, ...STATION_ORDER];
  const spots = circleHash(), circles = circleHash(), used = circleHash(), usedS = circleHash();
  for (const [x, z] of taken.spots) spots.add(x, z, 0, { x, z, r: 0 });
  let maxC = 0;
  for (const o of taken.circles) { circles.add(x0(o), z0(o), o.rad, { x: o.x, z: o.z, r: o.rad }); maxC = Math.max(maxC, o.rad); }
  let maxB = 0;
  const viewA = L.viewA ?? L.dockA + Math.PI / 2;
  const V = [Math.cos(viewA) * L.r * 3.2, Math.sin(viewA) * L.r * 3.2];
  const dockOff = (x, z) => {
    // distance from the street that runs from the plaza out along the dock
    const ca = Math.cos(L.dockA), sa = Math.sin(L.dockA);
    const along = x * ca + z * sa, across = Math.abs(-x * sa + z * ca);
    return along < 0 ? Math.hypot(x, z) : across;
  };
  const workE = L.edge(L.workA);
  const reservedPads = Array.isArray(L.specialtySlots) ? L.specialtySlots : [];
  let nWork = 0, nM3a = 0;
  for (const kind of order) {
    const def = STATION_DEFS[kind];
    const isWork = !!def.specialty;
    if (!isWork && nM3a >= budget - out.filter((s2) => s2.specialty).length) continue;
    const cands = [];
    // Dedicated commercial-ring pads reserved by Planner 2.0: try them first with high priority.
    if (isWork && reservedPads.length) {
      const padOrder = [reservedPads[nWork % reservedPads.length], ...reservedPads.filter((_, idx) => idx !== nWork % reservedPads.length)];
      for (const [pi, pad] of padOrder.entries()) {
        if (!pad) continue;
        const baseYaw = Number.isFinite(pad.yaw) ? pad.yaw : yawOf(-pad.x, -pad.z);
        const toCam = yawOf(V[0] - pad.x, V[1] - pad.z);
        // Try pad center and local offsets (specialty buildings like yard are ~115mm wide, sitting behind worker slots at z=0).
        const fx = Math.sin(baseYaw), fz = Math.cos(baseYaw);
        const yaws = [baseYaw, baseYaw + Math.PI, toCam + 0.22, toCam - 0.22, baseYaw + Math.PI / 2, baseYaw - Math.PI / 2, baseYaw + 0.78, baseYaw - 0.78];
        for (const [oi, off] of [[0, 0], [0.018, 0], [-0.018, 0], [0, 0.020], [0, -0.020], [0.024, 0.018], [0.024, -0.018], [-0.024, 0.018], [-0.024, -0.018]].entries()) {
          const px = pad.x + fx * off[0] - fz * off[1], pz = pad.z + fz * off[0] + fx * off[1];
          const rho = Math.hypot(px, pz), a = Math.atan2(pz, px);
          for (const [yi, yw] of yaws.entries()) {
            cands.push([-100 + pi * 2 + oi * 0.1 + yi * 0.02, a, rho, yw, true]);
          }
        }
      }
    }
    const step = Math.max(0.006, L.r / 40);
    const specA = L.workA + (nWork ? -1 : 1) * 1.35;
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      const rhoMax = L.edge(a) - (def.shore ? def.depth * MM + 0.006 : 0.01);
      for (let rho = 0.05; rho <= rhoMax + 1e-9; rho += step) {
        const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
        let score;
        // (M4: the plan's work district: the work stations in its middle, the specialty buildings round it)
        const D = L.district, dD = D ? Math.hypot(x - D.x, z - D.z) : 0;
        if (def.shore) score = (rhoMax - rho) * 30 + Math.abs(angleDiff(a, viewA)) * 0.6;
        else if (D && isWork) score = Math.abs(dD - D.r * 0.72) * 6 + Math.abs(angleDiff(a, specA)) * 0.05;
        else if (D && def.work) score = dD * 6 + Math.abs(angleDiff(a, L.workA)) * 0.05;
        else if (isWork) score = Math.abs(angleDiff(a, specA)) * 0.8 + Math.abs(rho - L.edge(a) * 0.56) * 5;
        else if (def.work) score = Math.abs(angleDiff(a, L.workA)) + Math.abs(rho - workE * 0.5) * 6;
        else score = Math.abs(rho - (L.loopR + 0.035)) * 12 + Math.abs(angleDiff(a, L.dockA + Math.PI * 0.5)) * 0.15;
        if (def.face === "sea") { cands.push([score, a, rho, yawOf(Math.cos(a), Math.sin(a)), false]); continue; }
        const toCam = yawOf(V[0] - x, V[1] - z);
        const offs = def.face === "front" ? [0.22, -0.22] : [1.0, -1.0];
        cands.push([score, a, rho, toCam + offs[0], false], [score + 0.002, a, rho, toCam + offs[1], false]);
        // (the old way, facing out to sea, when nothing turned toward the camera fits)
        cands.push([score + (isWork ? 0.9 : 0.5), a, rho, yawOf(Math.cos(a), Math.sin(a)), false]);
        // (M4: a building in the work district may stand side-on to the middle of the island, its
        // way in along its front)
        if (D && isWork) cands.push([score + 0.35, a, rho, yawOf(-Math.sin(a), Math.cos(a)), false], [score + 0.36, a, rho, yawOf(Math.sin(a), -Math.cos(a)), false]);
      }
    }
    cands.sort((p, q) => p[0] - q[0]);
    let tried = 0;
    for (const [, a, rho, yaw, fromPad] of cands) {
      if (++tried % 400 === 0) yield "s-cand";
      // (the best-placed few thousand are enough: a station that fits none of them does not fit)
      if (tried > 6500) break;
      const st = { kind, x: Math.cos(a) * rho, z: Math.sin(a) * rho, yaw };
      const slots = def.slots.map(([sx, sz]) => { const [x, z] = toIsland(st, sx, sz); return [x, z, st.yaw]; });
      // slots first: a cheap test that rules most places out
      if (!slots.every(([x, z]) => L.inside(x, z, 0.008) && !spots.hit(x, z, 2 * BODY_R + 0.004, 0) && !circles.hit(x, z, 0.012, maxC))) continue;
      const blocks = def.blocks.map(([bx, bz, br]) => { const [x, z] = toIsland(st, bx, bz); return { x, z, rad: br * MM }; });
      const blockOk = blocks.every((b) => {
        const d = Math.hypot(b.x, b.z);
        if (!L.inside(b.x, b.z, b.rad + 0.003)) return false;
        if (circles.hit(b.x, b.z, b.rad + 0.003, maxC)) return false;
        if (dockOff(b.x, b.z) < L.dock.width / 2 + b.rad + 0.004) return false;
        if (Math.abs(d - L.loopR) < b.rad + BODY_R + 0.003) return false;
        if (spots.hit(b.x, b.z, b.rad + BODY_R + 0.002, 0)) return false;
        if (used.hit(b.x, b.z, b.rad + 0.004, maxB)) return false;
        if (usedS.hit(b.x, b.z, b.rad + BODY_R + 0.003, 0)) return false;
        // (a specialty building does not sit on a path; reserved commercial pads hug the sidewalk edge cleanly)
        if (def.specialty && L.pathDist && L.pathDist(b.x, b.z) < (fromPad ? L.pathW * 0.85 : L.pathW + b.rad * 0.75)) return false;
        return true;
      });
      if (!blockOk) continue;
      const slotOk = slots.every(([x, z]) => {
        const d = Math.hypot(x, z);
        if (!L.inside(x, z, 0.008)) return false;
        if (circles.hit(x, z, 0.012, maxC)) return false;
        if (dockOff(x, z) < L.dock.width / 2 + BODY_R + 0.002) return false;
        if (Math.abs(d - L.loopR) < 0.014) return false;
        if (spots.hit(x, z, 2 * BODY_R + 0.004, 0)) return false;
        if (usedS.hit(x, z, 2 * BODY_R + 0.004, 0)) return false;
        if (used.hit(x, z, BODY_R + 0.003, maxB)) return false;
        return true;
      });
      if (!slotOk) continue;
      // a clear way in from the island's middle (or out to the facing street on reserved commercial pads)
      const dirClear = (x, z, dx, dz) => [0.012, 0.022, 0.032].every((k) => {
        const px = x + dx * k, pz = z + dz * k;
        return !blocks.some((b2) => Math.hypot(b2.x - px, b2.z - pz) < b2.rad + BODY_R * 0.95)
          && !used.hit(px, pz, BODY_R * 0.95, maxB);
      });
      const wayOk = slots.every(([x, z]) => {
        const d = Math.hypot(x, z) || 1;
        if (dirClear(x, z, -x / d, -z / d)) return true;
        if (fromPad) {
          const sx = Math.sin(yaw), sz = Math.cos(yaw);
          return dirClear(x, z, sx, sz) || dirClear(x, z, -sx, -sz);
        }
        return false;
      });
      if (!wayOk) continue;
      st.blocks = blocks;
      st.slots = slots;
      if (def.specialty) st.specialty = def.specialty;
      out.push(st);
      for (const b of blocks) { used.add(b.x, b.z, b.rad, { x: b.x, z: b.z, r: b.rad }); maxB = Math.max(maxB, b.rad); }
      for (const [x, z] of slots) usedS.add(x, z, 0, { x, z, r: 0 });
      break;
    }
    if (isWork) nWork++;
    else if (out.some((s2) => s2.kind === kind)) nM3a++;
    yield "s-kind";
  }
  return out;
}
const x0 = (o) => o.x, z0 = (o) => o.z;

// ---------------------------------------------------------------- geometry

const _c = new Color();
function paint(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  _c.setHex(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  if (g.attributes.uv) g.deleteAttribute("uv");
  return g;
}

const C = {
  wood: 0xc8935a, woodLight: 0xdcae74, woodDark: 0x8a5d38, plank: 0xe2b77c, metal: 0x6b7486, metalDark: 0x3e4554,
  brass: 0xd49a45, copper: 0xc7773f, steel: 0x9aa3b4, white: 0xf6f7f9, screen: 0x1b2433, cushion: 0xd9604c,
  blue: 0x3b78c2, line: 0xeaf3ff, soil: 0x7a5233, leaf: 0x4f9e45, red: 0xe0524f, green: 0x3ccb7f, yellow: 0xffc83d,
};

/**
 * Model one station: `emit(geometry, hex)` gets each part already in island-local coordinates.
 * `groundY` is the island's grass height; `snow` dusts the tops white.
 */
export function buildStation(emit, st, groundY, snow, more = {}) {
  const m = new Matrix4().makeRotationY(st.yaw).setPosition(st.x, groundY, st.z);
  const s = new Matrix4().makeScale(MM, MM, MM);
  const put = (geo, hex, mat, uv, opt) => { geo.applyMatrix4(s); geo.applyMatrix4(m); emit(geo, hex, mat, uv, opt); };
  const variants = Object.hasOwn(STATION_LOOKS, more.look) ? STATION_LOOKS[more.look] : null;
  const themed = variants && Object.hasOwn(variants, st.kind) ? variants[st.kind] : null;
  if (themed || WORKS[st.kind] || more.piece) {
    const P = workHelpers(put, (geo, hex, lit) => {
      geo.applyMatrix4(s).applyMatrix4(m);
      if (more.glass) more.glass(geo, hex, lit);
      else if (themed) emit(geo, hex);
    }, (x, y, z) => {
      const v = new Vector3(x * MM, y * MM, z * MM).applyMatrix4(m);
      more.smoke?.([v.x, v.y, v.z]);
    }, more.piece ? PIECE_K : themed ? 1 : WORK_K);
    if (themed) { themed(P, more.pal, snow); return; }
    if (more.piece) { PIECES[more.piece]?.(P, { pal: more.pal ?? {}, snow }); return; }
    // the station part the worker uses (the M3a machine, the telescope) stands in front of them
    if (st.kind === "engine") buildStation(emit, { ...st, kind: "machine" }, groundY, snow, more);
    if (st.kind === "observatory") buildStation(emit, { ...st, kind: "telescope" }, groundY, snow, more);
    workFor(more.look, st.kind)(P, { pal: more.pal ?? {}, snow, look: more.look });
    return;
  }
  /** box w×h×d (mm) centred at (x, y, z), rotated (rx, ry, rz) about its centre */
  const box = (w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) => {
    const g = new BoxGeometry(w, h, d);
    if (rx || ry || rz) { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); }
    g.translate(x, y, z);
    put(g, hex);
  };
  const cyl = (r0, r1, h, x, y, z, hex, seg = 8, rx = 0, rz = 0, ry = 0) => {
    const g = new CylinderGeometry(r0, r1, h, seg);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    put(g, hex);
  };
  /** a beam from a to b (mm), square section t */
  const beam = (a, b, t, hex) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    const g = new BoxGeometry(t, len, t);
    // rotate +Y onto (dx, dy, dz)
    const ry = Math.atan2(dx, dz), rx = Math.acos(Math.max(-1, Math.min(1, dy / len)));
    g.rotateX(rx); g.rotateY(ry);
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    put(g, hex);
  };
  const dust = (w, d, x, y, z) => { if (snow) box(w, 0.8, d, x, y + 0.5, z, 0xf4f8fb); };

  switch (st.kind) {
    case "site": {
      // a half-built house: floor, corner posts, a stud in front of each worker, beams, half the walls
      // planked, an A-frame truss over the finished half, a scaffold on the open side, spare planks
      const z0 = 13, z1 = 33, x0 = -15, x1 = 15;
      box(31, 1.4, 21, 0, 0.7, (z0 + z1) / 2, C.woodDark);
      for (const x of [x0, x1]) for (const z of [z0 + 0.9, z1 - 0.9]) box(1.8, 25, 1.8, x, 1.4 + 12.5, z, C.wood);
      for (const x of [11.5, -11.5]) box(1.6, 23.5, 1.6, x, 1.4 + 11.75, z0 + 0.9, C.woodLight); // the studs being nailed
      box(31, 1.6, 1.6, 0, 11.2, z0 + 0.9, C.wood);    // front beams
      box(31, 1.6, 1.6, 0, 25.5, z0 + 0.9, C.wood);
      box(1.6, 1.6, 21, x1, 25.5, (z0 + z1) / 2, C.wood); // left top beam
      box(31, 1.6, 1.6, 0, 25.5, z1 - 0.9, C.wood);    // back top beam
      for (let k = 0; k < 4; k++) box(31, 2.8, 0.9, 0, 2.9 + k * 3.1, z1 - 0.5, k % 2 ? C.plank : C.woodLight); // back wall, half done
      for (let k = 0; k < 7; k++) box(0.9, 2.8, 20, x1 + 0.5, 2.9 + k * 3.1, (z0 + z1) / 2, k % 2 ? C.plank : C.woodLight); // left wall
      // A-frame trusses (front and back) and a ridge beam
      for (const z of [z0 + 0.9, z1 - 0.9]) { beam([x1, 26, z], [0, 35, z], 1.5, C.woodDark); beam([x0, 26, z], [0, 35, z], 1.5, C.woodDark); }
      box(1.5, 1.5, 21, 0, 35, (z0 + z1) / 2, C.woodDark);
      for (let k = 0; k < 3; k++) { // a few roof boards on the left slope
        const t = 0.2 + k * 0.26;
        box(2.8, 1.0, 21, x1 * (1 - t), 26 + 9 * t + 0.9, (z0 + z1) / 2, C.plank, 0, 0, -0.54);
      }
      // scaffold on the right: two poles, two plank decks, a cross brace
      const sx = x0 - 3.5;
      for (const z of [z0 + 2, z1 - 2]) box(1.2, 30, 1.2, sx, 15, z, C.steel);
      for (const y of [11, 21]) box(4.2, 0.8, 21, sx + 0.6, y, (z0 + z1) / 2, C.plank);
      beam([sx, 2, z0 + 2], [sx, 20, z1 - 2], 0.8, C.steel);
      // spare planks and a bucket of nails beside the floor
      for (let k = 0; k < 3; k++) box(3.4, 0.9, 14, x1 + 5.5, 0.45 + k * 0.95, z1 - 8 + k * 0.4, k % 2 ? C.plank : C.woodLight, 0, 0.08 * k);
      cyl(1.8, 1.5, 2.8, x1 + 5.5, 1.4, z0 + 2, C.metal, 8);
      dust(31, 21, 0, 35.5, (z0 + z1) / 2);
      break;
    }
    case "machine": {
      const M = ST.machine;
      box(22, 3, 16, 1, 1.5, 19.5, C.metalDark);                     // plinth
      cyl(6.5, 6.5, 17, 4, 3 + 8.5, 21.5, C.copper, 12);              // boiler
      for (const y of [6, 12, 18]) cyl(6.85, 6.85, 1, 4, y, 21.5, C.brass, 12);
      { const g = new SphereGeometry(6.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(4, 20, 21.5); put(g, C.copper); }
      cyl(1.6, 1.8, 15, M.pipeTop[0], 28.5, M.pipeTop[2], C.metalDark, 8); // chimney pipe
      cyl(2.3, 2.3, 1.4, M.pipeTop[0], M.pipeTop[1] - 1, M.pipeTop[2], C.metal, 8);
      // a big gear and a small one on the right side (−X), facing sideways
      for (const [gr, gy, gz] of [[6, 12.5, 20.5], [3.4, 21.5, 25]]) {
        cyl(gr, gr, 1.6, -7.6, gy, gz, C.steel, 12, 0, Math.PI / 2);
        const teeth = Math.round(gr * 2);
        for (let k = 0; k < teeth; k++) {
          const a = (k / teeth) * Math.PI * 2;
          box(1.6, 1.5, 1.5, -7.6, gy + Math.cos(a) * (gr + 0.6), gz + Math.sin(a) * (gr + 0.6), C.steel, a);
        }
        cyl(1.2, 1.2, 2.4, -7.6, gy, gz, C.metalDark, 6, 0, Math.PI / 2);
      }
      // control panel, slanted toward the operator, buttons and a gauge
      box(15, 10, 4, -0.5, 9.4, 12.6, C.metal, 0.32);
      box(15.4, 0.8, 4.4, -0.5, 14.6, 14.0, C.metalDark, 0.32);
      const bc = [C.red, C.green, C.yellow];
      M.buttons.forEach(([bx, by], i) => cyl(1.0, 1.0, 1.0, bx, by, panelZ(by) - 0.3, bc[i], 8, Math.PI / 2 + 0.32));
      cyl(2.5, 2.5, 0.8, M.gauge[0], M.gauge[1], M.gauge[2] + 0.4, C.white, 12, Math.PI / 2);
      cyl(2.9, 2.9, 0.6, M.gauge[0], M.gauge[1], M.gauge[2] + 0.75, C.brass, 12, Math.PI / 2);
      box(0.35, 2.0, 0.3, M.gauge[0] + 0.5, M.gauge[1] + 0.6, M.gauge[2] - 0.15, C.red, 0, 0, -0.5);
      box(2.2, 7.6, 1.4, M.gauge[0], M.gauge[1] - 4.6, M.gauge[2] + 1.8, C.metalDark);
      // the lever's bracket (the lever itself moves: the character layer draws it)
      box(2.4, 3.2, 3.2, M.lever[0], M.lever[1] - 0.6, M.lever[2] + 0.6, C.metalDark);
      dust(22, 16, 1, 3.2, 19.5);
      break;
    }
    case "desk": {
      const D = ST.desk;
      box(24, 1.2, D.back - D.front, 0, D.topY, (D.front + D.back) / 2, C.wood);
      for (const x of [-10.8, 10.8]) for (const z of [D.front + 1, D.back - 1]) box(1.4, D.topY - 0.6, 1.4, x, (D.topY - 0.6) / 2, z, C.woodDark);
      // monitor on a stand: dark screen face (the layer lights it while someone works here)
      box(6, 0.6, 3.6, 0, D.topY + 0.9, 18.2, C.metalDark);
      box(1.4, 6.4, 1.1, 0, D.topY + 3.8, 18.9, C.metalDark);
      box(D.screenW + 1.6, D.screenH + 1.6, 1.4, 0, D.screen[1], D.screen[2] + 0.9, C.metalDark);
      box(D.screenW, D.screenH, 0.3, 0, D.screen[1], D.screen[2] + 0.1, C.screen);
      box(11, 0.7, 3.6, 0, D.keyY, D.keyZ, 0xd6dbe4);                   // keyboard
      for (let r = 0; r < 3; r++) box(9.6, 0.25, 0.5, 0, D.keyY + 0.45, D.keyZ - 1.1 + r * 1.1, 0xa9b1bf);
      box(2, 0.8, 3, -8.6, D.topY + 0.9, 11.8, 0xd6dbe4);               // mouse
      cyl(1.3, 1.2, 2.6, 8.6, D.topY + 1.9, 12.6, 0xffffff, 8);          // mug
      cyl(1.35, 1.35, 0.4, 8.6, D.topY + 3.0, 12.6, 0x6b3f22, 8);
      // floor chair: cushion and a reclined back
      box(11.5, 1.3, 10.5, 0, 0.65, -0.8, C.cushion);
      box(10.5, 10, 1.6, 0, 5.6, -9.8, C.cushion, -0.26);
      box(11, 1, 6, 0, 0.5, -8.2, 0x9b3f33);
      dust(24, 11, 0, D.topY + 0.6, (D.front + D.back) / 2);
      break;
    }
    case "blueprint": {
      const B = ST.blueprint;
      box(32, 1.2, B.farZ - B.edgeZ, 0, B.topY - 0.6, (B.edgeZ + B.farZ) / 2, C.wood);
      for (const x of [-14.5, 14.5]) for (const z of [B.edgeZ + 1, B.farZ - 1]) box(1.4, B.topY - 1.2, 1.4, x, (B.topY - 1.2) / 2, z, C.woodDark);
      box(29, 1, 1, 0, 3, (B.edgeZ + B.farZ) / 2, C.woodDark);
      // the plan: a blue sheet with a white house outline, rooms and a door swing
      const y = B.topY + 0.15, cz = (B.edgeZ + B.farZ) / 2;
      box(26, 0.3, 10, 0, y, cz, C.blue, 0, 0.04);
      const ln = (w, d, x, z) => box(w, 0.25, d, x, y + 0.2, z, C.line, 0, 0.04);
      ln(18, 0.4, -1, cz - 3.4); ln(18, 0.4, -1, cz + 3.4); ln(0.4, 7.2, -10, cz); ln(0.4, 7.2, 8, cz);
      ln(0.4, 7.2, -2, cz); ln(6, 0.4, 5, cz); ln(3, 0.3, -6, cz - 1.4); ln(3, 0.3, -6, cz + 1);
      box(1.2, 0.6, 6, 11.5, y + 0.3, cz, 0xf4f0e6); // a rolled-up plan
      cyl(1.1, 1.1, 9, 11.8, y + 0.9, cz + 2.5, 0xf4f0e6, 8, Math.PI / 2);
      box(0.6, 0.6, 7, -12, y + 0.35, cz + 1.5, C.yellow, 0, 0.5); // pencil
      dust(32, 12, 0, B.topY, cz);
      break;
    }
    case "telescope": {
      const T = ST.telescope;
      // tripod
      const head = [0, 13, 17];
      for (const foot of [[0, 0, 26], [6.5, 0, 10.5], [-6.5, 0, 10.5]]) beam(head, foot, 0.9, C.woodDark);
      cyl(1.6, 1.6, 2, head[0], head[1] + 0.6, head[2], C.metalDark, 8);
      // tube pointing out to sea and up, a diagonal eyepiece on its back end pointing up at the viewer
      const back = [0, 15.2, 14.6], dir = [0, Math.sin(0.55), Math.cos(0.55)], len = 22;
      const mid = [back[0], back[1] + dir[1] * len / 2, back[2] + dir[2] * len / 2];
      // the cylinder axis is +Y; tilt it forward so it points along dir (the wide end is the lens)
      { const g = new CylinderGeometry(2.6, 2.0, len, 12); g.rotateX(Math.PI / 2 - 0.55); g.translate(mid[0], mid[1], mid[2]); put(g, C.brass); }
      for (const t of [0.15, 0.6, 0.96]) {
        const g = new CylinderGeometry(2.75 - 0.5 * (1 - t), 2.75 - 0.5 * (1 - t), 1.1, 12); g.rotateX(Math.PI / 2 - 0.55);
        g.translate(back[0], back[1] + dir[1] * len * t, back[2] + dir[2] * len * t); put(g, t > 0.9 ? 0x9fd8f0 : C.metalDark);
      }
      beam([0, back[1], back[2]], [0, back[1], T.eye[2] - 1], 2.4, C.metalDark); // the diagonal
      cyl(1.2, 1.3, T.eye[1] - back[1], T.eye[0], (T.eye[1] + back[1]) / 2, T.eye[2], C.metalDark, 8); // eyepiece
      cyl(0.9, 0.9, 0.8, T.eye[0], T.eye[1] - 0.3, T.eye[2], 0x222831, 8);
      cyl(1.1, 1.1, 2.6, T.knob[0], T.knob[1], T.knob[2], C.metal, 8, 0, Math.PI / 2);
      break;
    }
    case "whiteboard": {
      const W = ST.board;
      const cx = (W.x0 + W.x1) / 2 - 0.5, w = W.x1 - W.x0 + 7, y0 = W.y0 - 2.5, y1 = W.y1 + 3, cz = W.faceZ + 0.7;
      box(w, y1 - y0, 1.2, cx, (y0 + y1) / 2, cz, C.white);
      for (const y of [y0, y1]) box(w + 1.2, 1, 1.6, cx, y, cz, C.steel);
      for (const x of [cx - w / 2, cx + w / 2]) box(1, y1 - y0 + 1, 1.6, x, (y0 + y1) / 2, cz, C.steel);
      for (const x of [cx - w / 2 + 1.5, cx + w / 2 - 1.5]) { box(1.2, y0, 1.2, x, y0 / 2, cz, C.steel); box(1.6, 1, 9, x, 0.5, cz, C.metalDark); }
      box(w - 4, 0.7, 2.2, cx, y0 - 0.9, cz - 1.4, C.steel); // marker tray
      cyl(0.45, 0.45, 3.2, cx - 4, y0 - 0.3, cz - 1.5, C.red, 6, 0, Math.PI / 2);
      cyl(0.45, 0.45, 3.2, cx + 2, y0 - 0.3, cz - 1.5, C.blue, 6, 0, Math.PI / 2);
      box(5, 1.6, 0.4, cx + w / 2 - 5, y1 - 2.2, cz - 0.7, 0xffe07a); // a sticky note
      box(4, 1.6, 0.4, cx + w / 2 - 5, y1 - 4.4, cz - 0.7, 0x9fe0b6);
      break;
    }
    case "flowers": {
      const F = ST.flowers;
      const cz = (F.z0 + F.z1) / 2, w = 30, d = F.z1 - F.z0;
      box(w - 1, F.soilY, d - 1, 0, F.soilY / 2, cz, C.soil);
      for (const z of [F.z0, F.z1]) box(w, 2.8, 0.9, 0, 1.4, z, C.woodLight);
      for (const x of [-w / 2, w / 2]) box(0.9, 2.8, d, x, 1.4, cz, C.woodLight);
      const petals = [0xff6f91, 0xffc83d, 0xffffff, 0xb983ff, 0xff8a5c, 0xff5a7a];
      let k = 0;
      for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 2; iz++) {
        const x = -11.5 + ix * 5.75 + (iz ? 2.4 : 0), z = F.z0 + 3 + iz * 4.4, h = 4.5 + ((ix * 7 + iz * 3) % 4) * 0.8;
        cyl(0.3, 0.35, h, x, F.soilY + h / 2, z, C.leaf, 4);
        { const g = new SphereGeometry(1, 6, 4); g.scale(1.6, 0.5, 0.9); g.rotateY(ix + iz); g.translate(x + 0.9, F.soilY + h * 0.45, z); put(g, C.leaf); }
        { const g = new IcosahedronGeometry(1.55, 0); g.scale(1, 0.75, 1); g.translate(x, F.soilY + h + 0.6, z); put(g, petals[k++ % petals.length]); }
        { const g = new SphereGeometry(0.6, 5, 4); g.translate(x, F.soilY + h + 1.25, z); put(g, 0xffe15a); }
      }
      break;
    }
    default: break;
  }
}

/**
 * Helpers for works.js, in the station frame (mm): put(geometry, hex, mat, uv, opt) emits a toon
 * part, glass(geometry, hex, lit) a window or a light, smoke(x, y, z) a chimney top.
 */
export function workHelpers(put0, glass0, smoke0, K = WORK_K) {
  // the buildings are modelled small and grown by K about the line just behind the worker (z = −14):
  // house-sized, still clear of the worker; P.near(fn) models the worker's own things at 1 : 1
  const Mb = new Matrix4().makeTranslation(0, 0, WORK_Z).multiply(new Matrix4().makeScale(K, K, K)).multiply(new Matrix4().makeTranslation(0, 0, -WORK_Z));
  let near = false;
  const put = (g, ...a) => { if (K !== 1 && !near) g.applyMatrix4(Mb); put0(g, ...a); };
  const glass = (g, ...a) => { if (K !== 1 && !near) g.applyMatrix4(Mb); glass0(g, ...a); };
  const smoke = (x, y, z) => { if (near) return smoke0(x, y, z); const v = new Vector3(x, y, z).applyMatrix4(Mb); return smoke0(v.x, v.y, v.z); };
  const rot = (g, o) => { if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); return g; };
  const opt = (o) => ({ hull: o.hull, lines: o.lines });
  const P = {
    box(w, h, d, x, y, z, hex, o = {}) { const g = rot(new BoxGeometry(w, h, d), o); g.translate(x, y, z); put(g, hex, o.mat, o.uv, opt(o)); },
    cyl(r0, r1, h, x, y, z, hex, o = {}) { const g = rot(new CylinderGeometry(r0, r1, h, o.seg ?? 8), o); g.translate(x, y, z); put(g, hex, o.mat, o.uv, opt(o)); },
    beam(a, b, t, hex, hull = true) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
      g.rotateY(Math.atan2(dx, dz));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      put(g, hex, MAT.wood, null, { hull: hull ? undefined : false });
    },
    profile(points, depth, x, y, z, hex) { solidProfile({ part: put }, points, depth, { x, y, z }, hex, MAT.plain); },
    mark(w, h, x, y, z, hex) {
      const g = new PlaneGeometry(w, h).rotateY(Math.PI).translate(x, y, z);
      put(g, hex, MAT.plain, null, { hull: false });
    },
    tri(pts, hex) {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pts.flat()), 3));
      g.computeVertexNormals();
      put(g, hex, MAT.wall, (x, y, z) => [x + z, y], { hull: false });
    },
    pane(w, h, x, y, z, yaw, hex, lit = 1) { const g = new PlaneGeometry(w, h); g.rotateY(yaw); g.translate(x, y, z); glass(g, hex, lit); },
    glow(w, h, d, x, y, z, hex, lit = 2) { const g = new BoxGeometry(w, h, d); g.translate(x, y, z); glass(g, hex, lit); },
    disc(r, x, y, z, hex) { const g = new CircleGeometry(r, 12); g.translate(x, y, z); put(g, hex, MAT.plain, null, { hull: false }); },
    star(r, x, y, z, hex) {
      const pts = [];
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + Math.PI / 2, rr = k % 2 ? r * 0.45 : r; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      const pos = [];
      for (let k = 0; k < 10; k++) { const p = pts[k], q = pts[(k + 1) % 10]; pos.push(0, 0, 0.5, p[0], p[1], 0.5, q[0], q[1], 0.5, 0, 0, -0.5, q[0], q[1], -0.5, p[0], p[1], -0.5); }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.computeVertexNormals();
      g.translate(x, y, z);
      put(g, hex, MAT.plain, null, { hull: false });
    },
    dome(r, x, y, z, hex) { const g = new SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(x, y, z); put(g, hex, MAT.plain, null, {}); },
    /** a dish antenna of radius r at (x, y, z), tilted back by `tilt`, turned by `yaw` */
    dish(r, x, y, z, tilt, yaw, hex) {
      const g = new SphereGeometry(r, 14, 4, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38);
      g.scale(1, 0.5, 1);
      g.rotateX(Math.PI / 2 + tilt);
      g.rotateY(yaw);
      g.translate(x, y, z);
      put(g, hex, MAT.plain, null, {});
      const f = new CylinderGeometry(0.3, 0.3, r * 0.9, 4);
      f.rotateX(Math.PI / 2 + tilt);
      f.rotateY(yaw);
      f.translate(x + Math.sin(yaw) * r * 0.35, y + r * 0.2, z + Math.cos(yaw) * r * 0.35);
      put(f, 0x3e4554, MAT.plain, null, { hull: false });
    },
    /** a gear of radius r facing along axis 'x' | '-x' | 'z' */
    gear(r, teeth, x, y, z, hex, axis = "z") {
      const orient = (g) => { if (axis === "z") g.rotateX(Math.PI / 2); else g.rotateZ(Math.PI / 2); return g; };
      const d = 1.8;
      const disc = orient(new CylinderGeometry(r, r, d, Math.max(12, teeth * 2)));
      disc.translate(x, y, z);
      put(disc, hex, MAT.plain, null, {});
      for (let k = 0; k < teeth; k++) {
        const a = (k / teeth) * Math.PI * 2;
        const t = new BoxGeometry(r * 0.3, r * 0.28, d);
        t.translate(0, r * 1.1, 0);
        t.rotateZ(a);
        if (axis !== "z") t.rotateY(Math.PI / 2);
        t.translate(x, y, z);
        put(t, hex, MAT.plain, null, { hull: false });
      }
      const h = orient(new CylinderGeometry(r * 0.32, r * 0.32, d * 1.6, 8));
      h.translate(x, y, z);
      put(h, 0x3e4554, MAT.plain, null, { hull: false });
    },
    smoke,
    near(fn) { near = true; try { fn(); } finally { near = false; } },
  };
  // (the raw channels, for models made elsewhere: customAssets.emitAsset(result, P.put, P.glass))
  P.put = put;
  P.glass = glass;
  return P;
}

/**
 * A project's region on a continent (docs/M5-proposal.md 「大陆模式」 3): its blocks (continent.js) as a
 * small town in its own style, built as the project's entry in the engine in place of an island, so the
 * people, the camera, the labels and the level-ups work as they do on islands.
 *
 * Planner (regionLayoutSteps). Each block is cut into 2 × 2 lots behind its streets: the block nearest
 * the region's middle is the plaza (the flag pole or the fountain, the cheering ring, the stroll loop,
 * the dock row where people who need you wait); then the homes go on the lots nearest the plaza, the
 * work stations and the workshop yard round the lot farthest from it, the style's games, the level's
 * landmarks and its own buildings (fillers.js) on the lots left, nearest the plaza first, and the rest
 * are greens with trees. Every lot faces a road: a street between the region's own blocks, or the
 * arterial / ring road at its edge (its own half of it is walkable).
 *
 * Coordinates. The region is planned in design space: the continent's block grid in planet units
 * (x along the grid's x, z along its y), the plaza block's middle at (0, 0). The region's entry has its
 * own frame at its middle (continentWorld.js: dir); everything is mapped into that frame through the
 * continent's frame and the planet's sphere (F below), so the region sits exactly on its blocks of the
 * continent's land, and the frame bends the town onto the sphere a curb over the road (bendR).
 */
import { BufferAttribute, BufferGeometry, Color, Matrix4, PlaneGeometry, Quaternion, SphereGeometry, Vector3 } from "three";
import { BODY_R, MAX_SAME, islandSpec } from "./islands.js";
import { LOW_HOMES, homeSize, houseStyleFn, lowTent } from "./houses.js";
import { STATION_DEFS, STATION_ORDER, buildStation, stationBudget, workHelpers } from "./stations.js";
import { WORK_OF } from "./works.js";
import { FILLERS, fillerFor } from "./fillers.js";
import { LEISURE } from "./leisure.js";
import { EXTRA_MODELS, infraFor } from "./infra.js";
import { MAT, T, TAU, biomeIndex, mergeParts, mk, paveIndex, triCount } from "./geo.js";
import { makeKit } from "./kit.js";
import { cardGeometry, tree } from "./props.js";
import { bigSakura, bonfire, flowerfield, gearTower, hotspring, snowman, stoneLantern } from "./extras.js";
import { lanternPost, moonGate, pagoda, pavilion, redLanterns } from "./guofeng.js";
import { outcrop, relayTower } from "./outpost.js";
import { flatPolygon } from "./terrain.js";
import { makeBend } from "./bend.js";
import { clamp, hashString, mulberry32, yawOf } from "./util.js";
import { ISLAND_R0, clampSize } from "../shared/growth.js";
import { ROADS, shellPoint } from "../world/continentWorld.js";
import { blockOutline, densify } from "../world/blocks.js";
import { assignZones, computeAnchorSlots, pickFillerForZone, roadTierOf, skylineProfile, zoneConfigOf } from "./zoning.js";
import { buildVignette, placeVignettes } from "./vignettes.js";

const UP = new Vector3(0, 1, 0);
const K = (x, y) => `${x},${y}`;
const TREE_R = 0.009;
/** Lots: this far in from an arterial or the ring road (its half and a strip of pavement). */
const SET = 0.014;
/** The region's people walk out to this near the middle of the arterial (the other half is the neighbour's). */
const WALK_IN = 0.003;
const VEG = {
  meadow: [["round", 0.72], ["pine", 0.28]], forest: [["pine", 0.5], ["tallPine", 0.36], ["round", 0.14]], sakura: [["round", 0.88], ["pine", 0.12]],
  autumn: [["round", 0.8], ["pine", 0.2]], tropical: [["palm", 0.72], ["round", 0.28]], snow: [["pine", 0.62], ["tallPine", 0.38]],
  oasis: [["palm", 0.5], ["cactus", 0.5]], jiangnan: [["willow", 0.34], ["bamboo", 0.3], ["round", 0.36]], highland: [["shrub", 0.58], ["pine", 0.3], ["round", 0.12]],
  city: [["round", 0.85], ["palm", 0.15]],
};
const TUFTS = {
  meadow: [0x3f8f4e, 0x9fd46a], forest: [0x2f7f44, 0x7fc25e], sakura: [0x4f9a4e, 0xa9d96e], autumn: [0x8f8f3c, 0xd9c35a], tropical: [0x2f9f52, 0x9be873],
  snow: [0xc9d8e6, 0xffffff], oasis: [0x9a9a4a, 0xd8cf7a], jiangnan: [0x3f8f4e, 0x9fd46a], highland: [0x6f7f44, 0xb4bd7a], city: [0x3f8f4e, 0x8fcf6a],
};
const FLOWERS = {
  meadow: [0xffffff, 0xffe27a, 0xff9cc0, 0xa9d8ff], forest: [0xffffff, 0xb9a6ff, 0xffe27a], sakura: [0xffd6e6, 0xffffff, 0xff9cc0], autumn: [0xffb347, 0xff7f50, 0xffe27a],
  tropical: [0xff5a7a, 0xffc83d, 0xff8fb1], snow: [0xffffff, 0xd6ecff], oasis: [0xffc83d, 0xff8a5c], jiangnan: [0xffffff, 0xffc2d8, 0xffe27a], highland: [0xb58fd6, 0xffffff],
  city: [0xff5cb8, 0x5ce6ff, 0xffe27a],
};
/** Styles that walk their own winding lanes inside their region (the arterials stay straight). */
const ORGANIC_LOOKS = new Set(["mushroom", "wafu"]);
const ORGANIC_BIOMES = new Set(["jiangnan", "forest"]);
const MODERN = new Set(["outpost", "cyberpunk", "research"]);

// ---------------------------------------------------------------- the map from design space to the region's frame

/** F(x, z): design → region-local [u, v]; J: its derivative; inv: region-local → design. */
function regionMap(isl, R) {
  const r = isl.region;
  const cdir = new Vector3(...r.cdir).normalize(), rdir = new Vector3(...isl.dir).normalize();
  const Mc = new Matrix4().compose(cdir.clone().multiplyScalar(R), new Quaternion().setFromUnitVectors(UP, cdir), new Vector3(1, 1, 1));
  const Mr = new Matrix4().compose(rdir.clone().multiplyScalar(R), new Quaternion().setFromUnitVectors(UP, rdir), new Vector3(1, 1, 1));
  const e = Mr.clone().invert().multiply(Mc).elements;
  const [Xc, Zc] = r.center;
  const G = r.gy + r.curb;
  const F = (x, z) => {
    const p = shellPoint(R, x + Xc, z + Zc, G, r.gy);
    return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]];
  };
  const J = (x, z) => {
    const h = 1e-4, a = F(x, z), bx = F(x + h, z), bz = F(x, z + h);
    return [(bx[0] - a[0]) / h, (bx[1] - a[1]) / h, (bz[0] - a[0]) / h, (bz[1] - a[1]) / h]; // [du/dx, dv/dx, du/dz, dv/dz]
  };
  const J0 = J(0, 0), det = J0[0] * J0[3] - J0[2] * J0[1];
  const inv0 = (du, dv) => [(J0[3] * du - J0[2] * dv) / det, (-J0[1] * du + J0[0] * dv) / det];
  const inv = (u, v) => {
    let [x, z] = inv0(u, v);
    for (let k = 0; k < 4; k++) { const f = F(x, z), d = inv0(u - f[0], v - f[1]); x += d[0]; z += d[1]; }
    return [x, z];
  };
  /** a design direction (as a yaw: 0 = +z) at (x, z), as a yaw in the region's frame */
  const yaw = (x, z, w) => { const j = J(x, z), dx = Math.sin(w), dz = Math.cos(w); return yawOf(j[0] * dx + j[2] * dz, j[1] * dx + j[3] * dz); };
  return { F, J, inv, yaw, G };
}

// ---------------------------------------------------------------- layout

export function regionLayout(isl, opts = {}) { const it = regionLayoutSteps(isl, opts); for (;;) { const r = it.next(); if (r.done) return r.value; } }

export function* regionLayoutSteps(isl, opts = {}) {
  const S = opts.S, R = opts.R;
  const reg = isl.region;
  const spec = islandSpec(isl, opts);
  const level = spec.level;
  const rnd = mulberry32(spec.seed ^ 0x9e3779b9);
  const b = reg.b, [ox, oy] = reg.origin, [Xc, Zc] = reg.center;
  const M = regionMap(isl, R);
  const G = M.G;
  const own = new Set(reg.cells.map(([x, y]) => K(x, y)));
  const near = reg.near ?? {};
  const kindAt = (x, y) => { const v = near[K(x, y)]; return v === isl.id ? "street" : v === false || v === undefined ? "sea" : "road"; };
  const gx0 = (gx) => (gx - ox) * b - Xc, gz0 = (gz) => (gz - oy) * b - Zc;
  const inset = (kind) => (kind === "street" ? ROADS.street / 2 : ROADS.arterial / 2 + SET);
  const modern = MODERN.has(spec.look);
  const organic = ORGANIC_LOOKS.has(spec.look) || ORGANIC_BIOMES.has(spec.biome);
  const stoneLv = level >= 3 || modern || ((spec.biome === "jiangnan" || spec.look === "chinese") && level >= 2);

  // ---- where a person may stand: on the region's blocks, out to near the middle of its arterials
  const walkW = WALK_IN / b;
  /** distance (planet units) from design (x, z) to the edge of the walkable blocks; < 0 outside */
  const edgeDist = (x, z) => {
    const gx = (x + Xc) / b + ox, gz = (z + Zc) / b + oy;
    const cx = Math.floor(gx), cy = Math.floor(gz);
    if (!own.has(K(cx, cy))) return -1;
    let m = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      if (own.has(K(cx + dx, cy + dy))) continue;
      const x0 = cx + dx - walkW, x1 = cx + dx + 1 + walkW, y0 = cy + dy - walkW, y1 = cy + dy + 1 + walkW;
      const d = Math.hypot(Math.max(x0 - gx, 0, gx - x1), Math.max(y0 - gz, 0, gz - y1));
      m = Math.min(m, d);
    }
    return m * b;
  };
  const insideD = (x, z, m = 0) => edgeDist(x, z) >= m;

  // ---- the plaza block (its middle is the frame's origin), lots on every other block
  const plazaKey = K(reg.plaza[0], reg.plaza[1]);
  const lots = [];
  const cellsInfo = [];
  for (const [cx, cy] of [...reg.cells].sort((a, c) => a[1] - c[1] || a[0] - c[0])) {
    const x0 = gx0(cx), z0 = gz0(cy), x1 = x0 + b, z1 = z0 + b;
    const sides = { W: kindAt(cx - 1, cy), E: kindAt(cx + 1, cy), S: kindAt(cx, cy - 1), N: kindAt(cx, cy + 1) };
    const u = { x0: x0 + inset(sides.W), x1: x1 - inset(sides.E), z0: z0 + inset(sides.S), z1: z1 - inset(sides.N) };
    const info = { cx, cy, x0, z0, x1, z1, sides, u, plaza: K(cx, cy) === plazaKey };
    cellsInfo.push(info);
    if (info.plaza) continue;
    const mx = (u.x0 + u.x1) / 2, mz = (u.z0 + u.z1) / 2;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const r = { x0: i ? mx : u.x0, x1: i ? u.x1 : mx, z0: j ? mz : u.z0, z1: j ? u.z1 : mz };
      const fronts = [i ? "E" : "W", j ? "N" : "S"];
      lots.push({ id: lots.length, cell: info, i, j, ...r, fronts, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, use: null });
    }
  }
  const DIR = { W: [-1, 0], E: [1, 0], S: [0, -1], N: [0, 1] };
  const weight = { street: 2, road: 1.6, sea: 1.1 };
  /** a lot (or the two lots of a block side, `pair`) seen from one of its fronts: the frame things stand in */
  const frameOf = (l, side, pair = null) => {
    const f = DIR[side];
    const r = pair ? { x0: Math.min(l.x0, pair.x0), x1: Math.max(l.x1, pair.x1), z0: Math.min(l.z0, pair.z0), z1: Math.max(l.z1, pair.z1) } : l;
    const along = f[0] !== 0; // the front faces ±x: the lot's depth runs along x
    const w = along ? r.z1 - r.z0 : r.x1 - r.x0, d = along ? r.x1 - r.x0 : r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const fx = cx + (f[0] * d) / 2, fz = cz + (f[1] * d) / 2; // middle of the front line
    return { side, f, p: [-f[1], f[0]], w, d, cx, cz, fx, fz, rect: r, kind: l.cell.sides[side] };
  };
  const frontsOf = (l) => [...l.fronts].sort((a, c) => (weight[l.cell.sides[c]] ?? 1) - (weight[l.cell.sides[a]] ?? 1) || ((hashString(`${isl.id}:${l.id}`) % 2) ? -1 : 1));
  /** the other lot of a block side */
  const partner = (l, side) => lots.find((q) => q.cell === l.cell && q !== l && q.fronts.includes(side));
  const byPlaza = (a, c) => Math.hypot(a.x, a.z) - Math.hypot(c.x, c.z) || a.id - c.id;
  const free = () => lots.filter((l) => !l.use);

  // Planner 2.0 shared zoning for continent regions: classify every lot into core / commercial /
  // residential / waterfront / green using the same style rules as islands.
  let regMaxR = 0.25;
  for (const l of lots) {
    l.lotKey = `reg:${l.cell.cx},${l.cell.cy}:${l.i},${l.j}`;
    regMaxR = Math.max(regMaxR, Math.hypot(l.x, l.z) + b * 0.35);
  }
  const regionZones = assignZones({
    lots,
    look: spec.look,
    edgeAt: () => regMaxR,
    maxEdge: regMaxR,
    loopR: b * 0.32,
    streets: [],
    seed: spec.seed,
    waterEdge: (l) => l.fronts.some((s) => l.cell.sides[s] === "sea"),
  });
  for (const l of lots) if (l.green && !l.use) l.use = "green";

  const obstacles = [];
  const spotsAll = [];
  const keep = (list) => { for (const s of list) spotsAll.push([s[0], s[1]]); return list; };
  const inRect = (r, x, z, m = 0) => x >= r.x0 + m && x <= r.x1 - m && z >= r.z0 + m && z <= r.z1 - m;
  const clearOf = (x, z, clear = BODY_R) => obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad + clear);
  const rectCircles = (f) => {
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw), h = Math.max(f.w, f.d) / 2, o = Math.min(f.w, f.d) / 2;
    const ax = f.w >= f.d ? -fz : fx, az = f.w >= f.d ? fx : fz;
    const rad = Math.hypot(h / 2, o) + 0.0005;
    return [-1, 1].map((s) => ({ x: f.x + ax * s * h / 2, z: f.z + az * s * h / 2, rad }));
  };

  // ---------------------------------------------------------------- the plaza
  const plaza = cellsInfo.find((c) => c.plaza);
  const pu = plaza.u;
  const fountain = level >= 4;
  const pole = { x: 0, z: 0, rad: fountain ? 0.021 : 0.004 };
  obstacles.push({ kind: fountain ? "fountain" : "pole", ...pole });
  const cheerR = Math.max(0.022, pole.rad + BODY_R + 0.006);
  const plazaHalf = Math.min(-pu.x0, pu.x1, -pu.z0, pu.z1);
  const loopR = clamp(cheerR + 0.026, 0.05, plazaHalf - BODY_R - 0.012);
  const plazaR = loopR + 0.01;
  // (the camera looks at the region from outside the continent, toward its middle)
  const out0 = Math.hypot(Xc, Zc) > 1e-6 ? Math.atan2(Zc, Xc) : -Math.PI / 2;
  const viewD = Math.atan2(Math.sin(out0), Math.cos(out0));
  const cheerSpots = [];
  for (let k = 0; k < 6; k++) { const a = viewD + (k / 6) * TAU + 0.3; cheerSpots.push([Math.cos(a) * cheerR, Math.sin(a) * cheerR, yawOf(Math.cos(a), Math.sin(a))]); }
  keep(cheerSpots);
  const loop = [];
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; loop.push([Math.cos(a) * loopR, Math.sin(a) * loopR]); }
  // the dock row (people who need you wait here, raising a hand): the plaza's side toward the camera
  const dockSpots = [];
  {
    const a = viewD, ca = Math.cos(a), sa = Math.sin(a);
    const d = Math.min(loopR + 0.026, plazaHalf - 0.008);
    for (const lat of [0.033, -0.011, 0.011, -0.033]) {
      const x = ca * d - sa * lat, z = sa * d + ca * lat;
      if (insideD(x, z, 0.008)) dockSpots.push([x, z, yawOf(ca, sa)]);
    }
  }
  keep(dockSpots);
  // benches and trees in the plaza's corners
  const sitSpots = [];
  const trees = [];
  const props = [];
  const veg = VEG[spec.biome] ?? VEG.meadow;
  const pick = () => { let r = rnd(); for (const [k, w] of veg) { if ((r -= w) <= 0) return k; } return veg[0][0]; };
  const addTree = (x, z, kind = pick(), s = 0.8 + rnd() * 0.4, rad = TREE_R) => {
    trees.push({ x, z, s, kind });
    obstacles.push({ kind: "tree", x, z, rad });
  };
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const cx = sx > 0 ? pu.x1 - 0.022 : pu.x0 + 0.022, cz = sz > 0 ? pu.z1 - 0.022 : pu.z0 + 0.022;
    if (Math.hypot(cx, cz) < loopR + 0.03) continue;
    if (spec.biome !== "city" || level >= 3) addTree(cx, cz, pick(), 0.85 + rnd() * 0.3);
    // two seats under it, facing the plaza's middle
    for (const [ax, az] of [[-sx * 0.02, -sz * 0.005], [-sx * 0.005, -sz * 0.02]]) {
      const x = cx + ax, z = cz + az;
      if (!insideD(x, z, 0.01) || !clearOf(x, z, BODY_R + 0.002) || Math.abs(Math.hypot(x, z) - loopR) < 0.014) continue;
      sitSpots.push([x, z, yawOf(-x, -z)]);
    }
  }
  keep(sitSpots);

  // ---------------------------------------------------------------- homes on the lots (zone-aware residential priority)
  const houses = [];
  const homePri = (l) => (spec.look === "cyberpunk" ? ({ residential: 0, commercial: 1, waterfront: 2, core: 3 }[l.zone] ?? 4) : (l.zone === "core" ? 1 : 0));
  for (let i = 0; i < spec.houses; i++) {
    const floors = spec.floors[i] ?? 1;
    const hs = homeSize(S, spec.houseStyle, floors, spec.look);
    let at = null;
    const homeCands = free().filter((l) => l.use !== "green").sort((a, c) => homePri(a) - homePri(c) || byPlaza(a, c));
    for (const l of homeCands) {
      for (const side of frontsOf(l)) {
        const fr = frameOf(l, side);
        if (hs.w <= fr.w + 0.006 && hs.d <= fr.d + 0.004) { at = { l, fr }; break; }
        const q = partner(l, side);
        if (q && !q.use && hs.w <= frameOf(l, side, q).w + 0.004 && hs.d <= fr.d + 0.004) { at = { l, fr: frameOf(l, side, q), q }; break; }
      }
      if (at) break;
    }
    if (!at) break;
    at.l.use = "home"; if (at.q) at.q.use = "home";
    const { f, p, fx, fz } = at.fr;
    const tx = f[0], tz = f[1];
    const x = fx - tx * (hs.d / 2), z = fz - tz * (hs.d / 2);
    const at2 = (fwd, lat) => [x + tx * (hs.d / 2 + fwd) + p[0] * lat, z + tz * (hs.d / 2 + fwd) + p[1] * lat];
    const h = {
      i, x, z, a: Math.atan2(-tz, -tx), yaw: yawOf(tx, tz), w: hs.w, d: hs.d, floors, style: spec.houseStyle, look: spec.look,
      lot: at.l.id, lotKey: at.l.lotKey, zone: at.l.zone ?? "residential",
      door: at2(S.step, 0), front: [at2(0.032, 0.024), at2(0.032, -0.024)], side: [at2(0.01, 0.026), at2(0.01, -0.026)],
      faceIn: yawOf(tx, tz), faceOut: yawOf(-tx, -tz),
    };
    houses.push(h);
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    const rad = Math.hypot(h.w / 4, h.d / 2) + 0.0005;
    for (const lx of [-h.w / 4, h.w / 4]) obstacles.push({ kind: "house", house: h, x: h.x + lx * c, z: h.z - lx * s, rad });
    keep([h.door, ...h.front, ...h.side]);
  }
  yield "r-homes";

  // ---------------------------------------------------------------- the work district: stations round the lot farthest out
  const anchorLot = free().sort((a, c) => Math.hypot(c.x, c.z) - Math.hypot(a.x, a.z) || a.id - c.id)[0] ?? null;
  const byWork = (a, c) => (anchorLot ? Math.hypot(a.x - anchorLot.x, a.z - anchorLot.z) - Math.hypot(c.x - anchorLot.x, c.z - anchorLot.z) : 0) || a.id - c.id;
  const works = level >= 2 ? spec.specialty.slice(0, 2).filter((x) => x.share > 0.05).map((x) => WORK_OF[x.kind]).filter(Boolean) : [];
  const order = [...STATION_ORDER.slice(0, 2), ...works.filter((k) => STATION_DEFS[k]), ...STATION_ORDER.slice(2)];
  const rN = ISLAND_R0 * clampSize(spec.size);
  // (room for the games and a little green: the stations take at most what is left after them)
  const budget = Math.min(stationBudget(rN), Math.max(2, Math.round(free().length * 0.3)));
  const stations = [];
  let nM3a = 0;
  const MM = 0.001;
  for (const kind of order) {
    const def = STATION_DEFS[kind];
    if (!def) continue;
    if (!def.specialty && nM3a >= budget - stations.filter((s2) => s2.specialty).length) continue;
    const meanZ = def.blocks.reduce((s2, bl) => s2 + bl[1], 0) / def.blocks.length;
    let placed = null;
    for (const l of free().sort(byWork)) {
      for (const side of frontsOf(l)) {
        if (def.shore && l.cell.sides[side] !== "sea") continue;
        const cands = [frameOf(l, side)];
        const q = partner(l, side);
        if (def.specialty && q && !q.use) cands.push(frameOf(l, side, q));
        for (const fr of cands) {
          // the worker just inside the lot's front; the machine in front of them, or the building behind
          const inward = meanZ > 0;
          const yaw = inward ? yawOf(-fr.f[0], -fr.f[1]) : yawOf(fr.f[0], fr.f[1]);
          const ox2 = fr.fx - fr.f[0] * (BODY_R + 0.004), oz2 = fr.fz - fr.f[1] * (BODY_R + 0.004);
          const c = Math.cos(yaw), s = Math.sin(yaw);
          const to = (lx, lz) => [ox2 + (lx * c + lz * s) * MM, oz2 + (-lx * s + lz * c) * MM];
          const slots = def.slots.map(([sx, sz]) => [...to(sx, sz), yaw]);
          const blocks = def.blocks.map(([bx, bz, br]) => { const [x, z] = to(bx, bz); return { x, z, rad: br * MM }; });
          if (!blocks.every((bl) => inRect(fr.rect, bl.x, bl.z, bl.rad - 0.004) && clearOf(bl.x, bl.z, bl.rad + 0.002) && spotsAll.every(([sx, sz]) => Math.hypot(sx - bl.x, sz - bl.z) > bl.rad + BODY_R + 0.002))) continue;
          if (!slots.every(([x, z]) => insideD(x, z, 0.006) && clearOf(x, z, BODY_R + 0.002) && spotsAll.every(([sx, sz]) => Math.hypot(sx - x, sz - z) > 2 * BODY_R + 0.004))) continue;
          placed = { st: { kind, x: ox2, z: oz2, yaw, slots, blocks, ...(def.specialty ? { specialty: def.specialty } : {}) }, l, q: fr.w > frameOf(l, side).w + 1e-6 ? q : null };
          break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
    if (!placed) continue;
    placed.l.use = "station"; if (placed.q) placed.q.use = "station";
    stations.push(placed.st);
    for (const bl of placed.st.blocks) obstacles.push({ kind: "station", station: kind, owner: placed.st, x: bl.x, z: bl.z, rad: bl.rad });
    keep(placed.st.slots);
    if (!def.specialty) nM3a++;
    yield "r-station";
  }
  // the workshop yard: rows of work places on a lot by the stations, facing its street
  const workshopSpots = [];
  let yard = { x: anchorLot?.x ?? 0.05, z: anchorLot?.z ?? 0.05, rad: 0.03 };
  {
    const l = free().sort(byWork)[0];
    if (l) {
      const fr = frameOf(l, frontsOf(l)[0]);
      l.use = "yard";
      yard = { x: fr.cx, z: fr.cz, rad: Math.min(fr.w, fr.d) / 2 };
      for (const back of [0.02, 0.05]) for (const lat of [0, 0.03, -0.03]) {
        const x = fr.fx - fr.f[0] * back + fr.p[0] * lat, z = fr.fz - fr.f[1] * back + fr.p[1] * lat;
        if (!inRect(fr.rect, x, z, BODY_R) || !clearOf(x, z, 0.012)) continue;
        workshopSpots.push([x, z, yawOf(fr.f[0], fr.f[1])]);
      }
    }
  }
  keep(workshopSpots);

  // ---------------------------------------------------------------- the style's games on lots near the plaza
  const leisure = [];
  {
    const list = (LEISURE[spec.look] ?? []).filter((e) => e.needs !== "pond");
    const want = list.length ? (level >= 5 ? 2 : 1) : 0;
    let k = spec.seed % 997;
    for (const l of free().sort(byPlaza)) {
      if (leisure.length >= want) break;
      const fr = frameOf(l, frontsOf(l)[0]);
      for (let i = 0; i < list.length; i++) {
        const entry = list[(k + i) % list.length];
        if (leisure.some((g) => g.id === entry.id)) continue;
        const item = leisurePiece(entry, fr.cx, fr.cz, yawOf(fr.f[0], fr.f[1]), l.id);
        if (!item.blocks.every((bl) => inRect(fr.rect, bl.x, bl.z, bl.rad - 0.003) && clearOf(bl.x, bl.z, bl.rad + 0.002))) continue;
        if (!item.slots.every(([x, z]) => insideD(x, z, 0.006) && clearOf(x, z, BODY_R + 0.002))) continue;
        leisure.push(item);
        l.use = "leisure";
        for (const bl of item.blocks) obstacles.push({ kind: "leisure", leisure: item, x: bl.x, z: bl.z, rad: bl.rad });
        keep(item.slots);
        k += i + 1;
        break;
      }
    }
  }

  // ---------------------------------------------------------------- the level's landmarks and the style's extras
  const extras = [];
  /** a prop on the best free lot, its middle, facing the street; `far`: the lots farthest out first */
  // (the landmarks and extras take at most a third of the lots left: the rest is the style's buildings)
  let propLots = Math.max(2, Math.round(free().length / 3));
  const place = (kind, rad, { far = false, extra = {} } = {}) => {
    if (propLots <= 0) return null;
    const list = free().sort(byPlaza);
    if (far) list.reverse();
    for (const l of list) {
      const fr = frameOf(l, frontsOf(l)[0]);
      if (rad > Math.min(fr.w, fr.d) / 2 + 0.006) continue;
      const x = fr.cx, z = fr.cz;
      if (!clearOf(x, z, rad + 0.003) || spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + 0.004)) continue;
      l.use = "prop";
      propLots--;
      const p = { kind, x, z, rad, yaw: yawOf(fr.f[0], fr.f[1]), lot: l.id, ...extra };
      props.push(p);
      obstacles.push({ kind, x, z, rad });
      return p;
    }
    return null;
  };
  if (fountain) props.push({ kind: "fountain", x: 0, z: 0, rad: 0.021, yaw: 0, fixed: true });
  if (level >= 6) place("tallTower", 0.025);
  if (level >= 5) place("clockTower", 0.02);
  if (level >= 3) place("windmill", 0.02, { far: true });
  if (level >= 3) place("garden", 0.036, { far: true, extra: { w: 0.056, d: 0.04 } });
  if (level >= 4) {
    // two market stalls on a lot by the plaza
    const l = free().sort(byPlaza)[0];
    if (l) {
      const fr = frameOf(l, frontsOf(l)[0]);
      l.use = "prop";
      for (const s of [-1, 1]) {
        const x = fr.cx + fr.p[0] * s * fr.w * 0.24, z = fr.cz + fr.p[1] * s * fr.w * 0.24;
        props.push({ kind: "stall", x, z, rad: 0.017, yaw: yawOf(fr.f[0], fr.f[1]), lot: l.id });
        obstacles.push({ kind: "stall", x, z, rad: 0.017 });
      }
    }
  }
  if (level >= 2) place("well", 0.014);
  if (level >= 2) place("pen", 0.032, { far: true });
  if (level >= 1) place("campfire", 0.022);
  let lanterns = false;
  for (const kind of spec.extras) {
    if (kind === "windmill") { if (!props.some((p) => p.kind === "windmill")) place("windmill", 0.02, { far: true }); }
    else if (kind === "sakura") place("bigSakura", 0.024);
    else if (kind === "flowerfield") place("flowerfield", 0.034, { far: true, extra: { w: 0.058, d: 0.04 } });
    else if (kind === "balloon") extras.push({ kind: "balloon", x: Math.cos(viewD + Math.PI) * 0.03, z: Math.sin(viewD + Math.PI) * 0.03, y: S.person * (level >= 4 ? 5.2 : 3.9), yaw: 0, ground: "air" });
    else if (kind === "airship") extras.push({ kind: "airship", r: 0, y: S.person * (level >= 6 ? 8.2 : level >= 4 ? 6.6 : 5.5), ground: "air" });
    else if (kind === "snowman") place("snowman", 0.01);
    else if (kind === "hotspring") place("hotspring", 0.026, { far: true });
    else if (kind === "campfire") place("bonfire", 0.024, { far: true });
    else if (kind === "gearTower") place("gearTower", 0.019);
    else if (kind === "pagoda") place("pagoda", 0.024, { extra: { storeys: level >= 5 ? 7 : level >= 3 ? 6 : 5 } });
    else if (kind === "pavilion") place("pavilion", 0.026);
    else if (kind === "moonGate") place("moonGate", 0.033);
    else if (kind === "redLanterns") place("redLanterns", 0.03);
    else if (kind === "relayTower") place("relayTower", 0.02, { far: true });
    else if (EXTRA_MODELS[kind]) place(kind, EXTRA_MODELS[kind].rad, { far: kind !== "holoTower" });
    else if (kind === "stoneLantern") lanterns = true;
  }
  if (spec.biome === "highland") for (let k = 0; k < 2; k++) place("outcrop", 0.012 + rnd() * 0.008, { far: true });
  yield "r-props";

  // ---------------------------------------------------------------- the style's own buildings (zone- & skyline-aware)
  const fillers = [];
  {
    const styleCfg = zoneConfigOf(spec.look);
    const share = (styleCfg.fillShares ?? [0.2, 0.5, 0.65, 0.75, 0.82, 0.9])[level - 1];
    const fillZonePri = (l) => (l.zone === "core" ? 0 : l.zone === "commercial" ? 1 : l.zone === "waterfront" ? 2 : 3);
    const left = free().sort((a, c) => fillZonePri(a) - fillZonePri(c) || byPlaza(a, c));
    const want = Math.round(left.length * share);
    const allModels = (Object.hasOwn(FILLERS, spec.look) ? FILLERS[spec.look] : []).filter((f) => !f.templateOnly);
    const hasModels = allModels.length > 0;
    const usedFillers = new Map();
    for (const l of left) {
      if (fillers.length >= want) break;
      if (l.use) continue;
      // (a model at most MAX_SAME times a region, as on an island)
      const stylePool = allModels.filter((f) => (usedFillers.get(f.id) ?? 0) < MAX_SAME);
      if (hasModels && !stylePool.length) break;
      let done = false;
      const lrnd = mulberry32(hashString(`${spec.seed}:rfl:${l.lotKey}`));
      for (const side of frontsOf(l)) {
        const fr = frameOf(l, side);
        const q = partner(l, side);
        const big = q && !q.use ? frameOf(l, side, q) : null;
        const zone = l.zone ?? "commercial";
        const radialU = l.radialU ?? clamp(Math.hypot(fr.cx, fr.cz) / Math.max(0.1, regMaxR), 0, 1);
        let best = hasModels ? pickFillerForZone(stylePool, { look: spec.look, zone, radialU, level, size: spec.size, rnd: lrnd, lotW: fr.w, lotD: fr.d }) : null;
        let bestFr = best ? fr : null;
        if (!best && big && hasModels) {
          best = pickFillerForZone(stylePool, { look: spec.look, zone, radialU, level, size: spec.size, rnd: lrnd, lotW: big.w, lotD: big.d });
          if (best) bestFr = big;
        }
        if (!best && hasModels) continue;
        const F3 = bestFr ?? fr;
        const w = best ? best.w / 1000 : F3.w * 0.82, d = best ? best.d / 1000 : F3.d * 0.8;
        const central = 1 - radialU;
        const sky = skylineProfile({ look: spec.look, level, houses: spec.houses, zone, radialU, seed: spec.seed, lotKey: l.lotKey });
        const storeys = [1, 1.1, 1.5, 2.1, 2.7, 3.5][level - 1] * sky.heightMult;
        const h = best ? best.h / 1000 : Math.max(S.storey, storeys * S.storey);
        const f = {
          x: F3.fx - F3.f[0] * (d / 2), z: F3.fz - F3.f[1] * (d / 2), yaw: yawOf(F3.f[0], F3.f[1]),
          w, d, h, lot: l.id, lotKey: l.lotKey, zone, radialU, skyline: sky.targetScore,
          model: best, id: best?.id ?? null, central, landmark: false, variant: l.id,
        };
        if (!rectCircles(f).every((c) => clearOf(c.x, c.z, c.rad * 0.6))) continue;
        fillers.push(f);
        if (best) usedFillers.set(best.id, (usedFillers.get(best.id) ?? 0) + 1);
        l.use = "filler";
        if (F3 === big) q.use = "filler";
        for (const c of rectCircles(f)) obstacles.push({ kind: "filler", filler: f, ...c });
        done = true;
        break;
      }
      void done;
    }
  }
  yield "r-fillers";

  // ---------------------------------------------------------------- greens: trees, a bench, flowers
  const greens = [];
  for (const l of lots.filter((q) => !q.use || q.use === "green")) {
    l.use = "green";
    const fr = frameOf(l, frontsOf(l)[0]);
    greens.push(fr);
    const n = 2 + (rnd() < 0.5 ? 1 : 0);
    let got = 0;
    for (const [lat, dep] of [[-0.25, -0.15], [0.25, -0.1], [0.05, 0.22], [-0.2, 0.25], [0.28, 0.25]]) {
      if (got >= n) break;
      const x = fr.cx + fr.p[0] * lat * fr.w - fr.f[0] * dep * fr.d, z = fr.cz + fr.p[1] * lat * fr.w - fr.f[1] * dep * fr.d;
      if (!inRect(fr.rect, x, z, TREE_R) || !clearOf(x, z, TREE_R + 0.004)) continue;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < TREE_R + BODY_R + 0.004)) continue;
      addTree(x, z);
      got++;
    }
    // a seat at the lot's front, facing the street
    const sx = fr.fx - fr.f[0] * 0.012, sz = fr.fz - fr.f[1] * 0.012;
    if (clearOf(sx, sz, BODY_R + 0.003) && spotsAll.every(([qx, qz]) => Math.hypot(qx - sx, qz - sz) > 2 * BODY_R + 0.004)) { sitSpots.push([sx, sz, yawOf(fr.f[0], fr.f[1])]); spotsAll.push([sx, sz]); }
  }

  // ---------------------------------------------------------------- streets, lamps, the shore walk
  // the region's own streets: on the edges between two of its blocks
  const streetSegs = [];
  {
    const h = new Map(), v = new Map();
    for (const c of cellsInfo) {
      if (c.sides.E === "street") { const k = c.cx + 1; if (!v.has(k)) v.set(k, []); v.get(k).push([c.cy, c.cy + 1]); }
      if (c.sides.N === "street") { const k = c.cy + 1; if (!h.has(k)) h.set(k, []); h.get(k).push([c.cx, c.cx + 1]); }
    }
    const run = (m, emit) => {
      for (const k of [...m.keys()].sort((a, c) => a - c)) {
        const spans = m.get(k).sort((a, c) => a[0] - c[0]);
        let [s, e] = spans[0];
        for (let i = 1; i < spans.length; i++) { if (spans[i][0] <= e) e = Math.max(e, spans[i][1]); else { emit(k, s, e); [s, e] = spans[i]; } }
        emit(k, s, e);
      }
    };
    run(h, (gz, a, c) => streetSegs.push([[gx0(a), gz0(gz)], [gx0(c), gz0(gz)]]));
    run(v, (gx, a, c) => streetSegs.push([[gx0(gx), gz0(a)], [gx0(gx), gz0(c)]]));
  }
  // the edge walks: along the arterials and the ring road, inside the region's half
  const edgeWalks = [];
  for (const c of cellsInfo) {
    const w = ROADS.arterial / 2 - 0.004;
    if (c.sides.W !== "street") edgeWalks.push({ pts: [[c.x0 + 0.003 + w * 0.3, c.z0], [c.x0 + 0.003 + w * 0.3, c.z1]], n: [-1, 0], sea: c.sides.W === "sea" });
    if (c.sides.E !== "street") edgeWalks.push({ pts: [[c.x1 - 0.003 - w * 0.3, c.z0], [c.x1 - 0.003 - w * 0.3, c.z1]], n: [1, 0], sea: c.sides.E === "sea" });
    if (c.sides.S !== "street") edgeWalks.push({ pts: [[c.x0, c.z0 + 0.003 + w * 0.3], [c.x1, c.z0 + 0.003 + w * 0.3]], n: [0, -1], sea: c.sides.S === "sea" });
    if (c.sides.N !== "street") edgeWalks.push({ pts: [[c.x0, c.z1 - 0.003 - w * 0.3], [c.x1, c.z1 - 0.003 - w * 0.3]], n: [0, 1], sea: c.sides.N === "sea" });
  }
  const shoreSpots = [];
  for (const e of edgeWalks) {
    if (!e.sea) continue;
    const [[ax, az], [bx2, bz2]] = e.pts;
    for (const t of [0.3, 0.7]) {
      const x = ax + (bx2 - ax) * t + e.n[0] * 0.006, z = az + (bz2 - az) * t + e.n[1] * 0.006;
      if (!insideD(x, z, 0.006) || !clearOf(x, z, 0.012)) continue;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.006)) continue;
      shoreSpots.push([x, z, yawOf(e.n[0], e.n[1])]);
      spotsAll.push([x, z]);
    }
  }
  if (level >= 3 || modern) {
    // lamps where two lots meet along a street, and at the plaza's corners
    const lampAt = (x, z) => {
      if (!insideD(x, z, 0.004) || !clearOf(x, z, 0.004 + 0.006)) return;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < BODY_R + 0.008)) return;
      if (props.some((p) => p.kind === "lamp" && Math.hypot(p.x - x, p.z - z) < 0.06)) return;
      props.push({ kind: lanterns ? "stoneLantern" : "lamp", x, z, rad: 0.004, yaw: 0 });
      obstacles.push({ kind: "lamp", x, z, rad: 0.004 });
    };
    for (const c of cellsInfo) {
      const { u } = c, mx = (u.x0 + u.x1) / 2, mz = (u.z0 + u.z1) / 2;
      if (c.plaza) { for (const [x, z] of [[u.x0 + 0.006, u.z0 + 0.006], [u.x1 - 0.006, u.z1 - 0.006]]) lampAt(x, z); continue; }
      if (c.sides.S !== "sea") lampAt(mx, u.z0 - 0.005);
      if (c.sides.N !== "sea") lampAt(mx, u.z1 + 0.005);
      if (c.sides.W !== "sea") lampAt(u.x0 - 0.005, mz);
      if (c.sides.E !== "sea") lampAt(u.x1 + 0.005, mz);
    }
  }

  // ---------------------------------------------------------------- spots for the idle: under trees, chatting pairs
  const treeSpots = [];
  for (const t of trees) {
    const a0 = Math.atan2(-t.z, -t.x);
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, Math.PI]) {
      const d = TREE_R + BODY_R * 0.6 + 0.0012;
      const x = t.x + Math.cos(a0 + da) * d, z = t.z + Math.sin(a0 + da) * d;
      if (!insideD(x, z, 0.008) || !obstacles.every((o) => o.kind === "tree" && Math.abs(o.x - t.x) < 1e-9 && Math.abs(o.z - t.z) < 1e-9 ? true : Math.hypot(x - o.x, z - o.z) > o.rad + BODY_R * 0.6)) continue;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004) || treeSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
      treeSpots.push([x, z, yawOf(x - t.x, z - t.z)]);
      break;
    }
  }
  keep(treeSpots);
  const chatPairs = [];
  {
    const cands = [];
    for (let k = 0; k < 12; k++) { const a = viewD + 0.5 + (k / 12) * TAU; cands.push([Math.cos(a) * (loopR + 0.028), Math.sin(a) * (loopR + 0.028), a]); }
    for (const [[ax, az], [bx2, bz2]] of streetSegs) for (const t of [0.25, 0.75]) cands.push([ax + (bx2 - ax) * t, az + (bz2 - az) * t, Math.atan2(bz2 - az, bx2 - ax) + Math.PI / 2]);
    for (const [cx, cz, a] of cands) {
      if (chatPairs.length >= 3) break;
      const tx = -Math.sin(a) * 0.0115, tz = Math.cos(a) * 0.0115;
      const A = [cx + tx, cz + tz], B = [cx - tx, cz - tz];
      const ok = (q) => insideD(q[0], q[1], 0.008) && clearOf(q[0], q[1], BODY_R + 0.002) && spotsAll.every(([sx, sz]) => Math.hypot(sx - q[0], sz - q[1]) > 2 * BODY_R + 0.004) && Math.abs(Math.hypot(q[0], q[1]) - loopR) > 0.012;
      if (!ok(A) || !ok(B)) continue;
      chatPairs.push([[A[0], A[1], yawOf(B[0] - A[0], B[1] - A[1])], [B[0], B[1], yawOf(A[0] - B[0], A[1] - B[1])]]);
      spotsAll.push(A, B);
    }
  }

  // ---------------------------------------------------------------- route nodes: the streets, the edge walks, the plaza, every front
  const nodes = [];
  const addNode = (x, z) => { if (insideD(x, z, 0.008) && clearOf(x, z, 0.011) && !nodes.some((n) => Math.hypot(n[0] - x, n[1] - z) < 0.01)) nodes.push([x, z]); };
  for (const [x, z] of loop) addNode(x, z);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU + 0.26; addNode(Math.cos(a) * (loopR + 0.03), Math.sin(a) * (loopR + 0.03)); }
  for (const seg of [...streetSegs, ...edgeWalks.map((e) => e.pts)]) {
    const [[ax, az], [bx2, bz2]] = seg;
    const n = Math.max(1, Math.round(Math.hypot(bx2 - ax, bz2 - az) / 0.04));
    for (let k = 0; k <= n; k++) addNode(ax + ((bx2 - ax) * k) / n, az + ((bz2 - az) * k) / n);
  }
  for (const h of houses) addNode(h.door[0] + Math.sin(h.yaw) * 0.02, h.door[1] + Math.cos(h.yaw) * 0.02);
  for (const st of stations) for (const [x, z, yaw] of st.slots) for (const back of [0.016, -0.016]) addNode(x - Math.sin(yaw) * back, z - Math.cos(yaw) * back);
  for (const g of leisure) for (const [x, z, yaw] of g.slots) addNode(x + Math.sin(yaw) * 0.018, z + Math.cos(yaw) * 0.018);
  for (const [x, z, yaw] of [...shoreSpots, ...sitSpots, ...workshopSpots, ...dockSpots]) addNode(x - Math.sin(yaw) * 0.018, z - Math.cos(yaw) * 0.018);
  yield "r-nodes";

  // ---------------------------------------------------------------- road hierarchy & vignettes for continent regions
  const regionStreets = [
    ...streetSegs.map((pts, idx) => {
      // Streets adjacent to the plaza block are arterial; inner block connectors are street; outer spurs alley.
      const mx = (pts[0][0] + pts[1][0]) / 2, mz = (pts[0][1] + pts[1][1]) / 2;
      const nearPlaza = Math.hypot(mx, mz) < b * 1.15;
      const tier = nearPlaza ? "arterial" : "street";
      return { id: idx, pts, w: nearPlaza ? ROADS.street * 0.96 : ROADS.street * 0.78, kind: nearPlaza ? "main" : "street", tier };
    }),
    ...edgeWalks.map((e, idx) => ({ id: streetSegs.length + idx, pts: e.pts, w: ROADS.arterial * 0.55, kind: "ring", tier: "arterial", sea: e.sea })),
  ];
  const { anchorSlots: regAnchors, anchorsByAt: regAnchorsByAt } = computeAnchorSlots({
    shape: { maxEdge: regMaxR, edge: () => regMaxR },
    plaza: { x: 0, z: 0, r: plazaR },
    axis: { a: viewD, ux: Math.cos(viewD), uz: Math.sin(viewD) },
    dockA: viewD,
    loopR,
    streets: regionStreets,
    lots,
  });
  const vignettes = placeVignettes({
    look: spec.look,
    biome: spec.biome,
    level,
    seed: spec.seed,
    lots,
    streets: regionStreets,
    anchorSlots: regAnchors,
    maxCount: level >= 4 ? 3 : 2,
    canPlace: (x, z, rad) => {
      if (!insideD(x, z, rad + 0.008) || !clearOf(x, z, rad + 0.005)) return false;
      if (Math.hypot(x, z) < loopR + rad + 0.012) return false;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + 0.006)) return false;
      if (streetSegs.some(([[ax, az], [bx2, bz2]]) => {
        const dx = bx2 - ax, dz = bz2 - az, l2 = dx * dx + dz * dz || 1e-12;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        return Math.hypot(ax + dx * t - x, az + dz * t - z) < ROADS.street * 0.5 + rad * 0.6;
      })) return false;
      return true;
    },
  });
  for (const v of vignettes) obstacles.push({ kind: "vignette", vignette: v, x: v.x, z: v.z, rad: v.rad * 0.72 });

  // ---------------------------------------------------------------- ground paint: streets, pavements, the plaza, the yard
  const ground = { dirt: [], stone: [], soil: [], hw: S.path };
  const paved = stoneLv ? ground.stone : ground.dirt;
  const lowK = level <= 1 ? 0.7 : 1;
  const wig = (pts) => {
    // (a winding lane between the same two ends: a winding style's own street)
    const [[ax, az], [bx2, bz2]] = pts, len = Math.hypot(bx2 - ax, bz2 - az), n = Math.max(2, Math.round(len / 0.02));
    const nx = -(bz2 - az) / len, nz = (bx2 - ax) / len, ph = (hashString(`${ax.toFixed(3)},${az.toFixed(3)}`) % 100) / 16;
    const out = [];
    for (let k = 0; k <= n; k++) { const t = k / n, off = Math.sin(t * Math.PI * (len / 0.12) + ph) * 0.0075 * Math.sin(t * Math.PI); out.push([ax + (bx2 - ax) * t + nx * off, az + (bz2 - az) * t + nz * off]); }
    return out;
  };
  for (const st of regionStreets.slice(0, streetSegs.length)) {
    const tierK = roadTierOf(st) === "arterial" ? 1.02 : 0.78;
    paved.push({ pts: organic ? wig(st.pts) : st.pts, w: (ROADS.street / 2) * (organic ? 0.62 : 0.86) * tierK * lowK, tier: st.tier });
  }
  // the pavement between the region's kerb and its lots
  for (const e of edgeWalks) {
    const off = -(ROADS.arterial / 2 + SET / 2 - (ROADS.arterial / 2 - 0.004) * 0.3 - 0.003);
    const pts = e.pts.map(([x, z]) => [x + e.n[0] * off, z + e.n[1] * off]);
    paved.push({ pts, w: SET * 0.42 * lowK });
  }
  paved.push({ rect: [(pu.x0 + pu.x1) / 2, (pu.z0 + pu.z1) / 2, pu.x1 - pu.x0 - 0.008, pu.z1 - pu.z0 - 0.008, 0] });
  (modern ? ground.stone : ground.dirt).push({ blob: [yard.x, yard.z, yard.rad * 0.85] });
  if (stoneLv) for (const f of fillers) ground.stone.push({ rect: [f.x, f.z, f.w + 0.006, f.d + 0.006, f.yaw] });
  for (const p of props) {
    if (p.kind === "garden" || p.kind === "flowerfield") ground.soil.push({ rect: [p.x, p.z, p.w + 0.004, p.d + 0.004, p.yaw] });
    if (p.kind === "campfire" || p.kind === "bonfire" || p.kind === "snowman") ground.dirt.push({ blob: [p.x, p.z, p.rad + 0.004] });
    if (["well", "clockTower", "stall", "gearTower", "hotspring", "pagoda", "pavilion"].includes(p.kind)) ground.stone.push({ blob: [p.x, p.z, p.rad + 0.005] });
    const xg = EXTRA_MODELS[p.kind]?.ground;
    if (xg === "stone" || xg === "dirt") ground[xg].push({ blob: [p.x, p.z, p.rad + 0.004] });
  }
  for (const st of stations) if (st.specialty) (modern ? ground.stone : ground.dirt).push({ blob: [st.x, st.z, 0.03] });

  // ---------------------------------------------------------------- the ground's outline (the kerb), design → the region's frame
  const art = ROADS.arterial / 2 / b;
  // (the ground's edge a few points per block; its kerb every 3 cm, to follow the planet)
  const outline = blockOutline(reg.cells, { inset: art, join: false });
  const topLoops = outline.map((l) => ({ hole: l.hole, pts: densify(l.pts.map(([gx, gz]) => [gx0(gx), gz0(gz)]), 0.12) }));
  const kerbLoops = outline.map((l) => ({ hole: l.hole, pts: densify(l.pts.map(([gx, gz]) => [gx0(gx), gz0(gz)]), 0.03) }));

  // ================================================================ into the region's frame
  const P = ([x, z]) => M.F(x, z);
  const Y = (x, z, w) => M.yaw(x, z, w);
  const spot = ([x, z, w]) => [...M.F(x, z), Y(x, z, w)];
  // (a building, a station, a game is one rigid thing: its parts move with its middle and turn with it,
  // so a slot stays exactly as far from its machine as the station was made)
  const rig = new Map();
  const rigid = (o) => {
    let r = rig.get(o);
    if (!r) {
      const x0 = o.x, z0 = o.z, w0 = o.yaw ?? 0, [x1, z1] = M.F(x0, z0), w1 = Y(x0, z0, w0), dw = w1 - w0, c = Math.cos(dw), sn = Math.sin(dw);
      r = { p: ([x, z]) => { const dx = x - x0, dz = z - z0; return [x1 + dx * c + dz * sn, z1 + dz * c - dx * sn]; }, dw, yaw: w1, at: [x1, z1] };
      rig.set(o, r);
    }
    return r;
  };
  const owners = [...houses, ...stations, ...leisure, ...fillers];
  for (const o of owners) rigid(o);
  for (const o of obstacles) {
    const own2 = o.house ?? o.owner ?? o.leisure ?? o.filler;
    [o.x, o.z] = own2 ? rig.get(own2).p([o.x, o.z]) : M.F(o.x, o.z);
  }
  for (const h of houses) {
    const r = rig.get(h), yw = r.yaw;
    h.door = r.p(h.door); h.front = h.front.map(r.p); h.side = h.side.map(r.p);
    [h.x, h.z] = r.at;
    h.yaw = yw; h.faceIn = yw; h.faceOut = yw + Math.PI; h.a = Math.atan2(-Math.cos(yw), -Math.sin(yw));
  }
  for (const g of [...stations, ...leisure]) {
    const r = rig.get(g);
    g.slots = g.slots.map(([x, z, w]) => [...r.p([x, z]), w + r.dw]);
    for (const bl of g.blocks) [bl.x, bl.z] = r.p([bl.x, bl.z]);
    [g.x, g.z] = r.at; g.yaw = r.yaw;
  }
  for (const f of fillers) { const r = rig.get(f); [f.x, f.z] = r.at; f.yaw = r.yaw; }
  const mapThing = (o) => { if (o.yaw != null) o.yaw = Y(o.x, o.z, o.yaw); [o.x, o.z] = M.F(o.x, o.z); return o; };
  for (const p of props) mapThing(p);
  for (const v of vignettes) mapThing(v);
  for (const t of trees) [t.x, t.z] = M.F(t.x, t.z);
  const mappedAnchors = regAnchors.map((a) => {
    const [ax2, az2] = M.F(a.x, a.z), yaw2 = Y(a.x, a.z, a.yaw);
    return { ...a, x: ax2, z: az2, yaw: yaw2, face: [Math.sin(yaw2), Math.cos(yaw2)] };
  });
  const mappedAnchorsByAt = Object.fromEntries(Object.keys(regAnchorsByAt).map((k) => [k, []]));
  for (const a of mappedAnchors) if (mappedAnchorsByAt[a.at]) mappedAnchorsByAt[a.at].push(a);
  const mappedStreets = regionStreets.map((st) => ({ ...st, pts: st.pts.map(P) }));
  for (const x of extras) if (x.x != null) [x.x, x.z] = M.F(x.x, x.z);
  [pole.x, pole.z] = M.F(pole.x, pole.z);
  [yard.x, yard.z] = M.F(yard.x, yard.z);
  const mapPaint = (g) => {
    if (g.pts) return { ...g, pts: g.pts.map(P) };
    if (g.blob) { const [x, z, r] = g.blob; return { blob: [...M.F(x, z), r] }; }
    const [x, z, w, d, yw] = g.rect;
    return { rect: [...M.F(x, z), w, d, Y(x, z, yw)] };
  };
  for (const k of ["dirt", "stone", "soil"]) ground[k] = ground[k].map(mapPaint);
  const loopL = loop.map(P);
  const nodesL = nodes.map(P);
  const top = topLoops.map((l) => ({ hole: l.hole, pts: l.pts.map(P) }));
  const kerbs = kerbLoops.map((l) => l.pts.map(P));
  let maxEdge = 0;
  for (const l of top) for (const [u, v] of l.pts) maxEdge = Math.max(maxEdge, Math.hypot(u, v));
  const viewA = Y(0, 0, Math.PI / 2 - viewD) ; // (viewD is an angle in x/z; as a yaw: π/2 − it)
  const va = Math.PI / 2 - viewA; // back to an angle in the region's x / z
  const inside = (u, v, m = 0) => { const [x, z] = M.inv(u, v); return insideD(x, z, m); };
  for (const x of extras) if (x.kind === "airship") x.r = maxEdge * 0.7;

  const L = {
    kind: "region", region: reg, r: maxEdge, rN, R, bendR: R + G, S, spec, level, groundY: G, gy: reg.gy,
    shape: { reach: maxEdge + 0.02, maxEdge, islets: [], pond: null, inPond: () => false },
    edge: () => maxEdge, inside, grassR: maxEdge, dockA: va, workA: anchorLot ? Math.atan2(...M.F(anchorLot.x, anchorLot.z).reverse()) : va + Math.PI, viewA: va,
    loopR, plazaR, cheerR, pole, fountain, houses, trees, drifts: [], snowman: null, dock: null, obstacles, nodes: nodesL, props, mounds: [],
    paths: streetSegs.map((s) => s.map(P)), ground, yard,
    spots: { dock: dockSpots.map(spot), workshop: workshopSpots.map(spot), shore: shoreSpots.map(spot), cheer: cheerSpots.map(spot), sit: sitSpots.map(spot), tree: treeSpots.map(spot) },
    loop: loopL, stations, chatPairs: chatPairs.map((pr) => pr.map(spot)), extras, offshore: [],
    plan: {
      kind: zoneConfigOf(spec.look).defaultKind,
      plaza: { x: 0, z: 0, r: plazaR },
      zones: regionZones,
      anchorSlots: mappedAnchors,
      anchorsByAt: mappedAnchorsByAt,
      roadStyle: zoneConfigOf(spec.look).roadStyle,
    },
    zones: regionZones, anchorSlots: mappedAnchors, anchorsByAt: mappedAnchorsByAt, vignettes,
    fillers, streets: mappedStreets, leisure, coast: [], coastKind: null, extraLots: [], rails: [], top, kerbs, greens: greens.map((g) => ({ x: g.cx, z: g.cz, w: g.w, d: g.d })).map((g) => ({ ...g, c: M.F(g.x, g.z) })),
  };
  for (const kind of Object.keys(STATION_DEFS)) L.spots[kind] = stations.find((st) => st.kind === kind)?.slots ?? [];
  return L;
}

/** A leisure piece (leisure.js, mm) with its middle at (cx, cz): the furniture behind, the people in front (frontYaw). */
function leisurePiece(entry, cx, cz, frontYaw, lot) {
  let z0 = Infinity, z1 = -Infinity;
  for (const [, sz] of entry.slots) { z0 = Math.min(z0, sz - 9); z1 = Math.max(z1, sz + 9); }
  for (const [, bz, br] of entry.blocks) { z0 = Math.min(z0, bz - br); z1 = Math.max(z1, bz + br); }
  const yaw = frontYaw + Math.PI, c = Math.cos(yaw), s = Math.sin(yaw);
  const zc = ((z0 + z1) / 2) * 0.001;
  const ox = cx - Math.sin(yaw) * zc, oz = cz - Math.cos(yaw) * zc;
  const at = (lx, lz) => [ox + (lx * c + lz * s) * 0.001, oz + (-lx * s + lz * c) * 0.001];
  const slots = entry.slots.map(([sx, sz, sy]) => [...at(sx, sz), sy + yaw]);
  const blocks = entry.blocks.map(([bx, bz, br]) => { const [x, z] = at(bx, bz); return { x, z, rad: br * 0.001 }; });
  return { id: entry.id, activity: entry.activity, pair: !!entry.pair, pose: entry.pose, prop: entry.prop ?? null, x: ox, z: oz, yaw, lot, slots, blocks, entry };
}

// ---------------------------------------------------------------- geometry

const rotY = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
const C = (hex) => new Color(hex);

export function* regionBuildSteps(isl, L) {
  const S = L.S, spec = L.spec, gY = L.groundY;
  const biomeK = 16 * biomeIndex(spec.biome);
  const topMat = MAT.grass + biomeK + 256 * paveIndex(spec.look);
  const snow = spec.biome === "snow";
  const rnd = mulberry32((spec.seed ^ 0x7f4a7c15) >>> 0);
  const bend = makeBend(L.bendR);
  const bp = (p, ax = null, az = 0, ay = gY) => bend.point(p, ax == null ? null : [ax, ay, az]);
  const tiltOf = (ax, az) => bend.quat([ax, 0, az]).toArray();
  const onPlanet = (m, at, ay = gY) => { const [x, y, z] = bp([m.x, m.y, m.z], at.x, at.z, ay); return { ...m, x, y, z, tilt: tiltOf(at.x, at.z) }; };
  const out = { toon: [], hull: [], lines: [], glass: [] };
  const lowOut = { toon: [], glass: [] };
  const kit = makeKit(out), lowKit = makeKit({ toon: lowOut.toon, glass: lowOut.glass });
  const cardList = [];
  const glowPts = [], chimneys = [], doors = [], movers = [], stacks = [], steam = [];
  const pinCards = (c0, x, y, z) => { for (let i = c0; i < cardList.length; i++) cardList[i].anchor ??= [x, y, z]; };
  const placeLocal = (p, [lx, ly, lz]) => { const [dx, dz] = rotY(lx, lz, p.yaw ?? 0); return { x: p.x + dx, y: gY + ly, z: p.z + dz, yaw: p.yaw ?? 0 }; };
  const emitToon = (geo, hex, mat = MAT.plain, uv = null, opt = {}, target = kit) => target.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) });
  const emitGlass = (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit);
  const half = L.shape.reach + 0.012;
  const maskUv = (x, z) => [(x / half + 1) / 2, (z / half + 1) / 2];

  // ---------------------------------------------------------------- the ground: the region's blocks a curb over the road
  for (const l of L.top) {
    if (l.hole) continue;
    const holes = L.top.filter((q) => q.hole && inPoly(l.pts, q.pts[0][0], q.pts[0][1])).map((q) => q.pts);
    out.toon.push(flatPolygon(l.pts, holes, gY, topMat, maskUv, 0.045));
    lowOut.toon.push(flatPolygon(l.pts, holes, gY, topMat, maskUv, 0.1));
  }
  for (const loop of L.kerbs) out.toon.push(curb(loop, gY, L.gy - 0.0016, spec.pal?.wall));
  // Planner 2.0 road markings on modern/cyberpunk continent regions (arterial/street lane dashes).
  if (L.plan?.roadStyle?.laneLines) {
    for (const st of (L.streets ?? []).filter((s) => s.kind !== "ring" && roadTierOf(s) !== "alley")) {
      const isArt = roadTierOf(st) === "arterial";
      for (let i = 1; i < st.pts.length; i++) {
        const [x, z] = st.pts[i - 1], [bx, bz] = st.pts[i], len = Math.hypot(bx - x, bz - z);
        if (len < 0.036) continue;
        const dx = (bx - x) / len, dz = (bz - z) / len, yaw = Math.atan2(dx, dz);
        for (let s = 0.018; s < len - 0.014; s += 0.036) {
          out.toon.push(mk(T(new PlaneGeometry(isArt ? 0.0018 : 0.0013, 0.014), { rx: -Math.PI / 2, yaw, x: x + dx * s, y: gY + 0.00038, z: z + dz * s }), 0xd6ae61));
        }
      }
    }
  }
  yield "rb-ground";

  /** a model in millimetres standing at (x, y, z) turned by yaw, k × its size (fillers, games, the stations' helpers) */
  const buildMM = (x, y, z, yaw, fn, k = 1, target = kit) => {
    const m = new Matrix4().makeRotationY(yaw).setPosition(x, y, z), sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
    fn(workHelpers(
      (geo, hex, mat, uv, opt) => { geo.applyMatrix4(sc).applyMatrix4(m); emitToon(geo, hex, mat, uv, opt, target); },
      (geo, hex, lit) => { geo.applyMatrix4(sc).applyMatrix4(m); target.glassGeo(geo, {}, hex, lit); },
      (px, py, pz) => { if (target === kit) { const v = new Vector3(px, py, pz).applyMatrix4(sc).applyMatrix4(m); stacks.push(bp([v.x, v.y, v.z], x, z)); } },
      1,
    ));
    target.pin(x, gY, z).flush();
  };

  const buildUser = (x, z, yaw, k, fn, box) => {
    const toon = [], glass = [], smoke = [];
    let ok = true;
    try {
      fn(workHelpers((...a) => toon.push(a), (...a) => glass.push(a), (...p) => smoke.push(p), 1));
    } catch { ok = false; }
    const finite = (geo) => { const p = geo?.attributes?.position?.array; if (!p) return false; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) return false; return true; };
    if (ok && toon.length + glass.length > 0 && [...toon, ...glass].every(([geo]) => finite(geo))) {
      const m = new Matrix4().makeRotationY(yaw).setPosition(x, gY, z), sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
      for (const [geo, hex, mat, uv, opt] of toon) { geo.applyMatrix4(sc).applyMatrix4(m); emitToon(geo, hex, mat, uv, opt); }
      for (const [geo, hex, lit] of glass) { geo.applyMatrix4(sc).applyMatrix4(m); emitGlass(geo, hex, lit); }
      for (const [px, py, pz] of smoke) if ([px, py, pz].every(Number.isFinite)) { const v = new Vector3(px, py, pz).applyMatrix4(sc).applyMatrix4(m); stacks.push(bp([v.x, v.y, v.z], x, z)); }
      kit.pin(x, gY, z).flush();
      return true;
    }
    for (const [geo] of [...toon, ...glass]) geo?.dispose?.();
    kit.box(box.w, box.h, box.d, { y: box.h / 2 }, spec.pal.wall, MAT.wall, (px, py, pz) => [px + pz, py], { lines: true });
    kit.flush(x, gY, z, yaw);
    return false;
  };

  // ---------------------------------------------------------------- homes
  const styleFn = houseStyleFn(spec.houseStyle, spec.look);
  for (const h of L.houses) {
    const hr = mulberry32((spec.seed + h.i * 7919) >>> 0);
    if (h.custom) {
      const c = h.custom;
      buildUser(c.x, c.z, h.yaw, c.k, (P) => c.build(P, { rnd: hr, pal: spec.pal, snow, level: spec.level, variant: h.i, floors: h.floors, home: true }), c);
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), fr = (c.d / 2) + 0.002;
      glowPts.push(bp([c.x + fx * fr, gY + c.h * 0.4, c.z + fz * fr], h.x, h.z));
      const dp = bp([h.x + fx * (h.d / 2), gY, h.z + fz * (h.d / 2)], h.x, h.z);
      doors.push({ house: h.i, x: dp[0], y: dp[1], z: dp[2], yaw: h.yaw, tilt: tiltOf(h.x, h.z), w: 0, h: 0, color: null, tent: true, arch: false, top: c.h, custom: true });
      lowKit.box(c.w, c.h, c.d, { y: c.h / 2 }, spec.pal.wall, MAT.wall);
      lowKit.flush(c.x, gY, c.z, h.yaw);
      if (h.i % 3 === 2) yield "rb-homes";
      continue;
    }
    const info = styleFn(kit, S, { floors: h.floors, pal: spec.pal, rnd: hr, w: h.w, d: h.d, snow, look: spec.look, variant: h.i });
    kit.flush(h.x, gY, h.z, h.yaw);
    const place = ([x, y, z]) => { const [dx, dz] = rotY(x, z, h.yaw); return bp([h.x + dx, gY + y, h.z + dz], h.x, h.z); };
    if (info.chimney) { const c = place(info.chimney); chimneys.push({ house: h.i, x: c[0], y: c[1], z: c[2] }); }
    glowPts.push(place(info.glow));
    const dp = place([0, 0, info.door.z]);
    doors.push({ house: h.i, x: dp[0], y: dp[1], z: dp[2], yaw: h.yaw, tilt: tiltOf(h.x, h.z), w: info.door.w, h: info.door.h, color: info.door.color, tent: !!info.door.tent, arch: !!info.door.arch, top: info.top });
    const lh = { w: h.w, d: h.d, floors: h.floors, snow, variant: h.i };
    if (spec.houseStyle === "tent") lowTent(lowKit, S, lh, spec.pal, spec.look, info.top);
    else (LOW_HOMES[spec.houseStyle] ?? LOW_HOMES.cottage)(lowKit, S, lh, spec.pal, info.top);
    lowKit.squash(h.floors >= 4 ? 0.74 : h.floors === 3 ? 0.84 : 1);
    lowKit.flush(h.x, gY, h.z, h.yaw);
    if (h.i % 3 === 2) yield "rb-homes";
  }

  // ---------------------------------------------------------------- the style's own buildings
  for (const [fi, f] of L.fillers.entries()) {
    if (f.model) buildMM(f.x, gY, f.z, f.yaw, (P) => f.model.build(P, { rnd: mulberry32((spec.seed + (f.lot + 1) * 104729) >>> 0), pal: spec.pal, snow, level: spec.level, variant: f.variant ?? fi }), f.k ?? 1);
    else {
      kit.box(f.w, f.h, f.d, { y: f.h / 2 }, spec.pal.wall, MAT.wall, (x, y, z) => [x + z, y], { lines: true });
      kit.box(f.w + 0.003, 0.0035, f.d + 0.003, { y: f.h + 0.0017 }, spec.pal.roof, MAT.roof);
      const n = Math.max(1, Math.min(8, Math.round(f.h / S.storey)));
      for (let k = 0; k < n; k++) kit.pane(f.w * 0.62, S.win.h, { y: Math.min(f.h - S.win.h, S.storey * (k + 0.55)), z: f.d / 2 + 0.0006 }, 0xa9c6d8, 1);
      kit.flush(f.x, gY, f.z, f.yaw);
    }
    if (f.model?.buildLow) buildMM(f.x, gY, f.z, f.yaw, (P) => f.model.buildLow(P, { pal: spec.pal, snow, variant: f.variant ?? fi, low: true }), f.k ?? 1, lowKit);
    else {
      const lh = f.h * (f.h > 0.09 ? 0.8 : 1);
      lowKit.box(f.w * 0.92, lh, f.d * 0.92, { y: lh / 2 }, spec.pal.wall, MAT.wall);
      lowKit.box(f.w * 0.96, 0.004, f.d * 0.96, { y: lh + 0.002 }, spec.pal.roof, MAT.roof);
      lowKit.flush(f.x, gY, f.z, f.yaw);
    }
    if (fi % 4 === 3) yield "rb-filler";
  }
  // ---------------------------------------------------------------- the style's games
  for (const [gi, g] of L.leisure.entries()) {
    if (!g.entry?.build) continue;
    buildMM(g.x, gY, g.z, g.yaw, (P) => g.entry.build(P, { rnd: mulberry32((spec.seed + (gi + 1) * 7907) >>> 0), pal: spec.pal, snow, level: spec.level, variant: gi }));
  }

  // ---------------------------------------------------------------- Planner 2.0 street vignettes
  for (const v of L.vignettes ?? []) {
    const r = buildVignette(kit, S, v, { pal: spec.pal, snow, accent: spec.pal.accent });
    kit.flush(v.x, gY, v.z, v.yaw ?? 0);
    if (r?.light) {
      const [dx, dz] = rotY(r.light[0], r.light[2], v.yaw ?? 0);
      glowPts.push(bp([v.x + dx, gY + r.light[1], v.z + dz], v.x, v.z));
    }
  }

  // ---------------------------------------------------------------- level unlocks and extras (as build.js)
  const roofC = spec.pal.roof, accent = spec.pal.accent;
  const cnRoof = spec.look === "chinese" ? spec.pal.roof : 0x34444e;
  let flagAt = [L.pole.x, gY, L.pole.z];
  const INFRA_KINDS = new Set(["campfire", "well", "pen", "garden", "lamp", "stall", "fountain", "windmill", "clockTower", "tallTower"]);
  const infraCtx = (p, low) => ({ rnd: low ? mulberry32(spec.seed + 17) : rnd, pal: spec.pal, roofC, accent, low, snow, seed: spec.seed, p, reach: 0 });
  for (const p of L.props) {
    if (p.hidden) continue;
    let lp = null, tall = false, lowBuild = null;
    const infra = INFRA_KINDS.has(p.kind) ? infraFor(spec.look, p.kind) : null;
    const xm = !infra ? EXTRA_MODELS[p.kind] : null;
    if (infra || xm) {
      const r = (infra ?? xm.build)(kit, S, infraCtx(p, false)) ?? {};
      lp = r.light ?? null;
      tall = !!(r.tall ?? xm?.tall);
      if (p.kind === "fountain" && Number.isFinite(r.flagY)) flagAt = [p.x, gY + r.flagY, p.z];
      if (r.hub) movers.push(onPlanet({ type: "sails", ...placeLocal(p, r.hub), speed: 0.55 + (spec.seed % 7) * 0.03, phase: rnd() * 6 }, p));
      for (const m of r.movers ?? []) movers.push(onPlanet({ ...m, ...placeLocal(p, [m.x, m.y, m.z]), yaw: (p.yaw ?? 0) + (m.yaw ?? 0) }, p));
      if (tall) lowBuild = infra ? () => infra(lowKit, S, infraCtx(p, true)) : xm.low ? () => xm.low(lowKit, S, infraCtx(p, true)) : null;
    } else {
      switch (p.kind) {
        case "bigSakura": { const c0 = cardList.length; bigSakura(kit, cardList, rnd, S, gY, p.x, p.z); pinCards(c0, p.x, gY, p.z); tall = true; break; }
        case "flowerfield": flowerfield(kit, rnd, S, p.w, p.d); break;
        case "snowman": snowman(kit, rnd, S); break;
        case "hotspring": for (const q of hotspring(kit, rnd, S)) steam.push(onPlanet(placeLocal(p, q), p)); break;
        case "bonfire": lp = bonfire(kit, rnd); break;
        case "gearTower": for (const m of gearTower(kit, S, roofC)) movers.push(onPlanet({ ...m, ...placeLocal(p, [m.x, m.y, m.z]), yaw: (p.yaw ?? 0) + m.yaw }, p)); tall = true; break;
        case "stoneLantern": lp = stoneLantern(kit, S); break;
        case "pagoda": { const r = pagoda(kit, S, cnRoof, p.storeys ?? 5); lp = r.light; tall = true; break; }
        case "pavilion": lp = pavilion(kit, S, cnRoof).light; tall = true; break;
        case "moonGate": moonGate(kit, S, cnRoof); tall = true; break;
        case "redLanterns": lp = redLanterns(kit, S); break;
        case "lanternPost": lp = lanternPost(kit, S); break;
        case "relayTower": relayTower(kit, S, { accent }); tall = true; break;
        case "outcrop": outcrop(kit, rnd, p.rad); tall = true; break;
        default: break;
      }
    }
    kit.flush(p.x, gY, p.z, p.yaw ?? 0);
    if (lp) { const [dx, dz] = rotY(lp[0], lp[2], p.yaw ?? 0); glowPts.push(bp([p.x + dx, gY + lp[1], p.z + dz], p.x, p.z)); }
    if (tall) {
      const r2 = mulberry32(spec.seed + 17);
      if (lowBuild) lowBuild();
      else if (p.kind === "bigSakura") bigSakura(lowKit, null, r2, S, gY, p.x, p.z);
      else if (p.kind === "gearTower") gearTower(lowKit, S, roofC);
      else if (p.kind === "pagoda") pagoda(lowKit, S, cnRoof, p.storeys ?? 5, { low: true });
      else if (p.kind === "pavilion") pavilion(lowKit, S, cnRoof, { low: true });
      else if (p.kind === "moonGate") moonGate(lowKit, S, cnRoof, { low: true });
      else if (p.kind === "relayTower") relayTower(lowKit, S, { low: true });
      else if (p.kind === "outcrop") outcrop(lowKit, mulberry32(spec.seed + 31), p.rad, { low: true });
      lowKit.flush(p.x, gY, p.z, p.yaw ?? 0);
    }
  }
  for (const x of L.extras) {
    if (x.kind === "balloon") movers.push(onPlanet({ type: "balloon", x: x.x, y: gY + x.y, z: x.z, yaw: 0, anim: "float", phase: (spec.seed % 100) / 13, low: true }, { x: x.x, z: x.z }));
    else if (x.kind === "airship") movers.push({ type: "airship", x: 0, y: gY + x.y, z: 0, yaw: 0, anim: "orbit", r: x.r, speed: 0.07, phase: (spec.seed % 100) / 15, low: true });
  }
  yield "rb-props";

  // ---------------------------------------------------------------- stations
  for (const st of L.stations) {
    buildStation(emitToon, st, gY, snow, { look: spec.look, pal: spec.pal, glass: emitGlass, smoke: (q) => stacks.push(bp(q, st.x, st.z)) });
    kit.pin(st.x, gY, st.z).flush();
    if (st.specialty) {
      const c = Math.cos(st.yaw), s2 = Math.sin(st.yaw);
      const bx = st.x - s2 * 0.03, bz = st.z - c * 0.03;
      lowKit.box(0.044, 0.026, 0.028, { y: 0.013 }, st.kind === "engine" ? 0xb5654a : st.kind === "radioHut" ? 0xd9b48a : 0xe9e2ee, MAT.wall);
      lowKit.cone(0.032, 0.014, { y: 0.033, yaw: Math.PI / 4 }, spec.pal.roof, 4, MAT.roof);
      if (st.kind === "observatory") { const d = new SphereGeometry(0.018, 10, 5, 0, TAU, 0, Math.PI / 2); T(d, { y: 0.026 }); lowKit.part(d, 0xdfe6f0, MAT.plain); }
      lowKit.flush(bx, gY, bz, st.yaw);
    }
    yield "rb-station";
  }

  // ---------------------------------------------------------------- trees, and a little green underfoot
  for (const [ti, t] of L.trees.entries()) {
    if (ti % 12 === 11) yield "rb-trees";
    const c0 = cardList.length;
    tree(kit, cardList, rnd, t, { S, groundY: gY, biome: spec.biome });
    pinCards(c0, t.x, gY, t.z);
    kit.flush(t.x, gY, t.z);
    tree(lowKit, null, rnd, t, { S, groundY: gY, biome: spec.biome, low: true });
    lowKit.flush(t.x, gY, t.z);
  }
  const tufts = [], flowers = [];
  if (spec.biome !== "city") {
    const pal = FLOWERS[spec.biome] ?? FLOWERS.meadow;
    const standing = [...L.spots.sit, ...L.spots.tree, ...L.spots.workshop, ...L.houses.flatMap((h) => [h.door, ...h.front, ...h.side])];
    for (const g of L.greens) {
      const r = Math.min(g.w, g.d) * 0.42;
      for (let k = 0; k < 26; k++) {
        const a = rnd() * TAU, d = Math.sqrt(rnd()) * r, x = g.c[0] + Math.cos(a) * d, z = g.c[1] + Math.sin(a) * d;
        if (L.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.rad + 0.003) || standing.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.012)) continue;
        if (k % 3 === 0 && !snow) flowers.push([x, z, pal[Math.floor(rnd() * pal.length)]]); else if (!snow) tufts.push([x, z]);
      }
    }
  }
  const cards = cardGeometry(rnd, cardList, tufts, flowers, gY, (TUFTS[spec.biome] ?? TUFTS.meadow).map(C), []);
  yield "rb-dressing";

  // ---------------------------------------------------------------- onto the planet (the region's frame, a curb over the road)
  const onto = (list) => { for (const g of list) if (g) { if (g.attributes.aMat) withLocal(g, gY); bend.geometry(g); } };
  onto(out.toon);
  yield "rb-bend";
  onto(out.hull); onto(out.lines); onto(out.glass); onto(lowOut.toon); onto(lowOut.glass);
  if (cards) onto([cards]);
  flagAt = bp(flagAt);
  const detail = { toon: mergeParts(out.toon), hull: mergeParts(out.hull), lines: mergeLines(out.lines), glass: mergeParts(out.glass), cards, shore: null };
  const low = { toon: mergeParts(lowOut.toon), glass: mergeParts(lowOut.glass), shore: null };
  if (L.fountain) flagAt = bp([L.pole.x, gY + 0.0215, L.pole.z]);
  return {
    detail, low, glowPts, chimneys, doors, flagAt, seaRocks: [], half, movers, steam, stacks,
    mask: { half, draw: (g, map) => drawMask(g, map, L, half) },
    stats: { triangles: triCount(detail.toon) + triCount(detail.hull) + triCount(detail.cards) + triCount(detail.glass), low: triCount(low.toon) + triCount(low.glass), cards: cardList.length, tufts: tufts.length },
  };
}

/** The kerb round a region's ground: from its top down under the road. */
function curb(loop, top, bottom, hex = 0xd9d4ca) {
  const n = loop.length, cols = n + 1;
  const pos = new Float32Array(2 * cols * 3), nrm = new Float32Array(2 * cols * 3), col = new Float32Array(2 * cols * 3);
  const c = new Color(0xd9d6d0).lerp(new Color(hex), 0.2);
  for (let j = 0; j < cols; j++) {
    const i = j % n, [x, z] = loop[i];
    const a = loop[(i + n - 1) % n], cc = loop[(i + 1) % n];
    let tx = cc[0] - a[0], tz = cc[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    pos.set([x, top, z], j * 3); pos.set([x, bottom, z], (cols + j) * 3);
    nrm.set([tz, 0, -tx], j * 3); nrm.set([tz, 0, -tx], (cols + j) * 3);
    col.set([c.r, c.g, c.b], j * 3); col.set([c.r * 0.8, c.g * 0.8, c.b * 0.8], (cols + j) * 3);
  }
  const ix = [];
  for (let j = 0; j < n; j++) { const A = j, B = j + 1, Cc = cols + j, Dd = cols + j + 1; ix.push(A, Cc, B, B, Cc, Dd, A, B, Cc, B, Dd, Cc); }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("normal", new BufferAttribute(nrm, 3));
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(2 * cols).fill(MAT.plain), 1));
  g.setAttribute("aUv", new BufferAttribute(new Float32Array(2 * cols * 2), 2));
  g.setIndex(ix);
  return g;
}

function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function withLocal(g, gy) {
  const p = g.attributes.position, n = p.count, loc = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { loc[i * 3] = p.getX(i); loc[i * 3 + 1] = p.getY(i) - gy; loc[i * 3 + 2] = p.getZ(i); }
  g.setAttribute("aLocal", new BufferAttribute(loc, 3));
  return g;
}

function mergeLines(list) {
  if (!list.length) return null;
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; g.dispose(); }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  return g;
}

/** The ground mask (as build.js): R dirt, G paving, B soil, region-local x / z over [-half, half]². */
function drawMask(g, map, L, half) {
  const { x0, y0, size } = map;
  const k = size / (2 * half);
  const P = (x, z) => [x0 + (x + half) * k, y0 + (z + half) * k];
  const blur = Math.max(1, Math.min(3, k * 0.0016));
  g.save();
  g.beginPath(); g.rect(x0, y0, size, size); g.clip();
  g.filter = map.noBlur ? "none" : `blur(${blur.toFixed(1)}px)`;
  g.globalCompositeOperation = "lighter";
  const draw = (list, color) => {
    g.strokeStyle = color; g.fillStyle = color; g.lineCap = "round"; g.lineJoin = "round";
    for (const s of list) {
      if (s.pts) {
        g.lineWidth = s.w * 2 * k;
        g.beginPath();
        g.moveTo(...P(s.pts[0][0], s.pts[0][1]));
        for (let i = 1; i < s.pts.length; i++) g.lineTo(...P(s.pts[i][0], s.pts[i][1]));
        g.stroke();
      } else if (s.blob) {
        const [x, z, r] = s.blob;
        g.beginPath();
        const n = 28;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU, rr = r * (1 + 0.07 * Math.sin(3 * a + x * 40) + 0.04 * Math.sin(5 * a + z * 50));
          const [px, py] = P(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.fill();
      } else if (s.rect) {
        const [x, z, w, d, yaw] = s.rect;
        const c = Math.cos(yaw), sn = Math.sin(yaw);
        g.beginPath();
        [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].forEach(([lx, lz], i) => {
          const [px, py] = P(x + lx * c + lz * sn, z - lx * sn + lz * c);
          if (i) g.lineTo(px, py); else g.moveTo(px, py);
        });
        g.closePath(); g.fill();
      }
    }
  };
  draw(L.ground.dirt, "rgb(255,0,0)");
  draw(L.ground.stone, "rgb(0,255,0)");
  draw(L.ground.soil, "rgb(0,0,255)");
  g.restore();
}

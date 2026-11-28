/**
 * Continent mode on the planet (docs/M5-proposal.md 「大陆模式」 1–3 and 7): the model's world (one island
 * per project) redrawn as a few continents, each project a region of blocks on one of them. Only the
 * geography changes: every island keeps its id, growth, style and people, so switching between the
 * island mode (群岛) and this one loses nothing. Pure and deterministic (no three, no DOM): the client
 * runs it over the world before the scene sees it, and keeps `state` (localStorage) so the map is the
 * same on every reload.
 *
 *   continentWorld(world, { cap, pins, prev }) → { world, state }
 *     world.islands   the same islands; a project's has `dir` at its region's middle, `group` null (no
 *                     bridges) and `region` (its blocks, the continent's frame: what the scene needs to
 *                     lay it out); the raft and the empty island keep floating on their own
 *     world.continents [{ id, kind: "continent", title, dir, seed, continent }]: the landmasses
 *     world.planet.radius  big enough for the continents (as planetRadius is for islands)
 *     state           { v, cap, of, layouts, origins, dirs }: feed it back as `prev`
 *
 * Coordinates. A continent is designed flat on its block grid (continent.js: block "x,y" is the unit
 * square [x, x+1] × [y, y+1]): design x = (gx − ox)·BLOCK, z = (gy − oy)·BLOCK around its origin (ox, oy),
 * then laid on the sphere azimuthally (distances from the origin kept at ground level, shellPoint). Its
 * frame is the scene's island frame at `dir` (setFromUnitVectors(+Y, dir), as three does it), so the
 * scene and this file agree on where every block is.
 */
import { assignContinents, blocksFor, cellXY, continentCoast, layoutContinent } from "./continent.js";
import { placeIslands } from "../model/place.js";
import { ISLAND_R0, PLANET_R_MIN, clampSize } from "../shared/growth.js";
import { hashString } from "../shared/rules.js";

/** World units per block (a block holds 2 × 2 lots of about a house each). */
export const BLOCK = 0.24;
/**
 * Blocks per island size² (continent.js blocksFor's k): about an island's land without its beach — a
 * project of size 1.4 gets 3 blocks, 2 gets 6, 2.6 gets 11.
 */
export const BLOCK_K = 1.6;
/** The continent's walkable ground over the sea (its roads); regions and parks stand a curb higher. */
export const GROUND_Y = 0.026;
export const CURB = 0.0012;
/** Road widths in world units: streets inside a region, arterials between regions, the coastal ring. */
export const ROADS = { street: 0.034, arterial: 0.05, ring: 0.05, walk: 0.022 };
/** The coast (continent.js continentCoast): beach width in blocks, noise. */
export const COAST = { margin: 0.42, noise: 0.24 };
/** Beyond the coast line: the cliff foot, the beach and the shallows (world units). */
export const BEACH = 0.075;
/** A continent seen from the planet's centre spans at most this (radians, its beach included). */
export const MAX_ANGLE = 0.6;
/** Share of the planet the land may cover before the planet grows. */
export const COVER = 0.3;
export const DEFAULT_CAP = 4;
export const MIN_CAP = 1, MAX_CAP = 12;
/** Islands that take part: one region per project. */
export const isProject = (isl) => isl?.kind === "workspace" || isl?.kind === "auto";

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const K = (x, y) => `${x},${y}`;

// ---------------------------------------------------------------- the frame (as three builds it)

/** setFromUnitVectors(+Y, n), three.js's way (r170), as [x, y, z, w]. */
export function frameQuat(n) {
  let x, y, z, w = n[1] + 1;
  if (w < Number.EPSILON) { w = 0; x = 0; y = -0; z = 1; } // (+Y → −Y: |from.x| > |from.z| is false for +Y)
  else { x = n[2]; y = 0; z = -n[0]; }
  const l = Math.hypot(x, y, z, w) || 1;
  return [x / l, y / l, z / l, w / l];
}
/** A vector rotated by a quaternion (three's applyQuaternion). */
export function rotate(q, v) {
  const [qx, qy, qz, qw] = q, [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
  return [vx + qw * tx + qy * tz - qz * ty, vy + qw * ty + qz * tx - qx * tz, vz + qw * tz + qx * ty - qy * tx];
}
/**
 * A design point (x, z) at height h over the sea, in the continent's frame (origin on the sea under its
 * middle, +Y out): azimuthal, distances from the middle kept at ground level (GROUND_Y).
 */
export function shellPoint(R, x, z, h, gy = GROUND_Y) {
  const d = Math.hypot(x, z), rho = R + h;
  if (d < 1e-12) return [0, h, 0];
  const th = d / (R + gy), s = Math.sin(th) / d;
  return [rho * s * x, rho * Math.cos(th) - R, rho * s * z];
}
/** The world direction of a design point of a continent at `dir`. */
export function designDir(R, dir, x, z) {
  const p = rotate(frameQuat(dir), shellPoint(R, x, z, 0));
  const w = [p[0] + dir[0] * R, p[1] + dir[1] * R, p[2] + dir[2] * R];
  const l = Math.hypot(...w) || 1;
  return [w[0] / l, w[1] / l, w[2] / l];
}

// ---------------------------------------------------------------- regions

/** A region's plaza block: the block nearest the middle of its blocks (row-major on ties). */
export function plazaCell(cells) {
  let sx = 0, sy = 0;
  for (const [x, y] of cells) { sx += x + 0.5; sy += y + 0.5; }
  const cx = sx / cells.length, cy = sy / cells.length;
  let best = null, bd = Infinity;
  for (const c of [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const d = Math.hypot(c[0] + 0.5 - cx, c[1] + 0.5 - cy);
    if (d < bd - 1e-9) { bd = d; best = c; }
  }
  return best;
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;
const r6 = (a) => a.map(round6);

/**
 * Sea blocks in the land's coves: land on three sides, or on two opposite sides (a strait between two
 * arms), filled in turn until none is left (a few passes). The coast goes round them; they are lawn.
 */
export function coves(state) {
  const land = new Set([...Object.keys(state?.cells ?? {}), ...(state?.parks ?? [])]);
  const out = [];
  for (let pass = 0; pass < 6; pass++) {
    const add = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const k of land) { const [x, y] = cellXY(k); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      if (land.has(K(x, y))) continue;
      const w = land.has(K(x - 1, y)), e = land.has(K(x + 1, y)), s = land.has(K(x, y - 1)), n = land.has(K(x, y + 1));
      if (w + e + s + n >= 3 || (w && e) || (s && n)) add.push(K(x, y));
    }
    if (!add.length) break;
    for (const k of add) { land.add(k); out.push(k); }
  }
  return out.sort();
}

// ---------------------------------------------------------------- the world

/**
 * The continent-mode world. cap: most continents; pins: { continents: { projectId: continentId },
 * cells: { projectId: [x, y] } } (the player's; dragging regions comes later); prev: the last `state`.
 */
export function continentWorld(world, { cap = DEFAULT_CAP, pins = {}, prev = null } = {}) {
  cap = Math.max(MIN_CAP, Math.min(MAX_CAP, Math.round(Number(cap) || DEFAULT_CAP)));
  const islands = world?.islands ?? [];
  const projects = islands.filter(isProject);
  const others = islands.filter((i) => !isProject(i));
  // (a region keeps room for everyone who lives there, as islands did before 2026-11-27: its blocks are
  // cut from this, and the island's content-sized land would leave homes without a lot)
  const sizeOf = (i) => clampSize(Math.max(i.growth?.regionSize ?? 0, i.growth?.size ?? 1));
  const p0 = prev && prev.v === 1 ? prev : null;
  // (a new cap regroups from scratch: the player asked for another map)
  const keep = p0 && p0.cap === cap ? p0 : null;
  const assign = assignContinents(projects.map((i) => ({ id: i.id, title: i.title, path: i.path, size: sizeOf(i) })), {
    cap, pins: pins.continents ?? {}, prev: keep?.of ?? null,
  });

  // ---- each continent's blocks (continent.js), its origin kept from the first layout
  const conts = [];
  const layouts = {}, origins = {};
  for (const c of assign.continents) {
    const regions = c.members.map((id) => {
      const isl = projects.find((i) => i.id === id);
      const pin = pins.cells?.[id];
      return { id, want: blocksFor(sizeOf(isl), BLOCK_K), pin: Array.isArray(pin) ? pin : undefined };
    });
    const s = layoutContinent(keep?.layouts?.[c.id] ?? null, regions);
    const { step, ...saved } = s; // eslint-disable-line no-unused-vars
    layouts[c.id] = saved;
    const b = s.bounds;
    const o = keep?.origins?.[c.id] ?? [(b.minX + b.maxX + 1) / 2, (b.minY + b.maxY + 1) / 2];
    origins[c.id] = o;
    const seed = hashString(c.id);
    // (the coast round the blocks and the coves between them filled in: no sea inlet cuts into the town)
    const coast = continentCoast({ cells: s.cells, parks: [...s.parks, ...coves(s)] }, { margin: COAST.margin, noise: COAST.noise, seed });
    let reach = 0;
    for (const l of coast.loops) for (const [x, y] of l.pts) reach = Math.max(reach, Math.hypot(x - o[0], y - o[1]) * BLOCK);
    reach += BEACH;
    conts.push({ c, s, o, seed, coast, reach });
  }

  // ---- the planet: room for the land, no continent wider than MAX_ANGLE across
  const otherReach = (i) => ISLAND_R0 * sizeOf(i) * 1.35;
  let area = 0, top = 0;
  for (const k of conts) { area += Math.PI * k.reach * k.reach; top = Math.max(top, k.reach); }
  for (const i of others) { const r = otherReach(i); area += Math.PI * r * r; top = Math.max(top, r); }
  const R = round6(Math.max(PLANET_R_MIN, Math.sqrt(area / (4 * Math.PI * COVER)), top / Math.sin(MAX_ANGLE)));

  // ---- where they sit: model/place.js, as islands do (remembered, new ones in the emptiest place)
  const items = [...conts.map((k, i) => ({ id: k.c.id, order: i, group: null })), ...others.map((i, n) => ({ id: i.id, order: 1000 + n, group: null }))];
  const reachOf = new Map([...conts.map((k) => [k.c.id, k.reach]), ...others.map((i) => [i.id, otherReach(i)])]);
  const memory = { dirs: { ...(p0?.dirs ?? {}) } };
  // (the raft and the empty island start where the island mode had them)
  for (const i of others) if (!memory.dirs[i.id] && Array.isArray(i.dir)) memory.dirs[i.id] = i.dir;
  const { dirs } = placeIslands(items, memory, (id) => Math.asin(Math.min(1, reachOf.get(id) / R)), 0.03 / R);

  // ---- the regions: each project's blocks and the frame of its continent
  const regionOf = new Map();
  const continents = conts.map((k) => {
    const { c, s, o, seed, coast } = k;
    const dir = dirs[c.id];
    const own = {};
    for (const [key, id] of Object.entries(s.cells)) own[key] = id;
    for (const key of s.parks) own[key] = null;
    const styles = {};
    for (const id of c.members) {
      const isl = projects.find((i) => i.id === id);
      const cells = s.regions[id].cells.map(cellXY);
      const pc = plazaCell(cells);
      const center = [(pc[0] + 0.5 - o[0]) * BLOCK, (pc[1] + 0.5 - o[1]) * BLOCK];
      // (the region's own blocks and who owns the ring of blocks round them: what its layout depends on)
      const near = {};
      for (const [x, y] of cells) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const kk = K(x + dx, y + dy); near[kk] = kk in own ? own[kk] : false; }
      const key = hashString(JSON.stringify([c.id, R, dir, o, pc, Object.keys(near).sort().map((kk) => [kk, near[kk]])])).toString(36);
      regionOf.set(id, {
        key, continent: `continent:${c.id}`, continentName: c.name, cdir: dir, R, b: BLOCK, gy: GROUND_Y, curb: CURB, origin: o,
        center, plaza: pc, cells, near, dir: r6(designDir(R, dir, center[0], center[1])),
      });
      styles[id] = { look: isl.style?.houseStyle ?? "cottage", biome: isl.style?.biome ?? "meadow", size: sizeOf(isl) };
    }
    const key = hashString(JSON.stringify([c.id, R, dir, o, s.cells, s.parks, styles])).toString(36);
    return {
      id: `continent:${c.id}`, kind: "continent", title: c.name, dir, seed,
      continent: { key, id: c.id, name: c.name, R, b: BLOCK, gy: GROUND_Y, curb: CURB, origin: o, own, coast: coast.loops, members: c.members, styles, reach: k.reach },
    };
  });

  const outIslands = islands.map((i) => {
    const r = regionOf.get(i.id);
    if (r) { const { dir, ...region } = r; return { ...i, dir, group: null, region }; }
    return { ...i, dir: dirs[i.id] ?? i.dir, group: null };
  });
  const state = {
    v: 1, cap, of: assign.of, layouts, origins,
    dirs: Object.fromEntries(Object.entries(dirs).filter(([id]) => conts.some((k) => k.c.id === id) || others.some((i) => i.id === id)).sort(([a], [b]) => cmp(a, b))),
  };
  return {
    world: { ...world, islands: outIslands, continents, planet: { ...(world?.planet ?? {}), radius: R }, layout: "continent" },
    state,
  };
}

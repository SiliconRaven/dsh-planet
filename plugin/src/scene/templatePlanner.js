/**
 * Block-template island planner for medieval, outpost, and steampunk styles (#34).
 *
 * Instead of randomly drawing buildings lot-by-lot, this planner:
 *   1. Picks a hand-designed island skeleton (roads, plaza, walls/canal, block slots) by look/size/seed.
 *   2. Assigns hand-designed block templates to slots deterministically (with optional mirror/flip).
 *   3. Places homes in fixed order across template home slots (overflowing to outer homes templates
 *      if conversation count exceeds primary slots), ensuring lv1->lv6 and n->n+1 growth stability.
 *   4. Places template models (at full/proportionate scale, zero generic fallback blocks), works,
 *      stations, 12 level-unlock infra kinds, leisure pieces, walls/gates, canal/bridges, and coast.
 *   5. Emits layered procedural ground/road surface patches (cobble, flagstone, dirt, gravel,
 *      concrete, asphalt, brick, cinder, grass) so cities are paved/earth/industrial rather than grass.
 */
import { ISLAND_R0, clampSize } from "../shared/growth.js";
import { plotKey } from "../shared/buildCost.js";
import { BODY_R } from "./scale.js";
import { islandShape } from "./terrain.js";
import { homeSize } from "./houses.js";
import { STATION_DEFS, placeStationsSteps, stationBudget } from "./stations.js";
import { WORK_OF } from "./works.js";
import { EXTRA_MODELS, infraNone } from "./infra.js";
import { LEISURE } from "./leisure.js";
import { YARD, boxPointDist, boxSegDist, boxesOverlap, buildCoastSegments, lotBox, planKindOf, polyDist } from "./plan.js";
import { GATE, TOWER, WALL } from "./medieval-castle.js";
import {
  SKELETONS,
  TEMPLATES,
  TEMPLATE_STYLES,
  resolveTemplateModel,
} from "./templates/index.js";
import { angleDiff, clamp, hashString, mulberry32, yawOf } from "./util.js";
import { resolveHouseReplacement } from "./blueprint.js";
import { MAX_AI_MODEL_TRIANGLES, STYLE_GROUNDS } from "../shared/recipe.js";

const DEG = Math.PI / 180;
const TREE_R = 0.009;
const INFRA_KINDS = new Set([
  "campfire", "well", "pen", "garden", "lamp", "stall",
  "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse",
]);

/** Local (x, z) rotated by yaw (0 = +Z front). */
const rotY = (x, z, yaw) => [
  x * Math.cos(yaw) + z * Math.sin(yaw),
  -x * Math.sin(yaw) + z * Math.cos(yaw),
];

/** Point-in-polygon test (2D [x, z]). */
function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

/** Whether a style & blueprint opts should use the block-template planner. */
export function shouldUseTemplates(spec, B, opts = {}) {
  if (opts.useTemplates === false) return false;
  if (B?.template?.skeleton?.slots?.length > 0) return true;
  if (!TEMPLATE_STYLES.includes(spec.look)) return false;
  if (B) {
    if (B.kind || B.growth === "preset" || B.growth === "homes") return false;
    if (B.anchors?.length || B.zones || B.fillerOnly || B.landmark) return false;
    if (B.lots?.size || B.terrain) return false;
  }
  if (Array.isArray(opts.extraLots) && opts.extraLots.length > 0) return false;
  return true;
}

/** Pick skeleton deterministically for (look, size, seed), or by explicit skeletonId. */
export function pickSkeleton(look, size, seed, skeletonId = null) {
  const list = SKELETONS[look] ?? [];
  if (!list.length) return null;
  if (skeletonId) {
    const exact = list.find((s) => s.id === skeletonId);
    if (exact) return exact;
  }
  const eligible = list.filter((s) => size >= (s.minSize ?? 0) && size <= (s.maxSize ?? Infinity));
  const pool = eligible.length ? eligible : list;
  const idx = hashString(`${seed}:tpl:sk:${look}`) % pool.length;
  return pool[idx];
}

/** Road width in planet units by tier (arterial wide, street medium, alley narrow). */
function roadWidthOf(road, S) {
  if (Number.isFinite(road.w) && road.w > 0) return road.w > 1 ? road.w * 0.001 : road.w;
  if (road.tier === "arterial") return Math.max(0.036, S.dock.wBig * 0.72);
  if (road.tier === "alley") return Math.max(0.017, S.path * 1.55);
  return Math.max(0.026, S.path * 2.4);
}

function sampleWorldPolyline(pts, frac) {
  const segs = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len > 1e-6) { segs.push({ ax, az, bx, bz, len, s0: total, s1: total + len }); total += len; }
  }
  if (!segs.length) return null;
  const target = clamp(frac, 0, 1) * total;
  const seg = segs.find((s) => target <= s.s1 + 1e-9) ?? segs[segs.length - 1];
  const u = clamp((target - seg.s0) / seg.len, 0, 1);
  return {
    x: seg.ax + (seg.bx - seg.ax) * u,
    z: seg.az + (seg.bz - seg.az) * u,
    tx: (seg.bx - seg.ax) / seg.len,
    tz: (seg.bz - seg.az) / seg.len,
  };
}

/** Two or three circles along a rectangle's longer axis for tight routing & obstacle clearance. */
function rectCircles(f) {
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  const hu = f.d / 2, hv = f.w / 2;
  const alongU = hu >= hv;
  const h = alongU ? hu : hv, o = alongU ? hv : hu;
  const ax = alongU ? fx : -fz, az = alongU ? fz : fx;
  const n = h > o * 1.15 ? 3 : 2;
  const segHalf = h / n;
  const rad = Math.hypot(segHalf, o) + 0.0005;
  const out = [];
  for (let i = 0; i < n; i++) {
    const off = (-1 + (2 * i + 1) / n) * h;
    out.push({ x: f.x + ax * off, z: f.z + az * off, rad });
  }
  return out;
}

/** Obstacles for a filler (supports pass-through gates & straddling gantry cranes). */
function fillerObstacles(f) {
  if (f.id === "castle-gate") {
    // Two flanking gatehouse towers; leaves wide center archway clear for villagers!
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const off = f.w * 0.40, rad = Math.max(0.007, f.d * 0.28);
    return [-1, 1].map((side) => ({
      kind: "filler",
      filler: f,
      x: f.x + side * off * c,
      z: f.z - side * off * s,
      rad,
      gateTower: true,
    }));
  }
  if (f.id === "gantry-crane") {
    // Two outer portal legs; leaves inner span clear for straddled container-stack!
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const off = f.w * 0.43, rad = Math.max(0.008, f.d * 0.24);
    return [-1, 1].map((side) => ({
      kind: "filler",
      filler: f,
      x: f.x + side * off * c,
      z: f.z - side * off * s,
      rad,
      craneLeg: true,
    }));
  }
  if (f.id === "canal-bridge") {
    // Thin outer iron parapets along +/- Z (leaves full bridge deck along X walkable!)
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const offZ = Math.max(f.d * 0.52, BODY_R + 0.0085), rad = 0.003;
    const out = [];
    for (const side of [-1, 1]) {
      for (const lx of [-f.w * 0.28, f.w * 0.28]) {
        out.push({
          kind: "filler",
          filler: f,
          x: f.x + lx * c + side * offZ * s,
          z: f.z - lx * s + side * offZ * c,
          rad,
          bridgeSide: true,
        });
      }
    }
    return out;
  }
  if (f.id === "castle-wall" || f.id === "chain-fence" || f.id === "pipe-rack") {
    // Cover the full rectangular footprint including corners so segClear strictly encloses spotProblem
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const n = Math.max(2, Math.min(5, Math.ceil(f.w / Math.max(0.024, f.d * 1.1))));
    const segHalf = f.w / (2 * n);
    const rad = Math.hypot(segHalf, f.d * 0.5) + 0.001;
    const out = [];
    for (let i = 0; i < n; i++) {
      const lx = (-0.5 + (i + 0.5) / n) * f.w;
      out.push({ kind: "filler", filler: f, x: f.x + lx * c, z: f.z - lx * s, rad });
    }
    return out;
  }
  return rectCircles(f).map((c) => ({ kind: "filler", filler: f, ...c }));
}

const fitK = (m, w, d) => Math.min(w / (m.w / 1000), d / (m.d / 1000));

function leisureListOf(spec, shape, B = null) {
  if (spec.leisureStyle === "none") return [];
  const lookKey = spec.leisureStyle && spec.leisureStyle !== "auto" ? spec.leisureStyle : spec.look;
  let list = B?.leisureOnly ?? LEISURE[lookKey] ?? [];
  if (B?.leisureExclude) list = list.filter((e) => !B.leisureExclude.has(e.id));
  return list.filter((e) => e.needs !== "pond" || shape?.pond);
}

function leisureReach(entry) {
  let m = 0;
  for (const [sx, sz] of entry.slots) m = Math.max(m, Math.hypot(sx, sz) + 9);
  for (const [bx, bz, br] of entry.blocks) m = Math.max(m, Math.hypot(bx, bz) + br);
  return m * 0.001;
}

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

/**
 * Generator that produces a full island layout `L` using the block-template engine,
 * 100% compatible with build.js, assign.js, spotProblem, routeOn, and existing tests.
 */
export function* layoutTemplateIslandSteps(isl, ctx) {
  const {
    S, R, spec, B, opts = {},
    findRoute, walkGrid, spotProblem, addLeisureSpots,
  } = ctx;
  const level = spec.level;
  const rN = ISLAND_R0 * clampSize(spec.size);
  const rnd = mulberry32(spec.seed ^ 0x9e3779b9);
  const dockA = rnd() * Math.PI * 2;
  rnd();

  const noInfra = (kind) => (kind === "lamp" && spec.lampStyle === "none")
    || infraNone(spec.look, kind)
    || (INFRA_KINDS.has(kind) && (
      (B?.stages?.allInfra?.has(kind) && !B.stages.unlockedInfra.has(kind))
      || B?.growth === "homes"
    ));

  const shape = islandShape({
    id: isl.id, seed: spec.seed, rN, R,
    terrain: spec.terrain, size: spec.size, level, dockA,
    oasis: spec.biome === "oasis" || spec.biome === "jiangnan",
    silhouette: B?.shape ?? spec.shape,
  });
  if (noInfra("lighthouse") && shape.lightIslet) {
    shape.lightIslet.light = false;
    if (shape.lightIslet.purpose === "light") shape.islets.splice(shape.islets.indexOf(shape.lightIslet), 1);
    shape.lightIslet = null;
  }
  const { edge, inside, groundY } = shape;

  // ---- 1. Pick skeleton & coordinate frame (level-invariant!)
  const customTpl = B?.template?.skeleton?.slots?.length > 0 ? B.template : null;
  let skeleton;
  if (customTpl) {
    const sk = customTpl.skeleton;
    const rawPlaza = sk.plaza && typeof sk.plaza === "object" ? sk.plaza : null;
    const plazaAt = Array.isArray(rawPlaza?.at) && rawPlaza.at.length === 2
      ? rawPlaza.at
      : [Number.isFinite(rawPlaza?.x) ? rawPlaza.x : 0, Number.isFinite(rawPlaza?.z) ? rawPlaza.z : 0];
    skeleton = {
      id: "custom-template",
      name: "自定义模板",
      ground: spec.groundOverride ?? customTpl.ground ?? "concrete",
      plaza: rawPlaza ? { at: plazaAt, r: Number.isFinite(rawPlaza.r) ? rawPlaza.r : 0.16, surface: rawPlaza.surface ?? "flagstone" } : null,
      roads: Array.isArray(sk.roads) ? sk.roads.filter((r) => Array.isArray(r?.pts) && r.pts.length >= 2).map((r) => ({
        tier: r.tier ?? "street",
        w: r.w,
        surface: r.surface ?? "asphalt",
        pts: r.pts,
        rail: r.rail ?? null,
      })) : [],
      canal: sk.canal && Array.isArray(sk.canal.pts) && sk.canal.pts.length >= 2 ? sk.canal : null,
      surfaces: Array.isArray(sk.surfaces) ? sk.surfaces : [],
      slots: sk.slots,
    };
  } else {
    skeleton = pickSkeleton(spec.look, spec.size, spec.seed, opts.skeletonId ?? null);
  }
  const mirror = customTpl ? false : (opts.mirror != null ? !!opts.mirror : ((hashString(`${spec.seed}:tpl:mir:${spec.look}`) & 1) === 1));
  const turnRad = B?.turn ? B.turn * DEG : 0;
  const skYaw = yawOf(Math.cos(dockA), Math.sin(dockA)) + turnRad;
  const R_sk = shape.maxEdge * 0.88;

  /** Map skeleton unit (u, v) to island-local [x, z], optionally clamping inside coastline. */
  const toWorld = (u, v, margin = 0) => {
    const mu = mirror ? -u : u;
    let [x, z] = rotY(mu * R_sk, v * R_sk, skYaw);
    if (margin > 0) {
      const a = Math.atan2(z, x), r = Math.hypot(x, z), lim = Math.max(0.02, edge(a) - margin);
      if (r > lim && r > 1e-6) { x *= lim / r; z *= lim / r; }
    }
    return [x, z];
  };
  const yawToWorld = (deg = 0) => skYaw + ((mirror ? -deg : deg) * DEG);

  // ---- 2. Plaza, pole/fountain, dock, stroll loop (level-invariant planning radii)
  const land = shape.maxEdge / 1.12;
  const fountainR = 0.021;
  const fountain = level >= 4 && land >= 0.21 && !noInfra("fountain");
  const skPlazaR = skeleton.plaza ? clamp(skeleton.plaza.r * shape.maxEdge * 0.42, S.plaza, S.plaza * 2.0) : S.plaza;
  const plazaR = Math.max(skPlazaR, fountain && land >= 0.26 ? S.plaza * 1.5 : S.plaza * (fountain ? 1.25 : 1)) * (B?.plazaK ?? 1);
  const [plazaX, plazaZ] = skeleton.plaza ? toWorld(skeleton.plaza.at[0], skeleton.plaza.at[1], 0.06) : [0, 0];
  // Keep pole/fountain anchored at origin (0, 0) for engine flag/cheer conventions; plaza surface covers [plazaX, plazaZ].
  const pole = { x: 0, z: 0, rad: fountain ? fountainR : 0.004 };
  const cheerR = Math.max(0.022, pole.rad + BODY_R + 0.006);
  const loopR = Math.max(cheerR + 0.021, plazaR + 0.004);

  const planFountain = land >= 0.21 && !noInfra("fountain");
  const planPlazaR = Math.max(skPlazaR, planFountain && land >= 0.26 ? S.plaza * 1.5 : S.plaza * (planFountain ? 1.25 : 1)) * (B?.plazaK ?? 1);
  const planLoopR = Math.max(Math.max(0.022, (planFountain ? fountainR : 0.004) + BODY_R + 0.006) + 0.021, planPlazaR + 0.004);

  const obstacles = [{ kind: fountain ? "fountain" : "pole", ...pole }];
  const spotsAll = [];
  const keep = (list) => { for (const s of list) spotsAll.push([s[0], s[1]]); return list; };

  const dockW = level >= 4 ? S.dock.wBig : S.dock.w;
  const eDock = edge(dockA);
  const dockTo = shape.prof.waterR(dockA) + 0.03;
  const dock = { a: dockA, from: eDock - 0.014, to: dockTo, width: dockW, big: level >= 4 };
  const dockOff = (x, z) => {
    const ca = Math.cos(dockA), sa = Math.sin(dockA);
    const along = x * ca + z * sa, across = Math.abs(-x * sa + z * ca);
    return along < planLoopR ? Infinity : across;
  };
  const pondClear = (x, z, m) => !shape.inPond(x, z, m);

  // ---- 3. Surface patches, roads, rails, walls, canal (canonical level-invariant geometry; paving scales with level!)
  const surfacePatches = [];
  const streets = [];
  const blockPaths = [];
  const railTracks = [];
  const gateNodes = [];
  const bridgeNodes = [];
  const designedSpaces = [];
  // Keepout centers at bridge ramps & city gate archways so no home/model/prop seals off a crossing!
  const passageKeepouts = [];

  // Level-scaled ground surface: lv1-2 stay natural (grass + starter dirt/gravel tracks + active pads)
  // rather than paving the entire island; lv3+ upgrades to full medieval dirt/outpost gravel/steampunk cinder!
  const effectiveGround = spec.groundOverride ?? (customTpl ? (customTpl.ground ?? "concrete") : (level <= 2 ? "grass" : skeleton.ground));
  const rusticSurface = (surf) => {
    if (customTpl) return surf ?? effectiveGround;
    if (level >= 3) return surf;
    if (surf === "grass" || surf === "dirt") return surf;
    if (spec.look === "medieval") return "dirt";
    if (spec.look === "outpost") return level <= 1 ? "dirt" : "gravel";
    return level <= 1 ? "dirt" : "gravel";
  };

  // Inner town ground polygon (e.g. medieval dirt inside city walls — revealed from lv3 when walls rise!)
  let innerPolyWorld = null;
  if (skeleton.innerGround && (skeleton.innerPoly || skeleton.walls?.pts)) {
    const srcPoly = skeleton.innerPoly ?? skeleton.walls.pts;
    innerPolyWorld = srcPoly.map(([u, v]) => toWorld(u, v, 0.014));
    if (level >= 3) {
      surfacePatches.push({
        kind: "poly",
        pts: innerPolyWorld,
        surface: skeleton.innerGround,
        layer: 1,
      });
    }
  }

  // Layered custom ground surfaces from blueprint.template.skeleton.surfaces (unit-circle [-1..1] scaled by R_sk)
  if (Array.isArray(skeleton.surfaces) && skeleton.surfaces.length) {
    for (const sp of skeleton.surfaces) {
      if (!sp || typeof sp !== "object") continue;
      if (typeof sp.surface !== "string" || sp.surface === "auto" || !STYLE_GROUNDS.includes(sp.surface)) continue;
      const layer = Number.isFinite(sp.layer) ? clamp(Math.round(sp.layer), 1, 4) : 2;
      if (sp.kind === "rect") {
        const su = Array.isArray(sp.at) ? sp.at[0] : (Number.isFinite(sp.x) ? sp.x : 0);
        const sv = Array.isArray(sp.at) ? sp.at[1] : (Number.isFinite(sp.z) ? sp.z : 0);
        const [x, z] = toWorld(su, sv, 0);
        const w = Number.isFinite(sp.w) && sp.w > 0 ? (sp.w > 2 ? sp.w * 0.001 : sp.w * R_sk) : 0.14 * R_sk;
        const d = Number.isFinite(sp.d) && sp.d > 0 ? (sp.d > 2 ? sp.d * 0.001 : sp.d * R_sk) : 0.14 * R_sk;
        const yaw = skYaw + (Number.isFinite(sp.yaw) ? sp.yaw : 0);
        surfacePatches.push({ kind: "rect", x, z, w, d, yaw, surface: sp.surface, layer });
      } else if (sp.kind === "circle" || sp.kind === "disc") {
        const su = Array.isArray(sp.at) ? sp.at[0] : (Number.isFinite(sp.x) ? sp.x : 0);
        const sv = Array.isArray(sp.at) ? sp.at[1] : (Number.isFinite(sp.z) ? sp.z : 0);
        const [x, z] = toWorld(su, sv, 0);
        const rad = Number.isFinite(sp.r) && sp.r > 0 ? (sp.r > 2 ? sp.r * 0.001 : sp.r * R_sk) : 0.16 * R_sk;
        surfacePatches.push({ kind: "disc", x, z, r: rad, surface: sp.surface, layer });
      } else if (sp.kind === "poly" && Array.isArray(sp.pts) && sp.pts.length >= 3) {
        const pts = sp.pts
          .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
          .map(([u, v]) => toWorld(u, v, 0));
        if (pts.length >= 3) {
          surfacePatches.push({ kind: "poly", pts, surface: sp.surface, layer });
        }
      }
    }
  }

  // Plaza surface patch (designed public square)
  const plazaSurface = rusticSurface(skeleton.plaza?.surface ?? (spec.look === "outpost" ? "concrete" : "flagstone"));
  const plazaPadR = Math.max(plazaR + 0.008, (skeleton.plaza?.r ?? 0.18) * shape.maxEdge * 0.44) * (level <= 1 ? 0.82 : level === 2 ? 0.90 : 1);
  surfacePatches.push({
    kind: "disc",
    x: plazaX,
    z: plazaZ,
    r: plazaPadR,
    surface: plazaSurface,
    layer: 3,
  });
  designedSpaces.push({ kind: "plaza", x: plazaX, z: plazaZ, r: plazaPadR + 0.02 });

  // Skeleton roads: canonical widths `w` are level-invariant for street clearance, while visual paving width/surface scales with level
  const roadVisK = level <= 1 ? 0.68 : level === 2 ? 0.82 : 1.0;
  for (let ri = 0; ri < skeleton.roads.length; ri++) {
    const r = skeleton.roads[ri];
    const pts = r.pts.map(([u, v]) => toWorld(u, v, 0.008));
    // Ensure main arterial connects cleanly to the dock edge
    if (ri === 0 && pts.length >= 2) {
      pts[0] = [Math.cos(dockA) * (eDock - 0.006), Math.sin(dockA) * (eDock - 0.006)];
    }
    const w = roadWidthOf(r, S);
    // (2026-11-27: inside a walled town the ground is already dirt, and a dirt lane on it did not show:
    // from lv3 every lane there is paved like the main road, so the street plan reads.)
    let visSurf = rusticSurface(r.surface);
    if (level >= 3 && innerPolyWorld && !r.rail && visSurf === skeleton.innerGround) visSurf = rusticSurface(skeleton.roads[0]?.surface ?? visSurf);
    const st = {
      id: ri,
      pts,
      w,
      F: w / 2 + 0.024,
      kind: r.rail ? "rail" : r.tier === "arterial" ? "main" : r.tier === "alley" ? "lane" : "street",
      tier: r.tier,
      surface: visSurf,
      rail: r.rail ?? null,
      main: r.tier === "arterial",
    };
    streets.push(st);
    // At lv1, only pave primary arterial/street corridors visually (alleys stay natural paths until lv2+)
    if (level >= 2 || r.tier !== "alley") {
      surfacePatches.push({
        kind: "ribbon",
        pts,
        w: w * 0.5 * roadVisK,
        surface: visSurf,
        tier: r.tier,
        rail: r.rail ?? null,
        layer: 4,
      });
    }
    if (r.rail && (level >= 2 || r.rail === "train")) {
      railTracks.push({ pts, kind: r.rail });
    }
  }

  // The ground a block stands on, and what the roads are paved with: a block's pad is drawn only where
  // it differs from both (2026-11-27). Pads the same as the ground drew nothing but seams; pads paved
  // like the roads (a cobbled block beside a cobbled street) hid the streets, and a town of them was
  // a patchwork of rectangles at odd angles.
  const innerBase = level >= 3 && innerPolyWorld ? skeleton.innerGround : null;
  const baseAt = (x, z) => (innerBase && pointInPoly(x, z, innerPolyWorld) ? innerBase : effectiveGround);
  const roadSurfs = new Set(streets.filter((st) => st.rail !== "train" && st.tier !== "alley").map((st) => st.surface));

  /** Strict street clearance helper: every building/home footprint stays >= half road width + pad from every street centerline! */
  const boxClearOfStreets = (B, pad = 0.0015) => streets.every((st) => {
    const lim = st.w / 2 + pad;
    for (let i = 0; i + 1 < st.pts.length; i++) {
      if (boxSegDist(B, st.pts[i], st.pts[i + 1]) < lim) return false;
    }
    return true;
  });

  // Steampunk or custom template canal + bridges
  let canalWorld = null;
  const customWater = [];
  const canalBridgeFillers = [];
  if (skeleton.canal) {
    const cPts = skeleton.canal.pts.map(([u, v]) => toWorld(u, v, 0.004));
    const rawCW = skeleton.canal.w;
    const cW = Number.isFinite(rawCW) && rawCW > 0
      ? (rawCW > 1 ? rawCW * 0.001 : Math.max(0.024, rawCW * shape.maxEdge))
      : Math.max(0.034, 0.14 * shape.maxEdge);
    const bridges = [];
    for (let bi = 0; bi < (skeleton.canal.bridges ?? []).length; bi++) {
      const rawB = skeleton.canal.bridges[bi];
      const b = typeof rawB === "number" && Number.isFinite(rawB)
        ? { t: rawB }
        : (rawB && typeof rawB === "object" ? rawB : null);
      if (!b) continue;
      let bx, bz, byaw;
      if (Number.isFinite(b.t)) {
        const sp = sampleWorldPolyline(cPts, b.t);
        if (!sp) continue;
        bx = sp.x; bz = sp.z;
        byaw = Number.isFinite(b.yaw) ? (customTpl ? skYaw + b.yaw : yawToWorld(b.yaw)) : yawOf(sp.tx, sp.tz);
      } else {
        const bu = Array.isArray(b.at) ? b.at[0] : (b.x ?? 0);
        const bv = Array.isArray(b.at) ? b.at[1] : (b.z ?? 0);
        [bx, bz] = toWorld(bu, bv, 0.024);
        byaw = customTpl ? skYaw + (Number.isFinite(b.yaw) ? b.yaw : 0) : yawToWorld(b.yaw);
      }
      const rawBW = b.w;
      const bw = Number.isFinite(rawBW) && rawBW > 0
        ? (rawBW > 1 ? rawBW * 0.001 : Math.max(0.024, rawBW * shape.maxEdge))
        : Math.max(0.032, 0.044 * shape.maxEdge);
      const rawLen = b.len;
      const blen = Number.isFinite(rawLen) && rawLen > 0
        ? (rawLen > 1 ? rawLen * 0.001 : rawLen * shape.maxEdge)
        : cW * 1.45;
      bridges.push({ x: bx, z: bz, yaw: byaw, w: bw, len: blen, modelId: b.model ?? null });
      // Bridge approach route nodes & keepout along bridge ramp axis (local X of canal-bridge!)
      const rx = Math.cos(byaw), rz = -Math.sin(byaw);
      const px = -rz, pz = rx;
      bridgeNodes.push([bx, bz]);
      passageKeepouts.push([bx, bz, Math.max(0.026, cW * 0.72)]);
      for (const s of [-1, 1]) {
        for (const f of [0.65, 1.0, 1.38]) {
          const ax = bx + rx * (cW * f * s), az = bz + rz * (cW * f * s);
          bridgeNodes.push([ax, az], [ax + px * 0.014, az + pz * 0.014], [ax - px * 0.014, az - pz * 0.014]);
        }
        passageKeepouts.push([bx + rx * (cW * 0.95 * s), bz + rz * (cW * 0.95 * s), 0.022]);
      }
      if (b.model) {
        const res = resolveTemplateModel(spec.look, b.model);
        if (res && (res.kind === "real" || opts.allowPlaceholders)) {
          const bk = clamp((cW * 1.12) / 0.06, 0.52, 0.96);
          if (level >= (res.minLevel ?? 1)) {
            const f = {
              x: bx, z: bz, yaw: byaw,
              w: (res.w / 1000) * bk, d: (res.d / 1000) * bk, h: (res.h / 1000) * bk,
              k: bk, lot: -1, lotKey: `canal-bridge:${bi}`, zone: "commercial",
              radialU: clamp(Math.hypot(bx, bz) / Math.max(0.1, shape.maxEdge), 0, 1),
              model: res.kind === "real" ? res.model : null,
              placeholder: res.kind === "planned",
              placeholderMeta: res.kind === "planned" ? res.meta : null,
              id: b.model, variant: hashString(`${spec.seed}:cb:${bi}`) & 0xffff,
              fromTemplate: true,
            };
            // Keep canal-bridge parapets clear of the plaza stroll loop (e.g. narrow oval silhouettes)
            const brObs = fillerObstacles(f);
            const hitsLoop = brObs.some((o) => Math.abs(Math.hypot(o.x, o.z) - loopR) < o.rad + BODY_R + 0.005);
            if (!hitsLoop) canalBridgeFillers.push(f);
          }
        }
      }
    }
    canalWorld = { pts: cPts, w: cW, bridges };
    if (customTpl) {
      customWater.push({ kind: skeleton.canal.kind ?? "canal", pts: cPts, w: cW, bridges });
    }
    // Add water obstacle circles along canal EXCEPT at bridge spans or plaza stroll loop, plus bank-side route nodes!
    for (let i = 0; i + 1 < cPts.length; i++) {
      const [ax, az] = cPts[i], [bx, bz] = cPts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / (len || 1), tz = (bz - az) / (len || 1);
      const nx = -tz, nz = tx;
      const step = Math.max(0.012, cW * 0.52);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k <= n; k++) {
        const px = ax + ((bx - ax) * k) / n, pz = az + ((bz - az) * k) / n;
        if (k % 2 === 0) {
          const bo = cW * 0.55 + BODY_R + 0.008;
          bridgeNodes.push([px + nx * bo, pz + nz * bo], [px - nx * bo, pz - nz * bo]);
        }
        if (Math.hypot(px, pz) < loopR + cW * 0.45 + BODY_R + 0.006) continue;
        if (shape.pond && shape.inPond(px, pz, cW * 0.6 + BODY_R + 0.010)) continue;
        if (bridges.some((br) => Math.hypot(px - br.x, pz - br.z) < Math.max(br.w * 1.45, cW * 1.55))) continue;
        obstacles.push({ kind: "canal", x: px, z: pz, rad: cW * 0.40 });
      }
    }
  }

  // ---- 4. Medieval curtain walls, corner towers & gates (level-invariant reservation)
  const wallFillers = [];
  const wallReservedBoxes = [];
  let castleBaileyPoly = null;
  if (skeleton.walls && skeleton.walls.pts?.length >= 3) {
    const wallMinLv = skeleton.walls.minLevel ?? 3;
    const wPts = skeleton.walls.pts.map(([u, v]) => toWorld(u, v, 0.020));
    if (skeleton.innerPoly) castleBaileyPoly = wPts;
    const wGates = (skeleton.walls.gates ?? []).map(([u, v]) => toWorld(u, v, 0.020));
    const polyCx = wPts.reduce((s, p) => s + p[0], 0) / wPts.length;
    const polyCz = wPts.reduce((s, p) => s + p[1], 0) / wPts.length;
    const wallK = clamp(shape.maxEdge / 0.96, 0.28, 0.48);
    const towerRes = resolveTemplateModel(spec.look, "castle-tower");
    const wallRes = resolveTemplateModel(spec.look, "castle-wall");
    const gateRes = resolveTemplateModel(spec.look, "castle-gate");
    const wallLenU = WALL.len * 0.001 * wallK;
    const wallThickU = WALL.thick * 0.001 * wallK;
    const gateSideU = GATE.side * 0.001 * wallK;
    const towerWallR = TOWER.wallR * 0.001 * wallK;

    const pushWallPiece = (id, res, x, z, yaw, k, kXZ, key) => {
      if (!res || (res.kind === "planned" && !opts.allowPlaceholders)) return;
      const w = (res.w / 1000) * (kXZ ?? k);
      const d = (res.d / 1000) * k;
      const h = (res.h / 1000) * k;
      const box = lotBox({ x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), w, d });
      // Non-gate wall segments and corner towers must never sit on top of a street!
      if (id !== "castle-gate" && !boxClearOfStreets(box, 0.001)) return;
      if (wallReservedBoxes.some((wb) => boxesOverlap(box, wb, 0.001))) return;
      wallReservedBoxes.push(box);
      if (level < Math.max(wallMinLv, res.minLevel ?? 1)) return;
      if (B?.fillerExclude?.has(id)) return;
      const f = {
        x, z, yaw, w, d, h, k, ...(kXZ && Math.abs(kXZ - k) > 1e-4 ? { kXZ } : {}),
        lot: -1, lotKey: key, zone: "commercial",
        radialU: clamp(Math.hypot(x, z) / Math.max(0.1, shape.maxEdge), 0, 1),
        model: res.kind === "real" ? res.model : null,
        placeholder: res.kind === "planned",
        placeholderMeta: res.kind === "planned" ? res.meta : null,
        id, variant: hashString(`${spec.seed}:${key}`) & 0xffff,
        fromTemplate: true, wallPiece: true,
      };
      wallFillers.push(f);
    };

    // Corner towers at each vertex (door faces inward toward polygon centroid)
    for (let i = 0; i < wPts.length; i++) {
      const [vx, vz] = wPts[i];
      if (!inside(vx, vz, 0.012)) continue;
      const yaw = yawOf(polyCx - vx, polyCz - vz);
      pushWallPiece("castle-tower", towerRes, vx, vz, yaw, wallK, wallK, `wall-tower:${i}`);
    }

    // Wall runs & gates along each edge
    for (let i = 0; i < wPts.length; i++) {
      const [ax, az] = wPts[i], [bx, bz] = wPts[(i + 1) % wPts.length];
      const dx = bx - ax, dz = bz - az, edgeLen = Math.hypot(dx, dz);
      if (edgeLen < 0.03) continue;
      const tx = dx / edgeLen, tz = dz / edgeLen;
      // Outward normal pointing away from polygon centroid
      let ox = -tz, oz = tx;
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      if ((mx - polyCx) * ox + (mz - polyCz) * oz < 0) { ox = -ox; oz = -oz; }
      const outYaw = yawOf(ox, oz);

      // Find gate on this edge (if any)
      let gateOnEdge = null, gateS = -1;
      for (const [gx, gz] of wGates) {
        const proj = (gx - ax) * tx + (gz - az) * tz;
        const perp = Math.abs((gx - ax) * ox + (gz - az) * oz);
        if (proj > 0.02 && proj < edgeLen - 0.02 && perp < 0.045) {
          gateOnEdge = [ax + tx * proj, az + tz * proj];
          gateS = proj;
          break;
        }
      }

      const emitRun = (s0, s1, tag) => {
        const span = s1 - s0;
        if (span < 0.015) return;
        const n = Math.max(1, Math.round(span / wallLenU));
        const pieceSpan = span / n;
        const kXZ = clamp(pieceSpan / (WALL.len * 0.001), wallK * 0.35, wallK * 1.35);
        for (let j = 0; j < n; j++) {
          const s = s0 + (j + 0.5) * pieceSpan;
          const px = ax + tx * s, pz = az + tz * s;
          if (!inside(px, pz, wallThickU * 0.4)) continue;
          pushWallPiece("castle-wall", wallRes, px, pz, outYaw, wallK, kXZ, `wall:${i}:${tag}:${j}`);
        }
      };

      const towerClear = Math.max(towerWallR * 0.4, (towerRes ? Math.hypot(towerRes.w * 0.5, towerRes.d * 0.5) * 0.001 * wallK : 0.024) + 0.003);
      const gateClearW = Math.max(gateSideU * 0.92, (gateRes ? gateRes.w * 0.5 * 0.001 * wallK : 0.030) + 0.003);
      if (gateOnEdge) {
        const [gx, gz] = gateOnEdge;
        pushWallPiece("castle-gate", gateRes, gx, gz, outYaw, wallK, wallK, `wall-gate:${i}`);
        // Route nodes & keepout straight through the gate archway!
        const gateClear = Math.max(0.036, GATE.d * 0.001 * wallK * 0.85);
        gateNodes.push([gx, gz]);
        passageKeepouts.push([gx, gz, 0.026]);
        for (const s of [-1, 1]) {
          for (const f of [0.65, 1.05, 1.45]) {
            const ax = gx + ox * gateClear * f * s, az = gz + oz * gateClear * f * s;
            gateNodes.push([ax, az], [ax + tx * 0.015, az + tz * 0.015], [ax - tx * 0.015, az - tz * 0.015]);
          }
          passageKeepouts.push([gx + ox * gateClear * s, gz + oz * gateClear * s, 0.020]);
        }
        emitRun(towerClear, gateS - gateClearW, "L");
        emitRun(gateS + gateClearW, edgeLen - towerClear, "R");
      } else {
        emitRun(towerClear, edgeLen - towerClear, "M");
      }
    }
  }

  // ---- 5. Assign templates to skeleton slots (level-invariant!)
  const styleTemplates = TEMPLATES[spec.look] ?? [];
  const usedTplIds = new Set();
  const blockScale = clamp(shape.maxEdge / 0.56, 0.48, 1.0);
  const slotPlans = [];
  const allHomeSlots = [];
  const allModelItems = [];
  const allWorkSlots = [];
  const allStationSlots = [];
  const allLeisureSlots = [];
  const allInfraSlots = new Map();
  const allTreeItems = [];
  const allPropItems = [];

  const registerTemplateAt = (tpl, cx, cz, syaw, slotMinLevel, slotIdx, slotFlip = false, extraScale = 1, slotCell = null) => {
    let sc = blockScale * extraScale;
    if (Array.isArray(slotCell) && slotCell.length === 2) {
      // Bound block scale cleanly to its road-bounded cell dimensions so items land inside the parcel off every street!
      const cellW = slotCell[0] * R_sk;
      const cellD = slotCell[1] * R_sk;
      const fitCell = Math.min(cellW / (tpl.size[0] * 0.001), cellD / (tpl.size[1] * 0.001));
      sc = clamp(Math.min(sc, fitCell), 0.34, 1.0);
    }
    const bw = tpl.size[0] * 0.001 * sc;
    const bd = tpl.size[1] * 0.001 * sc;
    const toItemWorld = (lx, lz, lyaw = 0) => {
      const mx = slotFlip ? -lx : lx;
      const [dx, dz] = rotY(mx * 0.001 * sc, lz * 0.001 * sc, syaw);
      return {
        x: cx + dx,
        z: cz + dz,
        yaw: syaw + ((slotFlip ? -lyaw : lyaw) * DEG),
      };
    };

    // Level-scaled block ground pad: at lv1-2 only active slots get rustic pads; lv3+ gets full urban paving.
    if (level >= Math.max(slotMinLevel, level <= 2 ? 1 : slotMinLevel) && (level >= 3 || slotMinLevel <= level)) {
      let padSurf = rusticSurface(tpl.ground);
      // (a block paved like the streets, out on the grass: its yard is the town's earth instead, so the
      // town still covers more ground than the village did and its streets still show)
      if (level >= 3 && skeleton.innerGround && roadSurfs.has(padSurf) && baseAt(cx, cz) === "grass") padSurf = skeleton.innerGround;
      // (lv1-2: no block pads; each house gets its own trodden yard below. A whole block of dirt
      // round one or two houses was a big empty brown rectangle.)
      const plain = padSurf === baseAt(cx, cz) || roadSurfs.has(padSurf);
      if (level >= 3 && !plain) {
        surfacePatches.push({
          kind: "rect",
          x: cx,
          z: cz,
          w: bw * (level <= 1 ? 0.78 : level === 2 ? 0.88 : 1.0),
          d: bd * (level <= 1 ? 0.78 : level === 2 ? 0.88 : 1.0),
          yaw: syaw,
          surface: padSurf,
          layer: 2,
          slotIdx,
          templateId: tpl.id,
        });
      }
    }
    if (tpl.tags.includes("park") || tpl.tags.includes("plaza")) {
      designedSpaces.push({ kind: tpl.tags.includes("park") ? "park" : "plaza", x: cx, z: cz, r: Math.max(bw, bd) * 0.52 });
    }

    // Block internal paths (only emitted once the block activates; a village's houses get their own
    // spur to the street instead, a block's paths led to empty grass)
    if (level >= slotMinLevel && level >= 3) {
      for (const p of tpl.paths ?? []) {
        const pts = p.pts.map(([lx, lz]) => {
          const pt = toItemWorld(lx, lz, 0);
          return [pt.x, pt.z];
        });
        const hw = Math.max(0.006, p.w * 0.001 * sc * 0.5 * roadVisK);
        const pSurf = rusticSurface(p.surface);
        blockPaths.push({ pts, w: hw, surface: pSurf });
        surfacePatches.push({
          kind: "ribbon",
          pts,
          w: hw,
          surface: pSurf,
          layer: 3,
        });
      }
    }

    // Collect typed items
    for (let ii = 0; ii < (tpl.items ?? []).length; ii++) {
      const it = tpl.items[ii];
      const pos = toItemWorld(it.x, it.z, it.yaw ?? 0);
      const itemMinLv = Math.max(slotMinLevel, it.minLevel ?? 1);
      const itemMaxLv = it.maxLevel ?? 6;
      const key = `tpl:${slotIdx}:${tpl.id}:${ii}`;
      if (it.home === true) {
        allHomeSlots.push({
          x: pos.x, z: pos.z, yaw: pos.yaw,
          fx: Math.sin(pos.yaw), fz: Math.cos(pos.yaw),
          houseKind: it.houseKind ?? null,
          slotIdx, itemIdx: ii, lotKey: key,
          slotCx: cx, slotCz: cz, slotYaw: syaw, slotW: bw, slotD: bd,
          zone: tpl.tags.includes("rural") ? "waterfront" : "residential",
        });
      } else if (it.model != null) {
        allModelItems.push({
          modelId: it.model,
          x: pos.x, z: pos.z, yaw: pos.yaw,
          k: (it.k ?? 1) * sc,
          minLevel: itemMinLv, maxLevel: itemMaxLv,
          slotIdx, itemIdx: ii, lotKey: key,
          templateId: tpl.id,
          slotCx: cx, slotCz: cz, slotYaw: syaw, slotW: bw, slotD: bd,
          zone: tpl.tags.includes("civic") || tpl.tags.includes("landmark") ? "core" : "commercial",
        });
      } else if (it.slot === "works") {
        allWorkSlots.push({ x: pos.x, z: pos.z, yaw: pos.yaw, minLevel: itemMinLv, slotIdx, lotKey: key });
      } else if (it.slot === "station") {
        allStationSlots.push({ x: pos.x, z: pos.z, yaw: pos.yaw, minLevel: itemMinLv, slotIdx, lotKey: key });
      } else if (it.slot === "leisure") {
        allLeisureSlots.push({ x: pos.x, z: pos.z, yaw: pos.yaw, minLevel: itemMinLv, slotIdx, lotKey: key });
      } else if (typeof it.slot === "string" && it.slot.startsWith("infra:")) {
        const ik = it.slot.slice(6);
        if (!allInfraSlots.has(ik)) allInfraSlots.set(ik, []);
        allInfraSlots.get(ik).push({ x: pos.x, z: pos.z, yaw: pos.yaw, minLevel: itemMinLv, slotIdx, lotKey: key });
      } else if (it.tree != null) {
        allTreeItems.push({ kind: it.tree, x: pos.x, z: pos.z, minLevel: itemMinLv, slotIdx });
      } else if (it.prop != null) {
        allPropItems.push({ kind: it.prop, x: pos.x, z: pos.z, yaw: pos.yaw, minLevel: itemMinLv, slotIdx });
      }
    }

    slotPlans.push({
      index: slotIdx,
      templateId: tpl.id,
      templateName: tpl.name,
      ground: tpl.ground,
      x: cx, z: cz, yaw: syaw, w: bw, d: bd,
      scale: sc,
      minLevel: slotMinLevel,
      flipped: slotFlip,
    });
  };

  const zoneGroundPatches = [];
  const customNonHomeSlotBoxes = [];
  if (customTpl) {
    for (let si = 0; si < skeleton.slots.length; si++) {
      const slot = skeleton.slots[si];
      if (!slot || typeof slot.template !== "string") continue;
      const blk = customTpl.blocks?.[slot.template];
      if (!blk || typeof blk !== "object") continue;
      const su = Array.isArray(slot.at) ? slot.at[0] : (Number.isFinite(slot.x) ? slot.x : 0);
      const sv = Array.isArray(slot.at) ? slot.at[1] : (Number.isFinite(slot.z) ? slot.z : 0);
      const [cx, cz] = toWorld(su, sv, 0.024);
      const syaw = skYaw + (Number.isFinite(slot.yaw) ? slot.yaw : 0);
      const bw = Number.isFinite(slot.w) && slot.w > 0
        ? (slot.w > 1 ? slot.w * 0.001 : slot.w * R_sk)
        : ((Number.isFinite(blk.w) ? blk.w : Array.isArray(blk.size) ? blk.size[0] : 100) * 0.001);
      const bd = Number.isFinite(slot.d) && slot.d > 0
        ? (slot.d > 1 ? slot.d * 0.001 : slot.d * R_sk)
        : ((Number.isFinite(blk.d) ? blk.d : Array.isArray(blk.size) ? blk.size[1] : 100) * 0.001);
      const slotMinLevel = Number.isFinite(slot.minLevel) ? clamp(Math.round(slot.minLevel), 1, 6) : 1;
      const zone = typeof slot.zone === "string" ? slot.zone : "commercial";
      if (typeof blk.ground === "string" && blk.ground !== "auto" && level >= slotMinLevel) {
        const patch = { kind: "rect", x: cx, z: cz, w: bw, d: bd, yaw: syaw, surface: blk.ground, layer: 2, slotIdx: si, templateId: slot.template, zone };
        surfacePatches.push(patch);
        zoneGroundPatches.push(patch);
      }
      if (slot.role === "park" || slot.role === "plaza") {
        designedSpaces.push({ kind: slot.role, x: cx, z: cz, r: Math.max(bw, bd) * 0.52 });
      }
      let slotHasHome = false;
      let slotHasModel = false;
      for (let ii = 0; ii < (blk.items ?? []).length; ii++) {
        const it = blk.items[ii];
        if (!it || typeof it !== "object") continue;
        const rawX = Number.isFinite(it.dx) ? it.dx : (Number.isFinite(it.x) ? it.x : 0);
        const rawZ = Number.isFinite(it.dz) ? it.dz : (Number.isFinite(it.z) ? it.z : 0);
        const lx = clamp(rawX, -500, 500) * 0.001;
        const lz = clamp(rawZ, -500, 500) * 0.001;
        const [dx, dz] = rotY(lx, lz, syaw);
        const ix = cx + dx, iz = cz + dz;
        const iyaw = syaw + (Number.isFinite(it.yaw) ? it.yaw : 0);
        const itemMinLv = Math.max(slotMinLevel, Number.isFinite(it.minLevel) ? clamp(Math.round(it.minLevel), 1, 6) : 1);
        const itemMaxLv = Number.isFinite(it.maxLevel) ? clamp(Math.round(it.maxLevel), 1, 6) : 6;
        const key = `${slot.id ?? `tpl:${si}`}:${slot.template}:${ii}`;
        const kind = it.kind ?? (it.home ? "home" : (it.model || it.resolvedModel) ? "model" : it.tree ? "tree" : it.prop ? "prop" : null);
        if (kind === "home") {
          slotHasHome = true;
          allHomeSlots.push({
            x: ix, z: iz, yaw: iyaw, fx: Math.sin(iyaw), fz: Math.cos(iyaw),
            houseKind: it.houseKind ?? null, slotIdx: si, itemIdx: ii, lotKey: key,
            slotCx: cx, slotCz: cz, slotYaw: syaw, slotW: bw, slotD: bd, zone,
          });
        } else if (kind === "model") {
          slotHasModel = true;
          const mid = typeof it.model === "string" ? it.model : it.resolvedModel?.id ?? `custom:${ii}`;
          const itemW = Number.isFinite(it.w) && it.w > 0 ? (it.w > 1 ? it.w * 0.001 : it.w) : null;
          const itemD = Number.isFinite(it.d) && it.d > 0 ? (it.d > 1 ? it.d * 0.001 : it.d) : null;
          allModelItems.push({
            modelId: mid,
            resolvedCustomModel: it.resolvedModel ?? null,
            x: ix, z: iz, yaw: iyaw,
            k: Number.isFinite(it.scale) && it.scale > 0 ? clamp(it.scale, 0.2, 4) : (Number.isFinite(it.k) && it.k > 0 ? it.k : 1),
            itemW, itemD,
            minLevel: itemMinLv, maxLevel: itemMaxLv,
            slotIdx: si, slotId: slot.id ?? `slot:${si}`, itemIdx: ii, lotKey: key,
            templateId: slot.template,
            reason: `模板:${slot.template}`,
            slotCx: cx, slotCz: cz, slotYaw: syaw, slotW: bw, slotD: bd,
            zone,
            isCustomItem: true,
          });
        } else if (kind === "tree") {
          allTreeItems.push({ kind: it.tree ?? it.treeKind ?? "round", x: ix, z: iz, minLevel: itemMinLv, slotIdx: si, slotId: slot.id ?? `slot:${si}`, templateId: slot.template, isCustomItem: true });
        } else if (kind === "prop") {
          const pKind = it.prop ?? it.model;
          if (typeof pKind === "string") allPropItems.push({ kind: pKind, x: ix, z: iz, yaw: iyaw, minLevel: itemMinLv, slotIdx: si, slotId: slot.id ?? `slot:${si}`, templateId: slot.template, isCustomItem: true });
        }
      }
      if (!slotHasHome || slotHasModel) {
        customNonHomeSlotBoxes.push(lotBox({ x: cx, z: cz, fx: Math.sin(syaw), fz: Math.cos(syaw), w: bw, d: bd }));
      }
      slotPlans.push({
        index: si, id: slot.id ?? `slot:${si}`, templateId: slot.template, templateName: slot.template,
        ground: blk.ground ?? effectiveGround, zone,
        x: cx, z: cz, yaw: syaw, w: bw, d: bd, scale: 1, minLevel: slotMinLevel, flipped: false,
      });
    }
  } else {
    for (let si = 0; si < skeleton.slots.length; si++) {
      const slot = skeleton.slots[si];
      const matching = styleTemplates.filter((t) =>
        slot.accepts.some((a) => t.id === a || t.tags.includes(a)));
      if (!matching.length) continue;
      const unused = matching.filter((t) => !usedTplIds.has(t.id));
      const pool = unused.length ? unused : matching;
      const pickIdx = hashString(`${spec.seed}:tpl:slot:${si}:${skeleton.id}`) % pool.length;
      const tpl = pool[pickIdx];
      usedTplIds.add(tpl.id);

      const slotFlip = tpl.tags.includes("homes") && ((hashString(`${spec.seed}:tpl:flip:${si}`) & 1) === 1);
      const [cx, cz] = toWorld(slot.at[0], slot.at[1], 0.044);
      const syaw = yawToWorld(slot.yaw);
      registerTemplateAt(tpl, cx, cz, syaw, slot.minLevel ?? 1, si, slotFlip, 1, slot.cell ?? null);
    }
  }

  yield "t-slots";

  // ---- 6. Primary template homes FIRST, then hero landmarks, then overflow homes, then secondary models!
  // Canonical level- & floor-invariant home footprint (depends only on look & size, never on level or floors)
  // so upgrading an island from lv1 -> lv3 -> lv6 NEVER shifts any home or template model!
  const tentRef = homeSize(S, "tent", 1, spec.look);
  const canonFloors = spec.size <= 1.25 ? 1 : 2;
  const canonOwn = homeSize(S, spec.look, canonFloors, spec.look);
  const canonHome = { w: Math.max(canonOwn.w, tentRef.w), d: Math.max(canonOwn.d, tentRef.d) };
  const maxHomeSize = canonHome;
  const homeSizeFor = () => canonHome;

  const homeBoxes = [];
  const acceptedDoors = [];
  const validHomeSlots = [];
  const reservedModelBoxes = [];
  const tryAcceptHomeSlot = (cand, strict = true, tight = false, ultra = false, shrink = 1) => {
    const baseSz = homeSizeFor(validHomeSlots.length);
    const sz = shrink < 1 ? { w: baseSz.w * shrink, d: baseSz.d * shrink } : baseSz;
    const halfDiag = Math.hypot(sz.w, sz.d) / 2;
    const pad = strict ? 0.006 : ultra ? 0.001 : tight ? 0.002 : 0.004;
    const margin = strict ? 0.005 : 0.003;
    // Exact 4-corner land check: tighter near coast while guaranteeing no house corner is ever in the sea!
    if (!inside(cand.x, cand.z, margin)) return false;
    const hw = sz.w * 0.5, hd = sz.d * 0.5;
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) {
      const [ox, oz] = rotY(sx * hw, sz2 * hd, cand.yaw);
      if (!inside(cand.x + ox, cand.z + oz, margin)) return false;
    }
    if (!pondClear(cand.x, cand.z, halfDiag + 0.005)) return false;
    if (castleBaileyPoly && pointInPoly(cand.x, cand.z, castleBaileyPoly)) return false;
    if (Math.hypot(cand.x, cand.z) < planLoopR + sz.d / 2 + BODY_R + (strict ? 0.008 : 0.004)) return false;
    if (dockOff(cand.x, cand.z) < S.dock.wBig / 2 + halfDiag + (strict ? 0.008 : 0.004)) return false;
    const doorX = cand.x + cand.fx * (sz.d / 2 + S.step);
    const doorZ = cand.z + cand.fz * (sz.d / 2 + S.step);
    const stepX = cand.x + cand.fx * (sz.d / 2 + S.step + 0.012);
    const stepZ = cand.z + cand.fz * (sz.d / 2 + S.step + 0.012);
    if (!inside(doorX, doorZ, 0.005) || !pondClear(doorX, doorZ, BODY_R + 0.004)) return false;
    if (canalWorld && (
      polyDist(cand.x, cand.z, canalWorld.pts) < canalWorld.w * 0.52 + halfDiag * 0.78
      || polyDist(doorX, doorZ, canalWorld.pts) < canalWorld.w * 0.50 + BODY_R + 0.004
    )) return false;
    const rawBox = lotBox({ x: cand.x, z: cand.z, fx: cand.fx, fz: cand.fz, w: sz.w, d: sz.d });
    // Strict zero road overlap for EVERY home (primary and overflow alike!)
    if (!boxClearOfStreets(rawBox, strict ? 0.002 : ultra ? 0.0006 : 0.0012)) return false;
    const hBox = lotBox({ x: cand.x, z: cand.z, fx: cand.fx, fz: cand.fz, w: sz.w, d: sz.d }, strict ? YARD * 0.35 : ultra ? 0.001 : tight ? 0.002 : 0.004);
    // Keep doors & front approach steps well clear of neighboring house/building corners so segClear never clips a corner
    const doorClear = BODY_R + (ultra ? 0.008 : 0.012);
    const stepClear = BODY_R + (ultra ? 0.004 : 0.007);
    if (passageKeepouts.some(([px, pz, pr]) => boxPointDist(hBox, px, pz) < pr * 0.65)) return false;
    if ((cand.slotIdx < 0 || (customTpl && cand.slotIdx >= skeleton.slots.length))
      && customNonHomeSlotBoxes.some((sb) => boxesOverlap(hBox, sb, 0.002))) return false;
    if (!ultra && allWorkSlots.length && boxPointDist(hBox, allWorkSlots[0].x, allWorkSlots[0].z) < 0.056) return false;
    if (homeBoxes.some((B0) => boxesOverlap(hBox, B0, pad))) return false;
    if (homeBoxes.some((B0) => boxPointDist(B0, doorX, doorZ) < doorClear || boxPointDist(B0, stepX, stepZ) < stepClear)) return false;
    if (acceptedDoors.some(([dx, dz]) => boxPointDist(hBox, dx, dz) < doorClear)) return false;
    if (reservedModelBoxes.some((rb) => boxesOverlap(hBox, rb.box, ultra ? 0.002 : tight ? 0.003 : 0.005)
      || boxPointDist(rb.box, doorX, doorZ) < doorClear
      || boxPointDist(rb.box, stepX, stepZ) < stepClear)) return false;
    if (wallReservedBoxes.some((W0) => boxesOverlap(hBox, W0, strict ? 0.003 : ultra ? 0.001 : 0.002)
      || boxPointDist(W0, doorX, doorZ) < doorClear
      || boxPointDist(W0, stepX, stepZ) < stepClear)) return false;
    homeBoxes.push(hBox);
    acceptedDoors.push([doorX, doorZ], [stepX, stepZ]);
    validHomeSlots.push({ ...cand, maxW: sz.w, maxD: sz.d });
    return true;
  };

  // 6a. Primary template homes from the skeleton's designed slots (with gentle within-cell nudge if close to a street/edge)
  for (const hs0 of allHomeSlots) {
    let ok = tryAcceptHomeSlot(hs0, true);
    if (!ok) {
      const nudges = [[0.014, 0], [-0.014, 0], [0, 0.014], [0, -0.014], [0.024, 0.014], [-0.024, 0.014], [0.024, -0.014], [-0.024, -0.014]];
      for (const [nx, nz] of nudges) {
        const [ox, oz] = rotY(nx, nz, hs0.slotYaw ?? hs0.yaw);
        if (tryAcceptHomeSlot({ ...hs0, x: hs0.x + ox, z: hs0.z + oz }, true)) { ok = true; break; }
      }
    }
    if (!ok) {
      const r = Math.hypot(hs0.x, hs0.z);
      if (r > 0.05) {
        for (const f of [0.90, 0.80, 0.70]) {
          if (tryAcceptHomeSlot({ ...hs0, x: hs0.x * f, z: hs0.z * f }, true)) break;
        }
      }
    }
  }

  const primaryHomeDoorWays = validHomeSlots.flatMap((hm) =>
    [S.step, S.step + 0.014, S.step + 0.028].map((dist) => [
      hm.x + hm.fx * (hm.maxD / 2 + dist),
      hm.z + hm.fz * (hm.maxD / 2 + dist),
    ]));

  // ---- 7. Template models (level-invariant reservation -> level-filtered reveal!)
  const fillers = [];
  const cap = B?.fillerMax ?? Infinity;
  const densityK = Number.isFinite(B?.density) ? clamp(B.density, 0, 1) : 1;
  let fillerCount = 0;

  /** Apply blueprint replace.fillers swap uniformly to any placed filler. */
  const applyFillerSwap = (f) => {
    const swap = f.model ? B?.fillerSwap?.get(f.id) : null;
    if (!swap) return f;
    const outK = fitK(swap, f.w, f.d);
    f.k = outK;
    delete f.kXZ;
    f.w = (swap.w / 1000) * outK;
    f.d = (swap.d / 1000) * outK;
    f.h = (swap.h / 1000) * outK;
    f.build = swap.build;
    f.isAi = !!swap.isAi;
    f.triangles = Number.isFinite(swap.triangles) ? swap.triangles : 0;
    return f;
  };

  // Add walls & canal bridges first
  const wallLimit = Number.isFinite(B?.density) ? Math.round(wallFillers.length * densityK) : wallFillers.length;
  for (let wi = 0; wi < wallFillers.length && wi < wallLimit; wi++) {
    const wf = wallFillers[wi];
    if (fillerCount >= cap) break;
    const wBox = lotBox({ x: wf.x, z: wf.z, fx: Math.sin(wf.yaw), fz: Math.cos(wf.yaw), w: wf.w, d: wf.d });
    if (homeBoxes.some((hb) => boxesOverlap(wBox, hb, 0.002))) continue;
    wf.lot = 1000 + wi;
    applyFillerSwap(wf);
    fillers.push(wf);
    fillerCount++;
    for (const o of fillerObstacles(wf)) obstacles.push(o);
  }
  for (let bi = 0; bi < canalBridgeFillers.length; bi++) {
    const bf = canalBridgeFillers[bi];
    if (fillerCount >= cap) break;
    bf.lot = 2000 + bi;
    applyFillerSwap(bf);
    fillers.push(bf);
    fillerCount++;
    for (const o of fillerObstacles(bf)) obstacles.push(o);
  }

  const revealedCandidates = [];
  const templateReport = { expected: 0, placed: 0, skipped: [] };
  const droppedCustomItems = [];
  const DROP_REASON_ZH = {
    home: "与住宅重叠",
    model: "与其他建筑重叠",
    street: "压在道路上",
    canal: "压在水系/河道上",
    coast: "超出海岸线",
    plaza: "压在中心广场上",
    dock: "挡住码头通道",
    door: "挡住住宅门口",
    passage: "挡住桥头/通道",
    pond: "压在池塘上",
    wall: "与围墙重叠",
    work: "与专长工位冲突",
    fit: "局部空间不足",
  };
  const crossesCanal = (x0, z0, x1, z1) => {
    if (!canalWorld?.pts || canalWorld.pts.length < 2) return false;
    const lim = canalWorld.w * 0.42;
    for (const f of [0.25, 0.5, 0.75, 1.0]) {
      const px = x0 + (x1 - x0) * f;
      const pz = z0 + (z1 - z0) * f;
      if (polyDist(px, pz, canalWorld.pts) < lim) return true;
    }
    return false;
  };
  const HERO_IDS = new Set([
    "cathedral", "castle-keep",
    "factory-hall", "cooling-tower", "gantry-crane", "container-stack",
    "brick-factory", "foundry", "gasometer", "airship-mast",
  ]);
  const workKeepouts = allWorkSlots.slice(0, 2);

  const placeModelBatch = (predicate, doorWaysRef, avoidWorkSlots = false) => {
    for (let mi = 0; mi < allModelItems.length; mi++) {
      const it = allModelItems[mi];
      if (!predicate(it)) continue;
      let resolved;
      if (it.resolvedCustomModel) {
        const cm = it.resolvedCustomModel;
        resolved = {
          kind: "custom",
          w: cm.w, d: cm.d, h: cm.h,
          build: cm.build ?? null,
          model: cm.model ?? null,
          isAi: !!cm.isAi,
          triangles: Number.isFinite(cm.triangles) ? cm.triangles : 0,
          name: cm.name ?? it.modelId,
          minLevel: cm.minLevel ?? 1,
        };
      } else {
        resolved = resolveTemplateModel(spec.look, it.modelId);
      }
      if (!resolved) continue;
      if (resolved.kind === "planned" && !opts.allowPlaceholders) continue;
      if (B?.fillerExclude?.has(it.modelId)) continue;

      const effMinLv = Math.max(it.minLevel, resolved.minLevel ?? 1);
      const isActiveAtLevel = level >= effMinLv && level <= it.maxLevel;
      if (isActiveAtLevel) templateReport.expected++;

      const isCustomItem = Boolean(it.isCustomItem);
      const isHero = HERO_IDS.has(it.modelId);
      const isSpanning = it.modelId === "canal-bridge";
      const isSmallProp = isCustomItem && Math.max(resolved.w, resolved.d) <= 45;
      const yaw = it.yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);

      // For custom template items: omitted w/d defaults to the model's own intrinsic size (scale = it.k, i.e. 1.0x).
      // Explicit w/d fits down via Math.min(1, fitK(...)) without upscaling.
      let baseK = it.k;
      if (isCustomItem && (it.itemW != null || it.itemD != null)) {
        const targetW = it.itemW ?? (resolved.w / 1000);
        const targetD = it.itemD ?? (resolved.d / 1000);
        baseK = it.k * Math.min(1, fitK(resolved, targetW, targetD));
      }

      const diagnoseSpot = (cx, cz, cw, cd, yw = yaw, relaxed = false) => {
        const fxx = Math.sin(yw), fzz = Math.cos(yw);
        for (const sx of [-0.47, 0.47]) for (const sz of [-0.47, 0.47]) {
          const [ox, oz] = rotY(sx * cw, sz * cd, yw);
          if (!inside(cx + ox, cz + oz, relaxed ? 0.003 : 0.005)) return { ok: false, reason: "coast" };
        }
        if (!pondClear(cx, cz, Math.min(cw, cd) * 0.42 + 0.004)) return { ok: false, reason: "pond" };
        const box = lotBox({ x: cx, z: cz, fx: fxx, fz: fzz, w: cw, d: cd });
        if (!isSpanning && !boxClearOfStreets(box, relaxed ? 0.0008 : 0.0015)) return { ok: false, reason: "street" };
        if (boxPointDist(box, 0, 0) < planLoopR + 0.003) return { ok: false, reason: "plaza" };
        if (dockOff(cx, cz) < S.dock.wBig / 2 + Math.min(cw, cd) * 0.40 + 0.003) return { ok: false, reason: "dock" };
        if (passageKeepouts.some(([px, pz, pr]) => boxPointDist(box, px, pz) < pr)) return { ok: false, reason: "passage" };
        if (canalWorld && polyDist(cx, cz, canalWorld.pts) < canalWorld.w * 0.48 + Math.min(cw, cd) * 0.36) return { ok: false, reason: "canal" };
        const homePad = relaxed ? (isSmallProp ? 0.001 : 0.002) : (isHero ? 0.006 : 0.004);
        if (homeBoxes.some((hb) => boxesOverlap(box, hb, homePad))) return { ok: false, reason: "home" };
        const doorPad = BODY_R + (relaxed ? (isSmallProp ? 0.001 : 0.002) : 0.004);
        if (doorWaysRef.some(([dx, dz]) => boxPointDist(box, dx, dz) < doorPad)) return { ok: false, reason: "door" };
        if (!relaxed && avoidWorkSlots && workKeepouts.some((wk) => boxPointDist(box, wk.x, wk.z) < 0.048)) return { ok: false, reason: "work" };
        if (wallReservedBoxes.some((wb) => boxesOverlap(box, wb, relaxed ? 0.002 : isHero ? 0.006 : 0.003))) return { ok: false, reason: "wall" };
        const modelPad = relaxed ? (isSmallProp ? 0.0005 : 0.001) : 0.002;
        if (reservedModelBoxes.some((rb) => boxesOverlap(box, rb.box, modelPad))) return { ok: false, reason: "model" };
        return { ok: true, box };
      };

      // Try ideal spot first, then gentle within-cell nudges.
      let placedBox = null, kEff = baseK, x = it.x, z = it.z, yEff = yaw, w = 0, d = 0, h = 0;
      let lastReason = "fit";

      if (isCustomItem) {
        // Custom template items: try full 1.0x scale (strict + relaxed) locally within <= 26mm FIRST,
        // NEVER shrink small props (<= 45mm), NEVER cross a canal, and NEVER teleport across the island!
        const customScales = isSmallProp ? [1.0] : [1.0, 0.92, 0.84, 0.75];
        const localNudges = [
          [0, 0],
          [0.010, 0], [-0.010, 0], [0, 0.010], [0, -0.010],
          [0.018, 0], [-0.018, 0], [0, 0.018], [0, -0.018],
          [0.014, 0.014], [-0.014, 0.014], [0.014, -0.014], [-0.014, -0.014],
          [0.026, 0], [-0.026, 0], [0, 0.026], [0, -0.026],
        ];
        customFitLoop: for (const s of customScales) {
          const ck = baseK * s;
          const cw = (resolved.w / 1000) * ck, cd = (resolved.d / 1000) * ck, ch = (resolved.h / 1000) * ck;
          for (const relaxed of [false, true]) {
            for (const [nx, nz] of localNudges) {
              const [ox, oz] = rotY(nx, nz, it.slotYaw ?? yaw);
              const cx = it.x + ox, cz = it.z + oz;
              if ((nx !== 0 || nz !== 0) && crossesCanal(it.x, it.z, cx, cz)) continue;
              const res = diagnoseSpot(cx, cz, cw, cd, yaw, relaxed);
              if (res.ok) { placedBox = res.box; kEff = ck; x = cx; z = cz; yEff = yaw; w = cw; d = cd; h = ch; break customFitLoop; }
              if (nx === 0 && nz === 0 && !relaxed) lastReason = res.reason;
              else if (lastReason === "fit") lastReason = res.reason;
            }
          }
        }
      } else {
        const scales = isHero ? [1.0, 0.88, 0.76, 0.64, 0.52, 0.42] : [1.0, 0.86, 0.72, 0.58, 0.46];
        const nudges = [
          [0, 0],
          [0.014, 0], [-0.014, 0], [0, 0.014], [0, -0.014],
          [0.026, 0], [-0.026, 0], [0, 0.026], [0, -0.026],
          [0.018, 0.018], [-0.018, 0.018], [0.018, -0.018], [-0.018, -0.018],
        ];
        fitLoop: for (const relaxed of [false, true]) {
          for (const s of scales) {
            const ck = baseK * s;
            const cw = (resolved.w / 1000) * ck, cd = (resolved.d / 1000) * ck, ch = (resolved.h / 1000) * ck;
            for (const [nx, nz] of nudges) {
              const [ox, oz] = rotY(nx, nz, it.slotYaw ?? yaw);
              const cx = it.x + ox, cz = it.z + oz;
              const res = diagnoseSpot(cx, cz, cw, cd, yaw, relaxed);
              if (res.ok) { placedBox = res.box; kEff = ck; x = cx; z = cz; yEff = yaw; w = cw; d = cd; h = ch; break fitLoop; }
              lastReason = res.reason;
            }
            // Try pulling toward slot center or inward on tight silhouettes
            if (it.slotCx != null) {
              for (const f of [0.5, 0.0]) {
                const cx = it.slotCx + (it.x - it.slotCx) * f, cz = it.slotCz + (it.z - it.slotCz) * f;
                const res = diagnoseSpot(cx, cz, cw, cd, yaw, relaxed);
                if (res.ok) { placedBox = res.box; kEff = ck; x = cx; z = cz; yEff = yaw; w = cw; d = cd; h = ch; break fitLoop; }
              }
            }
          }
        }
        // Whole-island clean-cell fallback ONLY for built-in presets (never relocate custom template items across districts!)
        if (!placedBox) {
          const fbScales = [0.78, 0.62, 0.48, 0.38];
          fbLoop: for (const s of fbScales) {
            const ck = baseK * s;
            const cw = (resolved.w / 1000) * ck, cd = (resolved.d / 1000) * ck, ch = (resolved.h / 1000) * ck;
            for (let k = 0; k < 120; k++) {
              const a = skYaw + (mi * 1.37 + k * 2.399963);
              const rr = clamp(edge(a) * (0.30 + 0.56 * ((k * 0.618034) % 1)), planLoopR + Math.max(cw, cd) * 0.6, edge(a) - Math.max(cw, cd) * 0.55);
              const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
              const cy = yawOf(-cx, -cz);
              const res = diagnoseSpot(cx, cz, cw, cd, cy, true);
              if (res.ok) { placedBox = res.box; kEff = ck; x = cx; z = cz; yEff = cy; w = cw; d = cd; h = ch; break fbLoop; }
              lastReason = res.reason;
            }
          }
        }
      }
      if (!placedBox) {
        if (isActiveAtLevel) {
          const reasonZh = DROP_REASON_ZH[lastReason] ?? lastReason;
          templateReport.skipped.push({
            modelId: it.modelId, templateId: it.templateId, slotIdx: it.slotIdx,
            ...(it.slotId ? { slotId: it.slotId } : {}),
            reason: lastReason,
          });
          if (isCustomItem) {
            const label = resolved.name && resolved.name !== it.modelId ? `「${resolved.name}」(${it.modelId})` : it.modelId;
            const reqMm = `(${Math.round(it.x * 1000)}, ${Math.round(it.z * 1000)})`;
            droppedCustomItems.push({
              slotId: it.slotId ?? `slot:${it.slotIdx}`,
              templateId: it.templateId,
              modelId: it.modelId,
              name: resolved.name ?? it.modelId,
              lotKey: it.lotKey,
              x: it.x, z: it.z,
              reason: lastReason,
              reasonZh,
              warning: `街区 [${it.slotId ?? it.templateId}] 中 ${label} 在 ${reqMm} 放不下（${reasonZh}），已原地跳过，未跨区挪动`,
            });
          }
        }
        continue;
      }

      reservedModelBoxes.push({ box: placedBox, slotIdx: it.slotIdx, id: it.modelId });

      if (!isActiveAtLevel) continue;

      const pk = plotKey("filler", spec.look, it.modelId, x, z, spec.seed);
      if (B?.remove?.has(pk)) continue;

      templateReport.placed++;
      revealedCandidates.push({
        x, z, yaw: yEff, w, d, h,
        k: kEff,
        lot: mi,
        lotKey: it.lotKey,
        zone: it.zone,
        radialU: clamp(Math.hypot(x, z) / Math.max(0.1, shape.maxEdge), 0, 1),
        plotKey: pk,
        model: (resolved.kind === "real" || resolved.kind === "custom") ? (resolved.model ?? null) : null,
        ...(resolved.build ? { build: resolved.build } : {}),
        ...(resolved.kind === "custom" ? { rawW: resolved.w, rawD: resolved.d, rawH: resolved.h, name: resolved.name } : {}),
        placeholder: resolved.kind === "planned",
        placeholderMeta: resolved.kind === "planned" ? resolved.meta : null,
        id: it.modelId,
        central: it.zone === "core" ? 1 : 0.6,
        landmark: it.modelId === "cathedral" || it.modelId === "castle-keep" || it.modelId === "cooling-tower" || it.modelId === "airship-mast",
        isAi: !!resolved.isAi, triangles: resolved.triangles ?? 0,
        variant: hashString(`${spec.seed}:${it.lotKey}`) & 0xffff,
        fromTemplate: true,
        templateId: it.templateId,
        reason: it.reason ?? `模板:${it.templateId}`,
      });
    }
  };

  // Tier 2: Hero landmarks (and ALL explicit customTpl models!) FIRST so overflow homes never steal/shrink them!
  placeModelBatch((it) => Boolean(customTpl) || HERO_IDS.has(it.modelId), primaryHomeDoorWays, false);

  // Tier 3: Overflow homes (placed in clean open space clear of Tier 1 homes, Tier 2 heroes, and walls)
  if (validHomeSlots.length < spec.houses) {
    const homesTpl = styleTemplates.find((t) => t.tags.includes("homes")) ?? null;
    if (homesTpl) {
      for (let k = 0; k < 16 && validHomeSlots.length < spec.houses; k++) {
        const a = dockA + Math.PI * 0.35 + (k / 16) * Math.PI * 2;
        if (Math.abs(angleDiff(a, dockA)) < 0.36) continue;
        const rr = Math.max(planLoopR + 0.08, edge(a) * 0.74);
        const cx = Math.cos(a) * rr, cz = Math.sin(a) * rr;
        const syaw = yawOf(-Math.cos(a), -Math.sin(a));
        const before = allHomeSlots.length;
        const exSlotIdx = skeleton.slots.length + k;
        if (!inside(cx, cz, 0.04)) continue;
        if (canalWorld && polyDist(cx, cz, canalWorld.pts) < canalWorld.w * 0.6 + 0.04) continue;
        if (slotPlans.some((sp) => Math.hypot(sp.x - cx, sp.z - cz) < 0.09)) continue;
        registerTemplateAt(homesTpl, cx, cz, syaw, 1, exSlotIdx, k % 2 === 1, 0.85);
        for (let i = before; i < allHomeSlots.length; i++) tryAcceptHomeSlot(allHomeSlots[i], true);
      }
    }
  }

  // Final safety net for very crowded / tiny islands: guaranteed exact spec.houses count (strictly off streets!)
  for (let pass = 0; pass < 7 && validHomeSlots.length < spec.houses; pass++) {
    const step = pass === 0 ? 0.055 : pass === 1 ? 0.030 : pass === 2 ? 0.020 : pass === 3 ? 0.015 : 0.012;
    const shrink = pass <= 4 ? 1 : pass === 5 ? 0.86 : 0.76;
    const yaws = pass < 2 ? [0] : [0, Math.PI * 0.5, -Math.PI * 0.5, Math.PI];
    for (let gx = -0.95; validHomeSlots.length < spec.houses && gx <= 0.95; gx += step) {
      for (let gz = -0.95; validHomeSlots.length < spec.houses && gz <= 0.95; gz += step) {
        const x = gx * shape.maxEdge, z = gz * shape.maxEdge;
        const baseA = Math.atan2(-z, -x);
        for (const da of yaws) {
          const a = baseA + da;
          const fx = Math.cos(a), fz = Math.sin(a);
          if (tryAcceptHomeSlot({
            x, z, yaw: yawOf(fx, fz), fx, fz,
            houseKind: null, slotIdx: -1, itemIdx: validHomeSlots.length,
            lotKey: `tpl:extra-home:${validHomeSlots.length}`, zone: "residential",
          }, pass === 0, pass >= 3, pass >= 4, shrink)) break;
        }
      }
    }
  }

  const allHomeDoorWays = validHomeSlots.slice(0, spec.houses).flatMap((hm) =>
    [S.step, S.step + 0.014, S.step + 0.028].map((dist) => [
      hm.x + hm.fx * (hm.maxD / 2 + dist),
      hm.z + hm.fz * (hm.maxD / 2 + dist),
    ]));

  // Tier 4: Secondary supporting template models (clear of all homes + specialty work slots; customTpl already ran in Tier 2)
  if (!customTpl) placeModelBatch((it) => !HERO_IDS.has(it.modelId), allHomeDoorWays, true);

  const maxModelTake = Number.isFinite(B?.density)
    ? Math.round(revealedCandidates.length * densityK)
    : revealedCandidates.length;
  for (let i = 0; i < revealedCandidates.length && i < maxModelTake; i++) {
    if (fillerCount >= cap) break;
    const f = applyFillerSwap(revealedCandidates[i]);
    fillers.push(f);
    fillerCount++;
    for (const o of fillerObstacles(f)) obstacles.push(o);
  }

  // Guarantee at least 1 level-1 style model on a camp (e.g. town-well / container-stack / brick-warehouse)
  if (!customTpl && fillers.length === 0 && cap > 0 && densityK > 0) {
    const lv1Id = spec.look === "medieval" ? "town-well" : spec.look === "outpost" ? "container-stack" : "brick-warehouse";
    if (!B?.fillerExclude?.has(lv1Id)) {
      const res = resolveTemplateModel(spec.look, lv1Id);
      if (res?.kind === "real") {
        const k = clamp(blockScale * 0.85, 0.45, 0.85);
        const w = (res.w / 1000) * k, d = (res.d / 1000) * k, h = (res.h / 1000) * k;
        for (let t = 0; t < 36; t++) {
          const a = dockA + 0.5 + (t / 36) * Math.PI * 2;
          const r = clamp(planLoopR + Math.max(w, d) * 0.75 + 0.02, planLoopR + 0.04, edge(a) - Math.max(w, d) * 0.65);
          const x = Math.cos(a) * r, z = Math.sin(a) * r, yaw = yawOf(-x, -z);
          if (!inside(x, z, Math.max(w, d) * 0.55) || !pondClear(x, z, Math.max(w, d) * 0.55)) continue;
          if (dockOff(x, z) < S.dock.wBig / 2 + Math.max(w, d) * 0.55) continue;
          const b = lotBox({ x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), w, d });
          if (!boxClearOfStreets(b, 0.0015)) continue;
          if (homeBoxes.some((hb) => boxesOverlap(b, hb, 0.004))) continue;
          if (allHomeDoorWays.some(([dx, dz]) => boxPointDist(b, dx, dz) < BODY_R + 0.004)) continue;
          reservedModelBoxes.push({ box: b, slotIdx: -1, id: lv1Id });
          const f = applyFillerSwap({
            x, z, yaw, w, d, h, k, lot: 999, lotKey: `tpl:camp:${lv1Id}`, zone: "core",
            radialU: r / Math.max(0.1, shape.maxEdge), plotKey: plotKey("filler", spec.look, lv1Id, x, z, spec.seed),
            model: res.model, placeholder: false, id: lv1Id, central: 1, landmark: false,
            isAi: false, triangles: 0, variant: spec.seed & 0xffff, fromTemplate: true,
          });
          fillers.push(f);
          fillerCount++;
          for (const o of fillerObstacles(f)) obstacles.push(o);
          break;
        }
      }
    }
  }

  const houses = validHomeSlots.slice(0, spec.houses).map((hm, i) => {
    const floors = spec.floors[i] ?? 1;
    const own = homeSize(S, spec.houseStyle, floors, spec.look);
    const w = Math.min(own.w, hm.maxW ?? maxHomeSize.w), d = Math.min(own.d, hm.maxD ?? maxHomeSize.d);
    const tx = hm.fx, tz = hm.fz;
    const px = -tz, pz = tx;
    const at2 = (fwd, lat) => [hm.x + tx * (d / 2 + fwd) + px * lat, hm.z + tz * (d / 2 + fwd) + pz * lat];
    return {
      i, x: hm.x, z: hm.z, a: Math.atan2(-tz, -tx), yaw: hm.yaw, w, d, floors,
      style: spec.houseStyle, look: spec.look,
      ...(hm.houseKind ? { tower: hm.houseKind } : {}),
      lot: i, lotKey: hm.lotKey, zone: hm.zone ?? "residential",
      radialU: clamp(Math.hypot(hm.x, hm.z) / Math.max(0.1, shape.maxEdge), 0, 1),
      door: at2(S.step, 0),
      front: [at2(0.032, 0.024), at2(0.032, -0.024)],
      side: [at2(0.01, 0.026), at2(0.01, -0.026)],
      faceIn: hm.yaw, faceOut: yawOf(-tx, -tz),
    };
  });

  // a village (lv1-2): a yard of trodden earth round each house, the rest of the land stays grass
  if (level <= 2) {
    const yardSurf = rusticSurface(spec.look === "outpost" ? "gravel" : "dirt");
    for (const h of houses) {
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
      surfacePatches.push({
        kind: "rect", x: h.x + fx * 0.006, z: h.z + fz * 0.006, w: h.w + 0.02, d: h.d + 0.026, yaw: h.yaw,
        surface: yardSurf, layer: 2, yard: true,
      });
    }
  }

  if (B?.houses) {
    for (const h of houses) {
      const m = resolveHouseReplacement(B.houses, h.floors, h.i);
      if (!m) continue;
      const k = Math.min(1, fitK(m, h.w, h.d)), w = (m.w / 1000) * k, d = (m.d / 1000) * k, back = (h.d - d) / 2;
      h.custom = {
        id: m.id ?? null, name: m.name ?? m.id ?? null,
        build: m.build, k, w, d, h: (m.h / 1000) * k,
        rawW: m.w, rawD: m.d, rawH: m.h,
        x: h.x - Math.sin(h.yaw) * back, z: h.z - Math.cos(h.yaw) * back,
        isAi: !!m.isAi, triangles: Number.isFinite(m.triangles) ? m.triangles : 0,
        ...(m.door && typeof m.door === "object" ? { door: m.door } : {}),
      };
    }
  }

  for (const h of houses) {
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    // Always use an EVEN number of circles (2 or 4) so the valley sits directly in front of the center door!
    const n = h.w > h.d * 1.15 ? 4 : 2;
    const rad = Math.hypot(h.w / (2 * n), h.d / 2) + 0.0005;
    for (let i = 0; i < n; i++) {
      const lx = (-0.5 + (i + 0.5) / n) * h.w;
      obstacles.push({ kind: "house", house: h, x: h.x + lx * c, z: h.z - lx * s, rad });
    }
    keep([h.door, ...h.front, ...h.side]);
  }
  const doorWays = houses.flatMap((h) => [0.014, 0.028].map((d) => [h.door[0] - Math.cos(h.a) * d, h.door[1] - Math.sin(h.a) * d]));
  const houseCircles = obstacles.filter((o) => o.kind === "house");

  yield "t-models";

  const clearOf = (x, z, clear = BODY_R) => obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad + clear);
  const free = (x, z, clear = BODY_R) => clearOf(x, z, clear) && inside(x, z, clear + 0.002);

  // ---- 8. Dock spots, shore spots, cheer ring, stroll loop, sit spots
  const dockSpots = [];
  for (let k = 0; k < 4; k++) {
    const d = eDock + 0.012 + k * 0.022;
    if (d > dock.to - 0.011) break;
    const off = (k % 2 ? 1 : -1) * Math.min(0.008, dockW / 2 - BODY_R - 0.001);
    dockSpots.push([Math.cos(dockA) * d - Math.sin(dockA) * off, Math.sin(dockA) * d + Math.cos(dockA) * off, yawOf(Math.cos(dockA), Math.sin(dockA))]);
  }
  dockSpots.reverse();
  keep(dockSpots);

  const firstWork = allWorkSlots[0] ?? allStationSlots[0] ?? null;
  const workA = firstWork ? Math.atan2(firstWork.z, firstWork.x) : dockA + Math.PI;

  const shoreSpots = [];
  for (let k = 0; k < 48 && shoreSpots.length < 14; k++) {
    const a = dockA + 0.45 + (k / 48) * Math.PI * 2;
    if (Math.abs(angleDiff(a, dockA)) < 0.42) continue;
    const rad = edge(a) - 0.012;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!clearOf(x, z, 0.011) || !inside(x, z, 0.008)) continue;
    if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
    if (shoreSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.045)) continue;
    if (shape.islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.22)) continue;
    shoreSpots.push([x, z, yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(shoreSpots);

  const cheerSpots = [];
  for (let k = 0; k < 6; k++) {
    const a = dockA + (k / 6) * Math.PI * 2 + 0.3;
    cheerSpots.push([Math.cos(a) * cheerR, Math.sin(a) * cheerR, yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(cheerSpots);

  const loop = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    loop.push([Math.cos(a) * loopR, Math.sin(a) * loopR]);
  }

  const sitSpots = [];
  for (let k = 0; k < 14 && sitSpots.length < 10; k++) {
    const a = workA + 1.1 + (k / 14) * Math.PI * 2;
    if (Math.abs(angleDiff(a, dockA)) < 0.4) continue;
    const rad = Math.max(loopR + 0.04, edge(a) - 0.05);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (!free(x, z, 0.012) || !pondClear(x, z, 0.014)) continue;
    if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 0.026)) continue;
    sitSpots.push([x, z, yawOf(Math.cos(a), Math.sin(a))]);
  }
  keep(sitSpots);

  // ---- 9. Specialty buildings & work stations (from template works/station slots)
  const specWorkKinds = spec.specialty.slice(0, 2).filter((x) => x.share > 0.05).map((x) => WORK_OF[x.kind]).filter(Boolean);
  const works = level >= 2 ? specWorkKinds : [];
  const facingCam = (va) => houses.filter((h) => Math.abs(angleDiff(h.a, va + Math.PI)) < Math.PI / 2).length;
  const viewA = facingCam(dockA - Math.PI / 2) > facingCam(dockA + Math.PI / 2) ? dockA - Math.PI / 2 : dockA + Math.PI / 2;

  const yardCandidates = [...allStationSlots, ...allWorkSlots].filter((s) =>
    inside(s.x, s.z, 0.045) && pondClear(s.x, s.z, 0.045) && !(castleBaileyPoly && pointInPoly(s.x, s.z, castleBaileyPoly)));
  const yardSeed = yardCandidates.find((s) => clearOf(s.x, s.z, 0.028)) ?? yardCandidates[0] ?? null;
  let yard = yardSeed
    ? { x: yardSeed.x, z: yardSeed.z, rad: 0.045 }
    : { x: Math.cos(workA) * Math.min(edge(workA) * 0.52, loopR + 0.09), z: Math.sin(workA) * Math.min(edge(workA) * 0.52, loopR + 0.09), rad: 0.045 };
  if (!clearOf(yard.x, yard.z, 0.022)) {
    for (let k = 0; k < 60; k++) {
      const a = workA + k * 2.399963;
      const rr = clamp(edge(a) * (0.38 + 0.42 * ((k * 0.618034) % 1)), planLoopR + 0.04, edge(a) - 0.045);
      const px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
      if (inside(px, pz, 0.042) && pondClear(px, pz, 0.045) && clearOf(px, pz, 0.030) && !(castleBaileyPoly && pointInPoly(px, pz, castleBaileyPoly))) {
        yard = { x: px, z: pz, rad: 0.045 };
        break;
      }
    }
  }

  const specialtySlots = [];
  for (const ws of allWorkSlots) {
    if (inside(ws.x, ws.z, 0.044) && pondClear(ws.x, ws.z, 0.048)) {
      specialtySlots.push({
        x: ws.x, z: ws.z, yaw: ws.yaw,
        fx: Math.sin(ws.yaw), fz: Math.cos(ws.yaw),
        w: 0.118, d: 0.082, rad: 0.058, zone: "commercial", lot: -1, lotKey: ws.lotKey,
      });
    }
  }
  // Ensure at least 2 candidate specialty pads exist (for up to 2 top specialties!)
  for (const st of allStationSlots) {
    if (specialtySlots.length >= 2) break;
    if (!inside(st.x, st.z, 0.044) || !pondClear(st.x, st.z, 0.048)) continue;
    if (specialtySlots.some((q) => Math.hypot(q.x - st.x, q.z - st.z) < 0.072)) continue;
    specialtySlots.push({
      x: st.x, z: st.z, yaw: st.yaw,
      fx: Math.sin(st.yaw), fz: Math.cos(st.yaw),
      w: 0.118, d: 0.082, rad: 0.058, zone: "commercial", lot: -1, lotKey: st.lotKey,
    });
  }
  // Always append open backup specialty pads so placeStationsSteps has a clear fallback if a template slot is tight
  for (const cl of [0.040, 0.028]) {
    for (let k = 0; k < 120 && specialtySlots.length < 8; k++) {
      const a = workA + k * 2.399963;
      const frac = 0.30 + 0.56 * ((k * 0.618034) % 1);
      const r = clamp(edge(a) * frac, planLoopR + 0.042, edge(a) - 0.036);
      const px = Math.cos(a) * r, pz = Math.sin(a) * r;
      if (!inside(px, pz, 0.036) || !pondClear(px, pz, 0.040)) continue;
      if (castleBaileyPoly && pointInPoly(px, pz, castleBaileyPoly)) continue;
      if (dockOff(px, pz) < S.dock.wBig / 2 + 0.038) continue;
      if (specialtySlots.some((q) => Math.hypot(q.x - px, q.z - pz) < 0.058)) continue;
      if (clearOf(px, pz, cl)) {
        specialtySlots.push({
          x: px, z: pz, yaw: yawOf(-px, -pz),
          fx: -Math.cos(a), fz: -Math.sin(a),
          w: 0.118, d: 0.082, rad: 0.058, zone: "commercial", lot: -1, lotKey: `tpl:spec-fb:${cl}:${k}`,
        });
      }
    }
  }

  const pathGap = (x, z) => {
    let m = Infinity;
    for (const st of streets) m = Math.min(m, polyDist(x, z, st.pts) - st.w / 2);
    return m;
  };
  const pondCircles = shape.pond ? [{ x: shape.pond.x, z: shape.pond.z, rad: Math.max(shape.pond.rx, shape.pond.rz) * 1.1 + 0.006 }] : [];
  const district = { x: yard.x, z: yard.z, r: Math.max(0.14, shape.maxEdge * 0.45) };

  const baileyCircles = [];
  if (castleBaileyPoly) {
    const cx = castleBaileyPoly.reduce((s, p) => s + p[0], 0) / castleBaileyPoly.length;
    const cz = castleBaileyPoly.reduce((s, p) => s + p[1], 0) / castleBaileyPoly.length;
    const br = castleBaileyPoly.reduce((m, p) => Math.max(m, Math.hypot(p[0] - cx, p[1] - cz)), 0);
    baileyCircles.push({ x: cx, z: cz, rad: br * 0.82 });
  }

  const stations = yield* placeStationsSteps(
    { r: rN, edge, inside, dockA, workA, loopR, dock, viewA, pathDist: pathGap, pathW: 0, district, specialtySlots },
    {
      spots: [...spotsAll, ...doorWays],
      circles: [
        ...obstacles.map((o) => ({ x: o.x, z: o.z, rad: o.rad })),
        ...passageKeepouts.map(([x, z, rad]) => ({ x, z, rad })),
        ...baileyCircles,
        { x: 0, z: 0, rad: Math.max(0.031, plazaR - 0.004) },
        ...pondCircles,
      ],
    },
    works,
  );
  for (const st of stations) for (const b of st.blocks) obstacles.push({ kind: "station", station: st.kind, x: b.x, z: b.z, rad: b.rad });
  const stationSlots = stations.flatMap((st) => st.slots);

  // Workshop spots around yard
  const workshopSpots = [];
  {
    const fa = Math.atan2(yard.z, yard.x);
    const fx = Math.cos(fa), fz = Math.sin(fa), px = -fz, pz = fx;
    const trySpot = (x, z, yaw) => {
      if (!free(x, z, 0.012) || !pondClear(x, z, 0.015)) return false;
      if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      if (stationSlots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      if (workshopSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) return false;
      workshopSpots.push([x, z, yaw]);
      return true;
    };
    for (const row of [0, -1, 1, -2, 2]) for (const col of [0, 1, -1, 2, -2, 3, -3]) {
      const x = yard.x + fx * row * 0.028 + px * col * 0.025, z = yard.z + fz * row * 0.028 + pz * col * 0.025;
      if (Math.hypot(x - yard.x, z - yard.z) > yard.rad * 1.8) continue;
      trySpot(x, z, yawOf(fx, fz));
    }
    if (workshopSpots.length < 6) {
      for (let rad = 0.025; rad <= Math.max(yard.rad * 3.0, 0.24) && workshopSpots.length < 8; rad += 0.016) {
        for (let k = 0; k < 24 && workshopSpots.length < 8; k++) {
          const a = fa + (k / 24) * Math.PI * 2;
          trySpot(yard.x + Math.cos(a) * rad, yard.z + Math.sin(a) * rad, yawOf(fx, fz));
        }
      }
    }
    // Whole-island sweep fallback for narrow oval/peanut/tail islands so >= 6 reachable work spots exist
    if (workshopSpots.length < 12) {
      for (const cl of [0.012, BODY_R + 0.002]) {
        for (let k = 0; k < 240 && workshopSpots.length < 12; k++) {
          const a = dockA + 0.5 + k * 2.399963;
          const rr = loopR + 0.02 + Math.max(0.01, edge(a) - loopR - 0.03) * ((k * 0.618034) % 1);
          const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
          if (!free(x, z, cl) || !pondClear(x, z, cl + 0.003)) continue;
          if (spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          if (stationSlots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          if (workshopSpots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R + 0.004)) continue;
          workshopSpots.push([x, z, yawOf(-Math.cos(a), -Math.sin(a))]);
        }
      }
    }
  }
  workshopSpots.sort((p, q) => Math.hypot(p[0] - yard.x, p[1] - yard.z) - Math.hypot(q[0] - yard.x, q[1] - yard.z));
  keep(workshopSpots);

  const stationWay = stationSlots.flatMap(([x, z, yaw]) => {
    const d = Math.hypot(x, z) || 1;
    return [[x, z], [x - Math.sin(yaw) * 0.016, z - Math.cos(yaw) * 0.016], [x - (x / d) * 0.016, z - (z / d) * 0.016]];
  });

  // ---- 10. Leisure pieces (first on template leisure slots, then clean open spots; strictly clear of ALL building boxes & streets!)
  const leisure = [];
  {
    const list = leisureListOf(spec, shape, B);
    const want = list.length ? (level >= 5 ? 2 : 1) : 0;
    const allBuildingBoxes = [
      ...houses.map((h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d })),
      ...fillers.map((f) => lotBox({ x: f.x, z: f.z, fx: Math.sin(f.yaw), fz: Math.cos(f.yaw), w: f.w, d: f.d })),
    ];
    let k = spec.seed % 997;
    const install = (item) => {
      if (leisure.some((g) => g.id === item.id || Math.hypot(g.x - item.x, g.z - item.z) < 0.05)) return false;
      if (!item.slots.every(([x, z]) => free(x, z, BODY_R) && pondClear(x, z, BODY_R + 0.004))) return false;
      if (!item.blocks.every((b) => inside(b.x, b.z, b.rad) && clearOf(b.x, b.z, b.rad + 0.002))) return false;
      // Exact box-overlap check against ALL houses & fillers (including pass-through castle-gate, walls, cranes, bridges!)
      if (item.blocks.some((b) => {
        const lb = lotBox({ x: b.x, z: b.z, fx: 0, fz: 1, w: b.rad * 1.6, d: b.rad * 1.6 });
        return allBuildingBoxes.some((B0) => boxesOverlap(B0, lb, 0.002)) || !boxClearOfStreets(lb, 0.001);
      })) return false;
      if (item.slots.some(([x, z]) => allBuildingBoxes.some((B0) => boxPointDist(B0, x, z) < BODY_R + 0.002))) return false;
      if (item.blocks.some((b) => Math.hypot(b.x, b.z) < loopR + b.rad + BODY_R + 0.006)) return false;
      if (item.blocks.some((b) => passageKeepouts.some(([px, pz, pr]) => Math.hypot(px - b.x, pz - b.z) < pr + b.rad))) return false;
      if (item.blocks.some((b) => doorWays.some(([dx, dz]) => Math.hypot(dx - b.x, dz - b.z) < b.rad + BODY_R + 0.006))) return false;
      if (item.blocks.some((b) => spotsAll.some(([sx, sz]) => Math.hypot(sx - b.x, sz - b.z) < b.rad + BODY_R + 0.006))) return false;
      if (item.blocks.some((b) => houses.some((h) => Math.hypot(h.door[0] - b.x, h.door[1] - b.z) < b.rad + BODY_R + 0.008))) return false;
      if (item.blocks.some((b) => stationSlots.some(([sx, sz]) => Math.hypot(sx - b.x, sz - b.z) < b.rad + BODY_R + 0.005))) return false;
      if (item.slots.some(([x, z]) => spotsAll.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R))) return false;
      if (item.slots.some(([x, z]) => stationSlots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2 * BODY_R))) return false;
      leisure.push(item);
      for (const b of item.blocks) obstacles.push({ kind: "leisure", leisure: item, x: b.x, z: b.z, rad: b.rad });
      keep(item.slots);
      return true;
    };
    for (const ls of allLeisureSlots) {
      if (leisure.length >= want) break;
      for (let i = 0; i < list.length; i++) {
        const entry = list[(k + i) % list.length];
        if (entry.needs === "pond") continue;
        if (install(leisurePiece(entry, ls.x, ls.z, ls.yaw, -1))) { k += i + 1; break; }
        // Gentle local nudge around template leisure slot if close to a street or corner
        let nudged = false;
        for (const [ox, oz] of [[0.016, 0], [-0.016, 0], [0, 0.016], [0, -0.016]]) {
          if (install(leisurePiece(entry, ls.x + ox, ls.z + oz, ls.yaw, -1))) { k += i + 1; nudged = true; break; }
        }
        if (nudged) break;
      }
    }
    if (leisure.length < want) {
      for (let idx = 0; idx < 220 && leisure.length < want; idx++) {
        const a = dockA + 0.4 + idx * 2.399963;
        const e = edge(a);
        const rr = loopR + 0.036 + Math.max(0.01, e - loopR - 0.066) * ((idx * 0.618034) % 1);
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (!inside(x, z, 0.025)) continue;
        const entry = list[(k + idx) % list.length];
        if (!entry || entry.needs === "pond") continue;
        const r = leisureReach(entry);
        if (dockOff(x, z) < dockW / 2 + r + 0.006) continue;
        if (install(leisurePiece(entry, x, z, yawOf(-x, -z), -1))) k++;
      }
    }
  }

  // ---- 11. Infrastructure (12 level unlocks) & template props
  const props = [];
  const ordinary = [...shoreSpots, ...sitSpots, ...workshopSpots, ...dockSpots, ...cheerSpots, ...houses.flatMap((h) => [h.door, ...h.front, ...h.side]), ...doorWays, ...leisure.flatMap((g) => g.slots)];

  const propFree = (x, z, rad, { onPath = false, tight = false } = {}) => {
    // Non-lamp props leave full walk-around sidewalk clearance in normal pass so they never cork an alley!
    const pad = rad >= 0.012 ? (tight ? 0.0025 : BODY_R * 2.05) : (tight ? 0.0015 : 0.003);
    const spotPad = tight ? 0.002 : 0.005;
    if (!inside(x, z, rad + (tight ? 0.003 : 0.006))) return false;
    if (!pondClear(x, z, rad + 0.005)) return false;
    if (!clearOf(x, z, rad + pad)) return false;
    if (dockOff(x, z) < dockW / 2 + rad + (tight ? 0.006 : 0.012)) return false;
    if (passageKeepouts.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + rad)) return false;
    if (Math.hypot(x, z) < loopR + rad + (tight ? 0.004 : 0.012)) return false;
    if (ordinary.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + spotPad)) return false;
    // Never cork a home doorway or front approach corridor even in tight prop fallback passes!
    if (houses.some((h) => Math.hypot(h.door[0] - x, h.door[1] - z) < rad + BODY_R + 0.010)) return false;
    if (doorWays.some(([dx, dz]) => Math.hypot(dx - x, dz - z) < rad + BODY_R + 0.008)) return false;
    if (stationWay.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < rad + BODY_R + spotPad)) return false;
    if (!onPath && pathGap(x, z) < rad + 0.002) return false;
    if (props.some((p) => !p.hidden && Math.hypot(p.x - x, p.z - z) < p.rad + rad + pad)) return false;
    return true;
  };

  const placeInfraKind = (kind, rad, { extra = {}, preferSlots = true, onPath = false, rhoF = [0.35, 0.85] } = {}) => {
    if (noInfra(kind)) return null;
    if (preferSlots) {
      for (const s of allInfraSlots.get(kind) ?? []) {
        if (propFree(s.x, s.z, rad, { onPath: true })) {
          const p = { kind, x: s.x, z: s.z, rad, yaw: s.yaw, fromTemplate: true, ...extra };
          props.push(p);
          obstacles.push({ kind, x: s.x, z: s.z, rad });
          return p;
        }
        // Try small local nudge around the template slot if crowded on a small island
        for (const [ox, oz] of [[0.018, 0], [-0.018, 0], [0, 0.018], [0, -0.018], [0.026, 0.026], [-0.026, -0.026]]) {
          if (propFree(s.x + ox, s.z + oz, rad, { onPath: true })) {
            const p = { kind, x: s.x + ox, z: s.z + oz, rad, yaw: s.yaw, fromTemplate: true, ...extra };
            props.push(p);
            obstacles.push({ kind, x: s.x + ox, z: s.z + oz, rad });
            return p;
          }
        }
      }
    }
    // Golden-angle fallback sweep across island so every unlocked infra kind always gets a spot!
    for (const [allowPath, tight, rK] of [[onPath, false, 1], [true, false, 1], [true, true, 1], [true, true, 0.72]]) {
      const rEff = rad * rK;
      for (let k = 0; k < 320; k++) {
        const a = dockA + 0.4 + k * 2.399963;
        const lo = allowPath ? 0.18 : rhoF[0];
        const hi = allowPath ? 0.93 : rhoF[1];
        const rr = edge(a) * (lo + (hi - lo) * ((k * 0.618034) % 1));
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        if (!propFree(x, z, rEff, { onPath: allowPath, tight })) continue;
        const p = { kind, x, z, rad: rEff, yaw: yawOf(-x, -z), ...extra };
        props.push(p);
        obstacles.push({ kind, x, z, rad: rEff });
        return p;
      }
    }
    return null;
  };

  if (fountain) props.push({ kind: "fountain", x: 0, z: 0, rad: fountainR, yaw: 0, fixed: true });
  // Place larger-footprint infra first (garden, pen, towers, windmill), then smaller infra (well, stall, campfire, lamp)
  if (level >= 6) placeInfraKind("tallTower", 0.025, { rhoF: [0.45, 0.82] });
  if (level >= 5) placeInfraKind("clockTower", 0.02, { rhoF: [0.28, 0.68] });
  if (level >= 3) {
    if (!placeInfraKind("garden", 0.036, { extra: { w: 0.056, d: 0.04 }, rhoF: [0.45, 0.86] })) {
      if (!placeInfraKind("garden", 0.024, { preferSlots: false, extra: { w: 0.042, d: 0.030 }, rhoF: [0.35, 0.90] })) {
        placeInfraKind("garden", 0.016, { preferSlots: false, onPath: true, extra: { w: 0.030, d: 0.022 }, rhoF: [0.24, 0.92] });
      }
    }
  }
  if (level >= 2) {
    if (!placeInfraKind("pen", 0.032, { rhoF: [0.50, 0.86] })) {
      if (!placeInfraKind("pen", 0.021, { preferSlots: false, rhoF: [0.35, 0.90] })) {
        placeInfraKind("pen", 0.014, { preferSlots: false, onPath: true, rhoF: [0.24, 0.92] });
      }
    }
  }
  if (level >= 3) {
    if (!placeInfraKind("windmill", 0.02, { rhoF: [0.55, 0.86] })) {
      placeInfraKind("windmill", 0.014, { preferSlots: false, rhoF: [0.35, 0.90] });
    }
  }
  if (level >= 5 && !shape.lightIslet) placeInfraKind("lighthouse", 0.016, { rhoF: [0.76, 0.90] });
  if (level >= 6 && !noInfra("crane")) {
    const side = rnd() < 0.5 ? 1 : -1;
    craneLoop: for (const s of [side, -side]) {
      for (const da of [0.30, 0.38, 0.48, 0.58, 0.24]) {
        for (const inw of [0.017, 0.021, 0.026]) {
          const a = dockA + s * da, rr = edge(a) - inw;
          const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
          if (!propFree(x, z, 0.011, { onPath: true })) continue;
          props.push({ kind: "crane", x, z, rad: 0.011, yaw: yawOf(Math.cos(dockA), Math.sin(dockA)) });
          obstacles.push({ kind: "crane", x, z, rad: 0.011 });
          break craneLoop;
        }
      }
    }
  }
  if (level >= 4) {
    placeInfraKind("stall", 0.017, { rhoF: [0.28, 0.65] });
    placeInfraKind("stall", 0.017, { preferSlots: false, rhoF: [0.28, 0.62] });
  }
  if (level >= 2) placeInfraKind("well", 0.014, { rhoF: [0.28, 0.62] });
  if (level >= 1) {
    if (!placeInfraKind("campfire", 0.022, { rhoF: [0.28, 0.68] })) {
      placeInfraKind("campfire", 0.013, { preferSlots: false, onPath: true, rhoF: [0.24, 0.90] });
    }
  }

  // Street lamps: template infra:lamp slots + along roads so nights are warmly lit!
  if (!noInfra("lamp")) {
    let lampCount = 0;
    const maxLamps = Math.round(14 + rN * 42);
    for (const ls of allInfraSlots.get("lamp") ?? []) {
      if (lampCount >= maxLamps) break;
      if (level < Math.min(ls.minLevel, 2)) continue;
      if (!propFree(ls.x, ls.z, 0.004, { onPath: true })) continue;
      if (props.some((p) => p.kind === "lamp" && Math.hypot(p.x - ls.x, p.z - ls.z) < 0.045)) continue;
      props.push({ kind: "lamp", x: ls.x, z: ls.z, rad: 0.004, yaw: ls.yaw });
      obstacles.push({ kind: "lamp", x: ls.x, z: ls.z, rad: 0.004 });
      lampCount++;
    }
    for (const st of streets) {
      if (st.rail === "train" || (level < 2 && st.tier !== "arterial")) continue;
      for (let i = 0, n = 0; i + 1 < st.pts.length; i++) {
        const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.04) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        const off = st.w * 0.5 + 0.007;
        for (let s = 0.04; s < len - 0.02 && lampCount < maxLamps; s += 0.085, n++) {
          const sd = n % 2 ? 1 : -1;
          const x = ax + tx * s - tz * off * sd, z = az + tz * s + tx * off * sd;
          if (!propFree(x, z, 0.004, { onPath: true })) continue;
          if (props.some((p) => p.kind === "lamp" && Math.hypot(p.x - x, p.z - z) < 0.048)) continue;
          props.push({ kind: "lamp", x, z, rad: 0.004, yaw: 0 });
          obstacles.push({ kind: "lamp", x, z, rad: 0.004 });
          lampCount++;
        }
      }
    }
    if (lampCount < 2 && level >= 2) {
      for (let i = lampCount; i < 3; i++) {
        if (!placeInfraKind("lamp", 0.004, { preferSlots: false, onPath: true })) break;
        lampCount++;
      }
    }
  }

  // Template custom props (if any)
  for (const tp of allPropItems) {
    if (level < tp.minLevel) continue;
    const rad = EXTRA_MODELS[tp.kind]?.rad ?? 0.014;
    if (!propFree(tp.x, tp.z, rad, { onPath: true })) {
      if (tp.isCustomItem) {
        const reqMm = `(${Math.round(tp.x * 1000)}, ${Math.round(tp.z * 1000)})`;
        droppedCustomItems.push({
          slotId: tp.slotId ?? `slot:${tp.slotIdx}`,
          templateId: tp.templateId,
          modelId: tp.kind,
          name: tp.kind,
          x: tp.x, z: tp.z,
          reason: "fit",
          reasonZh: "局部空间不足或挡路",
          warning: `街区 [${tp.slotId ?? tp.templateId}] 中装饰 ${tp.kind} 在 ${reqMm} 放不下（局部空间不足或挡路），已原地跳过，未跨区挪动`,
        });
      }
      continue;
    }
    props.push({ kind: tp.kind, x: tp.x, z: tp.z, rad, yaw: tp.yaw });
    obstacles.push({ kind: tp.kind, x: tp.x, z: tp.z, rad });
  }

  // Style extras (airship, sailboat, balloon, conveyor, relayTower, etc.)
  const extras = [];
  const offshore = [];
  const seaSpot = (prefer, clearR) => {
    for (let k = 0; k < 40; k++) {
      const a = prefer + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.16;
      if (Math.abs(angleDiff(a, dockA)) < 0.6) continue;
      if (shape.islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.5)) continue;
      if (offshore.some((o) => Math.abs(angleDiff(a, o)) < 0.55)) continue;
      const w = shape.prof.waterR(a);
      const rho = Math.min(w + clearR + 0.008, shape.room - clearR - 0.004);
      if (rho < w + clearR * 0.6) continue;
      return { a, rho, x: Math.cos(a) * rho, z: Math.sin(a) * rho };
    }
    return null;
  };
  for (const kind of spec.extras) {
    if (kind === "balloon") {
      const a = viewA + Math.PI, rho = Math.min(plazaR, 0.03);
      extras.push({ kind: "balloon", x: Math.cos(a) * rho, z: Math.sin(a) * rho, y: S.person * (level >= 4 ? 5.2 : 3.9), yaw: 0, ground: "air" });
    } else if (kind === "airship") {
      extras.push({ kind: "airship", r: shape.maxEdge * 0.78, y: S.person * (level >= 6 ? 8.2 : level >= 4 ? 6.6 : 5.5), ground: "air" });
    } else if (kind === "sailboat") {
      const s = seaSpot(shape.headA + 0.9, 0.016);
      if (s) { extras.push({ kind: "sailboat", ...s, yaw: Math.atan2(Math.cos(s.a), -Math.sin(s.a)), ground: "sea" }); offshore.push(s.a); }
    } else if (kind === "conveyor") {
      placeInfraKind("conveyor", 0.036, { preferSlots: false, rhoF: [0.42, 0.85] });
    } else if (kind === "relayTower") {
      placeInfraKind("relayTower", 0.02, { preferSlots: false, rhoF: [0.55, 0.9] });
    } else if (EXTRA_MODELS[kind]) {
      const m = EXTRA_MODELS[kind];
      placeInfraKind(kind, m.rad, { preferSlots: false, rhoF: m.rhoF ?? [0.42, 0.86] });
    }
  }

  // Attach blueprint infraSwap / workSwap
  if (B?.infraSwap?.size) {
    for (const p of props) if (!p.hidden && B.infraSwap.has(p.kind)) p.custom = B.infraSwap.get(p.kind);
  }
  if (B?.workSwap?.size) {
    for (const st of stations) if (B.workSwap.has(st.kind)) st.custom = B.workSwap.get(st.kind);
  }

  // ---- 12. Trees: template trees + sparse perimeter greenery (NEVER inside walled medieval town or industrial concrete!)
  const trees = [];
  const addTree = (x, z, kind, s = 0.8 + rnd() * 0.4, rad = TREE_R, town = false) => {
    trees.push(town ? { x, z, s, kind, town } : { x, z, s, kind });
    obstacles.push({ kind: "tree", x, z, rad });
    props.push({ kind: "treeSpace", x, z, rad, hidden: true });
  };
  for (const ti of allTreeItems) {
    if (level < ti.minLevel) continue;
    if (!propFree(ti.x, ti.z, TREE_R + 0.002, { onPath: false }) || trees.some((t) => Math.hypot(t.x - ti.x, t.z - ti.z) < 0.022)) {
      if (ti.isCustomItem) {
        const reqMm = `(${Math.round(ti.x * 1000)}, ${Math.round(ti.z * 1000)})`;
        droppedCustomItems.push({
          slotId: ti.slotId ?? `slot:${ti.slotIdx}`,
          templateId: ti.templateId,
          modelId: `tree:${ti.kind}`,
          name: `树木(${ti.kind})`,
          x: ti.x, z: ti.z,
          reason: "fit",
          reasonZh: "局部空间不足或挡路",
          warning: `街区 [${ti.slotId ?? ti.templateId}] 中树木(${ti.kind})在 ${reqMm} 放不下（局部空间不足或挡路），已原地跳过，未跨区挪动`,
        });
      }
      continue;
    }
    addTree(ti.x, ti.z, ti.kind, 0.85 + rnd() * 0.35, TREE_R, true);
  }
  // Outer rim trees + open-pocket parks/groves: eliminate barren wasteland on all sizes & levels
  // (never touching reserved building boxes or roads, keeping lv1->lv6 building positions 100% invariant!)
  const outerTreeTarget = spec.look === "medieval" ? Math.round(6 + rN * 18) : spec.look === "steampunk" ? Math.round(5 + rN * 14) : Math.round(4 + rN * 12);
  for (let tries = 0, got = 0; tries < 280 && got < outerTreeTarget; tries++) {
    const a = rnd() * Math.PI * 2;
    const rad = edge(a) - 0.014 - rnd() * Math.min(0.065, edge(a) * 0.28);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (level >= 3 && innerPolyWorld && pointInPoly(x, z, innerPolyWorld)) continue;
    if (!propFree(x, z, TREE_R + 0.002)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.030)) continue;
    const kind = spec.biome === "snow" ? "pine"
      : spec.look === "medieval" ? (rnd() < 0.72 ? "round" : "pine")
        : spec.look === "steampunk" ? (rnd() < 0.65 ? "round" : "shrub")
          : "shrub";
    addTree(x, z, kind, 0.75 + rnd() * 0.35);
    got++;
  }
  // Open-pocket dresser: fill any remaining large bare land pockets (> 75 mm from buildings, roads, trees, props, plaza)
  // with cohesive pocket groves / highland shrubs & outcrops so there are zero empty wastelands (empty <= 15%).
  {
    const step = 0.032, m = shape.maxEdge;
    const bBoxes = [
      ...houses.map((h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d })),
      ...fillers.map((f) => lotBox({ x: f.x, z: f.z, fx: Math.sin(f.yaw), fz: Math.cos(f.yaw), w: f.w, d: f.d })),
    ];
    const isCovered = (x, z) => {
      if (Math.hypot(x, z) < loopR + 0.055) return true;
      if (designedSpaces.some((ds) => Math.hypot(x - ds.x, z - ds.z) < ds.r + 0.055)) return true;
      if (bBoxes.some((B0) => boxPointDist(B0, x, z) < 0.065)) return true;
      if (streets.some((st) => polyDist(x, z, st.pts) < st.w * 0.5 + 0.055)) return true;
      if (trees.some((t) => Math.hypot(x - t.x, z - t.z) < 0.065)) return true;
      if (props.some((p) => !p.hidden && Math.hypot(x - p.x, z - p.z) < (p.rad ?? 0.01) + 0.062)) return true;
      if (stations.some((st) => st.blocks.some((b) => Math.hypot(x - b.x, z - b.z) < b.rad + 0.060))) return true;
      if (leisure.some((g) => Math.hypot(x - g.x, z - g.z) < 0.065)) return true;
      return false;
    };
    const maxPockets = 28;
    let addedPockets = 0;
    for (let gx = -m; gx <= m && addedPockets < maxPockets; gx += step) {
      for (let gz = -m; gz <= m && addedPockets < maxPockets; gz += step) {
        if (!inside(gx, gz, 0.018) || !pondClear(gx, gz, 0.022)) continue;
        if (isCovered(gx, gz)) continue;
        if (!propFree(gx, gz, TREE_R + 0.002)) continue;
        const kind = spec.biome === "snow" ? "pine"
          : spec.look === "outpost" ? "shrub"
            : spec.look === "steampunk" ? (addedPockets % 2 === 0 ? "round" : "shrub")
              : (addedPockets % 3 === 0 ? "pine" : "round");
        addTree(gx, gz, kind, 0.72 + rnd() * 0.34, TREE_R, true);
        addedPockets++;
      }
    }
  }

  // ---- 13. Coast segments & ground mask (soil for gardens; procedural surfacePatches render roads/plaza/blocks)
  const wMain = streets[0]?.w ?? S.dock.wBig;
  const { coast, coastKind } = buildCoastSegments({
    shape, look: spec.look, biome: spec.biome, dockA, wMain, coastOverride: B?.coast ?? null,
  });

  const ground = { dirt: [], stone: [], soil: [], hw: S.path };
  for (const st of streets) {
    ground.stone.push({ pts: st.pts, w: st.w * 0.5, tier: st.tier, surface: st.surface });
  }
  for (const bp of blockPaths) {
    ground.stone.push({ pts: bp.pts, w: bp.w, surface: bp.surface });
  }
  // Connect any house doorway that doesn't directly touch a painted street/block-path with a short walkway spur
  const spurSurface = spec.look === "outpost" ? "concrete" : spec.look === "steampunk" ? "brick" : "cobble";
  const allPaintedPaths = [...streets.map((s) => ({ pts: s.pts, w: s.w * 0.5 })), ...blockPaths];
  const spurs = [];
  for (const h of houses) {
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const ox = h.door[0] + fx * 0.006, oz = h.door[1] + fz * 0.006;
    const reaches = [0.006, 0.02, 0.04, 0.06].some((d) => {
      const px = h.door[0] + fx * d, pz = h.door[1] + fz * d;
      return allPaintedPaths.some((p) => polyDist(px, pz, p.pts) - p.w < 0.0025);
    });
    if (reaches) continue;
    let best = null, bestD = Infinity;
    for (const p of allPaintedPaths) {
      const d = polyDist(ox, oz, p.pts) - p.w;
      if (d < bestD) { bestD = d; best = p; }
    }
    let to = [h.door[0] + fx * 0.032, h.door[1] + fz * 0.032];
    if (best && bestD < 0.28) {
      let m = Infinity;
      for (let i = 0; i + 1 < best.pts.length; i++) {
        const [ax, az] = best.pts[i], [bx, bz] = best.pts[i + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12;
        const t = clamp(((ox - ax) * dx + (oz - az) * dz) / l2, 0, 1);
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - ox, pz - oz);
        if (d < m) { m = d; to = [px, pz]; }
      }
    }
    const spurPts = [[ox, oz], to];
    spurs.push(spurPts);
    ground.stone.push({ pts: spurPts, w: Math.max(0.007, S.path * 0.72), surface: spurSurface });
    surfacePatches.push({ kind: "ribbon", pts: spurPts, w: Math.max(0.007, S.path * 0.72), surface: spurSurface, layer: 3 });
  }
  for (const p of props) {
    if (p.kind === "garden" || p.kind === "flowerfield") {
      ground.soil.push({ rect: [p.x, p.z, (p.w ?? 0.056) + 0.004, (p.d ?? 0.04) + 0.004, p.yaw] });
    }
  }

  // ---- 14. Routing nodes & reachability verification (guarantees every door, dock, station, leisure reachable!)
  const nodeOk = (x, z) => clearOf(x, z, BODY_R * 0.96) && inside(x, z, 0.004) && pondClear(x, z, BODY_R * 0.96);
  const nodes = loop.filter(([x, z]) => clearOf(x, z, BODY_R * 0.95));
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2;
    const nx = Math.cos(a) * (loopR + 0.016), nz = Math.sin(a) * (loopR + 0.016);
    if (nodeOk(nx, nz)) nodes.push([nx, nz]);
  }
  for (const g of [...gateNodes, ...bridgeNodes]) {
    if (nodeOk(g[0], g[1])) nodes.push(g);
  }
  for (const st of streets) {
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.035));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (nodeOk(x, z)) nodes.push([x, z]);
      }
    }
  }
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    const e = edge(a);
    for (const f of [0.28, 0.42, 0.56, 0.68, 0.80, 0.90, 0.95]) {
      const rr = Math.max(loopR + 0.02, e * f);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (nodeOk(x, z)) nodes.push([x, z]);
    }
  }
  for (const h of houses) {
    const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, -1], [1, 0], [-1, 0]]) {
      const px = lx * (h.w / 2 + 0.016), pz = lz * (h.d / 2 + 0.016);
      const x = h.x + px * c + pz * s, z = h.z - px * s + pz * c;
      if (nodeOk(x, z)) nodes.push([x, z]);
    }
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const rx = Math.cos(h.yaw), rz = -Math.sin(h.yaw);
    for (const [df, dl] of [[0.008, 0], [0.016, 0], [0.026, 0], [0.014, 0.016], [0.014, -0.016]]) {
      const ox = h.door[0] + fx * df + rx * dl, oz = h.door[1] + fz * df + rz * dl;
      if (nodeOk(ox, oz)) nodes.push([ox, oz]);
    }
  }
  // Perimeter route nodes around larger fillers & props so villagers navigate cleanly around corners
  for (const f of fillers) {
    if (f.id === "castle-wall" || f.id === "chain-fence" || f.id === "canal-bridge") continue;
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    const hw = f.w / 2 + 0.017, hd = f.d / 2 + 0.017;
    for (const [lx, lz] of [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const x = f.x + lx * hw * c + lz * hd * s, z = f.z - lx * hw * s + lz * hd * c;
      if (nodeOk(x, z)) nodes.push([x, z]);
    }
  }
  for (const p of props) {
    if (p.hidden || (p.rad ?? 0) < 0.011) continue;
    const pr = p.rad + BODY_R + 0.006;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const nx = p.x + Math.cos(a) * pr, nz = p.z + Math.sin(a) * pr;
      if (nodeOk(nx, nz)) nodes.push([nx, nz]);
    }
  }
  // Perimeter route nodes around leisure & station blocks so villagers walk cleanly around them
  for (const b of [...leisure.flatMap((g) => g.blocks), ...stations.flatMap((st) => st.blocks)]) {
    const pr = b.rad + BODY_R + 0.006;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const nx = b.x + Math.cos(a) * pr, nz = b.z + Math.sin(a) * pr;
      if (nodeOk(nx, nz)) nodes.push([nx, nz]);
    }
  }
  // Midpoint centerline nodes between all nearby solid obstacles so findRoute threads every walkable alley!
  {
    const solidObs = obstacles.filter((o) => o.rad >= 0.005 && !o.gateTower && !o.bridgeSide && !o.craneLeg && o.kind !== "tree" && o.kind !== "lamp");
    for (let i = 0; i < solidObs.length; i++) {
      const a = solidObs[i];
      for (let j = i + 1; j < solidObs.length; j++) {
        const b = solidObs[j];
        if (a.house && a.house === b.house) continue;
        if (a.filler && a.filler === b.filler) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        const gap = d - a.rad - b.rad;
        if (gap < BODY_R * 1.805 || gap > 0.075 || d < 1e-6) continue;
        const t = (a.rad + gap * 0.5) / d;
        const mx = a.x + dx * t, mz = a.z + dz * t;
        if (nodeOk(mx, mz)) nodes.push([mx, mz]);
      }
    }
  }
  nodes.push([Math.cos(dockA) * (eDock - 0.01), Math.sin(dockA) * (eDock - 0.01)]);
  for (const [x, z] of [...shoreSpots, ...sitSpots]) {
    const rho = Math.hypot(x, z) || 1;
    for (const back of [0.014, 0.024, 0.038]) {
      const nx = x - (x / rho) * back, nz = z - (z / rho) * back;
      if (nodeOk(nx, nz)) { nodes.push([nx, nz]); break; }
    }
  }
  for (const [x, z, yaw] of [...stationSlots, ...leisure.flatMap((g) => g.slots)]) {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [bx, bz] of [[0, -0.012], [0, -0.020], [0.016, 0], [-0.016, 0], [0.016, 0.012], [-0.016, 0.012]]) {
      const nx = x + bx * c + bz * s, nz = z - bx * s + bz * c;
      if (nodeOk(nx, nz)) { nodes.push([nx, nz]); if (bz < 0) break; }
    }
  }

  const plan = {
    kind: planKindOf(spec.look),
    templateMode: true,
    look: spec.look,
    level,
    skeletonId: skeleton.id,
    skeletonName: skeleton.name,
    mirror,
    axis: { a: dockA + Math.PI, ux: -Math.cos(dockA), uz: -Math.sin(dockA) },
    plaza: { x: plazaX, z: plazaZ, r: plazaR, square: false, surface: plazaSurface },
    landmark: fillers.find((f) => f.landmark) ?? null,
    streets,
    kept: streets,
    lots: slotPlans,
    district,
    yard,
    workA,
    groves: [],
    coast,
    coastKind,
    specialtySlots,
    roadStyle: {
      laneLines: spec.look === "outpost",
      crosswalks: false,
      neonCurbs: false,
    },
    zones: { greenShare: spec.look === "medieval" ? 0.12 : 0.02, total: slotPlans.length },
    anchorSlots: [],
    anchorsByAt: {},
  };

  const L = {
    kind: isl.kind, r: rN, rN, R, S, spec, level, shape, edge, inside, grassR: shape.maxEdge,
    groundY, dockA, workA, loopR, plazaR, cheerR,
    houses, cityTowers: [], trees, drifts: [], snowman: null, dock, pole,
    obstacles, nodes, props, mounds: [], paths: [...streets.map((s) => s.pts), ...blockPaths.map((b) => b.pts), ...spurs], ground, yard,
    spots: { dock: dockSpots, workshop: workshopSpots, shore: shoreSpots, cheer: cheerSpots, sit: sitSpots },
    loop, stations, chatPairs: [], fountain, viewA, extras, offshore,
    plan, fillers, streets, leisure, coast, coastKind, extraLots: [],
    vignettes: [], zones: plan.zones, anchorSlots: [], anchorsByAt: {}, anchors: [],
    aiBudget: { limit: MAX_AI_MODEL_TRIANGLES, originalTriangles: 0, totalTriangles: 0, keptCount: 0, droppedCount: 0, dropped: [], overview: { totalTriangles: 0, usePlaceholderBoxes: false }, warnings: [] },
    warnings: droppedCustomItems.map((d) => d.warning),
    rails: railTracks.map((t) => t.pts),
    railTracks,
    // Template-engine specific surface & geometry metadata read by build.js & quality gate
    templateMode: true,
    customTemplateMode: Boolean(customTpl),
    droppedTemplateItems: droppedCustomItems,
    skeletonId: skeleton.id,
    sizeTier: skeleton.sizeTier ?? (spec.size <= 1.35 ? "small" : spec.size <= 1.95 ? "medium" : "large"),
    templateGround: skeleton.ground,
    effectiveGround,
    innerGround: skeleton.innerGround ?? null,
    innerPoly: level >= 3 ? innerPolyWorld : null,
    surfacePatches,
    zoneGroundPatches,
    customWater,
    canal: canalWorld,
    templateReport,
    designedSpaces,
  };

  // ---- 15. Reachability repair pass (ensures every door, dock, station & leisure is walkable from plaza)
  const start = loop[0];
  const fineWalkCheck = (to) => {
    const rt = findRoute(L, start, [to[0], to[1]], [], []);
    if (!rt) return { ok: false, ref: [to[0], to[1]] };
    let x = start[0], z = start[1];
    for (const [nx, nz] of rt) {
      const n = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / 0.0015));
      for (let i = 1; i <= n; i++) {
        const px = x + ((nx - x) * i) / n, pz = z + ((nz - z) * i) / n;
        if (Math.hypot(px - to[0], pz - to[1]) < 0.006) continue;
        if (spotProblem(L, px, pz)) return { ok: false, ref: [px, pz] };
      }
      x = nx; z = nz;
    }
    return { ok: true, ref: null };
  };
  const fineWalkable = (to) => fineWalkCheck(to).ok;
  {
    const CORE_ST = new Set(["site", "machine", "desk"]);
    const doorAndDock = [
      ...(dockSpots.length ? [dockSpots[dockSpots.length - 1]] : []),
      ...houses.map((h) => h.door),
    ];
    const coreStTargets = stations.filter((st) => CORE_ST.has(st.kind)).flatMap((st) => st.slots);
    const optSt = stations.filter((st) => !CORE_ST.has(st.kind)).flatMap((st) => st.slots);
    const targets = [...doorAndDock, ...coreStTargets, ...optSt];
    for (const [ti, t] of targets.entries()) {
      if (ti % 4 === 3) yield "t-repair";
      const isDoor = ti < doorAndDock.length;
      const isCoreSt = ti >= doorAndDock.length && ti < doorAndDock.length + coreStTargets.length;
      for (let guard = 0; guard < 14; guard++) {
        const chk = fineWalkCheck(t);
        if (chk.ok) break;
        const [rx, rz] = chk.ref;
        const sdx = rx - start[0], sdz = rz - start[1], sl2 = sdx * sdx + sdz * sdz || 1e-9;
        const segDist = (ox, oz) => {
          const u = clamp(((ox - start[0]) * sdx + (oz - start[1]) * sdz) / sl2, 0, 1);
          return Math.hypot(start[0] + sdx * u - ox, start[1] + sdz * u - oz);
        };
        let best = -1, bestScore = Infinity;
        // NEVER remove unlocked INFRA kinds (except lamp & duplicate stalls), houses, core stations, or canal!
        const fixedK = new Set([
          "house", "station", "pole", "fountain", "crane", "extra", "canal",
          "campfire", "well", "pen", "garden", "stall", "windmill", "clockTower", "tallTower", "lighthouse",
        ]);
        const passes = isDoor ? [0, 1, 5, 3, 4, 2] : isCoreSt ? [0, 1, 5, 3] : [0, 1];
        const workSet = new Set(works);
        const searchScopes = isDoor ? [1, 2.5] : [1];
        scopeLoop: for (const sc of searchScopes) {
          for (const pass of passes) {
            const maxCorridor = ((pass === 0 || pass === 1) ? 0.045 : 0.085) * sc;
            const maxTarget = ((pass === 0 || pass === 1) ? 0.065 : 0.14) * sc;
            L.obstacles.forEach((o, i) => {
              if (pass === 5) {
                const isOptSt = o.kind === "station" && !CORE_ST.has(o.station) && !workSet.has(o.station);
                const isDupStall = o.kind === "stall" && L.props.filter((p) => p.kind === "stall").length > 1;
                if (!isOptSt && !isDupStall) return;
              } else {
                if (fixedK.has(o.kind)) return;
                if (pass === 0 && o.kind !== "tree") return;
                if (pass === 1 && (o.kind !== "lamp" || L.props.filter((p) => p.kind === "lamp").length <= 1)) return;
                if (pass === 2 && !o.filler?.wallPiece) return;
                if (pass === 3 && o.kind !== "leisure") return;
                if (pass === 4 && (o.filler?.wallPiece || o.filler?.landmark || o.filler?.fromTemplate)) return;
              }
              const sd = segDist(o.x, o.z) - o.rad;
              const td = Math.hypot(o.x - rx, o.z - rz) - o.rad;
              if (sd > maxCorridor && td > maxTarget) return;
              const score = Math.min(sd * 1.1, td);
              if (score < bestScore) { bestScore = score; best = i; }
            });
            if (best >= 0) break scopeLoop;
          }
        }
        // Final door-rescue pass: if a level-unlocked infra prop (garden/windmill/tallTower/pen/stall/clockTower)
        // sealed off a house door on a tiny island, relocate that prop to a clear open spot instead of leaving the door trapped!
        if (best < 0 && isDoor) {
          const movableInfra = new Set(["garden", "windmill", "tallTower", "pen", "stall", "clockTower", "well", "campfire"]);
          let blkIdx = -1, blkD = 0.08;
          L.obstacles.forEach((o, i) => {
            if (!movableInfra.has(o.kind)) return;
            const d = Math.min(segDist(o.x, o.z) - o.rad, Math.hypot(o.x - rx, o.z - rz) - o.rad);
            if (d < blkD) { blkD = d; blkIdx = i; }
          });
          if (blkIdx >= 0) {
            const o = L.obstacles[blkIdx];
            const propObj = L.props.find((p) => !p.hidden && p.kind === o.kind && Math.abs(p.x - o.x) < 1e-9 && Math.abs(p.z - o.z) < 1e-9);
            const oldX = o.x, oldZ = o.z;
            L.obstacles.splice(blkIdx, 1);
            L.nodes.push([oldX, oldZ]);
            // Try placing the prop cleanly elsewhere (shrinking slightly if tiny island)
            let moved = false;
            if (propObj) {
              for (const rScale of [1, 0.72, 0.55]) {
                const nr = Math.max(0.008, o.rad * rScale);
                for (let k = 0; k < 240; k++) {
                  const a = dockA + 1.1 + k * 2.399963;
                  const rr = edge(a) * (0.25 + 0.66 * ((k * 0.618034) % 1));
                  const nx = Math.cos(a) * rr, nz = Math.sin(a) * rr;
                  if (Math.hypot(nx - oldX, nz - oldZ) < 0.045) continue;
                  if (!inside(nx, nz, nr + 0.004) || !pondClear(nx, nz, nr + 0.005)) continue;
                  if (Math.hypot(nx, nz) < loopR + nr + BODY_R + 0.008) continue;
                  if (dockOff(nx, nz) < dockW / 2 + nr + 0.008) continue;
                  if (L.obstacles.some((q) => Math.hypot(nx - q.x, nz - q.z) < q.rad + nr + BODY_R * 2.0)) continue;
                  if (houses.some((h) => Math.hypot(h.door[0] - nx, h.door[1] - nz) < nr + BODY_R + 0.014)) continue;
                  if (doorWays.some(([dx, dz]) => Math.hypot(dx - nx, dz - nz) < nr + BODY_R + 0.010)) continue;
                  propObj.x = nx; propObj.z = nz; propObj.rad = nr;
                  if (propObj.w) propObj.w *= rScale;
                  if (propObj.d) propObj.d *= rScale;
                  L.obstacles.push({ kind: o.kind, x: nx, z: nz, rad: nr });
                  moved = true;
                  break;
                }
                if (moved) break;
              }
              if (!moved) L.props = L.props.filter((p) => p !== propObj);
            }
            L.vis = null;
            continue;
          }
          break;
        }
        if (best < 0) break;
        const o = L.obstacles[best];
        const freed = [];
        if (o.kind === "station") {
          const stObj = stations.find((st) => st.kind === o.station);
          if (stObj) {
            for (const b of stObj.blocks) freed.push([b.x, b.z]);
            stations.splice(stations.indexOf(stObj), 1);
            L.obstacles = L.obstacles.filter((q) => !(q.kind === "station" && q.station === stObj.kind));
          } else {
            freed.push([o.x, o.z]);
            L.obstacles.splice(best, 1);
          }
        } else if (o.filler) {
          freed.push([o.filler.x, o.filler.z], [o.x, o.z]);
          L.obstacles = L.obstacles.filter((q) => q.filler !== o.filler);
          L.fillers = L.fillers.filter((f) => f !== o.filler);
        } else if (o.leisure) {
          freed.push([o.x, o.z]);
          L.obstacles = L.obstacles.filter((q) => q.leisure !== o.leisure);
          L.leisure = L.leisure.filter((g) => g !== o.leisure);
        } else {
          freed.push([o.x, o.z]);
          L.obstacles.splice(best, 1);
          const keepItem = (q) => !(Math.abs(q.x - o.x) < 1e-9 && Math.abs(q.z - o.z) < 1e-9);
          L.trees = L.trees.filter(keepItem);
          L.props = L.props.filter(keepItem);
        }
        for (const [fx2, fz2] of freed) {
          if (L.obstacles.every((q) => Math.hypot(fx2 - q.x, fz2 - q.z) > q.rad + BODY_R * 0.96)
            && inside(fx2, fz2, 0.004) && pondClear(fx2, fz2, BODY_R * 0.96)) {
            L.nodes.push([fx2, fz2]);
          }
        }
        L.vis = null;
      }
    }
  }

  // Drop unreachable stations or leisure
  for (const st of [...stations]) {
    if (st.slots.every((s) => !spotProblem(L, s[0], s[1]) && fineWalkable(s))) continue;
    stations.splice(stations.indexOf(st), 1);
    L.obstacles = L.obstacles.filter((o) => !(o.kind === "station" && st.blocks.some((b) => b.x === o.x && b.z === o.z)));
    L.vis = null;
  }
  for (const kind of Object.keys(STATION_DEFS)) L.spots[kind] = stations.find((st) => st.kind === kind)?.slots ?? [];
  for (const g of [...L.leisure]) {
    if (g.slots.every((s) => !spotProblem(L, s[0], s[1]) && fineWalkable(s))) continue;
    L.leisure.splice(L.leisure.indexOf(g), 1);
    L.obstacles = L.obstacles.filter((o) => o.leisure !== g);
    L.vis = null;
  }
  for (const k of ["shore", "sit", "workshop"]) {
    L.spots[k] = L.spots[k].filter((s) => !spotProblem(L, s[0], s[1]) && fineWalkable(s));
  }
  addLeisureSpots(L, [...ordinary, ...stations.flatMap((st) => st.slots)]);
  const reach = (q) => fineWalkable(q);
  const byHouse = (q) => L.obstacles.some((o) => o.kind === "house" && Math.hypot(o.x - q[0], o.z - q[1]) < o.rad + BODY_R);
  const bad = (q) => spotProblem(L, q[0], q[1]) || byHouse(q) || !reach(q);
  for (const k of ["cheer", "tree"]) {
    if (L.spots[k].some(bad)) L.spots[k] = L.spots[k].filter((q) => !bad(q));
  }
  L.chatPairs = L.chatPairs.filter(([a2, b2]) => reach(a2) && reach(b2));
  return L;
}

/**
 * One island's geometry in the style-D look (docs/M3b-world.md §1, §6), island-local:
 *   detail  toon (terrain, homes, props, stations, trees: one merged geometry), hull (outlines), lines
 *           (creases), glass (windows, lamps), cards (leaf cards, tufts, flowers)
 *   low     the overview LOD: a coarse terrain, plain homes, round trees, the tall props, the windows
 *   shore   the shore water rings (the ocean's shallows, foam and wave lines around this island's land)
 *   mask    paints the ground mask (paths, plaza, yard, soil) into the planet's atlas
 * plus where chimneys smoke, windows and lamps glow, doors open, the flag stands.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, PlaneGeometry, SphereGeometry, Vector3 } from "three";
import { MAT, T, TAU, biomeIndex, clamp01, hullOf, lathe, lumpy, mergeParts, mk, paint, paveIndex, surfaceMat, tag, triCount } from "./geo.js";
import { makeKit, inkOf } from "./kit.js";
import { HOUSE_STYLES, LOW_HOMES, houseStyleFn, lowTent } from "./houses.js";
import { SKIRT, coastRings, flatPolygon, pondContour, topContour } from "./terrain.js";
import {
  boardwalk, boulder, bridge, cardGeometry, dock, mound, tree,
} from "./props.js";
import { bigSakura, bonfire, flowerfield, gearTower, hotspring, jetty, snowman, stoneLantern, torii } from "./extras.js";
import { buildStation, workHelpers } from "./stations.js";
import { archBridge, gardenPool, lanternPost, lotus, moonGate, pagoda, pavilion, redLanterns } from "./guofeng.js";
import { conveyor, outcrop, relayTower } from "./outpost.js";
import { EXTRA_MODELS, infraFor } from "./infra.js";
import { COAST, COAST_OF_LOOK } from "./coast.js";
import { angleDiff, clamp, mulberry32 } from "./util.js";
import { BODY_R } from "./scale.js";
import { makeBend } from "./bend.js";
import { polyDist } from "./plan.js";
import { roadTierOf } from "./zoning.js";
import { buildVignette } from "./vignettes.js";

/** styles whose specialty buildings have flat roofs (the overview block gets a flat one) */
const FLAT_WORKS = new Set(["cyberpunk", "outpost", "research"]);

const C = (hex) => new Color(hex);
const TUFTS = {
  meadow: [0x3f8f4e, 0x9fd46a], forest: [0x2f7f44, 0x7fc25e], sakura: [0x4f9a4e, 0xa9d96e], autumn: [0x8f8f3c, 0xd9c35a],
  tropical: [0x2f9f52, 0x9be873], snow: [0xc9d8e6, 0xffffff], oasis: [0x9a9a4a, 0xd8cf7a],
  jiangnan: [0x3f8f4e, 0x9fd46a], highland: [0x6f7f44, 0xb4bd7a], city: [0x3f8f4e, 0x8fcf6a],
};
const FLOWERS = {
  meadow: [0xffffff, 0xffe27a, 0xff9cc0, 0xa9d8ff, 0xffb37a], forest: [0xffffff, 0xb9a6ff, 0xffe27a], sakura: [0xffd6e6, 0xffffff, 0xff9cc0],
  autumn: [0xffb347, 0xff7f50, 0xffe27a], tropical: [0xff5a7a, 0xffc83d, 0xff8fb1, 0xffffff], snow: [0xffffff, 0xd6ecff], oasis: [0xffc83d, 0xff8a5c],
  jiangnan: [0xffffff, 0xffc2d8, 0xffe27a], highland: [0xb58fd6, 0xffffff, 0xe6d27a], city: [0xff5cb8, 0x5ce6ff, 0xffe27a],
};

/** Local (house frame) → island. */
const rotY = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

const _tintColor = new Color();
const _tintHsl = { h: 0, s: 0, l: 0 };
function shiftHex(hex, dH, dS, dL) {
  _tintColor.set(hex);
  _tintColor.getHSL(_tintHsl);
  _tintColor.setHSL((_tintHsl.h + dH + 1) % 1, clamp01(_tintHsl.s + dS), clamp01(_tintHsl.l + dL));
  return _tintColor.getHex();
}
function parseDoorColor(col) {
  if (typeof col === "number" && Number.isFinite(col)) return col;
  if (typeof col === "string" && /^#[\da-f]{6}$/i.test(col)) return parseInt(col.slice(1), 16);
  return 0x3b2a1e;
}

export function buildIsland(isl, L) { return runSteps(buildSteps(isl, L)); }
const runSteps = (it) => { for (;;) { const r = it.next(); if (r.done) return r.value; } };

/** buildIsland in steps (the engine builds islands across frames): yields between the costly parts. */
export function* buildSteps(isl, L) {
  if (L.kind === "raft") return buildRaft(L);
  const S = L.S, spec = L.spec, shape = L.shape, gY = L.groundY;
  const seaY = shape.seaY;
  const biomeK = 16 * biomeIndex(spec.biome);
  // (the walkable top also says how this island paves its paths: its style's, geo.js PAVINGS)
  const snow = spec.biome === "snow";
  const effGround = spec.groundOverride ?? L.effectiveGround ?? L.templateGround;
  const useSurfaceGround = !!(effGround && effGround !== "grass" && !snow && (L.templateMode || spec.groundOverride || L.effectiveGround));
  const roadMarkings = spec.roadMarkings ?? "auto";
  const roadPaveLook = roadMarkings === "cobble" ? "cobble"
    : roadMarkings === "brick" ? "brick"
    : roadMarkings === "dashed" ? "asphalt"
    : roadMarkings === "neon" ? "cyberpunk"
    : roadMarkings === "none" ? (spec.look === "cyberpunk" ? "asphalt" : spec.look)
    : spec.look;
  const topMat = useSurfaceGround
    ? surfaceMat(effGround, biomeK)
    : MAT.grass + biomeK + 256 * paveIndex(roadPaveLook);
  const coastBiomeK = useSurfaceGround
    ? 16 * biomeIndex("city")
    : biomeK;
  const cityCourts = spec.biome === "city" && spec.look === "cyberpunk";
  const rnd = mulberry32((spec.seed ^ 0x7f4a7c15) >>> 0);
  // the island is modelled flat and bent onto the planet at the end (bend.js, M3b §12); points handed
  // to the engine (lamps, chimneys, doors, moving parts) are bent here, with the object they belong to
  const bend = makeBend(L.R);
  /** a point of the object standing at (ax, ay, az), bent with it; ax null: the point on its own */
  const bp = (p, ax = null, az = 0, ay = gY) => bend.point(p, ax == null ? null : [ax, ay, az]);
  const tiltOf = (ax, az) => bend.quat([ax, 0, az]).toArray();
  /** a mover / emitter record { x, y, z, yaw? } of the object at "at" ({ x, z }), bent with it */
  const onPlanet = (m, at, ay = gY) => { const [x, y, z] = bp([m.x, m.y, m.z], at.x, at.z, ay); return { ...m, x, y, z, tilt: tiltOf(at.x, at.z) }; };
  const out = { toon: [], hull: [], lines: [], glass: [] };
  const lowOut = { toon: [], glass: [] };
  const kit = makeKit(out), lowKit = makeKit({ toon: lowOut.toon, glass: lowOut.glass });
  const cardList = [];
  const glowPts = [], chimneys = [], doors = [];
  /** moving parts (windmill sails, gears, balloons, airships, boats), smoke from work chimneys, hot-spring steam */
  const movers = [], stacks = [], steam = [];
  const pinCards = (c0, x, y, z) => pinCardsIn(cardList, c0, x, y, z);
  /** a point in a prop's frame → island-local { x, y, z } (y from the ground) */
  const placeLocal = (p, [lx, ly, lz]) => { const [dx, dz] = rotY(lx, lz, p.yaw ?? 0); return { x: p.x + dx, y: gY + ly, z: p.z + dz, yaw: p.yaw ?? 0 }; };
  const emitToon = (geo, hex, mat = MAT.plain, uv = null, opt = {}, target = kit) => target.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) });
  const emitGlass = (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit);
  const half = shape.reach + 0.012;
  const maskUv = (x, z) => [(x / half + 1) / 2, (z / half + 1) / 2];

  // ---------------------------------------------------------------- terrain
  const perim = TAU * shape.maxEdge;
  const NA = clamp(Math.round(perim / 0.0065), 120, 240);
  const NL = clamp(Math.round(perim / 0.02), 48, 90);
  const holes = shape.pond ? [pondContour(shape.pond, 72, 0.0006)] : [];
  const holesLow = shape.pond ? [pondContour(shape.pond, 24, 0.0006)] : [];
  const terrain = [];
  terrain.push(flatPolygon(topContour(shape.edge, NA), holes, gY, topMat, maskUv, 0.03));
  terrain.push(...coastRings({ edge: shape.edge, prof: shape.prof, lipH: shape.lipH, groundY: gY, NA, low: false, biomeK: coastBiomeK, rampW: shape.rampW, seaY }));
  lowOut.toon.push(flatPolygon(topContour(shape.edge, NL), holesLow, gY, topMat, maskUv, 0.09));
  lowOut.toon.push(...coastRings({ edge: shape.edge, prof: shape.prof, lipH: shape.lipH, groundY: gY, NA: NL, low: true, biomeK: coastBiomeK, rampW: shape.rampW, seaY }));
  for (const q of shape.islets) {
    const c = [q.x, q.z];
    const n = clamp(Math.round((TAU * q.r) / 0.005), 40, 96);
    terrain.push(flatPolygon(topContour(q.edge, n, c), [], gY, topMat, maskUv, 0.03));
    terrain.push(...coastRings({ edge: q.edge, prof: q.prof, lipH: q.lipH, groundY: gY, NA: n, low: false, biomeK: coastBiomeK, centre: c, seaY }));
    lowOut.toon.push(flatPolygon(topContour(q.edge, 20, c), [], gY, topMat, maskUv, 0.09));
    lowOut.toon.push(...coastRings({ edge: q.edge, prof: q.prof, lipH: q.lipH, groundY: gY, NA: 20, low: true, biomeK: coastBiomeK, centre: c, seaY }));
  }
  {
    // one outline round the whole landmass, from the coarse terrain (an outline only shows at the silhouette)
    const coarse = [...coastRings({ edge: shape.edge, prof: shape.prof, lipH: shape.lipH, groundY: gY, NA: Math.round(NA / 2), low: true, biomeK: coastBiomeK, rampW: shape.rampW, seaY })];
    for (const q of shape.islets) coastRings({ edge: q.edge, prof: q.prof, lipH: q.lipH, groundY: gY, NA: 32, low: true, biomeK: coastBiomeK, centre: [q.x, q.z], seaY }).forEach((g) => coarse.push(g));
    const pos = mergeParts(coarse.map((g) => { const h = new BufferGeometry(); h.setAttribute("position", g.attributes.position.clone()); h.setIndex(g.index.clone()); g.dispose(); return h; }));
    out.hull.push(hullOf(pos, inkOf(snow ? 0x9aaabd : 0x8a7a6a), 1));
    pos.dispose();
  }
  out.toon.push(...terrain);
  const extraGroundPatches = [];
  if (useSurfaceGround && !L.templateMode) {
    const roadSurf = roadMarkings === "cobble" ? "cobble"
      : roadMarkings === "brick" ? "brick"
      : (roadMarkings === "dashed" || roadMarkings === "neon") ? "asphalt"
      : effGround === "asphalt" ? "concrete" : "asphalt";
    const plazaSurf = effGround === "flagstone" ? "cobble" : "flagstone";
    if (L.plazaR > 0) extraGroundPatches.push({ kind: "disc", x: 0, z: 0, r: L.plazaR, surface: plazaSurf, layer: 3 });
    for (const st of L.streets ?? []) {
      if (st.plaza || !st.pts || st.pts.length < 2) continue;
      const paint = L.ground?.stone?.find((s) => s.pts === st.pts);
      extraGroundPatches.push({ kind: "ribbon", pts: st.pts, w: paint?.w ?? (st.w ?? 0.036) * 0.5, surface: st.surface ?? roadSurf, layer: 4 });
    }
  }
  const seenPatches = new Set();
  const allSurfacePatches = [];
  for (const sp of [
    ...(L.templateMode ? (L.surfacePatches ?? []) : []),
    ...extraGroundPatches,
    ...(L.zoneGroundPatches ?? []),
  ]) {
    if (!sp || seenPatches.has(sp)) continue;
    seenPatches.add(sp);
    allSurfacePatches.push(sp);
  }
  if (allSurfacePatches.length) buildSurfacePatches(out.toon, lowOut.toon, L, biomeK, allSurfacePatches);
  const canalInCustom = L.canal && L.customWater?.some((cw) => cw.pts === L.canal.pts);
  if (L.canal && !canalInCustom) buildCanal(out.toon, lowOut.toon, kit, L, snow);
  if (L.customWater?.length) {
    for (const cw of L.customWater) buildCustomWater(out.toon, lowOut.toon, kit, lowKit, cw, L, snow);
  }
  const shouldMarkRoads = roadMarkings === "dashed" || roadMarkings === "neon"
    || (roadMarkings === "auto" && (L.plan?.roadStyle?.laneLines || spec.look === "cyberpunk"));
  if (shouldMarkRoads) {
    paintRoadMarkings(out.toon, L, { mode: roadMarkings, raised: L.templateMode || useSurfaceGround });
  }
  yield "b89";

  // the pond: banks, water with lily pads, a little bridge across it
  if (shape.pond) {
    const P = shape.pond;
    const c = Math.cos(P.yaw), s = Math.sin(P.yaw);
    const ell = (t, grow, y) => { const kk = P.k(t); const lx = Math.cos(t) * (P.rx * kk + grow), lz = Math.sin(t) * (P.rz * kk + grow); return [P.x + lx * c + lz * s, y, P.z - lx * s + lz * c]; };
    const bank = lathe([
      { p: (a) => ell(-a, 0.0006, gY) },
      { p: (a) => ell(-a, -0.0012, gY - 0.0016), c: (a, o) => o.setRGB(0.82, 0.82, 0.82) },
      { p: (a) => ell(-a, -0.0022, P.waterY + 0.0015), c: (a, o) => o.setRGB(0.6, 0.6, 0.6) },
      { p: (a) => ell(-a, -0.004, P.waterY - 0.004), c: (a, o) => o.setRGB(0.5, 0.5, 0.5) },
    ], 72, MAT.lip + biomeK);
    out.toon.push(bank);
    const water = lathe([0, 0.3, 0.55, 0.8, 1].map((f) => ({ p: (a) => { const q = ell(a, -0.0028, P.waterY); return [P.x + (q[0] - P.x) * f, P.waterY, P.z + (q[2] - P.z) * f]; }, uv: () => [1 - f, 0] })), 72, MAT.pond);
    out.toon.push(water);
    lowOut.toon.push(lathe([0, 1].map((f) => ({ p: (a) => { const q = ell(a, -0.0028, P.waterY); return [P.x + (q[0] - P.x) * f, P.waterY, P.z + (q[2] - P.z) * f]; }, uv: () => [1 - f, 0] })), 24, MAT.pond));
    if (spec.biome === "jiangnan") {
      // a lotus pond: big leaves, pink flowers
      lotus(kit, rnd, 14, (t, f) => { const q = ell(t, -0.003, P.waterY); return [P.x + (q[0] - P.x) * f, P.waterY, P.z + (q[2] - P.z) * f]; });
      kit.flush();
    } else for (let i = 0; i < 6; i++) {
      const t = rnd() * TAU, f = 0.45 + rnd() * 0.4;
      const q = ell(t, -0.003, P.waterY);
      const r = 0.0035 + rnd() * 0.002;
      out.toon.push(mk(T(new BoxGeometry(r * 2, 0.0005, r * 2), { yaw: rnd() * 6, x: P.x + (q[0] - P.x) * f, y: P.waterY + 0.0004, z: P.z + (q[2] - P.z) * f }), 0x4f9e45, MAT.leaf));
    }
    // the bridge over the narrow way, bank to bank: planks, or a stone arch (石拱桥, M3b §12)
    const t0 = Math.PI / 2;
    const a = ell(t0, 0.009, gY), b = ell(t0 + Math.PI, 0.009, gY);
    if ((L.extras ?? []).some((x) => x.kind === "archBridge")) {
      archBridge(kit, [a[0], a[2]], [b[0], b[2]], { y: gY, waterY: P.waterY, width: 0.02 });
      kit.flush();
      archBridge(lowKit, [a[0], a[2]], [b[0], b[2]], { y: gY, waterY: P.waterY, width: 0.02, low: true });
      lowKit.flush();
    } else {
      bridge(kit, [a[0], a[2]], [b[0], b[2]], { y: gY, width: 0.022, bottomAt: () => P.waterY - 0.004, S, arch: 0.007 });
      kit.flush();
    }
  }

  // hills: grassy mounds
  for (const m of L.mounds ?? []) {
    const g = mound(m.rad, m.h, biomeK);
    g.translate(m.x, gY, m.z);
    out.toon.push(g);
    out.hull.push(hullOf(g, inkOf(0x4b9a55), 0.8));
    // a lone tree or a rock on the bigger hills: they read as hills from afar
    const topY = gY + m.h - 0.0035;
    if (m.top === "tree") {
      const t = { x: m.x, z: m.z, s: 0.85 + rnd() * 0.2, kind: spec.biome === "snow" || spec.biome === "forest" ? "pine" : spec.biome === "tropical" || spec.biome === "oasis" ? "palm" : "round" };
      const c0 = cardList.length;
      tree(kit, cardList, rnd, t, { S, groundY: topY, biome: spec.biome });
      pinCards(c0, m.x, topY, m.z);
      kit.flush(m.x, topY, m.z);
      tree(lowKit, null, rnd, t, { S, groundY: topY, biome: spec.biome, low: true });
      lowKit.flush(m.x, topY, m.z);
    } else if (m.top === "rock") {
      const r = 0.006 + rnd() * 0.004;
      boulder(kit, rnd, r, { rock: true });
      kit.flush(m.x, topY + r * 0.2, m.z, rnd() * TAU);
    }
    const gl = mound(m.rad, m.h, biomeK, 10, true);
    gl.translate(m.x, gY, m.z);
    lowOut.toon.push(gl);
  }

  // ---------------------------------------------------------------- the dock and rocks
  {
    const a = L.dockA, prof = shape.prof;
    const groundAt = (d) => {
      const e = shape.edge(a), f = prof.footR(a), w = prof.waterR(a);
      if (d <= e) return gY;
      if (d <= f) return prof.yTop(a) + (prof.yFoot(a) - prof.yTop(a)) * clamp01((d - e) / (f - e));
      if (d <= w) return prof.yFoot(a) + (seaY(w) - prof.yFoot(a)) * clamp01((d - f) / (w - f));
      return seaY(d) - 0.01;
    };
    const lp = dock(kit, rnd, { from: L.dock.from, to: L.dock.to, width: L.dock.width, groundY: gY, groundAt, seaAt: seaY, big: L.dock.big, S });
    const yaw = Math.atan2(Math.cos(a), Math.sin(a));
    kit.flush(0, 0, 0, yaw);
    const [lx, lz] = rotY(lp[0], lp[2], yaw);
    glowPts.push(bp([lx, lp[1], lz]));
    // low: one deck
    lowKit.box(L.dock.width, 0.003, L.dock.to - L.dock.from, { y: gY - 0.0008, z: (L.dock.from + L.dock.to) / 2 }, 0xd9ae7a, MAT.wood);
    lowKit.flush(0, 0, 0, yaw);
  }
  const seaRocks = [];
  {
    const prof = shape.prof;
    const nB = Math.round(4 + perim * 6);
    for (let n = 0, tries = 0; n < nB && tries < nB * 12; tries++) {
      const a = rnd() * TAU;
      if (Math.abs(angleDiff(a, L.dockA)) < 0.4) continue;
      if (shape.islets.some((q) => Math.abs(angleDiff(a, q.a)) < 0.3)) continue;
      const inSea = n % 3 === 0;
      const rho = inSea ? prof.waterR(a) + 0.003 + rnd() * 0.008 : prof.footR(a) + 0.001 + rnd() * 0.004;
      if (inSea && rho + 0.012 > shape.room) continue;
      const rad = inSea ? 0.0045 + rnd() * 0.004 : 0.004 + rnd() * 0.0035;
      const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
      if (seaRocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 0.02)) continue;
      boulder(kit, rnd, rad);
      const base = inSea ? seaY(rho) : Math.max(seaY(rho), prof.yFoot(a) - 0.001);
      kit.flush(x, base + rad * 0.25, z, rnd() * TAU);
      seaRocks.push([x, z, rad]);
      n++;
    }
    // big rocks leaning on the cliff foot (painted as strata)
    const nR = Math.round(3 + perim * 4);
    for (let n = 0, tries = 0; n < nR && tries < nR * 12; tries++) {
      const a = rnd() * TAU;
      if (Math.abs(angleDiff(a, L.dockA)) < 0.4 || shape.rampW(a) > 0.4) continue;
      if (prof.cliffH(a) < 0.012) continue;
      const rho = prof.footR(a) - 0.001;
      const x = Math.cos(a) * rho, z = Math.sin(a) * rho;
      if (seaRocks.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 0.02)) continue;
      const rad = Math.min(0.02, 0.008 + rnd() * 0.008 + prof.cliffH(a) * 0.08);
      boulder(kit, rnd, rad, { rock: true });
      kit.flush(x, prof.yFoot(a) + rad * 0.25, z, -a - Math.PI / 2);
      seaRocks.push([x, z, rad * 0.6]);
      n++;
    }
  }

  yield "b186";
  // ---------------------------------------------------------------- islet bridges
  for (const q of shape.islets) {
    const a = q.a;
    const e = shape.edge(a);
    const p0 = [Math.cos(a) * (e - 0.008), Math.sin(a) * (e - 0.008)];
    const back = Math.atan2(-q.z, -q.x);
    const ei = q.edge(back);
    const p1 = [q.x + Math.cos(back) * (ei - 0.006), q.z + Math.sin(back) * (ei - 0.006)];
    bridge(kit, p0, p1, { y: gY, width: q.light ? 0.024 : 0.02, bottomAt: (x, z) => seaY(Math.hypot(x, z)), stone: !!q.light, S, arch: q.light ? 0.008 : 0.004 });
    kit.flush();
    q.bridge = [p0, p1];
    lowKit.box(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.003, 0.02, { yaw: Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) + Math.PI / 2, x: (p0[0] + p1[0]) / 2, y: gY, z: (p0[1] + p1[1]) / 2 }, q.light ? 0xe3dbe9 : 0xd9ae7a, MAT.wood);
    lowKit.flush();
    if (q.light) {
      // (the lighthouse in the island's style: infra.js)
      const lh = infraFor(spec.look, "lighthouse");
      const ctx = (low) => ({ rnd: low ? mulberry32(spec.seed + 17) : rnd, pal: spec.pal, roofC: spec.pal.roof, accent: spec.pal.accent, low, snow, seed: spec.seed, p: { kind: "lighthouse", x: q.x, z: q.z, yaw: back }, reach: 0 });
      const r = lh(kit, S, ctx(false)) ?? {};
      kit.flush(q.x, gY, q.z, back + Math.PI / 2);
      if (r.light) glowPts.push(bp([q.x, gY + r.light[1], q.z], q.x, q.z));
      lh(lowKit, S, ctx(true));
      lowKit.flush(q.x, gY, q.z, back);
    } else {
      // a tree or two on the islet
      for (let k = 0; k < 1 + (q.r > 0.035 ? 1 : 0); k++) {
        const ta = rnd() * TAU, tr = q.r * 0.35 * k;
        const t = { x: q.x + Math.cos(ta) * tr, z: q.z + Math.sin(ta) * tr, s: 0.75 + rnd() * 0.3, kind: rnd() < 0.4 ? "pine" : "round" };
        const c0 = cardList.length;
        tree(kit, cardList, rnd, t, { S, groundY: gY, biome: spec.biome });
        pinCards(c0, t.x, gY, t.z);
        kit.flush(t.x, gY, t.z);
        tree(lowKit, null, rnd, t, { S, groundY: gY, biome: spec.biome, low: true });
        lowKit.flush(t.x, gY, t.z);
      }
    }
  }

  /** a model in millimetres (fillers.js, leisure.js, coast.js: the work helpers) standing at (x, y, z) turned by yaw, k × its size (optional kXZ for horizontal fit) */
  const buildMM = (x, y, z, yaw, fn, k = 1, target = kit, kXZ = k) => {
    const m = new Matrix4().makeRotationY(yaw).setPosition(x, y, z), sc = new Matrix4().makeScale(0.001 * kXZ, 0.001 * k, 0.001 * kXZ);
    fn(workHelpers(
      (geo, hex, mat, uv, opt) => { geo.applyMatrix4(sc).applyMatrix4(m); emitToon(geo, hex, mat, uv, opt, target); },
      (geo, hex, lit) => { geo.applyMatrix4(sc).applyMatrix4(m); target.glassGeo(geo, {}, hex, lit); },
      (px, py, pz) => { if (target === kit) { const v = new Vector3(px, py, pz).applyMatrix4(sc).applyMatrix4(m); stacks.push(bp([v.x, v.y, v.z], x, z)); } },
      1,
    ));
    target.pin(x, gY, z).flush();
  };
  /**
   * A model of the player's own (a blueprint's home, landmark or swapped building: docs/blueprint-api.md),
   * in millimetres like buildMM, k × its size, on the ground at (x, z). Built into a list first: one that
   * throws, builds nothing or builds something not finite is a plain block of its size { w, d, h } instead.
   */
  const buildUser = (x, z, yaw, k, fn, box, tintFn = null) => {
    const toon = [], glass = [], smoke = [];
    let ok = true;
    try {
      fn(workHelpers((...a) => toon.push(a), (...a) => glass.push(a), (...p) => smoke.push(p), 1));
    } catch { ok = false; }
    const finite = (geo) => { const p = geo?.attributes?.position?.array; if (!p) return false; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) return false; return true; };
    if (ok && toon.length + glass.length > 0 && [...toon, ...glass].every(([geo]) => finite(geo))) {
      const m = new Matrix4().makeRotationY(yaw).setPosition(x, gY, z), sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
      for (const [geo, hex, mat, uv, opt] of toon) { geo.applyMatrix4(sc).applyMatrix4(m); emitToon(geo, tintFn ? tintFn(hex) : hex, mat, uv, opt); }
      for (const [geo, hex, lit] of glass) { geo.applyMatrix4(sc).applyMatrix4(m); emitGlass(geo, hex, lit); }
      for (const [px, py, pz] of smoke) if ([px, py, pz].every(Number.isFinite)) { const v = new Vector3(px, py, pz).applyMatrix4(sc).applyMatrix4(m); stacks.push(bp([v.x, v.y, v.z], x, z)); }
      kit.pin(x, gY, z).flush();
      return true;
    }
    for (const [geo] of [...toon, ...glass]) geo?.dispose?.();
    kit.box(box.w, box.h, box.d, { y: box.h / 2 }, tintFn ? tintFn(spec.pal.wall) : spec.pal.wall, MAT.wall, (px, py, pz) => [px + pz, py], { lines: true });
    kit.flush(x, gY, z, yaw);
    return false;
  };

  // ---------------------------------------------------------------- homes
  const styleFn = houseStyleFn(spec.houseStyle, spec.look);
  for (const h of L.houses) {
    const hr = mulberry32((spec.seed + h.i * 7919) >>> 0);
    if (h.custom) {
      // a blueprint's own home (islands.js: fitted to the home's footprint, its front on the front wall):
      // real swinging door if c.door is provided, else invisible tent fallback; subtle per-house tint variation
      const c = h.custom;
      let houseTint = null;
      if (c.tint !== false) {
        const tr = mulberry32((spec.seed + h.i * 7919 + 0x9e3779b9) >>> 0);
        const dL = (tr() - 0.5) * 0.09;
        const dH = (tr() - 0.5) * 0.016;
        const dS = (tr() - 0.5) * 0.04;
        houseTint = (hex) => shiftHex(hex, dH, dS, dL);
      }
      buildUser(c.x, c.z, h.yaw, c.k, (P) => c.build(P, { rnd: hr, pal: spec.pal, snow, level: spec.level, variant: h.i, floors: h.floors, home: true }), c, houseTint);
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), fr = (c.d / 2) + 0.002;
      glowPts.push(bp([c.x + fx * fr, gY + c.h * 0.4, c.z + fz * fr], h.x, h.z));
      if (c.door && Array.isArray(c.door.pos) && c.door.pos.length === 3 && c.door.pos.every(Number.isFinite) && c.door.w > 0 && c.door.h > 0) {
        const s = 0.001 * c.k;
        const [dx, dz] = rotY(c.door.pos[0] * s, c.door.pos[2] * s, h.yaw);
        const dp = bp([c.x + dx, gY + c.door.pos[1] * s, c.z + dz], c.x, c.z);
        doors.push({
          house: h.i, x: dp[0], y: dp[1], z: dp[2], yaw: h.yaw, tilt: tiltOf(c.x, c.z),
          w: c.door.w * s, h: c.door.h * s, color: parseDoorColor(c.door.color),
          tent: false, arch: !!c.door.arch, top: c.h, custom: true,
        });
      } else {
        const dp = bp([h.x + fx * (h.d / 2), gY, h.z + fz * (h.d / 2)], h.x, h.z);
        doors.push({ house: h.i, x: dp[0], y: dp[1], z: dp[2], yaw: h.yaw, tilt: tiltOf(h.x, h.z), w: 0, h: 0, color: null, tent: true, arch: false, top: c.h, custom: true });
      }
      lowKit.box(c.w, c.h, c.d, { y: c.h / 2 }, houseTint ? houseTint(spec.pal.wall) : spec.pal.wall, MAT.wall);
      lowKit.flush(c.x, gY, c.z, h.yaw);
      if (h.i % 3 === 2) yield "b235";
      continue;
    }
    const info = styleFn(kit, S, { floors: h.floors, pal: spec.pal, rnd: hr, w: h.w, d: h.d, snow, look: spec.look, variant: h.i, tower: h.tower, neon: h.neon });
    kit.flush(h.x, gY, h.z, h.yaw);
    const place = ([x, y, z]) => { const [dx, dz] = rotY(x, z, h.yaw); return bp([h.x + dx, gY + y, h.z + dz], h.x, h.z); };
    if (info.chimney) chimneys.push({ house: h.i, ...Object.fromEntries(["x", "y", "z"].map((k, i) => [k, place(info.chimney)[i]])) });
    glowPts.push(place(info.glow));
    const dp = place([0, 0, info.door.z]);
    doors.push({ house: h.i, x: dp[0], y: dp[1], z: dp[2], yaw: h.yaw, tilt: tiltOf(h.x, h.z), w: info.door.w, h: info.door.h, color: info.door.color, tent: !!info.door.tent, arch: !!info.door.arch, top: info.top });
    // low: the style's overview model
    const lh = { w: h.w, d: h.d, floors: h.floors, snow, variant: h.i, tower: h.tower, neon: h.neon };
    if (spec.houseStyle === "tent") lowTent(lowKit, S, lh, spec.pal, spec.look, info.top);
    else (LOW_HOMES[spec.houseStyle] ?? LOW_HOMES.cottage)(lowKit, S, lh, spec.pal, info.top);
    // (from afar a tall house is a little lower: near the planet's limb it stands out sideways, and a
    // town of towers would read as boxes lying on the sea; its roof keeps its shape. Cyberpunk towers
    // keep 1:1 overview height so low.toon stays aligned with detail.glass during medium-range LOD transitions.)
    lowKit.squash(spec.houseStyle === "cyberpunk" ? 1 : h.floors >= 4 ? 0.74 : h.floors === 3 ? 0.84 : 1);
    lowKit.flush(h.x, gY, h.z, h.yaw);
    if (h.i % 3 === 2) yield "b235";
  }
  yield "b237";

  // ---------------------------------------------------------------- non-residential city towers (cyberpunk core & commercial fill)
  for (const [ti, t] of (L.cityTowers ?? []).entries()) {
    const tr = mulberry32((spec.seed + (t.variant ?? ti) * 10007) >>> 0);
    const towerFn = HOUSE_STYLES[t.look ?? spec.look] ?? HOUSE_STYLES.cyberpunk;
    const lowTowerFn = LOW_HOMES[t.look ?? spec.look] ?? LOW_HOMES.cyberpunk;
    const info = towerFn(kit, S, {
      floors: t.floors, pal: spec.pal, rnd: tr, w: t.w, d: t.d, snow,
      look: t.look ?? spec.look, variant: t.variant ?? ti, tower: t.tower, neon: t.neon,
    });
    kit.flush(t.x, gY, t.z, t.yaw);
    if (info?.glow) {
      const [dx, dz] = rotY(info.glow[0], info.glow[2], t.yaw);
      glowPts.push(bp([t.x + dx, gY + info.glow[1], t.z + dz], t.x, t.z));
    }
    // Overview LOD uses the style's low model (no doors / no residents / no chimneys; 1:1 height so
    // low.toon aligns with detail.glass at medium camera distances).
    const lt = { w: t.w, d: t.d, floors: t.floors, snow, variant: t.variant ?? ti, tower: t.tower, neon: t.neon };
    lowTowerFn(lowKit, S, lt, spec.pal, info?.top ?? t.h);
    lowKit.flush(t.x, gY, t.z, t.yaw);
    if (ti % 4 === 3) yield "b-city-tower";
  }

  // ---------------------------------------------------------------- the style's own buildings (M4 §2)
  // fillers.js models them in millimetres, front +Z to the street, through the work helpers; a lot no
  // model fits gets a plain block in the island's colours (walls, a roof slab, a window per storey); a
  // blueprint's landmark or swapped building (f.build, k × its millimetres: islands.js) is the player's
  for (const [fi, f] of (L.fillers ?? []).entries()) {
    if (typeof f.build === "function") {
      buildUser(f.x, f.z, f.yaw, f.k ?? 1, (P) => f.build(P, { rnd: mulberry32((spec.seed + (f.lot + 1) * 104729) >>> 0), pal: spec.pal, snow, level: spec.level, variant: f.variant ?? fi }), f);
    } else if (f.model) {
      buildMM(f.x, gY, f.z, f.yaw, (P) => f.model.build(P, { rnd: mulberry32((spec.seed + (f.lot + 1) * 104729) >>> 0), pal: spec.pal, snow, level: spec.level, variant: f.variant ?? fi }), f.k ?? 1, kit, f.kXZ ?? f.k ?? 1);
    } else if (f.placeholder) {
      const col = f.placeholderMeta?.color ?? 0xd98a52;
      kit.box(f.w, f.h, f.d, { y: f.h / 2 }, col, MAT.plain, null, { lines: true, ink: 0x262133 });
      kit.flush(f.x, gY, f.z, f.yaw);
    } else {
      kit.box(f.w, f.h, f.d, { y: f.h / 2 }, spec.pal.wall, MAT.wall, (x, y, z) => [x + z, y], { lines: true });
      kit.box(f.w + 0.003, 0.0035, f.d + 0.003, { y: f.h + 0.0017 }, spec.pal.roof, MAT.roof);
      const n = Math.max(1, Math.min(8, Math.round(f.h / S.storey)));
      for (let k = 0; k < n; k++) kit.pane(f.w * 0.62, S.win.h, { y: Math.min(f.h - S.win.h, S.storey * (k + 0.55)), z: f.d / 2 + 0.0006 }, 0xa9c6d8, 1);
      kit.flush(f.x, gY, f.z, f.yaw);
    }
    if (f.model?.buildLow && !f.build) {
      buildMM(f.x, gY, f.z, f.yaw, (P) => f.model.buildLow(P, { pal: spec.pal, snow, variant: f.variant ?? fi, low: true }), f.k ?? 1, lowKit, f.kXZ ?? f.k ?? 1);
    } else {
      const lh = f.h * (f.h > 0.09 ? 0.8 : 1);
      lowKit.box(f.w * 0.92, lh, f.d * 0.92, { y: lh / 2 }, f.placeholder ? (f.placeholderMeta?.color ?? 0xd98a52) : spec.pal.wall, MAT.wall);
      lowKit.box(f.w * 0.96, 0.004, f.d * 0.96, { y: lh + 0.002 }, spec.pal.roof, MAT.roof);
      lowKit.flush(f.x, gY, f.z, f.yaw);
    }
    if (fi % 4 === 3) yield "b-filler";
  }

  // placements from outside the plan (layout opts.extraLots): their own build, in millimetres like a filler;
  // the player's (a blueprint's placements) through buildUser: one that throws is a plain block, not the island.
  // In overview LOD (lowKit), AI custom models are always drawn as lightweight 12-triangle placeholder boxes.
  for (const [ei, e] of (L.extraLots ?? []).entries()) {
    if (typeof e.build !== "function") continue;
    buildUser(e.x, e.z, e.yaw, 1, (P) => e.build(P, { rnd: mulberry32((spec.seed + (ei + 1) * 15485863) >>> 0), pal: spec.pal, snow, level: spec.level, variant: ei }), { w: e.w, d: e.d, h: e.h ?? Math.min(e.w, e.d) });
    const lh = (e.h ?? Math.min(e.w, e.d)) * ((e.h ?? 0) > 0.09 ? 0.8 : 1);
    lowKit.box(e.w * 0.92, lh, e.d * 0.92, { y: lh / 2 }, spec.pal.wall, MAT.wall);
    lowKit.flush(e.x, gY, e.z, e.yaw);
  }

  // ---------------------------------------------------------------- the style's own games (M4 §4, leisure.js)
  for (const [gi, g] of (L.leisure ?? []).entries()) {
    if (!g.entry?.build) continue;
    buildMM(g.x, gY, g.z, g.yaw, (P) => g.entry.build(P, { rnd: mulberry32((spec.seed + (gi + 1) * 7907) >>> 0), pal: spec.pal, snow, level: spec.level, variant: gi }));
  }

  // ---------------------------------------------------------------- Planner 2.0 street vignettes + custom recipe vignettes
  for (const [vi, v] of (L.vignettes ?? []).entries()) {
    if (v.custom && Array.isArray(v.parts)) {
      const vyaw = v.yaw ?? 0;
      for (const [pi, pt] of v.parts.entries()) {
        if (pt.pruned || !pt.model) continue;
        const [ox, oz] = rotY((pt.dx ?? 0) * 0.001, (pt.dz ?? 0) * 0.001, vyaw);
        const px = v.x + ox, pz = v.z + oz, pyaw = vyaw + (pt.yaw ?? 0);
        const m = pt.model;
        if (typeof m.build === "function") {
          const big = Math.max(m.w, m.d) * 0.001;
          const k = big > 0.03 ? 0.03 / big : 1;
          buildUser(px, pz, pyaw, k, (P) => m.build(P, { rnd: mulberry32((spec.seed + (vi + 1) * 4099 + pi * 97) >>> 0), pal: spec.pal, snow, level: spec.level, variant: vi + pi }), { w: m.w * 0.001 * k, d: m.d * 0.001 * k, h: m.h * 0.001 * k });
        } else if (m.model?.build) {
          const big = Math.max(m.w, m.d) * 0.001;
          const k = big > 0.03 ? 0.03 / big : 1;
          buildMM(px, gY, pz, pyaw, (P) => m.model.build(P, { rnd: mulberry32((spec.seed + (vi + 1) * 4099 + pi * 97) >>> 0), pal: spec.pal, snow, level: spec.level, variant: vi + pi }), k);
        }
      }
      continue;
    }
    const r = buildVignette(kit, S, v, { pal: spec.pal, snow, accent: spec.pal.accent });
    kit.flush(v.x, gY, v.z, v.yaw ?? 0);
    if (r?.light) {
      const [dx, dz] = rotY(r.light[0], r.light[2], v.yaw ?? 0);
      glowPts.push(bp([v.x + dx, gY + r.light[1], v.z + dz], v.x, v.z));
    }
  }

  // ---------------------------------------------------------------- the coast in the island's style (M4 §3, coast.js)
  // chord by chord along the top edge (plan.coast), the sea at y = 0, the bank up to the ground; joined
  // banks know the turn at each joint. Not in the overview: from afar the coast is the terrain's.
  {
    const segs = L.coast ?? [];
    const kind = COAST[L.coastKind] ? L.coastKind : COAST_OF_LOOK[spec.look];
    const piece = COAST[kind];
    const heading = (q) => Math.atan2(q.z1 - q.z0, q.x1 - q.x0);
    for (let k = 0; piece && k < segs.length; k++) {
      const q = segs[k], len = Math.hypot(q.x1 - q.x0, q.z1 - q.z0);
      if (len < 0.004) continue;
      const prev = segs[(k + segs.length - 1) % segs.length], next = segs[(k + 1) % segs.length];
      const joined = (a, b) => Math.hypot(a.x1 - b.x0, a.z1 - b.z0) < 1e-6;
      const startTurn = prev !== q && joined(prev, q) ? angleDiff(heading(q), heading(prev)) : 0;
      const endTurn = next !== q && joined(q, next) ? angleDiff(heading(next), heading(q)) : 0;
      const tx = (q.x1 - q.x0) / len, tz = (q.z1 - q.z0) / len;
      buildMM((q.x0 + q.x1) / 2, 0, (q.z0 + q.z1) / 2, Math.atan2(-tz, tx), (P) => piece.segment(P, {
        look: spec.look, biome: spec.biome, pal: spec.pal, snow, top: gY * 1000, variant: k, startTurn, endTurn, steps: !!q.steps,
      }, len * 1000));
      if (k % 12 === 11) yield "b-coast";
    }
  }

  // Rails: heavy timber-sleeper freight spurs (train) and flush streetcar grooves (tram)
  {
    const tracks = L.railTracks ?? (L.rails ?? []).map((pts) => ({ pts, kind: "train" }));
    const railBaseY = L.templateMode ? gY + 0.00124 : gY;
    for (const tr of tracks) {
      const pts = tr.pts;
      const isTram = tr.kind === "tram";
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 1e-6) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len, yaw = Math.atan2(tx, tz);
        if (!isTram) {
          for (let s = 0.006; s < len; s += 0.011) {
            kit.box(0.024, 0.0012, 0.0042, { x: ax + tx * s, y: railBaseY + 0.0006, z: az + tz * s, yaw }, 0x5c3f2b, MAT.wood, null, { hull: false });
          }
        }
        const gauge = isTram ? 0.0062 : 0.0072;
        const railCol = isTram ? 0xadb4be : 0x8d939c;
        const railH = isTram ? 0.0009 : 0.0016;
        const railY = isTram ? railBaseY + 0.00045 : railBaseY + 0.0018;
        for (let s = 0; s < len - 1e-6; s += 0.02) {
          const l2 = Math.min(0.02, len - s), cx = ax + tx * (s + l2 / 2), cz = az + tz * (s + l2 / 2);
          for (const side of [-1, 1]) {
            if (isTram) {
              kit.box(0.0022, 0.0004, l2, { x: cx - tz * side * gauge, y: railBaseY + 0.0002, z: cz + tx * side * gauge, yaw }, 0x262528, MAT.plain, null, { hull: false });
            }
            kit.box(0.0013, railH, l2, { x: cx - tz * side * gauge, y: railY, z: cz + tx * side * gauge, yaw }, railCol, MAT.plain, null, { hull: false });
          }
        }
      }
      kit.flush();
    }
  }

  // ---------------------------------------------------------------- level unlocks
  const roofC = spec.pal.roof, accent = spec.pal.accent;
  // (the Chinese extras on an island of another style keep a dark slate-teal tile)
  const cnRoof = spec.look === "chinese" ? spec.pal.roof : 0x34444e;
  let flagAt = [0, gY, 0];
  // (the level unlocks are built in the island's style: infra.js; extras that come with a style too)
  const INFRA_KINDS = new Set(["campfire", "well", "pen", "garden", "lamp", "stall", "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse"]);
  const infraCtx = (p, low) => ({
    rnd: low ? mulberry32(spec.seed + 17) : rnd, pal: spec.pal, roofC, accent, low, snow, seed: spec.seed, p,
    reach: p.kind === "crane" ? Math.max(0.04, shape.prof.waterR(Math.atan2(p.z, p.x)) - Math.hypot(p.x, p.z) + 0.01) : 0,
  });
  for (const p of L.props) {
    if (p.hidden || p.kind === "mound") continue;
    if (p.custom && (typeof p.custom.build === "function" || p.custom.model?.build)) {
      const m = p.custom;
      const targetSpan = Math.max(0.036, (p.rad ?? 0.02) * 2.4);
      const rawSpan = Math.max(m.w, m.d) * 0.001 || targetSpan;
      const k = Math.min(1, targetSpan / rawSpan);
      const cw = m.w * 0.001 * k, cd = m.d * 0.001 * k, ch = m.h * 0.001 * k;
      const fn = typeof m.build === "function" ? m.build : m.model.build;
      buildUser(p.x, p.z, p.yaw ?? 0, k, (P) => fn(P, { rnd, pal: spec.pal, snow, level: spec.level, variant: spec.seed & 0xff }), { w: cw, d: cd, h: ch });
      if (ch >= 0.025) {
        lowKit.box(cw * 0.9, ch * 0.85, cd * 0.9, { y: ch * 0.425 }, spec.pal.wall, MAT.wall);
        lowKit.flush(p.x, gY, p.z, p.yaw ?? 0);
      }
      continue;
    }
    let lp = null, tall = false, lowBuild = null;
    const effKind = p.custom?.infraKind ?? p.kind;
    if (effKind === "lamp" && spec.lampStyle === "none") continue;
    const infraLook = effKind === "lamp" && spec.lampStyle && spec.lampStyle !== "auto" ? spec.lampStyle : spec.look;
    const infra = INFRA_KINDS.has(effKind) ? infraFor(infraLook, effKind) : null;
    const xm = !infra ? EXTRA_MODELS[effKind] : null;
    if (infra || xm) {
      const r = (infra ?? xm.build)(kit, S, infraCtx(p, false)) ?? {};
      lp = r.light ?? null;
      tall = !!(r.tall ?? xm?.tall);
      if (p.kind === "fountain" && Number.isFinite(r.flagY)) flagAt = [0, gY + r.flagY, 0];
      if (r.hub) movers.push(onPlanet({ type: "sails", ...placeLocal(p, r.hub), speed: 0.55 + (spec.seed % 7) * 0.03, phase: rnd() * 6 }, p));
      for (const m of r.movers ?? []) movers.push(onPlanet({ ...m, ...placeLocal(p, [m.x, m.y, m.z]), yaw: (p.yaw ?? 0) + (m.yaw ?? 0) }, p));
      if (tall) lowBuild = infra ? () => infra(lowKit, S, infraCtx(p, true)) : xm.low ? () => xm.low(lowKit, S, infraCtx(p, true)) : null;
    } else {
      switch (p.kind) {
        case "bigSakura": { const c0 = cardList.length; bigSakura(kit, cardList, rnd, S, gY, p.x, p.z); pinCards(c0, p.x, gY, p.z); tall = true; break; }
        case "torii": torii(kit, S, 0); tall = true; break;
        case "flowerfield": flowerfield(kit, rnd, S, p.w, p.d); break;
        case "snowman": snowman(kit, rnd, S); break;
        case "hotspring": for (const q of hotspring(kit, rnd, S)) steam.push(onPlanet(placeLocal(p, q), p)); break;
        case "bonfire": lp = bonfire(kit, rnd); break;
        case "gearTower": for (const m of gearTower(kit, S, roofC)) movers.push(onPlanet({ ...m, ...placeLocal(p, [m.x, m.y, m.z]), yaw: (p.yaw ?? 0) + m.yaw }, p)); tall = true; break;
        case "stoneLantern": lp = stoneLantern(kit, S); break;
        case "piece": buildStation(emitToon, { kind: "piece", x: 0, z: 0, yaw: 0 }, 0, snow, { piece: p.piece, pal: spec.pal, glass: emitGlass, smoke: (q) => stacks.push(onPlanet(placeLocal(p, q), p)) }); break;
        // M3b §12: the Chinese extras, the outpost's, the highland's rocks
        case "pagoda": { const r = pagoda(kit, S, cnRoof, p.storeys ?? 5); lp = r.light; tall = true; break; }
        case "pavilion": lp = pavilion(kit, S, cnRoof).light; tall = true; break;
        case "moonGate": moonGate(kit, S, cnRoof); tall = true; break;
        case "redLanterns": lp = redLanterns(kit, S); break;
        case "lanternPost": lp = lanternPost(kit, S); break;
        case "archBridge": gardenPool(kit, rnd, S, { rx: p.rx ?? 0.024, rz: p.rz ?? 0.016 }); archBridge(kit, [-(p.rx ?? 0.024) - 0.007, 0], [(p.rx ?? 0.024) + 0.007, 0], { y: 0.0006, waterY: 0.0006, width: 0.014, rise: 0.012 }); tall = true; break;
        case "conveyor": {
          const c = conveyor(kit, S, { accent });
          const from = placeLocal(p, c.from), to = placeLocal(p, c.to);
          const f = onPlanet({ x: from.x, y: from.y, z: from.z }, p), t2 = onPlanet({ x: to.x, y: to.y, z: to.z }, p);
          for (let k = 0; k < c.n; k++) movers.push({ type: "crate", anim: "belt", x: f.x, y: f.y, z: f.z, x1: t2.x, y1: t2.y, z1: t2.z, yaw: p.yaw ?? 0, tilt: f.tilt, speed: 0.11, phase: k / c.n });
          break;
        }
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
      else if (p.kind === "torii") torii(lowKit, S, 0);
      else if (p.kind === "gearTower") gearTower(lowKit, S, roofC);
      else if (p.kind === "pagoda") pagoda(lowKit, S, cnRoof, p.storeys ?? 5, { low: true });
      else if (p.kind === "pavilion") pavilion(lowKit, S, cnRoof, { low: true });
      else if (p.kind === "moonGate") moonGate(lowKit, S, cnRoof, { low: true });
      else if (p.kind === "relayTower") relayTower(lowKit, S, { low: true });
      else if (p.kind === "archBridge") archBridge(lowKit, [-(p.rx ?? 0.024) - 0.007, 0], [(p.rx ?? 0.024) + 0.007, 0], { y: 0.0006, waterY: 0.0006, width: 0.014, rise: 0.012, low: true });
      else if (p.kind === "outcrop") outcrop(lowKit, mulberry32(spec.seed + 31), p.rad, { low: true });
      lowKit.flush(p.x, gY, p.z, p.yaw ?? 0);
    }
  }
  // (level 2 used to lay every path as a plank boardwalk, across the grass from the plaza to the coast:
  // the village's paths are trodden earth now, painted in the ground mask like level 1's)
  yield "b285";

  // ---------------------------------------------------------------- extras at sea, on the pond, in the air
  for (const x of L.extras ?? []) {
    if (x.kind === "torii") {
      // standing in the shallows: its feet under the water, its height from the sea
      const sy = seaY(x.rho);
      torii(kit, S, -0.008);
      kit.flush(x.x, sy, x.z, x.yaw);
      torii(lowKit, S, -0.004);
      lowKit.flush(x.x, sy, x.z, x.yaw);
    } else if (x.kind === "sailboat") {
      movers.push(onPlanet({ type: "boat", x: x.x, y: seaY(x.rho) + 0.0002, z: x.z, yaw: x.yaw, anim: "bob", phase: (spec.seed % 100) / 16, low: true }, { x: x.x, z: x.z }, 0));
    } else if (x.kind === "balloon") {
      movers.push(onPlanet({ type: "balloon", x: x.x, y: gY + x.y, z: x.z, yaw: 0, anim: "float", phase: (spec.seed % 100) / 13, low: true }, { x: x.x, z: x.z }));
    } else if (x.kind === "airship") {
      movers.push({ type: "airship", x: 0, y: gY + x.y, z: 0, yaw: 0, anim: "orbit", r: x.r, speed: 0.07, phase: (spec.seed % 100) / 15, low: true });
    } else if (x.kind === "jetty") {
      const a = x.a, prof = shape.prof;
      const from = prof.footR(a) - 0.002, to = Math.min(prof.waterR(a) + 0.032, shape.room - 0.006);
      const yDeck = prof.yFoot(a) + 0.004;
      const yaw = Math.atan2(Math.cos(a), Math.sin(a));
      const lp = jetty(kit, rnd, { from, to, yDeck, seaAt: (d) => seaY(d) });
      kit.flush(0, 0, 0, yaw);
      const [lx, lz] = rotY(lp[0], lp[2], yaw);
      glowPts.push(bp([lx, lp[1], lz]));
    } else if (x.kind === "pier" && shape.pond) {
      // a little deck from the bank out over the pond, a bench at its end
      const P = shape.pond, c = Math.cos(P.yaw), s = Math.sin(P.yaw), t = 0;
      const bank = [P.x + Math.cos(t) * (P.rx * P.k(t) + 0.006) * c, P.z - Math.cos(t) * (P.rx * P.k(t) + 0.006) * s];
      const tip = [P.x + Math.cos(t) * P.rx * 0.45 * c, P.z - Math.cos(t) * P.rx * 0.45 * s];
      const yaw = Math.atan2(tip[0] - bank[0], tip[1] - bank[1]);
      const len = Math.hypot(tip[0] - bank[0], tip[1] - bank[1]);
      jetty(kit, rnd, { from: 0, to: len, yDeck: gY - 0.0015, seaAt: () => P.waterY - 0.002 });
      kit.flush(bank[0], 0, bank[1], yaw);
    }
  }

  // ---------------------------------------------------------------- M3a stations and the specialty buildings
  for (const st of L.stations ?? []) {
    if (st.custom && (typeof st.custom.build === "function" || st.custom.model?.build)) {
      const m = st.custom;
      const c = Math.cos(st.yaw), s2 = Math.sin(st.yaw);
      const bx = st.x - s2 * 0.03, bz = st.z - c * 0.03;
      const k = Math.min(1, 0.072 / Math.max(0.01, m.w * 0.001), 0.056 / Math.max(0.01, m.d * 0.001));
      const cw = m.w * 0.001 * k, cd = m.d * 0.001 * k, ch = m.h * 0.001 * k;
      const fn = typeof m.build === "function" ? m.build : m.model.build;
      buildUser(bx, bz, st.yaw, k, (P) => fn(P, { rnd, pal: spec.pal, snow, level: spec.level, variant: spec.seed & 0xff }), { w: cw, d: cd, h: ch });
      lowKit.box(cw * 0.92, ch * 0.85, cd * 0.92, { y: ch * 0.425 }, spec.pal.wall, MAT.wall);
      lowKit.flush(bx, gY, bz, st.yaw);
      yield "b-station";
      continue;
    }
    buildStation(emitToon, st, gY, snow, { look: spec.look, pal: spec.pal, glass: emitGlass, smoke: (q) => stacks.push(bp(q, st.x, st.z)) });
    kit.pin(st.x, gY, st.z).flush();
    yield "b-station";
    if (st.specialty) {
      // the overview: the building as a block with a roof in the island's colours
      const c = Math.cos(st.yaw), s2 = Math.sin(st.yaw);
      const bx = st.x - s2 * 0.03, bz = st.z - c * 0.03;
      // (every style builds its own works up close: the block takes the style's wall and roof, flat-roofed
      // styles a flat roof, the mushroom a cap; it used to be one brick-red hall with a pyramid roof for all)
      const pal = spec.pal, wall = pal.wall ?? 0xe9e2ee, roofC = snow ? 0xf4f8fd : pal.roof;
      lowKit.box(0.044, 0.026, 0.028, { y: 0.013 }, wall, MAT.wall);
      if (FLAT_WORKS.has(spec.look)) lowKit.box(0.047, 0.003, 0.031, { y: 0.0275 }, roofC, MAT.plain);
      else if (spec.look === "mushroom") lowKit.cone(0.036, 0.016, { y: 0.034 }, roofC, 10, MAT.roof);
      else lowKit.cone(0.032, 0.014, { y: 0.033, yaw: Math.PI / 4 }, roofC, 4, MAT.roof);
      if (st.kind === "observatory") { const d = new SphereGeometry(0.018, 10, 5, 0, TAU, 0, Math.PI / 2); T(d, { y: 0.026 }); lowKit.part(d, 0xdfe6f0, MAT.plain); }
      if (st.kind === "radioHut" || st.kind === "engine") lowKit.cyl(0.002, 0.004, 0.09, { x: 0.024, y: 0.045 }, pal.trim ?? 0x9aa3b4, 5, MAT.plain);
      lowKit.flush(bx, gY, bz, st.yaw);
    }
  }
  yield "b338";

  // ---------------------------------------------------------------- trees
  let townTrees = 0;
  for (const [ti, t] of L.trees.entries()) {
    if (ti % 12 === 11) yield "b342";
    const c0 = cardList.length;
    tree(kit, cardList, rnd, t, { S, groundY: gY, biome: spec.biome });
    if (cityCourts) {
      // The street trees emerge through steel grates in the pavement.
      kit.part(T(new PlaneGeometry(0.024, 0.024), { rx: -Math.PI / 2, y: 0.0006 }), 0x414b58, MAT.plain, null, { hull: false });
      for (const x of [-0.008, -0.005, 0.005, 0.008]) {
        kit.part(T(new PlaneGeometry(0.0009, 0.019), { rx: -Math.PI / 2, x, y: 0.0009 }), 0x757e87, MAT.plain, null, { hull: false });
      }
    }
    pinCards(c0, t.x, gY, t.z);
    kit.flush(t.x, gY, t.z);
    // (from afar, every other tree in town: among the buildings the overview keeps the green, not the count)
    if (t.town && townTrees++ % 2) continue;
    tree(lowKit, null, rnd, t, { S, groundY: gY, biome: spec.biome, low: true });
    lowKit.flush(t.x, gY, t.z);
  }

  // ---------------------------------------------------------------- dressing: tufts, flowers, pebbles, bushes
  const tufts = [], flowers = [], litter = [];
  const skipLawnDressing = cityCourts || useSurfaceGround || (L.templateMode && effGround && effGround !== "grass");
  if (!skipLawnDressing) {
    const people = [...L.spots.dock, ...L.spots.workshop, ...L.spots.shore, ...L.spots.cheer, ...L.spots.sit, ...(L.spots.tree ?? []), ...(L.chatPairs ?? []).flat()].map((s) => [s[0], s[1]]);
    for (const h of L.houses) people.push(h.door, ...h.front, ...h.side);
    for (const st of L.stations) people.push(...st.slots);
    if (L.loop) people.push(...L.loop);
    // where nothing may grow: an occupancy grid (people's spots, paths, the yard, the plaza, obstacles)
    const cell = 0.004, G = Math.ceil((2 * half) / cell), occ = new Uint8Array(G * G);
    const ci = (v) => Math.floor((v + half) / cell);
    const mark = (x, z, r) => {
      for (let i = Math.max(0, ci(x - r)); i <= Math.min(G - 1, ci(x + r)); i++) {
        for (let j = Math.max(0, ci(z - r)); j <= Math.min(G - 1, ci(z + r)); j++) {
          const cx = -half + (i + 0.5) * cell, cz = -half + (j + 0.5) * cell;
          if (Math.hypot(cx - x, cz - z) < r + cell * 0.71) occ[j * G + i] = 1;
        }
      }
    };
    for (const [px, pz] of people) mark(px, pz, 0.012);
    for (const o of L.obstacles) if (o.kind !== "tree") mark(o.x, o.z, o.rad + 0.005);
    for (const t of L.trees) mark(t.x, t.z, 0.004);
    // (the painted streets and paths, as wide as they are painted)
    for (const g of [...L.ground.dirt, ...L.ground.stone]) {
      if (g.pts) for (let i = 0; i + 1 < g.pts.length; i++) {
        const a = g.pts[i], b = g.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.max(1, Math.ceil(len / Math.max(0.003, g.w * 0.5)));
        for (let k = 0; k <= n; k++) mark(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, g.w + 0.003);
      }
      if (g.rect) mark(g.rect[0], g.rect[1], Math.hypot(g.rect[2], g.rect[3]) / 2);
    }
    mark(L.yard.x, L.yard.z, L.yard.rad + 0.003);
    mark(0, 0, L.plazaR + 0.005);
    const inZoneHardGround = (x, z) => L.zoneGroundPatches?.some((sp) => sp.surface && sp.surface !== "grass" && inGroundPatch(x, z, sp));
    const okAt = (x, z) => {
      if (!L.inside(x, z, 0.004)) return false;
      const i = ci(x), j = ci(z);
      if (i < 0 || j < 0 || i >= G || j >= G || occ[j * G + i]) return false;
      if (L.templateMode && L.innerPoly && polyContains(x, z, L.innerPoly)) return false;
      if (L.templateMode && L.surfacePatches?.some((sp) => sp.kind === "rect" && sp.surface !== "grass" && inRotRect(x, z, sp))) return false;
      if (inZoneHardGround(x, z)) return false;
      if (Math.abs(angleDiff(Math.atan2(z, x), L.dockA)) < 0.16 && Math.hypot(x, z) > L.edge(L.dockA) - 0.03) return false;
      return true;
    };
    const area = Math.PI * shape.maxEdge * shape.maxEdge;
    const nT = snow ? 0 : Math.round(area * 1300), nF = snow ? Math.round(area * 100) : Math.round(area * 300);
    const sample = () => { const a = rnd() * TAU, rho = Math.sqrt(rnd()) * shape.maxEdge; return [Math.cos(a) * rho, Math.sin(a) * rho]; };
    for (let tries = 0; tries < nT * 12 && tufts.length < nT; tries++) {
      let [x, z] = sample();
      if (tries % 3 === 0 && L.trees.length) { const t = L.trees[tries % L.trees.length]; const a = rnd() * TAU, d = 0.006 + rnd() * 0.012; x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d; }
      if (tries % 3 === 1) { const a = rnd() * TAU, rho = L.edge(a) - 0.005 - rnd() * 0.016; x = Math.cos(a) * rho; z = Math.sin(a) * rho; }
      if (okAt(x, z)) { tufts.push([x, z]); mark(x, z, 0.002); }
    }
    const pal = FLOWERS[spec.biome] ?? FLOWERS.meadow;
    for (let tries = 0; tries < nF * 20 && flowers.length < nF; tries++) {
      let [x, z] = sample();
      if (tries % 2 === 0) { const a = rnd() * TAU, rho = L.edge(a) - 0.008 - rnd() * 0.03; x = Math.cos(a) * rho; z = Math.sin(a) * rho; }
      if (okAt(x, z)) { flowers.push([x, z, pal[Math.floor(rnd() * pal.length)]]); mark(x, z, 0.008); }
    }
    // fallen leaves under the autumn trees, petals under the cherries
    const LITTER = { autumn: [0xe2662b, 0xd9482b, 0xf2a93b, 0xc8452f, 0xe8b04a], sakura: [0xffd6e6, 0xffc2d8, 0xfff4f8, 0xf7a8c4] }[spec.biome];
    if (LITTER) {
      const nL = Math.round(area * (spec.biome === "autumn" ? 900 : 600));
      for (let tries = 0; tries < nL * 4 && litter.length < nL; tries++) {
        let x, z;
        if (L.trees.length && tries % 3 !== 2) { const t = L.trees[Math.floor(rnd() * L.trees.length)]; const a = rnd() * TAU, d = 0.004 + Math.sqrt(rnd()) * 0.022; x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d; }
        else [x, z] = sample();
        if (!L.inside(x, z, 0.002) || L.obstacles.some((o) => o.kind === "house" && Math.hypot(o.x - x, o.z - z) < o.rad)) continue;
        litter.push([x, z, LITTER[Math.floor(rnd() * LITTER.length)]]);
      }
    }
    // snowdrifts: soft white heaps by the trees and the coast
    if (snow) {
      let n = 0;
      for (let tries = 0; tries < 400 && n < Math.round(area * 70); tries++) {
        let [x, z] = sample();
        if (tries % 2 === 0 && L.trees.length) { const t = L.trees[tries % L.trees.length]; const a = rnd() * TAU, d = 0.011 + rnd() * 0.006; x = t.x + Math.cos(a) * d; z = t.z + Math.sin(a) * d; }
        if (!okAt(x, z)) continue;
        mark(x, z, 0.008);
        const g = lumpy(rnd, 0.004 + rnd() * 0.004, 1, 5, 0.25);
        g.scale(1.4, 0.38, 1);
        kit.add(tag(paint(g, 0xf4f8fd), MAT.plain), { ink: 0xb9c8dc, w: 0.6 });
        kit.flush(x, gY - 0.0005, z, rnd() * TAU);
        n++;
      }
    }
    let pebbles = 0;
    for (let tries = 0; tries < 300 && pebbles < Math.round(area * 120); tries++) {
      const [x, z] = sample();
      if (!okAt(x, z)) continue;
      mark(x, z, 0.004);
      const rad = 0.0016 + rnd() * 0.0018;
      boulder(kit, rnd, rad);
      kit.flush(x, gY + rad * 0.15, z, rnd() * TAU);
      pebbles++;
    }
    // bushes: small card clumps by house corners
    const [cb, ct] = (spec.biome === "autumn" ? [0x7f9a3c, 0xc9cf5c] : spec.biome === "snow" ? [0x2c7d66, 0x5daf85] : [0x46964f, 0x93cf64]).map(C);
    for (const h of L.houses) {
      for (const [lx, lz] of [[-h.w / 2 - 0.006, h.d / 2 - 0.006], [h.w / 2 + 0.006, -h.d / 2 + 0.004], [h.w / 2 + 0.005, h.d / 2 - 0.012]]) {
        const [dx, dz] = rotY(lx, lz, h.yaw);
        const x = h.x + dx, z = h.z + dz;
        if (people.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.014) || !L.inside(x, z, 0.006)) continue;
        if (L.templateMode && L.innerPoly && polyContains(x, z, L.innerPoly)) continue;
        if (L.templateMode && L.surfacePatches?.some((sp) => sp.kind === "rect" && sp.surface !== "grass" && inRotRect(x, z, sp))) continue;
        if (inZoneHardGround(x, z)) continue;
        if (L.obstacles.some((o) => o.kind !== "house" && Math.hypot(o.x - x, o.z - z) < o.rad + 0.006)) continue;
        const centre = [x, gY + 0.005, z];
        for (let i = 0; i < 10; i++) {
          const th = rnd() * TAU, dy = rnd() * 0.9, ring = Math.sqrt(1 - dy * dy);
          const d = [Math.cos(th) * ring, dy, Math.sin(th) * ring];
          cardList.push({ p: [x + d[0] * 0.0055, centre[1] + d[1] * 0.0035, z + d[2] * 0.0055], size: 0.0085 + rnd() * 0.003, d, roll: rnd() * TAU, col: cb.clone().lerp(ct, 0.35 + 0.5 * dy), centre, anchor: [x, gY, z] });
        }
      }
    }
  }
  yield "b452";
  const cards = cardGeometry(rnd, cardList, tufts, flowers, gY, (TUFTS[spec.biome] ?? TUFTS.meadow).map(C), litter);

  // ---------------------------------------------------------------- shore water
  // (tropical islands and oases sit in turquoise shallows; snow islands have an ice rim)
  const tint = spec.biome === "tropical" || spec.biome === "oasis" ? 1 : snow ? 2 : 0;
  const shore = [shoreRing(shape.prof, null, seaY, false, tint)];
  const shoreLow = [shoreRing(shape.prof, null, seaY, true, tint)];
  for (const q of shape.islets) { shore.push(shoreRing(q.prof, [q.x, q.z], seaY, false, tint)); shoreLow.push(shoreRing(q.prof, [q.x, q.z], seaY, true, tint)); }

  // ---------------------------------------------------------------- onto the planet
  // (aLocal, the paints' island-local coordinates, from the flat design; then everything is bent)
  const onto = (list) => { for (const g of list) if (g) { if (g.attributes.aMat) withLocal(g, gY); bend.geometry(g); } };
  // (in a few steps: a big island has some hundred thousand vertices to bend)
  onto(out.toon);
  yield "b-bend-toon";
  onto(out.hull); onto(out.lines); onto(out.glass);
  yield "b-bend-hull";
  onto(lowOut.toon); onto(lowOut.glass); onto(shore); onto(shoreLow);
  if (cards) onto([cards]);
  flagAt = bp(flagAt);

  yield "b462";
  const detail = {
    toon: mergeParts(out.toon), hull: mergeParts(out.hull), lines: mergeLines(out.lines), glass: mergeParts(out.glass), cards,
    shore: mergeParts(shore),
  };
  const low = { toon: mergeParts(lowOut.toon), glass: mergeParts(lowOut.glass), shore: mergeParts(shoreLow) };
  if (L.fountain) flagAt = [0, gY + 0.0215, 0];
  return {
    detail, low, glowPts, chimneys, doors, flagAt, seaRocks, half, movers, steam, stacks,
    mask: { half, draw: (g, map) => drawMask(g, map, L, half) },
    warnings: L.warnings ?? [],
    stats: {
      triangles: triCount(detail.toon) + triCount(detail.hull) + triCount(detail.cards) + triCount(detail.glass),
      low: triCount(low.toon) + triCount(low.glass),
      cards: cardList.length,
      tufts: tufts.length,
      aiTriangles: L.aiBudget?.totalTriangles ?? 0,
      aiDropped: L.aiBudget?.droppedCount ?? 0,
      aiOverviewPlaceholder: !!L.aiBudget?.overview?.usePlaceholderBoxes,
    },
  };
}

/**
 * The shore water around one landmass: rings at fixed distances from its waterline (out to deep
 * water), riding just over the sea. Attributes: position, aD (distance from the waterline; < 0 under
 * the beach), aAng (angle round the landmass, 0..2π without a seam inside a triangle).
 */
function shoreRing(prof, centre, seaY, low, tint = 0) {
  const D = low ? [-0.004, 0, 0.004, 0.012, 0.03, 0.06, 0.1, 0.135] : [-0.006, -0.002, 0, 0.0015, 0.003, 0.0045, 0.0065, 0.009, 0.012, 0.016, 0.022, 0.03, 0.04, 0.055, 0.075, 0.1, 0.135];
  const NA = low ? 64 : 220;
  const cols = NA + 1;
  const pos = new Float32Array(D.length * cols * 3), dd = new Float32Array(D.length * cols), ang = new Float32Array(D.length * cols);
  const c = centre ?? [0, 0];
  for (let i = 0; i < D.length; i++) for (let j = 0; j < cols; j++) {
    const a = (j / NA) * TAU;
    const w = prof.waterR(a) + D[i];
    const x = c[0] + Math.cos(a) * w, z = c[1] + Math.sin(a) * w;
    const k = i * cols + j;
    pos[k * 3] = x; pos[k * 3 + 1] = seaY(Math.hypot(x, z)) + 0.0005; pos[k * 3 + 2] = z;
    dd[k] = D[i]; ang[k] = a;
  }
  const idx = [];
  for (let i = 0; i + 1 < D.length; i++) for (let j = 0; j < NA; j++) {
    const A = i * cols + j, B = A + 1, Cc = A + cols, Dd = Cc + 1;
    idx.push(A, Cc, B, B, Cc, Dd);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("aD", new BufferAttribute(dd, 1));
  g.setAttribute("aAng", new BufferAttribute(ang, 1));
  g.setAttribute("aTint", new BufferAttribute(new Float32Array(dd.length).fill(tint), 1));
  g.setIndex(idx);
  return g;
}

/** cards of the trees made since card c0 tilt with their tree */
function pinCardsIn(cardList, c0, x, y, z) { for (let i = c0; i < cardList.length; i++) cardList[i].anchor ??= [x, y, z]; }

/** aLocal: island-local position with y from the ground, taken before the island is bent (the paints use it) */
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

/**
 * Flat paint on kept roads by hierarchy tier:
 *   arterial (main / ring road): amber centre dashes, plaza & junction crosswalks, and crisp neon
 *                                edge curbs on cyberpunk
 *   street:                      thinner centre dashes
 *   alley:                       unmarked narrow lane
 */
function paintRoadMarkings(out, L, opts = {}) {
  const mode = opts.mode ?? "auto";
  const forceAll = mode === "dashed" || mode === "neon";
  const roads = (L.streets ?? []).filter((st) => !st.plaza && roadTierOf(st) !== "alley" && (forceAll || !L.templateMode || st.surface === "asphalt"));
  const plaza = L.plan?.plaza ?? { x: 0, z: 0, r: L.plazaR ?? 0.05 };
  const roadStyle = L.plan?.roadStyle ?? { laneLines: true, crosswalks: true, neonCurbs: L.spec?.look === "cyberpunk" };
  const neonCurbs = mode === "neon" ? true : mode === "dashed" ? false : !!roadStyle.neonCurbs;
  const crosswalks = forceAll ? true : !!roadStyle.crosswalks;
  const ringCurbColor = 0xff4fd8;
  const cyanCurb = 0x38f2ff;
  const stripeY = (opts.raised ?? L.templateMode) ? L.groundY + 0.00142 : L.groundY + 0.00038;

  for (const st of roads) {
    const paint = L.ground?.stone?.find((s) => s.pts === st.pts) ?? { w: (st.w ?? 0.036) * 0.5 };
    if (!paint) continue;
    const tier = roadTierOf(st);
    const isArterial = tier === "arterial";
    const isRing = !!st.ringRoad || st.kind === "ring";

    for (let i = 1; i < st.pts.length; i++) {
      const [x, z] = st.pts[i - 1], [bx, bz] = st.pts[i];
      const len = Math.hypot(bx - x, bz - z);
      if (len < (isRing ? 0.014 : 0.036)) continue;
      const dx = (bx - x) / len, dz = (bz - z) / len, yaw = Math.atan2(dx, dz);
      const stripe = (s, offset, w, d, color) => {
        const geo = new PlaneGeometry(w, d);
        out.push(mk(T(geo, {
          rx: -Math.PI / 2, yaw,
          x: x + dx * s + dz * offset,
          y: stripeY,
          z: z + dz * s - dx * offset,
        }), color));
      };

      // Subtle light-grey edge stripes on industrial outpost arterial asphalt roads
      if (L.templateMode && isArterial && !neonCurbs) {
        const edgeOff = paint.w * 0.86;
        const toPlaza = (plaza.x - x) * dx + (plaza.z - z) * dz;
        const off = Math.abs((plaza.x - x) * dz - (plaza.z - z) * dx);
        const clear = plaza.r + 0.016;
        const spans = off < clear ? [[0, Math.min(len, toPlaza - clear)], [Math.max(0, toPlaza + clear), len]] : [[0, len]];
        for (const [s0, s1] of spans) {
          if (s1 - s0 < 0.015) continue;
          const mid = (s0 + s1) * 0.5, slen = s1 - s0;
          stripe(mid, edgeOff, 0.0012, slen, 0xcad0d6);
          stripe(mid, -edgeOff, 0.0012, slen, 0xcad0d6);
        }
      }

      // Neon edge curb lines on cyberpunk arterial / ring roads (2 tris per edge segment — ultra cheap).
      if (neonCurbs && isArterial) {
        const edgeOff = paint.w * 0.96;
        const edgeW = isRing ? 0.0014 : 0.0012;
        if (isRing) {
          stripe(len * 0.5, edgeOff, edgeW, len + 0.002, cyanCurb);
          stripe(len * 0.5, -edgeOff, edgeW, len + 0.002, ringCurbColor);
        } else {
          // Break straight arterial curb lines across the plaza so they never cross the square.
          const toPlaza = (plaza.x - x) * dx + (plaza.z - z) * dz;
          const off = Math.abs((plaza.x - x) * dz - (plaza.z - z) * dx);
          const clear = plaza.r + 0.012;
          const spans = off < clear ? [[0, Math.min(len, toPlaza - clear)], [Math.max(0, toPlaza + clear), len]] : [[0, len]];
          for (const [s0, s1] of spans) {
            if (s1 - s0 < 0.015) continue;
            const mid = (s0 + s1) * 0.5, slen = s1 - s0;
            stripe(mid, edgeOff, edgeW, slen, cyanCurb);
            stripe(mid, -edgeOff, edgeW, slen, cyanCurb);
          }
        }
      }

      // Crosswalks at plaza approaches (arterial & main approaches).
      const toPlaza = (plaza.x - x) * dx + (plaza.z - z) * dz;
      const off = Math.abs((plaza.x - x) * dz - (plaza.z - z) * dx);
      const crossing = plaza.r + 0.013;
      if (crosswalks && !isRing && off < paint.w * 0.72) {
        for (const s of [toPlaza - crossing, toPlaza + crossing]) {
          if (s < 0.01 || s > len - 0.01) continue;
          for (let n = -2; n <= 2; n++) stripe(s, n * paint.w * 0.34, paint.w * 0.20, 0.009, 0xc8d5d5);
        }
      }

      // Center lane dashes (ring road uses shorter chord dashes; arterials wider than streets).
      const dashStep = isRing ? 0.026 : 0.036;
      const dashLen = isRing ? 0.011 : isArterial ? 0.016 : 0.012;
      const dashW = isArterial ? 0.002 : 0.0014;
      const startS = isRing ? len * 0.5 : 0.019;
      for (let s = startS; s < len - (isRing ? 0.001 : 0.012); s += dashStep) {
        const cx = x + dx * s, cz = z + dz * s;
        if (Math.hypot(cx - plaza.x, cz - plaza.z) < crossing + 0.017) continue;
        if (!isRing && roads.some((other) => other.id !== st.id && polyDist(cx, cz, other.pts) < other.w / 2 + 0.007)) continue;
        stripe(s, 0, dashW, Math.min(dashLen, len * 0.65), 0xd6ae61);
        if (isRing) break;
      }
    }
  }
}

/**
 * The ground mask (2D canvas, island-local x/z over [-half, half]²): R dirt (paths, yard, clearings),
 * G paving (plaza, stone paths), B soil (gardens). Lines and blobs are drawn soft (a blur), so the
 * shader can cut a wobbly edge at 0.5.
 */
function drawMask(g, map, L, half) {
  const { x0, y0, size } = map; // the tile in pixels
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
        // (a street is a polyline; an old-style bent path [a, middle, b] a curve through its middle)
        g.lineWidth = s.w * 2 * k;
        g.beginPath();
        g.moveTo(...P(s.pts[0][0], s.pts[0][1]));
        if (s.curve && s.pts.length === 3) {
          const [a, m, b] = s.pts;
          g.quadraticCurveTo(...P(2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2), ...P(b[0], b[1]));
        } else for (let i = 1; i < s.pts.length; i++) g.lineTo(...P(s.pts[i][0], s.pts[i][1]));
        g.stroke();
      } else if (s.blob) {
        const [x, z, r] = s.blob;
        g.beginPath();
        const n = 28;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * TAU;
          const rr = r * (1 + 0.07 * Math.sin(3 * a + x * 40) + 0.04 * Math.sin(5 * a + z * 50));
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

function buildRaft(L) {
  const out = { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out);
  const y = L.groundY;
  for (let i = 0; i < 5; i++) kit.box(0.13, 0.012, 0.018, { y: y - 0.006, z: (i - 2) * 0.019 }, i % 2 ? 0x9a6b3f : 0x8a5d34, MAT.wood, (xx, yy, zz) => [xx * 3, zz * 9 + i], { ink: 0x8a5d34 });
  for (const zz of [-0.036, 0.036]) kit.box(0.115, 0.006, 0.007, { y: y + 0.001, z: zz }, 0x7a5232, MAT.wood, (xx) => [xx * 3, 0], { ink: 0x7a5232, w: 0.7 });
  kit.cyl(0.0025, 0.0035, 0.085, { x: 0.04, y: y + 0.042 }, 0x7a5232, 6, MAT.wood, null, { ink: 0x7a5232, w: 0.7 });
  const sail = new BoxGeometry(0.002, 0.06, 0.05);
  kit.part(T(sail, { x: 0.041, y: y + 0.05, z: 0.017 }), 0xf7f1e3, MAT.wall, (xx, yy, zz) => [zz, yy], { ink: 0xc9c1b0 });
  kit.flush();
  const toon = mergeParts(out.toon);
  return {
    detail: { toon, hull: mergeParts(out.hull), lines: null, glass: null, cards: null, shore: null },
    low: { toon: toon.clone(), glass: null, shore: null },
    glowPts: [], chimneys: [], doors: [], flagAt: [0.045, y + 0.11, 0], seaRocks: [], half: 0.1, mask: null,
    stats: { triangles: triCount(toon), low: triCount(toon) },
  };
}

/** Point-in-polygon helper (2D [x, z]). */
function polyContains(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi)) inside = !inside;
  }
  return inside;
}

/** Point-in-rotated-rectangle test for template ground pads. */
function inRotRect(x, z, r) {
  const dx = x - r.x, dz = z - r.z;
  const c = Math.cos(-r.yaw), s = Math.sin(-r.yaw);
  const lx = dx * c + dz * s, lz = -dx * s + dz * c;
  return Math.abs(lx) <= r.w * 0.5 && Math.abs(lz) <= r.d * 0.5;
}

/** Point-in-surface-patch test (poly / rect / disc / circle) for excluding grass tufts on hard zone pads. */
function inGroundPatch(x, z, sp) {
  if (sp.kind === "poly" && sp.pts?.length >= 3) return polyContains(x, z, sp.pts);
  if (sp.kind === "rect") return inRotRect(x, z, sp);
  if (sp.kind === "disc" || sp.kind === "circle") return Math.hypot(x - sp.x, z - sp.z) <= sp.r;
  return false;
}

/** Build a subdivided procedural surface ribbon along a polyline (bends smoothly with the planet). */
function surfaceRibbonGeo(pts, hw, y, mat, edgeFn) {
  const pos = [], nrm = [], col = [], uvs = [], idx = [];
  const clampPt = (x, z) => {
    if (!edgeFn) return [x, z];
    const r = Math.hypot(x, z), a = Math.atan2(z, x), lim = Math.max(0.015, edgeFn(a) - 0.004);
    return r > lim && r > 1e-6 ? [x * (lim / r), z * (lim / r)] : [x, z];
  };
  const pushV = (x, z) => {
    const [cx, cz] = clampPt(x, z);
    const id = pos.length / 3;
    pos.push(cx, y, cz);
    nrm.push(0, 1, 0);
    col.push(1, 1, 1);
    uvs.push(-1, -1);
    return id;
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-5) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len;
    const nx = -tz * hw, nz = tx * hw;
    const steps = Math.max(1, Math.ceil(len / 0.022));
    let prevL = -1, prevR = -1;
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const mx = ax + (bx - ax) * f, mz = az + (bz - az) * f;
      const li = pushV(mx + nx, mz + nz);
      const ri = pushV(mx - nx, mz - nz);
      if (k > 0) {
        idx.push(prevL, ri, prevR, prevL, li, ri);
      }
      prevL = li;
      prevR = ri;
    }
  }
  // Rounded caps at joints & endpoints so T-junctions and road turns are seamless
  const capN = 10;
  for (const [px, pz] of pts) {
    const c = pushV(px, pz);
    const ring = [];
    for (let k = 0; k < capN; k++) {
      const a = (k / capN) * TAU;
      ring.push(pushV(px + Math.cos(a) * hw, pz + Math.sin(a) * hw));
    }
    for (let k = 0; k < capN; k++) idx.push(c, ring[(k + 1) % capN], ring[k]);
  }
  if (!idx.length) return null;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute("aMat", new BufferAttribute(new Float32Array(pos.length / 3).fill(mat), 1));
  g.setAttribute("aUv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(idx);
  return g;
}

/** Build layered procedural ground, plaza, block pad, and road surface meshes for template & zone ground overrides. */
function buildSurfacePatches(detailToon, lowToon, L, biomeK, patches = L.surfacePatches ?? []) {
  const gY = L.groundY;
  const edge = L.shape.edge;
  const clampContour = (pts, margin = 0.005) => pts.map(([x, z]) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x), lim = Math.max(0.015, edge(a) - margin);
    return r > lim && r > 1e-6 ? [x * (lim / r), z * (lim / r)] : [x, z];
  });
  const noMaskUv = () => [-1, -1];
  const sorted = [...patches].sort((a, b) => (a.layer ?? 2) - (b.layer ?? 2));
  const layerSeq = new Map();
  const nextY = (layer) => {
    const k = layerSeq.get(layer) ?? 0;
    layerSeq.set(layer, k + 1);
    const base = layer === 1 ? 0.00022 : layer === 2 ? 0.00038 : layer === 3 ? 0.00080 : 0.00105;
    return gY + base + k * 0.000025;
  };
  for (const sp of sorted) {
    const y = nextY(sp.layer ?? 2);
    const mat = surfaceMat(sp.surface, biomeK);
    if (sp.kind === "poly" && sp.pts?.length >= 3) {
      const c = clampContour(sp.pts);
      detailToon.push(flatPolygon(c, [], y, mat, noMaskUv, 0.028));
      lowToon.push(flatPolygon(c, [], y + 0.0001, mat, noMaskUv, 0.075));
    } else if (sp.kind === "rect") {
      // (a block's pad keeps a strip of the island's own ground along the coast: clamped to the
      // shore it followed the coast in odd curved shapes)
      const hw = sp.w * 0.5, hd = sp.d * 0.5;
      const raw = [];
      const sides = [[[-hw, -hd], [hw, -hd]], [[hw, -hd], [hw, hd]], [[hw, hd], [-hw, hd]], [[-hw, hd], [-hw, -hd]]];
      for (const [[x0, z0], [x1, z1]] of sides) {
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(segLen / 0.032));
        for (let k = 0; k < n; k++) {
          const f = k / n;
          const [rx, rz] = rotY(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, sp.yaw ?? 0);
          raw.push([sp.x + rx, sp.z + rz]);
        }
      }
      const c = clampContour(raw, 0.018);
      detailToon.push(flatPolygon(c, [], y, mat, noMaskUv, 0.03));
      if (sp.surface !== L.templateGround) lowToon.push(flatPolygon(c, [], y + 0.0001, mat, noMaskUv, 0.08));
    } else if (sp.kind === "disc" || sp.kind === "circle") {
      const raw = [];
      const n = 28;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU;
        raw.push([sp.x + Math.cos(a) * sp.r, sp.z + Math.sin(a) * sp.r]);
      }
      const c = clampContour(raw);
      detailToon.push(flatPolygon(c, [], y, mat, noMaskUv, 0.028));
      lowToon.push(flatPolygon(c, [], y + 0.0001, mat, noMaskUv, 0.075));
    } else if (sp.kind === "ribbon" && sp.pts?.length >= 2) {
      const g = surfaceRibbonGeo(sp.pts, sp.w, y, mat, edge);
      if (g) {
        detailToon.push(g);
        if ((sp.layer ?? 4) >= 4) lowToon.push(g.clone());
      }
    }
  }
}

/** Build custom in-island water channel (river / canal / stream) with embankments and bridge decks. */
function buildCustomWater(detailToon, lowToon, kit, lowKit, water, L, snow) {
  const pts = water?.pts;
  if (!Array.isArray(pts) || pts.length < 2) return;
  const w = Math.max(0.012, water.w ?? 0.032), hw = w * 0.5;
  const gY = L.groundY;
  const bridges = Array.isArray(water.bridges) ? water.bridges : [];
  const isCanal = water.kind === "canal";
  const bankCol = snow ? 0xd9e1ea : (isCanal ? 0x6f6b64 : 0x7b7568);
  const bankThick = isCanal ? 0.0052 : 0.0040;
  const bankH = isCanal ? 0.0044 : 0.0026;

  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-5) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, yaw = Math.atan2(tx, tz);
    const nx = -tz, nz = tx;
    const steps = Math.max(2, Math.ceil(len / 0.022));
    const pos = [], nrm = [], col = [], uvs = [], idx = [];
    const across = [-1, -0.45, 0.45, 1];
    const foamU = [0.03, 0.45, 0.45, 0.03];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, mx = ax + (bx - ax) * f, mz = az + (bz - az) * f;
      for (let j = 0; j < across.length; j++) {
        pos.push(mx + nx * hw * across[j], gY + 0.00134, mz + nz * hw * across[j]);
        nrm.push(0, 1, 0);
        col.push(1, 1, 1);
        uvs.push(foamU[j], f * len * 8);
      }
      if (k > 0) {
        const r0 = (k - 1) * 4, r1 = k * 4;
        for (let j = 0; j < 3; j++) idx.push(r0 + j, r0 + j + 1, r1 + j + 1, r0 + j, r1 + j + 1, r1 + j);
      }
    }
    const wg = new BufferGeometry();
    wg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    wg.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
    wg.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    wg.setAttribute("aMat", new BufferAttribute(new Float32Array(pos.length / 3).fill(MAT.pond), 1));
    wg.setAttribute("aUv", new BufferAttribute(new Float32Array(uvs), 2));
    wg.setIndex(idx);
    detailToon.push(wg);
    lowToon.push(wg.clone());

    for (let k = 0; k < steps; k++) {
      const s0 = (k / steps) * len, s1 = ((k + 1) / steps) * len, sm = (s0 + s1) * 0.5, slen = s1 - s0;
      const mx = ax + tx * sm, mz = az + tz * sm;
      if (bridges.some((br) => Math.hypot(mx - br.x, mz - br.z) < Math.max((br.w ?? 0.028) * 0.65, w * 0.5))) continue;
      for (const side of [-1, 1]) {
        kit.box(bankThick, bankH, slen + 0.0006, {
          x: mx + nx * (hw + bankThick * 0.42) * side,
          y: gY + bankH * 0.5,
          z: mz + nz * (hw + bankThick * 0.42) * side,
          yaw,
        }, bankCol, MAT.stone, null, { hull: false });
      }
    }
    kit.flush();
  }

  // Smooth joint discs at polyline bends so multi-segment rivers/canals never show corner wedges
  if (pts.length > 2) {
    const capN = 10;
    for (let i = 1; i + 1 < pts.length; i++) {
      const [px, pz] = pts[i];
      const pos = [px, gY + 0.00131, pz], nrm = [0, 1, 0], col = [1, 1, 1], uvs = [0.45, 0], idx = [];
      for (let k = 0; k < capN; k++) {
        const a = (k / capN) * TAU;
        pos.push(px + Math.cos(a) * hw, gY + 0.00131, pz + Math.sin(a) * hw);
        nrm.push(0, 1, 0);
        col.push(1, 1, 1);
        uvs.push(0.03, 0);
        idx.push(0, ((k + 1) % capN) + 1, k + 1);
      }
      const cg = new BufferGeometry();
      cg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      cg.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
      cg.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
      cg.setAttribute("aMat", new BufferAttribute(new Float32Array(capN + 1).fill(MAT.pond), 1));
      cg.setAttribute("aUv", new BufferAttribute(new Float32Array(uvs), 2));
      cg.setIndex(idx);
      detailToon.push(cg);
      lowToon.push(cg.clone());
    }
  }

  const deckCol = isCanal ? 0x7a7670 : 0x8b6242;
  const railCol = isCanal ? 0x5c5853 : 0x6b482f;
  const deckMat = isCanal ? MAT.stone : MAT.wood;
  for (const br of bridges) {
    const span = Math.max(br.len ?? w * 1.45, w * 1.25);
    const bw = Math.max(br.w ?? 0.028, 0.016);
    const yaw = br.yaw ?? 0;
    kit.box(span, 0.0028, bw, { y: 0.0026 }, deckCol, deckMat, null, { hull: false });
    for (const side of [-1, 1]) {
      kit.box(span, 0.0036, 0.0022, { y: 0.0054, z: side * (bw * 0.5 - 0.0011) }, railCol, deckMat, null, { hull: false });
    }
    kit.flush(br.x, gY, br.z, yaw);
    lowKit.box(span, 0.0028, bw, { y: 0.0026 }, deckCol, deckMat, null, { hull: false });
    lowKit.flush(br.x, gY, br.z, yaw);
  }
}

/** Build steampunk canal water channel, stone quay embankments, and early-level footbridge decks. */
function buildCanal(detailToon, lowToon, kit, L, snow) {
  const { pts, w, bridges = [] } = L.canal;
  const gY = L.groundY, hw = w * 0.5;
  const quayCol = snow ? 0xd9e1ea : 0x6f6b64;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-5) continue;
    const tx = (bx - ax) / len, tz = (bz - az) / len, yaw = Math.atan2(tx, tz);
    const nx = -tz, nz = tx;
    const steps = Math.max(2, Math.ceil(len / 0.022));
    // Water surface ribbon with aUv.x = 0 at banks -> 0.55 in center for aPondPaint shoreline foam + ripples
    const pos = [], nrm = [], col = [], uvs = [], idx = [];
    const across = [-1, -0.45, 0.45, 1];
    const foamU = [0.03, 0.45, 0.45, 0.03];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, mx = ax + (bx - ax) * f, mz = az + (bz - az) * f;
      for (let j = 0; j < across.length; j++) {
        pos.push(mx + nx * hw * across[j], gY + 0.00134, mz + nz * hw * across[j]);
        nrm.push(0, 1, 0);
        col.push(1, 1, 1);
        uvs.push(foamU[j], f * len * 8);
      }
      if (k > 0) {
        const r0 = (k - 1) * 4, r1 = k * 4;
        for (let j = 0; j < 3; j++) idx.push(r0 + j, r0 + j + 1, r1 + j + 1, r0 + j, r1 + j + 1, r1 + j);
      }
    }
    const wg = new BufferGeometry();
    wg.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    wg.setAttribute("normal", new BufferAttribute(new Float32Array(nrm), 3));
    wg.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    wg.setAttribute("aMat", new BufferAttribute(new Float32Array(pos.length / 3).fill(MAT.pond), 1));
    wg.setAttribute("aUv", new BufferAttribute(new Float32Array(uvs), 2));
    wg.setIndex(idx);
    detailToon.push(wg);
    lowToon.push(wg.clone());

    // Stone quay embankments along both banks (skip bridge spans)
    for (let k = 0; k < steps; k++) {
      const s0 = (k / steps) * len, s1 = ((k + 1) / steps) * len, sm = (s0 + s1) * 0.5, slen = s1 - s0;
      const mx = ax + tx * sm, mz = az + tz * sm;
      if (bridges.some((br) => Math.hypot(mx - br.x, mz - br.z) < Math.max(br.w * 0.65, w * 0.5))) continue;
      for (const side of [-1, 1]) {
        kit.box(0.0052, 0.0044, slen + 0.0006, {
          x: mx + nx * (hw + 0.0022) * side,
          y: gY + 0.0022,
          z: mz + nz * (hw + 0.0022) * side,
          yaw,
        }, quayCol, MAT.stone, null, { hull: false });
      }
    }
    kit.flush();
  }
  // Low timber/brick footbridge deck at levels 1-2 before canal-bridge iron truss unlocks
  if (L.level < 3) {
    for (const br of bridges) {
      kit.box(w * 1.45, 0.0024, br.w * 0.72, { x: br.x, y: gY + 0.0022, z: br.z, yaw: br.yaw }, 0x8b6242, MAT.wood, null, { hull: false });
      kit.flush();
    }
  }
}

export { Vector3, SKIRT, BODY_R };

/** dev/style-lab.js style A (frozen lab): M1's call, answered with the new island's detailed geometry. */
export function buildIslandGeometry(isl, L) {
  const b = buildIsland(isl, L);
  return { geometry: b.detail.toon, shelf: b.detail.shore, windows: b.detail.glass, chimneys: b.chimneys, flagAt: b.flagAt };
}

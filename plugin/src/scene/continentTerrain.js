/**
 * A continent's land in continent mode (docs/M5-proposal.md 「大陆模式」 3): one landmass per continent,
 * built as its own entry in the engine (id "continent:…", no people): the paved road surface over all
 * of its blocks (the arterials between regions and the ring road along the coast show where no region
 * stands on it), the grass between the ring road and the coast, the parks of removed projects, the cliff,
 * beach and shallows round the natural coastline (continent.js continentCoast), a belt of trees, and the
 * lane markings. The regions (region.js) stand on it a curb higher, each in its own style.
 *
 * Frame: the island frame at the continent's dir. The land is designed flat on the block grid and laid
 * on the sphere azimuthally (continentWorld.js shellPoint): every height is over the planet's real sea, so
 * the ground under any region is where that region's own frame puts it.
 */
import { BufferAttribute, BufferGeometry, Color, Quaternion, Vector3 } from "three";
import { MAT, biomeIndex, hullOf, mergeParts, paveIndex, triCount } from "./geo.js";
import { flatPolygon } from "./terrain.js";
import { inkOf, makeKit } from "./kit.js";
import { cardGeometry, tree } from "./props.js";
import { STATION_DEFS } from "./stations.js";
import { hashString, mulberry32 } from "./util.js";
import { BEACH, ROADS, shellPoint } from "../world/continentWorld.js";
import { continentRoads } from "../world/continent.js";
import { blockOutline, densify, inLoop } from "../world/blocks.js";

const OV = 0.0022;     // the grass lip overhangs the rock by this much
const SKIRT = 0.014;   // the beach runs on under the sea this far
const UP = new Vector3(0, 1, 0);
const MODERN = new Set(["cyberpunk", "outpost", "research"]);

/** The layout of a continent's entry: nobody lives on it, nothing to route; its size for the camera. */
export function continentLayout(isl, { S, R }) {
  const C = isl.continent;
  const empty = { dock: [], workshop: [], shore: [], cheer: [], sit: [], tree: [], ...Object.fromEntries(Object.keys(STATION_DEFS).map((k) => [k, []])) };
  return {
    kind: "continent", continent: C, r: C.reach, rN: C.reach, R, S, groundY: C.gy, level: 1, spec: { seed: isl.seed ?? hashString(isl.id) },
    shape: { reach: C.reach, maxEdge: Math.max(0.1, C.reach - BEACH), islets: [], pond: null, inPond: () => false },
    houses: [], props: [], stations: [], trees: [], fillers: [], leisure: [], extras: [], obstacles: [], nodes: [], mounds: [], paths: [], rails: [],
    spots: empty, loop: null, chatPairs: [], inside: () => false, edge: () => C.reach, dockA: 0, viewA: 0, workA: 0,
    ground: { dirt: [], stone: [], soil: [] },
  };
}

/** 1D value noise along a coast (arc length s), in [-1, 1]. */
function noise1(seed) {
  const h = (i) => { let x = Math.imul(i ^ seed, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x / 4294967296) * 2 - 1; };
  return (s, f) => { const t = s * f, i = Math.floor(t), u = t - i, w = u * u * (3 - 2 * u); return h(i) * (1 - w) + h(i + 1) * w; };
}

/** Outward unit normals of a closed loop, land on its left (design x / z; y up in the grid). */
function loopNormals(pts) {
  const n = pts.length;
  return pts.map((b, i) => {
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n];
    let tx = c[0] - a[0], tz = c[1] - a[1];
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    return [tz, -tx];
  });
}
/** Arc length at each point of a closed loop, and the whole length. */
function arcs(pts) {
  const s = [0];
  for (let i = 1; i <= pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i % pts.length][0] - pts[i - 1][0], pts[i % pts.length][1] - pts[i - 1][1]));
  return s;
}

export function* continentBuildSteps(isl, L) {
  const C = L.continent, R = L.R, gy = C.gy, b = C.b, [ox, oy] = C.origin;
  const seed = (isl.seed ?? hashString(isl.id)) >>> 0;
  const rnd = mulberry32(seed ^ 0x7f4a7c15);
  const D = ([gx, gz]) => [(gx - ox) * b, (gz - oy) * b];
  const map = (x, z, h) => shellPoint(R, x, z, h, gy);
  // ---- what the continent's regions look like: the roads' paving and the land's grass from the majority
  const looks = Object.values(C.styles ?? {});
  const count = (f) => { const m = new Map(); for (const s of looks) m.set(f(s), (m.get(f(s)) ?? 0) + (s.size ?? 1)); return [...m].sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1))[0]?.[0]; };
  const modern = looks.filter((s) => MODERN.has(s.look)).length * 2 >= Math.max(1, looks.length);
  const pave = modern ? "cyberpunk" : "nordic";
  let biome = count((s) => s.biome) ?? "meadow";
  if (biome === "city") biome = "meadow";
  const biomeK = 16 * biomeIndex(biome);
  const roadMat = MAT.grass + biomeK + 256 * paveIndex(pave);
  const grassMat = MAT.grass + biomeK;
  const snow = biome === "snow";

  const out = { toon: [], hull: [], lines: [], glass: [] };
  const lowOut = { toon: [], glass: [] };
  const kit = makeKit(out), lowKit = makeKit({ toon: lowOut.toon, glass: lowOut.glass });
  const cardList = [], glowPts = [];

  const own = C.own ?? {};
  const cellsOf = (pred) => Object.entries(own).filter(([, v]) => pred(v)).map(([k]) => k.split(",").map(Number));
  const land = cellsOf(() => true), parks = cellsOf((v) => v === null);
  const ring = ROADS.ring / 2 / b, art = ROADS.arterial / 2 / b;
  const roadLoops = blockOutline(land, { inset: -ring, join: true });
  // (the coast as continent.js smooths it, every other point: about 3 cm apart)
  const coast = (C.coast ?? []).filter((l) => !l.hole).map((l) => ({ ...l, pts: l.pts.filter((_, i) => i % 2 === 0).map(D) }));

  // ---------------------------------------------------------------- the flat tops
  // (flat tops: their edges a block apart at most and their middles in 6 cm triangles, so they bend with the
  // planet without thousands of slivers; a kerb follows its edge every 3 cm)
  const step = 0.06;
  const dl = (pts) => densify(pts.map(D), 0.12);
  const roadOuter = roadLoops.filter((l) => !l.hole).map((l) => dl(l.pts));
  const roadHoles = roadLoops.filter((l) => l.hole).map((l) => dl(l.pts));
  // (the overview: the same outlines, corners kept, fewer points)
  const roadOuterLow = roadLoops.filter((l) => !l.hole).map((l) => densify(l.pts.map(D), 0.24));
  for (const [i, c] of roadOuter.entries()) {
    const holes = roadHoles.filter((h) => inLoop(c, h[0][0], h[0][1]));
    out.toon.push(flatPolygon(c, holes, gy, roadMat, () => [0.5, 0.5], step));
    lowOut.toon.push(flatPolygon(roadOuterLow[i], [], gy, roadMat, () => [0.5, 0.5], 0.1));
  }
  // (an enclosed bit of sea inside the blocks: a green, not a lake, for now)
  for (const h of roadHoles) out.toon.push(flatPolygon([...h].reverse(), [], gy, grassMat, () => [-1, -1], step));
  // the land between the ring road and the coast: the coast's contour a lip's overhang out
  const tops = [];
  for (const c of coast) {
    const nrm = loopNormals(c.pts);
    const contour = c.pts.map((p, i) => [p[0] + nrm[i][0] * OV, p[1] + nrm[i][1] * OV]);
    const holes = roadOuter.filter((h) => inLoop(contour, h[0][0], h[0][1]));
    tops.push({ contour, holes });
    out.toon.push(flatPolygon(contour, holes, gy, grassMat, () => [-1, -1], step));
    const coarse = contour.filter((_, i) => i % 3 === 0);
    lowOut.toon.push(flatPolygon(coarse, roadOuterLow.filter((h) => inLoop(coarse, h[0][0], h[0][1])), gy, grassMat, () => [-1, -1], 0.1));
  }
  const tcount = (list) => list.reduce((n, g) => n + triCount(g), 0);
  const parts = { tops: tcount(out.toon) };
  yield "c-tops";

  // ---------------------------------------------------------------- the parks: lawns a curb up, trees
  const raised = (loops, h, mat) => {
    for (const l of loops) {
      if (l.hole) continue;
      const c = dl(l.pts);
      const holes = loops.filter((q) => q.hole && inLoop(l.pts, q.pts[0][0], q.pts[0][1])).map((q) => dl(q.pts));
      out.toon.push(flatPolygon(c, holes, h, mat, () => [-1, -1], step));
      for (const loop of [l, ...loops.filter((q) => q.hole && inLoop(l.pts, q.pts[0][0], q.pts[0][1]))]) out.toon.push(curb(densify(loop.pts.map(D), 0.03), h, gy - 0.0015));
      lowOut.toon.push(flatPolygon(densify(l.pts.map(D), 0.24), [], h, mat, () => [-1, -1], 0.1));
    }
  };
  const parkLoops = blockOutline(parks, { inset: art, join: false });
  raised(parkLoops, gy + C.curb, grassMat);
  const trees = [];
  const treeKinds = snow ? ["pine", "pine", "round"] : biome === "tropical" || biome === "oasis" ? ["palm", "round"] : biome === "forest" ? ["pine", "round", "tallPine"] : ["round", "round", "pine"];
  for (const [x, y] of parks) {
    const [cx, cz] = D([x + 0.5, y + 0.5]);
    for (const [dx, dz] of [[-0.25, -0.22], [0.24, -0.2], [-0.2, 0.26], [0.22, 0.24], [0.02, 0.01]]) {
      if (rnd() < 0.25) continue;
      trees.push({ x: cx + (dx + (rnd() - 0.5) * 0.08) * b, z: cz + (dz + (rnd() - 0.5) * 0.08) * b, s: 0.85 + rnd() * 0.4, kind: treeKinds[Math.floor(rnd() * treeKinds.length)], h: gy + C.curb });
    }
  }

  // ---------------------------------------------------------------- the coast
  const coastOut = [], coastLow = [], shore = [], shoreLow = [], hullSrc = [];
  const nz = noise1(seed);
  for (const [ci, c] of coast.entries()) {
    const pts = c.pts, nrm = loopNormals(pts), S = arcs(pts), len = S[pts.length];
    // per point: how beachy, the lip's scallop, the strata's wobble
    const prof = pts.map((p, i) => {
      const s = S[i];
      const beachy = Math.min(1, Math.max(0, 0.45 + 0.55 * nz(s + ci * 31, 3.1)));
      const lipH = 0.0026 + 0.0022 * Math.abs(Math.sin(s * 160 + 1.6 * Math.sin(s * 23)));
      const yTop = gy - lipH - 0.0008;
      const beachH = Math.min(yTop - 0.004, 0.005 + 0.007 * beachy);
      const cliffH = Math.max(0.003, yTop - beachH);
      const sc = Math.min(1.7, Math.max(0.35, cliffH / 0.05));
      const footOff = (0.0088 + 0.0016 * nz(s * 1.7 + 5, 9)) * sc;
      const water = footOff + Math.max(0.004, beachH / (0.46 * (0.85 + 0.3 * (1 - beachy))));
      const f1 = nz(s + 11, 40), f2 = nz(s + 23, 34);
      return { lipH, yTop, beachH, cliffH, sc, footOff, water, f1, f2 };
    });
    // (far out — the beach's foot, the shallows — the normals of the coast smoothed over a few points: in a
    // cove the offsets would cross and fold the water over itself)
    const nrmS = nrm.map((_, i) => {
      let x = 0, z = 0;
      for (let k = -6; k <= 6; k++) { const q = nrm[(i + k + nrm.length) % nrm.length]; x += q[0]; z += q[1]; }
      const l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    });
    const at = (i, off, h) => {
      const t = Math.min(1, Math.max(0, off / 0.03)), p = pts[i];
      let nx = nrm[i][0] * (1 - t) + nrmS[i][0] * t, nz2 = nrm[i][1] * (1 - t) + nrmS[i][1] * t;
      const l = Math.hypot(nx, nz2) || 1;
      nx /= l; nz2 /= l;
      return [p[0] + nx * off, h, p[1] + nz2 * off];
    };
    // (rows: [point(i) → design [x, h, z], shade, uv(i)]; one geometry per paint)
    const lip = [
      [(i) => at(i, OV, gy), 1], [(i) => at(i, OV + 0.0009, gy - 0.0011), 1],
      [(i) => at(i, OV + 0.0005, gy - prof[i].lipH), 0.82], [(i) => at(i, -0.0016, gy - prof[i].lipH - 0.0008), 0.45],
    ];
    const yAt = (i, t) => prof[i].yTop + (prof[i].beachH - prof[i].yTop) * t;
    const rock = [
      [(i) => at(i, -0.0016 * prof[i].sc, yAt(i, 0)), 1],
      [(i) => at(i, (-0.0006 + 0.0011 * prof[i].f1) * prof[i].sc, yAt(i, 0.3)), 0.8],
      [(i) => at(i, (0.0018 + 0.0011 * prof[i].f1) * prof[i].sc, yAt(i, 0.33)), 0.95],
      [(i) => at(i, (0.0028 + 0.0011 * prof[i].f2) * prof[i].sc, yAt(i, 0.64)), 0.8],
      [(i) => at(i, (0.005 + 0.0011 * prof[i].f2) * prof[i].sc, yAt(i, 0.67)), 0.95],
      [(i) => at(i, prof[i].footOff, prof[i].beachH), 0.8],
    ];
    const sand = [
      [(i) => at(i, prof[i].footOff, prof[i].beachH), 1],
      [(i) => at(i, prof[i].footOff + (prof[i].water - prof[i].footOff) * 0.45, prof[i].beachH * 0.5), 1],
      [(i) => at(i, prof[i].water, 0), 1],
      [(i) => at(i, prof[i].water + SKIRT, -0.008), 1],
    ];
    const angK = (Math.PI * 2 * Math.max(1, Math.round(len / 1.2))) / len; // (aAng: a whole number of turns round the loop)
    coastOut.push(sweep(pts.length, lip, MAT.lip + biomeK, null));
    coastOut.push(sweep(pts.length, rock, MAT.rock + biomeK, () => [0, 0]));
    coastOut.push(sweep(pts.length, sand, MAT.sand + biomeK, (i, p) => [p[1], 0]));
    // the overview and the outline: every third point, lip to the beach's foot in two rows
    const lowIdx = pts.map((_, i) => i).filter((i) => i % 3 === 0);
    const sub = (rows) => rows.map(([f, sh]) => [(k) => f(lowIdx[k]), sh]);
    const lowRows = [[(i) => at(i, OV, gy), 1], [(i) => at(i, -0.0016, prof[i].yTop), 0.7]];
    const lowRock = [[(i) => at(i, -0.0016, prof[i].yTop), 1], [(i) => at(i, prof[i].footOff, prof[i].beachH), 0.85]];
    const lowSand = [[(i) => at(i, prof[i].footOff, prof[i].beachH), 1], [(i) => at(i, prof[i].water, 0), 1], [(i) => at(i, prof[i].water + SKIRT, -0.008), 1]];
    coastLow.push(sweep(lowIdx.length, sub(lowRows), MAT.lip + biomeK, null), sweep(lowIdx.length, sub(lowRock), MAT.rock + biomeK, () => [0, 0]), sweep(lowIdx.length, sub(lowSand), MAT.sand + biomeK, (k, p) => [p[1], 0]));
    hullSrc.push(sweep(lowIdx.length, sub([...lowRows, ...lowRock.slice(1), ...lowSand.slice(1)]), 0, null));
    // the shallows: rings at distances from the waterline (aD), round the loop (aAng)
    const ringAt = (Ds, idx) => {
      const cols = idx.length + 1, pos = new Float32Array(Ds.length * cols * 3), dd = new Float32Array(Ds.length * cols), ang = new Float32Array(Ds.length * cols);
      for (let r = 0; r < Ds.length; r++) for (let j = 0; j < cols; j++) {
        const i = idx[j % idx.length];
        const p = map(...((q) => [q[0], q[2]])(at(i, prof[i].water + Ds[r], 0)), 0.0005);
        const k = r * cols + j;
        pos.set(p, k * 3); dd[k] = Ds[r]; ang[k] = (j === idx.length ? len : S[i]) * angK;
      }
      const ix = [];
      for (let r = 0; r + 1 < Ds.length; r++) for (let j = 0; j < idx.length; j++) { const A = r * cols + j, B = A + 1, Cc = A + cols, Dd = Cc + 1; ix.push(A, Cc, B, B, Cc, Dd); }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setAttribute("aD", new BufferAttribute(dd, 1));
      g.setAttribute("aAng", new BufferAttribute(ang, 1));
      g.setAttribute("aTint", new BufferAttribute(new Float32Array(dd.length).fill(snow ? 2 : biome === "tropical" || biome === "oasis" ? 1 : 0), 1));
      g.setIndex(ix);
      return g;
    };
    shore.push(ringAt([-0.006, -0.002, 0, 0.0015, 0.003, 0.0045, 0.0065, 0.009, 0.012, 0.016, 0.022, 0.03, 0.04, 0.055, 0.075], pts.map((_, i) => i)));
    shoreLow.push(ringAt([-0.004, 0, 0.004, 0.012, 0.03, 0.06], lowIdx));
    // the tree belt: in from the coast, clear of the ring road
    for (let s0 = rnd() * 0.05; s0 < len; s0 += 0.07 + rnd() * 0.08) {
      let i = 0;
      while (i + 1 < pts.length && S[i + 1] < s0) i++;
      const inw = 0.016 + rnd() * 0.03;
      const x = pts[i][0] - nrm[i][0] * inw, z = pts[i][1] - nrm[i][1] * inw;
      const clear = roadOuter.every((h) => !inLoop(h, x, z) && h.every((q) => Math.hypot(q[0] - x, q[1] - z) > 0.016));
      if (!clear || !tops.some((t) => inLoop(t.contour, x, z))) continue;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.022)) continue;
      trees.push({ x, z, s: 0.8 + rnd() * 0.4, kind: treeKinds[Math.floor(rnd() * treeKinds.length)], h: gy });
    }
    /** a band along the loop, rows across it (design points, shaded, mapped onto the sphere) */
    function sweep(n, rows, mat, uvOf) {
      const cols = n + 1, nr = rows.length;
      const pos = new Float32Array(nr * cols * 3), loc = new Float32Array(nr * cols * 3), col = new Float32Array(nr * cols * 3), uv = new Float32Array(nr * cols * 2);
      for (let r = 0; r < nr; r++) for (let j = 0; j < cols; j++) {
        const i = j % n, p = rows[r][0](i), k = r * cols + j;
        pos.set(map(p[0], p[2], p[1]), k * 3);
        loc.set([p[0], p[1] - gy, p[2]], k * 3);
        col.fill(rows[r][1], k * 3, k * 3 + 3);
        if (uvOf) uv.set(uvOf(i, p), k * 2);
      }
      const ix = [];
      for (let r = 0; r + 1 < nr; r++) for (let j = 0; j < n; j++) { const A = r * cols + j, Dd = A + 1, B = A + cols, Cc = B + 1; ix.push(A, B, Cc, A, Cc, Dd); }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      // (the seam: column 0 and column n are the same points)
      const nn = g.attributes.normal;
      for (let r = 0; r < nr; r++) { const a = r * cols, z = a + n; const x = nn.getX(a) + nn.getX(z), y = nn.getY(a) + nn.getY(z), w = nn.getZ(a) + nn.getZ(z), l = Math.hypot(x, y, w) || 1; nn.setXYZ(a, x / l, y / l, w / l); nn.setXYZ(z, x / l, y / l, w / l); }
      g.setAttribute("color", new BufferAttribute(col, 3));
      g.setAttribute("aMat", new BufferAttribute(new Float32Array(nr * cols).fill(mat), 1));
      g.setAttribute("aUv", new BufferAttribute(uv, 2));
      g.setAttribute("aLocal", new BufferAttribute(loc, 3));
      g.userData.mapped = true;
      return g;
    }
  }
  out.toon.push(...coastOut);
  parts.coast = tcount(coastOut);
  parts.parks = tcount(out.toon) - parts.coast - parts.tops;
  lowOut.toon.push(...coastLow);
  if (hullSrc.length) {
    const pos = mergeParts(hullSrc.map((g) => { const h = new BufferGeometry(); h.setAttribute("position", g.attributes.position.clone()); h.setIndex(g.index.clone()); g.dispose(); return h; }));
    const h = hullOf(pos, inkOf(snow ? 0x9aaabd : 0x8a7a6a), 1);
    h.userData.mapped = true;
    out.hull.push(h);
    pos.dispose();
  }
  yield "c-coast";

  // ---------------------------------------------------------------- the lane markings on the arterials and the ring road
  {
    const roads = continentRoads({ cells: Object.fromEntries(Object.entries(own).filter(([, v]) => v)), parks: Object.entries(own).filter(([, v]) => v === null).map(([k]) => k) });
    const dash = modern ? 0xd6ae61 : 0xf2efe6;
    for (const seg of [...roads.arterials, ...roads.ring]) {
      const [ax, az] = D([seg[0], seg[1]]), [bx, bz] = D([seg[2], seg[3]]);
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.08) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len, yaw = Math.atan2(tx, tz);
      // (stop short of the junctions)
      for (let s = 0.045; s < len - 0.04; s += 0.034) kit.box(0.0018, 0.0003, 0.014, { x: ax + tx * s, y: gy + 0.00015, z: az + tz * s, yaw }, dash, MAT.plain, null, { hull: false });
    }
    kit.flush();
  }
  yield "c-lanes";

  // ---------------------------------------------------------------- trees (parks and the coast belt)
  for (const [ti, t] of trees.entries()) {
    const c0 = cardList.length;
    tree(kit, cardList, rnd, t, { S: L.S, groundY: t.h, biome });
    for (let i = c0; i < cardList.length; i++) cardList[i].anchor ??= [t.x, t.h, t.z];
    kit.flush(t.x, t.h, t.z);
    tree(lowKit, null, rnd, t, { S: L.S, groundY: t.h, biome, low: true });
    lowKit.flush(t.x, t.h, t.z);
    if (ti % 16 === 15) yield "c-trees";
  }
  parts.trees = tcount(out.toon) - parts.tops - parts.coast - parts.parks;
  parts.hull = tcount(out.hull);
  const cards = cardList.length ? cardGeometry(rnd, cardList, [], [], gy, [new Color(0x3f8f4e), new Color(0x9fd46a)], []) : null;

  // ---------------------------------------------------------------- onto the sphere
  const bend = shellBend(R, gy);
  for (const list of [out.toon, out.hull, out.lines, out.glass, lowOut.toon, lowOut.glass]) for (const g of list) if (g && !g.userData.mapped) bend(g);
  if (cards) bend(cards);
  yield "c-bend";
  const detail = { toon: mergeParts(out.toon), hull: mergeParts(out.hull), lines: null, glass: mergeParts(out.glass), cards, shore: mergeParts(shore) };
  const low = { toon: mergeParts(lowOut.toon), glass: mergeParts(lowOut.glass), shore: mergeParts(shoreLow) };
  return {
    detail, low, glowPts, chimneys: [], doors: [], flagAt: [0, gy, 0], seaRocks: [], half: 0.05, movers: [], steam: [], stacks: [],
    // (the road surface's uv points at the middle of this tile: paved all over)
    mask: { half: 0.05, draw: (g, m) => { g.save(); g.fillStyle = "rgb(0,255,0)"; g.fillRect(m.x0, m.y0, m.size, m.size); g.restore(); } },
    stats: { triangles: triCount(detail.toon) + triCount(detail.hull) + triCount(detail.cards) + triCount(detail.glass), low: triCount(low.toon) + triCount(low.glass), cards: cardList.length, trees: trees.length, parts },
  };

  /** the curb round a raised lawn or a region's ground: a strip from its top down under the road */
  function curb(loop, top, bottom) {
    const n = loop.length, cols = n + 1;
    const pos = new Float32Array(2 * cols * 3), nrm = new Float32Array(2 * cols * 3);
    const nn = loopNormals(loop);
    for (let j = 0; j < cols; j++) {
      const i = j % n, [x, z] = loop[i];
      pos.set([x, top, z], j * 3); pos.set([x, bottom, z], (cols + j) * 3);
      nrm.set([nn[i][0], 0, nn[i][1]], j * 3); nrm.set([nn[i][0], 0, nn[i][1]], (cols + j) * 3);
    }
    const ix = [];
    for (let j = 0; j < n; j++) { const A = j, B = j + 1, Cc = cols + j, Dd = cols + j + 1; ix.push(A, Cc, B, B, Cc, Dd); }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("normal", new BufferAttribute(nrm, 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(2 * cols * 3).fill(0.86), 3));
    g.setAttribute("aMat", new BufferAttribute(new Float32Array(2 * cols).fill(MAT.plain), 1));
    g.setAttribute("aUv", new BufferAttribute(new Float32Array(2 * cols * 2), 2));
    g.setIndex(ix);
    return g;
  }
}

/**
 * Bend continent geometry onto the planet: a vertex at design (x, h, z) goes to the sphere of radius
 * R + h over the design point (x, z) (shellPoint). Geometry made with the kit (trees) bends as a whole
 * about its anchor, tilted to the planet's normal there. aLocal (design, y from the ground) is set first.
 */
export function shellBend(R, gy) {
  const q = new Quaternion(), v = new Vector3(), n = new Vector3();
  return (g) => {
    const pos = g.attributes.position, nrm = g.attributes.normal, N = pos.count;
    if (g.attributes.aMat && !g.attributes.aLocal) {
      const loc = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { loc[i * 3] = pos.getX(i); loc[i * 3 + 1] = pos.getY(i) - gy; loc[i * 3 + 2] = pos.getZ(i); }
      g.setAttribute("aLocal", new BufferAttribute(loc, 3));
    }
    const anchor = g.userData?.anchor ?? null, per = g.userData?.anchors ?? null;
    if (anchor) {
      const [ax, ay, az] = anchor;
      const p0 = shellPoint(R, ax, az, ay, gy);
      q.setFromUnitVectors(UP, n.set(p0[0], p0[1] + R, p0[2]).normalize());
      for (let i = 0; i < N; i++) {
        v.set(pos.getX(i) - ax, pos.getY(i) - ay, pos.getZ(i) - az).applyQuaternion(q);
        pos.setXYZ(i, p0[0] + v.x, p0[1] + v.y, p0[2] + v.z);
        if (nrm) { v.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).applyQuaternion(q); nrm.setXYZ(i, v.x, v.y, v.z); }
      }
    } else {
      for (let i = 0; i < N; i++) {
        const k = i * 3;
        const ax = per && Number.isFinite(per[k]) ? per[k] : pos.getX(i), az = per && Number.isFinite(per[k]) ? per[k + 2] : pos.getZ(i);
        const ay = per && Number.isFinite(per[k]) ? per[k + 1] : pos.getY(i);
        const p0 = shellPoint(R, ax, az, ay, gy);
        q.setFromUnitVectors(UP, n.set(p0[0], p0[1] + R, p0[2]).normalize());
        v.set(pos.getX(i) - ax, pos.getY(i) - ay, pos.getZ(i) - az).applyQuaternion(q);
        pos.setXYZ(i, p0[0] + v.x, p0[1] + v.y, p0[2] + v.z);
        if (nrm && !g.userData?.keepNormals) { v.set(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).applyQuaternion(q); nrm.setXYZ(i, v.x, v.y, v.z); }
      }
    }
    pos.needsUpdate = true;
    g.userData.mapped = true;
    g.computeBoundingSphere?.();
    return g;
  };
}

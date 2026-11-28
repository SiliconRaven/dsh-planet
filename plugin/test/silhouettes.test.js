// Island silhouettes (terrain.js SILHOUETTES): the seed picks one (a blueprint's plan.shape may name
// one), the outlines really differ — elongated, a deep bay on one flank, two or three lobes, a tail, a
// ragged coast — the small islands keep only a hint of theirs, and on every one, forced, the layout
// guarantees still hold: every home, the dock on an ordinary stretch reaching the water, the plaza on
// the land, the land within its room, everyone somewhere real and reachable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SILHOUETTES, islandShape, silhouetteOf } from "../src/scene/terrain.js";
import { BODY_R, layoutIsland, readBlueprint, routeOn, spotProblem } from "../src/scene/islands.js";
import { boxesOverlap, lotBox } from "../src/scene/plan.js";
import { buildIsland } from "../src/scene/build.js";
import { assignPeople } from "../src/scene/assign.js";
import { JOBS } from "../src/scene/jobs.js";
import { stationBudget } from "../src/scene/stations.js";
import { housesOf, islandSize } from "../src/shared/growth.js";

const TAU = Math.PI * 2;
const islandOf = (n, seed, o = {}) => ({
  id: `s${n}-${seed}-${o.house ?? "c"}`, kind: "workspace", residents: n, seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: { size: o.size ?? islandSize(n), level: o.level ?? 4, houses: Array.from({ length: housesOf(n) }, (_, i) => ({ floors: 1 + ((seed + i) % 2) })), lively: true, specialty: [] },
  style: { biome: o.biome ?? "meadow", houseStyle: o.house ?? "cottage", terrain: o.terrain ?? "plain", palette: 0, extras: [], preset: null, custom: false },
});
const shapeOf = (seed, size, silhouette, terrain = "plain") => islandShape({ seed: (seed * 2654435761) >>> 0, rN: 0.2 * size, R: 1, terrain, size, level: 4, dockA: (seed * 2.4) % TAU, silhouette });

/** an outline's aspect (the area's principal axes), deepest bay (in from the convex hull, × the farthest
 *  reach), its bays deeper than 4 %, and how far its farthest point reaches past the median */
function features(s, N = 360) {
  const P = [];
  for (let i = 0; i < N; i++) { const a = (i / N) * TAU, e = s.edge(a); P.push([Math.cos(a) * e, Math.sin(a) * e, e]); }
  const es = P.map((p) => p[2]).sort((a, b) => a - b), mx = es[N - 1];
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < N; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % N], t = (x0 * z1 - x1 * z0) / 2;
    sxx += (t * (x0 * x0 + x0 * x1 + x1 * x1)) / 6; szz += (t * (z0 * z0 + z0 * z1 + z1 * z1)) / 6; sxz += (t * (2 * x0 * z0 + x0 * z1 + x1 * z0 + 2 * x1 * z1)) / 12;
  }
  const tr = sxx + szz, d = Math.sqrt(Math.max(0, (tr * tr) / 4 - (sxx * szz - sxz * sxz)));
  const pts = P.map(([x, z]) => [x, z]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...pts].reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
  const hull = [...lo.slice(0, -1), ...up.slice(0, -1)];
  const inFrom = P.map(([x, z]) => {
    let m = Infinity;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      m = Math.min(m, Math.abs(((x - a[0]) * (b[1] - a[1]) - (z - a[1]) * (b[0] - a[0])) / l));
    }
    return m / mx;
  });
  let bays = 0;
  for (let i = 0; i < N; i++) if (inFrom[i] > 0.04 && inFrom[(i + N - 1) % N] <= 0.04) bays++;
  return { aspect: Math.sqrt((tr / 2 + d) / (tr / 2 - d)), depth: Math.max(...inFrom), bays, reach: mx / es[N >> 1] };
}
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
function statsOf(silhouette, size, n = 30) {
  const all = Array.from({ length: n }, (_, i) => features(shapeOf(i + 1, size, silhouette)));
  return Object.fromEntries(Object.keys(all[0]).map((k) => [k, mean(all.map((f) => f[k]))]));
}

function walkable(L, from, to) {
  let [x, z] = from;
  for (const [nx, nz] of routeOn(L, from, to)) {
    const n = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / 0.0015));
    for (let i = 1; i <= n; i++) {
      const px = x + ((nx - x) * i) / n, pz = z + ((nz - z) * i) / n;
      if (Math.hypot(px - to[0], pz - to[1]) < 0.012) continue;
      if (spotProblem(L, px, pz)) return false;
    }
    x = nx; z = nz;
  }
  return true;
}
const boxOf = (h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d });

test("silhouettes: the seed picks one, the same at every size; round is one of seven; a blueprint may name one", () => {
  const count = {};
  for (let i = 0; i < 3000; i++) { const s = silhouetteOf((i * 2654435761) >>> 0); count[s] = (count[s] ?? 0) + 1; }
  assert.deepEqual(Object.keys(count).sort(), [...SILHOUETTES].sort());
  for (const id of SILHOUETTES) assert.ok(count[id] > 3000 * 0.08 && count[id] < 3000 * 0.25, `${id}: ${count[id]} of 3000`);
  // the same seed, the same outline; growing only makes it bolder
  for (let seed = 1; seed <= 12; seed++) {
    const A = shapeOf(seed, 2, null), B = shapeOf(seed, 2, null);
    for (let k = 0; k < 90; k++) assert.equal(A.edge(k * 0.07), B.edge(k * 0.07));
    assert.equal(shapeOf(seed, 0.9, null).silhouette, A.silhouette, "the silhouette does not change as the island grows");
  }
  // a blueprint names one; "auto" (or anything else) is the seed's
  assert.equal(readBlueprint({ plan: { shape: "clover" } }).shape, "clover");
  for (const v of ["auto", "spiral", 3, null]) assert.equal(readBlueprint({ plan: { shape: v } }).shape, null);
  const isl = islandOf(14, 3, { house: "medieval" });
  const sig = (L) => JSON.stringify([L.houses.map((h) => [h.x, h.z]), L.streets.map((s) => s.pts), Array.from({ length: 36 }, (_, k) => L.edge(k / 6))]);
  assert.equal(sig(layoutIsland(isl, { bp: { plan: { shape: "auto" } } })), sig(layoutIsland(isl)));
  for (const id of SILHOUETTES) assert.equal(layoutIsland(isl, { bp: { plan: { shape: id } } }).shape.silhouette, id);
  // an archipelago's silhouette is its islets: its main island stays round unless a blueprint asks
  for (let seed = 1; seed <= 12; seed++) assert.equal(shapeOf(seed, 2, null, "archipelago").silhouette, "round");
  assert.equal(shapeOf(1, 2, "peanut", "archipelago").silhouette, "peanut");
});

test("silhouettes: the outlines really differ — elongated, one deep bay, two and three lobes, a tail, a ragged coast", () => {
  const S = Object.fromEntries(SILHOUETTES.map((id) => [id, statsOf(id, 2.2)]));
  const fmt = (id) => `${id}: ${Object.entries(S[id]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`;
  // the round one: nearly as wide as long, shallow bays
  assert.ok(S.round.aspect < 1.2 && S.round.depth < 0.1, fmt("round"));
  // oval: elongated, convex
  assert.ok(S.oval.aspect > 1.45 && S.oval.depth < 0.06, fmt("oval"));
  // kidney: one deep bay
  assert.ok(S.kidney.depth > 0.13 && Math.abs(S.kidney.bays - 1) < 0.1, fmt("kidney"));
  // peanut: elongated, pinched in on both sides
  assert.ok(S.peanut.aspect > 1.4 && S.peanut.depth > 0.1 && Math.abs(S.peanut.bays - 2) < 0.1, fmt("peanut"));
  // clover: three notches between three lobes
  assert.ok(S.clover.depth > 0.14 && Math.abs(S.clover.bays - 3) < 0.1, fmt("clover"));
  // tail: one point reaching well past the body
  assert.ok(S.tail.reach > 1.25 && S.tail.reach > S.round.reach + 0.12, fmt("tail"));
  // ragged: many coves
  assert.ok(S.ragged.bays > 4 && S.ragged.depth > 0.15, fmt("ragged"));
  // (and each stands apart from the round one on what makes it itself)
  assert.ok(S.oval.aspect > S.round.aspect + 0.3 && S.kidney.depth > S.round.depth * 2 && S.clover.bays > S.round.bays + 1.5 && S.ragged.bays > S.round.bays + 3);
  // the smallest islands keep only a hint of theirs: room for their homes
  for (const id of SILHOUETTES) {
    const s = statsOf(id, 0.9, 16);
    assert.ok(s.aspect < 1.22 && s.depth < 0.1, `${id} at size 0.9: aspect ${s.aspect.toFixed(2)}, depth ${s.depth.toFixed(2)}`);
  }
});

test("silhouettes, each forced: every home, the dock reaching the water from an ordinary stretch, the plaza on land, everyone real and reachable", () => {
  const STY = ["cottage", "cyberpunk", "chinese", "nordic", "mushroom", "steampunk", "medieval", "wafu"];
  const TER = ["plain", "hills", "cliffs", "lake", "plain", "archipelago"];
  const now = 1_700_000_000;
  let k = 0;
  for (const id of SILHOUETTES) for (const n of [2, 6, 14, 30]) {
    k++;
    const house = STY[k % STY.length], terrain = TER[k % TER.length], level = 1 + (k % 6);
    const isl = islandOf(n, 40 + k, { house, terrain, level, biome: k % 5 === 0 ? "jiangnan" : "meadow" });
    const L = layoutIsland(isl, { bp: { plan: { shape: id } } });
    const label = `${id} n${n} ${house} ${terrain} lv${level}`;
    const s = L.shape;
    assert.equal(s.silhouette, id, label);
    // the coast: one point per angle, out of the plaza's way, within the island's room
    for (let i = 0; i < 720; i++) { const e = L.edge((i / 720) * TAU); assert.ok(Number.isFinite(e) && e > L.loopR + 0.05, `${label}: coast ${e} at ${i}`); }
    assert.ok(s.reach <= s.room + 1e-6, `${label}: land ${s.reach} beyond its room ${s.room}`);
    for (const p of L.loop) assert.equal(spotProblem(L, p[0], p[1]), null, `${label}: the stroll loop round the plaza`);
    // the dock: on a stretch that runs square to it, in from the farthest reach (for non-round silhouettes), out to the water
    const a = L.dockA, e = L.edge(a), slope = (L.edge(a + 0.02) - L.edge(a - 0.02)) / 0.04 / e;
    assert.ok(Math.abs(slope) < 0.5, `${label}: the dock on a slant (${slope.toFixed(2)})`);
    if (id !== "round") assert.ok(e < s.maxEdge * 0.98, `${label}: the dock at the island's farthest point`);
    assert.ok(L.dock.from < e && s.prof.waterR(a) < L.dock.to, `${label}: the dock from the land to the water`);
    assert.ok(L.spots.dock.length >= 2, `${label}: ${L.spots.dock.length} dock spots`);
    // homes: all of them, on the land, not on each other, doors to a street and walkable
    assert.equal(L.houses.length, housesOf(n), `${label}: every home`);
    const boxes = [...L.houses, ...L.fillers].map(boxOf);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!boxesOverlap(boxes[i], boxes[j], -0.001), `${label}: buildings overlap`);
    for (const h of L.houses) {
      for (const [cx, cz] of [[h.x, h.z], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => [h.x + (u * h.w) / 2 * Math.cos(h.yaw) + (v * h.d) / 2 * Math.sin(h.yaw), h.z - (u * h.w) / 2 * Math.sin(h.yaw) + (v * h.d) / 2 * Math.cos(h.yaw)])]) {
        assert.ok(L.inside(cx, cz, 0), `${label}: house ${h.i} in the sea`);
      }
      assert.equal(spotProblem(L, h.door[0], h.door[1]), null, `${label}: door of house ${h.i}`);
      assert.ok(walkable(L, L.loop[0], h.door), `${label}: door of house ${h.i} shut off`);
    }
    // work places, M1's places, the games: there, on good spots, reachable
    const kinds = L.stations.map((st) => st.kind);
    assert.ok(kinds.length >= 3 && kinds.length <= stationBudget(L.r) + 2, `${label}: stations ${kinds}`);
    assert.deepEqual(kinds.slice(0, 3), ["site", "machine", "desk"], `${label}: the work stations first`);
    assert.ok(L.spots.workshop.length >= 6 && L.spots.shore.length >= 4, `${label}: ${L.spots.workshop.length} work, ${L.spots.shore.length} shore`);
    for (const st of L.stations) for (const b of st.blocks) assert.ok(L.inside(b.x, b.z, b.rad), `${label}: ${st.kind} off the land`);
    for (const q of [...L.stations.flatMap((st) => st.slots), ...L.spots.workshop, ...L.spots.shore, ...L.leisure.flatMap((g) => g.slots)]) {
      assert.equal(spotProblem(L, q[0], q[1]), null, `${label}: spot (${q[0].toFixed(3)}, ${q[1].toFixed(3)})`);
      assert.ok(walkable(L, L.loop[0], q), `${label}: (${q[0].toFixed(3)}, ${q[1].toFixed(3)}) cannot be walked to`);
    }
    // a crowd: everyone placed somewhere real, apart, at a station this island has
    const crowd = Array.from({ length: Math.min(14, n + 4) }, (_, i) => ({
      id: `c${i}`, islandId: isl.id, parentId: null, sub: false, state: i < 8 ? "working" : "idle",
      activity: i < 8 ? ["edit", "run", "read", "search", "web", "agent", "think", "edit"][i] : ["stroll", "fish", "sit", "doze"][i % 4],
      spot: i < 8 ? "workshop" : ["roam", "shore", "plaza", "door"][i % 4], pose: "stand", prop: null, house: i % L.houses.length, updatedAt: now * 1000 - i * 60000,
    }));
    const r = assignPeople({ people: crowd, layoutOf: () => L, assigned: new Map(), t: now + k, night: k % 2 === 0 });
    assert.equal(r.out.length, crowd.length, `${label}: everyone placed`);
    const rest = r.out.filter((o) => !o.loop);
    for (const o of rest) {
      assert.equal(spotProblem(L, o.target[0], o.target[1]), null, `${label}: ${o.person.id} (${o.job}) on a bad spot`);
      assert.ok(walkable(L, L.loop[0], o.target), `${label}: ${o.person.id} (${o.job}) cannot walk there`);
      if (o.job && JOBS[o.job].station) assert.ok(L.stations.some((st) => st.kind === o.pool), `${label}: ${o.job} at a ${o.pool} that is not there`);
    }
    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
      assert.ok(Math.hypot(rest[i].target[0] - rest[j].target[0], rest[i].target[1] - rest[j].target[1]) >= 2 * BODY_R - 1e-6, `${label}: two people on one spot`);
    }
  }
});

test("silhouettes: every one builds (no NaN in the ground), its islets clear of its coast", () => {
  for (const [i, id] of SILHOUETTES.entries()) {
    const isl = islandOf(20, 70 + i, { terrain: i % 2 ? "cliffs" : "archipelago", level: 5 });
    const L = layoutIsland(isl, { bp: { plan: { shape: id } } });
    const b = buildIsland(isl, L);
    const pos = b.detail.toon.attributes.position.array;
    for (let j = 0; j < pos.length; j++) assert.ok(Number.isFinite(pos[j]), `${id}: NaN in the ground`);
    for (const q of L.shape.islets) {
      for (let t = 0; t < 24; t++) {
        const x = q.x + Math.cos((t / 24) * TAU) * q.r, z = q.z + Math.sin((t / 24) * TAU) * q.r;
        assert.ok(!L.inside(x, z, 0), `${id}: islet on the main island`);
      }
    }
  }
});

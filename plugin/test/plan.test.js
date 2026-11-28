// M4 (docs/M4-style-character.md §1, §5): each style plans its town (plan.js) — the same island gives
// the same plan, homes stand on lots along the streets, the style's own buildings fill a share of the
// rest; and a populated island switched through every style and level keeps everyone somewhere real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BODY_R, layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { PLAN_OF, COAST_KIND, boxesOverlap, lotBox, planKindOf } from "../src/scene/plan.js";
import { COAST_OF_LOOK } from "../src/scene/coast.js";
import { assignPeople } from "../src/scene/assign.js";
import { JOBS } from "../src/scene/jobs.js";
import { STATION_DEFS } from "../src/scene/stations.js";
import { housesOf, islandSize } from "../src/shared/growth.js";
import { HOUSE_STYLES } from "../src/shared/styles.js";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";

const STYLES = Object.keys(HOUSE_STYLES);
const islandOf = (n, seed, o = {}) => ({
  id: `p${n}-${seed}-${o.house ?? "c"}`, kind: "workspace", residents: n, seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: { size: o.size ?? islandSize(n), level: o.level ?? 4, houses: Array.from({ length: housesOf(n) }, (_, i) => ({ floors: 1 + ((seed + i) % 2) })), lively: true, specialty: o.specialty ?? [] },
  style: { biome: o.biome ?? "meadow", houseStyle: o.house ?? "cottage", terrain: o.terrain ?? "plain", palette: 0, extras: [], preset: null, custom: false },
});
/** a home's footprint as a box (front +Z of its yaw) */
const boxOf = (h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d });
/** distance from a point to the nearest painted street or path, less its half width */
function pathGap(L, x, z) {
  let m = Infinity;
  const seg = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-12; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
  for (const g of [...L.ground.stone, ...L.ground.dirt]) if (g.pts) for (let i = 0; i + 1 < g.pts.length; i++) m = Math.min(m, seg(g.pts[i], g.pts[i + 1]) - g.w);
  return m;
}
/** walk the route sampled every 1.5 mm: nothing in the way but the thing you walk up to */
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
/** homes and buildings do not overlap; every door faces a street or path */
function townOk(L, label) {
  const boxes = [...L.houses.map((h) => ({ what: `house ${h.i}`, B: boxOf(h) })), ...L.fillers.map((f) => ({ what: f.id ?? "block", B: boxOf(f) }))];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    assert.ok(!boxesOverlap(boxes[i].B, boxes[j].B, -0.001), `${label}: ${boxes[i].what} overlaps ${boxes[j].what}`);
  }
  for (const h of L.houses) {
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    // (the way out of the door reaches a painted street within a few steps)
    const ok = [0.006, 0.02, 0.04, 0.06].some((d) => pathGap(L, h.door[0] + fx * d, h.door[1] + fz * d) < 0.004);
    assert.ok(ok, `${label}: the door of house ${h.i} faces no street`);
  }
}

test("plans: every style has its kind and its coast; the same island gives the same plan", () => {
  assert.deepEqual(Object.keys(PLAN_OF).sort(), [...STYLES].sort());
  assert.equal(planKindOf("someday"), "organic");
  assert.deepEqual(COAST_KIND, COAST_OF_LOOK);
  for (const [house, kind] of Object.entries({ cyberpunk: "ringGrid", research: "grid", chinese: "axis", medieval: "square", nordic: "harbor", mushroom: "organic" })) {
    const isl = islandOf(14, 9, { house, level: 5 });
    const A = layoutIsland(isl), B = layoutIsland(isl);
    assert.equal(A.plan.kind, kind, house);
    const sig = (L) => JSON.stringify([L.houses.map((h) => [h.x, h.z, h.yaw]), L.fillers.map((f) => [f.x, f.z, f.id]), L.streets.map((s) => s.pts), L.leisure.map((g) => [g.id, g.x, g.z])]);
    assert.equal(sig(A), sig(B), `${house}: deterministic`);
    assert.ok(A.coast.length > 10 && A.coast.every((c) => c.kind === COAST_OF_LOOK[house] && [c.x0, c.z0, c.x1, c.z1].every(Number.isFinite)), `${house}: coast segments`);
  }
});

test("plans: homes on lots along the streets, the style's own buildings grow with the level, not with the people", () => {
  for (const house of ["cyberpunk", "chinese", "medieval", "mediterranean", "mushroom", "steampunk"]) {
    let prev = -1;
    for (const level of [1, 3, 6]) {
      const L = layoutIsland(islandOf(18, 4, { house, level, size: 2.2 }));
      assert.equal(L.houses.length, housesOf(18), `${house} lv${level}: every home`);
      assert.ok(L.houses.filter((h) => h.lot >= 0).length >= L.houses.length - 1, `${house} lv${level}: homes on the plan's lots`);
      townOk(L, `${house} lv${level}`);
      // (a camp has a few of its own already — no bare land round the tents —, a town more, a city most)
      if (level === 1) assert.ok(L.fillers.length >= 1, `${house}: a camp builds a little of its own (${L.fillers.length})`);
      assert.ok(L.fillers.length >= prev, `${house}: more buildings at lv${level} (${L.fillers.length} after ${prev})`);
      prev = L.fillers.length;
    }
    assert.ok(prev >= 4, `${house}: a city has buildings of its own (${prev})`);
    // (the same city with one conversation: its own buildings do not depend on the people)
    const few = layoutIsland({ ...islandOf(18, 4, { house, level: 6, size: 2.2 }), growth: { ...islandOf(18, 4, { house, level: 6, size: 2.2 }).growth, houses: [{ floors: 1 }] } });
    assert.ok(few.fillers.length >= prev, `${house}: buildings with one home (${few.fillers.length}) vs ${housesOf(18)} homes (${prev})`);
  }
  // a ringGrid city at level 6 reads as a ring road + straight inner grid blocks with many buildings
  const city = layoutIsland(islandOf(24, 7, { house: "cyberpunk", level: 6, size: 2.2, biome: "city" }));
  assert.equal(city.plan.kind, "ringGrid");
  assert.ok(city.fillers.length >= 6, `cyberpunk city: ${city.fillers.length} buildings`);
  assert.ok(city.streets.some((s) => s.ringRoad || s.kind === "ring"), "ringGrid has outer ring road");
  assert.ok(city.streets.filter((s) => s.pts.length === 2).length >= 4, "straight inner grid streets");
  const ax = city.plan.axis;
  for (const s of city.streets) {
    if (s.ringRoad || s.kind === "ring") continue;
    const dx = s.pts[1][0] - s.pts[0][0], dz = s.pts[1][1] - s.pts[0][1], l = Math.hypot(dx, dz) || 1;
    const c = Math.abs((dx * ax.ux + dz * ax.uz) / l);
    assert.ok(c > 0.999 || c < 0.001, "every non-ring street along the axis or across it");
  }
  // the leisure lots carry the style's own games, their places in island units
  for (const house of STYLES) {
    const L = layoutIsland(islandOf(20, 3, { house, level: 4, size: 2 }));
    for (const g of L.leisure) {
      assert.ok(g.id && g.activity && typeof g.pair === "boolean" && g.slots.length === (g.pair ? 2 : 1), `${house}: ${g.id}`);
      for (const s of g.slots) {
        assert.ok(s.every(Number.isFinite) && spotProblem(L, s[0], s[1]) === null, `${house}: ${g.id} slot on a good spot`);
        assert.ok(walkable(L, L.loop[0], s), `${house}: ${g.id} slot can be walked to`);
      }
    }
  }
});

test("extraLots: a placement from outside the plan is kept clear and built", async () => {
  const { buildIsland } = await import("../src/scene/build.js");
  let built = 0;
  const extra = { id: "my-tower", x: 0.13, z: -0.06, yaw: 0.4, w: 0.05, d: 0.05, build: (P) => { built++; P.box(40, 60, 40, 0, 30, 0, 0x8899aa); } };
  for (const house of ["cyberpunk", "medieval"]) {
    const isl = islandOf(18, 4, { house, level: 6, size: 2.2 });
    const L = layoutIsland(isl, { extraLots: [extra] });
    assert.equal(L.extraLots.length, 1);
    const E = boxOf({ x: extra.x, z: extra.z, yaw: extra.yaw, w: extra.w, d: extra.d });
    for (const h of [...L.houses, ...L.fillers]) assert.ok(!boxesOverlap(E, boxOf(h), 0), `${house}: something stands on the placement`);
    for (const st of L.stations) for (const b of st.blocks) assert.ok(Math.hypot(b.x - extra.x, b.z - extra.z) > b.rad + 0.02, `${house}: a station on the placement`);
    assert.ok(spotProblem(L, extra.x, extra.z), "people do not stand in it");
    buildIsland(isl, L);
  }
  assert.equal(built, 2);
});

test("M4 §5: one populated island through all 11 styles and levels 1–6 — everyone somewhere real, reachable, paired", () => {
  const p = makePreset("busy", Date.UTC(2026, 10, 24, 12));
  const world = buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: Date.UTC(2026, 10, 24, 12), slotMemory: p.slotMemory ?? {} });
  const isl = world.islands.filter((i) => i.kind === "workspace").sort((a, b) => world.people.filter((q) => q.islandId === b.id).length - world.people.filter((q) => q.islandId === a.id).length)[0];
  const people = world.people.filter((q) => q.islandId === isl.id);
  assert.ok(people.length >= 6, `a busy island (${people.length} people)`);
  // (busy and idle in turn, so the work places, the leisure and the chats are all asked for)
  const crowd = people.map((q, i) => (i % 3 === 2 ? { ...q, state: "idle", activity: ["stroll", "fish", "sit"][i % 3], spot: "plaza", pose: "stand" } : q));
  let assigned = new Map();
  const t0 = 1_700_000_000;
  for (const house of STYLES) for (const level of [1, 2, 3, 4, 5, 6]) {
    const L = layoutIsland({ ...isl, style: { ...isl.style, houseStyle: house }, growth: { ...isl.growth, level } });
    const label = `${house} lv${level}`;
    townOk(L, label);
    // (the scene forgets the island's assignments when it is rebuilt; the old ones must not matter either)
    for (const keepOld of [true, false]) {
      if (!keepOld) assigned = new Map([...assigned].filter(([k]) => !k.startsWith(`${isl.id}|`)));
      for (const dt of [0, 47]) {
        const r = assignPeople({ people: crowd, layoutOf: () => L, assigned, t: t0 + dt + level * 100, night: dt > 0 });
        assigned = r.assigned;
        assert.equal(r.out.length, crowd.length, `${label}: everyone placed`);
        for (const o of r.out) {
          const pts = o.loop ?? [o.target];
          for (const q of [...pts, o.target, o.door]) assert.ok(q.every(Number.isFinite), `${label}: ${o.person.id} NaN`);
          if (o.loop) continue;
          assert.equal(spotProblem(L, o.target[0], o.target[1]), null, `${label}: ${o.person.id} (${o.job}) on a bad spot`);
          assert.ok(walkable(L, L.loop[0], o.target), `${label}: ${o.person.id} (${o.job}) cannot walk to (${o.target[0].toFixed(3)}, ${o.target[1].toFixed(3)})`);
          // a job at a station goes to a slot of a station this island really has
          if (o.job && JOBS[o.job].station) assert.ok(L.stations.some((st) => st.kind === o.pool && st.slots.some(([x, z]) => Math.hypot(x - o.target[0], z - o.target[1]) < 1e-9)), `${label}: ${o.job} at a ${o.pool} that is not there`);
          if (o.pool && o.pool in STATION_DEFS) assert.ok((L.spots[o.pool] ?? []).length, `${label}: pool ${o.pool} is empty`);
        }
        const playing = r.out.filter(o => o.job === "leisure");
        for (const o of playing) assert.ok(L.leisure.some(g => g.activity === o.activity && g.pose === o.pose &&
          g.slots.some(([x, z]) => Math.hypot(x - o.target[0], z - o.target[1]) < 1e-9)), `${label}: missing leisure slot`);
        for (const g of L.leisure.filter(g => g.pair)) {
          const seated = playing.filter(o => o.activity === g.activity);
          assert.ok(seated.length === 0 || seated.length === 2, `${label}: ${g.id} needs a partner`);
        }
        const chat = r.out.filter((o) => o.job === "chat");
        assert.equal(chat.length % 2, 0, `${label}: chats in pairs`);
        for (const o of chat) assert.ok(L.chatPairs.some(([a, b]) => [a, b].some((s) => Math.hypot(s[0] - o.target[0], s[1] - o.target[1]) < 1e-9)), `${label}: a chat spot of this island`);
        const rest = r.out.filter((o) => !o.loop);
        for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
          assert.ok(Math.hypot(rest[i].target[0] - rest[j].target[0], rest[i].target[1] - rest[j].target[1]) >= 2 * BODY_R - 1e-6, `${label}: two people on one spot`);
        }
      }
    }
  }
});

test("M4 §4: the style's own games on nearly every island — reachable, clear of homes, buildings and each other", () => {
  let islands = 0, with1 = 0;
  for (const house of STYLES) for (const n of [2, 6, 12]) for (const seed of [1, 2]) {
    const level = n >= 6 ? 5 : 3;
    const L = layoutIsland(islandOf(n, seed, { house, level }));
    const label = `${house} ${n}/${seed} lv${level}`;
    islands++;
    if (L.leisure.length) with1++;
    assert.ok(L.leisure.length <= (level >= 5 ? 2 : 1), `${label}: ${L.leisure.length} games`);
    assert.ok(!L.leisure.some((g) => g.activity === "bridge-rail"), `${label}: a bridge rail on dry land`);
    const boxes = [...L.houses.map(boxOf), ...L.fillers.map(boxOf)];
    for (const g of L.leisure) {
      for (const [x, z] of g.slots) {
        assert.equal(spotProblem(L, x, z), null, `${label}: ${g.id} slot`);
        assert.ok(walkable(L, L.loop[0], [x, z]), `${label}: ${g.id} slot reachable`);
      }
      for (const b of g.blocks) {
        assert.ok(L.inside(b.x, b.z, b.rad), `${label}: ${g.id} off the land`);
        for (const B of boxes) assert.ok(!boxesOverlap(B, lotBox({ x: b.x, z: b.z, fx: 0, fz: 1, w: b.rad * 1.4, d: b.rad * 1.4 }), 0), `${label}: ${g.id} in a building`);
      }
      for (const h of L.leisure) if (h !== g) assert.ok(Math.hypot(h.x - g.x, h.z - g.z) >= 0.05, `${label}: two games on top of each other`);
    }
    // the doors and the work places are still there to walk to
    for (const q of [...L.houses.map((h) => h.door), ...L.stations.flatMap((st) => st.slots)]) assert.ok(walkable(L, L.loop[0], [q[0], q[1]]), `${label}: (${q[0].toFixed(3)}, ${q[1].toFixed(3)}) shut off`);
  }
  assert.ok(with1 / islands >= 0.9, `${with1} of ${islands} islands have a game`);
});

test("M4 pond viewing platform: dry approach, facing the pond, both carp inside the waterline", () => {
  for (const terrain of ["lake", "plain"]) {
    const L = layoutIsland(islandOf(4, 1, { house: "chinese", biome: "jiangnan", terrain, level: 5, size: 1.8 }));
    const rail = L.leisure.find(g => g.id === "bridge-rail");
    assert(rail && L.shape.pond, terrain);
    assert.equal(rail.entry.needs, "pond");
    const [sx, sz, yaw] = rail.slots[0], dx = L.shape.pond.x - sx, dz = L.shape.pond.z - sz;
    assert(!L.shape.inPond(sx, sz, BODY_R + .004));
    assert.equal(spotProblem(L, sx, sz), null);
    assert(walkable(L, L.loop[0], [sx, sz]));
    assert((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.hypot(dx, dz) > .999);
    assert.equal(rail.entry.waterSpots.length, 2);
    for (const [x, z, r] of rail.entry.waterSpots) {
      const c = Math.cos(rail.yaw), s = Math.sin(rail.yaw);
      assert(L.shape.inPond(rail.x + (x * c + z * s) * .001, rail.z + (-x * s + z * c) * .001, -.0028 - r * .001));
    }
  }
  const dry = layoutIsland(islandOf(4, 1, { house: "chinese", terrain: "plain", biome: "meadow", level: 5, size: 1.8 }));
  assert.equal(dry.shape.pond, null);
  assert(!dry.leisure.some(g => g.entry.needs === "pond"));
});

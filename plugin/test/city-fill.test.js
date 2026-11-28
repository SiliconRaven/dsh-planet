// Orrery #33: Cyberpunk city block fill — non-residential cityTowers filling core & commercial lots,
// zone-based tower variants, size-scaled storey caps (8–10F normal, 11–13F mid, up to 16F large),
// cyberLotSize footprints, graph-colored adjacent neon indices, single lv6 beaconSpire landmark,
// growth stability, walkability, inspectability, and <= 1.5x triangle budget with overview LOD.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cyberMaxFloors, floorsOf } from "../src/shared/growth.js";
import { assignNeonColors, cityTowerName, cyberTowerSpec } from "../src/scene/zoning.js";
import { layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { boxesOverlap, lotBox } from "../src/scene/plan.js";
import { makeScale } from "../src/scene/scale.js";
import { homeSize } from "../src/scene/houses.js";
import { cyberLotSize, CYBER_SIZE } from "../src/scene/cyberpunk.js";
import { assignPeople } from "../src/scene/assign.js";
import { collectBuildings, pickBuilding } from "../src/scene/inspectBuild.js";

const makeCyber = ({
  id = "ws:cyber-fill",
  level = 6,
  size = 2.2,
  houses = 8,
  seed = 101,
  palette = 0,
  specialty = [{ kind: "workshop", share: 0.6 }, { kind: "library", share: 0.4 }],
} = {}) => ({
  id,
  name: id,
  title: id,
  kind: "workspace",
  seed,
  residents: houses * 2,
  style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette, extras: [], preset: null, custom: false },
  growth: {
    level,
    size,
    houses: Array.from({ length: houses }, (_, i) => ({ floors: 1 + (i % 4), residents: 2 })),
    lively: true,
    specialty,
  },
});

const boxOf = (b) => lotBox({ x: b.x, z: b.z, fx: Math.sin(b.yaw), fz: Math.cos(b.yaw), w: b.w, d: b.d });

function walkable(L, from, to) {
  let [x, z] = from;
  for (const [nx, nz] of routeOn(L, from, to)) {
    const n = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / 0.002));
    for (let i = 1; i <= n; i++) {
      const px = x + ((nx - x) * i) / n, pz = z + ((nz - z) * i) / n;
      if (Math.hypot(px - to[0], pz - to[1]) < 0.012) continue;
      if (spotProblem(L, px, pz)) return false;
    }
    x = nx; z = nz;
  }
  return true;
}

test("lv6 cyberpunk core & commercial zones have no unbuilt open lots (excluding green/reserved/blocked)", () => {
  for (const [size, seed] of [[1.6, 303], [2.2, 101], [2.2, 202], [2.4, 404]]) {
    const L = layoutIsland(makeCyber({ id: `ws:fill-${size}-${seed}`, level: 6, size, houses: 8, seed }));
    assert.ok(L.cityTowers.length >= 1, `size=${size} seed=${seed}: has cityTowers (${L.cityTowers.length})`);
    // Check that no eligible buildable lot in core or commercial was left unclaimed.
    const unclaimed = L.plan.lots.filter((l) => {
      if (l.pass1Void || l.green || l.landmark || l.civicSlot || l.specialtyReserved || l.leisureSlot) return false;
      if (l.zone !== "core" && l.zone !== "commercial") return false;
      if (l.use && l.use !== "void") return false;
      // Ignore lots legitimately blocked by stations / obstacles / standing spots / yard.
      if (L.obstacles.some((o) => o.kind !== "fountain" && o.kind !== "pole" && Math.hypot(o.x - l.x, o.z - l.z) < o.rad + Math.min(l.w, l.d) * 0.55)) return false;
      if (Math.hypot(l.x - L.yard.x, l.z - L.yard.z) < L.yard.rad + Math.max(l.w, l.d) * 0.6) return false;
      return true;
    });
    assert.equal(unclaimed.length, 0, `size=${size} seed=${seed}: core/commercial should have 0 unclaimed open lots, got ${unclaimed.length}`);
  }
});

test("cityTowers are non-residential, have no doorplates/doors, inspect cleanly in Chinese, and keep routes walkable", () => {
  const isl = makeCyber({ id: "ws:cyber-walk", level: 6, size: 2.2, houses: 8, seed: 303 });
  const L = layoutIsland(isl);
  const built = buildIsland(isl, L);

  assert.ok(L.cityTowers.length >= 5, `expected >= 5 cityTowers, got ${L.cityTowers.length}`);
  // Doors belong exclusively to residential houses (no cityTower ever gets a door or doorplate).
  assert.equal(built.doors.length, L.houses.length, "only residential houses emit doors");
  for (const t of L.cityTowers) {
    assert.equal(t.nonResidential, true);
    assert.ok(typeof t.name === "string" && /[\u4e00-\u9fa5]/.test(t.name), `Chinese name: ${t.name}`);
    assert.ok(spotProblem(L, t.x, t.z) !== null, "people cannot stand inside a cityTower");
  }

  // Residents assign only to houses and walk cleanly around cityTowers.
  const people = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i}`, islandId: isl.id, house: i % L.houses.length,
    state: i % 2 === 0 ? "working" : "idle", activity: "stroll", spot: "plaza", pose: "stand",
  }));
  const res = assignPeople({ people, layoutOf: () => L, assigned: new Map(), t: 1000, night: false });
  assert.equal(res.out.length, people.length);
  for (const o of res.out) {
    if (o.loop) continue;
    assert.equal(spotProblem(L, o.target[0], o.target[1]), null, `${o.person.id} on clear spot`);
    assert.ok(walkable(L, L.loop[0], o.target), `${o.person.id} target reachable`);
  }
  for (const h of L.houses) assert.ok(walkable(L, L.loop[0], h.door), `house ${h.i} door reachable`);
  for (const st of L.stations) for (const sl of st.slots) assert.ok(walkable(L, L.loop[0], sl), `station ${st.kind} slot reachable`);

  // Inspect mode exposes cityTowers with Chinese names and 2D/3D picking works.
  const buildings = collectBuildings(L, { islandId: isl.id, islandTitle: isl.title });
  const ctB = buildings.filter((b) => b.kind === "cityTower");
  assert.equal(ctB.length, L.cityTowers.length);
  for (const b of ctB) {
    assert.equal(b.typeLabel, "城市建筑");
    assert.ok(/[\u4e00-\u9fa5]/.test(b.name), `inspect name is Chinese: ${b.name}`);
    const hit = pickBuilding(buildings, b.x, b.z);
    assert.equal(hit?.id, b.id, `2D pick finds cityTower ${b.name}`);
  }
});

test("storey cap scales with island size (about one island radius tall, 5–9 storeys), variants match zones, and cyberLotSize is used", () => {
  const S = makeScale();
  // Size-scaled max floor cap at level 6
  const capSmall = cyberMaxFloors(1.2, 6);
  const capMid = cyberMaxFloors(1.6, 6);
  const capBig = cyberMaxFloors(2.2, 6);
  // (lowered 2026-11-27: 12 storeys filled the island view with tower walls; the tallest is now about one
  // island radius, 0.2 × size, at 57.6 mm a storey)
  assert.equal(capSmall, 5, `size=1.2 cap=${capSmall}`);
  assert.equal(capMid, 6, `size=1.6 cap=${capMid}`);
  assert.equal(capBig, 7, `size=2.2 cap=${capBig}`);
  assert.ok(cyberMaxFloors(9, 6) <= 9, "never past 9 storeys");
  for (const size of [1.6, 2.2, 2.4, 3]) assert.ok(cyberMaxFloors(size, 6) * 0.0576 <= 0.2 * size * 1.15, `size=${size}: no taller than about the radius`);
  assert.ok(floorsOf(3_000_000, 6, { look: "cyberpunk", size: 2.2 }) > 4, "cyberpunk floorsOf lifts old 4F cap");
  assert.equal(floorsOf(3_000_000, 6), 4, "default styles keep 4F cap");

  // Layout respects dynamic cap per size
  const smallL = layoutIsland(makeCyber({ id: "ws:sz-small", level: 6, size: 1.2, houses: 6, seed: 101 }));
  const bigL = layoutIsland(makeCyber({ id: "ws:sz-big", level: 6, size: 2.4, houses: 8, seed: 303 }));
  const maxSmall = Math.max(...smallL.houses.map((h) => h.floors), ...smallL.cityTowers.map((t) => t.floors));
  const maxBig = Math.max(...bigL.houses.map((h) => h.floors), ...bigL.cityTowers.map((t) => t.floors));
  assert.ok(maxSmall <= capSmall, `small island max floor ${maxSmall} <= ${capSmall}`);
  assert.ok(maxBig > maxSmall && maxBig <= 9, `large island max floor ${maxBig} > small ${maxSmall}`);

  // Zone-based tower variant mapping
  for (let i = 0; i < 12; i++) {
    const core = cyberTowerSpec({ zone: "core", radialU: 0.15, level: 6, size: 2.2, seed: 42, lotKey: `c${i}` });
    assert.ok(core.tower === "twin" || core.tower === "chamfer", `core variant: ${core.tower}`);
    assert.ok(core.floors >= 4 && core.floors <= 9, `core floors at size=2.2: ${core.floors}`);

    const comm = cyberTowerSpec({ zone: "commercial", radialU: 0.45, level: 6, size: 2.2, seed: 42, lotKey: `m${i}` });
    assert.equal(comm.tower, "slab");
    assert.ok(comm.floors >= 2 && comm.floors <= 7, `commercial floors at size=2.2: ${comm.floors}`);

    const res = cyberTowerSpec({ zone: "residential", radialU: 0.72, level: 6, size: 2.2, seed: 42, lotKey: `r${i}` });
    assert.ok(res.tower === "setback" || res.tower === "slab", `residential variant: ${res.tower}`);
    assert.ok(res.floors >= 1 && res.floors <= 8, `residential floors: ${res.floors}`);
  }

  // Footprint uses cyberLotSize (6% width / 5% depth per floor)
  for (const f of [1, 4, 10, 16]) {
    const hs = homeSize(S, "cyberpunk", f, "cyberpunk");
    const cl = cyberLotSize(S, f, CYBER_SIZE);
    assert.ok(Math.abs(hs.w - cl.w) < 1e-9 && Math.abs(hs.d - cl.d) < 1e-9, `homeSize uses cyberLotSize at ${f}F`);
  }
  assert.ok(cityTowerName("twin", "core", 14).includes("摩天大厦"));
});

test("growth stability: lv1 -> lv6 cityTowers grow floors in place without moving; n -> n+1 houses keep existing positions", () => {
  const byLv = new Map();
  for (const level of [1, 2, 3, 4, 5, 6]) {
    byLv.set(level, layoutIsland(makeCyber({ id: "ws:grow-ct", level, size: 2.2, houses: 8, seed: 303 })));
  }
  for (let lv = 2; lv <= 6; lv++) {
    const prev = byLv.get(lv - 1);
    const cur = byLv.get(lv);
    const curMap = new Map(cur.cityTowers.map((t) => [t.lotKey, t]));
    for (const t0 of prev.cityTowers) {
      const t1 = curMap.get(t0.lotKey);
      assert.ok(t1, `lv${lv}: cityTower ${t0.lotKey} stayed on island`);
      assert.ok(Math.hypot(t1.x - t0.x, t1.z - t0.z) < 1e-6, `lv${lv}: cityTower ${t0.lotKey} did not move`);
      assert.ok(Math.abs(t1.yaw - t0.yaw) < 1e-6, `lv${lv}: cityTower ${t0.lotKey} yaw stable`);
      assert.ok(t1.floors >= t0.floors, `lv${lv}: cityTower ${t0.lotKey} floors monotonic (${t0.floors} -> ${t1.floors})`);
    }
  }

  // Conversations n -> n+1 keeps existing houses & cityTowers anchored
  const lA = layoutIsland(makeCyber({ id: "ws:grow-conv", level: 6, size: 2.2, houses: 6, seed: 303 }));
  const lB = layoutIsland(makeCyber({ id: "ws:grow-conv", level: 6, size: 2.2, houses: 7, seed: 303 }));
  const hB = new Map(lB.houses.filter((h) => h.lot >= 0).map((h) => [h.lotKey, h]));
  for (const h0 of lA.houses) {
    if (h0.lot < 0) continue;
    const h1 = hB.get(h0.lotKey);
    assert.ok(h1 && Math.hypot(h1.x - h0.x, h1.z - h0.z) < 1e-6, `home ${h0.lotKey} stable on n->n+1`);
  }
});

test("adjacent cyberpunk towers & homes receive distinct neon indices via graph coloring", () => {
  for (const seed of [101, 202, 303]) {
    const L = layoutIsland(makeCyber({ id: `ws:neon-${seed}`, level: 6, size: 2.2, houses: 8, seed }));
    const all = [...L.houses.filter((h) => h.style === "cyberpunk"), ...L.cityTowers];
    assert.ok(all.length >= 10, `seed=${seed}: enough towers (${all.length})`);
    let adjPairs = 0;
    for (let i = 0; i < all.length; i++) {
      assert.ok(Number.isInteger(all[i].neon) && all[i].neon >= 0, `valid neon index on building ${i}`);
      for (let j = i + 1; j < all.length; j++) {
        if (boxesOverlap(boxOf(all[i]), boxOf(all[j]), 0.034)) {
          adjPairs++;
          assert.notEqual(all[i].neon, all[j].neon, `seed=${seed}: adjacent towers ${i} & ${j} share neon ${all[i].neon}`);
        }
      }
    }
    assert.ok(adjPairs >= 2, `seed=${seed}: checked ${adjPairs} adjacent pairs`);
  }

  // Direct unit check on a 3x3 dense grid with 4 neon colors
  const grid = [];
  for (let gx = 0; gx < 3; gx++) for (let gz = 0; gz < 3; gz++) {
    grid.push({ x: gx * 0.06, z: gz * 0.05, yaw: 0, w: 0.055, d: 0.045, lotKey: `${gx},${gz}` });
  }
  assignNeonColors(grid, 4, 7);
  for (let i = 0; i < grid.length; i++) for (let j = i + 1; j < grid.length; j++) {
    if (boxesOverlap(boxOf(grid[i]), boxOf(grid[j]), 0.02)) {
      assert.notEqual(grid[i].neon, grid[j].neon, `grid neighbors ${i},${j} differ`);
    }
  }
});

test("beaconSpire: at most 1 per island, lv6 only, scaled above core towers", () => {
  for (const level of [1, 2, 3, 4, 5]) {
    const L = layoutIsland(makeCyber({ id: "ws:spire-low", level, size: 2.2, houses: 8, seed: 101 }));
    const spires = L.fillers.filter((f) => f.id === "beaconSpire");
    assert.equal(spires.length, 0, `lv${level}: no beaconSpire before lv6`);
  }
  for (const [size, seed] of [[1.6, 303], [2.2, 101], [2.2, 202], [2.4, 404]]) {
    const L = layoutIsland(makeCyber({ id: `ws:spire-lv6-${size}-${seed}`, level: 6, size, houses: 8, seed }));
    const spires = L.fillers.filter((f) => f.id === "beaconSpire");
    assert.ok(spires.length <= 1, `at most 1 beaconSpire (got ${spires.length})`);
    assert.equal(spires.length, 1, `lv6 size=${size} seed=${seed} places 1 beaconSpire`);
    const sp = spires[0];
    assert.ok((sp.k ?? 1) >= 1.2, `beaconSpire scaled up with k=${sp.k}`);
    const maxTowerH = Math.max(
      ...L.cityTowers.map((t) => t.h),
      ...L.houses.map((h) => h.floors * L.S.storey),
      0,
    );
    assert.ok(sp.h > maxTowerH, `beaconSpire height (${sp.h.toFixed(3)}) taller than max tower (${maxTowerH.toFixed(3)})`);
  }
});

test("lv6 cyberpunk triangle budget <= 1.5x post-#31 baseline and overview LOD uses low model", () => {
  // Exact main (post-#31 + ea8b278) averages measured prior to #33:
  const baseline = { 1.2: 29702, 1.6: 40691, 2.2: 67139 };
  for (const [szStr, baseTris] of Object.entries(baseline)) {
    const size = Number(szStr);
    let sum = 0;
    for (const seed of [101, 202, 303]) {
      const isl = makeCyber({ id: `cyber-${size}-${seed}`, level: 6, size, houses: 8, seed });
      const L = layoutIsland(isl);
      const B = buildIsland(isl, L);
      sum += B.stats.triangles;
      assert.ok(B.stats.low * 3 < B.stats.triangles, `size=${size} seed=${seed}: overview LOD (${B.stats.low}) much lighter than detail (${B.stats.triangles})`);
    }
    const avg = sum / 3;
    assert.ok(avg <= baseTris * 1.5, `size=${size}: avg tris ${Math.round(avg)} > 1.5x baseline ${Math.round(baseTris * 1.5)}`);
  }
});

test("excluding a single cyberpunk filler keeps cityTowers & unrelated fillers intact and respects beaconSpire exclusion", () => {
  const isl = makeCyber({ id: "ws:cyber-exclude-stable", level: 6, size: 2.2, houses: 8, seed: 101 });
  const base = layoutIsland(isl);
  assert.ok(base.cityTowers.length >= 6, `baseline has cityTowers (${base.cityTowers.length})`);
  assert.equal(base.fillers.filter((f) => f.id === "beaconSpire").length, 1);

  const exArcade = layoutIsland(isl, { bp: { fillers: { exclude: ["arcadeHall"] } } });
  assert.equal(exArcade.cityTowers.length, base.cityTowers.length, "cityTowers count unchanged when excluding arcadeHall");
  for (let i = 0; i < base.cityTowers.length; i++) {
    assert.equal(exArcade.cityTowers[i].lotKey, base.cityTowers[i].lotKey);
    assert.ok(Math.hypot(exArcade.cityTowers[i].x - base.cityTowers[i].x, exArcade.cityTowers[i].z - base.cityTowers[i].z) < 1e-6);
  }
  assert.ok(exArcade.fillers.every((f) => f.id !== "arcadeHall"));
  // Non-excluded fillers keep their lot assignments rather than reshuffling the whole island.
  const baseNonExcluded = base.fillers.filter((f) => f.id && f.id !== "arcadeHall");
  const exByLot = new Map(exArcade.fillers.map((f) => [f.lotKey, f.id]));
  for (const f of baseNonExcluded) {
    assert.equal(exByLot.get(f.lotKey), f.id, `lot ${f.lotKey} kept ${f.id}`);
  }

  const exSpire = layoutIsland(isl, { bp: { fillers: { exclude: ["beaconSpire"] } } });
  assert.equal(exSpire.cityTowers.length, base.cityTowers.length, "cityTowers kept when excluding beaconSpire");
  assert.equal(exSpire.fillers.filter((f) => f.id === "beaconSpire").length, 0, "beaconSpire omitted when excluded");
});

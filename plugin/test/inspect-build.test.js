// M5a Inspect & Build unit tests:
//   - Building collection & picking (2D footprint + 3D OBB ray for tall buildings)
//   - Placements add / update / delete / move-autogen mutations + tidyBlueprint
//   - Host validation & persistence of v2 `remove` field (lib/host-blueprints.js)
//   - Planner skipping `remove` plots (fillers, houses, leisure, stations, props) without shifting neighbors
//   - Placement overlap detection (buildings, roads, water, pond, plaza, ignore self on move)
//   - Model pricing costOf(model)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createBlueprintHost, normalizeCatalog, validateBlueprint, validatePresetBlueprint,
} from "../lib/host-blueprints.js";
import { layoutIsland } from "../src/scene/islands.js";
import { islandBlueprint } from "../src/scene/blueprint.js";
import {
  checkPlacementValid, collectBuildings, pickBuilding, snapToGrid,
} from "../src/scene/inspectBuild.js";
import {
  addPlacement, addRemovedPlot, costOf, formatCost, moveAutogenToPlacement, plotKey,
  removePlacement, updatePlacement,
} from "../src/shared/buildCost.js";
import { tidyBlueprint } from "../src/client/bpEdit.js";
import { housesOf, islandSize } from "../src/shared/growth.js";

const islandOf = (n, seed, o = {}) => ({
  id: o.id ?? `ws:isl-${seed}`, kind: "workspace", title: o.title ?? "测试岛",
  residents: n, seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: {
    size: o.size ?? islandSize(n), level: o.level ?? 5,
    houses: Array.from({ length: housesOf(n) }, (_, i) => ({ floors: 1 + ((seed + i) % 2) })),
    lively: true, specialty: o.specialty ?? [],
  },
  style: {
    biome: o.biome ?? "meadow", houseStyle: o.house ?? "cyberpunk",
    terrain: o.terrain ?? "plain", palette: 0, extras: [], preset: null, custom: false,
  },
  ...(o.bp ? { blueprint: { rev: o.rev ?? 1, by: o.by ?? "user", current: o.bp } } : {}),
});

const catalog = normalizeCatalog({
  styles: ["cottage", "cyberpunk"], biomes: ["meadow", "city"], terrains: ["plain"], extras: ["lighthouse"],
  fillers: { cottage: ["bakery"], cyberpunk: ["neonStorefront"] },
  leisure: { cottage: ["village-picnic"], cyberpunk: ["arcade-cabinet"] },
  coasts: ["beach", "seawall"], plans: ["grid", "square"],
  islands: [
    {
      key: "ws:a", title: "Alpha", kind: "workspace", level: 5, size: 2,
      style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
    },
  ],
}).normalized;

test("picking: 2D footprint & 3D OBB ray locate the exact building on an island", () => {
  const isl = islandOf(12, 7, { house: "cyberpunk", level: 5, size: 2 });
  const L = layoutIsland(isl);
  const buildings = collectBuildings(L, { islandId: isl.id, islandTitle: isl.title });
  assert.ok(buildings.length >= 6, `expected >= 6 buildings, got ${buildings.length}`);
  const house = buildings.find((b) => b.kind === "house");
  const filler = buildings.find((b) => b.kind === "filler");
  const station = buildings.find((b) => b.kind === "station");
  const leisure = buildings.find((b) => b.kind === "leisure");
  assert.ok(house && filler && station && leisure, "layout should have house, filler, station, leisure");

  // Direct 2D center picks each building accurately
  for (const target of [house, filler, station, leisure]) {
    const hit = pickBuilding(buildings, target.x, target.z);
    assert.equal(hit?.id, target.id, `2D pick should find ${target.kind} ${target.name}`);
    assert.ok(hit.plotKey, `${target.kind} must carry a stable plotKey`);
  }

  // 3D OBB ray aimed at the upper half of a tall building hits it even when ground intersection is behind it
  const tall = { ...filler, h: 0.14 };
  const rayToRoof = {
    ox: tall.x, oy: L.groundY + 0.12, oz: tall.z + 0.12,
    dx: 0, dy: -0.05, dz: -1,
  };
  const hitTall = pickBuilding([tall], tall.x, tall.z - 0.25, rayToRoof, L.groundY);
  assert.equal(hitTall?.id, tall.id, "3D ray should hit tall building roof even if ground hit is outside footprint");

  // Far out in the sea picks nothing
  assert.equal(pickBuilding(buildings, 0.9, 0.9), null);
});

test("placements: add / update / remove / moveAutogenToPlacement and tidyBlueprint", () => {
  const assetId = "asset-11111111-2222-3333-4444-555555555555";
  let bp = addPlacement(null, { asset: assetId, x: 0.05, z: -0.04, yaw: 0.5, scale: 1.5 });
  assert.equal(bp.v, 2);
  assert.equal(bp.placements.length, 1);
  assert.equal(bp.placements[0].asset, assetId);

  bp = addPlacement(bp, { builtin: "bakery", x: -0.06, z: 0.03, yaw: 0, scale: 1 });
  assert.equal(bp.placements.length, 2);

  bp = updatePlacement(bp, 1, { x: -0.02, z: 0.08, yaw: Math.PI / 2 });
  assert.equal(bp.placements[1].x, -0.02);
  assert.equal(bp.placements[1].z, 0.08);
  assert.ok(Math.abs(bp.placements[1].yaw - Math.PI / 2) < 1e-3);

  bp = removePlacement(bp, 0);
  assert.equal(bp.placements.length, 1);
  assert.equal(bp.placements[0].builtin, "bakery");

  const pk = plotKey("filler", "cyberpunk", "neonStorefront", 0.12, -0.08, 42);
  bp = moveAutogenToPlacement(bp, pk, { builtin: "neonStorefront", x: 0.09, z: 0.09, yaw: 0.7854, scale: 1 });
  assert.deepEqual(bp.remove, [pk]);
  assert.equal(bp.placements.length, 2);

  // Deduplication on remove
  bp = addRemovedPlot(bp, pk);
  assert.deepEqual(bp.remove, [pk]);

  // tidyBlueprint keeps v: 2 when only `remove` is present
  const onlyRemove = tidyBlueprint({ v: 1, remove: [pk], placements: [] });
  assert.equal(onlyRemove.v, 2);
  assert.deepEqual(onlyRemove.remove, [pk]);
  assert.equal(onlyRemove.placements, undefined);
});

test("host validation: v2 accepts/dedups `remove`, rejects malformed/v1/oversized, presets preserve it, store persists it", async () => {
  const pk1 = plotKey("filler", "cyberpunk", "neonStorefront", 0.12, -0.08, 77);
  const pk2 = plotKey("home", "cyberpunk", "0", 0.04, 0.06, 77);

  // Valid v2 remove list (deduped)
  const ok = validateBlueprint("ws:a", { v: 2, remove: [pk1, pk2, pk1] }, catalog);
  assert.equal(ok.ok, true, ok.errors.join("\n"));
  assert.deepEqual(ok.normalized.remove, [pk1, pk2]);

  // v1 rejects remove
  const v1 = validateBlueprint("ws:a", { v: 1, remove: [pk1] }, catalog);
  assert.equal(v1.ok, false);

  // Presets keep remove (deduped)
  const preset = validatePresetBlueprint({ v: 2, remove: [pk1, pk1], plan: { kind: "grid" } }, catalog);
  assert.equal(preset.ok, true, preset.errors.join("\n"));
  assert.deepEqual(preset.normalized.remove, [pk1]);

  // Rejects invalid remove entries, non-array, > 200 items, spaces/control chars, prototype keys
  for (const bad of [
    { remove: "not-an-array" },
    { remove: [""] },
    { remove: ["bad key with spaces"] },
    { remove: ["__proto__"] },
    { remove: ["a".repeat(129)] },
    { remove: [123] },
    { remove: Array.from({ length: 201 }, (_, i) => `filler:cottage:bakery:${i}_0:1`) },
  ]) {
    const r = validateBlueprint("ws:a", { v: 2, ...bad }, catalog);
    assert.equal(r.ok, false, `should reject ${JSON.stringify(bad).slice(0, 80)}`);
  }

  // Persistence round-trip through createBlueprintHost (storedBlueprintVersion check on reload)
  const dir = mkdtempSync(join(tmpdir(), "dsh-planet-remove-"));
  try {
    const h1 = createBlueprintHost(dir);
    const put = await h1.apply("ws:a", { v: 2, remove: [pk1, pk2] });
    assert.equal(put.ok, true, put.errors?.join("\n"));
    const h2 = createBlueprintHost(dir);
    const loaded = h2.get("ws:a");
    assert.deepEqual(loaded.current, { v: 2, remove: [pk1, pk2] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("planner skips `remove` plots for fillers, houses and leisure without shifting remaining buildings", () => {
  const isl = islandOf(14, 5, { house: "cyberpunk", level: 5, size: 2 });
  const L0 = layoutIsland(isl);
  const b0 = collectBuildings(L0, { islandId: isl.id, islandTitle: isl.title });
  const fillers0 = b0.filter((b) => b.kind === "filler");
  const houses0 = b0.filter((b) => b.kind === "house");
  const leisure0 = b0.filter((b) => b.kind === "leisure");
  assert.ok(fillers0.length >= 2, `need >= 2 fillers, got ${fillers0.length}`);
  assert.ok(houses0.length >= 2, `need >= 2 houses, got ${houses0.length}`);
  assert.ok(leisure0.length >= 1, `need >= 1 leisure, got ${leisure0.length}`);

  const rmFiller = fillers0[0];
  const keepFiller = fillers0[1];
  const rmHouse = houses0[0];
  const rmLeisure = leisure0[0];

  // Pass through islandBlueprint + layoutIsland (full pipeline)
  const bpCur = { v: 2, remove: [rmFiller.plotKey, rmHouse.plotKey, rmLeisure.plotKey] };
  const bx = islandBlueprint({ ...isl, blueprint: { rev: 2, current: bpCur } }, { assets: [] });
  assert.deepEqual(bx.bp.remove, bpCur.remove);

  const L1 = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });
  const b1 = collectBuildings(L1, { islandId: isl.id, islandTitle: isl.title });

  assert.equal(L1.fillers.length, L0.fillers.length - 1, "one filler removed");
  assert.equal(L1.houses.length, L0.houses.length - 1, "one house removed");
  assert.equal(L1.leisure.length, L0.leisure.length - 1, "one leisure removed (not respawned)");
  assert.ok(!b1.some((b) => b.plotKey === rmFiller.plotKey), "removed filler is gone");
  assert.ok(!b1.some((b) => b.plotKey === rmHouse.plotKey), "removed house is gone");
  assert.ok(!b1.some((b) => b.plotKey === rmLeisure.plotKey), "removed leisure is gone");

  // Neighboring filler kept its exact same coordinates and stable plotKey!
  const kept = b1.find((b) => b.plotKey === keepFiller.plotKey);
  assert.ok(kept, "neighbor filler keeps exact same stable plotKey");
  assert.ok(Math.hypot(kept.x - keepFiller.x, kept.z - keepFiller.z) < 1e-9, "neighbor filler did not shift");
});

test("overlap detection rejects water, roads, plaza and existing buildings, and allows clear land & moving self", () => {
  const isl = islandOf(10, 3, { house: "cottage", level: 4, size: 2 });
  const L = layoutIsland(isl);
  const buildings = collectBuildings(L, { islandId: isl.id, islandTitle: isl.title });
  const house = buildings.find((b) => b.kind === "house");
  const filler = buildings.find((b) => b.kind === "filler");
  assert.ok(house && filler);

  // 1. Water (far outside coast)
  const water = checkPlacementValid(L, { x: 0.55, z: 0.55, w: 0.03, d: 0.03, yaw: 0 });
  assert.equal(water.ok, false);
  assert.equal(water.reason, "water");

  // 2. Plaza center
  const plaza = checkPlacementValid(L, { x: 0, z: 0, w: 0.03, d: 0.03, yaw: 0 });
  assert.equal(plaza.ok, false);
  assert.equal(plaza.reason, "plaza");

  // 3. Street / road (midpoint of a kept street segment)
  const st = L.streets.find((s) => s.pts.length >= 2 && Math.hypot(s.pts[0][0], s.pts[0][1]) > L.plazaR + 0.04);
  assert.ok(st, "layout should have a kept street outside the plaza");
  const mx = (st.pts[0][0] + st.pts[1][0]) / 2;
  const mz = (st.pts[0][1] + st.pts[1][1]) / 2;
  const road = checkPlacementValid(L, { x: mx, z: mz, w: 0.025, d: 0.025, yaw: 0 });
  assert.equal(road.ok, false);
  assert.equal(road.reason, "road");

  // 4. Existing building overlap
  const onHouse = checkPlacementValid(L, { x: house.x, z: house.z, w: 0.025, d: 0.025, yaw: house.yaw });
  assert.equal(onHouse.ok, false);
  assert.equal(onHouse.reason, "building");

  // 5. Ignoring self plotKey allows replacing/moving that building in place (if clear of roads/plaza)
  const ignoreSelf = checkPlacementValid(L, { x: filler.x, z: filler.z, w: filler.w * 0.9, d: filler.d * 0.9, yaw: filler.yaw }, { ignorePlotKey: filler.plotKey });
  assert.equal(ignoreSelf.ok, true, `expected ok when ignoring self, got ${ignoreSelf.reason}: ${ignoreSelf.label}`);

  // 6. Find a clear empty grid spot on land
  let foundClear = null;
  for (let gx = -0.3; gx <= 0.3 && !foundClear; gx += 0.01) {
    for (let gz = -0.3; gz <= 0.3 && !foundClear; gz += 0.01) {
      const p = snapToGrid(gx, gz, 0.01);
      const r = checkPlacementValid(L, { x: p.x, z: p.z, w: 0.018, d: 0.018, yaw: 0 });
      if (r.ok) foundClear = p;
    }
  }
  assert.ok(foundClear, "should find at least one valid empty build spot on the island");
});

test("costOf(model) scales monotonically with volume and triangle count and returns nice Token integers", () => {
  const small = costOf({ size: [12, 18, 12], triangles: 40 });
  const medium = costOf({ size: [40, 32, 36], triangles: 120 });
  const large = costOf({ size: [60, 120, 60], triangles: 600 });
  const highTri = costOf({ size: [40, 32, 36], triangles: 2400 });
  assert.ok(Number.isInteger(small) && small >= 20);
  assert.ok(small < medium && medium < large, `expected ${small} < ${medium} < ${large}`);
  assert.ok(medium < highTri, `more triangles should cost more: ${medium} < ${highTri}`);

  // Scale multiplier increases cost
  const scaled = costOf({ size: [30, 30, 30], scale: 2 });
  const unscaled = costOf({ size: [30, 30, 30], scale: 1 });
  assert.ok(scaled > unscaled);

  // Planet-unit dimensions (< 2) convert cleanly to mm
  const planetUnits = costOf({ w: 0.04, h: 0.032, d: 0.036, triangles: 120 });
  assert.equal(planetUnits, medium);

  // Safe fallback for null/unknown
  assert.equal(costOf(null), 100);
  assert.match(formatCost(medium), /Token$/);
});

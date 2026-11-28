import { test } from "node:test";
import assert from "node:assert/strict";
import { createAssetStore, islandBlueprint, resolveHouseReplacement } from "../src/scene/blueprint.js";
import { layoutIsland, readBlueprint, resolveHouseReplacement as resolveHouseReplacementIslands } from "../src/scene/islands.js";
import { formatIslandMap } from "../src/scene/islandMap.js";
import { computeAnchorSlots, pickFillerForZone } from "../src/scene/zoning.js";
import { checkBlockModelGeometry, evaluateIslandQuality } from "../src/scene/presetQuality.js";
import { draftQuality, islandSnapshot, layoutInputs } from "../src/scene/islandLayoutHost.js";
import { polyDist } from "../src/scene/plan.js";

const A1 = "asset-11111111-1111-4111-8111-111111111111";
const A2 = "asset-22222222-2222-4222-8222-222222222222";
const A3 = "asset-33333333-3333-4333-8333-333333333333";
const A4 = "asset-44444444-4444-4444-8444-444444444444";

const settle = () => new Promise((r) => setTimeout(r, 25));

function fakeFetch(map) {
  return async (url) => {
    const hit = Object.entries(map).find(([k]) => url.includes(k));
    if (!hit) return { ok: false, status: 404, text: async () => "" };
    return { ok: true, status: 200, text: async () => JSON.stringify(hit[1]) };
  };
}

function boxModel(w, h, d, color = "#45e0ff") {
  return { parts: [{ shape: "box", size: [w, h, d], pos: [0, h / 2, 0], color }] };
}

function makeIsland(overrides = {}) {
  return {
    id: overrides.id ?? "ws:planner-q",
    kind: "workspace",
    residents: overrides.residents ?? 14,
    seed: overrides.seed ?? 42421,
    slot: 0,
    growth: {
      size: overrides.size ?? 2.2,
      level: overrides.level ?? 6,
      lively: true,
      houses: Array.from({ length: overrides.houses ?? 6 }, (_, i) => ({ floors: 1 + (i % 3) })),
      specialty: overrides.specialty ?? [{ kind: "workshop", share: 0.4 }, { kind: "library", share: 0.3 }],
    },
    style: {
      biome: overrides.biome ?? "city",
      houseStyle: overrides.houseStyle ?? "cyberpunk",
      terrain: overrides.terrain ?? "plain",
      palette: 0,
      extras: [],
      preset: null,
      custom: false,
    },
    ...(overrides.bp ? { blueprint: { rev: 1, current: overrides.bp } } : {}),
  };
}

test("1. ASCII map maps cityTower to 'C' with legend and never prints 'undefined'", () => {
  const isl = makeIsland({ houseStyle: "cyberpunk", biome: "city", level: 6, size: 2.2, houses: 6 });
  const L = layoutIsland(isl);
  assert.ok(L.cityTowers.length > 0, "cyberpunk lv6 produces cityTowers");
  const map = formatIslandMap(L);
  assert.ok(!map.includes("undefined"), "map must never contain 'undefined'");
  assert.ok(map.includes("C 城市楼"), "legend includes C 城市楼");
  const lines = map.split("\n");
  const start = lines.indexOf("```text");
  assert.ok(start >= 0);
  const grid = lines.slice(start + 1, -1);
  assert.equal(grid.length, 41);
  assert.ok(grid.every((row) => /^[~o.=PDHCWFLB?*]{41}$/.test(row)), "all ASCII rows use valid symbols");
  assert.ok(grid.some((row) => row.includes("C")), "ASCII grid contains 'C' for cityTowers");
});

test("2. Semantic anchors avoid roads/intersections and plaza.center anchor is exempt from false onRoad", async () => {
  // 2a. computeAnchorSlots slides road.main candidates away from cross-street intersections
  const crossStreets = [
    { id: 0, kind: "main", tier: "arterial", w: 0.05, pts: [[-0.25, 0], [0.25, 0]] },
    // Cross-streets intentionally placed right at f=0.32 (x=-0.09) and f=0.68 (x=+0.09)
    { id: 1, kind: "street", tier: "street", w: 0.04, pts: [[-0.09, -0.22], [-0.09, 0.22]] },
    { id: 2, kind: "street", tier: "street", w: 0.04, pts: [[0.09, -0.22], [0.09, 0.22]] },
  ];
  const { anchorsByAt } = computeAnchorSlots({
    shape: { edge: () => 0.30, maxEdge: 0.30 },
    plaza: { x: 0, z: 0, r: 0.04 },
    axis: { a: 0, ux: 1, uz: 0 },
    dockA: Math.PI,
    loopR: 0.05,
    streets: crossStreets,
    lots: [],
  });
  const roadSlots = anchorsByAt["road.main"];
  assert.ok(roadSlots.length >= 2, "found road.main anchor slots");
  for (const sl of roadSlots) {
    for (const st of crossStreets) {
      const clear = polyDist(sl.x, sl.z, st.pts) - st.w / 2;
      assert.ok(clear >= 0.015, `road.main slot (${sl.x.toFixed(3)},${sl.z.toFixed(3)}) too close to street ${st.id}: clear=${clear.toFixed(4)}`);
    }
  }

  // 2b. Full layout with semantic anchors on grid and ringGrid: zero road overlaps, plaza.center exempt
  const models = {
    [A1]: boxModel(48, 160, 48, "#ff4fd8"),
    [A2]: boxModel(42, 90, 42, "#38f2ff"),
  };
  const assets = [
    { id: A1, name: "中心尖塔", type: "blocks", size: [48, 160, 48], triangles: 12, at: 1, url: `/a/${A1}.json` },
    { id: A2, name: "主街门楼", type: "blocks", size: [42, 90, 42], triangles: 12, at: 1, url: `/a/${A2}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(models) });
  for (const kind of ["grid", "ringGrid"]) {
    const bp = {
      v: 2,
      plan: { kind },
      anchors: [
        { model: A1, at: "plaza.center", face: "plaza" },
        { model: A2, at: "road.main", face: "road", count: 2 },
        { model: A2, at: "plaza.ring", face: "plaza", count: 2 },
      ],
    };
    const isl = makeIsland({ id: `ws:anc-${kind}`, seed: 99123, size: 2.2, level: 6, bp });
    islandBlueprint(isl, { assets, store });
    await settle();
    const resolved = islandBlueprint(isl, { assets, store });
    const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });
    assert.ok(L.anchors.some((a) => a.at === "plaza.center"), `${kind}: plaza.center placed`);
    assert.ok(L.anchors.filter((a) => a.at === "road.main").length >= 1, `${kind}: road.main placed`);
    assert.ok(L.anchors.filter((a) => a.at === "plaza.ring").length >= 1, `${kind}: plaza.ring placed`);
    const q = evaluateIslandQuality(isl, L, null, { checkWalk: false });
    assert.equal(q.onRoad, 0, `${kind}: expected 0 onRoad, got ${q.onRoadDetails.join("; ")}`);
  }
});

test("3. Storey height scale (57.6mm/storey) + weighted/capped custom zone pools + spatial diversity", async () => {
  // 3a. pickFillerForZone uses real storeyMm (default 57.6 mm/storey): floors [4, 9] -> ~374mm prefers tall tower
  const shortM = { id: "short", w: 50, d: 50, h: 100, minLevel: 1, weight: 1 };
  const tallM = { id: "tall", w: 50, d: 50, h: 360, minLevel: 1, weight: 1 };
  let tallWins = 0;
  for (let i = 0; i < 40; i++) {
    const pick = pickFillerForZone([shortM, tallM], {
      look: "cyberpunk", zone: "core", level: 6, size: 2.0,
      rnd: () => (i + 0.5) / 40,
      floorsRange: [4, 9],
      customPool: true,
    });
    if (pick.id === "tall") tallWins++;
  }
  assert.ok(tallWins >= 32, `floors [4, 9] at 57.6mm/storey should strongly favor 360mm over 100mm (tallWins=${tallWins}/40)`);

  // 3b. Weighted + capped pool entries in blueprint.js & islands.js readBlueprint
  const rawBp = {
    plan: {
      zones: {
        core: {
          pool: [
            { model: "neonStorefront", weight: 3, max: 2 },
            "arcadeHall",
          ],
        },
      },
    },
  };
  const parsed = readBlueprint(rawBp, null, 6);
  assert.equal(parsed.zones.core.pool.length, 2);
  assert.equal(parsed.zones.core.pool[0].id, "neonStorefront");
  assert.equal(parsed.zones.core.pool[0].weight, 3);
  assert.equal(parsed.zones.core.pool[0].max, 2);
  assert.equal(parsed.zones.core.pool[1].id, "arcadeHall");
  assert.equal(parsed.zones.core.pool[1].weight, 1);
  assert.equal(parsed.zones.core.pool[1].max, undefined);

  // 3c. Full layout with 3 custom models in core+commercial: respects max cap and balances/diversifies
  const blocks = {
    [A1]: boxModel(50, 120, 45, "#45e0ff"),
    [A2]: boxModel(50, 120, 45, "#ff4fd8"),
    [A3]: boxModel(50, 120, 45, "#ffd166"),
  };
  const assets = [
    { id: A1, name: "甲号楼", type: "blocks", size: [50, 120, 45], triangles: 12, at: 1, url: `/a/${A1}.json` },
    { id: A2, name: "乙号楼", type: "blocks", size: [50, 120, 45], triangles: 12, at: 1, url: `/a/${A2}.json` },
    { id: A3, name: "丙号楼", type: "blocks", size: [50, 120, 45], triangles: 12, at: 1, url: `/a/${A3}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(blocks) });
  const bp = {
    v: 2,
    plan: {
      kind: "ringGrid",
      density: 1,
      zones: {
        core: {
          share: 0.45,
          pool: [
            { model: A1, weight: 2, max: 2 },
            { model: A2, weight: 1 },
            { model: A3, weight: 1 },
          ],
        },
        commercial: {
          share: 0.35,
          pool: [
            { model: A1, max: 1 },
            { model: A2, max: 1 },
          ],
        },
      },
    },
  };
  const isl = makeIsland({ id: "ws:pool-div", seed: 5150, size: 2.4, level: 6, houses: 4, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const resolved = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });

  const coreFillers = L.fillers.filter((f) => f.zone === "core" && !f.anchor);
  assert.ok(coreFillers.length >= 4, `expected >= 4 core fillers, got ${coreFillers.length}`);
  const coreA1 = coreFillers.filter((f) => f.id === A1).length;
  const coreA2 = coreFillers.filter((f) => f.id === A2).length;
  const coreA3 = coreFillers.filter((f) => f.id === A3).length;
  assert.ok(coreA1 <= 2, `A1 max=2 respected in core (got ${coreA1})`);
  assert.ok(coreA2 >= 1 && coreA3 >= 1, `pool diversified across A2(${coreA2}) and A3(${coreA3})`);

  const commFillers = L.fillers.filter((f) => f.zone === "commercial" && !f.anchor);
  assert.ok(commFillers.filter((f) => f.id === A1).length <= 1, "commercial A1 max=1 respected");
  assert.ok(commFillers.filter((f) => f.id === A2).length <= 1, "commercial A2 max=1 respected");
  assert.ok(commFillers.every((f) => f.id === A1 || f.id === A2), "capped custom pool does not leak stylePool fillers");
});

test("4. replace.houses clamps k <= 1 (no upscaling) and islandMap reports lot mm sizes & custom model scale", async () => {
  const blocks = {
    [A1]: boxModel(30, 42, 30, "#a0d2ff"),   // small house (should NOT upscale past k=1)
    [A2]: boxModel(160, 220, 140, "#ff7aa2"), // oversized tower (will downscale < 0.65 -> warning)
  };
  const assets = [
    { id: A1, name: "袖珍小屋", type: "blocks", size: [30, 42, 30], triangles: 12, at: 1, url: `/a/${A1}.json` },
    { id: A2, name: "巨型大厦", type: "blocks", size: [160, 220, 140], triangles: 12, at: 1, url: `/a/${A2}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(blocks) });
  const bp = {
    v: 2,
    plan: {
      kind: "ringGrid",
      zones: {
        core: { pool: [{ model: A2, weight: 2, max: 3 }] },
      },
    },
    replace: { houses: A1 },
  };
  const isl = makeIsland({ id: "ws:scale-map", seed: 7331, size: 2.0, level: 6, houses: 4, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const resolved = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });

  assert.ok(L.houses.length === 4);
  for (const h of L.houses) {
    assert.ok(h.custom, "house has custom model");
    assert.ok(h.custom.k <= 1 + 1e-9, `small house must not upscale: k=${h.custom.k}`);
    assert.equal(h.custom.rawW, 30);
    assert.equal(h.custom.rawD, 30);
    assert.equal(h.custom.rawH, 42);
  }

  const map = formatIslandMap(L, { assets, blueprint: { current: bp } });
  // Zone lines report real lot dimensions in mm and format pool entries cleanly
  assert.match(map, /Z core（核心区）.*地块 约 \d+×\d+mm/);
  assert.ok(!map.includes("[object Object]"), "object pool entry formatted without [object Object]");
  assert.ok(map.includes(`模型池 ${A2}×2(≤3)`), "weighted/capped pool entry formatted cleanly");

  // Custom AI buildings show actual scale & final mm dimensions, plus warning when k < 0.65
  assert.match(map, /H 住宅 .*缩放 ×1\.00\s+最终 30×30×42mm/);
  assert.match(map, /F 自带建筑 巨型大厦.*缩放 ×0\.\d{2}\s+最终 \d+×\d+×\d+mm\s+⚠ 缩放偏小/);
});

test("5. Enriched road/overlap diagnostics, severe scale, clustering, block geometry checks, and draftQuality modelSummary", () => {
  // 5a. checkBlockModelGeometry unit tests
  const cleanParts = [
    { shape: "box", size: [40, 30, 40], pos: [0, 15, 0] },
    { shape: "box", size: [36, 20, 36], pos: [0, 40, 0] },
  ];
  assert.deepEqual(checkBlockModelGeometry(cleanParts, { id: A1, name: "规整楼", declaredSize: [40, 50, 40] }), []);

  // Grounded building with a 6mm +Z front awning (z in [-20, 26], d=46, cz=3mm <= offCenterLim): must pass!
  const withAwning = [
    { shape: "box", size: [40, 36, 40], pos: [0, 18, 0] },
    { shape: "box", size: [24, 3, 6], pos: [0, 22, 23] },
  ];
  assert.deepEqual(checkBlockModelGeometry(withAwning, { id: A1, name: "带雨棚楼", declaredSize: [40, 36, 46] }), []);

  const floatingBase = [{ shape: "box", size: [40, 30, 40], pos: [0, 22, 0] }]; // minY = 7 > 2
  assert.match(checkBlockModelGeometry(floatingBase, { id: A1, name: "悬空楼" }).join("\n"), /底面悬空/);

  const sunkenBase = [{ shape: "box", size: [40, 30, 40], pos: [0, 8, 0] }]; // minY = -7 < -4
  assert.match(checkBlockModelGeometry(sunkenBase, { id: A1, name: "下沉楼" }).join("\n"), /底面下沉/);

  const offCenter = [{ shape: "box", size: [30, 30, 30], pos: [25, 15, 0] }]; // cx = 25 > max(6, 9)
  assert.match(checkBlockModelGeometry(offCenter, { id: A1, name: "偏心楼" }).join("\n"), /原点偏离水平中心/);

  const overFootprint = [{ shape: "box", size: [60, 30, 40], pos: [0, 15, 0] }];
  assert.match(
    checkBlockModelGeometry(overFootprint, { id: A1, name: "超框楼", declaredSize: [40, 30, 40] }).join("\n"),
    /部件超出声明占地/,
  );

  const floatingSubPart = [
    { shape: "box", size: [40, 20, 40], pos: [0, 10, 0] },
    { shape: "box", size: [12, 10, 12], pos: [0, 40, 0] }, // minY = 35, gap = 15mm above base!
  ];
  assert.match(checkBlockModelGeometry(floatingSubPart, { id: A1, name: "断层楼" }).join("\n"), /无支撑悬空部件/);

  // 5b. draftQuality with layoutInputs passing blocks map: detects road details (no truncation!), scale, geometry, and returns modelSummary
  const badBlocks = [
    { shape: "box", size: [180, 120, 180], pos: [0, 68, 0] }, // minY = 8mm (floating!) + oversized (k < 0.55)
    { shape: "box", size: [20, 10, 20], pos: [0, 160, 0] },   // floating sub-part
  ];
  const entry = {
    key: "ws:dq-check", title: "质检测试岛", kind: "workspace", level: 6, size: 2.0,
    style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [] },
    layout: { seed: 77, floors: [2, 2, 2, 2], specialty: [], lively: true },
  };
  const catalog = {
    styles: ["cyberpunk"], biomes: ["city"], terrains: ["plain"], extras: [], coasts: [], plans: ["ringGrid"],
    fillers: {}, leisure: {}, islands: [entry], radius: 1.4,
  };
  // Find a road coordinate on the baseline island to test enriched onRoadDetails
  const baseSnap = islandSnapshot(entry, null, 0, catalog);
  const baseL = layoutIsland(baseSnap.island, layoutInputs(baseSnap));
  const road = baseL.streets.find((s) => s.pts?.length >= 2);
  const roadMid = [(road.pts[0][0] + road.pts[1][0]) / 2, (road.pts[0][1] + road.pts[1][1]) / 2];

  const bp = {
    v: 2,
    plan: { kind: "ringGrid", zones: { core: { pool: [A1] } } },
    placements: [{ asset: A2, x: roadMid[0], z: roadMid[1], yaw: 0, scale: 1 }],
  };
  const assets = [
    { id: A1, name: "巨型悬空塔", type: "blocks", size: [180, 165, 180], triangles: 24, at: 1 },
    { id: A2, name: "占路箱", type: "blocks", size: [30, 30, 30], triangles: 12, at: 1 },
  ];
  const snap = { ...islandSnapshot(entry, bp, 1, catalog), assets };
  const blocksMap = new Map([[A1, badBlocks], [A2, boxModel(30, 30, 30).parts]]);
  const opts = layoutInputs(snap, blocksMap);
  const dq = draftQuality(snap, opts, [6]);

  assert.equal(dq.pass, false);
  // Road detail is NOT truncated at " on " and includes coordinates, road index/kind, and mm overlap
  const roadProb = dq.problems.find((p) => p.includes("压在路上"));
  assert.ok(roadProb, `expected onRoad problem in: ${dq.problems.join("\n")}`);
  assert.match(roadProb, /@\(-?[\d.]+,-?[\d.]+\) 压在 R\d+\([^)]+\) 上 \d+mm/);
  // Scale warning + geometry issues reported
  assert.ok(dq.warnings.some((w) => w.includes("缩放过小") && w.includes("36mm")), `expected scale warning: ${dq.warnings.join("\n")}`);
  assert.ok(dq.warnings.some((w) => w.includes("底面悬空") && w.includes("无支撑悬空部件")), `expected geometry warning: ${dq.warnings.join("\n")}`);
  // modelSummary returned with required fields
  assert.ok(Array.isArray(dq.modelSummary) && dq.modelSummary.length >= 2);
  const coreSum = dq.modelSummary.find((m) => m.id === A1);
  assert.ok(coreSum, "modelSummary includes core model");
  assert.ok(coreSum.count >= 1);
  assert.ok(coreSum.minScale < 0.55 && coreSum.maxScale <= 1);
  assert.ok(Array.isArray(coreSum.finalMm) && coreSum.finalMm.length === 3);

  // 5c. Excessive same-model clustering detection
  const synthLayout = {
    ...baseL,
    fillers: Array.from({ length: 7 }, (_, i) => ({
      id: A4, name: "千篇一律楼", isAi: true, anchor: false, zone: "commercial",
      x: 0.08 + i * 0.01, z: 0.08, yaw: 0, w: 0.04, d: 0.04, h: 0.08, k: 1,
    })),
  };
  const qCluster = evaluateIslandQuality(baseSnap.island, synthLayout, null, { checkWalk: false });
  assert.ok(qCluster.clusterWarnings.some((w) => w.includes(A4) && w.includes("重复出现 7 次")), `expected cluster warning: ${qCluster.clusterWarnings.join("; ")}`);
  // Enriched overlapDetails include coordinates for both buildings
  assert.ok(qCluster.overlapDetails.length > 0);
  assert.match(qCluster.overlapDetails[0], /@\(-?[\d.]+,-?[\d.]+\) <> .*@\(-?[\d.]+,-?[\d.]+\)/);
});

test("6. Per-floor replace.houses supports string and floor map (exact, K+, default, omitted keeps built-in) and stores actual h.custom.h", async () => {
  // 6a. Pure resolveHouseReplacement precedence: exact -> highest K+ <= floors -> default -> null
  assert.equal(resolveHouseReplacement(A1, 1), A1);
  assert.equal(resolveHouseReplacement(A1, 4), A1);
  assert.equal(resolveHouseReplacementIslands(A1, 2), A1);

  const floorMap = { "2": A2, "3+": A3, "default": A4 };
  assert.equal(resolveHouseReplacement(floorMap, 1), A4, "falls back to default when '1' omitted");
  assert.equal(resolveHouseReplacement(floorMap, 2), A2, "exact '2' match wins");
  assert.equal(resolveHouseReplacement(floorMap, 3), A3, "'3+' matches 3 floors");
  assert.equal(resolveHouseReplacement(floorMap, 5), A3, "'3+' matches 5 floors");

  const multiPlus = { "1+": A1, "3+": A3, "5": A4 };
  assert.equal(resolveHouseReplacement(multiPlus, 2), A1, "highest K+ <= 2 is '1+'");
  assert.equal(resolveHouseReplacement(multiPlus, 4), A3, "highest K+ <= 4 is '3+'");
  assert.equal(resolveHouseReplacement(multiPlus, 5), A4, "exact '5' beats '3+'");

  const noOneNoDefault = { "2": A2, "3+": A3 };
  assert.equal(resolveHouseReplacement(noOneNoDefault, 1), null, "omitted '1' without 'default' returns null (built-in tent/house)");

  // 6b. End-to-end blueprint -> islands layout with mixed floors [1, 2, 3, 4] and omitted "1"
  const blocks = {
    [A2]: boxModel(48, 86, 44, "#45e0ff"),
    [A3]: boxModel(52, 148, 48, "#ff4fd8"),
  };
  const assets = [
    { id: A2, name: "二层洋房", type: "blocks", size: [48, 86, 44], triangles: 12, at: 1, url: `/a/${A2}.json` },
    { id: A3, name: "多层公寓", type: "blocks", size: [52, 148, 48], triangles: 12, at: 1, url: `/a/${A3}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(blocks) });
  const bp = { v: 2, replace: { houses: { "2": A2, "3+": A3 } } };
  const isl = makeIsland({
    id: "ws:floor-houses",
    houseStyle: "cottage",
    biome: "meadow",
    level: 6,
    size: 2.0,
    seed: 20261,
    bp,
  });
  isl.growth.houses = [{ floors: 1 }, { floors: 2 }, { floors: 3 }, { floors: 4 }];
  islandBlueprint(isl, { assets, store });
  await settle();
  const resolved = islandBlueprint(isl, { assets, store });
  assert.equal(resolved.loading, 0);
  const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });
  assert.equal(L.houses.length, 4);

  const byFloors = new Map(L.houses.map((h) => [h.floors, h]));
  assert.equal(byFloors.get(1).custom, undefined, "1F home stays built-in when '1' & 'default' omitted");
  assert.equal(byFloors.get(2).custom?.id, A2, "2F home uses A2");
  assert.equal(byFloors.get(3).custom?.id, A3, "3F home uses A3");
  assert.equal(byFloors.get(4).custom?.id, A3, "4F home uses A3");
  // Actual placed height H.custom.h matches rawH * k / 1000
  const h2 = byFloors.get(2);
  const h3 = byFloors.get(3);
  assert.ok(Math.abs(h2.custom.h - (86 / 1000) * h2.custom.k) < 1e-9, "2F custom.h equals actual placed height");
  assert.ok(Math.abs(h3.custom.h - (148 / 1000) * h3.custom.k) < 1e-9, "3F custom.h equals actual placed height");

  // At Lv.1 (all 1F tents), no home gets replaced when "1" and "default" are omitted
  const islLv1 = makeIsland({ id: "ws:floor-houses", houseStyle: "cottage", biome: "meadow", level: 1, size: 2.0, seed: 20261, bp });
  islLv1.growth.houses = [{ floors: 1 }, { floors: 1 }, { floors: 1 }];
  const res1 = islandBlueprint(islLv1, { assets, store });
  const L1 = layoutIsland(islLv1, { bp: res1.bp, extraLots: res1.extraLots });
  assert.ok(L1.houses.every((h) => !h.custom), "Lv.1 camps stay built-in tents when '1' omitted");
});

test("7. Skyline height ratio (>1.35× radius), tall crowding diagnostics, modelSummary fields, and islandMap header", () => {
  const entry = {
    key: "ws:sky-crowd", title: "天际线质检岛", kind: "workspace", level: 6, size: 1.6,
    style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 0, extras: [] },
    layout: { seed: 303, floors: [1, 2, 2], specialty: [], lively: true },
  };
  const catalog = {
    styles: ["cottage"], biomes: ["meadow"], terrains: ["plain"], extras: [], coasts: [], plans: ["square"],
    fillers: {}, leisure: {}, islands: [entry], radius: 1.3,
  };
  const baseSnap = islandSnapshot(entry, null, 0, catalog);
  const baseL = layoutIsland(baseSnap.island, layoutInputs(baseSnap));
  const rMm = Math.round(baseL.rN * 1000);

  // 7a. Balanced custom tower (height well below 1.35 * rN, spaciously placed): clean skyline & crowding
  const balancedL = {
    ...baseL,
    fillers: [
      { id: A1, name: "适中塔", isAi: true, anchor: true, anchorAt: "plaza.center", landmark: true, zone: "core", x: 0, z: 0, yaw: 0, w: 0.04, d: 0.04, h: 0.14, k: 1 },
    ],
  };
  const qBal = evaluateIslandQuality(baseSnap.island, balancedL, null, { checkWalk: false });
  assert.deepEqual(qBal.skylineWarnings, []);
  assert.deepEqual(qBal.crowdingWarnings, []);
  assert.equal(qBal.islandRadiusMm, rMm);
  assert.ok(qBal.maxHeightRatio > 0 && qBal.maxHeightRatio < 1.35);

  // 7b. Oversized skyline (> 1.35 * islandRadiusMm) + tightly packed tall custom towers (h=220mm, edge gap=10mm -> h/gap = 22 > 10)
  const superTallH = (rMm * 1.6) / 1000;
  const crowdedL = {
    ...baseL,
    fillers: [
      { id: A1, name: "摩天针塔", isAi: true, anchor: false, zone: "core", x: 0.06, z: 0.06, yaw: 0, w: 0.04, d: 0.04, h: superTallH, k: 1 },
      { id: A2, name: "紧邻高楼", isAi: true, anchor: false, zone: "core", x: 0.11, z: 0.06, yaw: 0, w: 0.04, d: 0.04, h: 0.22, k: 1 },
    ],
  };
  const qBad = evaluateIslandQuality(baseSnap.island, crowdedL, null, { checkWalk: false });
  assert.ok(qBad.skylineWarnings.some((w) => w.includes("tall-skyline") && w.includes("1.35")), `expected skyline warning: ${qBad.skylineWarnings.join("; ")}`);
  assert.ok(qBad.crowdingWarnings.some((w) => w.includes("建筑过密遮挡") && w.includes("间距")), `expected crowding warning: ${qBad.crowdingWarnings.join("; ")}`);
  assert.equal(qBad.pass, false);

  // 7c. draftQuality returns scaleMin/scaleMax/finalW/finalD/finalH on modelSummary + top-level maxHeightRatio & islandRadiusMm
  const bp = {
    v: 2,
    anchors: [{ model: A1, at: "plaza.center", face: "plaza" }],
  };
  const tallSize = [44, Math.round(rMm * 1.55), 44];
  const assets = [{ id: A1, name: "超高地标塔", type: "blocks", size: tallSize, triangles: 12, at: 1 }];
  const snap = { ...islandSnapshot(entry, bp, 1, catalog), assets };
  const blocksMap = new Map([[A1, boxModel(...tallSize).parts]]);
  const dq = draftQuality(snap, layoutInputs(snap, blocksMap), [6]);
  assert.equal(dq.islandRadiusMm, rMm);
  assert.ok(dq.maxHeightRatio > 1.35, `expected maxHeightRatio > 1.35, got ${dq.maxHeightRatio}`);
  assert.ok(dq.warnings.some((w) => w.includes("tall-skyline")), `expected tall-skyline in draftQuality warnings: ${dq.warnings.join("; ")}`);
  const entrySum = dq.modelSummary.find((m) => m.id === A1);
  assert.ok(entrySum, "modelSummary contains A1");
  assert.equal(entrySum.name, "超高地标塔");
  assert.equal(entrySum.count, 1);
  assert.equal(entrySum.scaleMin, entrySum.minScale);
  assert.equal(entrySum.scaleMax, entrySum.maxScale);
  assert.equal(entrySum.finalW, 44);
  assert.equal(entrySum.finalD, 44);
  assert.equal(entrySum.finalH, tallSize[1]);

  // 7d. islandMap header reports maxBuildingMm / islandRadiusMm and maxHeightRatio
  const map = formatIslandMap(crowdedL, { assets });
  assert.match(map, /天际线 最高建筑 \d+mm \/ 岛半径 \d+mm（高径比 \d+\.\d{2}/);
});

test("8. ringGrid / empty waterfront zone notes '(无可用地块，请勿放锚点)' and omits misleading road-overlapping coordinates", () => {
  // Real ringGrid layout where waterfront has 0 buildable lots (all lots inland inside the ring road)
  const isl = makeIsland({ id: "ws:rg-wf", houseStyle: "cyberpunk", biome: "city", size: 1.6, level: 6, houses: 4, seed: 10101 });
  const L = layoutIsland(isl, { bp: { plan: { kind: "ringGrid", zones: { waterfront: { share: 0 } } } } });
  const map = formatIslandMap(L);
  const lines = map.split("\n");
  const zWf = lines.find((l) => l.startsWith("Z waterfront（"));
  const aWf = lines.find((l) => l.startsWith("A waterfront（"));
  assert.ok(zWf, "waterfront zone line present");
  assert.ok(aWf, "waterfront anchor line present");
  assert.ok(zWf.includes("(无可用地块，请勿放锚点)"), `expected empty-lot note on Z waterfront: ${zWf}`);
  assert.ok(aWf.includes("(无可用地块，请勿放锚点)"), `expected empty-lot note on A waterfront: ${aWf}`);
  assert.doesNotMatch(aWf, /\(-?\d+\.\d+,-?\d+\.\d+\)/, `must NOT print misleading coordinates on unusable A waterfront: ${aWf}`);

  // Also test case where waterfront anchor slot lands right on a ring road
  const ringRoad = L.streets.find((s) => s.kind === "ring" || s.ringRoad) ?? L.streets[0];
  const onRingPt = ringRoad.pts[0];
  const LRoadWf = {
    ...L,
    anchorsByAt: {
      ...L.anchorsByAt,
      waterfront: [{ at: "waterfront", x: onRingPt[0], z: onRingPt[1], yaw: 0, face: [1, 0], zone: "waterfront" }],
    },
    plan: {
      ...L.plan,
      lots: L.plan.lots.map((l) => (l.zone === "waterfront" ? { ...l, zone: "residential" } : l)),
    },
  };
  const map2 = formatIslandMap(LRoadWf);
  const aWf2 = map2.split("\n").find((l) => l.startsWith("A waterfront（"));
  assert.ok(aWf2.includes("(无可用地块，请勿放锚点)"));
  assert.doesNotMatch(aWf2, /\(-?\d+\.\d+,-?\d+\.\d+\)/, `must omit road-overlapping waterfront coords: ${aWf2}`);
});


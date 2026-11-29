import { test } from "node:test";
import assert from "node:assert/strict";
import { ISLAND_TRIANGLES, createAssetStore, islandBlueprint, resolveHouseReplacement } from "../src/scene/blueprint.js";
import { layoutIsland, readBlueprint, resolveHouseReplacement as resolveHouseReplacementIslands } from "../src/scene/islands.js";
import { formatIslandMap } from "../src/scene/islandMap.js";
import { computeAnchorSlots, pickFillerForZone } from "../src/scene/zoning.js";
import { checkBlockModelGeometry, evaluateIslandQuality } from "../src/scene/presetQuality.js";
import { draftQuality, computeMapDiff, islandSnapshot, layoutInputs } from "../src/scene/islandLayoutHost.js";
import { polyDist } from "../src/scene/plan.js";
import { bpStyle } from "../src/client/blueprintWorld.js";
import {
  LAMP_STYLES, MAX_AI_MODEL_TRIANGLES, MAX_AI_RAW_TRIANGLES, QUALITY_PROFILES,
  ROAD_MARKINGS, STYLE_GROUNDS, hasRecipeFields, pruneAiModelBudget,
} from "../src/shared/recipe.js";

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
      houses: Array.isArray(overrides.floors)
        ? overrides.floors.map((floors) => ({ floors }))
        : Array.from({ length: overrides.houses ?? 6 }, (_, i) => ({ floors: 1 + (i % 3) })),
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
  const noopBuild = () => {};
  const tx = 0.06, tz = 0.06;
  const crowdedL = {
    ...baseL,
    streets: [],
    houses: baseL.houses.map((h, idx) => (
      Math.hypot(h.x - tx, h.z - tz) < 0.09 || Math.hypot(h.x - (tx + 0.05), h.z - tz) < 0.09
        ? { ...h, x: 0.14 + idx * 0.01, z: -0.16 }
        : h
    )),
    fillers: [
      ...baseL.fillers.filter((f) => Math.hypot(f.x - tx, f.z - tz) > 0.09 && Math.hypot(f.x - (tx + 0.05), f.z - tz) > 0.09 && Math.hypot(f.x - 0.15, f.z + 0.16) > 0.09),
      { id: A1, name: "摩天针塔", isAi: true, anchor: false, zone: "core", x: tx, z: tz, yaw: 0, w: 0.04, d: 0.04, h: superTallH, k: 1, build: noopBuild },
      { id: A2, name: "紧邻高楼", isAi: true, anchor: false, zone: "core", x: tx + 0.05, z: tz, yaw: 0, w: 0.04, d: 0.04, h: 0.22, k: 1, build: noopBuild },
    ],
  };
  const qBad = evaluateIslandQuality(baseSnap.island, crowdedL, null, { checkWalk: false });
  assert.ok(qBad.skylineWarnings.some((w) => w.includes("tall-skyline") && w.includes("1.35")), `expected skyline warning: ${qBad.skylineWarnings.join("; ")}`);
  assert.ok(qBad.crowdingWarnings.some((w) => w.includes("建筑过密遮挡") && w.includes("间距")), `expected crowding warning: ${qBad.crowdingWarnings.join("; ")}`);
  assert.equal(qBad.pass, true, `soft skyline/crowding warnings do not fail pass when hard errors are 0, got errors=${qBad.errors.join("; ")}`);
  assert.deepEqual(qBad.errors, []);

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

test("9. blueprint.template: data-driven skeleton + canal/bridges + custom block templates respect minLevel and place homes/models", async () => {
  const blocks = {
    [A1]: boxModel(48, 120, 44, "#38f2ff"),
    [A2]: boxModel(36, 64, 36, "#ffd166"),
  };
  const assets = [
    { id: A1, name: "陆家嘴金融塔", type: "blocks", size: [48, 120, 44], triangles: 12, at: 1, url: `/a/${A1}.json` },
    { id: A2, name: "外滩老洋房", type: "blocks", size: [36, 64, 36], triangles: 12, at: 1, url: `/a/${A2}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(blocks) });
  const bp = {
    v: 2,
    template: {
      ground: "concrete",
      skeleton: {
        plaza: { x: 0, z: 0, r: 0.14, surface: "flagstone" },
        roads: [
          { tier: "arterial", w: 32, surface: "asphalt", pts: [[-0.75, 0], [0.75, 0]] },
        ],
        canal: {
          kind: "river",
          w: 36,
          pts: [[0.0, -0.82], [0.0, 0.82]],
          bridges: [{ t: 0.5, w: 28, len: 52 }],
        },
        slots: [
          { id: "lujiazui", zone: "core", x: 0.42, z: -0.32, w: 0.36, d: 0.32, yaw: 0, template: "cbd" },
          { id: "bund", zone: "commercial", x: -0.42, z: 0.32, w: 0.36, d: 0.32, yaw: 0, template: "historic" },
          { id: "res-block", zone: "residential", x: -0.40, z: -0.34, w: 0.36, d: 0.32, yaw: 0, template: "living" },
        ],
      },
      blocks: {
        cbd: {
          w: 110, d: 100, ground: "asphalt",
          items: [
            { kind: "model", model: A1, x: 0, z: 0, yaw: 0, scale: 1, minLevel: 3 },
            { kind: "tree", tree: "round", x: 34, z: 24, minLevel: 1 },
          ],
        },
        historic: {
          w: 100, d: 90, ground: "flagstone",
          items: [
            { kind: "model", model: A2, x: 0, z: 0, yaw: 0, scale: 1, minLevel: 1 },
          ],
        },
        living: {
          w: 110, d: 100, ground: "cobble",
          items: [
            { kind: "home", x: -24, z: 0, yaw: 0 },
            { kind: "home", x: 24, z: 0, yaw: 0 },
          ],
        },
      },
    },
  };
  assert.equal(hasRecipeFields(bp), true);

  const islLv6 = makeIsland({ id: "ws:tpl-shanghai", houseStyle: "cyberpunk", biome: "city", size: 2.2, level: 6, houses: 4, seed: 8080, bp });
  islandBlueprint(islLv6, { assets, store });
  await settle();
  const res6 = islandBlueprint(islLv6, { assets, store });
  const L6 = layoutIsland(islLv6, { bp: res6.bp, extraLots: res6.extraLots });

  assert.equal(L6.templateMode, true);
  assert.equal(L6.houses.length, 4, "exact home count preserved with overflow safety net");
  assert.ok(L6.fillers.some((f) => f.id === A1 && f.reason === "模板:cbd"), "A1 placed with reason 模板:cbd at Lv.6");
  assert.ok(L6.fillers.some((f) => f.id === A2 && f.reason === "模板:historic"), "A2 placed with reason 模板:historic at Lv.6");
  assert.ok(L6.customWater.length === 1 && L6.customWater[0].bridges.length === 1, "canal + bridge emitted in L.customWater");
  assert.ok(L6.zoneGroundPatches.length >= 2, "block ground patches emitted");
  assert.equal(L6.effectiveGround, "concrete");

  // At Lv.1, minLevel: 3 model A1 is NOT placed yet, while minLevel: 1 model A2 IS placed
  const islLv1 = makeIsland({ id: "ws:tpl-shanghai", houseStyle: "cyberpunk", biome: "city", size: 2.2, level: 1, houses: 4, seed: 8080, bp });
  const res1 = islandBlueprint(islLv1, { assets, store });
  const L1 = layoutIsland(islLv1, { bp: res1.bp, extraLots: res1.extraLots });
  assert.ok(!L1.fillers.some((f) => f.id === A1), "A1 waits until minLevel 3");
  assert.ok(L1.fillers.some((f) => f.id === A2), "A2 active at Lv.1");
});

test("10. blueprint.lots: key-specific model, mergeWith union footprint, setback/gap, and reason in islandMap", async () => {
  const baseIsl = makeIsland({ id: "ws:lots-ctrl", houseStyle: "cottage", biome: "meadow", size: 2.0, level: 6, houses: 4, seed: 4411 });
  const baseL = layoutIsland(baseIsl);
  const candidateLots = baseL.plan.lots.filter((l) => l && l.lotKey && l.use !== "extra" && !l.pass1Void);
  assert.ok(candidateLots.length >= 3);
  const primary = candidateLots[0];
  // Pick closest neighbor to primary for mergeWith
  const neighbor = [...candidateLots.slice(1)].sort((a, b) => Math.hypot(a.x - primary.x, a.z - primary.z) - Math.hypot(b.x - primary.x, b.z - primary.z))[0];
  const third = candidateLots.find((l) => l !== primary && l !== neighbor);

  const blocks = {
    [A1]: boxModel(80, 90, 60, "#45e0ff"),
    [A2]: boxModel(40, 50, 40, "#ff4fd8"),
  };
  const assets = [
    { id: A1, name: "合并巨构", type: "blocks", size: [80, 90, 60], triangles: 12, at: 1, url: `/a/${A1}.json` },
    { id: A2, name: "退让小馆", type: "blocks", size: [40, 50, 40], triangles: 12, at: 1, url: `/a/${A2}.json` },
  ];
  const store = createAssetStore({ fetchImpl: fakeFetch(blocks) });
  const bp = {
    v: 2,
    lots: {
      [primary.lotKey]: { model: A1, mergeWith: [neighbor.lotKey], scale: 1.1 },
      [third.lotKey]: { model: A2, setback: 12, gap: 6, yaw: 0.5 },
    },
  };
  assert.equal(hasRecipeFields(bp), true);

  const isl = makeIsland({ id: "ws:lots-ctrl", houseStyle: "cottage", biome: "meadow", size: 2.0, level: 6, houses: 4, seed: 4411, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const resolved = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });

  const mergedFiller = L.fillers.find((f) => f.lotKey === primary.lotKey && f.id === A1);
  assert.ok(mergedFiller, "merged primary lot placed A1");
  assert.equal(mergedFiller.reason, "lots合并");
  assert.equal(mergedFiller.k, 1.1);
  const absorbedLot = L.plan.lots.find((l) => l.lotKey === neighbor.lotKey);
  assert.equal(absorbedLot.mergedInto, primary.lotKey, "neighbor lot absorbed into primary");
  assert.ok(!L.fillers.some((f) => f.lotKey === neighbor.lotKey), "no filler placed on absorbed lot");

  const mergedLot = L.plan.lots.find((l) => l.lotKey === primary.lotKey);
  assert.ok(mergedLot.w * mergedLot.d > primary.w * primary.d, "merged lot expanded to union area");

  const thirdFiller = L.fillers.find((f) => f.lotKey === third.lotKey && f.id === A2);
  assert.ok(thirdFiller, "third lot placed A2");
  assert.equal(thirdFiller.reason, "lots指定");
  assert.equal(thirdFiller.yaw, 0.5);
  // Setback shifted center away from street along -front by 12mm
  const expectedX = third.x - third.fx * 0.012;
  const expectedZ = third.z - third.fz * 0.012;
  assert.ok(Math.hypot(thirdFiller.x - expectedX, thirdFiller.z - expectedZ) < 1e-6, "setback shifted lot center by 12mm");
  const thirdLot = L.plan.lots.find((l) => l.lotKey === third.lotKey);
  assert.ok(Math.abs(thirdLot.w - Math.max(0.012, third.w - 0.012)) < 1e-6, "gap shrank lot width by 2*gap");

  const map = formatIslandMap(L, { assets, blueprint: { current: bp } });
  assert.ok(map.includes(`[${primary.lotKey}]`), "islandMap prints [lotKey]");
  assert.ok(map.includes("原因:lots合并"), "islandMap prints 原因:lots合并");
  assert.ok(map.includes("原因:lots指定"), "islandMap prints 原因:lots指定");
});

test("11. blueprint.terrain: custom roads, river/bridges, plaza, and zoneGround patches", () => {
  const bp = {
    v: 2,
    terrain: {
      roads: [{ tier: "arterial", w: 36, pts: [[-0.75, 0.1], [0.75, 0.1]] }],
      water: [{ kind: "river", w: 34, pts: [[0.15, -0.8], [0.15, 0.8]], bridges: [{ t: 0.5, w: 28, len: 50 }] }],
      plaza: { x: -0.1, z: -0.1, r: 0.15 },
      zoneGround: { core: "asphalt", commercial: "flagstone", all: "concrete" },
    },
  };
  assert.equal(hasRecipeFields(bp), true);
  const isl = makeIsland({ id: "ws:terrain-test", houseStyle: "cottage", biome: "meadow", size: 2.0, level: 5, houses: 4, seed: 5512, bp });
  const resolved = islandBlueprint(isl, { assets: [] });
  const L = layoutIsland(isl, { bp: resolved.bp, extraLots: resolved.extraLots });

  assert.equal(L.customWater.length, 1);
  assert.equal(L.customWater[0].kind, "river");
  assert.equal(L.customWater[0].bridges.length, 1);
  assert.ok(L.streets.some((st) => st.pts?.length >= 2), "streets include custom terrain road");
  assert.ok(L.zoneGroundPatches.some((p) => p.surface === "asphalt" && p.zone === "core"), "core zoneGround patch emitted");
  assert.ok(L.zoneGroundPatches.some((p) => p.surface === "flagstone" && p.zone === "commercial"), "commercial zoneGround patch emitted");
  assert.equal(L.effectiveGround, "concrete");
  assert.equal(L.houses.length, 4, "all homes placed cleanly around custom water/roads");
});

test("12. Decoupled blueprint.style (ground, roadMarkings, lampStyle, leisureStyle) flows through blueprintWorld & islands", () => {
  assert.ok(STYLE_GROUNDS.includes("asphalt") && ROAD_MARKINGS.includes("dashed") && LAMP_STYLES.includes("modern") && QUALITY_PROFILES.includes("denseCity"));
  const baseStyle = { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [], preset: "cyber", custom: false };
  const styled = bpStyle(baseStyle, { ground: "asphalt", roadMarkings: "dashed", lampStyle: "none", leisureStyle: "none" });
  assert.equal(styled.ground, "asphalt");
  assert.equal(styled.roadMarkings, "dashed");
  assert.equal(styled.lampStyle, "none");
  assert.equal(styled.leisureStyle, "none");
  assert.equal(hasRecipeFields({ v: 2, style: { ground: "asphalt" } }), true);

  const isl = makeIsland({ id: "ws:decoupled", houseStyle: "cyberpunk", biome: "city", size: 2.0, level: 5, houses: 4, seed: 6123 });
  isl.style = styled;
  const L = layoutIsland(isl);
  assert.equal(L.spec.groundOverride, "asphalt");
  assert.equal(L.spec.roadMarkings, "dashed");
  assert.equal(L.spec.lampStyle, "none");
  assert.equal(L.spec.leisureStyle, "none");
  assert.equal(L.effectiveGround, "asphalt");
  assert.equal(L.leisure.length, 0, "leisureStyle: 'none' suppresses leisure pieces");
  assert.equal(L.props.filter((p) => p.kind === "lamp").length, 0, "lampStyle: 'none' suppresses lamps");

  // Cross-style leisureStyle: cyberpunk island using chinese leisure pieces
  const islCross = makeIsland({ id: "ws:decoupled-cross", houseStyle: "cyberpunk", biome: "city", size: 2.0, level: 5, houses: 4, seed: 6123 });
  islCross.style = bpStyle(baseStyle, { lampStyle: "modern", leisureStyle: "chinese" });
  const LCross = layoutIsland(islCross);
  assert.equal(LCross.spec.lampStyle, "modern");
  assert.equal(LCross.spec.leisureStyle, "chinese");
  assert.ok(LCross.leisure.length >= 1, "cross-style leisure placed");
});

test("13. Two-tier quality (errors vs warnings) & qualityProfile: 'denseCity' relaxes skyline & crowding thresholds", () => {
  const entry = {
    key: "ws:dense-sh", title: "陆家嘴", kind: "workspace", level: 6, size: 1.8,
    style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [] },
    layout: { seed: 901, floors: [2, 2, 2, 2], specialty: [], lively: true },
  };
  const catalog = {
    styles: ["cyberpunk"], biomes: ["city"], terrains: ["plain"], extras: [], coasts: [], plans: ["ringGrid"],
    fillers: {}, leisure: {}, islands: [entry], radius: 1.4,
  };
  const baseSnap = islandSnapshot(entry, null, 0, catalog);
  const baseL = layoutIsland(baseSnap.island, layoutInputs(baseSnap));
  const rMm = Math.round(baseL.rN * 1000);

  // Two tall towers (1.8× radius > 1.35 but <= 2.2) separated by 14mm edge gap (h/gap ≈ 15..20: > 10 default, < 24 denseCity)
  const h1 = (rMm * 1.8) / 1000; // ~453mm
  const h2 = 0.21;               // 210mm -> gap=14mm -> pairRatio = 210/14 = 15 (>8 default, <=18 denseCity)
  const noopBuild = () => {};
  const shanghaiL = {
    ...baseL,
    streets: [],
    fillers: [
      { id: A1, name: "中心大厦", isAi: true, anchor: true, anchorAt: "plaza.center", landmark: true, zone: "core", x: 0, z: 0, yaw: 0, w: 0.04, d: 0.04, h: h1, k: 1, build: noopBuild },
      { id: A2, name: "环球金融", isAi: true, anchor: false, zone: "core", x: 0.08, z: 0.08, yaw: 0, w: 0.04, d: 0.04, h: h2, k: 1, build: noopBuild },
      { id: A3, name: "金茂大厦", isAi: true, anchor: false, zone: "core", x: 0.134, z: 0.08, yaw: 0, w: 0.04, d: 0.04, h: h2, k: 1, build: noopBuild },
    ],
  };

  // Under "default": pass === true (0 hard errors), soft skyline + crowding warnings emitted
  const qDef = evaluateIslandQuality(baseSnap.island, shanghaiL, null, { checkWalk: false, qualityProfile: "default" });
  assert.equal(qDef.pass, true, `default profile passes with 0 hard errors, got errors=${qDef.errors.join("; ")}`);
  assert.deepEqual(qDef.errors, []);
  assert.ok(qDef.skylineWarnings.length > 0, "default profile emits tall-skyline warning");
  assert.ok(qDef.crowdingWarnings.length > 0, "default profile emits crowding warning");
  assert.ok(qDef.warnings.length >= 2);

  // Under "denseCity": pass === true AND zero skyline/crowding warnings!
  const qDense = evaluateIslandQuality(baseSnap.island, shanghaiL, null, { checkWalk: false, qualityProfile: "denseCity" });
  assert.equal(qDense.pass, true);
  assert.deepEqual(qDense.errors, []);
  assert.deepEqual(qDense.skylineWarnings, [], `denseCity should clear 1.8× skyline warning: ${qDense.skylineWarnings.join("; ")}`);
  assert.deepEqual(qDense.crowdingWarnings, [], `denseCity should clear dense urban crowding warning: ${qDense.crowdingWarnings.join("; ")}`);

  // draftQuality surfaces errors, warnings, problems === errors, and qualityProfile
  const bpDense = { v: 2, qualityProfile: "denseCity", anchors: [{ model: A1, at: "plaza.center" }] };
  const assets = [{ id: A1, name: "中心大厦", type: "blocks", size: [40, Math.round(rMm * 1.8), 40], triangles: 12, at: 1 }];
  const snapDense = { ...islandSnapshot(entry, bpDense, 1, catalog), assets };
  const dq = draftQuality(snapDense, layoutInputs(snapDense, new Map([[A1, boxModel(40, Math.round(rMm * 1.8), 40).parts]])), [6]);
  assert.equal(dq.qualityProfile, "denseCity");
  assert.deepEqual(dq.problems, dq.errors);
  assert.ok(!dq.warnings.some((w) => w.includes("tall-skyline")));
});

test("14. computeMapDiff detects added, removed, moved, and changed buildings with concise summary", () => {
  const prevL = {
    houses: [{ i: 0, lotKey: "h0", x: 0.05, z: 0.05, w: 0.05, d: 0.04, style: "cottage" }],
    fillers: [
      { id: A1, lotKey: "lotA", x: 0.10, z: 0.00, w: 0.05, d: 0.05, h: 0.08 },
      { id: A2, lotKey: "lotB", x: -0.10, z: 0.00, w: 0.05, d: 0.05, h: 0.06 },
      { id: "old-shop", lotKey: "lotOld", x: 0.00, z: 0.12, w: 0.04, d: 0.04, h: 0.05 },
    ],
    cityTowers: [],
    extraLots: [],
  };
  const nextL = {
    houses: [{ i: 0, lotKey: "h0", x: 0.05, z: 0.05, w: 0.05, d: 0.04, style: "cottage" }],
    fillers: [
      { id: A3, lotKey: "lotA", x: 0.10, z: 0.00, w: 0.05, d: 0.05, h: 0.12, reason: "lots指定" }, // changed model + h
      { id: A2, lotKey: "lotB", x: -0.12, z: 0.00, w: 0.05, d: 0.05, h: 0.06 }, // moved 20mm
      { id: A4, lotKey: "lotNew", x: 0.00, z: -0.12, w: 0.05, d: 0.05, h: 0.09, reason: "锚点:core" }, // added
    ],
    cityTowers: [],
    extraLots: [],
  };
  const diff = computeMapDiff(prevL, nextL);
  assert.equal(diff.added.length, 1);
  assert.equal(diff.added[0].key, "lot:lotNew");
  assert.equal(diff.removed.length, 1);
  assert.equal(diff.removed[0].key, "lot:lotOld");
  assert.equal(diff.moved.length, 1);
  assert.equal(diff.moved[0].key, "lot:lotB");
  assert.equal(diff.moved[0].distMm, 20);
  assert.equal(diff.changed.length, 1);
  assert.equal(diff.changed[0].key, "lot:lotA");
  assert.equal(diff.changed[0].fromModel, A1);
  assert.equal(diff.changed[0].toModel, A3);
  assert.match(diff.summary, /新增 1 座.*移除 1 座.*移动 1 座.*变更 1 座/);

  const sameDiff = computeMapDiff(prevL, prevL);
  assert.equal(sameDiff.summary, "布局无建筑变化");
});

test("15. House pools (replace.houses arrays & per-floor arrays) + custom door metadata passthrough", async () => {
  // Unit checks for resolveHouseReplacement in both blueprint.js and islands.js
  for (const fn of [resolveHouseReplacement, resolveHouseReplacementIslands]) {
    assert.equal(fn([A1, A2], 1, 0), A1);
    assert.equal(fn([A1, A2], 1, 1), A2);
    assert.equal(fn([A1, A2], 1, 2), A1);
    assert.equal(fn([A1, A2], 1, -3), A2);
    const floorPools = { "1": [A1, A2], "2+": [A3, A4] };
    assert.equal(fn(floorPools, 1, 0), A1);
    assert.equal(fn(floorPools, 1, 1), A2);
    assert.equal(fn(floorPools, 2, 0), A3);
    assert.equal(fn(floorPools, 3, 1), A4);
  }

  const doorSpec1 = { pos: [0, 0, 18], w: 12, h: 24, color: "#5a3820", arch: true };
  const doorSpec2 = { pos: [0, 0, 18], w: 11, h: 22, color: "#2d4059" };
  const store = createAssetStore({
    fetchImpl: fakeFetch({
      [A1]: boxModel(36, 40, 36, "#d97b66"),
      [A2]: boxModel(36, 44, 36, "#66a3d9"),
      [A3]: boxModel(38, 68, 38, "#d9b966"),
      [A4]: boxModel(38, 72, 38, "#7fd966"),
    }),
  });
  const assets = [
    { id: A1, name: "石库门A", type: "blocks", size: [36, 40, 36], triangles: 12, at: 1, url: `/assets/${A1}.json`, door: doorSpec1 },
    { id: A2, name: "石库门B", type: "blocks", size: [36, 44, 36], triangles: 12, at: 1, url: `/assets/${A2}.json`, door: doorSpec2 },
    { id: A3, name: "洋房A", type: "blocks", size: [38, 68, 38], triangles: 12, at: 1, url: `/assets/${A3}.json`, door: doorSpec1 },
    { id: A4, name: "洋房B", type: "blocks", size: [38, 72, 38], triangles: 12, at: 1, url: `/assets/${A4}.json` },
  ];

  // Top-level array pool distributes deterministically across houses by h.i and passes door onto h.custom.door
  const bpArr = { v: 2, replace: { houses: [A1, A2] } };
  const islArr = makeIsland({ id: "ws:house-pool-arr", level: 4, size: 1.6, houses: 6, floors: [1, 1, 2, 2, 1, 2], bp: bpArr });
  islandBlueprint(islArr, { assets, store });
  await settle();
  const bxArr = islandBlueprint(islArr, { assets, store });
  const LArr = layoutIsland(islArr, { bp: bxArr.bp, extraLots: bxArr.extraLots });
  assert.equal(LArr.houses.length, 6);
  for (const h of LArr.houses) {
    assert.equal(h.custom?.id, h.i % 2 === 0 ? A1 : A2);
    assert.deepEqual(h.custom?.door, h.i % 2 === 0 ? doorSpec1 : doorSpec2);
  }

  // Per-floor map with array pools distributes within each floor band
  const bpFloor = { v: 2, replace: { houses: { "1": [A1, A2], "2+": [A3, A4] } } };
  const islFloor = makeIsland({ id: "ws:house-pool-fl", houseStyle: "cottage", biome: "meadow", level: 4, size: 1.6, houses: 4, floors: [1, 1, 2, 3], bp: bpFloor });
  islandBlueprint(islFloor, { assets, store });
  await settle();
  const bxFloor = islandBlueprint(islFloor, { assets, store });
  const LFloor = layoutIsland(islFloor, { bp: bxFloor.bp, extraLots: bxFloor.extraLots });
  assert.equal(LFloor.houses[0].custom?.id, A1); // floor 1, i=0
  assert.equal(LFloor.houses[1].custom?.id, A2); // floor 1, i=1
  assert.equal(LFloor.houses[2].custom?.id, A3); // floor 2, i=2
  assert.equal(LFloor.houses[3].custom?.id, A4); // floor 3, i=3
  assert.deepEqual(LFloor.houses[2].custom?.door, doorSpec1);
  assert.equal(LFloor.houses[3].custom?.door, undefined);

  // Also works through templatePlanner.js (custom template + house pool + door)
  const bpTpl = {
    v: 2,
    replace: { houses: [A1, A2] },
    template: {
      ground: "concrete",
      skeleton: {
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.8, 0], [0.8, 0]] }],
        slots: [{ id: "res", template: "homes", x: 0, z: 0.42, w: 0.5, d: 0.3 }],
      },
      blocks: {
        homes: {
          items: [
            { kind: "home", x: -45, z: 0, yaw: 0 },
            { kind: "home", x: 45, z: 0, yaw: 0 },
          ],
        },
      },
    },
  };
  const islTpl = makeIsland({ id: "ws:house-pool-tpl", level: 4, size: 1.6, houses: 2, floors: [1, 1], bp: bpTpl });
  const bxTpl = islandBlueprint(islTpl, { assets, store });
  const LTpl = layoutIsland(islTpl, { bp: bxTpl.bp, extraLots: bxTpl.extraLots });
  assert.equal(LTpl.templateMode, true);
  assert.equal(LTpl.houses[0].custom?.id, A1);
  assert.deepEqual(LTpl.houses[0].custom?.door, doorSpec1);
  assert.equal(LTpl.houses[1].custom?.id, A2);
  assert.deepEqual(LTpl.houses[1].custom?.door, doorSpec2);
});

test("16. blueprint.template.skeleton.surfaces emits layered rect/circle/poly surfacePatches", () => {
  const bp = {
    v: 2,
    template: {
      ground: "grass",
      skeleton: {
        plaza: { x: 0, z: 0, r: 0.14, surface: "flagstone" },
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.85, 0], [0.85, 0]] }],
        surfaces: [
          { kind: "rect", x: 0.3, z: -0.3, w: 0.45, d: 0.35, yaw: 0.2, surface: "cobble", layer: 1 },
          { kind: "circle", x: -0.32, z: -0.28, r: 0.2, surface: "brick", layer: 2 },
          { kind: "poly", pts: [[-0.4, 0.25], [0.4, 0.25], [0.35, 0.65], [-0.35, 0.65]], surface: "flagstone", layer: 3 },
        ],
        slots: [{ id: "s0", template: "homes", x: 0, z: 0.45, w: 0.4, d: 0.28 }],
      },
      blocks: {
        homes: {
          items: [{ kind: "home", x: -30, z: 0, yaw: 0 }, { kind: "home", x: 30, z: 0, yaw: 0 }],
        },
      },
    },
  };
  const isl = makeIsland({ id: "ws:tpl-surfaces", level: 4, size: 1.6, houses: 2, bp });
  const bx = islandBlueprint(isl, { assets: [] });
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });
  assert.equal(L.templateMode, true);
  assert.ok(L.surfacePatches.some((p) => p.kind === "rect" && p.surface === "cobble" && p.layer === 1 && p.w > 0 && p.d > 0));
  assert.ok(L.surfacePatches.some((p) => p.kind === "disc" && p.surface === "brick" && p.layer === 2 && p.r > 0));
  assert.ok(L.surfacePatches.some((p) => p.kind === "poly" && p.surface === "flagstone" && p.layer === 3 && p.pts.length === 4));
});

test("17. Raised 120k AI triangle budget + repeat-instance weighting (50% for 2nd+) + 180k raw ceiling", () => {
  assert.equal(MAX_AI_MODEL_TRIANGLES, 120_000);
  assert.equal(MAX_AI_RAW_TRIANGLES, 180_000);
  assert.equal(ISLAND_TRIANGLES, 240_000);

  // Repeat-instance weighting: 5 copies of the same 25k model => raw 125k (<= 180k), weighted 25k + 4*12.5k = 75k (<= 120k) -> ALL kept!
  const repeated = Array.from({ length: 5 }, (_, i) => ({
    id: `bp${i}:${A1}`, modelId: A1, x: 0.02 + i * 0.04, z: 0, triangles: 25_000, isAi: true,
  }));
  const resRep = pruneAiModelBudget(repeated);
  assert.equal(resRep.kept.length, 5);
  assert.equal(resRep.dropped.length, 0);
  assert.equal(resRep.totalTriangles, 75_000);
  assert.equal(resRep.rawTriangles, 125_000);
  assert.equal(resRep.originalTriangles, 125_000);
  assert.deepEqual(resRep.warnings, []);

  // Hard raw ceiling (180k): 5 copies of a 40k model => weighted = 40k + 4*20k = 120k (<= 120k), BUT raw = 200k (> 180k) -> drops farthest 1 copy!
  const heavyRep = Array.from({ length: 5 }, (_, i) => ({
    id: `inst:${i}`, modelId: A2, x: 0.02 + i * 0.05, z: 0, triangles: 40_000, isAi: true,
  }));
  const resRaw = pruneAiModelBudget(heavyRep);
  assert.equal(resRaw.kept.length, 4);
  assert.equal(resRaw.dropped.length, 1);
  assert.equal(resRaw.dropped[0].id, "inst:4");
  assert.equal(resRaw.rawTriangles, 160_000);
  assert.equal(resRaw.totalTriangles, 100_000);
  assert.equal(resRaw.warnings.length, 1);

  // Explicit { limit: 60_000 } with distinct IDs counts every distinct model at 100% (backward compatible)
  const distinct = [
    { id: "center", x: 0.01, z: 0.01, triangles: 25_000, isAi: true },
    { id: "mid", x: 0.08, z: 0.06, triangles: 25_000, isAi: true },
    { id: "far", x: 0.25, z: 0.0, triangles: 20_000, isAi: true },
    { id: "outer", x: 0.32, z: 0.1, triangles: 15_000, isAi: true },
  ];
  const resCustom = pruneAiModelBudget(distinct, { limit: 60_000 });
  assert.deepEqual(resCustom.kept.map((x) => x.id), ["center", "mid"]);
  assert.deepEqual(resCustom.dropped.map((x) => x.id), ["far", "outer"]);
  assert.equal(resCustom.totalTriangles, 50_000);
});

test("18. Numeric bridges [0.34, 0.68] produce 2 distinct bridges oriented perpendicular across canal/river", () => {
  // 18a. templatePlanner.js (blueprint.template.skeleton.canal.bridges = [0.34, 0.68])
  const bpTpl = {
    v: 2,
    template: {
      ground: "asphalt",
      skeleton: {
        canal: { pts: [[0, -0.85], [0, 0.85]], w: 0.14, bridges: [0.34, 0.68] },
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.85, 0], [0.85, 0]] }],
        slots: [{ id: "s0", template: "homes", x: -0.42, z: 0.3, w: 0.35, d: 0.25 }],
      },
      blocks: {
        homes: { items: [{ kind: "home", x: 0, z: 0, yaw: 0 }] },
      },
    },
  };
  const islTpl = makeIsland({ id: "ws:num-bridges-tpl", level: 4, size: 1.6, houses: 1, bp: bpTpl });
  const LTpl = layoutIsland(islTpl, { bp: islandBlueprint(islTpl, { assets: [] }).bp });
  assert.equal(LTpl.customWater.length, 1);
  const wTpl = LTpl.customWater[0];
  assert.equal(wTpl.bridges.length, 2, "2 numeric bridges created in templatePlanner");
  const distTpl = Math.hypot(wTpl.bridges[0].x - wTpl.bridges[1].x, wTpl.bridges[0].z - wTpl.bridges[1].z);
  assert.ok(distTpl > 0.08, `bridges must be distinct along canal, got dist=${distTpl}`);
  const [p0, p1] = wTpl.pts;
  const clen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const tx = (p1[0] - p0[0]) / clen, tz = (p1[1] - p0[1]) / clen;
  for (const br of wTpl.bridges) {
    // Local +X bridge span is (cos(yaw), -sin(yaw)) -> must be perpendicular to canal tangent (tx, tz)
    const dotSpan = Math.abs(Math.cos(br.yaw) * tx - Math.sin(br.yaw) * tz);
    assert.ok(dotSpan < 1e-5, `template bridge span must cross canal perpendicularly, dot=${dotSpan}`);
  }

  // 18b. islands.js (blueprint.terrain.water[0].bridges = [0.34, 0.68])
  const bpTer = {
    v: 2,
    terrain: {
      water: [{ kind: "river", pts: [[-0.85, 0.1], [0.85, 0.1]], w: 0.12, bridges: [0.34, 0.68] }],
    },
  };
  const islTer = makeIsland({ id: "ws:num-bridges-ter", houseStyle: "cottage", biome: "meadow", level: 4, size: 1.6, houses: 2, bp: bpTer });
  const LTer = layoutIsland(islTer, { bp: islandBlueprint(islTer, { assets: [] }).bp });
  assert.equal(LTer.customWater.length, 1);
  const wTer = LTer.customWater[0];
  assert.equal(wTer.bridges.length, 2, "2 numeric bridges created in islands.js terrain");
  const distTer = Math.hypot(wTer.bridges[0].x - wTer.bridges[1].x, wTer.bridges[0].z - wTer.bridges[1].z);
  assert.ok(distTer > 0.08, `terrain bridges must be distinct along river, got dist=${distTer}`);
  const [tp0, tp1] = wTer.pts;
  const tlen = Math.hypot(tp1[0] - tp0[0], tp1[1] - tp0[1]);
  const ttx = (tp1[0] - tp0[0]) / tlen, ttz = (tp1[1] - tp0[1]) / tlen;
  for (const br of wTer.bridges) {
    const dotSpan = Math.abs(Math.cos(br.yaw) * ttx - Math.sin(br.yaw) * ttz);
    assert.ok(dotSpan < 1e-5, `terrain bridge span must cross river perpendicularly, dot=${dotSpan}`);
  }
});

test("19. Bug #1: template.blocks.*.items accepts dx/dz (mm) AND x/z (mm) identically", async () => {
  const store = createAssetStore({
    fetchImpl: fakeFetch({
      [A1]: boxModel(32, 60, 32, "#d97b66"),
      [A2]: boxModel(32, 60, 32, "#66a3d9"),
    }),
  });
  const assets = [
    { id: A1, name: "东楼", type: "blocks", size: [32, 60, 32], triangles: 12, at: 1, url: `/assets/${A1}.json` },
    { id: A2, name: "西楼", type: "blocks", size: [32, 60, 32], triangles: 12, at: 1, url: `/assets/${A2}.json` },
  ];
  const makeTplBp = (useDx) => ({
    v: 2,
    template: {
      ground: "concrete",
      skeleton: {
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.85, 0], [0.85, 0]] }],
        slots: [{ id: "duo", template: "pairBlock", x: 0, z: -0.45, w: 0.65, d: 0.35 }],
      },
      blocks: {
        pairBlock: {
          items: useDx
            ? [
                { kind: "model", model: A1, dx: -35, dz: 10, yaw: 0 },
                { kind: "model", model: A2, dx: 35, dz: -10, yaw: 0 },
              ]
            : [
                { kind: "model", model: A1, x: -35, z: 10, yaw: 0 },
                { kind: "model", model: A2, x: 35, z: -10, yaw: 0 },
              ],
        },
      },
    },
  });
  const islDx = makeIsland({ id: "ws:tpl-dx", level: 4, size: 1.8, houses: 2, bp: makeTplBp(true) });
  islandBlueprint(islDx, { assets, store });
  await settle();
  const bxDx = islandBlueprint(islDx, { assets, store });
  const LDx = layoutIsland(islDx, { bp: bxDx.bp, extraLots: bxDx.extraLots });
  const f1 = LDx.fillers.find((f) => f.id === A1);
  const f2 = LDx.fillers.find((f) => f.id === A2);
  assert.ok(f1 && f2, "both dx/dz models placed");
  const sep = Math.hypot(f1.x - f2.x, f1.z - f2.z) * 1000;
  // (-35, 10) vs (+35, -10) -> hypot(70, 20) ≈ 72.8mm
  assert.ok(Math.abs(sep - Math.hypot(70, 20)) < 1.5, `expected ~72.8mm separation for dx/dz, got ${sep.toFixed(1)}mm`);

  // x/z produces identical coordinates
  const islXz = makeIsland({ id: "ws:tpl-dx", level: 4, size: 1.8, houses: 2, bp: makeTplBp(false) });
  const bxXz = islandBlueprint(islXz, { assets, store });
  const LXz = layoutIsland(islXz, { bp: bxXz.bp, extraLots: bxXz.extraLots });
  const g1 = LXz.fillers.find((f) => f.id === A1);
  const g2 = LXz.fillers.find((f) => f.id === A2);
  assert.ok(Math.hypot(f1.x - g1.x, f1.z - g1.z) < 1e-6, "dx/dz matches x/z for A1");
  assert.ok(Math.hypot(f2.x - g2.x, f2.z - g2.z) < 1e-6, "dx/dz matches x/z for A2");
});

test("20. Bug #2: overflow homes never steal or shrink explicit custom template landmarks", async () => {
  const store = createAssetStore({
    fetchImpl: fakeFetch({
      [A1]: boxModel(64, 150, 48, "#d4a373"),
      [A2]: boxModel(60, 170, 52, "#4a6fa5"),
    }),
  });
  const assets = [
    { id: A1, name: "外滩海关大楼", type: "blocks", size: [64, 150, 48], triangles: 12, at: 1, url: `/assets/${A1}.json` },
    { id: A2, name: "陆家嘴金融塔", type: "blocks", size: [60, 170, 52], triangles: 12, at: 1, url: `/assets/${A2}.json` },
  ];
  // 2 explicit landmark slots + only 2 explicit home items on a 6-house island (4 overflow homes needed!)
  const bp = {
    v: 2,
    template: {
      ground: "concrete",
      skeleton: {
        plaza: { x: 0, z: 0, r: 0.14, surface: "flagstone" },
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.88, 0], [0.88, 0]] }],
        slots: [
          { id: "bund_south", template: "bundLandmark", x: -0.35, z: -0.42, w: 0.36, d: 0.30 },
          { id: "ljz_north", template: "ljzLandmark", x: 0.35, z: -0.42, w: 0.36, d: 0.30 },
          { id: "res_block", template: "homesBlock", x: 0, z: 0.44, w: 0.50, d: 0.28 },
        ],
      },
      blocks: {
        bundLandmark: { items: [{ kind: "model", model: A1, dx: 0, dz: 0, scale: 1 }] },
        ljzLandmark: { items: [{ kind: "model", model: A2, dx: 0, dz: 0, scale: 1 }] },
        homesBlock: {
          items: [
            { kind: "home", dx: -38, dz: 0 },
            { kind: "home", dx: 38, dz: 0 },
          ],
        },
      },
    },
  };
  const isl = makeIsland({ id: "ws:tpl-hero-guard", level: 6, size: 1.8, houses: 6, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const bx = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });

  assert.equal(L.houses.length, 6, "all 6 homes placed (2 explicit + 4 overflow)");
  const lm1 = L.fillers.find((f) => f.id === A1);
  const lm2 = L.fillers.find((f) => f.id === A2);
  assert.ok(lm1 && lm2, "both custom landmarks placed");
  assert.equal(lm1.k, 1, `bund landmark must stay full scale k=1, got ${lm1.k}`);
  assert.equal(lm2.k, 1, `ljz landmark must stay full scale k=1, got ${lm2.k}`);

  // Verify exact coordinates match their template slots (not nudged away by overflow homes)
  const sp1 = L.plan.lots.find((s) => s.id === "bund_south");
  const sp2 = L.plan.lots.find((s) => s.id === "ljz_north");
  assert.ok(Math.hypot(lm1.x - sp1.x, lm1.z - sp1.z) < 1e-6, "bund landmark stayed at exact slot center");
  assert.ok(Math.hypot(lm2.x - sp2.x, lm2.z - sp2.z) < 1e-6, "ljz landmark stayed at exact slot center");

  // No overflow home overlaps either landmark slot box
  for (const h of L.houses) {
    assert.ok(Math.hypot(h.x - lm1.x, h.z - lm1.z) > 0.045, "no house invades bund landmark");
    assert.ok(Math.hypot(h.x - lm2.x, h.z - lm2.z) > 0.045, "no house invades ljz landmark");
  }
});

test("21. Bug #3: walkability diagnostics name the specific blocking building, key, and mm coordinates", () => {
  const entry = {
    key: "ws:dock-block", title: "码头阻挡测试岛", kind: "workspace", level: 4, size: 1.6,
    style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 0, extras: [] },
    layout: { seed: 77, floors: [1, 2], specialty: [], lively: true },
  };
  const catalog = {
    styles: ["cottage"], biomes: ["meadow"], terrains: ["plain"], extras: [], coasts: [], plans: ["square"],
    fillers: {}, leisure: {}, islands: [entry], radius: 1.3,
  };
  const baseSnap = islandSnapshot(entry, null, 0, catalog);
  const baseL = layoutIsland(baseSnap.island, layoutInputs(baseSnap));
  const dockPt = baseL.spots.dock[baseL.spots.dock.length - 1];
  const rDock = Math.hypot(dockPt[0], dockPt[1]) || 1;
  // Drop a large named waterfront building right across the dock approach (inward ~25mm from dock spot)
  const bx = dockPt[0] * ((rDock - 0.025) / rDock);
  const bz = dockPt[1] * ((rDock - 0.025) / rDock);
  const blocker = {
    id: A1, name: "外滩海关大楼", lotKey: "bund_south", isAi: true,
    x: bx, z: bz, yaw: baseL.dockA, w: 0.14, d: 0.08, h: 0.12, k: 1, build: () => {},
  };
  const blockedL = {
    ...baseL,
    fillers: [...baseL.fillers, blocker],
    obstacles: [
      ...baseL.obstacles,
      { kind: "filler", filler: blocker, x: bx, z: bz, rad: 0.075 },
    ],
  };
  const q = evaluateIslandQuality(baseSnap.island, blockedL, null, {
    checkWalk: true,
    assets: [{ id: A1, name: "外滩海关大楼" }],
  });
  assert.ok(q.walkIssues >= 1, "dock walkability failure detected");
  const dockMsg = q.walkDetails.find((d) => d.includes("码头"));
  assert.ok(dockMsg, `expected dock walk diagnostic, got: ${q.walkDetails.join(" | ")}`);
  assert.ok(dockMsg.includes("外滩海关大楼"), `diagnostic must name blocking building: ${dockMsg}`);
  assert.ok(dockMsg.includes("bund_south"), `diagnostic must include lotKey: ${dockMsg}`);
  assert.match(dockMsg, /\(-?\d+,\s*-?\d+\)/, `diagnostic must include mm coordinates: ${dockMsg}`);
  assert.match(dockMsg, /净距\s*\d+mm/, `diagnostic must include edge clearance mm: ${dockMsg}`);
});

test("22. v0.2.2 Bug #1: small prop model (18×18×33mm) in custom template without w/d keeps scale ≈ 1.0 (not 0.46×)", async () => {
  const store = createAssetStore({
    fetchImpl: fakeFetch({
      [A1]: boxModel(18, 33, 18, "#4c956c"), // sycamore tree prop
      [A2]: boxModel(20, 14, 10, "#bc6c25"), // bench prop
    }),
  });
  const assets = [
    { id: A1, name: "法国梧桐", type: "blocks", size: [18, 33, 18], triangles: 12, at: 1, url: `/assets/${A1}.json` },
    { id: A2, name: "滨江长椅", type: "blocks", size: [20, 14, 10], triangles: 12, at: 1, url: `/assets/${A2}.json` },
  ];
  const bp = {
    v: 2,
    template: {
      ground: "concrete",
      skeleton: {
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.85, 0], [0.85, 0]] }],
        slots: [{ id: "puxi_lane", template: "lane", x: 0, z: -0.45, w: 0.65, d: 0.36 }],
      },
      blocks: {
        lane: {
          items: [
            // Omitting w and d completely -> must use intrinsic 18×18×33mm and 20×10×14mm at scale 1.0!
            { kind: "model", model: A1, dx: -30, dz: 0 },
            { kind: "model", model: A2, dx: 30, dz: 0 },
          ],
        },
      },
    },
  };
  const isl = makeIsland({ id: "ws:prop-scale", level: 4, size: 1.8, houses: 2, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const bx = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });
  const tree = L.fillers.find((f) => f.id === A1);
  const bench = L.fillers.find((f) => f.id === A2);
  assert.ok(tree && bench, "both small props placed");
  assert.equal(tree.k, 1, `sycamore tree without w/d must keep scale 1.0 (not 0.46), got ${tree.k}`);
  assert.equal(bench.k, 1, `bench without w/d must keep scale 1.0, got ${bench.k}`);
  assert.ok(Math.abs(tree.w * 1000 - 18) < 0.2 && Math.abs(tree.h * 1000 - 33) < 0.2, `expected 18×33mm, got ${tree.w * 1000}×${tree.h * 1000}mm`);
});

test("23. v0.2.2 Bug #2: small props (<120mm) next to 280mm tower trigger ZERO crowding warnings, while >=120mm pair still warns", () => {
  const entry = {
    key: "ws:crowd-props", title: "高楼小物件测试岛", kind: "workspace", level: 6, size: 1.6,
    style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 0, extras: [] },
    layout: { seed: 309, floors: [1, 2], specialty: [], lively: true },
  };
  const catalog = {
    styles: ["cottage"], biomes: ["meadow"], terrains: ["plain"], extras: [], coasts: [], plans: ["square"],
    fillers: {}, leisure: {}, islands: [entry], radius: 1.3,
  };
  const baseSnap = islandSnapshot(entry, null, 0, catalog);
  const baseL = layoutIsland(baseSnap.island, layoutInputs(baseSnap));
  const noopBuild = () => {};

  // 280mm landmark tower placed 6mm away from 33mm tree & 20mm bench -> ZERO crowding warnings!
  const withSmallPropsL = {
    ...baseL,
    streets: [],
    houses: baseL.houses.map((h, i) => ({ ...h, x: -0.15 + i * 0.07, z: -0.15 })),
    fillers: [
      { id: A1, name: "东方明珠", isAi: true, anchor: true, anchorAt: "plaza.center", landmark: true, zone: "core", x: 0, z: 0, yaw: 0, w: 0.04, d: 0.04, h: 0.28, k: 1, build: noopBuild },
      { id: A2, name: "梧桐树", isAi: true, zone: "core", x: 0.035, z: 0, yaw: 0, w: 0.018, d: 0.018, h: 0.033, k: 1, build: noopBuild },
      { id: A3, name: "江边长椅", isAi: true, zone: "core", x: -0.034, z: 0, yaw: 0, w: 0.016, d: 0.010, h: 0.020, k: 1, build: noopBuild },
    ],
  };
  const qProps = evaluateIslandQuality(baseSnap.island, withSmallPropsL, null, { checkWalk: false, qualityProfile: "default" });
  assert.deepEqual(qProps.crowdingWarnings, [], `small props (<120mm) must never trigger crowding: ${qProps.crowdingWarnings.join("; ")}`);

  // Two >=120mm tall buildings only 8mm apart STILL trigger the tall-building crowding warning!
  const withTwoTallL = {
    ...withSmallPropsL,
    fillers: [
      { id: A1, name: "东方明珠", isAi: true, zone: "core", x: 0.04, z: 0.04, yaw: 0, w: 0.04, d: 0.04, h: 0.28, k: 1, build: noopBuild },
      { id: A4, name: "金茂大厦", isAi: true, zone: "core", x: 0.088, z: 0.04, yaw: 0, w: 0.04, d: 0.04, h: 0.16, k: 1, build: noopBuild },
    ],
  };
  const qTall = evaluateIslandQuality(baseSnap.island, withTwoTallL, null, { checkWalk: false, qualityProfile: "default" });
  assert.ok(qTall.crowdingWarnings.length > 0, "two >=120mm tall buildings 8mm apart must still emit crowding warning");
});

test("24. v0.2.2 Bug #3: unplaceable custom template item is dropped locally with warning, NEVER teleported across river", async () => {
  const store = createAssetStore({
    fetchImpl: fakeFetch({
      [A1]: boxModel(80, 120, 80, "#8d99ae"), // big building filling the slot
      [A2]: boxModel(18, 33, 18, "#4c956c"),  // sycamore tree requested right inside the big building (no local room)
    }),
  });
  const assets = [
    { id: A1, name: "里弄大宅", type: "blocks", size: [80, 120, 80], triangles: 12, at: 1, url: `/assets/${A1}.json` },
    { id: A2, name: "门前梧桐", type: "blocks", size: [18, 33, 18], triangles: 12, at: 1, url: `/assets/${A2}.json` },
  ];
  const bp = {
    v: 2,
    template: {
      ground: "concrete",
      skeleton: {
        canal: { pts: [[0, -0.88], [0, 0.88]], w: 0.14, bridges: [0.5] },
        roads: [{ tier: "arterial", surface: "asphalt", pts: [[-0.85, 0], [0.85, 0]] }],
        slots: [
          { id: "puxi_lilong", template: "crowdedLane", x: -0.42, z: -0.42, w: 0.30, d: 0.30 },
          { id: "ljz_empty", template: "homesOnly", x: 0.45, z: 0.42, w: 0.35, d: 0.30 },
        ],
      },
      blocks: {
        crowdedLane: {
          items: [
            { kind: "model", model: A1, dx: 0, dz: 0 },
            // Requested dead-center inside the 80×80mm building — cannot fit even with <=26mm local nudge!
            { kind: "model", model: A2, dx: 0, dz: 0 },
          ],
        },
        homesOnly: {
          items: [{ kind: "home", dx: 0, dz: 0 }],
        },
      },
    },
  };
  const isl = makeIsland({ id: "ws:no-teleport", level: 4, size: 1.8, houses: 2, bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  const bx = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });

  assert.ok(L.fillers.some((f) => f.id === A1), "primary building placed in puxi_lilong");
  assert.ok(!L.fillers.some((f) => f.id === A2), "unplaceable sycamore tree must be dropped, NOT teleported across the river");
  assert.equal(L.droppedTemplateItems.length, 1);
  assert.equal(L.droppedTemplateItems[0].slotId, "puxi_lilong");
  assert.equal(L.droppedTemplateItems[0].modelId, A2);
  assert.ok(L.warnings.some((w) => w.includes("puxi_lilong") && w.includes("门前梧桐") && w.includes("未跨区挪动")), `expected dropped warning: ${L.warnings.join("; ")}`);

  // Quality evaluator & draftQuality surface the dropped-item warning as a soft warning (NOT a hard templateRatio error)
  const q = evaluateIslandQuality(isl, L, null, { checkWalk: false, assets });
  assert.ok(q.warnings.some((w) => w.includes("puxi_lilong") && w.includes("门前梧桐")), `evaluateIslandQuality must surface dropped warning: ${q.warnings.join("; ")}`);
  assert.ok(!q.errors.some((e) => e.includes("模板里的楼只放下了")), `custom template local drop must be soft warning, not hard error: ${q.errors.join("; ")}`);
});



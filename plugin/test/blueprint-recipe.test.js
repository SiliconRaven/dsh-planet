import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { createAssetHost } from "../lib/host-assets.js";
import { createAssetUsageLookup } from "../lib/host-asset-usage.js";
import {
  BP_ANCHOR_ATS, BP_BUILTIN_VIGNETTES, BP_FACES, BP_INFRA, BP_PLAN_KINDS,
  BP_SKYLINE_CURVES, BP_WORKS, BP_ZONES, MAX_AI_MODEL_TRIANGLES,
  createBlueprintHost, normalizeCatalog, pruneAiModelBudget, registerBlueprintTools,
  validateBlueprint, validatePresetBlueprint,
} from "../lib/host-blueprints.js";
import { createPresetHost } from "../lib/host-presets.js";
import { createDraftHost } from "../lib/host-drafts.js";
import { createBundleHost } from "../lib/host-bundles.js";
import { HOST_FEATURES } from "../lib/index.js";
import { HOST_FEATURES_NEEDED, HOST_FEATURE_NAMES } from "../src/shared/hostFeatures.js";
import {
  MAX_AI_MODEL_TRIANGLES as SHARED_MAX_TRIS,
  RECIPE_ANCHOR_ATS, RECIPE_BUILTIN_VIGNETTES, RECIPE_FACES, RECIPE_INFRA_KINDS,
  RECIPE_PLAN_KINDS, RECIPE_SKYLINE_CURVES, RECIPE_WORK_KINDS, RECIPE_ZONES,
  effectiveAnchors, pruneAiModelBudget as sharedPruneAiModelBudget,
} from "../src/shared/recipe.js";
import { createFakeHost } from "../dev/fake-host.js";
import { formatIslandMap } from "../src/scene/islandMap.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { createAssetStore, islandBlueprint } from "../src/scene/blueprint.js";
import { VIGNETTE_IDS } from "../src/scene/vignettes.js";
import { withGrowthPreview } from "../src/client/blueprintWorld.js";
import { levelUps } from "../src/client/islandUi.js";
import { catalogIslands } from "../src/client/blueprintSync.js";
import { savePreset as clientSavePreset } from "../src/client/bpEdit.js";

const A1 = "asset-11111111-1111-4111-8111-111111111111";
const A2 = "asset-22222222-2222-4222-8222-222222222222";
const A3 = "asset-33333333-3333-4333-8333-333333333333";
const A4 = "asset-44444444-4444-4444-8444-444444444444";
const A5 = "asset-55555555-5555-4555-8555-555555555555";
const BLOCKS = (color = "#45e0ff") => ({
  parts: [{ shape: "box", size: [20, 40, 20], pos: [0, 20, 0], color, mat: "glow" }],
});

const catalog = normalizeCatalog({
  styles: ["cyberpunk", "chinese", "medieval"],
  biomes: ["city", "meadow", "jiangnan"],
  terrains: ["plain", "lake"],
  extras: ["lighthouse", "torii", "neonSigns"],
  fillers: {
    cyberpunk: ["haloSpire", "neonStorefront", "arcadeHall", "lanternNightMarket"],
    chinese: ["paifang", "bell-tower"],
    medieval: ["tavern", "smithy"],
  },
  leisure: {
    cyberpunk: ["arcade-cabinet", "vr-station"],
    chinese: ["go-table"],
    medieval: ["tavern-toast-table"],
  },
  coasts: ["seawall", "beach", "embankment"],
  plans: ["grid", "ringGrid", "axis", "square", "harbor", "organic"],
  islands: [
    {
      key: "ws:cyber", title: "赛博城", kind: "workspace", level: 2, size: 1.8,
      style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
    },
    {
      key: "ws:target", title: "目标岛", kind: "workspace", level: 5, size: 2.2,
      style: { houseStyle: "chinese", biome: "jiangnan", terrain: "lake", palette: 0, extras: [], preset: null, custom: false },
    },
  ],
}).normalized;

test("host and shared recipe constants match exactly and stay aligned with planner 2.0", () => {
  assert.deepEqual([...BP_PLAN_KINDS], [...RECIPE_PLAN_KINDS]);
  assert.ok(BP_PLAN_KINDS.includes("ringGrid"));
  assert.deepEqual([...BP_ZONES], [...RECIPE_ZONES]);
  assert.deepEqual([...BP_ZONES], ["core", "commercial", "residential", "waterfront", "green"]);
  assert.deepEqual([...BP_ANCHOR_ATS], [...RECIPE_ANCHOR_ATS]);
  assert.deepEqual([...BP_ANCHOR_ATS], [
    "plaza.center", "plaza.ring", "core", "commercial", "residential",
    "waterfront", "coast.tip", "dock.side", "road.main",
  ]);
  assert.deepEqual([...BP_FACES], [...RECIPE_FACES]);
  assert.deepEqual([...BP_FACES], ["plaza", "sea", "road"]);
  assert.deepEqual([...BP_SKYLINE_CURVES], [...RECIPE_SKYLINE_CURVES]);
  assert.deepEqual([...BP_SKYLINE_CURVES], ["center", "flat", "edge", "wave"]);
  assert.deepEqual([...BP_BUILTIN_VIGNETTES], [...RECIPE_BUILTIN_VIGNETTES]);
  assert.deepEqual([...BP_BUILTIN_VIGNETTES], [...VIGNETTE_IDS]);
  assert.equal(BP_BUILTIN_VIGNETTES.length, 12);
  assert.deepEqual([...BP_INFRA], [...RECIPE_INFRA_KINDS]);
  assert.deepEqual([...BP_WORKS], [...RECIPE_WORK_KINDS]);
  assert.equal(MAX_AI_MODEL_TRIANGLES, 120_000);
  assert.equal(SHARED_MAX_TRIS, 120_000);
});

test("host validation accepts full v2 recipe blueprints and rejects invalid recipe inputs with clear Chinese errors", () => {
  const assets = new Set([A1, A2, A3, A4, A5]);
  const fullRecipe = {
    v: 2,
    style: { houseStyle: "cyberpunk", biome: "city" },
    plan: {
      kind: "ringGrid",
      plaza: "big",
      green: 0.15,
      skyline: { curve: "center", max: 14 },
      zones: {
        core: { share: 0.25, pool: ["haloSpire", A1], floors: [6, 12] },
        commercial: { share: 0.3, pool: ["neonStorefront", "arcadeHall"], floors: [2, 6] },
        residential: { share: 0.25, floors: [1, 4] },
        waterfront: { share: 0.1, pool: ["lighthouse"] },
        green: { share: 0.1 },
      },
    },
    anchors: [
      { model: A2, at: "plaza.center", face: "plaza" },
      { model: "haloSpire", at: "plaza.ring", minLevel: 4, face: "plaza", count: 3 },
      { model: "lighthouse", at: "coast.tip", minLevel: 5, face: "sea", count: 1 },
    ],
    // Place stages BEFORE vignettes in object keys to prove validation handles key order
    stages: {
      "1": { unlock: ["residential", "campfire"], density: 0.35, floors: 2 },
      "3": { unlock: ["commercial", "night_market", "cyber_noodle_alley"], density: 0.6, floors: 6 },
      "6": { unlock: ["core", "tallTower"], density: 0.9, floors: 16 },
    },
    vignettes: [
      {
        id: "cyber_noodle_alley",
        zone: "commercial",
        minLevel: 3,
        parts: [
          { model: "lanternNightMarket", dx: -15, dz: 10, yaw: 0 },
          { model: A3, dx: 25, dz: -30, yaw: 1.57 },
        ],
      },
    ],
    replace: {
      houses: A1,
      fillers: { neonStorefront: A2 },
      infra: { tallTower: A4, lamp: "neonSigns" },
      works: { library: A5, yard: "arcadeHall" },
    },
    landmark: "haloSpire",
  };

  const ok = validateBlueprint("ws:cyber", fullRecipe, catalog, assets);
  assert.equal(ok.ok, true, ok.errors.join("\n"));
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.normalized, fullRecipe);

  // Preset validation accepts the same recipe
  const presetOk = validatePresetBlueprint(fullRecipe, catalog, assets);
  assert.equal(presetOk.ok, true, presetOk.errors.join("\n"));
  assert.deepEqual(presetOk.normalized, fullRecipe);

  // Stored reload (no catalog/assets) round-trips identically
  const storedOk = validateBlueprint("ws:cyber", ok.normalized, null, null, { stored: true });
  assert.equal(storedOk.ok, true, storedOk.errors.join("\n"));
  assert.deepEqual(storedOk.normalized, ok.normalized);

  // landmark acts as { model, at: "plaza.center" } shorthand when no plaza.center anchor exists
  assert.deepEqual(effectiveAnchors({ landmark: "haloSpire" }), [
    { model: "haloSpire", at: "plaza.center", fromLandmark: true },
  ]);
  assert.equal(effectiveAnchors(fullRecipe)[0].model, A2, "explicit plaza.center anchor takes precedence over landmark");

  // Backward compatibility: legacy v1 and v2 blueprints with placements/remove still validate
  assert.equal(validateBlueprint("ws:cyber", { v: 1, plan: { kind: "grid" }, coast: "seawall" }, catalog).ok, true);
  assert.equal(validateBlueprint("ws:cyber", {
    v: 2, placements: [{ asset: A1, x: 0.05, z: -0.05, yaw: 0, scale: 1 }], remove: ["house:0"],
  }, catalog, assets).ok, true);

  // Invalid cases must fail with clear Chinese errors
  const badCases = [
    // v1 rejects v2 recipe fields
    [{ v: 1, plan: { green: 0.1 } }, /unknown field/],
    [{ v: 1, anchors: [{ model: "haloSpire", at: "plaza.center" }] }, /unknown field/],
    // plan.zones
    [{ v: 2, plan: { zones: { industrial: { share: 0.2 } } } }, /合法分区/],
    [{ v: 2, plan: { zones: { core: { share: 1.5 } } } }, /超出范围/],
    [{ v: 2, plan: { zones: { core: { share: -0.1 } } } }, /超出范围/],
    [{ v: 2, plan: { zones: { core: { pool: ["unknown_building"] } } } }, /未知的模型或资产/],
    [{ v: 2, plan: { zones: { core: { pool: ["asset-99999999-9999-4999-8999-999999999999"] } } } }, /未知的模型或资产/],
    [{ v: 2, plan: { zones: { core: { floors: [6, 3] } } } }, /不能大于上限/],
    [{ v: 2, plan: { zones: { core: { floors: [0, 5] } } } }, /超出范围/],
    [{ v: 2, plan: { zones: { core: { floors: [2, 13] } } } }, /超出范围/],
    [{ v: 2, plan: { zones: { core: { floors: [1.5, 4] } } } }, /整数/],
    // plan.skyline & plan.green
    [{ v: 2, plan: { skyline: { curve: "spiral", max: 10 } } }, /天际线曲线/],
    [{ v: 2, plan: { skyline: { curve: "center", max: 17 } } }, /超出范围/],
    [{ v: 2, plan: { skyline: { curve: "center", max: 0 } } }, /超出范围/],
    [{ v: 2, plan: { green: 0.35 } }, /超出范围/],
    [{ v: 2, plan: { green: -0.01 } }, /超出范围/],
    // anchors
    [{ v: 2, anchors: [{ model: "no_such_model", at: "plaza.center" }] }, /未知的模型或资产/],
    [{ v: 2, anchors: [{ model: "haloSpire", at: "moon.crater" }] }, /语义锚点位置/],
    [{ v: 2, anchors: [{ model: "haloSpire", at: "core", face: "north" }] }, /朝向/],
    [{ v: 2, anchors: [{ model: "haloSpire", at: "core", minLevel: 7 }] }, /超出范围/],
    [{ v: 2, anchors: [{ model: "haloSpire", at: "core", count: 13 }] }, /超出范围/],
    [{ v: 2, anchors: [{ model: "haloSpire", at: "core", count: 0 }] }, /超出范围/],
    // stages
    [{ v: 2, stages: { "7": { density: 0.5 } } }, /合法等级/],
    [{ v: 2, stages: { "2": { unlock: [""] } } }, /解锁项/],
    [{ v: 2, stages: { "2": { unlock: ["bad\nunlock"] } } }, /解锁项/],
    [{ v: 2, stages: { "2": { unlock: ["__proto__"] } } }, /解锁项/],
    [{ v: 2, stages: { "2": { density: 1.2 } } }, /超出范围/],
    [{ v: 2, stages: { "2": { floors: 17 } } }, /超出范围/],
    // vignettes
    [{ v: 2, vignettes: [{ id: "v1", zone: "mars", parts: [{ model: "haloSpire", dx: 0, dz: 0 }] }] }, /分区/],
    [{ v: 2, vignettes: [{ id: "v1", zone: "core", parts: [] }] }, /至少需要包含 1 个部件/],
    [{ v: 2, vignettes: [{ id: "v1", zone: "core", parts: [{ model: "haloSpire", dx: 31, dz: 0 }] }] }, /超出范围/],
    [{ v: 2, vignettes: [{ id: "v1", zone: "core", parts: [{ model: "haloSpire", dx: 0, dz: -35 }] }] }, /超出范围/],
    [{ v: 2, vignettes: [{ id: "v1", zone: "core", parts: [{ model: "missing_model", dx: 0, dz: 0 }] }] }, /未知的模型或资产/],
    [{
      v: 2,
      vignettes: [
        { id: "dup", zone: "core", parts: [{ model: "haloSpire", dx: 0, dz: 0 }] },
        { id: "dup", zone: "green", parts: [{ model: "haloSpire", dx: 0, dz: 0 }] },
      ],
    }, /重复/],
    // replace.infra / replace.works
    [{ v: 2, replace: { infra: { spaceship: A1 } } }, /升级设施种类/],
    [{ v: 2, replace: { infra: { windmill: "nonexistent" } } }, /未知的模型或资产/],
    [{ v: 2, replace: { works: { casino: A1 } } }, /专长建筑种类/],
    [{ v: 2, replace: { works: { library: "nonexistent" } } }, /未知的模型或资产/],
  ];

  for (const [bp, pattern] of badCases) {
    const res = validateBlueprint("ws:cyber", bp, catalog, assets);
    assert.equal(res.ok, false, `expected invalid: ${JSON.stringify(bp)}`);
    assert.equal(res.normalized, null);
    assert.match(res.errors.join("\n"), pattern, `expected ${pattern} for ${JSON.stringify(bp)}, got: ${res.errors.join("; ")}`);
  }

  // Undeclared safe legacy custom vignette ID in stages.unlock passes with a soft warning (Bug #4)
  const legacyUnlock = validateBlueprint("ws:cyber", { v: 2, stages: { "2": { unlock: ["not_a_real_unlock"] } } }, catalog, assets);
  assert.equal(legacyUnlock.ok, true, legacyUnlock.errors.join("\n"));
  assert.deepEqual(legacyUnlock.normalized.stages["2"].unlock, ["not_a_real_unlock"]);
  assert.match(legacyUnlock.warnings.join("\n"), /not_a_real_unlock/);
});

test("drafts warn to prefer anchors when placements are written, and drafts/presets/bundles round-trip recipe assets cleanly", async (t) => {
  const dir1 = await mkdtemp(join(tmpdir(), "planet-recipe-origin-"));
  const dir2 = await mkdtemp(join(tmpdir(), "planet-recipe-target-"));
  t.after(() => Promise.all([rm(dir1, { recursive: true, force: true }), rm(dir2, { recursive: true, force: true })]));

  const boot = (dir) => {
    let usage = () => [];
    const assets = createAssetHost(dir, { usedBy: (id) => usage(id) });
    const blueprints = createBlueprintHost(dir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
    const drafts = createDraftHost(dir, blueprints);
    const presets = createPresetHost(dir, blueprints, { applyAgentPreset: drafts.applyPreset });
    usage = createAssetUsageLookup(blueprints, drafts, presets);
    const bundles = createBundleHost({ assets, presets });
    return { assets, blueprints, drafts, presets, bundles };
  };

  const origin = boot(dir1);
  const catRoute = origin.blueprints.routes.find((r) => r.path === "/api/dsh-planet/catalog");
  await catRoute.fetch(new Request("http://localhost/api/dsh-planet/catalog", { method: "PUT", body: JSON.stringify(catalog) }));

  const importBlock = async (name, color) => {
    const p = join(dir1, `${name}.json`);
    await writeFile(p, JSON.stringify(BLOCKS(color)));
    const r = await origin.assets.import(p, name);
    assert.ok(r.ok, JSON.stringify(r));
    return r.asset;
  };
  const zoneAsset = await importBlock("zone-tower", "#45e0ff");
  const anchorAsset = await importBlock("anchor-spire", "#ff4fd8");
  const vigAsset = await importBlock("vig-stall", "#ffd166");
  const infraAsset = await importBlock("infra-tower", "#64dfdf");
  const workAsset = await importBlock("work-lib", "#b388ff");
  const blockedAsset = await importBlock("private-model", "#ff595e");
  assert.ok((await origin.assets.setAi(blockedAsset.id, false)).ok);

  // 1. Draft with placements emits Chinese warning: 建议改用 anchors
  const legacyDraft = await origin.drafts.put("ws:cyber", {
    v: 2,
    placements: [{ asset: zoneAsset.id, x: 0.04, z: 0.04, yaw: 0, scale: 1 }],
  }, { by: "agent:planner", note: "旧版坐标" });
  assert.ok(legacyDraft.ok, JSON.stringify(legacyDraft));
  assert.match(legacyDraft.warnings.join("\n"), /建议改用 anchors/);

  // 2. Draft with full recipe succeeds without placements warning, and survives restart
  const recipeBp = {
    v: 2,
    style: { houseStyle: "cyberpunk", biome: "city" },
    plan: {
      kind: "ringGrid",
      green: 0.12,
      skyline: { curve: "wave", max: 12 },
      zones: {
        core: { share: 0.3, pool: [zoneAsset.id, "haloSpire"], floors: [4, 12] },
        commercial: { share: 0.3, pool: ["neonStorefront"] },
      },
    },
    anchors: [
      { model: anchorAsset.id, at: "plaza.center", face: "plaza" },
      { model: "haloSpire", at: "road.main", minLevel: 3, count: 2 },
    ],
    vignettes: [
      { id: "neon_corner", zone: "commercial", minLevel: 2, parts: [{ model: vigAsset.id, dx: 10, dz: -10, yaw: 0.5 }] },
    ],
    stages: {
      "2": { unlock: ["commercial", "neon_corner"], density: 0.5, floors: 4 },
      "6": { unlock: ["core", "tallTower"], density: 0.9, floors: 12 },
    },
    replace: {
      infra: { tallTower: infraAsset.id },
      works: { library: workAsset.id },
    },
  };
  const recipeDraft = await origin.drafts.put("ws:cyber", recipeBp, { by: "agent:planner", note: "赛博配方" });
  assert.ok(recipeDraft.ok, JSON.stringify(recipeDraft));
  assert.doesNotMatch(recipeDraft.warnings.join("\n"), /建议改用 anchors/);
  assert.ok(recipeDraft.changed.includes("anchors"));
  assert.ok(recipeDraft.changed.includes("stages"));
  assert.ok(recipeDraft.changed.includes("vignettes"));
  assert.deepEqual(boot(dir1).drafts.status("ws:cyber").draft.blueprint, recipeBp);

  // 3. AI blocked asset in recipe fields is rejected
  const denied = await origin.drafts.put("ws:cyber", {
    v: 2,
    anchors: [{ model: blockedAsset.id, at: "core" }],
  }, { by: "agent:planner" });
  assert.equal(denied.ok, false);
  assert.match(denied.errors[0], /没允许 AI 用/);

  // 4. Asset referenced only in recipe fields cannot be deleted without force (in-use protection)
  const delInUse = await origin.assets.remove(vigAsset.id);
  assert.equal(delInUse.ok, false);
  assert.ok(delInUse.usedBy.some((u) => u.kind === "draft" && u.key === "ws:cyber"));

  // 5. Commit draft, save preset, apply to another island, and verify plain preset clears recipe fields
  assert.ok((await origin.drafts.commit("ws:cyber")).ok);
  assert.deepEqual(origin.blueprints.get("ws:cyber").current, recipeBp);
  const savedPreset = await origin.presets.save("赛博配方预设", recipeBp, { icon: "neon-city" });
  assert.ok(savedPreset.ok, JSON.stringify(savedPreset));
  assert.deepEqual(boot(dir1).presets.list().presets[0].blueprint, recipeBp);

  assert.ok((await origin.presets.apply("ws:target", savedPreset.preset.id, { byId: true })).ok);
  const liveTarget = origin.blueprints.get("ws:target").current;
  assert.equal(liveTarget.plan.kind, "ringGrid");
  assert.deepEqual(liveTarget.anchors, recipeBp.anchors);
  assert.deepEqual(liveTarget.vignettes, recipeBp.vignettes);
  assert.deepEqual(liveTarget.stages, recipeBp.stages);
  assert.deepEqual(liveTarget.replace, recipeBp.replace);

  const plainPreset = await origin.presets.save("简洁城", { v: 2, style: { houseStyle: "chinese" } });
  assert.ok((await origin.presets.apply("ws:target", plainPreset.preset.id, { byId: true })).ok);
  const resetTarget = origin.blueprints.get("ws:target").current;
  assert.equal(resetTarget.anchors, undefined);
  assert.equal(resetTarget.vignettes, undefined);
  assert.equal(resetTarget.stages, undefined);

  // 6. Share bundle exports all 5 recipe custom assets and remaps every single one on import!
  const exported = await origin.bundles.exportBundle([savedPreset.preset.id]);
  assert.ok(exported.ok, JSON.stringify(exported));
  assert.deepEqual(
    new Set(exported.bundle.assets.map((a) => a.id)),
    new Set([zoneAsset.id, anchorAsset.id, vigAsset.id, infraAsset.id, workAsset.id]),
  );

  const target = boot(dir2);
  const imported = await target.bundles.importBundle(exported.bundle);
  assert.ok(imported.ok, JSON.stringify(imported));
  assert.equal(imported.assets.length, 5);
  const impBp = imported.presets[0].blueprint;
  const localIds = new Set(imported.assets.map((a) => a.id));
  assert.ok(localIds.has(impBp.plan.zones.core.pool[0]));
  assert.equal(impBp.plan.zones.core.pool[1], "haloSpire", "built-in model ID stays untouched");
  assert.notEqual(impBp.plan.zones.core.pool[0], zoneAsset.id);
  assert.ok(localIds.has(impBp.anchors[0].model));
  assert.notEqual(impBp.anchors[0].model, anchorAsset.id);
  assert.equal(impBp.anchors[1].model, "haloSpire");
  assert.ok(localIds.has(impBp.vignettes[0].parts[0].model));
  assert.notEqual(impBp.vignettes[0].parts[0].model, vigAsset.id);
  assert.ok(localIds.has(impBp.replace.infra.tallTower));
  assert.notEqual(impBp.replace.infra.tallTower, infraAsset.id);
  assert.ok(localIds.has(impBp.replace.works.library));
  assert.notEqual(impBp.replace.works.library, workAsset.id);
  assert.deepEqual(boot(dir2).presets.list().presets[0].blueprint, impBp);
});

test("AI tools advertise total-planner recipe workflow and planet_island_map lists zones & semantic anchors", () => {
  const tools = new Map();
  registerBlueprintTools(
    { inject(_deps, cb) { cb({ tools: { register: (d) => tools.set(d.name, d) } }); } },
    { islands: () => catalog, get: () => ({ key: "ws:cyber", current: null, rev: 0, history: [] }) },
    { drafts: { put: async () => ({ ok: true, step: 1 }), place: async () => ({ ok: true, step: 1 }), remove: async () => ({ ok: true, step: 1 }), status: async () => ({ ok: true, draft: null }) } },
  );
  const info = tools.get("planet_islands").execute({});
  assert.match(info.knobs["plan.kind"], /ringGrid/);
  assert.match(info.knobs["plan.zones"], /core.*commercial.*residential.*waterfront.*green/);
  assert.match(info.knobs["plan.skyline"], /center.*flat.*edge.*wave/);
  assert.match(info.knobs["plan.green"], /0 到 0\.3/);
  assert.match(info.knobs.anchors, /plaza\.center/);
  assert.match(info.knobs.stages, /unlock/);
  assert.match(info.knobs.vignettes, /-30 到 30/);
  assert.match(info.knobs["replace.infra"], /windmill/);
  assert.match(info.knobs["replace.works"], /library/);
  assert.match(tools.get("planet_island_apply").description, /总规划师/);
  assert.match(tools.get("planet_island_apply").description, /ringGrid/);
  assert.match(tools.get("planet_island_apply").description, /1\/3\/6/);
  assert.match(tools.get("planet_draft_place").description, /总规划师/);

  // planet_island_map text output lists zones and all 9 semantic anchor positions
  const isl = {
    id: "ws:cyber", kind: "workspace", seed: 101, residents: 10,
    growth: { size: 2.0, level: 4, houses: Array.from({ length: 5 }, () => ({ floors: 2 })) },
    style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", extras: [], palette: 0 },
  };
  const L = layoutIsland(isl);
  const map = formatIslandMap(L, {
    blueprint: {
      v: 2,
      plan: { zones: { core: { share: 0.3, floors: [4, 10] } } },
      anchors: [{ model: "haloSpire", at: "plaza.center", face: "plaza" }],
    },
  });
  for (const z of BP_ZONES) assert.ok(map.includes(`Z ${z}（`), `map lists zone ${z}`);
  for (const at of BP_ANCHOR_ATS) assert.ok(map.includes(`A ${at}（`), `map lists anchor ${at}`);
  assert.match(map, /@ plaza\.center\s+model=haloSpire/);
});

test("AI model 120k triangle budget prunes farthest instances first and switches to placeholder boxes in overview LOD", () => {
  const instances = [
    { id: "center", x: 0.01, z: 0.01, triangles: 50_000, isAi: true },
    { id: "mid", x: 0.08, z: 0.06, triangles: 50_000, isAi: true },
    { id: "far", x: 0.25, z: 0.0, triangles: 40_000, isAi: true },
    { id: "outer", x: 0.32, z: 0.1, triangles: 30_000, isAi: true },
    { id: "builtin-house", x: 0.5, z: 0.5, triangles: 50_000, isAi: false },
  ];

  // Within budget -> keep all
  const ok = pruneAiModelBudget(instances.slice(0, 2));
  assert.equal(ok.kept.length, 2);
  assert.equal(ok.dropped.length, 0);
  assert.equal(ok.totalTriangles, 100_000);
  assert.deepEqual(ok.warnings, []);

  // Over 120k -> drop outer (d=0.335) and far (d=0.25), keep center + mid (100k <= 120k) + non-AI untouched
  const pruned = pruneAiModelBudget(instances);
  assert.deepEqual(pruned.kept.map((x) => x.id), ["center", "mid", "builtin-house"]);
  assert.deepEqual(pruned.dropped.map((x) => x.id), ["far", "outer"]);
  assert.equal(pruned.totalTriangles, 100_000);
  assert.equal(pruned.originalTriangles, 170_000);
  assert.match(pruned.warnings[0], /120000/);
  assert.match(pruned.warnings[0], /2 个实例/);

  // Host & shared copies produce identical results
  assert.deepEqual(sharedPruneAiModelBudget(instances), pruned);

  // Far/overview LOD -> placeholder boxes for AI instances
  const overview = pruneAiModelBudget(instances, { lod: "overview" });
  assert.equal(overview.usePlaceholderBoxes, true);
  assert.equal(overview.dropped.length, 0);
  assert.equal(overview.kept.filter((x) => x.usePlaceholderBox).length, 4);
  assert.equal(overview.kept.find((x) => x.id === "builtin-house").usePlaceholderBox, undefined);
});

test("handshake feature blueprint.recipe, old-host degradation, CustomPlan recipe list, and growth preview slider", async () => {
  assert.ok(HOST_FEATURES.includes("blueprint.recipe"));
  assert.ok(HOST_FEATURES_NEEDED.includes("blueprint.recipe"));
  assert.equal(HOST_FEATURE_NAMES["blueprint.recipe"], "AI 生成配方");

  // fake-host default includes blueprint.recipe; ?host=old returns 404
  const fakeNew = createFakeHost("on");
  const newHost = await (await fakeNew.fetch("http://localhost/api/dsh-planet/host")).json();
  assert.ok(newHost.features.includes("blueprint.recipe"));
  assert.equal((await createFakeHost("old").fetch("http://localhost/api/dsh-planet/host")).status, 404);

  // Old host savePreset strips recipe fields and emits restart warning
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ ok: true, preset: { id: "p1" } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const rtOld = { blueprints: { host: { features: ["presets.placements", "blueprint.growth"] } }, blueprintPoke() {} };
    const warnSave = await clientSavePreset(rtOld, {
      name: "配方预设",
      blueprint: {
        v: 2,
        plan: { kind: "ringGrid", green: 0.1, skyline: { curve: "center", max: 12 }, zones: { core: { share: 0.3 } } },
        anchors: [{ model: "haloSpire", at: "plaza.center" }],
        stages: { "3": { unlock: ["night_market"] } },
        vignettes: [{ id: "v1", zone: "core", parts: [{ model: "haloSpire", dx: 0, dz: 0 }] }],
        replace: { infra: { lamp: "neonSigns" }, works: { library: "arcadeHall" } },
      },
    });
    const sentBp = sent[0].body.blueprint;
    assert.equal(sentBp.anchors, undefined);
    assert.equal(sentBp.stages, undefined);
    assert.equal(sentBp.vignettes, undefined);
    assert.equal(sentBp.plan, undefined);
    assert.equal(sentBp.replace, undefined);
    assert.match(warnSave.warnings?.[0] ?? "", /AI 生成配方.*重启一次 DSH/);
  } finally {
    globalThis.fetch = realFetch;
  }

  // Growth preview pure transform: overrides level + house floors without touching blueprint, realLevel, or level-up toasts
  const baseWorld = {
    islands: [
      {
        id: "ws:cyber", title: "赛博城", kind: "workspace",
        growth: { level: 2, levelName: "村落", points: 40, next: 110, size: 1.5, houses: [{ floors: 1 }, { floors: 2 }] },
        style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [] },
        blueprint: { rev: 3, current: { v: 2, plan: { kind: "grid" } } },
      },
      {
        id: "ws:other", title: "其他岛", kind: "workspace",
        growth: { level: 1, levelName: "营地", points: 0, next: 30, size: 1, houses: [{ floors: 1 }] },
        style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 0, extras: [] },
      },
    ],
  };
  const prevWorld = withGrowthPreview(baseWorld, { islandId: "ws:cyber", level: 6 });
  assert.equal(prevWorld.islands[0].growth.level, 6);
  assert.equal(prevWorld.islands[0].growth.levelName, "城市");
  assert.equal(prevWorld.islands[0].growth.preview, true);
  assert.equal(prevWorld.islands[0].growth.realLevel, 2);
  assert.ok(prevWorld.islands[0].growth.houses.every((h) => h.floors >= 3), "Lv.6 preview raises house floors");
  assert.deepEqual(prevWorld.islands[0].blueprint, baseWorld.islands[0].blueprint, "blueprint untouched");
  assert.equal(baseWorld.islands[0].growth.level, 2, "original world unmutated");
  assert.equal(prevWorld.islands[1].growth.level, 1, "other islands untouched");
  // Level-up toast detector ignores previewed island
  const ups = levelUps({ "ws:cyber": 2, "ws:other": 1 }, prevWorld.islands);
  assert.deepEqual(ups.ups, [], "growth preview never triggers fake level-up toast");
  // Catalog upload reports realLevel, not preview level
  const catRows = catalogIslands(prevWorld);
  assert.equal(catRows.find((i) => i.key === "ws:cyber").level, 2, "catalog reports real level");
  // Lv.1 preview drops house floors back to 1
  const lv1World = withGrowthPreview(baseWorld, { islandId: "ws:cyber", level: 1 });
  assert.deepEqual(lv1World.islands[0].growth.houses.map((h) => h.floors), [1, 1]);

  // Compile and render real CustomPlan.jsx & Makeover.jsx via esbuild
  async function compileComponent(entry) {
    const res = await build({
      entryPoints: [entry],
      bundle: true,
      format: "cjs",
      platform: "node",
      write: false,
      external: ["react"],
      jsx: "transform",
      jsxFactory: "React.createElement",
      jsxFragment: "React.Fragment",
    });
    const code = res.outputFiles[0].text;
    const React = {
      Fragment: Symbol("Fragment"),
      createElement(type, props, ...children) { return { type, props: props ?? {}, children: children.flat(Infinity) }; },
      useState(init) { return [typeof init === "function" ? init() : init, () => {}]; },
      useId: () => "id-1",
      useRef: (v) => ({ current: v }),
      useEffect: () => {},
      useLayoutEffect: () => {},
    };
    const mod = { exports: {} };
    new Function("require", "module", "exports", code)((id) => {
      if (id === "react") return React;
      throw new Error(`unexpected require ${id}`);
    }, mod, mod.exports);
    const evalTree = (node) => {
      if (node == null || typeof node === "boolean" || typeof node === "string" || typeof node === "number") return node;
      if (Array.isArray(node)) return node.flatMap(evalTree);
      if (typeof node.type === "function") return evalTree(node.type({ ...node.props, children: node.children }));
      return { ...node, children: evalTree(node.children) };
    };
    return { exports: mod.exports, render: (Comp, props) => evalTree(React.createElement(Comp, props)) };
  }
  const walk = (node, out = []) => {
    if (node == null || typeof node !== "object") return out;
    if (Array.isArray(node)) { for (const x of node) walk(x, out); return out; }
    out.push(node);
    walk(node.children, out);
    return out;
  };
  const textOf = (node) => {
    if (node == null || typeof node === "boolean") return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(textOf).join("");
    return textOf(node.children);
  };

  // CustomPlan.jsx: lists all recipe rules, clear button removes rule, old host disables clear & shows restart warning
  const planMod = await compileComponent("src/client/CustomPlan.jsx");
  const { PlanTab, recipeRuleItems } = planMod.exports;
  const recipeBp = {
    v: 2,
    plan: {
      kind: "ringGrid",
      zones: { core: { share: 0.3, pool: ["haloSpire"], floors: [4, 10] } },
      skyline: { curve: "center", max: 12 },
      green: 0.15,
    },
    anchors: [{ model: "haloSpire", at: "plaza.center" }],
    vignettes: [{ id: "night_market", zone: "commercial", parts: [{ model: "neonStorefront", dx: 0, dz: 0 }] }],
    stages: { "3": { unlock: ["night_market"] } },
    replace: { infra: { tallTower: A1 }, works: { library: A2 } },
  };
  const items = recipeRuleItems(recipeBp, [{ id: A1, name: "霓虹高塔" }, { id: A2, name: "赛博书馆" }]);
  assert.deepEqual(items.map((i) => i.id), ["zones", "skyline", "green", "anchors", "vignettes", "stages", "replace.infra", "replace.works"]);

  const island = baseWorld.islands[0];
  const oldPlanTree = planMod.render(PlanTab, {
    rt: {
      blueprints: { host: { features: ["presets.placements", "blueprint.growth"] }, blueprints: { "ws:cyber": { rev: 1, current: recipeBp } }, assets: [] },
      bpLocal: {},
    },
    island, style: island.style, hostOk: true,
  });
  const oldClearBtns = walk(oldPlanTree).filter((n) => n.type === "button" && typeof n.props?.className === "string" && n.props.className.includes("dpl-recipe-clr"));
  assert.equal(oldClearBtns.length, 8);
  assert.ok(oldClearBtns.every((b) => b.props.disabled === true), "recipe clear buttons disabled on old host");
  assert.match(textOf(oldPlanTree), /AI 生成配方需要新版宿主支持：重启一次 DSH/);

  const rtNewPlan = {
    blueprints: { host: { features: [...HOST_FEATURES] }, blueprints: { "ws:cyber": { rev: 1, current: structuredClone(recipeBp) } }, assets: [] },
    bpLocal: {}, bpEditStatus: {}, emit() {},
  };
  const newPlanTree = planMod.render(PlanTab, { rt: rtNewPlan, island, style: island.style, hostOk: true });
  const newClearBtns = walk(newPlanTree).filter((n) => n.type === "button" && typeof n.props?.className === "string" && n.props.className.includes("dpl-recipe-clr"));
  assert.equal(newClearBtns.length, 8);
  assert.ok(newClearBtns.every((b) => !b.props.disabled), "recipe clear buttons enabled on new host");
  // Clicking "清除" on anchors removes anchors from local blueprint without touching other fields
  const clearAnchorsBtn = newClearBtns.find((b) => b.props["aria-label"] === "清除语义锚点");
  clearAnchorsBtn.props.onClick();
  assert.equal(rtNewPlan.bpLocal["ws:cyber"].current.anchors, undefined);
  assert.ok(rtNewPlan.bpLocal["ws:cyber"].current.vignettes.length === 1);
  clearTimeout(rtNewPlan.bpTimers?.["ws:cyber"]);

  // Makeover.jsx: GrowthPreviewBar slider changes preview without touching blueprint, and closeMakeover restores real level
  const mkMod = await compileComponent("src/client/Makeover.jsx");
  const { GrowthPreviewBar, closeMakeover } = mkMod.exports;
  let previewState = null;
  let emitted = 0;
  const rtPreview = {
    get growthPreview() { return previewState; },
    setGrowthPreview(id, lv) { previewState = id && lv != null ? { islandId: id, level: lv } : null; emitted++; },
    bpLocal: {}, blueprints: { blueprints: { "ws:cyber": { rev: 1, current: recipeBp } } },
    emit() { emitted++; },
  };
  const barTree1 = mkMod.render(GrowthPreviewBar, { rt: rtPreview, island });
  const slider = walk(barTree1).find((n) => n.type === "input" && n.props?.type === "range");
  assert.ok(slider, "growth preview slider rendered");
  assert.equal(slider.props.min, 1);
  assert.equal(slider.props.max, 6);
  slider.props.onChange({ target: { value: "6" } });
  assert.deepEqual(previewState, { islandId: "ws:cyber", level: 6 });
  assert.deepEqual(rtPreview.bpLocal, {}, "preview slider does NOT write to blueprint");

  // When active, 「恢复真实等级」 button appears and resets preview
  const barTree2 = mkMod.render(GrowthPreviewBar, { rt: rtPreview, island: prevWorld.islands[0] });
  const resetBtn = walk(barTree2).find((n) => n.type === "button" && textOf(n).includes("恢复真实等级"));
  assert.ok(resetBtn, "restore real level button shown while previewing");
  resetBtn.props.onClick();
  assert.equal(previewState, null);

  // Closing makeover also clears preview immediately
  rtPreview.setGrowthPreview("ws:cyber", 5);
  assert.equal(previewState.level, 5);
  closeMakeover(rtPreview, { refocus: false });
  assert.equal(previewState, null);
});

// ---------------------------------------------------------------- Stage 2: Planner & Builder Recipe Parsing

const settle = () => new Promise((r) => setTimeout(r, 25));

function makeRecipeIsland(level = 6, overrides = {}) {
  return {
    id: overrides.id ?? "ws:recipe-city",
    kind: "workspace",
    residents: overrides.residents ?? 12,
    seed: overrides.seed ?? 1337901,
    slot: 0,
    growth: {
      size: overrides.size ?? 1.8,
      level,
      houses: Array.from({ length: overrides.houses ?? 6 }, (_, i) => ({ floors: 1 + (i % 2) })),
      lively: true,
      specialty: overrides.specialty ?? [{ kind: "library", share: 0.45 }, { kind: "workshop", share: 0.35 }],
    },
    style: {
      biome: overrides.biome ?? "city",
      houseStyle: overrides.houseStyle ?? "cyberpunk",
      terrain: overrides.terrain ?? "plain",
      palette: 3,
      extras: [],
      preset: null,
      custom: false,
    },
    ...(overrides.bp ? { blueprint: { rev: 1, current: overrides.bp } } : {}),
  };
}

function makeFakeFetch(map) {
  return async (url) => {
    const hit = Object.entries(map).find(([k]) => url.includes(k));
    if (!hit) return { ok: false, status: 404, text: async () => "" };
    return { ok: true, status: 200, text: async () => JSON.stringify(hit[1]) };
  };
}

test("Stage 2 planner parses plan.zones (share/pool/floors), plan.skyline (4 curves + max), and plan.green", async () => {
  const towerBlocks = {
    parts: [
      { shape: "box", size: [40, 140, 40], pos: [0, 70, 0], color: "#2b3556" },
      { shape: "box", size: [42, 4, 42], pos: [0, 120, 0], color: "#38f2ff", mat: "glow" },
    ],
  };
  const store = createAssetStore({ fetchImpl: makeFakeFetch({ [A1]: towerBlocks }) });
  const assets = [{ id: A1, name: "赛博自定义塔", type: "blocks", size: [40, 140, 40], triangles: 1200, at: 1, url: `/assets/${A1}.json` }];
  const recipe = {
    v: 2,
    plan: {
      kind: "ringGrid",
      green: 0.22,
      skyline: { curve: "edge", max: 10 },
      zones: {
        core: { share: 0.4, pool: [A1, "haloSpire"], floors: [6, 10] },
        commercial: { share: 0.3, pool: ["neonStorefront"], floors: [2, 4] },
        residential: { share: 0.15, floors: [1, 2] },
        waterfront: { share: 0.05 },
      },
    },
  };
  const isl = makeRecipeIsland(6, { bp: recipe });
  islandBlueprint(isl, { assets, store });
  await settle();
  const bx = islandBlueprint(isl, { assets, store });
  assert.equal(bx.loading, 0);
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });

  // plan.kind & plan.green respected
  assert.equal(L.plan.kind, "ringGrid");
  assert.ok(L.zones.greenShare >= 0.14 && L.zones.greenShare <= 0.30, `greenShare=${L.zones.greenShare}`);

  // plan.zones.core.pool & commercial.pool respected
  const coreFillers = L.fillers.filter((f) => f.zone === "core" && !f.anchor);
  assert.ok(coreFillers.length >= 1, "core fillers placed");
  assert.ok(coreFillers.every((f) => f.id === A1 || f.id === "haloSpire"), `core pool ids: ${coreFillers.map((f) => f.id)}`);
  assert.ok(coreFillers.every((f) => f.targetFloors >= 6 && f.targetFloors <= 10), `core floors: ${coreFillers.map((f) => f.targetFloors)}`);

  const commFillers = L.fillers.filter((f) => f.zone === "commercial" && !f.anchor);
  assert.ok(commFillers.length >= 1, "commercial fillers placed");
  assert.ok(commFillers.every((f) => f.id === "neonStorefront"), `commercial pool ids: ${commFillers.map((f) => f.id)}`);
  assert.ok(commFillers.every((f) => f.targetFloors >= 2 && f.targetFloors <= 4), `commercial floors: ${commFillers.map((f) => f.targetFloors)}`);

  // plan.skyline curves produce distinct skyline gradients (center vs edge vs flat vs wave)
  const skySamples = {};
  for (const curve of ["center", "flat", "edge", "wave"]) {
    const Lc = layoutIsland(makeRecipeIsland(6, { size: 2.2 }), { bp: { plan: { kind: "ringGrid", density: 1, skyline: { curve, max: 12 } } } });
    const sorted = [...Lc.fillers].sort((a, b) => a.radialU - b.radialU);
    assert.ok(sorted.length >= 6, `${curve}: expected >=6 fillers, got ${sorted.length}`);
    const k = Math.max(2, Math.floor(sorted.length * 0.35));
    const inner = sorted.slice(0, k);
    const outer = sorted.slice(-k);
    const avg = (arr) => arr.reduce((s, x) => s + x.skyline, 0) / arr.length;
    skySamples[curve] = { inner: avg(inner), outer: avg(outer) };
  }
  assert.ok(skySamples.center.inner > skySamples.center.outer, `center skyline should slope down outward: ${JSON.stringify(skySamples.center)}`);
  assert.ok(skySamples.edge.outer > skySamples.edge.inner, `edge skyline should slope up outward: ${JSON.stringify(skySamples.edge)}`);
  assert.ok(Math.abs(skySamples.flat.inner - skySamples.flat.outer) < 0.12, `flat skyline should stay level: ${JSON.stringify(skySamples.flat)}`);

  const built = buildIsland(isl, L);
  assert.ok(built.stats.triangles > 0);
});

test("Stage 2 planner places semantic anchors (landmark shorthand, face, count, minLevel), custom vignettes, stages, and replace.infra/works", async () => {
  const spireBlocks = { parts: [{ shape: "box", size: [50, 180, 50], pos: [0, 90, 0], color: "#ff4fd8", mat: "glow" }] };
  const vigBlocks = { parts: [{ shape: "box", size: [18, 18, 18], pos: [0, 9, 0], color: "#38f2ff", mat: "glow" }] };
  const infraBlocks = { parts: [{ shape: "cyl", size: [20, 90, 20], pos: [0, 45, 0], color: "#ffd166" }] };
  const workBlocks = { parts: [{ shape: "box", size: [55, 42, 42], pos: [0, 21, 0], color: "#b388ff" }] };
  const store = createAssetStore({
    fetchImpl: makeFakeFetch({ [A1]: spireBlocks, [A2]: vigBlocks, [A3]: infraBlocks, [A4]: workBlocks }),
  });
  const assets = [
    { id: A1, name: "广场尖塔", type: "blocks", size: [50, 180, 50], triangles: 800, at: 1, url: `/assets/${A1}.json` },
    { id: A2, name: "街角灯箱", type: "blocks", size: [18, 18, 18], triangles: 240, at: 1, url: `/assets/${A2}.json` },
    { id: A3, name: "自制高塔", type: "blocks", size: [20, 90, 20], triangles: 400, at: 1, url: `/assets/${A3}.json` },
    { id: A4, name: "自制书馆", type: "blocks", size: [55, 42, 42], triangles: 600, at: 1, url: `/assets/${A4}.json` },
  ];

  // 1. landmark string shorthand resolves to plaza.center anchor
  const lmIsl = makeRecipeIsland(6, { bp: { v: 2, landmark: A1 } });
  islandBlueprint(lmIsl, { assets, store });
  await settle();
  const lmBx = islandBlueprint(lmIsl, { assets, store });
  const lmL = layoutIsland(lmIsl, { bp: lmBx.bp, extraLots: lmBx.extraLots });
  const centerAn = lmL.anchors.find((a) => a.at === "plaza.center");
  assert.ok(centerAn, "landmark becomes plaza.center anchor");
  assert.equal(centerAn.x, 0);
  assert.equal(centerAn.z, 0);
  assert.equal(lmL.fountain, false, "center anchor replaces default fountain");

  // 2. Full recipe with multi-count anchors, faces, minLevel, stages, custom vignettes, replace.infra & replace.works
  const fullRecipe = {
    v: 2,
    growth: "preset",
    plan: { kind: "ringGrid" },
    anchors: [
      { model: A1, at: "plaza.center", minLevel: 6, face: "plaza", count: 1 },
      { model: "haloSpire", at: "plaza.ring", minLevel: 3, face: "plaza", count: 3 },
      { model: "lighthouse", at: "coast.tip", minLevel: 1, face: "sea", count: 1 },
      { model: "neonStorefront", at: "road.main", minLevel: 1, face: "road", count: 2 },
    ],
    stages: {
      "1": { unlock: ["residential", "campfire"], density: 0.3, floors: 3 },
      "3": { unlock: ["commercial", "night_market", "custom_alley"], density: 0.65, floors: 7 },
      "6": { unlock: ["core", "tallTower"], density: 0.95, floors: 14 },
    },
    vignettes: [
      {
        id: "custom_alley",
        zone: "commercial",
        minLevel: 3,
        parts: [
          { model: A2, dx: -10, dz: 5, yaw: 0 },
          { model: "vendingNook", dx: 12, dz: -5, yaw: 1.57 },
        ],
      },
    ],
    replace: {
      infra: { tallTower: A3 },
      works: { library: A4 },
    },
  };

  const islLv1 = makeRecipeIsland(1, { bp: fullRecipe });
  const islLv3 = makeRecipeIsland(3, { bp: fullRecipe });
  const islLv6 = makeRecipeIsland(6, { bp: fullRecipe });
  const bx1 = islandBlueprint(islLv1, { assets, store });
  const bx3 = islandBlueprint(islLv3, { assets, store });
  const bx6 = islandBlueprint(islLv6, { assets, store });

  const L1 = layoutIsland(islLv1, { bp: bx1.bp, extraLots: bx1.extraLots });
  const L3 = layoutIsland(islLv3, { bp: bx3.bp, extraLots: bx3.extraLots });
  const L6 = layoutIsland(islLv6, { bp: bx6.bp, extraLots: bx6.extraLots });

  // Lv1: only minLevel 1 anchors active; no plaza.center or plaza.ring yet; no Lv3 custom vignette yet
  assert.ok(!L1.anchors.some((a) => a.at === "plaza.center"), "Lv6 plaza.center not active at Lv1");
  assert.ok(!L1.anchors.some((a) => a.at === "plaza.ring"), "Lv3 plaza.ring not active at Lv1");
  assert.equal(L1.anchors.filter((a) => a.at === "coast.tip").length, 1);
  assert.equal(L1.anchors.filter((a) => a.at === "road.main").length, 2);
  assert.ok(!L1.vignettes.some((v) => v.id === "custom_alley"), "Lv3 custom vignette waits until Lv3");
  assert.ok(!L1.vignettes.some((v) => v.id === "night_market"), "Lv3 night_market waits until Lv3");

  // Lv3: plaza.ring (count=3) + custom_alley + night_market unlock!
  const ring3 = L3.anchors.filter((a) => a.at === "plaza.ring");
  assert.equal(ring3.length, 3, "count=3 ring anchors placed");
  for (const a of ring3) {
    // face: "plaza" points toward (0,0)
    const dot = Math.sin(a.yaw) * (-a.x) + Math.cos(a.yaw) * (-a.z);
    assert.ok(dot > 0, `plaza.ring anchor faces plaza: dot=${dot}`);
  }
  const tip3 = L3.anchors.find((a) => a.at === "coast.tip");
  assert.ok(Math.sin(tip3.yaw) * tip3.x + Math.cos(tip3.yaw) * tip3.z > 0, "coast.tip face=sea points outward");
  assert.ok(L3.vignettes.some((v) => v.id === "custom_alley" && v.custom), "custom vignette placed at Lv3");
  assert.ok(L3.vignettes.some((v) => v.id === "night_market"), "stage-unlocked builtin vignette placed at Lv3");
  assert.ok(!L3.anchors.some((a) => a.at === "plaza.center"), "Lv6 plaza.center still waits at Lv3");

  // Lv6: plaza.center unlocks + replace.infra + replace.works attach cleanly
  assert.ok(L6.anchors.some((a) => a.at === "plaza.center"), "Lv6 plaza.center active");
  const ttProp = L6.props.find((p) => p.kind === "tallTower");
  assert.ok(ttProp?.custom?.id === A3, "replace.infra attaches custom model to tallTower");
  const libSt = L6.stations.find((s) => s.kind === "library");
  assert.ok(libSt?.custom?.id === A4, "replace.works attaches custom model to library");

  // 3. Growth stability (Lv1 -> Lv3 -> Lv6): existing anchors & buildings NEVER drift!
  const anchorKey = (a) => `${a.index}:${a.slotIndex}`;
  const pos1 = new Map(L1.anchors.map((a) => [anchorKey(a), [a.x, a.z, a.yaw]]));
  for (const [k, [x, z, yaw]] of pos1) {
    const a3 = L3.anchors.find((a) => anchorKey(a) === k);
    const a6 = L6.anchors.find((a) => anchorKey(a) === k);
    assert.ok(a3 && Math.hypot(a3.x - x, a3.z - z) < 1e-9 && Math.abs(a3.yaw - yaw) < 1e-9, `anchor ${k} drifted Lv1->Lv3`);
    assert.ok(a6 && Math.hypot(a6.x - x, a6.z - z) < 1e-9 && Math.abs(a6.yaw - yaw) < 1e-9, `anchor ${k} drifted Lv1->Lv6`);
  }
  const pos3 = new Map(L3.anchors.map((a) => [anchorKey(a), [a.x, a.z, a.yaw]]));
  for (const [k, [x, z, yaw]] of pos3) {
    const a6 = L6.anchors.find((a) => anchorKey(a) === k);
    assert.ok(a6 && Math.hypot(a6.x - x, a6.z - z) < 1e-9, `anchor ${k} drifted Lv3->Lv6`);
  }
  const fillers1 = new Map(L1.fillers.filter((f) => !f.anchor && f.lotKey).map((f) => [f.lotKey, [f.x, f.z]]));
  for (const [lk, [x, z]] of fillers1) {
    const f6 = L6.fillers.find((f) => f.lotKey === lk);
    assert.ok(f6 && Math.hypot(f6.x - x, f6.z - z) < 1e-9, `filler ${lk} drifted Lv1->Lv6`);
  }

  // Geometry builds cleanly across Lv1, Lv3, Lv6
  for (const [isl, L] of [[islLv1, L1], [islLv3, L3], [islLv6, L6]]) {
    const b = buildIsland(isl, L);
    assert.ok(b.stats.triangles > 0 && b.stats.low > 0);
  }
});

test("Stage 2 enforces 120k AI model triangle budget (dropping farthest first) and uses placeholder boxes in overview LOD", async () => {
  // Build a multi-part custom block asset whose real geometry is ~2000 tris, then override its reported
  // triangle count to 50,000 so placing 5 instances totals 250k raw (150k repeat-weighted > 120,000).
  const heavyBlocks = {
    parts: Array.from({ length: 25 }, (_, i) => ({
      shape: "sphere", size: [12, 12, 12], pos: [(i % 5) * 8 - 16, 10 + Math.floor(i / 5) * 12, 0], color: "#ff4fd8",
    })),
  };
  const store = createAssetStore({ fetchImpl: makeFakeFetch({ [A1]: heavyBlocks }) });
  const assets = [{ id: A1, name: "重型赛博塔", type: "blocks", size: [44, 70, 14], triangles: 50_000, at: 1, url: `/assets/${A1}.json` }];
  const bp = {
    v: 2,
    plan: { kind: "ringGrid" },
    anchors: [
      { model: A1, at: "plaza.center", count: 1 },
      { model: A1, at: "plaza.ring", count: 2 },
      { model: A1, at: "coast.tip", count: 2 },
    ],
  };
  const isl = makeRecipeIsland(6, { bp });
  islandBlueprint(isl, { assets, store });
  await settle();
  store.peek(A1).result = { ...store.peek(A1).result, triangles: 50_000 };

  const bx = islandBlueprint(isl, { assets, store });
  const L = layoutIsland(isl, { bp: bx.bp, extraLots: bx.extraLots });
  assert.equal(L.aiBudget.limit, MAX_AI_MODEL_TRIANGLES);
  assert.ok(L.aiBudget.originalTriangles > MAX_AI_MODEL_TRIANGLES, `expected >120k original: ${L.aiBudget.originalTriangles}`);
  assert.ok(L.aiBudget.totalTriangles <= MAX_AI_MODEL_TRIANGLES, `expected <=120k kept: ${L.aiBudget.totalTriangles}`);
  assert.ok(L.aiBudget.droppedCount >= 2, `dropped farthest instances: ${L.aiBudget.droppedCount}`);
  assert.ok(L.warnings.some((w) => /120000/.test(w)), `budget warning emitted: ${L.warnings.join("; ")}`);

  // Center anchor (distance 0) must be kept while farthest coast.tip anchors are dropped first!
  assert.ok(L.fillers.some((f) => f.anchorAt === "plaza.center"), "center anchor kept");
  const keptDists = L.fillers.filter((f) => f.isAi).map((f) => Math.hypot(f.x, f.z));
  const droppedDists = L.aiBudget.dropped.map((d) => Math.hypot(d.x, d.z));
  assert.ok(Math.max(...keptDists) <= Math.min(...droppedDists) + 1e-6, `dropped should be farther than kept: kept=${keptDists}, dropped=${droppedDists}`);

  // Overview LOD uses placeholder boxes (12 tris each) rather than full AI meshes
  assert.equal(L.aiBudget.overview.usePlaceholderBoxes, true);
  assert.equal(L.aiBudget.overview.totalTriangles, L.aiBudget.keptCount * 12);
  const built = buildIsland(isl, L);
  assert.equal(built.stats.aiOverviewPlaceholder, true);
  assert.ok(built.stats.aiTriangles <= MAX_AI_MODEL_TRIANGLES);
  assert.ok(built.stats.low < built.stats.triangles * 0.5, `overview LOD (${built.stats.low}) stays much lighter than detail (${built.stats.triangles})`);
});

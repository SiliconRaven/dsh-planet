import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAssetHost, inspectBlocks } from "../lib/host-assets.js";
import { assetReferences, createAssetUsageLookup, usesAsset } from "../lib/host-asset-usage.js";
import {
  LAMP_STYLES, MAX_AI_MODEL_TRIANGLES, MAX_AI_RAW_TRIANGLES, QUALITY_PROFILES,
  ROAD_MARKINGS, STYLE_GROUNDS, createBlueprintHost, guideTopic, hasRecipeFields,
  normalizeCatalog, pruneAiModelBudget, registerBlueprintTools, validateBlueprint,
} from "../lib/host-blueprints.js";
import { createDraftHost } from "../lib/host-drafts.js";
import { createPresetHost } from "../lib/host-presets.js";
import { registerIslandTools } from "../lib/host-island-tools.js";

function glbChunk(type, data, pad) {
  const length = Math.ceil(data.length / 4) * 4;
  const chunk = Buffer.alloc(8 + length, pad);
  chunk.writeUInt32LE(length, 0);
  chunk.writeUInt32LE(type, 4);
  data.copy(chunk, 8);
  return chunk;
}

function tinyGlb() {
  const vertices = Buffer.alloc(9 * 4);
  [0, 0, 0, 2, 0, 0, 0, 3, 1].forEach((v, i) => vertices.writeFloatLE(v, i * 4));
  const doc = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: vertices.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: vertices.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  const jsonChunk = glbChunk(0x4e4f534a, Buffer.from(JSON.stringify(doc)), 0x20);
  const binChunk = glbChunk(0x004e4942, vertices, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + jsonChunk.length + binChunk.length, 8);
  return Buffer.concat([header, jsonChunk, binChunk]);
}

const sampleCatalog = normalizeCatalog({
  styles: ["cyberpunk"],
  biomes: ["city"],
  terrains: ["plain"],
  extras: ["lighthouse"],
  fillers: { cyberpunk: ["haloSpire", "neonStorefront"] },
  leisure: { cyberpunk: ["arcade-cabinet"] },
  coasts: ["seawall"],
  plans: ["ringGrid", "grid"],
  islands: [
    {
      key: "ws:test-city",
      title: "测试城",
      kind: "workspace",
      level: 4,
      size: 1.8,
      style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
    },
  ],
}).normalized;

test("inspectBlocks accepts mat='window', computes bounds, and flags floating/buried/off-center/unsupported parts", () => {
  // Clean grounded model with toon, glass, window, and glow
  const clean = inspectBlocks({
    parts: [
      { shape: "box", size: [40, 60, 30], pos: [0, 30, 0], color: "#8899aa", mat: "toon" },
      { shape: "box", size: [12, 16, 1], pos: [0, 35, 15.2], color: "#88ccff", mat: "window" },
      { shape: "box", size: [10, 10, 1], pos: [12, 35, 15.2], color: "#aaddff", mat: "glass" },
      { shape: "sphere", size: [4, 4, 4], pos: [0, 62, 0], color: "#ffdd66", mat: "glow" },
    ],
  });
  assert.equal(clean.model.parts[1].mat, "window");
  assert.deepEqual(clean.bounds, {
    min: [-20, 0, -15],
    max: [20, 64, 15.7],
    center: [0, 32, 0.35],
  });
  assert.deepEqual(clean.warnings, []);

  // Floating base (minY > 2)
  const floatingBase = inspectBlocks({
    parts: [{ shape: "box", size: [20, 20, 20], pos: [0, 16, 0] }],
  });
  assert.equal(floatingBase.bounds.min[1], 6);
  assert.match(floatingBase.warnings.join("\n"), /底面悬空在 y=6mm/);

  // Buried base (minY < -4)
  const buriedBase = inspectBlocks({
    parts: [{ shape: "box", size: [20, 20, 20], pos: [0, 2, 0] }],
  });
  assert.equal(buriedBase.bounds.min[1], -8);
  assert.match(buriedBase.warnings.join("\n"), /底面埋进地下 y=-8mm/);

  // Off-center horizontal origin
  const offCenter = inspectBlocks({
    parts: [{ shape: "box", size: [20, 20, 20], pos: [15, 10, -12] }],
  });
  assert.match(offCenter.warnings.join("\n"), /水平中心偏移原点 \(15, -12\)/);

  // Floating / unsupported sub-parts (list up to 3 part indices)
  const unsupported = inspectBlocks({
    parts: [
      { shape: "box", size: [40, 20, 40], pos: [0, 10, 0] }, // #0 grounded
      { shape: "box", size: [20, 20, 20], pos: [0, 30, 0] }, // #1 touches #0 (minY=20 <= 20+2)
      { shape: "box", size: [6, 6, 6], pos: [0, 60, 0] },    // #2 floating above #1 (minY=57 > 40+2)
      { shape: "box", size: [6, 6, 6], pos: [40, 15, 0] },   // #3 floating off to the side
      { shape: "box", size: [6, 6, 6], pos: [-40, 15, 0] },  // #4 floating off to the side
      { shape: "box", size: [6, 6, 6], pos: [0, 15, 40] },   // #5 4th floating part
    ],
  });
  const floatWarn = unsupported.warnings.find((w) => w.includes("悬空部件"));
  assert.ok(floatWarn, `expected floating sub-part warning, got: ${unsupported.warnings.join("; ")}`);
  assert.match(floatWarn, /#2、#3、#4 等 4 块/);
  assert.doesNotMatch(floatWarn, /#0|#1/);
});

test("planet_asset_update updates geometry in place preserving ID, bumps at, rejects ai:false, and handles json<->glb", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-asset-update-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let clock = 10_000;
  let usage = () => [];
  const assets = createAssetHost(join(dir, "store"), { now: () => clock, usedBy: (id) => usage(id) });
  const blueprints = createBlueprintHost(join(dir, "store"), { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(join(dir, "store"), blueprints);
  const presets = createPresetHost(join(dir, "store"), blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const tools = new Map();
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    blueprints,
    { assets, drafts, presets },
  );
  const exec = { agent: { session: { id: "sess-a" } } };
  const call = (name, args, ctx = exec) => tools.get(name).execute(args, ctx);

  const v1Path = join(dir, "house-v1.json");
  const v2Path = join(dir, "house-v2.json");
  const glbPath = join(dir, "house-v3.glb");
  await writeFile(v1Path, JSON.stringify({ parts: [{ shape: "box", size: [20, 30, 20], pos: [0, 25, 0] }] }));
  await writeFile(v2Path, JSON.stringify({
    parts: [
      { shape: "box", size: [40, 58, 30], pos: [0, 29, 0], mat: "toon" },
      { shape: "box", size: [12, 16, 1], pos: [0, 30, 15.2], mat: "window" },
    ],
  }));
  await writeFile(glbPath, tinyGlb());

  const imported = await call("planet_asset_import", { path: v1Path, name: "测试屋" });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.ok(imported.bounds);
  assert.match(imported.warnings.join("\n"), /底面悬空/);
  assert.match(imported.hint, /planet_asset_view/);

  const id = imported.asset.id;
  clock = 25_000;
  const updated = await call("planet_asset_update", { id, path: v2Path, name: "测试屋 v2" });
  assert.equal(updated.ok, true, JSON.stringify(updated));
  assert.equal(updated.asset.id, id);
  assert.equal(updated.asset.name, "测试屋 v2");
  assert.equal(updated.asset.at, 25_000);
  assert.equal(updated.asset.triangles, 24);
  assert.deepEqual(updated.asset.size, [40, 58, 30.7]);
  assert.deepEqual(updated.warnings, []);
  assert.match(updated.hint, /planet_asset_view/);

  // Same-tick update still bumps `at` for cache invalidation
  const sameTick = await call("planet_asset_update", { id, path: glbPath });
  assert.equal(sameTick.ok, true, JSON.stringify(sameTick));
  assert.equal(sameTick.asset.id, id);
  assert.equal(sameTick.asset.type, "glb");
  assert.equal(sameTick.asset.at, 25_001);
  assert.equal(sameTick.asset.triangles, 1);
  assert.equal(sameTick.asset.name, "测试屋 v2");
  const folder = join(dir, "store", "assets", id);
  await assert.rejects(stat(join(folder, "model.json")), { code: "ENOENT" });
  assert.ok((await stat(join(folder, "model.glb"))).isFile());
  assert.equal(JSON.parse(await readFile(join(folder, "asset.json"), "utf8")).type, "glb");

  // Rejects ai: false for agents
  assert.ok((await assets.setAi(id, false)).ok);
  const blocked = await call("planet_asset_update", { id, path: v2Path });
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /没允许 AI 修改/);
});

test("planet_asset_delete allows same-session unused asset and blocks other-session, ai:false, and in-use assets", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-asset-delete-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let usage = () => [];
  const assets = createAssetHost(join(dir, "store"), { usedBy: (id) => usage(id) });
  const blueprints = createBlueprintHost(join(dir, "store"), { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(join(dir, "store"), blueprints);
  const presets = createPresetHost(join(dir, "store"), blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const tools = new Map();
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    blueprints,
    { assets, drafts, presets },
  );
  const sessA = { agent: { session: { id: "session-a" } } };
  const sessB = { agent: { session: { id: "session-b" } } };
  const call = (name, args, ctx) => tools.get(name).execute(args, ctx);

  const fileA = join(dir, "a.json");
  const fileB = join(dir, "b.json");
  await writeFile(fileA, JSON.stringify({ parts: [{ shape: "box", size: [10, 20, 10], pos: [0, 10, 0] }] }));
  await writeFile(fileB, JSON.stringify({ parts: [{ shape: "box", size: [12, 24, 12], pos: [0, 12, 0] }] }));

  const a1 = await call("planet_asset_import", { path: fileA, name: "A1" }, sessA);
  const a2 = await call("planet_asset_import", { path: fileB, name: "A2" }, sessA);
  const userAsset = await assets.import(fileA, "UserModel", "user");
  assert.ok(a1.ok && a2.ok && userAsset.ok);

  // Another session cannot delete A's asset
  const otherSess = await call("planet_asset_delete", { id: a1.asset.id }, sessB);
  assert.equal(otherSess.ok, false);
  assert.match(otherSess.errors[0], /只能删除当前会话/);

  // Agent cannot delete user-imported asset
  const delUser = await call("planet_asset_delete", { id: userAsset.asset.id }, sessA);
  assert.equal(delUser.ok, false);
  assert.match(delUser.errors[0], /只能删除当前会话/);

  // Agent cannot delete ai:false asset even if imported by same session
  assert.ok((await assets.setAi(a1.asset.id, false)).ok);
  const delPrivate = await call("planet_asset_delete", { id: a1.asset.id }, sessA);
  assert.equal(delPrivate.ok, false);
  assert.match(delPrivate.errors[0], /ai: false/);
  assert.ok((await assets.setAi(a1.asset.id, true)).ok);

  // Asset referenced via plan.zones.*.pool object entry is protected as in-use
  const putDraft = await drafts.put("ws:test-city", {
    v: 2,
    plan: { zones: { core: { pool: [{ model: a2.asset.id, weight: 2, max: 3 }] } } },
  }, { by: "agent:session-a" });
  assert.equal(putDraft.ok, true, JSON.stringify(putDraft));

  const delInUse = await call("planet_asset_delete", { id: a2.asset.id }, sessA);
  assert.equal(delInUse.ok, false);
  assert.equal(delInUse.code, "in_use");
  assert.match(delInUse.errors[0], /仍被.*引用/);

  // Unused same-session asset deletes cleanly
  const deleted = await call("planet_asset_delete", { id: a1.asset.id }, sessA);
  assert.equal(deleted.ok, true, JSON.stringify(deleted));
  assert.equal(assets.ids().has(a1.asset.id), false);
});

test("plan.zones.*.pool supports { model, weight, max } entries in validation and assetReferences tracking", () => {
  const assetId = "asset-11111111-1111-4111-8111-111111111111";
  const assetId2 = "asset-22222222-2222-4222-8222-222222222222";
  const bp = {
    v: 2,
    plan: {
      kind: "ringGrid",
      zones: {
        core: {
          share: 0.3,
          pool: [
            "haloSpire",
            { model: assetId, weight: 2.5, max: 4 },
            { model: assetId2, weight: 0.5 },
            { model: "neonStorefront", max: 2 },
          ],
          floors: [4, 10],
        },
      },
    },
  };

  const ok = validateBlueprint("ws:test-city", bp, sampleCatalog, new Set([assetId, assetId2]));
  assert.equal(ok.ok, true, ok.errors.join("\n"));
  assert.deepEqual(ok.normalized, bp);

  // Stored round-trip preserves object entries identically
  const stored = validateBlueprint("ws:test-city", ok.normalized, null, null, { stored: true });
  assert.equal(stored.ok, true, stored.errors.join("\n"));
  assert.deepEqual(stored.normalized, ok.normalized);

  // assetReferences / usesAsset track both string and object pool entries
  const refs = [...assetReferences(ok.normalized)];
  assert.ok(refs.includes("haloSpire"));
  assert.ok(refs.includes(assetId));
  assert.ok(refs.includes(assetId2));
  assert.equal(usesAsset(ok.normalized, assetId), true);
  assert.equal(usesAsset(ok.normalized, assetId2), true);

  // Invalid pool entries fail with clear errors
  for (const [entry, pattern] of [
    [{ model: "unknown_model", weight: 1 }, /未知的模型或资产/],
    [{ model: assetId, weight: 0.05 }, /超出范围/],
    [{ model: assetId, weight: 11 }, /超出范围/],
    [{ model: assetId, max: 0 }, /超出范围/],
    [{ model: assetId, max: 41 }, /超出范围/],
    [{ model: assetId, max: 2.5 }, /整数/],
    [{ weight: 2 }, /model is required/],
    [{ model: assetId, extra: 1 }, /unknown field/],
    [123, /模型\/资产 ID/],
  ]) {
    const res = validateBlueprint("ws:test-city", { v: 2, plan: { zones: { core: { pool: [entry] } } } }, sampleCatalog, new Set([assetId]));
    assert.equal(res.ok, false, `expected invalid pool entry: ${JSON.stringify(entry)}`);
    assert.match(res.errors.join("\n"), pattern);
  }
});

test("planet_asset_view and upgraded planet_island_view validate params, forward options, and fall back gracefully", async () => {
  const tools = new Map();
  const savedImages = [];
  const islandRenders = [];
  const assetRenders = [];
  let time = 0;

  const blockAsset = { id: "asset-aaaa1111-1111-4111-8111-111111111111", name: "霓虹楼", type: "blocks", size: [40, 80, 30], triangles: 24, ai: true };
  const blockJson = Buffer.from(JSON.stringify({
    parts: [
      { shape: "box", size: [40, 80, 30], pos: [0, 46, 0], mat: "toon" }, // floating minY=6
      { shape: "box", size: [12, 16, 1], pos: [0, 50, 15.2], mat: "window" },
    ],
  }));

  function setup(modalities = ["image"], extraOpts = {}) {
    tools.clear();
    savedImages.length = 0;
    islandRenders.length = 0;
    assetRenders.length = 0;
    const services = {
      llm: { async resolveModelInfo() { return { inputModalities: modalities }; } },
      attachments: {
        imageLimits: { mediaTypes: ["image/png"] },
        async saveImage(img) {
          savedImages.push(img);
          return { attachmentId: `att-${savedImages.length}`, mediaType: img.mediaType, bytes: img.data.length };
        },
      },
    };
    registerIslandTools(
      { tools: { register: (d) => tools.set(d.name, d) }, get: (k) => services[k] },
      {
        read: async (key) => ({ snapshot: { key }, map: () => "MAP_TEXT" }),
        render: extraOpts.render ?? (async (snapshot, angleList, opts) => {
          islandRenders.push({ snapshot, angleList, opts });
          return angleList.map((i) => Buffer.from([10 + i]));
        }),
        renderAsset: extraOpts.renderAsset ?? (async (asset, opts) => {
          assetRenders.push({ asset, opts });
          return Buffer.from([137, 80, 78, 71]);
        }),
        assets: {
          list: () => [blockAsset],
          readModel: async (id) => ({ asset: blockAsset, bytes: id === blockAsset.id ? blockJson : Buffer.from("{}") }),
        },
        personHeight: () => 0.036,
        now: () => time,
      },
    );
  }

  const exec = (id = "view-sess") => ({
    agent: { session: { id, requestHeader: () => ({ config: { provider: "p", model: "m" } }) } },
  });

  setup(["image"]);
  assert.ok(tools.has("planet_asset_view"));
  assert.ok(tools.has("planet_island_view"));

  // planet_asset_view happy path
  const av = await tools.get("planet_asset_view").execute({ id: blockAsset.id }, exec());
  assert.equal(av.images.length, 1);
  assert.match(av.text, /霓虹楼/);
  assert.match(av.text, /36mm 小人参照/);
  assert.match(av.text, /底面悬空/);
  assert.equal(assetRenders.length, 1);
  assert.equal(assetRenders[0].asset.id, blockAsset.id);
  assert.equal(assetRenders[0].opts.personHeight, 0.036);
  assert.deepEqual(tools.get("planet_asset_view").output.render({}, av).map((b) => b.type), ["text", "image"]);

  // planet_asset_view missing / invalid ID
  assert.match((await tools.get("planet_asset_view").execute({ id: "" }, exec())).text, /有效的资产 ID/);
  assert.match((await tools.get("planet_asset_view").execute({ id: "asset-missing" }, exec())).text, /找不到资产/);

  // planet_asset_view rate limit (12/min)
  for (let i = 0; i < 10; i++) await tools.get("planet_asset_view").execute({ id: blockAsset.id }, exec());
  assert.match((await tools.get("planet_asset_view").execute({ id: blockAsset.id }, exec())).text, /每分钟最多查看 12 次/);

  // planet_asset_view fallback when model has no image modality
  setup(["text"]);
  const textOnly = await tools.get("planet_asset_view").execute({ id: blockAsset.id }, exec("t-only"));
  assert.equal(textOnly.images, undefined);
  assert.match(textOnly.text, /当前模型看不了图.*霓虹楼.*底面悬空/s);

  // planet_island_view new parameters (night, view, focus) validation & forwarding
  setup(["image"]);
  const iv = await tools.get("planet_island_view").execute({
    key: "ws:test-city",
    draft: true,
    level: 6,
    angles: 2,
    night: true,
    view: "street",
    focus: { x: 0.05, z: -0.02 },
  }, exec("iv-1"));
  assert.equal(iv.images.length, 2);
  assert.match(iv.text, /按 6 级/);
  assert.match(iv.text, /街道近景/);
  assert.match(iv.text, /夜晚/);
  assert.equal(islandRenders.length, 1);
  assert.deepEqual(islandRenders[0].angleList, [0, 1]);
  assert.equal(islandRenders[0].opts.night, true);
  assert.equal(islandRenders[0].opts.view, "street");
  assert.deepEqual(islandRenders[0].opts.focus, { x: 0.05, z: -0.02 });

  // Invalid island_view parameters rejected without calling render
  for (const [badArgs, pattern] of [
    [{ key: "ws:test-city", night: "yes" }, /night 必须是布尔值/],
    [{ key: "ws:test-city", view: "aerial" }, /view 必须是 overview、street 或 closeup/],
    [{ key: "ws:test-city", focus: { x: 0.1 } }, /focus 必须是包含有限数字/],
    [{ key: "ws:test-city", focus: { x: NaN, z: 0 } }, /focus 必须是包含有限数字/],
    [{ key: "ws:test-city", focus: { x: 0, z: 0, y: 1 } }, /focus 必须是包含有限数字/],
  ]) {
    const res = await tools.get("planet_island_view").execute(badArgs, exec("iv-bad"));
    assert.match(res.text, pattern);
  }
  assert.equal(islandRenders.length, 1, "invalid view params must not invoke render");
});

test("planet_island_apply surfaces modelSummary and severe scale warnings from draftQuality", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-apply-modelsummary-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const blueprints = createBlueprintHost(dir);
  const summary = [
    { id: "asset-big", role: "core", count: 3, minScale: 0.42, maxScale: 0.48, finalMm: [42, 34, 88] },
  ];
  const drafts = createDraftHost(dir, blueprints, {
    inspectQuality: async () => ({
      pass: false,
      levels: [{ level: 6, pass: false }],
      problems: ["6 级：模型 asset-big 缩放到 ×0.42"],
      modelSummary: summary,
    }),
  });
  const tools = new Map();
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    blueprints,
    { drafts },
  );
  const res = await tools.get("planet_island_apply").execute(
    { key: "ws:test-city", blueprint: { v: 2, plan: { kind: "ringGrid" } } },
    { agent: { session: { id: "planner-1" } } },
  );
  assert.equal(res.ok, true);
  assert.deepEqual(res.modelSummary, summary);
  assert.match(res.message, /模型缩放提醒/);
  assert.match(res.message, /asset-big/);
  assert.match(res.message, /×0\.42/);
  assert.match(res.message, /42×34×88mm/);
});

test("draft created-assets lists session-created models including abandoned ones and excludes reused/external models", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-draft-created-assets-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let clock = 1_000;
  let usage = () => [];
  const storeDir = join(dir, "store");
  const assets = createAssetHost(storeDir, {
    now: () => (clock += 100),
    usedBy: (id) => usage(id),
    withReferenceLock: (task) => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(storeDir, blueprints, { assets, usedBy: (id) => usage(id) });
  const presets = createPresetHost(storeDir, blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const makeModel = async (name, by) => {
    const file = join(dir, `${name}.json`);
    await writeFile(file, JSON.stringify({ parts: [{ shape: "box", size: [20, 30, 20], pos: [0, 15, 0] }] }));
    const res = await assets.import(file, name, by);
    assert.equal(res.ok, true, JSON.stringify(res));
    return res.asset;
  };

  const reusedUser = await makeModel("user-old", "user");
  const reusedOtherSess = await makeModel("other-sess", "agent:sess-other");
  const inDraft = await makeModel("in-draft", "agent:sess-draft");
  const abandoned = await makeModel("abandoned-try", "agent:sess-draft");
  const alsoLive = await makeModel("also-live", "agent:sess-draft");
  const alsoPreset = await makeModel("also-preset", "agent:sess-draft");
  const alsoOtherDraft = await makeModel("also-other-draft", "agent:sess-draft");
  const privateAiOff = await makeModel("private-ai-off", "agent:sess-draft");
  assert.ok((await assets.setAi(privateAiOff.id, false)).ok);

  // External references
  assert.ok((await blueprints.apply("ws:other-live", { v: 2, landmark: alsoLive.id })).ok);
  assert.ok((await presets.save("复用预设", { v: 2, landmark: alsoPreset.id })).ok);
  assert.ok((await drafts.put("ws:other-draft", { v: 2, landmark: alsoOtherDraft.id }, { by: "agent:sess-other" })).ok);

  // Active draft on ws:test-city uses inDraft + reusedUser + reusedOtherSess (abandoned is unused from same session)
  assert.ok((await drafts.put("ws:test-city", {
    v: 2,
    landmark: inDraft.id,
    plan: { zones: { core: { pool: [reusedUser.id, { model: reusedOtherSess.id, weight: 2 }] } } },
  }, { by: "agent:sess-draft" })).ok);

  const createdRoute = drafts.routes.find((r) => r.path === "/api/dsh-planet/drafts/created-assets");
  const discardRoute = drafts.routes.find((r) => r.path === "/api/dsh-planet/drafts/discard");
  assert.ok(createdRoute && discardRoute);

  const res = await createdRoute.fetch(new Request("http://localhost/api/dsh-planet/drafts/created-assets?key=ws:test-city"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  // Sorted newest first: abandoned (newer) then inDraft (older)
  assert.deepEqual(body.assets.map((a) => a.id), [abandoned.id, inDraft.id]);
  assert.deepEqual(Object.keys(body.assets[0]).sort(), ["at", "id", "name", "size", "triangles", "type", "url"]);

  // No draft -> empty list; bad key -> 400
  const emptyRes = await createdRoute.fetch(new Request("http://localhost/api/dsh-planet/drafts/created-assets?key=ws:no-draft"));
  assert.deepEqual(await emptyRes.json(), { ok: true, assets: [] });
  const badRes = await createdRoute.fetch(new Request("http://localhost/api/dsh-planet/drafts/created-assets?key=bad"));
  assert.equal(badRes.status, 400);

  // Discard draft and delete only checked IDs (inDraft + alsoLive which must be safely skipped; keep abandoned unchecked)
  const discardRes = await discardRoute.fetch(new Request("http://localhost/api/dsh-planet/drafts/discard", {
    method: "POST",
    body: JSON.stringify({ key: "ws:test-city", deleteAssets: [inDraft.id, alsoLive.id, inDraft.id] }),
  }));
  assert.equal(discardRes.status, 200);
  const discarded = await discardRes.json();
  assert.equal(discarded.ok, true);
  assert.deepEqual(discarded.deletedAssets, [inDraft.id]);
  assert.equal(discarded.skippedAssets.length, 1);
  assert.equal(discarded.skippedAssets[0].id, alsoLive.id);
  assert.match(discarded.skippedAssets[0].reason, /仍被.*引用/);

  // Draft is gone, checked asset deleted, unchecked & externally referenced assets preserved
  assert.equal(drafts.status("ws:test-city").draft, null);
  assert.equal(assets.ids().has(inDraft.id), false);
  assert.equal(assets.ids().has(abandoned.id), true);
  assert.equal(assets.ids().has(alsoLive.id), true);
  assert.equal(assets.ids().has(reusedUser.id), true);
});

test("planet_island_view supports showPeople and free-camera shots[] with validation and labeled multi-image output", async () => {
  const tools = new Map();
  const savedImages = [];
  const renderCalls = [];
  const services = {
    llm: { async resolveModelInfo() { return { inputModalities: ["image"] }; } },
    attachments: {
      imageLimits: { mediaTypes: ["image/png"] },
      async saveImage(img) {
        savedImages.push(img);
        return { attachmentId: `shot-${savedImages.length}`, mediaType: img.mediaType, bytes: img.data.length };
      },
    },
  };
  registerIslandTools(
    { tools: { register: (d) => tools.set(d.name, d) }, get: (k) => services[k] },
    {
      read: async (key) => ({ snapshot: { key }, map: () => "MAP_TEXT" }),
      render: async (snapshot, angleList, opts) => {
        renderCalls.push({ snapshot, angleList, opts });
        if (opts.shots) {
          return {
            shots: opts.shots.map((s, i) => ({
              label: s.label ?? `Shot ${i + 1}`,
              png: Buffer.from([100 + i]),
              width: 960,
              height: 600,
            })),
          };
        }
        return angleList.map((i) => Buffer.from([i]));
      },
    },
  );
  const viewTool = tools.get("planet_island_view");
  const exec = (id = "shots-sess") => ({
    agent: { session: { id, requestHeader: () => ({ config: { provider: "p", model: "m" } }) } },
  });

  // Default showPeople is true
  const defRes = await viewTool.execute({ key: "ws:test-city", angles: 1 }, exec("s-def"));
  assert.equal(defRes.images.length, 1);
  assert.equal(renderCalls.at(-1).opts.showPeople, true);
  assert.equal(renderCalls.at(-1).opts.shots, undefined);

  // Explicit showPeople: false + free-camera shots[] (both from/lookAt and target/yaw/pitch/dist + per-shot hour/fov)
  const shotsInput = [
    { label: "主街人眼", from: [80, 45, 160], lookAt: [0, 60, 0], fov: 45 },
    { label: "夜景环绕", target: [0, 50, 0], yaw: 135, pitch: 28, dist: 380, hour: 22.5 },
  ];
  const shotRes = await viewTool.execute({
    key: "ws:test-city",
    draft: true,
    level: 6,
    showPeople: false,
    shots: shotsInput,
  }, exec("s-shots"));
  assert.equal(shotRes.images.length, 2);
  assert.equal(shotRes.shotBlocks.length, 2);
  assert.equal(renderCalls.at(-1).opts.showPeople, false);
  assert.deepEqual(renderCalls.at(-1).opts.shots, shotsInput);

  // MCP output.render emits intro text + per-shot labeled caption & image block
  const blocks = viewTool.output.render({}, shotRes);
  assert.deepEqual(blocks.map((b) => b.type), ["text", "text", "image", "text", "image"]);
  assert.match(blocks[1].text, /镜头 1：主街人眼/);
  assert.equal(blocks[2].attachment.attachmentId, "shot-2");
  assert.match(blocks[3].text, /镜头 2：夜景环绕/);
  assert.equal(blocks[4].attachment.attachmentId, "shot-3");

  // Invalid showPeople and shots[] rejected before calling render
  const beforeCalls = renderCalls.length;
  for (const [badArgs, pattern] of [
    [{ key: "ws:test-city", showPeople: "yes" }, /showPeople 必须是布尔值/],
    [{ key: "ws:test-city", shots: [] }, /1 到 6 个镜头/],
    [{ key: "ws:test-city", shots: Array.from({ length: 7 }, () => ({ yaw: 0 })) }, /1 到 6 个镜头/],
    [{ key: "ws:test-city", shots: [{ from: [0, 40, 100] }] }, /from 和 lookAt 必须成对/],
    [{ key: "ws:test-city", shots: [{ from: [0, 40, 100], lookAt: [0, 40, 100] }] }, /不能重合/],
    [{ key: "ws:test-city", shots: [{ from: [0, NaN, 100], lookAt: [0, 0, 0] }] }, /3 个有限数字/],
    [{ key: "ws:test-city", shots: [{ target: [0, 10] }] }, /3 个有限数字/],
    [{ key: "ws:test-city", shots: [{ pitch: 90 }] }, /-20 到 85/],
    [{ key: "ws:test-city", shots: [{ dist: -10 }] }, /大于 0/],
    [{ key: "ws:test-city", shots: [{ hour: 25 }] }, /0 到 24/],
    [{ key: "ws:test-city", shots: [{ fov: 5 }] }, /10 到 120/],
    [{ key: "ws:test-city", shots: [{ unknown: 1 }] }, /不支持的字段/],
  ]) {
    const res = await viewTool.execute(badArgs, exec("s-bad"));
    assert.match(res.text, pattern, `expected ${pattern} for ${JSON.stringify(badArgs)}, got: ${res.text}`);
  }
  assert.equal(renderCalls.length, beforeCalls, "invalid shots/showPeople must not call render");
});

test("replace.houses supports per-floor asset map validation, stored round-trip, ai:false blocking, and asset usage tracking", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-houses-floormap-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let usage = () => [];
  const storeDir = join(dir, "store");
  const assets = createAssetHost(storeDir, {
    usedBy: (id) => usage(id),
    withReferenceLock: (task) => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(storeDir, blueprints, { assets, usedBy: (id) => usage(id) });
  const presets = createPresetHost(storeDir, blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const importBox = async (name) => {
    const file = join(dir, `${name}.json`);
    await writeFile(file, JSON.stringify({ parts: [{ shape: "box", size: [30, 50, 30], pos: [0, 25, 0] }] }));
    const res = await assets.import(file, name, "agent:builder");
    assert.ok(res.ok, JSON.stringify(res));
    return res.asset.id;
  };
  const h1 = await importBox("house-1f");
  const h2 = await importBox("house-2f");
  const h3 = await importBox("house-3plus");
  const hDef = await importBox("house-default");
  const hPrivate = await importBox("house-private");
  assert.ok((await assets.setAi(hPrivate, false)).ok);

  const bp = {
    v: 2,
    replace: {
      houses: { "1": h1, "2": h2, "3+": h3, default: hDef },
    },
  };

  // Schema validation & stored round-trip
  const valid = validateBlueprint("ws:test-city", bp, sampleCatalog, assets.ids());
  assert.equal(valid.ok, true, valid.errors.join("\n"));
  assert.deepEqual(valid.normalized, bp);
  const stored = validateBlueprint("ws:test-city", valid.normalized, null, null, { stored: true });
  assert.equal(stored.ok, true, stored.errors.join("\n"));
  assert.deepEqual(stored.normalized, valid.normalized);

  // assetReferences / usesAsset track every floor-mapped asset
  const refs = [...assetReferences(valid.normalized)];
  for (const id of [h1, h2, h3, hDef]) {
    assert.ok(refs.includes(id), `assetReferences should include ${id}`);
    assert.equal(usesAsset(valid.normalized, id), true);
  }

  // Invalid floor map keys, empty map, unknown asset IDs, and bad types fail cleanly
  for (const [housesSpec, pattern] of [
    [{}, /至少需要指定一个楼层键/],
    [{ "0": h1 }, /不是合法的楼层键/],
    [{ "10": h1 }, /不是合法的楼层键/],
    [{ "2-": h1 }, /不是合法的楼层键/],
    [{ other: h1 }, /不是合法的楼层键/],
    [{ "2": "asset-99999999-9999-4999-8999-999999999999" }, /找不到资产/],
    [{ "2": 123 }, /资产 ID 字符串/],
    [[], /至少需要包含 1 个资产 ID/],
    [123, /资产 ID 字符串/],
  ]) {
    const res = validateBlueprint("ws:test-city", { v: 2, replace: { houses: housesSpec } }, sampleCatalog, assets.ids());
    assert.equal(res.ok, false, `expected invalid replace.houses: ${JSON.stringify(housesSpec)}`);
    assert.match(res.errors.join("\n"), pattern);
  }

  // Agent draft rejects ai:false inside replace.houses floor map
  const denied = await drafts.put("ws:test-city", {
    v: 2,
    replace: { houses: { "2": h2, "3+": hPrivate } },
  }, { by: "agent:builder" });
  assert.equal(denied.ok, false);
  assert.match(denied.errors[0], /没允许 AI 用/);

  // Draft referencing floor map protects all mapped assets from deletion (in_use)
  const savedDraft = await drafts.put("ws:test-city", bp, { by: "agent:builder" });
  assert.equal(savedDraft.ok, true, JSON.stringify(savedDraft));
  for (const id of [h1, h2, h3, hDef]) {
    const del = await assets.remove(id, { force: false });
    assert.equal(del.ok, false, `expected ${id} to be in_use`);
    assert.equal(del.code, "in_use");
  }
});

test("Track C schema validates template, lots, terrain, decoupled style, and qualityProfile + tracks asset usage", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-track-c-schema-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let usage = () => [];
  const storeDir = join(dir, "store");
  const assets = createAssetHost(storeDir, {
    usedBy: (id) => usage(id),
    withReferenceLock: (task) => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(storeDir, blueprints, { assets, usedBy: (id) => usage(id) });
  const presets = createPresetHost(storeDir, blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const importBox = async (name) => {
    const file = join(dir, `${name}.json`);
    await writeFile(file, JSON.stringify({ parts: [{ shape: "box", size: [40, 80, 40], pos: [0, 40, 0] }] }));
    const res = await assets.import(file, name, "agent:architect");
    assert.ok(res.ok, JSON.stringify(res));
    return res.asset.id;
  };
  const tplAsset = await importBox("bund-bank");
  const lotAsset = await importBox("lujiazui-spire");
  const privAsset = await importBox("private-tower");
  assert.ok((await assets.setAi(privAsset, false)).ok);

  assert.ok(STYLE_GROUNDS.includes("asphalt") && ROAD_MARKINGS.includes("dashed"));
  assert.ok(LAMP_STYLES.includes("modern") && QUALITY_PROFILES.includes("denseCity"));

  const fullBp = {
    v: 2,
    style: {
      houseStyle: "cyberpunk",
      biome: "city",
      ground: "asphalt",
      roadMarkings: "dashed",
      lampStyle: "modern",
      leisureStyle: "none",
    },
    qualityProfile: "denseCity",
    template: {
      ground: "asphalt",
      skeleton: {
        plaza: { x: 0.25, z: 0, r: 0.14 },
        roads: [{ tier: "arterial", w: 30, pts: [[-0.85, 0], [0.85, 0]] }],
        canal: { kind: "river", w: 48, pts: [[0, -0.9], [0, 0.9]], bridges: [0.35, { t: 0.7, w: 20 }] },
        slots: [
          { id: "bund_1", zone: "waterfront", x: -0.35, z: -0.2, w: 110, d: 70, yaw: 1.57, template: "bund_block", role: "riverfront" },
        ],
      },
      blocks: {
        bund_block: {
          ground: "flagstone",
          items: [
            { kind: "model", model: tplAsset, dx: 0, dz: 0, minLevel: 2, scale: 1 },
            { kind: "home", dx: -30, dz: 10 },
            { kind: "tree", dx: 25, dz: 12 },
          ],
        },
      },
    },
    lots: {
      "lot:core:0": { model: lotAsset, mergeWith: ["lot:core:1"], setback: 8, gap: 4, scale: 1.1, yaw: 0.5, minLevel: 3 },
    },
    terrain: {
      roads: [{ tier: "main", w: 28, pts: [[-0.8, 0.2], [0.8, 0.2]] }],
      water: [{ kind: "canal", w: 36, pts: [[-0.1, -0.8], [0.1, 0.8]], bridges: [0.5] }],
      plaza: { x: 0.1, z: -0.1, r: 0.12 },
      zoneGround: { core: "concrete", waterfront: "flagstone", all: "asphalt" },
    },
  };

  assert.equal(hasRecipeFields({ v: 2, template: fullBp.template }), true);
  assert.equal(hasRecipeFields({ v: 2, lots: fullBp.lots }), true);
  assert.equal(hasRecipeFields({ v: 2, terrain: fullBp.terrain }), true);
  assert.equal(hasRecipeFields({ v: 2, qualityProfile: "denseCity" }), true);
  assert.equal(hasRecipeFields({ v: 2, style: { ground: "asphalt" } }), true);

  const ok = validateBlueprint("ws:test-city", fullBp, sampleCatalog, assets.ids());
  assert.equal(ok.ok, true, ok.errors.join("\n"));
  assert.deepEqual(ok.normalized, fullBp);

  // Stored reload round-trips identically
  const stored = validateBlueprint("ws:test-city", ok.normalized, null, null, { stored: true });
  assert.equal(stored.ok, true, stored.errors.join("\n"));
  assert.deepEqual(stored.normalized, ok.normalized);

  // assetReferences & in-use delete protection cover both template.blocks[*].items[*].model and lots[*].model
  const refs = [...assetReferences(ok.normalized)];
  assert.ok(refs.includes(tplAsset) && refs.includes(lotAsset));
  assert.equal(usesAsset(ok.normalized, tplAsset), true);
  assert.equal(usesAsset(ok.normalized, lotAsset), true);

  // Save draft -> reload from disk (DRAFT_FIELDS includes template/lots/terrain/qualityProfile) -> delete blocked
  const saved = await drafts.put("ws:test-city", fullBp, { by: "agent:architect" });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.ok(saved.changed.includes("template") && saved.changed.includes("lots") && saved.changed.includes("terrain") && saved.changed.includes("qualityProfile"));
  const reopenedDrafts = createDraftHost(storeDir, blueprints);
  assert.deepEqual(reopenedDrafts.status("ws:test-city").draft.blueprint, fullBp);
  for (const id of [tplAsset, lotAsset]) {
    const del = await assets.remove(id, { force: false });
    assert.equal(del.ok, false);
    assert.equal(del.code, "in_use");
  }

  // ai:false asset blocked in template and lots
  const deniedTpl = await drafts.put("ws:test-city", {
    v: 2,
    template: {
      skeleton: { slots: [{ x: 0, z: 0, w: 60, d: 60, template: "b1" }] },
      blocks: { b1: { items: [{ kind: "model", model: privAsset }] } },
    },
  }, { by: "agent:architect" });
  assert.equal(deniedTpl.ok, false);
  assert.match(deniedTpl.errors[0], /没允许 AI 用/);

  const deniedLot = await drafts.put("ws:test-city", {
    v: 2,
    lots: { "lot:core:0": { model: privAsset } },
  }, { by: "agent:architect" });
  assert.equal(deniedLot.ok, false);
  assert.match(deniedLot.errors[0], /没允许 AI 用/);

  // Invalid Track C payloads fail with crisp Chinese errors
  for (const [badBp, pattern] of [
    [{ v: 2, qualityProfile: "megaCity" }, /质检档位/],
    [{ v: 2, style: { ground: "lava" } }, /地面材质/],
    [{ v: 2, style: { roadMarkings: "rainbow" } }, /道路标线样式/],
    [{ v: 2, style: { lampStyle: "laser" } }, /路灯样式/],
    [{ v: 2, style: { leisureStyle: "nonexistent" } }, /休闲设施风格/],
    [{ v: 2, lots: { "lot:0": { setback: 45 } } }, /超出范围/],
    [{ v: 2, lots: { "lot:0": { gap: 35 } } }, /超出范围/],
    [{ v: 2, lots: { "lot:0": { scale: 2.5 } } }, /超出范围/],
    [{ v: 2, lots: { "lot:0": { mergeWith: ["a", "b", "c", "d", "e"] } } }, /at most 4/],
    [{ v: 2, terrain: { roads: [{ pts: [[0, 0]] }] } }, /至少需要包含 2 个坐标点/],
    [{ v: 2, terrain: { roads: [{ pts: [[2, 0], [0, 0]] }] } }, /超出范围/],
    [{ v: 2, terrain: { zoneGround: { mars: "asphalt" } } }, /地面分区键/],
    [{ v: 2, template: { skeleton: { slots: [] }, blocks: { b1: { items: [] } } } }, /至少需要包含 1 个槽位/],
    [{ v: 2, template: { skeleton: { slots: [{ x: 0, z: 0, w: 60, d: 60, template: "missing_block" }] }, blocks: { b1: { items: [] } } } }, /未定义的街区模板/],
    [{ v: 2, template: { skeleton: { slots: [{ x: 0, z: 0, w: 60, d: 60, template: "b1" }] }, blocks: { b1: { items: [{ kind: "model" }] } } } }, /必须填写 model/],
  ]) {
    const res = validateBlueprint("ws:test-city", badBp, sampleCatalog, assets.ids());
    assert.equal(res.ok, false, `expected invalid: ${JSON.stringify(badBp)}`);
    assert.match(res.errors.join("\n"), pattern, `expected ${pattern}, got: ${res.errors.join("; ")}`);
  }
});

test("planet_island_apply dryRun bypasses quota without saving draft and formats two-tier errors/warnings + mapDiff", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-dryrun-diff-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const blueprints = createBlueprintHost(dir);
  let qualityMode = "warn-only";
  const inspectQuality = async () => (qualityMode === "warn-only"
    ? {
      pass: true,
      errors: [],
      warnings: ["6 级：最高自制楼 320mm 超过岛半径 200mm 的 1.35 倍"],
      problems: [],
      levels: [{ level: 6, pass: true }],
      modelSummary: [{ id: "asset-spire", name: "高塔", count: 1, scaleMin: 0.9, scaleMax: 0.9, finalW: 50, finalD: 50, finalH: 320 }],
    }
    : {
      pass: false,
      errors: ["6 级：1 栋楼压在路上"],
      warnings: ["6 级：建筑间距偏小"],
      problems: ["6 级：1 栋楼压在路上"],
      levels: [{ level: 6, pass: false }],
    });
  const inspectDiff = async (_key, prev, next) => ({
    added: ["lot:core:0"],
    removed: [],
    moved: [],
    changed: [],
    summary: `新增 1 栋（${prev ? "更新" : "初稿"} → ${next.qualityProfile ?? "default"}）`,
  });
  const drafts = createDraftHost(dir, blueprints, { inspectQuality, inspectDiff });
  const tools = new Map();
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    blueprints,
    { drafts },
  );
  const exec = { agent: { session: { id: "dryrun-sess" } } };
  const apply = (args) => tools.get("planet_island_apply").execute({ key: "ws:test-city", ...args }, exec);

  // 35 consecutive dryRun calls never hit the 30/min write limit and never create a draft
  let lastDry;
  for (let i = 0; i < 35; i++) {
    lastDry = await apply({ blueprint: { v: 2, qualityProfile: "denseCity" }, dryRun: true });
    assert.equal(lastDry.ok, true, JSON.stringify(lastDry));
    assert.equal(lastDry.dryRun, true);
  }
  assert.equal(drafts.status("ws:test-city").draft, null, "dryRun must not mutate drafts");
  assert.equal(lastDry.quality.pass, true);
  assert.deepEqual(lastDry.quality.errors, []);
  assert.equal(lastDry.quality.warnings.length, 1);
  assert.match(lastDry.message, /试跑预览（dryRun/);
  assert.match(lastDry.message, /通过；软性提醒（warnings/);
  assert.match(lastDry.message, /布局变更（mapDiff）：新增 1 栋/);

  // Real apply saves draft, shows hard errors + soft warnings clearly separated, and includes mapDiff
  qualityMode = "hard-error";
  const saved = await apply({ blueprint: { v: 2, qualityProfile: "default" }, note: "正式写入" });
  assert.equal(saved.ok, true);
  assert.equal(saved.step, 1);
  assert.equal(saved.dryRun, undefined);
  assert.ok(drafts.status("ws:test-city").draft, "real apply saves draft");
  assert.match(saved.message, /硬性错误（errors）：6 级：1 栋楼压在路上/);
  assert.match(saved.message, /软性提醒（warnings）：6 级：建筑间距偏小/);
  assert.match(saved.message, /布局变更（mapDiff）：新增 1 栋/);
});

test("replace.houses array pools, template.skeleton.surfaces, 120k repeat-weighted budget, and planet_guide expert topic", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-polish-pass-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  let usage = () => [];
  const storeDir = join(dir, "store");
  const assets = createAssetHost(storeDir, {
    usedBy: (id) => usage(id),
    withReferenceLock: (task) => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const drafts = createDraftHost(storeDir, blueprints, { assets, usedBy: (id) => usage(id) });
  const presets = createPresetHost(storeDir, blueprints);
  usage = createAssetUsageLookup(blueprints, drafts, presets);

  const importBox = async (name) => {
    const file = join(dir, `${name}.json`);
    await writeFile(file, JSON.stringify({ parts: [{ shape: "box", size: [30, 50, 30], pos: [0, 25, 0] }] }));
    const res = await assets.import(file, name, "agent:builder");
    assert.ok(res.ok, JSON.stringify(res));
    return res.asset.id;
  };
  const a = await importBox("house-a");
  const b = await importBox("house-b");
  const c = await importBox("house-c");
  const priv = await importBox("house-priv");
  assert.ok((await assets.setAi(priv, false)).ok);

  // 1. Top-level array pool and per-floor array pool in replace.houses
  const topPoolBp = { v: 2, replace: { houses: [a, b] } };
  const topOk = validateBlueprint("ws:test-city", topPoolBp, sampleCatalog, assets.ids());
  assert.equal(topOk.ok, true, topOk.errors.join("\n"));
  assert.deepEqual(topOk.normalized, topPoolBp);
  assert.equal(validateBlueprint("ws:test-city", topOk.normalized, null, null, { stored: true }).ok, true);
  assert.equal(usesAsset(topOk.normalized, a), true);
  assert.equal(usesAsset(topOk.normalized, b), true);

  const floorPoolBp = { v: 2, replace: { houses: { "1": [a, b], "2": c, "3+": [b, c] } } };
  const floorOk = validateBlueprint("ws:test-city", floorPoolBp, sampleCatalog, assets.ids());
  assert.equal(floorOk.ok, true, floorOk.errors.join("\n"));
  assert.deepEqual(floorOk.normalized, floorPoolBp);
  assert.equal(validateBlueprint("ws:test-city", floorOk.normalized, null, null, { stored: true }).ok, true);
  for (const id of [a, b, c]) assert.equal(usesAsset(floorOk.normalized, id), true);

  // Draft with floor pool blocks deletion of every pooled asset & blocks ai:false in array pools
  assert.equal((await drafts.put("ws:test-city", { v: 2, replace: { houses: [a, priv] } }, { by: "agent:builder" })).ok, false);
  assert.equal((await drafts.put("ws:test-city", floorPoolBp, { by: "agent:builder" })).ok, true);
  for (const id of [a, b, c]) {
    const del = await assets.remove(id, { force: false });
    assert.equal(del.ok, false);
    assert.equal(del.code, "in_use");
  }
  // >8 items in house pool rejected
  const tooMany = validateBlueprint("ws:test-city", { v: 2, replace: { houses: Array(9).fill(a) } }, sampleCatalog, assets.ids());
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.errors.join("\n"), /at most 8/);

  // 2. template.skeleton.surfaces validation & stored round-trip
  const surfBp = {
    v: 2,
    template: {
      ground: "asphalt",
      skeleton: {
        surfaces: [
          { kind: "rect", surface: "flagstone", layer: 2, x: -0.25, z: 0, w: 0.3, d: 1.2, yaw: 0 },
          { kind: "circle", surface: "cobble", layer: 3, x: 0.2, z: 0.1, r: 0.16 },
          { kind: "poly", surface: "concrete", layer: 1, pts: [[0, 0], [0.4, 0], [0.4, 0.4]] },
        ],
        slots: [{ id: "s1", x: 0, z: 0, w: 80, d: 80, template: "b1" }],
      },
      blocks: { b1: { items: [{ kind: "home" }] } },
    },
  };
  const surfOk = validateBlueprint("ws:test-city", surfBp, sampleCatalog, assets.ids());
  assert.equal(surfOk.ok, true, surfOk.errors.join("\n"));
  assert.deepEqual(surfOk.normalized, surfBp);
  assert.equal(validateBlueprint("ws:test-city", surfOk.normalized, null, null, { stored: true }).ok, true);

  for (const [badSurface, pattern] of [
    [{ kind: "triangle", surface: "cobble" }, /地面补丁形状/],
    [{ kind: "rect", surface: "lava", w: 0.2, d: 0.2 }, /地面材质/],
    [{ kind: "rect", surface: "cobble", layer: 5, w: 0.2, d: 0.2 }, /超出范围/],
    [{ kind: "rect", surface: "cobble" }, /必须填写 w 和 d/],
    [{ kind: "circle", surface: "cobble" }, /必须填写半径 r/],
    [{ kind: "poly", surface: "cobble", pts: [[0, 0], [0.2, 0]] }, /至少需要 3 个顶点/],
  ]) {
    const res = validateBlueprint("ws:test-city", {
      v: 2,
      template: {
        skeleton: { surfaces: [badSurface], slots: [{ x: 0, z: 0, w: 60, d: 60, template: "b1" }] },
        blocks: { b1: { items: [{ kind: "home" }] } },
      },
    }, sampleCatalog, assets.ids());
    assert.equal(res.ok, false, `expected invalid surface: ${JSON.stringify(badSurface)}`);
    assert.match(res.errors.join("\n"), pattern);
  }

  // 3. 120k repeat-weighted budget & 180k raw ceiling
  assert.equal(MAX_AI_MODEL_TRIANGLES, 120_000);
  assert.equal(MAX_AI_RAW_TRIANGLES, 180_000);
  // 5 copies of a 30k model: raw=150k (<= 180k), weighted=30k + 4*15k = 90k (<= 120k) -> all kept!
  const repeatedOk = pruneAiModelBudget(Array.from({ length: 5 }, (_, i) => ({
    id: `m-${i}`, modelId: "tower-a", x: i * 0.05, z: 0, triangles: 30_000, isAi: true,
  })));
  assert.equal(repeatedOk.dropped.length, 0);
  assert.equal(repeatedOk.totalTriangles, 90_000);
  assert.equal(repeatedOk.rawTriangles, 150_000);

  // 5 copies of a 40k model: weighted=40k + 4*20k = 120k (<= 120k) BUT raw=200k (> 180k) -> farthest dropped!
  const rawCapped = pruneAiModelBudget(Array.from({ length: 5 }, (_, i) => ({
    id: `h-${i}`, modelId: "heavy-a", x: i * 0.05, z: 0, triangles: 40_000, isAi: true,
  })));
  assert.equal(rawCapped.dropped.length, 1);
  assert.equal(rawCapped.dropped[0].id, "h-4");
  assert.equal(rawCapped.rawTriangles, 160_000);
  assert.equal(rawCapped.totalTriangles, 100_000);

  // 4. planet_guide lists and serves the new "expert" topic
  const list = guideTopic();
  assert.ok(list.topics.some((item) => item.topic === "expert"), "planet_guide() lists expert topic");
  const expert = guideTopic("expert");
  assert.equal(expert.topic, "expert");
  assert.match(expert.text, /blueprint\.template/);
  assert.match(expert.text, /skeleton\.surfaces/);
  assert.match(expert.text, /blueprint\.lots/);
  assert.match(expert.text, /extrude/);
});

test("planet_asset_import compiles Parametric Building Kit (kind='building') with swinging door metadata and zero geometry warnings", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "planet-parametric-import-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const storeDir = join(dir, "store");
  const assets = createAssetHost(storeDir);
  const blueprints = createBlueprintHost(storeDir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
  const tools = new Map();
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    blueprints,
    { assets },
  );

  const specPath = join(dir, "haipai-shikumen.json");
  await writeFile(specPath, JSON.stringify({
    kind: "building",
    floors: 3,
    bays: 2,
    footprint: [70, 50],
    facade: "brick",
    bands: "red",
    door: "stone-arch",
    windows: "framed",
    roof: "gable",
    dormer: true,
    palette: "haipai",
    seed: 1,
    parts: [
      { shape: "cyl", size: [12, 2, 12], pos: [0, 95, 0], rot: [Math.PI / 2, 0, 0], attach: "front", color: "#fff4d6", mat: "glow" },
      { shape: "box", size: [14, 14, 14], pos: [0, 0, 0], attach: "roof", color: "#5c4a44" },
    ],
  }));

  const imported = await tools.get("planet_asset_import").execute(
    { path: specPath, name: "海派石库门" },
    { agent: { session: { id: "kit-sess" } } },
  );
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.equal(imported.asset.type, "blocks");
  assert.deepEqual(imported.warnings, []);
  assert.equal(imported.bounds.min[1], 0);
  assert.ok(imported.asset.door, "parametric building persists swinging door metadata on asset");
  assert.ok(imported.asset.door.h >= 42 && imported.asset.door.w >= 22, `door must be human-scale: ${JSON.stringify(imported.asset.door)}`);
  assert.equal(imported.asset.door.arch, true);
  assert.match(imported.hint, /planet_asset_view/);

  // Bug #5: parametric import returns exact anchors for frontZ / eaveY / roofTopY
  assert.ok(imported.anchors && Number.isFinite(imported.anchors.frontZ), "import response returns anchors.frontZ");
  assert.ok(Number.isFinite(imported.anchors.eaveY) && Number.isFinite(imported.anchors.roofTopY));
  assert.equal(imported.anchors.frontZ, 25);

  // Stored model JSON is expanded standard blocks with parts, door, anchors, and lines: true
  const { bytes } = await assets.readModel(imported.asset.id);
  const storedModel = JSON.parse(bytes.toString("utf8"));
  assert.ok(Array.isArray(storedModel.parts) && storedModel.parts.length >= 15);
  assert.equal(storedModel.lines, true);
  assert.ok(storedModel.door && storedModel.door.h >= 42);
  assert.deepEqual(storedModel.anchors, imported.anchors);
});

test("field-test fixes: template item mm dx/dz & x/z, legacy stages unlock custom vignettes, and slot mm dimensions", () => {
  const assetId = "asset-11111111-1111-4111-8111-111111111111";
  const bp = {
    v: 2,
    template: {
      ground: "asphalt",
      skeleton: {
        slots: [
          { id: "bund_1", zone: "waterfront", x: -0.3, z: 0, w: 560, d: 180, template: "bund_block" },
          { id: "norm_2", zone: "core", x: 0.3, z: 0, w: 0.45, d: 0.35, template: "bund_block" },
        ],
      },
      blocks: {
        bund_block: {
          items: [
            { kind: "model", model: assetId, dx: -40, dz: 25, minLevel: 2 },
            { kind: "home", x: 35, z: -20 },
          ],
        },
      },
    },
    vignettes: [
      { id: "石库门_弄堂-01", zone: "residential", parts: [{ model: "neonStorefront", dx: 0, dz: 0 }] },
    ],
    stages: {
      "3": { unlock: ["commercial", "石库门_弄堂-01", "legacy_custom_plaza"] },
    },
  };

  const res = validateBlueprint("ws:test-city", bp, sampleCatalog, new Set([assetId]));
  assert.equal(res.ok, true, res.errors.join("\n"));
  assert.equal(res.normalized.template.blocks.bund_block.items[0].dx, -40);
  assert.equal(res.normalized.template.blocks.bund_block.items[0].dz, 25);
  assert.equal(res.normalized.template.blocks.bund_block.items[1].x, 35);
  assert.equal(res.normalized.template.blocks.bund_block.items[1].z, -20);
  assert.deepEqual(res.normalized.stages["3"].unlock, ["commercial", "石库门_弄堂-01", "legacy_custom_plaza"]);
  // Declared custom vignette has no warning; undeclared legacy vignette emits a soft warning
  assert.equal(res.warnings.length, 1);
  assert.match(res.warnings[0], /legacy_custom_plaza/);

  // Stored round-trip succeeds cleanly with no warnings
  const stored = validateBlueprint("ws:test-city", res.normalized, null, null, { stored: true });
  assert.equal(stored.ok, true, stored.errors.join("\n"));
  assert.deepEqual(stored.normalized, res.normalized);

  // Truly invalid unlock values (empty, control char, non-string) still hard-fail
  for (const badUnlock of ["", "   ", 123, "bad\u0000id"]) {
    const bad = validateBlueprint("ws:test-city", { v: 2, stages: { "2": { unlock: [badUnlock] } } }, sampleCatalog);
    assert.equal(bad.ok, false, `expected invalid unlock ${JSON.stringify(badUnlock)}`);
    assert.match(bad.errors.join("\n"), /解锁项/);
  }
});

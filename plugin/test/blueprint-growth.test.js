import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { createAssetHost } from "../lib/host-assets.js";
import {
  BP_GROWTH, createBlueprintHost, normalizeCatalog, registerBlueprintTools, validateBlueprint, validatePresetBlueprint,
} from "../lib/host-blueprints.js";
import { createPresetHost } from "../lib/host-presets.js";
import { createDraftHost } from "../lib/host-drafts.js";
import { createBundleHost } from "../lib/host-bundles.js";
import { HOST_FEATURES } from "../lib/index.js";
import { HOST_FEATURES_NEEDED, HOST_FEATURE_NAMES } from "../src/shared/hostFeatures.js";
import { housesOf, islandSize } from "../src/shared/growth.js";
import { islandBlueprint, createAssetStore } from "../src/scene/blueprint.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { commitDraft, savePreset as clientSavePreset } from "../src/client/bpEdit.js";
import { createFakeHost } from "../dev/fake-host.js";

const INFRA_KINDS = new Set([
  "windmill", "clockTower", "tallTower", "lighthouse", "crane", "fountain",
  "well", "garden", "lamp", "pen", "campfire", "stall",
]);

const A1 = "asset-11111111-1111-4111-8111-111111111111";
const A2 = "asset-22222222-2222-4222-8222-222222222222";
const BLOCKS = { parts: [{ shape: "box", size: [20, 40, 20], pos: [0, 20, 0], color: "#45e0ff", mat: "glow" }] };

const islandOf = (n, o = {}) => ({
  id: o.id ?? "ws:growth", kind: "workspace", residents: n, seed: o.seed ?? 0x1234567, slot: 0,
  growth: {
    size: o.size ?? Math.max(2.2, islandSize(n)),
    level: o.level ?? 6,
    houses: Array.from({ length: housesOf(n) }, () => ({ floors: 2 })),
    lively: true,
    specialty: [],
  },
  style: {
    biome: o.biome ?? "meadow",
    houseStyle: o.house ?? "medieval",
    terrain: o.terrain ?? "plain",
    palette: 0,
    extras: o.extras ?? [],
    preset: null,
    custom: false,
  },
  ...(o.bp ? { blueprint: { rev: 2, current: o.bp } } : {}),
});

const catalog = normalizeCatalog({
  styles: ["medieval", "cyberpunk", "wafu", "chinese"],
  biomes: ["meadow", "city", "sakura"],
  terrains: ["plain", "lake"],
  extras: ["lighthouse", "torii"],
  fillers: { medieval: ["tavern", "smithy"], cyberpunk: ["neonStorefront", "arcadeHall"], wafu: ["teahouse", "torii"], chinese: ["paifang"] },
  leisure: { medieval: ["tavern-toast-table"], cyberpunk: ["arcade-cabinet"], wafu: ["tea-table"], chinese: ["go-table"] },
  coasts: ["beach", "seawall"],
  plans: ["grid", "axis", "square", "harbor", "organic"],
  islands: [
    { key: "ws:a", title: "测试岛", kind: "workspace", level: 3, size: 1.5, style: { houseStyle: "medieval", biome: "meadow", terrain: "plain", palette: 0, extras: [], preset: null, custom: false } },
    { key: "ws:b", title: "大岛", kind: "workspace", level: 6, size: 3, style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [], preset: null, custom: false } },
  ],
}).normalized;

test("growth modes on a level-6 island: style grows normally, preset only grows kinds in the blueprint, homes only adds houses", () => {
  // 1. style (default): level-6 medieval island gets style fillers, leisure, and level-unlock infra
  const lv6 = islandOf(14, { house: "medieval", level: 6 });
  const styleLayout = layoutIsland(lv6, { bp: { growth: "style" } });
  const defaultLayout = layoutIsland(lv6);
  assert.equal(styleLayout.fillers.length, defaultLayout.fillers.length);
  assert.ok(styleLayout.fillers.length > 0, "style mode has fillers");
  assert.ok(styleLayout.leisure.length > 0, "style mode has leisure");
  const styleInfra = new Set(styleLayout.props.map((p) => p.kind).filter((k) => INFRA_KINDS.has(k)));
  assert.ok(styleInfra.size >= 3, `style mode has level unlocks: ${[...styleInfra]}`);

  // 2. preset: only fillers/leisure/infra present in the blueprint/preset may appear at level 6
  const presetBp = {
    v: 2,
    growth: "preset",
    fillers: { only: ["teahouse"] },
    leisure: { only: ["go-table"] },
    placements: [
      { builtin: "well", x: 0.08, z: 0.04, yaw: 0, scale: 1 },
      { asset: A1, x: -0.09, z: 0.06, yaw: 0, scale: 1 },
    ],
  };
  const presetIsl = islandOf(14, { house: "medieval", level: 6, bp: presetBp });
  const rPreset = islandBlueprint(presetIsl, { assets: [{ id: A1, name: "灯塔", type: "blocks", size: [20, 40, 20], triangles: 12, url: "/a1" }] });
  const presetLayout = layoutIsland(presetIsl, { bp: rPreset.bp, extraLots: rPreset.extraLots });
  assert.ok(presetLayout.fillers.every((f) => f.id === "teahouse"), `only teahouse fillers: ${presetLayout.fillers.map((f) => f.id)}`);
  assert.ok(presetLayout.leisure.every((g) => g.id === "go-table"), `only go-table leisure: ${presetLayout.leisure.map((g) => g.id)}`);
  const presetInfra = new Set(presetLayout.props.map((p) => p.kind).filter((k) => INFRA_KINDS.has(k)));
  assert.ok([...presetInfra].every((k) => k === "well"), `no extra infra outside preset set: ${[...presetInfra]}`);
  assert.equal(presetLayout.fountain, false, "fountain not in preset");
  assert.equal(presetLayout.shape.lightIslet, null, "no lighthouse islet when lighthouse not in preset");
  assert.equal(presetLayout.extraLots.length, 1, "explicit asset placement preserved");
  assert.doesNotThrow(() => buildIsland(presetIsl, presetLayout));

  // 2b. preset with ONLY custom asset placements (no built-in fillers/leisure/infra at all)
  const assetOnlyIsl = islandOf(14, {
    house: "cyberpunk", level: 6,
    bp: { v: 2, growth: "preset", placements: [{ asset: A1, x: 0.1, z: 0.05, yaw: 0, scale: 1 }] },
  });
  const rAssetOnly = islandBlueprint(assetOnlyIsl, { assets: [{ id: A1, name: "霓虹塔", type: "blocks", size: [20, 40, 20], triangles: 12, url: "/a1" }] });
  const assetOnlyLayout = layoutIsland(assetOnlyIsl, { bp: rAssetOnly.bp, extraLots: rAssetOnly.extraLots });
  assert.equal(assetOnlyLayout.fillers.length, 0, "no random style fillers");
  assert.equal(assetOnlyLayout.leisure.length, 0, "no random style leisure");
  const assetOnlyInfra = assetOnlyLayout.props.map((p) => p.kind).filter((k) => INFRA_KINDS.has(k));
  assert.deepEqual(assetOnlyInfra, [], `no auto infra unlocks: ${assetOnlyInfra}`);
  assert.equal(assetOnlyLayout.fountain, false);
  assert.equal(assetOnlyLayout.shape.lightIslet, null);
  assert.equal(assetOnlyLayout.extraLots.length, 1);

  // 2c. preset deriving allowed filler/leisure from builtin placements alone
  const fromPlaceIsl = islandOf(14, {
    house: "medieval", level: 6,
    bp: {
      v: 2, growth: "preset",
      placements: [
        { builtin: "teahouse", x: 0.12, z: 0.06, yaw: 0, scale: 1 },
        { builtin: "tea-table", x: -0.1, z: -0.06, yaw: 0, scale: 1 },
      ],
    },
  });
  const rFromPlace = islandBlueprint(fromPlaceIsl);
  const fromPlaceLayout = layoutIsland(fromPlaceIsl, { bp: rFromPlace.bp, extraLots: rFromPlace.extraLots });
  assert.ok(fromPlaceLayout.fillers.every((f) => f.id === "teahouse"), `fillers only from placement builtin: ${fromPlaceLayout.fillers.map((f) => f.id)}`);
  assert.ok(fromPlaceLayout.leisure.every((g) => g.id === "tea-table"), `leisure only from placement builtin: ${fromPlaceLayout.leisure.map((g) => g.id)}`);
  assert.deepEqual(fromPlaceLayout.props.map((p) => p.kind).filter((k) => INFRA_KINDS.has(k)), []);

  // 3. homes: only houses scale with conversation count; no auto fillers/leisure/infra, explicit placements & landmark stay
  const homesBp = {
    v: 2,
    growth: "homes",
    landmark: "torii",
    placements: [{ asset: A1, x: 0.11, z: -0.05, yaw: 0.4, scale: 1 }],
  };
  const smallHomes = islandOf(2, { house: "medieval", level: 6, bp: homesBp });
  const manyHomes = islandOf(18, { house: "medieval", level: 6, bp: homesBp });
  const rSmall = islandBlueprint(smallHomes, { assets: [{ id: A1, name: "塔", type: "blocks", size: [20, 40, 20], triangles: 12, url: "/a1" }] });
  const rMany = islandBlueprint(manyHomes, { assets: [{ id: A1, name: "塔", type: "blocks", size: [20, 40, 20], triangles: 12, url: "/a1" }] });
  const lSmall = layoutIsland(smallHomes, { bp: rSmall.bp, extraLots: rSmall.extraLots });
  const lMany = layoutIsland(manyHomes, { bp: rMany.bp, extraLots: rMany.extraLots });
  assert.ok(lMany.houses.length > lSmall.houses.length, `houses grow with conversations: ${lSmall.houses.length} -> ${lMany.houses.length}`);
  assert.deepEqual(lMany.fillers.map((f) => [f.id, f.landmark]), [["torii", true]], "only explicit landmark stays in fillers");
  assert.equal(lMany.leisure.length, 0, "no auto leisure in homes mode");
  assert.deepEqual(lMany.props.map((p) => p.kind).filter((k) => INFRA_KINDS.has(k)), [], "no auto infra in homes mode");
  assert.equal(lMany.fountain, false);
  assert.equal(lMany.shape.lightIslet, null);
  assert.equal(lMany.extraLots.length, 1, "explicit placement kept in homes mode");
  assert.doesNotThrow(() => buildIsland(manyHomes, lMany));
});

test("placements[].minLevel hides placements below minLevel without occupying lots or obstacles, and reveals them at minLevel", () => {
  const bp = {
    v: 2,
    growth: "preset",
    placements: [
      { asset: A1, x: 0.08, z: 0.04, yaw: 0, scale: 1 },
      { asset: A2, x: -0.08, z: 0.05, yaw: 0.5, scale: 1, minLevel: 4 },
      { builtin: "teahouse", x: 0.02, z: -0.1, yaw: 0, scale: 1, minLevel: 6 },
    ],
  };
  const assets = [
    { id: A1, name: "一阶建筑", type: "blocks", size: [24, 30, 24], triangles: 12, url: "/a1" },
    { id: A2, name: "四阶塔", type: "blocks", size: [26, 60, 26], triangles: 12, url: "/a2" },
  ];
  const store = createAssetStore({ fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify(BLOCKS) }) });
  const runAt = (level) => {
    const isl = islandOf(10, { house: "cyberpunk", level, bp });
    const r = islandBlueprint(isl, { assets, store });
    return { isl, L: layoutIsland(isl, { bp: r.bp, extraLots: r.extraLots }) };
  };

  const lv2 = runAt(2).L;
  assert.deepEqual(lv2.extraLots.map((e) => e.placementIndex), [0]);
  assert.equal(lv2.plan.lots.filter((l) => l.use === "extra").length, 1);
  assert.equal(lv2.obstacles.filter((o) => o.kind === "extra" && o.box?.id?.startsWith("bp1:")).length, 0, "hidden placement adds no obstacle");
  // Layout at level 2 without the minLevel:4/6 entries at all must match identically
  const onlyFirstIsl = islandOf(10, { house: "cyberpunk", level: 2, bp: { ...bp, placements: [bp.placements[0]] } });
  const rOnly = islandBlueprint(onlyFirstIsl, { assets, store });
  const lOnly = layoutIsland(onlyFirstIsl, { bp: rOnly.bp, extraLots: rOnly.extraLots });
  assert.deepEqual(lv2.houses, lOnly.houses, "hidden placements do not displace houses or take space");
  assert.deepEqual(lv2.obstacles, lOnly.obstacles, "hidden placements leave identical obstacles");

  const lv4 = runAt(4).L;
  assert.deepEqual(lv4.extraLots.map((e) => e.placementIndex), [0, 1]);
  assert.equal(lv4.extraLots[1].minLevel, 4);

  const lv6 = runAt(6);
  assert.deepEqual(lv6.L.extraLots.map((e) => e.placementIndex), [0, 1, 2]);
  assert.doesNotThrow(() => buildIsland(lv6.isl, lv6.L));
});

test("host validation accepts valid growth and placement minLevel, rejects invalid values, and documents both for AI tools", () => {
  assert.deepEqual(BP_GROWTH, ["style", "preset", "homes"]);
  for (const growth of BP_GROWTH) {
    const r1 = validateBlueprint("ws:a", { v: 1, growth }, catalog);
    assert.equal(r1.ok, true, growth);
    assert.equal(r1.normalized.growth, growth);
    const r2 = validatePresetBlueprint({ v: 2, growth }, catalog);
    assert.equal(r2.ok, true, `preset ${growth}`);
    assert.equal(r2.normalized.growth, growth);
  }
  for (const bad of ["", "auto", "custom", " style ", null, 1, true, [], {}]) {
    const r = validateBlueprint("ws:a", { v: 2, growth: bad }, catalog);
    assert.equal(r.ok, false, `bad growth: ${JSON.stringify(bad)}`);
    assert.equal(r.normalized, null);
    assert.ok(r.errors.length > 0);
  }

  for (const minLevel of [1, 2, 3, 4, 5, 6]) {
    const r = validateBlueprint("ws:a", {
      v: 2, placements: [{ builtin: "tavern", x: 0.05, z: 0.05, yaw: 0, scale: 1, minLevel }],
    }, catalog);
    assert.equal(r.ok, true, `minLevel ${minLevel}: ${r.errors.join(",")}`);
    assert.equal(r.normalized.placements[0].minLevel, minLevel);
  }
  for (const bad of [0, 7, -1, 1.5, 3.2, NaN, Infinity, "3", null, true, {}]) {
    const r = validateBlueprint("ws:a", {
      v: 2, placements: [{ builtin: "tavern", x: 0.05, z: 0.05, yaw: 0, scale: 1, minLevel: bad }],
    }, catalog);
    assert.equal(r.ok, false, `bad minLevel: ${JSON.stringify(bad)}`);
    assert.equal(r.normalized, null);
    assert.ok(r.errors.length > 0);
  }

  // AI tools advertise growth and minLevel
  const tools = new Map();
  registerBlueprintTools(
    { inject(_deps, cb) { cb({ tools: { register: (d) => tools.set(d.name, d) } }); } },
    { islands: () => catalog, get: () => ({ key: "ws:a", current: null, rev: 0, history: [] }) },
    { drafts: { put: async () => ({ ok: true, step: 1 }), place: async () => ({ ok: true, step: 1 }), remove: async () => ({ ok: true, step: 1 }), status: async () => ({ ok: true, draft: null }) } },
  );
  const info = tools.get("planet_islands").execute({});
  assert.match(info.knobs.growth, /style.*preset.*homes/);
  assert.match(info.knobs.placements, /minLevel/);
  assert.match(tools.get("planet_island_apply").parameters.properties.blueprint.description, /growth/);
  assert.match(tools.get("planet_draft_place").parameters.properties.placement.description, /minLevel/);
});

test("presets, draft auto-save (default preset), and share bundles preserve growth and placements[].minLevel", async (t) => {
  const dir1 = await mkdtemp(join(tmpdir(), "planet-growth-origin-"));
  const dir2 = await mkdtemp(join(tmpdir(), "planet-growth-target-"));
  t.after(() => Promise.all([rm(dir1, { recursive: true, force: true }), rm(dir2, { recursive: true, force: true })]));

  const boot = (dir) => {
    const assets = createAssetHost(dir);
    const blueprints = createBlueprintHost(dir, { assetIds: assets.ids, blockedIds: assets.blockedIds });
    const drafts = createDraftHost(dir, blueprints);
    const presets = createPresetHost(dir, blueprints, { applyAgentPreset: drafts.applyPreset });
    const bundles = createBundleHost({ assets, presets });
    return { assets, blueprints, drafts, presets, bundles };
  };
  const origin = boot(dir1);
  const catRoute = origin.blueprints.routes.find((r) => r.path === "/api/dsh-planet/catalog");
  await catRoute.fetch(new Request("http://localhost/api/dsh-planet/catalog", { method: "PUT", body: JSON.stringify(catalog) }));
  const modelPath = join(dir1, "tower.json");
  await writeFile(modelPath, JSON.stringify(BLOCKS));
  const { asset } = await origin.assets.import(modelPath, "高塔");

  // Save preset with growth + minLevel, survive restart, apply cross-island
  const bp = {
    v: 2,
    growth: "homes",
    style: { houseStyle: "cyberpunk", biome: "city" },
    placements: [
      { asset: asset.id, x: 0.06, z: -0.04, yaw: 0.5, scale: 1, minLevel: 4 },
      { builtin: "neonStorefront", x: -0.05, z: 0.05, yaw: 0, scale: 1, minLevel: 6 },
    ],
  };
  const saved = await origin.presets.save("成长城", bp, { icon: "neon-city", madeFor: { key: "ws:a", r: 0.3 } });
  assert.ok(saved.ok, JSON.stringify(saved));
  assert.equal(saved.preset.blueprint.growth, "homes");
  assert.deepEqual(saved.preset.blueprint.placements.map((p) => p.minLevel), [4, 6]);
  // Survives disk reload
  const reloaded = boot(dir1);
  assert.deepEqual(reloaded.presets.list().presets[0].blueprint, saved.preset.blueprint);

  // Apply to ws:b (cross-island scaling preserves minLevel and growth)
  const applied = await origin.presets.apply("ws:b", saved.preset.id, { byId: true });
  assert.ok(applied.ok, JSON.stringify(applied));
  const liveB = origin.blueprints.get("ws:b").current;
  assert.equal(liveB.growth, "homes");
  assert.deepEqual(liveB.placements.map((p) => p.minLevel), [4, 6]);

  // Applying a preset without growth resets island's previous growth
  const plain = await origin.presets.save("普通城", { v: 2, style: { houseStyle: "medieval" } });
  assert.ok((await origin.presets.apply("ws:b", plain.preset.id, { byId: true })).ok);
  assert.equal(origin.blueprints.get("ws:b").current.growth, undefined);

  // Draft with growth survives restart
  assert.ok((await origin.drafts.put("ws:a", { v: 2, growth: "preset", placements: [{ asset: asset.id, x: 0.04, z: 0, yaw: 0, scale: 1, minLevel: 5 }] }, { by: "agent:s1", note: "按预设成长" })).ok);
  assert.equal(boot(dir1).drafts.status("ws:a").draft.blueprint.growth, "preset");

  // Share bundle export + import preserves growth and minLevel after asset ID remapping
  const exported = await origin.bundles.exportBundle([saved.preset.id]);
  assert.ok(exported.ok, JSON.stringify(exported));
  const target = boot(dir2);
  const imported = await target.bundles.importBundle(exported.bundle);
  assert.ok(imported.ok, JSON.stringify(imported));
  assert.equal(imported.presets[0].blueprint.growth, "homes");
  assert.deepEqual(imported.presets[0].blueprint.placements.map((p) => p.minLevel), [4, 6]);
  assert.notEqual(imported.presets[0].blueprint.placements[0].asset, asset.id);
  assert.deepEqual(boot(dir2).presets.list().presets[0].blueprint, imported.presets[0].blueprint);

  // Client commitDraft auto-saves preset with default growth: "preset" on a new host, and omits growth on an old host
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify({ ok: true, rev: 5, preset: { id: "p1" } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const island = { id: "ws:a", title: "测试岛", style: { houseStyle: "cyberpunk" }, growth: { size: 1.5 } };
    const draftBp = { v: 2, style: { houseStyle: "cyberpunk" }, placements: [{ asset: asset.id, x: 0.04, z: 0, yaw: 0, scale: 1, minLevel: 4 }] };
    const rtNew = {
      blueprints: { host: { features: [...HOST_FEATURES] }, presets: [], drafts: { "ws:a": { blueprint: draftBp } } },
      bpLocal: {}, emit() {}, blueprintPoke() {},
    };
    const rNew = await commitDraft(rtNew, island, { autoPreset: true });
    assert.equal(rNew.preset, true);
    const putNew = sent.find((s) => s.url.endsWith("/presets"));
    assert.equal(putNew.body.blueprint.growth, "preset", "AI draft auto-save defaults to growth: preset");
    assert.equal(putNew.body.blueprint.placements[0].minLevel, 4);

    // Explicit growth on AI draft is respected
    sent.length = 0;
    rtNew.blueprints.drafts["ws:a"] = { blueprint: { ...draftBp, growth: "homes" } };
    await commitDraft(rtNew, island, { autoPreset: true });
    assert.equal(sent.find((s) => s.url.endsWith("/presets")).body.blueprint.growth, "homes");

    // Old host without blueprint.growth: commitDraft omits growth and savePreset strips it with warning
    sent.length = 0;
    const rtOld = {
      blueprints: { host: { features: ["presets.placements"] }, presets: [], drafts: { "ws:a": { blueprint: draftBp } } },
      bpLocal: {}, emit() {}, blueprintPoke() {},
    };
    await commitDraft(rtOld, island, { autoPreset: true });
    assert.equal(sent.find((s) => s.url.endsWith("/presets")).body.blueprint.growth, undefined);

    sent.length = 0;
    const warnSave = await clientSavePreset(rtOld, { name: "旧宿主预设", blueprint: { v: 2, growth: "preset" } });
    assert.equal(sent.find((s) => s.url.endsWith("/presets")).body.blueprint.growth, undefined);
    assert.match(warnSave.warnings?.[0] ?? "", /重启一次 DSH/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("host handshake: blueprint.growth is registered, fake-host ?host=old omits it, and old-host UI disables growth radios with restart hint", async () => {
  assert.ok(HOST_FEATURES.includes("blueprint.growth"));
  assert.ok(HOST_FEATURES_NEEDED.includes("blueprint.growth"));
  assert.match(HOST_FEATURE_NAMES["blueprint.growth"], /\p{Script=Han}/u);

  // fake-host default includes blueprint.growth; ?host=old lacks it
  const fakeNew = createFakeHost("on");
  const newHostRes = await fakeNew.fetch("http://localhost/api/dsh-planet/host");
  assert.equal(newHostRes.status, 200);
  assert.ok((await newHostRes.json()).features.includes("blueprint.growth"));
  const fakeOld = createFakeHost("old");
  const oldHostRes = await fakeOld.fetch("http://localhost/api/dsh-planet/host");
  assert.equal(oldHostRes.status, 404);

  // Render real PlanTab & PresetsTab JSX via esbuild + lightweight React vdom evaluator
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
    let stateIdx = 0;
    let stateOverrides = [];
    const React = {
      Fragment: Symbol("Fragment"),
      createElement(type, props, ...children) { return { type, props: props ?? {}, children: children.flat(Infinity) }; },
      useState(init) {
        const i = stateIdx++;
        const v = i in stateOverrides ? stateOverrides[i] : (typeof init === "function" ? init() : init);
        return [v, () => {}];
      },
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
    const render = (Comp, props, states = []) => {
      stateIdx = 0;
      stateOverrides = states;
      return evalTree(React.createElement(Comp, props));
    };
    return { exports: mod.exports, render };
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

  const island = { id: "ws:a", title: "测试岛", style: { houseStyle: "cyberpunk", biome: "city", terrain: "plain", palette: 0, extras: [] } };
  const style = island.style;

  // CustomPlan.jsx
  const planMod = await compileComponent("src/client/CustomPlan.jsx");
  const { PlanTab } = planMod.exports;
  const planOldTree = planMod.render(PlanTab, {
    rt: { blueprints: { host: { features: ["presets.placements"] }, blueprints: {} }, bpLocal: {} },
    island, style, hostOk: true,
  });
  const planOldGroup = walk(planOldTree).find((n) => n.props?.["aria-labelledby"] === "dpl-pl-growth");
  const planOldRadios = walk(planOldGroup).filter((n) => n.type === "button" && n.props?.role === "radio");
  assert.equal(planOldRadios.length, 3);
  assert.ok(planOldRadios.every((b) => b.props.disabled === true), "PlanTab growth radios disabled on old host");
  assert.match(textOf(planOldTree), /重启一次 DSH/);

  const planNewTree = planMod.render(PlanTab, {
    rt: { blueprints: { host: { features: [...HOST_FEATURES] }, blueprints: {} }, bpLocal: {} },
    island, style, hostOk: true,
  });
  const planNewGroup = walk(planNewTree).find((n) => n.props?.["aria-labelledby"] === "dpl-pl-growth");
  const planNewRadios = walk(planNewGroup).filter((n) => n.type === "button" && n.props?.role === "radio");
  assert.equal(planNewRadios.length, 3);
  assert.ok(planNewRadios.every((b) => !b.props.disabled), "PlanTab growth radios enabled on new host");

  // CustomPresets.jsx (state index 5 = saving = true, state index 6 = saveGrowth = "style")
  const presetsMod = await compileComponent("src/client/CustomPresets.jsx");
  const { PresetsTab } = presetsMod.exports;
  const samplePresets = [
    { id: "p1", name: "风格岛", icon: "sakura-town", blueprint: { v: 2 } },
    { id: "p2", name: "AI 霓虹城", icon: "neon-city", blueprint: { v: 2, growth: "preset", placements: [{ builtin: "neonStorefront", x: 0, z: 0, yaw: 0, scale: 1 }] } },
    { id: "p3", name: "安静住宅", icon: "medieval-town", blueprint: { v: 2, growth: "homes" } },
  ];
  const presetsOldTree = presetsMod.render(PresetsTab, {
    rt: { blueprints: { host: { features: ["presets.placements"] }, presets: samplePresets, blueprints: {} }, bpLocal: {} },
    island, style,
  }, [null, null, null, null, null, true, "style"]);
  const preOldGroup = walk(presetsOldTree).find((n) => n.props?.["aria-labelledby"] === "dpl-pre-growth");
  const preOldRadios = walk(preOldGroup).filter((n) => n.type === "button" && n.props?.role === "radio");
  assert.equal(preOldRadios.length, 3);
  assert.ok(preOldRadios.every((b) => b.props.disabled === true), "PresetsTab growth radios disabled on old host");
  assert.match(textOf(presetsOldTree), /重启一次 DSH/);

  const presetsNewTree = presetsMod.render(PresetsTab, {
    rt: { blueprints: { host: { features: [...HOST_FEATURES] }, presets: samplePresets, blueprints: {} }, bpLocal: {} },
    island, style,
  }, [null, null, null, null, null, true, "style"]);
  const preNewGroup = walk(presetsNewTree).find((n) => n.props?.["aria-labelledby"] === "dpl-pre-growth");
  const preNewRadios = walk(preNewGroup).filter((n) => n.type === "button" && n.props?.role === "radio");
  assert.equal(preNewRadios.length, 3);
  assert.ok(preNewRadios.every((b) => !b.props.disabled), "PresetsTab growth radios enabled on new host");
  assert.equal(preNewRadios[0].props["aria-checked"], true, "manual save defaults to 跟着风格 (style)");
  const badges = walk(presetsNewTree).filter((n) => typeof n.props?.className === "string" && n.props.className.split(/\s+/).includes("dpl-pre-g")).map(textOf);
  assert.deepEqual(badges, ["跟风格", "按预设长", "只盖房"], "preset cards show growth rule badges");
});

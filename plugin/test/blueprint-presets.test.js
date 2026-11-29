import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBlueprintHost, registerBlueprintTools } from "../lib/host-blueprints.js";
import { createPresetHost } from "../lib/host-presets.js";
import { PRESETS } from "../src/shared/styles.js";

const presetsPath = "/api/dsh-planet/presets";
const blueprintsPath = "/api/dsh-planet/blueprints";
const presetKey = "ws:preset-test";
const knownAsset = "asset-11111111-1111-4111-8111-111111111111";
const missingAsset = "asset-22222222-2222-4222-8222-222222222222";
const basePlacement = { asset: knownAsset, x: .03, z: -.07, yaw: .5, scale: 1 };
const presetCatalog = {
  styles: ["chinese", "wafu"], biomes: ["sakura"], terrains: ["lake"], extras: ["torii"],
  fillers: { chinese: ["paifang"], wafu: ["torii"] }, leisure: { chinese: ["go-table"] },
  coasts: ["embankment"], plans: ["axis", "square"],
  islands: [
    { key: presetKey, title: "水乡", kind: "workspace", level: 4, size: 1.5, style: "chinese" },
    { key: "ws:small-isle", title: "小岛", kind: "workspace", level: 2, size: 1, style: "chinese" },
    { key: "ws:large-isle", title: "大岛", kind: "workspace", level: 6, size: 3, style: "wafu" },
  ],
};

async function presetRequest(host, method, endpoint, body) {
  const url = new URL(endpoint, "http://localhost");
  const route = host.routes.find((entry) => entry.path === url.pathname);
  assert.ok(route?.methods.includes(method), `${method} ${url.pathname}`);
  const response = await route.fetch(new Request(url, { method, body: body === undefined ? undefined : JSON.stringify(body) }));
  return { status: response.status, data: await response.json() };
}

async function presetFixture(t, { assetIds = () => new Set([knownAsset]) } = {}) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-blueprint-presets-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let at = 10_000;
  const now = () => at;
  const blueprints = createBlueprintHost(storeDir, { assetIds, now });
  const { status, data } = await presetRequest(blueprints, "PUT", "/api/dsh-planet/catalog", presetCatalog);
  assert.equal(status, 200, JSON.stringify(data));
  const start = () => createPresetHost(storeDir, blueprints, { now });
  return { presets: start(), blueprints, start, storeDir, advance(ms = 1) { at += ms; } };
}

async function savePreset(host, name, blueprint, extra = {}) {
  const { status, data } = await presetRequest(host, "PUT", presetsPath, { name, blueprint, ...extra });
  assert.equal(status, 200, JSON.stringify(data));
  assert.equal(data.ok, true);
  assert.ok(data.preset?.id, JSON.stringify(data));
  return data;
}

async function listPresets(host) {
  const { status, data } = await presetRequest(host, "GET", presetsPath);
  assert.equal(status, 200, JSON.stringify(data));
  return data.presets;
}

test("preset rows keep their ID on replacement, sort by newest save, and persist through restart and deletion", async (t) => {
  const { presets, start, storeDir, advance } = await presetFixture(t);
  assert.deepEqual(await presetRequest(presets, "GET", presetsPath), { status: 200, data: { presets: [] } });
  const name = "𠮷".repeat(40);
  const { preset: first } = await savePreset(presets, name, { v: 1, plan: { kind: "axis" } });
  assert.equal(first.name, name);
  assert.equal(first.at, 10_000);
  assert.deepEqual(first.blueprint, { v: 2, plan: { kind: "axis" } });
  advance(10);
  const { preset: second } = await savePreset(presets, "夜景", { v: 2, plan: { kind: "square" } });
  assert.deepEqual(await listPresets(presets), [second, first]);
  advance(10);
  const { preset: edited } = await savePreset(presets, name, { v: 2, plan: { density: .6 } });
  assert.equal(edited.id, first.id);
  assert.equal(edited.at, 10_020);
  assert.deepEqual(edited.blueprint, { v: 2, plan: { density: .6 } });
  assert.deepEqual(await listPresets(presets), [edited, second]);
  advance(-30);
  const { preset: earlier } = await savePreset(presets, "时钟校正后的记录", { v: 2 });
  assert.equal(earlier.at, 9_990);
  assert.deepEqual(await listPresets(presets), [edited, second, earlier]);
  for (const invalidName of [" \t\n ", "𠮷".repeat(41)]) {
    assert.equal((await presetRequest(presets, "PUT", presetsPath, { name: invalidName, blueprint: { v: 2 } })).status, 400);
  }

  const disk = JSON.parse(await readFile(join(storeDir, "presets.json"), "utf8"));
  assert.deepEqual(Object.keys(disk), ["presets"]);
  assert.deepEqual(new Map(disk.presets.map((row) => [row.id, row])), new Map([[edited.id, edited], [second.id, second], [earlier.id, earlier]]));
  const restarted = start();
  assert.deepEqual(await listPresets(restarted), [edited, second, earlier]);
  assert.equal((await presetRequest(restarted, "POST", `${presetsPath}/delete`, { id: second.id })).status, 200);
  assert.deepEqual(await listPresets(start()), [edited, earlier]);
  assert.equal((await presetRequest(restarted, "POST", `${presetsPath}/delete`, { id: second.id })).status, 404);
  assert.equal((await presetRequest(restarted, "POST", `${presetsPath}/apply`, { id: second.id, key: presetKey })).status, 404);
});

test("preset icons match the built-ins and PUT by ID only replaces the supplied fields", async (t) => {
  const { presets, start, advance } = await presetFixture(t);
  const blueprint = { v: 2, plan: { kind: "axis" } };
  const { preset: original } = await savePreset(presets, "待编辑的预设", blueprint);
  const { preset: taken } = await savePreset(presets, "同名冲突", { v: 2 });
  assert.equal(original.icon, null);
  const put = (fields) => presetRequest(presets, "PUT", presetsPath, { id: original.id, ...fields });
  const update = async (fields) => {
    advance();
    const { status, data } = await put(fields);
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal(data.preset.id, original.id);
    return data.preset;
  };

  for (const { id } of PRESETS) {
    const row = await update({ icon: id });
    assert.deepEqual([row.name, row.icon, row.blueprint], [original.name, id, blueprint]);
  }
  const cleared = await update({ icon: "not-a-builtin-icon" });
  assert.deepEqual([cleared.name, cleared.icon, cleared.blueprint], [original.name, null, blueprint]);
  for (const [icon, expected] of [["neon-city", "neon-city"], ["not-a-builtin-icon", null]]) {
    const { status, data } = await presetRequest(presets, "PUT", presetsPath, {
      name: `新建 ${icon}`, blueprint: { v: 2 }, icon,
    });
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal(data.preset.icon, expected);
  }

  await update({ icon: "neon-city" });
  const renamed = await update({ name: "改名后的夜景" });
  assert.deepEqual([renamed.name, renamed.icon, renamed.blueprint], ["改名后的夜景", "neon-city", blueprint]);
  const newBlueprint = { v: 2, plan: { kind: "square" } };
  const saved = await update({ blueprint: newBlueprint });
  assert.deepEqual([saved.name, saved.icon, saved.blueprint], [renamed.name, renamed.icon, newBlueprint]);
  assert.equal((await put({ name: taken.name })).status, 400);
  assert.equal((await presetRequest(presets, "PUT", presetsPath, {
    id: "00000000-0000-4000-8000-000000000000", icon: "neon-city",
  })).status, 404);
  assert.deepEqual((await listPresets(start())).find(({ id }) => id === original.id), saved);
});

test("legacy five-field presets reload with a null icon and can be updated by ID", async (t) => {
  const { start, storeDir } = await presetFixture(t);
  const legacy = {
    id: "11111111-1111-4111-8111-111111111111", name: "旧预设", blueprint: { v: 2, coast: "embankment" },
    at: 1_000, by: "user",
  };
  await writeFile(join(storeDir, "presets.json"), JSON.stringify({ presets: [legacy] }), "utf8");
  const reopened = start();
  assert.deepEqual(await listPresets(reopened), [{ ...legacy, icon: null }]);
  const { status, data } = await presetRequest(reopened, "PUT", presetsPath, { id: legacy.id, icon: "neon-city" });
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual([data.preset.id, data.preset.name, data.preset.icon, data.preset.blueprint],
    [legacy.id, legacy.name, "neon-city", legacy.blueprint]);
  assert.deepEqual(await listPresets(start()), [data.preset]);
});

test("preset save preserves placements, remove, replace and madeFor, and rejects invalid input or missing asset references", async (t) => {
  const { presets, start } = await presetFixture(t);
  const removedPlot = "filler:chinese:paifang:12_-34:1";
  const raw = {
    v: 2,
    style: { houseStyle: "chinese", palette: 18, extras: ["torii"] },
    plan: { kind: "axis", turn: -900, density: 2 },
    fillers: { max: 80 }, leisure: { only: ["go-table"] },
    coast: "embankment", landmark: knownAsset,
    replace: { houses: knownAsset, fillers: { paifang: knownAsset } },
    note: "原岛的说明", placements: [basePlacement], remove: [removedPlot, removedPlot],
  };
  const { preset, warnings } = await savePreset(presets, "江南", raw, { madeFor: { key: presetKey } });
  assert.equal(warnings.length, 4, JSON.stringify(warnings));
  assert.deepEqual(preset.madeFor, { key: presetKey, r: 0.3 });
  assert.deepEqual(preset.blueprint, {
    v: 2, style: { houseStyle: "chinese", palette: 7, extras: ["torii"] },
    plan: { kind: "axis", turn: -180, density: 1 },
    fillers: { max: 40 }, leisure: { only: ["go-table"] }, coast: "embankment", landmark: knownAsset,
    replace: { houses: knownAsset, fillers: { paifang: knownAsset } },
    placements: [basePlacement], remove: [removedPlot],
  });
  // Reloading from disk preserves placements, remove, replace and madeFor
  assert.deepEqual(await listPresets(start()), [preset]);
  for (const blueprint of [
    { v: 2, position: [0, 0] }, { v: 2, plan: { turn: "90" } }, { v: 2, style: { colour: "red" } },
    { v: 2, landmark: missingAsset }, { v: 2, replace: { houses: missingAsset } },
    { v: 2, replace: { fillers: { paifang: missingAsset } } },
    { v: 2, placements: [{ asset: missingAsset, x: 0, z: 0, yaw: 0, scale: 1 }] },
  ]) {
    const { status, data } = await presetRequest(presets, "PUT", presetsPath, { name: "不应保存", blueprint });
    assert.equal(status, 400, JSON.stringify(blueprint));
    assert.equal(data.ok, false);
    assert.ok(data.errors.length, JSON.stringify(data));
  }
  for (const madeFor of [{ key: "bad-key" }, { r: -1 }, { r: 0 }, { key: presetKey, extra: 1 }]) {
    const { status, data } = await presetRequest(presets, "PUT", presetsPath, { name: "坏来源", blueprint: { v: 2 }, madeFor });
    assert.equal(status, 400, JSON.stringify(madeFor));
    assert.equal(data.ok, false);
  }
  assert.deepEqual(await listPresets(presets), [preset]);
});

test("all one hundred preset slots can be filled and replacing a name at capacity still succeeds", async (t) => {
  const { presets, advance } = await presetFixture(t);
  const writes = await Promise.all(Array.from({ length: 100 }, (_, i) =>
    savePreset(presets, `方案 ${i}`, { v: 2, plan: { turn: i } })));
  assert.equal(new Set(writes.map(({ preset }) => preset.id)).size, 100);
  const rejected = await presetRequest(presets, "PUT", presetsPath, { name: "第 101 个", blueprint: { v: 2 } });
  assert.equal(rejected.data.ok, false);
  assert.ok(rejected.status >= 400 && rejected.status < 500, rejected.status);

  advance();
  const { preset } = await savePreset(presets, "方案 0", { v: 2, plan: { turn: -20 } });
  assert.equal(preset.id, writes[0].preset.id);
  const listed = await listPresets(presets);
  assert.equal(listed.length, 100);
  assert.deepEqual(listed[0], preset);
});

test("apply replaces placements, remove and replace wholesale and records a reversible blueprint version", async (t) => {
  const { presets, blueprints, storeDir } = await presetFixture(t);
  const removedPlot = "filler:chinese:paifang:12_-34:1";
  const previous = {
    v: 2, style: { houseStyle: "chinese", biome: "sakura", terrain: "lake", palette: 3 },
    plan: { kind: "axis", density: .65 }, fillers: { only: ["paifang"], max: 4 },
    leisure: { exclude: ["go-table"] }, coast: "embankment", landmark: "windmill",
    replace: { houses: knownAsset }, placements: [basePlacement], remove: [removedPlot], note: "原先的布置",
  };
  const seeded = await blueprints.apply(presetKey, previous);
  assert.ok(seeded.ok, JSON.stringify(seeded));
  const { preset } = await savePreset(presets, "水乡小广场", {
    v: 1, style: { houseStyle: "chinese", extras: ["torii"] }, plan: { plaza: "small" },
  });
  const result = await presetRequest(presets, "POST", `${presetsPath}/apply`, { id: preset.id, key: presetKey, by: "agent:preset-tester" });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.ok, true);
  assert.equal(result.data.rev, seeded.rev + 1);
  const note = `套用预设：${preset.name}`;
  const { placements: _p, remove: _rm, replace: _rp, ...previousKept } = previous;
  const expected = { ...previousKept, ...preset.blueprint, note };
  assert.deepEqual(blueprints.get(presetKey).current, expected);
  assert.equal(blueprints.get(presetKey).current.placements, undefined);
  assert.equal(blueprints.get(presetKey).current.remove, undefined);
  assert.equal(blueprints.get(presetKey).current.replace, undefined);
  const disk = JSON.parse(await readFile(join(storeDir, "blueprints.json"), "utf8"));
  assert.equal(disk[presetKey].note, note);
  assert.equal(disk[presetKey].by, "agent:preset-tester");

  const undo = await presetRequest(blueprints, "POST", `${blueprintsPath}/undo`, { key: presetKey });
  assert.equal(undo.status, 200, JSON.stringify(undo.data));
  assert.deepEqual(blueprints.get(presetKey).current, previous);
  assert.equal(blueprints.get(presetKey).history[0].note, note);
  assert.deepEqual(blueprints.get(presetKey).history[0].blueprint, expected);
});

test("applying own preset restores its placements and remove on same island, and scales/filters placements while dropping remove cross-island", async (t) => {
  const { presets, blueprints } = await presetFixture(t);
  const removedPlot = "filler:chinese:paifang:12_-34:1";
  const inBounds = { asset: knownAsset, x: 0.12, z: -0.06, yaw: 0.5, scale: 1.2 };
  const nearEdge = { builtin: "paifang", x: 0.24, z: 0.18, yaw: 1, scale: 1 };
  const tooFar = { asset: knownAsset, x: 0.5, z: 0, yaw: 0, scale: 1 };

  // Save preset made for presetKey (size 1.5 → r = 0.3)
  const { preset: own } = await savePreset(presets, "自建水乡", {
    v: 2,
    style: { houseStyle: "chinese" },
    placements: [inBounds, nearEdge],
    remove: [removedPlot],
    replace: { houses: knownAsset },
  }, { madeFor: { key: presetKey, r: 0.3 } });

  // Seed presetKey with an unrelated placement, then apply own preset on the same island
  assert.ok((await blueprints.apply(presetKey, { v: 2, placements: [{ builtin: "paifang", x: -0.1, z: 0.1, yaw: 0, scale: 1 }] })).ok);
  const sameApply = await presetRequest(presets, "POST", `${presetsPath}/apply`, { id: own.id, key: presetKey });
  assert.equal(sameApply.status, 200, JSON.stringify(sameApply.data));
  assert.deepEqual(sameApply.data.warnings, []);
  const onSame = blueprints.get(presetKey).current;
  assert.deepEqual(onSame.placements, [inBounds, nearEdge]);
  assert.deepEqual(onSame.remove, [removedPlot]);
  assert.deepEqual(onSame.replace, { houses: knownAsset });

  // Apply to ws:large-isle (size 3 → targetR = 0.6, ratio = 0.6 / 0.3 = 2): x/z double, remove dropped
  const toLarge = await presetRequest(presets, "POST", `${presetsPath}/apply`, { id: own.id, key: "ws:large-isle" });
  assert.equal(toLarge.status, 200, JSON.stringify(toLarge.data));
  assert.deepEqual(toLarge.data.warnings, []);
  const onLarge = blueprints.get("ws:large-isle").current;
  assert.equal(onLarge.remove, undefined, "cross-island apply drops remove");
  assert.equal(onLarge.placements.length, 2);
  assert.ok(Math.abs(onLarge.placements[0].x - 0.24) < 1e-9);
  assert.ok(Math.abs(onLarge.placements[0].z - -0.12) < 1e-9);
  assert.equal(onLarge.placements[0].scale, 1.2, "building scale itself is untouched");
  assert.ok(Math.abs(onLarge.placements[1].x - 0.48) < 1e-9);
  assert.ok(Math.abs(onLarge.placements[1].z - 0.36) < 1e-9);

  // Preset with an out-of-bounds placement after scaling: dropped with exact Chinese warning
  const { preset: overflow } = await savePreset(presets, "超界方案", {
    v: 2,
    placements: [inBounds, tooFar],
    remove: [removedPlot],
  }, { madeFor: { r: 0.3 } }); // no key, r differs from ws:small-isle (size 1 → targetR = 0.2)
  const toSmall = await presetRequest(presets, "POST", `${presetsPath}/apply`, { id: overflow.id, key: "ws:small-isle" });
  assert.equal(toSmall.status, 200, JSON.stringify(toSmall.data));
  assert.ok(toSmall.data.warnings.includes("有 1 个摆放超出了这座岛，已略过"), JSON.stringify(toSmall.data.warnings));
  const onSmall = blueprints.get("ws:small-isle").current;
  assert.equal(onSmall.remove, undefined, "no-key preset with different radius drops remove");
  assert.equal(onSmall.placements.length, 1);
  // ratio = 0.2 / 0.3 = 2/3 -> x = 0.08, z = -0.04
  assert.ok(Math.abs(onSmall.placements[0].x - 0.08) < 1e-9);
  assert.ok(Math.abs(onSmall.placements[0].z - -0.04) < 1e-9);
});

test("concurrent saves with the same name create one durable preset ID", async (t) => {
  const { presets, start } = await presetFixture(t);
  const [a, b] = await Promise.all([
    savePreset(presets, "同名", { v: 2, plan: { kind: "axis" } }),
    savePreset(presets, "同名", { v: 2, plan: { kind: "square" } }),
  ]);
  assert.equal(a.preset.id, b.preset.id);
  const saved = await listPresets(start());
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, a.preset.id);
  assert.ok(["axis", "square"].includes(saved[0].blueprint.plan.kind));
});

test("concurrent preset application merges against the blueprint committed immediately before it", async (t) => {
  let gate;
  const { presets, blueprints } = await presetFixture(t, {
    async assetIds() {
      if (gate) {
        const pending = gate;
        gate = undefined;
        pending.entered();
        await pending.release;
      }
      return new Set([knownAsset]);
    },
  });
  const previous = { v: 2, style: { houseStyle: "chinese" }, placements: [basePlacement] };
  assert.ok((await blueprints.apply(presetKey, previous)).ok);
  const { preset } = await savePreset(presets, "固定规划", { v: 2, plan: { kind: "square" } });
  const ordinary = { ...previous, coast: "embankment", placements: [{ ...basePlacement, x: .16 }] };

  let release, entered;
  const waiting = new Promise((resolve) => { release = resolve; });
  const started = new Promise((resolve) => { entered = resolve; });
  gate = { entered, release: waiting };
  const writer = blueprints.apply(presetKey, ordinary);
  await started;
  let apply;
  try {
    apply = presetRequest(presets, "POST", `${presetsPath}/apply`, { id: preset.id, key: presetKey });
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    release();
  }

  const [written, applied] = await Promise.all([writer, apply]);
  assert.equal(written.ok, true, JSON.stringify(written));
  assert.equal(applied.status, 200, JSON.stringify(applied.data));
  assert.equal(applied.data.rev, written.rev + 1);
  const { placements: _p, ...ordinaryWithoutPlacements } = ordinary;
  assert.deepEqual(blueprints.get(presetKey).current, { ...ordinaryWithoutPlacements, plan: { kind: "square" }, note: "套用预设：固定规划" });
  assert.deepEqual(blueprints.get(presetKey).history[0].blueprint, ordinary);
});

test("a damaged preset file is neither served nor overwritten, and the blueprint store remains usable", async (t) => {
  const { presets, blueprints, start, storeDir } = await presetFixture(t);
  const { preset } = await savePreset(presets, "原先的预设", { v: 2 });
  const file = join(storeDir, "presets.json");
  const broken = '{"presets":[{"id":"incomplete"}]}\n';
  await writeFile(file, broken, "utf8");
  const reopened = start();
  for (const [method, endpoint, body] of [
    ["GET", presetsPath],
    ["PUT", presetsPath, { name: "新预设", blueprint: { v: 2 } }],
    ["POST", `${presetsPath}/delete`, { id: preset.id }],
    ["POST", `${presetsPath}/apply`, { id: preset.id, key: presetKey }],
  ]) {
    const result = await presetRequest(reopened, method, endpoint, body);
    assert.equal(result.status, 500, `${method} ${endpoint}`);
    assert.equal(result.data.ok, false);
  }
  assert.equal(await readFile(file, "utf8"), broken);
  assert.equal(blueprints.get(presetKey).rev, 0);
  const result = await blueprints.apply(presetKey, { v: 1, plan: { kind: "axis" } });
  assert.ok(result.ok, JSON.stringify(result));
  assert.deepEqual(blueprints.get(presetKey).current, { v: 1, plan: { kind: "axis" } });
});

const presetToolKey = "cwd:C:/Projects/Test Island";
const presetToolBlueprint = {
  v: 2, style: { houseStyle: "cottage" },
  placements: [{ builtin: "bakery", x: .02, z: -.03, yaw: 0, scale: 1 }],
};
const presetToolContext = (id) => ({ agent: { session: { id } } });

function presetToolFixture({ withDrafts = true } = {}) {
  const tools = new Map(), calls = [];
  const preset = { id: "preset-a", name: "Alan's island", blueprint: { v: 1, style: { houseStyle: "cottage" } } };
  const saved = { presets: [preset] };
  const success = { ok: true };
  const draftSuccess = { ok: true, step: 4, stepCount: 4, warnings: [], changed: ["style"] };
  const lookupError = { ok: false, errors: ["预设不存在"] };
  let time = 0;
  const host = {
    get(key) {
      calls.push(["get", key]);
      return { current: key === presetToolKey ? presetToolBlueprint : null };
    },
    apply() { assert.fail("agent tool tried to apply to the live island"); },
  };
  const presets = {
    list() { calls.push(["list"]); return saved; },
    async save(name, blueprint, author) {
      calls.push(["save", name, blueprint, author]);
      return success;
    },
    get(ref) {
      calls.push(["findPreset", ref]);
      return ref === "missing" ? lookupError : { ok: true, preset };
    },
    apply() { assert.fail("agent tool tried to apply a preset live"); },
    async remove(ref) { calls.push(["remove", ref]); return success; },
  };
  const drafts = {
    async put(key, blueprint, author) {
      calls.push(["put", key, blueprint, author]);
      return draftSuccess;
    },
    async applyPreset(key, found, author) {
      calls.push(["draftPreset", key, found, author]);
      return draftSuccess;
    },
  };
  registerBlueprintTools({
    inject(names, mount) {
      assert.deepEqual(names, ["tools"]);
      mount({ tools: { register: (definition) => tools.set(definition.name, definition) } });
    },
  }, host, { presets, drafts: withDrafts ? drafts : undefined, now: () => time });
  return {
    tools, calls, saved, success, draftSuccess, lookupError,
    run: (name, args, exec) => tools.get(name).execute(args, exec),
    at: (value) => { time = value; },
  };
}

test("preset tools use trusted authors and resolve a selected preset into a draft only", async () => {
  const app = presetToolFixture();
  const names = ["planet_presets", "planet_preset_save", "planet_preset_apply", "planet_preset_delete"];
  assert.equal(app.tools.size, 15, "…and planet_guide");
  for (const name of names) {
    const tool = app.tools.get(name);
    assert.match(tool.description, /\p{Script=Han}/u);
    assert.equal(tool.parameters.type, "object");
    assert.equal(tool.parameters.additionalProperties, false);
    assert.ok(!Object.hasOwn(tool.parameters.properties, "by"));
  }
  const save = app.tools.get("planet_preset_save");
  assert.deepEqual(save.parameters.required, ["name"]);
  assert.equal(save.parameters.properties.blueprint.type, "object");
  assert.equal(save.parameters.properties.icon.type, "string");
  assert.match(save.description, /二选一|其中一个/);
  assert.match(save.description, /placements/);
  assert.match(app.tools.get("planet_preset_apply").description, /整体替换.*placements.*玩家确认/);

  const direct = { v: 1, plan: { kind: "grid" } };
  const exec = presetToolContext("s1");
  assert.deepEqual(await app.run("planet_presets", {}, exec), app.saved);
  assert.deepEqual(await app.run("planet_preset_save", { name: " 岛屿样式 ", key: presetToolKey }, exec), app.success);
  assert.deepEqual(await app.run("planet_preset_save", { name: "方格", blueprint: direct }, {}), app.success);
  for (const icon of ["sakura-town", "missing-preset", ""]) {
    assert.deepEqual(await app.run("planet_preset_save", { name: "图标", key: presetToolKey, icon }, exec), app.success);
  }
  const { message, ...result } = await app.run("planet_preset_apply", { key: presetToolKey, preset: "方格" }, exec);
  assert.deepEqual(result, app.draftSuccess);
  assert.match(message, /第 4 步.*预览.*玩家确认/);
  assert.deepEqual(await app.run("planet_preset_apply", { key: presetToolKey, preset: "missing" }, exec), app.lookupError);
  assert.deepEqual(await app.run("planet_preset_delete", { preset: "preset-a" }, exec), app.success);
  assert.deepEqual(app.calls, [
    ["list"],
    ["get", presetToolKey], ["save", " 岛屿样式 ", presetToolBlueprint, { by: "agent:s1", madeFor: { key: presetToolKey } }],
    ["save", "方格", direct, { by: "agent:unknown" }],
    ["get", presetToolKey], ["save", "图标", presetToolBlueprint, { by: "agent:s1", icon: "sakura-town", madeFor: { key: presetToolKey } }],
    ["get", presetToolKey], ["save", "图标", presetToolBlueprint, { by: "agent:s1", icon: "missing-preset", madeFor: { key: presetToolKey } }],
    ["get", presetToolKey], ["save", "图标", presetToolBlueprint, { by: "agent:s1", icon: "", madeFor: { key: presetToolKey } }],
    ["findPreset", "方格"], ["draftPreset", presetToolKey, app.saved.presets[0], { by: "agent:s1" }],
    ["findPreset", "missing"],
    ["remove", "preset-a"],
  ]);

  const withoutDrafts = presetToolFixture({ withDrafts: false });
  assert.equal(withoutDrafts.tools.size, 12, "…and planet_guide");
  const unavailable = await withoutDrafts.run("planet_preset_apply", { key: presetToolKey, preset: "方格" }, exec);
  assert.equal(unavailable.ok, false);
  assert.match(unavailable.errors[0], /草稿服务不可用/);
  assert.deepEqual(await withoutDrafts.run("planet_presets", {}, exec), withoutDrafts.saved);
  assert.deepEqual(withoutDrafts.calls, [["list"]]);
});

test("preset tools reject malformed, extra or spoofed arguments before accessing the service", async () => {
  const app = presetToolFixture();
  const cases = [
    ["planet_presets", null],
    ["planet_presets", { extra: true }],
    ["planet_preset_save", {}],
    ["planet_preset_save", { name: "test" }],
    ["planet_preset_save", { name: "test", key: presetToolKey, blueprint: presetToolBlueprint }],
    ["planet_preset_save", { name: "test", key: presetToolKey, blueprint: null }],
    ["planet_preset_save", { name: "test", key: null }],
    ["planet_preset_save", { name: "test", key: "invalid" }],
    ["planet_preset_save", { name: "test", blueprint: [] }],
    ["planet_preset_save", { name: "test", blueprint: new Date() }],
    ["planet_preset_save", { name: " \t ", blueprint: presetToolBlueprint }],
    ["planet_preset_save", { name: "test", blueprint: presetToolBlueprint, by: "user" }],
    ["planet_preset_save", { name: "test", blueprint: presetToolBlueprint, icon: 42 }],
    ["planet_preset_apply", { key: presetToolKey }],
    ["planet_preset_apply", { key: presetToolKey, preset: 2 }],
    ["planet_preset_apply", { key: "project:invalid", preset: "test" }],
    ["planet_preset_apply", { key: presetToolKey, preset: "test", by: "user" }],
    ["planet_preset_delete", []],
    ["planet_preset_delete", { preset: "" }],
    ["planet_preset_delete", { preset: "test", key: presetToolKey }],
  ];
  for (const [index, [name, args]] of cases.entries()) {
    const denied = await app.run(name, args, presetToolContext("s-" + index));
    assert.equal(denied.ok, false, name + " must reject malformed arguments");
    assert.ok(denied.errors.length);
  }
  assert.deepEqual(app.calls, []);
  const missing = await app.run("planet_preset_save", { name: "不存在", key: "ws:missing" }, presetToolContext("s1"));
  assert.equal(missing.ok, false);
  assert.match(missing.errors[0], /没有可保存的蓝图/);
  assert.deepEqual(app.calls, [["get", "ws:missing"]]);
});

test("preset mutations and blueprint application use the same sliding session quota", async () => {
  const app = presetToolFixture();
  const same = presetToolContext("limited");
  const blueprintArgs = { key: presetToolKey, blueprint: presetToolBlueprint };
  const applyArgs = { key: presetToolKey, preset: "pattern" };
  const saveArgs = { name: "pattern", blueprint: presetToolBlueprint };
  const deleteArgs = { preset: "preset-a" };
  const writes = [
    ["planet_island_apply", blueprintArgs], ["planet_preset_save", saveArgs],
    ["planet_preset_apply", applyArgs], ["planet_preset_delete", deleteArgs],
  ];
  const run = ([name, args], exec = same) => app.run(name, args, exec);
  await Promise.all(Array.from({ length: 6 }, () => writes).flat().map((item) => run(item)));
  const invalid = await run(["planet_preset_save", { name: "no source" }]);
  assert.equal(invalid.ok, false, "invalid attempts still consume quota");
  app.at(30_000);
  await Promise.all([...writes, writes[0]].map((item) => run(item)));
  assert.equal(app.calls.filter(([kind]) => kind !== "findPreset").length, 29);
  const serviceCalls = app.calls.length;
  app.at(59_999);
  for (const item of writes) {
    const limited = await run(item);
    assert.equal(limited.ok, false);
    assert.match(limited.errors[0], /合计每分钟最多 30 次/);
  }
  assert.equal(app.calls.length, serviceCalls, "rate-limited writes never reach the selected services");
  assert.deepEqual(await run(["planet_presets", {}]), app.saved);
  assert.equal((await run(writes[2], presetToolContext("independent"))).ok, true);
  app.at(60_000);
  for (const item of Array.from({ length: 6 }, () => writes).flat().concat([writes[0]])) assert.equal((await run(item)).ok, true);
  assert.match((await run(writes[0])).errors[0], /合计每分钟最多 30 次/);
});

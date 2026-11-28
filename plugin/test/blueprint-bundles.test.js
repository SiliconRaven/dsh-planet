import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAssetHost } from "../lib/host-assets.js";
import { createBlueprintHost } from "../lib/host-blueprints.js";
import { createPresetHost } from "../lib/host-presets.js";
import { createBundleHost } from "../lib/host-bundles.js";

const path = "/api/dsh-planet/bundle";
const MiB = 1024 * 1024;
const now = () => 23_000;
const doc = (presets = [], assets = []) => ({ format: "dsh-planet-bundle", v: 1, at: now(), presets, assets });
const blocks = (color = "#f1a151") => ({ parts: [{ shape: "box", size: [3, 4, 5], color }] });
const smallAsset = (id = "external-model", model = blocks()) => ({
  id, type: "blocks", name: "小屋", size: [1, 1, 1], triangles: 1,
  data: Buffer.from(JSON.stringify(model)).toString("base64"),
});

async function request(host, method, endpoint, body, headers) {
  const url = new URL(endpoint, "http://localhost");
  const route = host.routes.find((entry) => entry.path === url.pathname);
  assert.ok(route?.methods.includes(method));
  const response = await route.fetch(new Request(url, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: response.status, headers: response.headers, data: await response.json() };
}

function start(storeDir) {
  const assets = createAssetHost(storeDir, { now });
  const blueprints = createBlueprintHost(storeDir, { now, assetIds: assets.ids, blockedIds: assets.blockedIds });
  const presets = createPresetHost(storeDir, blueprints, { now });
  const bundles = createBundleHost({ assets, presets, storeDir, now });
  return { assets, blueprints, presets, bundles };
}

async function fixture(t) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-bundle-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  return { ...start(storeDir), storeDir };
}

async function saveModel(host, document, name) {
  const source = join(host.storeDir, `${name}.json`);
  await writeFile(source, JSON.stringify(document));
  const result = await host.assets.import(source, name);
  assert.ok(result.ok, JSON.stringify(result));
  return result.asset;
}

test("share export includes preset dependencies once, and import remaps IDs while preserving local AI permissions", async (t) => {
  const origin = await fixture(t), target = await fixture(t);
  const house = await saveModel(origin, blocks(), "房屋");
  const tower = await saveModel(origin, blocks("#3b2bd1"), "地标");
  const unrelated = await saveModel(origin, blocks("#ff40ea"), "无关模型");
  assert.ok((await origin.assets.setAi(house.id, false)).ok);
  const blueprint = { v: 2, style: { houseStyle: "chinese" }, replace: { houses: house.id, fillers: { paifang: house.id } }, landmark: tower.id };
  const { preset } = await origin.presets.save("港口", blueprint, { icon: "aegean-harbor" });
  assert.ok(preset);

  const result = await request(origin.bundles, "GET", `${path}?presets=${preset.id}&assets=${house.id},${house.id}`);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.match(result.headers.get("content-disposition"), /^attachment;/);
  assert.deepEqual(result.data.presets, [{ name: "港口", icon: "aegean-harbor", blueprint }]);
  assert.deepEqual(result.data.assets.map(({ id }) => id), [house.id, tower.id]);
  assert(!result.data.assets.some(({ id }) => id === unrelated.id));
  for (const entry of result.data.assets) {
    assert.equal(Object.hasOwn(entry, "ai"), false);
    const model = await origin.assets.readModel(entry.id);
    assert.deepEqual(Buffer.from(entry.data, "base64"), model.bytes);
  }

  const local = await saveModel(target, blocks(), "本地房屋");
  assert.ok((await target.assets.setAi(local.id, false)).ok);
  assert.ok((await target.presets.save("港口", { v: 2 })).ok);
  assert.ok((await target.presets.save("港口 (2)", { v: 2 })).ok);

  const bundle = result.data;
  const exportedHouse = bundle.assets[0], exportedTower = bundle.assets[1];
  exportedHouse.id = "house-copy";
  exportedHouse.ai = true;
  exportedTower.id = "tower-copy";
  bundle.assets.push({ ...exportedHouse, id: "house-duplicate" });
  bundle.presets[0].blueprint.replace = { houses: "house-copy", fillers: { paifang: "house-duplicate" } };
  bundle.presets[0].blueprint.landmark = "tower-copy";
  bundle.presets.push({ name: "house-copy", blueprint: { v: 2, landmark: "windmill" } });
  const imported = await request(target.bundles, "POST", `${path}/import`, bundle);
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  const [reused, fresh, duplicate] = imported.data.assets;
  assert.equal(reused.id, local.id);
  assert.equal(reused.ai, false);
  assert.equal(fresh.ai, true);
  assert.equal(duplicate.id, local.id);
  assert.equal(target.assets.list().length, 2);
  assert.deepEqual(imported.data.presets.map(({ name }) => name), ["港口 (3)", "house-copy"]);
  assert.equal(imported.data.presets[1].blueprint.landmark, "windmill");
  assert.equal(imported.data.presets[0].blueprint.landmark, fresh.id);
  assert.deepEqual(imported.data.presets[0].blueprint.replace, { houses: local.id, fillers: { paifang: local.id } });
  assert.equal(imported.data.presets[0].icon, "aegean-harbor");
  assert.deepEqual(new Set(start(target.storeDir).assets.ids()), new Set([local.id, fresh.id]));
  assert.equal((await request(target.bundles, "GET", `${path}?assets=missing`)).status, 404);
});

test("invalid bundle data, dangling references, and invalid presets leave both stores unchanged", async (t) => {
  const host = await fixture(t);
  const earlier = await saveModel(host, blocks("#ef6bce"), "已有模型");
  assert.ok((await host.presets.save("已有预设", { v: 2 })).ok);
  const beforeAssets = host.assets.list(), beforePresets = host.presets.list();
  const asset = smallAsset();
  const broken = [
    { ...doc(), v: 2 }, doc([], [{ ...asset, data: "a!b=" }]), doc([], [{ ...asset, data: "Zh==" }]),
    doc([], [{ ...asset, data: Buffer.from("{}").toString("base64") }]), doc([], [asset, asset]),
    doc([{ name: "缺引用", blueprint: { v: 2, replace: { houses: earlier.id } } }], [asset]),
    doc([{ name: "摆放缺引用", blueprint: { v: 2, placements: [{ asset: earlier.id, x: 0, z: 0, yaw: 0, scale: 1 }] } }], [asset]),
    doc([{ name: "错误计划", blueprint: { v: 2, plan: { density: "高" } } }], [asset]),
  ];
  for (const raw of broken) {
    const result = await request(host.bundles, "POST", `${path}/import`, raw);
    assert.equal(result.status, 400, JSON.stringify(result.data));
    assert.deepEqual(host.assets.list(), beforeAssets);
    assert.deepEqual(host.presets.list(), beforePresets);
  }
  const restarted = start(host.storeDir);
  assert.deepEqual(restarted.assets.list(), beforeAssets);
  assert.deepEqual(restarted.presets.list(), beforePresets);
});

test("empty, assets-only and presets-only bundles work over HTTP and native files", async (t) => {
  const origin = await fixture(t), target = await fixture(t);
  const empty = await request(origin.bundles, "GET", path);
  assert.deepEqual(empty.data, doc());
  const importedEmpty = await request(target.bundles, "POST", `${path}/import`, empty.data);
  assert.deepEqual(importedEmpty.data, { ok: true, presets: [], assets: [], warnings: [] });

  const fresh = await request(target.bundles, "POST", `${path}/import`, doc([], [smallAsset()]));
  assert.equal(fresh.status, 200, JSON.stringify(fresh.data));
  assert.deepEqual(fresh.data.presets, []);
  assert.equal(fresh.data.assets[0].triangles, 12);
  assert.deepEqual(fresh.data.assets[0].size, [3, 4, 5]);
  const { data: assetsOnly } = await request(target.bundles, "GET", `${path}?assets=${fresh.data.assets[0].id}`);
  assert.deepEqual(assetsOnly.presets, []);
  assert.equal(assetsOnly.assets.length, 1);

  const name = "𠮷".repeat(40);
  const { preset } = await origin.presets.save(name, { v: 2, plan: { kind: "grid" } });
  const localCatalog = { styles: [], biomes: [], terrains: [], extras: [], fillers: {}, leisure: {}, coasts: [], plans: ["axis"], islands: [] };
  assert.equal((await request(target.blueprints, "PUT", "/api/dsh-planet/catalog", localCatalog)).status, 200);
  assert.ok((await target.presets.save(name, { v: 2 })).ok);
  const file = join(origin.storeDir, "share.dshplanet.json");
  assert.deepEqual(await origin.bundles.exportFile([preset.id], undefined, file), { ok: true, path: file });
  const bytes = await readFile(file, "utf8");
  assert.deepEqual(JSON.parse(bytes).assets, []);
  assert.equal((await origin.bundles.exportFile([], [], file)).ok, false);
  assert.equal(await readFile(file, "utf8"), bytes);
  assert.equal((await origin.bundles.exportFile([], [], "relative.json")).ok, false);
  const imported = await request(target.bundles, "POST", `${path}/import`, { path: file });
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.deepEqual(imported.data.assets, []);
  assert.equal(imported.data.presets[0].name, `${"𠮷".repeat(36)} (2)`);
  assert.match(imported.data.warnings.join("\n"), /grid/);
  assert.equal((await target.bundles.importFile("relative.json")).ok, false);
});

test("wire, file and individual model limits report a 413 without importing anything", async (t) => {
  const host = await fixture(t);
  const oversized = await request(host.bundles, "POST", `${path}/import`, doc(), { "content-length": String(64 * MiB + 1) });
  assert.equal(oversized.status, 413);
  const spacious = join(host.storeDir, "oversized.json");
  await writeFile(spacious, "");
  await truncate(spacious, 64 * MiB + 1);
  assert.equal((await request(host.bundles, "POST", `${path}/import`, { path: spacious })).status, 413);

  const glb = { ...smallAsset(), type: "glb", data: "AAAA".repeat(Math.floor(20 * MiB / 3) + 1) };
  assert.equal((await request(host.bundles, "POST", `${path}/import`, doc([], [glb]))).status, 413);
  assert.deepEqual(host.assets.list(), []);
  assert.deepEqual(host.presets.list(), { presets: [] });
});

test("bundle export and import preserve placements, remove, replace, madeFor and remap placement assets", async (t) => {
  const origin = await fixture(t), target = await fixture(t);
  const neon = await saveModel(origin, blocks("#45e0ff"), "霓虹塔");
  const sakura = await saveModel(origin, blocks("#f6b7cf"), "樱花树");
  const removedPlot = "filler:cyberpunk:neonStorefront:12_-34:1";
  const madeFor = { key: "ws:origin-isle", r: 0.4 };
  const blueprint = {
    v: 2,
    style: { houseStyle: "cyberpunk", biome: "city" },
    placements: [
      { asset: neon.id, x: 0.1, z: -0.05, yaw: 0.7, scale: 1.5 },
      { asset: sakura.id, x: -0.08, z: 0.06, yaw: 0, scale: 1 },
      { builtin: "well", x: 0.02, z: 0.02, yaw: 0, scale: 1 },
    ],
    remove: [removedPlot],
    replace: { houses: neon.id },
  };
  const { preset } = await origin.presets.save("霓虹樱花岛", blueprint, { icon: "neon-city", madeFor });
  assert.ok(preset);

  const exported = await request(origin.bundles, "GET", `${path}?presets=${preset.id}`);
  assert.equal(exported.status, 200, JSON.stringify(exported.data));
  assert.deepEqual(exported.data.presets, [{ name: "霓虹樱花岛", icon: "neon-city", blueprint, madeFor }]);
  assert.deepEqual(new Set(exported.data.assets.map((a) => a.id)), new Set([neon.id, sakura.id]));

  const imported = await request(target.bundles, "POST", `${path}/import`, exported.data);
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.equal(imported.data.assets.length, 2);
  assert.equal(imported.data.presets.length, 1);
  const importedPreset = imported.data.presets[0];
  const localNeon = imported.data.assets.find((a) => a.name === "霓虹塔");
  const localSakura = imported.data.assets.find((a) => a.name === "樱花树");
  assert.ok(localNeon && localSakura);
  assert.notEqual(localNeon.id, neon.id);
  assert.deepEqual(importedPreset.madeFor, madeFor);
  assert.deepEqual(importedPreset.blueprint.remove, [removedPlot]);
  assert.deepEqual(importedPreset.blueprint.replace, { houses: localNeon.id });
  assert.deepEqual(importedPreset.blueprint.placements, [
    { asset: localNeon.id, x: 0.1, z: -0.05, yaw: 0.7, scale: 1.5 },
    { asset: localSakura.id, x: -0.08, z: 0.06, yaw: 0, scale: 1 },
    { builtin: "well", x: 0.02, z: 0.02, yaw: 0, scale: 1 },
  ]);
  // Survives restart on target
  const reopened = start(target.storeDir);
  assert.deepEqual(reopened.presets.list().presets, [importedPreset]);
});

test("export checks the complete base64 wire size before adding the next asset", async () => {
  // Storage reads are replaced only in this size test to avoid writing three 20 MiB fixture files.
  let encodes = 0;
  const bytes = { length: 20 * MiB, toString() { encodes++; return "A".repeat(4 * Math.ceil(this.length / 3)); } };
  const assets = { async readModel(id) { return { asset: { id, name: id, type: "glb", size: [1, 1, 1], triangles: 1 }, bytes }; } };
  const bundles = createBundleHost({ assets, now });
  const result = await request(bundles, "GET", `${path}?assets=first,second,third`);
  assert.equal(result.status, 413);
  assert.equal(encodes, 2);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAssetHost } from "../lib/host-assets.js";
import { createAssetUsageLookup } from "../lib/host-asset-usage.js";
import { createBlueprintHost } from "../lib/host-blueprints.js";
import { createDraftHost } from "../lib/host-drafts.js";
import { createPresetHost } from "../lib/host-presets.js";

const path = "/api/dsh-planet/assets";
const renamePath = `${path}/rename`;
const tagsPath = `${path}/tags`;
const deletePath = `${path}/delete`;
const defaultBlueprint = { v: 2 };

function request(host, endpoint, method = "GET", data) {
  const url = new URL(endpoint, "http://localhost");
  const route = host.routes.find((route) => route.path === url.pathname && route.methods.includes(method));
  assert.ok(route, `${method} ${url.pathname}`);
  return route.fetch(new Request(url, { method, body: typeof data === "string" ? data : JSON.stringify(data) }));
}

async function json(host, endpoint, method, data) {
  const response = await request(host, endpoint, method, data);
  return { status: response.status, data: await response.json() };
}

function start(storeDir, beforeAssetIds) {
  let lookup = () => [];
  const now = () => 12_345;
  const assets = createAssetHost(storeDir, {
    now, usedBy: (id) => lookup(id),
    withReferenceLock: (task) => presets.withReferenceLock(() => drafts.withReferenceLock(() => blueprints.withReferenceLock(task))),
  });
  const blueprints = createBlueprintHost(storeDir, {
    now, assetIds: beforeAssetIds ? async () => { await beforeAssetIds(); return assets.ids(); } : assets.ids,
    blockedIds: assets.blockedIds,
  });
  const drafts = createDraftHost(storeDir, blueprints, { now });
  const presets = createPresetHost(storeDir, blueprints, { now });
  lookup = createAssetUsageLookup(blueprints, drafts, presets);
  return { assets, blueprints, drafts, presets };
}

async function fixture(t, beforeAssetIds) {
  const directory = await mkdtemp(join(tmpdir(), "planet-asset-management-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const storeDir = join(directory, "store");
  const hosts = start(storeDir, beforeAssetIds);
  async function importModel(name, color = "#a34f7d") {
    const source = join(directory, `${name}.json`);
    await writeFile(source, JSON.stringify({ parts: [{ shape: "box", size: [3, 4, 5], color }] }));
    const imported = await json(hosts.assets, `${path}/import`, "POST", { path: source, name });
    assert.equal(imported.status, 200, JSON.stringify(imported.data));
    const { asset } = imported.data;
    const folder = join(storeDir, "assets", asset.id);
    return { asset, folder, meta: join(folder, "asset.json"), model: join(folder, "model.json") };
  }
  return { ...hosts, importModel, reopen: () => start(storeDir) };
}

async function indexed(assets, id) {
  const result = await json(assets, path);
  assert.equal(result.status, 200);
  return result.data.assets.find((entry) => entry.id === id);
}

test("rename and tags validate Unicode lengths, normalize the tag list and survive restart", async (t) => {
  const { assets, importModel, reopen } = await fixture(t);
  const { asset, meta, model } = await importModel("原名");
  assert.equal((await json(assets, `${path}/ai`, "POST", { id: asset.id, ai: false })).status, 200);
  const beforeModel = await readFile(model);
  const beforeMeta = JSON.parse(await readFile(meta, "utf8"));
  const name = "𠮷".repeat(60);
  const longestTag = "𠮷".repeat(20);
  const tags = ["夜景", longestTag, "港口", "城墙", "喷泉", "石桥", "灯箱", "庭院"];

  const updates = await Promise.all([
    json(assets, renamePath, "POST", { id: asset.id, name: `  ${name}\t` }),
    json(assets, tagsPath, "POST", { id: asset.id, tags: [" 夜景 ", "", "夜景", ...tags.slice(1), " \t "] }),
  ]);
  for (const result of updates) {
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.ok, true);
    assert.equal(result.data.asset.id, asset.id);
  }
  const expected = await indexed(assets, asset.id);
  assert.equal(expected.name, name);
  assert.deepEqual(expected.tags, tags);
  assert.equal(expected.ai, false);
  const updatedMeta = JSON.parse(await readFile(meta, "utf8"));
  assert.deepEqual(updatedMeta, { ...beforeMeta, name, tags });
  assert.deepEqual(await readFile(model), beforeModel);
  assert.deepEqual(Buffer.from(await (await request(assets, asset.url)).arrayBuffer()), beforeModel);

  const restarted = reopen();
  assert.deepEqual(await indexed(restarted.assets, asset.id), expected);
  const oneCodePoint = await json(restarted.assets, renamePath, "POST", { id: asset.id, name: "  灯  " });
  assert.equal(oneCodePoint.status, 200);
  assert.deepEqual((await indexed(restarted.assets, asset.id)).tags, tags);
  assert.equal((await indexed(restarted.assets, asset.id)).name, "灯");
  assert.equal((await json(restarted.assets, tagsPath, "POST", { id: asset.id, tags: [] })).status, 200);
  assert.deepEqual((await indexed(reopen().assets, asset.id)).tags, []);
});

test("invalid metadata cannot overwrite an asset, and legacy model metadata gets default tags and AI access", async (t) => {
  const { importModel, reopen } = await fixture(t);
  const { asset, meta } = await importModel("旧模型");
  const { tags: _tags, ai: _ai, ...old } = JSON.parse(await readFile(meta, "utf8"));
  const legacy = JSON.stringify(old);
  await writeFile(meta, legacy);
  const current = reopen().assets;
  const visible = await indexed(current, asset.id);
  assert.deepEqual(visible.tags, []);
  assert.equal(visible.ai, true);
  assert.equal(await readFile(meta, "utf8"), legacy);

  for (const [endpoint, field, input] of [
    [renamePath, "name", "\t\n"], [renamePath, "name", "𠮷".repeat(61)], [renamePath, "name", 123],
    [tagsPath, "tags", "灯"], [tagsPath, "tags", ["灯", 123]], [tagsPath, "tags", ["𠮷".repeat(21)]],
    [tagsPath, "tags", Array.from({ length: 9 }, (_, i) => `标签 ${i}`)],
  ]) {
    const invalid = await json(current, endpoint, "POST", { id: asset.id, [field]: input });
    assert.equal(invalid.status, 400, JSON.stringify(invalid.data));
    assert.equal(invalid.data.ok, false);
  }
  assert.equal((await json(current, renamePath, "POST", { id: "unknown", name: "灯" })).status, 404);
  assert.deepEqual(await indexed(current, asset.id), visible);
  assert.equal(await readFile(meta, "utf8"), legacy);
});

test("failed metadata replacement leaves the indexed model and original bytes available for retry", async (t) => {
  const { assets, importModel, reopen } = await fixture(t);
  const { asset, meta, model, folder } = await importModel("灯箱");
  const before = await indexed(assets, asset.id);
  const previousMeta = await readFile(meta), previousModel = await readFile(model);
  const backup = join(folder, "asset.saved.json");
  await rename(meta, backup);
  await mkdir(meta);
  const update = { id: asset.id, name: "夜灯" };
  const failed = await json(assets, renamePath, "POST", update);
  assert.equal(failed.status, 500, JSON.stringify(failed.data));
  assert.equal(failed.data.ok, false);
  assert.deepEqual(await indexed(assets, asset.id), before);
  assert.deepEqual(await readFile(backup), previousMeta);
  assert.deepEqual(await readFile(model), previousModel);

  await rmdir(meta);
  await rename(backup, meta);
  assert.equal((await json(assets, renamePath, "POST", update)).status, 200);
  assert.equal((await indexed(reopen().assets, asset.id)).name, "夜灯");
});

const placement = (id) => ({ asset: id, x: 0, z: 0, yaw: 0, scale: 1 });

test("reference owners appear once across live blueprints, drafts and presets, and force only deletes the model", async (t) => {
  const { assets, blueprints, drafts, presets, importModel, reopen } = await fixture(t);
  const { asset, folder } = await importModel("被引用的模型");
  const { id } = asset;
  const houses = { replace: { houses: id } }, fillers = { replace: { fillers: { paifang: id } } };
  const placed = { placements: [placement(id)] }, landmark = { landmark: id };
  const mixed = { v: 2, ...placed, ...landmark, replace: { ...houses.replace, ...fillers.replace } };
  const live = new Map([["ws:placed", placed], ["ws:houses", houses], ["ws:filler", fillers], ["ws:landmark", landmark], ["ws:mixed", mixed]]);
  for (const [key, patch] of live) assert.ok((await blueprints.apply(key, { v: 2, ...patch })).ok, key);
  assert.ok((await blueprints.apply("ws:old-version", mixed)).ok);
  assert.ok((await blueprints.apply("ws:old-version", defaultBlueprint)).ok);
  assert.ok((await drafts.put("ws:active-draft", mixed, { by: "agent:builder" })).ok);
  assert.ok((await drafts.put("ws:discarded-draft", mixed)).ok);
  assert.ok((await drafts.discard("ws:discarded-draft")).ok);
  const saved = await presets.save("港口", { v: 2, ...landmark, replace: mixed.replace });
  assert.ok(saved.ok, JSON.stringify(saved));
  const titles = { "ws:landmark": "地标岛", "ws:active-draft": "待采用的岛" };
  const catalog = { styles: [], biomes: [], terrains: [], extras: [], fillers: {}, leisure: {}, coasts: [], plans: [],
    islands: Object.entries(titles).map(([key, title]) => ({ key, title, kind: "workspace", style: null, level: 1, size: 1 })) };
  assert.equal((await json(blueprints, "/api/dsh-planet/catalog", "PUT", catalog)).status, 200);

  const expectedOwners = [
    ...[...live.keys()].sort().map((key) => ({ kind: "island", key, name: titles[key] ?? key })),
    { kind: "draft", key: "ws:active-draft", name: titles["ws:active-draft"] },
    { kind: "preset", id: saved.preset.id, name: "港口" },
  ];
  const row = await indexed(assets, id);
  const refused = await json(assets, deletePath, "POST", { id });
  assert.equal(refused.status, 409, JSON.stringify(refused.data));
  assert.equal(refused.data.ok, false);
  assert.equal(refused.data.code, "in_use");
  assert.deepEqual(refused.data.usedBy, expectedOwners);
  assert.deepEqual(await indexed(assets, id), row);
  assert.equal((await json(assets, deletePath, "POST", { id, force: "true" })).status, 400);

  const keys = [...live.keys(), "ws:old-version"];
  const cachedBlueprints = keys.map((key) => blueprints.get(key));
  const cachedDrafts = drafts.list(), cachedPresets = presets.list();
  const removed = await json(assets, deletePath, "POST", { id, force: true });
  assert.equal(removed.status, 200, JSON.stringify(removed.data));
  assert.equal(removed.data.ok, true);
  assert.deepEqual(removed.data.usedBy, expectedOwners);
  assert.equal(await indexed(assets, id), undefined);
  assert.equal((await request(assets, asset.url)).status, 404);
  await assert.rejects(stat(folder), { code: "ENOENT" });
  const restarted = reopen();
  assert.equal(await indexed(restarted.assets, id), undefined);
  assert.deepEqual(keys.map((key) => restarted.blueprints.get(key)), cachedBlueprints);
  assert.deepEqual(restarted.drafts.list(), cachedDrafts);
  assert.deepEqual(restarted.presets.list(), cachedPresets);
});

test("old blueprint history and finished drafts do not prevent deleting an unused model", async (t) => {
  const { assets, blueprints, drafts, importModel } = await fixture(t);
  const { asset, model } = await importModel("不用的模型");
  const key = "ws:finished";
  const former = { v: 2, placements: [placement(asset.id)] };
  assert.ok((await blueprints.apply(key, former)).ok);
  assert.ok((await blueprints.apply(key, defaultBlueprint)).ok);
  assert.ok((await drafts.put(key, former)).ok);
  assert.ok((await drafts.discard(key)).ok);
  assert.equal((await indexed(assets, asset.id)).id, asset.id);
  const deleted = await json(assets, deletePath, "POST", { id: asset.id, force: false });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
  assert.deepEqual(deleted.data, { ok: true, usedBy: [] });
  await assert.rejects(stat(model), { code: "ENOENT" });
  assert.equal((await json(assets, deletePath, "POST", { id: asset.id })).status, 404);
  assert.equal(blueprints.get(key).history[0].blueprint.placements[0].asset, asset.id);
  assert.equal(drafts.status(key).outcome.outcome, "discarded");
});

test("deleting waits for an in-flight island edit, then reports its newly committed reference", async (t) => {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const { assets, blueprints, importModel } = await fixture(t, async () => { entered.resolve(); await release.promise; });
  const { asset } = await importModel("排队的路灯");
  const key = "ws:queued";
  const edit = blueprints.apply(key, { v: 2, landmark: asset.id });
  await entered.promise;
  const deletion = assets.remove(asset.id);
  await new Promise(resolve => setImmediate(resolve));
  release.resolve();
  assert.ok((await edit).ok);
  const blocked = await deletion;
  assert.equal(blocked.code, "in_use");
  assert.deepEqual(blocked.usedBy, [{ kind: "island", key, name: key }]);
  assert.ok(assets.ids().has(asset.id));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAssetHost } from "../lib/host-assets.js";

const assetsPath = "/api/dsh-planet/assets";
const aiPath = `${assetsPath}/ai`;

function request(host, endpoint, method = "GET", body) {
  const url = new URL(endpoint, "http://localhost");
  const route = host.routes.find((item) => item.path === url.pathname && item.methods.includes(method));
  assert.ok(route, `${method} ${url.pathname}`);
  return route.fetch(new Request(url, { method, body: typeof body === "string" ? body : JSON.stringify(body) }));
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "planet-asset-ai-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, "state");
  const source = join(root, "灯箱.json");
  await writeFile(source, JSON.stringify({ parts: [{ shape: "box", size: [2, 3, 4], color: "#3388dd" }] }), "utf8");
  const start = () => createAssetHost(store, { now: () => 1234 });
  const host = start();
  const response = await request(host, `${assetsPath}/import`, "POST", { path: source, name: "灯箱" });
  const imported = await response.json();
  assert.equal(response.status, 200, JSON.stringify(imported));
  const { asset } = imported;
  const dir = join(store, "assets", asset.id);
  const metaUrl = new URL(asset.url, "http://localhost");
  metaUrl.searchParams.set("path", "asset.json");
  return { host, start, asset, metaUrl, metadata: join(dir, "asset.json"), model: join(dir, "model.json") };
}

async function modelIndex(host) {
  const { assets } = await (await request(host, assetsPath)).json();
  return assets;
}

test("new imports persist ai on and legacy metadata with no preference still reads as enabled", async (t) => {
  const { host, start, asset, metadata, metaUrl } = await fixture(t);
  assert.equal(asset.ai, true);
  assert.equal(JSON.parse(await readFile(metadata, "utf8")).ai, true);
  assert.deepEqual(await modelIndex(host), [asset]);
  assert.deepEqual(host.blockedIds(), new Set());

  const { ai, ...legacy } = { ...asset, importedFrom: "旧记录保留的元数据" };
  await writeFile(metadata, JSON.stringify(legacy), "utf8");
  const restarted = start();
  assert.deepEqual(await modelIndex(restarted), [asset]);
  const legacyFile = await request(restarted, metaUrl);
  assert.equal(legacyFile.status, 200);
  assert.deepEqual(await legacyFile.json(), { ...legacy, ai: true });
  assert.deepEqual(restarted.blockedIds(), new Set());

  assert.deepEqual(await restarted.setAi(asset.id, false), { ok: true });
  assert.deepEqual(JSON.parse(await readFile(metadata, "utf8")), { ...legacy, ai: false });
  assert.deepEqual(start().blockedIds(), new Set([asset.id]));
});

test("asset access updates reject invalid input and serialize durably without changing model bytes", async (t) => {
  const { host, start, asset, metadata, metaUrl, model } = await fixture(t);
  const before = await readFile(model);
  for (const requestBody of [{ id: asset.id, ai: "false" }, { id: asset.id, ai: 0 }, { id: asset.id }, { ai: true }, "{"]) {
    const response = await request(host, aiPath, "POST", requestBody);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).ok, false);
  }
  assert.equal((await request(host, aiPath, "POST", { id: "unknown-asset", ai: false })).status, 404);
  assert.deepEqual(await modelIndex(host), [asset]);

  const disabled = await request(host, aiPath, "POST", { id: asset.id, ai: false });
  assert.equal(disabled.status, 200);
  assert.deepEqual(await disabled.json(), { ok: true });
  const expected = { ...asset, ai: false };
  assert.deepEqual(await modelIndex(host), [expected]);
  assert.deepEqual(await (await request(host, metaUrl)).json(), expected);
  assert.deepEqual(JSON.parse(await readFile(metadata, "utf8")), expected);
  assert.deepEqual(host.blockedIds(), new Set([asset.id]));
  assert.deepEqual(host.ids(), new Set([asset.id]));
  assert.deepEqual(Buffer.from(await (await request(host, asset.url)).arrayBuffer()), before);

  const reopened = start();
  assert.deepEqual(await modelIndex(reopened), [expected]);
  assert.deepEqual(reopened.blockedIds(), new Set([asset.id]));
  assert.deepEqual(await Promise.all([reopened.setAi(asset.id, true), reopened.setAi(asset.id, false)]), [{ ok: true }, { ok: true }]);
  assert.deepEqual(reopened.blockedIds(), new Set([asset.id]));
  assert.deepEqual(start().blockedIds(), new Set([asset.id]));
  assert.deepEqual(await reopened.setAi(asset.id, true), { ok: true });
  assert.deepEqual(start().blockedIds(), new Set());
  assert.deepEqual(await readFile(model), before);
});

test("a failed metadata update keeps the last good preference and can be retried", async (t) => {
  const { host, start, asset, metadata, model } = await fixture(t);
  const before = await readFile(metadata, "utf8");
  const modelBefore = await readFile(model);
  const backup = `${metadata}.backup`;
  await rename(metadata, backup);
  await mkdir(metadata);

  const result = await request(host, aiPath, "POST", { id: asset.id, ai: false });
  assert.equal(result.status, 500);
  assert.equal((await result.json()).ok, false);
  assert.deepEqual(await modelIndex(host), [asset]);
  assert.deepEqual(host.blockedIds(), new Set());
  assert.equal(await readFile(backup, "utf8"), before);

  await rmdir(metadata);
  await rename(backup, metadata);
  assert.deepEqual(await host.setAi(asset.id, false), { ok: true });
  assert.deepEqual(await modelIndex(start()), [{ ...asset, ai: false }]);
  assert.deepEqual(await readFile(model), modelBefore);
});

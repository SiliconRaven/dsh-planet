import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAssetHost } from "../lib/host-assets.js";

const box = { shape: "box", size: [4, 6, 8] };
const asBlocks = (parts) => Buffer.from(JSON.stringify({ parts }));
const model = asBlocks([box]);
const row = (id, bytes, type = "blocks", name = id) => ({ id, name, type, bytes });

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "planet-asset-bundle-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, "state"), library = join(store, "assets"), source = join(root, "model.json");
  await writeFile(source, model);
  const start = () => createAssetHost(store, { now: () => 4321 });
  return { host: start(), start, library, source };
}

async function persistFixture(library, fresh) {
  for (const { asset, filename, bytes } of fresh) {
    const dir = join(library, asset.id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, filename), bytes);
    await writeFile(join(dir, "asset.json"), JSON.stringify(asset));
  }
}

test("bundle staging matches canonical blocks and exact GLB bytes and preserves existing local access", async (t) => {
  const { host, start, library, source } = await fixture(t);
  const imported = await host.import(source, "本地禁用的模型");
  assert.equal(imported.ok, true);
  const oldId = imported.asset.id;
  assert.deepEqual(await host.setAi(oldId, false), { ok: true });
  const local = start();
  const diskBefore = await readFile(join(library, oldId, "asset.json"), "utf8");
  const { bytes: canonical, asset: existing } = await local.readModel(oldId);
  assert.equal(existing.ai, false);
  assert.notDeepEqual(canonical, model, "the saved block model contains normalized part defaults");

  const glb = await readFile(new URL("../dev/test-packs/test-blocks/model.glb", import.meta.url));
  let staged;
  const result = await local.withBundleAssets([
    row("source/one", Buffer.from(`\uFEFF\n${model} \n`), "blocks", "包中的副本"),
    row("source/two", glb, "glb", " 包内\t模型 "),
    row("source/three", Buffer.from(glb), "glb", "另一个名称"),
    row("source/four", canonical),
  ], "agent:test", async ({ mapping, assets, fresh }) => {
    assert.deepEqual(await readdir(library), [oldId]);
    assert.equal(fresh.length, 1);
    staged = fresh[0];
    assert.equal(staged.filename, "model.glb");
    assert.deepEqual(staged.bytes, glb);
    assert.deepEqual([staged.asset.name, staged.asset.ai, staged.asset.by], ["包内 模型", true, "agent:test"]);
    const newId = staged.asset.id;
    assert.deepEqual(mapping, new Map([["source/one", oldId], ["source/two", newId], ["source/three", newId], ["source/four", oldId]]));
    assert.deepEqual(assets, [existing, staged.asset, staged.asset, existing]);

    await persistFixture(library, fresh);
    assert.deepEqual(local.ids(), new Set([oldId]), "assets are hidden until the transaction completes");
    await assert.rejects(local.readModel(newId), { code: "not_found" });
    return { ok: true, bundleComplete: true };
  });
  assert.deepEqual(result, { ok: true, bundleComplete: true });
  assert.deepEqual(local.ids(), new Set([oldId, staged.asset.id]));
  assert.deepEqual(await local.readModel(staged.asset.id), { asset: staged.asset, bytes: glb });
  assert.deepEqual(start().blockedIds(), new Set([oldId]));
  assert.equal(await readFile(join(library, oldId, "asset.json"), "utf8"), diskBefore);
});

test("validation failures and unsuccessful persistence leave the asset index and files alone", async (t) => {
  const { host, library } = await fixture(t);
  let unexpectedSaves = 0;
  const neverPersist = async () => { unexpectedSaves++; return { ok: true }; };
  const oversized = Buffer.concat([model, Buffer.alloc(2 * 1024 * 1024, 0x20)]);
  for (const bad of [row("extra", oversized), row("extra", asBlocks(Array(2_001).fill(box)))]) {
    const result = await host.withBundleAssets([row("first", model), bad], "user", neverPersist);
    assert.equal(result.ok, false);
    assert.equal(result.code, "too_large");
    assert.ok(result.errors.length);
  }
  const invalid = await host.withBundleAssets([row("bad", Buffer.from("not a model"), "glb")], "user", neverPersist);
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.length);
  assert.equal(unexpectedSaves, 0);

  const candidates = [row("valid", model)];
  const declined = { ok: false, code: "conflict", errors: ["preset not saved"] };
  assert.deepEqual(await host.withBundleAssets(candidates, "user", async ({ fresh }) => {
    assert.equal(fresh.length, 1);
    return declined;
  }), declined);
  const thrown = await host.withBundleAssets(candidates, "user", async () => { throw new Error("storage failure"); });
  assert.equal(thrown.ok, false);
  assert.equal(thrown.code, "storage_error");
  assert.deepEqual(host.ids(), new Set());
  await assert.rejects(readdir(library), { code: "ENOENT" });
});

test("bundle import sees concurrent direct imports and unwinds on a missing indexed file", async (t) => {
  const { host, library, source } = await fixture(t);
  let reused;
  const direct = host.import(source, "普通导入");
  const bundle = host.withBundleAssets([row("shared", model)], "user", async ({ mapping, fresh }) => {
    assert.deepEqual(fresh, []);
    reused = mapping.get("shared");
    return { ok: true };
  });
  const [imported, bundled] = await Promise.all([direct, bundle]);
  assert.equal(imported.ok, true);
  assert.equal(bundled.ok, true);
  assert.equal(reused, imported.asset.id);
  assert.deepEqual(host.ids(), new Set([reused]));

  const path = join(library, reused, "model.json"), backup = `${path}.backup`;
  await rename(path, backup);
  await assert.rejects(host.readModel(reused), { code: "ENOENT" });
  const missing = await host.withBundleAssets([row("shared", model)], "user", async () => ({ ok: true }));
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "storage_error");
  assert.deepEqual(host.ids(), new Set([reused]));

  await rename(backup, path);
  const retry = await host.withBundleAssets([row("shared", model)], "user", async ({ mapping, fresh }) => {
    assert.deepEqual(fresh, []);
    return { ok: true, id: mapping.get("shared") };
  });
  assert.deepEqual(retry, { ok: true, id: reused });
});

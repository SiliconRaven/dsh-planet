import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { persistBundleImport, recoverBundleImport } from "../lib/host-bundle-transaction.js";

const oldId = "asset-11111111-1111-4111-8111-111111111111";
const firstId = "asset-22222222-2222-4222-8222-222222222222";
const secondId = "asset-33333333-3333-4333-8333-333333333333";
const token = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const foreignToken = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const manifestFile = "manifest.json";
const decisionFile = "decision.json";
const ownerFile = ".bundle-owner";
const presetsFile = "presets.json";

function assetRow(id, name, color) {
  return {
    asset: { id, name, type: "blocks", size: [2, 3, 4], triangles: 12, by: "user", at: 10, ai: true },
    filename: "model.json",
    bytes: Buffer.from(JSON.stringify({ parts: [{ shape: "box", size: [2, 3, 4], color }] })),
  };
}

const old = assetRow(oldId, "原有模型", "#808080");
const first = assetRow(firstId, "本次第一个", "#406088");
const second = assetRow(secondId, "本次第二个", "#eec060");
const originalPresets = [{ id: "old", name: "原有预设", blueprint: { v: 2 }, at: 1, by: "user", icon: null }];
const newPresets = [...originalPresets, { id: "new", name: "新预设", blueprint: { v: 2 }, at: 10, by: "user", icon: null }];

async function putAsset(parent, { asset, filename, bytes }, owner) {
  const dir = join(parent, asset.id);
  await mkdir(dir);
  await writeFile(join(dir, "asset.json"), JSON.stringify(asset), "utf8");
  await writeFile(join(dir, filename), bytes);
  if (owner !== undefined) await writeFile(join(dir, ownerFile), owner, "utf8");
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "planet-bundle-transaction-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const assets = join(root, "assets"), journal = join(root, ".bundle-import"), presets = join(root, presetsFile);
  await mkdir(assets);
  await putAsset(assets, old);
  const previous = `${JSON.stringify({ presets: originalPresets }, null, 2)}\n`;
  await writeFile(presets, previous, "utf8");
  return { root, assets, journal, presets, previous };
}

async function journalBeforeDecision(f, ids) {
  await mkdir(f.journal);
  await writeFile(join(f.journal, manifestFile), JSON.stringify({ v: 1, token, ids }), "utf8");
  await writeFile(join(f.journal, decisionFile), JSON.stringify({ presets: newPresets }), "utf8");
}

async function assertAsset(assets, row, owner) {
  const dir = join(assets, row.asset.id);
  assert.deepEqual(JSON.parse(await readFile(join(dir, "asset.json"), "utf8")), row.asset);
  assert.deepEqual(await readFile(join(dir, row.filename)), row.bytes);
  const files = ["asset.json", row.filename];
  if (owner !== undefined) {
    files.push(ownerFile);
    assert.equal(await readFile(join(dir, ownerFile), "utf8"), owner);
  }
  assert.deepEqual((await readdir(dir)).sort(), files.sort());
}

async function assertCleanRoot(root) {
  assert.deepEqual((await readdir(root)).sort(), ["assets", presetsFile]);
}

test("a bundle publishes models and presets through one decision and cleans its owner markers", async (t) => {
  const f = await fixture(t);
  await persistBundleImport(f.root, [first, second], newPresets);
  assert.deepEqual(JSON.parse(await readFile(f.presets, "utf8")), { presets: newPresets });
  assert.deepEqual((await readdir(f.assets)).sort(), [oldId, firstId, secondId]);
  for (const row of [old, first, second]) await assertAsset(f.assets, row);
  await assertCleanRoot(f.root);
});

test("a second model destination conflict retracts the earlier model and preserves the old library", async (t) => {
  const f = await fixture(t);
  const collision = assetRow(oldId, "同 ID 待导入", "#ffffff");
  await assert.rejects(persistBundleImport(f.root, [first, collision], newPresets));
  assert.equal(await readFile(f.presets, "utf8"), f.previous);
  assert.deepEqual(await readdir(f.assets), [oldId]);
  await assertAsset(f.assets, old);
  await assertCleanRoot(f.root);
});

test("startup before the decision rename rolls back only directories owned by the import", async (t) => {
  const f = await fixture(t);
  await journalBeforeDecision(f, [firstId, secondId]);
  await putAsset(f.assets, first, token);
  await putAsset(f.journal, second, token);

  assert.deepEqual(recoverBundleImport(f.root), { ok: true });
  assert.equal(await readFile(f.presets, "utf8"), f.previous);
  assert.deepEqual(await readdir(f.assets), [oldId]);
  await assertAsset(f.assets, old);
  await assertCleanRoot(f.root);
});

test("startup after the preset decision rename keeps both models and removes pending cleanup state", async (t) => {
  const f = await fixture(t);
  await journalBeforeDecision(f, [firstId, secondId]);
  await putAsset(f.assets, first, token);
  await putAsset(f.assets, second, token);
  await rename(join(f.journal, decisionFile), f.presets);

  assert.deepEqual(recoverBundleImport(f.root), { ok: true });
  assert.deepEqual(JSON.parse(await readFile(f.presets, "utf8")), { presets: newPresets });
  assert.deepEqual((await readdir(f.assets)).sort(), [oldId, firstId, secondId]);
  for (const row of [old, first, second]) await assertAsset(f.assets, row);
  await assertCleanRoot(f.root);
});

test("conflicting staged and live copies keep their journal for recovery", async (t) => {
  const f = await fixture(t);
  await journalBeforeDecision(f, [firstId]);
  await putAsset(f.assets, first, token);
  await putAsset(f.journal, first, token);
  assert.deepEqual(recoverBundleImport(f.root), { ok: false, unpublished: true });
  await assertAsset(f.assets, first, token);
  await assertAsset(f.journal, first, token);
  await assertAsset(f.assets, old);
  assert.equal(await readFile(f.presets, "utf8"), f.previous);
});

test("a malformed or foreign journal is preserved without moving unrelated model directories", async (t) => {
  const f = await fixture(t);
  await putAsset(f.assets, first, foreignToken);
  await journalBeforeDecision(f, [firstId, "invalid-id"]);
  const path = join(f.journal, manifestFile);

  for (const ids of [[firstId, "invalid-id"], [firstId]]) {
    const manifest = JSON.stringify({ v: 1, token, ids });
    await writeFile(path, manifest, "utf8");
    assert.deepEqual(recoverBundleImport(f.root), { ok: false, unpublished: true });
    assert.equal(await readFile(path, "utf8"), manifest);
    assert.deepEqual((await readdir(f.journal)).sort(), [decisionFile, manifestFile]);
    assert.deepEqual((await readdir(f.assets)).sort(), [oldId, firstId]);
    await assertAsset(f.assets, old);
    await assertAsset(f.assets, first, foreignToken);
    assert.equal(await readFile(f.presets, "utf8"), f.previous);
  }
});

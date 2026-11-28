import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { createAssetHost, inspectBlocks } from "../lib/host-assets.js";
import { inspectGlb } from "../lib/host-glb.js";

const BOX = { shape: "box", size: [2, 4, 6] };
const SPHERE = { shape: "sphere", size: [1, 1, 1] };

function glbChunk(type, data, pad) {
  const length = Math.ceil(data.length / 4) * 4;
  const chunk = Buffer.alloc(8 + length, pad);
  chunk.writeUInt32LE(length, 0);
  chunk.writeUInt32LE(type, 4);
  data.copy(chunk, 8);
  return chunk;
}

function triangleGlb({ positions = [0, 0, 0, 2, 0, 0, 0, 3, 1], triangles = 1, edit } = {}) {
  const vertices = Buffer.alloc(positions.length * 4);
  positions.forEach((value, i) => vertices.writeFloatLE(value, i * 4));
  const doc = {
    asset: { version: "2.0" },
    buffers: [{ byteLength: vertices.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: vertices.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }], scene: 0,
  };
  let bin = vertices;
  if (triangles > 1) {
    const indices = Buffer.alloc(triangles * 3);
    for (let i = 0; i < indices.length; i += 3) {
      indices[i + 1] = 1;
      indices[i + 2] = 2;
    }
    doc.buffers[0].byteLength += indices.length;
    doc.bufferViews.push({ buffer: 0, byteOffset: vertices.length, byteLength: indices.length });
    doc.accessors.push({ bufferView: 1, componentType: 5121, count: indices.length, type: "SCALAR" });
    doc.meshes[0].primitives[0].indices = 1;
    bin = Buffer.concat([vertices, indices]);
  }
  edit?.(doc);
  const jsonChunk = glbChunk(0x4e4f534a, Buffer.from(JSON.stringify(doc)), 0x20);
  const binChunk = glbChunk(0x004e4942, bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + jsonChunk.length + binChunk.length, 8);
  return Buffer.concat([header, jsonChunk, binChunk]);
}

function near(actual, expected) {
  assert.equal(actual.length, expected.length);
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-10, `${actual} != ${expected}`));
}

test("block dimensions apply XYZ Euler rotation and translation in model millimetres", () => {
  const info = inspectBlocks({ parts: [
    { ...BOX, pos: [1, 0, 0], rot: [Math.PI / 2, 0, Math.PI / 2] },
    { shape: "box", size: [2, 2, 2], pos: [5, 4, -3], color: "#123abc", mat: "glow" },
  ] });
  near(info.size, [7, 8, 5]);
  assert.equal(info.triangles, 24);
  assert.equal(info.model.parts[0].color, "#ffffff");
  assert.equal(info.model.parts[0].mat, "toon");
  assert.deepEqual(info.model.parts[1].rot, [0, 0, 0]);
  assert.equal(info.model.parts[1].mat, "glow");
});

test("blocks enforce part count, triangle count, and finite geometry", () => {
  assert.equal(inspectBlocks({ parts: Array(2_000).fill(BOX) }).triangles, 24_000);
  assert.throws(() => inspectBlocks({ parts: Array(2_001).fill(BOX) }), /2000/);
  const nearBudget = [...Array(1_190).fill(SPHERE), ...Array(6).fill(BOX)];
  assert.equal(inspectBlocks({ parts: nearBudget }).triangles, 199_992);
  assert.throws(() => inspectBlocks({ parts: [...nearBudget, BOX] }), /20 万/);
  assert.throws(() => inspectBlocks({ parts: [{ ...BOX, pos: [0, NaN, 0] }] }), /无效/);
});

test("GLB dimensions apply scene transforms and convert metres to model millimetres", () => {
  const data = triangleGlb({ edit(doc) {
    doc.nodes[0].scale = [2, 3, 4];
    doc.nodes[0].translation = [3, -2, 4];
    doc.nodes.push({ children: [0], scale: [1, 1, 2] });
    doc.scenes[0].nodes = [1];
  } });
  assert.deepEqual(inspectGlb(data), { size: [20, 45, 40], triangles: 1 });
});

test("GLB rejects truncated chunks, invalid buffer ranges, non-finite attributes, and external resources", () => {
  const truncated = triangleGlb();
  assert.throws(() => inspectGlb(truncated.subarray(0, -1)), /长度/);
  truncated.writeUInt32LE(truncated.length, 12);
  assert.throws(() => inspectGlb(truncated), /长度/);
  assert.throws(() => inspectGlb(triangleGlb({ edit(doc) { doc.bufferViews[0].byteLength++; } })), /缓冲区/);
  assert.throws(() => inspectGlb(triangleGlb({ positions: [NaN, 0, 0, 2, 0, 0, 0, 3, 1] })), /NaN/);
  assert.throws(() => inspectGlb(triangleGlb({ edit(doc) { doc.images = [{ uri: "texture.png" }]; } })), /外部文件/);
});

test("GLB draw budgets count indexed triangles and GPU instances", () => {
  assert.equal(inspectGlb(triangleGlb({ triangles: 200_000 })).triangles, 200_000);
  assert.throws(() => inspectGlb(triangleGlb({ triangles: 200_001 })), /20 万/);
  const instanced = (triangles) => triangleGlb({ triangles, edit(doc) {
    const extension = "EXT_mesh_gpu_instancing";
    doc.extensionsUsed = [extension];
    doc.extensionsRequired = [extension];
    doc.nodes[0].extensions = { [extension]: { attributes: { TRANSLATION: doc.accessors.length } } };
    doc.accessors.push({ componentType: 5126, count: 2, type: "VEC3" });
  } });
  assert.equal(inspectGlb(instanced(2)).triangles, 4);
  assert.throws(() => inspectGlb(instanced(100_001)), /实例.*20 万/);
});

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "planet-blueprint-assets-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = join(root, "state");
  const blocksPath = join(root, "模型.json");
  const glbPath = join(root, "model.glb");
  const glb = triangleGlb();
  await Promise.all([
    writeFile(blocksPath, JSON.stringify({ parts: [BOX] })),
    writeFile(glbPath, glb),
  ]);
  const host = createAssetHost(store, { now: () => 12_345 });
  return { root, store, blocksPath, glbPath, glb, host };
}

function request(host, path, method = "GET", body) {
  const url = new URL(path, "http://localhost");
  const route = host.routes.find((item) => item.path === url.pathname && item.methods.includes(method));
  assert.ok(route, `${method} ${url.pathname}`);
  return route.fetch(new Request(url, { method, body }));
}

const listPath = "/api/dsh-planet/assets";
const importPath = `${listPath}/import`;

test("parallel host and route imports publish complete assets, preserve model bytes, and survive restart", async (t) => {
  const { store, host, blocksPath, glbPath, glb } = await fixture(t);
  assert.deepEqual(await (await request(host, listPath)).json(), { assets: [] });
  const [blocks, glbResponse] = await Promise.all([
    host.import(blocksPath, "  Block\n model ", "  Test editor "),
    request(host, importPath, "POST", JSON.stringify({ path: glbPath, name: "GLB model" })),
  ]);
  assert.equal(glbResponse.status, 200);
  const importedGlb = await glbResponse.json();
  assert.ok(blocks.ok, JSON.stringify(blocks));
  assert.ok(importedGlb.ok, JSON.stringify(importedGlb));
  const a = blocks.asset, b = importedGlb.asset;
  assert.deepEqual([a.type, a.name, a.by, a.at, a.size, a.triangles], ["blocks", "Block model", "Test editor", 12_345, [2, 4, 6], 12]);
  assert.deepEqual([b.type, b.name, b.size, b.triangles], ["glb", "GLB model", [10, 15, 5], 1]);
  assert.notEqual(a.id, b.id);
  assert.deepEqual((await readdir(join(store, "assets"))).sort(), [a.id, b.id].sort());
  const restarted = createAssetHost(store);
  assert.deepEqual(restarted.ids(), new Set([a.id, b.id]));
  assert.deepEqual((await (await request(restarted, listPath)).json()).assets, host.list());

  const blocksFile = await request(restarted, a.url);
  assert.equal(blocksFile.status, 200);
  assert.match(blocksFile.headers.get("content-type"), /^application\/json/);
  assert.deepEqual(await blocksFile.json(), inspectBlocks({ parts: [BOX] }).model);
  const glbFile = await request(restarted, b.url);
  assert.equal(glbFile.status, 200);
  assert.equal(glbFile.headers.get("content-type"), "model/gltf-binary");
  assert.deepEqual(Buffer.from(await glbFile.arrayBuffer()), glb);
  const metadata = new URL(a.url, "http://localhost");
  metadata.searchParams.set("path", "asset.json");
  assert.deepEqual(await (await request(restarted, metadata)).json(), a);
});

test("asset routes report invalid requests, reject oversize files, and restrict file names", async (t) => {
  const { root, host, blocksPath, glbPath, store } = await fixture(t);
  const valid = await host.import(blocksPath, "Blocks");
  assert.ok(valid.ok, JSON.stringify(valid));
  await truncate(glbPath, 20 * 1024 * 1024 + 1);
  const tooLarge = await host.import(glbPath, "Too large");
  assert.equal(tooLarge.ok, false);
  assert.match(tooLarge.errors[0], /大小上限/);
  const malformed = await request(host, importPath, "POST", "{");
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).ok, false);
  for (const invalid of [
    { path: "model.glb", name: "Relative" },
    { path: `${root}${sep}other${sep}..${sep}model.glb`, name: "Parent segment" },
    { path: blocksPath, name: "\t" },
  ]) {
    const response = await request(host, importPath, "POST", JSON.stringify(invalid));
    assert.equal(response.status, 400);
    const result = await response.json();
    assert.equal(result.ok, false);
    assert.ok(result.errors.length);
  }
  const modelUrl = new URL(valid.asset.url, "http://localhost");
  modelUrl.searchParams.set("path", "../model.json");
  assert.equal((await request(host, modelUrl)).status, 404);
  modelUrl.searchParams.set("path", "model.glb");
  assert.equal((await request(host, modelUrl)).status, 404);
  modelUrl.searchParams.delete("id");
  assert.equal((await request(host, modelUrl)).status, 404);
  assert.deepEqual(await readdir(join(store, "assets")), [valid.asset.id]);
});

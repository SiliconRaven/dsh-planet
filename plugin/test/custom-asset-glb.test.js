import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { loadGlbAsset } from "../src/scene/customAssets.js";

const vertices = [0, 0, 0, 1, 0, 0, 0, 1, .5];
const instancing = "EXT_mesh_gpu_instancing";
const align = (n) => Math.ceil(n / 4) * 4;

function fixture() {
  const doc = {
    asset: { version: "2.0" }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [], materials: [], bufferViews: [], accessors: [], buffers: [],
  };
  const chunks = [];
  let byteLength = 0;
  function accessor(type, values, props = {}) {
    const { componentType = 5126, normalized, byteStride } = props;
    const lanes = type === "SCALAR" ? 1 : Number(type.at(-1));
    const width = { 5121: 1, 5123: 2, 5126: 4 }[componentType];
    const count = values.length / lanes, step = byteStride ?? lanes * width;
    const data = Buffer.alloc(align(count * step));
    for (let i = 0; i < count; i++) for (let j = 0; j < lanes; j++) {
      const method = { 5121: "writeUInt8", 5123: "writeUInt16LE", 5126: "writeFloatLE" }[componentType];
      data[method](values[i * lanes + j], i * step + j * width);
    }
    const bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: count * step, byteStride }) - 1;
    byteLength += data.length;
    chunks.push(data);
    return doc.accessors.push({ bufferView, type, componentType, count, normalized }) - 1;
  }
  function position(values = vertices, box = [[0, 0, 0], [1, 1, .5]]) {
    const id = accessor("VEC3", values);
    Object.assign(doc.accessors[id], { min: box[0], max: box[1] });
    return id;
  }
  function file({ embedded = false } = {}) {
    const bin = Buffer.concat(chunks);
    const buffer = { byteLength };
    if (embedded) buffer.uri = "data:application/octet-stream;base64," + bin.toString("base64");
    doc.buffers = [buffer];
    const rawJson = Buffer.from(JSON.stringify(doc), "utf8");
    const json = Buffer.alloc(align(rawJson.length), 0x20);
    rawJson.copy(json);
    const glb = Buffer.alloc(20 + json.length + (embedded ? 0 : 8 + byteLength));
    glb.writeUInt32LE(0x46546c67, 0);
    glb.writeUInt32LE(2, 4);
    glb.writeUInt32LE(glb.length, 8);
    glb.writeUInt32LE(json.length, 12);
    glb.writeUInt32LE(0x4e4f534a, 16);
    json.copy(glb, 20);
    if (!embedded) {
      glb.writeUInt32LE(byteLength, 20 + json.length);
      glb.writeUInt32LE(0x004e4942, 24 + json.length);
      bin.copy(glb, 28 + json.length);
    }
    return glb;
  }
  return { doc, accessor, position, file };
}

let ticket = 0;
const load = (data) => loadGlbAsset("https://example.test/fixture-" + ++ticket + ".glb", {
  fetchImpl: async () => new Response(data),
});
const close = (a, b) => Math.abs(a - b) < 1e-5;
const colorMatches = (attribute, i, [r, g, b]) => close(attribute.getX(i), r)
  && close(attribute.getY(i), g) && close(attribute.getZ(i), b);

test("GLB uses the selected scene, nested transforms, referenced vertices and linear colors", async () => {
  const f = fixture(), { doc } = f;
  const position = f.position([...vertices, 200, 999, 10], [[0, 0, 0], [200, 999, 10]]);
  const normal = f.accessor("VEC3", Array.from({ length: 4 }, () => [0, -.4472135955, .894427191]).flat());
  const vertexColor = f.accessor("VEC3", Array.from({ length: 4 }, () => [128, 255, 0]).flat(), {
    componentType: 5121, normalized: true, byteStride: 4,
  });
  const index = f.accessor("SCALAR", [0, 1, 2], { componentType: 5123 });
  const translation = f.accessor("VEC3", [0, 0, 0, 3, 0, 2]);
  const scale = f.accessor("VEC3", [1, 1, 1, -1, 1, 1]);
  const instanceColor = f.accessor("VEC3", [255, 255, 255, 255, 128, 255], { componentType: 5121, normalized: true, byteStride: 4 });
  doc.extensionsUsed = [instancing];
  doc.materials = [[.5, .25, .75, 1], [.1, .2, .85, 1]].map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } }));
  doc.meshes = [{ primitives: [
    { attributes: { POSITION: position, NORMAL: normal, COLOR_0: vertexColor }, indices: index, material: 0 },
    { attributes: { POSITION: position }, indices: index, material: 1 },
  ] }];
  doc.nodes = [
    { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 2, -3, 1], children: [1] },
    { mesh: 0, translation: [1, 0, 2], extensions: { [instancing]: { attributes: {
      TRANSLATION: translation, SCALE: scale, _COLOR_0: instanceColor,
    } } } },
    { mesh: 0, translation: [300, 200, 100] },
  ];
  doc.scenes = [{ nodes: [2] }, { nodes: [0] }];
  doc.scene = 1;

  const asset = await load(f.file());
  assert.equal(asset.ok, true, asset.error);
  assert.equal(asset.quality, "full");
  assert.equal(asset.sourceTriangles, 4);
  assert.deepEqual(asset.footprint, { w: 15, d: 12.5, h: 5 });
  const { position: p, normal: n, color } = asset.toon.attributes;
  assert.equal(p.count, 12);
  asset.toon.computeBoundingBox();
  assert.deepEqual(asset.toon.boundingBox.min.toArray(), [-7.5, 0, -6.25]);
  assert.deepEqual(asset.toon.boundingBox.max.toArray(), [7.5, 5, 6.25]);
  assert.ok(Array.from({ length: p.count }, (_, i) => i).some((i) => p.getX(i) === -7.5 && p.getY(i) === 5 && p.getZ(i) === -3.75),
    "the original glTF +Z side remains positive within its triangle");
  for (const expected of [[.5 * 128 / 255, .25, 0], [.5 * 128 / 255, .25 * 128 / 255, 0], [.1, .2, .85], [.1, .2 * 128 / 255, .85]]) {
    assert.equal(Array.from({ length: color.count }, (_, i) => i).filter((i) => colorMatches(color, i, expected)).length, 3);
  }
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), nn = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    assert.ok(b.sub(a).cross(c.sub(a)).normalize().dot(nn.fromBufferAttribute(n, i)) > .9999, "mirrored winding agrees with the transformed normal");
  }
});

test("embedded buffers and unused image data stay local to the GLB", async () => {
  const f = fixture();
  f.doc.meshes = [{ primitives: [{ attributes: { POSITION: f.position() }, material: 0 }] }];
  f.doc.images = [{ uri: "data:image/png;base64,AA==" }];
  f.doc.textures = [{ source: 0 }];
  f.doc.materials = [{ pbrMetallicRoughness: { baseColorFactor: [.2, .3, .4, 1], baseColorTexture: { index: 0 } } }];
  const asset = await load(f.file({ embedded: true }));
  assert.equal(asset.ok, true, asset.error);
  assert.equal(asset.sourceTriangles, 1);
  assert.ok(colorMatches(asset.toon.attributes.color, 0, [.2, .3, .4]));
  f.doc.images[0].uri = "https://example.test/outside.png";
  assert.match((await load(f.file())).error, /embedded/i);
});

test("a sparse interleaved position accessor retains its patch through strip conversion", async () => {
  const f = fixture();
  const pos = f.accessor("VEC3", [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], { byteStride: 16 });
  const index = f.accessor("SCALAR", [3], { componentType: 5121 });
  const value = f.accessor("VEC3", [1, 1, .5]);
  Object.assign(f.doc.accessors[pos], {
    min: [0, 0, 0], max: [1, 1, .5],
    sparse: {
      count: 1,
      indices: { bufferView: f.doc.accessors[index].bufferView, componentType: 5121 },
      values: { bufferView: f.doc.accessors[value].bufferView },
    },
  });
  f.doc.meshes = [{ primitives: [{ attributes: { POSITION: pos }, mode: 5 }] }];
  const asset = await load(f.file());
  assert.equal(asset.ok, true, asset.error);
  assert.equal(asset.sourceTriangles, 2);
  assert.deepEqual(asset.footprint, { w: 5, d: 2.5, h: 5 });
  const { position, normal } = asset.toon.attributes;
  assert.equal(position.count, 6);
  assert.ok(normal.array.every(Number.isFinite));
});

test("GLB rejects invalid byte ranges, nonfinite vertices and oversized accessor declarations", async () => {
  const f = fixture(), position = f.position();
  f.doc.meshes = [{ primitives: [{ attributes: { POSITION: position } }] }];
  const truncated = f.file().subarray(0, -1);
  const nonfinite = f.file();
  nonfinite.writeFloatLE(Infinity, nonfinite.length - 36);
  f.doc.bufferViews[0].byteLength = 35;
  const shortView = f.file();
  f.doc.bufferViews[0].byteLength = 36;
  f.doc.accessors[position].count = 200_000_000;
  const oversized = f.file();
  for (const [data, message] of [[truncated, /header|size/i], [nonfinite, /NaN|infinity/i], [shortView, /bufferView/i], [oversized, /budget/i]]) {
    const bad = await load(data);
    assert.equal(bad.ok, false);
    assert.equal(bad.quality, "placeholder");
    assert.match(bad.error, message);
  }
});

test("GLB instancing above detail budget uses actual bounds and excessive volume is rejected", async () => {
  const f = fixture(), position = f.position();
  f.doc.meshes = [0, 1].map((material) => ({ primitives: [{ attributes: { POSITION: position }, material }] }));
  const red = [.7, .2, .1], blue = [.1, .2, .7];
  f.doc.materials = [red, blue].map((rgb) => ({ pbrMetallicRoughness: { baseColorFactor: [...rgb, 1] } }));
  for (const count of [40_001, 20_000]) f.doc.accessors.push({ componentType: 5126, type: "VEC3", count });
  f.doc.nodes = [0, 1].map((mesh) => ({ mesh, extensions: { [instancing]: { attributes: { TRANSLATION: 1 + mesh } } } }));
  f.doc.nodes[1].translation = [2, 0, 0];
  f.doc.scenes[0].nodes = [0, 1];
  const asset = await load(f.file());
  assert.equal(asset.ok, true, asset.error);
  assert.equal(asset.quality, "bounds");
  assert.equal(asset.sourceTriangles, 60_001);
  assert.equal(asset.triangles, 12);
  assert.deepEqual(asset.footprint, { w: 15, d: 2.5, h: 5 });
  assert.ok(colorMatches(asset.toon.attributes.color, 0, red), "fallback uses the majority material color");
  f.doc.accessors[1].count = 200_001;
  const excessive = await load(f.file());
  assert.equal(excessive.ok, false);
  assert.match(excessive.error, /instances|instance count/i);
});

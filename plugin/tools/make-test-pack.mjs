#!/usr/bin/env node
// Writes the test character pack packs/test-blocks/ (pack.json, model.glb, preview.png): a blocky
// little person built from three.js boxes, to exercise what a real pack uses (docs/M2-character-packs.md):
//   - every slot, including the optional hairBack, armUpper/armLower and tail
//   - colours from COLOR_0 (torso, shoes) and from baseColorFactor (hair, sleeves)
//   - a textured face (baseColorTexture, a second primitive on the head) and unlit eyes (KHR_materials_unlit)
//   - asymmetric left hand / left leg (thumb, shoe buckle) so the mirrored right side is visible
//   - dims overrides (eyes sit on the flat face), seat points on the skirt hem, a tint palette
//
//   node tools/make-test-pack.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, PlaneGeometry, Quaternion, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dev", "test-packs", "test-blocks");

// ---------------------------------------------------------------- geometry
const _c = new Color();
/** Box (or other geometry) placed at t, rotated r (XYZ), optional vertex colour (sRGB hex). */
function piece(geo, t = [0, 0, 0], r = [0, 0, 0], hex = null) {
  const m = new Matrix4().compose(new Vector3(...t), new Quaternion().setFromEuler(new Euler(r[0], r[1], r[2])), new Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  if (hex !== null) {
    _c.setHex(hex); // → linear
    const n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([_c.r, _c.g, _c.b], i * 3);
    geo.setAttribute("color", new BufferAttribute(a, 3));
  }
  if (!geo.index) {
    const idx = []; for (let i = 0; i < geo.attributes.position.count; i++) idx.push(i);
    geo.setIndex(idx);
  }
  return geo;
}
const box = (w, h, d, t, r, hex) => piece(new BoxGeometry(w, h, d), t, r, hex);
function merge(list, { keepUv = false } = {}) {
  for (const g of list) if (!keepUv) g.deleteAttribute("uv");
  return mergeGeometries(list, false);
}

const SKIN = 0xffd9bf, HAIR = 0x6b4a8c, SLEEVE = 0xbfe3ff, LEGS = 0x33395a, SHOE = 0xe2574c, INK = 0x241d33;

const parts = {
  // torso: block body (tinted white), skirt, belt, collar — vertex colours, white material
  torso: [{
    geo: merge([
      box(11, 11.5, 8, [0, 5.4, 0], [0, 0, 0], 0xffffff),
      piece(new CylinderGeometry(5.6, 7.6, 4.6, 8), [0, -0.9, 0], [0, Math.PI / 8, 0], 0xf2f2f2),
      box(11.4, 1.3, 8.4, [0, 1.7, 0], [0, 0, 0], 0x3b3550),
      box(6.4, 1.2, 5.2, [0, 11.6, 0], [0, 0, 0], 0xfff3d6),
    ]), mat: "vc",
  }],
  // head: skin block + a textured face plate in front
  head: [
    { geo: merge([box(17, 15, 15, [0, 9.4, 0])]), mat: "skin" },
    { geo: piece(new PlaneGeometry(13, 7), [0, 6.2, 7.53]), mat: "face", uv: true },
  ],
  hair: [{
    geo: merge([
      box(18.2, 4.6, 16.2, [0, 17.6, -0.1]),
      box(18.2, 3.2, 2.0, [0, 14.4, 7.6]),
      box(2.2, 9, 7, [8.6, 11.8, 1.5]),
      box(2.2, 9, 7, [-8.6, 11.8, 1.5]),
      box(1.4, 5.5, 1.4, [1.2, 21.6, 1.0], [0.3, 0, -0.45]),
    ]), mat: "hair",
  }],
  hairBack: [{ geo: merge([box(15.5, 17, 2.8, [0, 3.5, -9.0], [-0.08, 0, 0])]), mat: "hair" }],
  eyes: [{
    geo: merge([
      box(2.3, 3.4, 0.7, [3.7, 0, 0], [0, 0, 0], INK), box(2.3, 3.4, 0.7, [-3.7, 0, 0], [0, 0, 0], INK),
      box(0.8, 0.9, 0.3, [4.1, 0.8, 0.45], [0, 0, 0], 0xffffff), box(0.8, 0.9, 0.3, [-3.3, 0.8, 0.45], [0, 0, 0], 0xffffff),
    ]), mat: "eyes",
  }],
  arm: [{ geo: merge([box(3.6, 10, 3.6, [0, -4.6, 0]), box(3.9, 1.2, 3.9, [0, -8.3, 0])]), mat: "sleeve" }],
  // arm segments are modelled ARM (10) long, like arm, and scaled to the segment by the layer
  armUpper: [{ geo: merge([box(3.8, 10.8, 3.8, [0, -4.8, 0])]), mat: "sleeve" }],
  armLower: [{ geo: merge([box(3.1, 10.4, 3.1, [0, -4.9, 0])]), mat: "skin" }],
  // left hand (+X): the thumb points in, towards the body (−X) and forward
  hand: [{ geo: merge([box(4.2, 4.4, 4.2, [0, 0, 0]), box(1.5, 2.2, 1.5, [-2.5, 0.6, 1.3], [0, 0, 0.3])]), mat: "skin" }],
  // left leg: the shoe's toe and buckle are on the outer side (+X)
  leg: [{
    geo: merge([
      box(4.0, 9.4, 4.0, [0, -4.4, 0], [0, 0, 0], LEGS),
      box(4.8, 3.0, 7.2, [0.35, -10.5, 1.2], [0, 0.12, 0], SHOE),
      box(0.5, 1.4, 1.6, [2.75, -10.4, 1.4], [0, 0.12, 0], 0xffd36e),
    ]), mat: "vc",
  }],
  tail: [{ geo: merge([piece(new ConeGeometry(1.9, 11, 6), [0, 3.2, -8.6], [-1.05, 0, 0])]), mat: "hair" }],
};

// ---------------------------------------------------------------- PNG
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function canvas(w, h, bg) {
  const px = Buffer.alloc(w * h * 4);
  const hex = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const set = (x, y, c, a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4, [r, g, b] = hex(c), k = a / 255;
    px[i] = px[i] * (1 - k) + r * k; px[i + 1] = px[i + 1] * (1 - k) + g * k; px[i + 2] = px[i + 2] * (1 - k) + b * k; px[i + 3] = Math.max(px[i + 3], a);
  };
  if (bg !== null) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, bg);
  return {
    px, set,
    rect(x0, y0, x1, y1, c, a) { for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) set(x, y, c, a); },
    ellipse(cx, cy, rx, ry, c, a = 255) {
      for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
        if (d < 1) set(x, y, c, d > 0.85 ? a * (1 - d) / 0.15 : a);
      }
    },
  };
}

// face texture (128×64): skin, blush, a small cat mouth
const face = canvas(128, 64, SKIN);
face.ellipse(24, 42, 13, 7, 0xff9fb0, 200);
face.ellipse(104, 42, 13, 7, 0xff9fb0, 200);
for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
  const x = 64 + s * (1 + i), y = 38 + Math.round(3 * Math.sin((i / 8) * Math.PI));
  face.rect(x - 1, y - 1, x + 1, y + 2, 0x5a2b3a);
}
const faceTex = png(128, 64, face.px);

// preview (256×256): the block person from the front
const pv = canvas(256, 256, null);
// transparent background, like the whale-maid preview
const S = 4.1, ox = 128, oy = 236; // 1 cu = 4.1 px, feet at y = 236
const R = (x0, y0, x1, y1, c) => pv.rect(ox + x0 * S, oy - y1 * S, ox + x1 * S, oy - y0 * S, c);
const OUT = 0x15132a;
const Ro = (x0, y0, x1, y1, c) => { R(x0 - 0.45, y0 - 0.45, x1 + 0.45, y1 + 0.45, OUT); R(x0, y0, x1, y1, c); };
Ro(-10, 26.2 - 8, 10, 26.2 + 10, HAIR);                  // hair back
Ro(-5.3, 0, -1.3, 9.5, LEGS); Ro(1.3, 0, 5.3, 9.5, LEGS);  // legs
Ro(-5.6, 0, -0.6, 3, SHOE); Ro(0.6, 0, 5.6, 3, SHOE);
Ro(-7.6, 9, 7.6, 13.5, 0xf2f2f2);                         // skirt
Ro(-5.5, 13, 5.5, 24, 0x7fb7ff);                          // body (tinted)
R(-5.7, 13.2, 5.7, 14.6, 0x3b3550);
Ro(-9, 13.5, -5.4, 23.5, SLEEVE); Ro(5.4, 13.5, 9, 23.5, SLEEVE);
Ro(-9.3, 10.6, -5.1, 14.6, SKIN); Ro(5.1, 10.6, 9.3, 14.6, SKIN);
Ro(-8.5, 28.1, 8.5, 43.1, SKIN);                          // head
R(-6.5, 30.3, -3.6, 31.9, 0xff9fb0); R(3.6, 30.3, 6.5, 31.9, 0xff9fb0);
Ro(-9.1, 41.3, 9.1, 46.6, HAIR); R(-9.1, 39.2, 9.1, 41.6, HAIR);
Ro(-9.7, 33, -7.5, 42, HAIR); Ro(7.5, 33, 9.7, 42, HAIR);
R(-4.85, 32.6, -2.55, 36, INK); R(2.55, 32.6, 4.85, 36, INK);
R(-4.2, 34.8, -3.4, 35.6, 0xffffff); R(3.2, 34.8, 4.0, 35.6, 0xffffff);
R(-1.2, 30.4, 1.2, 31, 0x5a2b3a);
const preview = png(256, 256, pv.px);

// ---------------------------------------------------------------- glTF
const lin = (hex) => { _c.setHex(hex); return [_c.r, _c.g, _c.b, 1]; };
const MATS = {
  vc: { name: "vertex-colour", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8 } },
  skin: { name: "skin", pbrMetallicRoughness: { baseColorFactor: lin(SKIN), metallicFactor: 0, roughnessFactor: 0.8 } },
  face: { name: "face", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 }, extras: { toonShadow: "none" } },
  // extras = toon hints (as the whale-maid exporter writes them): own shadow multiplier, own outline colour, none
  hair: { name: "hair", pbrMetallicRoughness: { baseColorFactor: lin(HAIR), metallicFactor: 0, roughnessFactor: 0.8 }, extras: { toonShadow: "#8085CC" } },
  sleeve: { name: "sleeve", pbrMetallicRoughness: { baseColorFactor: lin(SLEEVE), metallicFactor: 0, roughnessFactor: 0.8 }, extras: { outline: "#2A3A66" } },
  eyes: { name: "eyes", pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} }, extras: { outline: "none" } },
};
const matNames = Object.keys(MATS);
const NODE = { torso: "torso", head: "head", hair: "hair", hairBack: "hair_back", eyes: "eyes", arm: "arm", armUpper: "arm_upper", armLower: "arm_lower", hand: "hand", leg: "leg", tail: "tail" };

const chunks = [];
let binLen = 0;
const json = {
  asset: { version: "2.0", generator: "dsh-planet tools/make-test-pack.mjs" },
  extensionsUsed: ["KHR_materials_unlit"],
  scene: 0, scenes: [{ name: "test-blocks", nodes: [] }], nodes: [], meshes: [], materials: matNames.map((k) => MATS[k]),
  accessors: [], bufferViews: [], buffers: [], images: [], textures: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
};
function view(bytes, target) {
  const pad = (4 - (binLen % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); binLen += pad; }
  const v = { buffer: 0, byteOffset: binLen, byteLength: bytes.byteLength };
  if (target) v.target = target;
  chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  binLen += bytes.byteLength;
  json.bufferViews.push(v);
  return json.bufferViews.length - 1;
}
function accessor(arr, type, componentType, target, minmax = false) {
  const n = { VEC3: 3, VEC2: 2, SCALAR: 1 }[type];
  const a = { bufferView: view(arr, target), componentType, count: arr.length / n, type };
  if (minmax) {
    a.min = [Infinity, Infinity, Infinity]; a.max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) for (let k = 0; k < 3; k++) { a.min[k] = Math.min(a.min[k], arr[i + k]); a.max[k] = Math.max(a.max[k], arr[i + k]); }
  }
  json.accessors.push(a);
  return json.accessors.length - 1;
}
for (const [slot, prims] of Object.entries(parts)) {
  const mesh = { name: NODE[slot], primitives: [] };
  for (const { geo, mat, uv } of prims) {
    const attributes = {
      POSITION: accessor(Float32Array.from(geo.attributes.position.array), "VEC3", 5126, 34962, true),
      NORMAL: accessor(Float32Array.from(geo.attributes.normal.array), "VEC3", 5126, 34962),
    };
    if (geo.attributes.color) attributes.COLOR_0 = accessor(Float32Array.from(geo.attributes.color.array), "VEC3", 5126, 34962);
    if (uv) attributes.TEXCOORD_0 = accessor(Float32Array.from(geo.attributes.uv.array).map((v, i) => (i % 2 ? 1 - v : v)), "VEC2", 5126, 34962);
    const indices = accessor(Uint16Array.from(geo.index.array), "SCALAR", 5123, 34963);
    mesh.primitives.push({ attributes, indices, material: matNames.indexOf(mat) });
  }
  json.meshes.push(mesh);
  json.nodes.push({ name: NODE[slot], mesh: json.meshes.length - 1 });
  json.scenes[0].nodes.push(json.nodes.length - 1);
}
json.images.push({ name: "face", mimeType: "image/png", bufferView: view(new Uint8Array(faceTex)) });
json.textures.push({ sampler: 0, source: 0 });
const bin = Buffer.concat(chunks);
const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
json.buffers.push({ byteLength: binPadded.length });
let jsonBuf = Buffer.from(JSON.stringify(json), "utf8");
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binPadded.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
const glb = Buffer.concat([header, ch(jsonBuf.length, 0x4e4f534a), jsonBuf, ch(binPadded.length, 0x004e4942), binPadded]);

const pack = {
  id: "test-blocks",
  name: "积木人（测试）",
  kind: "parts",
  rig: "chibi-rig-1",
  model: "model.glb",
  parts: NODE,
  dims: { EYE_Y: 8.6, EYE_Z: 7.75 },
  seat: [[0, -3.2, 0], [7.4, -3.2, 0]],
  bodyRadius: 9,
  tint: { parts: ["torso"], palette: ["#7FB7FF", "#FF9FB2", "#9BE3A6", "#FFD36E", "#C7A6FF", "#7FE0D8"] },
  look: { shading: "toon", outline: { color: "#15132A", width: 0.45 }, shadow: "#9496CC" },
  preview: "preview.png",
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "model.glb"), glb);
writeFileSync(join(out, "preview.png"), preview);
writeFileSync(join(out, "pack.json"), JSON.stringify(pack, null, 2) + "\n");
let tris = 0;
for (const prims of Object.values(parts)) for (const p of prims) tris += p.geo.index.count / 3;
console.log(`packs/test-blocks: model.glb ${(glb.length / 1024).toFixed(1)} KB, ${tris} triangles in all parts, preview.png ${(preview.length / 1024).toFixed(1)} KB`);

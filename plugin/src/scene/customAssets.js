import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Matrix3, Matrix4, PlaneGeometry, Quaternion, Shape, ShapeGeometry, SphereGeometry, Vector3 } from "three";
import { MAT, mergeParts, paint, tag, triCount } from "./geo.js";
import { workHelpers } from "./stations.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { SimplifyModifier } from "three/examples/jsm/modifiers/SimplifyModifier.js";

/** Read-only, model-millimetre geometry templates. GLBs are recentered on the base;
 * block models retain the origin chosen by their author. Use emitAsset to get owned
 * copies for workHelpers-style callbacks. Both web and client chunk use Three r170. */




const MODEL_LIMIT = 20 * 1024 * 1024;
const SHAPE_COST = { box: 12, cyl: 48, cone: 24, sphere: 168 };
const finiteValue = n => Number.isFinite(n) && Number.isFinite(Math.fround(n));
const vec3 = v => Array.isArray(v) && v.length === 3 && v.every(finiteValue);
const fallbackSize = () => ({ w: 24, d: 24, h: 24 });

function ensureIndex(g) {
  if (!g.index) g.setIndex(new BufferAttribute(Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i), 1));
  return g;
}

function remapGlassUv(g) {
  const count = g.attributes.position.count;
  const src = g.attributes.uv;
  const out = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const u = src ? Math.max(0, Math.min(1, src.getX(i))) : 0.5;
    const v = src ? Math.max(0, Math.min(1, src.getY(i))) : 0.5;
    out[i * 2] = 0.08 + u * 0.20;
    out[i * 2 + 1] = 0.18 + v * 0.34;
  }
  g.setAttribute("uv", new BufferAttribute(out, 2));
}

function basicPart(g, hex, mat) {
  ensureIndex(g);
  paint(g, hex);
  const channel = mat === "toon" ? "toon" : "glass";
  if (channel === "glass") {
    if (mat === "glass" || mat === "window") remapGlassUv(g);
    else if (!g.attributes.uv) g.setAttribute("uv", new BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(.5), 2));
    const lit = mat === "glow" ? 4 : mat === "window" ? 1 : 0;
    g.setAttribute("aLit", new BufferAttribute(new Float32Array(g.attributes.position.count).fill(lit), 1));
  }
  return { geometry: g, channel };
}

function mergeChannel(parts, channel) {
  const group = [];
  for (const part of parts) {
    if (part.channel !== channel) continue;
    const g = ensureIndex(part.geometry);
    if (!g.attributes.normal) g.computeVertexNormals();
    const allowed = channel === "toon" ? ["position", "normal", "color"] : ["position", "normal", "color", "uv", "aLit"];
    for (const name of Object.keys(g.attributes)) if (!allowed.includes(name)) g.deleteAttribute(name);
    if (channel === "toon") tag(g, MAT.wall, null);
    group.push(g);
  }
  return mergeParts(group);
}

function geometryBounds(parts) {
  const box = new Box3();
  for (const { geometry: g } of parts) {
    g.computeBoundingBox();
    box.union(g.boundingBox);
    for (const attribute of Object.values(g.attributes)) {
      const values = attribute.array;
      if (!values || !values.every(Number.isFinite)) throw Error("模型含非有限或不支持的顶点属性");
    }
  }
  if (box.isEmpty()) throw Error("模型没有可绘制的三角形");
  return box;
}
function finishAsset(parts, centerOnBase) {
  let owned = parts, toon = null, glass = null;
  try {
    for (const { geometry } of parts) ensureIndex(geometry);
    const box = geometryBounds(parts);
    const size = box.getSize(new Vector3());
    if (!size.toArray().every(finiteValue)) throw Error("模型范围超出可渲染尺寸");
    const sourceTriangles = parts.reduce((n, p) => n + triCount(p.geometry), 0);
    if (!sourceTriangles || sourceTriangles > 200_000) throw Error("模型三角形数无效或超过 20 万");
    if (centerOnBase) {
      const center = box.getCenter(new Vector3()), move = new Vector3(-center.x, -box.min.y, -center.z);
      for (const p of parts) p.geometry.translate(move.x, move.y, move.z);
      box.translate(move);
    }
    const budget = applyAssetBudget(parts, box);
    owned = budget.parts;
    toon = mergeChannel(owned, "toon");
    glass = mergeChannel(owned, "glass");
    return {
      ok: true, quality: budget.quality, sourceTriangles, triangles: triCount(toon) + triCount(glass), toon, glass,
      footprint: { w: size.x, d: size.z, h: size.y }
    };
  } catch (error) {
    toon?.dispose();
    glass?.dispose();
    for (const p of owned) p.geometry.dispose();
    throw error;
  }
}

let placeholderTemplate;
function placeholder(error) {
  if (!placeholderTemplate) {
    const parts = [];
    const add = (g, c, m) => parts.push(basicPart(g, c, m));
    // Scan lines leave visible gaps even in the island's opaque glass batch.
    // A standalone renderer can additionally use placeholderOpacity on the glass shell.
    for (let side = 0; side < 4; side++) {
      const facing = (g, z) => g.translate(0, 0, z).rotateY(side * Math.PI / 2);
      for (let i = 0; i < 12; i++)add(facing(new PlaneGeometry(24, .62).translate(0, 1 + i * 2, 0), 12), 0x9ebdc9, "glass");
      add(facing(new BoxGeometry(.63, 24, .63).translate(-11.7, 12, 0), 11.7), 0x738da2, "glass");
      for (const y of [.32, 23.68]) add(facing(new BoxGeometry(23.4, .64, .64).translate(0, y, 0), 11.7), 0x738da2, "glass");
      const shape = new Shape();
      shape.moveTo(-5.4, 16.2);
      shape.bezierCurveTo(-5.4, 22.0, 5.6, 22.0, 5.6, 16.5);
      shape.bezierCurveTo(5.6, 13, 1.5, 12.4, 1.5, 10);
      shape.lineTo(1.5, 9);
      shape.lineTo(-1.3, 9);
      shape.lineTo(-1.3, 10.6);
      shape.bezierCurveTo(-1.3, 14.1, 2.6, 14.2, 2.6, 16.6);
      shape.bezierCurveTo(2.6, 18.6, -2.4, 18.9, -2.4, 16.2);
      shape.closePath();
      add(facing(new ShapeGeometry(shape, 5), 12.02), 0x29445b, "toon");
      add(facing(new PlaneGeometry(2.85, 2.85).translate(0, 6.1, 0), 12.02), 0x29445b, "toon");
    }
    // Move the glyphs just inside the declared 24 mm plot.
    for (const p of parts) p.geometry.scale(12 / 12.02, 1, 12 / 12.02);
    const toon = mergeChannel(parts, "toon"), glass = mergeChannel(parts, "glass");
    placeholderTemplate = { quality: "placeholder", toon, glass, placeholderOpacity: .55, sourceTriangles: 0, triangles: triCount(toon) + triCount(glass), footprint: fallbackSize() };
  }
  let message = "无法加载模型";
  try { if (typeof error?.message === "string" && error.message) message = error.message.slice(0, 240); } catch { /* Foreign fetch errors can have getters. */ }
  return { ok: false, error: message, ...placeholderTemplate };
}

/** Model-mm dimensions from a conversion result or from #10 metadata (size is [width,height,depth]). */
export function assetFootprint(asset) {
  try {
    const f = asset?.footprint;
    if (f && [f.w, f.d, f.h].every(n => finiteValue(n) && n >= 0)) return { w: f.w, d: f.d, h: f.h };
    if (vec3(asset?.size) && asset.size.every(n => n >= 0)) {
      const [w, h, d] = asset.size;
      return { w, d, h };
    }
  } catch {/* Invalid caller metadata gets the same footprint as its replacement. */ }
  return fallbackSize();
}

function boundsResult(box, color, sourceTriangles, centerOnBase) {
  if (!box || box.isEmpty() || !Number.isSafeInteger(sourceTriangles) || sourceTriangles > 200_000) throw Error("模型范围或三角形数量无效");
  const size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
  if (![...size.toArray(), ...center.toArray()].every(finiteValue)) throw Error("模型范围超出可渲染尺寸");
  if (centerOnBase) center.set(0, size.y * .5, 0);
  const g = new BoxGeometry(size.x, size.y, size.z).translate(center.x, center.y, center.z);
  const toon = mergeChannel([basicPart(g, color, "toon")], "toon");
  return { ok: true, quality: "bounds", sourceTriangles, triangles: 12, toon, glass: null, footprint: { w: size.x, d: size.z, h: size.y } };
}

/**
 * Where a block model stands in the way of people (model millimetres, its own origin): the blocks that
 * rise from the ground above a step and start below a head — a road, a plaza or a kerb is walked on, a
 * skybridge or a sign is walked under. Each block's bounds go onto a 6 mm grid, merged into rows of
 * rectangles: [{ x, z, w, d }] (centre and size, axis-aligned). An AI that builds a whole city as one
 * model — a road network bigger than the island — must not turn the island into one wall.
 */
const SOLID_STEP = 4, SOLID_HEAD = 30, SOLID_CELL = 6;
export function solidsOf(blocks) {
  const boxes = [];
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), at = new Vector3(), sz = new Vector3(), c = new Vector3();
  for (const { size, pos, rot } of blocks) {
    m.compose(at.fromArray(pos), q.setFromEuler(e.set(rot[0], rot[1], rot[2], "XYZ")), sz.fromArray(size));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const d of [-0.5, 0.5]) {
      c.set(a, b, d).applyMatrix4(m);
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z);
    }
    if (y1 <= SOLID_STEP || y0 >= SOLID_HEAD || ![x0, x1, z0, z1].every(Number.isFinite)) continue;
    boxes.push([x0, x1, z0, z1]);
  }
  if (!boxes.length) return [];
  const X0 = Math.min(...boxes.map((b) => b[0])), Z0 = Math.min(...boxes.map((b) => b[2]));
  const nx = Math.min(400, Math.ceil((Math.max(...boxes.map((b) => b[1])) - X0) / SOLID_CELL) + 1);
  const nz = Math.min(400, Math.ceil((Math.max(...boxes.map((b) => b[3])) - Z0) / SOLID_CELL) + 1);
  const grid = new Uint8Array(nx * nz);
  for (const [x0, x1, z0, z1] of boxes) {
    const i0 = Math.max(0, Math.floor((x0 - X0) / SOLID_CELL)), i1 = Math.min(nx - 1, Math.floor((x1 - X0) / SOLID_CELL));
    const k0 = Math.max(0, Math.floor((z0 - Z0) / SOLID_CELL)), k1 = Math.min(nz - 1, Math.floor((z1 - Z0) / SOLID_CELL));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) grid[k * nx + i] = 1;
  }
  // runs along x in each row; a run the row before ended the same way grows instead of starting anew
  const out = [], open = new Map();
  for (let k = 0; k <= nz; k++) {
    const runs = new Map();
    if (k < nz) for (let i = 0; i < nx;) {
      if (!grid[k * nx + i]) { i++; continue; }
      const s = i;
      while (i < nx && grid[k * nx + i]) i++;
      runs.set(`${s}:${i}`, { s, e: i });
    }
    for (const [key, r] of open) if (!runs.has(key)) { out.push(r); open.delete(key); }
    for (const [key, r] of runs) if (open.has(key)) open.get(key).k1 = k; else open.set(key, { ...r, k0: k, k1: k });
  }
  return out.map(({ s, e: en, k0, k1 }) => ({
    x: X0 + ((s + en) / 2) * SOLID_CELL, z: Z0 + ((k0 + k1 + 1) / 2) * SOLID_CELL,
    w: (en - s) * SOLID_CELL, d: (k1 - k0 + 1) * SOLID_CELL,
  }));
}

/** Convert the four v2 block shapes without moving the authored origin. The two channels are
 * indexed BufferGeometry templates or null. Invalid input returns the drawable placeholder. */
export function blocksToGeometry(model, options) {
  const parts = [], primitives = new Map();
  try {
    if (!Array.isArray(model?.parts) || !model.parts.length || model.parts.length > 2000) throw Error("积木模型需要 1–2000 个部件");
    const wall = options?.pal?.wall;
    const fallback = Number.isInteger(wall) && wall >= 0 && wall <= 0xffffff ?
      "#" + wall.toString(16).padStart(6, "0") : wall ?? "#ffffff";
    const transform = new Matrix4(), position = new Vector3(), scale = new Vector3(), q = new Quaternion(), rotation = new Euler();
    let total = 0;
    const blocks = model.parts.map(block => {
      if (!block || !Object.hasOwn(SHAPE_COST, block.shape)) throw Error("未知的积木形状");
      const { shape, size, pos = [0, 0, 0], rot = [0, 0, 0], color = fallback, mat = "toon" } = block;
      if (!vec3(size) || size.some(n => n <= 0) || !vec3(pos) || !vec3(rot)) throw Error("积木的尺寸、位置或角度无效");
      if (!(typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) || !["toon", "glass", "window", "glow"].includes(mat)) throw Error("积木的颜色或材质无效");
      total += SHAPE_COST[shape];
      if (total > 200_000) throw Error("积木模型超过 20 万个三角形");
      return { shape, size, pos, rot, color, mat };
    });
    // Reuse the four primitive topologies, including on the bounds-only path.
    let primitive;
    const P = workHelpers(g => { primitive = g; }, () => { }, () => { }, 1);
    const bounds = new Box3(), point = new Vector3(), weights = new Map();
    for (const { shape, size, pos, rot, color, mat } of blocks) {
      let base = primitives.get(shape);
      if (!base) {
        if (shape === "box") P.box(1, 1, 1, 0, 0, 0, color);
        else if (shape === "sphere") primitive = new SphereGeometry(.5, 12, 8);
        else P.cyl(shape === "cone" ? 0 : .5, .5, 1, 0, 0, 0, color, { seg: 12 });
        base = primitive;
        primitives.set(shape, base);
      }
      position.fromArray(pos);
      scale.fromArray(size);
      q.setFromEuler(rotation.set(rot[0], rot[1], rot[2], "XYZ"));
      transform.compose(position, q, scale);
      if (total > 60_000) {
        const p = base.attributes.position;
        for (let i = 0; i < p.count; i++)bounds.expandByPoint(point.fromBufferAttribute(p, i).applyMatrix4(transform));
        const [x, y, z] = size, hex = color.toLowerCase();
        weights.set(hex, (weights.get(hex) ?? 0) + x * y + x * z + y * z);
      } else parts.push(basicPart(base.clone().applyMatrix4(transform), color, mat));
    }
    if (total > 60_000) {
      let bestColor = fallback, bestWeight = -1;
      for (const [hex, n] of weights) if (n > bestWeight) {
        bestWeight = n;
        bestColor = hex;
      }
      return { ...boundsResult(bounds, bestColor, total, false), solids: solidsOf(blocks) };
    }
  } catch (error) {
    for (const p of parts) p.geometry.dispose();
    return placeholder(error);
  } finally { for (const g of primitives.values()) g.dispose(); }
  try { return { ...finishAsset(parts, false), solids: solidsOf(model.parts.map(({ size, pos = [0, 0, 0], rot = [0, 0, 0] }) => ({ size, pos, rot }))) }; } catch (error) { return placeholder(error); }
}

const glbRequests = new Map();
async function responseBytes(response, signal) {
  if (!response?.ok) throw Error(`模型请求失败（HTTP ${response?.status ?? "?"}）`);
  if (Number(response.headers?.get?.("content-length")) > MODEL_LIMIT) throw Error("GLB 超过 20 MiB");
  if (!response.body?.getReader) {
    const data = await response.arrayBuffer();
    if (data.byteLength > MODEL_LIMIT) throw Error("GLB 超过 20 MiB");
    return data;
  }
  const reader = response.body.getReader(), chunks = [];
  let length = 0;
  const cancel = () => reader.cancel().catch(() => { });
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    for (; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MODEL_LIMIT) {
        reader.cancel().catch(() => { });
        throw Error("GLB 超过 20 MiB");
      }
      chunks.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
  const data = new Uint8Array(length);
  let offset = 0;
  for (const value of chunks) {
    data.set(value, offset);
    offset += value.length;
  }
  return data.buffer;
}
async function fetchGlb(url, fetchImpl) {
  const controller = new AbortController();
  const deadline = Date.now() + 10_000;
  let timer;
  const abort = () => {
    controller.abort();
    return Error("模型加载超时（10 秒）");
  };
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(abort()), 10_000); });
  const read = async () => {
    const response = await fetchImpl(url, { signal: controller.signal });
    if (controller.signal.aborted) throw abort();
    const bytes = await responseBytes(response, controller.signal);
    if (controller.signal.aborted || Date.now() >= deadline) throw abort();
    const model = await parseGlbGeometry(bytes);
    if (controller.signal.aborted || Date.now() >= deadline) {
      for (const p of model.parts) p.geometry.dispose();
      throw abort();
    }
    const result = model.bounds && !model.parts.length ? boundsResult(model.bounds, model.color, model.triangles, true) : finishAsset(model.parts, true);
    if (Date.now() >= deadline) {
      result.toon?.dispose();
      result.glass?.dispose();
      throw abort();
    }
    return result;
  };
  try { return await Promise.race([read(), timeout]); }
  catch (error) { return placeholder(error); }
  finally { clearTimeout(timer); }
}

/** Share both in-flight and settled URL results. Don't transform or dispose the shared buffers:
 * use emitAsset for batching, or clone() for an independent mesh. Textures and animation are
 * omitted in the planet's static toon representation. A ten-second deadline includes parsing. */
export function loadGlbAsset(url, options) {
  try {
    const key = typeof url === "string" ? url : url instanceof URL ? url.href : null;
    if (!key?.trim()) return Promise.resolve(placeholder(Error("缺少模型 URL")));
    if (!glbRequests.has(key)) glbRequests.set(key, fetchGlb(key, options?.fetchImpl ?? globalThis.fetch));
    return glbRequests.get(key);
  } catch (error) { return Promise.resolve(placeholder(error)); }
}

const GLB_FILE_LIMIT = 20 * 1024 * 1024;
const GLB_DECODE_LIMIT = 128 * 1024 * 1024;
const GLB_TRIANGLE_LIMIT = 200_000;
const GLB_DETAIL_LIMIT = 60_000;
const GLB_INSTANCING = "EXT_mesh_gpu_instancing";
const GLB_READERS = {
  5120: ["getInt8", 1], 5121: ["getUint8", 1], 5122: ["getInt16", 2],
  5123: ["getUint16", 2], 5125: ["getUint32", 4], 5126: ["getFloat32", 4],
};
const GLB_LANES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const glbInt = (n) => Number.isSafeInteger(n) && n >= 0;
const glbRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const glbVector = (value, n) => Array.isArray(value) && value.length === n && value.every(Number.isFinite);
const glbAlign4 = (n) => Math.ceil(n / 4) * 4;

function glbCheck(ok, reason) {
  if (!ok) throw new Error("GLB: " + reason);
}

function glbList(value) {
  if (value === undefined) return [];
  glbCheck(Array.isArray(value) && value.length <= GLB_TRIANGLE_LIMIT, "invalid or oversized table");
  return value;
}

function glbRef(table, index, type) {
  glbCheck(glbInt(index) && index < table.length, type + " reference is out of range");
  return table[index];
}

function glbUnpack(input) {
  const data = ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
  const file = new DataView(data.buffer, data.byteOffset, data.byteLength);
  glbCheck(data.length >= 20 && data.length <= GLB_FILE_LIMIT && file.getUint32(0, true) === 0x46546c67
    && file.getUint32(4, true) === 2 && file.getUint32(8, true) === data.length, "invalid header or file size");
  let doc, bin;
  for (let at = 12; at < data.length;) {
    glbCheck(at + 8 <= data.length, "truncated chunk header");
    const length = file.getUint32(at, true), type = file.getUint32(at + 4, true), start = at + 8;
    glbCheck(length % 4 === 0 && length <= data.length - start, "invalid chunk length");
    if (at === 12) {
      glbCheck(type === 0x4e4f534a, "first chunk must contain JSON");
      doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(start, start + length)));
    } else if (type === 0x004e4942) {
      glbCheck(!bin, "duplicate BIN chunk");
      bin = data.subarray(start, start + length);
    } else {
      glbCheck(type !== 0x4e4f534a, "duplicate JSON chunk");
    }
    at = start + length;
  }
  glbCheck(doc?.asset?.version === "2.0", "expected glTF 2.0");
  const pending = [doc];
  while (pending.length) {
    for (const value of Object.values(pending.pop())) {
      if (value && typeof value === "object") pending.push(value);
      else if (typeof value === "number") glbCheck(Number.isFinite(value), "nonfinite JSON number");
    }
  }
  return { doc, bin };
}

function glbDataUri(uri) {
  return typeof uri === "string" && /^data:[^,]*;base64,[\da-z+/]*={0,2}$/i.test(uri);
}

function glbBufferViews(doc, bin) {
  const buffers = glbList(doc.buffers).map((buffer, index) => {
    glbCheck(glbRecord(buffer), "invalid buffer");
    let bytes = bin;
    if (buffer.uri !== undefined) {
      glbCheck(glbDataUri(buffer.uri), "buffers must be embedded");
      const raw = atob(buffer.uri.slice(buffer.uri.indexOf(",") + 1));
      bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
    } else {
      glbCheck(index === 0 && bin, "missing BIN buffer");
    }
    glbCheck(glbInt(buffer.byteLength) && buffer.byteLength <= bytes.length, "buffer length is out of range");
    return bytes.subarray(0, buffer.byteLength);
  });
  let totalBytes = 0;
  const views = glbList(doc.bufferViews).map((view) => {
    glbCheck(glbRecord(view), "invalid bufferView");
    const buffer = glbRef(buffers, view.buffer, "buffer"), offset = view.byteOffset ?? 0, length = view.byteLength;
    glbCheck(glbInt(offset) && glbInt(length) && offset + length <= buffer.length, "bufferView exceeds buffer");
    const stride = view.byteStride;
    glbCheck(stride === undefined || glbInt(stride) && stride >= 4 && stride <= 252 && stride % 4 === 0, "invalid byteStride");
    totalBytes += length;
    glbCheck(totalBytes <= GLB_DECODE_LIMIT, "bufferViews exceed the decode budget");
    return { bytes: buffer.subarray(offset, offset + length), stride };
  });
  for (const image of glbList(doc.images)) {
    glbCheck(glbRecord(image), "invalid image");
    if (image.uri !== undefined) glbCheck(glbDataUri(image.uri), "images must be embedded");
    else glbRef(views, image.bufferView, "image bufferView");
  }
  return views;
}

function glbAccessorShape(def) {
  glbCheck(glbRecord(def) && Object.hasOwn(GLB_READERS, def.componentType) && Object.hasOwn(GLB_LANES, def.type)
    && glbInt(def.count) && def.count > 0, "invalid accessor type or count");
  const [read, width] = GLB_READERS[def.componentType], lanes = GLB_LANES[def.type];
  const matrix = def.type.startsWith("MAT") ? Math.sqrt(lanes) : 0;
  const column = matrix ? glbAlign4(matrix * width) : 0;
  const size = matrix ? column * matrix : width * lanes;
  const offsets = Array.from({ length: lanes }, (_, j) => matrix ? Math.floor(j / matrix) * column + j % matrix * width : j * width);
  return { read, width, lanes, size, offsets };
}

function glbStream(views, viewId, offset, count, shape, interleaved) {
  const view = glbRef(views, viewId, "bufferView"), step = (interleaved ? view.stride : undefined) ?? shape.size;
  glbCheck(glbInt(offset) && offset % shape.width === 0 && step >= shape.size
    && offset + (count - 1) * step + shape.size <= view.bytes.length, "accessor exceeds bufferView");
  const data = new DataView(view.bytes.buffer, view.bytes.byteOffset, view.bytes.byteLength);
  return {
    get: (i, j) => data[shape.read](offset + i * step + shape.offsets[j], true),
    view, offset, step,
  };
}

function glbAccessors(doc, views) {
  let budget = 0;
  return glbList(doc.accessors).map((a) => {
    const shape = glbAccessorShape(a);
    budget += a.count * shape.size;
    glbCheck(budget <= GLB_DECODE_LIMIT, "accessors exceed the decode budget");
    const def = { componentType: a.componentType, type: a.type, count: a.count, normalized: a.normalized === true };
    const offset = a.byteOffset ?? 0;
    let base, sparseIndices, sparseValues, sparseCount = 0;
    if (a.bufferView !== undefined) {
      base = glbStream(views, a.bufferView, offset, a.count, shape, true);
      Object.assign(def, { bufferView: a.bufferView, byteOffset: offset });
    } else {
      glbCheck(offset === 0, "accessor without a bufferView cannot have an offset");
    }
    if (a.sparse !== undefined) {
      const s = a.sparse;
      glbCheck(glbInt(s?.count) && s.count > 0 && s.count <= a.count
        && [5121, 5123, 5125].includes(s.indices?.componentType) && glbRecord(s.values), "invalid sparse accessor");
      sparseCount = s.count;
      const indexShape = glbAccessorShape({ type: "SCALAR", componentType: s.indices.componentType, count: s.count });
      sparseIndices = glbStream(views, s.indices.bufferView, s.indices.byteOffset ?? 0, s.count, indexShape, false);
      sparseValues = glbStream(views, s.values.bufferView, s.values.byteOffset ?? 0, s.count, shape, false);
      let previous = -1;
      for (let i = 0; i < s.count; i++) {
        const index = sparseIndices.get(i, 0);
        glbCheck(index > previous && index < a.count, "sparse indices must be in range and increasing");
        previous = index;
      }
      def.sparse = {
        count: s.count,
        indices: { bufferView: s.indices.bufferView, byteOffset: s.indices.byteOffset ?? 0, componentType: s.indices.componentType },
        values: { bufferView: s.values.bufferView, byteOffset: s.values.byteOffset ?? 0 },
      };
    }
    if (a.componentType === 5126) {
      for (const [stream, count] of [[base, a.count], [sparseValues, sparseCount]]) {
        if (!stream) continue;
        for (let i = 0; i < count; i++) for (let j = 0; j < shape.lanes; j++) {
          glbCheck(Number.isFinite(stream.get(i, j)), "accessor contains NaN or Infinity");
        }
      }
    }
    for (const key of ["min", "max"]) {
      if (a[key] === undefined) continue;
      glbCheck(glbVector(a[key], shape.lanes), "invalid accessor " + key);
      def[key] = a[key];
    }
    return { def, shape, base, sparseIndices, sparseValues, sparseCount };
  });
}

function glbForAccessor(accessor, visit) {
  const { def, base, sparseIndices, sparseValues, sparseCount } = accessor;
  let next = 0;
  for (let i = 0; i < def.count; i++) {
    if (next < sparseCount && sparseIndices.get(next, 0) === i) {
      visit(sparseValues, next++);
    } else {
      visit(base, i);
    }
  }
}

function glbValidateMeshes(doc, accessors, materials) {
  let total = 0;
  const maxIndices = new Map();
  return glbList(doc.meshes).map((mesh) => {
    glbCheck(glbRecord(mesh) && Array.isArray(mesh.primitives) && mesh.primitives.length > 0, "invalid mesh");
    let triangles = 0;
    const primitives = [];
    for (const p of glbList(mesh.primitives)) {
      glbCheck(glbRecord(p) && glbRecord(p.attributes), "invalid mesh primitive");
      const mode = p.mode ?? 4;
      glbCheck(glbInt(mode) && mode <= 6, "invalid primitive mode");
      if (mode < 4) continue;
      const position = glbRef(accessors, p.attributes.POSITION, "POSITION").def;
      glbCheck(position.type === "VEC3", "POSITION requires three components");
      const attributes = { POSITION: p.attributes.POSITION };
      for (const key of ["NORMAL", "COLOR_0"]) {
        if (p.attributes[key] === undefined) continue;
        const attr = glbRef(accessors, p.attributes[key], key).def;
        glbCheck(attr.count === position.count && (attr.type === "VEC3" || key === "COLOR_0" && attr.type === "VEC4"), "invalid " + key);
        attributes[key] = p.attributes[key];
      }
      const primitive = { attributes, mode };
      let vertices = position.count;
      if (p.indices !== undefined) {
        const index = glbRef(accessors, p.indices, "index");
        glbCheck(index.def.type === "SCALAR" && !index.def.normalized && [5121, 5123, 5125].includes(index.def.componentType), "invalid indices");
        vertices = index.def.count;
        glbCheck(vertices <= GLB_TRIANGLE_LIMIT * 3, "index count exceeds the triangle budget");
        if (!maxIndices.has(index)) {
          let max = 0;
          glbForAccessor(index, (stream, i) => { max = Math.max(max, stream?.get(i, 0) ?? 0); });
          maxIndices.set(index, max);
        }
        glbCheck(maxIndices.get(index) < position.count, "vertex index is out of range");
        primitive.indices = p.indices;
      }
      if (p.material !== undefined) {
        glbRef(materials, p.material, "material");
        primitive.material = p.material;
      }
      glbCheck(vertices >= 3 && (mode !== 4 || vertices % 3 === 0), "incomplete triangles");
      const count = mode === 4 ? vertices / 3 : vertices - 2;
      triangles += count;
      total += count;
      glbCheck(total <= GLB_TRIANGLE_LIMIT, "model exceeds 200,000 source triangles");
      primitives.push(primitive);
    }
    return { primitives, triangles };
  });
}

function glbMaterials(doc) {
  return glbList(doc.materials).map((material) => {
    glbCheck(glbRecord(material), "invalid material");
    const factor = material.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    glbCheck(glbVector(factor, 4) && factor.every((v) => v >= 0 && v <= 1), "invalid baseColorFactor");
    return { pbrMetallicRoughness: { baseColorFactor: factor } };
  });
}

function glbScene(doc, meshes, accessors) {
  const rawNodes = glbList(doc.nodes), parents = new Set(), instanceColors = new Set(), cost = [];
  const nodes = rawNodes.map((raw, i) => {
    glbCheck(glbRecord(raw), "invalid node");
    const node = { children: glbList(raw.children) };
    for (const child of node.children) {
      glbRef(rawNodes, child, "child node");
      glbCheck(!parents.has(child), "node has multiple parents");
      parents.add(child);
    }
    if (raw.matrix !== undefined) {
      glbCheck(glbVector(raw.matrix, 16) && [3, 7, 11].every((j) => raw.matrix[j] === 0) && raw.matrix[15] === 1,
        "invalid affine node matrix");
      node.matrix = raw.matrix;
    } else {
      for (const [field, length] of [["translation", 3], ["rotation", 4], ["scale", 3]]) {
        if (raw[field] === undefined) continue;
        glbCheck(glbVector(raw[field], length), "invalid node " + field);
        node[field] = raw[field];
      }
    }
    const mesh = raw.mesh === undefined ? null : glbRef(meshes, raw.mesh, "mesh");
    if (mesh?.primitives.length) node.mesh = raw.mesh;
    let count = 1;
    const instances = raw.extensions?.[GLB_INSTANCING];
    if (instances !== undefined) {
      glbCheck(mesh && glbRecord(instances?.attributes), "invalid mesh instancing");
      const attributes = {};
      count = 0;
      for (const [name, id] of Object.entries(instances.attributes)) {
        const a = glbRef(accessors, id, "instance accessor").def;
        if (!count) count = a.count;
        glbCheck(a.count === count && count <= GLB_TRIANGLE_LIMIT, "invalid instance count");
        if (name === "TRANSLATION" || name === "SCALE") {
          glbCheck(a.type === "VEC3" && a.componentType === 5126, "invalid instance " + name);
        } else if (name === "ROTATION") {
          glbCheck(a.type === "VEC4" && (a.componentType === 5126 || [5120, 5122].includes(a.componentType) && a.normalized),
            "invalid instance rotation");
        } else if (name === "_COLOR_0") {
          glbCheck(a.type === "VEC3" || a.type === "VEC4", "invalid instance color");
          instanceColors.add(id);
        } else {
          continue;
        }
        attributes[name] = id;
      }
      glbCheck(count > 0, "missing instance attributes");
      if (!Object.keys(attributes).length) attributes._INSTANCE_COUNT = Object.values(instances.attributes)[0];
      if (node.mesh !== undefined) node.extensions = { [GLB_INSTANCING]: { attributes } };
    }
    cost[i] = count * (mesh?.triangles ?? 0);
    glbCheck(cost[i] <= GLB_TRIANGLE_LIMIT, "instances exceed 200,000 triangles");
    return node;
  });
  const roots = nodes.map((_, i) => i).filter((i) => !parents.has(i));
  const visited = new Set();
  function tally(i, depth) {
    glbCheck(depth <= 256 && !visited.has(i), "invalid scene hierarchy");
    visited.add(i);
    for (const child of nodes[i].children) cost[i] += tally(child, depth + 1);
    glbCheck(cost[i] <= GLB_TRIANGLE_LIMIT, "scene exceeds 200,000 triangles");
    return cost[i];
  }
  for (const root of roots) tally(root, 1);
  glbCheck(visited.size === nodes.length, "scene contains a node cycle");
  const scenes = glbList(doc.scenes);
  if (!scenes.length) scenes.push({ nodes: roots });
  const selected = glbRef(scenes, doc.scene ?? 0, "default scene");
  let triangles = 0;
  for (const scene of scenes) {
    glbCheck(glbRecord(scene), "invalid scene");
    const used = new Set();
    let sum = 0;
    for (const i of glbList(scene.nodes)) {
      glbRef(nodes, i, "scene node");
      glbCheck(!parents.has(i) && !used.has(i), "scene roots must be unique");
      used.add(i);
      sum += cost[i];
      glbCheck(sum <= GLB_TRIANGLE_LIMIT, "scene exceeds 200,000 triangles");
    }
    if (scene === selected) triangles = sum;
  }
  glbCheck(triangles > 0, "default scene has no triangles");
  return { nodes, roots: selected.nodes ?? [], triangles, instanceColors };
}

function glbLoaderViews(views, accessors, instanceColors) {
  // Three needs a packed base for sparse accessors and a packed array for
  // instance colors. It also assumes padding up to the last full stride.
  let compactBytes = 0;
  accessors.forEach(({ def, shape, base }, index) => {
    if (!base || base.step === shape.size) return;
    const end = (Math.floor(base.offset / base.step) + def.count) * base.step;
    const fits = end <= base.view.bytes.length && base.offset % base.step + shape.size <= base.step;
    if (fits && !def.sparse && !instanceColors.has(index)) return;
    compactBytes += def.count * shape.size;
    glbCheck(compactBytes <= GLB_DECODE_LIMIT, "packed accessors exceed the decode budget");
    const bytes = new Uint8Array(def.count * shape.size);
    for (let i = 0; i < def.count; i++) {
      const start = base.offset + i * base.step;
      bytes.set(base.view.bytes.subarray(start, start + shape.size), i * shape.size);
    }
    def.bufferView = views.length;
    def.byteOffset = 0;
    views.push({ bytes });
  });
}

function glbDispose(sources) {
  const geos = new Set(), mats = new Set(), instances = new Set();
  for (const root of sources) root.traverse((mesh) => {
    if (!mesh.geometry) return;
    geos.add(mesh.geometry);
    if (mesh.material) mats.add(mesh.material);
    if (mesh.isInstancedMesh) instances.add(mesh);
  });
  for (const geometry of geos) geometry.dispose();
  for (const material of mats) material.dispose();
  for (const mesh of instances) mesh.dispose();
}

function glbFlatten(scene, triangles) {
  const detail = triangles <= GLB_DETAIL_LIMIT;
  const positions = detail ? new Float32Array(9 * triangles) : null;
  const normals = detail ? new Float32Array(9 * triangles) : null;
  const colors = detail ? new Float32Array(9 * triangles) : null;
  const bounds = new Box3(), color = new Color(), colorCounts = detail ? null : new Uint32Array(32 ** 3);
  const world = new Matrix4(), transform = new Matrix4(), normalMatrix = new Matrix3();
  const points = [new Vector3(), new Vector3(), new Vector3()];
  const indices = [0, 0, 0], face = new Vector3(), edge = new Vector3(), normal = new Vector3();
  let used = 0, dominantCount = 0;
  scene.updateMatrixWorld(true);
  scene.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const pos = geometry.getAttribute("position"), norm = geometry.getAttribute("normal"), rgb = geometry.getAttribute("color");
    const index = geometry.index, count = index?.count ?? pos.count;
    const materialColor = mesh.material.color;
    const instanceColors = mesh.instanceColor;
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      world.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(instance, transform);
        world.multiply(transform);
      }
      glbCheck(world.elements.every(Number.isFinite), "nonfinite world transform");
      // The inverse transpose reflects normals; swap corners to keep the same front face.
      const mirrored = world.determinant() < 0;
      if (detail) normalMatrix.getNormalMatrix(world);
      const r = materialColor.r * (instanceColors?.getX(instance) ?? 1);
      const g = materialColor.g * (instanceColors?.getY(instance) ?? 1);
      const b = materialColor.b * (instanceColors?.getZ(instance) ?? 1);
      for (let i = 0; i < count; i += 3) {
        indices[0] = i;
        indices[1] = i + (mirrored ? 2 : 1);
        indices[2] = i + (mirrored ? 1 : 2);
        for (let k = 0; k < 3; k++) {
          if (index) indices[k] = index.getX(indices[k]);
          const point = points[k].fromBufferAttribute(pos, indices[k]).applyMatrix4(world).multiplyScalar(5);
          glbCheck(Number.isFinite(Math.fround(point.x)) && Number.isFinite(Math.fround(point.y)) && Number.isFinite(Math.fround(point.z)),
            "position is outside the finite rendering range");
          bounds.expandByPoint(point);
        }
        if (detail) {
          face.subVectors(points[1], points[0]).cross(edge.subVectors(points[2], points[0])).normalize();
          if (!face.lengthSq()) face.set(0, 1, 0);
        }
        for (let k = 0; k < 3; k++) {
          const j = indices[k];
          const red = r * (rgb?.getX(j) ?? 1), green = g * (rgb?.getY(j) ?? 1), blue = b * (rgb?.getZ(j) ?? 1);
          glbCheck(red >= 0 && red <= 1 && green >= 0 && green <= 1 && blue >= 0 && blue <= 1,
            "vertex color is outside the finite linear RGB range");
          if (detail) {
            points[k].toArray(positions, used * 3);
            if (norm) normal.fromBufferAttribute(norm, j).applyNormalMatrix(normalMatrix);
            if (!norm || !Number.isFinite(normal.lengthSq()) || !normal.lengthSq()) normal.copy(face);
            normal.toArray(normals, used * 3);
            colors[used * 3] = red;
            colors[used * 3 + 1] = green;
            colors[used * 3 + 2] = blue;
          } else {
            const bucket = (Math.min(31, Math.floor(red * 32)) << 10)
              | (Math.min(31, Math.floor(green * 32)) << 5) | Math.min(31, Math.floor(blue * 32));
            if (++colorCounts[bucket] > dominantCount) {
              dominantCount = colorCounts[bucket];
              color.setRGB(red, green, blue);
            }
          }
          used++;
        }
      }
    }
  });
  glbCheck(used === triangles * 3 && !bounds.isEmpty()
    && bounds.getSize(edge).toArray().every((v) => Number.isFinite(Math.fround(v))), "invalid decoded mesh size or topology");
  if (!detail) return { parts: [], triangles, bounds, color };
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.boundingBox = bounds;
  return { parts: [{ geometry, channel: "toon" }], triangles };
}

async function parseGlbGeometry(bytes) {
  const { doc, bin } = glbUnpack(bytes);
  const required = glbList(doc.extensionsRequired);
  glbCheck(!required.includes("KHR_draco_mesh_compression") && !required.includes("EXT_meshopt_compression"),
    "required compressed geometry has no core glTF fallback");
  const views = glbBufferViews(doc, bin), accessors = glbAccessors(doc, views);
  const materials = glbMaterials(doc), meshes = glbValidateMeshes(doc, accessors, materials);
  const { nodes, roots, triangles, instanceColors } = glbScene(doc, meshes, accessors);
  glbLoaderViews(views, accessors, instanceColors);

  // Island assets are static geometry. Keep only the mesh attributes and base
  // color used by the planet shader. Texture/image, animation, skin and
  // extension payloads never reach the loader.
  const staticDoc = {
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: roots }], nodes, materials,
    meshes: meshes.map(({ primitives }) => ({ primitives })),
    accessors: accessors.map(({ def }) => def),
    bufferViews: views.map(({ bytes, stride }) => ({ byteLength: bytes.length, byteStride: stride })),
    extensionsUsed: [GLB_INSTANCING],
  };
  const sources = new Set(), meshLoads = [];
  const loader = new GLTFLoader().register((parser) => ({
    name: "PlanetEmbeddedViews",
    loadBufferView: (index) => {
      const data = views[index].bytes;
      return Promise.resolve(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    },
    loadMesh: (index) => {
      const task = parser.loadMesh(index).then((mesh) => {
        sources.add(mesh);
        return mesh;
      });
      meshLoads.push(task);
      return task;
    },
  }));
  try {
    const loaded = await loader.parseAsync(staticDoc, "");
    sources.add(loaded.scene);
    return glbFlatten(loaded.scene, triangles);
  } catch (error) {
    await Promise.allSettled(meshLoads);
    throw error;
  } finally {
    glbDispose(sources);
  }
}

const ASSET_FULL_LIMIT = 20_000;
const ASSET_SIMPLIFY_LIMIT = 60_000;
const budgetTriangles = (parts) => parts.reduce((total, { geometry }) => total + geometry.index.count / 3, 0);

function disposeAssetParts(parts, kept = []) {
  const live = new Set(kept.map(({ geometry }) => geometry));
  for (const geometry of new Set(parts.map((part) => part.geometry))) {
    if (!live.has(geometry)) geometry.dispose();
  }
}

function assetColorBucket(r, g, b) {
  const bin = (value) => Math.round(Math.max(0, Math.min(1, value)) * 16);
  return (bin(r) * 17 + bin(g)) * 17 + bin(b);
}

function assetCell(value, min, max, divisions) {
  if (value === min) return 0;
  if (value === max) return divisions + 1;
  return 1 + Math.min(divisions - 1, Math.floor((value - min) / (max - min) * divisions));
}

function clusterAssetPart(part, resolution) {
  const { geometry, channel } = part;
  if (geometry.index.count <= 36) return part;
  const divisions = Math.min(resolution, Math.max(2, Math.ceil(Math.sqrt(geometry.index.count / 3) * resolution / 64)));
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const { position, normal, color, uv, aLit } = geometry.attributes;
  const cells = divisions + 2;
  const clusters = new Map();
  const representative = [];
  const clusterByVertex = new Uint32Array(position.count);
  const index = geometry.index;
  const normalSteps = divisions > 5 ? 2 : 1;
  const normalBin = (n) => Math.round(Math.max(-1, Math.min(1, n)) * normalSteps) + normalSteps;
  const uvSteps = divisions > 5 ? 8 : 4;
  // Visit indexed vertices only. Each chosen vertex retains its original colour, normal and UV.
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (clusterByVertex[v]) continue;
    const x = assetCell(position.getX(v), min.x, max.x, divisions);
    const y = assetCell(position.getY(v), min.y, max.y, divisions);
    const z = assetCell(position.getZ(v), min.z, max.z, divisions);
    const n = normalBin(normal.getX(v)) * 25 + normalBin(normal.getY(v)) * 5 + normalBin(normal.getZ(v));
    const rgb = assetColorBucket(color.getX(v), color.getY(v), color.getZ(v));
    const body = (((x * cells + y) * cells + z) * 125 + n) * 4913 + rgb;
    // Keep emissive and glass vertices distinct, including across the UV seam of a sphere.
    const key = channel === "glass" ? `${body}/${aLit.getX(v)}/${Math.round(uv.getX(v) * uvSteps)}/${Math.round(uv.getY(v) * uvSteps)}` : body;
    let cluster = clusters.get(key);
    if (cluster === undefined) {
      cluster = representative.push(v);
      clusters.set(key, cluster);
    }
    clusterByVertex[v] = cluster;
  }

  const faces = new Set();
  const compact = new Uint32Array(representative.length);
  const selected = [], triangles = [];
  function pack(v) {
    if (!compact[v]) compact[v] = selected.push(representative[v]);
    return compact[v] - 1;
  }
  const stride = representative.length;
  for (let i = 0; i < index.count; i += 3) {
    const a = clusterByVertex[index.getX(i)] - 1;
    const b = clusterByVertex[index.getX(i + 1)] - 1;
    const c = clusterByVertex[index.getX(i + 2)] - 1;
    if (a === b || b === c || a === c) continue;
    // Identify duplicate faces cyclically so opposing sides of a flat panel both survive.
    const key = a < b && a < c ? (a * stride + b) * stride + c
      : b < c ? (b * stride + c) * stride + a : (c * stride + a) * stride + b;
    if (faces.has(key)) continue;
    faces.add(key);
    triangles.push(pack(a), pack(b), pack(c));
  }
  if (!triangles.length || triangles.length === index.count) return part;

  const reduced = new BufferGeometry();
  for (const name of channel === "glass" ? ["position", "normal", "color", "uv", "aLit"] : ["position", "normal", "color"]) {
    const attribute = geometry.getAttribute(name);
    const values = new Float32Array(selected.length * attribute.itemSize);
    for (let i = 0; i < selected.length; i++) {
      for (let j = 0; j < attribute.itemSize; j++) values[i * attribute.itemSize + j] = attribute.getComponent(selected[i], j);
    }
    reduced.setAttribute(name, new BufferAttribute(values, attribute.itemSize));
  }
  reduced.setIndex(triangles);
  reduced.computeBoundingBox();
  // A large cell can swallow a thin protrusion. Keep this part if an extremum vanished.
  if (!reduced.boundingBox.equals(geometry.boundingBox)) {
    reduced.dispose();
    return part;
  }
  return { geometry: reduced, channel };
}

function trimSmallAssetParts(parts, originals, triangleCount) {
  // r170 repeatedly scans all vertices and drops aLit. Only use it to trim a small residual on toon parts.
  let attempts = 0;
  for (let i = 0; i < parts.length && triangleCount > ASSET_FULL_LIMIT && attempts < 2; i++) {
    const { geometry, channel } = parts[i];
    const vertices = geometry.attributes.position.count;
    const shortfall = triangleCount - ASSET_FULL_LIMIT;
    if (channel !== "toon" || vertices < 48 || vertices > 384 || geometry.index.count > 1536 || shortfall > 48) continue;
    const facesAt = new Uint8Array(vertices);
    let suitable = true;
    for (let j = 0; j < geometry.index.count; j++) {
      if (++facesAt[geometry.index.getX(j)] > 16) {
        suitable = false;
        break;
      }
    }
    if (!suitable) continue;
    attempts++;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    let reduced;
    try { reduced = new SimplifyModifier().modify(geometry, Math.min(24, shortfall)); }
    catch { continue; }
    reduced.computeBoundingBox();
    if (reduced.index.count && reduced.index.count < geometry.index.count && reduced.boundingBox.equals(geometry.boundingBox)) {
      parts[i] = { geometry: reduced, channel };
      triangleCount -= (geometry.index.count - reduced.index.count) / 3;
      if (!originals.has(geometry)) geometry.dispose();
    } else reduced.dispose();
  }
  return triangleCount;
}

function assetBoundsPart(parts, bounds, sourceTriangles) {
  const samples = new Map();
  const sampleStep = Math.max(1, Math.floor(sourceTriangles / 512));
  let next = 0, seen = 0, main;
  for (const { geometry, channel } of parts) {
    const { index, attributes: { color, aLit } } = geometry;
    const end = seen + index.count / 3;
    for (; next < end; next += sampleStep) {
      const v = index.getX((next - seen) * 3 + (next / sampleStep) % 3);
      const rgb = [color.getX(v), color.getY(v), color.getZ(v)];
      const lit = channel === "glass" ? aLit.getX(v) : 0;
      const key = assetColorBucket(...rgb) * 4 + (channel !== "glass" ? 0 : lit === 4 ? 3 : lit === 1 ? 2 : 1);
      let sample = samples.get(key);
      if (!sample) {
        sample = { count: 0, rgb, channel, lit };
        samples.set(key, sample);
      }
      sample.count++;
      if (!main || sample.count > main.count) main = sample;
    }
    seen = end;
  }
  const { min, max } = bounds;
  const geometry = new BoxGeometry();
  const { position } = geometry.attributes;
  const vertices = position.count;
  const colors = new Float32Array(vertices * 3);
  for (let i = 0; i < vertices; i++) {
    position.setXYZ(i, position.getX(i) < 0 ? min.x : max.x,
      position.getY(i) < 0 ? min.y : max.y, position.getZ(i) < 0 ? min.z : max.z);
    colors.set(main.rgb, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  if (main.channel === "glass") {
    if (main.lit !== 4) remapGlassUv(geometry);
    geometry.setAttribute("aLit", new BufferAttribute(new Float32Array(vertices).fill(main.lit), 1));
  } else geometry.deleteAttribute("uv");
  return { geometry, channel: main.channel };
}

/** Takes ownership of parts. A replacement disposes every geometry it supersedes. */
function applyAssetBudget(parts, bounds) {
  const sourceTriangles = budgetTriangles(parts);
  if (sourceTriangles <= ASSET_FULL_LIMIT) return { parts, quality: "full" };
  if (sourceTriangles <= ASSET_SIMPLIFY_LIMIT) {
    const originals = new Set(parts.map(({ geometry }) => geometry));
    for (const divisions of [24, 12]) {
      const reduced = parts.map((part) => clusterAssetPart(part, divisions));
      const triangleCount = trimSmallAssetParts(reduced, originals, budgetTriangles(reduced));
      // 20k is the target; retain a useful reduction under the hard ceiling even if
      // reaching the target would erase separate components or their colour seams.
      if (triangleCount <= ASSET_FULL_LIMIT || (divisions === 12 && triangleCount < sourceTriangles)) {
        disposeAssetParts(parts, reduced);
        return { parts: reduced, quality: "simplified" };
      }
      disposeAssetParts(reduced, parts);
    }
  }
  const box = assetBoundsPart(parts, bounds, sourceTriangles);
  disposeAssetParts(parts);
  return { parts: [box], quality: "bounds" };
}

// Quantize only the island-batch adapter. The immutable GLB geometry itself retains its vertex colours.
const emissionTemplates = new WeakMap();
const MAX_PAINT_GROUPS = 12;

function emissionGroups(result) {
  const materials = new Map(), colour = new Color();
  for (const channel of ["toon", "glass"]) {
    const geo = result[channel];
    if (!geo) continue;
    const idx = geo.index, rgb = geo.attributes.color, lights = geo.attributes.aLit;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      const lit = lights ? Math.round((lights.getX(a) + lights.getX(b) + lights.getX(c)) / 3) : 0;
      const material = channel + lit;
      let m = materials.get(material);
      if (!m) {
        m = { geo, channel, lit, bins: new Map(), paints: [] };
        materials.set(material, m);
      }
      colour.setRGB((rgb.getX(a) + rgb.getX(b) + rgb.getX(c)) / 3, (rgb.getY(a) + rgb.getY(b) + rgb.getY(c)) / 3, (rgb.getZ(a) + rgb.getZ(b) + rgb.getZ(c)) / 3);
      const key = colour.getHex() & 0xf8f8f8;
      let bin = m.bins.get(key);
      if (!bin) {
        bin = { color: new Color(0, 0, 0), indices: [] };
        m.bins.set(key, bin);
      }
      bin.color.add(colour);
      bin.indices.push(a, b, c);
    }
  }
  const dist = (a, b) => (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;
  let total = 0;
  for (const m of materials.values()) {
    let first;
    for (const bin of m.bins.values()) {
      bin.color.multiplyScalar(3 / bin.indices.length);
      if (!first || bin.indices.length > first.indices.length) first = bin;
    }
    m.paints.push(first);
    total++;
  }
  // Pick frequently used, visibly distinct colours. Every channel/light kind retains its own paint.
  while (total < MAX_PAINT_GROUPS) {
    let best, owner, score = 0;
    for (const m of materials.values()) for (const bin of m.bins.values()) {
      const nearest = Math.min(...m.paints.map(p => dist(p.color, bin.color)));
      const value = nearest * Math.sqrt(bin.indices.length);
      if (value > score) {
        score = value;
        best = bin;
        owner = m;
      }
    }
    if (!best) break;
    owner.paints.push(best);
    total++;
  }
  const groups = [];
  for (const m of materials.values()) {
    const indices = m.paints.map(() => []);
    for (const bin of m.bins.values()) {
      let closest = 0;
      for (let j = 1; j < m.paints.length; j++)if (dist(m.paints[j].color, bin.color) < dist(m.paints[closest].color, bin.color)) closest = j;
      for (const i of bin.indices) indices[closest].push(i);
    }
    for (const [j, faces] of indices.entries()) {
      if (!faces.length) continue;
      const used = new Map(), index = [];
      for (const i of faces) {
        if (!used.has(i)) used.set(i, used.size);
        index.push(used.get(i));
      }
      const g = new BufferGeometry();
      g.setIndex(index);
      for (const name of ["position", "normal", "uv"]) {
        const src = m.geo.getAttribute(name);
        if (!src) continue;
        const values = new Float32Array(used.size * src.itemSize);
        for (const [old, v] of used) for (let k = 0; k < src.itemSize; k++)values[v * src.itemSize + k] = src.getComponent(old, k);
        g.setAttribute(name, new BufferAttribute(values, src.itemSize));
      }
      groups.push({ geometry: g, color: m.paints[j].color.getHex(), channel: m.channel, lit: m.lit });
    }
  }
  return groups;
}

/** Emit fresh, caller-owned geometries in model mm. opt.mat defaults to MAT.wall (other options pass through to put).
 * A failed asset still emits its question mark. A failed callback is reported instead of escaping to the scene.
 */
export function emitAsset(result, put, glass, opts) {
  try {
    if (!result || !(result.toon || result.glass)) result = placeholder(Error("缺少模型几何"));
    let groups = emissionTemplates.get(result);
    if (!groups) {
      groups = emissionGroups(result);
      emissionTemplates.set(result, groups);
    }
    if (groups.some(g => typeof (g.channel === "glass" ? glass : put) !== "function")) throw Error("缺少模型输出通道");
    const { mat = MAT.wall, uv = null, ...opt } = opts ?? {};
    for (const g of groups) {
      const owned = g.geometry.clone();
      owned.userData = {};
      if (g.channel === "glass") glass(owned, g.color, g.lit);
      else put(owned, g.color, mat, uv, opt);
    }
    return { ok: result.ok, groups: groups.length, ...(result.ok ? {} : { error: result.error }) };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "模型输出失败" }; }
}

/** Structural and rendering-budget checks for a self-contained GLB 2.0, without starting WebGL. */
const MAX_TRIS = 200_000;
const DECODE_BYTES = 128 * 1024 * 1024;
const TYPES = {
  5120: ["readInt8", 1], 5121: ["readUInt8", 1], 5122: ["readInt16LE", 2],
  5123: ["readUInt16LE", 2], 5125: ["readUInt32LE", 4], 5126: ["readFloatLE", 4],
};
const LANES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const integer = n => Number.isSafeInteger(n) && n >= 0;
function check(ok, reason) { if (!ok) throw Error("GLB：" + reason); }
const vector = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const ref = (arr, i) => {
  check(integer(i) && i < arr.length, "索引不在表内");
  return arr[i];
};

function unpack(data) {
  check(data.length >= 20 && data.length <= 20 * 1024 * 1024 && data.readUInt32LE(0) === 0x46546c67 && data.readUInt32LE(4) === 2 && data.readUInt32LE(8) === data.length, "文件头或长度无效");
  let doc, bin;
  for (let offset = 12; offset < data.length;) {
    check(offset + 8 <= data.length, "数据块头被截断");
    const size = data.readUInt32LE(offset), type = data.readUInt32LE(offset + 4), start = offset + 8;
    check(size % 4 === 0 && size <= data.length - start, "数据块长度无效");
    const bytes = data.subarray(start, start + size);
    if (offset === 12) {
      check(type === 0x4e4f534a, "首块必须是 glTF JSON");
      doc = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } else if (type === 0x004e4942) {
      check(!bin, "重复的 BIN 块");
      bin = bytes;
    }
    offset = start + size;
  }
  check(doc?.asset?.version === "2.0", "需要 glTF 2.0");
  const pending = [doc];
  while (pending.length) {
    const v = pending.pop();
    if (v && typeof v === "object") { for (const child of Object.values(v)) pending.push(child); }
    else if (typeof v === "number") check(Number.isFinite(v), "包含非有限数值");
  }
  return { doc, bin };
}

function dataUri(uri) {
  check(typeof uri === "string" && /^data:[^,]*;base64,/i.test(uri), "请将模型资源嵌入 GLB，不能依赖外部文件");
  const text = uri.slice(uri.indexOf(",") + 1);
  check(/^[\da-z+/]*={0,2}$/i.test(text), "内嵌资源编码无效");
  return Buffer.from(text, "base64");
}

function readers(doc, bin) {
  const buffers = (doc.buffers ?? []).map((b, i) => {
    const data = b.uri === undefined && i === 0 ? bin : dataUri(b.uri);
    check(data && integer(b.byteLength) && b.byteLength <= data.length, "缓冲区长度无效");
    return data.subarray(0, b.byteLength);
  });
  const views = (doc.bufferViews ?? []).map(v => {
    const data = ref(buffers, v.buffer), start = v.byteOffset ?? 0;
    check(integer(start) && integer(v.byteLength) && start + v.byteLength <= data.length, "bufferView 超出缓冲区");
    const stride = v.byteStride;
    if (stride !== undefined) check(integer(stride) && stride >= 4 && stride <= 252 && stride % 4 === 0, "交错顶点步长无效");
    return { data: data.subarray(start, start + v.byteLength), stride };
  });
  for (const im of doc.images ?? []) {
    if (im.uri !== undefined) dataUri(im.uri); else ref(views, im.bufferView);
  }
  let bytes = 0;
  const result = (doc.accessors ?? []).map(a => {
    check(Object.hasOwn(TYPES, a.componentType) && Object.hasOwn(LANES, a.type) && integer(a.count) && a.count > 0, "accessor 类型或数量无效");
    const [method, width] = TYPES[a.componentType], lanes = LANES[a.type], dim = a.type.startsWith("MAT") ? Math.sqrt(lanes) : 0;
    const columnBytes = dim ? Math.ceil(dim * width / 4) * 4 : 0, packed = dim ? dim * columnBytes : lanes * width;
    const offset = lane => dim ? Math.floor(lane / dim) * columnBytes + (lane % dim) * width : lane * width;
    bytes += a.count * packed;
    check(bytes <= DECODE_BYTES, "解码后的属性超过 128 MiB");
    function stream(viewId, byteOffset, count, allowStride) {
      const view = ref(views, viewId), step = allowStride ? (view.stride ?? packed) : packed;
      check(integer(byteOffset) && step >= packed && byteOffset + (count - 1) * step + packed <= view.data.length, "属性数据越界");
      return (i, j) => view.data[method](byteOffset + i * step + offset(j));
    }
    const base = a.bufferView === undefined ? () => 0 : stream(a.bufferView, a.byteOffset ?? 0, a.count, true);
    let overrides, values;
    if (a.sparse) {
      const s = a.sparse;
      check(integer(s.count) && s.count > 0 && s.count <= a.count && [5121, 5123, 5125].includes(s.indices?.componentType), "稀疏索引无效");
      const [read, iw] = TYPES[s.indices.componentType], v = ref(views, s.indices.bufferView), at = s.indices.byteOffset ?? 0;
      check(integer(at) && at + s.count * iw <= v.data.length, "稀疏索引越界");
      overrides = new Map();
      let prev = -1;
      for (let i = 0; i < s.count; i++) {
        const k = v.data[read](at + i * iw);
        check(k > prev && k < a.count, "稀疏索引顺序无效");
        overrides.set(k, i);
        prev = k;
      }
      values = stream(s.values.bufferView, s.values.byteOffset ?? 0, s.count, false);
    }
    const get = (i, j) => {
      const k = overrides?.get(i), v = k === undefined ? base(i, j) : values(k, j);
      if (!a.normalized || a.componentType === 5126) return v;
      const signed = a.componentType === 5120 || a.componentType === 5122;
      return Math.max(signed ? -1 : 0, v / (2 ** (width * 8 - (signed ? 1 : 0)) - 1));
    };
    if (a.componentType === 5126 && (a.bufferView !== undefined || a.sparse)) {
      for (let i = 0; i < a.count; i++)for (let j = 0; j < lanes; j++)check(Number.isFinite(get(i, j)), "浮点属性含 NaN 或 Infinity");
    }
    return { get, count: a.count, type: a.type, component: a.componentType, normalized: !!a.normalized };
  });
  return result;
}

const emptyBounds = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
function include(b, p) {
  for (let k = 0; k < 3; k++) {
    b.min[k] = Math.min(b.min[k], p[k]);
    b.max[k] = Math.max(b.max[k], p[k]);
  }
}
function matrix(n) {
  if (n.matrix !== undefined) {
    check(vector(n.matrix, 16), "节点矩阵无效");
    return n.matrix;
  }
  const t = n.translation ?? [0, 0, 0], s = n.scale ?? [1, 1, 1], q = n.rotation ?? [0, 0, 0, 1];
  check(vector(t, 3) && vector(s, 3) && vector(q, 4), "节点变换无效");
  const [x, y, z, w] = q;
  return [(1 - 2 * y * y - 2 * z * z) * s[0], (2 * x * y + 2 * z * w) * s[0], (2 * x * z - 2 * y * w) * s[0], 0,
  (2 * x * y - 2 * z * w) * s[1], (1 - 2 * x * x - 2 * z * z) * s[1], (2 * y * z + 2 * x * w) * s[1], 0,
  (2 * x * z + 2 * y * w) * s[2], (2 * y * z - 2 * x * w) * s[2], (1 - 2 * x * x - 2 * y * y) * s[2], 0, ...t, 1];
}
function transformed(out, box, m) {
  if (box.min[0] === Infinity) return;
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const p = [0, 1, 2].map(i => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
    check(p.every(v => Number.isFinite(Math.fround(v))), "节点尺寸超出渲染范围");
    include(out, p);
  }
}
export function inspectGlb(data) {
  const { doc, bin } = unpack(data);
  // The host needs readable accessor values to check floats as well as the draw count.
  const compressed = (doc.extensionsRequired ?? []).some(k => ["KHR_draco_mesh_compression", "EXT_meshopt_compression"].includes(k));
  check(!compressed, "当前宿主不能核对必需的压缩网格，请导出带未压缩顶点的 GLB");
  const access = readers(doc, bin), positionBounds = new Map(), indexMax = new Map();
  const meshes = (doc.meshes ?? []).map(mesh => {
    const bounds = emptyBounds();
    let tris = 0;
    check(Array.isArray(mesh.primitives) && mesh.primitives.length > 0, "缺少网格图元");
    for (const p of mesh.primitives) {
      const pos = ref(access, p.attributes?.POSITION);
      check(pos.type === "VEC3", "POSITION 必须为三分量");
      for (const i of Object.values(p.attributes)) check(ref(access, i).count === pos.count, "顶点属性长度不一致");
      if (!positionBounds.has(pos)) {
        const b = emptyBounds();
        for (let i = 0; i < pos.count; i++)include(b, [pos.get(i, 0), pos.get(i, 1), pos.get(i, 2)]);
        positionBounds.set(pos, b);
      }
      const box = positionBounds.get(pos);
      include(bounds, box.min);
      include(bounds, box.max);
      let count = pos.count;
      if (p.indices !== undefined) {
        const idx = ref(access, p.indices);
        check(idx.type === "SCALAR" && !idx.normalized && [5121, 5123, 5125].includes(idx.component), "三角面索引格式无效");
        count = idx.count;
        if (!indexMax.has(idx)) {
          let top = 0;
          for (let i = 0; i < count; i++)top = Math.max(top, idx.get(i, 0));
          indexMax.set(idx, top);
        }
        check(indexMax.get(idx) < pos.count, "三角面索引越界");
      }
      const mode = p.mode ?? 4;
      check(integer(mode) && mode <= 6, "图元模式无效");
      tris += mode === 4 ? Math.floor(count / 3) : mode >= 5 ? Math.max(0, count - 2) : 0;
    }
    return { bounds, tris };
  });
  check(meshes.length > 0, "缺少可绘制网格");
  let triangles = meshes.reduce((n, m) => n + m.tris, 0);
  check(triangles <= MAX_TRIS, "模型超过 20 万个三角形");
  const nodes = doc.nodes ?? [], parents = new Set();
  const parts = nodes.map(n => {
    for (const c of n.children ?? []) {
      ref(nodes, c);
      check(!parents.has(c), "节点重复挂载");
      parents.add(c);
    }
    const transform = matrix(n), bounds = emptyBounds();
    if (n.mesh === undefined) return { transform, bounds, tris: 0 };
    const mesh = ref(meshes, n.mesh), inst = n.extensions?.EXT_mesh_gpu_instancing;
    if (!inst) return { transform, bounds: mesh.bounds, tris: mesh.tris };
    const attrs = Object.entries(inst.attributes ?? {}).map(([key, j]) => [key, ref(access, j)]);
    const count = attrs[0]?.[1].count;
    check(count && count <= 200_000 && attrs.every(([, a]) => a.count === count), "实例数量无效");
    const tris = count * mesh.tris;
    check(tris <= MAX_TRIS, "实例超过 20 万个三角形");
    for (let j = 0; j < count; j++) {
      const trs = {};
      for (const [key, a] of attrs) {
        const field = { TRANSLATION: "translation", ROTATION: "rotation", SCALE: "scale" }[key];
        if (field) trs[field] = Array.from({ length: LANES[a.type] }, (_, k) => a.get(j, k));
      }
      transformed(bounds, mesh.bounds, matrix(trs));
    }
    return { transform, bounds, tris };
  });
  const cache = new Map(), visiting = new Set();
  function cost(i) {
    if (cache.has(i)) return cache.get(i);
    const n = ref(nodes, i);
    check(!visiting.has(i) && visiting.size < 256, "节点循环或层级过深");
    visiting.add(i);
    let sum = parts[i].tris;
    for (const j of n.children ?? []) sum += cost(j);
    check(sum <= MAX_TRIS, "场景超过 20 万个三角形");
    visiting.delete(i);
    cache.set(i, sum);
    return sum;
  }
  nodes.forEach((_, i) => cost(i));
  const scenes = doc.scenes?.length ? doc.scenes : [{ nodes: nodes.map((_, i) => i).filter(i => !parents.has(i)) }];
  const selected = ref(scenes, doc.scene ?? 0);
  for (const scene of scenes) {
    let drawn = 0;
    const roots = new Set();
    for (const i of scene.nodes ?? []) {
      check(!roots.has(i) && !parents.has(i), "场景根节点重复或并非根节点");
      roots.add(i);
      drawn += cost(i);
    }
    triangles = Math.max(triangles, drawn);
  }
  check(triangles <= MAX_TRIS, "实例场景超过 20 万个三角形");
  // Compose ancestor transforms before projecting each mesh's bounds. Successive
  // rotations can cancel; re-boxing at each ancestor would inflate the reported size.
  const out = emptyBounds(), pending = (selected.nodes ?? []).map(i => [i, matrix({})]);
  while (pending.length) {
    const [i, parent] = pending.pop(), local = parts[i].transform, world = [];
    for (let col = 0; col < 4; col++)for (let row = 0; row < 4; row++) {
      world.push(parent[row] * local[4 * col] + parent[row + 4] * local[4 * col + 1] + parent[row + 8] * local[4 * col + 2] + parent[row + 12] * local[4 * col + 3]);
    }
    transformed(out, parts[i].bounds, world);
    for (const child of nodes[i].children ?? []) pending.push([child, world]);
  }
  const size = out.max.map((v, i) => (v - out.min[i]) * 5); // glTF metres → planet model millimetres.
  check(vector(size, 3) && size.every(n => n >= 0 && Number.isFinite(Math.fround(n))), "所选场景没有有效的几何尺寸");
  return { size, triangles };
}

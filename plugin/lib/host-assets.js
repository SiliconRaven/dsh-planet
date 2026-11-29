/** Import and manage self-contained player models. */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, realpath, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { extname, isAbsolute, join, relative, sep } from "node:path";
import { inspectGlb } from "./host-glb.js";
import { expandParametricBuilding, isParametricBuilding } from "./host-parametric.js";
import { atomicWriteJson } from "./host-summary-store.js";

const MiB = 1024 * 1024;
const META_LIMIT = 8192;
const ID = /^asset-[a-f0-9-]{36}$/;
const MODEL_FILE = { blocks: "model.json", glb: "model.glb" };
const MODEL_LIMIT = { blocks: 2 * MiB, glb: 20 * MiB };
const vector = (a, n) => Array.isArray(a) && a.length === n && a.every(v => Number.isFinite(v) && Number.isFinite(Math.fround(v)));
const cleanLabel = (s) => typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim() : "";
const label = (s, n) => Array.from(cleanLabel(s)).slice(0, n).join("");
const modelUrl = (id, type) => `/api/dsh-planet/assets/file?id=${id}&path=${MODEL_FILE[type]}`;
const modelHash = (type, bytes) => `${type}:${createHash("sha256").update(bytes).digest("hex")}`;
const tooLarge = (message) => Object.assign(new Error(message), { code: "too_large" });
const providedId = (id) => typeof id === "string" && Boolean(id.trim());
const assetError = (message, code) => ({ ok: false, errors: [message], ...(code && { code }) });
const sameDirectory = (before, after) => after.isDirectory() && before.dev === after.dev && before.ino === after.ino;

function assetTags(values) {
  if (!Array.isArray(values)) return null;
  const tags = new Set();
  for (const value of values) {
    if (typeof value !== "string") return null;
    const tag = value.trim();
    if (!tag) continue;
    if (Array.from(tag).length > 20) return null;
    tags.add(tag);
    if (tags.size > 8) return null;
  }
  return [...tags];
}

function normalizeDoor(raw) {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw Error("door 配置无效");
  if (!vector(raw.pos, 3)) throw Error("door.pos 必须是 [x, y, z] 有限数值");
  const finitePos = (n) => Number.isFinite(n) && Number.isFinite(Math.fround(n)) && n > 0 && n <= 200;
  if (!finitePos(raw.w) || !finitePos(raw.h)) throw Error("door.w 和 door.h 必须是 (0, 200] 毫米的有限正数");
  if (raw.color !== undefined && (typeof raw.color !== "string" || !/^#[\da-f]{6}$/i.test(raw.color))) {
    throw Error("door.color 必须是 #rrggbb 格式");
  }
  if (raw.arch !== undefined && typeof raw.arch !== "boolean") {
    throw Error("door.arch 必须是布尔值");
  }
  return {
    pos: [raw.pos[0], raw.pos[1], raw.pos[2]],
    w: raw.w,
    h: raw.h,
    ...(raw.color ? { color: raw.color } : {}),
    ...(raw.arch ? { arch: true } : {}),
  };
}

function assetMetadata(raw, id) {
  if (raw?.id !== id || !Object.hasOwn(MODEL_FILE, raw.type) || !vector(raw.size, 3) || raw.size.some(n => n < 0) ||
    !Number.isSafeInteger(raw.triangles) || raw.triangles < 0 || raw.triangles > 200_000 || !Number.isFinite(raw.at)) return null;
  let door = null;
  if (raw.door != null) {
    try { door = normalizeDoor(raw.door); } catch { door = null; }
  }
  return {
    id, name: label(raw.name, 128), type: raw.type, size: raw.size, triangles: raw.triangles,
    by: label(raw.by, 220), at: raw.at, url: modelUrl(id, raw.type),
    ai: !Object.hasOwn(raw, "ai") || raw.ai === true, tags: assetTags(raw.tags) ?? [],
    ...(door ? { door } : {}),
  };
}

const round2 = (n) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

function polygonArea2(points) {
  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, z0] = points[i];
    const [x1, z1] = points[(i + 1) % points.length];
    area2 += x0 * z1 - x1 * z0;
  }
  return area2;
}

function partBox(part) {
  const { pos, rot } = part;
  // Three's default Euler order is XYZ.
  const [a, b, c] = rot.map(Math.cos), [u, v, w] = rot.map(Math.sin);
  const rows = [[b * c, -b * w, v], [a * w + u * v * c, a * c - u * v * w, -u * b], [u * w - a * v * c, u * c + a * v * w, a * b]];
  if (part.shape === "extrude") {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const hy = part.h / 2;
    for (const [px, pz] of part.points) {
      for (const py of [-hy, hy]) {
        for (let j = 0; j < 3; j++) {
          const val = pos[j] + rows[j][0] * px + rows[j][1] * py + rows[j][2] * pz;
          if (val < min[j]) min[j] = val;
          if (val > max[j]) max[j] = val;
        }
      }
    }
    return { min, max };
  }
  const { size } = part;
  const min = [0, 0, 0], max = [0, 0, 0];
  rows.forEach((row, j) => {
    const radius = row.reduce((sum, m, k) => sum + Math.abs(m) * size[k] / 2, 0);
    min[j] = pos[j] - radius;
    max[j] = pos[j] + radius;
  });
  return { min, max };
}

function blockGeometryStats(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const boxes = parts.map((part) => {
    const box = partBox(part);
    for (let j = 0; j < 3; j++) {
      min[j] = Math.min(min[j], box.min[j]);
      max[j] = Math.max(max[j], box.max[j]);
    }
    return box;
  });
  const dims = max.map((v, i) => v - min[i]);
  if (!vector(dims, 3)) throw Error("模型尺寸超出可渲染范围");
  const center = min.map((v, i) => (v + max[i]) / 2);
  const bounds = {
    min: min.map(round2),
    max: max.map(round2),
    center: center.map(round2),
  };
  const warnings = [];
  if (min[1] > 2) {
    warnings.push(`模型底面悬空在 y=${bounds.min[1]}mm，应该贴着 y=0 地面`);
  } else if (min[1] < -4) {
    warnings.push(`模型底面埋进地下 y=${bounds.min[1]}mm`);
  }
  const [w, , d] = dims;
  if (Math.hypot(center[0], center[2]) > Math.max(6, Math.min(w, d) * 0.3)) {
    warnings.push(`模型水平中心偏移原点 (${bounds.center[0]}, ${bounds.center[2]})，放进地块后会偏出占地框`);
  }
  const tol = 2;
  const floating = [];
  for (let i = 0; i < boxes.length; i++) {
    const part = boxes[i];
    if (part.min[1] <= 2) continue;
    let supported = false;
    for (let j = 0; j < boxes.length; j++) {
      if (i === j) continue;
      const other = boxes[j];
      if (other.min[1] < part.min[1] && part.min[1] <= other.max[1] + tol
        && part.min[0] <= other.max[0] + tol && part.max[0] >= other.min[0] - tol
        && part.min[2] <= other.max[2] + tol && part.max[2] >= other.min[2] - tol) {
        supported = true;
        break;
      }
    }
    if (!supported) floating.push(i);
  }
  if (floating.length) {
    const sample = floating.slice(0, 3).map((idx) => `#${idx}`).join("、");
    const extra = floating.length > 3 ? ` 等 ${floating.length} 块` : "";
    warnings.push(`检测到悬空部件（parts ${sample}${extra} 未接触下方部件或 y=0 地面）`);
  }
  return { size: dims, bounds, warnings };
}

export function inspectBlocks(raw) {
  let parametric = null, anchors = null;
  if (isParametricBuilding(raw)) {
    raw = expandParametricBuilding(raw);
    parametric = raw.parametric ?? true;
    if (raw.anchors && typeof raw.anchors === "object") anchors = raw.anchors;
  }
  if (!Array.isArray(raw?.parts) || !raw.parts.length) throw Error("积木模型需要 1–2000 个 parts");
  if (raw.parts.length > 2000) throw tooLarge("积木模型需要 1–2000 个 parts");
  if (raw.lines !== undefined && typeof raw.lines !== "boolean") throw Error("模型的 lines 必须是布尔值");
  if (raw.outline !== undefined && typeof raw.outline !== "boolean") throw Error("模型的 outline 必须是布尔值");
  const door = normalizeDoor(raw.door);
  // The client uses 12 radial segments for cylinders and cones, 12 × 8 for spheres, 8 tris for wedge/gable, 68 for arch.
  const costs = { box: 12, cyl: 48, cone: 24, sphere: 168, wedge: 8, gable: 8, arch: 68 };
  let triangles = 0;
  const parts = raw.parts.map((p, i) => {
    if (!p) throw Error(`第 ${i + 1} 块的 shape 无效`);
    const { shape, size, pos = [0, 0, 0], rot = [0, 0, 0], color = "#ffffff", mat = "toon", lines } = p;
    if (!vector(pos, 3) || !vector(rot, 3)) throw Error(`第 ${i + 1} 块的尺寸、位置或角度无效`);
    if (typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color) || !["toon", "glass", "window", "glow"].includes(mat)) throw Error(`第 ${i + 1} 块的颜色或材质无效`);
    if (lines !== undefined && typeof lines !== "boolean") throw Error(`第 ${i + 1} 块的 lines 必须是布尔值`);
    if (shape === "extrude") {
      const pts = p.points;
      if (!Array.isArray(pts) || pts.length < 3 || pts.length > 24 || !pts.every(pt => vector(pt, 2))) {
        throw Error(`第 ${i + 1} 块的 extrude 需要 3–24 个 [x, z] 顶点`);
      }
      if (Math.abs(polygonArea2(pts)) <= 1e-3) throw Error(`第 ${i + 1} 块的 extrude 多边形面积不能为零`);
      if (size !== undefined && (!vector(size, 3) || size.some(n => n <= 0))) throw Error(`第 ${i + 1} 块的尺寸、位置或角度无效`);
      const h = p.h ?? size?.[1];
      if (!Number.isFinite(h) || !Number.isFinite(Math.fround(h)) || h <= 0) throw Error(`第 ${i + 1} 块的 extrude 需要正的高度 h`);
      triangles += pts.length * 4;
      const out = { shape, points: pts.map(([x, z]) => [x, z]), h, pos, rot, color, mat };
      if (size !== undefined) out.size = size;
      if (lines !== undefined) out.lines = lines;
      return out;
    }
    if (!Object.hasOwn(costs, shape)) throw Error(`第 ${i + 1} 块的 shape 无效`);
    if (!vector(size, 3) || size.some(n => n <= 0)) throw Error(`第 ${i + 1} 块的尺寸、位置或角度无效`);
    triangles += costs[shape];
    const out = { shape, size, pos, rot, color, mat };
    if (shape === "arch" && p.opening !== undefined) {
      if (!Number.isFinite(p.opening) || !Number.isFinite(Math.fround(p.opening))) throw Error(`第 ${i + 1} 块的 arch.opening 无效`);
      out.opening = Math.max(0.35, Math.min(0.82, p.opening));
    }
    if (lines !== undefined) out.lines = lines;
    return out;
  });
  if (triangles > 200_000) throw tooLarge("模型超过 20 万个三角形");
  const { size, bounds, warnings } = blockGeometryStats(parts);
  const model = { parts };
  if (raw.lines !== undefined) model.lines = raw.lines;
  if (raw.outline !== undefined) model.outline = raw.outline;
  if (door) model.door = door;
  if (parametric) model.parametric = parametric;
  if (anchors) model.anchors = anchors;
  return {
    model, size, triangles, bounds, warnings,
    ...(door ? { door } : {}),
    ...(parametric ? { parametric } : {}),
    ...(anchors ? { anchors } : {}),
  };
}

function modelName(value) {
  const name = label(value, 128);
  if (!name) throw Error("请填写资产名称");
  return name;
}

function prepareModel(type, bytes) {
  if (!Object.hasOwn(MODEL_LIMIT, type) || !Buffer.isBuffer(bytes) || !bytes.length) throw Error("模型格式或数据无效");
  if (bytes.length > MODEL_LIMIT[type]) throw tooLarge("文件超过大小上限");
  if (type === "glb") return { info: inspectGlb(bytes), bytes };
  const info = inspectBlocks(JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/u, "")));
  return { info, bytes: Buffer.from(JSON.stringify(info.model)) };
}

function invalidModel(error) {
  const message = error instanceof SyntaxError || error instanceof TypeError ? "模型格式或 JSON 结构无效" :
    error?.code && error.code !== "too_large" ? "无法读取模型或写入资产库" : error?.message ?? "无法校验模型";
  const oversized = error?.code === "too_large" || /超过 (?:20 万个三角形|128 MiB)/u.test(message);
  return { ok: false, errors: [message], ...(oversized && { code: "too_large" }) };
}

/** Read a regular file through one descriptor, with a byte ceiling even if the source changes. */
async function limitedFile(path, limit) {
  const file = await open(path, "r");
  try {
    const st = await file.stat();
    if (!st.isFile() || st.size < 1) throw Error("文件为空、不是普通文件或超过大小上限");
    if (st.size > limit) throw tooLarge("文件超过大小上限");
    const buffer = Buffer.alloc(st.size + 1);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await file.read(buffer, used, buffer.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== st.size) throw Error("导入时文件发生变化，请重试");
    return buffer.subarray(0, used);
  } finally { await file.close(); }
}

export function createAssetHost(storeDir, { now = Date.now, warn, hideUncommittedBundles = false,
  usedBy = () => [], withReferenceLock = (task) => task() } = {}) {
  const dir = join(storeDir, "assets"), index = new Map();
  let writes = Promise.resolve();
  try {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (!item.isDirectory() || !ID.test(item.name)) continue;
      if (hideUncommittedBundles && existsSync(join(dir, item.name, ".bundle-owner"))) continue;
      try {
        const meta = join(dir, item.name, "asset.json"), stat = lstatSync(meta);
        if (!stat.isFile() || stat.size > META_LIMIT) continue;
        const asset = assetMetadata(JSON.parse(readFileSync(meta, "utf8")), item.name);
        if (!asset || !lstatSync(join(dir, item.name, MODEL_FILE[asset.type])).isFile()) continue;
        index.set(asset.id, asset);
      } catch { warn?.(`[dsh-planet] unreadable asset metadata: ${item.name}`); }
    }
  } catch (err) { if (err.code !== "ENOENT") warn?.("[dsh-planet] cannot read asset library"); }

  const list = () => structuredClone([...index.values()].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)));
  const blockedIds = () => new Set([...index.values()].filter((asset) => !asset.ai).map((asset) => asset.id));

  function serialize(task) {
    const result = writes.then(task);
    writes = result.catch(() => {});
    return result;
  }

  async function assetFile(id, name) {
    const base = await realpath(dir), file = await realpath(join(dir, id, name));
    return relative(base, file) === [id, name].join(sep) ? file : null;
  }

  async function existingMetadata(asset) {
    const path = await assetFile(asset.id, "asset.json");
    if (!path) throw Error("invalid asset path");
    const raw = JSON.parse((await limitedFile(path, META_LIMIT)).toString("utf8"));
    if (assetMetadata(raw, asset.id)?.type !== asset.type) throw Error("invalid asset metadata");
    return { path, raw };
  }

  async function confinedDirectory(parent, name) {
    const path = join(parent, name);
    if (!(await lstat(path)).isDirectory() || await realpath(path) !== path) throw Error("invalid asset directory");
    return path;
  }

  async function readModel(id) {
    const asset = index.get(id);
    if (!asset) throw Object.assign(new Error("找不到资产"), { code: "not_found" });
    const file = await assetFile(id, MODEL_FILE[asset.type]);
    if (!file) throw Error("无效资产路径");
    return { asset: structuredClone(asset), bytes: await limitedFile(file, MODEL_LIMIT[asset.type]) };
  }

  function newAsset(name, type, info, by) {
    const id = "asset-" + randomUUID();
    return {
      id, name, type, size: info.size, triangles: info.triangles, by: label(by, 220) || "user", at: now(),
      url: modelUrl(id, type), ai: true, tags: [],
      ...(info.door ? { door: info.door } : {}),
    };
  }

  function withBundleAssets(rows, by, task) {
    return serialize(async () => {
      let prepared;
      try {
        prepared = rows.map(({ id, name, type, bytes }) => {
          const title = modelName(name);
          const model = prepareModel(type, bytes);
          return { id, type, title, ...model, hash: modelHash(type, model.bytes) };
        });
      } catch (error) {
        return invalidModel(error);
      }

      try {
        const needed = new Set(prepared.map(({ hash }) => hash));
        const types = new Set(prepared.map(({ type }) => type));
        const matched = new Map();
        const existing = [...index.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
        for (const asset of existing) {
          if (!needed.size) break;
          if (!types.has(asset.type)) continue;
          const { bytes } = await readModel(asset.id);
          const hash = modelHash(asset.type, bytes);
          if (needed.delete(hash)) matched.set(hash, asset);
        }

        const mapping = new Map(), assets = [], fresh = [];
        for (const row of prepared) {
          let asset = matched.get(row.hash);
          if (!asset) {
            asset = newAsset(row.title, row.type, row.info, by);
            matched.set(row.hash, asset);
            fresh.push({ asset, filename: MODEL_FILE[row.type], bytes: row.bytes });
          }
          mapping.set(row.id, asset.id);
          assets.push(structuredClone(asset));
        }

        // The caller commits the files and presets before fresh IDs become visible to asset readers.
        const result = await task({ mapping, assets, fresh: fresh.map((row) => ({ ...row, asset: structuredClone(row.asset) })) });
        if (typeof result?.ok !== "boolean") throw Error("invalid bundle transaction result");
        if (result.ok) for (const { asset } of fresh) index.set(asset.id, asset);
        return result;
      } catch (error) {
        if (error?.code === "too_large") return invalidModel(error);
        return { ok: false, code: "storage_error", errors: ["无法读取现有资产或保存分享包"] };
      }
    });
  }

  function updateMetadata(id, field, value, errorMessage) {
    if (!providedId(id)) return Promise.resolve(assetError("需要资产 ID"));
    return serialize(async () => {
      const current = index.get(id);
      if (!current) return assetError("找不到资产", "not_found");
      try {
        const { path, raw } = await existingMetadata(current);
        const next = { ...raw, [field]: value };
        if (raw[field] !== value) {
          if (Buffer.byteLength(JSON.stringify(next, null, 2), "utf8") > META_LIMIT) throw Error("invalid asset metadata");
          await atomicWriteJson(path, next);
        }
        const asset = assetMetadata(next, id);
        index.set(id, asset);
        return { ok: true, asset: structuredClone(asset) };
      } catch {
        warn?.(`[dsh-planet] could not save asset metadata: ${id}`);
        return assetError(errorMessage, "storage_error");
      }
    });
  }

  function setAi(id, ai) {
    if (!providedId(id) || typeof ai !== "boolean") return Promise.resolve(assetError("需要资产 ID 和布尔值 ai"));
    return updateMetadata(id, "ai", ai, "无法保存资产的 AI 设置").then((result) => result.ok ? { ok: true } : result);
  }

  function renameAsset(id, name) {
    const title = cleanLabel(name);
    if (!title || Array.from(title).length > 60) return Promise.resolve(assetError("资产名称须为 1–60 个字符"));
    return updateMetadata(id, "name", title, "无法保存资产名称");
  }

  function tag(id, tags) {
    const normalized = assetTags(tags);
    if (!normalized) return Promise.resolve(assetError("标签须为字符串数组，最多 8 个标签，每个最多 20 个字符"));
    return updateMetadata(id, "tags", normalized, "无法保存资产标签");
  }

  function remove(id, { force = false } = {}) {
    if (!providedId(id) || typeof force !== "boolean") return Promise.resolve(assetError("需要资产 ID，force 须为布尔值"));
    return serialize(async () => {
      const asset = index.get(id);
      if (!asset) return assetError("找不到资产", "not_found");

      let recycled, identity, result;
      try {
        result = await withReferenceLock(async () => {
          let references;
          try {
            references = usedBy(id);
            if (!Array.isArray(references)) throw Error("invalid asset references");
          } catch {
            warn?.(`[dsh-planet] could not inspect asset references: ${id}`);
            return assetError("无法检查模型引用", "storage_error");
          }
          if (references.length && !force) return { ...assetError("模型仍被引用", "in_use"), usedBy: references };

          const base = await confinedDirectory(await realpath(storeDir), "assets");
          const source = await confinedDirectory(base, id);
          identity = await lstat(source);
          await existingMetadata(asset);
          recycled = mkdtempSync(join(base, ".recycled-"));
          if (!sameDirectory(identity, lstatSync(source)) || realpathSync(source) !== source) throw Error("asset directory changed");
          renameSync(source, join(recycled, id));
          index.delete(id);
          return { ok: true, usedBy: references };
        });
      } catch {
        if (recycled) await rmdir(recycled).catch(() => {});
        warn?.(`[dsh-planet] could not move asset to recycling: ${id}`);
        return assetError("无法删除资产", "storage_error");
      }

      if (result.ok) {
        try {
          const moved = await confinedDirectory(recycled, id);
          if (!sameDirectory(identity, await lstat(moved))) throw Error("recycled directory changed");
          await rm(moved, { recursive: true, force: true });
          await rmdir(recycled);
        } catch { warn?.(`[dsh-planet] asset recycle cleanup could not finish: ${id}`); }
      }
      return result;
    });
  }

  function importModel(path, name, by = "user") {
    return serialize(async () => {
      try {
        if (typeof path !== "string" || !isAbsolute(path) || path.includes("\0") || path.split(/[\\/]/u).includes(".."))
          throw Error("请提供不含 .. 的本地绝对路径");
        const extension = extname(path).toLowerCase();
        const type = extension === ".glb" ? "glb" : extension === ".json" ? "blocks" : null;
        if (!type) throw Error("请选择 .glb 或积木 .json");
        const title = modelName(name);
        const { info, bytes } = prepareModel(type, await limitedFile(path, MODEL_LIMIT[type]));
        const asset = newAsset(title, type, info, by);
        await mkdir(dir, { recursive: true });
        const temp = await mkdtemp(join(dir, ".incoming-"));
        try {
          await writeFile(join(temp, MODEL_FILE[type]), bytes);
          await writeFile(join(temp, "asset.json"), JSON.stringify(asset, null, 2), "utf8");
          await rename(temp, join(dir, asset.id));
        } catch (error) {
          await rm(temp, { recursive: true, force: true });
          throw error;
        }
        index.set(asset.id, asset);
        return {
          ok: true,
          asset: structuredClone(asset),
          ...(info.bounds ? { bounds: info.bounds } : {}),
          ...(info.warnings ? { warnings: info.warnings } : {}),
          ...(info.anchors ? { anchors: info.anchors } : {}),
        };
      } catch (error) {
        const { errors } = invalidModel(error);
        return { ok: false, errors };
      }
    });
  }

  function updateModel(id, path, { name, by } = {}) {
    if (!providedId(id)) return Promise.resolve(assetError("需要资产 ID"));
    return serialize(async () => {
      const current = index.get(id);
      if (!current) return assetError("找不到资产", "not_found");
      if (typeof by === "string" && by.startsWith("agent:") && current.ai === false) {
        return assetError("玩家没允许 AI 修改这个模型", "forbidden");
      }
      try {
        if (typeof path !== "string" || !isAbsolute(path) || path.includes("\0") || path.split(/[\\/]/u).includes(".."))
          throw Error("请提供不含 .. 的本地绝对路径");
        const extension = extname(path).toLowerCase();
        const type = extension === ".glb" ? "glb" : extension === ".json" ? "blocks" : null;
        if (!type) throw Error("请选择 .glb 或积木 .json");
        const title = name !== undefined ? modelName(name) : current.name;
        const { info, bytes } = prepareModel(type, await limitedFile(path, MODEL_LIMIT[type]));

        const base = await confinedDirectory(await realpath(storeDir), "assets");
        const folder = await confinedDirectory(base, id);
        const { path: metaPath, raw } = await existingMetadata(current);
        const tick = now();
        const at = tick > current.at ? tick : current.at + 1;
        const nextRaw = {
          ...raw,
          id,
          name: title,
          type,
          size: info.size,
          triangles: info.triangles,
          at,
          url: modelUrl(id, type),
          ai: current.ai,
          tags: current.tags,
        };
        if (info.door) nextRaw.door = info.door;
        else delete nextRaw.door;
        if (Buffer.byteLength(JSON.stringify(nextRaw, null, 2), "utf8") > META_LIMIT) throw Error("invalid asset metadata");

        const tempModel = join(folder, `.updating-${randomUUID()}`);
        await writeFile(tempModel, bytes);
        try {
          await rename(tempModel, join(folder, MODEL_FILE[type]));
        } catch (error) {
          await rm(tempModel, { force: true }).catch(() => {});
          throw error;
        }
        await atomicWriteJson(metaPath, nextRaw);
        if (type !== current.type) {
          await rm(join(folder, MODEL_FILE[current.type]), { force: true }).catch(() => {});
        }
        const updated = assetMetadata(nextRaw, id);
        index.set(id, updated);
        return {
          ok: true,
          asset: structuredClone(updated),
          ...(info.bounds ? { bounds: info.bounds } : {}),
          ...(info.warnings ? { warnings: info.warnings } : {}),
          ...(info.anchors ? { anchors: info.anchors } : {}),
        };
      } catch (error) {
        const { errors, code } = invalidModel(error);
        return { ok: false, errors, ...(code && { code }) };
      }
    });
  }
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  function post(action, handle) {
    return {
      path: `/api/dsh-planet/assets/${action}`, methods: ["POST"], requestBody: "buffered",
      async fetch(req) {
        let data;
        try { data = await req.json(); } catch { return json(assetError("无效 JSON"), 400); }
        const result = await handle(data ?? {});
        const status = result.ok ? 200 : ({ not_found: 404, in_use: 409, storage_error: 500 }[result.code] ?? 400);
        return json(result, status);
      },
    };
  }

  const routes = [{
    path: "/api/dsh-planet/assets", methods: ["GET"], requestBody: "buffered", fetch: () => json({ assets: list() }),
  },
  post("import", ({ path, name }) => importModel(path, name)),
  post("ai", ({ id, ai }) => setAi(id, ai)),
  post("rename", ({ id, name }) => renameAsset(id, name)),
  post("tags", ({ id, tags }) => tag(id, tags)),
  post("delete", ({ id, force }) => remove(id, { force })),
  {
    path: "/api/dsh-planet/assets/file", methods: ["GET"], requestBody: "buffered",
    async fetch(req) {
      const query = new URL(req.url).searchParams, id = query.get("id"), name = query.get("path");
      const asset = index.get(id);
      if (!asset || !(name === "asset.json" || name === MODEL_FILE[asset.type])) return json({ error: "找不到资产文件" }, 404);
      try {
        const file = await assetFile(id, name);
        if (!file) return json({ error: "无效资产路径" }, 400);
        const limit = name === "asset.json" ? META_LIMIT : MODEL_LIMIT[asset.type];
        const body = await limitedFile(file, limit);
        if (name === "asset.json") {
          const raw = JSON.parse(body.toString("utf8"));
          const saved = assetMetadata(raw, id);
          if (saved?.type !== asset.type) return json({ error: "找不到资产文件" }, 404);
          return json({ ...raw, ai: saved.ai, tags: saved.tags });
        }
        return new Response(body, { headers: { "content-type": name.endsWith(".glb") ? "model/gltf-binary" : "application/json", "cache-control": "no-store" } });
      } catch { return json({ error: "找不到资产文件" }, 404); }
    },
  }];
  return { list, ids: () => new Set(index.keys()), blockedIds, import: importModel, update: updateModel, setAi, rename: renameAsset, tag, remove, readModel, withBundleAssets, routes };
}

import { open, unlink } from "node:fs/promises";
import { extname, isAbsolute } from "node:path";
import { blueprintFailure, blueprintMutationResponse, blueprintResponse, blueprintRoute, isBlueprintAuthor } from "./host-blueprints.js";

const PATH = "/api/dsh-planet/bundle";
const FORMAT = "dsh-planet-bundle";
const MiB = 1024 * 1024;
const LIMIT = 64 * MiB;
const MODEL_LIMITS = { blocks: 2 * MiB, glb: 20 * MiB };
const ASSET_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/u;
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

class BundleError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

function expect(condition, message) {
  if (!condition) throw new BundleError(message);
}

function withinLimit(size, limit = LIMIT) {
  if (size > limit) throw new BundleError(limit === LIMIT ? "分享包超过 64 MiB" : `模型文件超过 ${limit / MiB} MiB`, "too_large");
  return size;
}

function isRecord(value) {
  if (!value || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

const jsonBytes = (value) => Buffer.byteLength(JSON.stringify(value), "utf8");
const onlyFields = (row, fields) => Object.keys(row).every((key) => fields.includes(key));
const localJsonPath = (path) => typeof path === "string" && isAbsolute(path) && !path.includes("\0")
  && !path.split(/[\\/]/u).includes("..") && extname(path).toLowerCase() === ".json";

function bundleResponse(result) {
  if (result.code === "too_large") return blueprintResponse(result, 413);
  if (result.code === "not_found") return blueprintResponse(result, 404);
  return blueprintMutationResponse(result);
}

function bundleFailure(error, fallback, code) {
  return error instanceof BundleError ? blueprintFailure(error.message, error.code) : blueprintFailure(fallback, code);
}

function requestedIds(value) {
  expect(Array.isArray(value) && [...value].every((id) => typeof id === "string" && id.trim()), "需要一组有效的 ID");
  return [...new Set(value.map((id) => id.trim()))];
}

function eachAssetRef(blueprint, visit, hasAsset = () => false) {
  expect(isRecord(blueprint), "预设蓝图必须是对象");
  const result = { ...blueprint };
  const assetRef = (value) => {
    expect(typeof value === "string" && ASSET_ID.test(value.trim()), "预设中有无效的自制模型 ID");
    return visit(value.trim());
  };
  const maybeAssetRef = (value) => {
    const id = typeof value === "string" ? value.trim() : "";
    if (!id) return value;
    return id.startsWith("asset-") || hasAsset(id) ? assetRef(id) : value;
  };
  const landmark = typeof blueprint.landmark === "string" ? blueprint.landmark.trim() : "";
  if (landmark.startsWith("asset-") || hasAsset(landmark)) result.landmark = assetRef(landmark);
  if (isRecord(blueprint.plan) && Object.hasOwn(blueprint.plan, "zones")) {
    expect(isRecord(blueprint.plan.zones), "预设的 plan.zones 必须是对象");
    const zones = {};
    for (const [zoneKey, spec] of Object.entries(blueprint.plan.zones)) {
      expect(isRecord(spec), "预设的分区规则必须是对象");
      const nextZone = { ...spec };
      if (Object.hasOwn(spec, "pool")) {
        expect(Array.isArray(spec.pool), "预设的分区模型池必须是数组");
        nextZone.pool = spec.pool.map(maybeAssetRef);
      }
      zones[zoneKey] = nextZone;
    }
    result.plan = { ...blueprint.plan, zones };
  }
  if (Object.hasOwn(blueprint, "anchors")) {
    expect(Array.isArray(blueprint.anchors), "预设的 anchors 必须是数组");
    result.anchors = blueprint.anchors.map((entry) => {
      expect(isRecord(entry), "预设的锚点项必须是对象");
      if (!Object.hasOwn(entry, "model")) return { ...entry };
      return { ...entry, model: maybeAssetRef(entry.model) };
    });
  }
  if (Object.hasOwn(blueprint, "vignettes")) {
    expect(Array.isArray(blueprint.vignettes), "预设的 vignettes 必须是数组");
    result.vignettes = blueprint.vignettes.map((vignette) => {
      expect(isRecord(vignette), "预设的微簇项必须是对象");
      if (!Object.hasOwn(vignette, "parts")) return { ...vignette };
      expect(Array.isArray(vignette.parts), "预设的微簇部件必须是数组");
      return {
        ...vignette,
        parts: vignette.parts.map((part) => {
          expect(isRecord(part), "预设的微簇部件必须是对象");
          if (!Object.hasOwn(part, "model")) return { ...part };
          return { ...part, model: maybeAssetRef(part.model) };
        }),
      };
    });
  }
  if (Object.hasOwn(blueprint, "replace")) {
    expect(isRecord(blueprint.replace), "预设的 replace 必须是对象");
    const replace = { ...blueprint.replace };
    if (Object.hasOwn(replace, "houses")) replace.houses = assetRef(replace.houses);
    if (Object.hasOwn(replace, "fillers")) {
      expect(isRecord(replace.fillers), "预设的 replace.fillers 必须是对象");
      replace.fillers = Object.fromEntries(Object.entries(replace.fillers).map(([id, value]) => [id, assetRef(value)]));
    }
    if (Object.hasOwn(replace, "infra")) {
      expect(isRecord(replace.infra), "预设的 replace.infra 必须是对象");
      replace.infra = Object.fromEntries(Object.entries(replace.infra).map(([id, value]) => [id, maybeAssetRef(value)]));
    }
    if (Object.hasOwn(replace, "works")) {
      expect(isRecord(replace.works), "预设的 replace.works 必须是对象");
      replace.works = Object.fromEntries(Object.entries(replace.works).map(([id, value]) => [id, maybeAssetRef(value)]));
    }
    result.replace = replace;
  }
  if (Object.hasOwn(blueprint, "placements")) {
    expect(Array.isArray(blueprint.placements), "预设的 placements 必须是数组");
    result.placements = blueprint.placements.map((entry) => {
      expect(isRecord(entry), "预设的摆放项必须是对象");
      if (!Object.hasOwn(entry, "asset")) return { ...entry };
      return { ...entry, asset: assetRef(entry.asset) };
    });
  }
  return result;
}

function decodeModel(data, limit) {
  expect(typeof data === "string" && data.length > 0 && data.length % 4 === 0, "模型数据必须是标准 Base64");
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  const length = data.length / 4 * 3 - padding;
  withinLimit(length, limit);
  const invalid = data.search(/[^A-Za-z0-9+/]/u);
  expect(invalid === (padding ? data.length - padding : -1)
    && (!padding || BASE64.indexOf(data[data.length - padding - 1]) % (padding === 2 ? 16 : 4) === 0), "模型数据必须是标准 Base64");
  return Buffer.from(data, "base64");
}

function inspectBundle(raw) {
  expect(isRecord(raw) && raw.format === FORMAT && raw.v === 1 && Number.isFinite(raw.at)
    && Array.isArray(raw.presets) && Array.isArray(raw.assets) && onlyFields(raw, ["format", "v", "at", "presets", "assets"]), "这不是有效的星球分享包");
  expect(raw.presets.length <= 100, "一个分享包最多包含 100 项预设");
  let size = jsonBytes({ ...raw, presets: [], assets: [] });
  const presets = Array.from(raw.presets, (row, index) => {
    expect(isRecord(row) && typeof row.name === "string" && row.name.trim() && Array.from(row.name.trim()).length <= 40
      && (row.icon === undefined || row.icon === null || typeof row.icon === "string")
      && isRecord(row.blueprint) && onlyFields(row, ["name", "icon", "blueprint", "madeFor"]), "分享包中的预设格式无效");
    if (Object.hasOwn(row, "madeFor") && row.madeFor !== undefined && row.madeFor !== null) {
      expect(isRecord(row.madeFor) && onlyFields(row.madeFor, ["key", "r"])
        && (row.madeFor.key === undefined || (typeof row.madeFor.key === "string" && row.madeFor.key.trim()))
        && (row.madeFor.r === undefined || (Number.isFinite(row.madeFor.r) && row.madeFor.r > 0)),
        "分享包中的预设来源信息无效");
    }
    size = withinLimit(size + jsonBytes(row) + (index ? 1 : 0));
    return row;
  });
  const ids = new Set();
  const assets = Array.from(raw.assets, (row, index) => {
    expect(isRecord(row) && typeof row.id === "string" && ASSET_ID.test(row.id) && !ids.has(row.id)
      && typeof row.name === "string" && row.name.trim() && typeof row.type === "string" && Object.hasOwn(MODEL_LIMITS, row.type)
      && Array.isArray(row.size) && row.size.length === 3 && [...row.size].every((n) => Number.isFinite(n) && n >= 0)
      && Number.isSafeInteger(row.triangles) && row.triangles >= 0 && row.triangles <= 200_000
      && (row.ai === undefined || typeof row.ai === "boolean") && typeof row.data === "string"
      && onlyFields(row, ["id", "name", "type", "size", "triangles", "data", "ai"]), "分享包中的模型格式无效或 ID 重复");
    size = withinLimit(size + jsonBytes({ ...row, data: "" }) + row.data.length + (index ? 1 : 0));
    ids.add(row.id);
    return { id: row.id, name: row.name, type: row.type, bytes: decodeModel(row.data, MODEL_LIMITS[row.type]) };
  });
  for (const { blueprint } of presets) eachAssetRef(blueprint, (id) => {
    expect(ids.has(id), `分享包缺少预设引用的模型：${id}`);
    return id;
  }, (id) => ids.has(id));
  return { presets, assets };
}

async function readJsonStream(chunks) {
  const received = [];
  let size = 0;
  for await (const chunk of chunks) {
    size = withinLimit(size + chunk.byteLength);
    received.push(chunk);
  }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(received, size))); }
  catch { throw new BundleError("分享包必须是有效的 UTF-8 JSON"); }
}

export function createBundleHost({ assets, presets, now = Date.now }) {
  async function exportBundle(presetIds = [], assetIds = []) {
    try {
      const selectedPresets = requestedIds(presetIds);
      const wanted = new Set(requestedIds(assetIds));
      const bundle = { format: FORMAT, v: 1, at: now(), presets: [], assets: [] };
      let size = jsonBytes(bundle);
      if (selectedPresets.length) {
        const available = presets.list();
        if (available.ok === false) return available;
        const byId = new Map(available.presets.map((preset) => [preset.id, preset]));
        for (const id of selectedPresets) {
          const source = byId.get(id);
          if (!source) throw new BundleError(`找不到预设：${id}`, "not_found");
          const { name, icon, blueprint, madeFor } = source;
          const row = { name, ...(icon !== undefined && { icon }), blueprint, ...(madeFor !== undefined && { madeFor }) };
          eachAssetRef(blueprint, (dependency) => { wanted.add(dependency); return dependency; });
          size = withinLimit(size + jsonBytes(row) + (bundle.presets.length ? 1 : 0));
          bundle.presets.push(row);
        }
      }
      for (const id of wanted) {
        let model;
        try { model = await assets.readModel(id); }
        catch (error) {
          if (error?.code === "not_found") throw new BundleError(`找不到分享包需要的模型：${id}`, "not_found");
          if (error?.code === "too_large") throw new BundleError("分享包引用了过大的模型", "too_large");
          throw error;
        }
        const { asset, bytes } = model;
        const { name, type, size: dimensions, triangles } = asset;
        withinLimit(bytes.length, MODEL_LIMITS[type]);
        const row = { id, name, type, size: dimensions, triangles, data: "" };
        size = withinLimit(size + jsonBytes(row) + 4 * Math.ceil(bytes.length / 3) + (bundle.assets.length ? 1 : 0));
        row.data = bytes.toString("base64");
        bundle.assets.push(row);
      }
      return { ok: true, bundle };
    } catch (error) {
      return bundleFailure(error, "无法读取分享包需要的预设或模型", "storage_error");
    }
  }

  async function importBundle(raw, { by = "user" } = {}) {
    if (!isBlueprintAuthor(by)) return blueprintFailure("作者必须是 user 或 agent:<sessionId>");
    let input;
    try { input = inspectBundle(raw); }
    catch (error) { return bundleFailure(error, "分享包格式无效"); }
    return assets.withBundleAssets(input.assets, by, async (plan) => {
      const rows = input.presets.map((preset) => ({
        ...preset, blueprint: eachAssetRef(preset.blueprint, (id) => {
          const localId = plan.mapping.get(id);
          expect(typeof localId === "string", "无法映射分享包引用的模型");
          return localId;
        }, (id) => plan.mapping.has(id)),
      }));
      const result = await presets.importBundleRows(rows, plan, { by });
      return result.ok ? { ok: true, presets: result.presets, assets: plan.assets, warnings: result.warnings ?? [] } : result;
    });
  }

  async function exportFile(presetIds, assetIds, path) {
    if (!localJsonPath(path)) return blueprintFailure("请提供不含 .. 的本地绝对 .json 路径");
    const result = await exportBundle(presetIds, assetIds);
    if (!result.ok) return result;
    let file;
    try {
      file = await open(path, "wx");
      await file.writeFile(JSON.stringify(result.bundle), "utf8");
      await file.close();
      return { ok: true, path };
    } catch {
      if (file) {
        await file.close().catch(() => {});
        await unlink(path).catch(() => {});
      }
      return blueprintFailure("无法创建分享文件，请检查路径，已有文件不会覆盖", "storage_error");
    }
  }

  async function importFile(path, options) {
    if (!localJsonPath(path)) return blueprintFailure("请提供不含 .. 的本地绝对 .json 路径");
    let raw;
    try {
      const file = await open(path, "r");
      try {
        const stats = await file.stat();
        expect(stats.isFile(), "分享文件必须是普通文件");
        withinLimit(stats.size);
        raw = await readJsonStream(file.createReadStream({ autoClose: false }));
      } finally { await file.close(); }
    } catch (error) { return bundleFailure(error, "无法读取分享文件", "storage_error"); }
    return importBundle(raw, options);
  }

  const queryIds = (url, key) => url.searchParams.getAll(key).flatMap((value) => value.split(",")).filter(Boolean);
  const routes = [
    blueprintRoute(PATH, {
      async GET(url) {
        const result = await exportBundle(queryIds(url, "presets"), queryIds(url, "assets"));
        if (!result.ok) return bundleResponse(result);
        const response = blueprintResponse(result.bundle);
        response.headers.set("content-disposition", 'attachment; filename="dsh-planet-bundle.json"');
        return response;
      },
    }),
    {
      path: `${PATH}/import`, methods: ["POST"], requestBody: "streaming",
      async fetch(request) {
        if (new URL(request.url).pathname !== `${PATH}/import`) return blueprintResponse(blueprintFailure("route not found"), 404);
        if (request.method !== "POST") return blueprintResponse(blueprintFailure("method not allowed"), 405);
        let body;
        try {
          withinLimit(Number(request.headers.get("content-length")));
          expect(request.body, "需要分享包 JSON");
          body = await readJsonStream(request.body.values({ preventCancel: true }));
        } catch (error) { return bundleResponse(bundleFailure(error, "无法读取分享包请求")); }
        const result = isRecord(body) && Object.hasOwn(body, "path") && Object.keys(body).length === 1
          ? await importFile(body.path) : await importBundle(body);
        return bundleResponse(result);
      },
    },
  ];
  return { routes, exportBundle, importBundle, exportFile, importFile };
}

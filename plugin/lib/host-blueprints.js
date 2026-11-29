/** Island blueprints, their revision history, the catalog and the DSH agent tools. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { atomicWriteJson, isValidSessionId } from "./host-summary-store.js";
import { assetReferences, usesAsset } from "./host-asset-usage.js";
import {
  BP_ANCHOR_ATS, BP_BUILTIN_VIGNETTES, BP_FACES, BP_INFRA, BP_PLAN_KINDS,
  BP_SKYLINE_CURVES, BP_WORKS, BP_ZONES, LAMP_STYLES, MAX_AI_MODEL_TRIANGLES,
  MAX_AI_RAW_TRIANGLES, QUALITY_PROFILES, ROAD_MARKINGS, STYLE_GROUNDS, VIGNETTE_OFFSET_MM,
  hasRecipeFields, pruneAiModelBudget,
} from "./host-recipe.js";

export {
  BP_ANCHOR_ATS, BP_BUILTIN_VIGNETTES, BP_FACES, BP_INFRA, BP_PLAN_KINDS,
  BP_SKYLINE_CURVES, BP_WORKS, BP_ZONES, LAMP_STYLES, MAX_AI_MODEL_TRIANGLES,
  MAX_AI_RAW_TRIANGLES, QUALITY_PROFILES, ROAD_MARKINGS, STYLE_GROUNDS, VIGNETTE_OFFSET_MM,
  hasRecipeFields, pruneAiModelBudget,
};

const BP_PLAZA_SIZES = ["small", "normal", "big"];
/** The island silhouettes a blueprint may pick (src/scene/terrain.js SILHOUETTES), or "auto" (by the seed). */
export const BP_SHAPES = ["auto", "round", "oval", "kidney", "peanut", "clover", "tail", "ragged"];
/** How an island grows when it levels up: follow style, only kinds in the blueprint/preset, or homes only. */
export const BP_GROWTH = ["style", "preset", "homes"];
const BP_GROWTH_SET = new Set(BP_GROWTH);
const BP_ZONES_SET = new Set(BP_ZONES);
const BP_ANCHOR_ATS_SET = new Set(BP_ANCHOR_ATS);
const BP_FACES_SET = new Set(BP_FACES);
const BP_SKYLINE_CURVES_SET = new Set(BP_SKYLINE_CURVES);
const BP_INFRA_SET = new Set(BP_INFRA);
const BP_WORKS_SET = new Set(BP_WORKS);
const STYLE_GROUNDS_SET = new Set(STYLE_GROUNDS);
const ROAD_MARKINGS_SET = new Set(ROAD_MARKINGS);
const LAMP_STYLES_SET = new Set(LAMP_STYLES);
const QUALITY_PROFILES_SET = new Set(QUALITY_PROFILES);
const TERRAIN_ROAD_TIERS = new Set(["main", "secondary", "side", "street", "arterial", "lane", "alley", "ring", "path"]);
const TERRAIN_WATER_KINDS = new Set(["canal", "river", "stream", "pond", "moat"]);
const TEMPLATE_ITEM_KINDS = new Set(["home", "model", "tree", "prop"]);
const TEMPLATE_SURFACE_KINDS = new Set(["rect", "circle", "poly"]);
const ZONE_GROUND_KEYS = new Set([...BP_ZONES, "all", "plaza", "default"]);
const BP_STAGE_KEYS = new Set(["1", "2", "3", "4", "5", "6"]);
const BP_MODEL_ID = /^[a-z0-9][a-z0-9_-]*$/i;
const BP_PLOT_KEY = /^[a-z0-9][a-z0-9._:@/-]*$/i;
const BP_CONTROLS = /[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

function bpResult(normalized, errors, warnings) {
  return { ok: errors.length === 0, errors, warnings, normalized: errors.length ? null : normalized };
}

export function isBlueprintKey(key) {
  if (typeof key !== "string" || key.length > 32_768 || key.search(BP_CONTROLS) !== -1) return false;
  const prefix = key.startsWith("ws:") ? 3 : key.startsWith("cwd:") ? 4 : 0;
  const name = key.slice(prefix);
  return prefix > 0 && name.length > 0 && name.trim() === name;
}

const roundRadius = (value) => Math.round(value * 1e6) / 1e6;

export function islandNominalRadius(island) {
  return Number.isFinite(island?.size) && island.size > 0 ? roundRadius(0.2 * island.size) : null;
}

export function normalizeMadeFor(raw, catalog = null) {
  if (raw === undefined || raw === null) return { ok: true, errors: [], warnings: [], madeFor: undefined };
  const errors = [];
  const normalized = bpFields(raw, "madeFor", errors, {
    key: (value, path) => {
      if (!isBlueprintKey(value)) {
        errors.push(`${path} must be a ws:<workspaceId> or cwd:<path> island key`);
        return undefined;
      }
      return value;
    },
    r: (value, path) => bpPositive(value, path, errors),
  });
  if (errors.length) return { ok: false, errors, warnings: [], madeFor: undefined };
  if (normalized.key !== undefined && normalized.r === undefined && catalog?.islands) {
    const r = islandNominalRadius(catalog.islands.find((entry) => entry.key === normalized.key));
    if (r !== null) normalized.r = r;
  }
  return { ok: true, errors: [], warnings: [], madeFor: Object.keys(normalized).length ? normalized : undefined };
}

function bpRecord(value, path, errors) {
  const proto = value !== null && typeof value === "object" ? Object.getPrototypeOf(value) : undefined;
  if (proto !== Object.prototype && proto !== null) {
    errors.push(`${path} must be a plain object`);
    return null;
  }
  const fields = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
      errors.push(`${path} must contain only JSON properties`);
    } else {
      fields[key] = descriptor.value;
    }
  }
  return fields;
}

function bpFields(value, path, errors, readers, required = []) {
  const fields = bpRecord(value, path, errors);
  if (!fields) return undefined;
  const normalized = {};
  for (const [key, field] of Object.entries(fields)) {
    if (!Object.hasOwn(readers, key)) {
      errors.push(`${path}.${key} is an unknown field`);
      continue;
    }
    const result = readers[key](field, `${path}.${key}`);
    if (result !== undefined) normalized[key] = result;
  }
  for (const key of required) {
    if (!Object.hasOwn(fields, key)) errors.push(`${path}.${key} is required`);
  }
  return normalized;
}

function bpList(value, path, errors, read, limit = Infinity) {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    errors.push(`${path} must be an array`);
    return undefined;
  }
  if (value.length > limit) {
    errors.push(`${path} must contain at most ${limit} entries`);
    return undefined;
  }
  if (Reflect.ownKeys(value).length !== value.length + 1) {
    errors.push(`${path} must be a dense JSON array`);
    return undefined;
  }
  const items = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
      errors.push(`${path}[${i}] must be a JSON value`);
      continue;
    }
    const item = read(descriptor.value, `${path}[${i}]`);
    if (item !== undefined) items.push(item);
  }
  return items;
}

function bpText(value, path, errors) {
  if (typeof value !== "string") {
    errors.push(`${path} must be a string`);
    return undefined;
  }
  const plain = value.replace(BP_CONTROLS, " ").replace(/\s+/gu, " ").trim();
  return Array.from(plain).slice(0, 200).join("").trimEnd();
}

function bpId(value, path, errors) {
  const id = typeof value === "string" ? value.trim() : "";
  if (!id || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id)) {
    errors.push(`${path} must be a non-empty identifier`);
    return undefined;
  }
  return id;
}

function bpNumber(value, path, errors, integer = false) {
  if (!(integer ? Number.isInteger(value) : Number.isFinite(value))) {
    errors.push(`${path} must be ${integer ? "an integer" : "a finite number"}`);
    return undefined;
  }
  return value === 0 ? 0 : value;
}

function bpBounded(value, path, errors, warnings, min, max, integer = false) {
  const number = bpNumber(value, path, errors, integer);
  if (number === undefined) return undefined;
  const clamped = Math.max(min, Math.min(max, number));
  if (clamped !== number) warnings.push(`${path} was clamped to ${clamped} (${min}–${max})`);
  return clamped;
}

function bpPositive(value, path, errors) {
  const number = bpNumber(value, path, errors);
  if (number === undefined || number > 0) return number;
  errors.push(`${path} must be greater than zero`);
  return undefined;
}

function bpKnown(value, path, errors, warnings, allowed, kind = "value") {
  const id = bpId(value, path, errors);
  if (id === undefined || !allowed || allowed.has(id)) return id;
  warnings.push(`${path}: unknown ${kind} ${JSON.stringify(id)} was ignored`);
  return undefined;
}

/**
 * plan.shape: a built-in silhouette id, or an AI's own outline (decision 154; the same rules and ranges
 * as src/scene/terrain.js normCustomShape, which draws it): { blobs: 1–6 × { a, d, ra, rb, t? }, bay?,
 * head?, coast? }. Out-of-range numbers are clamped with a warning.
 */
export const BP_SHAPE_LIMITS = Object.freeze({ blobs: 6, d: [0, 0.85], r: [0.15, 1], depth: [0, 0.35], width: [10, 90], angle: [-360, 360] });
function bpShape(value, path, errors, warnings) {
  if (typeof value === "string") return bpKnown(value, path, errors, warnings, new Set(BP_SHAPES), "shape");
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    errors.push(`${path} must be one of ${BP_SHAPES.join(", ")} or an outline { blobs: [{ a, d, ra, rb, t? }], bay?, head?, coast? }`);
    return undefined;
  }
  const L = BP_SHAPE_LIMITS;
  for (const k of Object.keys(value)) if (!["blobs", "bay", "head", "coast"].includes(k)) warnings.push(`${path}.${k} is not a shape field and was ignored`);
  if (!Array.isArray(value.blobs) || value.blobs.length < 1) { errors.push(`${path}.blobs must be 1–${L.blobs} ellipses { a, d, ra, rb, t? }`); return undefined; }
  if (value.blobs.length > L.blobs) warnings.push(`${path}.blobs: only the first ${L.blobs} are used`);
  const blobs = [];
  for (const [i, b] of value.blobs.slice(0, L.blobs).entries()) {
    const at = `${path}.blobs[${i}]`;
    if (!b || typeof b !== "object" || Array.isArray(b)) { errors.push(`${at} must be { a, d, ra, rb, t? }`); continue; }
    const a = bpBounded(b.a ?? 0, `${at}.a`, errors, warnings, ...L.angle);
    const d = bpBounded(b.d ?? 0, `${at}.d`, errors, warnings, ...L.d);
    const ra = bpBounded(b.ra ?? 0.6, `${at}.ra`, errors, warnings, ...L.r);
    const rb = bpBounded(b.rb ?? ra ?? 0.6, `${at}.rb`, errors, warnings, ...L.r);
    const t = b.t === undefined ? undefined : bpBounded(b.t, `${at}.t`, errors, warnings, ...L.angle);
    if ([a, d, ra, rb].some((v) => v === undefined) || (b.t !== undefined && t === undefined)) continue;
    blobs.push({ a, d, ra, rb, ...(t === undefined ? {} : { t }) });
  }
  if (!blobs.length) return undefined;
  const out = { blobs };
  if (value.bay !== undefined) {
    const bay = value.bay;
    if (!bay || typeof bay !== "object" || Array.isArray(bay)) errors.push(`${path}.bay must be { a, depth, width }`);
    else {
      const a = bpBounded(bay.a ?? 180, `${path}.bay.a`, errors, warnings, ...L.angle);
      const depth = bpBounded(bay.depth ?? 0.15, `${path}.bay.depth`, errors, warnings, ...L.depth);
      const width = bpBounded(bay.width ?? 30, `${path}.bay.width`, errors, warnings, ...L.width);
      if (a !== undefined && depth !== undefined && width !== undefined) out.bay = { a, depth, width };
    }
  }
  if (value.head !== undefined) { const head = bpBounded(value.head, `${path}.head`, errors, warnings, ...L.angle); if (head !== undefined) out.head = head; }
  if (value.coast !== undefined) {
    if (value.coast === "ragged" || value.coast === "smooth") { if (value.coast === "ragged") out.coast = "ragged"; }
    else warnings.push(`${path}.coast must be "smooth" or "ragged"; ignored`);
  }
  return out;
}

/** lib/guide/<topic>.md: the guide planet_guide serves; without a topic, the list of topics with their titles */
const GUIDE_DIR = new URL("./guide/", import.meta.url);
export function guideTopic(topic) {
  let files;
  try { files = readdirSync(GUIDE_DIR).filter((f) => /^[a-z][a-z0-9-]*\.md$/.test(f)).sort(); } catch { files = []; }
  const topics = files.map((f) => f.slice(0, -3));
  const titleOf = (name) => {
    try { return /^#\s+(.+)$/m.exec(readFileSync(new URL(`${name}.md`, GUIDE_DIR), "utf8"))?.[1]?.trim() ?? name; } catch { return name; }
  };
  if (!topic) {
    if (!topics.length) return blueprintToolError("教程文件不在：请重新安装星球插件。");
    return { topics: topics.map((name) => ({ topic: name, title: titleOf(name) })), hint: "先读 index，再按需要读其他主题。" };
  }
  const name = String(topic).trim().toLowerCase().replace(/\.md$/, "");
  if (!topics.includes(name)) return blueprintToolError(`没有主题 ${JSON.stringify(name)}。可选：${topics.join("、")}。`);
  return { topic: name, text: readFileSync(new URL(`${name}.md`, GUIDE_DIR), "utf8") };
}

function bpIdList(value, path, errors, warnings, allowed = null, limit = Infinity) {
  const list = bpList(value, path, errors, (id, at) => bpKnown(id, at, errors, warnings, allowed), limit);
  // An explicit empty `only` is meaningful, while an unknown-only filter has no effect.
  return list?.length === 0 && value.length > 0 ? undefined : list;
}

export function normalizeCatalog(raw) {
  const errors = [], warnings = [];
  const id = (value, path) => bpId(value, path, errors);
  const ids = (value, path) => bpList(value, path, errors, id);
  const text = (value, path) => bpText(value, path, errors);
  const registry = (value, path) => {
    const fields = bpRecord(value, path, errors);
    const normalized = new Map();
    for (const [key, entries] of Object.entries(fields ?? {})) {
      const look = id(key, `${path} look`);
      const pool = ids(entries, `${path}.${key}`);
      if (look === undefined) continue;
      if (normalized.has(look)) errors.push(`${path}.${key} is a duplicate look`);
      normalized.set(look, pool);
    }
    return Object.fromEntries(normalized);
  };
  const style = (value, path) => {
    if (value === null || typeof value === "string") return value === null ? null : id(value, path);
    return bpFields(value, path, errors, {
      houseStyle: id, biome: id, terrain: id, extras: ids,
      palette: (v, at) => bpBounded(v, at, errors, warnings, 0, 7, true),
      preset: (v, at) => v === null ? null : id(v, at),
      custom: (v, at) => {
        if (typeof v !== "boolean") errors.push(`${at} must be a boolean`);
        return v;
      },
    });
  };
  const keys = new Set();
  const islands = (value, path) => bpList(value, path, errors, (island, at) => bpFields(island, at, errors, {
    key: (v, name) => {
      if (v !== "raft" && v !== "empty" && !isBlueprintKey(v)) errors.push(`${name} must be an island key`);
      else if (keys.has(v)) errors.push(`${name} is a duplicate island key`);
      else keys.add(v);
      return v;
    },
    title: text, kind: id,
    level: (v, name) => bpNumber(v, name, errors, true),
    size: (v, name) => bpPositive(v, name, errors),
    style,
    layout: (v, at) => bpFields(v, at, errors, {
      seed: (x, name) => bpBounded(x, name, errors, warnings, 0, 0xffffffff, true),
      floors: (x, name) => bpList(x, name, errors, (floor, where) => bpBounded(floor, where, errors, warnings, 1, 4, true), 100),
      specialty: (x, name) => bpList(x, name, errors, (sp, where) => bpFields(sp, where, errors, {
        kind: id, share: (n, q) => bpBounded(n, q, errors, warnings, 0, 1),
      }, ["kind", "share"]), 8),
      lively: (x, name) => {
        if (typeof x !== "boolean") errors.push(`${name} must be a boolean`);
        return x;
      },
    }),
  }, ["key", "title", "kind", "level", "size", "style"]));
  const normalized = bpFields(raw, "catalog", errors, {
    styles: ids, biomes: ids, terrains: ids, extras: ids, coasts: ids, plans: ids,
    fillers: registry, leisure: registry, landmarks: ids, islands,
    radius: (v, at) => bpPositive(v, at, errors),
    personHeight: (v, at) => bpBounded(v, at, errors, warnings, 0.024, 0.07),
  }, ["styles", "biomes", "terrains", "extras", "coasts", "plans", "fillers", "leisure", "islands"]);
  return bpResult(normalized, errors, warnings);
}

function bpPool(registry, look) {
  if (!registry) return null;
  if (!look) return new Set(Object.values(registry).flat());
  return new Set(Object.hasOwn(registry, look) ? registry[look] : []);
}

export function validateBlueprint(key, blueprint, catalog = null, assetIds = new Set(), { stored = false } = {}) {
  return normalizeBlueprint(key, blueprint, catalog, assetIds, { stored });
}

/** A portable v2 blueprint. Saving uses all catalog pools unless the preset specifies a look. */
export function validatePresetBlueprint(blueprint, catalog = null, assetIds = new Set(), { stored = false } = {}) {
  return normalizeBlueprint(null, blueprint, catalog, assetIds, { stored, preset: true });
}

function blueprintSizeError(blueprint) {
  const kib = blueprint.v === 2 ? 256 : 8;
  if (Buffer.byteLength(JSON.stringify(blueprint), "utf8") > kib * 1024) return `blueprint must fit in ${kib} KiB of UTF-8 JSON`;
}

function normalizeBlueprint(key, blueprint, catalog, assetIds, { stored = false, preset = false, previousLook } = {}) {
  const errors = [], warnings = [];
  if (!(preset && key === null) && !isBlueprintKey(key)) errors.push("key must be a ws:<workspaceId> or cwd:<path> island key");
  const island = catalog?.islands.find((entry) => entry.key === key);
  if (!catalog && !stored) warnings.push("目录还没上报，名字没核对");
  else if (catalog && !island && isBlueprintKey(key)) errors.push("key is not in the island catalog");

  const fields = bpRecord(blueprint, "blueprint", errors);
  if (!fields) return bpResult(null, errors, warnings);
  if (preset) {
    if (Object.hasOwn(fields, "v") && fields.v !== 1 && fields.v !== 2) errors.push("blueprint.v must be 1 or 2");
    fields.v = 2;
    // A note belongs to an island revision, not to the reusable preset.
    if (Object.hasOwn(fields, "note")) {
      bpText(fields.note, "blueprint.note", errors);
      delete fields.note;
    }
  } else if (fields.v !== 1 && fields.v !== 2) errors.push("blueprint.v must be 1 or 2");
  const bound = (min, max, integer = false) => (value, path) => bpBounded(value, path, errors, warnings, min, max, integer);
  const known = (allowed, kind) => (value, path) => bpKnown(value, path, errors, warnings, allowed, kind);
  const styleEnum = (value, path, allowed, labelName) => {
    const id = typeof value === "string" ? value.trim() : "";
    if (!id || !allowed.has(id)) {
      errors.push(`${path} 不是合法的${labelName}：${JSON.stringify(value)}（可选：${[...allowed].join("、")}）`);
      return undefined;
    }
    return id;
  };
  const styleReaders = {
    houseStyle: known(catalog && new Set(catalog.styles)),
    biome: known(catalog && new Set(catalog.biomes)),
    terrain: known(catalog && new Set(catalog.terrains)),
    palette: bound(0, 7, true),
    extras: (v, at) => bpIdList(v, at, errors, warnings, catalog && new Set(catalog.extras), 6),
  };
  if (fields.v === 2) {
    styleReaders.ground = (v, at) => styleEnum(v, at, STYLE_GROUNDS_SET, "地面材质");
    styleReaders.roadMarkings = (v, at) => styleEnum(v, at, ROAD_MARKINGS_SET, "道路标线样式");
    styleReaders.lampStyle = (v, at) => styleEnum(v, at, LAMP_STYLES_SET, "路灯样式");
    styleReaders.leisureStyle = (v, at) => {
      const id = typeof v === "string" ? v.trim() : "";
      if (!id || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id) || !BP_MODEL_ID.test(id)) {
        errors.push(`${at} 必须是 "auto"、"none" 或合法的风格 ID`);
        return undefined;
      }
      if (id === "auto" || id === "none" || stored) return id;
      if (catalog && !catalog.styles.includes(id)) {
        errors.push(`${at} 不是合法的休闲设施风格：${JSON.stringify(id)}（可选：auto、none、${catalog.styles.join("、")}）`);
        return undefined;
      }
      return id;
    };
  }
  const style = Object.hasOwn(fields, "style") ? bpFields(fields.style, "blueprint.style", errors, styleReaders) : undefined;
  const currentLook = typeof island?.style === "string" ? island.style : island?.style?.houseStyle;
  const look = style?.houseStyle ?? previousLook ?? currentLook;
  const fillers = bpPool(catalog?.fillers, look);
  const leisure = bpPool(catalog?.leisure, look);
  const filter = (allowed, additional = {}) => {
    const ids = (value, path) => bpIdList(value, path, errors, warnings, allowed);
    return (value, path) => bpFields(value, path, errors, { only: ids, exclude: ids, ...additional });
  };
  const plans = new Set(BP_PLAN_KINDS.filter((id) => !catalog || catalog.plans.includes(id)));
  const landmarks = catalog && new Set([...(catalog.landmarks ?? [...catalog.extras, ...fillers, ...BP_INFRA]), ...assetIds]);
  const planReaders = {
    kind: known(plans), turn: bound(-180, 180), density: bound(0, 1), plaza: known(new Set(BP_PLAZA_SIZES)), shape: (value, path) => bpShape(value, path, errors, warnings),
  };
  const readers = {
    v: (value) => value,
    style: () => style,
    plan: (value, path) => bpFields(value, path, errors, planReaders),
    fillers: filter(fillers, { max: bound(0, 40, true) }),
    leisure: filter(leisure),
    coast: known(catalog && new Set(catalog.coasts)),
    landmark: (value, path) => {
      if (preset && !stored && typeof value === "string" && value.trim().startsWith("asset-") && !assetIds.has(value.trim())) {
        errors.push(`${path}: unknown asset ${JSON.stringify(value)}`);
        return undefined;
      }
      return bpKnown(value, path, errors, warnings, landmarks, "landmark");
    },
    growth: (value, path) => {
      if (typeof value !== "string" || !BP_GROWTH_SET.has(value)) {
        errors.push(`${path} must be one of ${BP_GROWTH.join(", ")}`);
        return undefined;
      }
      return value;
    },
    note: (value, path) => bpText(value, path, errors),
  };
  if (fields.v === 2) {
    const builtins = catalog && new Set([
      ...catalog.extras, ...(catalog.landmarks ?? []),
      ...bpPool(catalog.fillers), ...bpPool(catalog.leisure), ...BP_INFRA, ...BP_WORKS,
    ]);
    const radius = 0.3 * (island?.size ?? 1); // 1.5 times the model's base island radius per size unit.
    const asset = (value, path) => {
      if (preset && !stored && typeof value === "string" && !assetIds.has(value.trim())) {
        errors.push(`${path}: unknown asset ${JSON.stringify(value)}`);
        return undefined;
      }
      const id = bpKnown(value, path, errors, warnings, stored ? null : assetIds, "asset");
      if (id === undefined || BP_MODEL_ID.test(id)) return id;
      errors.push(`${path} must be an asset ID`);
      return undefined;
    };
    const strictRange = (value, path, min, max, integer = false) => {
      if (!(integer ? Number.isInteger(value) : Number.isFinite(value))) {
        errors.push(`${path} 必须是 ${min} 到 ${max} 之间的${integer ? "整数" : "数字"}`);
        return undefined;
      }
      if (value < min || value > max) {
        errors.push(`${path} 超出范围（允许 ${min} 到 ${max}，收到 ${value}）`);
        return undefined;
      }
      return value === 0 ? 0 : value;
    };
    const strictEnum = (value, path, allowed, label) => {
      const id = typeof value === "string" ? value.trim() : "";
      if (!id || !allowed.has(id)) {
        errors.push(`${path} 不是合法的${label}：${JSON.stringify(value)}（可选：${[...allowed].join("、")}）`);
        return undefined;
      }
      return id;
    };
    const modelRef = (value, path) => {
      const id = typeof value === "string" ? value.trim() : "";
      if (!id || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id) || !BP_MODEL_ID.test(id)) {
        errors.push(`${path} 必须是合法的模型或资产 ID`);
        return undefined;
      }
      if (stored) return id;
      if (assetIds?.has(id)) return id;
      if (catalog) {
        if (builtins.has(id)) return id;
        errors.push(`${path}：未知的模型或资产 ${JSON.stringify(id)}`);
        return undefined;
      }
      if (id.startsWith("asset-") && assetIds && !assetIds.has(id)) {
        errors.push(`${path}：找不到资产 ${JSON.stringify(id)}`);
        return undefined;
      }
      return id;
    };
    const builtin = known(builtins, "built-in model");
    const number = (value, path) => bpNumber(value, path, errors);
    const minLevel = (value, path) => {
      const level = bpNumber(value, path, errors, true);
      if (level === undefined) return undefined;
      if (level < 1 || level > 6) {
        errors.push(`${path} must be an integer between 1 and 6`);
        return undefined;
      }
      return level;
    };
    const recipeMinLevel = (value, path) => strictRange(value, path, 1, 6, true);
    const poolEntry = (item, itemPath) => {
      if (typeof item === "string") return modelRef(item, itemPath);
      if (item !== null && typeof item === "object" && !Array.isArray(item)) {
        return bpFields(item, itemPath, errors, {
          model: modelRef,
          weight: (w, wp) => strictRange(w, wp, 0.1, 10),
          max: (m, mp) => strictRange(m, mp, 1, 40, true),
        }, ["model"]);
      }
      errors.push(`${itemPath} 必须是模型/资产 ID 字符串或 { model, weight?, max? } 对象`);
      return undefined;
    };
    planReaders.zones = (value, path) => {
      const rawZones = bpRecord(value, path, errors);
      if (!rawZones) return undefined;
      const zones = {};
      for (const [zoneKey, spec] of Object.entries(rawZones)) {
        if (!BP_ZONES_SET.has(zoneKey)) {
          errors.push(`${path}.${zoneKey} 不是合法分区（可选：${BP_ZONES.join("、")}）`);
          continue;
        }
        const entry = bpFields(spec, `${path}.${zoneKey}`, errors, {
          share: (v, p) => strictRange(v, p, 0, 1),
          pool: (v, p) => bpList(v, p, errors, poolEntry, 32),
          floors: (v, p) => {
            if (!Array.isArray(v) || Object.getPrototypeOf(v) !== Array.prototype || Reflect.ownKeys(v).length !== v.length + 1 || v.length !== 2) {
              errors.push(`${p} 必须是两个整数构成的区间 [min, max]`);
              return undefined;
            }
            const lo = strictRange(v[0], `${p}[0]`, 1, 12, true);
            const hi = strictRange(v[1], `${p}[1]`, 1, 12, true);
            if (lo === undefined || hi === undefined) return undefined;
            if (lo > hi) {
              errors.push(`${p} 区间下限 ${lo} 不能大于上限 ${hi}`);
              return undefined;
            }
            return [lo, hi];
          },
        });
        if (entry !== undefined) zones[zoneKey] = entry;
      }
      return zones;
    };
    planReaders.skyline = (value, path) => bpFields(value, path, errors, {
      curve: (v, p) => strictEnum(v, p, BP_SKYLINE_CURVES_SET, "天际线曲线"),
      max: (v, p) => strictRange(v, p, 1, 16, true),
    });
    planReaders.green = (value, path) => strictRange(value, path, 0, 0.3);

    const isSafeVignetteId = (v) => {
      if (typeof v !== "string") return "";
      const id = v.trim();
      if (!id || Array.from(id).length > 64 || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id)) return "";
      return id;
    };
    const customVignetteIds = new Set();
    if (Array.isArray(fields.vignettes)) {
      for (const item of fields.vignettes) {
        const id = isSafeVignetteId(item?.id);
        if (id) customVignetteIds.add(id);
      }
    }
    const allowedUnlocks = new Set([...BP_ZONES, ...BP_INFRA, ...BP_BUILTIN_VIGNETTES, ...customVignetteIds]);

    readers.anchors = (value, path) => bpList(value, path, errors, (raw, at) => bpFields(raw, at, errors, {
      model: modelRef,
      at: (v, p) => strictEnum(v, p, BP_ANCHOR_ATS_SET, "语义锚点位置"),
      minLevel: recipeMinLevel,
      face: (v, p) => strictEnum(v, p, BP_FACES_SET, "朝向"),
      count: (v, p) => strictRange(v, p, 1, 12, true),
    }, ["model", "at"]), 64);

    readers.vignettes = (value, path) => {
      const seen = new Set();
      return bpList(value, path, errors, (raw, at) => bpFields(raw, at, errors, {
        id: (v, p) => {
          const id = isSafeVignetteId(v);
          if (!id) {
            errors.push(`${p} 必须是 1 到 64 个字符的合法微簇 ID`);
            return undefined;
          }
          if (seen.has(id)) {
            errors.push(`${p} 微簇 ID ${JSON.stringify(id)} 重复`);
            return undefined;
          }
          seen.add(id);
          return id;
        },
        zone: (v, p) => strictEnum(v, p, BP_ZONES_SET, "分区"),
        minLevel: recipeMinLevel,
        parts: (v, p) => {
          const list = bpList(v, p, errors, (part, pat) => bpFields(part, pat, errors, {
            model: modelRef,
            dx: (n, q) => strictRange(n, q, -VIGNETTE_OFFSET_MM, VIGNETTE_OFFSET_MM),
            dz: (n, q) => strictRange(n, q, -VIGNETTE_OFFSET_MM, VIGNETTE_OFFSET_MM),
            yaw: number,
          }, ["model", "dx", "dz"]), 16);
          if (list && list.length === 0) {
            errors.push(`${p} 至少需要包含 1 个部件`);
            return undefined;
          }
          return list;
        },
      }, ["id", "zone", "parts"]), 32);
    };

    readers.stages = (value, path) => {
      const rawStages = bpRecord(value, path, errors);
      if (!rawStages) return undefined;
      const stages = {};
      for (const [lvl, spec] of Object.entries(rawStages)) {
        if (!BP_STAGE_KEYS.has(lvl)) {
          errors.push(`${path}.${lvl} 不是合法等级（仅支持 "1" 到 "6"）`);
          continue;
        }
        const stage = bpFields(spec, `${path}.${lvl}`, errors, {
          unlock: (v, p) => bpList(v, p, errors, (item, at) => {
            const id = isSafeVignetteId(item);
            if (!id) {
              errors.push(`${at} 不是合法的解锁项：${JSON.stringify(item)}`);
              return undefined;
            }
            if (allowedUnlocks.has(id)) return id;
            if (!stored) {
              warnings.push(`${at}：未声明的解锁项 ${JSON.stringify(id)}（保留为遗留自定义微簇 ID）`);
            }
            return id;
          }, 32),
          density: (v, p) => strictRange(v, p, 0, 1),
          floors: (v, p) => strictRange(v, p, 1, 16, true),
        });
        if (stage !== undefined) stages[lvl] = stage;
      }
      return stages;
    };

    readers.placements = (value, path) => bpList(value, path, errors, (raw, at) => {
      const placement = bpFields(raw, at, errors, {
        asset, builtin, x: number, y: number, z: number, yaw: number, scale: bound(0.1, 10), minLevel,
      }, ["x", "z", "yaw", "scale"]);
      if (!placement) return undefined;
      if (Object.hasOwn(raw, "asset") === Object.hasOwn(raw, "builtin")) {
        errors.push(`${at} must have exactly one of asset or builtin`);
        return undefined;
      }
      if (!placement.asset && !placement.builtin) return undefined;
      if (!stored && !preset && Math.hypot(placement.x, placement.z) > radius) {
        const component = Math.max(Math.abs(placement.x), Math.abs(placement.z));
        const x = placement.x / component, z = placement.z / component;
        const boundary = radius / Math.hypot(x, z);
        placement.x = x * boundary || 0;
        placement.z = z * boundary || 0;
        warnings.push(`${at} was clamped to the island placement boundary (${radius} from the center)`);
      }
      return placement;
    });
    const HOUSE_FLOOR_KEY = /^([1-9]\+?|default)$/;
    const strictHouseAsset = (val, p) => {
      const id = typeof val === "string" ? val.trim() : "";
      if (!id || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id) || !BP_MODEL_ID.test(id)) {
        errors.push(`${p} 必须是合法的资产 ID`);
        return undefined;
      }
      if (!stored && assetIds && !assetIds.has(id)) {
        errors.push(`${p}：找不到资产 ${JSON.stringify(id)}`);
        return undefined;
      }
      return id;
    };
    const houseAssetOrPool = (val, p) => {
      if (typeof val === "string") return strictHouseAsset(val, p);
      if (Array.isArray(val)) {
        const list = bpList(val, p, errors, strictHouseAsset, 8);
        if (list && list.length === 0) {
          errors.push(`${p} 至少需要包含 1 个资产 ID（1–8 个）`);
          return undefined;
        }
        return list;
      }
      errors.push(`${p} 必须是资产 ID 字符串，或 1–8 个资产 ID 组成的数组`);
      return undefined;
    };
    const housesReplace = (raw, at) => {
      if (typeof raw === "string") return asset(raw, at);
      if (Array.isArray(raw)) return houseAssetOrPool(raw, at);
      if (raw !== null && typeof raw === "object") {
        const mapFields = bpRecord(raw, at, errors);
        if (!mapFields) return undefined;
        const entries = Object.entries(mapFields);
        if (!entries.length) {
          errors.push(`${at} 至少需要指定一个楼层键（如 "1"、"2"、"3+" 或 "default"）`);
          return undefined;
        }
        const mapping = {};
        for (const [floorKey, val] of entries) {
          if (!HOUSE_FLOOR_KEY.test(floorKey)) {
            errors.push(`${at}.${floorKey} 不是合法的楼层键（仅支持 "1"–"9"、"1+"–"9+" 或 "default"）`);
            continue;
          }
          const resolved = houseAssetOrPool(val, `${at}.${floorKey}`);
          if (resolved !== undefined) mapping[floorKey] = resolved;
        }
        return mapping;
      }
      errors.push(`${at} 必须是资产 ID 字符串、1–8 个资产 ID 数组，或楼层映射对象（如 { "1": "...", "2": ["a","b"], "3+": "..." }）`);
      return undefined;
    };
    readers.replace = (value, path) => bpFields(value, path, errors, {
      houses: housesReplace,
      fillers: (raw, at) => {
        const fields = bpRecord(raw, at, errors);
        const replacements = {};
        for (const [from, value] of Object.entries(fields ?? {})) {
          const target = bpKnown(from, `${at} target`, errors, warnings, fillers, "built-in filler");
          const replacement = asset(value, `${at}.${from}`);
          if (target && replacement) replacements[target] = replacement;
        }
        return replacements;
      },
      infra: (raw, at) => {
        const fields = bpRecord(raw, at, errors);
        const replacements = {};
        for (const [from, val] of Object.entries(fields ?? {})) {
          const target = strictEnum(from, `${at}.${from}`, BP_INFRA_SET, "升级设施种类");
          const replacement = modelRef(val, `${at}.${from}`);
          if (target && replacement) replacements[target] = replacement;
        }
        return replacements;
      },
      works: (raw, at) => {
        const fields = bpRecord(raw, at, errors);
        const replacements = {};
        for (const [from, val] of Object.entries(fields ?? {})) {
          const target = strictEnum(from, `${at}.${from}`, BP_WORKS_SET, "专长建筑种类");
          const replacement = modelRef(val, `${at}.${from}`);
          if (target && replacement) replacements[target] = replacement;
        }
        return replacements;
      },
    });
    const plotKeyRef = (raw, at) => {
      const key = bpId(raw, at, errors);
      if (key === undefined) return undefined;
      if (key.length > 128 || !BP_PLOT_KEY.test(key)) {
        errors.push(`${at} must be a valid plot key`);
        return undefined;
      }
      return key;
    };
    const unitCoord = (v, p) => strictRange(v, p, -1, 1);
    const unitPoint = (v, p) => {
      if (!Array.isArray(v) || Object.getPrototypeOf(v) !== Array.prototype || Reflect.ownKeys(v).length !== v.length + 1 || v.length !== 2) {
        errors.push(`${p} 必须是长度为 2 的归一化坐标 [x, z]（范围 -1 到 1）`);
        return undefined;
      }
      const x = unitCoord(v[0], `${p}[0]`);
      const z = unitCoord(v[1], `${p}[1]`);
      if (x === undefined || z === undefined) return undefined;
      return [x, z];
    };
    const polyline = (v, p, maxPts = 32) => {
      const pts = bpList(v, p, errors, unitPoint, maxPts);
      if (pts && pts.length < 2) {
        errors.push(`${p} 至少需要包含 2 个坐标点`);
        return undefined;
      }
      return pts;
    };
    const roadReader = (raw, at) => bpFields(raw, at, errors, {
      tier: (v, p) => {
        if (Number.isInteger(v) && v >= 1 && v <= 3) return v;
        return strictEnum(v, p, TERRAIN_ROAD_TIERS, "道路等级");
      },
      w: (v, p) => strictRange(v, p, 0.001, 200),
      pts: (v, p) => polyline(v, p),
    }, ["pts"]);
    const bridgeReader = (raw, at) => {
      if (typeof raw === "number") return strictRange(raw, at, 0, 1);
      if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
        return bpFields(raw, at, errors, {
          t: (v, p) => strictRange(v, p, 0, 1),
          x: unitCoord,
          z: unitCoord,
          w: (v, p) => strictRange(v, p, 0.001, 200),
          len: (v, p) => strictRange(v, p, 0.001, 200),
          yaw: number,
        });
      }
      errors.push(`${at} 必须是 0–1 的位置比例 t 或桥梁配置对象`);
      return undefined;
    };
    const waterReader = (raw, at) => bpFields(raw, at, errors, {
      kind: (v, p) => strictEnum(v, p, TERRAIN_WATER_KINDS, "水系类型"),
      pts: (v, p) => polyline(v, p),
      w: (v, p) => strictRange(v, p, 0.001, 300),
      bridges: (v, p) => bpList(v, p, errors, bridgeReader, 8),
    }, ["pts"]);
    const plazaReader = (raw, at) => bpFields(raw, at, errors, {
      x: unitCoord,
      z: unitCoord,
      r: (v, p) => strictRange(v, p, 0.01, 200),
    });

    const surfacePatchReader = (raw, at) => {
      const parsed = bpFields(raw, at, errors, {
        kind: (v, p) => strictEnum(v, p, TEMPLATE_SURFACE_KINDS, "地面补丁形状"),
        surface: (v, p) => strictEnum(v, p, STYLE_GROUNDS_SET, "地面材质"),
        layer: (v, p) => strictRange(v, p, 1, 4, true),
        x: unitCoord,
        z: unitCoord,
        w: (v, p) => strictRange(v, p, 0.01, 500),
        d: (v, p) => strictRange(v, p, 0.01, 500),
        r: (v, p) => strictRange(v, p, 0.01, 500),
        yaw: number,
        pts: (v, p) => bpList(v, p, errors, unitPoint, 32),
      }, ["kind", "surface"]);
      if (!parsed) return undefined;
      if (parsed.kind === "poly" && (!Array.isArray(parsed.pts) || parsed.pts.length < 3)) {
        errors.push(`${at}.pts：kind 为 "poly" 时至少需要 3 个顶点`);
        return undefined;
      }
      if (parsed.kind === "circle" && parsed.r === undefined) {
        errors.push(`${at}.r：kind 为 "circle" 时必须填写半径 r`);
        return undefined;
      }
      if (parsed.kind === "rect" && (parsed.w === undefined || parsed.d === undefined)) {
        errors.push(`${at}：kind 为 "rect" 时必须填写 w 和 d`);
        return undefined;
      }
      return parsed;
    };

    readers.template = (value, path) => {
      const tpl = bpFields(value, path, errors, {
        ground: (v, p) => strictEnum(v, p, STYLE_GROUNDS_SET, "地面材质"),
        skeleton: (v, p) => bpFields(v, p, errors, {
          plaza: plazaReader,
          roads: (r, rp) => bpList(r, rp, errors, roadReader, 24),
          canal: (c, cp) => Array.isArray(c) ? bpList(c, cp, errors, waterReader, 4) : waterReader(c, cp),
          surfaces: (sf, sfp) => bpList(sf, sfp, errors, surfacePatchReader, 32),
          slots: (s, sp) => {
            const list = bpList(s, sp, errors, (slot, sat) => bpFields(slot, sat, errors, {
              id: (idVal, idPath) => {
                const id = typeof idVal === "string" ? idVal.trim() : "";
                if (!id || id.length > 64 || id.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(id) || !BP_PLOT_KEY.test(id)) {
                  errors.push(`${idPath} 必须是合法的槽位 ID（1–64 字符）`);
                  return undefined;
                }
                return id;
              },
              zone: (z, zp) => strictEnum(z, zp, BP_ZONES_SET, "分区"),
              x: unitCoord,
              z: unitCoord,
              w: (w, wp) => strictRange(w, wp, 0.01, 600),
              d: (d, dp) => strictRange(d, dp, 0.01, 600),
              yaw: number,
              template: (t, tp) => {
                const name = typeof t === "string" ? t.trim() : "";
                if (!name || name.length > 64 || name.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(name)) {
                  errors.push(`${tp} 必须是合法的街区模板名称`);
                  return undefined;
                }
                return name;
              },
              role: (r, rp) => {
                const text = bpText(r, rp, errors);
                return text === undefined ? undefined : Array.from(text).slice(0, 40).join("");
              },
              minLevel: recipeMinLevel,
            }, ["x", "z", "w", "d", "template"]), 64);
            if (list && list.length === 0) {
              errors.push(`${sp} 至少需要包含 1 个槽位（1–64）`);
              return undefined;
            }
            return list;
          },
        }, ["slots"]),
        blocks: (v, p) => {
          const rawBlocks = bpRecord(v, p, errors);
          if (!rawBlocks) return undefined;
          const entries = Object.entries(rawBlocks);
          if (entries.length < 1 || entries.length > 32) {
            errors.push(`${p} 需要包含 1 到 32 个街区模板`);
            return undefined;
          }
          const blocks = {};
          for (const [blockName, spec] of entries) {
            if (!blockName.trim() || blockName.length > 64 || blockName.search(BP_CONTROLS) !== -1 || ["__proto__", "constructor", "prototype"].includes(blockName)) {
              errors.push(`${p}.${blockName} 不是合法的街区模板名`);
              continue;
            }
            const parsed = bpFields(spec, `${p}.${blockName}`, errors, {
              w: (w, wp) => strictRange(w, wp, 0.01, 600),
              d: (d, dp) => strictRange(d, dp, 0.01, 600),
              ground: (g, gp) => strictEnum(g, gp, STYLE_GROUNDS_SET, "地面材质"),
              items: (itemsVal, ip) => bpList(itemsVal, ip, errors, (item, iat) => {
                const parsedItem = bpFields(item, iat, errors, {
                  kind: (k, kp) => strictEnum(k, kp, TEMPLATE_ITEM_KINDS, "模板元素类型"),
                  model: modelRef,
                  x: (n, np) => strictRange(n, np, -500, 500),
                  z: (n, np) => strictRange(n, np, -500, 500),
                  dx: (n, np) => strictRange(n, np, -500, 500),
                  dz: (n, np) => strictRange(n, np, -500, 500),
                  w: (n, np) => strictRange(n, np, 0.01, 600),
                  d: (n, np) => strictRange(n, np, 0.01, 600),
                  yaw: number,
                  scale: (n, np) => strictRange(n, np, 0.1, 10),
                  minLevel: recipeMinLevel,
                  prop: (s, sp) => bpId(s, sp, errors),
                  type: (s, sp) => bpId(s, sp, errors),
                  id: (s, sp) => bpId(s, sp, errors),
                }, ["kind"]);
                if (parsedItem?.kind === "model" && !parsedItem.model) {
                  errors.push(`${iat}.model：kind 为 "model" 时必须填写 model`);
                  return undefined;
                }
                return parsedItem;
              }, 32),
            }, ["items"]);
            if (parsed !== undefined) blocks[blockName] = parsed;
          }
          return blocks;
        },
      }, ["skeleton", "blocks"]);
      if (tpl?.skeleton?.slots && tpl?.blocks) {
        for (const [idx, slot] of tpl.skeleton.slots.entries()) {
          if (slot?.template && !Object.hasOwn(tpl.blocks, slot.template)) {
            errors.push(`${path}.skeleton.slots[${idx}].template 引用了未定义的街区模板 ${JSON.stringify(slot.template)}`);
          }
        }
      }
      return tpl;
    };

    readers.lots = (value, path) => {
      const rawLots = bpRecord(value, path, errors);
      if (!rawLots) return undefined;
      const entries = Object.entries(rawLots);
      if (entries.length > 64) {
        errors.push(`${path} 最多只能配置 64 个地块`);
        return undefined;
      }
      const lots = {};
      for (const [lotKey, spec] of entries) {
        const key = plotKeyRef(lotKey, `${path}.${lotKey}`);
        if (key === undefined) continue;
        const parsed = bpFields(spec, `${path}.${lotKey}`, errors, {
          model: modelRef,
          mergeWith: (v, p) => bpList(v, p, errors, plotKeyRef, 4),
          setback: (v, p) => strictRange(v, p, 0, 40),
          gap: (v, p) => strictRange(v, p, 0, 30),
          scale: (v, p) => strictRange(v, p, 0.3, 2.0),
          yaw: number,
          minLevel: recipeMinLevel,
        });
        if (parsed !== undefined) lots[key] = parsed;
      }
      return lots;
    };

    readers.terrain = (value, path) => bpFields(value, path, errors, {
      roads: (v, p) => bpList(v, p, errors, roadReader, 16),
      water: (v, p) => bpList(v, p, errors, waterReader, 8),
      plaza: plazaReader,
      zoneGround: (v, p) => {
        const rawMap = bpRecord(v, p, errors);
        if (!rawMap) return undefined;
        const zoneGround = {};
        for (const [zk, g] of Object.entries(rawMap)) {
          if (!ZONE_GROUND_KEYS.has(zk)) {
            errors.push(`${p}.${zk} 不是合法的地面分区键（可选：${[...ZONE_GROUND_KEYS].join("、")}）`);
            continue;
          }
          const ground = strictEnum(g, `${p}.${zk}`, STYLE_GROUNDS_SET, "地面材质");
          if (ground !== undefined) zoneGround[zk] = ground;
        }
        return zoneGround;
      },
    });

    readers.qualityProfile = (value, path) => strictEnum(value, path, QUALITY_PROFILES_SET, "质检档位");

    readers.remove = (value, path) => {
      const list = bpList(value, path, errors, plotKeyRef, 200);
      return list ? [...new Set(list)] : undefined;
    };
  }
  const normalized = bpFields(fields, "blueprint", errors, readers);
  if (!errors.length) {
    const sizeError = blueprintSizeError(preset ? fields : blueprint);
    if (sizeError) errors.push(sizeError);
  }
  return bpResult(normalized, errors, warnings);
}

const BLUEPRINTS_PATH = "/api/dsh-planet/blueprints";
const CATALOG_PATH = "/api/dsh-planet/catalog";
const BLUEPRINT_HISTORY_LIMIT = 50;
const BLUEPRINT_ROLLBACK_MS = 60_000;
const BLUEPRINT_REQUEST_BYTES = 1024 * 1024;

const blueprintObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isRevision = (rev) => Number.isSafeInteger(rev) && rev > 0;
export const isBlueprintAuthor = (by) => by === "user" || (
  typeof by === "string" && by.startsWith("agent:") && isValidSessionId(by.slice(6))
);
export const blueprintFailure = (message, code) => ({ ok: false, errors: [message], warnings: [], ...(code && { code }) });

const emptyBlueprintCatalog = {
  styles: [], biomes: [], terrains: [], extras: [], fillers: {}, leisure: {}, coasts: [], plans: [], landmarks: [], islands: [],
};
const emptyBlueprintVersion = { blueprint: null, previousRev: 0 };

function storedBlueprintVersion(key, record, blueprint) {
  const metadataValid = isRevision(record?.rev) && Number.isFinite(record.at) && isBlueprintAuthor(record.by)
    && (record.previousRev === 0 || isRevision(record.previousRev)) && record.previousRev < record.rev
    && (record.note === undefined || record.note === bpText(record.note, "note", []));
  if (!metadataValid || blueprint === null) return metadataValid;
  // Catalogue and asset availability can change while a saved version is in use.
  const validation = validateBlueprint(key, blueprint, null, null, { stored: true });
  return validation.ok && isDeepStrictEqual(blueprint, validation.normalized);
}

export function blueprintResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export function blueprintMutationResponse(result) {
  if (result.ok) return blueprintResponse(result);
  if (result.code === "storage_error") return blueprintResponse(result, 500);
  if (result.code === "stale_revision") return blueprintResponse(result, 409);
  return blueprintResponse(result, 400);
}

export function blueprintRoute(path, handlers) {
  const methods = Object.keys(handlers);
  return {
    path, methods, requestBody: "buffered",
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname !== path) return blueprintResponse(blueprintFailure("route not found"), 404);
      if (!methods.includes(request.method)) return blueprintResponse(blueprintFailure("method not allowed"), 405);
      if (request.method === "GET") return handlers.GET(url);
      let body;
      try {
        const bytes = await request.arrayBuffer();
        if (bytes.byteLength > BLUEPRINT_REQUEST_BYTES) {
          return blueprintResponse(blueprintFailure("request body exceeds 1 MiB"), 413);
        }
        body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        return blueprintResponse(blueprintFailure("expected a JSON request body"), 400);
      }
      if (!blueprintObject(body)) return blueprintResponse(blueprintFailure("expected a JSON object"), 400);
      return handlers[request.method](body);
    },
  };
}

export function createBlueprintHost(storeDir, { assetIds = () => new Set(), blockedIds = () => new Set(), writeAgentDraft, now = Date.now, warn } = {}) {
  const blueprintFile = join(storeDir, "blueprints.json");
  const catalogFile = join(storeDir, "catalog.json");
  let records = new Map(), catalog = null, rev = 0, writes = Promise.resolve();
  let blueprintStoreReadable = true;

  try {
    const saved = JSON.parse(readFileSync(blueprintFile, "utf8"));
    if (!blueprintObject(saved)) throw new Error("invalid blueprint store");
    const entries = Object.entries(saved);
    let savedRev = 0;
    for (const [key, record] of entries) {
      if (!isBlueprintKey(key) || !storedBlueprintVersion(key, record, record?.current) || !Array.isArray(record.history)
        || record.history.length > BLUEPRINT_HISTORY_LIMIT || record.history.some((version, index) => (
          !storedBlueprintVersion(key, version, version?.blueprint) || typeof version.bad !== "boolean"
          || version.rev >= (index === 0 ? record.rev : record.history[index - 1].rev)
        ))) throw new Error("invalid blueprint version history");
      const receipt = record.lastDraft;
      if (receipt !== undefined && (typeof receipt?.token !== "string" || !isRevision(receipt.rev) || receipt.rev > record.rev
        || !Number.isFinite(receipt.at) || !Array.isArray(receipt.changed) || !receipt.changed.every(field => typeof field === "string"))) {
        throw new Error("invalid draft adoption receipt");
      }
      savedRev = Math.max(savedRev, record.rev);
    }
    records = new Map(entries);
    rev = savedRev;
  } catch (error) {
    if (error.code !== "ENOENT") {
      blueprintStoreReadable = false;
      warn?.("[dsh-planet] could not read blueprints.json; saved blueprints are protected from overwrite");
    }
  }

  try {
    const result = normalizeCatalog(JSON.parse(readFileSync(catalogFile, "utf8")));
    if (!result.ok) throw new Error("invalid catalog");
    catalog = result.normalized;
  } catch (error) {
    if (error.code !== "ENOENT") warn?.("[dsh-planet] could not read catalog.json; waiting for the client catalog");
  }

  function serialize(task) {
    const result = writes.then(task);
    writes = result.catch(() => {});
    return result;
  }

  function get(key, limit = 5) {
    const record = records.get(key);
    const history = record?.history.slice(0, limit).map(({ blueprint, rev, at, by, note, bad }) => ({
      blueprint, rev, at, by, bad, ...(note === undefined ? {} : { note }),
    })) ?? [];
    return structuredClone({ key, current: record?.current ?? null, rev: record?.rev ?? 0, history });
  }

  async function validate(key, blueprint, options) {
    let ids;
    try {
      ids = await assetIds();
      if (options?.extraAssetIds?.size) ids = new Set([...ids, ...options.extraAssetIds]);
    } catch {
      return { ...blueprintFailure("could not read the asset index", "storage_error"), normalized: null };
    }
    return normalizeBlueprint(key, blueprint, catalog, ids, options);
  }

  function versionAt(record, targetRev) {
    if (targetRev === 0) return emptyBlueprintVersion;
    return record.history.find((version) => version.rev === targetRev);
  }

  function draftReceipt(key, token) {
    const receipt = records.get(key)?.lastDraft;
    return receipt && receipt.token === token ? { at: receipt.at, rev: receipt.rev, changed: [...receipt.changed] } : null;
  }

  async function commit(key, blueprint, { at, by, note, previousRev, bad = false, warnings = [], draftToken }) {
    if (!blueprintStoreReadable) return blueprintFailure("could not read the saved blueprint history", "storage_error");
    const record = records.get(key);
    let history = [];
    if (record) {
      const { current, rev, at, by, note, previousRev, history: prior } = record;
      const snapshot = { blueprint: current, rev, at, by, previousRev, bad, ...(note === undefined ? {} : { note }) };
      history = [snapshot, ...prior].slice(0, BLUEPRINT_HISTORY_LIMIT);
    }
    const nextRev = rev + 1;
    const current = structuredClone(blueprint);
    const before = record?.current ?? {};
    const after = current ?? {};
    const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changed = [...fields].filter(field => !isDeepStrictEqual(before[field], after[field])).sort();
    // Keep a durable receipt until the next draft is adopted. A restart between the two file renames
    // can finalize drafts.json without applying this blueprint twice, even after unrelated edits.
    const lastDraft = draftToken ? { token: draftToken, at, rev: nextRev, changed } : record?.lastDraft;
    const next = new Map(records).set(key, {
      current, rev: nextRev, at, by, previousRev, ...(note === undefined ? {} : { note }), history,
      ...(lastDraft ? { lastDraft } : {}),
    });
    try {
      await atomicWriteJson(blueprintFile, Object.fromEntries(next));
    } catch {
      warn?.("[dsh-planet] could not write blueprints.json");
      return blueprintFailure("could not save blueprint", "storage_error");
    }
    records = next;
    rev = nextRev;
    return { ok: true, rev, changed, warnings };
  }

  function agentAssetError(blueprint, by) {
    if (!by.startsWith("agent:") || !blueprint) return null;
    const forbidden = blockedIds();
    if (!forbidden.size) return null;
    for (const id of assetReferences(blueprint)) {
      if (forbidden.has(id)) return blueprintFailure(`玩家没允许 AI 用这个模型：${id}`);
    }
    return null;
  }

  async function validateDraft(key, blueprint, by = "user") {
    if (!isBlueprintAuthor(by)) return { ...blueprintFailure("invalid blueprint author"), normalized: null };
    // A null historical snapshot means restoring the default island. Check that the island exists too.
    const result = await validate(key, blueprint === null ? { v: 2 } : blueprint);
    if (result.ok && blueprint === null) result.normalized = null;
    if (result.ok) {
      const denied = agentAssetError(blueprint, by);
      if (denied) return { ...denied, normalized: null };
      if (Array.isArray(result.normalized?.placements) && result.normalized.placements.length > 0) {
        result.warnings.push("草稿中使用了 placements 坐标摆放，建议改用 anchors（语义锚点）让规划器自动排布");
      }
    }
    return result;
  }

  function commitDraft(key, draft, token) {
    return serialize(async () => {
      const receipt = draftReceipt(key, token);
      if (receipt) return { ok: true, rev: receipt.rev, changed: receipt.changed, warnings: [] };
      const checked = await validateDraft(key, draft.blueprint, draft.by);
      if (!checked.ok) return checked;
      const note = bpText(`采用草稿：${draft.steps.at(-1)?.note ?? ""}`, "note", []);
      return commit(key, checked.normalized, { at: now(), by: draft.by, note, previousRev: records.get(key)?.rev ?? 0,
        warnings: checked.warnings, draftToken: token });
    });
  }

  function apply(key, blueprint, { by = "user", note } = {}) {
    if (!isBlueprintAuthor(by) || (note !== undefined && typeof note !== "string")) {
      return Promise.resolve(blueprintFailure("expected by=user or agent:<sessionId>, and a text note when provided"));
    }
    return serialize(async () => {
      const { ok, normalized, ...result } = await validate(key, blueprint);
      if (!ok) return { ok, ...result };
      const denied = agentAssetError(blueprint, by);
      if (denied) return denied;
      const previousRev = records.get(key)?.rev ?? 0;
      const savedNote = note === undefined ? normalized.note : bpText(note, "note", []);
      return commit(key, normalized, { at: now(), by, note: savedNote, previousRev, warnings: result.warnings });
    });
  }

  async function previewPreset(key, preset, current, { by = "user" } = {}) {
    if (!isBlueprintKey(key) || !isBlueprintAuthor(by)) return blueprintFailure("invalid island key or author");
    const checked = await validate(key, preset.blueprint, { preset: true, previousLook: current?.style?.houseStyle });
    if (!checked.ok) return checked;
    const warnings = [...checked.warnings];
    const applied = structuredClone(checked.normalized);
    const targetIsland = catalog?.islands.find((entry) => entry.key === key);
    const targetR = islandNominalRadius(targetIsland);
    const sourceKey = typeof preset?.madeFor?.key === "string" ? preset.madeFor.key : null;
    let sourceR = Number.isFinite(preset?.madeFor?.r) && preset.madeFor.r > 0 ? preset.madeFor.r : null;
    if (sourceR === null && sourceKey) {
      sourceR = islandNominalRadius(catalog?.islands.find((entry) => entry.key === sourceKey));
    }
    const radiusDiffers = sourceR !== null && targetR !== null && Math.abs(targetR - sourceR) > 1e-6;
    const crossIsland = sourceKey ? sourceKey !== key : radiusDiffers;

    if (crossIsland && Object.hasOwn(applied, "remove")) delete applied.remove;
    if (Array.isArray(applied.placements)) {
      const ratio = crossIsland && sourceR !== null && targetR !== null ? targetR / sourceR : 1;
      const maxR = 1.5 * (targetR ?? 0.2);
      const kept = [];
      let dropped = 0;
      for (const item of applied.placements) {
        let x = ratio !== 1 ? item.x * ratio : item.x;
        let z = ratio !== 1 ? item.z * ratio : item.z;
        if (x === 0) x = 0;
        if (z === 0) z = 0;
        const dist = Math.hypot(x, z);
        if (dist > maxR + 1e-12) {
          dropped++;
          continue;
        }
        if (dist > maxR && dist > 0) {
          const clamp = maxR / dist;
          x = x * clamp || 0;
          z = z * clamp || 0;
        }
        kept.push({ ...item, x, z });
      }
      if (dropped > 0) warnings.push(`有 ${dropped} 个摆放超出了这座岛，已略过`);
      if (kept.length) applied.placements = kept;
      else delete applied.placements;
    }

    const base = current ? { ...current } : {};
    delete base.placements;
    delete base.remove;
    delete base.replace;
    delete base.growth;
    delete base.anchors;
    delete base.stages;
    delete base.vignettes;
    delete base.template;
    delete base.lots;
    delete base.terrain;
    delete base.qualityProfile;
    const normalized = { ...base, ...applied, note: `套用预设：${preset.name}` };
    const sizeError = blueprintSizeError(normalized);
    return sizeError ? blueprintFailure(sizeError) : agentAssetError(normalized, by) ?? { ...checked, warnings, normalized };
  }

  function applyPreset(key, preset, options = {}) {
    return serialize(async () => {
      // Read and merge inside the same queue as ordinary edits and undo; placements may have just changed.
      const record = records.get(key);
      const result = await previewPreset(key, preset, record?.current, options);
      if (!result.ok) return result;
      return commit(key, result.normalized, { at: now(), by: options.by ?? "user", note: result.normalized.note,
        previousRev: record?.rev ?? 0, warnings: result.warnings });
    });
  }

  function historyTarget(key, targetRev) {
    if (!isBlueprintKey(key) || (targetRev !== undefined && !isRevision(targetRev))) return blueprintFailure("invalid island key or revision");
    const record = records.get(key);
    if (!record || (targetRev === undefined && !record.current)) return blueprintFailure("no blueprint version to return to");
    const wanted = targetRev ?? record.previousRev;
    if (wanted === record.rev) return { ok: true, rev: wanted, blueprint: structuredClone(record.current) };
    const target = versionAt(record, wanted);
    return target ? { ok: true, rev: wanted, blueprint: structuredClone(target.blueprint) } : blueprintFailure("blueprint version is not in this island's history");
  }

  function undo(key, { by = "user" } = {}) {
    if (!isBlueprintKey(key) || !isBlueprintAuthor(by)) return Promise.resolve(blueprintFailure("invalid island key or author"));
    return serialize(() => {
      const record = records.get(key);
      const target = record?.current && versionAt(record, record.previousRev);
      if (!target) return blueprintFailure("no previous blueprint version to undo to");
      // Keep the audit history, but walk the restored version's undo chain.
      return commit(key, target.blueprint, { at: now(), by, previousRev: target.previousRev });
    });
  }

  function restore(key, targetRev, { by = "user" } = {}) {
    if (!isBlueprintKey(key) || !isRevision(targetRev) || !isBlueprintAuthor(by)) {
      return Promise.resolve(blueprintFailure("invalid island key, revision, or author"));
    }
    return serialize(() => {
      const record = records.get(key);
      if (record?.rev === targetRev) return { ok: true, rev: targetRev, changed: [], warnings: [] };
      const target = record && versionAt(record, targetRev);
      if (!target) return blueprintFailure("blueprint version is not in this island's history");
      return commit(key, target.blueprint, { at: now(), by, previousRev: record.rev });
    });
  }

  function markBad(key, targetRev) {
    if (!isBlueprintKey(key) || !isRevision(targetRev)) return Promise.resolve(blueprintFailure("invalid island key or revision"));
    return serialize(() => {
      const record = records.get(key);
      const at = now();
      if (!record?.current || record.rev !== targetRev || at < record.at || at - record.at > BLUEPRINT_ROLLBACK_MS) {
        return blueprintFailure("revision is no longer eligible for automatic rollback", "stale_revision");
      }
      let target = versionAt(record, record.previousRev);
      while (target?.bad) target = versionAt(record, target.previousRev);
      target ??= emptyBlueprintVersion;
      return commit(key, target.blueprint, { at, by: "user", previousRev: target.previousRev, bad: true });
    });
  }

  function saveCatalog(raw) {
    const result = normalizeCatalog(raw);
    if (!result.ok) return Promise.resolve(result);
    return serialize(async () => {
      try {
        await atomicWriteJson(catalogFile, result.normalized);
      } catch {
        warn?.("[dsh-planet] could not write catalog.json");
        return blueprintFailure("could not save the island catalog", "storage_error");
      }
      catalog = result.normalized;
      return { ok: true, warnings: result.warnings };
    });
  }

  const routes = [
    blueprintRoute(BLUEPRINTS_PATH, {
      GET(url) {
        if (url.searchParams.has("key")) {
          const key = url.searchParams.get("key");
          if (!isBlueprintKey(key)) return blueprintResponse(blueprintFailure("invalid island key"), 400);
          const record = records.get(key);
          return blueprintResponse({ ...get(key, BLUEPRINT_HISTORY_LIMIT), at: record?.at ?? null, by: record?.by ?? null });
        }
        const islands = Object.fromEntries([...records].map(([key, { current, rev, at, by }]) => [key, { current, rev, at, by }]));
        return blueprintResponse({ rev, islands });
      },
      async PUT({ key, blueprint, by = "user", note }) {
        if (writeAgentDraft && by !== "user") return blueprintMutationResponse(await writeAgentDraft(key, blueprint, { by, note }));
        return blueprintMutationResponse(await apply(key, blueprint, { by, note }));
      },
    }),
    blueprintRoute(`${BLUEPRINTS_PATH}/validate`, {
      async POST({ key, blueprint }) {
        if (key === undefined || blueprint === undefined) return blueprintResponse(blueprintFailure("expected key and blueprint"), 400);
        const result = await validate(key, blueprint);
        return blueprintResponse(result, result.code === "storage_error" ? 500 : 200);
      },
    }),
    blueprintRoute(`${BLUEPRINTS_PATH}/undo`, {
      async POST({ key }) { return blueprintMutationResponse(await undo(key)); },
    }),
    blueprintRoute(`${BLUEPRINTS_PATH}/restore`, {
      async POST({ key, rev }) { return blueprintMutationResponse(await restore(key, rev)); },
    }),
    blueprintRoute(`${BLUEPRINTS_PATH}/mark-bad`, {
      async POST({ key, rev }) { return blueprintMutationResponse(await markBad(key, rev)); },
    }),
    blueprintRoute(CATALOG_PATH, {
      async PUT(body) { return blueprintMutationResponse(await saveCatalog(body)); },
    }),
  ];

  function currentAssetKeys(id) {
    if (!blueprintStoreReadable) throw new Error("无法核对正式蓝图中的模型引用");
    return [...records].filter(([, record]) => usesAsset(record.current, id)).map(([key]) => key);
  }

  return {
    routes, islands: () => structuredClone(catalog ?? emptyBlueprintCatalog), get: (key) => get(key), apply, undo, restore,
    withReferenceLock: serialize, currentAssetKeys,
    validatePreset: (blueprint, extraAssetIds) => validate(null, blueprint, { preset: true, extraAssetIds }), applyPreset,
    validateDraft, previewPreset, commitDraft, historyTarget, draftReceipt,
  };
}

const BLUEPRINT_TOOL_KNOBS = {
  v: "蓝图版本。1 支持基础外观与规划，2 支持生成配方（plan.zones / plan.skyline / plan.green / anchors / stages / vignettes / replace.infra / replace.works）以及旧版摆放与替换。",
  "style.houseStyle": "房子外观，选目录 styles 里的 ID。",
  "style.biome": "生物群系，选目录 biomes 里的 ID。",
  "style.terrain": "地形，选目录 terrains 里的 ID。",
  "style.palette": "配色编号，取 0 到 7 的整数。",
  "style.extras": "主题装饰，最多选目录 extras 里的 6 个 ID。",
  "style.ground": "v2 解耦地面材质：auto、grass、asphalt、concrete、cobble、flagstone、brick、dirt、gravel、cinder。",
  "style.roadMarkings": "v2 解耦道路标线：auto、none、dashed、neon、cobble、brick（选 dashed 可在沥青路上画现代虚线而无霓虹条）。",
  "style.lampStyle": "v2 解耦路灯样式：auto、none、modern 或任意内置风格名。",
  "style.leisureStyle": "v2 解耦休闲设施风格：auto、none（隐藏）或任意风格 ID。",
  "plan.kind": "规划方式，选 grid（方格）、ringGrid（环路方格）、axis（中轴）、square（广场）、harbor（港口）或 organic（自然）。",
  "plan.turn": "主轴转角，单位为度，范围 -180 到 180。",
  "plan.density": "自带建筑密度，范围 0 到 1。",
  "plan.plaza": "广场大小，选 small（小）、normal（标准）或 big（大）。",
  "plan.shape": "岛屿轮廓：auto、round、oval、kidney、peanut、clover、tail、ragged，或自己设计的轮廓 { blobs: [{ a, d, ra, rb, t? }]（1–6 个椭圆的并集，从岛中心看出去），bay?: { a, depth, width }, head?, coast?: \"ragged\" }。角度以码头方向为 0°，和 planet_island_map 的角度同向；d 0–0.85、ra/rb 0.15–1，最远处为 1，岛按大小自动缩放；小岛的轮廓会收得圆一些。详见 planet_guide({ topic: \"shape\" })。",
  "plan.zones": "v2 分区配方，键可选 core、commercial、residential、waterfront、green。每项可设 share（0–1 占比）、pool（内置模型或自制资产 ID 列表，每项可写字符串 ID 或 { model, weight?: 0.1–10, max?: 1–40 }）、floors（[min, max] 整数层高，1–12）。",
  "plan.skyline": "v2 天际线规则：{ curve: center | flat | edge | wave, max: 1–16 整数最高层数 }。",
  "plan.green": "v2 绿地留白比例，范围 0 到 0.3。",
  anchors: "v2 语义锚点列表（推荐替代手算 placements）：每项填 model（内置模型或资产 ID）、at（plaza.center | plaza.ring | core | commercial | residential | waterfront | coast.tip | dock.side | road.main），可选 minLevel（1–6）、face（plaza | sea | road）、count（1–12）。由规划器自动找位与避让，升级或换岛不错位。",
  stages: "v2 按等级（\"1\" 到 \"6\"）覆盖阶段成长规则，只写需要调整的等级。每级可选 unlock（分区名、升级设施种类、内置微簇或本蓝图 vignettes[].id）、density（0–1）、floors（1–16）。",
  vignettes: "v2 微簇场景列表：每项填唯一 id、zone（合法分区）、parts（1–16 个 { model, dx, dz, yaw? }，dx/dz 在 -30 到 30 毫米内），可选 minLevel（1–6）。可在 stages[lvl].unlock 引用。",
  "fillers.only": "只使用列出的自带建筑，ID 见目录 fillers。",
  "fillers.exclude": "排除列出的自带建筑，ID 见目录 fillers。",
  "fillers.max": "自带建筑数量上限，取 0 到 40 的整数。",
  "leisure.only": "只使用列出的休闲设施，ID 见目录 leisure。",
  "leisure.exclude": "排除列出的休闲设施，ID 见目录 leisure。",
  coast: "海岸样式，选目录 coasts 里的 ID。",
  landmark: "地标，使用目录支持的自带建筑或已导入的资产 ID；等价于 { model, at: \"plaza.center\" } 的简写。",
  growth: "岛屿升级时的成长规则，可选 style（默认，跟着风格长）、preset（只长这套蓝图/预设里已有的自带建筑、休闲设施和解锁物，不冒出其他种类）或 homes（除了住宅按对话数增加，不再自动新增自带建筑、休闲设施和升级解锁物，保留显式锚点、摆放与地标）。",
  note: "蓝图备注，最多 200 个字符。",
  placements: "v2 旧版绝对坐标摆放列表（不推荐新方案手算坐标，建议改用 anchors）。每项填 asset（资产 ID）或 builtin（自带建筑 ID），以及岛内局部坐标 x、z、弧度 yaw、正数 scale，可选高度 y 和出现等级 minLevel（1 到 6 的整数）。坐标用星球单位，0.001 等于 1 模型毫米。离岛心的水平距离上限为岛名义半径的 1.5 倍，scale 限制在 0.1 到 10。",
  "replace.houses": "v2 使用自制资产替换岛上风格自带的房屋：可填单个资产 ID 字符串、1–8 个资产 ID 数组池（多栋住宅自动轮换），或按层数映射的对象（键支持 \"1\"–\"9\"、\"1+\"–\"9+\"、\"default\"，每项值可为单个 ID 或 1–8 个 ID 数组；省略 \"1\" 和 \"default\" 时 1 级营地保留自带帐篷）。",
  "replace.fillers": "v2 自带建筑 ID 到自定义资产 ID 的替换表。",
  "replace.infra": "v2 升级设施种类（windmill/clockTower/tallTower/lighthouse/crane/fountain/well/garden/lamp/pen/campfire/stall）到模型或资产 ID 的替换表。",
  "replace.works": "v2 专长建筑种类（yard/engine/library/observatory/radioHut/guild）到模型或资产 ID 的替换表。",
  template: "v2 数据驱动自定义街区模板：{ ground?, skeleton: { plaza?, roads?(<=24), canal?, surfaces?(<=32 分层地面补丁), slots(1..64) }, blocks(1..32, 每块<=32 items) }，详见 planet_guide({ topic: \"expert\" })。",
  lots: "v2 按稳定地块键精确控制（最多 64 项）：{ [lotKey]: { model?, mergeWith?(<=4), setback?(0..40mm), gap?(0..30mm), scale?(0.3..2.0), yaw?, minLevel?(1..6) } }。",
  terrain: "v2 岛内自定义路网与水系：{ roads?(<=16 折线), water?(<=8 折线含 bridges), plaza?: { x, z, r? }, zoneGround?: { [zone]: ground } }。",
  qualityProfile: "v2 质检档位：default（默认）或 denseCity（高密度都市，放宽天际线比与高楼间距提醒阈值）。",
  remove: "v2 隐藏的自动生成地块稳定键列表（最多 200 项），规划器会跳过这些地块。",
};

const BLUEPRINT_TOOL_KEY = { type: "string", description: "岛屿 key，用 planet_islands 查询。" };
const BLUEPRINT_APPLY_WINDOW_MS = 60_000;
const BLUEPRINT_MAX_APPLIES = 30;

function blueprintToolSessionId(exec) {
  const id = exec?.agent?.session?.id;
  return isValidSessionId(id) ? id : undefined;
}

const blueprintToolAuthor = (id) => `agent:${id ?? "unknown"}`;
const blueprintToolError = (message) => ({ ok: false, errors: [message], warnings: [] });

const ASSET_VIEW_HINT = "建议立刻用 planet_asset_view({ id }) 查看带 36mm 小人参照的四视图确认造型和比例。";

function formatFinalMm(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)) {
    return `${value.map(n => Math.round(n)).join("×")}mm`;
  }
  if (value && typeof value === "object" && Number.isFinite(value.w) && Number.isFinite(value.d) && Number.isFinite(value.h)) {
    return `${Math.round(value.w)}×${Math.round(value.d)}×${Math.round(value.h)}mm`;
  }
  return "";
}

function formatModelSummaryNote(modelSummary) {
  const list = Array.isArray(modelSummary) ? modelSummary : (Array.isArray(modelSummary?.models) ? modelSummary.models : []);
  if (!list.length) return "";
  const minK = (m) => Number.isFinite(m?.minScale) ? m.minScale : (Number.isFinite(m?.scaleMin) ? m.scaleMin : undefined);
  const maxK = (m) => Number.isFinite(m?.maxScale) ? m.maxScale : (Number.isFinite(m?.scaleMax) ? m.scaleMax : undefined);
  const sizeOf = (m) => formatFinalMm(m?.finalMm ?? (Number.isFinite(m?.finalW) && Number.isFinite(m?.finalD) && Number.isFinite(m?.finalH) ? [m.finalW, m.finalD, m.finalH] : undefined));
  const severe = list.filter((m) => {
    const k = minK(m);
    return Number.isFinite(k) && k < 0.55;
  });
  if (severe.length) {
    const items = severe.slice(0, 4).map((m) => {
      const sizeText = sizeOf(m);
      return `${m.id}（${m.role ?? m.name ?? "模型"}×${m.count ?? 1}，最小缩放 ×${Number(minK(m)).toFixed(2)}${sizeText ? `，最终约 ${sizeText}` : ""}）`;
    }).join("、");
    return ` ⚠ 模型缩放提醒：以下模型被明显缩小（<0.55），门洞可能矮于 36mm 小人：${items}。`;
  }
  const items = list.slice(0, 6).map((m) => {
    const lo = minK(m), hi = maxK(m);
    const scaleText = Number.isFinite(lo)
      ? (Number.isFinite(hi) && Math.abs(hi - lo) > 0.01
        ? `×${Number(lo).toFixed(2)}–${Number(hi).toFixed(2)}`
        : `×${Number(lo).toFixed(2)}`)
      : "";
    const sizeText = sizeOf(m);
    return `${m.id}(${m.role ?? m.name ?? "模型"}×${m.count ?? 1}${scaleText ? ` ${scaleText}` : ""}${sizeText ? ` ${sizeText}` : ""})`;
  }).join("、");
  return ` 自制模型摆放：${items}。`;
}

export function registerBlueprintTools(ctx, host, { now = Date.now, assets, presets, drafts, bundles, registerViewTools } = {}) {
  const applyCalls = new Map();
  const unknownSession = Symbol("unknown planet tool session");
  let lastSweep;
  const limitError = () => blueprintToolError(`此会话的草稿写入和预设变更合计每分钟最多 ${BLUEPRINT_MAX_APPLIES} 次，请稍后再继续。`);
  const keyError = () => blueprintToolError("请填写 planet_islands 列出的岛屿 key。");

  function takeWriteSlot(exec) {
    const sessionId = blueprintToolSessionId(exec);
    const bucket = sessionId ?? unknownSession;
    const time = now();
    if (lastSweep === undefined || time - lastSweep >= BLUEPRINT_APPLY_WINDOW_MS) {
      for (const [id, times] of applyCalls) {
        if (time - times.at(-1) >= BLUEPRINT_APPLY_WINDOW_MS) applyCalls.delete(id);
      }
      lastSweep = time;
    }
    const recent = (applyCalls.get(bucket) ?? []).filter((at) => time - at < BLUEPRINT_APPLY_WINDOW_MS);
    if (recent.length >= BLUEPRINT_MAX_APPLIES) return undefined;
    recent.push(time);
    applyCalls.set(bucket, recent);
    return blueprintToolAuthor(sessionId);
  }

  // Use raw ToolDefinition objects accepted by the registry. The store validates
  // the payload against the same rules as HTTP before any mutation.
  ctx.inject(["tools"], (toolCtx) => {
    registerViewTools?.(toolCtx);
    function register(name, description, properties, required, execute) {
      toolCtx.tools.register({
        name,
        description,
        parameters: { type: "object", properties, required, additionalProperties: false },
        output: {
          schema: { type: "object" },
          render: (_args, value) => [{ type: "text", text: JSON.stringify(value) }],
        },
        execute,
      });
    }

    function registerChecked(name, description, properties, required, execute, { writes = true, skipRateLimit } = {}) {
      const limitHelp = `草稿写入与预设变更共用每会话每分钟 ${BLUEPRINT_MAX_APPLIES} 次额度。`;
      register(name, description + (writes ? limitHelp : ""), properties, required, (args, exec) => {
        const errors = [];
        const params = bpRecord(args, "参数", errors);
        const bypassLimit = typeof skipRateLimit === "function" && params && skipRateLimit(params);
        const by = writes && !bypassLimit ? takeWriteSlot(exec) : undefined;
        if (writes && !bypassLimit && by === undefined) return limitError();
        if (!params || errors.length) return blueprintToolError("参数必须是普通 JSON 对象。");
        for (const key of required) {
          if (!Object.hasOwn(params, key)) return blueprintToolError(`缺少参数 ${key}。`);
        }
        for (const [key, value] of Object.entries(params)) {
          if (!Object.hasOwn(properties, key)) return blueprintToolError(`不支持参数 ${key}。`);
          const type = properties[key].type;
          const blankAllowed = key === "icon" || key === "note" && !required.includes("note");
          if (type === "string" && (typeof value !== "string" || !blankAllowed && !value.trim())) {
            return blueprintToolError(`参数 ${key} 必须是${blankAllowed ? "" : "非空"}字符串。`);
          }
          if (type === "boolean" && typeof value !== "boolean") {
            return blueprintToolError(`参数 ${key} 必须是布尔值。`);
          }
          if (type === "object" && (!bpRecord(value, key, errors) || errors.length)) {
            return blueprintToolError(`参数 ${key} 必须是普通 JSON 对象。`);
          }
          if (type === "integer" && !Number.isSafeInteger(value)) {
            return blueprintToolError(`参数 ${key} 必须是整数。`);
          }
          if (type === "array") {
            const expected = key === "tags" ? "字符串数组" : "由非空 ID 字符串组成的数组";
            if (!Array.isArray(value)) return blueprintToolError(`参数 ${key} 必须是${expected}。`);
            for (const item of value) {
              if (typeof item !== "string" || key !== "tags" && !item.trim()) {
                return blueprintToolError(`参数 ${key} 必须是${expected}。`);
              }
            }
          }
        }
        return execute(params, { by: by ?? blueprintToolAuthor(blueprintToolSessionId(exec)) });
      });
    }

    function formatQualityFeedback(q) {
      if (!q) return "";
      const hardErrors = Array.isArray(q.errors) ? q.errors : (q.pass ? [] : (q.problems ?? []));
      const baseWarnings = Array.isArray(q.warnings) ? q.warnings : [];
      const droppedList = Array.isArray(q.droppedItems) ? q.droppedItems : [];
      const extraDropped = droppedList
        .map((d) => typeof d === "string"
          ? d
          : `槽位 ${d?.slotId ?? "?"} 的 ${d?.label || d?.modelId || "物件"} 未能放下（${d?.reason ?? "局部空间不足"}，已原地跳过）`)
        .filter((msg) => msg && !baseWarnings.some((w) => w.includes(msg)));
      const softWarnings = [...baseWarnings, ...extraDropped];
      if (q.pass) {
        if (softWarnings.length) {
          return ` 质量检查（1/3/6 级，和内置预设同一套）：通过；软性提醒（warnings，不阻塞通过）：${softWarnings.join("；")}。`;
        }
        return " 质量检查（1/3/6 级，和内置预设同一套）：通过。";
      }
      const errList = hardErrors.length ? hardErrors : (q.problems ?? []);
      const warnSuffix = softWarnings.length ? ` 另附软性提醒（warnings）：${softWarnings.join("；")}。` : "";
      return ` 质量检查（1/3/6 级，和内置预设同一套）发现问题，玩家会在预览卡上看到，请先修好硬性错误（errors）：${errList.join("；")}。${warnSuffix}`;
    }

    function registerDraft(name, description, properties, required, execute, { writes = true, skipRateLimit } = {}) {
      registerChecked(name, description, properties, required, async (params, author) => {
        if (!drafts) return blueprintToolError("岛屿草稿服务不可用，请重启启用岛屿草稿的宿主。");
        if (!isBlueprintKey(params.key)) return keyError();
        const result = await execute(params, author);
        if (!writes || !result.ok) return result;
        const q = result.quality;
        const modelSummary = Array.isArray(result.modelSummary) && result.modelSummary.length
          ? result.modelSummary
          : (Array.isArray(q?.modelSummary) && q.modelSummary.length ? q.modelSummary : undefined);
        const check = formatQualityFeedback(q);
        const modelNote = formatModelSummaryNote(modelSummary);
        const diffNote = result.mapDiff?.summary ? ` 布局变更（mapDiff）：${result.mapDiff.summary}。` : "";
        const prefix = result.dryRun
          ? "试跑预览（dryRun，未保存草稿，不消耗写入额度）。"
          : `草稿第 ${result.step} 步已保存，玩家可在星球上看到预览。只有玩家确认后才会应用到正式岛屿。`;
        return {
          ...result,
          ...(modelSummary ? { modelSummary } : {}),
          message: `${prefix}${check}${diffNote}${modelNote}`,
        };
      }, { writes, skipRateLimit });
    }

    async function stageHistory(key, rev, author) {
      const target = await host.historyTarget(key, rev);
      return target.ok ? drafts.historical(key, target, author) : target;
    }

    const draftNote = { type: "string", description: "说明这一小步改了什么，最多 200 个字符，玩家会在草稿步骤中看到。" };

    // the guide for AIs who build islands (lib/guide/*.md, decision 154): planet_guide() lists the topics
    register("planet_guide",
      "读星球造岛教程（给 AI 的）：成长算法、内置预设怎么设计、地面层级、质量检查、造模型和复用、岛的形状、蓝图字段，以及进阶指南（expert：手写街区模板、挖河架桥、单地块控位、多边形 extrude）。不带参数列出主题；带 topic 读一篇。改岛前请先读 index、growth、presets 和 quality。",
      { topic: { type: "string", description: "主题名，例如 index、growth、blueprint、presets、ground、quality、models、shape、expert。" } }, [],
      ({ topic } = {}) => guideTopic(topic));

    register("planet_islands",
      "列出星球上的岛屿（key、名称、等级、大小、当前风格），以及可用的蓝图旋钮、风格、建筑和设施 ID。",
      {}, [], () => ({ ...host.islands(), knobs: BLUEPRINT_TOOL_KNOBS }));

    register("planet_island_get",
      "查询正式岛屿的当前蓝图、最近 5 条历史以及每个蓝图旋钮的中文说明。用 planet_draft_status 查看待确认的草稿。",
      { key: BLUEPRINT_TOOL_KEY }, ["key"], ({ key }) => {
        if (!isBlueprintKey(key)) return blueprintToolError("请填写 planet_islands 列出的岛屿 key。");
        const island = host.get(key);
        return { ...island, history: island.history.slice(0, 5), knobs: BLUEPRINT_TOOL_KNOBS };
      });

    registerDraft("planet_island_apply",
      "你是总规划师：校验并保存一步岛屿生成配方草稿（传 dryRun: true 可零额度试跑校验、质量检查与 mapDiff 变更摘要而不写入草稿）。推荐工作流：先用 planet_islands 查岛与可用模型，用 planet_island_map 查看分区、稳定地块键与语义锚点位置；支持 style（含解耦 ground/roadMarkings/lampStyle/leisureStyle）、plan（含 kind/ringGrid、zones、skyline、green）、template（自定义骨架+街区模板）、lots（按地块键指定模型/mergeWith/setback/gap）、terrain（自定义路网/水系桥梁/分区地面）、anchors、vignettes、stages、replace 与 qualityProfile（default / denseCity）；最后用 planet_island_view 检查 1/3/6 级与多角度/自由机位效果。提交完整蓝图时请保留想继续使用的已有字段。玩家确认后，草稿才会应用到正式岛屿。",
      {
        key: BLUEPRINT_TOOL_KEY,
        blueprint: { type: "object", description: "完整蓝图，包含 v: 1 或 v: 2。可选字段 style（含 ground/roadMarkings/lampStyle/leisureStyle）、plan（含 kind/ringGrid、zones、skyline、green）、template、lots、terrain、qualityProfile、anchors、stages、vignettes、fillers、leisure、coast、landmark、growth（style / preset / homes）、replace（houses / fillers / infra / works）、note；旧版兼容 placements（每项可选 minLevel: 1–6，建议改用 anchors）和 remove。" },
        note: draftNote,
        dryRun: { type: "boolean", description: "true 只试跑校验、两级质检（errors/warnings）和 mapDiff 变更摘要，不保存草稿且不消耗每分钟写入额度。" },
      }, ["key", "blueprint"], ({ key, blueprint, note, dryRun }, { by }) => {
        if (dryRun) {
          return typeof drafts.dryRun === "function"
            ? drafts.dryRun(key, blueprint, { by })
            : host.validateDraft(key, blueprint, by).then((r) => r.ok ? { ok: true, dryRun: true, warnings: r.warnings ?? [], changed: [] } : r);
        }
        return drafts.put(key, blueprint, { by, note });
      }, { skipRateLimit: (params) => params.dryRun === true });

    registerDraft("planet_island_undo",
      "把正式岛屿的上一版蓝图放入草稿预览。如果上一版为空，预览默认岛屿。玩家确认后才会恢复正式岛屿。",
      { key: BLUEPRINT_TOOL_KEY }, ["key"], ({ key }, author) => stageHistory(key, undefined, author));

    registerDraft("planet_island_restore",
      "把正式岛屿的指定历史蓝图放入草稿预览。最多保留 50 个历史版本。玩家确认后才会恢复正式岛屿。",
      { key: BLUEPRINT_TOOL_KEY, rev: { type: "integer", description: "历史蓝图的正整数版本号。" } },
      ["key", "rev"], ({ key, rev }, author) => rev > 0
        ? stageHistory(key, rev, author)
        : blueprintToolError("历史版本号必须是正整数。"));

    if (drafts) {
      registerDraft("planet_draft_place",
        "（旧版兼容）给岛屿草稿添加一个绝对坐标摆放项。新方案更推荐你是总规划师的配方工作流：通过 planet_island_apply 写 anchors / plan.zones / vignettes，让规划器自动找位与随等级成长，而无需手算坐标。若仍需摆放，选 planet_assets 中 ai 为 true 的资产或自带建筑，可传 minLevel（1–6）。玩家确认后，草稿才会应用到正式岛屿。",
        {
          key: BLUEPRINT_TOOL_KEY,
          placement: { type: "object", description: "一个旧版绝对坐标摆放项（推荐改用 anchors）。只填 asset 或 builtin，另填 x、z、yaw（弧度）、scale（0.1 到 10），可选 y 和 minLevel（1 到 6 的整数，岛屿等级达到后才出现，未到等级不占空位）。坐标用星球单位，0.001 等于 1 模型毫米。" },
          note: draftNote,
        }, ["key", "placement", "note"], ({ key, placement, note }, { by }) => drafts.place(key, placement, { by, note }));

      registerDraft("planet_draft_remove",
        "（旧版兼容）从岛屿草稿删去一个 placements 摆放项，按 planet_draft_status 中当前 placements 列表的索引选择。玩家确认后，草稿才会应用到正式岛屿。",
        {
          key: BLUEPRINT_TOOL_KEY,
          index: { type: "integer", description: "当前 placements 中的索引，从 0 开始。" },
          note: draftNote,
        }, ["key", "index", "note"], ({ key, index, note }, { by }) => index >= 0
          ? drafts.remove(key, index, { by, note })
          : blueprintToolError("摆放项索引从 0 开始。"));

      registerDraft("planet_draft_status",
        "查询岛屿的待确认草稿、累计步骤、当前配方与摆放列表及最近的确认或丢弃结果。",
        { key: BLUEPRINT_TOOL_KEY }, ["key"], async ({ key }) => {
          const result = await drafts.status(key);
          if (result.ok === false) return result;
          const message = result.draft
            ? `草稿已保存 ${result.draft.stepCount} 步，玩家可在星球上看到预览。只有玩家确认后才会应用到正式岛屿。`
            : "这座岛当前没有待确认的草稿。";
          return { ...result, message };
        }, { writes: false });
    }

    register("planet_asset_import",
      "把本地模型导入星球资产库，导入后各岛都能复用。按小人的比例做，不要按真实尺寸：小人约 36 模型毫米高，门至少 26×48，一层楼约 58（详见 planet_guide 的 models）。GLB 的 1 米换算为 5 模型毫米，所以小人相当于 7.2 米、一层楼约 11.5 米。积木 JSON 示例为 {\"parts\":[{\"shape\":\"box\",\"size\":[10,20,10],\"color\":\"#ffcc66\",\"mat\":\"toon\"}]}，尺寸和 pos 用模型毫米，rot 用弧度。shape 可选 box、cyl、cone、sphere、wedge（坡面）、gable（双坡顶）、arch（拱门/券廊）、extrude（多边形拉伸，见 expert）；可选 lines: true 描边与 door: { pos, w, h, color?, arch? } 可开合门；mat 可选 toon、glass、window（白天玻璃、夜晚暖光）、glow。GLB 最多 20 MiB，积木最多 2000 块，每个模型最多 20 万个三角形（单岛 AI 模型加权上限 12 万三角形、同款复用半价、原始上限 18 万），最多保留 24 组独立颜色。导入后建议立刻用 planet_asset_view 检查四视图，需要修改时用 planet_asset_update 原地更新。",
      {
        path: { type: "string", description: "本地 .glb 或 .json 模型文件的绝对路径，支持空格，不含 .. 路径段。" },
        name: { type: "string", description: "资产的显示名称。" },
      }, ["path", "name"], async ({ path, name }, exec) => {
        if (!assets) return blueprintToolError("星球资产库不可用。");
        const result = await assets.import(path, name, blueprintToolAuthor(blueprintToolSessionId(exec)));
        if (result?.ok && (registerViewTools || typeof assets.update === "function")) {
          return { ...result, hint: ASSET_VIEW_HINT };
        }
        return result;
      });

    register("planet_assets",
      "列出已导入的模型资产，查看资产 ID、名称、标签、格式、大小（模型毫米）和 ai 标记。用资产 ID 重命名、更新标签、原地更新几何或删除本会话未使用的模型。选择 ai 为 true 的资产写入岛屿草稿，ai 为 false 的资产由玩家使用。",
      {}, [], () => assets ? { assets: assets.list() } : blueprintToolError("星球资产库不可用。"));

    if (assets) {
      const assetId = { type: "string", description: "用 planet_assets 查到的资产 ID。" };
      registerChecked("planet_asset_rename",
        "修改星球资产库中一个模型的显示名称。",
        { id: assetId, name: { type: "string", description: "新的资产名称。" } },
        ["id", "name"], ({ id, name }) => assets.rename(id, name), { writes: false });

      registerChecked("planet_asset_tag",
        "替换星球资产库中一个模型的标签列表。传入空数组可清空标签。",
        { id: assetId, tags: { type: "array", items: { type: "string" }, description: "新的标签列表。" } },
        ["id", "tags"], ({ id, tags }) => assets.tag(id, tags), { writes: false });

      if (typeof assets.update === "function") {
        registerChecked("planet_asset_update",
          "原地更新星球资产库中已有模型的几何文件，保持原资产 ID 不变（已引用该 ID 的岛屿和草稿会自动刷新）。不能修改玩家禁用 AI（ai: false）的模型。",
          {
            id: assetId,
            path: { type: "string", description: "新的本地 .glb 或 .json 模型文件的绝对路径，支持空格，不含 .. 路径段。" },
            name: { type: "string", description: "可选的新资产显示名称。" },
          },
          ["id", "path"],
          async ({ id, path, name }, { by }) => {
            const result = await assets.update(id, path, { name, by });
            return result?.ok ? { ...result, hint: ASSET_VIEW_HINT } : result;
          },
          { writes: false });
      }

      if (typeof assets.remove === "function") {
        registerChecked("planet_asset_delete",
          "安全删除本会话导入且未被任何岛屿、草稿或预设引用的模型资产。只能删除当前会话自己导入且 ai 不为 false 的模型。",
          { id: assetId },
          ["id"],
          async ({ id }, { by }) => {
            const current = assets.list().find((item) => item.id === id);
            if (!current) return blueprintFailure("找不到资产", "not_found");
            if (current.ai === false) return blueprintFailure("玩家已禁止 AI 操作这个模型（ai: false），不能删除。", "forbidden");
            if (current.by !== by) return blueprintFailure("只能删除当前会话自己导入的模型，不能删除玩家或其他会话导入的模型。", "forbidden");
            const removed = await assets.remove(id, { force: false });
            if (!removed.ok) {
              if (removed.code === "in_use") {
                const owners = (removed.usedBy ?? []).map((u) => `${u.kind}:${u.name || u.key || u.id}`).join("、");
                return { ...removed, errors: [`模型仍被岛屿、草稿或预设引用，不能删除${owners ? `（引用方：${owners}）` : ""}。`] };
              }
              return removed;
            }
            return { ok: true, id, message: `已删除资产 ${id}。` };
          },
          { writes: false });
      }
    }

    if (bundles) {
      const path = { type: "string", description: "宿主可以访问的本地 .json 文件绝对路径，支持空格。" };
      const ids = (description) => ({ type: "array", items: { type: "string" }, description });
      const summary = ({ id, name }) => ({ id, name });
      const failure = ({ errors, warnings, code }) => ({
        ok: false, errors, ...(warnings !== undefined && { warnings }), ...(code !== undefined && { code }),
      });

      registerChecked("planet_bundle_export",
        "将指定预设和资产导出为本地 JSON 分享包。可用 planet_presets 和 planet_assets 查询 ID。省略的列表按空列表处理，目标文件须是新文件。返回分享包路径。",
        { path, presets: ids("要导出的预设 ID 列表。"), assets: ids("要导出的资产 ID 列表。") },
        ["path"], async ({ path, presets = [], assets = [] }) => {
          const result = await bundles.exportFile(presets, assets, path);
          return result.ok ? { ok: true, path: result.path } : failure(result);
        }, { writes: false });

      registerChecked("planet_bundle_import",
        "将本地 JSON 分享包里的预设和资产导入星球库。返回导入后的本地 ID、名称和数量。",
        { path }, ["path"], async ({ path }, author) => {
          const result = await bundles.importFile(path, author);
          if (!result.ok) return failure(result);
          const presets = result.presets.map(summary), assets = result.assets.map(summary);
          return {
            ok: true, presets, assets, presetCount: presets.length, assetCount: assets.length, warnings: result.warnings ?? [],
          };
        }, { writes: false });
    }

    if (!presets) return;
    const presetRef = { type: "string", description: "用 planet_presets 查到的预设名称或 ID。" };

    registerChecked("planet_presets",
      "列出已保存的岛屿预设。可以用名称或 ID 套用和删除。",
      {}, [], () => presets.list(), { writes: false });

    registerChecked("planet_preset_save",
      "将岛屿当前蓝图或直接提供的蓝图保存为可复用的预设（包含风格、规划、自由摆放 placements、remove 和 replace）。key 和 blueprint 只填其中一个。",
      {
        name: { type: "string", description: "预设名称，清理首尾空白后为 1 到 40 个字符。" },
        key: { ...BLUEPRINT_TOOL_KEY, description: "已有蓝图的岛屿 key。与 blueprint 二选一。" },
        blueprint: { type: "object", description: "要保存的完整蓝图。与 key 二选一。" },
        icon: { type: "string", description: "可选内置预设 ID，例如 sakura-town。缺省或未识别时记录为 null。" },
      }, ["name"], (params, author) => {
        const fromIsland = Object.hasOwn(params, "key");
        if (fromIsland === Object.hasOwn(params, "blueprint")) {
          return blueprintToolError("key 和 blueprint 只填其中一个。");
        }
        if (fromIsland && !isBlueprintKey(params.key)) return keyError();
        const blueprint = fromIsland ? host.get(params.key)?.current : params.blueprint;
        if (!blueprint) return blueprintToolError("这座岛当前没有可保存的蓝图。");
        let madeFor;
        if (fromIsland) {
          const r = islandNominalRadius(host.islands?.()?.islands?.find((entry) => entry.key === params.key));
          madeFor = { key: params.key, ...(r !== null ? { r } : {}) };
        }
        const options = {
          ...author,
          ...(Object.hasOwn(params, "icon") ? { icon: params.icon } : {}),
          ...(madeFor ? { madeFor } : {}),
        };
        return presets.save(params.name, blueprint, options);
      });

    registerDraft("planet_preset_apply",
      "按名称或 ID 把预设套用到目标岛屿草稿，整体替换 placements、remove 和 replace（跨岛时按半径缩放摆放并略过越界项，同时丢弃原岛的 remove）。玩家确认后才会应用到正式岛屿，确认后可用 planet_island_undo 拟定恢复草稿。",
      { key: BLUEPRINT_TOOL_KEY, preset: presetRef }, ["key", "preset"], async ({ key, preset }, author) => {
        const found = await presets.get(preset);
        return found.ok ? drafts.applyPreset(key, found.preset, author) : found;
      });

    registerChecked("planet_preset_delete",
      "按名称或 ID 删除已保存的岛屿预设。",
      { preset: presetRef }, ["preset"], ({ preset }) => presets.remove(preset));
  });
}

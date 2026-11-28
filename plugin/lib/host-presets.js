import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { atomicWriteJson } from "./host-summary-store.js";
import { persistBundleImport } from "./host-bundle-transaction.js";
import {
  blueprintFailure, blueprintMutationResponse, blueprintResponse, blueprintRoute,
  isBlueprintAuthor, isBlueprintKey, normalizeMadeFor, validatePresetBlueprint,
} from "./host-blueprints.js";

const PRESETS_PATH = "/api/dsh-planet/presets";
const PRESET_LIMIT = 100;
const PRESET_ROW_FIELDS = new Set(["id", "name", "blueprint", "at", "by", "icon", "madeFor"]);
const PRESET_ICONS = new Set([
  "sakura-town", "aegean-harbor", "nordic-forest", "steam-works", "fairy-garden", "snow-town",
  "jiangnan-water-town", "guofeng-hill-town", "frontier-outpost", "neon-city", "medieval-town", "polar-station",
]);
const presetIcon = (value) => PRESET_ICONS.has(value) ? value : null;
const newestPresetFirst = (left, right) => right.at - left.at;

function presetName(value) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || Array.from(name).length > 40) return null;
  return name.replace(/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim() || null;
}

function storedPresets(file) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(saved?.presets) || saved.presets.length > PRESET_LIMIT || Object.keys(saved).length !== 1) {
    throw new Error("invalid preset store");
  }
  const ids = new Set(), names = new Set(), presets = [];
  for (const row of saved.presets) {
    const name = presetName(row?.name);
    if (typeof row?.id !== "string" || !row.id || row.id !== row.id.trim() || !name || row.name !== row.name.trim()
      || !Number.isFinite(row.at) || !isBlueprintAuthor(row.by) || ids.has(row.id) || names.has(name)
      || !Object.keys(row).every((key) => PRESET_ROW_FIELDS.has(key))) {
      throw new Error("invalid preset metadata");
    }
    if (Object.hasOwn(row, "madeFor")) {
      const mf = normalizeMadeFor(row.madeFor);
      if (!mf.ok || !mf.madeFor || !isDeepStrictEqual(row.madeFor, mf.madeFor)) throw new Error("invalid preset madeFor");
    }
    const validation = validatePresetBlueprint(row.blueprint, null, undefined, { stored: true });
    if (!validation.ok || !isDeepStrictEqual(row.blueprint, validation.normalized)) throw new Error("invalid stored preset blueprint");
    ids.add(row.id);
    names.add(name);
    presets.push({ ...row, name, icon: presetIcon(row.icon) });
  }
  // Stable sorting preserves the saved order for identical timestamps.
  return presets.sort(newestPresetFirst);
}

const presetStorageFailure = (message) => ({ ok: false, errors: [message], code: "storage_error" });

function presetMutationResponse(result) {
  if (result.code === "not_found") return blueprintResponse(result, 404);
  return blueprintMutationResponse(result);
}

export function createPresetHost(storeDir, blueprints, { now = Date.now, warn, applyAgentPreset } = {}) {
  const file = join(storeDir, "presets.json");
  let presets = [], writes = Promise.resolve(), readable = true;
  try {
    presets = storedPresets(file);
  } catch (error) {
    if (error.code !== "ENOENT") {
      readable = false;
      warn?.("[dsh-planet] could not read presets.json; saved presets are protected from overwrite");
    }
  }
  const unreadable = () => presetStorageFailure("could not read the saved presets");

  function serialize(task) {
    if (!readable) return Promise.resolve(unreadable());
    const result = writes.then(task);
    writes = result.catch(() => {});
    return result;
  }

  async function commit(next, result) {
    try {
      await atomicWriteJson(file, { presets: next });
    } catch {
      warn?.("[dsh-planet] could not write presets.json");
      return presetStorageFailure("could not save the preset list");
    }
    presets = next;
    return result;
  }

  function list() {
    return readable ? { presets: structuredClone(presets) } : unreadable();
  }

  async function writePreset(input, target) {
    const { name = target?.name, by = target?.by, icon = target?.icon } = input;
    const normalizedName = presetName(name);
    if (!normalizedName) return blueprintFailure("preset name must contain 1–40 Unicode characters after trimming");
    if (!isBlueprintAuthor(by)) return blueprintFailure("expected by=user or agent:<sessionId>");
    const match = presets.find((preset) => preset.name === normalizedName);
    if (target && match && match !== target) return blueprintFailure("another preset already has that name");
    const existing = target ?? match;
    if (!existing && presets.length >= PRESET_LIMIT) return blueprintFailure("the preset list already contains 100 entries");

    let blueprint = target?.blueprint, warnings = [];
    if (!target || Object.hasOwn(input, "blueprint")) {
      const { ok, normalized, ...result } = await blueprints.validatePreset(input.blueprint);
      if (!ok) return { ok, ...result };
      blueprint = structuredClone(normalized);
      warnings = result.warnings;
    }
    let madeFor = target?.madeFor;
    if (Object.hasOwn(input, "madeFor")) {
      const mf = normalizeMadeFor(input.madeFor, blueprints.islands?.());
      if (!mf.ok) return { ok: false, errors: mf.errors, warnings: [] };
      madeFor = mf.madeFor;
    }
    const preset = {
      id: existing?.id ?? randomUUID(), name: normalizedName, blueprint, icon: presetIcon(icon),
      ...(madeFor ? { madeFor } : {}), at: now(), by,
    };
    const next = [preset, ...presets.filter((entry) => entry !== existing)].sort(newestPresetFirst);
    return commit(next, { ok: true, preset: structuredClone(preset), warnings });
  }

  function save(name, blueprint, { by = "user", icon, madeFor } = {}) {
    return serialize(() => writePreset({ name, blueprint, by, icon, ...(madeFor !== undefined ? { madeFor } : {}) }));
  }

  // Asset imports hold the asset writer queue before entering this one. Validate the complete
  // preset batch (including freshly allocated asset IDs) before the first live file is moved.
  async function importBundleRows(rows, plan, { by = "user" } = {}) {
    const failed = () => presetStorageFailure("could not install the share bundle");
    if (!rows.length) {
      try { await persistBundleImport(storeDir, plan.fresh, null, warn); }
      catch { return failed(); }
      return { ok: true, presets: [], warnings: [] };
    }
    return serialize(async () => {
      if (!isBlueprintAuthor(by)) return blueprintFailure("invalid preset author");
      if (rows.length + presets.length > PRESET_LIMIT) return blueprintFailure("导入后将超过 100 个玩家预设");
      const known = new Set(presets.map(p => p.name)), added = [], warnings = [];
      const newIds = new Set(plan.fresh.map(row => row.asset.id));
      const at = now();
      for (const row of rows) {
        const base = presetName(row?.name);
        if (!base) return blueprintFailure("预设名称需为 1–40 个字符");
        let name = base;
        for (let i = 2; known.has(name); i++) {
          const suffix = ` (${i})`;
          name = Array.from(base).slice(0, 40 - suffix.length).join("").trimEnd() + suffix;
        }
        const checked = await blueprints.validatePreset(row.blueprint, newIds);
        if (!checked.ok) return checked;
        let madeFor;
        if (Object.hasOwn(row, "madeFor") && row.madeFor !== undefined && row.madeFor !== null) {
          const mf = normalizeMadeFor(row.madeFor);
          if (!mf.ok) return { ok: false, errors: mf.errors, warnings: [] };
          madeFor = mf.madeFor;
        }
        if (name !== base) warnings.push(`预设“${base}”已另存为“${name}”`);
        warnings.push(...checked.warnings);
        known.add(name);
        added.push({ id: randomUUID(), name, icon: presetIcon(row.icon), blueprint: checked.normalized, ...(madeFor ? { madeFor } : {}), at, by });
      }
      const next = [...added, ...presets].sort(newestPresetFirst);
      try { await persistBundleImport(storeDir, plan.fresh, next, warn); }
      catch { return failed(); }
      presets = next;
      return { ok: true, presets: structuredClone(added), warnings };
    });
  }

  function withPreset(ref, byId, task) {
    return serialize(() => {
      const value = typeof ref === "string" ? ref.trim() : "";
      if (!value) return blueprintFailure(byId ? "expected a preset id" : "expected a preset id or name");
      const id = byId ? ref : value;
      const name = byId ? null : presetName(value);
      const preset = presets.find((entry) => entry.id === id)
        ?? (name ? presets.find((entry) => entry.name === name) : undefined);
      if (!preset) return blueprintFailure("preset not found", "not_found");
      return task(preset);
    });
  }

  function update(id, input) {
    return withPreset(id, true, (preset) => {
      if (!["name", "icon", "blueprint", "by", "madeFor"].some((field) => Object.hasOwn(input, field))) {
        return { ok: true, preset: structuredClone(preset), warnings: [] };
      }
      return writePreset(input, preset);
    });
  }

  function remove(ref, { byId = false } = {}) {
    return withPreset(ref, byId, (preset) => commit(presets.filter((entry) => entry !== preset), { ok: true }));
  }

  function apply(key, ref, { by = "user", byId = false } = {}) {
    if (!readable) return Promise.resolve(unreadable());
    if (!isBlueprintKey(key)) return Promise.resolve(blueprintFailure("invalid island key"));
    if (!isBlueprintAuthor(by)) return Promise.resolve(blueprintFailure("expected by=user or agent:<sessionId>"));
    const applyTo = by !== "user" && applyAgentPreset ? applyAgentPreset : blueprints.applyPreset;
    return withPreset(ref, byId, preset => applyTo(key, structuredClone(preset), { by }));
  }

  const routes = [
    blueprintRoute(PRESETS_PATH, {
      GET() {
        const result = list();
        return blueprintResponse(result, result.ok === false ? 500 : 200);
      },
      async PUT(input) {
        const { id, name, blueprint, by, icon, madeFor } = input;
        const result = Object.hasOwn(input, "id")
          ? await update(id, input)
          : await save(name, blueprint, { by, icon, ...(Object.hasOwn(input, "madeFor") ? { madeFor } : {}) });
        return presetMutationResponse(result);
      },
    }),
    blueprintRoute(`${PRESETS_PATH}/delete`, {
      async POST({ id }) { return presetMutationResponse(await remove(id, { byId: true })); },
    }),
    blueprintRoute(`${PRESETS_PATH}/apply`, {
      async POST({ id, key, by }) { return presetMutationResponse(await apply(key, id, { by, byId: true })); },
    }),
  ];
  return { routes, list, save, remove, apply, importBundleRows, withReferenceLock: serialize,
    get: ref => withPreset(ref, false, preset => ({ ok: true, preset: structuredClone(preset) })),
  };
}

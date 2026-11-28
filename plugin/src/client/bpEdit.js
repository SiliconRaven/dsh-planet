// The player's side of island customization (docs/blueprint-api.md): edits to an island's blueprint
// (shown on the planet at once, saved to the host a moment later as a new version), the presets
// (the built-in ones: a style with the default plan; the player's own: style + plan, named, with an
// icon), the AI's drafts (采用 / 丢弃; a build that is taken is kept as a preset too), the model
// library (which models the AI may use, sharing) and the prompt that hands an island to the AI.
import { PRESETS, PRESET_BY_ID } from "../shared/styles.js";
import { hostHas } from "../shared/hostFeatures.js";
import { hasRecipeFields } from "../shared/recipe.js";

const BASE = "/api/dsh-planet";
const SAVE_MS = 600;
/** The blueprint's planning fields (what 「规划恢复默认」 takes away). */
export const PLAN_FIELDS = ["plan", "fillers", "leisure", "coast", "landmark", "growth", "anchors", "stages", "vignettes"];
/** What a preset keeps of an island's blueprint: style, plan, recipe rules, placements, removed plots and replacements. */
export const PRESET_FIELDS = ["style", ...PLAN_FIELDS, "placements", "remove", "replace"];
/** Effective growth mode of a blueprint ("style" when omitted). */
export const growthOf = (bp) => (bp?.growth === "preset" || bp?.growth === "homes" ? bp.growth : "style");
const STYLE_FIELDS = ["houseStyle", "biome", "terrain", "palette", "extras"];

const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const msg = (err) => { try { return String(err?.message ?? err).slice(0, 160); } catch { return "出错了"; } };

function errText(data, status) {
  const e = data?.errors?.[0] ?? data?.error ?? data?.message;
  if (e) return String(e).slice(0, 160);
  if (status === 404) return "宿主还不支持这个：等插件更新后重启一次 DSH";
  if (status === 413) return "太大了，宿主不收";
  return `宿主没接受（HTTP ${status}）`;
}

/** One call to the host's /api/dsh-planet routes; throws with a sentence a player can read. */
export async function hostCall(path, body, { method = "POST", fetchImpl } = {}) {
  const f = fetchImpl ?? ((...a) => globalThis.fetch(...a));
  const init = { method, credentials: "same-origin" };
  if (body !== undefined) { init.headers = { "content-type": "application/json" }; init.body = JSON.stringify(body); }
  let res;
  try { res = await f(BASE + path, init); } catch (err) { throw new Error(`连不上宿主：${msg(err)}`); }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || data?.ok === false) {
    // (the status and the host's answer go along: a 409 from /assets/delete says who uses the model)
    const err = new Error(errText(data, res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data ?? {};
}

/** Drop what says nothing ("follow the style" is an absent field): empty objects, empty lists, undefined. */
export function tidyBlueprint(bp) {
  const walk = (v) => {
    if (Array.isArray(v)) return v.length ? v : undefined;
    if (!isRecord(v)) return v === undefined || v === null ? undefined : v;
    const out = {};
    for (const [k, x] of Object.entries(v)) { const y = walk(x); if (y !== undefined) out[k] = y; }
    return Object.keys(out).length ? out : undefined;
  };
  const out = walk(clone(bp ?? {})) ?? {};
  const needsV2 = Array.isArray(out.placements) || Array.isArray(out.remove) || isRecord(out.replace) || hasRecipeFields(out);
  return { ...out, v: needsV2 ? 2 : (out.v === 1 ? 1 : 2) };
}

/** A blueprint that changes nothing (only its version number). */
export const emptyBlueprint = (bp) => !bp || Object.keys(bp).every((k) => k === "v" || k === "note");

// ---------------------------------------------------------------- the island's blueprint

/** The island's blueprint as the player sees it now: their unsaved edit over the host's. */
export function islandBp(rt, id) {
  return rt.bpLocal?.[id]?.current ?? rt.blueprints?.blueprints?.[id]?.current ?? null;
}

/** The sync state with the player's unsaved edits over it (what the world is drawn from). */
export function withLocalEdits(state, local) {
  if (!state || !local || !Object.keys(local).length) return state;
  const map = { ...(state.blueprints ?? {}) };
  for (const [id, e] of Object.entries(local)) map[id] = { ...(map[id] ?? { rev: 0, at: e.at, by: "user" }), current: e.current, at: e.at, by: "user" };
  return { ...state, blueprints: map };
}

/** The host's answer came in: an edit the host now has (its rev or later) is no longer the player's own. */
export function pruneLocalEdits(local, state) {
  if (!local) return local;
  let out = local;
  for (const [id, e] of Object.entries(local)) {
    if (e.savedRev == null) continue;
    const rev = state?.blueprints?.[id]?.rev ?? 0;
    if (rev >= e.savedRev) { if (out === local) out = { ...local }; delete out[id]; }
  }
  return out;
}

function setLocal(rt, id, entry) {
  const next = { ...(rt.bpLocal ?? {}) };
  if (entry) next[id] = entry; else delete next[id];
  rt.bpLocal = next;
}
function setStatus(rt, id, st) {
  rt.bpEditStatus = { ...(rt.bpEditStatus ?? {}), [id]: { ...st, at: Date.now() } };
}

/**
 * Change an island's blueprint: mutate(copy of the current one) → the new one (or change the copy in
 * place). Shown at once; saved SAVE_MS after the last change as one new version (by the player).
 */
export function editBlueprint(rt, id, mutate, note, { immediate = false } = {}) {
  const base = clone(islandBp(rt, id) ?? { v: 2 });
  const next = tidyBlueprint(mutate(base) ?? base);
  setLocal(rt, id, { current: next, savedRev: null, at: Date.now(), note: note ?? rt.bpLocal?.[id]?.note ?? null });
  setStatus(rt, id, { state: "saving" });
  rt.emit?.();
  const timers = (rt.bpTimers ??= {});
  clearTimeout(timers[id]);
  if (immediate) {
    delete timers[id];
    const p = saveNow(rt, id);
    (rt.bpPendingSave ??= {})[id] = p;
    p.finally(() => { if (rt.bpPendingSave?.[id] === p) delete rt.bpPendingSave[id]; });
  } else {
    timers[id] = setTimeout(() => { delete timers[id]; saveNow(rt, id); }, SAVE_MS);
  }
  return next;
}

async function saveNow(rt, id) {
  const e = rt.bpLocal?.[id];
  if (!e) return;
  try {
    const r = await hostCall("/blueprints", { key: id, blueprint: e.current, by: "user", ...(e.note ? { note: String(e.note).slice(0, 200) } : {}) }, { method: "PUT" });
    // (only if no newer edit came in while this one was on its way)
    if (rt.bpLocal?.[id] === e) setLocal(rt, id, { ...e, savedRev: Number.isSafeInteger(r.rev) ? r.rev : 0 });
    setStatus(rt, id, { state: "saved", rev: r.rev ?? null, warnings: Array.isArray(r.warnings) ? r.warnings.slice(0, 4) : [] });
    rt.log?.("bp-save", { rev: r.rev });
    rt.blueprintPoke?.();
  } catch (err) {
    if (rt.bpLocal?.[id] === e) setLocal(rt, id, null);
    setStatus(rt, id, { state: "error", error: msg(err) });
    rt.fail?.("bp-save", err);
  }
  rt.emit?.();
}

/** 规划恢复默认: the planning fields go (the style, the placements and the swapped models stay). */
export function resetPlan(rt, id) {
  return editBlueprint(rt, id, (bp) => { for (const k of PLAN_FIELDS) delete bp[k]; return bp; }, "规划恢复默认");
}

/**
 * The island's look (makeover): into its blueprint when the blueprint decides the style (so the AI's
 * style and the player's do not fight), else the island's own setting as before.
 */
export function setIslandLook(rt, island, partial) {
  const bp = islandBp(rt, island.id);
  if (isRecord(bp?.style) && Object.keys(bp.style).length) {
    if (partial === null) return editBlueprint(rt, island.id, (b) => { delete b.style; return b; }, "外观恢复默认");
    return editBlueprint(rt, island.id, (b) => {
      b.style = { ...b.style };
      for (const k of STYLE_FIELDS) if (k in partial) b.style[k] = partial[k];
      return b;
    }, "改外观");
  }
  return rt.setIslandStyle(island.id, partial);
}

// ---------------------------------------------------------------- presets

/** A built-in preset as a preset row (style only: its plan is the style's own). */
export const builtinPresets = () => PRESETS.map((p) => ({ id: `builtin:${p.id}`, builtin: true, name: p.name, icon: p.id, style: p }));

/** Source island metadata saved on a preset so cross-island apply can scale placements by nominal radius. */
export function madeForIsland(island) {
  if (!island || typeof island !== "object") return undefined;
  const out = {};
  if (typeof island.id === "string" && island.id.trim()) out.key = island.id.trim();
  const size = island.growth?.size;
  if (Number.isFinite(size) && size > 0) out.r = Math.round(0.2 * size * 1e6) / 1e6;
  else if (Number.isFinite(island.r) && island.r > 0) out.r = Math.round(island.r * 1e6) / 1e6;
  return Object.keys(out).length ? out : undefined;
}

/** What a preset made from this island keeps: its whole look (style), plan, placements, remove and replace. */
export function presetBlueprint(island, bp) {
  const out = { v: 2 };
  const st = island?.style ?? {};
  out.style = Object.fromEntries(STYLE_FIELDS.filter((k) => st[k] !== undefined && st[k] !== null).map((k) => [k, clone(st[k])]));
  for (const k of [...PLAN_FIELDS, "placements", "remove", "replace"]) if (bp?.[k] !== undefined) out[k] = clone(bp[k]);
  return tidyBlueprint(out);
}

/** The preset icon for an island's look: the built-in preset it matches, else the one with its house style. */
export function iconFor(style) {
  const same = PRESETS.find((p) => p.houseStyle === style?.houseStyle && p.biome === style?.biome) ?? PRESETS.find((p) => p.houseStyle === style?.houseStyle);
  return same?.id ?? null;
}

function stripRecipeFields(bp) {
  const copy = clone(bp);
  delete copy.anchors;
  delete copy.stages;
  delete copy.vignettes;
  if (isRecord(copy.plan)) {
    delete copy.plan.zones;
    delete copy.plan.skyline;
    delete copy.plan.green;
    if (copy.plan.kind === "ringGrid") delete copy.plan.kind;
  }
  if (isRecord(copy.replace)) {
    delete copy.replace.infra;
    delete copy.replace.works;
  }
  return tidyBlueprint(copy);
}

export async function savePreset(rt, { name, icon = null, blueprint, madeFor }) {
  const growthOk = hostHas(rt.blueprints?.host, "blueprint.growth");
  const recipeOk = hostHas(rt.blueprints?.host, "blueprint.recipe");
  const droppedGrowth = !growthOk && blueprint?.growth !== undefined;
  const droppedRecipe = !recipeOk && hasRecipeFields(blueprint);
  let payload = blueprint;
  if (droppedGrowth) {
    payload = clone(payload);
    delete payload.growth;
  }
  if (droppedRecipe) payload = stripRecipeFields(payload);
  const body = { name: String(name).trim().slice(0, 40), icon: PRESET_BY_ID.has(icon) ? icon : null, blueprint: payload, by: "user" };
  if (madeFor && typeof madeFor === "object" && Object.keys(madeFor).length) body.madeFor = madeFor;
  const r = await hostCall("/presets", body, { method: "PUT" });
  rt.blueprintPoke?.();
  const extraWarnings = [];
  // (an old host drops the placements from a preset: say so, the player would lose them on the next switch)
  if (Array.isArray(blueprint?.placements) && blueprint.placements.length && !hostHas(rt.blueprints?.host, "presets.placements")) {
    extraWarnings.push("DSH 还在跑旧版宿主，这份预设没带上摆放的建筑：重启一次 DSH 后再存一次");
  }
  if (droppedGrowth && blueprint.growth !== "style") {
    extraWarnings.push("DSH 还在跑旧版宿主，这份预设没带上成长规则：重启一次 DSH 后再存一次");
  }
  if (droppedRecipe) {
    extraWarnings.push("DSH 还在跑旧版宿主，这份预设没带上 AI 生成配方：重启一次 DSH 后再存一次");
  }
  return extraWarnings.length ? { ...r, warnings: [...(r.warnings ?? []), ...extraWarnings] } : r;
}
export async function updatePreset(rt, id, patch) {
  const body = { id };
  if (patch.name !== undefined) body.name = String(patch.name).trim().slice(0, 40);
  if (patch.icon !== undefined) body.icon = PRESET_BY_ID.has(patch.icon) ? patch.icon : null;
  if (patch.blueprint !== undefined) body.blueprint = patch.blueprint;
  if (patch.madeFor !== undefined) body.madeFor = patch.madeFor;
  const r = await hostCall("/presets", body, { method: "PUT" });
  rt.blueprintPoke?.();
  return r;
}
export async function deletePreset(rt, id) {
  const r = await hostCall("/presets/delete", { id });
  rt.blueprintPoke?.();
  return r;
}

/**
 * Put a preset on an island. A built-in one: its style (the island's own setting) and the style's
 * own plan, clearing any blueprint style/plan/placements/remove/replace as a reversible version.
 * A player's one: through the host (replacing placements, remove and replace, scaling cross-island).
 */
export async function applyPreset(rt, preset, island) {
  if (preset.builtin) {
    const { id, name, ...style } = preset.style;
    const bp = islandBp(rt, island.id);
    // (the placements go with the preset only once the host keeps them in presets too: with an old host
    // still running after an update, a built-in preset leaves them — the player's presets lack them)
    const swap = hostHas(rt.blueprints?.host, "presets.placements");
    const kept = !swap && Array.isArray(bp?.placements) && bp.placements.length > 0;
    const cleared = bp && !emptyBlueprint(bp);
    if (cleared) {
      editBlueprint(rt, island.id, (b) => {
        delete b.style;
        for (const k of PLAN_FIELDS) delete b[k];
        if (swap) { delete b.placements; delete b.remove; delete b.replace; }
        return b;
      }, `套用预设：${name}`, { immediate: true });
    }
    rt.setIslandStyle(island.id, { ...style, preset: id, custom: false });
    if (cleared && rt.bpPendingSave?.[island.id]) await rt.bpPendingSave[island.id];
    return kept ? { ok: true, warnings: [`摆放的 ${bp.placements.length} 个建筑先留着：重启一次 DSH 后，换预设才会连它们一起换`] } : { ok: true };
  }
  if (rt.bpTimers?.[island.id]) {
    clearTimeout(rt.bpTimers[island.id]);
    delete rt.bpTimers[island.id];
  }
  const r = await hostCall("/presets/apply", { id: preset.id, key: island.id, by: "user" });
  setLocal(rt, island.id, null);
  rt.blueprintPoke?.();
  return r;
}

// ---------------------------------------------------------------- versions

/** The island's saved versions (the host keeps the last 50): { rev, current, history: [{ rev, at, by, note, blueprint }] }. */
export function islandHistory(island, { fetchImpl } = {}) {
  return hostCall(`/blueprints?key=${encodeURIComponent(island.id)}`, undefined, { method: "GET", fetchImpl });
}

/** 回到这一版: an earlier version becomes the island's next one (nothing is lost: the newer ones stay in the list). */
export async function restoreVersion(rt, island, rev) {
  if (rt.bpTimers?.[island.id]) {
    clearTimeout(rt.bpTimers[island.id]);
    delete rt.bpTimers[island.id];
  }
  const r = await hostCall("/blueprints/restore", { key: island.id, rev, by: "user" });
  setLocal(rt, island.id, null);
  rt.blueprintPoke?.();
  return r;
}

// ---------------------------------------------------------------- the AI's drafts

/** The draft of an island the AI is working on, if any: { blueprint, baseRev, at, by, steps }. */
export const draftOf = (rt, id) => rt.blueprints?.drafts?.[id] ?? null;

/** 采用: the draft becomes the island's next version; kept as a preset too unless the player turned that off. */
export async function commitDraft(rt, island, { autoPreset = true } = {}) {
  const d = draftOf(rt, island.id);
  const r = await hostCall("/drafts/commit", { key: island.id });
  setLocal(rt, island.id, null);
  if (autoPreset && d?.blueprint && rt.blueprints?.presets) {
    const now = new Date();
    const stamp = `${now.getMonth() + 1}-${now.getDate()} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const mergedStyle = { ...island.style, ...(d.blueprint.style ?? {}) };
    const presetBp = presetBlueprint({ ...island, style: mergedStyle }, d.blueprint);
    if (hostHas(rt.blueprints?.host, "blueprint.growth")) {
      if (!presetBp.growth) presetBp.growth = "preset";
    } else {
      delete presetBp.growth;
    }
    try {
      await savePreset(rt, {
        name: `${String(island.title).slice(0, 24)} · ${stamp}`,
        icon: iconFor(mergedStyle),
        blueprint: presetBp,
        madeFor: madeForIsland(island),
      });
      r.preset = true;
    } catch (err) { r.presetError = msg(err); }
  }
  rt.blueprintPoke?.();
  return r;
}
export async function fetchDraftCreatedAssets(key, { fetchImpl } = {}) {
  if (typeof key !== "string" || !key.trim()) return [];
  try {
    const r = await hostCall(`/drafts/created-assets?key=${encodeURIComponent(key)}`, undefined, { method: "GET", fetchImpl });
    return Array.isArray(r?.assets) ? r.assets : [];
  } catch {
    return [];
  }
}

export async function discardDraft(rt, island, { deleteAssets, fetchImpl } = {}) {
  const key = typeof island === "string" ? island : island?.id;
  const body = { key, ...(Array.isArray(deleteAssets) ? { deleteAssets } : {}) };
  const r = await hostCall("/drafts/discard", body, { fetchImpl });
  rt?.blueprintPoke?.();
  return r;
}

/** Concise status text after discarding a draft (optionally deleting newly created assets). */
export function discardDraftNote(result) {
  const del = Array.isArray(result?.deletedAssets) ? result.deletedAssets.length : 0;
  const skip = Array.isArray(result?.skippedAssets) ? result.skippedAssets.length : 0;
  if (del > 0 && skip > 0) return `已丢弃草稿，删除 ${del} 个模型，${skip} 个仍被使用已保留`;
  if (del > 0) return `已丢弃草稿，并删除 ${del} 个新造模型`;
  if (skip > 0) return `已丢弃草稿，${skip} 个模型仍被使用已保留`;
  return "丢掉了，岛保持原样";
}

// ---------------------------------------------------------------- the model library

export async function setAssetAi(rt, id, ai) {
  const r = await hostCall("/assets/ai", { id, ai: !!ai });
  rt.blueprintPoke?.();
  return r;
}
export async function renameAsset(rt, id, name) {
  const r = await hostCall("/assets/rename", { id, name: String(name).trim().slice(0, 40) });
  rt.blueprintPoke?.();
  return r;
}
/** The model's categories (free-text tags, tidied like the host keeps them: modelLibrary.normTags). */
export async function setAssetTags(rt, id, tags) {
  const r = await hostCall("/assets/tags", { id, tags });
  rt.blueprintPoke?.();
  return r;
}
/**
 * Delete a model. Still used somewhere (islands, the AI's drafts, presets) and not forced: the host
 * answers 409 → { ok: false, inUse: true, usedBy: [{ kind, key?, id?, name }] } (nothing deleted).
 * force: delete it anyway (where it was used it is drawn as its question mark).
 */
export async function deleteAsset(rt, id, { force = false, fetchImpl } = {}) {
  try {
    const r = await hostCall("/assets/delete", force ? { id, force: true } : { id }, { fetchImpl });
    rt?.blueprintPoke?.();
    return { ...r, inUse: false };
  } catch (err) {
    if (err?.status === 409 && Array.isArray(err.data?.usedBy)) return { ok: false, inUse: true, usedBy: err.data.usedBy, error: err.message };
    throw err;
  }
}

/**
 * Delete multiple custom models in sequence. Pokes blueprint sync once if any model was deleted.
 * Returns { ok, deleted: string[], inUse: [{ id, usedBy, error }], failed: [{ id, error, status }] }.
 */
export async function deleteAssetsBatch(rt, ids, { force = false, fetchImpl } = {}) {
  const unique = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim()))];
  const deleted = [];
  const inUse = [];
  const failed = [];
  for (const id of unique) {
    try {
      await hostCall("/assets/delete", force ? { id, force: true } : { id }, { fetchImpl });
      deleted.push(id);
    } catch (err) {
      if (err?.status === 409 && Array.isArray(err.data?.usedBy)) {
        inUse.push({ id, usedBy: err.data.usedBy, error: err.message });
      } else {
        failed.push({ id, error: msg(err), status: err?.status ?? null });
      }
    }
  }
  if (deleted.length) rt?.blueprintPoke?.();
  return { ok: inUse.length === 0 && failed.length === 0, deleted, inUse, failed };
}

/** Pure selection helpers shared by batch model actions and unit tests. */
export function selectAllIds(current, candidateIds) {
  const next = new Set(current ?? []);
  for (const id of candidateIds ?? []) if (typeof id === "string" && id) next.add(id);
  return next;
}

export function removeIdsFromSelection(current, removedIds) {
  const next = new Set(current ?? []);
  for (const id of removedIds ?? []) next.delete(id);
  return next;
}

export function pruneSelection(current, validIds) {
  const valid = validIds instanceof Set || validIds instanceof Map ? validIds : new Set(validIds ?? []);
  const out = [];
  for (const id of current ?? []) if (valid.has(id)) out.push(id);
  return out;
}

/** Concise status text after a batch model deletion. */
export function batchDeleteNote({ deleted = [], inUse = [], failed = [] } = {}) {
  const d = Array.isArray(deleted) ? deleted.length : Number(deleted) || 0;
  const u = Array.isArray(inUse) ? inUse.length : Number(inUse) || 0;
  const f = Array.isArray(failed) ? failed.length : Number(failed) || 0;
  const parts = [];
  if (d > 0) parts.push(`已删除 ${d} 个模型`);
  if (u > 0) parts.push(`${u} 个仍被岛屿、草稿或预设使用已跳过`);
  if (f > 0) parts.push(`${f} 个删除失败`);
  if (!parts.length) return "没有可删除的模型";
  if (d > 0 && (u > 0 || f > 0)) return `已删除 ${d} 个，${parts.slice(1).join("，")}`;
  return parts.join("，");
}

/** A sharing file of presets and models (the host packs the models a preset uses along). */
export async function exportBundle({ presets = [], assets = [], name = "dsh-planet" }, { fetchImpl } = {}) {
  const q = new URLSearchParams();
  if (presets.length) q.set("presets", presets.join(","));
  if (assets.length) q.set("assets", assets.join(","));
  const f = fetchImpl ?? ((...a) => globalThis.fetch(...a));
  const res = await f(`${BASE}/bundle?${q}`, { credentials: "same-origin" });
  if (!res.ok) { let data = null; try { data = await res.json(); } catch { /* */ } throw new Error(errText(data, res.status)); }
  const text = await res.text();
  const blob = new Blob([text], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || "dsh-planet"}.dshplanet.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return { ok: true, bytes: text.length };
}
export async function importBundle(rt, file) {
  const text = await file.text();
  let bundle;
  try { bundle = JSON.parse(text); } catch { throw new Error("这不是星球的分享文件（读不出 JSON）"); }
  if (bundle?.format !== "dsh-planet-bundle") throw new Error("这不是星球的分享文件");
  const r = await hostCall("/bundle/import", bundle);
  rt.blueprintPoke?.();
  return r;
}

// ---------------------------------------------------------------- handing an island to the AI

/** The message a new DSH conversation starts with (filled in, not sent: the player reads it first). */
export function remodelPrompt(island, text, assets = []) {
  const lines = [
    `请用星球插件的工具改造我的岛「${island.title}」（key：${island.id}）。`,
    "",
    `我想要：${String(text).trim() || "（在这里写你想要的样子）"}`,
    "",
    "做法（总规划师模式）：",
    "1. 先用 planet_guide 读教程：成长算法、内置预设怎么设计、地面层级、质量检查、造模型和岛形。至少读 index、growth、presets、quality。",
    "2. 用 planet_island_get 和 planet_island_map 查看这座岛现在的蓝图、分区和语义锚点。",
    "3. 改动先进草稿，一步一步写生成规则：先定 style、plan.kind（如 ringGrid）和岛的形状 plan.shape（可以用内置轮廓，也可以自己设计），再配 plan.zones / plan.skyline / plan.green、语义锚点 anchors、微簇 vignettes 和 stages 成长解锁；尽量不要手算 placements 绝对坐标。每一步都写一句简短说明，并用 planet_island_view 检查 1/3/6 级的效果。",
    "4. 每一步的结果里有「质量检查」（1/3/6 级，和内置预设同一套：楼压路、楼重叠、空地、住宅放不下、人走不到、占位方块）。有问题先修好再继续；我在预览卡上也看得到，满意了我自己点「采用」。",
  ];
  if (assets.length) {
    lines.push(`5. 可以用这些已有的模型：${assets.map((a) => `${a.name}（${a.id}）`).join("、")}。需要的话也可以自己造新的，造好的模型会进模型库，别的岛也能用。`);
  } else {
    lines.push("5. 需要的模型可以自己造（glb 或积木 JSON），导入后进模型库，别的岛也能复用；先用 planet_assets 看看库里已有的。");
  }
  return lines.join("\n");
}

/** Open a new conversation on the planet (or DSH fallback) with the prompt filled in. */
export async function startRemodel(rt, island, text, assets) {
  const prompt = remodelPrompt(island, text, assets);
  if (typeof rt.startSession === "function") {
    const r = await rt.startSession(island.workspaceId ?? undefined, { prompt });
    if (r && r.ok === false) throw new Error(r.error || "这里开不了新对话");
  } else {
    const ws = rt.ctx?.uiWorkspace;
    if (typeof ws?.startSession !== "function") throw new Error("这里开不了新对话");
    ws.startSession(island.workspaceId ?? undefined, { prompt });
  }
  rt.log?.("remodel-start");
  return prompt;
}

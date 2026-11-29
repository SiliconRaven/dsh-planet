import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { atomicWriteJson } from "./host-summary-store.js";
import {
  blueprintFailure, blueprintMutationResponse, blueprintResponse, blueprintRoute,
  isBlueprintAuthor, isBlueprintKey, validateBlueprint,
} from "./host-blueprints.js";

const DRAFTS_PATH = "/api/dsh-planet/drafts";
const DRAFT_STEP_LIMIT = 200;
const DRAFT_FIELDS = new Set([
  "v", "style", "plan", "fillers", "leisure", "coast", "landmark", "growth", "note",
  "placements", "replace", "remove", "anchors", "stages", "vignettes",
  "template", "lots", "terrain", "qualityProfile",
]);
const DRAFT_TOKEN = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/u;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isRev = (value) => Number.isSafeInteger(value) && value >= 0;
const isChangeList = (value) => Array.isArray(value) && value.length <= DRAFT_FIELDS.size && new Set(value).size === value.length
  && value.every((field) => DRAFT_FIELDS.has(field));
const cleanNote = (value) => Array.from(value.replace(/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ")
  .replace(/\s+/gu, " ").trim()).slice(0, 200).join("").trimEnd();

function readDraftState(file) {
  const saved = JSON.parse(readFileSync(file, "utf8"));
  if (!isObject(saved?.drafts) || !isObject(saved.outcomes)) throw new Error("invalid draft store");
  for (const [key, draft] of Object.entries(saved.drafts)) {
    if (!isBlueprintKey(key) || !isObject(draft) || !isRev(draft.baseRev) || !isRev(draft.stepCount) || draft.stepCount < 1
      || typeof draft.token !== "string" || !DRAFT_TOKEN.test(draft.token)
      || !Array.isArray(draft.steps) || draft.steps.length !== Math.min(draft.stepCount, DRAFT_STEP_LIMIT)
      || draft.steps.some((step) => !isObject(step) || !Number.isFinite(step.at) || !isBlueprintAuthor(step.by)
        || typeof step.note !== "string" || step.note !== cleanNote(step.note) || !isChangeList(step.changed))
      || draft.at !== draft.steps.at(-1).at || draft.by !== draft.steps.at(-1).by) throw new Error("invalid saved draft");
    if (draft.blueprint !== null) {
      const result = validateBlueprint(key, draft.blueprint, null, null, { stored: true });
      if (!result.ok || !isDeepStrictEqual(result.normalized, draft.blueprint)) throw new Error("invalid saved draft blueprint");
    }
  }
  for (const [key, outcome] of Object.entries(saved.outcomes)) {
    if (!isBlueprintKey(key) || !Number.isFinite(outcome?.at)
      || (outcome.outcome === "committed" ? !isRev(outcome.rev) || outcome.rev < 1
        || (outcome.changed !== undefined && !isChangeList(outcome.changed))
        : outcome.outcome !== "discarded")) throw new Error("invalid saved draft outcome");
  }
  return { drafts: new Map(Object.entries(saved.drafts)), outcomes: new Map(Object.entries(saved.outcomes)) };
}

const isQuality = (q) => isObject(q) && typeof q.pass === "boolean" && Array.isArray(q.problems) && q.problems.every((p) => typeof p === "string")
  && Array.isArray(q.levels) && Number.isFinite(q.at);
const publicDraft = (draft) => {
  const { blueprint, baseRev, at, by, steps, stepCount, quality } = draft;
  return {
    blueprint, baseRev, at, by, stepCount, steps: steps.map(({ at, by, note, changed }) => ({ at, by, note, changed })),
    ...(isQuality(quality) ? { quality } : {}),
  };
};
const publicOutcome = ({ outcome, at, rev }) => ({ outcome, at, ...(outcome === "committed" && { rev }) });
const draftMutationResponse = (result) => result.code === "not_found" ? blueprintResponse(result, 404) : blueprintMutationResponse(result);

export function createDraftHost(storeDir, host, {
  now = Date.now, warn, inspectPlacements, inspectQuality, inspectDiff, inspectDryRun, assets, usedBy,
} = {}) {
  const diffFn = inspectDiff ?? inspectQuality?.diff;
  const dryRunFn = inspectDryRun ?? inspectQuality?.dryRun;
  const file = join(storeDir, "drafts.json");
  let drafts = new Map(), outcomes = new Map(), writes = Promise.resolve();
  let readable = true, cleanupPending = false;
  try {
    ({ drafts, outcomes } = readDraftState(file));
  } catch (error) {
    if (error.code !== "ENOENT") {
      readable = false;
      warn?.("[dsh-planet] could not read drafts.json; saved drafts are protected from overwrite");
    }
  }

  const unreadable = () => blueprintFailure("could not read the saved drafts", "storage_error");
  const writeError = () => blueprintFailure("could not save drafts", "storage_error");
  const notFound = () => blueprintFailure("no draft for this island", "not_found");

  function retireAdopted(key, { rev, at, changed }) {
    drafts.delete(key);
    const outcome = { outcome: "committed", at, rev, ...(changed !== undefined && { changed }) };
    outcomes.set(key, outcome);
    cleanupPending = true;
    return outcome;
  }

  function reconcile() {
    // The live receipt is durable before the draft is retired, so a retry cannot adopt it twice.
    for (const [key, draft] of drafts) {
      const receipt = host.draftReceipt(key, draft.token);
      if (receipt) retireAdopted(key, receipt);
    }
  }

  function serialize(task) {
    if (!readable) return Promise.resolve(unreadable());
    const result = writes.then(() => { reconcile(); return task(); });
    writes = result.catch(() => {});
    return result;
  }

  async function writeState(nextDrafts, nextOutcomes) {
    try {
      await atomicWriteJson(file, { drafts: Object.fromEntries(nextDrafts), outcomes: Object.fromEntries(nextOutcomes) });
    } catch {
      warn?.("[dsh-planet] could not write drafts.json");
      return false;
    }
    drafts = nextDrafts;
    outcomes = nextOutcomes;
    cleanupPending = false;
    return true;
  }

  async function adoptionResult(outcome, result) {
    const warnings = [...(result?.warnings ?? [])];
    if (cleanupPending && !(await writeState(drafts, outcomes))) {
      warnings.push("已采用草稿，草稿存档暂未清理。再次调用会重试清理。");
    }
    return { ok: true, rev: outcome.rev, changed: outcome.changed ?? [], warnings };
  }

  if (readable) {
    reconcile();
    if (cleanupPending) void serialize(() => writeState(drafts, outcomes));
  }

  function list() {
    if (!readable) return unreadable();
    reconcile();
    return structuredClone({
      drafts: Object.fromEntries([...drafts].map(([key, draft]) => [key, publicDraft(draft)])),
      outcomes: Object.fromEntries([...outcomes].map(([key, outcome]) => [key, publicOutcome(outcome)])),
    });
  }

  function status(key) {
    if (!readable) return unreadable();
    if (!isBlueprintKey(key)) return blueprintFailure("invalid island key");
    reconcile();
    const draft = drafts.get(key), outcome = outcomes.get(key);
    return structuredClone({ key, draft: draft ? publicDraft(draft) : null, outcome: outcome ? publicOutcome(outcome) : null });
  }

  function append(key, { by, note, inspect = false }, prepare) {
    return serialize(async () => {
      if (!isBlueprintKey(key) || !isBlueprintAuthor(by) || (note !== undefined && typeof note !== "string")) {
        return blueprintFailure("expected an island key, a valid author and optional text note");
      }
      const previous = drafts.get(key), live = host.get(key);
      const current = previous ? previous.blueprint : live.current;
      const { ok, normalized, ...result } = await prepare(current);
      if (!ok) return { ok, ...result };
      const blueprint = structuredClone(normalized);
      const before = current ?? {}, after = blueprint ?? {};
      const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter((field) => !isDeepStrictEqual(before[field], after[field])).sort();
      const at = now(), stepCount = (previous?.stepCount ?? 0) + 1;
      const step = { at, by, note: cleanNote(note ?? blueprint?.note ?? ""), changed };
      // an AI's step is checked like the built-in presets, at levels 1, 3 and 6 (decision 154): the
      // problems go back to the AI and onto the player's preview card
      let quality, mapDiff;
      if (inspectQuality && by.startsWith("agent:") && blueprint !== null) {
        try {
          const q = await inspectQuality(key, blueprint);
          if (q) quality = { ...q, at };
        } catch {
          quality = {
            pass: false, levels: [],
            errors: ["暂时无法做质量检查（布局出错）。"],
            warnings: [],
            problems: ["暂时无法做质量检查（布局出错）。"],
            at,
          };
        }
      }
      if (diffFn && by.startsWith("agent:") && blueprint !== null) {
        try {
          const d = await diffFn(key, current, blueprint);
          if (d) mapDiff = d;
        } catch { /* mapDiff is advisory; never block draft save */ }
      }
      const draft = { blueprint, baseRev: previous?.baseRev ?? live.rev, at, by, stepCount,
        steps: [...(previous?.steps ?? []), step].slice(-DRAFT_STEP_LIMIT), token: randomUUID(), ...(quality ? { quality } : {}) };
      const nextDrafts = new Map(drafts).set(key, draft);
      if (!(await writeState(nextDrafts, outcomes))) return writeError();
      const warnings = [...(result.warnings ?? [])];
      if (inspect && inspectPlacements && by.startsWith("agent:") && changed.includes("placements") && blueprint?.placements?.length) {
        try { warnings.push(...await inspectPlacements(key, current, blueprint)); }
        catch { warnings.push("已保存草稿，但暂时无法检查摆放冲突。"); }
      }
      return {
        ok: true, step: stepCount, stepCount, warnings, changed: [...changed],
        ...(quality ? { quality } : {}),
        ...(Array.isArray(quality?.modelSummary) && quality.modelSummary.length ? { modelSummary: quality.modelSummary } : {}),
        ...(mapDiff ? { mapDiff } : {}),
      };
    });
  }

  async function dryRun(key, blueprint, { by = "user" } = {}) {
    if (!readable) return unreadable();
    if (!isBlueprintKey(key) || !isBlueprintAuthor(by)) {
      return blueprintFailure("expected an island key and a valid author");
    }
    if (!isObject(blueprint)) return blueprintFailure("expected a blueprint object");
    reconcile();
    const previous = drafts.get(key), live = host.get(key);
    const current = previous ? previous.blueprint : live.current;
    const { ok, normalized, ...result } = await host.validateDraft(key, blueprint, by);
    if (!ok) return { ok, ...result };
    const candidate = structuredClone(normalized);
    const before = current ?? {}, after = candidate ?? {};
    const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((field) => !isDeepStrictEqual(before[field], after[field])).sort();
    const at = now();
    let quality, mapDiff;
    if (dryRunFn) {
      try {
        const res = await dryRunFn(key, candidate, current);
        if (res?.quality) quality = { ...res.quality, at };
        if (res?.mapDiff) mapDiff = res.mapDiff;
      } catch {
        quality = {
          pass: false, levels: [],
          errors: ["暂时无法做质量检查（布局出错）。"],
          warnings: [],
          problems: ["暂时无法做质量检查（布局出错）。"],
          at,
        };
      }
    } else {
      if (inspectQuality) {
        try {
          const q = await inspectQuality(key, candidate);
          if (q) quality = { ...q, at };
        } catch {
          quality = {
            pass: false, levels: [],
            errors: ["暂时无法做质量检查（布局出错）。"],
            warnings: [],
            problems: ["暂时无法做质量检查（布局出错）。"],
            at,
          };
        }
      }
      if (diffFn) {
        try {
          const d = await diffFn(key, current, candidate);
          if (d) mapDiff = d;
        } catch { /* advisory */ }
      }
    }
    const warnings = [...(result.warnings ?? [])];
    if (inspectPlacements && changed.includes("placements") && candidate?.placements?.length) {
      try { warnings.push(...await inspectPlacements(key, current, candidate)); }
      catch { warnings.push("暂时无法检查摆放冲突。"); }
    }
    return {
      ok: true, dryRun: true, warnings, changed,
      ...(quality ? { quality } : {}),
      ...(Array.isArray(quality?.modelSummary) && quality.modelSummary.length ? { modelSummary: quality.modelSummary } : {}),
      ...(mapDiff ? { mapDiff } : {}),
    };
  }

  function put(key, blueprint, { by = "user", note } = {}) {
    return append(key, { by, note, inspect: true }, () => isObject(blueprint)
      ? host.validateDraft(key, blueprint, by) : blueprintFailure("expected a blueprint object"));
  }

  function place(key, placement, { by = "user", note } = {}) {
    return append(key, { by, note, inspect: true }, (current) => host.validateDraft(key, {
      ...current, v: 2, placements: [...(current?.placements ?? []), placement],
    }, by));
  }

  function remove(key, index, { by = "user", note } = {}) {
    return append(key, { by, note }, (current) => {
      const placements = current?.placements ?? [];
      if (!Number.isSafeInteger(index) || index < 0 || index >= placements.length) return blueprintFailure("invalid placement index");
      return host.validateDraft(key, { ...current, placements: placements.filter((_placement, i) => i !== index) }, by);
    });
  }

  function applyPreset(key, preset, { by = "user" } = {}) {
    return append(key, { by, note: `套用预设：${preset?.name ?? ""}` }, (current) => host.previewPreset(key, preset, current, { by }));
  }

  function historical(key, target, { by = "user" } = {}) {
    return append(key, { by, note: `撤回到第 ${target?.rev} 版` }, () => {
      if (!target?.ok || !isRev(target.rev)) return blueprintFailure("invalid historical blueprint version");
      return host.validateDraft(key, target.blueprint, by);
    });
  }

  function commit(key) {
    return serialize(async () => {
      if (!isBlueprintKey(key)) return blueprintFailure("invalid island key");
      const draft = drafts.get(key);
      if (!draft) {
        const outcome = outcomes.get(key);
        return outcome?.outcome === "committed" ? adoptionResult(outcome) : notFound();
      }
      const result = await host.commitDraft(key, structuredClone(publicDraft(draft)), draft.token);
      if (!result.ok) return result;
      const receipt = host.draftReceipt(key, draft.token) ?? { rev: result.rev, at: now(), changed: result.changed };
      return adoptionResult(retireAdopted(key, receipt), result);
    });
  }

  function createdAssets(key) {
    if (!readable) return unreadable();
    if (!isBlueprintKey(key)) return blueprintFailure("invalid island key");
    reconcile();
    const draft = drafts.get(key);
    if (!draft || !assets?.list) return { ok: true, assets: [] };
    const draftAuthors = new Set();
    if (typeof draft.by === "string" && draft.by.startsWith("agent:")) draftAuthors.add(draft.by);
    for (const step of draft.steps ?? []) {
      if (typeof step.by === "string" && step.by.startsWith("agent:")) draftAuthors.add(step.by);
    }
    if (!draftAuthors.size) return { ok: true, assets: [] };
    const created = [];
    for (const asset of assets.list()) {
      if (asset.ai === false || !draftAuthors.has(asset.by)) continue;
      let refs;
      try {
        refs = typeof usedBy === "function" ? usedBy(asset.id) : [];
        if (!Array.isArray(refs)) throw new Error("invalid asset references");
      } catch {
        warn?.(`[dsh-planet] could not inspect asset references: ${asset.id}`);
        return blueprintFailure("无法检查模型引用", "storage_error");
      }
      const hasExternalRef = refs.some((ref) => !(ref.kind === "draft" && ref.key === key));
      if (hasExternalRef) continue;
      created.push({
        id: asset.id, name: asset.name, type: asset.type, size: structuredClone(asset.size),
        triangles: asset.triangles, at: asset.at, url: asset.url,
      });
    }
    created.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
    return { ok: true, assets: created };
  }

  async function discard(key, { deleteAssets } = {}) {
    if (deleteAssets !== undefined && (!Array.isArray(deleteAssets) || deleteAssets.some((id) => typeof id !== "string"))) {
      return blueprintFailure("deleteAssets must be an array of asset IDs");
    }
    const discarded = await serialize(async () => {
      if (!isBlueprintKey(key)) return blueprintFailure("invalid island key");
      if (!drafts.has(key)) return outcomes.get(key)?.outcome === "discarded" ? { ok: true } : notFound();
      const nextDrafts = new Map(drafts), nextOutcomes = new Map(outcomes).set(key, { outcome: "discarded", at: now() });
      nextDrafts.delete(key);
      return await writeState(nextDrafts, nextOutcomes) ? { ok: true } : writeError();
    });
    if (!discarded.ok || deleteAssets === undefined) return discarded;

    // Run asset removal after releasing drafts.serialize to avoid lock inversion with assets.remove -> withReferenceLock.
    const uniqueIds = [...new Set(deleteAssets.map((id) => id.trim()).filter(Boolean))];
    const deletedAssets = [], skippedAssets = [];
    for (const id of uniqueIds) {
      if (typeof assets?.remove !== "function") {
        skippedAssets.push({ id, reason: "资产库不可用" });
        continue;
      }
      const removed = await assets.remove(id, { force: false });
      if (removed.ok) deletedAssets.push(id);
      else skippedAssets.push({
        id,
        reason: removed.code === "in_use" ? "仍被其他岛屿、草稿或预设引用" : (removed.errors?.[0] ?? "无法删除资产"),
      });
    }
    return { ok: true, deletedAssets, skippedAssets };
  }

  const routes = [
    blueprintRoute(DRAFTS_PATH, {
      GET() {
        const result = list();
        return blueprintResponse(result, result.ok === false ? 500 : 200);
      },
      async PUT({ key, blueprint, by, note }) { return draftMutationResponse(await put(key, blueprint, { by, note })); },
    }),
    blueprintRoute(`${DRAFTS_PATH}/created-assets`, {
      GET(url) {
        const result = createdAssets(url.searchParams.get("key"));
        return blueprintResponse(result, result.ok === false ? (result.code === "storage_error" ? 500 : 400) : 200);
      },
    }),
    blueprintRoute(`${DRAFTS_PATH}/commit`, {
      async POST({ key }) { return draftMutationResponse(await commit(key)); },
    }),
    blueprintRoute(`${DRAFTS_PATH}/discard`, {
      async POST({ key, deleteAssets }) { return draftMutationResponse(await discard(key, { deleteAssets })); },
    }),
  ];
  return { routes, list, status, createdAssets, dryRun, put, place, remove, applyPreset, historical, commit, discard, withReferenceLock: serialize };
}

import { existsSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { assetReferences } from "./host-asset-usage.js";

const bundledLayout = new URL("./host-layout.js", import.meta.url);
let layoutPromise;

function loadLayout() {
  // Source checkouts can run the node tests without generating a distribution build.
  return layoutPromise ??= import(existsSync(bundledLayout)
    ? bundledLayout.href : new URL("../src/scene/islandLayoutHost.js", import.meta.url).href);
}

function selectedAssets(assets, blueprint) {
  const ids = new Set(assetReferences(blueprint));
  return (assets?.list() ?? []).filter(a => ids.has(a.id)).map(({ id, type, name, size, triangles, at }) => ({
    id, type, name, size, triangles, at,
  }));
}

export function createIslandSnapshot(blueprints, assets) {
  async function readBlocks(snapshot) {
    const blocks = new Map();
    if (!assets?.readModel) return blocks;
    for (const { id, type } of snapshot.assets) {
      if (type !== "blocks") continue;
      try {
        const { bytes } = await assets.readModel(id);
        const model = JSON.parse(bytes.toString("utf8"));
        if (Array.isArray(model.parts)) blocks.set(id, model.parts);
      } catch { /* The planner keeps the metadata footprint while the model is unavailable. */ }
    }
    return blocks;
  }
  async function create(key, blueprint, rev, catalog) {
    const entry = catalog.islands.find(i => i.key === key && i.kind !== "raft");
    if (!entry) return null;
    const mod = await loadLayout();
    return {
      ...mod.islandSnapshot(entry, blueprint, rev, catalog),
      assets: selectedAssets(assets, blueprint),
    };
  }

  function normalizeQuality(q) {
    if (!q || typeof q !== "object") return null;
    const errors = Array.isArray(q.errors) ? q.errors : (Array.isArray(q.problems) ? q.problems : []);
    const warnings = Array.isArray(q.warnings) ? q.warnings : [];
    const problems = Array.isArray(q.problems) ? q.problems : errors;
    return {
      ...q,
      pass: Boolean(q.pass),
      errors,
      warnings,
      problems,
      levels: Array.isArray(q.levels) ? q.levels : [],
      ...(Array.isArray(q.modelSummary) ? { modelSummary: q.modelSummary } : {}),
      ...(Number.isFinite(q.maxHeightRatio) ? { maxHeightRatio: q.maxHeightRatio } : {}),
      ...(Number.isFinite(q.islandRadiusMm) ? { islandRadiusMm: q.islandRadiusMm } : {}),
    };
  }

  async function diff(key, prevBlueprint, nextBlueprint) {
    const catalog = blueprints.islands();
    const [prevSnap, nextSnap] = await Promise.all([
      create(key, prevBlueprint ?? null, 0, catalog),
      create(key, nextBlueprint ?? null, 0, catalog),
    ]);
    if (!prevSnap || !nextSnap || prevSnap.approximate || nextSnap.approximate) return null;
    const mod = await loadLayout();
    const [prevBlocks, nextBlocks] = await Promise.all([readBlocks(prevSnap), readBlocks(nextSnap)]);
    const prevLayout = mod.snapshotLayout(prevSnap, mod.layoutInputs(prevSnap, prevBlocks));
    const nextLayout = mod.snapshotLayout(nextSnap, mod.layoutInputs(nextSnap, nextBlocks));
    if (typeof mod.computeMapDiff === "function") {
      return mod.computeMapDiff(prevLayout, nextLayout, {
        prevAssets: prevSnap.assets, nextAssets: nextSnap.assets,
        prevBlueprint: prevBlueprint ?? null, nextBlueprint: nextBlueprint ?? null,
      });
    }
    const prevCount = (prevLayout.fillers?.length ?? 0) + (prevLayout.houses?.length ?? 0);
    const nextCount = (nextLayout.fillers?.length ?? 0) + (nextLayout.houses?.length ?? 0);
    return {
      added: [], removed: [], moved: [], changed: [],
      summary: `建筑总数 ${prevCount} → ${nextCount}`,
    };
  }

  /** The preset quality checks on a draft blueprint at levels 1, 3 and 6 (decision 154). */
  async function quality(key, blueprint) {
    const snapshot = await create(key, blueprint, 0, blueprints.islands());
    if (!snapshot) return null;
    if (snapshot.approximate) {
      return {
        pass: false, levels: [],
        errors: ["岛屿目录缺少布局：打开一次星球同步后才能检查。"],
        warnings: [],
        problems: ["岛屿目录缺少布局：打开一次星球同步后才能检查。"],
      };
    }
    const mod = await loadLayout();
    return normalizeQuality(mod.draftQuality(snapshot, mod.layoutInputs(snapshot, await readBlocks(snapshot))));
  }

  async function dryRun(key, candidateBlueprint, currentBlueprint = null) {
    const [q, mapDiff] = await Promise.all([
      quality(key, candidateBlueprint),
      diff(key, currentBlueprint, candidateBlueprint),
    ]);
    return { quality: q, mapDiff };
  }

  // Expose diff & dryRun on quality so existing host wiring (inspectQuality: islandSnapshot.quality) gets them automatically.
  quality.diff = diff;
  quality.dryRun = dryRun;

  return {
    /** level (1–6, optional): laid out as at that level instead of the island's own (decision 154) */
    async read(key, showDraft, drafts, level) {
      const catalog = blueprints.islands(), live = blueprints.get(key);
      const status = showDraft ? drafts?.status(key) : null;
      if (status?.ok === false) throw new Error("无法读取岛屿草稿");
      const draft = status?.draft;
      const snapshot = await create(key, draft ? draft.blueprint : live.current, draft ? -draft.stepCount : live.rev, catalog);
      if (!snapshot) return null;
      const asked = Number.isInteger(level) && level >= 1 && level <= 6 ? level : null;
      if (asked) snapshot.island = { ...snapshot.island, growth: { ...snapshot.island.growth, level: asked } };
      const mod = await loadLayout();
      const source = (draft ? `草稿第 ${draft.stepCount} 步` : `正式岛屿（版本 ${live.rev}）`) + (asked ? `，按 ${asked} 级布局` : "");
      const note = snapshot.approximate ? "。旧目录缺少住宅和工位数据，布局为估算，打开星球可刷新目录" : "";
      return { snapshot, async map() {
        const opts = mod.layoutInputs(snapshot, await readBlocks(snapshot));
        return source + note + "\n" + mod.formatIslandMap(mod.snapshotLayout(snapshot, opts), {
          assets: snapshot.assets, blueprint: snapshot.island.blueprint,
        });
      } };
    },

    quality,
    diff,
    dryRun,

    async warnings(key, before, after) {
      const previous = [...(before?.placements ?? [])];
      const changed = new Set();
      for (const [index, placement] of (after?.placements ?? []).entries()) {
        const match = previous.findIndex(p => isDeepStrictEqual(p, placement));
        if (match < 0) changed.add(index);
        else previous.splice(match, 1);
      }
      if (!changed.size) return [];
      const snapshot = await create(key, after, 0, blueprints.islands());
      if (!snapshot || snapshot.approximate) return ["岛屿目录缺少布局，请打开星球同步后再检查摆放冲突。"];
      const mod = await loadLayout(), options = mod.layoutInputs(snapshot, await readBlocks(snapshot));
      const baseline = mod.snapshotLayout(snapshot, { ...options, extraLots: options.extraLots.filter(e => !changed.has(e.placementIndex)) });
      return mod.placementWarnings(baseline, options.extraLots.filter(e => changed.has(e.placementIndex)));
    },
  };
}

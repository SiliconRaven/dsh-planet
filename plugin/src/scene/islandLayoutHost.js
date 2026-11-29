// Separate Node build entry. The same planner and model footprints also build the desktop island.
import { bpStyle } from "../client/blueprintWorld.js";
import { planetRadius } from "../shared/growth.js";
import { defaultStyle } from "../shared/styles.js";
import { islandBlueprint } from "./blueprint.js";
import { solidsOf } from "./customAssets.js";
import { layoutIsland } from "./islands.js";
import { makeScale } from "./scale.js";
import { evaluateIslandQuality } from "./presetQuality.js";
export { formatIslandMap, placementWarnings } from "./islandMap.js";

export function islandSnapshot(entry, current, rev, catalog) {
  const layout = entry.layout ?? {};
  const island = {
    id: entry.key, kind: entry.kind, seed: layout.seed, dir: [0, 1, 0],
    growth: {
      level: entry.level, size: entry.size,
      houses: (layout.floors ?? [1]).map(floors => ({ floors })),
      specialty: layout.specialty ?? [], lively: layout.lively ?? false,
    },
  };
  // Old catalogs could describe the style with a single house style ID.
  const style = typeof entry.style === "string" ? { houseStyle: entry.style } : entry.style;
  island.style = bpStyle({ ...defaultStyle(island), ...style }, current?.style);
  if (current) island.blueprint = { rev, current };
  return {
    island, radius: catalog.radius ?? planetRadius(catalog.islands.map(i => i.size)),
    personHeight: catalog.personHeight ?? makeScale().person,
    approximate: !entry.layout,
  };
}

export function layoutInputs(snapshot, blocks = new Map()) {
  const { island, assets, radius, personHeight } = snapshot;
  // The renderer later decodes geometries. The planner only needs the reserved footprints.
  const store = { want(meta) {
    const parts = blocks.get(meta.id);
    const result = { ok: !!parts, size: meta.size, triangles: meta.triangles };
    if (parts) result.solids = solidsOf(parts.map(({ size, pos = [0, 0, 0], rot = [0, 0, 0] }) => ({ size, pos, rot })));
    return { state: "ok", result };
  } };
  const resolved = islandBlueprint(island, { assets, store });
  return { R: radius, S: makeScale(personHeight), bp: resolved?.bp, extraLots: resolved?.extraLots ?? [], blocks, assets };
}

export function snapshotLayout(snapshot, options = layoutInputs(snapshot)) {
  return layoutIsland(snapshot.island, options);
}

/** The levels an AI's draft is checked at: a camp, a village, a city (decision 154). */
export const QUALITY_CHECK_LEVELS = Object.freeze([1, 3, 6]);
const MAX_PROBLEMS = 14;

/**
 * Check an AI's draft the way the built-in presets are checked (presetQuality.js), laid out at each
 * level for the island's own size and homes. Returns counts per level, model placement/scale summary,
 * and problems in plain Chinese (none: it passed). The empty-land figure uses the gate's own lenient measure.
 */
export function draftQuality(snapshot, options = layoutInputs(snapshot), levels = QUALITY_CHECK_LEVELS) {
  const out = [], errors = [], warnings = [];
  const seenWarnings = new Set();
  let modelSummary = [];
  let islandRadiusMm = 0, maxBuildingMm = 0, maxCustomHeightMm = 0, maxHeightRatio = 0;
  const sayError = (level, text) => { if (errors.length < MAX_PROBLEMS) errors.push(`${level} 级：${text}`); };
  const blocks = options?.blocks ?? null;
  const assets = snapshot?.assets ?? options?.assets ?? null;
  const bp = options?.bp ?? null;
  const qualityProfile = snapshot?.island?.blueprint?.current?.qualityProfile ?? bp?.qualityProfile ?? "default";

  for (const level of levels) {
    const island = { ...snapshot.island, growth: { ...snapshot.island.growth, level } };
    const L = layoutIsland(island, options);
    const q = evaluateIslandQuality(island, L, null, { checkWalk: true, blocks, assets, bp, qualityProfile });
    out.push({
      level, pass: q.pass, onRoad: q.onRoad, overlaps: q.overlaps, emptyRatio: Math.round(q.emptyRatio * 1000) / 1000,
      homes: q.homes, expectedHomes: q.expectedHomes, walkIssues: q.walkIssues, genericBlocks: q.genericBlocks,
      ...(q.templateMode ? { templatePlaced: q.templatePlaced, templateExpected: q.templateExpected } : {}),
      shape: q.shape,
    });
    if (q.modelSummary?.length) modelSummary = q.modelSummary;
    if (q.islandRadiusMm) islandRadiusMm = q.islandRadiusMm;
    if (q.maxBuildingMm > maxBuildingMm) maxBuildingMm = q.maxBuildingMm;
    if (q.maxCustomHeightMm > maxCustomHeightMm) maxCustomHeightMm = q.maxCustomHeightMm;
    if (q.maxHeightRatio > maxHeightRatio) maxHeightRatio = q.maxHeightRatio;
    if (q.onRoad) {
      const details = q.onRoadDetails.slice(0, 3).join("；");
      sayError(level, `${q.onRoad} 栋楼压在路上（${details}）`);
    }
    if (q.overlaps) {
      const details = q.overlapDetails.slice(0, 3).map((s) => s.replace(" <> ", " 和 ")).join("；");
      sayError(level, `${q.overlaps} 处楼互相重叠（${details}）`);
    }
    if (q.templateMode && q.templateRatio < 0.95) sayError(level, `模板里的楼只放下了 ${q.templatePlaced}/${q.templateExpected}`);
    if (q.emptyRatio > 0.15) sayError(level, `空地约 ${Math.round(q.emptyRatio * 100)}%（内置预设不超过 15%）`);
    if (!q.homesOk) sayError(level, `住宅 ${q.homes} 栋，应有 ${q.expectedHomes} 栋（每栋都要放得下）`);
    if (q.walkIssues) sayError(level, `${q.walkIssues} 处人走不到（如 ${String(q.walkDetails[0]).replace(/: unreachable$/, "：没有路").replace(/: blocked \((.*)\)$/, "：被挡住（$1）")}）`);
    if (q.genericBlocks) sayError(level, `${q.genericBlocks} 个占位方块（模型不存在或没加载好）`);
    for (const w of q.warnings ?? []) {
      if (seenWarnings.has(w)) continue;
      seenWarnings.add(w);
      warnings.push(w);
    }
  }
  return {
    levels: out, errors, warnings, problems: errors, modelSummary,
    islandRadiusMm, maxBuildingMm, maxCustomHeightMm, maxHeightRatio, qualityProfile,
    pass: out.every((l) => l.pass),
  };
}

function collectDiffItems(L) {
  const map = new Map();
  if (!L) return map;
  const r3 = (v) => Math.round((Number.isFinite(v) ? v : 0) * 1000) / 1000;
  for (const h of L.houses ?? []) {
    const key = h.lotKey ? `home:${h.lotKey}` : `home:${h.i}`;
    map.set(key, {
      key, kind: "house", model: h.custom?.id ?? h.style ?? "home",
      x: r3(h.x), z: r3(h.z), w: r3(h.custom?.w ?? h.w), d: r3(h.custom?.d ?? h.d), h: r3(h.custom?.h ?? 0.04),
    });
  }
  for (let i = 0; i < (L.fillers ?? []).length; i++) {
    const f = L.fillers[i];
    const key = f.lotKey ? `lot:${f.lotKey}` : `filler:${f.id ?? i}@${r3(f.x)},${r3(f.z)}`;
    map.set(key, {
      key, kind: f.anchor ? "anchor" : "filler", model: f.id ?? "filler",
      x: r3(f.x), z: r3(f.z), w: r3(f.w), d: r3(f.d), h: r3(f.h ?? 0.04),
      ...(f.reason ? { reason: f.reason } : {}),
    });
  }
  for (let i = 0; i < (L.cityTowers ?? []).length; i++) {
    const t = L.cityTowers[i];
    const key = t.lotKey ? `tower:${t.lotKey}` : `tower:${i}`;
    map.set(key, {
      key, kind: "cityTower", model: `cityTower:${t.tower ?? "slab"}`,
      x: r3(t.x), z: r3(t.z), w: r3(t.w), d: r3(t.d), h: r3(t.h ?? 0.1),
    });
  }
  for (let i = 0; i < (L.extraLots ?? []).length; i++) {
    const e = L.extraLots[i];
    const key = e.placementIndex != null ? `placement:${e.placementIndex}` : (e.id ?? `placement:${i}`);
    map.set(key, {
      key, kind: "placement", model: e.asset ?? e.builtin ?? e.id ?? "placement",
      x: r3(e.x), z: r3(e.z), w: r3(e.w), d: r3(e.d), h: r3(e.h ?? 0.024),
    });
  }
  return map;
}

/** Compare two island layouts by stable key/position and summarize added/removed/moved/changed buildings. */
export function computeMapDiff(prevLayout, nextLayout, _opts = {}) {
  const prev = collectDiffItems(prevLayout);
  const next = collectDiffItems(nextLayout);
  const added = [], removed = [], moved = [], changed = [];

  for (const [key, item] of next.entries()) {
    const old = prev.get(key);
    if (!old) {
      added.push({ key, kind: item.kind, model: item.model, x: item.x, z: item.z, ...(item.reason ? { reason: item.reason } : {}) });
      continue;
    }
    const dist = Math.hypot(item.x - old.x, item.z - old.z);
    if (dist > 0.002) {
      moved.push({ key, kind: item.kind, model: item.model, from: [old.x, old.z], to: [item.x, item.z], distMm: Math.round(dist * 1000) });
    }
    if (item.model !== old.model || Math.abs(item.w - old.w) > 0.002 || Math.abs(item.d - old.d) > 0.002 || Math.abs(item.h - old.h) > 0.002) {
      changed.push({ key, kind: item.kind, fromModel: old.model, toModel: item.model, x: item.x, z: item.z });
    }
  }
  for (const [key, old] of prev.entries()) {
    if (!next.has(key)) {
      removed.push({ key, kind: old.kind, model: old.model, x: old.x, z: old.z });
    }
  }

  const parts = [];
  if (added.length) parts.push(`新增 ${added.length} 座`);
  if (removed.length) parts.push(`移除 ${removed.length} 座`);
  if (moved.length) parts.push(`移动 ${moved.length} 座`);
  if (changed.length) parts.push(`变更 ${changed.length} 座`);
  if (!parts.length) return { added, removed, moved, changed, summary: "布局无建筑变化" };
  const samples = [
    ...added.slice(0, 2).map((x) => `+${x.key}(${x.model})`),
    ...changed.slice(0, 2).map((x) => `~${x.key}(${x.fromModel}→${x.toModel})`),
    ...removed.slice(0, 2).map((x) => `-${x.key}(${x.model})`),
    ...moved.slice(0, 2).map((x) => `⇄${x.key}(${x.distMm}mm)`),
  ].slice(0, 3);
  return {
    added, removed, moved, changed,
    summary: `${parts.join("，")}${samples.length ? `（如 ${samples.join("、")}）` : ""}`,
  };
}

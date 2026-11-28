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
  const out = [], problems = [], warnings = [];
  const seenWarnings = new Set();
  let modelSummary = [];
  let islandRadiusMm = 0, maxBuildingMm = 0, maxCustomHeightMm = 0, maxHeightRatio = 0;
  const say = (level, text) => { if (problems.length < MAX_PROBLEMS) problems.push(`${level} 级：${text}`); };
  const blocks = options?.blocks ?? null;
  const assets = snapshot?.assets ?? options?.assets ?? null;
  const bp = options?.bp ?? null;

  for (const level of levels) {
    const island = { ...snapshot.island, growth: { ...snapshot.island.growth, level } };
    const L = layoutIsland(island, options);
    const q = evaluateIslandQuality(island, L, null, { checkWalk: true, blocks, assets, bp });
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
      say(level, `${q.onRoad} 栋楼压在路上（${details}）`);
    }
    if (q.overlaps) {
      const details = q.overlapDetails.slice(0, 3).map((s) => s.replace(" <> ", " 和 ")).join("；");
      say(level, `${q.overlaps} 处楼互相重叠（${details}）`);
    }
    if (q.templateMode && q.templateRatio < 0.95) say(level, `模板里的楼只放下了 ${q.templatePlaced}/${q.templateExpected}`);
    if (q.emptyRatio > 0.15) say(level, `空地约 ${Math.round(q.emptyRatio * 100)}%（内置预设不超过 15%）`);
    if (!q.homesOk) say(level, `住宅 ${q.homes} 栋，应有 ${q.expectedHomes} 栋（每栋都要放得下）`);
    if (q.walkIssues) say(level, `${q.walkIssues} 处人走不到（如 ${String(q.walkDetails[0]).replace(/: unreachable$/, "：没有路").replace(/: blocked \((.*)\)$/, "：被挡住（$1）")}）`);
    if (q.genericBlocks) say(level, `${q.genericBlocks} 个占位方块（模型不存在或没加载好）`);
    for (const w of q.warnings ?? []) {
      if (seenWarnings.has(w)) continue;
      seenWarnings.add(w);
      warnings.push(w);
      say(level, w);
    }
  }
  return {
    levels: out, problems, warnings, modelSummary,
    islandRadiusMm, maxBuildingMm, maxCustomHeightMm, maxHeightRatio,
    pass: out.every((l) => l.pass),
  };
}

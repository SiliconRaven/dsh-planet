/**
 * Preset quality-gate suite (#35):
 * Verifies ALL 12 presets × 4 sizes (1.0 / 1.6 / 2.2 / 2.8) × 3 levels (1 / 3 / 6) × 2 seeds = 288 islands:
 *   1. Zero buildings overlapping streets (dist to street centerline >= half street width)
 *   2. Zero building-to-building overlaps
 *   3. Template styles place >= 95% of template-listed models (any skip has an explicit reason)
 *   4. Empty land <= 15% (excluding designed plazas, parks, yards)
 *   5. Exact home count matches conversation count
 *   6. Full walkability (doors, dock, stations, leisure have spotProblem === null & reachable)
 *   7. Growth stability lv1 -> lv3 -> lv6 (existing homes & buildings never drift)
 *   8. Zero generic fallback blocks or placeholders
 *   9. Silhouette shape follows preset.shape
 *  10. Template styles scale paving with level (lv1 stays natural grass; lv6 expands paving)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESETS } from "../src/shared/styles.js";
import { layoutIsland } from "../src/scene/islands.js";
import {
  QUALITY_LEVELS,
  QUALITY_SEEDS,
  QUALITY_SIZES,
  evaluateIslandQuality,
  makePresetIsland,
} from "../src/scene/presetQuality.js";

test("preset quality gate: all 12 presets × 4 sizes × 3 levels × 2 seeds pass every layout & growth invariant", () => {
  assert.equal(PRESETS.length, 12, "all 12 presets present");

  const failures = [];
  let checked = 0;

  for (const preset of PRESETS) {
    for (const size of QUALITY_SIZES) {
      for (const seed of QUALITY_SEEDS) {
        const byLevel = new Map();

        for (const level of QUALITY_LEVELS) {
          const isl = makePresetIsland(preset, { size, level, seed });
          const L = layoutIsland(isl);
          const q = evaluateIslandQuality(isl, L, preset, { checkWalk: true });
          byLevel.set(level, { isl, L, q });
          checked++;

          const tag = `${preset.id} s=${size} lv=${level} sd=${seed}`;
          if (!q.shapeOk) failures.push(`${tag}: shape ${q.shape} !== ${preset.shape}`);
          if (q.onRoad > 0) failures.push(`${tag}: onRoad=${q.onRoad} (${q.onRoadDetails.slice(0, 3).join(", ")})`);
          if (q.overlaps > 0) failures.push(`${tag}: overlaps=${q.overlaps} (${q.overlapDetails.slice(0, 3).join(", ")})`);
          if (q.templateMode && q.templateExpected > 0 && q.templateRatio < 0.95) {
            failures.push(`${tag}: templateRatio=${(q.templateRatio * 100).toFixed(1)}% (${q.templatePlaced}/${q.templateExpected}) skipped=${JSON.stringify(q.templateSkipped)}`);
          }
          if (q.templateMode && q.templateSkipped.some((s) => !s.reason)) {
            failures.push(`${tag}: template skip missing reason`);
          }
          if (q.emptyRatio > 0.15) failures.push(`${tag}: emptyRatio=${(q.emptyRatio * 100).toFixed(1)}% > 15%`);
          if (!q.homesOk) failures.push(`${tag}: homes=${q.homes} !== ${q.expectedHomes}`);
          if (q.walkIssues > 0) failures.push(`${tag}: walkIssues=${q.walkIssues} (${q.walkDetails.slice(0, 2).join(", ")})`);
          if (q.genericBlocks > 0) failures.push(`${tag}: genericBlocks=${q.genericBlocks}`);
        }

        // Growth stability: lv1 -> lv3 -> lv6 keeps homes and earlier buildings fixed in place
        const L1 = byLevel.get(1).L;
        const L3 = byLevel.get(3).L;
        const L6 = byLevel.get(6).L;
        const gTag = `${preset.id} s=${size} sd=${seed}`;

        for (const [lv, cur] of [[3, L3], [6, L6]]) {
          for (let i = 0; i < L1.houses.length; i++) {
            const h0 = L1.houses[i], h1 = cur.houses[i];
            if (!h1 || Math.hypot(h1.x - h0.x, h1.z - h0.z) > 1e-6) {
              failures.push(`${gTag}: home ${i} drifted lv1->lv${lv}`);
            }
          }
        }

        for (const [prevLv, prev, curLv, cur] of [[1, L1, 3, L3], [3, L3, 6, L6]]) {
          const curMap = new Map(cur.fillers.filter((f) => f.lotKey).map((f) => [f.lotKey, f]));
          for (const f0 of prev.fillers) {
            if (!f0.lotKey) continue;
            const f1 = curMap.get(f0.lotKey);
            if (!f1 || Math.hypot(f1.x - f0.x, f1.z - f0.z) > 1e-6) {
              failures.push(`${gTag}: filler ${f0.id}(${f0.lotKey}) drifted lv${prevLv}->lv${curLv}`);
            }
          }
        }

        // Low-level paving check for template styles: lv1 stays natural grass, lv6 expands paved area
        if (L1.templateMode) {
          const q1 = byLevel.get(1).q;
          const q6 = byLevel.get(6).q;
          if (L1.effectiveGround !== "grass") {
            failures.push(`${gTag}: lv1 effectiveGround=${L1.effectiveGround} should be grass`);
          }
          if (q6.pavedArea <= q1.pavedArea * 1.15) {
            failures.push(`${gTag}: lv6 pavedArea (${q6.pavedArea.toFixed(4)}) should significantly exceed lv1 (${q1.pavedArea.toFixed(4)})`);
          }
        }
      }
    }
  }

  assert.equal(checked, 12 * 4 * 3 * 2, "checked all 288 preset islands");
  assert.deepEqual(failures, [], `preset quality-gate failures (${failures.length}):\n${failures.slice(0, 30).join("\n")}`);
});

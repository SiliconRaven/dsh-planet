// The 自定义 panel's names and defaults (client/planNames.js) match the scene's registries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COAST_NAMES, COAST_OF_STYLE, FILLER_NAMES, LEISURE_NAMES, PLAN_NAMES, PLAN_OF_STYLE, SHAPE_NAMES, TRANSIT_STATION_NAMES, VEHICLE_NAMES } from "../src/client/planNames.js";
import { SILHOUETTES } from "../src/scene/terrain.js";
import { BP_SHAPES } from "../lib/host-blueprints.js";
import { COAST_IDS, FILLER_IDS, LEISURE_IDS, PLAN_IDS, STATION_IDS, VEHICLE_IDS } from "../src/scene/registryIds.js";
import { PLAN_OF } from "../src/scene/plan.js";
import { COAST_OF_LOOK } from "../src/scene/coast.js";
import { HOUSE_STYLES } from "../src/shared/styles.js";

test("plans and coasts: every id named, each style's default the scene's", () => {
  assert.deepEqual(Object.keys(PLAN_NAMES).sort(), [...PLAN_IDS].sort());
  assert.deepEqual(Object.keys(COAST_NAMES).sort(), [...COAST_IDS].sort());
  for (const s of Object.keys(HOUSE_STYLES)) {
    assert.equal(PLAN_OF_STYLE[s], PLAN_OF[s] ?? "organic", `${s} plan`);
    assert.equal(COAST_OF_STYLE[s], COAST_OF_LOOK[s] ?? "beach", `${s} coast`);
  }
});

test("island silhouettes: the scene's, named for the panel, known to the host", () => {
  assert.deepEqual(Object.keys(SHAPE_NAMES), [...SILHOUETTES]);
  assert.deepEqual(BP_SHAPES, ["auto", ...SILHOUETTES]);
});

test("every building and leisure place of every style has a name", () => {
  for (const [look, ids] of Object.entries(FILLER_IDS)) for (const id of ids) assert.ok(FILLER_NAMES[id], `${look}: ${id}`);
  for (const [look, ids] of Object.entries(LEISURE_IDS)) for (const id of ids) assert.ok(LEISURE_NAMES[id], `${look}: ${id}`);
});

test("every transit mode and stop kind has a Chinese display name", () => {
  for (const [ids, names] of [[VEHICLE_IDS, VEHICLE_NAMES], [STATION_IDS, TRANSIT_STATION_NAMES]]) {
    assert.deepEqual(Object.keys(names).sort(), [...ids].sort());
    for (const id of ids) assert.match(names[id], /\p{Script=Han}/u, id);
  }
});

// An island outline an AI designs (blueprint plan.shape as an object, decision 154).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CUSTOM_SHAPE_LIMITS, islandShape, normCustomShape } from "../src/scene/terrain.js";
import { readBlueprint } from "../src/scene/islands.js";
import { BP_SHAPE_LIMITS, validateBlueprint } from "../lib/host-blueprints.js";

const edges = (silhouette, n = 24) => {
  const s = islandShape({ id: "x", seed: 5, rN: 0.32, R: 1.3, terrain: "plain", size: 1.8, level: 4, dockA: 0, silhouette });
  return { s, k: Array.from({ length: n }, (_, i) => s.edge((i / n) * Math.PI * 2) / s.maxEdge) };
};

test("custom outline: the host checks it with the same ranges the scene draws it with", () => {
  assert.equal(BP_SHAPE_LIMITS.blobs, CUSTOM_SHAPE_LIMITS.blobs);
  for (const k of ["d", "r", "depth", "width"]) assert.deepEqual(BP_SHAPE_LIMITS[k], CUSTOM_SHAPE_LIMITS[k], k);
  const raw = { blobs: [{ a: 0, d: 0.3, ra: 0.7, rb: 0.5 }, { a: 180, d: 2, ra: 3, rb: 0.3, t: 200 }], bay: { a: 90, depth: 0.9, width: 40 }, coast: "ragged" };
  const r = validateBlueprint("ws:x", { v: 2, plan: { shape: raw } }, null, null);
  assert.equal(r.ok, true);
  const host = r.normalized.plan.shape;
  assert.deepEqual(host.blobs[1], { a: 180, d: 0.85, ra: 1, rb: 0.3, t: 200 });
  assert.equal(host.bay.depth, 0.35);
  assert.ok(r.warnings.some((w) => /blobs\[1\]\.d was clamped/.test(w)));
  // the scene reads what the host kept, the same
  const scene = normCustomShape(host);
  assert.deepEqual(scene.blobs.map((b) => [b.d, b.ra, b.rb]), host.blobs.map((b) => [b.d, b.ra, b.rb]));
  assert.equal(scene.coast, "ragged");
  // nonsense is refused, built-in names still work
  assert.equal(validateBlueprint("ws:x", { v: 2, plan: { shape: { blobs: [] } } }, null, null).ok, false);
  assert.equal(validateBlueprint("ws:x", { v: 2, plan: { shape: 7 } }, null, null).ok, false);
  assert.equal(validateBlueprint("ws:x", { v: 2, plan: { shape: "kidney" } }, null, null).normalized.plan.shape, "kidney");
});

test("custom outline: drawn like the built-in silhouettes — a bay bites in, a tail reaches out", () => {
  const round = edges("round").k;
  assert.ok(Math.max(...round) - Math.min(...round) < 0.06, "round stays round");
  // a bay opposite the dock (180°): the coast there well in from the rest
  const { s, k } = edges({ blobs: [{ a: 0, d: 0.08, ra: 1, rb: 0.9 }], bay: { a: 180, depth: 0.35, width: 30 } });
  assert.equal(s.silhouette, "custom");
  assert.ok(k[12] < 0.65 && Math.max(k[0], k[1], k[23]) > 0.9, k.map((v) => v.toFixed(2)).join(" "));
  // a hooked tail out at ~195°: the farthest reach
  const tail = edges({ blobs: [{ a: 0, d: 0.1, ra: 0.66, rb: 0.6, t: 90 }, { a: 160, d: 0.55, ra: 0.24, rb: 0.24 }, { a: 175, d: 0.7, ra: 0.2, rb: 0.2 }, { a: 195, d: 0.83, ra: 0.17, rb: 0.17 }] }).k;
  const far = tail.indexOf(Math.max(...tail));
  assert.ok(far >= 12 && far <= 14, `farthest at ${far * 15}°`);
  // never in on the plaza: the coast floor holds
  assert.ok(tail.every((v) => v >= 0.39));
  // no blobs: the seed's own silhouette
  assert.equal(normCustomShape({ blobs: [] }), null);
  assert.notEqual(edges({ blobs: [] }).s.silhouette, "custom");
});

test("custom outline: the blueprint reader passes it to the layout", () => {
  const B = readBlueprint({ v: 2, plan: { shape: { blobs: [{ a: 30, d: 0.2, ra: 0.8, rb: 0.6 }], head: 90 } } });
  assert.deepEqual(B.shape, { blobs: [{ a: 30, d: 0.2, ra: 0.8, rb: 0.6 }], head: 90 });
  assert.equal(readBlueprint({ v: 2, plan: { shape: "oval" } }).shape, "oval");
  assert.equal(readBlueprint({ v: 2, plan: { shape: "auto" } }).shape, null);
});

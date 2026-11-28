// 省电: how much of the planet the conversation windows hide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COVERED_AT, coverage } from "../src/client/power.js";

test("coverage: none, half, maximized, minimized ones ignored, a dock counts", () => {
  assert.equal(coverage([], 1000, 600), 0);
  assert.equal(coverage(null, 0, 0), 0);
  const half = coverage([{ rect: { x: 500, y: 0, w: 500, h: 600 } }], 1000, 600);
  assert.ok(Math.abs(half - 0.5) < 0.05, `half: ${half}`);
  assert.equal(coverage([{ max: true, rect: null }], 1000, 600), 1);
  assert.equal(coverage([{ min: true, max: true, rect: null }], 1000, 600), 0);
  const both = coverage([{ rect: { x: 0, y: 0, w: 520, h: 600 } }, { rect: { x: 480, y: 0, w: 520, h: 600 } }], 1000, 600);
  assert.ok(both >= COVERED_AT, `two side by side cover it: ${both}`);
  assert.ok(Math.abs(coverage([], 1000, 600, 400) - 0.4) < 0.05);
});

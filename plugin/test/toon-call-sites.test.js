// The world shader's heavy functions are called from one place each. D3D's shader compiler (Chrome and
// DSH on Windows) copies a function into every place it is called: with aPave called from three places
// the world program took ~8 s to compile per variant, and the page froze on the first close-up
// (tools/perf, 2026-11-28). Another call site means another copy: give it the existing call's result.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/scene/toon.js", import.meta.url), "utf8");
const calls = (name) => (src.match(new RegExp(`\\b${name}\\(`, "g")) ?? []).length - (src.match(new RegExp(`(vec3|float) ${name}\\(`, "g")) ?? []).length;

test("toon shader: the paving, grass, Voronoi and fbm functions keep one call site each", () => {
  assert.equal(calls("aPave"), 1, "aPave");
  assert.equal(calls("aGrassPaint"), 1, "aGrassPaint");
  assert.equal(calls("aVoronoi"), 1, "aVoronoi");
  // (two in aPave: dirt mixes two fbm patches; one in the grass)
  assert.ok(calls("aFbm") <= 3, `aFbm: ${calls("aFbm")}`);
});

test("sky: the lite cloud loop takes no derivative, and the sky is drawn last behind everything opaque", () => {
  // (a derivative inside a branch or loop makes D3D's compiler run all of it for every pixel: tools/perf, 2026-11-28)
  const lite = src.slice(src.indexOf("// (only in the band of elevations the clouds cover"), src.indexOf("#else", src.indexOf("// (only in the band of elevations the clouds cover")));
  assert.ok(lite.length > 100, "the lite cloud loop is there");
  assert.doesNotMatch(lite.replace(/\/\/.*$/gm, ""), /fwidth|dFdx|dFdy/);
  assert.match(src, /gl_Position = p\.xyww;/, "the sky on the far plane");
  assert.match(src, /uniforms: u, side: BackSide, depthWrite: false, depthTest: true,/, "the sky depth-tested");
  const sky = readFileSync(new URL("../src/scene/sky.js", import.meta.url), "utf8");
  assert.match(sky, /dome\.renderOrder = 10000;/, "the sky after the opaque objects");
});

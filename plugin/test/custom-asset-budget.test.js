import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Color } from "three";
import { blocksToGeometry } from "../src/scene/customAssets.js";

const tone = "#485b90", window = "#5092c0", glow = "#ffba40";

function spheres(count, material = () => ["toon", tone]) {
  return { parts: Array.from({ length: count }, (_, i) => {
    const [mat, color] = material(i);
    return { shape: "sphere", size: [8, 6, 4], pos: [(i % 20) * 10, 3, Math.floor(i / 20) * 6], mat, color };
  }) };
}

function meshBounds(asset) {
  const bounds = new Box3();
  for (const geometry of [asset.toon, asset.glass]) {
    if (!geometry) continue;
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox);
  }
  return bounds;
}

function assertBounds(asset, sourceCount) {
  const lastRow = Math.floor((sourceCount - 1) / 20);
  assert.deepEqual(asset.footprint, { w: 198, d: lastRow * 6 + 4, h: 6 });
  const bounds = meshBounds(asset);
  assert.deepEqual(bounds.min.toArray(), [-4, 0, -2]);
  assert.deepEqual(bounds.max.toArray(), [194, 6, lastRow * 6 + 2]);
}

function assertColor(attribute, index, hex) {
  const expected = new Color(hex);
  assert(Math.abs(attribute.getX(index) - expected.r) < 1e-6);
  assert(Math.abs(attribute.getY(index) - expected.g) < 1e-6);
  assert(Math.abs(attribute.getZ(index) - expected.b) < 1e-6);
}

test("custom geometry just below 20k preserves its triangles and unshifted bounds", () => {
  const count = 119;
  const asset = blocksToGeometry(spheres(count));
  assert(asset.ok, asset.error);
  try {
    assert.equal(asset.quality, "full");
    assert.equal(asset.sourceTriangles, count * 168);
    assert.equal(asset.triangles, asset.sourceTriangles);
    assertBounds(asset, count);
  } finally {
    asset.toon?.dispose();
    asset.glass?.dispose();
  }
});

test("budget reduces a mixed model with true colour and separate glass and glow", () => {
  const count = 130;
  const palette = [["toon", tone], ["glass", window], ["glow", glow]];
  const asset = blocksToGeometry(spheres(count, (i) => palette[i % palette.length]));
  assert(asset.ok, asset.error);
  try {
    assert.equal(asset.quality, "simplified");
    assert.equal(asset.sourceTriangles, count * 168);
    assert(asset.triangles > 12 && asset.triangles <= 20_000);
    assertBounds(asset, count);
    assertColor(asset.toon.attributes.color, 0, tone);
    const { aLit, color, uv, position } = asset.glass.attributes;
    assert.equal(uv.count, position.count);
    assert.equal(aLit.count, position.count);
    const litValues = Array.from(aLit.array);
    assert.deepEqual(new Set(litValues), new Set([0, 4]));
    assertColor(color, litValues.indexOf(0), window);
    assertColor(color, litValues.indexOf(4), glow);
  } finally {
    asset.toon?.dispose();
    asset.glass?.dispose();
  }
});

test("near-ceiling simplification remains bounded and over-ceiling assets use their dominant colour box", () => {
  const start = performance.now();
  const near = blocksToGeometry(spheres(357));
  const over = blocksToGeometry(spheres(358, (i) => i < 30 ? ["glass", window] : ["toon", tone]));
  assert(near.ok, near.error);
  assert(over.ok, over.error);
  try {
    assert(performance.now() - start < 5_000, "bounded work on the rendering thread");
    assert.equal(near.sourceTriangles, 357 * 168);
    assert(near.triangles < near.sourceTriangles && near.triangles <= 60_000);
    assertBounds(near, 357);
    assert.equal(over.sourceTriangles, 358 * 168);
    assert.equal(over.quality, "bounds");
    assert.equal(over.triangles, 12);
    assertBounds(over, 358);
    assertColor(over.toon.attributes.color, 0, tone);
  } finally {
    for (const asset of [near, over]) {
      asset.toon?.dispose();
      asset.glass?.dispose();
    }
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAT } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { makeBend } from "../src/scene/bend.js";
import { blocksToGeometry, loadGlbAsset, assetFootprint, emitAsset } from "../src/scene/customAssets.js";

test("blocks keep model millimetres, XYZ transforms and the island's two material streams", () => {
  const shapes = ["box", "cyl", "cone", "sphere"];
  for (const [i, shape] of shapes.entries()) {
    const asset = blocksToGeometry({ parts: [{ shape, size: [2, 4, 8], pos: [12, 13, 14], rot: [0, Math.PI / 2, 0], color: "#55aa33" }] });
    assert(asset.ok, asset.error);
    assert.equal(asset.triangles, [12, 48, 24, 168][i]);
    assert.equal(asset.glass, null);
    assert.equal(asset.toon.getAttribute("aMat").getX(0), MAT.wall);
    assert.deepEqual(assetFootprint(asset), { w: 8, d: 2, h: 4 });
    asset.toon.computeBoundingBox();
    assert.deepEqual(asset.toon.boundingBox.min.toArray(), [8, 11, 13]);
  }
  const asset = blocksToGeometry({
    parts: [
      { shape: "cyl", size: [2, 3, 2], mat: "glass" },
      { shape: "sphere", size: [2, 3, 2], mat: "glow", pos: [0, 3, 0] },
    ]
  });
  assert.equal(asset.toon, null);
  assert.deepEqual([...new Set(asset.glass.attributes.aLit.array)], [0, 4]);
  assert(asset.glass.index && asset.glass.attributes.uv);
  assert.deepEqual(assetFootprint({ size: [11, 22, 33] }), { w: 11, d: 33, h: 22 });
});

test("invalid inputs have a visible placeholder, suitable for both batches", async () => {
  for (const model of [null, {}, { parts: [] }, { parts: [{ shape: "box", size: [-1, 1, 1] }] },
    { parts: [{ shape: "sphere", size: [1, 1, 1], pos: [0, NaN, 0] }] },
    { parts: [{ shape: "cone", size: [1, 1, 1], rot: [0, 0, Infinity] }] }]) {
    const asset = blocksToGeometry(model);
    assert.equal(asset.ok, false);
    assert.equal(asset.quality, "placeholder");
    assert(asset.toon?.index.count && asset.glass?.index.count && asset.error);
    assert(asset.placeholderOpacity > 0 && asset.placeholderOpacity < 1);
  }
  const failed = await loadGlbAsset("failed-fetch", { fetchImpl: () => { throw Error("test failure"); } });
  assert.equal(failed.quality, "placeholder");
  assert.match(failed.error, /test failure/);
  assert.equal((await loadGlbAsset(null)).ok, false);
});

test("simultaneous and later reads share the immutable GLB URL template", async () => {
  const bytes = await readFile(new URL("../packs/whale-maid/model.glb", import.meta.url));
  let count = 0;
  const url = "test-cached-maid", fetchImpl = async () => {
    count++;
    return new Response(bytes);
  };
  const [a, b] = await Promise.all([loadGlbAsset(url, { fetchImpl }), loadGlbAsset(url, { fetchImpl })]);
  assert(a.ok, a.error);
  assert.equal(a, b);
  assert.equal(a, await loadGlbAsset(url, { fetchImpl }));
  assert.equal(count, 1);
  assert.equal(a.triangles, 7604);
  assert.equal(a.quality, "full");
});

test("one ten-second deadline covers a transport that ignores abort", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 100000 });
  let signal, release;
  const held = new Promise(resolve => { release = resolve; });
  const loaded = loadGlbAsset("test-timeout", {
    fetchImpl: (_, { signal: s }) => {
      signal = s;
      return held;
    }
  });
  t.mock.timers.tick(10000);
  const result = await loaded;
  assert.equal(result.ok, false);
  assert.match(result.error, /超时/);
  assert(signal.aborted);
  release(new Response(null, { status: 503 }));
});

test("island emission uses at most twelve owned colour/material groups and preserves the template", () => {
  const parts = Array.from({ length: 32 }, (_, i) => ({
    shape: "box", size: [1, 2, 3], pos: [i * 2, 1, 0], color: "#" + ((i * 929141) % 0xffffff).toString(16).padStart(6, "0"),
    mat: i % 5 === 0 ? "glow" : i % 5 === 1 ? "glass" : "toon",
  }));
  const source = blocksToGeometry({ parts });
  const original = source.toon.attributes.position.array.slice();
  function emit() {
    const calls = [];
    let tris = 0;
    const receive = (g, c, mat) => {
      assert(Number.isInteger(c));
      assert(g.index && g.attributes.normal);
      calls.push([c, mat, g.attributes.position.getX(0)]);
      tris += g.index.count / 3;
      g.translate(750, 0, 0);
      g.dispose();
    };
    const status = emitAsset(source, (g, c, m, uv, opt) => {
      assert.equal(uv, null);
      assert.equal(opt.hull, false);
      receive(g, c, m);
    },
      (g, c, lit) => {
        assert(g.attributes.uv);
        receive(g, c, lit);
      }, { hull: false });
    assert(status.ok && calls.length <= 12 && calls.length >= 3);
    assert.equal(tris, source.triangles);
    assert.deepEqual(new Set(calls.map(c => c[1])), new Set([MAT.wall, 0, 4]));
    return calls;
  }
  assert.deepEqual(emit(), emit());
  assert.deepEqual(source.toon.attributes.position.array, original);
  const malformed = emitAsset(source, () => { throw Error("consumer failure"); }, () => { });
  assert.equal(malformed.ok, false);
});

test("emitted geometry goes through the island kit and bends with its plot", () => {
  const result = blocksToGeometry({
    parts: [
      { shape: "box", size: [12, 18, 9], pos: [0, 9, 0], color: "#c68152" },
      { shape: "box", size: [7, 5, .6], pos: [0, 11, 4.6], color: "#86c8d2", mat: "glow" },
    ]
  });
  const bank = { toon: [], glass: [] }, kit = makeKit(bank);
  const sent = emitAsset(result,
    (g, hex, mat, uv, opt) => kit.part(g.scale(.001, .001, .001), hex, mat, uv, opt),
    (g, hex, lit) => kit.glassGeo(g.scale(.001, .001, .001), {}, hex, lit));
  assert(sent.ok);
  kit.flush(.2, .015, .04, Math.PI / 2);
  const bend = makeBend(1.5);
  for (const [channel, geos] of Object.entries(bank)) {
    assert.equal(geos.length, 1);
    const [g] = geos;
    assert.deepEqual(g.userData.anchor, [.2, .015, .04]);
    if (channel === "glass") assert.equal(g.attributes.aLit.getX(0), 4);
    else assert.equal(g.attributes.aMat.getX(0), MAT.wall);
    const before = g.attributes.position.getY(0);
    bend.geometry(g);
    assert.notEqual(g.attributes.position.getY(0), before);
    assert(g.attributes.position.array.every(Number.isFinite));
    g.dispose();
  }
});

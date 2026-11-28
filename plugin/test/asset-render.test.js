import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksToGeometry, emitAsset } from "../src/scene/customAssets.js";
import { createAssetRenderer } from "../lib/host-asset-render.js";
import { createIslandRenderer } from "../lib/host-island-render.js";

test("blocksToGeometry supports window material (aLit=1) and remaps glass/window UVs away from white glint bands", () => {
  for (const shape of ["box", "cyl", "cone", "sphere"]) {
    const asset = blocksToGeometry({
      parts: [
        { shape, size: [10, 12, 8], pos: [0, 6, 0], color: "#8fb8d8", mat: "glass" },
        { shape, size: [10, 12, 8], pos: [14, 6, 0], color: "#76a8cc", mat: "window" },
        { shape, size: [6, 4, 2], pos: [0, 14, 0], color: "#ff9933", mat: "glow" },
      ],
    });
    assert(asset.ok, `${shape}: ${asset.error}`);
    assert.equal(asset.toon, null);
    const { aLit, uv } = asset.glass.attributes;
    const lits = new Set(aLit.array);
    assert.deepEqual(lits, new Set([0, 1, 4]), `${shape} should contain aLit 0, 1, 4`);

    let glassMinV = Infinity, glassMaxV = -Infinity;
    let winMinV = Infinity, winMaxV = -Infinity;
    for (let i = 0; i < aLit.count; i++) {
      const lit = aLit.getX(i);
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (lit === 0 || lit === 1) {
        assert(u >= 0.079 && u <= 0.281, `${shape} u=${u} out of sash range`);
        assert(v >= 0.179 && v <= 0.521, `${shape} v=${v} out of sash range`);
        const s = u * 0.8 + v;
        assert(s < 0.85, `${shape} s=${s} must stay below glint band 0.85`);
        if (lit === 0) { glassMinV = Math.min(glassMinV, v); glassMaxV = Math.max(glassMaxV, v); }
        if (lit === 1) { winMinV = Math.min(winMinV, v); winMaxV = Math.max(winMaxV, v); }
      }
    }
    assert(glassMaxV - glassMinV > 0.1, `${shape} glass preserves vertical UV gradient`);
    assert(winMaxV - winMinV > 0.1, `${shape} window preserves vertical UV gradient`);
    asset.glass.dispose();
  }

  // emitAsset keeps glass (0), window (1), and glow (4) in separate groups
  const mixed = blocksToGeometry({
    parts: [
      { shape: "box", size: [12, 12, 12], pos: [0, 6, 0], color: "#c0b090", mat: "toon" },
      { shape: "box", size: [4, 4, 1], pos: [-3, 6, 6.2], color: "#6898b8", mat: "glass" },
      { shape: "box", size: [4, 4, 1], pos: [3, 6, 6.2], color: "#72a6cc", mat: "window" },
      { shape: "box", size: [6, 2, 1], pos: [0, 11, 6.2], color: "#00f0ff", mat: "glow" },
    ],
  });
  const glassLits = [];
  const emitted = emitAsset(
    mixed,
    (g) => g.dispose(),
    (g, _hex, lit) => {
      glassLits.push(lit);
      if (lit === 0 || lit === 1) {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
          assert(uv.getX(i) * 0.8 + uv.getY(i) < 0.85);
        }
      }
      g.dispose();
    },
  );
  assert(emitted.ok);
  assert.deepEqual(new Set(glassLits), new Set([0, 1, 4]));
  mixed.toon.dispose();
  mixed.glass.dispose();

  // Unknown material still fails cleanly to placeholder
  const bad = blocksToGeometry({ parts: [{ shape: "box", size: [10, 10, 10], mat: "metal" }] });
  assert.equal(bad.ok, false);
  assert.equal(bad.quality, "placeholder");
});

test("createAssetRenderer serves isolated asset capture page, forwards personHeight/signal, and cleans up", async () => {
  const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const modelJson = JSON.stringify({ parts: [{ shape: "box", size: [20, 40, 20], pos: [0, 20, 0], color: "#cc8866" }] });
  const controller = new AbortController();
  let capturedUrl = null;
  let capturedSignal = null;
  let readId = null;

  const renderAsset = createAssetRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async (id) => {
      readId = id;
      return { asset: { id, name: "测试塔", type: "blocks" }, bytes: Buffer.from(modelJson) };
    },
    capture: async (origin, opts) => {
      capturedUrl = origin;
      capturedSignal = opts?.signal;
      assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+\/[^/]+\/$/);
      const htmlRes = await fetch(origin);
      assert.equal(htmlRes.status, 200);
      assert.match(await htmlRes.text(), /renderAssetSheet/);

      const dataRes = await fetch(origin + "data");
      assert.equal(dataRes.status, 200);
      const data = await dataRes.json();
      assert.equal(data.asset.id, "asset-test-1");
      assert.equal(data.asset.name, "测试塔");
      assert.equal(data.asset.type, "blocks");
      assert.equal(data.personHeight, 0.042);

      const modelRes = await fetch(new URL(data.asset.url, origin));
      assert.equal(modelRes.status, 200);
      assert.match(modelRes.headers.get("content-type"), /application\/json/);
      assert.equal(await modelRes.text(), modelJson);

      const bundleRes = await fetch(origin + "client.three.js");
      assert.equal(bundleRes.status, 200);

      assert.equal((await fetch(origin + "unknown")).status, 404);
      assert.equal((await fetch(origin + "data", { method: "POST" })).status, 404);
      assert.equal((await fetch(new URL("/data", origin))).status, 404);
      return pngStub;
    },
  });

  const result = await renderAsset(
    { id: "asset-test-1", name: "测试塔", type: "blocks", size: [20, 40, 20] },
    { personHeight: 0.042, signal: controller.signal },
  );
  assert.equal(readId, "asset-test-1");
  assert.equal(capturedSignal, controller.signal);
  assert.deepEqual(result, pngStub);
  // Server must be closed after render completes
  await assert.rejects(() => fetch(capturedUrl));

  // GLB content-type & default personHeight
  const renderGlb = createAssetRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async (id) => ({ asset: { id, type: "glb" }, bytes: Buffer.from("glTF") }),
    capture: async (origin) => {
      const data = await (await fetch(origin + "data")).json();
      assert.equal(data.personHeight, 0.036);
      assert.equal(data.asset.type, "glb");
      const res = await fetch(new URL(data.asset.url, origin));
      assert.match(res.headers.get("content-type"), /model\/gltf-binary/);
      return pngStub;
    },
  });
  assert.deepEqual(await renderGlb({ id: "asset-glb-1", type: "glb" }), pngStub);
  await assert.rejects(() => renderGlb({}), /缺少模型 ID/);
});

test("createIslandRenderer forwards night, focus, view, and defaults cleanly while staying backward compatible", async () => {
  const seen = [];
  const render = createIslandRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async () => ({ asset: { type: "blocks" }, bytes: Buffer.from("{}") }),
    capture: async (origin, angles, opts) => {
      const data = await (await fetch(origin + "data")).json();
      seen.push({ data, angles, signal: opts?.signal });
      return angles.map((i) => Buffer.from([i]));
    },
  });

  const snapshot = { island: { id: "ws:demo" }, radius: 1.0, personHeight: 0.036, assets: [] };

  // Default call (overview, day, no focus, explicit angles)
  const out0 = await render(snapshot, [0, 1]);
  assert.equal(out0.length, 2);
  assert.equal(seen[0].data.night, false);
  assert.equal(seen[0].data.focus, null);
  assert.equal(seen[0].data.view, "overview");
  assert.deepEqual(seen[0].angles, [0, 1]);

  // Street view + night + focus + omitted angles + AbortSignal
  const ctl = new AbortController();
  const out1 = await render(snapshot, undefined, {
    signal: ctl.signal,
    night: true,
    focus: { x: 0.14, z: -0.09 },
    view: "street",
  });
  assert.equal(out1.length, 3);
  assert.equal(seen[1].data.night, true);
  assert.deepEqual(seen[1].data.focus, { x: 0.14, z: -0.09 });
  assert.equal(seen[1].data.view, "street");
  assert.deepEqual(seen[1].angles, [0, 1, 2]);
  assert.equal(seen[1].signal, ctl.signal);

  // Closeup view + invalid focus falls back to null; invalid view falls back to overview
  await render(snapshot, [0], { view: "closeup", focus: { x: NaN, z: 0 } });
  assert.equal(seen[2].data.view, "closeup");
  assert.equal(seen[2].data.focus, null);

  await render(snapshot, [0], { view: "bogus" });
  assert.equal(seen[3].data.view, "overview");
});

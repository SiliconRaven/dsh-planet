import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksToGeometry, emitAsset } from "../src/scene/customAssets.js";
import { homeLabelHeight } from "../src/scene/index.js";
import { DEFAULT_PERSON_H, makeScale } from "../src/scene/scale.js";
import { createAssetRenderer } from "../lib/host-asset-render.js";
import { SHOT_VIEWPORT, createIslandRenderer, normalizeShot, normalizeShots } from "../lib/host-island-render.js";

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
  assert.equal(seen[3].data.showPeople, true, "showPeople defaults to true");
});

test("homeLabelHeight uses H.custom.h when present and falls back to built-in storey + roof height", () => {
  const S = makeScale(DEFAULT_PERSON_H);
  const builtin = homeLabelHeight({ floors: 2 }, S);
  assert.ok(Math.abs(builtin - (S.storey * 2 + S.house.roof + 0.01)) < 1e-9);

  // Tall custom building (180mm = 0.18 planet units) must place the label above its roof, not mid-facade
  const custom = homeLabelHeight({ floors: 1, custom: { h: 0.18 } }, S);
  assert.ok(Math.abs(custom - 0.19) < 1e-9);
  assert.ok(custom > homeLabelHeight({ floors: 1 }, S) + 0.08);

  // Non-positive or missing custom.h falls back safely
  assert.equal(homeLabelHeight({ floors: 3, custom: { h: 0 } }, S), homeLabelHeight({ floors: 3 }, S));
  assert.equal(homeLabelHeight({ floors: 1, custom: {} }, S), homeLabelHeight({ floors: 1 }, S));
});

test("normalizeShot and normalizeShots handle free point-to-point and polar orbit camera math", () => {
  assert.equal(normalizeShots(null), null);
  assert.equal(normalizeShots([]), null);
  assert.throws(() => normalizeShots("bad"), /数组/);
  assert.throws(() => normalizeShots(Array.from({ length: 7 }, () => ({}))), /最多支持 6/);

  // Free point-to-point mode (island-local mm)
  const free = normalizeShot({
    label: "街道眼高",
    from: [80, 45, 160],
    lookAt: [0, 60, 0],
    hour: 22.5,
    fov: 50,
  }, 0, 12);
  assert.equal(free.label, "街道眼高");
  assert.deepEqual(free.from, [80, 45, 160]);
  assert.deepEqual(free.lookAt, [0, 60, 0]);
  assert.equal(free.hour, 22.5);
  assert.equal(free.fov, 50);
  assert.equal(free.camera.mode, "free");

  // Degenerate from === lookAt gets safely separated
  const degen = normalizeShot({ from: [10, 40, 10], lookAt: [10, 40, 10] }, 1, 12);
  assert.ok(Math.hypot(degen.from[0] - degen.lookAt[0], degen.from[1] - degen.lookAt[1], degen.from[2] - degen.lookAt[2]) >= 50);

  // Polar orbit: yaw=0 -> +Z (south), yaw=90 -> +X (east)
  const south = normalizeShot({ target: [10, 50, -20], yaw: 0, pitch: 0, dist: 200 }, 0, 14);
  assert.equal(south.hour, 14);
  assert.equal(south.fov, 42);
  assert.ok(Math.abs(south.from[0] - 10) < 1e-6);
  assert.ok(Math.abs(south.from[1] - 50) < 1e-6);
  assert.ok(Math.abs(south.from[2] - 180) < 1e-6);

  const east = normalizeShot({ target: [10, 50, -20], yaw: 90, pitch: 0, dist: 200 }, 1, 14);
  assert.ok(Math.abs(east.from[0] - 210) < 1e-6);
  assert.ok(Math.abs(east.from[1] - 50) < 1e-6);
  assert.ok(Math.abs(east.from[2] - (-20)) < 1e-6);

  // Negative pitch looks up from below target while clamping height >= 8mm above ground
  const up = normalizeShot({ target: [0, 100, 0], yaw: 0, pitch: -15, dist: 200 }, 2, 12);
  assert.ok(up.from[1] < 100 && up.from[1] > 40, `expected upward shot below target: y=${up.from[1]}`);
  const floorClamped = normalizeShot({ target: [0, 10, 0], yaw: 0, pitch: -20, dist: 300 }, 3, 12);
  assert.equal(floorClamped.from[1], 8);
});

test("createIslandRenderer supports showPeople (default true, serves whale-maid pack) and multi-shot free camera output", async () => {
  const snapshot = { island: { id: "ws:shots" }, radius: 1.0, personHeight: 0.036, assets: [] };
  let seenData = null;
  let seenCaptureOpts = null;
  let packStatus = null;
  let traversalStatus = null;

  const render = createIslandRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async () => ({ asset: { type: "blocks" }, bytes: Buffer.from("{}") }),
    capture: async (origin, indices, opts) => {
      seenCaptureOpts = { indices, opts };
      seenData = await (await fetch(origin + "data")).json();
      if (seenData.characterPack) {
        const modelUrl = new URL(seenData.characterPack.base + encodeURIComponent(seenData.characterPack.model), origin);
        packStatus = (await fetch(modelUrl)).status;
        traversalStatus = (await fetch(origin + "pack/..%2Fpackage.json")).status;
      }
      return indices.map((i) => Buffer.from([0x89, 0x50, 0x4e, i]));
    },
  });

  // 1) Multi-shot call with default showPeople = true
  const res = await render(snapshot, undefined, {
    shots: [
      { label: "大门街景", from: [60, 40, 150], lookAt: [0, 50, 0], hour: 12 },
      { label: "夜景仰视", target: [0, 90, 0], yaw: 45, pitch: -10, dist: 260, hour: 22.5, fov: 48 },
    ],
  });
  assert.equal(seenData.showPeople, true);
  assert.equal(seenData.characterPack?.id, "whale-maid");
  assert.equal(packStatus, 200);
  assert.equal(traversalStatus, 404);
  assert.deepEqual(seenCaptureOpts.indices, [0, 1]);
  assert.deepEqual(seenCaptureOpts.opts.viewport, SHOT_VIEWPORT);
  assert.equal(seenCaptureOpts.opts.maxAngles, 6);
  assert.equal(res.shots.length, 2);
  assert.equal(res.shots[0].label, "大门街景");
  assert.equal(res.shots[0].width, 960);
  assert.equal(res.shots[0].height, 600);
  assert.deepEqual(res.shots[0].png, Buffer.from([0x89, 0x50, 0x4e, 0]));
  assert.deepEqual(res.png, res.shots[0].png);
  assert.equal(res.shots[1].label, "夜景仰视");
  assert.equal(res.shots[1].camera.hour, 22.5);
  assert.equal(res.shots[1].camera.fov, 48);

  // 2) showPeople: false disables character pack serving
  let disabledPackStatus = null;
  const renderNoPeople = createIslandRenderer({
    sceneBundle: new URL(import.meta.url),
    readModel: async () => ({ asset: { type: "blocks" }, bytes: Buffer.from("{}") }),
    capture: async (origin, indices) => {
      seenData = await (await fetch(origin + "data")).json();
      disabledPackStatus = (await fetch(origin + "pack/model.glb")).status;
      return indices.map((i) => Buffer.from([i]));
    },
  });
  const legacyFrames = await renderNoPeople(snapshot, [0], { showPeople: false });
  assert.equal(Array.isArray(legacyFrames), true, "without shots, returns Buffer[]");
  assert.equal(seenData.showPeople, false);
  assert.equal(seenData.characterPack, null);
  assert.equal(disabledPackStatus, 404);
});

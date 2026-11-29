import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAT, surfaceMat } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { makeBend } from "../src/scene/bend.js";
import { blocksToGeometry, loadGlbAsset, assetFootprint, emitAsset, solidsOf } from "../src/scene/customAssets.js";
import { inspectBlocks } from "../lib/host-assets.js";
import { infraFor } from "../src/scene/infra.js";
import { makeScale, DEFAULT_PERSON_H } from "../src/scene/scale.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { housesOf, islandSize } from "../src/shared/growth.js";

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

test("island emission uses at most twenty-four owned colour/material groups and preserves the template", () => {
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
    assert(status.ok && calls.length <= 24 && calls.length > 12);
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

test("wedge, gable, and extrude block shapes produce valid indexed geometry, outward normals, and host stats", () => {
  for (const shape of ["wedge", "gable"]) {
    const asset = blocksToGeometry({
      parts: [{ shape, size: [10, 6, 8], pos: [0, 3, 0], color: "#b8553b" }],
    });
    assert(asset.ok, asset.error);
    assert.equal(asset.triangles, 8);
    assert.deepEqual(assetFootprint(asset), { w: 10, d: 8, h: 6 });
    asset.toon.computeBoundingBox();
    assert.deepEqual(asset.toon.boundingBox.min.toArray(), [-5, 0, -4]);
    assert.deepEqual(asset.toon.boundingBox.max.toArray(), [5, 6, 4]);
    assert(asset.toon.attributes.normal.array.every(Number.isFinite));
    // Verify outward normals via signed volume (> 0 for outward CCW mesh)
    const pos = asset.toon.attributes.position, idx = asset.toon.index;
    let vol6 = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    assert(vol6 > 0, `${shape} should have positive signed volume, got ${vol6}`);
    asset.toon.dispose();
  }

  // Concave L-shaped extrude (6 vertices -> 2*4 + 2*6 = 20 actual tris, budget estimate 24)
  const lPts = [[-10, -10], [10, -10], [10, 0], [0, 0], [0, 10], [-10, 10]];
  const ext = blocksToGeometry({
    parts: [{ shape: "extrude", points: lPts, h: 12, pos: [0, 6, 0], color: "#d4c3a3" }],
  });
  assert(ext.ok, ext.error);
  assert.equal(ext.triangles, 20);
  assert.deepEqual(assetFootprint(ext), { w: 20, d: 20, h: 12 });
  assert(ext.solids.length >= 1);
  // Also accept height via size[1] and reversed CW winding
  const extCW = blocksToGeometry({
    parts: [{ shape: "extrude", points: [...lPts].reverse(), size: [20, 10, 20], pos: [0, 5, 0], mat: "window", color: "#88bbdd" }],
  });
  assert(extCW.ok, extCW.error);
  assert.equal(extCW.triangles, 20);
  assert(extCW.glass && !extCW.toon);
  assert.equal(extCW.glass.attributes.aLit.getX(0), 1);

  // Signed volume of concave extrude must also be positive (outward normals)
  const pos = ext.toon.attributes.position, idx = ext.toon.index;
  let vol6 = 0;
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
    vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  // L-shape area = 20*20 - 10*10 = 300, height = 12 => volume = 3600 => vol6 = 21600
  assert(Math.abs(vol6 - 21600) < 1e-2, `expected vol6 ~ 21600, got ${vol6}`);
  ext.toon.dispose();
  extCW.glass.dispose();

  // Host validation for wedge, gable, extrude
  const hostInfo = inspectBlocks({
    parts: [
      { shape: "wedge", size: [10, 4, 8], pos: [0, 2, 0], color: "#aa5533" },
      { shape: "gable", size: [10, 4, 8], pos: [0, 6, 0], color: "#884422" },
      { shape: "extrude", points: lPts, h: 6, pos: [0, 3, 0], rot: [0, Math.PI / 2, 0], color: "#cccccc" },
    ],
  });
  assert.equal(hostInfo.triangles, 8 + 8 + 6 * 4);
  assert.deepEqual(hostInfo.bounds.min, [-10, 0, -10]);
  assert.deepEqual(hostInfo.bounds.max, [10, 8, 10]);
  assert.equal(hostInfo.warnings.length, 0);

  // Reject invalid extrudes on both client and host
  for (const bad of [
    { parts: [{ shape: "extrude", points: [[0, 0], [10, 0]], h: 5 }] },
    { parts: [{ shape: "extrude", points: [[0, 0], [5, 0], [10, 0]], h: 5 }] },
    { parts: [{ shape: "extrude", points: lPts, h: -2 }] },
    { parts: [{ shape: "extrude", points: Array.from({ length: 25 }, (_, i) => [Math.cos(i), Math.sin(i)]), h: 4 }] },
  ]) {
    assert.equal(blocksToGeometry(bad).ok, false);
    assert.throws(() => inspectBlocks(bad));
  }
});

test("decoupled groundOverride, roadMarkings, lampStyle, customWater, and zoneGroundPatches render cleanly", () => {
  // Modern streetlamp builder exists and emits geometry + light point
  const modernFn = infraFor("modern", "lamp");
  assert.equal(typeof modernFn, "function");
  const lampBank = { toon: [], hull: [], lines: [], glass: [] };
  const lampKit = makeKit(lampBank);
  const lampRes = modernFn(lampKit, makeScale(DEFAULT_PERSON_H), { snow: false, low: false });
  lampKit.flush();
  assert(lampRes?.light && lampBank.toon.length > 0 && lampBank.glass.length > 0);
  assert.equal(lampBank.glass[0].attributes.aLit.getX(0), 2);
  for (const list of Object.values(lampBank)) for (const g of list) g.dispose();

  const isl = {
    id: "decoupled-test", kind: "workspace", residents: 10, seed: 12345, slot: 0,
    growth: { size: islandSize(10), level: 4, houses: Array.from({ length: housesOf(10) }, () => ({ floors: 1 })), lively: true, specialty: [] },
    style: { biome: "meadow", houseStyle: "cottage", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
  };
  const baseL = layoutIsland(isl);
  // Apply decoupled spec overrides + customWater + zoneGroundPatches
  const customL = {
    ...baseL,
    spec: {
      ...baseL.spec,
      groundOverride: "concrete",
      roadMarkings: "dashed",
      lampStyle: "modern",
    },
    customWater: [{
      kind: "river",
      pts: [[-0.12, -0.06], [0, -0.04], [0.12, -0.06]],
      w: 0.028,
      bridges: [{ x: 0, z: -0.04, yaw: Math.PI / 2, w: 0.026, len: 0.044 }],
    }],
    zoneGroundPatches: [{
      kind: "disc",
      x: 0.06,
      z: 0.06,
      r: 0.04,
      surface: "cobble",
      layer: 2,
    }],
  };
  const built = buildIsland(isl, customL);
  assert(built.detail.toon && built.low.toon);
  assert.equal(built.stats.tufts, 0, "concrete groundOverride should skip lawn tufts");
  const mats = new Set(built.detail.toon.attributes.aMat.array);
  assert(mats.has(MAT.pond), "customWater should emit MAT.pond vertices");
  assert(mats.has(surfaceMat("concrete", 0)), "groundOverride should emit concrete surface");
  assert(mats.has(surfaceMat("cobble", 0)), "zoneGroundPatches should emit cobble surface");
  // Every customWater MAT.pond triangle must wind upward (+Y) so it is never backface-culled
  {
    const aMat = built.detail.toon.attributes.aMat;
    const pos = built.detail.toon.attributes.position;
    const idx = built.detail.toon.index;
    let pondTris = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      if (aMat.getX(a) !== MAT.pond) continue;
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b) - ax, by = pos.getY(b) - ay, bz = pos.getZ(b) - az;
      const cx = pos.getX(c) - ax, cy = pos.getY(c) - ay, cz = pos.getZ(c) - az;
      const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
      if (Math.hypot(nx, ny, nz) < 1e-12 || Math.abs(ny) <= Math.hypot(nx, nz) * 2 || ay > customL.groundY + 0.003) continue;
      pondTris++;
      assert(ny > 0, `MAT.pond surface triangle #${i / 3} must face upward (+Y), got ny=${ny}`);
    }
    assert(pondTris >= 50, `expected >= 50 upward MAT.pond triangles, got ${pondTris}`);
  }

  // lampStyle: "none" omits lamp glow points compared to modern lamps
  const noLampL = { ...customL, spec: { ...customL.spec, lampStyle: "none", roadMarkings: "none" } };
  const builtNoLamp = buildIsland(isl, noLampL);
  const lampCount = (baseL.props ?? []).filter((p) => (p.custom?.infraKind ?? p.kind) === "lamp").length;
  if (lampCount > 0) {
    assert(builtNoLamp.glowPts.length < built.glowPts.length, "lampStyle: none should omit lamp lights");
  }
  for (const b of [built, builtNoLamp]) {
    for (const g of Object.values(b.detail)) g?.dispose?.();
    for (const g of Object.values(b.low)) g?.dispose?.();
  }
});

test("arch block shape, optional crease lines, model.door swinging doors, and per-house tint variation", () => {
  // 1. arch shape: valid 68-tri closed manifold with outward normals + opening clamp + host validation
  for (const opening of [undefined, 0.35, 0.62, 0.82]) {
    const part = { shape: "arch", size: [12, 16, 4], pos: [0, 8, 0], color: "#d8c9b4", ...(opening !== undefined ? { opening } : {}) };
    const asset = blocksToGeometry({ parts: [part] });
    assert(asset.ok, asset.error);
    assert.equal(asset.triangles, 68);
    assert.deepEqual(assetFootprint(asset), { w: 12, d: 4, h: 16 });
    asset.toon.computeBoundingBox();
    assert.deepEqual(asset.toon.boundingBox.min.toArray(), [-6, 0, -2]);
    assert.deepEqual(asset.toon.boundingBox.max.toArray(), [6, 16, 2]);
    const pos = asset.toon.attributes.position, idx = asset.toon.index;
    let vol6 = 0;
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
      const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
      const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);
      vol6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    }
    assert(vol6 > 0, `arch (opening=${opening}) should have positive signed volume, got ${vol6}`);
    asset.toon.dispose();
  }
  const archHost = inspectBlocks({
    lines: true,
    door: { pos: [0, 0, 12], w: 10, h: 18, color: "#6b3f24", arch: true },
    parts: [
      { shape: "arch", size: [24, 24, 24], pos: [0, 12, 0], opening: 0.95, color: "#d8c9b4" },
      { shape: "box", size: [12, 8, 12], pos: [0, 28, 0], lines: false, color: "#9c4a38" },
    ],
  });
  assert.equal(archHost.triangles, 68 + 12);
  assert.equal(archHost.model.parts[0].opening, 0.82, "opening should clamp to 0.82");
  assert.equal(archHost.model.lines, true);
  assert.deepEqual(archHost.door, { pos: [0, 0, 12], w: 10, h: 18, color: "#6b3f24", arch: true });
  assert.throws(() => inspectBlocks({ door: { pos: [0, 0, 5], w: -2, h: 10 }, parts: [{ shape: "box", size: [10, 10, 10] }] }));

  // 2. lines: true crease pass-through (per-part and model-level)
  const mixedLines = blocksToGeometry({
    lines: true,
    door: { pos: [0, 0, 5], w: 6, h: 14, color: "#5c3822", arch: true },
    parts: [
      { shape: "box", size: [10, 10, 10], pos: [0, 5, 0], color: "#d4c3a3" },
      { shape: "box", size: [10, 6, 10], pos: [0, 13, 0], color: "#b5523b", lines: false },
    ],
  });
  assert(mixedLines.ok, mixedLines.error);
  assert.deepEqual(mixedLines.door, { pos: [0, 0, 5], w: 6, h: 14, color: "#5c3822", arch: true });
  const emittedOpts = [];
  emitAsset(mixedLines, (g, hex, mat, uv, opt) => { emittedOpts.push({ hex, lines: !!opt.lines }); g.dispose(); }, (g) => g.dispose());
  assert.equal(emittedOpts.filter((e) => e.lines).length, 1, "only lines:true part should emit lines:true");
  assert.equal(emittedOpts.filter((e) => !e.lines).length, 1, "lines:false override should stay false");
  // Feed into kit to confirm EdgesGeometry crease lines are actually produced in out.lines
  const lineBank = { toon: [], hull: [], lines: [], glass: [] };
  const lineKit = makeKit(lineBank);
  emitAsset(mixedLines,
    (g, hex, mat, uv, opt) => lineKit.part(g.scale(0.001, 0.001, 0.001), hex, mat, uv, opt),
    (g, hex, lit) => lineKit.glassGeo(g.scale(0.001, 0.001, 0.001), {}, hex, lit));
  lineKit.flush(0, 0, 0, 0);
  assert(lineBank.lines.length >= 1, "kit should emit crease line geometry when lines:true");
  for (const list of Object.values(lineBank)) for (const g of list) g.dispose();
  mixedLines.toon.dispose();

  // 3. Swinging custom house door + deterministic per-house tint variation in buildIsland
  const isl = {
    id: "custom-house-craft", kind: "workspace", residents: 10, seed: 777, slot: 0,
    growth: { size: islandSize(10), level: 4, houses: Array.from({ length: housesOf(10) }, () => ({ floors: 1 })), lively: true, specialty: [] },
    style: { biome: "meadow", houseStyle: "cottage", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
  };
  const baseL = layoutIsland(isl);
  assert(baseL.houses.length >= 2);
  const makeCustomHouses = (tintOpt) => baseL.houses.map((h) => ({
    ...h,
    custom: {
      x: h.x, z: h.z, w: h.w, d: h.d, h: 0.04, k: 1,
      ...(tintOpt === false ? { tint: false } : {}),
      door: { pos: [0, 0, 15], w: 8, h: 16, color: "#6b3f24", arch: true },
      build(P) {
        P.box(24, 30, 30, 0, 15, 0, 0xd8c3a5);
        P.glass(10, 8, 1, 0, 18, 15.2, 0x88bbee, 1);
      },
    },
  }));
  const Ltinted = { ...baseL, houses: makeCustomHouses(true) };
  const built1 = buildIsland(isl, Ltinted);
  const built2 = buildIsland(isl, Ltinted);
  // Real swinging doors emitted (tent: false, w > 0, h > 0, arch: true, parsed hex color)
  assert.equal(built1.doors.length, baseL.houses.length);
  for (const d of built1.doors) {
    assert.equal(d.tent, false);
    assert.equal(d.arch, true);
    assert.equal(d.color, 0x6b3f24);
    assert(Math.abs(d.w - 0.008) < 1e-6);
    assert(Math.abs(d.h - 0.016) < 1e-6);
  }
  // Deterministic tint across identical builds
  assert.deepEqual(built1.detail.toon.attributes.color.array, built2.detail.toon.attributes.color.array);
  // Different from untinted build, while glass colors stay identical
  const Luntinted = { ...baseL, houses: makeCustomHouses(false) };
  const builtUntinted = buildIsland(isl, Luntinted);
  let toonDiff = 0;
  const cT = built1.detail.toon.attributes.color.array, cU = builtUntinted.detail.toon.attributes.color.array;
  for (let i = 0; i < cT.length; i++) if (Math.abs(cT[i] - cU[i]) > 1e-4) toonDiff++;
  assert(toonDiff > 0, "per-house tint variation should subtly shift toon vertex colors");
  assert.deepEqual(built1.detail.glass.attributes.color.array, builtUntinted.detail.glass.attributes.color.array, "glass colors must not be tinted");
  for (const b of [built1, built2, builtUntinted]) {
    for (const g of Object.values(b.detail)) g?.dispose?.();
    for (const g of Object.values(b.low)) g?.dispose?.();
  }
});

test("parametric building specs auto-expand in blocksToGeometry and inspectBlocks", () => {
  const spec = {
    kind: "building",
    floors: 2,
    footprint: [70, 50],
    palette: "haipai",
    seed: 3,
  };
  const geo = blocksToGeometry(spec);
  assert(geo.ok, geo.error);
  assert(geo.toon && geo.glass && geo.door);
  assert(geo.door.h >= 42);
  geo.toon.dispose();
  geo.glass.dispose();

  const info = inspectBlocks(spec);
  assert.equal(info.warnings.length, 0);
  assert(info.door && info.door.h >= 42);
  assert(info.model.parts.length > 5);
  assert.equal(info.model.lines, true);
  assert.equal(info.model.parametric?.kind, "building");
  assert.equal(info.parametric?.kind, "building");
});

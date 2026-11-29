import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  PARAMETRIC_PALETTES,
  PARAMETRIC_OPTIONS,
  isParametricBuilding,
  validateParametricBuilding,
  expandParametricBuilding,
} from "../src/shared/parametricBuilding.js";
import { blocksToGeometry } from "../src/scene/customAssets.js";
import { inspectBlocks } from "../lib/host-assets.js";

/** Verify both client geometry conversion and host static inspection with zero warnings. */
function assertValidBuilding(expanded, label, { expectDoor = true, maxTris = 6000 } = {}) {
  assert.equal(expanded.lines, true, `${label}: lines should default to true`);
  assert(Array.isArray(expanded.parts) && expanded.parts.length >= 10, `${label}: should generate parts`);
  assert(expanded.parts.length <= 2000, `${label}: parts count ${expanded.parts.length} exceeds 2000`);
  assert.equal(expanded.parametric?.kind, "building", `${label}: should attach normalized parametric spec`);

  if (expectDoor) {
    assert(expanded.door, `${label}: expected top-level door metadata`);
    assert(expanded.door.h >= 42, `${label}: door.h (${expanded.door.h}) must be >= 42mm`);
    assert(expanded.door.w >= 22, `${label}: door.w (${expanded.door.w}) must be >= 22mm`);
    assert.equal(expanded.door.pos[1], 0, `${label}: door must sit flush on ground y=0`);
    assert(expanded.door.pos[2] > 0, `${label}: door must face +Z front facade`);
  } else {
    assert.equal(expanded.door, undefined, `${label}: door:"none" must omit top-level door`);
  }

  // Host inspection (ground, center, floating check)
  const host = inspectBlocks(expanded);
  assert.deepEqual(
    host.warnings,
    [],
    `${label}: inspectBlocks emitted warnings: ${host.warnings.join(" | ")}`,
  );
  assert(host.bounds.min[1] >= -0.01 && host.bounds.min[1] <= 0.01, `${label}: host minY=${host.bounds.min[1]} should be 0`);
  assert(host.triangles <= maxTris, `${label}: triangles (${host.triangles}) exceeded ${maxTris}`);

  // Client Three.js geometry conversion
  const geom = blocksToGeometry(expanded);
  try {
    assert.equal(geom.ok, true, `${label}: blocksToGeometry failed: ${geom.error}`);
    assert(geom.toon, `${label}: expected toon geometry`);
    assert(geom.glass, `${label}: expected night-lit window glass geometry`);
    geom.toon.computeBoundingBox();
    geom.glass.computeBoundingBox();
    const minY = Math.min(geom.toon.boundingBox.min.y, geom.glass.boundingBox.min.y);
    assert(minY >= -0.01 && minY <= 0.01, `${label}: client minY=${minY} should be grounded at 0`);
    for (const v of [geom.footprint.w, geom.footprint.d, geom.footprint.h]) {
      assert(Number.isFinite(v) && v > 0, `${label}: footprint must be finite positive`);
    }
    if (expectDoor) {
      assert(geom.door && geom.door.h >= 42, `${label}: blocksToGeometry must preserve door metadata`);
    }
    const litValues = new Set(geom.glass.attributes.aLit.array);
    assert(litValues.has(1), `${label}: windows must include mat:"window" (aLit=1) for night lighting`);
  } finally {
    geom.toon?.dispose?.();
    geom.glass?.dispose?.();
  }

  return host;
}

test("parametricBuilding.js has zero Three.js imports and exposes complete options & palettes", async () => {
  const src = await readFile(new URL("../src/shared/parametricBuilding.js", import.meta.url), "utf8");
  assert(!/from\s+["']three/i.test(src), "parametricBuilding.js must have zero Three.js imports");

  const expectedPalettes = ["haipai", "bund", "modern", "jiangnan", "wafu", "european", "nordic", "cyber", "industrial"];
  assert.deepEqual(Object.keys(PARAMETRIC_PALETTES), expectedPalettes);
  assert.deepEqual([...PARAMETRIC_OPTIONS.palette], expectedPalettes);
  for (const name of expectedPalettes) {
    const pal = PARAMETRIC_PALETTES[name];
    for (const key of ["wall", "wallAlt", "trim", "band", "roof", "accent", "door", "frame", "glass", "plinth"]) {
      assert.match(pal[key], /^#[0-9a-f]{6}$/i, `${name}.${key} must be valid #rrggbb`);
    }
  }
  assert.deepEqual([...PARAMETRIC_OPTIONS.facade], ["brick", "stone", "plaster", "glass", "timber", "concrete"]);
  assert.deepEqual([...PARAMETRIC_OPTIONS.bands], ["none", "red", "stone", "dark", "gold", "neon"]);
  assert.deepEqual([...PARAMETRIC_OPTIONS.door], ["stone-arch", "wood", "shopfront", "modern-glass", "double-dark", "none"]);
  assert.deepEqual([...PARAMETRIC_OPTIONS.windows], ["framed", "ribbon", "arched", "lattice", "balcony", "curtain"]);
  assert.deepEqual([...PARAMETRIC_OPTIONS.roof], ["gable", "flat", "hip", "mansard", "pagoda", "dome", "spire", "setback"]);
});

test("isParametricBuilding and validateParametricBuilding handle valid & invalid specs cleanly", () => {
  assert.equal(isParametricBuilding({ kind: "building", floors: 3 }), true);
  assert.equal(isParametricBuilding({ parts: [{ shape: "box", size: [10, 10, 10] }] }), false);
  assert.equal(isParametricBuilding(null), false);
  assert.equal(isParametricBuilding([]), false);

  const ok = validateParametricBuilding({ kind: "building", floors: 3, palette: "bund" });
  assert.equal(ok.ok, true);
  assert.equal(ok.spec.floors, 3);
  assert.equal(ok.spec.palette, "bund");

  const badCases = [
    null,
    [],
    { kind: "vehicle" },
    { kind: "building", floors: 0 },
    { kind: "building", floors: 13 },
    { kind: "building", floors: 2.5 },
    { kind: "building", bays: 0 },
    { kind: "building", bays: 7 },
    { kind: "building", footprint: [20, 50] },
    { kind: "building", footprint: [70, 500] },
    { kind: "building", footprint: [70] },
    { kind: "building", facade: "marble" },
    { kind: "building", bands: "rainbow" },
    { kind: "building", door: "drawbridge" },
    { kind: "building", windows: "porthole" },
    { kind: "building", roof: "pyramid" },
    { kind: "building", palette: "unknown-palette" },
    { kind: "building", palette: { wall: "red" } },
    { kind: "building", dormer: "yes" },
    { kind: "building", awning: 1 },
    { kind: "building", podium: "true" },
    { kind: "building", seed: NaN },
    { kind: "building", parts: "not-an-array" },
  ];
  for (const bad of badCases) {
    const res = validateParametricBuilding(bad);
    assert.equal(res.ok, false, `expected invalid for ${JSON.stringify(bad)}`);
    assert(typeof res.error === "string" && res.error.length > 0, "error message must be non-empty Chinese text");
    assert.throws(() => expandParametricBuilding(bad));
  }
});

test("all 9 curated palettes and custom palette objects generate grounded, zero-warning buildings", () => {
  for (const palette of PARAMETRIC_OPTIONS.palette) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: 3,
      bays: 2,
      footprint: [70, 50],
      palette,
      seed: 1,
    });
    assertValidBuilding(expanded, `palette=${palette}`);
  }

  // Custom palette object override
  const custom = expandParametricBuilding({
    kind: "building",
    floors: 2,
    footprint: [68, 48],
    facade: "brick",
    bands: "gold",
    roof: "gable",
    palette: { base: "european", wall: "#d8a07a", trim: "#f5efe6", roof: "#445566" },
    seed: 2,
  });
  assertValidBuilding(custom, "custom-palette");
});

test("all 8 roof types pass blocksToGeometry and inspectBlocks with zero warnings", () => {
  for (const roof of PARAMETRIC_OPTIONS.roof) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: roof === "spire" || roof === "setback" ? 4 : 3,
      bays: 3,
      footprint: [74, 54],
      facade: "stone",
      bands: "stone",
      door: "stone-arch",
      windows: "framed",
      roof,
      palette: roof === "pagoda" ? "jiangnan" : roof === "dome" ? "bund" : roof === "setback" ? "cyber" : "haipai",
      seed: 1,
    });
    assertValidBuilding(expanded, `roof=${roof}`);
  }
});

test("all 6 door types, 6 facade types, 6 band types, and 6 window types work cleanly", () => {
  for (const door of PARAMETRIC_OPTIONS.door) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: 2,
      bays: 2,
      footprint: [72, 50],
      door,
      palette: "haipai",
      seed: 1,
    });
    assertValidBuilding(expanded, `door=${door}`, { expectDoor: door !== "none" });
    if (door === "stone-arch") {
      assert.equal(expanded.door.arch, true);
      assert(expanded.parts.some((p) => p.shape === "arch"), "stone-arch must emit an arch portal");
    }
  }

  for (const facade of PARAMETRIC_OPTIONS.facade) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: 3,
      bays: 2,
      footprint: [70, 50],
      facade,
      palette: "modern",
      seed: 1,
    });
    assertValidBuilding(expanded, `facade=${facade}`);
  }

  for (const bands of PARAMETRIC_OPTIONS.bands) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: 3,
      bays: 2,
      footprint: [70, 50],
      bands,
      palette: bands === "neon" ? "cyber" : "haipai",
      seed: 1,
    });
    assertValidBuilding(expanded, `bands=${bands}`);
    if (bands === "neon") {
      assert(expanded.parts.some((p) => p.mat === "glow" && p.size[0] > 70), "neon band must emit mat:'glow' belt");
    }
  }

  for (const windows of PARAMETRIC_OPTIONS.windows) {
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: 3,
      bays: 3,
      footprint: [76, 54],
      windows,
      palette: "european",
      seed: 1,
    });
    assertValidBuilding(expanded, `windows=${windows}`);
    // Confirm windows appear on front (+Z), sides (±X), and back (-Z)
    const winParts = expanded.parts.filter((p) => p.mat === "window" || p.mat === "glow");
    assert(winParts.some((p) => p.pos[2] > 20), `windows=${windows}: missing front (+Z) windows`);
    assert(winParts.some((p) => p.pos[2] < -20), `windows=${windows}: missing back (-Z) windows`);
    assert(winParts.some((p) => p.pos[0] > 30), `windows=${windows}: missing right (+X) windows`);
    assert(winParts.some((p) => p.pos[0] < -30), `windows=${windows}: missing left (-X) windows`);
  }
});

test("dormer, awning, and podium modifiers integrate with zero floating warnings across roofs and floor counts", () => {
  const combos = [
    { label: "haipai-shikumen-full", floors: 3, bays: 2, footprint: [70, 50], facade: "brick", bands: "red", door: "stone-arch", windows: "framed", roof: "gable", dormer: true, awning: true, podium: true, palette: "haipai" },
    { label: "bund-mansard-dormer", floors: 3, bays: 3, footprint: [84, 58], facade: "stone", bands: "stone", door: "stone-arch", windows: "arched", roof: "mansard", dormer: true, podium: true, palette: "bund" },
    { label: "hip-dormer-balcony", floors: 2, bays: 3, footprint: [76, 54], facade: "plaster", bands: "gold", door: "shopfront", windows: "balcony", roof: "hip", dormer: true, awning: true, palette: "european" },
    { label: "flat-dormer-podium-1f", floors: 1, bays: 2, footprint: [64, 48], facade: "concrete", bands: "dark", door: "modern-glass", windows: "ribbon", roof: "flat", dormer: true, awning: true, podium: true, palette: "modern" },
    { label: "narrow-deep-gable-dormer", floors: 2, bays: 1, footprint: [40, 72], facade: "timber", bands: "none", door: "wood", windows: "lattice", roof: "gable", dormer: true, palette: "nordic" },
    { label: "tall-cyber-tower", floors: 10, bays: 4, footprint: [88, 66], facade: "glass", bands: "neon", door: "modern-glass", windows: "curtain", roof: "setback", podium: true, palette: "cyber" },
    { label: "tall-artdeco-spire", floors: 8, bays: 3, footprint: [78, 60], facade: "stone", bands: "gold", door: "double-dark", windows: "arched", roof: "spire", podium: true, palette: "bund" },
  ];
  for (const { label, ...spec } of combos) {
    const expanded = expandParametricBuilding({ kind: "building", ...spec, seed: 3 });
    assertValidBuilding(expanded, label);
  }
});

test("seed is deterministic and creates real architectural variation across seeds 1..4", () => {
  const base = {
    kind: "building",
    floors: 3,
    footprint: [72, 52],
    facade: "brick",
    bands: "red",
    door: "stone-arch",
    windows: "framed",
    roof: "gable",
    palette: "haipai",
  };
  const a1 = expandParametricBuilding({ ...base, seed: 1 });
  const a2 = expandParametricBuilding({ ...base, seed: 1 });
  assert.deepEqual(a1, a2, "identical spec & seed must be 100% deterministic");

  const variants = [1, 2, 3, 4].map((seed) => expandParametricBuilding({ ...base, seed }));
  for (const [idx, v] of variants.entries()) {
    assertValidBuilding(v, `seed=${idx + 1}`);
  }
  const wallColors = new Set(variants.map((v) => v.parts.find((p) => p.size[1] > 40)?.color));
  assert(wallColors.size >= 3, `expected subtle wall lightness variation across seeds, got ${[...wallColors]}`);
  const bayCounts = new Set(variants.map((v) => v.parametric.bays));
  assert(bayCounts.size >= 2, `omitted bays should vary naturally across seeds, got ${[...bayCounts]}`);
});

test("mix-in parts append cleanly on top of parametric body without mutating caller input", () => {
  const extraParts = [
    { shape: "box", size: [18, 8, 4], pos: [0, 108, 20], color: "#ff4791", mat: "glow" },
    { shape: "cyl", size: [6, 16, 6], pos: [16, 110, 0], color: "#d9cfc0", mat: "toon" },
  ];
  const snapshot = structuredClone(extraParts);
  const spec = {
    kind: "building",
    floors: 2,
    bays: 2,
    footprint: [70, 50],
    facade: "concrete",
    bands: "neon",
    door: "modern-glass",
    windows: "ribbon",
    roof: "flat",
    palette: "cyber",
    seed: 1,
    parts: extraParts,
  };
  const expanded = expandParametricBuilding(spec);
  assert.deepEqual(extraParts, snapshot, "caller parts array must not be mutated");
  assert.deepEqual(expanded.parts.slice(-2), snapshot, "extra parts must be appended at the end");
  assertValidBuilding(expanded, "mix-in-parts");
});

test("anchors report exact wall, eave, roof, podium, and door coordinates, and mirror stays synced", async () => {
  const [sharedSrc, hostSrc] = await Promise.all([
    readFile(new URL("../src/shared/parametricBuilding.js", import.meta.url), "utf8"),
    readFile(new URL("../lib/host-parametric.js", import.meta.url), "utf8"),
  ]);
  assert.equal(hostSrc, sharedSrc, "lib/host-parametric.js must stay byte-for-byte identical to src/shared/parametricBuilding.js");

  // Standard building without podium
  const std = expandParametricBuilding({
    kind: "building",
    floors: 3,
    bays: 3,
    footprint: [80, 56],
    facade: "stone",
    door: "stone-arch",
    roof: "flat",
    palette: "bund",
    seed: 1,
  });
  assert.equal(std.anchors.frontZ, 28);
  assert.equal(std.anchors.backZ, -28);
  assert.equal(std.anchors.leftX, -40);
  assert.equal(std.anchors.rightX, 40);
  assert.equal(std.anchors.podiumFrontZ, 28);
  assert.equal(std.anchors.podiumTopY, 0);
  assert.equal(std.anchors.doorTopY, std.door.h);
  assert(std.anchors.eaveY > 100 && std.anchors.roofTopY >= std.anchors.eaveY);

  // Podium building: upper tower steps inward while podiumFrontZ keeps full footprint depth
  const pod = expandParametricBuilding({
    kind: "building",
    floors: 3,
    bays: 3,
    footprint: [80, 60],
    facade: "stone",
    door: "none",
    roof: "mansard",
    podium: true,
    palette: "bund",
    seed: 2,
  });
  assert.equal(pod.anchors.podiumFrontZ, 30);
  assert(pod.anchors.frontZ < pod.anchors.podiumFrontZ, "podium upper tower frontZ should step behind podiumFrontZ");
  assert(pod.anchors.podiumTopY > 40, "multi-floor podiumTopY should report ground podium roof height");
  assert.equal(pod.anchors.doorTopY, 0, "door:'none' should report doorTopY=0");
  assert(pod.anchors.roofTopY > pod.anchors.eaveY, "mansard roofTopY should exceed eaveY");
});

test("mix-in parts attach snapping seats Bund Customs House clock dial, roof dome, all 7 modes, and extrude with zero warnings", () => {
  // Invalid attach values must fail validation cleanly with Chinese error
  for (const badAttach of ["top", "ceiling", 123, null]) {
    const res = validateParametricBuilding({
      kind: "building",
      parts: [{ shape: "box", size: [10, 10, 4], pos: [0, 60, 0], attach: badAttach }],
    });
    assert.equal(res.ok, false, `attach=${JSON.stringify(badAttach)} should fail`);
    assert.match(res.error, /attach/);
  }

  // Hero scenario: Bund Customs House with rotated clock dial (attach:"front") + rooftop copper dome (attach:"roof")
  for (const roof of ["flat", "mansard"]) {
    const customs = expandParametricBuilding({
      kind: "building",
      floors: 3,
      bays: 3,
      footprint: [84, 58],
      facade: "stone",
      bands: "stone",
      door: "stone-arch",
      windows: "arched",
      roof,
      podium: true,
      palette: "bund",
      seed: 1,
      parts: [
        // Rotated cylinder clock dial facing +Z (thickness=2 along Z after rotX=PI/2)
        { shape: "cyl", size: [14, 2, 14], pos: [0, 96, 0], rot: [Math.PI / 2, 0, 0], color: "#f6efe0", mat: "glow", attach: "front" },
        // Fine outward offset on front clock hands
        { shape: "box", size: [1.4, 5.4, 0.8], pos: [0, 97.5, 1.2], color: "#2c241e", mat: "toon", attach: "front" },
        // Rooftop copper dome seated cleanly on roof
        { shape: "sphere", size: [24, 18, 24], pos: [0, 0, 0], color: "#4f665f", mat: "toon", attach: "roof" },
      ],
    });
    const appended = customs.parts.slice(-3);
    for (const p of appended) {
      assert.equal("attach" in p, false, "attach must be stripped from emitted block parts");
    }
    // Rotated cylinder has effective Z-depth 2 => pos[2] = frontZ + 1 - 0.6 = frontZ + 0.4
    assert.equal(appended[0].pos[2], Math.round((customs.anchors.frontZ + 0.4) * 100) / 100);
    // Dome height 18 => pos[1] = roofTopY + 9 - 0.6 = roofTopY + 8.4
    assert.equal(appended[2].pos[1], Math.round((customs.anchors.roofTopY + 8.4) * 100) / 100);
    assertValidBuilding(customs, `bund-customs-${roof}`);
  }

  // All 7 attach modes + extrude polygon on a podium building
  const allModes = expandParametricBuilding({
    kind: "building",
    floors: 3,
    bays: 2,
    footprint: [76, 54],
    facade: "brick",
    door: "stone-arch",
    roof: "flat",
    podium: true,
    palette: "haipai",
    seed: 2,
    parts: [
      { shape: "box", size: [12, 8, 3], pos: [0, 80, 0], color: "#d9cfc0", attach: "front" },
      { shape: "box", size: [10, 8, 3], pos: [0, 80, 0], color: "#d9cfc0", attach: "back" },
      { shape: "box", size: [3, 8, 10], pos: [0, 80, 0], color: "#d9cfc0", attach: "left" },
      { shape: "box", size: [3, 8, 10], pos: [0, 80, 0], color: "#d9cfc0", attach: "right" },
      { shape: "box", size: [12, 6, 4], pos: [0, 26, 0], color: "#c99c52", attach: "podium" },
      { shape: "box", size: [16, 10, 16], pos: [0, 0, 0], color: "#5c4a44", attach: "roof" },
      { shape: "extrude", points: [[-8, -6], [8, -6], [8, 6], [-8, 6]], h: 6, pos: [14, 0, 0], color: "#c99c52", attach: "eave" },
    ],
  });
  assertValidBuilding(allModes, "all-7-attach-modes-and-extrude");

  // attach:"roof" works cleanly with zero floating warnings across all 8 roof types
  for (const roof of PARAMETRIC_OPTIONS.roof) {
    const topped = expandParametricBuilding({
      kind: "building",
      floors: 2,
      bays: 2,
      footprint: [72, 52],
      roof,
      palette: "bund",
      seed: 1,
      parts: [
        { shape: "cyl", size: [12, 10, 12], pos: [0, 0, 0], color: "#c9a659", attach: "roof" },
      ],
    });
    assertValidBuilding(topped, `attach-roof-${roof}`);
  }
});

test("broad matrix across extreme footprints, floor counts, and modifiers produces zero warnings", () => {
  const footprints = [[36, 32], [56, 46], [70, 50], [96, 64], [42, 82], [140, 100]];
  const floorsList = [1, 2, 3, 4, 6, 12];
  for (let i = 0; i < 48; i++) {
    const door = PARAMETRIC_OPTIONS.door[(i * 5) % PARAMETRIC_OPTIONS.door.length];
    const expanded = expandParametricBuilding({
      kind: "building",
      floors: floorsList[i % floorsList.length],
      bays: (i % 6) + 1,
      footprint: footprints[i % footprints.length],
      facade: PARAMETRIC_OPTIONS.facade[i % PARAMETRIC_OPTIONS.facade.length],
      bands: PARAMETRIC_OPTIONS.bands[(i * 3) % PARAMETRIC_OPTIONS.bands.length],
      door,
      windows: PARAMETRIC_OPTIONS.windows[(i * 7) % PARAMETRIC_OPTIONS.windows.length],
      roof: PARAMETRIC_OPTIONS.roof[(i * 11) % PARAMETRIC_OPTIONS.roof.length],
      dormer: i % 2 === 0,
      awning: i % 3 === 0,
      podium: i % 4 === 0,
      palette: PARAMETRIC_OPTIONS.palette[i % PARAMETRIC_OPTIONS.palette.length],
      seed: i + 1,
    });
    assertValidBuilding(expanded, `matrix#${i}`, { expectDoor: door !== "none", maxTris: 5000 });
  }
});

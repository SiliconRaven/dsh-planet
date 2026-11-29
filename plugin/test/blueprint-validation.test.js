import { test } from "node:test";
import assert from "node:assert/strict";
import { isBlueprintKey, normalizeCatalog, validateBlueprint } from "../lib/host-blueprints.js";

const winKey = String.raw`cwd:C:\Users\mu\My Project`;
const catalogInput = {
  styles: ["cottage", "wafu"], biomes: ["meadow", "sakura"], terrains: ["plain"], extras: ["lighthouse", "torii"],
  fillers: { cottage: ["bakery"], wafu: ["teaHouse"] }, leisure: { cottage: [], wafu: ["tea"] },
  coasts: ["beach"], plans: ["axis", "square"],
  islands: [
    { key: "ws:a", title: "\t Green\r\n Island ", kind: "workspace", level: 2, size: 2,
      style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 3, extras: [], preset: null, custom: false } },
    { key: winKey, title: "My Project", kind: "auto", level: 1, size: 1, style: null },
    { key: "raft", title: "Raft", kind: "raft", level: 1, size: 0.5, style: null },
  ],
};

function catalog(fields = {}) {
  const result = normalizeCatalog({ ...catalogInput, ...fields });
  assert.equal(result.ok, true, result.errors.join("\n"));
  return result.normalized;
}

test("catalog normalization copies metadata, permits empty pools, and preserves exact island identities", () => {
  const normalized = catalog();
  assert.deepEqual(normalized.islands.map(({ key, title }) => [key, title]), [
    ["ws:a", "Green Island"], [winKey, "My Project"], ["raft", "Raft"],
  ]);
  assert.deepEqual(normalized.leisure.cottage, []);
  assert.equal(catalogInput.islands[0].title, "\t Green\r\n Island ");
  for (const key of ["ws:a", "ws:@org/name", winKey, "cwd:c:/users/mu/project", "cwd:/home/mu/项目", String.raw`cwd:\\wsl$\Ubuntu\home\mu\项目`]) {
    assert.ok(isBlueprintKey(key), key);
  }
  for (const key of [null, "ws:", "cwd:\n/home/mu", "cwd:   ", "ws: a", "raft", "__proto__"]) {
    assert.equal(isBlueprintKey(key), false, String(key));
  }
  assert.equal(validateBlueprint(winKey, { v: 1 }, normalized).ok, true);
  assert.equal(validateBlueprint("ws:missing", { v: 1 }, normalized).ok, false);
});

test("catalog requires typed registries and island metadata and rejects undeclared fields", () => {
  const row = catalogInput.islands[0];
  for (const invalid of [
    null, { ...catalogInput, placements: [] }, { ...catalogInput, styles: "cottage" },
    { ...catalogInput, plans: [null] }, { ...catalogInput, fillers: { cottage: "bakery" } },
    { ...catalogInput, leisure: JSON.parse('{"__proto__":[]}') },
    { ...catalogInput, islands: [row, row] }, { ...catalogInput, islands: [{ ...row, size: Infinity }] },
    { ...catalogInput, islands: [{ ...row, style: { x: 1 } }] },
  ]) {
    const result = normalizeCatalog(invalid);
    assert.equal(result.ok, false, JSON.stringify(invalid));
    assert.equal(result.normalized, null);
    assert.ok(result.errors.length);
  }
});

test("v1 clamps bounded numbers, cleans Unicode note text, and keeps explicit empty filters", () => {
  const result = validateBlueprint("ws:a", {
    v: 1, style: { houseStyle: " cottage ", biome: "meadow", terrain: "plain", palette: 9, extras: [] },
    plan: { kind: "square", turn: -190, density: 2, plaza: "normal" },
    fillers: { only: [], exclude: ["bakery"], max: -2 }, leisure: { only: [] },
    coast: "beach", landmark: "clockTower", note: `\tReady\u0000now\u202e\n ${"𠮷".repeat(230)}`,
  }, catalog());
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.warnings.length, 4);
  assert.deepEqual(result.normalized, {
    v: 1, style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", palette: 7, extras: [] },
    plan: { kind: "square", turn: -180, density: 1, plaza: "normal" },
    fillers: { only: [], exclude: ["bakery"], max: 0 }, leisure: { only: [] },
    coast: "beach", landmark: "clockTower", note: `Ready now ${"𠮷".repeat(190)}`,
  });
});

test("unknown references with a catalog are ignored with warnings and pools follow the effective look", () => {
  const result = validateBlueprint("ws:a", {
    v: 1, style: { houseStyle: "wafu", biome: "other", terrain: "other", extras: ["torii", "other"] },
    plan: { kind: "harbor", plaza: "other" }, fillers: { only: ["bakery", "teaHouse"], exclude: ["bakery"] },
    leisure: { only: ["tea"] }, coast: "other", landmark: "other",
  }, catalog({ landmarks: ["torii"] }));
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.warnings.length, 9);
  assert.deepEqual(result.normalized, {
    v: 1, style: { houseStyle: "wafu", extras: ["torii"] }, plan: {},
    fillers: { only: ["teaHouse"] }, leisure: { only: ["tea"] },
  });
  const acrossLooks = validateBlueprint(winKey, {
    v: 1, fillers: { only: ["bakery", "teaHouse"] }, leisure: { only: ["tea"] },
  }, catalog());
  assert.deepEqual(acrossLooks.warnings, []);
  assert.deepEqual(acrossLooks.normalized.fillers.only, ["bakery", "teaHouse"]);
  const currentLook = validateBlueprint("ws:a", { v: 1, leisure: { only: ["tea"] } }, catalog());
  assert.deepEqual(currentLook.normalized.leisure, {});
  assert.match(currentLook.warnings[0], /tea/);
});

test("without a catalog, all v1 plan kinds are available and registry names are unchecked", () => {
  for (const kind of ["grid", "axis", "square", "harbor", "organic"]) {
    const blueprint = { v: 1, plan: { kind }, style: { houseStyle: "futureStyle" }, coast: "futureCoast" };
    const result = validateBlueprint("ws:a", blueprint);
    assert.equal(result.ok, true, result.errors.join("\n"));
    assert.deepEqual(result.normalized, blueprint);
    assert.deepEqual(result.warnings, ["目录还没上报，名字没核对"]);
  }
  const result = validateBlueprint("ws:a", { v: 1, plan: { kind: "spiral" } });
  assert.deepEqual(result.normalized, { v: 1, plan: {} });
  assert.match(result.warnings[1], /spiral/);
});

test("v1 rejects unknown fields, incorrect types, coordinate input, and more than six extras", () => {
  for (const invalid of [
    null, [], {}, { v: "1" }, { v: 3 }, { v: 1, style: null }, { v: 1, plan: { x: 1 } },
    { v: 1, placements: [] }, { v: 1, replace: {} }, { v: 1, fillers: { max: 1.5 } }, { v: 1, style: { palette: -1.5 } },
    { v: 1, plan: { turn: "1" } }, { v: 1, plan: { density: Infinity } }, { v: 1, note: false },
    { v: 1, style: { extras: Array(7).fill("torii") } }, { v: 1, leisure: { only: [undefined] } },
    JSON.parse('{"v":1,"__proto__":{"x":1}}'), { v: 1, note: { toJSON: () => "valid" } },
  ]) {
    const result = validateBlueprint("ws:a", invalid);
    assert.equal(result.ok, false, JSON.stringify(invalid));
    assert.equal(result.normalized, null);
    assert.ok(result.errors.length);
  }
});

test("blueprint size measures raw UTF-8 JSON before note truncation", () => {
  const remaining = 8_192 - Buffer.byteLength(JSON.stringify({ v: 1, note: "" }), "utf8");
  const note = "岛".repeat(Math.floor(remaining / 3)) + "a".repeat(remaining % 3);
  assert.ok(validateBlueprint("ws:a", { v: 1, note }).ok);
  const tooLarge = validateBlueprint("ws:a", { v: 1, note: note + "a" });
  assert.equal(tooLarge.ok, false);
  assert.match(tooLarge.errors[0], /8 KiB/);
  assert.ok(validateBlueprint("ws:a", { v: 2, note }).ok);
  assert.match(validateBlueprint("ws:a", { v: 2, note: "a".repeat(256 * 1024) }).errors[0], /256 KiB/);
});

test("v2 clamps placements radially and resolves models, landmarks, and replacements", () => {
  const result = validateBlueprint("ws:a", {
    v: 2,
    placements: [
      { asset: "tower", x: Number.MAX_VALUE, z: Number.MAX_VALUE, y: -0.25, yaw: Math.PI, scale: 20 },
      { builtin: "tea", x: 0, z: -0.5, yaw: -2, scale: 0.01 },
      { asset: "missing", x: 0, z: 0, yaw: 0, scale: 1 },
      { builtin: "unknownModel", x: 0, z: 0, yaw: 0, scale: 1 },
    ],
    landmark: "tower",
    replace: { houses: "tower", fillers: { bakery: "tower", teaHouse: "tower" } },
  }, catalog(), new Set(["tower"]));
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.equal(result.warnings.length, 6);
  const [asset, builtin] = result.normalized.placements;
  assert.ok(Math.abs(Math.hypot(asset.x, asset.z) - 0.6) < 1e-12);
  assert.equal(asset.x, asset.z);
  assert.equal(asset.y, -0.25);
  assert.equal(asset.yaw, Math.PI);
  assert.equal(asset.scale, 10);
  assert.deepEqual(builtin, { builtin: "tea", x: 0, z: -0.5, yaw: -2, scale: 0.1 });
  assert.deepEqual(result.normalized.replace, { houses: "tower", fillers: { bakery: "tower" } });
  assert.equal(result.normalized.landmark, "tower");
  const missingCatalog = validateBlueprint("ws:a", { v: 2, placements: [{ ...builtin, z: -0.5 }] });
  assert.equal(missingCatalog.normalized.placements[0].z, -0.3);
});

test("v2 requires one model per placement and rejects malformed records even when their IDs are unknown", () => {
  const placement = { asset: "missing", x: 0, z: 0, yaw: 0, scale: 1 };
  for (const invalid of [
    { placements: [{}] }, { placements: [{ ...placement, builtin: "bakery" }] },
    { placements: [{ ...placement, x: "0" }] }, { placements: [{ ...placement, scale: NaN }] },
    { placements: [{ ...placement, y: Infinity }] }, { placements: [{ ...placement, latitude: 1 }] },
    { replace: { fillers: { bakery: [] } } }, { replace: { roads: "asset" } },
    { replace: { fillers: JSON.parse('{"__proto__":"asset"}') } },
  ]) {
    const result = validateBlueprint("ws:a", { v: 2, ...invalid }, catalog());
    assert.equal(result.ok, false, JSON.stringify(invalid));
    assert.equal(result.normalized, null);
  }
});

test("v2 template.blocks.*.items preserves omitted w/d on model items and validates explicit mm w/d", () => {
  const treeId = "asset-11111111-1111-4111-8111-111111111111";
  const towerId = "asset-22222222-2222-4222-8222-222222222222";
  const bp = {
    v: 2,
    template: {
      skeleton: {
        slots: [{ id: "lane_1", zone: "residential", x: -0.25, z: 0.1, w: 120, d: 90, template: "lane_block" }],
      },
      blocks: {
        lane_block: {
          items: [
            { kind: "model", model: treeId, dx: -18, dz: 12 },
            { kind: "model", model: towerId, dx: 20, dz: -10, w: 84, d: 62 },
          ],
        },
      },
    },
  };
  const result = validateBlueprint("ws:a", bp, catalog(), new Set([treeId, towerId]));
  assert.equal(result.ok, true, result.errors.join("\n"));
  const [propItem, sizedItem] = result.normalized.template.blocks.lane_block.items;
  assert.equal(Object.hasOwn(propItem, "w"), false, "omitted w must not be defaulted");
  assert.equal(Object.hasOwn(propItem, "d"), false, "omitted d must not be defaulted");
  assert.equal(sizedItem.w, 84);
  assert.equal(sizedItem.d, 62);
  const stored = validateBlueprint("ws:a", result.normalized, null, null, { stored: true });
  assert.equal(stored.ok, true, stored.errors.join("\n"));
  assert.deepEqual(stored.normalized, result.normalized);

  const badWidth = validateBlueprint("ws:a", {
    v: 2,
    template: {
      skeleton: { slots: [{ x: 0, z: 0, w: 100, d: 100, template: "b1" }] },
      blocks: { b1: { items: [{ kind: "model", model: treeId, w: 700 }] } },
    },
  }, catalog(), new Set([treeId]));
  assert.equal(badWidth.ok, false);
  assert.match(badWidth.errors.join("\n"), /超出范围/);
});

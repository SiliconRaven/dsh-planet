import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { normalizeCatalog, validateBlueprint } from "../lib/host-blueprints.js";
import { buildCatalog, catalogIslands } from "../src/client/blueprintSync.js";
import { buildWorld } from "../src/model/index.js";
import { COAST } from "../src/scene/coast.js";
import { FILLERS } from "../src/scene/fillers.js";
import { LEISURE } from "../src/scene/leisure.js";
import * as styleRegistries from "../src/shared/styles.js";

test("default catalog IDs match the real registries and the host's built-in plans", () => {
  const defaults = buildCatalog();
  const actual = buildCatalog({ styles: styleRegistries, fillers: FILLERS, leisure: LEISURE, coasts: COAST, world: null });
  assert.deepEqual(defaults, actual);
  assert.deepEqual(defaults.styles, Object.keys(styleRegistries.HOUSE_STYLES).sort());
  assert.deepEqual(defaults.biomes, Object.keys(styleRegistries.BIOMES).sort());
  assert.deepEqual(defaults.terrains, Object.keys(styleRegistries.TERRAINS).sort());
  assert.deepEqual(defaults.extras, Object.keys(styleRegistries.EXTRAS).sort());
  assert.deepEqual(defaults.islands, []);
  assert.equal(Object.hasOwn(defaults, "landmarks"), false);
  for (const [key, registry] of [["fillers", FILLERS], ["leisure", LEISURE]]) {
    assert.deepEqual(Object.keys(defaults[key]), Object.keys(registry).sort());
    for (const [look, entries] of Object.entries(registry)) {
      assert.deepEqual(defaults[key][look], entries.map((entry) => entry.id).sort(), look);
    }
  }
  assert.deepEqual(defaults.coasts, Object.keys(COAST).sort());
  assert.deepEqual(defaults.plans, ["axis", "grid", "harbor", "organic", "ringGrid", "square"]);
  for (const kind of defaults.plans) {
    const result = validateBlueprint("ws:a", { v: 1, plan: { kind } });
    assert.equal(result.normalized?.plan.kind, kind, result.errors.join("\n"));
  }
});

test("catalog uses live world identity, growth, and style and passes host normalization", () => {
  const now = Date.UTC(2026, 10, 26);
  const world = buildWorld({
    now,
    workspaces: { items: [
      { workspaceId: "zeta", title: "水乡", path: "C:/workspace/zeta", createdAt: 1 },
      { workspaceId: "Alpha", title: "Alpha", path: "/home/mu/alpha", createdAt: 2 },
    ] },
    sessions: { ids: ["outside", "home"], byId: {
      outside: { cwd: String.raw`C:\Users\mu\My Project`, updatedAt: now - 500 },
      home: { cwd: "/home/mu", updatedAt: now - 100 },
    } },
    islandGrowth: { "ws:zeta": { mode: "manual", level: 5 } },
    projectSizes: { "ws:zeta": { files: 300 } },
    islandStyles: { "ws:zeta": { preset: "jiangnan-water-town" } },
  });
  const report = buildCatalog({ world });
  assert.deepEqual(report.islands, catalogIslands(world));
  assert.deepEqual(report.islands.map(({ key }) => key), ["cwd:c:/users/mu/my project", "raft", "ws:Alpha", "ws:zeta"]);
  const real = world.islands.find(({ id }) => id === "ws:zeta");
  const zeta = report.islands.at(-1);
  assert.deepEqual(zeta, {
    key: "ws:zeta", title: "水乡", kind: "workspace", level: 5, size: real.growth.size,
    layout: { seed: real.seed, floors: real.growth.houses.map(h => h.floors), specialty: real.growth.specialty, lively: real.growth.lively },
    style: { houseStyle: "chinese", biome: "jiangnan", terrain: "lake", palette: real.style.palette,
      extras: ["archBridge", "pavilion", "redLanterns"], preset: "jiangnan-water-town", custom: true },
  });
  assert.equal(report.islands[1].style, null);
  const result = normalizeCatalog(JSON.parse(JSON.stringify(report)));
  assert.equal(result.ok, true, result.errors.join("\n"));
  assert.deepEqual(result.normalized, report);
});

test("custom registries and world collections serialize deterministically", () => {
  const render = () => {};
  const first = {
    styles: { HOUSE_STYLES: { wafu: {}, cottage: {} }, BIOMES: ["sakura", "meadow"], TERRAINS: ["plain"], EXTRAS: ["torii", "sakura"] },
    fillers: { wafu: [{ id: "teahouse", build: render }, { id: "torii", build: render }], cottage: [] },
    leisure: { wafu: ["tea-table"] }, coasts: { rocks: { segment: render }, beach: { segment: render } },
    plans: [{ id: "square" }, "axis"], landmarks: { torii: render },
    world: { islands: [
      { id: "ws:z", title: "Z", kind: "workspace", growth: { level: 4, size: 1.3 },
        style: { custom: true, extras: ["torii", "sakura"], houseStyle: "wafu", biome: "sakura" } },
      { id: "ws:a", title: "A", kind: "workspace", growth: { level: 2, size: 0.9 }, style: "cottage" },
    ] },
  };
  const out = buildCatalog(first);
  assert.deepEqual(out.styles, ["cottage", "wafu"]);
  assert.deepEqual(out.fillers, { cottage: [], wafu: ["teahouse", "torii"] });
  assert.deepEqual(out.leisure, { wafu: ["tea-table"] });
  assert.deepEqual(out.coasts, ["beach", "rocks"]);
  assert.deepEqual(out.plans, ["axis", "square"]);
  assert.deepEqual(out.landmarks, ["torii"]);
  assert.deepEqual(buildCatalog({ styles: ["wafu"], landmarks: [] }).landmarks, []);
  assert.deepEqual(buildCatalog({ styles: { houseStyles: ["wafu"], biomes: [] } }).styles, ["wafu"]);
  assert.equal(normalizeCatalog(out).ok, true);

  const [z, a] = first.world.islands;
  const second = {
    ...first,
    styles: { ...first.styles, HOUSE_STYLES: { cottage: {}, wafu: {} }, BIOMES: ["meadow", "sakura"], EXTRAS: ["sakura", "torii"] },
    fillers: { cottage: [], wafu: [...first.fillers.wafu].reverse() },
    plans: [...first.plans].reverse(),
    world: { islands: [a, { ...z, busy: 10, growth: { ...z.growth, points: 99 },
      style: { biome: "sakura", houseStyle: "wafu", rendererKey: "changed", extras: ["sakura", "torii"], custom: true } }] },
  };
  assert.equal(JSON.stringify(out), JSON.stringify(buildCatalog(second)));
  assert.deepEqual(z.style.extras, ["torii", "sakura"]);
});

test("browser sync module does not include Three or scene models", async () => {
  const { metafile } = await build({
    absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
    entryPoints: ["src/client/blueprintSync.js"], bundle: true, metafile: true,
    platform: "browser", write: false,
  });
  const inputs = Object.keys(metafile.inputs).map((path) => path.replaceAll("\\", "/"));
  assert.ok(inputs.every((path) => !/(^|\/)node_modules\/three\//.test(path)), inputs.join("\n"));
  assert.deepEqual(inputs.filter((path) => /^src\/scene\//.test(path)), ["src/scene/registryIds.js"]);
});

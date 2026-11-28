import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createBlueprintHost, registerBlueprintTools } from "../lib/host-blueprints.js";
import { createDraftHost } from "../lib/host-drafts.js";
import { createIslandSnapshot } from "../lib/host-island-snapshot.js";
import { islandSnapshot, snapshotLayout } from "../src/scene/islandLayoutHost.js";
import { checkPlacementValid } from "../src/scene/inspectBuild.js";

test("both AI draft mutations save the step and return placement conflicts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "planet-island-warnings-"));
  try {
    const key = "ws:conflict";
    const asset = "asset-11111111-1111-4111-8111-111111111111";
    const assets = [{ id: asset, name: "测试小屋", type: "blocks", size: [8, 12, 8], triangles: 12 }];
    const entry = {
      key, title: "测试岛", kind:"workspace", level: 4, size: 1.7, style: "cottage",
      layout: { seed: 17, floors: [1, 2, 2], specialty: [], lively: false },
    };
    const catalog = { styles:["cottage"], biomes:[], terrains:[], extras:[], coasts:[], plans:["square"],
      fillers:{}, leisure:{}, islands:[entry], radius:1.3 };
    const host = createBlueprintHost(dir, { assetIds: () => new Set([asset]) });
    const route = host.routes.find(r => r.path.endsWith("/catalog"));
    assert.equal((await route.fetch(new Request("http://local/api/dsh-planet/catalog", {
      method: "PUT", body: JSON.stringify(catalog),
    }))).status, 200);
    const view = createIslandSnapshot(host, { list: () => assets });
    const drafts = createDraftHost(dir, host, { inspectPlacements:view.warnings });
    const tools = new Map();
    registerBlueprintTools({
      inject(_names, run) { run({ tools:{ register:diagnostic => tools.set(diagnostic.name, diagnostic) } }); },
    }, host, { drafts });
    const run = (tool, args) => tools.get(tool).execute({key,...args}, {agent:{session:{id:"tester"}}});
    const layout = snapshotLayout({ ...islandSnapshot(entry, null, 0, catalog), assets });
    const placement = (x, z) => ({asset,x,z,yaw:0,scale:1});
    const [onRoad] = layout.streets.flatMap(st => st.pts.flatMap(([a,b], i, pts) => i
      ? [0.25,0.5,0.75].map(t => [a*t+pts[i-1][0]*(1-t), b*t+pts[i-1][1]*(1-t)]) : []))
      .filter(([x,z]) => Math.hypot(x,z) > layout.loopR + .02 &&
        checkPlacementValid(layout, {x,z,w:.008,d:.008}).reason === "road");
    assert.ok(onRoad);
    const a = await run("planet_island_apply", {blueprint:{v:2,placements:[placement(0,0),placement(...onRoad)]}});
    assert.equal(a.ok,true);
    assert.match(a.warnings.join("\n"), /placements\[0\].*广场/);
    assert.match(a.warnings.join("\n"), /placements\[1\].*道路/);
    const {x,z} = layout.houses.find(h => checkPlacementValid(layout, {...h,w:.008,d:.008}).reason === "building");
    const b = await run("planet_draft_place", {placement:placement(x,z),note:"试摆住宅用地"});
    assert.equal(b.ok,true);
    assert.match(b.warnings.join("\n"), /placements\[2\].*住宅/);
    assert.equal(drafts.status(key).draft.stepCount, 2);
  } finally { await rm(dir, {force:true,recursive:true}); }
});

test("an AI's draft step is quality-checked at levels 1, 3 and 6, and the player sees it (decision 154)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "planet-island-quality-"));
  try {
    const key = "ws:quality";
    const asset = "asset-22222222-2222-4222-8222-222222222222";
    const assets = [{ id: asset, name: "大仓库", type: "blocks", size: [60, 30, 60], triangles: 12 }];
    const entry = {
      key, title: "质检岛", kind: "workspace", level: 4, size: 1.7, style: "cottage",
      layout: { seed: 23, floors: [1, 2, 2], specialty: [], lively: false },
    };
    const catalog = { styles: ["cottage"], biomes: [], terrains: [], extras: [], coasts: [], plans: ["square"],
      fillers: {}, leisure: {}, islands: [entry], radius: 1.3 };
    const host = createBlueprintHost(dir, { assetIds: () => new Set([asset]) });
    const route = host.routes.find(r => r.path.endsWith("/catalog"));
    await route.fetch(new Request("http://local/api/dsh-planet/catalog", { method: "PUT", body: JSON.stringify(catalog) }));
    const view = createIslandSnapshot(host, { list: () => assets });
    const drafts = createDraftHost(dir, host, { inspectPlacements: view.warnings, inspectQuality: view.quality });
    const tools = new Map();
    registerBlueprintTools({
      inject(_names, run) { run({ tools: { register: d => tools.set(d.name, d) } }); },
    }, host, { drafts });
    const run = (tool, args) => tools.get(tool).execute({ key, ...args }, { agent: { session: { id: "tester" } } });
    // a big warehouse dropped on the plaza: the check finds it, at every level
    const bad = await run("planet_island_apply", { blueprint: { v: 2, placements: [{ asset, x: 0, z: 0, yaw: 0, scale: 1 }] } });
    assert.equal(bad.ok, true);
    assert.equal(bad.quality.pass, false);
    assert.deepEqual(bad.quality.levels.map(l => l.level), [1, 3, 6]);
    assert.ok(bad.quality.problems.length > 0 && bad.quality.problems.every(p => /^[136] 级：/.test(p)), bad.quality.problems.join("\n"));
    assert.match(bad.message, /质量检查.*发现问题/);
    // the player's card reads it from the draft
    const st = drafts.status(key);
    assert.equal(st.draft.quality.pass, false);
    assert.ok(Number.isFinite(st.draft.quality.at));
    assert.ok(drafts.list().drafts[key].quality.problems.length > 0);
    // the map / view tools read the draft as at another level
    const at1 = await view.read(key, true, drafts, 1);
    assert.equal(at1.snapshot.island.growth.level, 1);
    assert.match(await at1.map(), /草稿第 1 步，按 1 级布局/);
    assert.equal((await view.read(key, true, drafts)).snapshot.island.growth.level, 4, "without level: the island's own");
    // a player's own step is not checked
    const mine = await drafts.put(key, { v: 2, style: { palette: 1 } }, { by: "user" });
    assert.equal(mine.ok, true);
    assert.equal(mine.quality, undefined);
  } finally { await rm(dir, { force: true, recursive: true }); }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { registerBlueprintTools } from "../lib/host-blueprints.js";

const island = { key: "cwd:C:/Projects/Test Island", title: "测试岛", kind: "project", level: 2, size: 0.4, style: "chinese" };
const blueprint = { v: 2, placements: [{ asset: "lamp", x: 0, z: 0, yaw: 0, scale: 1 }] };
const history = Array.from({ length: 7 }, (_, index) => ({ rev: 7 - index, blueprint, by: "user", at: 100, bad: false }));
const asset = { id: "lamp", name: "灯", tags: ["照明"], type: "glb", size: [4, 5, 6], ai: true };
const privateAsset = { ...asset, id: "personal", ai: false };
const missingAsset = { ok: false, errors: ["资产不存在"] };
const success = { ok: true, step: 9, stepCount: 9, changed: ["placements"], warnings: [] };
const invalid = { ok: false, errors: ["placements[0].asset is unknown"], warnings: ["scale was clamped"] };
const privateAssetError = { ok: false, errors: ["资产仅可由玩家使用"], warnings: [] };
const unavailableHistory = { ok: false, errors: ["历史版本不存在"], warnings: [] };
const undoTarget = { ok: true, blueprint: null, rev: 0 };
const restoreTarget = { ok: true, blueprint, rev: 3 };

const execFor = (id) => ({ agent: { session: { id } } });

function fixture({ withDrafts = true } = {}) {
  const tools = new Map();
  const calls = [];
  let mount, time = 0;
  let listedAsset = asset;
  const catalog = { styles: ["chinese"], biomes: ["grass"], plans: ["grid"], islands: [island] };
  const record = { key: island.key, rev: 8, current: blueprint, history };
  const host = {
    islands: () => catalog,
    get(key) {
      calls.push(["get", key]);
      return record;
    },
    historyTarget(key, rev) {
      calls.push(["historyTarget", key, rev]);
      return rev === undefined ? undoTarget : rev === 3 ? restoreTarget : unavailableHistory;
    },
    apply() { assert.fail("agent tool tried to apply to the live island"); },
    undo() { assert.fail("agent tool tried to undo the live island"); },
    restore() { assert.fail("agent tool tried to restore the live island"); },
  };
  const drafts = {
    async put(key, value, context) {
      calls.push(["put", key, value, context]);
      return context.note === "invalid" ? invalid : success;
    },
    async historical(key, target, context) {
      calls.push(["historical", key, target, context]);
      return success;
    },
    async place(key, placement, context) {
      calls.push(["place", key, placement, context]);
      return placement.asset === privateAsset.id ? privateAssetError : success;
    },
    async remove(key, index, context) {
      calls.push(["remove", key, index, context]);
      return success;
    },
    status(key) {
      calls.push(["status", key]);
      return {
        key, draft: key === island.key ? {
          blueprint, baseRev: 8, stepCount: 9, at: 100, by: "agent:session-1",
          steps: [{ at: 100, by: "agent:session-1", note: "摆灯", changed: ["placements"] }],
        } : null, outcome: null,
      };
    },
  };
  const assets = {
    list: () => [listedAsset, privateAsset],
    async import(path, name, by) {
      calls.push(["import", path, name, by]);
      return { ok: true, asset };
    },
    async rename(id, name) {
      calls.push(["rename", id, name]);
      if (id !== asset.id) return missingAsset;
      listedAsset = { ...listedAsset, name };
      return { ok: true, asset: listedAsset };
    },
    async tag(id, tags) {
      calls.push(["tag", id, tags]);
      if (id !== asset.id) return missingAsset;
      listedAsset = { ...listedAsset, tags };
      return { ok: true, asset: listedAsset };
    },
  };
  registerBlueprintTools({
    inject(deps, activate) {
      assert.deepEqual(deps, ["tools"]);
      mount = activate;
    },
  }, host, { assets, drafts: withDrafts ? drafts : undefined, now: () => time });
  return {
    tools,
    calls,
    catalog,
    mount: () => mount({ tools: { register: (definition) => tools.set(definition.name, definition) } }),
    run: (name, args, exec) => Promise.resolve(tools.get(name).execute(args, exec)),
    at: (ms) => { time = ms; },
  };
}

test("without a draft service, basic and asset tools register and island writes fail closed", async () => {
  const app = fixture({ withDrafts: false });
  assert.equal(app.tools.size, 0, "host can activate before the tool service arrives");
  app.mount();
  assert.deepEqual([...app.tools.keys()].sort(), [
    "planet_asset_import", "planet_asset_rename", "planet_asset_tag", "planet_assets", "planet_guide", "planet_island_apply", "planet_island_get",
    "planet_island_restore", "planet_island_undo", "planet_islands",
  ]);
  for (const definition of app.tools.values()) {
    assert.match(definition.description, /\p{Script=Han}/u);
    assert.equal(definition.parameters.type, "object");
    assert.ok(!Object.hasOwn(definition.parameters.properties, "by"));
    assert.equal(definition.output.schema.type, "object");
  }
  const listed = await app.run("planet_islands", {});
  assert.deepEqual(listed.islands, [island]);
  assert.deepEqual(listed.styles, app.catalog.styles);
  assert.match(listed.knobs["plan.turn"], /度/);
  assert.match(listed.knobs.placements, /0\.001 等于 1 模型毫米/);

  const got = await app.run("planet_island_get", { key: island.key });
  assert.deepEqual(got.current, blueprint);
  assert.deepEqual(got.history, history.slice(0, 5));
  assert.deepEqual(got.knobs, listed.knobs);
  assert.deepEqual(app.calls, [["get", island.key]]);
  assert.equal((await app.run("planet_island_get", {})).ok, false);
  assert.deepEqual(JSON.parse(app.tools.get("planet_island_get").output.render({}, got)[0].text), got);
  for (const [name, args] of [
    ["planet_island_apply", { key: island.key, blueprint }],
    ["planet_island_undo", { key: island.key }],
    ["planet_island_restore", { key: island.key, rev: 3 }],
  ]) {
    const denied = await app.run(name, args, execFor("s1"));
    assert.equal(denied.ok, false);
    assert.match(denied.errors[0], /草稿服务不可用/);
  }
  assert.deepEqual(app.calls, [["get", island.key]], "the tools did not call any draft or live write");
});

test("island tools stage blueprints, placements and historical targets with a trusted session", async () => {
  const app = fixture();
  app.mount();
  const exec = execFor("session-1");
  const key = island.key;
  const spoof = { by: "user", sessionId: "someone-else" };
  const placement = blueprint.placements[0];
  assert.equal(app.tools.size, 13, "…and planet_guide");
  assert.deepEqual(app.tools.get("planet_draft_place").parameters.required, ["key", "placement", "note"]);
  assert.deepEqual(app.tools.get("planet_draft_remove").parameters.required, ["key", "index", "note"]);
  for (const [name, args] of [
    ["planet_island_apply", { key, blueprint, note: "更新规划" }],
    ["planet_draft_place", { key, placement, note: "摆灯" }],
    ["planet_draft_remove", { key, index: 0, note: "清理灯具" }],
    ["planet_island_undo", { key }],
    ["planet_island_restore", { key, rev: 3 }],
  ]) {
    const { message, ...result } = await app.run(name, args, exec);
    assert.deepEqual(result, success);
    assert.match(message, /第 9 步.*预览.*玩家确认/);
  }
  const status = await app.run("planet_draft_status", { key }, exec);
  assert.deepEqual(status.draft.blueprint, blueprint);
  assert.equal(status.draft.steps[0].note, "摆灯");
  assert.match(status.message, /9 步.*预览.*玩家确认/);
  assert.deepEqual(await app.run("planet_island_apply", { key, blueprint, note: "invalid" }, exec), invalid);
  assert.deepEqual(await app.run("planet_island_restore", { key, rev: 47 }, exec), unavailableHistory);
  assert.deepEqual(await app.run("planet_draft_place", { key, placement: { ...placement, asset: privateAsset.id }, note: "摆放" }, exec), privateAssetError);
  assert.equal((await app.run("planet_island_apply", { key, blueprint, ...spoof }, exec)).ok, false);
  assert.deepEqual(await app.run("planet_asset_import", { path: "C:/Test Models/lamp.glb", name: "灯", ...spoof }, exec), { ok: true, asset });
  assert.deepEqual(await app.run("planet_assets", {}), { assets: [asset, privateAsset] });
  const by = "agent:session-1";
  assert.deepEqual(app.calls, [
    ["put", key, blueprint, { by, note: "更新规划" }],
    ["place", key, placement, { by, note: "摆灯" }],
    ["remove", key, 0, { by, note: "清理灯具" }],
    ["historyTarget", key, undefined], ["historical", key, undoTarget, { by }],
    ["historyTarget", key, 3], ["historical", key, restoreTarget, { by }],
    ["status", key],
    ["put", key, blueprint, { by, note: "invalid" }],
    ["historyTarget", key, 47],
    ["place", key, { ...placement, asset: privateAsset.id }, { by, note: "摆放" }],
    ["import", "C:/Test Models/lamp.glb", "灯", by],
  ]);
});

test("asset metadata tools validate names and string arrays and expose updates in the list", async () => {
  const app = fixture();
  app.mount();
  const exec = execFor("asset-editor"), id = asset.id;
  assert.deepEqual([...app.tools.keys()].filter((name) => name.startsWith("planet_asset_")).sort(),
    ["planet_asset_import", "planet_asset_rename", "planet_asset_tag"]);
  assert.deepEqual(app.tools.get("planet_asset_tag").parameters.properties.tags.items, { type: "string" });
  assert.match(app.tools.get("planet_assets").description, /名称、标签/);

  for (const [name, args] of [
    ["planet_asset_rename", { id }],
    ["planet_asset_rename", { id: "", name: "暖光灯" }],
    ["planet_asset_rename", { id, name: " " }],
    ["planet_asset_rename", { id, name: "暖光灯", by: "user" }],
    ["planet_asset_tag", { id, tags: "照明" }],
    ["planet_asset_tag", { id, tags: { 0: "照明", length: 1 } }],
    ["planet_asset_tag", { id, tags: ["照明", 1] }],
    ["planet_asset_tag", { id, tags: Array(1) }],
    ["planet_asset_tag", { id, tags: [], force: true }],
  ]) assert.equal((await app.run(name, args, exec)).ok, false);
  assert.deepEqual(app.calls, []);

  const renamed = { ...asset, name: "暖光灯" };
  const tags = ["照明", "夜景"];
  const retagged = { ...renamed, tags };
  assert.deepEqual(await app.run("planet_asset_rename", { id, name: renamed.name }, exec), { ok: true, asset: renamed });
  assert.deepEqual(await app.run("planet_asset_tag", { id, tags }, exec), { ok: true, asset: retagged });
  assert.deepEqual(await app.run("planet_assets", {}), { assets: [retagged, privateAsset] });
  assert.deepEqual(await app.run("planet_asset_tag", { id, tags: [] }, exec), { ok: true, asset: { ...retagged, tags: [] } });
  assert.deepEqual(await app.run("planet_asset_rename", { id: "unknown", name: "新名称" }, exec), missingAsset);
  assert.deepEqual(app.calls, [
    ["rename", id, renamed.name], ["tag", id, tags], ["tag", id, []], ["rename", "unknown", "新名称"],
  ]);
});

test("draft tools reject invalid parameters and share a sliding write limit across islands", async () => {
  const app = fixture();
  app.mount();
  const apply = (exec, i) => app.run("planet_island_apply", { key: i % 2 ? island.key : "ws:another", blueprint, note: "invalid" }, exec);
  const session = execFor("limited");
  const key = island.key, placement = blueprint.placements[0], note = "摆放或移除";
  const writes = [
    ["planet_draft_place", { key, placement, note }], ["planet_draft_remove", { key, index: 0, note }],
    ["planet_island_undo", { key }], ["planet_island_restore", { key, rev: 3 }],
  ];
  await Promise.all(Array.from({ length: 25 }, (_, i) => apply(session, i)));
  app.at(30_000);
  for (const [name, args] of writes) assert.equal((await app.run(name, args, session)).ok, true);
  assert.match((await app.run("planet_draft_place", { key, placement }, session)).errors[0], /缺少参数 note/);
  app.at(59_999);
  assert.match((await apply(execFor("limited"), 0)).errors[0], /每分钟最多 30 次/);
  for (const [name, args] of writes) assert.match((await app.run(name, args, session)).errors[0], /每分钟最多 30 次/);
  assert.equal((await app.run("planet_asset_tag", { id: asset.id, tags: ["草稿"] }, session)).ok, true);
  assert.equal((await app.run("planet_draft_status", { key: "ws:no-draft" }, session)).draft, null);
  assert.deepEqual(await apply(execFor("independent"), 0), invalid);
  for (const [name, args] of [
    ["planet_draft_place", { key, placement: [], note }],
    ["planet_draft_place", { key, placement, note: " " }],
    ["planet_draft_remove", { key, index: -1, note }],
    ["planet_draft_remove", { key, index: 1.5, note }],
    ["planet_draft_remove", { key, index: 0 }],
    ["planet_island_restore", { key, rev: 0 }],
    ["planet_draft_status", { key: "bad-key" }],
  ]) assert.equal((await app.run(name, args, execFor("invalid"))).ok, false);
  app.at(60_000);
  await Promise.all(Array.from({ length: 25 }, (_, i) => apply(session, i)));
  assert.match((await apply(session, 0)).errors[0], /每分钟最多 30 次/);
  assert.equal(app.calls.filter(([type]) => type === "put").length, 51);
});

test("apply requests without valid session IDs share one fallback bucket", async () => {
  const app = fixture();
  app.mount();
  const contexts = [undefined, {}, { sessionId: "spoofed" }, execFor(""), execFor(null), execFor(99)];
  const apply = (exec) => app.run("planet_island_apply", { key: island.key, blueprint }, exec);
  const results = await Promise.all(Array.from({ length: 31 }, (_, i) => apply(contexts[i % contexts.length])));
  assert.equal(results.filter((result) => result.ok).length, 30);
  assert.ok(app.calls.every((call) => call[3].by === "agent:unknown"));
  assert.match(results[30].errors[0], /每分钟最多 30 次/);
  assert.equal((await apply(execFor("unknown"))).ok, true);
});

test("planet_island_apply surfaces dropped custom template item warnings as soft warnings without failing pass", async () => {
  const tools = new Map();
  const droppedWarning = "6 级：槽位 lane_west 的 梧桐树 (asset-tree) 在 (-120, 45)mm 放不下（与住宅重叠），已原地跳过";
  registerBlueprintTools(
    { inject: (_deps, cb) => cb({ tools: { register: (d) => tools.set(d.name, d) } }) },
    { islands: () => ({ islands: [island] }), get: () => ({ key: island.key, rev: 1, current: null, history: [] }) },
    {
      drafts: {
        async put() {
          return {
            ok: true,
            step: 1,
            stepCount: 1,
            changed: ["template"],
            warnings: [],
            quality: {
              pass: true,
              errors: [],
              warnings: [droppedWarning],
              problems: [],
              levels: [{ level: 6, pass: true }],
              droppedItems: [{ slotId: "lane_east", label: "报刊亭", reason: "靠近道路" }],
            },
          };
        },
        status: () => ({ key: island.key, draft: null, outcome: null }),
      },
    },
  );
  const res = await tools.get("planet_island_apply").execute(
    { key: island.key, blueprint: { v: 2 } },
    execFor("soft-warn"),
  );
  assert.equal(res.ok, true);
  assert.equal(res.quality.pass, true);
  assert.match(res.message, /通过；软性提醒（warnings，不阻塞通过）/);
  assert.match(res.message, /槽位 lane_west 的 梧桐树/);
  assert.match(res.message, /槽位 lane_east 的 报刊亭.*已原地跳过/);
});

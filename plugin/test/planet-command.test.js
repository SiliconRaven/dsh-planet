import { test } from "node:test";
import assert from "node:assert/strict";
import { registerPlanetCommand } from "../lib/host-planet-command.js";
import { registerBlueprintTools } from "../lib/host-blueprints.js";

const sessionId = "session-a";
const workspace = { id: "workspace-a", sessionIds: [sessionId] };

function commandFixture({ workspaces = [workspace], unavailable = false } = {}) {
  const followups = [], requests = [], calls = [], logs = [];
  let mount, definition, loads = 0;
  const agent = {
    id: "not-the-session",
    session: { id: sessionId, header: { cwd: "/local/projects/current" } },
    followup(message) { followups.push(message); },
  };
  registerPlanetCommand({
    inject(names, activate) {
      assert.deepEqual(names, ["commands"]);
      mount = activate;
    },
  }, {
    presets: {
      async apply(key, name, author) {
        calls.push(["preset", key, name, author]);
        return name === "找不到"
          ? { ok: false, errors: ["预设不存在"] }
          : { ok: true, rev: 10 };
      },
    },
    blueprints: {
      async undo(key, author) { calls.push(["undo", key, author]); return { ok: true, rev: 11 }; },
    },
    async loadUserMessage() {
      loads++;
      if (unavailable) throw Error("module unavailable");
      return (input) => {
        requests.push(input);
        return { constructed: input };
      };
    },
  });
  return {
    followups, requests, calls, logs,
    get loads() { return loads; },
    get definition() { return definition; },
    mount() {
      mount({
        commands: { register: (command) => { definition = command; } },
        get: (name) => name === "workspaceRegistry" && workspaces !== null ? { list: () => workspaces } : undefined,
        logger: { warn: (message) => logs.push(message) },
      });
    },
    run: (rawInput, props = {}) => definition.handler({ rawInput, agent, workspaceId: "untrusted", ...props }),
  };
}

test("/planet registers through optional commands injection and serves Chinese usage and syntax errors", async () => {
  const app = commandFixture();
  assert.equal(app.definition, undefined);
  assert.equal(app.loads, 0);
  app.mount();
  assert.equal(app.definition.name, "planet");
  assert.match(app.definition.input.hint, /预设.*撤销/);
  for (const args of ["", " \t", " --help", " 帮助"]) {
    const result = await app.run(args);
    assert.equal(result.kind, "success");
    assert.match(result.text, /用法.*\/planet <改岛描述>/s);
  }
  assert.match((await app.run(" 预设 ")).text, /预设名称/);
  assert.match((await app.run(" 撤销 多余")).text, /无需额外参数/);
  assert.equal(app.loads, 0);
  assert.deepEqual(app.calls, []);
  assert.deepEqual(app.followups, []);
});

test("/planet forwards the verbatim description as a user message with draft-only workflow", async () => {
  const app = commandFixture({ workspaces: [{ id: "untrusted", sessionIds: ["not-the-session"] }, workspace] });
  app.mount();
  const rawInput = "  把岛改成 科幻港湾\n保留这一行。  ";
  const result = await app.run(rawInput);
  assert.equal(result.kind, "success");
  assert.match(result.text, /预览草稿.*采用/);
  assert.equal(app.loads, 1);
  assert.equal(app.followups.length, 1);
  assert.equal(app.followups[0].constructed, app.requests[0]);
  const { content, source } = app.requests[0];
  assert.deepEqual(source, { kind: "user" });
  assert.deepEqual(content[1], { type: "text", text: rawInput });
  assert.match(content[0].text, /ws:workspace-a/);
  assert.doesNotMatch(content[0].text, /ws:untrusted/);
  assert.match(content[0].text, /planet_island_apply.*planet_asset_import.*planet_draft_place/s);
  assert.match(content[0].text, /每步附一条简短说明.*ai 为 true.*采用/s);
  assert.deepEqual(app.calls, []);
});

test("/planet preset and undo are direct human commands, and an absent or ambiguous workspace never mutates", async () => {
  const app = commandFixture();
  app.mount();
  assert.match((await app.run(" 预设 春天的小岛 ")).text, /套用预设完成.*10/);
  assert.match((await app.run(" 撤销 ")).text, /撤销蓝图完成.*11/);
  const failed = await app.run(" 预设 找不到");
  assert.equal(failed.kind, "error");
  assert.match(failed.text, /预设不存在/);
  assert.deepEqual(app.calls, [
    ["preset", "ws:workspace-a", "春天的小岛", { by: "user" }],
    ["undo", "ws:workspace-a", { by: "user" }],
    ["preset", "ws:workspace-a", "找不到", { by: "user" }],
  ]);
  assert.equal(app.loads, 0);
  assert.deepEqual(app.followups, []);

  for (const workspaces of [null, [{ id: "wrong", sessionIds: ["other"] }], [workspace, { ...workspace, id: "duplicate" }]]) {
    const noTarget = commandFixture({ workspaces });
    noTarget.mount();
    for (const args of [" 预设 春天", " 撤销"]) {
      const denied = await noTarget.run(args);
      assert.equal(denied.kind, "error");
      assert.match(denied.text, /工作区/);
    }
    assert.deepEqual(noTarget.calls, []);
    assert.equal((await noTarget.run(" 更新岛屿 ")).kind, "success");
    const prompt = noTarget.requests[0].content[0].text;
    assert.match(prompt, /planet_islands.*请玩家选定目标/);
    assert.doesNotMatch(prompt, /ws:/);
  }
});

test("/planet leaves direct controls available when DSH's message module cannot load", async () => {
  const app = commandFixture({ unavailable: true });
  app.mount();
  for (let i = 0; i < 2; i++) {
    const result = await app.run(" 加一座小桥 ");
    assert.equal(result.kind, "error");
    assert.match(result.text, /直接发送改岛描述/);
  }
  assert.equal(app.loads, 1);
  assert.match(app.logs[0], /module unavailable/);
  assert.deepEqual(app.followups, []);
  assert.equal((await app.run(" 撤销")).kind, "success");
  assert.equal((await app.run(" 加一座小桥 ", { signal: AbortSignal.abort() })).kind, "error");
});

test("bundle tools transmit IDs and trusted authors and return summaries without embedded model data", async () => {
  const tools = new Map(), calls = [];
  const filename = "C:/My Exports/pond.json", presetId = "preset-one", assetId = "asset-one";
  const unseen = "sensitive-base64-model-data";
  const exec = { agent: { session: { id: sessionId } } };
  const bundles = {
    async exportFile(presets, assets, path) {
      calls.push(["export", presets, assets, path]);
      return { ok: true, path, blob: unseen };
    },
    async importFile(path, author) {
      calls.push(["import", path, author]);
      if (path !== filename) return { ok: false, errors: ["目标不是本地绝对路径"], warnings: [], blob: unseen };
      return {
        ok: true,
        presets: [{ id: presetId, name: "花园", blueprint: { v: 2, placements: [] } }],
        assets: [{ id: assetId, name: "池灯", model: { data: unseen } }],
        warnings: ["池灯已存在"],
      };
    },
  };
  registerBlueprintTools({
    inject(deps, mount) {
      assert.deepEqual(deps, ["tools"]);
      mount({ tools: { register: (definition) => tools.set(definition.name, definition) } });
    },
  }, {}, { bundles });
  const run = (name, args, context = exec) => tools.get("planet_bundle_" + name).execute(args, context);
  assert.equal(tools.size, 10, "bundle tools (and planet_guide) are available independently of presets and drafts");
  const parameters = tools.get("planet_bundle_export").parameters;
  assert.deepEqual(parameters.required, ["path"]);
  assert.deepEqual(parameters.properties.presets.items, { type: "string" });
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(await run("export", { path: filename, presets: [presetId], assets: [assetId] }), { ok: true, path: filename });
  assert.deepEqual(await run("export", { path: filename }), { ok: true, path: filename });
  assert.deepEqual(await run("import", { path: filename }), {
    ok: true, presets: [{ id: presetId, name: "花园" }], assets: [{ id: assetId, name: "池灯" }],
    presetCount: 1, assetCount: 1, warnings: ["池灯已存在"],
  });
  assert.deepEqual(await run("import", { path: "pond.json" }, {}), {
    ok: false, errors: ["目标不是本地绝对路径"], warnings: [],
  });
  const bad = [
    ["export", { path: filename, presets: "all" }],
    ["export", { path: filename, assets: [null] }],
    ["export", { path: filename, assets: [" "] }],
    ["export", { assets: [assetId] }],
    ["import", { path: 123 }],
    ["import", { path: filename, by: "user" }],
  ];
  for (const [name, args] of bad) assert.equal((await run(name, args)).ok, false);
  assert.deepEqual(calls, [
    ["export", [presetId], [assetId], filename],
    ["export", [], [], filename],
    ["import", filename, { by: "agent:session-a" }],
    ["import", "pond.json", { by: "agent:unknown" }],
  ]);
});

test("/planet builds its user message itself, the way DSH does (no dsh-llm dependency)", async () => {
  const { createUserMessage } = await import("../lib/host-planet-command.js");
  const input = { content: [{ type: "text", text: "改成赛博朋克" }], source: { kind: "user" } };
  const m = createUserMessage(input);
  assert.equal(m.role, "user");
  assert.match(m.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(m.content, input.content);
  assert.notEqual(m.content, input.content, "a copy, not the caller's array");
  assert.ok(Object.isFrozen(m) && Object.isFrozen(m.content) && Object.isFrozen(m.content[0]), "frozen all the way down");
  assert.notEqual(createUserMessage(input).id, m.id, "a fresh id each time");
});

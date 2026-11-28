// DSH's own actions from the planet page (src/client/dshActions.js): input checks, the island choice
// for 新对话, and DSH's archive refusal in game words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";
import {
  MAX_PROJECT_NAME, activityLines, archiveRefusal, checkProjectName, checkSessionTitle, errorText, folderName,
  islandIdOf, newChatChoices, projectIslands,
} from "../src/client/dshActions.js";

const NOW = Date.UTC(2026, 10, 24, 12);

function worldOf(name) {
  const p = makePreset(name, NOW);
  return { p, world: buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: NOW, slotMemory: p.slotMemory ?? {} }) };
}

test("project names: trimmed, not empty, not too long, not another project's", () => {
  const projects = [{ workspaceId: "a", title: "alpha" }, { workspaceId: "b", title: "beta" }];
  assert.deepEqual(checkProjectName("  gamma ", projects, "a"), { ok: true, title: "gamma" });
  assert.equal(checkProjectName("   ", projects, "a").ok, false);
  assert.match(checkProjectName("beta", projects, "a").error, /已经有项目叫「beta」/);
  // its own name is not a clash (the caller skips the call when nothing changed)
  assert.deepEqual(checkProjectName("alpha", projects, "a"), { ok: true, title: "alpha" });
  assert.equal(checkProjectName("x".repeat(MAX_PROJECT_NAME + 1), projects, "a").ok, false);
  assert.equal(checkProjectName(null, null, "a").ok, false);
});

test("conversation titles: whitespace folded, not empty", () => {
  assert.deepEqual(checkSessionTitle("  修好\n登录  页 "), { ok: true, title: "修好 登录 页" });
  assert.equal(checkSessionTitle("\t ").ok, false);
  assert.equal(checkSessionTitle(undefined).ok, false);
});

test("新对话 offers the project islands, the selected one first", () => {
  const { world } = worldOf("busy");
  const projects = projectIslands(world);
  assert.ok(projects.length >= 3, "busy has several workspaces");
  assert.ok(projects.every((i) => i.kind === "workspace" && i.workspaceId));
  assert.ok(!projects.some((i) => i.kind === "raft" || i.kind === "auto"));

  // nothing selected: the first project in planet order
  const none = newChatChoices(world, null);
  assert.equal(none.defaultId, projects[0].id);
  assert.equal(none.fromSelection, false);
  assert.equal(none.choices.length, projects.length);
  assert.equal(none.choices[0].workspaceId, projects[0].workspaceId);

  // an island selected: it leads, the rest keep their order
  const pick = projects[2];
  const isl = newChatChoices(world, { kind: "island", islandId: pick.id });
  assert.equal(isl.defaultId, pick.id);
  assert.equal(isl.fromSelection, true);
  assert.equal(isl.choices[0].islandId, pick.id);
  assert.deepEqual(isl.choices.slice(1).map((c) => c.islandId), projects.filter((i) => i !== pick).map((i) => i.id));
  assert.equal(new Set(isl.choices.map((c) => c.islandId)).size, projects.length);

  // a person selected: their island leads (outside or indoors)
  const anyone = Object.entries(world.residents).find(([id, rs]) => rs.length && projects.some((i) => i.id === id));
  const [islandId, rs] = anyone;
  const per = newChatChoices(world, { kind: "person", id: rs[rs.length - 1].id });
  assert.equal(per.defaultId, islandId);
  assert.equal(per.fromSelection, true);
  assert.equal(per.choices[0].people, rs.length);

  // the raft or an auto island selected: not a project, so the first project
  const raft = newChatChoices(world, { kind: "island", islandId: "raft" });
  assert.equal(raft.defaultId, projects[0].id);
  assert.equal(raft.fromSelection, false);
});

test("新对话 with no projects offers nothing", () => {
  const r = newChatChoices(buildWorld({}), null);
  assert.deepEqual(r, { choices: [], defaultId: null, fromSelection: false });
});

test("folder names and island ids", () => {
  assert.equal(folderName("C:\\Users\\dev\\projects\\lighthouse"), "lighthouse");
  assert.equal(folderName("/home/dev/tide-notes/"), "tide-notes");
  assert.equal(folderName("\\\\wsl.localhost\\Ubuntu\\home\\x\\kelp"), "kelp");
  assert.equal(folderName(""), "");
  assert.equal(islandIdOf("w-1"), "ws:w-1");
  // the model's id for a workspace island
  const { p, world } = worldOf("busy");
  const w = p.workspaces.items[0];
  assert.ok(world.islands.some((i) => i.id === islandIdOf(w.workspaceId)));
});

test("DSH's archive refusal while work runs, in game words", () => {
  const err = new Error("workspace session archive failed: workspace/session-active: busy");
  err.name = "WorkspaceArchiveError";
  err.rpcError = { code: "workspace/session-active", message: "busy", details: { activity: [{ kind: "turn", items: [{ id: "t" }] }, { kind: "subagent", items: [{ id: "s1", label: "查日志" }, { id: "s2" }] }] } };
  const act = archiveRefusal(err);
  assert.equal(act.length, 2);
  assert.deepEqual(activityLines(act), ["手上这一轮活", "2 个子代理：查日志、s2"]);
  assert.deepEqual(activityLines([{ kind: "job", items: [{ id: "j", label: "构建" }] }, { kind: "schedule", items: [] }, { kind: "mystery", items: [{}] }]),
    ["1 个后台任务：构建", "0 条定时提醒", "1 项其他工作（mystery）"]);
  // other failures are not a refusal
  const other = new Error("x");
  other.name = "WorkspaceArchiveError";
  other.rpcError = { code: "workspace/not-found", message: "x" };
  assert.equal(archiveRefusal(other), null);
  assert.equal(archiveRefusal(new Error("plain")), null);
  assert.equal(archiveRefusal(null), null);
  assert.deepEqual(activityLines(null), []);
});

import { createRuntime } from "../src/client/runtime.js";
import { startRemodel } from "../src/client/bpEdit.js";

test("error text prefers DSH's own message", () => {
  assert.equal(errorText({ rpcError: { message: "已存在" }, message: "workspace create failed" }), "已存在");
  assert.equal(errorText(new Error("断了")), "断了");
  assert.equal(errorText("文字"), "文字");
  assert.equal(errorText(null), "未知错误");
});

test("startRemodel opens an embedded planet chat window and pre-fills the draft without leaving the planet", async () => {
  const drafts = [];
  const leftPlanet = [];
  const bindings = new Map();
  const ctx = {
    get(name) {
      if (name === "conversation") {
        return {
          input: {
            requestDraftInitialization(binding, options) {
              assert.equal(bindings.get(binding.sessionId), binding);
              drafts.push({ id: binding.sessionId, prompt: options.prompt });
              return "applied";
            },
          },
        };
      }
      return undefined;
    },
    sessions: {
      async create({ workspaceId }) { return { ok: true, value: { sessionId: `s-${workspaceId}-1` } }; },
      retain(id) {
        const binding = { sessionId: id };
        bindings.set(id, binding);
        return { sessionId: id, binding, release() { bindings.delete(id); } };
      },
      binding(id) { return bindings.get(id); },
    },
    uiWorkspace: {
      startSession(wsId, opts) { leftPlanet.push({ wsId, opts }); },
    },
  };
  const rt = createRuntime({ ctx, loadChunk: () => Promise.resolve({}) });
  rt.embedKit = { SessionProvider: () => null, renderSlot: () => null };
  rt.wsSnapshot = { items: [{ workspaceId: "w-recent", updatedAt: 200 }, { workspaceId: "w-old", updatedAt: 100 }] };

  const prompt = await startRemodel(rt, { id: "ws:w-1", workspaceId: "w-1", title: "测试岛" }, "改成赛博朋克", []);
  assert.equal(leftPlanet.length, 0, "does not navigate away to DSH's main conversation page");
  assert.equal(rt.chats.length, 1);
  assert.equal(rt.chats[0].id, "s-w-1-1");
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].id, "s-w-1-1");
  assert.equal(drafts[0].prompt, prompt);

  // Auto island (no workspaceId): opens in most recent workspace inside the planet too
  await startRemodel(rt, { id: "auto:/x", workspaceId: null, title: "自动岛" }, "加座灯塔", []);
  assert.equal(leftPlanet.length, 0);
  assert.equal(rt.chats.length, 2);
  assert.equal(drafts[1].id, "s-w-recent-1");
});

// node --test test/pulse.test.js — src/shared/pulse.js (viewOf, totalsOf, ruleLine) and the phrases
// it shares with the Host (lib/host-rules.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FAMILIES, ruleLine, totalsOf, viewOf } from "../src/shared/pulse.js";
import { liveLine, toolFamily as hostFamily, turnLine } from "../lib/host-rules.js";
import { toolFamily as clientFamily } from "../src/shared/rules.js";
import { apply, def, view } from "../lib/host-projection.js";

const planet = { v: 1, running: false, turns: [], totals: { turns: 9 } };
const pulse = { v: 1, running: false, turns: [] };

test("viewOf: dshPlanet, then agentPulse, then the row's own projectionValues, else null", () => {
  const both = { s1: { values: { dshPlanet: planet, agentPulse: pulse } } };
  assert.equal(viewOf(null, both, "s1"), planet);
  assert.equal(viewOf(null, { s1: { values: { agentPulse: pulse } } }, "s1"), pulse);
  assert.equal(viewOf({ projectionValues: { agentPulse: pulse, dshPlanet: planet } }, {}, "s1"), planet);
  assert.equal(viewOf({ projectionValues: { agentPulse: pulse } }, undefined, "s1"), pulse);
  // the store's projections come first, even over the row's dshPlanet
  assert.equal(viewOf({ projectionValues: { dshPlanet: planet } }, { s1: { values: { agentPulse: pulse } } }, "s1"), pulse);
  assert.equal(viewOf(null, null, "s1"), null);
  assert.equal(viewOf({}, { s2: { values: { dshPlanet: planet } } }, "s1"), null);
  assert.equal(viewOf(null, { s1: { values: { dshPlanet: [], agentPulse: "x" } } }, "s1"), null, "not plain objects");
});

test("totalsOf: view.totals when present (missing families are 0)", () => {
  const t = totalsOf({ totals: { turns: 120, tools: { edit: 40, run: 12, bogus: 9 }, files: 33, firstSeq: 1, lastSeq: 900 }, turns: [] });
  assert.deepEqual(t, {
    turns: 120, tools: { edit: 40, run: 12, read: 0, search: 0, web: 0, agent: 0, think: 0, ask: 0, other: 0 },
    files: 33, outTokens: 0, firstSeq: 1, lastSeq: 900, calls: 52,
  });
  assert.deepEqual(Object.keys(t.tools), FAMILIES);
});

test("totalsOf: derived from an agentPulse view's turns", () => {
  const v = {
    running: false,
    lastEnd: { turn: 230, kind: "completed", seq: 5000 },
    turns: [
      { turn: 229, startSeq: 4900, endSeq: 4950, tools: { str_replace_editor: 3, bash: 2 }, files: ["app.ts", "ui.ts"] },
      { turn: 230, startSeq: 4951, endSeq: 4999, tools: { edit: 1, grep: 2, web_fetch: 1, todo_write: 1 }, files: ["app.ts"] },
    ],
  };
  assert.deepEqual(totalsOf(v), {
    turns: 230, // the last turn number beats the 2 records the window still holds
    tools: { edit: 4, run: 2, read: 0, search: 2, web: 1, agent: 0, think: 1, ask: 0, other: 0 },
    files: 2, firstSeq: 4900, lastSeq: 5000, calls: 10,
  });
  assert.equal(totalsOf({ turns: [{ turn: 0, tools: {} }, { turn: 1, tools: {} }], lastEnd: null }).turns, 2, "or the number of records");
  assert.equal(totalsOf({ running: true, turn: 7, turns: [], lastEnd: { turn: 6 } }).turns, 7, "the running turn counts");
});

test("totalsOf: zeros without a view", () => {
  assert.deepEqual(totalsOf(null), {
    turns: 0, tools: Object.fromEntries(FAMILIES.map((f) => [f, 0])), files: 0, firstSeq: null, lastSeq: null, calls: 0,
  });
});

test("ruleLine: the live tool while running", () => {
  const live = (tool, target) => ruleLine({ running: true, live: { tool, target, seq: 3 }, turns: [] });
  assert.equal(live("str_replace_editor", "app.ts"), "改 app.ts");
  assert.equal(live("bash", "npm test"), "跑 npm test");
  assert.equal(live("read_file", "package.json"), "看 package.json");
  assert.equal(live("grep", "useSessions"), "搜 useSessions");
  assert.equal(live("web_fetch", "threejs.org"), "访问 threejs.org");
  assert.equal(live("subagent", "review"), "派子代理 review");
  assert.equal(live("ask_user", null), "在问你");
  assert.equal(live("todo_write", null), "用 todo_write");
  assert.equal(live("write_file", null), "改文件");
  assert.equal(ruleLine({ running: true, live: null, turns: [] }), "思考中…");
});

test("ruleLine: the last turn when not running", () => {
  const last = (turn) => ruleLine({ running: false, turns: [{ turn: 1, tools: { bash: 1 } }, turn] });
  assert.equal(last({ tools: { str_replace_editor: 3, write: 1 }, files: ["app.ts", "ui.ts", "sim.ts"], targets: ["app.ts", "ui.ts", "sim.ts"] }), "改 app.ts 等 3 个文件");
  assert.equal(last({ tools: { edit: 2, bash: 2 }, files: ["app.ts", "ui.ts", "sim.ts"], targets: [] }), "改 app.ts 等 3 个文件，跑命令 2 次");
  assert.equal(last({ tools: { bash: 2 }, targets: ["npm test"] }), "跑 npm test");
  assert.equal(last({ tools: { bash: 1, pwsh: 1 }, targets: ["npm test", "git status"] }), "跑命令 2 次");
  assert.equal(last({ tools: { edit: 1 }, files: ["app.ts"] }), "改 app.ts");
  assert.equal(last({ tools: { grep: 3, read_file: 2 }, targets: ["x", "y"] }), "看文件 2 次，搜索 3 次");
  assert.equal(last({ tools: { bash: 1 }, targets: ["npm test"], endKind: "error" }), "出错：跑 npm test");
  assert.equal(last({ tools: {}, text: "好的，  我看了一下这个问题。", endKind: "completed" }), "好的， 我看了一下这个问题。");
  assert.equal(last({ tools: {}, text: "", endKind: "aborted" }), "这一轮中止了");
  assert.equal(last({ tools: {}, text: "" }), "聊了几句");
  const long = last({ tools: {}, text: "这是一段非常非常长的回复，长到一个气泡里放不下，所以要截断并加上省略号才行" });
  assert.equal(long.length, 30);
  assert.ok(long.endsWith("…"));
  assert.equal(ruleLine({ running: false, turns: [] }), null);
  assert.equal(ruleLine(null), null);
});

test("long names are shortened so the count still shows", () => {
  const line = turnLine({ tools: { edit: 3 }, files: ["a-really-long-component-name.tsx", "b.ts", "c.ts"] });
  assert.match(line, /等 3 个文件$/);
  assert.ok(line.length <= 30);
  assert.ok(liveLine({ tool: "bash", target: "x".repeat(60) }).length <= 30);
});

test("the Host's families match the client's (src/shared/rules.js)", () => {
  for (const name of ["str_replace_editor", "write", "edit", "apply_patch", "read", "view", "cat", "grep", "glob", "search_files", "find",
    "bash", "pwsh", "shell", "exec_command", "web_fetch", "fetch", "subagent", "agent_team", "spawn", "ask_user", "todo_write", "", null,
    "run_code", "terminal_send", "job_output", "session_search", "skill", "present", "send_message", "create_goal", "mcp__x__y", "mystery"]) {
    assert.equal(hostFamily(name), clientFamily(name), String(name));
  }
});

test("a dshPlanet view folded by the Host reads back through the helpers", () => {
  let s = def.init();
  const events = [
    { seq: 1, type: "turn/start", data: { turn: 1 } },
    { seq: 2, type: "tool/call", data: { callId: "a", name: "edit", arguments: { file_path: "/r/app.ts" } } },
    { seq: 3, type: "tool/call", data: { callId: "b", name: "edit", arguments: { file_path: "/r/ui.ts" } } },
    { seq: 4, type: "tool/call", data: { callId: "c", name: "bash", arguments: { command: "npm test" } } },
  ];
  for (const e of events) s = apply(s, e);
  const v = view(s);
  assert.equal(viewOf(null, { x: { values: { dshPlanet: v } } }, "x"), v);
  assert.equal(ruleLine(v), "跑 npm test");
  s = apply(s, { seq: 5, type: "turn/end", data: { turn: 1, reason: { kind: "completed" } } });
  assert.equal(ruleLine(view(s)), "改 app.ts 等 2 个文件，跑命令 1 次");
  const t = totalsOf(view(s));
  assert.deepEqual([t.turns, t.files, t.calls, t.tools.edit, t.tools.run, t.firstSeq, t.lastSeq], [1, 2, 3, 2, 1, 1, 5]);
  // the same numbers derived as if it were an agentPulse view (no totals)
  const { totals, ...pulseLike } = view(s); // eslint-disable-line no-unused-vars
  const d = totalsOf(pulseLike);
  assert.deepEqual([d.turns, d.files, d.calls, d.tools.edit, d.tools.run], [1, 2, 3, 2, 1]);
});

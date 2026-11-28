// node --test test/projection.test.js — the Host's dshPlanet session projection (lib/host-projection.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, def, INITIAL, MAX_FILE_KEYS, MAX_TURNS, plainObjectSchema, view } from "../lib/host-projection.js";

/** Deep-freeze so any mutation of a previous state throws. */
function freeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) freeze(v);
  }
  return o;
}

function fold(events, from = def.init()) {
  let s = from;
  for (const e of events) s = freeze(apply(s, e));
  return s;
}

const ev = (seq, type, data) => ({ seq, type, data });
const call = (seq, turn, callId, name, args) => ev(seq, "tool/call", { turn, step: 1, callId, name, arguments: args });
const result = (seq, turn, callId) => ev(seq, "tool/result", { turn, step: 1, message: { toolCallId: callId, source: { kind: "tool", callId } } });

/** Two turns: reads, edits (one file twice, once by another spelling of its path), a command, an approval. */
const SESSION = [
  ev(1, "turn/start", { turn: 1, agent: {} }),
  ev(2, "user/message", { content: [{ type: "text", text: "修一下登录超时" }], source: { kind: "user" } }),
  ev(3, "request/header", { header: { config: { provider: "deepseek-account", model: "deepseek-pro" } } }),
  call(4, 1, "c1", "read_file", JSON.stringify({ path: "C:\\proj\\src\\app.ts" })),
  result(5, 1, "c1"),
  call(6, 1, "c2", "str_replace_editor", { command: "str_replace", path: "C:\\proj\\src\\app.ts", old_str: "a", new_str: "b" }),
  result(7, 1, "c2"),
  call(8, 1, "c3", "edit", { file_path: "c:/proj/src/APP.ts", old_string: "b", new_string: "c" }),
  result(9, 1, "c3"),
  call(10, 1, "c4", "write", { file_path: "C:/proj/src/login.ts", content: "x" }),
  result(11, 1, "c4"),
  ev(12, "approval/asked", { id: "a1", toolName: "bash", callId: "c5" }),
  ev(13, "approval/decided", { id: "a1", outcome: "allowed-once" }),
  call(14, 1, "c5", "bash", { command: "npm test\nnpm run lint" }),
  result(15, 1, "c5"),
  ev(16, "assistant/message", { turn: 1, step: 3, message: { id: "m1", content: [{ type: "text", text: "改好了，  测试都过了。" }] }, usage: { inputTokens: 9000, outputTokens: 1500 } }),
  ev(17, "turn/end", { turn: 1, reason: { kind: "completed" } }),
  ev(18, "turn/start", { turn: 2, agent: {} }),
  call(19, 2, "d1", "edit", { file_path: "C:/proj/src/app.ts", old_string: "c", new_string: "d" }),
  call(20, 2, "d2", "grep", { pattern: "timeout" }),
  call(21, 2, "d3", "web_fetch", { url: "https://example.com/docs" }),
  call(22, 2, "d4", "subagent", { task: "review" }),
  call(23, 2, "d5", "ask_user", { question: "要不要改默认值？" }),
  call(24, 2, "d6", "todo_write", { todos: [] }),
  ev(25, "turn/end", { turn: 2, reason: { kind: "error", message: "boom" } }),
];

test("apply over a realistic session: agentPulse fields and lifetime totals", () => {
  const s = fold(SESSION);
  assert.equal(s.running, false);
  assert.equal(s.turn, 2);
  assert.deepEqual(s.openTools, []);
  assert.equal(s.openApprovals, 0);
  assert.equal(s.live, null);
  assert.deepEqual(s.lastEnd, { turn: 2, kind: "error", seq: 25 });
  assert.equal(s.model, "deepseek-account/deepseek-pro");
  assert.equal(s.turns.length, 2);

  const [t1, t2] = s.turns;
  assert.deepEqual(t1.tools, { read_file: 1, str_replace_editor: 1, edit: 1, write: 1, bash: 1 });
  assert.deepEqual(t1.targets, ["app.ts", "APP.ts", "login.ts", "npm test"]);
  assert.deepEqual(t1.files, ["app.ts", "APP.ts", "login.ts"], "the per-turn list is by short name, like agentPulse");
  assert.equal(t1.approvals, 1);
  assert.equal(t1.text, "改好了， 测试都过了。");
  assert.equal(t1.model, "deepseek-account/deepseek-pro");
  assert.deepEqual([t1.startSeq, t1.endSeq, t1.endKind], [1, 17, "completed"]);
  assert.deepEqual([t2.startSeq, t2.endSeq, t2.endKind], [18, 25, "error"]);
  assert.equal(t2.text, "");

  assert.deepEqual(s.totals, {
    turns: 2,
    tools: { edit: 4, run: 1, read: 1, search: 1, web: 1, agent: 1, think: 1, ask: 1, other: 0 },
    // app.ts (three spellings of one Windows path) + login.ts
    files: 2,
    outTokens: 1500,
    inTokens: 9000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    firstSeq: 1,
    lastSeq: 25,
  });
});

test("assistant message usage counts uncached input, output and both cache buckets independently", () => {
  const events = [
    ev(1, "assistant/message", { usage: {
      inputTokens: 100, outputTokens: 25, cacheReadTokens: 700, cacheWriteTokens: 80, reasoningTokens: 10, totalTokens: 905,
    } }),
    ev(2, "assistant/attempt", { usage: { inputTokens: 5000, outputTokens: 5000, cacheReadTokens: 5000 } }),
    ev(3, "assistant/message", { usage: { inputTokens: 40, outputTokens: 4.6 } }),
    ev(4, "assistant/message", { usage: { inputTokens: "500", outputTokens: -50, cacheReadTokens: Infinity, cacheWriteTokens: NaN } }),
    ev(5, "assistant/message", { usage: { cacheWriteTokens: 5 } }),
  ];
  const s = fold(events);
  const { inTokens, outTokens, cacheReadTokens, cacheWriteTokens, firstSeq, lastSeq } = view(s).totals;
  assert.deepEqual([inTokens, outTokens, cacheReadTokens, cacheWriteTokens, firstSeq, lastSeq], [140, 30, 700, 85, 1, 5]);
  const partial = fold(events.slice(0, 3));
  assert.equal(apply(partial, events[3]), partial);
});

test("live, open tools and approvals while a turn runs", () => {
  const mid = fold(SESSION.slice(0, 12));
  assert.equal(mid.running, true);
  assert.deepEqual(mid.live, { tool: "write", target: "login.ts", seq: 10 });
  assert.deepEqual(mid.openTools, [], "every call so far has its result");
  assert.equal(mid.openApprovals, 1);
  const calling = apply(mid, call(14, 1, "c5", "bash", { command: "npm test" }));
  assert.deepEqual(calling.openTools, [{ callId: "c5", name: "bash" }]);
  assert.deepEqual(calling.live, { tool: "bash", target: "npm test", seq: 14 });
  assert.equal(calling.totals.lastSeq, 14);
});

test("ignored events return the same reference; seqs move only with real changes", () => {
  const s = fold(SESSION.slice(0, 17));
  for (const e of [
    ev(30, "agent/status", { status: "idle" }),
    ev(31, "tool/result", { message: { toolCallId: "nope" } }),
    ev(32, "approval/decided", { id: "x" }),
    ev(33, "assistant/message", { message: { content: [{ type: "reasoning", text: "…" }] } }),
    ev(34, "request/header", { header: { config: { provider: "deepseek-account", model: "deepseek-pro" } } }),
    ev(35, "user/message", { content: [{ type: "text", text: "hi" }], source: { kind: "user" } }),
    null,
    { seq: 36 },
  ]) assert.equal(apply(s, e), s, JSON.stringify(e));
  assert.equal(s.totals.lastSeq, 17);
});

test("a repeated start of the current turn replaces it and is not counted again", () => {
  const s = fold([ev(1, "turn/start", { turn: 1 }), call(2, 1, "c", "bash", { command: "ls" }), ev(3, "turn/start", { turn: 1 })]);
  assert.equal(s.totals.turns, 1);
  assert.equal(s.turns.length, 1);
  assert.deepEqual(s.turns[0].tools, {}, "the record starts over");
  assert.equal(s.totals.tools.run, 1, "lifetime tool counts keep the call");
});

test("turns are capped at 200; totals.turns is not", () => {
  const events = [];
  let seq = 1;
  for (let t = 1; t <= 250; t++) {
    events.push(ev(seq++, "turn/start", { turn: t }));
    events.push(call(seq++, t, `c${t}`, "bash", { command: `step ${t}` }));
    events.push(ev(seq++, "turn/end", { turn: t, reason: { kind: "completed" } }));
  }
  const s = fold(events);
  assert.equal(s.turns.length, MAX_TURNS);
  assert.equal(s.turns[0].turn, 51);
  assert.equal(s.turns.at(-1).turn, 250);
  assert.equal(s.totals.turns, 250);
  assert.equal(s.totals.tools.run, 250);
  assert.deepEqual([s.totals.firstSeq, s.totals.lastSeq], [1, seq - 1]);
});

test("distinct files: the key set stops at 2000, past it every new file just counts", () => {
  let s = fold([ev(1, "turn/start", { turn: 1 })]);
  let seq = 2;
  for (let i = 0; i < MAX_FILE_KEYS + 100; i++) s = apply(s, call(seq++, 1, `e${i}`, "write_file", { path: `/repo/f${i}.js` }));
  assert.equal(s.fileKeys.length, MAX_FILE_KEYS);
  assert.equal(s.totals.files, MAX_FILE_KEYS + 100);
  s = apply(s, call(seq++, 1, "again", "edit", { file_path: "/repo/f7.js" }));
  assert.equal(s.totals.files, MAX_FILE_KEYS + 100, "a file in the set is not counted twice");
  assert.equal(s.totals.tools.edit, MAX_FILE_KEYS + 101);
  // per-turn lists stay small
  assert.equal(s.turns[0].files.length, 5);
  assert.equal(s.turns[0].targets.length, 5);
  assert.ok(Object.keys(s.turns[0].tools).length <= 12);
});

test("wire view: plain JSON without the file keys, the same object for the same state", () => {
  const s = fold(SESSION);
  const v = view(s);
  assert.equal(v.fileKeys, undefined);
  assert.equal(view(s), v);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.deepEqual(Object.keys(v).sort(), ["lastEnd", "live", "model", "openApprovals", "openTools", "running", "totals", "turn", "turns", "v"]);
  assert.ok(JSON.stringify(v).length < 4000);
  assert.equal(view(INITIAL).fileKeys, undefined);
});

test("registration definition", () => {
  assert.equal(def.key, "dshPlanet");
  assert.equal(def.stateVersion, 3);
  assert.equal(def.init(), INITIAL);
  assert.equal(def.apply, apply);
  assert.equal(def.wire.view, view);
  assert.equal(def.stateSchema.parse(INITIAL), INITIAL);
  assert.equal(def.wire.viewSchema, plainObjectSchema);
  for (const bad of [null, 1, "x", [], Promise.resolve({})]) assert.throws(() => plainObjectSchema.parse(bad));
});

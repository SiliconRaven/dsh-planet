// 找人's conversation-content search, the pure part (src/client/contentSearch.js): what is sent, how
// DSH's answers are read (hits, switched off, superseded, failed), who each hit is, and the marks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";
import {
  SEARCH_MAX, hitRows, isAborted, isSearchOff, markParts, searchOutcome, searchQuery,
} from "../src/client/contentSearch.js";

const NOW = Date.UTC(2026, 10, 25, 12);

test("searchQuery: trimmed, at least 2 characters, at most 500", () => {
  assert.equal(searchQuery(""), "");
  assert.equal(searchQuery(" a "), "");
  assert.equal(searchQuery("测"), "");
  assert.equal(searchQuery(" 测试 "), "测试");
  assert.equal(searchQuery("ab"), "ab");
  assert.equal(searchQuery(null), "");
  assert.equal([...searchQuery("字".repeat(800))].length, SEARCH_MAX);
  // characters, not UTF-16 units: an emoji is one
  assert.equal(searchQuery("🐳"), "");
  assert.equal(searchQuery("🐳🐳"), "🐳🐳");
});

test("switched off: SESSION_QUERY_SEARCH_DISABLED, or the gateway/internal error it is folded into", () => {
  // what a stock DSH answers (dsh-api-session-controller index.js: RemoteError gateway/internal)
  assert.equal(isSearchOff({ code: "gateway/internal", message: "session search failed: SessionQueryError: session search is disabled: this deployment configures the session-query index with openAt \"never\"" }), true);
  assert.equal(isSearchOff({ code: "gateway/internal", message: "session search failed: Error: boom" }), true);
  assert.equal(isSearchOff({ code: "gateway/internal", message: "session search is unavailable: this deployment does not mount @deepseek-ai/dsh-session-query" }), true);
  assert.equal(isSearchOff(new Error("SESSION_QUERY_SEARCH_DISABLED")), true);
  assert.equal(isSearchOff({ code: "SESSION_QUERY_SEARCH_DISABLED", message: "off" }), true);
  assert.equal(isSearchOff({ rpcError: { code: "gateway/internal" }, message: "session search failed: x" }), true);
  // other failures are failures
  assert.equal(isSearchOff({ code: "gateway/internal", message: "connection lost" }), false);
  assert.equal(isSearchOff({ code: "session/bad-query", message: "query must not be blank" }), false);
  assert.equal(isSearchOff(null), false);
  assert.equal(isAborted({ code: "gateway/cancelled" }), true);
  assert.equal(isAborted({ name: "AbortError" }), true);
  assert.equal(isAborted({ code: "gateway/internal" }), false);
});

test("searchOutcome: hits (one per session), off, aborted, error", () => {
  const ok = { ok: true, value: { items: [{ sessionId: "a", snippet: "x" }, { sessionId: "a", snippet: "again" }, { sessionId: "b" }, null, { snippet: "no id" }], hasMore: true } };
  assert.deepEqual(searchOutcome(ok), { kind: "hits", items: [{ sessionId: "a", snippet: "x" }, { sessionId: "b", snippet: "" }], hasMore: true });
  assert.deepEqual(searchOutcome({ ok: true, value: { items: [], hasMore: false } }), { kind: "hits", items: [], hasMore: false });
  const off = { ok: false, error: { code: "gateway/internal", message: "session search failed: SessionQueryError: session search is disabled" } };
  assert.deepEqual(searchOutcome(off), { kind: "off" });
  assert.deepEqual(searchOutcome(null, { thrown: new Error("SESSION_QUERY_SEARCH_DISABLED: off") }), { kind: "off" });
  assert.deepEqual(searchOutcome({ ok: false, error: { code: "gateway/cancelled", message: "aborted" } }), { kind: "aborted" });
  assert.deepEqual(searchOutcome(ok, { aborted: true }), { kind: "aborted" }, "a superseded call's answer is dropped");
  assert.equal(searchOutcome({ ok: false, error: { code: "x", message: "boom" } }).kind, "error");
  assert.equal(searchOutcome({ ok: false, error: { code: "x", message: "boom" } }).message, "boom");
  assert.equal(searchOutcome(undefined).kind, "error");
  assert.equal(searchOutcome({ ok: true, value: {} }).kind, "error");
});

test("hitRows: the person (or apprentice) on the planet, else the archived one, else nobody", () => {
  const p = makePreset("swarm", NOW);
  const world = buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: NOW, slotMemory: p.slotMemory ?? {} });
  const person = world.roster.find((e) => !e.sub);
  const sub = world.roster.find((e) => e.sub);
  assert.ok(person && sub, "swarm has people and apprentices");
  const w2 = { ...world, archived: [{ id: "gone", name: "苏晴", title: "旧任务" }] };
  const rows = hitRows(w2, [{ sessionId: person.id, snippet: "a" }, { sessionId: sub.id, snippet: "b" }, { sessionId: "gone", snippet: "c" }, { sessionId: "nobody", snippet: "d" }]);
  assert.equal(rows[0].entry.id, person.id);
  assert.equal(rows[1].entry.sub, true);
  assert.equal(rows[2].entry, null);
  assert.equal(rows[2].archived.name, "苏晴");
  assert.equal(rows[3].entry, null);
  assert.equal(rows[3].archived, null);
  assert.deepEqual(hitRows(null, null), []);
});

test("markParts: the phrase marked wherever it is, case-insensitive; else its words", () => {
  const join = (parts) => parts.map((p) => (p.hit ? `[${p.text}]` : p.text)).join("");
  assert.equal(join(markParts("测试一直超时，改了超时以后测试都过了", "超时")), "测试一直[超时]，改了[超时]以后测试都过了");
  assert.equal(join(markParts("Read the README first", "readme")), "Read the [README] first");
  assert.equal(join(markParts("timeout in the test runner", "test timeout")), "[timeout] in the [test] runner");
  assert.equal(join(markParts("nothing here", "zzz")), "nothing here");
  assert.equal(join(markParts("a  b\n c", "")), "a b c");
  assert.deepEqual(markParts("", "x"), []);
  // regex characters are literal
  assert.equal(join(markParts("cost (a+b) * 2", "(a+b)")), "cost [(a+b)] * 2");
});

test("markParts: a match far into a long snippet keeps a little of what comes before it", () => {
  const s = `${"前面很长的一段话".repeat(8)}这里提到了关键字，后面还有。`;
  const parts = markParts(s, "关键字", { lead: 10 });
  assert.equal(parts[0].text.startsWith("…"), true);
  assert.equal([...parts[0].text].length, 11);
  assert.equal(parts[1].text, "关键字");
  // a match near the start: the snippet is untouched
  assert.equal(markParts("关键字在最前面", "关键字")[0].text, "关键字");
  // the cut does not start on punctuation
  assert.equal(markParts(`${"字".repeat(40)}，然后关键字`, "关键字", { lead: 3 })[0].text, "…然后");
});

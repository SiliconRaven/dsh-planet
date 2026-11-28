// 星球外的通知: which status changes become notices, the sidebar numbers, the words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeCounts, noticeEvents, noticeText, pickNotices } from "../src/client/notices.js";

const ask = (reason) => ({ running: true, pendingInteraction: { kind: "approval", toolName: "write_file", reason } });
const q = () => ({ running: true, pendingInteraction: { kind: "question" } });
const done = () => ({ running: false, completionUnread: true });
const busy = () => ({ running: true });

test("events: only what changed; the first snapshot replays nothing", () => {
  const a = new Map([["s1", busy()], ["s2", ask("写入 a.md")]]);
  assert.deepEqual(noticeEvents(null, a), []);
  const b = new Map([["s1", ask("写入 b.md")], ["s2", ask("写入 a.md")], ["s3", q()]]);
  assert.deepEqual(noticeEvents(a, b).map((e) => [e.id, e.kind, e.reason]), [["s1", "ask", "写入 b.md"], ["s3", "question", null]]);
  const c = new Map([["s1", done()], ["s2", busy()], ["s3", q()]]);
  assert.deepEqual(noticeEvents(b, c).map((e) => [e.id, e.kind]), [["s1", "done"]]);
  // done that is already read, or still asking, is no "done"
  assert.deepEqual(noticeEvents(c, new Map([["s1", done()]])), []);
});

test("badge: people who need you, and finished ones; hidden sessions left out", () => {
  const st = new Map([["s1", ask()], ["s2", q()], ["s3", done()], ["s4", busy()], ["s5", ask()]]);
  assert.deepEqual(badgeCounts(st), { need: 3, done: 1 });
  assert.deepEqual(badgeCounts(st, new Set(["s5", "s3"])), { need: 2, done: 0 });
  assert.deepEqual(badgeCounts(null), { need: 0, done: 0 });
});

test("pick: nothing while the planet is in front, not the conversation you look at, no repeats within 30 s", () => {
  const evs = [{ id: "s1", kind: "ask" }, { id: "s2", kind: "done" }];
  assert.deepEqual(pickNotices(evs, { planetActive: true }), []);
  const last = new Map();
  assert.deepEqual(pickNotices(evs, { viewingId: "s2", last, now: 1000 }).map((e) => e.id), ["s1"]);
  assert.deepEqual(pickNotices(evs, { last, now: 20000 }).map((e) => e.id), ["s2"]);
  assert.deepEqual(pickNotices(evs, { last, now: 40000 }).map((e) => e.id), ["s1"]);
});

test("words: name and task, what is asked, clipped", () => {
  const t = noticeText({ kind: "ask", reason: "写入 src/scene/index.js 以及另外很多很多很多文件的一长串说明" }, "艾丽丝", "修复登录超时");
  assert.equal(t.tone, "warning");
  assert.match(t.text, /^艾丽丝（修复登录超时）在请示：写入 src/);
  assert.ok(t.text.endsWith("…"));
  assert.equal(noticeText({ kind: "done" }, null, "写周报").text, "写周报交差了");
  assert.equal(noticeText({ kind: "question" }, "林深", null).title, "林深有话问你");
});

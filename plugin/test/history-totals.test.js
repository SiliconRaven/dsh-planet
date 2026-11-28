// Growth of conversations older than the plugin (lib/host-history.js, 2026-11-28).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHistoryTotals, foldPersisted, MAX_IDS } from "../lib/host-history.js";

/** A persisted log: one turn, an edit and a read, one assistant message with usage and text. */
const LOG = (out = 1500) => [
  { seq: 0, type: "turn/start", data: { turn: 1 } },
  { seq: 1, type: "tool/call", data: { turn: 1, callId: "c1", name: "edit_file", args: { path: "/secret/a.js", text: "PRIVATE ARG" } } },
  { seq: 2, type: "tool/result", data: { turn: 1, callId: "c1", ok: true } },
  { seq: 3, type: "tool/call", data: { turn: 1, callId: "c2", name: "read_file", args: { path: "/secret/b.js" } } },
  { seq: 4, type: "tool/result", data: { turn: 1, callId: "c2", ok: true } },
  { seq: 5, type: "assistant/message", data: { turn: 1, step: 1, content: "PRIVATE REPLY", usage: { outputTokens: out, inputTokens: 10 } } },
  { seq: 6, type: "turn/end", data: { turn: 1 } },
];

function fakePersistence(logs) {
  const opened = [];
  return {
    opened,
    revisions: Object.fromEntries(Object.keys(logs).map((id) => [id, "r1"])),
    async list() { return Object.keys(logs).map((id) => ({ header: { id }, revision: this.revisions[id] })); },
    async open(id, mode) {
      assert.equal(mode, "read", "read-only handle");
      if (!logs[id]) { const e = new Error("gone"); e.name = "SessionPersistenceNotFoundError"; throw e; }
      opened.push(id);
      return { inheritedEventCount: 0, async read(from) { return { events: logs[id].slice(from) }; }, async close() {} };
    },
  };
}

test("foldPersisted: the dshPlanet totals of a saved log, counts only", async () => {
  const p = fakePersistence({ a: LOG(4000) });
  const t = await foldPersisted(p, "a");
  assert.equal(t.outTokens, 4000);
  assert.equal(t.turns, 1);
  assert.ok(t.tools.edit >= 1 || Object.values(t.tools).reduce((n, v) => n + v, 0) >= 2, JSON.stringify(t));
  assert.deepEqual(Object.keys(t).sort(), ["files", "outTokens", "tools", "turns"]);
  assert.ok(!JSON.stringify(t).includes("PRIVATE") && !JSON.stringify(t).includes("secret"), "no content, no paths");
});

test("history totals: folded in the background, cached per revision, live and unknown sessions handled", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dpl-hist-"));
  try {
    const persistence = fakePersistence({ a: LOG(2000), b: LOG(6000) });
    const liveState = { totals: { turns: 9, tools: { run: 2 }, files: 1, outTokens: 777, fileKeys: ["x"] } };
    const ctx = {
      sessionPersistence: persistence,
      sessions: { get: (id) => (id === "live" ? { id } : undefined) },
      sessionProjections: { stateOf: (s, key) => (key === "dshPlanet" ? liveState : undefined) },
    };
    const h = createHistoryTotals(ctx, dir);
    const first = await h.totalsFor(["a", "b", "live", "nope"]);
    assert.equal(first.pending, 2, "a and b are folded in the background");
    assert.deepEqual(first.totals.live, { turns: 9, tools: { run: 2 }, files: 1, outTokens: 777 }, "a loaded session: its own projection, without file keys");
    assert.ok(!("nope" in first.totals), "unknown ids are left out");
    await h.drain();
    const second = await h.totalsFor(["a", "b"]);
    assert.equal(second.pending, 0);
    assert.equal(second.totals.a.outTokens, 2000);
    assert.equal(second.totals.b.outTokens, 6000);
    // saved: a new host (restart) answers from the cache without opening the logs again
    const saved = readFileSync(join(dir, "history-totals-cache.json"), "utf8");
    assert.ok(!saved.includes("PRIVATE") && !saved.includes("secret"));
    const opened = persistence.opened.length;
    const h2 = createHistoryTotals(ctx, dir);
    const third = await h2.totalsFor(["a", "b"]);
    assert.equal(third.pending, 0);
    assert.equal(third.totals.b.outTokens, 6000);
    assert.equal(persistence.opened.length, opened, "nothing read again");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("history totals: a changed log keeps its old totals until folded again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dpl-hist-"));
  try {
    let t = 0;
    const logs = { a: LOG(2000) };
    const persistence = fakePersistence(logs);
    const ctx = { sessionPersistence: persistence, sessions: { get: () => undefined }, sessionProjections: {} };
    const h = createHistoryTotals(ctx, dir, { now: () => t });
    await h.totalsFor(["a"]);
    await h.drain();
    logs.a = LOG(5000);
    persistence.revisions.a = "r2";
    t += 2 * 60 * 60 * 1000; // past the listing's minute and the refold hour
    const r = await h.totalsFor(["a"]);
    assert.equal(r.totals.a.outTokens, 2000, "old totals meanwhile");
    assert.equal(r.pending, 1);
    await h.drain();
    assert.equal((await h.totalsFor(["a"])).totals.a.outTokens, 5000);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("history totals route: POST ids, bounded", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dpl-hist-"));
  try {
    const ctx = { sessionPersistence: fakePersistence({ a: LOG() }), sessions: { get: () => undefined }, sessionProjections: {} };
    const [route] = createHistoryTotals(ctx, dir).routes;
    assert.equal(route.path, "/api/dsh-planet/history-totals");
    const bad = await route.fetch(new Request("http://x/", { method: "POST", body: "{" }));
    assert.equal(bad.status, 400);
    const many = Array.from({ length: MAX_IDS + 50 }, (_, i) => `id${i}`);
    const ok = await route.fetch(new Request("http://x/", { method: "POST", body: JSON.stringify({ ids: ["a", ...many] }) }));
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.pending, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

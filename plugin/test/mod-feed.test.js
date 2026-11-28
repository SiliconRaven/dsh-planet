// Mods, client side: the feed folded into local state; a host without the route says "restart".
import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_MODS, applyFeed, expireMods, startModFeed } from "../src/client/modFeed.js";

const T = 1_700_000_000_000;
const body = (items, state = {}, cursor = 5) => ({ cursor, items, state: { badges: {}, notes: {}, ...state } });

test("feed: notices pile up (unexpired, ≤ 50), the latest bubble per person wins, state is replaced", () => {
  let s = applyFeed(EMPTY_MODS, body([
    { seq: 1, kind: "notify", from: "ci", text: "构建成功", level: "good", at: T, expiresAt: T + 3600e3 },
    { seq: 2, kind: "bubble", from: "ci", sessionId: "s1", text: "跑测试", at: T, expiresAt: T + 5000 },
    { seq: 3, kind: "bubble", from: "ci", sessionId: "s1", text: "测试通过", at: T, expiresAt: T + 5000 },
    { seq: 4, kind: "notify", from: "ci", text: "过期了", at: T - 9e6, expiresAt: T - 1 },
  ], { badges: { s1: [{ key: "t", text: "通过", expiresAt: null }] }, notes: { w1: [{ key: "n", text: "主分支通过", expiresAt: null }] } }), T);
  assert.equal(s.cursor, 5);
  assert.equal(s.status, "ok");
  assert.deepEqual(s.notices.map((n) => n.text), ["构建成功"]);
  assert.equal(s.bubbles.s1.text, "测试通过");
  assert.equal(s.badges.s1[0].text, "通过");
  // the next poll: no items, an empty state → badges and notes gone, the notice stays
  s = applyFeed(s, body([], {}, 6), T + 1000);
  assert.deepEqual([s.cursor, s.notices.length, Object.keys(s.badges).length, Object.keys(s.notes).length], [6, 1, 0, 0]);
  // bubbles expire after their few seconds
  assert.equal(expireMods(s, T + 6000).bubbles.s1, undefined);
  let many = EMPTY_MODS;
  for (let i = 0; i < 60; i++) many = applyFeed(many, body([{ seq: i, kind: "notify", from: "x", text: `n${i}`, expiresAt: T + 1e6 }], {}, i), T);
  assert.equal(many.notices.length, 50);
  assert.equal(many.notices.at(-1).text, "n59");
});

test("feed: a broken body keeps what we had", () => {
  const s = applyFeed({ ...EMPTY_MODS, cursor: 9 }, null, T);
  assert.deepEqual([s.cursor, s.status], [9, "error"]);
});

test("poller: 404 means the host half is older (restart DSH); otherwise it passes the cursor back", async () => {
  const urls = [];
  const states = [];
  let n = 0;
  const responses = [
    { status: 200, ok: true, json: async () => body([], {}, 41) },
    { status: 404, ok: false },
  ];
  await new Promise((done) => {
    const stop = startModFeed({
      ms: () => 1000, now: () => T,
      fetchImpl: async (u) => { urls.push(u); return responses[n++]; },
      onState: (s) => { states.push(s.status); if (states.length === 2) { stop(); done(); } },
    });
  });
  assert.deepEqual(urls, ["/api/dsh-planet/mods/feed?since=0", "/api/dsh-planet/mods/feed?since=41"]);
  assert.deepEqual(states, ["ok", "restart"]);
});

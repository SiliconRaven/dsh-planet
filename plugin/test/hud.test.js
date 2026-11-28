// The game HUD's pure helpers (src/client/hud.js): roster grouping / filter / search, alerts, finder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";
import {
  alertsOf, clockOf, doingText, filterCounts, finderResults, gameText, lookOf, matches, nextAlertIndex,
  rosterGroups, waitText, wordOf,
} from "../src/client/hud.js";

const NOW = Date.UTC(2026, 10, 24, 12);

function worldOf(name, extra = {}) {
  const p = makePreset(name, NOW);
  const status = new Map(Object.entries(p.status).map(([id, st]) => [id, st.pending ? { ...st, pendingInteraction: { ...st.pending, answer: async () => {} } } : st]));
  return buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status, now: NOW, slotMemory: p.slotMemory ?? {}, ...extra });
}

const rowsOf = (groups) => groups.flatMap((g) => [...g.rows, ...g.home]);
const idsOf = (groups) => rowsOf(groups).flatMap((r) => [r.entry.id, ...r.subs.map((s) => s.id)]);

test("lookOf / wordOf: game words for every state", () => {
  assert.equal(wordOf({ state: "working" }), "干活");
  assert.equal(wordOf({ state: "waiting" }), "请示");
  assert.equal(wordOf({ state: "waiting" }, { kind: "question" }), "有话问你");
  assert.equal(wordOf({ state: "waiting" }, { kind: "plan-review" }), "交了计划");
  assert.equal(wordOf({ state: "error" }), "出事");
  assert.equal(wordOf({ state: "done" }), "交差");
  assert.equal(wordOf({ state: "idle", place: "outside" }), "歇着");
  assert.equal(wordOf({ state: "idle", place: "sleeping" }), "睡觉");
  assert.equal(wordOf({ state: "idle", place: "indoors" }), "在家");
  assert.equal(lookOf({ state: "working", place: "indoors" }), "working", "busy people over the cap keep their state");
  assert.equal(gameText("派子代理 review"), "派子代理 review");
});

test("roster: every entry once, grouped by island in slot order, apprentices under their master", () => {
  const w = worldOf("busy");
  const groups = rosterGroups(w);
  const ids = idsOf(groups);
  assert.equal(ids.length, w.roster.length);
  assert.equal(new Set(ids).size, ids.length);
  const slot = new Map(w.islands.map((i) => [i.id, i.slot]));
  for (let i = 1; i < groups.length; i++) assert.ok(slot.get(groups[i - 1].id) < slot.get(groups[i].id));
  for (const g of groups) {
    assert.equal(g.total, w.roster.filter((e) => !e.sub && e.islandId === g.id).length);
    for (const r of [...g.rows, ...g.home]) {
      assert.equal(r.entry.islandId, g.id);
      for (const s of r.subs) assert.equal(s.parentId, r.entry.id);
    }
  }
  assert.ok(rowsOf(groups).some((r) => r.subs.length === 2), "the busy preset has masters with two apprentices");
});

test("roster: 在家 people are folded per island, unless searching", () => {
  // (quiet islands' strollers off: the islands where everyone is at home are the point here)
  const w = worldOf("real", { quietOut: 0 });
  const groups = rosterGroups(w);
  const home = groups.flatMap((g) => g.home);
  assert.ok(home.length > 40, "most of the real preset is at home");
  for (const r of home) assert.equal(lookOf(r.entry), "home");
  for (const g of groups) assert.equal(g.homeOpen, false);
  // islands where everyone is at home start closed, the others open
  for (const g of groups) assert.equal(g.expanded, g.rows.length > 0, g.title);
  assert.ok(groups.some((g) => !g.expanded));
  const one = home[0].entry;
  const found = rosterGroups(w, { query: one.name });
  assert.ok(rowsOf(found).some((r) => r.entry.id === one.id));
  assert.ok(found.every((g) => g.expanded && g.homeOpen && g.home.length === 0), "search shows home people as plain rows");
});

test("roster: the user's folds win over the default", () => {
  const w = worldOf("busy");
  const g0 = rosterGroups(w)[0];
  assert.equal(g0.expanded, true);
  const g1 = rosterGroups(w, { open: { [g0.id]: false } })[0];
  assert.equal(g1.expanded, false);
  assert.equal(rosterGroups(w, { homeOpen: { [g0.id]: true } })[0].homeOpen, true);
});

test("roster: filters and their counts", () => {
  const w = worldOf("busy");
  const counts = filterCounts(w);
  assert.equal(counts.all, w.roster.length);
  for (const [f, ok] of [["need", (e) => ["waiting", "error", "done"].includes(e.state)], ["working", (e) => e.state === "working"], ["idle", (e) => e.state === "idle"]]) {
    const groups = rosterGroups(w, { filter: f });
    const shown = rowsOf(groups).flatMap((r) => [...(r.context ? [] : [r.entry]), ...r.subs]);
    assert.ok(shown.every(ok), f);
    assert.equal(shown.length, counts[f], `${f}: count matches what is shown`);
    assert.ok(groups.every((g) => g.expanded), `${f}: filtered groups are open`);
  }
  // a master who is not at work shows as context for a working apprentice
  const working = rosterGroups(w, { filter: "working" });
  for (const r of rowsOf(working)) if (r.context) assert.ok(r.subs.length > 0);
});

test("roster: search by name, task and island", () => {
  const w = worldOf("busy");
  const e = w.roster.find((x) => !x.sub && x.state === "waiting");
  assert.ok(matches(e, e.name.toUpperCase()) || /[^a-z]/i.test(e.name));
  for (const q of [e.name, e.title, e.islandTitle]) {
    const ids = idsOf(rosterGroups(w, { query: q }));
    assert.ok(ids.includes(e.id), `finds by ${q}`);
    for (const id of ids) {
      const x = w.roster.find((y) => y.id === id);
      const master = x.sub ? w.roster.find((y) => y.id === x.parentId) : null;
      assert.ok(matches(x, q) || (master && matches(master, q)) || rosterGroups(w, { query: q }).some((g) => g.rows.some((r) => r.entry.id === id && r.context)), `${id} matches ${q}`);
    }
  }
  assert.deepEqual(rosterGroups(w, { query: "没有这个人zzz" }), []);
});

test("alerts: 请示 > 出事 > 交差, newest first in each, with names and times", () => {
  const w = worldOf("busy");
  const a = alertsOf(w);
  const kinds = a.map((x) => x.kind);
  assert.equal(kinds.filter((k) => k === "ask").length, w.inbox.length);
  assert.equal(kinds.filter((k) => k === "error").length, w.byState.error.length);
  assert.equal(kinds.filter((k) => k === "report").length, w.byState.done.length);
  const rank = { ask: 0, error: 1, report: 2 };
  for (let i = 1; i < a.length; i++) {
    assert.ok(rank[a[i - 1].kind] <= rank[a[i].kind]);
    if (a[i - 1].kind === a[i].kind) assert.ok((a[i - 1].since ?? 0) >= (a[i].since ?? 0));
  }
  const first = a[0];
  assert.equal(first.word, "请示");
  assert.equal(first.text, "写入 src/scene/index.js");
  assert.equal(first.name, w.roster.find((e) => e.id === first.id).name);
  assert.equal(waitText(NOW - first.since), "2 分钟");
  assert.equal(a.find((x) => x.item?.kind === "question").word, "有话问你");
  assert.equal(new Set(a.map((x) => x.key)).size, a.length, "unique keys");
});

test("alerts: Space walks them in turn and wraps", () => {
  const a = alertsOf(worldOf("busy"));
  assert.equal(nextAlertIndex(a, null), 0);
  assert.equal(nextAlertIndex(a, a[0].key), 1);
  assert.equal(nextAlertIndex(a, a[a.length - 1].key), 0);
  assert.equal(nextAlertIndex(a, "gone"), 0);
  assert.equal(nextAlertIndex([], null), -1);
  assert.deepEqual(alertsOf(worldOf("empty")), []);
});

test("finder: name prefix first, then who needs you; empty text lists who needs you first", () => {
  const w = worldOf("huge");
  const all = finderResults(w, "", 500);
  assert.equal(all.length, w.roster.length);
  const rank = { waiting: 0, error: 1, done: 2, working: 3, idle: 4 };
  for (let i = 1; i < all.length; i++) assert.ok(rank[all[i - 1].state] <= rank[all[i].state]);
  assert.equal(finderResults(w, "", 10).length, 10);
  const target = w.roster.find((e) => e.state === "idle");
  const hits = finderResults(w, target.name);
  assert.equal(hits[0].name.startsWith(target.name), true);
  assert.ok(hits.some((e) => e.id === target.id));
  const byTask = finderResults(w, w.roster[0].title);
  assert.ok(byTask.length > 0 && byTask.every((e) => matches(e, w.roster[0].title)));
  assert.deepEqual(finderResults(w, "没有这个人zzz"), []);
});

test("waitText, clockOf, doingText", () => {
  assert.equal(waitText(20_000), "刚刚");
  assert.equal(waitText(5 * 60000), "5 分钟");
  assert.equal(waitText(3 * 3600000 + 5), "3 小时");
  assert.equal(waitText(50 * 3600000), "2 天");
  assert.deepEqual(clockOf(22.67), { text: "22:40", phase: "夜", night: true });
  assert.equal(clockOf(12).phase, "白天");
  assert.equal(clockOf(6).phase, "清晨");
  assert.equal(clockOf(18).phase, "黄昏");
  assert.equal(doingText({ state: "waiting" }, null, { kind: "approval" }), "在码头举手，等你准不准");
  assert.equal(doingText({ state: "working", line: "改 app.ts" }, { activity: "edit" }, null), "在工地干活 · 改 app.ts");
  assert.equal(doingText({ state: "idle", outdoor: true, line: "歇着 · 上次干活 3 小时前" }, { activity: "fish" }, null), "在钓鱼 · 上次干活 3 小时前");
  assert.equal(doingText({ state: "idle", outdoor: false, line: "在家 · 上次干活 3 周前" }, null, null), "在家 · 上次干活 3 周前");
  assert.equal(doingText({ state: "working", sub: true }, null, null), "跟着主代理干活");
  assert.equal(doingText({ state: "idle", sub: true, subState: "home" }, null, null), "在主代理家附近歇着");
  assert.equal(doingText({ state: "idle", free: true }, { activity: "stroll" }, null), "在散步 · 自由人到处逛");
});

test("roster: free agents appear in their own 自由人 group and match search", () => {
  const w = worldOf("freeagents");
  const groups = rosterGroups(w);
  const fg = groups.find((g) => g.kind === "free");
  assert.ok(fg, "dedicated free-agents group");
  assert.equal(fg.title, "自由人");
  assert.equal(fg.rows.length, 5);
  assert.ok(fg.rows.every((r) => r.entry.free === true && r.entry.name.startsWith("大肥鱼")));
  const byFree = rosterGroups(w, { query: "大肥鱼" });
  assert.equal(byFree.length, 1);
  assert.equal(byFree[0].kind, "free");
  assert.equal(byFree[0].rows.length, 5);
});

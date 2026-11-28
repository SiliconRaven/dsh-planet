import { test } from "node:test";
import assert from "node:assert/strict";
import { assignNames, buildWorld, DAY, FOCUS_OUT, MAX_OUTDOOR, MINUTE, OUTING_PERIOD, PER_ISLAND, QUIET_OUT } from "../src/model/index.js";
import { DEFAULT_NAME_POOL, DEFAULT_NAMES, nameInfo, normalizeNamePool, parseNameList } from "../src/shared/names.js";
import { ISLAND_R0, clampSize } from "../src/shared/growth.js";
import { isHomeLike, isUnder, isWslPath, normPath, windowsUi } from "../src/model/paths.js";

const NOW = Date.UTC(2026, 10, 24, 12);
const H = 3600000;

/** Tiny DSH snapshot builder. */
function dsh({ ws = [], sessions = [], status = {}, projections = {} } = {}) {
  const byId = {};
  const ids = [];
  for (const s of sessions) {
    byId[s.id] = { running: false, blank: false, retainedBy: {}, updatedAt: NOW - 30 * DAY, ...s };
    if (s.origin !== "subagent" && s.listed !== false) ids.push(s.id);
  }
  return {
    workspaces: { items: ws.map((w, i) => ({ sessionIds: [], createdAt: NOW - (100 - i) * DAY, updatedAt: NOW - 50 * DAY, ...w })), archivedSessionIds: [], phase: "ready" },
    sessions: { ids, byId, phase: "ready", projectionsBySession: projections },
    status: new Map(Object.entries(status)),
  };
}
const world = (snap, extra) => buildWorld({ ...snap, now: NOW, slotMemory: {}, ...extra });
const res0 = (w) => Object.values(w.residents)[0];
const pulse = (p) => ({ values: { agentPulse: { v: 1, running: false, live: null, lastEnd: null, turns: [], ...p } } });

test("paths: normalisation, WSL, home, nesting", () => {
  assert.equal(normPath("C:\\Users\\Mu\\Proj\\"), "c:/users/mu/proj");
  assert.equal(normPath("/home/Mu/Proj/"), "/home/Mu/Proj");
  assert.equal(normPath(""), "");
  assert.ok(isWslPath("/home/mu/x"));
  assert.ok(isWslPath("\\\\wsl$\\Ubuntu\\home\\mu"));
  assert.ok(!isWslPath("C:/x"));
  assert.ok(isHomeLike("c:/users/mu"));
  assert.ok(isHomeLike("/home/mu"));
  assert.ok(isHomeLike("/root"));
  assert.ok(!isHomeLike("/home/mu/proj"));
  assert.ok(isUnder("c:/a/b/c", "c:/a/b"));
  assert.ok(isUnder("c:/a/b", "c:/a/b"));
  assert.ok(!isUnder("c:/a/bc", "c:/a/b"));
});

test("islands: workspaces, sub-directory sessions, WSL auto islands, raft", () => {
  const snap = dsh({
    ws: [{ workspaceId: "w1", path: "C:/Users/mu/Proj", title: "Proj", sessionIds: ["a"] }],
    sessions: [
      { id: "a", cwd: "C:/Users/mu/Proj" },
      { id: "b", cwd: "c:\\users\\MU\\proj\\sub" },        // inside the workspace, different case
      { id: "c", cwd: "/home/mu/ai-smash" },              // WSL group of 2 → snow island
      { id: "d", cwd: "/home/mu/ai-smash/" },
      { id: "e", cwd: "/home/mu/lonely" },                // single and old → raft
      { id: "f", cwd: "/home/mu/fresh", updatedAt: NOW - 2 * DAY }, // single but recent → island
      { id: "g", cwd: "C:/Users/mu" },                    // home → raft
      { id: "h", cwd: null },                             // no cwd → raft
    ],
  });
  const w = world(snap);
  const byId = Object.fromEntries(w.islands.map((i) => [i.id, i]));
  assert.deepEqual(Object.keys(byId).sort(), ["cwd:/home/mu/ai-smash", "cwd:/home/mu/fresh", "raft", "ws:w1"]);
  assert.equal(byId["ws:w1"].residents, 2);
  assert.equal(byId["cwd:/home/mu/ai-smash"].wsl, true);
  assert.equal(byId["cwd:/home/mu/ai-smash"].title, "ai-smash");
  assert.equal(byId["cwd:/home/mu/ai-smash"].kind, "auto");
  assert.equal(byId.raft.residents, 3);
  assert.equal(byId.raft.houses, 0);
  assert.equal(new Set(w.islands.map((i) => i.slot)).size, w.islands.length, "slots unique");
});

test("islands on a macOS / Linux DSH: POSIX paths are not WSL; the macOS home goes to the raft", () => {
  assert.ok(isHomeLike("/Users/mu"));
  assert.ok(!isHomeLike("/Users/mu/proj"));
  assert.equal(windowsUi({ platform: "Win32" }), true);
  assert.equal(windowsUi({ userAgentData: { platform: "Windows" }, platform: "Win32" }), true);
  assert.equal(windowsUi({ platform: "MacIntel" }), false);
  assert.equal(windowsUi({ userAgentData: { platform: "Linux" }, platform: "Linux x86_64" }), false);
  assert.equal(windowsUi(null), true, "unknown counts as Windows");
  const snap = dsh({
    ws: [{ workspaceId: "w1", path: "/Users/mu/Proj", title: "Proj", sessionIds: ["a"] }],
    sessions: [
      { id: "a", cwd: "/Users/mu/Proj" },
      { id: "c", cwd: "/Users/mu/code/game" },
      { id: "d", cwd: "/Users/mu/code/game" },
      { id: "g", cwd: "/Users/mu" },
    ],
  });
  const w = world(snap, { windowsHost: false });
  const byId = Object.fromEntries(w.islands.map((i) => [i.id, i]));
  assert.deepEqual(Object.keys(byId).sort(), ["cwd:/Users/mu/code/game", "raft", "ws:w1"]);
  assert.ok(w.islands.every((i) => i.wsl === false), "no WSL tag anywhere");
  // (the same data on Windows: the POSIX paths are WSL sessions, as before)
  assert.equal(world(snap).islands.find((i) => i.id === "cwd:/Users/mu/code/game").wsl, true);
});

test("islands: archived, blank and unlisted sessions are left out", () => {
  const snap = dsh({ sessions: [{ id: "a", cwd: "/p/x" }, { id: "b", cwd: "/p/x", blank: true }, { id: "c", cwd: "/p/x", listed: false }] });
  snap.workspaces.archivedSessionIds = ["a"];
  const w = world(snap);
  assert.equal(w.stats.topLevel, 0);
  assert.equal(w.empty, true);
  assert.equal(w.islands[0].kind, "empty");
});

test("slots: remembered islands never move when new ones appear", () => {
  const ws = [
    { workspaceId: "w1", path: "C:/a", title: "a", createdAt: NOW - 10 * DAY },
    { workspaceId: "w2", path: "C:/b", title: "b", createdAt: NOW - 5 * DAY },
  ];
  const first = world(dsh({ ws }));
  const slotsBefore = Object.fromEntries(first.islands.map((i) => [i.id, i.slot]));
  // a new, *older* workspace would take slot 0 on a fresh computation — but memory wins
  const ws2 = [{ workspaceId: "w0", path: "C:/z", title: "z", createdAt: NOW - 99 * DAY }, ...ws];
  const second = world(dsh({ ws: ws2 }), { slotMemory: first.slotMemory });
  for (const [id, s] of Object.entries(slotsBefore)) assert.equal(second.islands.find((i) => i.id === id).slot, s, id);
  assert.ok(!Object.values(slotsBefore).includes(second.islands.find((i) => i.id === "ws:w0").slot));
  // an island that disappears keeps its slot reserved; when it comes back it gets it again
  const third = world(dsh({ ws: [ws[1]] }), { slotMemory: second.slotMemory });
  const fourth = world(dsh({ ws }), { slotMemory: third.slotMemory });
  assert.equal(fourth.islands.find((i) => i.id === "ws:w1").slot, slotsBefore["ws:w1"]);
});

test("slots: fresh order follows workspace creation time", () => {
  const w = world(dsh({ ws: [
    { workspaceId: "late", path: "C:/l", createdAt: NOW - DAY },
    { workspaceId: "early", path: "C:/e", createdAt: NOW - 9 * DAY },
  ] }));
  assert.equal(w.islands.find((i) => i.id === "ws:early").slot, 0);
  assert.equal(w.islands.find((i) => i.id === "ws:late").slot, 1);
});

test("people: who is outside and what they do", () => {
  const snap = dsh({
    ws: [{ workspaceId: "w", path: "C:/p", sessionIds: ["wait", "edit", "think", "err", "errOld", "done", "recent", "doze", "old"] }],
    sessions: [
      { id: "wait", cwd: "C:/p" },
      { id: "edit", cwd: "C:/p" },
      { id: "think", cwd: "C:/p" },
      { id: "err", cwd: "C:/p", updatedAt: NOW - 2 * H },
      { id: "errOld", cwd: "C:/p", updatedAt: NOW - 3 * DAY },
      { id: "done", cwd: "C:/p" },
      { id: "recent", cwd: "C:/p", updatedAt: NOW - 3 * H },
      { id: "doze", cwd: "C:/p", updatedAt: NOW - 3 * DAY },
      { id: "old", cwd: "C:/p", updatedAt: NOW - 20 * DAY },
    ],
    status: {
      wait: { running: true, pendingInteraction: { kind: "approval", toolName: "write_file", reason: "写 a.txt", answer: async () => {} } },
      edit: { running: true },
      think: { running: true },
      done: { completionUnread: true },
    },
    projections: {
      edit: pulse({ running: true, live: { tool: "str_replace_editor", target: "app.ts" } }),
      err: pulse({ lastEnd: { kind: "error", turn: 1 } }),
      errOld: pulse({ lastEnd: { kind: "error", turn: 1 } }),
    },
  });
  const w = world(snap);
  const p = Object.fromEntries(w.people.map((x) => [x.id, x]));
  assert.equal(p.wait.spot, "dock");
  assert.equal(p.wait.pose, "raise-hand");
  assert.equal(p.wait.badge, "waiting");
  assert.equal(p.wait.line, "请示：write_file");
  assert.deepEqual(p.wait.bubble, { kind: "ask", text: "请示：write_file", sticky: true });
  assert.equal(p.done.bubble.kind, "report");
  assert.equal(p.done.bubble.sticky, true);
  assert.equal(p.doze.bubble.kind, "sleep");
  assert.equal(p.edit.bubble.kind, "work");
  assert.equal(res0(w).find((r) => r.id === "doze").place, "sleeping");
  assert.equal(res0(w).find((r) => r.id === "old").place, "indoors");
  assert.equal(res0(w).find((r) => r.id === "wait").place, "outside");
  assert.equal(p.edit.pose, "hammer");
  assert.equal(p.edit.prop, "hammer");
  assert.equal(p.edit.line, "改 app.ts");
  assert.equal(p.think.pose, "think");
  assert.equal(p.think.badge, "think");
  assert.equal(p.err.state, "error");
  assert.equal(p.err.spot, "house");
  assert.equal(p.err.pose, "panic");
  assert.equal(p.errOld.state, "idle", "an old, read error is just idle");
  assert.equal(p.errOld.activity, "doze");
  assert.equal(p.done.pose, "cheer");
  assert.equal(p.done.prop, "flag");
  assert.ok(["stroll", "fish", "sit"].includes(p.recent.activity));
  assert.equal(p.doze.pose, "sleep");
  assert.equal(p.old, undefined, "older than 7 days stays indoors");
  const res = w.residents["ws:w"];
  assert.equal(res.length, 9);
  assert.equal(res.find((r) => r.id === "old").outdoor, false);
  assert.deepEqual(w.counts, { working: 2, waiting: 1, error: 1, done: 1, idle: 4 });
  const isl = w.islands[0];
  assert.equal(isl.busy, 4);
  assert.equal(isl.houses, 7, "a home each for the first four residents, then one per two");
  assert.equal(isl.flag, true);
  assert.deepEqual(isl.smokeHouses, [p.err.house]);
  assert.equal(w.attention.reason, "waiting");
  assert.equal(w.attention.personId, "wait");
});

test("people: agent-pulse summary replaces the rule line while working", () => {
  const snap = dsh({ sessions: [{ id: "a", cwd: "/p/x", updatedAt: NOW }], status: { a: { running: true } }, projections: { a: pulse({ live: { tool: "bash", target: "npm test" } }) } });
  assert.equal(world(snap).people[0].line, "跑 npm test");
  assert.equal(world(snap, { summaries: { a: "正在跑单元测试" } }).people[0].line, "正在跑单元测试");
});

test("people: pulse from row.projectionValues is used too", () => {
  const snap = dsh({ sessions: [{ id: "a", cwd: "/p/x", updatedAt: NOW, projectionValues: { agentPulse: { live: { tool: "grep", target: "foo" } } } }], status: { a: { running: true } } });
  const p = world(snap).people[0];
  assert.equal(p.pose, "lookout");
  assert.equal(p.spot, "shore");
});

test("sub-agents: outside only while they or their parent run", () => {
  const sessions = [
    { id: "p1", cwd: "/p/x", updatedAt: NOW },
    { id: "p2", cwd: "/p/x", updatedAt: NOW },
    { id: "s1", origin: "subagent", parentId: "p1" },
    { id: "s2", origin: "subagent", parentId: "p2" },
    { id: "s3", origin: "subagent", parentId: "s1" }, // nested
  ];
  const w = world(dsh({ sessions, status: { p1: { running: true }, s1: { running: true } } }));
  const ids = w.people.filter((p) => p.sub).map((p) => p.id).sort();
  assert.deepEqual(ids, ["s1", "s3"]);
  const s3 = w.people.find((p) => p.id === "s3");
  assert.equal(s3.parentId, "p1");
  assert.equal(s3.islandId, w.people.find((p) => p.id === "p1").islandId);
  // s1 works on its own (no tool known: thinking, at the work places); s3 is done: it rests, not by its master
  const s1 = w.people.find((p) => p.id === "s1");
  assert.deepEqual([s1.state, s1.activity], ["working", "think"]);
  assert.equal(s3.state, "idle");
  assert.ok(["stroll", "fish", "sit"].includes(s3.activity), s3.activity);
  assert.notEqual(s3.spot, "parent");
  assert.equal(s3.line, "干完了，歇会儿");
});

test("caps: per island and planet-wide, waiting people are kept first", () => {
  const sessions = [];
  const status = {};
  for (let i = 0; i < 30; i++) {
    sessions.push({ id: `a${i}`, cwd: "/p/a", updatedAt: NOW - i * 1000 });
    status[`a${i}`] = { running: true };
  }
  status.a29 = { pendingInteraction: { kind: "question" } };
  const w = world(dsh({ sessions, status }));
  assert.equal(w.people.length, PER_ISLAND);
  assert.ok(w.people.some((p) => p.id === "a29"), "waiting person survives the cut");
  const many = [];
  const st2 = {};
  for (let g = 0; g < 10; g++) for (let i = 0; i < 10; i++) { many.push({ id: `g${g}-${i}`, cwd: `/p/g${g}`, updatedAt: NOW }); st2[`g${g}-${i}`] = { running: true }; }
  assert.equal(world(dsh({ sessions: many, status: st2 })).people.length, MAX_OUTDOOR);
});

test("no island cap: every group stays an island, the planet grows, islands do not overlap", () => {
  const sessions = [];
  for (let g = 0; g < 60; g++) for (let i = 0; i < 2 + (g % 7) * 4; i++) sessions.push({ id: `g${g}-${i}`, cwd: `/p/g${g}`, updatedAt: NOW - g * H });
  const w = world(dsh({ sessions }));
  const land = w.islands.filter((i) => i.kind !== "raft");
  assert.equal(land.length, 60);
  assert.equal(w.islands.find((i) => i.id === "raft"), undefined);
  assert.ok(w.planet.radius > 1, `the planet grew (${w.planet.radius})`);
  const ang = (i) => (ISLAND_R0 * clampSize(i.growth.size) * 1.35) / w.planet.radius;
  for (let a = 0; a < land.length; a++) for (let b = a + 1; b < land.length; b++) {
    const A = land[a], B = land[b];
    const d = Math.acos(Math.max(-1, Math.min(1, A.dir[0] * B.dir[0] + A.dir[1] * B.dir[1] + A.dir[2] * B.dir[2])));
    assert.ok(d + 1e-4 >= ang(A) + ang(B), `${A.id} / ${B.id}`);
  }
});

test("placement: remembered directions and old slots stay put; siblings land next to each other", () => {
  const sessions = [
    { id: "a", cwd: "C:/w/plugins/one", updatedAt: NOW - H }, { id: "b", cwd: "C:/w/plugins/one", updatedAt: NOW - H },
    { id: "c", cwd: "C:/w/plugins/two", updatedAt: NOW - 2 * H }, { id: "d", cwd: "C:/w/plugins/two", updatedAt: NOW - 2 * H },
    { id: "e", cwd: "/home/mu/far", updatedAt: NOW - 3 * H }, { id: "f", cwd: "/home/mu/far", updatedAt: NOW - 3 * H },
  ];
  const snap = dsh({ sessions });
  const w1 = world(snap);
  const one = w1.islands.find((i) => i.id === "cwd:c:/w/plugins/one");
  const two = w1.islands.find((i) => i.id === "cwd:c:/w/plugins/two");
  assert.equal(one.group, "c:/w/plugins");
  assert.equal(two.group, one.group);
  assert.equal(w1.islands.find((i) => i.id === "cwd:/home/mu/far").group, null, "a group of one is no group");
  const angle = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  assert.ok(angle(one.dir, two.dir) < 0.9, `siblings close (${angle(one.dir, two.dir)})`);
  // the next build with the remembered table: same directions
  const w2 = world(snap, { dirMemory: w1.dirMemory });
  for (const i of w2.islands) assert.deepEqual(i.dir, w1.dirMemory[i.id]);
  // an old install's slot becomes that slot's Fibonacci direction
  const w3 = world(snap, { slotMemory: { "cwd:/home/mu/far": 0 } });
  const far = w3.islands.find((i) => i.id === "cwd:/home/mu/far");
  assert.ok(far.dir[1] > 0.95, "slot 0 is the top of the planet");
});

test("growth: level from the tokens written, houses from the conversations, floors from the longest; specialty from the tools", () => {
  const turns = (n, tools, files = []) => Array.from({ length: n }, (_, k) => ({ turn: k + 1, tools, files: k === 0 ? files : [] }));
  const sessions = [];
  const projections = {};
  for (let i = 0; i < 7; i++) {
    sessions.push({ id: `s${i}`, cwd: "/p/grow", updatedAt: NOW - H });
    projections[`s${i}`] = pulse({ turns: turns(i === 0 ? 220 : 30, { str_replace_editor: 3, bash: 1 }, [`f${i}.js`]) });
  }
  const w = world(dsh({ sessions, projections }));
  const isl = w.islands.find((i) => i.id === "cwd:/p/grow");
  const g = isl.growth;
  assert.equal(g.houses.length, 6);
  assert.equal(g.totals.turns, 220 + 6 * 30);
  // agent-pulse's projection counts no tokens: estimated, 3000 a turn + 300 a tool call
  const est = 220 * 3000 + 880 * 300 + 6 * (30 * 3000 + 120 * 300);
  assert.equal(g.totals.tokens, est);
  assert.equal(g.dev.estimated, true);
  assert.equal(g.points, Math.round(est / 2000));
  assert.equal(g.level, 4);
  assert.equal(g.levelName, "小镇");
  const home0 = g.houses.find((h) => h.residents.includes("s0"));
  assert.equal(home0.floors, 3, "the house of a conversation that wrote 900 000 tokens has three floors");
  assert.equal(g.specialty[0].kind, "workshop");
  assert.ok(Math.abs(g.specialty[0].share - 0.75) < 1e-9);
  // the own projection (dshPlanet totals) is preferred over agent-pulse's turns
  const own = { values: { dshPlanet: { v: 1, turns: [], totals: { turns: 5000, files: 0, tools: { run: 10 } } } } };
  const w2 = world(dsh({ sessions: [{ id: "x", cwd: "/p/own", updatedAt: NOW - H }, { id: "y", cwd: "/p/own", updatedAt: NOW - H }], projections: { x: own } }));
  const g2 = w2.islands.find((i) => i.id === "cwd:/p/own").growth;
  assert.equal(g2.level, 6);
  assert.equal(g2.specialty[0].kind, "machine");
  // counted tokens win over the estimate
  const counted = { values: { dshPlanet: { v: 1, turns: [], totals: { turns: 5000, files: 0, tools: { run: 10 }, outTokens: 64000 } } } };
  const g3 = world(dsh({ sessions: [{ id: "z", cwd: "/p/tok", updatedAt: NOW - H }], projections: { z: counted } })).islands.find((i) => i.id === "cwd:/p/tok").growth;
  assert.equal(g3.points, 32);
  assert.equal(g3.level, 2);
  assert.equal(g3.dev.estimated, false);
});

test("style: default per island, the player's changes and presets on top", () => {
  const snap = dsh({ sessions: [{ id: "a", cwd: "/home/mu/proj" }, { id: "b", cwd: "/home/mu/proj" }] });
  const w = world(snap);
  const id = "cwd:/home/mu/proj";
  assert.equal(w.islands.find((i) => i.id === id).style.biome, "snow", "WSL islands are snowy");
  const w2 = world(snap, { islandStyles: { [id]: { preset: "sakura-town" } } });
  const s = w2.islands.find((i) => i.id === id).style;
  assert.equal(s.preset, "sakura-town");
  assert.equal(s.houseStyle, "wafu");
  assert.equal(s.custom, true);
});

test("inbox: approvals are answerable and show a readable reason", () => {
  const snap = dsh({
    sessions: [{ id: "a", cwd: "/p/x", displayTitle: "修复登录" }, { id: "b", cwd: "/p/x" }, { id: "c", cwd: "/p/x" }],
    status: {
      a: { pendingInteraction: { kind: "approval", toolName: "bash", reason: "raw", displayReason: { key: "x" }, answer: async () => {} } },
      b: { pendingInteraction: { kind: "question" } },
      c: { pendingInteraction: { kind: "approval", toolName: "write_file", reason: "写 b.txt", answer: async () => {} } },
    },
  });
  const w = world(snap, { resolveText: (x) => (x?.key === "x" ? "运行 npm test" : null) });
  const a = w.inbox.find((i) => i.sessionId === "a");
  assert.equal(a.title, "修复登录");
  assert.equal(a.reason, "运行 npm test");
  assert.equal(a.answerable, true);
  assert.equal(a.islandTitle, "x");
  assert.equal(w.inbox.find((i) => i.sessionId === "b").answerable, false);
  assert.equal(w.inbox.find((i) => i.sessionId === "c").reason, "写 b.txt");
  // resolveText missing or failing: fall back to reason
  assert.equal(world(snap, { resolveText: () => { throw new Error("x"); } }).inbox.find((i) => i.sessionId === "a").reason, "raw");
});

test("attention: error beats working; with nobody busy, the most recent island", () => {
  const sessions = [{ id: "w", cwd: "/p/a", updatedAt: NOW }, { id: "e", cwd: "/p/b", updatedAt: NOW - H }];
  const w = world(dsh({ sessions, status: { w: { running: true } }, projections: { e: pulse({ lastEnd: { kind: "error" } }) } }));
  assert.deepEqual([w.attention.reason, w.attention.personId], ["error", "e"]);
  const quiet = world(dsh({ sessions: [{ id: "x", cwd: "/p/a", updatedAt: NOW - 3 * DAY }, { id: "y", cwd: "/p/b", updatedAt: NOW - 2 * DAY }] }));
  assert.deepEqual([quiet.attention.reason, quiet.attention.islandId], ["recent", "cwd:/p/b"]);
});

test("cold ids: recent sessions without agentPulse", () => {
  const snap = dsh({
    sessions: [{ id: "a", cwd: "/p/x", updatedAt: NOW - DAY }, { id: "b", cwd: "/p/x", updatedAt: NOW - DAY }, { id: "c", cwd: "/p/x", updatedAt: NOW - 30 * DAY }],
    projections: { b: pulse({}) },
  });
  assert.deepEqual(world(snap).coldIds, ["a"]);
});

test("houses grow with residents (one each for four, then one per two, then per three), two at least, cap at 18", () => {
  const mk = (n) => {
    const sessions = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, cwd: "/p/x" }));
    return world(dsh({ sessions })).islands.find((i) => i.kind === "auto").houses;
  };
  assert.equal(mk(2), 2);
  assert.equal(mk(4), 4);
  assert.equal(mk(6), 5);
  assert.equal(mk(7), 6);
  assert.equal(mk(12), 8);
  assert.equal(mk(24), 12);
  assert.equal(mk(80), 18);
});

test("robust to missing inputs", () => {
  const w = buildWorld({ now: NOW });
  assert.equal(w.empty, true);
  assert.equal(w.islands.length, 1);
  assert.equal(w.attention.islandId, "empty");
  assert.deepEqual(w.roster, []);
  assert.deepEqual(w.names, {});
});

test("names: unique default names, stable, kept when renamed or gone; apprentices take the master's name", () => {
  assert.equal(new Set(DEFAULT_NAME_POOL).size, DEFAULT_NAME_POOL.length, "default names are unique");
  assert.ok(DEFAULT_NAMES.some((x) => x.group === "东方") && DEFAULT_NAMES.some((x) => x.group === "西方"), "includes both Eastern and Western names");
  const sessions = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, cwd: "/p/x", createdAt: NOW - (40 - i) * DAY }));
  const snap = dsh({ sessions: [...sessions, { id: "kid", origin: "subagent", parentId: "s3", running: true }] });
  const a = world(snap);
  const names = Object.values(a.names);
  assert.equal(names.length, 30);
  assert.equal(new Set(names).size, 30, "no two people share a name");
  for (const n of names) assert.equal(nameInfo(n)?.source, "builtin", `${n} is a default name`);
  assert.deepEqual(world(snap).names, a.names, "same data, same names");
  // a renamed person keeps the new name, a gone one keeps its name (never handed out again)
  const renamed = { ...a.names, s0: "小鲸", gone: a.names.s1 };
  const b = world(snap, { names: renamed });
  assert.equal(b.names.s0, "小鲸");
  assert.equal(b.names.gone, a.names.s1);
  assert.notEqual(b.names.s1, undefined);
  // the apprentice (outside while running) is named after the master
  const kid = b.people.find((p) => p.id === "kid");
  assert.equal(kid.name, `${b.names.s3}·子代理 1`);
  assert.equal(world(snap).people.find((p) => p.id === "s3")?.name ?? world(snap).roster.find((r) => r.id === "s3").name, a.names.s3);
});

test("names: once every default name is taken, a second round with 二世", () => {
  const ids = Array.from({ length: DEFAULT_NAME_POOL.length + 3 }, (_, i) => `x${i}`);
  const out = assignNames(ids, {});
  const vals = Object.values(out);
  assert.equal(new Set(vals).size, ids.length);
  assert.equal(vals.filter((n) => n.endsWith("二世")).length, 3);
});

test("names: custom uploaded name list parsing and assignment", () => {
  const txt = parseNameList("\uFEFF# 注释\n// 另一行注释\n阿明, 小红；小刚\n阿明\n超长超长超长超长名字超过十二字\n\"小蓝\"、小绿\n");
  assert.equal(txt.ok, true);
  assert.deepEqual(txt.names, ["阿明", "小红", "小刚", "小蓝", "小绿"]);
  assert.equal(txt.skipped, 2);

  const jsonArr = parseNameList('["星河", "云舒", "星河"]');
  assert.equal(jsonArr.ok, true);
  assert.deepEqual(jsonArr.names, ["星河", "云舒"]);
  assert.equal(jsonArr.skipped, 1);

  const jsonObj = parseNameList('{"names": [{"name": "甲"}, "乙"]}');
  assert.equal(jsonObj.ok, true);
  assert.deepEqual(jsonObj.names, ["甲", "乙"]);

  assert.equal(parseNameList("   ").ok, false);
  assert.equal(parseNameList("{bad json").ok, false);
  assert.deepEqual(normalizeNamePool([" 阿明 ", "阿明", "", "超过十二个字的名字肯定会被过滤掉"]), ["阿明"]);

  const sessions = [{ id: "c1", cwd: "/p/x" }, { id: "c2", cwd: "/p/x" }, { id: "c3", cwd: "/p/x" }];
  const w = world(dsh({ sessions }), { namePool: ["甲", "乙"] });
  const vals = Object.values(w.names);
  assert.equal(new Set(vals).size, 3);
  assert.equal(vals.filter((n) => n.endsWith("二世")).length, 1);
  for (const n of vals) assert.equal(nameInfo(n, ["甲", "乙"])?.source, "custom");
});

test("roster: everyone with name, place and bubble; who needs you first within an island", () => {
  const snap = dsh({
    ws: [{ workspaceId: "w", path: "/p/w", title: "W" }],
    sessions: [
      { id: "old", cwd: "/p/w", updatedAt: NOW - 30 * DAY },
      { id: "nap", cwd: "/p/w", updatedAt: NOW - 3 * DAY },
      { id: "fin", cwd: "/p/w", updatedAt: NOW - H },
      { id: "ask", cwd: "/p/w", updatedAt: NOW - 2 * H },
    ],
    status: { fin: { completionUnread: true }, ask: { pendingInteraction: { kind: "approval", toolName: "bash" } } },
  });
  const w = world(snap, { summaries: { fin: "把登录超时修好了", old: "很久以前的事" }, minOutdoor: 0 });
  assert.deepEqual(w.roster.map((r) => r.id), ["ask", "fin", "nap", "old"]);
  const r = Object.fromEntries(w.roster.map((x) => [x.id, x]));
  assert.equal(r.old.place, "indoors");
  assert.equal(r.nap.place, "sleeping");
  assert.deepEqual(r.fin.bubble, { kind: "report", text: "把登录超时修好了", sticky: true });
  assert.equal(r.ask.bubble.kind, "ask");
  assert.equal(r.old.bubble.kind, "idle", "indoors people keep their last summary for the roster");
  assert.ok(r.ask.name && r.ask.islandTitle === "W");
});

test("sub-agents: 3 states (active / home < N min / free >= N min), stable numbering, and return to subagent", () => {
  const mkSnap = ({ s1Running = false, s1UpdatedAt, s2UpdatedAt, s3UpdatedAt, p1Running = false } = {}) => dsh({
    sessions: [
      { id: "p1", cwd: "/p/x", updatedAt: NOW - 5 * MINUTE, createdAt: NOW - DAY },
      { id: "s1", origin: "subagent", parentId: "p1", updatedAt: s1UpdatedAt, createdAt: NOW - 3 * H },
      { id: "s2", origin: "subagent", parentId: "p1", updatedAt: s2UpdatedAt, createdAt: NOW - 2 * H },
      { id: "s3", origin: "subagent", parentId: "p1", updatedAt: s3UpdatedAt, createdAt: NOW - H },
    ],
    status: { p1: { running: p1Running }, s1: { running: s1Running } },
  });

  // 1) s1 running (active), s2 idle 10m (< 30m -> home), s3 idle 45m (>= 30m -> free 「大肥鱼」)
  const w1 = world(mkSnap({ s1Running: true, s1UpdatedAt: NOW, s2UpdatedAt: NOW - 10 * MINUTE, s3UpdatedAt: NOW - 45 * MINUTE }), { minOutdoor: 0 });
  const p1Name = w1.names.p1;
  const pById = (w) => Object.fromEntries(w.people.map((x) => [x.id, x]));
  const m1 = pById(w1);
  assert.equal(m1.s1.sub, true);
  assert.equal(m1.s1.free, false);
  assert.equal(m1.s1.subState, "active");
  assert.equal(m1.s1.name, `${p1Name}·子代理 1`);
  // s2 idle 10m: stays near master's house in subagent identity (does NOT vanish)
  assert.equal(m1.s2.sub, true);
  assert.equal(m1.s2.free, false);
  assert.equal(m1.s2.subState, "home");
  assert.equal(m1.s2.spot, "house");
  assert.equal(m1.s2.name, `${p1Name}·子代理 2`);
  // s3 idle 45m: becomes free agent 「大肥鱼」
  assert.equal(m1.s3.sub, false);
  assert.equal(m1.s3.free, true);
  assert.equal(m1.s3.subState, "free");
  assert.equal(m1.s3.name, "大肥鱼");
  assert.equal(m1.s3.parentId, "p1");
  assert.equal(m1.s3.parentName, p1Name);

  // 2) s2 also crosses 30m -> becomes 「大肥鱼 2」; s3 stays 「大肥鱼」 (stable numbering!)
  const w2 = world(mkSnap({ s1Running: false, s1UpdatedAt: NOW - 5 * MINUTE, s2UpdatedAt: NOW - 35 * MINUTE, s3UpdatedAt: NOW - 45 * MINUTE }), {
    minOutdoor: 0, freeAgentMemory: w1.freeAgentMemory,
  });
  const m2 = pById(w2);
  assert.equal(m2.s1.subState, "home");
  assert.equal(m2.s3.name, "大肥鱼");
  assert.equal(m2.s2.name, "大肥鱼 2");
  // refresh with same snapshot keeps exact same numbers
  const w2b = world(mkSnap({ s1Running: false, s1UpdatedAt: NOW - 5 * MINUTE, s2UpdatedAt: NOW - 35 * MINUTE, s3UpdatedAt: NOW - 45 * MINUTE }), {
    minOutdoor: 0, freeAgentMemory: w2.freeAgentMemory,
  });
  assert.equal(pById(w2b).s3.name, "大肥鱼");
  assert.equal(pById(w2b).s2.name, "大肥鱼 2");

  // 3) s3 wakes up (updatedAt refreshed OR running = true) -> immediately returns to subagent identity & original name, while s2 KEEPS 「大肥鱼 2」!
  const w3 = world(mkSnap({ s1Running: false, s1UpdatedAt: NOW - 5 * MINUTE, s2UpdatedAt: NOW - 35 * MINUTE, s3UpdatedAt: NOW - 2 * MINUTE }), {
    minOutdoor: 0, freeAgentMemory: w2.freeAgentMemory,
  });
  const m3 = pById(w3);
  assert.equal(m3.s3.sub, true);
  assert.equal(m3.s3.free, false);
  assert.equal(m3.s3.subState, "home");
  assert.equal(m3.s3.name, `${p1Name}·子代理 3`);
  assert.equal(m3.s2.free, true);
  assert.equal(m3.s2.name, "大肥鱼 2", "existing free agent keeps its number when another wakes up");

  // 4) Custom threshold (freeAgentAfterMin = 10): s1 (idle 12m) becomes free agent 「大肥鱼 3」
  const w4 = world(mkSnap({ s1Running: false, s1UpdatedAt: NOW - 12 * MINUTE, s2UpdatedAt: NOW - 35 * MINUTE, s3UpdatedAt: NOW - 2 * MINUTE }), {
    minOutdoor: 0, freeAgentAfterMin: 10, freeAgentMemory: w3.freeAgentMemory,
  });
  assert.equal(pById(w4).s1.free, true);
  assert.equal(pById(w4).s1.name, "大肥鱼 3");
});

test("free agents: capped by maxFreeAgents and disabled when maxFreeAgents = 0", () => {
  const sessions = [{ id: "p1", cwd: "/p/x", updatedAt: NOW - 2 * H }];
  for (let i = 0; i < 6; i++) {
    sessions.push({ id: `s${i}`, origin: "subagent", parentId: "p1", updatedAt: NOW - (40 + i * 10) * MINUTE, createdAt: NOW - (50 + i * 10) * MINUTE });
  }
  const snap = dsh({ sessions });
  const wOff = world(snap, { maxFreeAgents: 0, minOutdoor: 0 });
  assert.equal(wOff.people.filter((p) => p.free).length, 0, "0 disables free agents");
  assert.equal(wOff.stats.freeAgents, 0);

  const wCap = world(snap, { maxFreeAgents: 2, minOutdoor: 0 });
  const frees = wCap.people.filter((p) => p.free);
  assert.equal(frees.length, 2, "capped at 2 free agents");
  assert.deepEqual(frees.map((x) => x.name).sort(), ["大肥鱼", "大肥鱼 2"]);
  assert.equal(wCap.stats.freeAgents, 2);
});

test("population floor: brings indoor residents out when below minOutdoor and rotates across periods", () => {
  const sessions = Array.from({ length: 12 }, (_, i) => ({ id: `old${i}`, cwd: `/p/isl${i % 3}`, updatedAt: NOW - (15 + i) * DAY }));
  const snap = dsh({ sessions });

  // Off (minOutdoor = 0): nobody comes out
  const w0 = world(snap, { minOutdoor: 0, maxFreeAgents: 0 });
  assert.equal(w0.people.length, 0);

  // Default / minOutdoor = 4: 4 indoor people come out
  const wA = buildWorld({ ...snap, now: NOW, minOutdoor: 4, maxFreeAgents: 0, quietOut: 0 });
  assert.equal(wA.people.length, 4);
  assert.equal(wA.stats.outing, 4);
  assert.ok(wA.people.every((p) => p.outing === true && p.state === "idle"));

  // Next outing period: a completely different batch of 4 comes out
  const wB = buildWorld({ ...snap, now: NOW + OUTING_PERIOD, minOutdoor: 4, maxFreeAgents: 0, quietOut: 0 });
  const wC = buildWorld({ ...snap, now: NOW + 2 * OUTING_PERIOD, minOutdoor: 4, maxFreeAgents: 0, quietOut: 0 });
  const idsA = new Set(wA.people.map((p) => p.id));
  const idsB = new Set(wB.people.map((p) => p.id));
  const idsC = new Set(wC.people.map((p) => p.id));
  assert.equal(idsB.size, 4);
  assert.equal(idsC.size, 4);
  for (const id of idsA) assert.ok(!idsB.has(id), `${id} rotated back indoors`);
  const union = new Set([...idsA, ...idsB, ...idsC]);
  assert.equal(union.size, 12, "all 12 indoor residents get a turn over 3 periods");
});

test("quiet islands: residents take turns out on an island nobody works on; the island looked at sends more", () => {
  // three islands, nobody has worked for weeks: everyone indoors before (2026-11-28)
  const sessions = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, cwd: `/p/isl${i % 3}`, updatedAt: NOW - (15 + i) * DAY }));
  const snap = dsh({ sessions });
  const perIsl = (w) => { const m = new Map(); for (const p of w.people) m.set(p.islandId, (m.get(p.islandId) ?? 0) + 1); return m; };
  const w = buildWorld({ ...snap, now: NOW, minOutdoor: 1, maxFreeAgents: 0 });
  const islands = w.islands.filter((i) => i.kind !== "raft" && i.kind !== "empty");
  assert.equal(islands.length, 3);
  for (const isl of islands) assert.ok((perIsl(w).get(isl.id) ?? 0) >= QUIET_OUT, `${isl.title}: ${perIsl(w).get(isl.id) ?? 0} out`);
  assert.ok(w.people.every((p) => p.state === "idle" && p.outing === true));
  // the residents list agrees: those out are "outside"
  for (const p of w.people) assert.equal(w.residents[p.islandId].find((r) => r.id === p.id)?.place, "outside");
  // next period, someone else's turn
  const w2 = buildWorld({ ...snap, now: NOW + OUTING_PERIOD, minOutdoor: 1, maxFreeAgents: 0 });
  assert.notDeepEqual(new Set(w.people.map((p) => p.id)), new Set(w2.people.map((p) => p.id)));
  // the island the camera looks at: more of its people about
  const focus = islands[0].id;
  const wf = buildWorld({ ...snap, now: NOW, minOutdoor: 1, maxFreeAgents: 0, focusIslandId: focus });
  assert.equal(perIsl(wf).get(focus), Math.min(FOCUS_OUT, 4), "all four of its residents (FOCUS_OUT caps it)");
  // off with the population floor
  assert.equal(buildWorld({ ...snap, now: NOW, minOutdoor: 0, maxFreeAgents: 0 }).people.length, 0);
});

test("quiet islands: on an island where everyone dozes, the dozers take turns to wake up", () => {
  const sessions = Array.from({ length: 4 }, (_, i) => ({ id: `z${i}`, cwd: "/p/sleepy", updatedAt: NOW - (2 + i) * DAY }));
  const w = buildWorld({ ...dsh({ sessions }), now: NOW, minOutdoor: 1, maxFreeAgents: 0 });
  const awake = w.people.filter((p) => p.rank !== "doze" && p.pose !== "sleep");
  assert.equal(awake.length, QUIET_OUT);
  assert.equal(w.people.length, 4, "the others still doze at their doors");
});

test("growth: conversations older than the plugin count through the host's history totals", () => {
  // two old conversations on one island, no projection value at all (never opened since the plugin came)
  const sessions = [{ id: "h1", cwd: "/p/old" }, { id: "h2", cwd: "/p/old" }];
  const snap = dsh({ sessions });
  const w0 = world(snap, { minOutdoor: 0 });
  const isl0 = w0.islands.find((i) => i.kind !== "raft" && i.kind !== "empty");
  assert.equal(isl0.growth.level, 1);
  assert.deepEqual([...w0.needHistory].sort(), ["h1", "h2"]);
  // the host folded their logs: 1.2M output tokens between them -> 600 points -> level 4
  const historyTotals = { h1: { turns: 40, tools: { edit: 30, read: 50 }, files: 12, outTokens: 800000 }, h2: { turns: 20, tools: { run: 9 }, files: 3, outTokens: 400000 } };
  const w1 = world(snap, { minOutdoor: 0, historyTotals });
  const isl1 = w1.islands.find((i) => i.id === isl0.id);
  assert.equal(isl1.growth.level, 4);
  assert.equal(w1.stats.fromHistory, 2);
  // a conversation our projection counts whole is not asked for again, and its own count wins
  const own = { values: { dshPlanet: { v: 1, running: false, turns: [], totals: { turns: 3, tools: {}, files: 0, outTokens: 2000 } } } };
  const w2 = world(dsh({ sessions, projections: { h1: own } }), { minOutdoor: 0, historyTotals });
  assert.deepEqual(w2.needHistory, ["h2"]);
});

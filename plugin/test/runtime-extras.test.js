// runtime.js with a fake DSH: an apprentice's own conversation window (and its error note when DSH will
// not retain it), M (all windows down / back), 在 DSH 里看文件 / 开终端 (sidebarRight, retried until
// DSH's conversation page has mounted) and 找人's conversation-content search.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRuntime } from "../src/client/runtime.js";
import { toggleAllMin } from "../src/client/chatWindows.js";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";

const NOW = Date.UTC(2026, 10, 25, 12);
const wait = (ms) => new Promise((res) => setTimeout(res, ms));

function swarmWorld() {
  const p = makePreset("swarm", NOW);
  return buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: NOW, slotMemory: p.slotMemory ?? {} });
}

/** A runtime on a fake ctx; `fake` holds what DSH was asked. */
function setup(extra = {}) {
  const fake = { opened: [], retained: [], unknown: new Set(), searches: [], tabs: [] };
  const ctx = {
    uiWorkspace: { openSession: (id) => fake.opened.push(id) },
    sessions: {
      retain(id, opts) {
        if (fake.unknown.has(id)) throw new Error(`sessions.retain: unknown session ${id}`);
        const ref = { sessionId: id, source: opts?.source, release() {} };
        fake.retained.push(id);
        return ref;
      },
    },
    get: () => undefined,
    ...extra,
  };
  const rt = createRuntime({ ctx, loadChunk: () => Promise.reject(new Error("no engine in tests")) });
  rt.embedKit = { SessionProvider: () => null, renderSlot: () => null };
  return { rt, ctx, fake };
}

test("an apprentice's 交谈 is its own conversation: retained under the planet's source, in a window", () => {
  const { rt, fake } = setup();
  rt.world = swarmWorld();
  const sub = rt.world.people.find((p) => p.sub);
  assert.equal(rt.isApprentice(sub.id), true);
  assert.equal(rt.isApprentice(sub.parentId), false);
  rt.openSession(sub.id);
  assert.deepEqual(fake.retained, [sub.id]);
  assert.equal(rt.chats.length, 1);
  assert.equal(rt.chats[0].id, sub.id);
  assert.equal(rt.chats[0].error, null);
  assert.deepEqual(fake.opened, [], "the planet stays");
});

test("DSH does not know the apprentice yet (unknown session): the window opens with its error note, 再试一次 retains again", () => {
  const { rt, fake } = setup();
  rt.world = swarmWorld();
  const sub = rt.world.people.find((p) => p.sub);
  fake.unknown.add(sub.id);
  rt.openChat(sub.id);
  assert.equal(rt.chats.length, 1);
  assert.equal(rt.chats[0].ref, null);
  assert.match(rt.chats[0].error, /unknown session/);
  assert.deepEqual(fake.opened, [], "no jump to DSH's page");
  rt.retryChat(sub.id);
  assert.match(rt.chats[0].error, /unknown session/, "still unknown: the note stays");
  assert.equal(rt.chats[0].tries, 1);
  fake.unknown.delete(sub.id);
  rt.retryChat(sub.id);
  assert.ok(rt.chats[0].ref, "known now: the conversation shows");
  assert.equal(rt.chats[0].error, null);
  rt.closeChat(sub.id);
  assert.equal(rt.chats.length, 0);
});

test("a person DSH will not retain still goes to DSH's own page (as before)", () => {
  const { rt, fake } = setup();
  rt.world = swarmWorld();
  const person = rt.world.people.find((p) => !p.sub);
  fake.unknown.add(person.id);
  rt.openChat(person.id);
  assert.equal(rt.chats.length, 0);
  assert.deepEqual(fake.opened, [person.id]);
});

test("M: every window down, then all of them back in the order they were stacked", () => {
  const { rt } = setup();
  for (const id of ["a", "b", "c"]) rt.openChat(id);
  rt.minimizeChat("a");
  assert.equal(rt.toggleAllChats(), "min");
  assert.ok(rt.chats.every((w) => w.min));
  assert.equal(rt.chat, null);
  assert.equal(rt.toggleAllChats(), "restored");
  assert.ok(rt.chats.every((w) => !w.min));
  assert.equal(rt.chat.id, "c", "the last focused is in front again");
  rt.chats = [];
  assert.equal(rt.toggleAllChats(), null, "nothing open: nothing to do");
  assert.deepEqual(toggleAllMin([]), []);
});

test("在 DSH 里看文件: DSH's page first, then the tab once its panels have mounted (retried)", async () => {
  let mountedId;
  const calls = [];
  const sidebarRight = {
    mounted: { getSnapshot: () => mountedId },
    openTab(kind, opts) {
      if (mountedId === undefined) throw new Error("sidebarRight: no session surface is mounted");
      calls.push({ kind, opts, on: mountedId });
    },
  };
  const tabs = { get: (k) => (k === "files" || k === "terminal" ? { kind: k } : undefined) };
  const { rt, fake } = setup({ get: (n) => (n === "sidebarRight" ? sidebarRight : n === "sidebarRightTabs" ? tabs : undefined) });
  assert.equal(rt.canOpenDshTab("files"), true);
  assert.equal(rt.canOpenDshTab("terminal"), true);
  assert.equal(rt.canOpenDshTab("browser"), false, "a kind this DSH did not register is not offered");
  // another conversation's page is still up for a moment, then this one's mounts
  mountedId = "other";
  const p = rt.openInDshTab("s1", "files", { tries: 30, every: 5 });
  assert.deepEqual(fake.opened, ["s1"], "DSH's conversation page is asked for at once");
  await wait(20);
  assert.equal(calls.length, 0, "not into the wrong conversation's panel");
  mountedId = undefined;
  await wait(20);
  mountedId = "s1";
  const r = await p;
  assert.equal(r.ok, true);
  assert.ok(r.tries > 1);
  assert.deepEqual(calls.map((c) => [c.kind, c.on]), [["files", "s1"]]);
});

test("在 DSH 里开终端: gives up after its tries (logged), and is not offered without sidebarRight", async () => {
  const sidebarRight = { openTab() { throw new Error("sidebarRight: no session surface is mounted"); } };
  const { rt } = setup({ get: (n) => (n === "sidebarRight" ? sidebarRight : undefined) });
  assert.equal(rt.canOpenDshTab("terminal"), true, "no tab registry to ask: offered");
  const r = await rt.openInDshTab("s1", "terminal", { tries: 3, every: 1 });
  assert.equal(r.ok, false);
  assert.match(r.error, /no session surface/);
  assert.ok(rt.debug.errors.some((e) => e.where === "openTab.terminal"));

  const none = setup({ get: () => undefined }).rt;
  assert.equal(none.canOpenDshTab("files"), false);
  assert.equal((await none.openInDshTab("s1", "files")).ok, false);
  const old = setup({ get: undefined }).rt;
  assert.equal(old.canOpenDshTab("files"), false, "no ctx.get: not offered");
});

test("找人's content search: the trimmed query and the signal go to DSH; off is remembered; too short is not sent", async () => {
  const calls = [];
  let answer = { ok: true, value: { items: [{ sessionId: "s1", snippet: "测试都过了" }], hasMore: false } };
  const search = async (query, signal) => { calls.push({ query, signal }); return answer; };
  const { rt, ctx } = setup();
  ctx.sessions.search = search;
  assert.equal(rt.canSearch(), true);
  const ac = new AbortController();
  const hits = await rt.searchContent("  测试  ", ac.signal);
  assert.deepEqual(hits, { kind: "hits", items: [{ sessionId: "s1", snippet: "测试都过了" }], hasMore: false });
  assert.equal(calls[0].query, "测试");
  assert.equal(calls[0].signal, ac.signal);
  assert.deepEqual(await rt.searchContent("测"), { kind: "hits", items: [], hasMore: false });
  assert.equal(calls.length, 1, "one character is not sent");

  answer = { ok: false, error: { code: "gateway/internal", message: "session search failed: SessionQueryError: session search is disabled" } };
  assert.deepEqual(await rt.searchContent("测试"), { kind: "off" });
  assert.equal(rt.searchOff, true);

  ctx.sessions.search = async () => { throw Object.assign(new Error("SESSION_QUERY_SEARCH_DISABLED"), { code: "SESSION_QUERY_SEARCH_DISABLED" }); };
  assert.deepEqual(await rt.searchContent("测试"), { kind: "off" });

  // a superseded call: its answer is dropped
  const late = new AbortController();
  ctx.sessions.search = async () => { late.abort(); return { ok: true, value: { items: [], hasMore: false } }; };
  assert.deepEqual(await rt.searchContent("测试", late.signal), { kind: "aborted" });

  delete ctx.sessions.search;
  assert.equal(rt.canSearch(), false, "an older DSH: no content section");
});

test("新对话 makes a fresh session (sessions.create), not a reused blank; connectWorkspace only when that fails", async () => {
  const calls = [];
  const sessions = (create) => ({
    create,
    retain(id, opts) { return { sessionId: id, source: opts?.source, release() {} }; },
  });
  const ui = { openSession() {}, connectWorkspace: async (ws) => { calls.push(["connect", ws]); return `blank-${ws}`; } };
  // a fresh one
  {
    const { rt } = setup({ uiWorkspace: ui, sessions: sessions(async (o) => { calls.push(["create", o.workspaceId]); return { ok: true, value: { sessionId: "fresh-1" } }; }) });
    await rt.startSession("w1");
    assert.deepEqual(calls, [["create", "w1"]]);
    assert.ok(rt.chats.some((c) => c.id === "fresh-1"), "opened in a window");
  }
  // create says no: the old way
  calls.length = 0;
  {
    const { rt } = setup({ uiWorkspace: ui, sessions: sessions(async () => ({ ok: false, error: { message: "nope" } })) });
    await rt.startSession("w2");
    assert.deepEqual(calls, [["connect", "w2"]]);
    assert.ok(rt.chats.some((c) => c.id === "blank-w2"));
  }
});

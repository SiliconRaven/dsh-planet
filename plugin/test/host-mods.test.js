import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModHost, MOD_ICONS } from "../lib/host-mods.js";

const origin = "http://localhost/api/dsh-planet/mods";

async function fixture(t) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-mods-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let at = 10_000;
  function start() {
    const { service, routes } = createModHost(storeDir, { now: () => at });
    const [feed, mods] = routes;
    const request = (body) => new Request(origin, { method: "PUT", body: JSON.stringify(body) });
    return {
      service, routes,
      feed: (since = "0") => feed.fetch(new Request(origin + "/feed?since=" + since)).json(),
      list: async () => (await mods.fetch(new Request(origin))).json(),
      put: (body) => mods.fetch(request(body)),
    };
  }
  return { ...start(), start, storeDir, advance(ms) { at += ms; } };
}

test("events form an exclusive cursor stream; current state is included on every poll", async (t) => {
  const { service: api, feed } = await fixture(t);
  assert.equal(api.version, "1");
  assert(api.notify({ from: "build", text: " ready\n now ", level: "good", workspaceId: "ws:a", sessionId: "s" }));
  const a = await feed();
  assert.equal(a.items.length, 1);
  assert.deepEqual(a.items[0], { kind: "notify", from: "build", text: "ready now", level: "good", workspaceId: "ws:a",
    sessionId: "s", at: 10_000, expiresAt: 3_610_000, seq: a.cursor });
  assert(api.bubble("s", { from: "build", text: "𠮷".repeat(32), ttlMs: 700 }));
  assert(api.badge("s", { from: "build", key: "result", icon: "check", text: "😀".repeat(11), tone: "good" }));
  assert(api.islandNote("ws:a", { from: "build", key: "result", text: "ok", icon: "radio" }));
  const b = await feed(a.cursor);
  assert.deepEqual(b.items.map((v) => v.kind), ["bubble"]);
  assert(b.cursor > a.cursor);
  assert.equal(b.items[0].text, "𠮷".repeat(30));
  assert.equal(b.state.badges.s[0].text, "😀".repeat(8));
  assert.equal(b.state.badges.s[0].icon, "check");
  assert.equal(b.state.notes["ws:a"][0].icon, "radio");
  assert.deepEqual(await feed(b.cursor), { ...b, items: [] });
  assert.deepEqual((await feed()).state, b.state);
});

test("keys are scoped to owner and target; clear and replace work with unusual IDs", async (t) => {
  const { service: api, feed } = await fixture(t);
  for (const from of ["@org/one", "two"]) {
    api.badge("__proto__", { from, key: "stage", text: "old" });
    api.islandNote("constructor", { from, key: "stage", text: "old" });
  }
  api.badge("other", { from: "@org/one", key: "stage", text: "elsewhere" });
  api.badge("__proto__", { from: "@org/one", key: "stage", text: "new" });
  api.islandNote("constructor", { from: "@org/one", key: "stage", text: "new" });
  assert.deepEqual((await feed()).state.badges["__proto__"].map((v) => v.text), ["old", "new"]);
  assert(api.clearBadge("__proto__", "@org/one", "stage"));
  assert(api.clearIslandNote("constructor", "@org/one", "stage"));
  const { state } = await feed();
  assert.deepEqual(state.badges["__proto__"].map((v) => v.from), ["two"]);
  assert.deepEqual(state.notes.constructor.map((v) => v.from), ["two"]);
  assert.equal(state.badges.other.length, 1);
});

test("expiry, validation, character limits, and fixed icon and tone values", async (t) => {
  const { service: api, advance, feed, list } = await fixture(t);
  assert.equal(api.notify({ from: "bad", text: "\n\u0001" }), false);
  assert.equal(api.badge("", { from: "bad", key: "key" }), false);
  assert.equal(api.bubble("s", { from: "bad", text: "bad TTL", ttlMs: Infinity }), false);
  assert.equal(api.islandNote("w", { from: " ", key: "key", text: "bad" }), false);
  assert.deepEqual((await list()).mods, []);
  api.notify({ from: "x", text: "N".repeat(300), level: "other" });
  api.bubble("s", { from: "x", text: "short", ttlMs: 20 });
  api.badge("s", { from: "x", key: "short", ttlMs: 20, icon: "<custom>", tone: "bad" });
  api.badge("s", { from: "x", key: "stays" });
  api.islandNote("w", { from: "x", key: "stays", text: "D".repeat(122), icon: "<custom>" });
  const first = await feed(), [badge] = first.state.badges.s;
  assert.equal(first.items[0].text.length, 240);
  assert.equal(first.items[0].level, "info");
  assert(MOD_ICONS.includes(badge.icon));
  assert.equal(badge.tone, "info");
  assert.equal(first.state.notes.w[0].text.length, 120);
  assert.equal(first.state.notes.w[0].icon, undefined);
  advance(20);
  assert.deepEqual((await feed()).items.map((v) => v.kind), ["notify"]);
  assert.deepEqual((await feed()).state.badges.s.map((v) => v.key), ["stays"]);
  advance(3_600_000);
  const end = await feed();
  assert.deepEqual(end.items, []);
  assert.equal(end.cursor, first.cursor);
  assert.equal(end.state.notes.w.length, 1);
});

test("rate limit is a rolling minute shared by a source's methods; another source still publishes", async (t) => {
  const { service: api, advance, list } = await fixture(t);
  for (let i = 0; i < 59; i++) assert(api.notify({ from: "a", text: "ok" }));
  advance(20);
  assert(api.badge("s", { from: "a", key: "final" }));
  assert.equal(api.clearBadge("s", "a", "final"), false);
  assert(api.bubble("s", { from: "b", text: "ok" }));
  advance(59_979);
  assert.equal(api.islandNote("w", { from: "a", key: "k", text: "no" }), false);
  advance(1);
  assert(api.clearBadge("s", "a", "final"));
  const [a] = (await list()).mods;
  assert.deepEqual(a.counts, { notify: 59, bubble: 0, badge: 2, islandNote: 0, planet: 0 });
  assert.equal(a.lastSeenAt, 70_000);
});

test("bounded event log and keyed state keep the newest 500 entries independently", async (t) => {
  const { service: api, feed } = await fixture(t);
  for (let i = 0; i < 502; i++) {
    const from = "mod-" + Math.floor(i / 20), key = String(i);
    assert(api.notify({ from, text: key }));
    assert(api.badge("s", { from, key }));
    assert(api.islandNote("w", { from, key, text: key }));
  }
  const { items, state } = await feed();
  for (const [rows, prop] of [[items, "text"], [state.badges.s, "key"], [state.notes.w, "key"]]) {
    assert.equal(rows.length, 500);
    assert.equal(rows[0][prop], "2");
    assert.equal(rows.at(-1)[prop], "501");
  }
});

test("mod switches drop events, hide state until switched on, and survive concurrent PUTs and restart", async (t) => {
  const { service: api, feed, put, start, storeDir } = await fixture(t);
  for (const from of ["a", "b"]) {
    api.notify({ from, text: "news" });
    api.bubble("s", { from, text: "busy" });
    api.badge("s", { from, key: "work" });
    api.islandNote("w", { from, key: "note", text: "work" });
  }
  const [a, c] = await Promise.all([put({ name: "a", enabled: false }), put({ name: "c", enabled: false })]);
  assert.equal(a.status, 200);
  assert.equal(c.status, 200);
  assert.deepEqual(JSON.parse(await readFile(join(storeDir, "mods.json"), "utf8")).enabled, { a: false, c: false });
  assert.equal(api.notify({ from: "a", text: "muted" }), false);
  // (a badge, note or planet is kept while off, only hidden: back when switched on)
  assert.equal(api.badge("s", { from: "a", key: "work" }), true);
  const { items, state } = await feed();
  assert.deepEqual(items.map((v) => v.from), ["b", "b"]);
  assert.deepEqual(state.badges.s.map((v) => v.from), ["b"]);
  assert.deepEqual(state.notes.w.map((v) => v.from), ["b"]);
  const next = start();
  assert.equal(next.service.bubble("s", { from: "a", text: "muted" }), false);
  assert.equal((await next.list()).mods.find((v) => v.name === "a").enabled, false);
  await put({ name: "a", enabled: true });
  const back = await feed();
  assert.deepEqual(back.items, items, "the events stay gone");
  assert.deepEqual(back.state.badges.s.map((v) => v.from).sort(), ["a", "b"], "the badges are back");
  assert.deepEqual(back.state.notes.w.map((v) => v.from).sort(), ["a", "b"], "the notes are back");
  assert(api.notify({ from: "a", text: "new" }));
  assert.equal((await feed()).items.at(-1).text, "new");
});

test("a damaged preferences file does not stop the host or get overwritten at startup", async (t) => {
  const { storeDir } = await fixture(t);
  const path = join(storeDir, "mods.json");
  await writeFile(path, "{", "utf8");
  const warnings = [];
  const { service } = createModHost(storeDir, { warn: (message) => warnings.push(message) });
  assert.equal(warnings.length, 1);
  assert(service.notify({ from: "a", text: "ready" }));
  assert.equal(await readFile(path, "utf8"), "{");
});

test("route failures leave the switch and existing content intact; a later write can succeed", async (t) => {
  const { service: api, feed, list, routes, put, storeDir } = await fixture(t);
  for (const since of ["-1", "1.2", "one", "9007199254740992"]) {
    assert.equal(routes[0].fetch(new Request(origin + "/feed?since=" + since)).status, 400);
  }
  for (const input of [null, {}, { name: "a", enabled: "false" }]) assert.equal((await put(input)).status, 400);
  assert.equal((await routes[1].fetch(new Request(origin, { method: "PUT", body: "{" }))).status, 400);
  api.notify({ from: "a", text: "ready" });
  const file = join(storeDir, "mods.json");
  await mkdir(file);
  assert.equal((await put({ name: "a", enabled: false })).status, 500);
  assert.equal((await list()).mods[0].enabled, true);
  assert.equal((await feed()).items.length, 1);
  await rm(file, { recursive: true });
  assert.equal((await put({ name: "a", enabled: false })).status, 200);
});

// 右键菜单: what a right click offers on a person, an apprentice, each kind of island, and empty space.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";
import { menuFor } from "../src/client/ctxMenu.js";

const world = buildWorld(makePreset("busy"));
const ALL = { newProject: true, renameProject: true, removeProject: true, renameSession: true, pin: true, archive: true };
const ids = (m) => m.items.filter((i) => !i.sep).map((i) => i.id);

test("a person: talk, fly, DSH, rename, title, pin/unpin, archive; less when DSH can less", () => {
  const p = world.people.find((x) => !x.sub);
  const m = menuFor({ kind: "person", id: p.id }, { world, can: ALL, pinned: () => false });
  assert.equal(m.title, p.name);
  assert.deepEqual(ids(m), ["talk", "fly", "openDsh", "renamePerson", "renameTitle", "pin", "archive"]);
  assert.equal(m.items.find((i) => i.id === "archive").step, "confirm");
  assert.ok(ids(menuFor({ kind: "person", id: p.id }, { world, can: ALL, pinned: () => true })).includes("unpin"));
  assert.deepEqual(ids(menuFor({ kind: "person", id: p.id }, { world, can: {} })), ["talk", "fly", "openDsh", "renamePerson"]);
});

test("from 小人管理: someone at home (roster only), an archived conversation", () => {
  const home = world.roster.find((r) => !world.people.some((p) => p.id === r.id));
  assert.ok(home, "someone indoors");
  assert.deepEqual(ids(menuFor({ kind: "person", id: home.id }, { world, can: ALL, pinned: () => false })), ["talk", "fly", "openDsh", "renamePerson", "renameTitle", "pin", "archive"]);
  const w2 = { ...world, archived: [{ id: "x1", name: "林深", title: "写文章" }] };
  const m = menuFor({ kind: "archived", id: "x1" }, { world: w2 });
  assert.deepEqual([m.title, ids(m)], ["林深", ["restore"]]);
  assert.equal(menuFor({ kind: "archived", id: "nope" }, { world: w2 }), null);
});

test("an apprentice: their own conversation, their master, fly", () => {
  const s = world.people.find((x) => x.sub);
  assert.deepEqual(ids(menuFor({ kind: "person", id: s.id }, { world, can: ALL })), ["talk", "master", "fly"]);
});

test("a free agent: original conversation, original master, fly", () => {
  const wFree = buildWorld(makePreset("freeagents"));
  const f = wFree.people.find((x) => x.free);
  const m = menuFor({ kind: "person", id: f.id }, { world: wFree, can: ALL });
  assert.equal(m.title, f.name);
  assert.match(m.sub, /自由人/);
  assert.deepEqual(ids(m), ["talk", "master", "fly"]);
});

test("islands: a project, a folder island, the raft", () => {
  const ws = world.islands.find((i) => i.kind === "workspace");
  assert.deepEqual(ids(menuFor({ kind: "island", islandId: ws.id }, { world, can: ALL })),
    ["fly", "newChat", "makeover", "remodel", "roster", "copyPath", "renameProject", "removeProject"]);
  const auto = world.islands.find((i) => i.kind === "auto");
  assert.deepEqual(ids(menuFor({ kind: "island", islandId: auto.id }, { world, can: ALL })), ["fly", "makeover", "remodel", "roster", "copyPath", "makeProject"]);
  const raft = world.islands.find((i) => i.kind === "raft");
  if (raft) assert.deepEqual(ids(menuFor({ kind: "island", islandId: raft.id }, { world, can: ALL })), ["fly", "roster"]);
});

test("empty space: create, find, overview, windows when open, day/night but not the current one", () => {
  const busy = { ...world, byState: { working: ["a"], waiting: ["b", "c"], error: ["d"], done: ["e"] } };
  const m = menuFor({ kind: "space" }, { world: busy, dayMode: "auto", chats: [{ id: "a", min: true }, { id: "b", min: true }] });
  assert.deepEqual(ids(m), ["new", "find", "overview", "roster", "cycle:working", "cycle:waiting", "cycle:error", "cycle:done", "restoreAll", "closeAll", "day:day", "day:night", "fullscreen", "launcher", "keys"]);
  assert.equal(m.items.find((i) => i.id === "cycle:waiting").kbd, "A");
  assert.equal(m.items.find((i) => i.id === "cycle:waiting").label, "下一个请示的（2）");
  assert.equal(m.items.find((i) => i.id === "new").kbd, "N");
  assert.deepEqual(ids(menuFor({ kind: "planet" }, { world: { byState: {} }, dayMode: "night" })), ["new", "find", "overview", "roster", "day:day", "day:auto", "fullscreen", "launcher", "keys"]);
  assert.equal(menuFor({ kind: "person", id: "nobody" }, { world }), null);
});

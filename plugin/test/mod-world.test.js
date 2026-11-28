// Mods laid over the world: bubbles, badge chips, island notes; untouched worlds stay the same object.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";
import { EMPTY_MODS } from "../src/client/modFeed.js";
import { modNotices, withMods } from "../src/client/modWorld.js";

const world = buildWorld(makePreset("busy"));

test("nothing from mods: the very same world", () => {
  assert.equal(withMods(world, EMPTY_MODS), world);
  assert.equal(withMods(world, null), world);
});

test("bubbles, chips (at most 2, newest), notes on project islands only", () => {
  const p = world.people[0];
  const isl = world.islands.find((i) => i.kind === "workspace");
  const mods = {
    ...EMPTY_MODS,
    bubbles: { [p.id]: { text: "测试通过", from: "ci" } },
    badges: { [p.id]: [{ icon: "flag", text: "a" }, { icon: "check", text: "b", tone: "good" }, { icon: "nope", text: "c" }] },
    notes: { [isl.workspaceId]: [{ from: "ci", key: "main", text: "主分支通过", icon: "check" }] },
  };
  const w = withMods(world, mods);
  const q = w.people.find((x) => x.id === p.id);
  assert.deepEqual(q.bubble, { kind: "mod", text: "测试通过", sticky: true, from: "ci" });
  assert.deepEqual(q.modBadges.map((c) => [c.glyph, c.text]), [["✓", "b"], ["⚑", "c"]]);
  assert.equal(w.people[1], world.people[1], "others untouched");
  assert.equal(w.islands.find((i) => i.id === isl.id).modNotes[0].text, "主分支通过");
  assert.equal(world.people[0].modBadges, undefined, "the original world is not changed");
});

test("notices: newest first, dismissed ones gone", () => {
  const mods = { ...EMPTY_MODS, notices: [{ seq: 1, text: "a" }, { seq: 2, text: "b" }, { seq: 3, text: "c" }] };
  assert.deepEqual(modNotices(mods, new Set([2])).map((n) => n.text), ["c", "a"]);
});

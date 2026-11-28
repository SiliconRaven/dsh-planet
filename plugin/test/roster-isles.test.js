// 小人管理: the islands' order (planet, size, tokens, conversations) and the island filters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";
import { NO_ISLE_FILTER, isleFilterCount, isleOk, rosterGroups } from "../src/client/hud.js";

const world = buildWorld(makePreset("busy"));
const byId = new Map(world.islands.map((i) => [i.id, i]));

test("sort: by tokens, conversations, size; biggest first unless turned round; the raft last", () => {
  for (const [sort, of] of [["tokens", (i) => i.growth.totals.tokens], ["chats", (i) => i.residents], ["size", (i) => i.growth.size], ["recent", (i) => i.activeAt]]) {
    const groups = rosterGroups(world, { sort });
    const vals = groups.filter((g) => g.kind !== "raft").map((g) => of(byId.get(g.id)));
    for (let k = 1; k < vals.length; k++) assert.ok(vals[k - 1] >= vals[k], `${sort} descending`);
    const up = rosterGroups(world, { sort, desc: false }).filter((g) => g.kind !== "raft").map((g) => of(byId.get(g.id)));
    for (let k = 1; k < up.length; k++) assert.ok(up[k - 1] <= up[k], `${sort} ascending`);
    if (groups.some((g) => g.kind === "raft")) assert.equal(groups.at(-1).kind, "raft");
    assert.equal(groups[0].metric, of(byId.get(groups[0].id)));
  }
  // the planet's order is the world's
  const planet = rosterGroups(world).map((g) => g.id);
  assert.deepEqual(planet, world.islands.map((i) => i.id).filter((id) => planet.includes(id)));
});

test("filters: level, style, place, makeover; counted; none set keeps everyone", () => {
  assert.equal(isleFilterCount(NO_ISLE_FILTER), 0);
  const all = rosterGroups(world, { isles: NO_ISLE_FILTER }).length;
  assert.equal(all, rosterGroups(world).length);
  const isl = world.islands.find((i) => i.kind === "workspace");
  const lv = { ...NO_ISLE_FILTER, levels: [isl.growth.level] };
  assert.equal(isleFilterCount(lv), 1);
  for (const g of rosterGroups(world, { isles: lv })) assert.equal(byId.get(g.id).growth.level, isl.growth.level);
  const st = { ...NO_ISLE_FILTER, styles: [isl.style.houseStyle], place: "win" };
  assert.equal(isleFilterCount(st), 2);
  for (const g of rosterGroups(world, { isles: st })) { assert.equal(byId.get(g.id).style.houseStyle, isl.style.houseStyle); assert.ok(!byId.get(g.id).wsl); }
  assert.equal(isleOk({ ...isl, style: { ...isl.style, custom: false } }, { ...NO_ISLE_FILTER, look: "custom" }), false);
  assert.equal(isleOk({ ...isl, style: { ...isl.style, custom: true } }, { ...NO_ISLE_FILTER, look: "custom" }), true);
  assert.equal(isleOk({ ...isl, growth: { ...isl.growth, dev: { mode: "manual" } } }, { ...NO_ISLE_FILTER, growth: "auto" }), false);
});

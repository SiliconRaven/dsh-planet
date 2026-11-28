// 已归档: archived conversations leave the planet but are listed (newest first) for 恢复.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";

test("archived conversations: off the planet, listed newest first with where they lived; apprentices left out", () => {
  const input = makePreset("busy");
  const rows = input.sessions.byId;
  const ws = input.workspaces.items.find((w) => w.title === "blog");
  const [a, b] = ws.sessionIds;
  const sub = Object.values(rows).find((r) => r.origin === "subagent").id;
  rows[a].updatedAt = 1000; rows[b].updatedAt = 2000;
  const before = buildWorld(input);
  const names = { [a]: "林深" };
  const world = buildWorld({ ...input, names, workspaces: { ...input.workspaces, archivedSessionIds: [a, b, sub, "gone"] } });
  assert.deepEqual(world.archived.map((x) => x.id), [b, a]);
  assert.equal(world.archived[1].name, "林深");
  assert.equal(world.archived[0].place, "blog");
  assert.equal(world.archived[0].islandId, `ws:${ws.workspaceId}`);
  for (const id of [a, b]) {
    assert.ok(!world.roster.some((r) => r.id === id), "not in the roster");
    assert.ok(!world.people.some((p) => p.id === id), "not outside");
  }
  assert.equal(before.archived.length, 0);
});

// Stay on the planet: after a reload, and when DSH navigates while an action of ours is in flight.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reloadPlan, shouldReturn } from "../src/client/stay.js";

test("reload: back to the planet only if it was in front a moment ago; windows carried over (≤ 4)", () => {
  const now = 1_000_000;
  assert.equal(reloadPlan(null, now), null);
  assert.equal(reloadPlan({ active: false, at: now }, now), null);
  assert.equal(reloadPlan({ active: true, at: now - 60000 }, now), null);
  assert.deepEqual(reloadPlan({ active: true, at: now - 500 }, now), { chats: [] });
  const chats = [{ id: "a", min: false }, { id: "b", min: true }, null, { id: 3 }, { id: "c" }, { id: "d" }, { id: "e" }];
  assert.deepEqual(reloadPlan({ active: true, at: now, chats }, now).chats.map((c) => c.id), ["a", "b", "c", "d"]);
});

test("stay: only planet → conversation page, only before stayUntil", () => {
  assert.equal(shouldReturn("dsh-planet", null, 2000, 1000), true);
  assert.equal(shouldReturn("dsh-planet", null, 500, 1000), false);
  assert.equal(shouldReturn("dsh-planet", "plugins", 2000, 1000), false, "another page the user picked");
  assert.equal(shouldReturn(null, null, 2000, 1000), false);
  assert.equal(shouldReturn("dsh-planet", null, undefined, 1000), false);
});

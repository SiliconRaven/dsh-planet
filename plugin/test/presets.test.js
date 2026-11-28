import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset, PRESETS } from "../dev/presets.js";
import { ISLAND_R0, MAX_ISLAND_ANGLE, PLANET_R_MIN, clampSize } from "../src/shared/growth.js";

const NOW = Date.UTC(2026, 10, 24, 12);

function worldOf(name, extra = {}) {
  const p = makePreset(name, NOW);
  const status = new Map(Object.entries(p.status).map(([id, st]) => [id, st.pending ? { ...st, pendingInteraction: { ...st.pending, answer: async () => {} } } : st]));
  return { p, w: buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status, now: NOW, slotMemory: p.slotMemory ?? {}, ...extra }) };
}

test("every preset builds a sane world", () => {
  for (const name of PRESETS) {
    const { w } = worldOf(name);
    assert.ok(w.islands.length >= 1, name);
    assert.equal(new Set(w.islands.map((i) => i.slot)).size, w.islands.length, `${name}: unique slots`);
    assert.ok(w.planet.radius >= PLANET_R_MIN, `${name}: planet radius`);
    // no island so big it looks glued on (M3b §12): its land seen from the centre within MAX_ISLAND_ANGLE
    for (const i of w.islands) if (i.kind !== "raft") assert.ok(Math.asin(Math.min(1, (ISLAND_R0 * clampSize(i.growth.size) * 1.35) / w.planet.radius)) <= MAX_ISLAND_ANGLE + 1e-9, `${name}: ${i.id} too big for the planet`);
    for (const i of w.islands) {
      assert.ok(Math.abs(Math.hypot(...i.dir) - 1) < 1e-3, `${name}: ${i.id} has a unit direction`);
      assert.ok(i.growth && i.growth.level >= 1 && i.growth.houses.length === i.houses, `${name}: ${i.id} growth`);
      assert.ok(i.kind === "raft" ? i.style === null : !!i.style?.biome, `${name}: ${i.id} style`);
    }
    // no two islands overlap on the (grown) planet
    const ang = (i) => (ISLAND_R0 * clampSize(i.growth.size) * 1.35) / w.planet.radius;
    for (let a = 0; a < w.islands.length; a++) for (let b = a + 1; b < w.islands.length; b++) {
      const A = w.islands[a], B = w.islands[b];
      const d = Math.acos(Math.max(-1, Math.min(1, A.dir[0] * B.dir[0] + A.dir[1] * B.dir[1] + A.dir[2] * B.dir[2])));
      assert.ok(d + 1e-4 >= ang(A) + ang(B), `${name}: ${A.id} and ${B.id} overlap`);
    }
    assert.ok(w.people.length <= 64, name);
    for (const p of w.people) assert.ok(w.islands.some((i) => i.id === p.islandId), `${name}: ${p.id} on a real island`);
  }
});

test("real: matches the M0 shape", () => {
  const { w } = worldOf("real");
  assert.equal(w.stats.workspaces, 7);
  assert.equal(w.stats.topLevel, 59);
  assert.equal(w.stats.subagents, 70);
  assert.equal(w.islands.filter((i) => i.wsl).length, 3, "3 WSL groups have ≥2 sessions");
  assert.equal(w.stats.freeAgents, 8, "default cap: 8 old sub-agents wander as free agents");
  // every island has a little life (quiet islands, 2026-11-28): its residents take turns out
  const out = new Map();
  for (const p of w.people) out.set(p.islandId, (out.get(p.islandId) ?? 0) + 1);
  for (const i of w.islands) if (i.kind !== "raft" && i.kind !== "empty" && (w.residents[i.id]?.length ?? 0) >= 2) assert.ok((out.get(i.id) ?? 0) >= 2, `${i.title}: ${out.get(i.id) ?? 0} out`);
  const { w: m0 } = worldOf("real", { quietOut: 0 });
  assert.equal(m0.people.length, 9, "without them: 1 recent conversation + 8 free agents");
  assert.equal(w.attention.reason, "recent");
  // With free agents and population floor turned off, only the 1 recent conversation is outside
  const { w: classic } = worldOf("real", { maxFreeAgents: 0, minOutdoor: 0 });
  assert.equal(classic.people.length, 1, "only the one recent conversation is outside when free agents & floor are off");
});

test("busy: every tool family is on stage", () => {
  const { w } = worldOf("busy");
  const acts = new Set(w.people.map((p) => p.activity));
  for (const a of ["edit", "read", "search", "run", "web", "agent", "other", "think", "waiting", "error", "done", "doze"]) assert.ok(acts.has(a), a);
  // apprentices at work do their own kind of work (no more 「帮主代理干活」 by the master with a box)
  const subs = w.people.filter((p) => p.sub && p.state === "working");
  assert.ok(subs.length > 0 && subs.every((p) => p.activity !== "help" && p.spot !== "parent"));
  assert.equal(w.inbox.length, 3);
  assert.equal(w.inbox.filter((i) => i.answerable).length, 2);
});

test("backside: the two waiting islands sit on opposite slots", () => {
  const { w } = worldOf("backside");
  const slots = w.inbox.map((i) => w.islands.find((x) => x.id === i.islandId).slot).sort((a, b) => a - b);
  assert.deepEqual(slots, [0, 31]);
  const [a, b] = w.inbox.map((i) => w.islands.find((x) => x.id === i.islandId).dir);
  assert.ok(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < -0.9, "old slots 0 and 31 stay on opposite sides");
  assert.equal(w.attention.personId, w.inbox.find((i) => i.title === "正面等你").sessionId);
});

test("empty and huge", () => {
  assert.equal(worldOf("empty").w.empty, true);
  const { w } = worldOf("huge");
  assert.ok(w.islands.filter((i) => i.kind !== "raft").length > 23, "no island cap any more: the planet grows");
  assert.ok(w.planet.radius >= 1, "25 islands: a bigger planet");
  assert.ok(worldOf("empty").w.planet.radius < 1, "a tiny world: a small planet");
  assert.equal(w.people.length, 64);
});

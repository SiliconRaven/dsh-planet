import { test } from "node:test";
import assert from "node:assert/strict";
import { reportCrash, startBlueprintSync } from "../src/client/blueprintSync.js";

const prefix = "/api/dsh-planet";
const catalogPath = prefix + "/catalog";
const blueprintsPath = prefix + "/blueprints";
const assetsPath = prefix + "/assets";
const markBadPath = blueprintsPath + "/mark-bad";
const presetsPath = prefix + "/presets";
const draftsPath = prefix + "/drafts";
const startAt = 100_000;
const pollMs = 1000;
const catalogMs = 30_000;
const restartMs = 5 * 60 * 1000;

const catalog = {
  styles: ["cottage", "chinese"], biomes: ["meadow"], terrains: ["plain"],
  extras: [], fillers: {}, leisure: {}, coasts: ["beach"], plans: ["grid"],
};
const island = (id, title) => ({
  id, title, kind: "workspace", growth: { level: 1, size: 1 }, style: { houseStyle: "cottage", biome: "meadow", terrain: "plain" },
});
const a = island("ws:a", "A"), b = island("ws:b", "B"), c = island("ws:c", "C");
const blueprintRead = (key, rev) => ({
  rev, islands: { [key]: { current: { v: 1, plan: { kind: "grid", density: rev / 10 } }, rev, at: startAt, by: "user" } },
});
const metadata = (id, name) => ({
  id, name, type: "glb", size: [8, 10, 12], triangles: 30, by: "user", at: startAt,
  url: prefix + "/assets/file?id=" + id + "&path=model.glb",
});
const lamp = metadata("asset-00000000-0000-4000-8000-000000000001", "Lamp");
const bench = metadata("asset-00000000-0000-4000-8000-000000000002", "Bench");
const settle = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  let release;
  const response = new Promise((resolve) => { release = resolve; });
  return { response, release };
}

async function readRequest(input, init = {}) {
  const url = new URL(input instanceof Request ? input.url : input, "https://planet.test");
  const method = init.method ?? (input instanceof Request ? input.method : "GET");
  const body = init.body == null
    ? input instanceof Request && input.body ? await input.clone().json() : undefined
    : JSON.parse(init.body);
  return { path: url.pathname, method, body };
}

function createSyncFixture(t, { world = { islands: [a] }, ms = pollMs } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: startAt });
  const calls = [], states = [], responses = new Map();
  let hostBlueprints = blueprintRead(a.id, 1), hostAssets = [lamp], currentWorld = world;
  // (presets and drafts: an older host has neither route)
  let hostPresets = null, hostDrafts = null;
  const fetchImpl = async (input, init) => {
    const request = await readRequest(input, init);
    calls.push({ ...request, at: Date.now() });
    if (responses.has(request.path)) {
      const response = responses.get(request.path);
      return typeof response === "number" ? Response.json({}, { status: response }) : response;
    }
    if (request.path === catalogPath && request.method === "PUT") return Response.json({ ok: true });
    if (request.path === blueprintsPath && request.method === "GET") return Response.json(hostBlueprints);
    if (request.path === assetsPath && request.method === "GET") return Response.json({ assets: hostAssets });
    if (request.path === presetsPath && request.method === "GET") return hostPresets ? Response.json({ presets: hostPresets }) : Response.json({}, { status: 404 });
    if (request.path === draftsPath && request.method === "GET") return hostDrafts ? Response.json(hostDrafts) : Response.json({}, { status: 404 });
    throw new Error("Unexpected request: " + request.method + " " + request.path);
  };
  const stop = startBlueprintSync({
    onState: (state) => states.push(state),
    fetchImpl, now: () => Date.now(), ms,
    catalog: () => structuredClone(catalog), world: () => currentWorld,
  });
  t.after(stop);
  return {
    calls, states, stop, responses,
    latest: () => states.at(-1),
    forPath: (path) => calls.filter((call) => call.path === path),
    setWorld: (next) => { currentWorld = next; },
    setBlueprints: (next) => { hostBlueprints = next; },
    setAssets: (next) => { hostAssets = next; },
    setPresets: (next) => { hostPresets = next; },
    setDrafts: (next) => { hostDrafts = next; },
    async tick(ms = pollMs) { t.mock.timers.tick(ms); await settle(); },
  };
}

test("polling publishes the initial state and only publishes changed blueprints or assets", async (t) => {
  let interval = pollMs;
  const app = createSyncFixture(t, { ms: () => interval });
  await settle();
  assert.deepEqual(app.calls.map(({ path, method }) => method + " " + path).sort(), [
    "GET " + assetsPath, "GET " + blueprintsPath, "GET " + draftsPath, "GET /api/dsh-planet/host", "GET " + presetsPath, "PUT " + catalogPath,
  ]);
  const initial = app.latest();
  assert.deepEqual(initial, {
    status: "ok", rev: 1, blueprints: blueprintRead(a.id, 1).islands, assets: [lamp], catalogAt: startAt,
    presets: null, drafts: null, outcomes: null, host: null,
  });
  assert.deepEqual(app.forPath(catalogPath)[0].body.islands.map(({ key }) => key), [a.id]);
  assert.deepEqual(app.forPath(catalogPath)[0].body.styles, catalog.styles);
  const published = app.states.length;

  interval = 2000;
  await app.tick();
  assert.equal(app.states.length, published, "fresh JSON objects with the same content do not republish");
  app.setBlueprints(blueprintRead(b.id, 2));
  await app.tick();
  assert.equal(app.states.length, published, "new polling interval is read from the getter");
  await app.tick();
  assert.equal(app.states.length, published + 1);
  assert.equal(app.latest().rev, 2);
  assert.deepEqual(app.latest().blueprints, blueprintRead(b.id, 2).islands);

  app.setAssets([lamp, bench]);
  await app.tick(interval);
  assert.equal(app.states.length, published + 2);
  assert.deepEqual(app.latest().assets, [lamp, bench]);
  assert.equal(app.latest().rev, 2, "asset changes are observable without a blueprint revision bump");
  assert.deepEqual(initial.assets, [lamp], "published state remains a stable snapshot");
  assert.equal(app.latest().catalogAt, startAt);
});

test("catalog waits for a world, throttles attempts, and takes the latest world when retrying", async (t) => {
  const app = createSyncFixture(t, { world: null });
  await settle();
  assert.equal(app.forPath(catalogPath).length, 0, "missing world does not clear the host catalog");
  assert.equal(app.forPath(blueprintsPath).length, 1);
  assert.equal(app.forPath(assetsPath).length, 1);
  assert.equal(app.latest().catalogAt, null);

  app.setWorld({ islands: [] });
  await app.tick();
  assert.deepEqual(app.forPath(catalogPath)[0].body.islands, [], "an actual empty world can be reported");
  const firstSuccess = startAt + pollMs;
  assert.equal(app.latest().catalogAt, firstSuccess);
  app.setWorld({ islands: [a] });
  await app.tick(catalogMs - pollMs);
  assert.equal(app.forPath(catalogPath).length, 1);

  app.setWorld({ islands: [b] });
  app.responses.set(catalogPath, 503);
  await app.tick();
  assert.deepEqual(app.forPath(catalogPath).map(({ at, body }) => [at, body.islands.map(({ key }) => key)]), [
    [firstSuccess, []], [firstSuccess + catalogMs, [b.id]],
  ]);
  assert.equal(app.latest().status, "error");
  assert.equal(app.latest().catalogAt, firstSuccess, "a failed report does not advance the last success time");

  app.responses.delete(catalogPath);
  app.setWorld({ islands: [c] });
  const polls = app.forPath(blueprintsPath).length;
  await app.tick(catalogMs - pollMs);
  assert.equal(app.forPath(catalogPath).length, 2, "failed attempts also count toward catalog throttling");
  assert.ok(app.forPath(blueprintsPath).length > polls, "ordinary GET polling continues");
  await app.tick();
  assert.equal(app.forPath(catalogPath).length, 3);
  assert.deepEqual(app.forPath(catalogPath).at(-1).body.islands.map(({ key }) => key), [c.id]);
  assert.equal(app.latest().status, "ok");
  assert.equal(app.latest().catalogAt, firstSuccess + 2 * catalogMs);
});

for (const route of [catalogPath, blueprintsPath, assetsPath]) {
  test("404 from " + route + " pauses polling for five minutes and recovers", async (t) => {
    const app = createSyncFixture(t, { world: null });
    await settle();
    app.responses.set(route, 404);
    app.setWorld({ islands: [a] });
    await app.tick();
    assert.equal(app.latest().status, "restart");
    assert.equal(app.latest().rev, 1);
    assert.deepEqual(app.latest().blueprints, blueprintRead(a.id, 1).islands);
    assert.deepEqual(app.latest().assets, [lamp]);

    app.responses.delete(route);
    const attempts = app.calls.length, publications = app.states.length;
    const catalogAttempts = app.forPath(catalogPath).length;
    await app.tick(restartMs - 1);
    assert.equal(app.calls.length, attempts);
    assert.equal(app.states.length, publications);
    await app.tick(1);
    assert.ok(app.calls.length > attempts);
    assert.equal(app.latest().status, "ok");
    assert.equal(app.forPath(catalogPath).length, catalogAttempts + 1, "recovery also registers the world with the host");
  });
}

test("ordinary errors preserve the last usable state and retry at the usual interval", async (t) => {
  const app = createSyncFixture(t);
  await settle();
  const lastGood = app.latest();
  app.responses.set(blueprintsPath, 503);
  await app.tick();
  assert.deepEqual(app.latest(), { ...lastGood, status: "error" });

  app.responses.delete(blueprintsPath);
  app.setBlueprints(blueprintRead(b.id, 2));
  await app.tick();
  assert.equal(app.latest().status, "ok");
  assert.equal(app.latest().rev, 2);
  assert.deepEqual(app.latest().blueprints, blueprintRead(b.id, 2).islands);
});

test("a slow response cannot overlap another poll or publish after stop", async (t) => {
  const app = createSyncFixture(t, { world: null });
  await settle();
  const late = deferred();
  app.responses.set(blueprintsPath, late.response);
  await app.tick();
  assert.equal(app.forPath(blueprintsPath).length, 2);
  await app.tick(3 * pollMs);
  assert.equal(app.forPath(blueprintsPath).length, 2, "the in-flight tick owns the next poll");
  assert.ok(app.forPath(assetsPath).length <= 2, "another route may run in parallel within that tick");

  app.stop();
  const count = app.states.length;
  late.release(Response.json(blueprintRead(b.id, 2)));
  await settle();
  assert.equal(app.states.length, count, "a transport may ignore abort and still return after stop");
  const attempts = app.calls.length;
  await app.tick(10 * pollMs);
  assert.equal(app.calls.length, attempts);
});

test("crash report POSTs the exact revision and returns false for stale or failed reports", async () => {
  const key = "cwd:C:/Projects/Alpha Beta", rev = 12;
  const calls = [];
  for (const status of [200, 409, 503, null]) {
    const result = await reportCrash(key, rev, {
      fetchImpl: async (input, init) => {
        calls.push(await readRequest(input, init));
        if (status === null) throw new Error("connection lost");
        return Response.json({ ok: status === 200 }, { status });
      },
    });
    assert.equal(result, status === 200);
  }
  assert.deepEqual(calls, Array.from({ length: 4 }, () => ({ path: markBadPath, method: "POST", body: { key, rev } })));
});

test("presets and drafts: published when the host has them, null (not an error) when it does not; poke polls now", async (t) => {
  const app = createSyncFixture(t);
  await settle();
  assert.equal(app.latest().status, "ok", "a host without the routes is still ok");
  assert.equal(app.latest().presets, null);
  const mine = [{ id: "p1", name: "霓虹港", icon: "neon-city", blueprint: { v: 2, style: { houseStyle: "cyberpunk" } }, at: startAt, by: "user" }];
  app.setPresets(mine);
  app.setDrafts({ drafts: { [a.id]: { blueprint: { v: 2 }, baseRev: 1, at: startAt, by: "agent:s1", steps: [{ at: startAt, by: "agent:s1", note: "定风格", changed: ["style"] }] } }, outcomes: {} });
  await app.tick();
  assert.deepEqual(app.latest().presets, mine);
  assert.equal(app.latest().drafts[a.id].steps.length, 1);
  assert.deepEqual(app.latest().outcomes, {});
  const n = app.states.length;
  await app.tick();
  assert.equal(app.states.length, n, "the same presets and drafts do not republish");
  // poke: a poll right away, not at the next interval
  const before = app.forPath(blueprintsPath).length;
  app.setDrafts({ drafts: {}, outcomes: { [a.id]: { outcome: "committed", at: startAt, rev: 2 } } });
  app.stop.poke();
  await settle();
  assert.equal(app.forPath(blueprintsPath).length, before + 1);
  assert.deepEqual(app.latest().drafts, {});
  assert.equal(app.latest().outcomes[a.id].outcome, "committed");
  // a host that loses the route again (restarted on an older build): back to null
  app.setPresets(null);
  await app.tick();
  assert.equal(app.latest().presets, null);
});

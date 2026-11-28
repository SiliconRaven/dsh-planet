// Plugins' planets (docs/mod-api.md 「多星球」): the host's dshPlanet.planet / clearPlanet and the feed's
// state.planets; buildWorld's claims (workspace ids, Linux paths, folder prefixes, order, the raft stays
// home) and per-planet geometry; claimed WSL islands not snowy by default; the world one planet shows;
// the roster and lookups across planets; flying to someone on another planet switches planets first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModHost } from "../lib/host-mods.js";
import { HOST_FEATURES } from "../lib/index.js";
import { HOST_FEATURE_NAMES, HOST_FEATURES_NEEDED } from "../src/shared/hostFeatures.js";
import { buildWorld } from "../src/model/index.js";
import { claims, modPlanetList, onPlanet, planetOfIsland } from "../src/model/planets.js";
import { snowyByDefault } from "../src/shared/styles.js";
import { islandSpec } from "../src/scene/islands.js";
import { makePreset } from "../dev/presets.js";
import { EMPTY_MODS, applyFeed } from "../src/client/modFeed.js";
import { indexOf, resolveSelection } from "../src/client/lookup.js";
import { rosterGroups } from "../src/client/hud.js";
import { createRuntime } from "../src/client/runtime.js";
import { hud } from "../src/client/hudStore.js";
import { finishPlanetSwitch, goPlanet, planetFor } from "../src/client/planetSwitch.js";
import { laidOut } from "../src/client/continentMode.js";

const NOW = Date.UTC(2026, 10, 27, 12);
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const json = (x) => JSON.parse(JSON.stringify(x));

// ---------------------------------------------------------------- host

async function host(t) {
  const storeDir = await mkdtemp(join(tmpdir(), "planet-planets-"));
  t.after(() => rm(storeDir, { recursive: true, force: true }));
  let at = 50_000;
  const { service, routes } = createModHost(storeDir, { now: () => at });
  const origin = "http://localhost/api/dsh-planet/mods";
  return {
    api: service,
    advance(ms) { at += ms; },
    feed: async () => (await routes[0].fetch(new Request(origin + "/feed?since=0")).json()),
    list: async () => (await (await routes[1].fetch(new Request(origin))).json()).mods,
    put: (body) => routes[1].fetch(new Request(origin, { method: "PUT", body: JSON.stringify(body) })),
  };
}
const WSL = { from: "dsh-wsl", key: "ubuntu", name: "WSL · Ubuntu", claim: { posix: true } };

test("host: v1 stays v1; planets are a feature next to it", async (t) => {
  const { api } = await host(t);
  assert.equal(api.version, "1");
  assert.deepEqual([...api.features], ["planets"]);
  assert.equal(typeof api.planet, "function");
  assert.equal(typeof api.clearPlanet, "function");
  assert.ok(HOST_FEATURES.includes("mods.planets") && HOST_FEATURES_NEEDED.includes("mods.planets"));
  assert.equal(HOST_FEATURE_NAMES["mods.planets"], "插件的星球");
});

test("host: planet() declares and replaces; the feed lists it in full shape; clearPlanet removes it", async (t) => {
  const { api, advance, feed, list } = await host(t);
  assert.equal(api.planet({ ...WSL, icon: "gear", order: 2 }), true);
  let { state } = await feed();
  assert.deepEqual(state.planets, [{
    from: "dsh-wsl", key: "ubuntu", name: "WSL · Ubuntu", icon: "gear", order: 2,
    claim: { workspaceIds: [], posix: true, pathPrefixes: [] }, at: 50_000,
  }]);
  assert.deepEqual(Object.keys(state).sort(), ["badges", "notes", "planets"]);
  // a replacement keeps its place and its `at`; text is cleaned and cut; unknown icons are dropped
  advance(1000);
  assert(api.planet({ from: "dsh-wsl", key: "debian", name: "Debian", claim: {} }));
  assert(api.planet({ from: "dsh-wsl", key: "ubuntu", name: " WSL\n· Ubuntu 22.04 LTS (Jammy Jellyfish) ", icon: "<penguin>",
    claim: { workspaceIds: ["w1", "", "w1", 3, "w2"], pathPrefixes: ["\\\\wsl$\\Ubuntu\\home", "/home/mu"] } }));
  ({ state } = await feed());
  assert.deepEqual(state.planets.map((p) => p.key), ["ubuntu", "debian"]);
  const [u] = state.planets;
  assert.equal(u.name, "WSL · Ubuntu 22.04 LTS (");
  assert.equal([...u.name].length, 24);
  assert.equal(u.icon, null);
  assert.equal(u.order, 0);
  assert.equal(u.at, 50_000, "replacing keeps when it was first declared");
  assert.deepEqual(u.claim, { workspaceIds: ["w1", "w2"], posix: false, pathPrefixes: ["\\\\wsl$\\Ubuntu\\home", "/home/mu"] });
  assert.equal(api.planet({ ...WSL, order: 5e9 }), true);
  assert.equal((await feed()).state.planets[0].order, 1000, "order is clamped");
  assert(api.clearPlanet("dsh-wsl", "ubuntu"));
  assert(api.clearPlanet("dsh-wsl", "ubuntu"), "clearing again is fine");
  assert.deepEqual((await feed()).state.planets.map((p) => p.key), ["debian"]);
  assert.equal((await list()).find((m) => m.name === "dsh-wsl").counts.planet, 6);
});

test("host: invalid planets are refused and leave nothing", async (t) => {
  const { api, feed, list } = await host(t);
  const bad = [
    undefined, null, {}, { ...WSL, from: "" }, { ...WSL, from: 7 }, { ...WSL, key: " " }, { ...WSL, name: "\n" }, { ...WSL, name: undefined },
    { ...WSL, claim: undefined }, { ...WSL, claim: null }, { ...WSL, claim: [] }, { ...WSL, claim: "posix" },
    { ...WSL, claim: { posix: "yes" } }, { ...WSL, claim: { workspaceIds: "w1" } }, { ...WSL, claim: { pathPrefixes: { a: 1 } } },
    { ...WSL, order: "1" }, { ...WSL, order: NaN }, { ...WSL, order: Infinity }, { ...WSL, order: null },
  ];
  for (const raw of bad) assert.equal(api.planet(raw), false, JSON.stringify(raw) ?? String(raw));
  for (const [from, key] of [["", "k"], ["a", ""], [null, "k"], ["a", 4]]) assert.equal(api.clearPlanet(from, key), false);
  assert.deepEqual((await feed()).state.planets, []);
  assert.deepEqual(await list(), [], "an invalid call is not counted");
});

test("host: at most 8 planets per source and 16 in all; replacing one at the limit still works", async (t) => {
  const { api, feed } = await host(t);
  for (let i = 0; i < 8; i++) assert(api.planet({ from: "a", key: `p${i}`, name: `A${i}`, claim: {} }));
  assert.equal(api.planet({ from: "a", key: "p8", name: "A8", claim: {} }), false);
  assert(api.planet({ from: "a", key: "p3", name: "A3 again", claim: { posix: true } }), "a replacement is not a new planet");
  for (let i = 0; i < 8; i++) assert(api.planet({ from: `b${i % 2}`, key: `q${i}`, name: `B${i}`, claim: {} }));
  assert.equal(api.planet({ from: "c", key: "one", name: "C", claim: {} }), false, "16 in all");
  assert(api.clearPlanet("a", "p0"));
  assert(api.planet({ from: "c", key: "one", name: "C", claim: {} }), "room again");
  assert.equal((await feed()).state.planets.length, 16);
});

test("host: planets share the source's rate limit and go with its switch", async (t) => {
  const { api, advance, feed, put } = await host(t);
  for (let i = 0; i < 59; i++) assert(api.notify({ from: "dsh-wsl", text: "x" }));
  assert(api.planet(WSL));
  assert.equal(api.planet({ ...WSL, key: "debian" }), false, "60 calls a minute in all");
  assert.equal(api.clearPlanet("dsh-wsl", "ubuntu"), false);
  advance(60_000);
  assert(api.planet({ ...WSL, key: "debian" }));
  assert.equal((await put({ name: "dsh-wsl", enabled: false })).status, 200);
  assert.deepEqual((await feed()).state.planets, [], "switching the source off hides its planets");
  // switched on again: they are back at once, without the plugin declaring them again (2026-11-28:
  // dsh-wsl declares its planet once, and off-and-on lost it until DSH restarted)
  await put({ name: "dsh-wsl", enabled: true });
  assert.deepEqual((await feed()).state.planets.map((p) => p.key).sort(), ["debian", "ubuntu"]);
  // while off, what the plugin declares or clears is kept, only hidden
  await put({ name: "dsh-wsl", enabled: false });
  advance(60_000);
  assert(api.clearPlanet("dsh-wsl", "debian"));
  assert(api.planet({ ...WSL, name: "WSL · 新" }));
  assert.equal(api.notify({ from: "dsh-wsl", text: "x" }), false, "momentary events are still refused");
  assert.deepEqual((await feed()).state.planets, []);
  await put({ name: "dsh-wsl", enabled: true });
  assert.deepEqual((await feed()).state.planets.map((p) => [p.key, p.name]), [["ubuntu", "WSL · 新"]]);
});

test("client feed: planets come through (none from an older host)", () => {
  const s = applyFeed(EMPTY_MODS, { cursor: 3, items: [], state: { badges: {}, notes: {}, planets: [{ ...WSL, at: 1 }, null, "x"] } }, NOW);
  assert.deepEqual(s.planets.map((p) => p.key), ["ubuntu"]);
  assert.deepEqual(applyFeed(s, { cursor: 4, items: [], state: { badges: {}, notes: {} } }, NOW).planets, []);
  assert.deepEqual(EMPTY_MODS.planets, []);
});

// ---------------------------------------------------------------- the model

function snap(name = "busy") {
  const p = makePreset(name, NOW);
  const status = new Map(Object.entries(p.status).map(([k, v]) => [k, v.pending ? { ...v, pendingInteraction: v.pending } : v]));
  return { workspaces: p.workspaces, sessions: p.sessions, status, now: NOW, slotMemory: p.slotMemory ?? {} };
}
const planetDecl = (key, claim, extra = {}) => ({ from: "dsh-wsl", key, name: key, claim, at: 100, ...extra });
const isle = (over) => ({ id: "x", kind: "auto", path: null, workspaceId: null, ...over });

test("claims: workspace ids, Linux paths (UNC into WSL too), folder prefixes; the first planet in order wins", () => {
  const [byId] = modPlanetList([planetDecl("ids", { workspaceIds: ["w-a"] })]);
  assert.ok(claims(byId, isle({ kind: "workspace", workspaceId: "w-a", path: "C:/x" })));
  assert.ok(!claims(byId, isle({ kind: "workspace", workspaceId: "w-b", path: "C:/x" })));
  const [posix] = modPlanetList([planetDecl("posix", { posix: true })]);
  for (const path of ["/home/mu/a", "\\\\wsl$\\Ubuntu\\home\\mu", "\\\\wsl.localhost\\Ubuntu\\x", "//wsl$/Debian/y"]) assert.ok(claims(posix, isle({ path })), path);
  for (const path of ["C:/Users/mu/a", "D:\\code", "\\\\server\\share\\x", null]) assert.ok(!claims(posix, isle({ path })), String(path));
  const [pre] = modPlanetList([planetDecl("pre", { pathPrefixes: ["C:\\Users\\MU\\Work\\", "\\\\wsl.localhost\\Ubuntu\\home\\mu", "/srv/App"] })]);
  assert.ok(claims(pre, isle({ path: "c:/users/mu/work/site" })), "Windows paths: case and slashes do not matter");
  assert.ok(claims(pre, isle({ path: "C:\\Users\\mu\\Work" })), "the folder itself");
  assert.ok(!claims(pre, isle({ path: "C:/Users/mu/Workshop" })), "a prefix is whole folders");
  assert.ok(claims(pre, isle({ path: "\\\\wsl$\\Ubuntu\\home\\mu\\x" })), "\\\\wsl$\\ is \\\\wsl.localhost\\");
  assert.ok(claims(pre, isle({ path: "/srv/App/x" })));
  assert.ok(!claims(pre, isle({ path: "/srv/app/x" })), "Linux paths keep their case");
  // order, then declaration time, decides who gets an island both claim
  const list = modPlanetList([
    planetDecl("late", { posix: true }, { at: 300 }), planetDecl("early", { posix: true }, { at: 200 }),
    planetDecl("first", { pathPrefixes: ["/home/mu/b"] }, { order: -1, at: 900 }), { from: "", key: "bad" }, planetDecl("early", {}),
  ]);
  assert.deepEqual(list.map((p) => p.key), ["first", "early", "late"]);
  assert.equal(planetOfIsland(list, isle({ path: "/home/mu/b/c" })), "dsh-wsl:first");
  assert.equal(planetOfIsland(list, isle({ path: "/home/mu/a" })), "dsh-wsl:early");
  assert.equal(planetOfIsland(list, isle({ path: "C:/a" })), "home");
  assert.equal(planetOfIsland(list, isle({ kind: "raft", path: "/home/mu" })), "home", "the raft stays home");
  assert.equal(planetOfIsland(list, isle({ kind: "empty" })), "home");
});

test("buildWorld: no plugin planets (or one that claims nothing) is the world as before", () => {
  const s = snap();
  const before = buildWorld(s);
  assert.deepEqual(before.planets.map((p) => p.id), ["home"]);
  assert.ok(before.islands.every((i) => i.planet === "home"));
  for (const modPlanets of [[], null, [planetDecl("none", {})], [planetDecl("other", { workspaceIds: ["nope"], pathPrefixes: ["Z:/none"] })]]) {
    const w = buildWorld({ ...s, modPlanets });
    for (const k of ["islands", "people", "roster", "residents", "inbox", "attention", "planet", "dirMemory", "slotMemory", "counts"]) {
      assert.deepEqual(json(w[k]), json(before[k]), `${k} with ${JSON.stringify(modPlanets)}`);
    }
    assert.equal(onPlanet(w, "home").islands.length, before.islands.length);
  }
  assert.equal(onPlanet(before, "dsh-wsl:ubuntu"), before, "one planet: the very same world");
  // WSL islands on the home planet are snowy, as they always were
  const wsl = before.islands.filter((i) => i.wsl);
  assert.ok(wsl.length >= 2);
  assert.ok(wsl.every((i) => i.style.biome === "snow"));
});

test("buildWorld: a WSL planet takes the Linux islands, each planet sized and laid out on its own", () => {
  const s = snap();
  const before = buildWorld(s);
  const w = buildWorld({ ...s, dirMemory: before.dirMemory, modPlanets: [{ ...WSL, at: 5 }] });
  const id = "dsh-wsl:ubuntu";
  const mine = w.islands.filter((i) => i.planet === id);
  assert.deepEqual(mine.map((i) => i.id).sort(), before.islands.filter((i) => i.wsl).map((i) => i.id).sort());
  assert.equal(w.islands.find((i) => i.kind === "raft").planet, "home", "the raft stays home");
  // home keeps every island where it was; the WSL ones get directions of their own planet
  for (const i of w.islands.filter((x) => x.planet === "home")) assert.deepEqual(i.dir, before.islands.find((x) => x.id === i.id).dir, i.id);
  for (const i of mine) assert.deepEqual(w.dirMemory[`@${id}/${i.id}`], i.dir);
  const near = (a, b) => a.every((x, k) => Math.abs(x - b[k]) < 1e-5);
  for (const i of mine) assert.ok(near(w.dirMemory[i.id], before.dirMemory[i.id]), "the home spot is still remembered");
  const [home, ubuntu] = w.planets;
  assert.deepEqual([home.id, home.name, ubuntu.id, ubuntu.name, ubuntu.from, ubuntu.key], ["home", "本机", id, "WSL · Ubuntu", "dsh-wsl", "ubuntu"]);
  assert.ok(ubuntu.radius < before.planet.radius && home.radius <= before.planet.radius);
  assert.deepEqual(w.planet, { radius: home.radius, islandsArea: home.islandsArea });
  assert.equal(ubuntu.islands, mine.length);
  const res = mine.flatMap((i) => w.residents[i.id] ?? []);
  assert.equal(ubuntu.working, res.filter((r) => r.state === "working").length);
  assert.equal(ubuntu.waiting, 1, "the WSL question");
  assert.equal(ubuntu.done, 1);
  assert.equal(home.waiting, 2);
  assert.equal(home.error, 1);
  // claimed WSL islands get a look like any other island; snow was only how home told them apart
  assert.ok(mine.every((i) => i.wsl && i.style.biome !== "snow" && !snowyByDefault(i)));
  assert.ok(mine.every((i) => islandSpec(i).biome === i.style.biome));
  assert.notEqual(islandSpec({ ...mine[0], style: null }).biome, "snow", "the scene's own default too");
  assert.equal(islandSpec({ ...mine[0], style: null, planet: "home" }).biome, "snow");
  assert.equal(snowyByDefault({ wsl: true }), true);
  assert.equal(snowyByDefault({ wsl: true, planet: "home" }), true);
  assert.equal(snowyByDefault({ wsl: true, planet: id }), false);
  // the island goes back home (the plugin is gone): its old place and its snow
  const back = buildWorld({ ...s, dirMemory: w.dirMemory });
  for (const i of back.islands) assert.deepEqual(i.dir, before.islands.find((x) => x.id === i.id).dir, i.id);
  assert.ok(back.islands.filter((i) => i.wsl).every((i) => i.style.biome === "snow"));
  // the same claims again: the same places on the WSL planet
  const again = buildWorld({ ...s, dirMemory: w.dirMemory, modPlanets: [{ ...WSL, at: 5 }] });
  assert.deepEqual(json(again.islands), json(w.islands));
});

test("onPlanet: only that planet's islands and people, its radius; roster, inbox and counts stay whole", () => {
  const w = buildWorld({ ...snap(), modPlanets: [{ ...WSL, at: 5 }] });
  const id = "dsh-wsl:ubuntu";
  const v = onPlanet(w, id);
  assert.equal(v.planetId, id);
  assert.ok(v.islands.length > 0 && v.islands.every((i) => i.planet === id));
  assert.ok(v.people.length > 0 && v.people.every((p) => v.islands.some((i) => i.id === p.islandId)));
  assert.equal(v.planet.radius, w.planets[1].radius);
  assert.equal(v.allIslands, w.islands);
  assert.equal(v.allPeople, w.people);
  for (const k of ["roster", "inbox", "counts", "byState", "residents"]) assert.equal(v[k], w[k], k);
  assert.ok(v.islands.some((i) => i.id === v.attention.islandId), "where to look first is on this planet");
  const home = onPlanet(w, "home");
  assert.ok(home.islands.every((i) => i.planet === "home"));
  assert.equal(home.islands.length + v.islands.length, w.islands.length);
  assert.equal(home.people.length + v.people.length, w.people.length);
  assert.equal(onPlanet(w, "gone:planet").planetId, "home", "an unknown planet shows home");
});

test("lookups and the roster reach across planets; groups on another planet say which", () => {
  const w = buildWorld({ ...snap(), modPlanets: [{ ...WSL, at: 5 }] });
  const v = onPlanet(w, "home");
  const away = w.people.find((p) => p.islandId.startsWith("cwd:/home") && !p.sub);
  assert.ok(!v.people.includes(away));
  assert.equal(indexOf(v).personById.get(away.id), away);
  assert.equal(resolveSelection(v, { kind: "person", id: away.id }).island.id, away.islandId);
  assert.ok(resolveSelection(v, { kind: "island", islandId: away.islandId }));
  const groups = rosterGroups(v);
  const at = (gid) => groups.findIndex((g) => g.id === gid);
  const wslGroups = groups.filter((g) => g.planetName);
  assert.ok(wslGroups.length >= 2 && wslGroups.every((g) => g.planetName === "WSL · Ubuntu" && g.id.startsWith("cwd:/home")));
  assert.ok(groups.filter((g) => !g.planetName && g.kind !== "free").every((g) => at(g.id) < at(wslGroups[0].id)), "the planet shown first");
  const there = rosterGroups(onPlanet(w, "dsh-wsl:ubuntu"));
  assert.equal(there[0].planetName, null);
  assert.ok(there.some((g) => g.planetName === "本机"));
  assert.ok(rosterGroups(buildWorld(snap())).every((g) => g.planetName === null), "no plugin planets: no tags");
});

test("continent mode: each planet has its own continents and keeps its own map", (t) => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  t.after(() => { delete globalThis.localStorage; });
  const w = buildWorld({ ...snap(), modPlanets: [{ ...WSL, at: 5 }] });
  const wsl = laidOut(onPlanet(w, "dsh-wsl:ubuntu"), { mode: "continent", cap: 4 });
  assert.equal(wsl.layout, "continent");
  assert.ok(wsl.islands.every((i) => i.planet === "dsh-wsl:ubuntu"));
  assert.ok(store.has("dsh-planet:continents:v1:dsh-wsl:ubuntu"));
  assert.ok(!store.has("dsh-planet:continents:v1"), "home's map is untouched");
  const home = laidOut(onPlanet(w, "home"), { mode: "continent", cap: 4 });
  assert.ok(store.has("dsh-planet:continents:v1"));
  assert.ok(home.islands.every((i) => i.planet === "home"));
  assert.equal(wsl.allIslands, w.islands, "the other planets' islands are still there for lookups");
  assert.deepEqual(json(laidOut(onPlanet(w, "dsh-wsl:ubuntu"), { mode: "continent", cap: 4 }).islands), json(wsl.islands), "the same map again");
});

// ---------------------------------------------------------------- switching

function runtimeOn(world) {
  const ctx = { uiWorkspace: { openSession() {} }, sessions: {}, get: () => undefined };
  const rt = createRuntime({ ctx, loadChunk: () => Promise.reject(new Error("no engine in tests")) });
  const calls = [];
  rt.engine = new Proxy({}, { get: (_, name) => (typeof name === "string" ? (...args) => { calls.push([name, ...args]); return true; } : undefined) });
  rt.attached = true;
  rt.planetFadeMs = 0;
  // (what PlanetPage does with useWorld's world: the planet looked at, pushed to the engine, the switch finished)
  rt.show = () => { const v = onPlanet(world, hud(rt).planet); rt.pushWorld(v); finishPlanetSwitch(rt, v); return v; };
  rt.show();
  return { rt, calls };
}

test("flying to someone on another planet switches planets first, then flies; the planet is remembered", async () => {
  const w = buildWorld({ ...snap(), modPlanets: [{ ...WSL, at: 5 }] });
  const { rt, calls } = runtimeOn(w);
  assert.equal(rt.world.planetId, "home");
  const away = w.people.find((p) => p.islandId.startsWith("cwd:/home") && p.state === "waiting");
  const near = w.people.find((p) => p.islandId.startsWith("ws:") && !p.sub);
  assert.equal(planetFor(rt.world, "focusPerson", [near.id]), null);
  assert.equal(planetFor(rt.world, "focusPerson", [away.id]), "dsh-wsl:ubuntu");
  assert.equal(planetFor(rt.world, "focusIsland", [away.islandId]), "dsh-wsl:ubuntu");
  assert.equal(planetFor(rt.world, "isZoomed", []), null);
  calls.length = 0;
  rt.flyTo(near.id);
  assert.deepEqual(calls.filter((c) => c[0].startsWith("focus")).map((c) => c.slice(0, 2)), [["focusPerson", near.id]], "same planet: straight there");
  calls.length = 0;
  rt.flyTo(away.id);
  assert.equal(rt.selection.id, away.id);
  assert.equal(hud(rt).planetFade, true, "the planet fades out");
  assert.equal(calls.filter((c) => c[0] === "focusPerson").length, 0, "not yet: the person is not on this planet");
  await wait(5);
  assert.equal(hud(rt).planet, "dsh-wsl:ubuntu");
  const v = rt.show();
  assert.equal(v.planetId, "dsh-wsl:ubuntu");
  const setWorld = calls.findLast((c) => c[0] === "setWorld");
  assert.ok(setWorld[1].islands.every((i) => i.planet === "dsh-wsl:ubuntu"), "the engine draws only that planet");
  assert.deepEqual(calls.filter((c) => c[0] === "focusPerson").map((c) => c[1]), [away.id], "then it flies there");
  assert.equal(hud(rt).planetFade, false, "and fades back in");
  assert.equal(rt.selection.id, away.id);
  // an island back home: back to home first
  calls.length = 0;
  rt.call("focusIsland", "ws:w-blog");
  await wait(5);
  rt.show();
  assert.equal(rt.world.planetId, "home");
  assert.deepEqual(calls.filter((c) => c[0] === "focusIsland").map((c) => c[1]), ["ws:w-blog"]);
  // the switcher: a planet with nothing to fly to turns to where to look first there
  calls.length = 0;
  assert.equal(goPlanet(rt, "nope:planet"), false);
  assert(goPlanet(rt, "dsh-wsl:ubuntu"));
  await wait(5);
  rt.show();
  assert.equal(calls.filter((c) => c[0] === "turnTo").length, 1);
  assert.equal(rt.world.planetId, "dsh-wsl:ubuntu");
});

test("a planet that goes away while we head for it: home it is, and the fade ends", async () => {
  let w = buildWorld({ ...snap(), modPlanets: [{ ...WSL, at: 5 }] });
  const ctx = { uiWorkspace: { openSession() {} }, sessions: {}, get: () => undefined };
  const rt = createRuntime({ ctx, loadChunk: () => Promise.reject(new Error("no engine")) });
  rt.engine = { setWorld() {}, overview() {}, turnTo() {}, setSelection() {} };
  rt.attached = true;
  rt.planetFadeMs = 0;
  rt.pushWorld(onPlanet(w, hud(rt).planet));
  goPlanet(rt, "dsh-wsl:ubuntu");
  await wait(5);
  w = buildWorld(snap()); // the plugin was switched off
  const v = onPlanet(w, hud(rt).planet);
  rt.pushWorld(v);
  assert.equal(finishPlanetSwitch(rt, v), true);
  assert.equal(hud(rt).planetFade, false);
  assert.equal(rt.planetSwitch, null);
});

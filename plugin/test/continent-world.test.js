// Continent mode on the planet (docs/M5-proposal.md 「大陆模式」 1–3, 7): the model's world laid out on
// continents (src/world/continentWorld.js), the settings switch that does it (src/client/continentMode.js),
// the block outlines (src/world/blocks.js) and a region planned as a town on its blocks (src/scene/region.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWorld } from "../src/model/index.js";
import { makePreset } from "../dev/presets.js";
import { BLOCK, BLOCK_K, continentWorld, coves, designDir, frameQuat, isProject, plazaCell, rotate } from "../src/world/continentWorld.js";
import { blocksFor, cellXY } from "../src/world/continent.js";
import { area, blockOutline } from "../src/world/blocks.js";

// (a localStorage for the client's settings, as the browser has)
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { laidOut } = await import("../src/client/continentMode.js");
const { continentMap, planetSettings, setPlanetSettings } = await import("../src/client/settings.js");

const NOW = Date.UTC(2026, 10, 26, 12);
function worldOf(name) {
  const p = makePreset(name, NOW);
  return buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(Object.entries(p.status)), now: NOW, slotMemory: p.slotMemory ?? {} });
}
const json = (x) => JSON.parse(JSON.stringify(x));

test("continent world: the same map on every reload (state fed back, through JSON as localStorage keeps it)", () => {
  for (const name of ["busy", "real", "backside"]) {
    const w = worldOf(name);
    const a = continentWorld(w, { cap: 4 });
    const b = continentWorld(w, { cap: 4, prev: json(a.state) });
    const c = continentWorld(w, { cap: 4, prev: json(b.state) });
    assert.deepEqual(json(b.world.islands), json(a.world.islands), `${name}: islands`);
    assert.deepEqual(json(b.world.continents), json(a.world.continents), `${name}: continents`);
    assert.deepEqual(json(c.state), json(b.state), `${name}: the state settles`);
    assert.equal(b.world.planet.radius, a.world.planet.radius);
    assert.ok(a.world.continents.length <= 4, `${name}: at most the cap`);
  }
});

test("continent world: every project is one region on one continent, its blocks its own", () => {
  for (const name of ["busy", "real", "backside"]) {
    const w = worldOf(name);
    const { world } = continentWorld(w, { cap: 3 });
    const byId = new Map(world.continents.map((c) => [c.id, c]));
    const seen = new Map();
    for (const isl of world.islands) {
      if (!isProject(isl)) { assert.equal(isl.region, undefined, `${name}: ${isl.id} is not a region`); continue; }
      const r = isl.region;
      assert.ok(r, `${name}: ${isl.id} has a region`);
      const c = byId.get(r.continent);
      assert.ok(c, `${name}: ${isl.id} on a known continent`);
      assert.ok(c.continent.members.includes(isl.id));
      assert.equal(isl.group, null, "no bridges between regions");
      const keys = r.cells.map(([x, y]) => `${x},${y}`);
      // (a region keeps room for everyone who lives there: continentWorld.js sizeOf)
      const want = blocksFor(Math.min(3, Math.max(0.85, isl.growth.regionSize ?? isl.growth.size)), BLOCK_K);
      assert.equal(keys.length, want, `${name}: ${isl.id} has the blocks its growth asks for`);
      for (const k of keys) {
        assert.equal(c.continent.own[k], isl.id, `${name}: block ${k} is ${isl.id}'s`);
        assert.ok(!seen.has(`${r.continent}|${k}`), `${name}: block ${k} taken twice`);
        seen.set(`${r.continent}|${k}`, isl.id);
      }
      assert.ok(keys.includes(`${r.plaza[0]},${r.plaza[1]}`), "the plaza is one of its blocks");
      // its middle: the plaza block's, where the continent's frame puts it
      const d = designDir(r.R, r.cdir, r.center[0], r.center[1]);
      assert.ok(Math.hypot(d[0] - isl.dir[0], d[1] - isl.dir[1], d[2] - isl.dir[2]) < 1e-5, `${name}: ${isl.id} dir`);
    }
    for (const c of world.continents) for (const m of c.continent.members) assert.ok(world.islands.find((i) => i.id === m)?.region?.continent === c.id);
  }
});

test("continent world: a new project joins without moving the others; growth only adds blocks", () => {
  const w = worldOf("backside");
  const a = continentWorld(w, { cap: 4 });
  const grown = { ...w, islands: w.islands.map((i, k) => (k === 0 ? { ...i, growth: { ...i.growth, size: i.growth.size + 0.6 } } : i)) };
  const b = continentWorld(grown, { cap: 4, prev: json(a.state) });
  const first = w.islands[0].id;
  const ra = a.world.islands.find((i) => i.id === first).region, rb = b.world.islands.find((i) => i.id === first).region;
  assert.ok(rb.cells.length > ra.cells.length, "it grew");
  assert.equal(rb.continent, ra.continent, "on the same continent");
  // a new project: the others stay on their continents
  const extra = { ...w.islands[1], id: "ws:new", title: "new", path: "C:/Users/mu/Documents/new", seed: 7 };
  const c = continentWorld({ ...w, islands: [...w.islands, extra] }, { cap: 4, prev: json(a.state) });
  for (const isl of a.world.islands) if (isl.region) assert.equal(c.world.islands.find((i) => i.id === isl.id).region.continent, isl.region.continent, `${isl.id} stays`);
  assert.ok(c.world.islands.find((i) => i.id === "ws:new").region, "the new one has a region");
});

test("continent world: the geography only — ids, growth, styles, people unchanged; the island mode's memory untouched", () => {
  const w = worldOf("busy");
  const { world } = continentWorld(w, { cap: 4 });
  assert.equal(world.people, w.people);
  assert.equal(world.residents, w.residents);
  assert.equal(world.dirMemory, w.dirMemory, "the islands' remembered places are kept for the island mode");
  assert.deepEqual(world.islands.map((i) => i.id), w.islands.map((i) => i.id));
  for (const [k, isl] of world.islands.entries()) {
    assert.equal(isl.growth, w.islands[k].growth);
    assert.equal(isl.style, w.islands[k].style);
  }
  assert.equal(world.layout, "continent");
});

test("settings switch: 群岛 is the model's world as it is, 大陆 the same world on continents, the map kept once complete", () => {
  store.clear();
  assert.equal(planetSettings().planetLayout, "islands", "islands by default");
  assert.equal(planetSettings().continentCap, 4);
  assert.equal(setPlanetSettings({ planetLayout: "bogus", continentCap: 99 }).planetLayout, "islands");
  assert.equal(planetSettings().continentCap, 12, "the cap is clamped");
  const w = worldOf("busy");
  assert.equal(laidOut(w, { mode: "islands", cap: 4 }), w, "群岛: nothing changes");
  laidOut(w, { mode: "continent", cap: 4, save: false });
  assert.equal(continentMap().state ?? null, null, "a half-loaded world is not remembered");
  const a = laidOut(w, { mode: "continent", cap: 4 });
  assert.ok(continentMap().state, "the map is remembered");
  assert.ok(store.get("dsh-planet:continents:v1").length > 100);
  const b = laidOut(w, { mode: "continent", cap: 4 });
  assert.deepEqual(json(b.islands), json(a.islands), "the same map again");
  // back to islands and to continents again: the same continents
  assert.equal(laidOut(w, { mode: "islands" }), w);
  assert.deepEqual(json(laidOut(w, { mode: "continent", cap: 4 }).continents), json(a.continents));
});

test("the frame: three's setFromUnitVectors, in plain numbers", () => {
  for (const n of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0.3, -0.8, 0.52]]) {
    const l = Math.hypot(...n), u = n.map((v) => v / l);
    const y = rotate(frameQuat(u), [0, 1, 0]);
    assert.ok(Math.hypot(y[0] - u[0], y[1] - u[1], y[2] - u[2]) < 1e-9, `+Y goes to ${u}`);
  }
});

test("block outlines: loops round the blocks, corners touching kept apart or joined, insets", () => {
  // two blocks touching at a corner, and an L
  const diag = [[0, 0], [1, 1]];
  assert.equal(blockOutline(diag).length, 2, "kept apart");
  assert.equal(blockOutline(diag, { join: true }).length, 1, "joined");
  const L = [[0, 0], [1, 0], [0, 1]];
  const [o] = blockOutline(L);
  assert.equal(o.pts.length, 6);
  assert.ok(!o.hole && Math.abs(o.area - 3) < 1e-9);
  const [i] = blockOutline(L, { inset: 0.1 });
  assert.ok(Math.abs(Math.abs(area(i.pts)) - (3 - 0.1 * 8 + 0.04 * 2 + 0.04 * 4 - 0.04 * 4)) < 0.05, "inset shrinks it");
  // a ring of blocks: an outer loop and a hole
  const ring = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) if (x !== 1 || y !== 1) ring.push([x, y]);
  const loops = blockOutline(ring);
  assert.equal(loops.length, 2);
  assert.equal(loops.filter((l) => l.hole).length, 1);
});

test("coves: sea blocks between the land's arms are filled before the coast is drawn", () => {
  const cells = { "0,0": "a", "1,0": "a", "2,0": "a", "0,1": "a", "2,1": "b", "0,2": "b", "2,2": "b" };
  const filled = coves({ cells, parks: [] });
  assert.ok(filled.includes("1,1"), "the cove");
  assert.ok(filled.includes("1,2"), "and the bay's mouth after it");
});

test("a region as a town: homes, stations and games where people can walk, in the region's own frame", async () => {
  const { makeScale } = await import("../src/scene/scale.js");
  const { regionLayout } = await import("../src/scene/region.js");
  const { routeOn, spotProblem } = await import("../src/scene/islands.js");
  const w = worldOf("backside");
  const { world } = continentWorld(w, { cap: 4 });
  const S = makeScale();
  for (const isl of world.islands.filter((i) => i.region).slice(0, 3)) {
    const L = regionLayout(isl, { S, R: world.planet.radius });
    assert.equal(L.houses.length, L.spec.houses, `${isl.id}: every home`);
    assert.ok(L.stations.length >= 2, `${isl.id}: work stations`);
    const start = L.loop[0];
    for (const h of L.houses) {
      assert.equal(spotProblem(L, h.door[0], h.door[1]), null, `${isl.id}: door ${h.i}`);
      assert.ok(routeOn(L, start, h.door).length >= 1);
    }
    for (const st of L.stations) for (const s of st.slots) assert.equal(spotProblem(L, s[0], s[1]), null, `${isl.id}: ${st.kind} slot`);
    for (const k of ["dock", "cheer", "sit", "workshop"]) for (const s of L.spots[k]) assert.equal(spotProblem(L, s[0], s[1]), null, `${isl.id}: ${k} spot`);
    assert.ok(L.spots.dock.length >= 2, "somewhere to wait for you");
    // the plaza is the frame's middle; the region stays on its blocks (about BLOCK per block from it)
    assert.ok(Math.hypot(...L.loop.reduce((s, p) => [s[0] + p[0] / L.loop.length, s[1] + p[1] / L.loop.length], [0, 0])) < 0.005);
    assert.ok(L.r < BLOCK * (1 + Math.sqrt(isl.region.cells.length)) * 1.2, `${isl.id}: its size ${L.r}`);
    assert.ok(L.bendR > L.R, "a curb over the road");
    const own = new Set(isl.region.cells.map(([x, y]) => `${x},${y}`));
    assert.ok([...own].every((k) => cellXY(k).length === 2));
  }
});

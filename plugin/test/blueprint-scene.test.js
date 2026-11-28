// An island's blueprint on the planet (scene/blueprint.js, client/blueprintWorld.js): the planner's
// knobs, the free placements as lots of their own, the player's models loaded once and drawn, a model
// that does not load named instead of breaking the island, the triangle budget, the style over the world.
import { test } from "node:test";
import assert from "node:assert/strict";
import { builtinModel, createAssetStore, islandBlueprint, ISLAND_TRIANGLES } from "../src/scene/blueprint.js";
import { withBlueprints, bpStyle } from "../src/client/blueprintWorld.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { housesOf, islandSize } from "../src/shared/growth.js";

const A1 = "asset-11111111-2222-3333-4444-555555555555";
const A2 = "asset-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const LAMP = { parts: [{ shape: "box", size: [12, 2, 9], pos: [0, 1, 0], color: "#35404d" }, { shape: "cyl", size: [3, 15, 3], pos: [0, 9.5, 0] }, { shape: "box", size: [10, 5, 4], pos: [0, 19.5, 0], color: "#c87cff", mat: "glow" }] };
const meta = (id, o = {}) => ({ id, name: o.name ?? "灯箱", type: "blocks", size: [12, 22, 9], triangles: 60, at: 1, url: `/api/dsh-planet/assets/file?id=${id}&path=model.json`, ...o });
const fakeFetch = (files) => async (url) => {
  const hit = Object.entries(files).find(([k]) => url.includes(k));
  if (!hit) return { ok: false, status: 404, text: async () => "" };
  return { ok: true, status: 200, text: async () => (typeof hit[1] === "string" ? hit[1] : JSON.stringify(hit[1])) };
};
const settle = () => new Promise((r) => setTimeout(r, 20));
const islandOf = (n, o = {}) => ({
  id: o.id ?? "ws:w1", kind: "workspace", residents: n, seed: 2654435761, slot: 0,
  growth: { size: islandSize(n), level: o.level ?? 4, houses: Array.from({ length: housesOf(n) }, () => ({ floors: 1 })), lively: true, specialty: [] },
  style: { biome: "meadow", houseStyle: o.house ?? "cottage", terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
  ...(o.bp ? { blueprint: { rev: o.rev ?? 3, current: o.bp } } : {}),
});

test("no blueprint: nothing; v1 knobs go to the planner as they are, the style stays out (the world has it)", () => {
  assert.equal(islandBlueprint(islandOf(6)), null);
  const bp = { v: 1, style: { houseStyle: "cyberpunk" }, plan: { kind: "grid", density: 0.8 }, coast: "seawall", fillers: { max: 3 }, leisure: { exclude: ["go-table"] } };
  const r = islandBlueprint(islandOf(6, { bp }));
  assert.deepEqual(r.bp, { plan: { kind: "grid", density: 0.8 }, fillers: { max: 3 }, leisure: { exclude: ["go-table"] }, coast: "seawall" });
  assert.deepEqual(r.extraLots, []);
  assert.equal(r.rev, 3);
  assert.deepEqual(r.errors, []);
});

test("a placed model: its lot right away (size from the library), drawn once it has loaded; the key changes then", async () => {
  let changed = 0;
  const store = createAssetStore({ onChange: () => changed++, fetchImpl: fakeFetch({ [A1]: LAMP }) });
  const isl = islandOf(8, { bp: { v: 2, placements: [{ asset: A1, x: 0.05, z: -0.03, yaw: 1.57, scale: 2 }] } });
  const first = islandBlueprint(isl, { assets: [meta(A1)], store });
  assert.equal(first.loading, 1);
  assert.equal(first.extraLots.length, 1);
  const e = first.extraLots[0];
  assert.ok(Math.abs(e.w - 0.024) < 1e-9 && Math.abs(e.d - 0.018) < 1e-9, "12 × 9 mm at scale 2");
  assert.equal(e.build, undefined, "nothing to draw yet");
  await settle();
  assert.equal(changed, 1);
  const then = islandBlueprint(isl, { assets: [meta(A1)], store });
  assert.equal(then.loading, 0);
  assert.notEqual(then.sig, first.sig);
  assert.equal(typeof then.extraLots[0].build, "function");
  // the island is laid out round it and built with it: the model's parts go out through P.put / P.glass
  const orig = then.extraLots[0].build;
  let toon = 0, glass = 0;
  then.extraLots[0].build = (P, c) => orig({ ...P, put: (...a) => { toon++; return P.put(...a); }, glass: (...a) => { glass++; return P.glass(...a); } }, c);
  const L = layoutIsland(isl, { bp: then.bp, extraLots: then.extraLots });
  assert.equal(L.extraLots.length, 1);
  const B = buildIsland(isl, L);
  assert.ok(B, "built");
  assert.ok(toon >= 1 && glass >= 1, `drawn: ${toon} toon, ${glass} glass parts`);
});

test("a model that does not load: named on the card, the island still builds (its question mark)", async () => {
  const store = createAssetStore({ fetchImpl: fakeFetch({ [A1]: "{ not json" }) });
  const isl = islandOf(8, { bp: { v: 2, placements: [{ asset: A1, x: 0.05, z: 0.02, yaw: 0, scale: 1 }, { asset: A2, x: -0.05, z: 0.02, yaw: 0, scale: 1 }] } });
  islandBlueprint(isl, { assets: [meta(A1)], store });
  await settle();
  const r = islandBlueprint(isl, { assets: [meta(A1)], store });
  assert.equal(r.errors.length, 2, r.errors.join(" / "));
  assert.match(r.errors[0], /没加载成/);
  assert.match(r.errors[1], /资产库里没有/);
  assert.equal(r.extraLots.length, 1, "the missing one has no lot");
  const L = layoutIsland(isl, { extraLots: r.extraLots });
  assert.doesNotThrow(() => buildIsland(isl, L));
});

test("a model that never answers, an HTTP error, a file too big: each an error, never a throw", async () => {
  const store = createAssetStore({ fetchImpl: fakeFetch({ [A1]: "x".repeat(2 * 1024 * 1024 + 10) }) });
  store.want(meta(A1));
  store.want(meta(A2));
  await settle();
  assert.equal(store.peek(A1).state, "err");
  assert.match(store.peek(A1).error, /2 MB/);
  assert.match(store.peek(A2).error, /HTTP 404/);
  assert.equal(store.want({ id: "not-an-asset", url: "/x" }), null);
});

test("built-in models from any style; unknown ones and extras are warned about, not drawn", () => {
  assert.equal(builtinModel("teahouse").kind, "filler");
  assert.equal(builtinModel("go-table").kind, "leisure");
  const isl = islandOf(8, { house: "cyberpunk", bp: { v: 2, placements: [
    { builtin: "teahouse", x: 0.1, z: 0, yaw: 0, scale: 2 }, { builtin: "windmill", x: -0.1, z: 0, yaw: 0, scale: 1 }, { builtin: "nope", x: 0, z: 0.1, yaw: 0, scale: 1 },
  ] } });
  const r = islandBlueprint(isl, { assets: [] });
  assert.equal(r.extraLots.length, 1);
  assert.ok(Math.abs(r.extraLots[0].w - builtinModel("teahouse").w * 0.001) < 1e-9, "a built-in model keeps its own size");
  assert.equal(r.warnings.length, 3, r.warnings.join(" / "));
});

test("the island's triangle budget: the biggest models are drawn as boxes, the rest as they are", async () => {
  const store = createAssetStore({ fetchImpl: fakeFetch({ [A1]: LAMP, [A2]: LAMP }) });
  const assets = [meta(A1, { name: "大楼", triangles: ISLAND_TRIANGLES }), meta(A2, { name: "小灯" })];
  const isl = islandOf(8, { bp: { v: 2, placements: [{ asset: A1, x: 0.05, z: 0, yaw: 0, scale: 1 }, { asset: A2, x: -0.05, z: 0, yaw: 0, scale: 1 }], replace: { houses: A2 } } });
  islandBlueprint(isl, { assets, store });
  await settle();
  // (the loaded result reports its own triangles; pretend the first one is huge)
  store.peek(A1).result = { ...store.peek(A1).result, triangles: ISLAND_TRIANGLES };
  const r = islandBlueprint(isl, { assets, store });
  assert.equal(r.warnings.filter((w) => /方块/.test(w)).length, 1, r.warnings.join(" / "));
  assert.match(r.warnings[0], /大楼/);
  assert.equal(typeof r.bp.replace.houses.build, "function");
  assert.ok(r.bp.replace.houses.w > 0);
});

test("the world: a blueprint's style over the island's, its rev for the card, the assets along; the raft and others untouched", () => {
  const world = { islands: [islandOf(6, { id: "ws:a" }), islandOf(6, { id: "ws:b" }), { id: "raft", kind: "raft" }], people: [] };
  assert.equal(withBlueprints(world, null), world);
  assert.equal(withBlueprints(world, { blueprints: {}, assets: [] }), world);
  const state = { blueprints: { "ws:a": { rev: 7, at: 1000, by: "agent:s1", current: { v: 1, style: { houseStyle: "cyberpunk", palette: 3, biome: "no-such" }, note: "赛博" } }, raft: { rev: 1, current: { v: 1 } } }, assets: [meta(A1)] };
  const w = withBlueprints(world, state);
  const a = w.islands.find((i) => i.id === "ws:a");
  assert.equal(a.style.houseStyle, "cyberpunk");
  assert.equal(a.style.palette, 3);
  assert.equal(a.style.biome, "meadow", "unknown names are left alone");
  assert.equal(a.blueprint.rev, 7);
  assert.equal(a.blueprint.note, "赛博");
  assert.equal(w.islands.find((i) => i.id === "ws:b"), world.islands[1]);
  assert.equal(w.islands.find((i) => i.id === "raft"), world.islands[2]);
  assert.deepEqual(w.assets, state.assets);
  assert.equal(bpStyle(a.style, { houseStyle: "cyberpunk" }), a.style, "nothing new: the same object");
  // a palette alone keeps the preset (and its shape); a new house style is a custom island
  const pre = { ...a.style, preset: "guofeng-hill-town", palette: 0, custom: false };
  const recoloured = bpStyle(pre, { palette: 3 });
  assert.equal(recoloured.palette, 3);
  assert.equal(recoloured.preset, "guofeng-hill-town");
  assert.equal(recoloured.custom, false, "a recolour is not a custom island");
  assert.equal(bpStyle(pre, { houseStyle: pre.houseStyle === "medieval" ? "outpost" : "medieval" }).preset, null);
});

test("the AI's draft over the world: a preview by default, its rev the negative step count (not capped), a null draft previews the default island", () => {
  const isl = islandOf(6, { id: "ws:a" });
  const world = { islands: [isl], people: [] };
  const saved = { v: 2, style: { houseStyle: "medieval" } };
  const steps = Array.from({ length: 200 }, (_, i) => ({ at: i, by: "agent:s", note: `第 ${i + 1} 步` }));
  const state = { blueprints: { "ws:a": { rev: 3, current: saved } }, drafts: { "ws:a": { blueprint: { v: 2, style: { houseStyle: "cyberpunk" } }, baseRev: 3, at: 9, by: "agent:s", steps, stepCount: 241 } } };
  const a = withBlueprints(world, state).islands[0];
  assert.equal(a.blueprint.preview, true);
  assert.equal(a.blueprint.rev, -241, "follows stepCount past the 200 kept steps");
  assert.equal(a.style.houseStyle, "cyberpunk");
  assert.equal(a.blueprint.savedRev, 3);
  const hidden = withBlueprints(world, state, { hidePreview: new Set(["ws:a"]) }).islands[0];
  assert.equal(hidden.blueprint.preview, false);
  assert.equal(hidden.style.houseStyle, "medieval", "看原样: the saved version");
  assert.ok(hidden.blueprint.draft, "the draft is still there for the card");
  // the AI took it back to before its first change: blueprint null previews the island as it was made
  const back = withBlueprints(world, { ...state, drafts: { "ws:a": { blueprint: null, baseRev: 3, at: 9, by: "agent:s", steps: steps.slice(0, 1), stepCount: 1 } } }).islands[0];
  assert.equal(back.blueprint.current, null);
  assert.equal(back.blueprint.preview, true);
  assert.equal(back.blueprint.rev, -1);
  assert.equal(back.style.houseStyle, "cottage", "the island's own style, no blueprint over it");
  assert.equal(back.blueprint.draft.blueprint, null);
});

test("a tower placed over the plaza: the cheer ring and the stroll loop step out round it (people walked into it)", () => {
  // (the user's AI put a 135 × 143 mm 霓虹尖塔 at 0, 0: everyone ran to the middle and stood there)
  const TOWER = "asset-88888888-4444-4444-4444-cccccccccccc";
  const isl = islandOf(10, { house: "cyberpunk", bp: { v: 2, placements: [{ asset: TOWER, x: 0, z: 0, yaw: 0, scale: 1 }] } });
  const r = islandBlueprint(isl, { assets: [meta(TOWER, { name: "霓虹尖塔", size: [134.6, 347.4, 142.9], triangles: 9396 })], store: createAssetStore({ fetchImpl: fakeFetch({}) }) });
  const L = layoutIsland(isl, { bp: r.bp, extraLots: r.extraLots });
  const extra = L.obstacles.filter((o) => o.kind === "extra");
  assert.ok(extra.length > 0, "the tower is an obstacle");
  const clear = ([x, z]) => extra.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad);
  assert.ok(L.spots.cheer.length >= 3, `cheer spots: ${L.spots.cheer.length}`);
  assert.ok(L.spots.cheer.every(clear), "no cheer spot inside the tower");
  assert.ok(L.loop.length >= 3, `loop corners: ${L.loop.length}`);
  assert.ok(L.loop.every(clear), "no stroll corner inside the tower");
  // the same island without the tower keeps its rings where they were
  const plain = layoutIsland(islandOf(10, { house: "cyberpunk" }));
  const radii = plain.loop.map(([x, z]) => Math.hypot(x, z));
  assert.ok(Math.max(...radii) - Math.min(...radii) < 1e-9, "a plain island's loop is still a circle");
  assert.equal(plain.loop.length, 12);
});

test("placements that fill the island: no squeezed-in home goes over one (a house stood on the AI's ring road)", async () => {
  const { boxesOverlap, lotBox } = await import("../src/scene/plan.js");
  const BLOCK = "asset-99999999-4444-4444-4444-dddddddddddd";
  // (37 blocks of 70 mm on a 0.08 grid over the middle: one home used to land on a block)
  const placements = [];
  for (let x = -0.24; x <= 0.24001; x += 0.08) for (let z = -0.24; z <= 0.24001; z += 0.08) if (Math.hypot(x, z) < 0.26) placements.push({ asset: BLOCK, x: +x.toFixed(3), z: +z.toFixed(3), yaw: 0, scale: 1 });
  const isl = islandOf(12, { house: "cyberpunk", level: 5, bp: { v: 2, placements } });
  isl.style.biome = "city";
  isl.growth.houses = isl.growth.houses.map(() => ({ floors: 2 }));
  const r = islandBlueprint(isl, { assets: [meta(BLOCK, { name: "街区", size: [70, 40, 70], triangles: 200 })], store: createAssetStore({ fetchImpl: fakeFetch({}) }) });
  const L = layoutIsland(isl, { bp: r.bp, extraLots: r.extraLots });
  const extras = L.plan.lots.filter((l) => l.use === "extra").map((l) => l.B);
  assert.equal(extras.length, 37);
  assert.equal(L.houses.length, isl.growth.houses.length, "every home still found room");
  for (const h of L.houses) {
    const B = lotBox({ x: h.x, z: h.z, fx: -Math.cos(h.a), fz: -Math.sin(h.a), w: h.w, d: h.d });
    assert.ok(!extras.some((E) => boxesOverlap(B, E, -0.001)), `home ${h.i} at ${h.x.toFixed(3)}, ${h.z.toFixed(3)} overlaps a placement`);
  }
});

test("an AI's whole city as one model (a road network bigger than the island, a tower): people walk its roads and are never sent into what stands", async () => {
  const { assignPeople } = await import("../src/scene/assign.js");
  const NET = "asset-77777777-4444-4444-4444-eeeeeeeeeeee";
  const ROADS = { parts: [
    { shape: "box", size: [900, 1.2, 900], pos: [0, 0.6, 0], color: "#2a2836" },
    { shape: "box", size: [120, 300, 120], pos: [0, 150, 0], color: "#191a22" },
    { shape: "box", size: [80, 120, 60], pos: [200, 60, -150], color: "#191a22" },
    { shape: "box", size: [300, 8, 20], pos: [0, 80, 200], color: "#c87cff" },
  ] };
  const store = createAssetStore({ fetchImpl: fakeFetch({ [NET]: ROADS }) });
  const isl = islandOf(7, { house: "cyberpunk", level: 5, bp: { v: 2, placements: [{ asset: NET, x: 0, z: 0, yaw: 0.3, scale: 1 }] } });
  const metas = [meta(NET, { name: "赛博山城路网", size: [900, 300, 900], triangles: 48 })];
  islandBlueprint(isl, { assets: metas, store });
  await settle();
  const r = islandBlueprint(isl, { assets: metas, store });
  assert.equal(r.loading, 0);
  assert.equal(r.extraLots[0].solids.length, 2, "the tower and the block stand; the road is walked on, the skybridge walked under");
  const L = layoutIsland(isl, { bp: r.bp, extraLots: r.extraLots });
  const solid = L.obstacles.filter((o) => o.kind === "extra");
  const clear = ([x, z]) => solid.every((o) => Math.hypot(x - o.x, z - o.z) > o.rad);
  assert.ok(L.loop.length >= 3 && L.loop.every(clear), "a stroll loop on the roads");
  const people = ["working:edit", "working:read", "idle:stroll", "idle:sit", "waiting:waiting", "done:done", "error:error"].map((s, i) => {
    const [state, activity] = s.split(":");
    return { id: `q${i}`, islandId: isl.id, state, activity, house: i, updatedAt: 0 };
  });
  let assigned = new Map();
  for (let t = 1.7e9; t < 1.7e9 + 1200; t += 60) {
    const res = assignPeople({ people, layoutOf: () => L, t, assigned });
    assigned = res.assigned;
    for (const rec of res.out) {
      assert.ok(clear(rec.target), `${rec.person.state} sent into a building at ${rec.target.map((v) => v.toFixed(3))}`);
      assert.ok(Math.hypot(rec.target[0] - 0.02, rec.target[1] - 0.02) > 1e-6, `${rec.person.state} fell back to the centre`);
    }
  }
});

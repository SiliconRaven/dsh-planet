// A blueprint on the island planner (docs/blueprint-api.md, docs/M4-style-character.md §7): layoutSteps /
// layoutIsland take opts.bp — the v1 knobs (plan, fillers, leisure, coast, landmark) and the two
// replacement hooks (replace.houses, replace.fillers[id]). Each knob does what it says, the same island
// with the same blueprint is laid out the same, nothing a blueprint says can throw, and the M4 §4 / §5
// invariants (everyone somewhere real and reachable, pairs paired, games reachable) still hold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BODY_R, layoutIsland, readBlueprint, routeOn, spotProblem } from "../src/scene/islands.js";
import { PLAN_KINDS, boxPointDist, boxesOverlap, lotBox } from "../src/scene/plan.js";
import { COAST, COAST_OF_LOOK } from "../src/scene/coast.js";
import { FILLERS } from "../src/scene/fillers.js";
import { LEISURE } from "../src/scene/leisure.js";
import { buildIsland } from "../src/scene/build.js";
import { assignPeople } from "../src/scene/assign.js";
import { JOBS } from "../src/scene/jobs.js";
import { STATION_DEFS } from "../src/scene/stations.js";
import { housesOf, islandSize } from "../src/shared/growth.js";
import { HOUSE_STYLES, defaultStyle } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";
import { DEFAULT_PERSON_H, makeScale } from "../src/scene/scale.js";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";

const STYLES = Object.keys(HOUSE_STYLES);
const ALL_FILLERS = Object.values(FILLERS).flat();
const ALL_LEISURE = Object.values(LEISURE).flat();
const islandOf = (n, seed, o = {}) => ({
  id: `p${n}-${seed}-${o.house ?? "c"}`, kind: "workspace", residents: n, seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: { size: o.size ?? islandSize(n), level: o.level ?? 4, houses: Array.from({ length: housesOf(n) }, (_, i) => ({ floors: 1 + ((seed + i) % 2) })), lively: true, specialty: o.specialty ?? [] },
  style: { biome: o.biome ?? "meadow", houseStyle: o.house ?? "cottage", terrain: o.terrain ?? "plain", palette: 0, extras: [], preset: null, custom: false },
});
/** a model of the player's own (mm, front +Z) that counts its builds */
const userModel = (w, d, h, color = 0x8899aa) => {
  const m = { w, d, h, calls: 0, build(P) { m.calls++; P.box(w, h, d, 0, h / 2, 0, color); } };
  return m;
};
/** a home's / building's footprint as a box (front +Z of its yaw) */
const boxOf = (h) => lotBox({ x: h.x, z: h.z, fx: Math.sin(h.yaw), fz: Math.cos(h.yaw), w: h.w, d: h.d });
function pathGap(L, x, z) {
  let m = Infinity;
  const seg = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-12; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); };
  for (const g of [...L.ground.stone, ...L.ground.dirt]) if (g.pts) for (let i = 0; i + 1 < g.pts.length; i++) m = Math.min(m, seg(g.pts[i], g.pts[i + 1]) - g.w);
  return m;
}
/** walk the route sampled every 1.5 mm: nothing in the way but the thing you walk up to */
function walkable(L, from, to) {
  let [x, z] = from;
  for (const [nx, nz] of routeOn(L, from, to)) {
    const n = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / 0.0015));
    for (let i = 1; i <= n; i++) {
      const px = x + ((nx - x) * i) / n, pz = z + ((nz - z) * i) / n;
      if (Math.hypot(px - to[0], pz - to[1]) < 0.012) continue;
      if (spotProblem(L, px, pz)) return false;
    }
    x = nx; z = nz;
  }
  return true;
}
/** homes and buildings do not overlap; every door faces a street or path (plan.test.js) */
function townOk(L, label) {
  const boxes = [...L.houses.map((h) => ({ what: `house ${h.i}`, B: boxOf(h) })), ...L.fillers.map((f) => ({ what: f.id ?? "block", B: boxOf(f) }))];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    assert.ok(!boxesOverlap(boxes[i].B, boxes[j].B, -0.001), `${label}: ${boxes[i].what} overlaps ${boxes[j].what}`);
  }
  for (const h of L.houses) {
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const ok = [0.006, 0.02, 0.04, 0.06].some((d) => pathGap(L, h.door[0] + fx * d, h.door[1] + fz * d) < 0.004);
    assert.ok(ok, `${label}: the door of house ${h.i} faces no street`);
  }
}
/** what a layout is, for "the same": homes, buildings, streets, games, props, trees, stations, coast */
const sig = (L) => JSON.stringify({
  h: L.houses, f: L.fillers.map((f) => ({ ...f, model: f.model?.id ?? null, build: typeof f.build })), s: L.streets, g: L.leisure.map((g) => [g.id, g.x, g.z, g.yaw]),
  p: L.props, t: L.trees, st: L.stations.map((s) => [s.kind, s.x, s.z]), c: L.coast, ck: L.coastKind, plazaR: L.plazaR, loopR: L.loopR, nodes: L.nodes,
});
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

test("blueprint: none, {} and knobs at their defaults lay the island out as today; the same blueprint, the same layout", () => {
  for (const [house, n, level] of [["cyberpunk", 14, 5], ["chinese", 8, 3], ["nordic", 20, 6]]) {
    const isl = islandOf(n, 7, { house, level, size: 2 });
    const base = sig(layoutIsland(isl));
    assert.equal(sig(layoutIsland(isl, { bp: {} })), base, `${house}: {}`);
    assert.equal(sig(layoutIsland(isl, { bp: { plan: { plaza: "normal", turn: 0 }, fillers: { only: ["no-such"] }, leisure: { exclude: [] } } })), base, `${house}: defaults`);
    const bp = { plan: { kind: "square", turn: 25, density: 0.7, plaza: "big" }, fillers: { exclude: ["bakery"], max: 9 }, coast: "rocks", landmark: { id: "torii" } };
    assert.equal(sig(layoutIsland(isl, { bp })), sig(layoutIsland(isl, { bp: structuredClone(bp) })), `${house}: deterministic`);
  }
});

test("blueprint plan.kind: any plan on any style; an unknown one is the style's own", () => {
  for (const house of ["cyberpunk", "mushroom", "nordic"]) {
    const isl = islandOf(16, 2, { house, level: 5, size: 2 });
    for (const kind of PLAN_KINDS) {
      const L = layoutIsland(isl, { bp: { plan: { kind } } });
      assert.equal(L.plan.kind, kind, `${house}: ${kind}`);
      assert.equal(L.houses.length, housesOf(16), `${house} ${kind}: every home`);
      townOk(L, `${house} ${kind}`);
    }
    assert.equal(layoutIsland(isl, { bp: { plan: { kind: "spiral" } } }).plan.kind, layoutIsland(isl).plan.kind, `${house}: unknown kind`);
  }
});

test("blueprint plan.turn: the main axis turns by that many degrees, the grid squares to it, the dock street still runs from the dock", () => {
  const isl = islandOf(16, 2, { house: "cyberpunk", level: 5, size: 2 });
  const L0 = layoutIsland(isl);
  for (const turn of [30, -90, 180]) {
    const L = layoutIsland(isl, { bp: { plan: { turn } } });
    assert.ok(near(wrap(L.plan.axis.a - (L.dockA + Math.PI + (turn * Math.PI) / 180)), 0), `axis turned ${turn}°`);
    assert.notEqual(sig(L), sig(L0), `${turn}°: a different town`);
    // (the dock street: from the dock edge to the plaza)
    const eDock = L.edge(L.dockA), dx = Math.cos(L.dockA), dz = Math.sin(L.dockA);
    const dock = L.plan.streets.find((s) => s.kind === "main" && s.pts.some(([x, z]) => Math.hypot(x - dx * (eDock - 0.003), z - dz * (eDock - 0.003)) < 0.002));
    assert.ok(dock, `${turn}°: a main street from the dock`);
    // (every straight non-ring street of the grid along the turned axis or across it)
    const { ux, uz } = L.plan.axis;
    for (const s of L.plan.streets) {
      if (s === dock || s.ringRoad || s.kind === "ring") continue;
      const vx = s.pts[1][0] - s.pts[0][0], vz = s.pts[1][1] - s.pts[0][1], c = Math.abs((vx * ux + vz * uz) / (Math.hypot(vx, vz) || 1));
      assert.ok(c > 0.999 || c < 0.001, `${turn}°: a street off the grid`);
    }
    townOk(L, `turn ${turn}`);
  }
  // (a harbour has no main axis: a turn changes nothing there)
  const h = islandOf(16, 2, { house: "nordic", level: 5, size: 2 });
  assert.equal(sig(layoutIsland(h, { bp: { plan: { turn: 60 } } })), sig(layoutIsland(h)), "harbor: no axis to turn");
});

test("blueprint plan.density: more density, more of the style's buildings (minLevel still applies); fillers.max caps them", () => {
  for (const [house, level] of [["cyberpunk", 1], ["cyberpunk", 4], ["medieval", 3], ["nordic", 5]]) {
    const isl = islandOf(14, 5, { house, level, size: 2 });
    const counts = [0, 0.25, 0.5, 0.75, 1].map((density) => layoutIsland(isl, { bp: { plan: { density } } }).fillers);
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i].length >= counts[i - 1].length, `${house} lv${level}: density ${i / 4} gives ${counts[i].length} after ${counts[i - 1].length}`);
    assert.ok(counts[4].length > counts[0].length + 2, `${house} lv${level}: density 1 (${counts[4].length}) vs 0 (${counts[0].length})`);
    for (const f of counts.flat()) if (f.model) assert.ok(f.model.minLevel <= level, `${house} lv${level}: ${f.id} is above the level`);
    const full = counts[4].length;
    for (const max of [0, 1, 3]) {
      const L = layoutIsland(isl, { bp: { plan: { density: 1 }, fillers: { max } } });
      assert.ok(L.fillers.length <= max, `${house} lv${level}: max ${max} gives ${L.fillers.length}`);
      if (full >= max) assert.ok(L.fillers.length >= Math.min(max, 1) , `${house} lv${level}: max ${max} still builds`);
      townOk(L, `${house} lv${level} max ${max}`);
    }
    assert.equal(layoutIsland(isl, { bp: { plan: { density: 1 }, fillers: { max: 40 } } }).fillers.length, Math.min(40, full), `${house}: a max above the count changes nothing`);
  }
});

test("blueprint fillers.only / exclude: the buildings come from those named (any style's), less those left out", () => {
  const isl = islandOf(16, 4, { house: "cyberpunk", level: 5, size: 2 });
  const own = layoutIsland(isl);
  assert.ok(own.fillers.length >= 3);
  // (a torii and a tea house, wafu's, on a cyberpunk island; an unknown id is ignored)
  const L = layoutIsland(isl, { bp: { fillers: { only: ["torii", "teahouse", "no-such"] }, plan: { density: 0.8 } } });
  assert.ok(L.fillers.length >= 3, `only: ${L.fillers.length}`);
  assert.ok(L.fillers.every((f) => f.id === "torii" || f.id === "teahouse"), `only: ${L.fillers.map((f) => f.id)}`);
  townOk(L, "only");
  // (left out: the shop and the arcade)
  const ex = layoutIsland(isl, { bp: { fillers: { exclude: ["neonStorefront", "arcadeHall"] }, plan: { density: 0.8 } } });
  assert.ok(ex.fillers.length >= 1 && ex.fillers.every((f) => f.id !== "neonStorefront" && f.id !== "arcadeHall"), `exclude: ${ex.fillers.map((f) => f.id)}`);
  // (only one that the level does not reach yet: nothing at all, not even a plain block)
  const none = layoutIsland(isl, { bp: { fillers: { only: ["skybridge"] } } });
  assert.equal(none.fillers.length, 0, `only skybridge at lv5: ${none.fillers.map((f) => f.id)}`);
  // (everything the style has left out: nothing)
  const all = layoutIsland(isl, { bp: { fillers: { exclude: FILLERS.cyberpunk.map((f) => f.id) } } });
  assert.equal(all.fillers.length, 0);
});

test("blueprint leisure.only / exclude: the games come from those named (any style's), less those left out", () => {
  const isl = islandOf(16, 4, { house: "cyberpunk", level: 5, size: 2 });
  assert.ok(layoutIsland(isl).leisure.length >= 1);
  const tea = layoutIsland(isl, { bp: { leisure: { only: ["tea-table", "nope"] } } });
  assert.ok(tea.leisure.length >= 1 && tea.leisure.every((g) => g.id === "tea-table"), `only: ${tea.leisure.map((g) => g.id)}`);
  const two = layoutIsland(isl, { bp: { leisure: { only: ["go-table", "beach-lounger"] } } });
  assert.ok(two.leisure.length >= 1 && two.leisure.every((g) => g.id === "go-table" || g.id === "beach-lounger"), `two: ${two.leisure.map((g) => g.id)}`);
  // (cyberpunk has two games since #13: one left out leaves the other, both left out leave none)
  const noArcade = layoutIsland(isl, { bp: { leisure: { exclude: ["arcade-cabinet"] } } });
  assert.ok(noArcade.leisure.length >= 1 && noArcade.leisure.every((g) => g.id === "vr-station"), `exclude one: ${noArcade.leisure.map((g) => g.id)}`);
  assert.equal(layoutIsland(isl, { bp: { leisure: { exclude: ["arcade-cabinet", "vr-station"] } } }).leisure.length, 0, "the style's games all left out");
  // (a bridge rail needs water: never on dry land, even when asked for)
  assert.equal(layoutIsland(isl, { bp: { leisure: { only: ["bridge-rail"] } } }).leisure.length, 0, "bridge rail");
  for (const L of [tea, two]) for (const g of L.leisure) for (const s of g.slots) {
    assert.equal(spotProblem(L, s[0], s[1]), null, `${g.id} slot`);
    assert.ok(walkable(L, L.loop[0], s), `${g.id} slot reachable`);
  }
});

test("blueprint coast and plaza: another style's coast; a smaller or bigger plaza, the loop round it following", () => {
  const isl = islandOf(14, 6, { house: "cyberpunk", level: 5, size: 2 });
  for (const kind of Object.keys(COAST)) {
    const L = layoutIsland(isl, { bp: { coast: kind } });
    assert.equal(L.coastKind, kind);
    assert.ok(L.coast.length > 10 && L.coast.every((c) => c.kind === kind), kind);
  }
  for (const bad of ["lava", "__proto__", "constructor", 7]) assert.equal(layoutIsland(isl, { bp: { coast: bad } }).coastKind, COAST_OF_LOOK.cyberpunk, String(bad));
  const L0 = layoutIsland(isl);
  const [S, N, Bg] = ["small", "normal", "big"].map((plaza) => layoutIsland(isl, { bp: { plan: { plaza } } }));
  assert.equal(N.plazaR, L0.plazaR);
  assert.ok(near(S.plazaR, L0.plazaR * 0.8) && near(Bg.plazaR, L0.plazaR * 1.3), `${S.plazaR} ${L0.plazaR} ${Bg.plazaR}`);
  assert.ok(S.loopR <= N.loopR && N.loopR < Bg.loopR, `loop ${S.loopR} ${N.loopR} ${Bg.loopR}`);
  assert.ok(Bg.loopR >= Bg.plazaR, "the stroll loop round the big plaza");
  for (const L of [S, Bg]) {
    townOk(L, `plaza ${L.plazaR}`);
    // (no home on the bigger plaza: every front wall outside the stroll loop)
    for (const h of L.houses) if (h.lot >= 0) assert.ok(boxPointDist(boxOf(h), 0, 0) > L.loopR, `house ${h.i} on the plaza`);
  }
});

test("blueprint landmark: the landmark lot gets the named building (any style's) or the player's own, never bigger than its lot", () => {
  // (an axis town has a landmark lot at the end of its axis; a grid city has none: the free lot nearest the middle)
  for (const house of ["chinese", "cyberpunk"]) {
    const isl = islandOf(14, 3, { house, level: 4, size: 2 });
    const L = layoutIsland(isl, { bp: { landmark: { id: "harbour-lighthouse" } } });
    const lm = L.fillers.find((f) => f.landmark);
    assert.ok(lm, `${house}: a landmark`);
    assert.equal(lm.id, "harbour-lighthouse");
    assert.equal(lm.model.id, "harbour-lighthouse");
    const lot = L.plan.lots[lm.lot];
    assert.ok(lot.landmark && lm.w <= lot.w + 1e-9 && lm.d <= lot.d + 1e-9, `${house}: on its lot`);
    assert.ok(L.plan.landmark && near(L.plan.landmark.x, lot.x), `${house}: the plan's landmark`);
    townOk(L, `${house} landmark`);
    // (a model of the player's own: as big as it is when it fits, smaller when it does not)
    const small = userModel(30, 30, 60), big = userModel(400, 300, 900);
    for (const m of [small, big]) {
      const Lm = layoutIsland(isl, { bp: { landmark: m } });
      const f = Lm.fillers.find((q) => q.landmark);
      assert.ok(f && f.build === m.build, `${house}: the player's landmark`);
      const lot2 = Lm.plan.lots[f.lot];
      assert.ok(f.w <= lot2.w + 1e-9 && f.d <= lot2.d + 1e-9, `${house}: inside its lot`);
      if (m === small) assert.ok(near(f.w, 0.03) && near(f.h, 0.06) && f.k == null, `${house}: the small one as it is`);
      else assert.ok(f.k < 1 && near(f.h / f.w, 900 / 400, 1e-6), `${house}: the big one smaller, its shape kept`);
    }
    // (an unknown id: the style's own landmark, as without a blueprint)
    assert.equal(sig(layoutIsland(isl, { bp: { landmark: { id: "nope" } } })), sig(layoutIsland(isl)), `${house}: unknown landmark`);
    // (no other building of the style, or none at all: the landmark still stands)
    for (const bp of [{ plan: { density: 0 } }, { fillers: { max: 0 } }]) {
      const Lz = layoutIsland(isl, { bp: { ...bp, landmark: { id: "torii" } } });
      assert.deepEqual(Lz.fillers.map((f) => [f.id, f.landmark]), [["torii", true]], `${house} ${JSON.stringify(bp)}`);
    }
  }
  // (every lot a home — the busy preset's archipelago at the engine's scale —: a lot of the fill pass)
  const p = makePreset("busy", Date.UTC(2026, 10, 24, 12));
  const world = buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: Date.UTC(2026, 10, 24, 12), slotMemory: p.slotMemory ?? {} });
  const arch = world.islands.find((i) => i.id === "ws:w-dsh_plugins");
  const isl = { ...arch, style: { ...(arch.style ?? defaultStyle(arch)), houseStyle: "chinese", terrain: "archipelago", biome: "sakura" }, growth: { ...arch.growth, size: 2.4, houses: Array.from({ length: 8 }, () => ({ floors: 1 })) } };
  const opts = { S: makeScale(DEFAULT_PERSON_H), R: 1.513564870353503, level: 5 };
  const own = layoutIsland(isl, opts);
  assert.ok(own.plan.lots.every((l) => l.use !== "void" || l.fill), "every lot of the plan taken");
  const L = layoutIsland(isl, { ...opts, bp: { landmark: { id: "harbour-lighthouse" } } });
  const lm = L.fillers.find((f) => f.landmark);
  assert.ok(lm && lm.id === "harbour-lighthouse" && L.plan.lots[lm.lot].fill, `archipelago: ${L.fillers.map((f) => f.id)}`);
  townOk(L, "archipelago landmark");
});

test("blueprint replace: every home and the named building built with the player's model, fitted, lots and doors where they were", () => {
  const isl = islandOf(16, 4, { house: "medieval", level: 5, size: 2 });
  const L0 = layoutIsland(isl);
  const hm = userModel(120, 96, 168, 0xcc6644);
  const target = L0.fillers.find((f) => f.model)?.id;
  assert.ok(target, "a building to swap");
  const fm = userModel(10, 10, 30, 0x4466cc);
  const L = layoutIsland(isl, { bp: { replace: { houses: hm, fillers: { [target]: fm, "no-such": fm } } } });
  // (the homes: where they were, each oversized model scaled down to fit its footprint, front on the front wall)
  assert.deepEqual(L.houses.map((h) => [h.x, h.z, h.yaw, h.door]), L0.houses.map((h) => [h.x, h.z, h.yaw, h.door]));
  for (const h of L.houses) {
    const c = h.custom;
    assert.ok(c && c.build === hm.build, `house ${h.i}`);
    assert.ok(c.w <= h.w + 1e-9 && c.d <= h.d + 1e-9 && (near(c.w, h.w) || near(c.d, h.d)), `house ${h.i}: fitted`);
    assert.ok(near(c.w / c.d, 50 / 40) && near(c.h / c.w, 70 / 50), `house ${h.i}: aspect kept`);
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    assert.ok(near((c.x - h.x) * fx + (c.z - h.z) * fz + c.d / 2, h.d / 2), `house ${h.i}: front on the front wall`);
  }
  // (a small house model is never upscaled past 1× and stays inside the lot footprint)
  const smallHm = userModel(50, 40, 70, 0xcc6644);
  const Lsmall = layoutIsland(isl, { bp: { replace: { houses: smallHm } } });
  for (const h of Lsmall.houses) {
    const c = h.custom;
    assert.ok(c && c.build === smallHm.build, `small house ${h.i}`);
    assert.equal(c.k, 1, `small house ${h.i}: not upscaled`);
    assert.ok(near(c.w, 0.05) && near(c.d, 0.04) && near(c.h, 0.07), `small house ${h.i}: exact 1× mm size`);
    assert.ok(c.w <= h.w + 1e-9 && c.d <= h.d + 1e-9, `small house ${h.i}: within lot`);
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    assert.ok(Math.abs((c.x - h.x) * fx + (c.z - h.z) * fz) + c.d / 2 <= h.d / 2 + 1e-9, `small house ${h.i}: inside lot depth`);
  }
  // (the swapped building: on its lot, fitted to the footprint it had)
  const swapped = L.fillers.filter((f) => f.id === target);
  assert.ok(swapped.length >= 1 && swapped.every((f) => f.build === fm.build && f.k > 0), "swapped");
  for (const f of swapped) {
    const was = L0.fillers.find((q) => q.lot === f.lot);
    assert.ok(was && f.w <= was.w + 1e-9 && f.d <= was.d + 1e-9 && (near(f.w, was.w) || near(f.d, was.d)), "fitted to the footprint");
  }
  assert.ok(L.fillers.filter((f) => f.id !== target).every((f) => !f.build), "the other buildings stay the style's");
  // (built: the hooks are called, the doors are there, nothing the player's model does breaks the island)
  hm.calls = 0; fm.calls = 0;
  const b = buildIsland(isl, L);
  assert.equal(hm.calls, L.houses.length, "replace.houses built every home");
  assert.equal(fm.calls, swapped.length, "replace.fillers built the swapped ones");
  assert.equal(b.doors.length, L.houses.length);
  assert.ok(b.doors.every((d) => [d.x, d.y, d.z].every(Number.isFinite)));
  // (a model that throws or builds nothing finite: a plain block of its size)
  for (const build of [() => { throw new Error("boom"); }, (P) => P.box(NaN, 10, 10, 0, 5, 0, 0xffffff), () => {}]) {
    const bad = { w: 40, d: 40, h: 40, build };
    const Lb = layoutIsland(isl, { bp: { replace: { houses: bad, fillers: { [target]: bad } }, landmark: bad } });
    assert.doesNotThrow(() => buildIsland(isl, Lb));
  }
});

test("blueprint: garbage never throws, and leaves the island as the style has it", () => {
  const isl = islandOf(10, 8, { house: "wafu", level: 4, size: 1.6 });
  const base = sig(layoutIsland(isl));
  const fn = () => {};
  const proto = JSON.parse('{"__proto__": {"build": 1}, "constructor": 5}');
  const garbage = [
    null, undefined, 5, "grid", [], [1, 2], true, proto, Object.create(null),
    { plan: 5 }, { plan: [] }, { plan: { kind: 7, turn: NaN, density: Infinity, plaza: {} } }, { plan: { kind: "toString", turn: "90", density: "1", plaza: "huge" } },
    { plan: { turn: -Infinity, density: NaN } },
    { fillers: 3 }, { fillers: { only: "torii", exclude: [1, null, {}, ["torii"]], max: NaN } }, { fillers: { only: [null, 5, "constructor"], max: "3" } },
    { leisure: { only: [{}], exclude: "tea-table" } }, { leisure: [] },
    { coast: 7 }, { coast: "__proto__" }, { coast: ["rocks"] },
    { landmark: 5 }, { landmark: { id: 9 } }, { landmark: "nope" }, { landmark: { build: "x", w: 1, d: 1, h: 1 } }, { landmark: { build: fn, w: NaN, d: 1, h: 1 } },
    { landmark: { build: fn, w: 1, d: 0, h: 1 } }, { landmark: { build: fn, w: 1, d: 1 } },
    { replace: 5 }, { replace: { houses: { build: fn, w: -1, d: 1, h: 1 }, fillers: [] } }, { replace: { houses: "asset-1", fillers: { torii: 5, "no-such": { build: fn, w: 1, d: 1, h: 1 } } } },
    { replace: { fillers: proto } },
  ];
  for (const bp of garbage) {
    let L;
    assert.doesNotThrow(() => { L = layoutIsland(isl, { bp }); }, `bp ${JSON.stringify(bp)}`);
    assert.equal(sig(L), base, `bp ${JSON.stringify(bp)} changed the island`);
  }
  // (out of range: brought into range, not refused)
  assert.equal(readBlueprint({ plan: { turn: 900, density: 7 }, fillers: { max: 99.6 } }).turn, 180);
  assert.equal(readBlueprint({ plan: { density: -2 } }).density, 0);
  assert.equal(readBlueprint({ fillers: { max: 99.6 } }).fillerMax, 40);
  assert.equal(layoutIsland(isl, { bp: { fillers: { max: -3 } } }).fillers.length, 0, "a negative max is none");
  assert.doesNotThrow(() => buildIsland(isl, layoutIsland(isl, { bp: { landmark: { build: fn, w: 20, d: 20, h: 20 }, replace: { houses: { build: fn, w: 9, d: 9, h: 9 } } } })));
});

/** a random blueprint: some knobs, some not, ids from any style, a model of the player's own now and then */
function randomBlueprint(rnd) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const some = (list, n) => Array.from({ length: n }, () => pick(list).id);
  const bp = {};
  const plan = {};
  if (rnd() < 0.8) plan.kind = pick(PLAN_KINDS);
  if (rnd() < 0.5) plan.turn = Math.round(rnd() * 360 - 180);
  if (rnd() < 0.6) plan.density = Math.round(rnd() * 100) / 100;
  if (rnd() < 0.5) plan.plaza = pick(["small", "normal", "big"]);
  if (Object.keys(plan).length) bp.plan = plan;
  if (rnd() < 0.6) bp.fillers = rnd() < 0.5 ? { only: some(ALL_FILLERS, 1 + Math.floor(rnd() * 4)) } : { exclude: some(ALL_FILLERS, 3) };
  if (rnd() < 0.4) (bp.fillers ??= {}).max = Math.floor(rnd() * 12);
  if (rnd() < 0.5) bp.leisure = rnd() < 0.6 ? { only: some(ALL_LEISURE, 1 + Math.floor(rnd() * 2)) } : { exclude: some(ALL_LEISURE, 2) };
  if (rnd() < 0.5) bp.coast = pick(Object.keys(COAST));
  if (rnd() < 0.5) bp.landmark = rnd() < 0.5 ? { id: pick(ALL_FILLERS).id } : userModel(20 + rnd() * 100, 20 + rnd() * 80, 30 + rnd() * 120);
  if (rnd() < 0.4) bp.replace = { houses: userModel(30 + rnd() * 30, 30 + rnd() * 30, 30 + rnd() * 60) };
  if (rnd() < 0.3) (bp.replace ??= {}).fillers = { [pick(ALL_FILLERS).id]: userModel(10 + rnd() * 40, 10 + rnd() * 40, 20 + rnd() * 60) };
  return bp;
}

test("blueprint, M4 §5: a populated island under random blueprints — everyone somewhere real, reachable, paired", () => {
  const p = makePreset("busy", Date.UTC(2026, 10, 24, 12));
  const world = buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: Date.UTC(2026, 10, 24, 12), slotMemory: p.slotMemory ?? {} });
  const isl = world.islands.filter((i) => i.kind === "workspace").sort((a, b) => world.people.filter((q) => q.islandId === b.id).length - world.people.filter((q) => q.islandId === a.id).length)[0];
  const people = world.people.filter((q) => q.islandId === isl.id);
  assert.ok(people.length >= 6, `a busy island (${people.length} people)`);
  const crowd = people.map((q, i) => (i % 3 === 2 ? { ...q, state: "idle", activity: ["stroll", "fish", "sit"][i % 3], spot: "plaza", pose: "stand" } : q));
  const rnd = mulberry32(0xb1e5);
  let assigned = new Map();
  for (let k = 0; k < 8; k++) {
    const bp = randomBlueprint(rnd), house = STYLES[Math.floor(rnd() * STYLES.length)], level = 1 + Math.floor(rnd() * 6);
    const src = { ...isl, style: { ...isl.style, houseStyle: house }, growth: { ...isl.growth, level } };
    const L = layoutIsland(src, { bp });
    const label = `#${k} ${house} lv${level} ${JSON.stringify(bp)}`;
    assert.equal(L.houses.length, src.growth.houses.length, `${label}: every home`);
    townOk(L, label);
    for (const keepOld of [true, false]) {
      if (!keepOld) assigned = new Map([...assigned].filter(([key]) => !key.startsWith(`${isl.id}|`)));
      const r = assignPeople({ people: crowd, layoutOf: () => L, assigned, t: 1_700_000_000 + k * 100, night: !keepOld });
      assigned = r.assigned;
      assert.equal(r.out.length, crowd.length, `${label}: everyone placed`);
      for (const o of r.out) {
        for (const q of [...(o.loop ?? [o.target]), o.target, o.door]) assert.ok(q.every(Number.isFinite), `${label}: ${o.person.id} NaN`);
        if (o.loop) continue;
        assert.equal(spotProblem(L, o.target[0], o.target[1]), null, `${label}: ${o.person.id} (${o.job}) on a bad spot`);
        assert.ok(walkable(L, L.loop[0], o.target), `${label}: ${o.person.id} (${o.job}) cannot walk there`);
        if (o.job && JOBS[o.job].station) assert.ok(L.stations.some((st) => st.kind === o.pool && st.slots.some(([x, z]) => Math.hypot(x - o.target[0], z - o.target[1]) < 1e-9)), `${label}: ${o.job} at a ${o.pool} that is not there`);
        if (o.pool && o.pool in STATION_DEFS) assert.ok((L.spots[o.pool] ?? []).length, `${label}: pool ${o.pool} is empty`);
      }
      const chat = r.out.filter((o) => o.job === "chat");
      assert.equal(chat.length % 2, 0, `${label}: chats in pairs`);
      for (const o of chat) assert.ok(L.chatPairs.some(([a, b]) => [a, b].some((s) => Math.hypot(s[0] - o.target[0], s[1] - o.target[1]) < 1e-9)), `${label}: a chat spot of this island`);
      const rest = r.out.filter((o) => !o.loop);
      for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
        assert.ok(Math.hypot(rest[i].target[0] - rest[j].target[0], rest[i].target[1] - rest[j].target[1]) >= 2 * BODY_R - 1e-6, `${label}: two people on one spot`);
      }
    }
  }
});

test("blueprint, M4 §4: the games under random blueprints — reachable, clear of homes, buildings and each other", () => {
  const rnd = mulberry32(0x9a3e);
  for (let k = 0; k < 10; k++) {
    const bp = randomBlueprint(rnd), house = STYLES[Math.floor(rnd() * STYLES.length)], n = [2, 6, 12, 20][k % 4], level = n >= 6 ? 5 : 3;
    const L = layoutIsland(islandOf(n, k + 1, { house, level }), { bp });
    const label = `#${k} ${house} ${n} lv${level} ${JSON.stringify(bp)}`;
    townOk(L, label);
    assert.ok(L.leisure.length <= (level >= 5 ? 2 : 1), `${label}: ${L.leisure.length} games`);
    const boxes = [...L.houses.map(boxOf), ...L.fillers.map(boxOf)];
    for (const g of L.leisure) {
      for (const [x, z] of g.slots) {
        assert.equal(spotProblem(L, x, z), null, `${label}: ${g.id} slot`);
        assert.ok(walkable(L, L.loop[0], [x, z]), `${label}: ${g.id} slot reachable`);
      }
      for (const b of g.blocks) {
        assert.ok(L.inside(b.x, b.z, b.rad), `${label}: ${g.id} off the land`);
        for (const B of boxes) assert.ok(!boxesOverlap(B, lotBox({ x: b.x, z: b.z, fx: 0, fz: 1, w: b.rad * 1.4, d: b.rad * 1.4 }), 0), `${label}: ${g.id} in a building`);
      }
      for (const h of L.leisure) if (h !== g) assert.ok(Math.hypot(h.x - g.x, h.z - g.z) >= 0.05, `${label}: two games on top of each other`);
    }
    for (const q of [...L.houses.map((h) => h.door), ...L.stations.flatMap((st) => st.slots)]) assert.ok(walkable(L, L.loop[0], [q[0], q[1]]), `${label}: (${q[0].toFixed(3)}, ${q[1].toFixed(3)}) shut off`);
    // (and it builds)
    assert.doesNotThrow(() => buildIsland(islandOf(n, k + 1, { house, level }), L), label);
  }
});

test("a style that says it has none of a level unlock gets none, not another style's (the user: other styles' things grew on a preset)", async () => {
  const { INFRA } = await import("../src/scene/infra.js");
  const { layoutIsland } = await import("../src/scene/islands.js");
  const { housesOf, islandSize } = await import("../src/shared/growth.js");
  const isl = (look) => ({ id: "ws:none", kind: "workspace", residents: 10, seed: 99, slot: 0,
    growth: { size: islandSize(10), level: 6, houses: Array.from({ length: housesOf(10) }, () => ({ floors: 2 })), lively: true, specialty: [] },
    style: { biome: "meadow", houseStyle: look, terrain: "plain", palette: 0, extras: [], preset: null, custom: false } });
  const kinds = (L) => new Set(L.props.map((p) => p.kind));
  const before = kinds(layoutIsland(isl("medieval")));
  assert.ok(before.has("windmill") && before.has("clockTower"), `medieval at level 6 has them: ${[...before]}`);
  const saved = { ...INFRA.medieval };
  try {
    INFRA.medieval.windmill = null;
    INFRA.medieval.clockTower = null;
    const after = kinds(layoutIsland(isl("medieval")));
    assert.ok(!after.has("windmill") && !after.has("clockTower"), `none placed: ${[...after]}`);
  } finally {
    for (const k of Object.keys(INFRA.medieval)) if (!(k in saved)) delete INFRA.medieval[k];
    Object.assign(INFRA.medieval, saved);
  }
});

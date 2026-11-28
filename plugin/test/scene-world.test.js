// M3b phase 1 (docs/M3b-world.md §9): the size table, the terrain types, level unlocks, islets and
// bridges, and that every island stays inside the room the model leaves it on the planet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Quaternion, Vector3 } from "three";
import { DEFAULT_PERSON_H, heightOfDesc, makeScale } from "../src/scene/scale.js";
import { layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { MAX_GAP, groupBridges } from "../src/scene/bridges.js";
import { SHORE_ROOM } from "../src/scene/terrain.js";
import { ISLAND_R0, clampSize, housesOf, islandSize } from "../src/shared/growth.js";

const TERRAINS = ["plain", "hills", "cliffs", "lake", "archipelago"];
const islandOf = (n, seed, { terrain = "plain", level = 1, floors = 1, group = null, size = null } = {}) => ({
  id: `w${n}-${seed}-${terrain}`, kind: "workspace", residents: n, seed: (seed * 2654435761) >>> 0, slot: 0, group,
  growth: { size: size ?? islandSize(n), level, houses: Array.from({ length: housesOf(n) }, () => ({ floors })), lively: true },
  style: { biome: "meadow", houseStyle: "cottage", terrain, palette: 0, extras: [], preset: null, custom: false },
});

test("scale: doors fit the people, a storey is 1.6 × a person, the table follows the pack", () => {
  for (const h of [DEFAULT_PERSON_H, 0.0456, 0.03]) {
    const S = makeScale(h);
    assert.ok(S.door.h >= 1.25 * S.person, `door ${S.door.h} for ${S.person}`);
    assert.ok(Math.abs(S.storey / S.person - 1.6) < 0.01);
    assert.ok(S.door.w > 2 * S.body, "a body fits through the door");
    assert.ok(S.sill < S.person * 0.75 && S.sill > S.person * 0.45, "sills at chest height");
  }
  assert.ok(Math.abs(heightOfDesc({ id: "x", kind: "parts", dims: { NECK: 11.23, HEAD_TOP: 23.63 }, scale: 0.75 }) - 0.0351) < 0.0005, "whale maid ≈ 35 mm");
  assert.equal(heightOfDesc("chibi"), 0.0456);
});

test("terrain types × levels: homes, walkable doors, land within its room", () => {
  for (const terrain of TERRAINS) for (const [n, level, floors] of [[2, 1, 1], [9, 3, 2], [30, 6, 4]]) {
    const isl = islandOf(n, 7 + n, { terrain, level, floors });
    const L = layoutIsland(isl);
    const rN = ISLAND_R0 * clampSize(isl.growth.size);
    assert.equal(L.houses.length, housesOf(n), `${terrain} ${n}: homes`);
    assert.ok(L.shape.reach <= SHORE_ROOM * rN + 1e-6, `${terrain} ${n}: land ${L.shape.reach} within ${SHORE_ROOM * rN}`);
    for (const h of L.houses) {
      assert.equal(spotProblem(L, h.door[0], h.door[1]), null, `${terrain} ${n}: door of house ${h.i}`);
      assert.ok(routeOn(L, L.loop[0], h.door).length >= 1);
    }
    if (terrain === "lake") assert.ok(L.shape.pond, "a lake island has a pond");
    if (terrain === "hills" && n >= 9) assert.ok(L.mounds.length >= 1, "hills have mounds");
    if (terrain === "archipelago" && n >= 9) assert.ok(L.shape.islets.length >= 1, "an archipelago has islets");
    const kinds = new Set(L.props.filter((p) => !p.hidden).map((p) => p.kind));
    if (level === 1) assert.ok(L.houses.every((h) => h.style === "tent"), "level 1 lives in tents");
    if (level >= 3) assert.ok(kinds.has("windmill") || kinds.has("garden") || kinds.has("lamp"), `${terrain} lv${level}: ${[...kinds]}`);
    if (level >= 6) assert.ok(kinds.has("tallTower") || kinds.has("crane"), `${terrain} lv6: ${[...kinds]}`);
  }
});

test("island geometry: one toon / hull / glass / shore geometry per island, the LOD is much lighter, islets bridged", () => {
  for (const terrain of TERRAINS) {
    const isl = islandOf(14, 3, { terrain, level: 5, floors: 2 });
    const L = layoutIsland(isl);
    const b = buildIsland(isl, L);
    for (const k of ["toon", "hull", "glass", "shore", "cards"]) assert.ok(b.detail[k], `${terrain}: detail.${k}`);
    for (const k of ["aMat", "aUv", "color", "normal"]) assert.ok(b.detail.toon.attributes[k], `${terrain}: toon has ${k}`);
    assert.ok(b.stats.low * 6 < b.stats.triangles, `${terrain}: LOD ${b.stats.low} vs ${b.stats.triangles}`);
    // (14 conversations: nine homes now, a few hundred triangles each from afar)
    // (8000: the style's own buildings in place of plain blocks on the small lots, 2026-11-27)
    assert.ok(b.stats.low < 8000, `${terrain}: overview LOD ${b.stats.low} triangles`);
    assert.equal(b.doors.length, L.houses.length);
    for (const q of L.shape.islets) {
      assert.ok(q.bridge, "every islet has its bridge");
      assert.ok(L.inside(q.bridge[0][0], q.bridge[0][1], 0) && q.inside(q.bridge[1][0], q.bridge[1][1], 0), "the bridge lands on both");
    }
  }
});

test("same-group bridges: only short gaps, ends on land", () => {
  const R = 1, UP = new Vector3(0, 1, 0);
  const mk = (isl, dir) => {
    const d = new Vector3(...dir).normalize(), quat = new Quaternion().setFromUnitVectors(UP, d);
    return { id: isl.id, group: isl.group, dir: d, quat, matrix: new Matrix4().compose(d.clone().multiplyScalar(R), quat, new Vector3(1, 1, 1)), layout: layoutIsland(isl, { R }) };
  };
  // (islands of size 1.1 placed by hand on a planet of radius 1: the gaps below are set for that size)
  const size = 1.1;
  const a = mk(islandOf(4, 1, { group: "g", size }), [0, 1, 0]);
  const b = mk(islandOf(4, 2, { group: "g", size }), [Math.sin(0.5), Math.cos(0.5), 0]);
  // (a sibling a long way off over the sea gets no bridge: M3b §12, never more than a short gap)
  const wide = mk(islandOf(4, 5, { group: "g", size }), [0, Math.cos(0.75), Math.sin(0.75)]);
  const far = mk(islandOf(4, 3, { group: "g", size }), [0, -1, 0]);
  const other = mk(islandOf(4, 4, { group: "h", size }), [-Math.sin(0.62), Math.cos(0.62), 0]);
  const list = groupBridges([a, b, far, other, wide], R);
  assert.equal(list.length, 1, "one bridge: the near pair of the group");
  const [br] = list;
  for (const end of br.ends) {
    const E = [a, b].find((e) => e.id === end.id);
    assert.ok(E.layout.inside(end.local[0], end.local[2], 0), "lands on the island");
    assert.ok(Math.abs(end.local[1] - E.layout.groundY) < 1e-6, "at ground height");
  }
  for (let i = 1; i < br.deck.length; i++) assert.ok(br.deck[i].distanceTo(br.deck[i - 1]) < 0.012, "no gap in the deck");
  assert.ok(br.gap <= MAX_GAP, `a short gap (${br.gap.toFixed(3)})`);
  for (const p of br.deck) assert.ok(p.length() > R + 0.004, "the deck arcs over the curved sea");
});

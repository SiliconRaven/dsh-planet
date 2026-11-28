// M3b phase 2 (docs/M3b-world.md §11): six house styles and their tents keep the door contract, the
// biomes grow their own plants, extras and specialty buildings stand where they block nothing, the
// specialty buildings are work stations with jobs, workers turn toward the default camera, and the
// time-sliced builders give the same island as the one-shot ones.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeScale } from "../src/scene/scale.js";
import { BODY_R, layoutIsland, layoutSteps, routeOn, runSteps, spotProblem } from "../src/scene/islands.js";
import { buildIsland, buildSteps } from "../src/scene/build.js";
import { homeSize } from "../src/scene/houses.js";
import { STATION_DEFS } from "../src/scene/stations.js";
import { WORK_OF } from "../src/scene/works.js";
import { JOBS, WORK_TURNS } from "../src/scene/jobs.js";
import { assignPeople } from "../src/scene/assign.js";
import { housesOf, islandSize } from "../src/shared/growth.js";
import { EXTRAS, HOUSE_STYLES } from "../src/shared/styles.js";
import { Quaternion, Vector3 } from "three";

const STYLES = Object.keys(HOUSE_STYLES);
const islandOf = (n, seed, o = {}) => ({
  id: `m${n}-${seed}-${o.house ?? "c"}-${o.biome ?? "m"}`, kind: "workspace", residents: n, seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: { size: islandSize(n), level: o.level ?? 4, houses: Array.from({ length: housesOf(n) }, (_, i) => ({ floors: o.floors ?? 1 + ((seed + i) % 3) })), lively: true, specialty: o.specialty ?? [] },
  style: { biome: o.biome ?? "meadow", houseStyle: o.house ?? "cottage", terrain: o.terrain ?? "plain", palette: o.palette ?? 0, extras: o.extras ?? [], preset: null, custom: false },
});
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

test("house styles and tents: the door contract (≥ 1.25 × a person, in the front wall, walkable), a light overview model", () => {
  const S = makeScale();
  for (const house of STYLES) for (const level of [1, 3, 6]) {
    const isl = islandOf(9, 5 + level, { house, level, floors: level >= 6 ? 4 : 2 });
    const L = layoutIsland(isl);
    const b = buildIsland(isl, L);
    assert.equal(b.doors.length, L.houses.length, `${house} lv${level}: a door per home`);
    for (const [i, d] of b.doors.entries()) {
      const h = L.houses[i];
      assert.ok(d.h >= 1.25 * S.person - 1e-6 && d.w >= S.door.w - 1e-6, `${house} lv${level}: door ${d.w.toFixed(4)} × ${d.h.toFixed(4)}`);
      // the door stands in the front wall: its point is the house's door point, a step out
      const front = Math.hypot(d.x - h.x, d.z - h.z);
      assert.ok(Math.abs(front - h.d / 2) < 0.004, `${house} lv${level}: door ${front.toFixed(4)} from the centre, front wall at ${(h.d / 2).toFixed(4)}`);
      assert.equal(spotProblem(L, h.door[0], h.door[1]), null, `${house}: door point free`);
      assert.ok(walkable(L, L.loop[0], h.door), `${house} lv${level}: door ${i} walkable`);
      assert.ok(d.top > S.door.h, `${house}: taller than its door`);
    }
    if (level === 1) assert.ok(L.houses.every((h) => h.style === "tent" && h.look === house), "level 1: tents in the style");
    // (the overview model of a home is a few hundred triangles; n = 9 has seven homes: a home each for four, then one per two)
    assert.ok(b.stats.low < 11000, `${house} lv${level}: overview ${b.stats.low} triangles`);
    assert.ok(b.stats.low * 5 < b.stats.triangles, `${house} lv${level}: LOD ${b.stats.low} vs ${b.stats.triangles}`);
  }
  // footprints grow with the storeys (wider, a little deeper), the mushroom stays squat
  for (const st of STYLES) {
    const a = homeSize(S, st, 1), c = homeSize(S, st, 3);
    assert.ok(c.w > a.w && c.d >= a.d && c.h > a.h, st);
  }
  assert.ok(homeSize(S, "mushroom", 3).h < homeSize(S, "cottage", 3).h, "a mushroom house is squat");
});

test("biomes: their own trees (conifers, palms, cacti, pink crowns), the oasis has its pond", () => {
  const kindsOf = (biome, n = 14) => { const L = layoutIsland(islandOf(n, 21, { biome })); return { L, k: L.trees.map((t) => t.kind) }; };
  const share = (k, set) => k.filter((x) => set.includes(x)).length / Math.max(1, k.length);
  const forest = kindsOf("forest"), meadow = kindsOf("meadow");
  assert.ok(share(forest.k, ["pine", "tallPine"]) > 0.6, `forest: ${forest.k}`);
  assert.ok(forest.k.length > meadow.k.length, "a forest is denser than a meadow");
  assert.ok(share(kindsOf("tropical").k, ["palm"]) > 0.4, "tropical palms");
  const oasis = kindsOf("oasis");
  assert.ok(oasis.L.shape.pond, "an oasis has a pond");
  assert.ok(oasis.k.every((x) => x === "palm" || x === "cactus"), `oasis: ${oasis.k}`);
  assert.ok(kindsOf("snow").k.every((x) => x === "pine" || x === "tallPine"), "snow: pines");
  // the snow island's homes wear snow; autumn and sakura drop leaves and petals (more card geometry)
  const isl = islandOf(9, 4, { biome: "autumn" });
  const b = buildIsland(isl, layoutIsland(isl));
  const isl2 = islandOf(9, 4, { biome: "meadow" });
  const b2 = buildIsland(isl2, layoutIsland(isl2));
  assert.ok(b.detail.cards.attributes.position.count > b2.detail.cards.attributes.position.count, "fallen leaves");
  // the shore water knows its biome (turquoise shallows, an ice rim)
  for (const [biome, tint] of [["tropical", 1], ["oasis", 1], ["snow", 2], ["meadow", 0]]) {
    const i3 = islandOf(6, 9, { biome });
    assert.equal(buildIsland(i3, layoutIsland(i3)).detail.shore.attributes.aTint.getX(0), tint, biome);
  }
});

test("extras: every one is placed, and none blocks a door, a path, a work place or the dock; sea ones float, air ones fly", () => {
  const all = Object.keys(EXTRAS);
  const placed = new Set();
  for (let k = 0; k < 18; k++) {
    const extras = [all[k % all.length], all[(k + 5) % all.length], all[(k + 9) % all.length]];
    for (const terrain of ["plain", "cliffs", "lake", "hills"]) {
      const isl = islandOf(6 + (k % 12), 30 + k, { extras, terrain, level: 2 + (k % 4), biome: k % 3 ? "meadow" : "snow" });
      const L = layoutIsland(isl);
      const b = buildIsland(isl, L);
      const doors = L.houses.flatMap((h) => [h.door, [h.door[0] - Math.cos(h.a) * 0.014, h.door[1] - Math.sin(h.a) * 0.014]]);
      const slots = L.stations.flatMap((st) => st.slots);
      const kinds = { sakura: "bigSakura", campfire: "bonfire" };
      for (const x of extras) {
        const k2 = kinds[x] ?? x;
        const prop = L.props.find((p) => p.kind === k2);
        const sea = (L.extras ?? []).find((e) => e.kind === x || (x === "boardwalk" && (e.kind === "jetty" || e.kind === "pier")));
        if (prop || sea || (x === "windmill" && L.props.some((p) => p.kind === "windmill"))) placed.add(x);
        if (prop) {
          assert.ok(L.inside(prop.x, prop.z, 0), `${x}: on the land`);
          for (const d of doors) assert.ok(Math.hypot(d[0] - prop.x, d[1] - prop.z) >= prop.rad + BODY_R * 0.6, `${x} blocks a door`);
          for (const s of slots) assert.ok(Math.hypot(s[0] - prop.x, s[1] - prop.z) >= prop.rad + BODY_R, `${x} on a work place`);
        }
        if (sea?.ground === "sea" && sea.x != null) {
          assert.ok(!L.inside(sea.x, sea.z, -0.004), `${x}: in the water`);
          assert.ok(Math.hypot(sea.x, sea.z) <= L.shape.room + 0.004, `${x}: within the island's room`);
        }
        if (sea?.ground === "air") assert.ok(sea.y > L.S.person * 2.5, `${x}: up in the air`);
      }
      // moving parts: windmill sails, gear tower gears, balloons, airships, boats
      if (extras.includes("gearTower") && L.props.some((p) => p.kind === "gearTower")) assert.ok(b.movers.some((m) => m.type === "gearBig"), "gears turn");
      if (extras.includes("airship")) assert.ok(b.movers.some((m) => m.type === "airship" && m.anim === "orbit"), "the airship circles");
      for (const h of L.houses) assert.ok(walkable(L, L.loop[0], h.door), `${extras}: door walkable`);
      for (const st of L.stations) for (const s of st.slots) assert.ok(walkable(L, L.loop[0], s), `${extras}: ${st.kind} walkable`);
    }
  }
  for (const x of all) assert.ok(placed.has(x), `${x} was never placed`);
});

test("specialty buildings: the top two lines of work build one each; they are work stations with their own jobs", () => {
  for (const [kind, sk] of Object.entries(WORK_OF)) {
    assert.ok(STATION_DEFS[sk]?.specialty === kind, `${kind} → ${sk}`);
    const job = Object.keys(JOBS).find((j) => JOBS[j].pool === sk);
    assert.ok(job && JOBS[job].station, `${sk} has a job`);
    assert.ok(Object.values(WORK_TURNS).some((l) => l.includes(job)), `${job} is somebody's turn`);
  }
  let built = 0, tries = 0;
  const kinds = Object.keys(WORK_OF);
  for (const [i, a] of kinds.entries()) {
    const b = kinds[(i + 2) % kinds.length];
    for (const n of [10, 24]) {
      tries++;
      const isl = islandOf(n, 70 + i, { level: 4, specialty: [{ kind: a, share: 0.5 }, { kind: b, share: 0.3 }, { kind: kinds[(i + 4) % 6], share: 0.15 }] });
      const L = layoutIsland(isl);
      const works = L.stations.filter((st) => st.specialty).map((st) => st.specialty);
      built += works.length;
      assert.ok(works.every((w) => w === a || w === b), `only the top two get a building: ${works}`);
      for (const st of L.stations.filter((s) => s.specialty)) for (const s of st.slots) assert.ok(walkable(L, L.loop[0], s), `${st.kind}: slot walkable`);
      // the third line of work gets a small piece (when there is room)
      const pieces = L.props.filter((p) => p.kind === "piece").map((p) => p.piece);
      assert.ok(pieces.every((p) => p !== a && p !== b), `pieces only for the rest: ${pieces}`);
      // people at work go there
      const now = 1_700_000_000_000;
      const people = Array.from({ length: 8 }, (_, k) => ({ id: `w${k}`, islandId: "x", state: "working", activity: ["edit", "run", "read", "search", "web", "agent"][k % 6], spot: "workshop", pose: "stand", prop: null, house: 0, sub: false, updatedAt: now }));
      const seen = new Set();
      let assigned = new Map();
      for (let t = now / 1000; t < now / 1000 + 400; t += 5) {
        const r = assignPeople({ people, layoutOf: () => L, assigned, t });
        assigned = r.assigned;
        for (const o of r.out) if (o.pool) seen.add(o.pool);
      }
      for (const st of L.stations.filter((s) => s.specialty)) assert.ok(seen.has(st.kind), `somebody worked at the ${st.kind}`);
    }
  }
  assert.ok(built >= tries, `most islands have their buildings (${built} for ${tries} islands)`);
  // a camp (level 1) builds no halls, only pieces
  const camp = layoutIsland(islandOf(6, 3, { level: 1, specialty: [{ kind: "library", share: 0.6 }, { kind: "guild", share: 0.4 }] }));
  assert.ok(!camp.stations.some((st) => st.specialty), "no hall at a camp");
});

test("stations turn their workers toward the default camera (no row of backs)", () => {
  let toward = 0, total = 0;
  for (const seed of [3, 8, 13, 21, 34]) for (const n of [6, 14, 30]) {
    const L = layoutIsland(islandOf(n, seed, { level: 4, specialty: [{ kind: "library", share: 0.5 }, { kind: "radio", share: 0.3 }] }));
    const V = [Math.cos(L.viewA) * L.r * 3.2, Math.sin(L.viewA) * L.r * 3.2];
    for (const st of L.stations) {
      if (STATION_DEFS[st.kind].face === "sea") continue;
      for (const [x, z, yaw] of st.slots) {
        const toCam = Math.atan2(V[0] - x, V[1] - z);
        let d = Math.abs(((yaw - toCam) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
        total++;
        if (d < 1.25) toward++;
      }
    }
  }
  assert.ok(toward / total > 0.7, `${toward} of ${total} workers face the camera side`);
});

test("M3b §12: an island follows the planet — the top is a cap of the sphere, the coast meets the sea, homes stand square to it", () => {
  for (const R of [0.9, 1.6]) {
    const isl = islandOf(30, 12, { house: "chinese", biome: "jiangnan", terrain: "cliffs", level: 4 });
    const L = layoutIsland(isl, { R });
    const b = buildIsland(isl, L);
    const sag = (x, z) => R - Math.sqrt(R * R - x * x - z * z);
    // the walkable top (grass with a place in the ground mask) lies on the sphere of radius R + groundY
    const g = b.detail.toon, P = g.attributes.position, M = g.attributes.aMat, U = g.attributes.aUv;
    let top = 0, worst = 0, deepest = 0;
    for (let i = 0; i < P.count; i++) {
      const m = Math.round(M.getX(i)) % 16;
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (m === 1 && U.getX(i) >= 0) { top++; worst = Math.max(worst, Math.abs(y - (L.groundY - sag(x, z)))); }
      // nothing sinks far under the sea; the beach's skirt is under it
      deepest = Math.min(deepest, y + sag(x, z));
    }
    assert.ok(top > 100 && worst < 1e-4, `R ${R}: the top is curved with the planet (${top} vertices, off by ${worst.toExponential(2)})`);
    assert.ok(deepest > -0.03 && deepest < 0, `R ${R}: the skirt runs just under the sea (${deepest.toFixed(4)})`);
    // the edge of the island: the coast drops by the planet's sag there (no flat plate hanging over the sea)
    const e = L.edge(0.3) * 0.98;
    assert.ok(sag(Math.cos(0.3) * e, Math.sin(0.3) * e) > 0.01, "a real curve over the island");
    // homes are tilted with the planet: a door's tilt is the rotation to the normal under its house
    for (const d of b.doors) {
      const h = L.houses[d.house];
      const n = new Vector3(h.x, Math.sqrt(R * R - h.x * h.x - h.z * h.z), h.z).normalize();
      const up = new Vector3(0, 1, 0).applyQuaternion(new Quaternion().fromArray(d.tilt));
      assert.ok(up.dot(n) > 0.9999, "the house stands square to the ground under it");
      assert.ok(Math.abs(d.y - (L.groundY - sag(d.x, d.z))) < 0.0015, "its door on the curved ground");
    }
  }
});

test("time-sliced builders: the same island as the one-shot ones, in steps", () => {
  const isl = islandOf(14, 77, { house: "steampunk", biome: "autumn", terrain: "lake", extras: ["gearTower", "airship", "hotspring"], specialty: [{ kind: "machine", share: 0.6 }, { kind: "guild", share: 0.3 }] });
  const L1 = layoutIsland(isl);
  let steps = 0;
  const it = layoutSteps(isl, {});
  let r;
  while (!(r = it.next()).done) steps++;
  const L2 = r.value;
  assert.ok(steps >= 5, `layout in ${steps} steps`);
  assert.deepEqual(L2.houses.map((h) => [h.x, h.z]), L1.houses.map((h) => [h.x, h.z]));
  assert.deepEqual(L2.stations.map((s) => s.kind), L1.stations.map((s) => s.kind));
  const b1 = buildIsland(isl, L1);
  let bs = 0;
  const it2 = buildSteps(isl, L2);
  while (!(r = it2.next()).done) bs++;
  assert.ok(bs >= 8, `geometry in ${bs} steps`);
  assert.equal(r.value.stats.triangles, b1.stats.triangles);
  assert.equal(runSteps(layoutSteps(isl, {})).houses.length, L1.houses.length);
});

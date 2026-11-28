// The outpost's industrial kit (scene/outpost-kit.js) and its container dormitory (scene/outpost.js):
// every model registered with the table's id, size and unlock level; near and overview models in every
// palette and the snow, finite, on the ground, inside their footprint, within their triangle budgets;
// lights at night; the pipe rack and the fence run end to end; the dormitory at 1–4 storeys in every
// kind with its door in the middle of the front wall.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Color } from "three";
import { OUTPOST_KIT } from "../src/scene/outpost-kit.js";
import { SNOW } from "../src/scene/outpost-parts.js";
import { DORM_KINDS, dormPlan } from "../src/scene/outpost.js";
import { FILLERS, fillerFor } from "../src/scene/fillers.js";
import { FILLER_IDS } from "../src/scene/registryIds.js";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

// id → [w, d, h, unlock level] (mm): the block templates' table, grown to the people's scale
// (the first table's proportions, a person 36 mm, a home's storey 57.6)
const TABLE = {
  "factory-hall": [216, 144, 132, 2], "silo-cluster": [120, 96, 216, 2], "tank-farm": [168, 144, 96, 3],
  "pipe-rack": [120, 28, 76, 2], smokestack: [41.6, 41.6, 390, 3], "container-stack": [225, 108, 140, 1],
  "gantry-crane": [240, 90, 210, 4], "chain-fence": [120, 8, 50, 1], "power-pylon": [60, 60, 360, 3],
  "cooling-tower": [196, 196, 310, 5], "control-room": [72, 48, 121, 2],
};
const BUDGET = { "factory-hall": 2500, "cooling-tower": 2500, "pipe-rack": 200, "chain-fence": 200 };
const RUNS = ["pipe-rack", "chain-fence"];
const SNOWY = ["factory-hall", "silo-cluster", "tank-farm", "container-stack", "gantry-crane", "cooling-tower", "control-room"];
const BEACONS = ["silo-cluster", "smokestack", "gantry-crane", "power-pylon", "cooling-tower", "control-room"];
const LIT = ["factory-hall", "silo-cluster", "tank-farm", "smokestack", "container-stack", "gantry-crane", "power-pylon", "cooling-tower", "control-room"];

const S = makeScale(), q = S.person;
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const hex = (c) => new Color(c).getHex();
const by = (id) => OUTPOST_KIT.find((e) => e.id === id);

/** Build a model in millimetres through the work helpers: its parts, glass, smoke, triangles, bounds. */
function run(fn, ctx) {
  const parts = [], glass = [], smoke = [];
  const box = new Box3();
  let tris = 0, finite = true;
  const take = (g) => {
    for (const v of g.attributes.position.array) if (!Number.isFinite(v)) finite = false;
    g.computeBoundingBox();
    box.union(g.boundingBox);
    tris += tri(g);
  };
  fn(workHelpers(
    (g, col) => { take(g); parts.push({ g, col: hex(col) }); },
    (g, col, lit) => { take(g); glass.push({ g, col: hex(col), lit }); },
    (x, y, z) => smoke.push([x, y, z]), 1,
  ), ctx);
  return { parts, glass, smoke, box, tris, finite };
}
const ctxOf = (pal, snow, variant) => ({ pal, snow, variant, rnd: mulberry32(7 + variant), level: 6 });

test("every model is in the outpost pool, the registry and named, at the table's size and level; the runs are template-only", () => {
  const pool = FILLERS.outpost;
  assert.deepEqual(OUTPOST_KIT.map((e) => e.id), Object.keys(TABLE));
  for (const [id, [w, d, h, level]] of Object.entries(TABLE)) {
    const f = by(id);
    assert.ok(pool.includes(f), `${id} in FILLERS.outpost`);
    assert.ok(FILLER_IDS.outpost.includes(id), `${id} in FILLER_IDS`);
    assert.ok(FILLER_NAMES[id] && FILLER_NAMES[id] !== id, `${id} has a name`);
    assert.equal(f.w, w, `${id} width`);
    assert.equal(f.d, d, `${id} depth`);
    assert.equal(f.minLevel, level, `${id} level`);
    assert.equal(f.h, h, `${id} height`);
    assert.equal(f.budget, BUDGET[id] ?? 1500, `${id} budget`);
    assert.equal(typeof f.build, "function");
    assert.equal(typeof f.buildLow, "function");
    assert.equal(!!f.templateOnly, RUNS.includes(id), `${id} templateOnly`);
  }
  // a random draw never picks a run
  for (let i = 0; i < 400; i++) {
    const f = fillerFor("outpost", { level: 6, size: 3, rnd: () => i / 400 });
    assert.ok(f && !f.templateOnly, `draw ${i}: ${f?.id}`);
  }
  // ids are unique across every style's buildings
  const all = Object.values(FILLERS).flat().map((f) => f.id);
  assert.equal(new Set(all).size, all.length);
});

test("the people's scale: next to the homes and a 36 mm person", () => {
  const mm = (v) => v * 1000, P = mm(q), storey = mm(S.storey);
  const tallHome = mm(dorm(4).info.top);
  assert.ok(by("factory-hall").h >= 2 * storey, "the hall stands as tall as a two-storey home");
  for (const id of ["smokestack", "cooling-tower", "power-pylon"]) assert.ok(by(id).h > tallHome + P, `${id} over a four-storey home (${tallHome.toFixed(0)})`);
  assert.ok(by("silo-cluster").h > 3 * storey, "the silos over a three-storey home");
  assert.ok(by("chain-fence").h > 1.25 * P, "the fence is a head taller than a person");
  assert.ok(by("container-stack").h / 3 > P, "a container is taller than a person");
  // the doors people go through: the hall's open roller door, the control room's, the stack's entrance
  const opening = (id, test) => {
    const r = run(by(id).build, ctxOf(PALETTES.outpost[0], false, 0));
    return r.parts.map((p) => p.g.boundingBox).filter(test);
  };
  const hall = opening("factory-hall", (b) => b.max.x - b.min.x > 70 && b.max.z - b.min.z < 1 && b.min.y < 1 && b.max.y - b.min.y > 80);
  assert.ok(hall.length >= 1, "the hall's door opening is over two people high");
  for (const id of ["control-room", "smokestack"]) {
    // (the stack's entrance stands on its plinth, a step up)
    const leaves = opening(id, (b) => b.min.y < 9 && b.max.y - b.min.y >= 1.25 * P && b.max.x - b.min.x >= mm(S.door.w) - 0.5 && b.max.z - b.min.z < 1.2);
    assert.ok(leaves.length >= 1, `${id}: a door a person walks through`);
  }
});

test("near and overview models in every palette and the snow: finite, on the ground, in their footprint, within budget", () => {
  for (const f of OUTPOST_KIT) for (const pal of PALETTES.outpost) for (const snow of [false, true]) for (const variant of [0, 1, 2, 3]) {
    const label = `${f.id} ${pal.name} ${snow ? "snow" : ""} v${variant}`;
    const near = run(f.build, ctxOf(pal, snow, variant)), far = run(f.buildLow, { ...ctxOf(pal, snow, variant), low: true });
    for (const [name, r] of [["near", near], ["far", far]]) {
      assert.ok(r.finite, `${label} ${name}: finite`);
      assert.ok(r.box.min.y >= -0.65 && r.box.min.y <= 0.12, `${label} ${name}: on the ground (${r.box.min.y.toFixed(2)})`);
      assert.ok(r.box.min.x >= -f.w / 2 - 0.06 && r.box.max.x <= f.w / 2 + 0.06, `${label} ${name}: width ${r.box.min.x.toFixed(2)}..${r.box.max.x.toFixed(2)}`);
      assert.ok(r.box.min.z >= -f.d / 2 - 0.06 && r.box.max.z <= f.d / 2 + 0.06, `${label} ${name}: depth ${r.box.min.z.toFixed(2)}..${r.box.max.z.toFixed(2)}`);
    }
    assert.ok(Math.abs(near.box.max.y - f.h) <= Math.max(3, f.h * 0.1), `${label}: height ${near.box.max.y.toFixed(1)} for ${f.h}`);
    assert.ok(near.tris <= f.budget, `${label}: ${near.tris} > ${f.budget} triangles`);
    assert.ok(far.tris <= near.tris * 0.3, `${label}: overview ${far.tris} > 30 % of ${near.tris}`);
    // (within a tenth: the overview leaves out thin rails and masts)
    assert.ok(Math.abs(far.box.max.y - near.box.max.y) < Math.max(4, f.h * 0.1), `${label}: the overview is as tall`);
  }
});

test("the snow lies on the tops; the colours follow the palette", () => {
  for (const f of OUTPOST_KIT) {
    const seen = new Set();
    for (const pal of PALETTES.outpost) {
      const dry = run(f.build, ctxOf(pal, false, 0)), wet = run(f.build, ctxOf(pal, true, 0));
      if (SNOWY.includes(f.id)) {
        assert.ok(!dry.parts.some((p) => p.col === SNOW), `${f.id}: no snow on a dry day`);
        assert.ok(wet.parts.some((p) => p.col === SNOW), `${f.id}: snow on its tops`);
      }
      const cols = new Set(dry.parts.map((p) => p.col));
      seen.add([...cols].sort().join());
      // the hazard yellow, the crane paint, the rails: the palette's accent on all but the fence, the pylon and the shell
      if (!["chain-fence", "power-pylon", "cooling-tower"].includes(f.id)) assert.ok(cols.has(hex(pal.accent)), `${f.id} ${pal.name}: the accent`);
    }
    assert.equal(seen.size, PALETTES.outpost.length, `${f.id}: four palettes, four looks`);
  }
});

test("night: windows and lights; blinking red beacons on the tall ones; the stack and the cooling tower smoke", () => {
  for (const f of OUTPOST_KIT) {
    const r = run(f.build, ctxOf(PALETTES.outpost[0], false, 0)), low = run(f.buildLow, { ...ctxOf(PALETTES.outpost[0], false, 0), low: true });
    const lits = r.glass.map((g) => g.lit);
    if (LIT.includes(f.id)) assert.ok(lits.some((l) => l >= 1), `${f.id}: something lights up`);
    if (BEACONS.includes(f.id)) {
      assert.ok(lits.includes(5), `${f.id}: a blinking beacon`);
      assert.ok(low.glass.some((g) => g.lit === 5), `${f.id}: the beacon from afar`);
    }
  }
  // the factory's north lights and the control room's glazing are windows that light up
  assert.ok(run(by("factory-hall").build, ctxOf(PALETTES.outpost[1], false, 0)).glass.filter((g) => g.lit === 1).length >= 4);
  assert.ok(run(by("control-room").build, ctxOf(PALETTES.outpost[1], false, 0)).glass.filter((g) => g.lit === 1).length >= 3);
  assert.ok(run(by("factory-hall").build, ctxOf(PALETTES.outpost[1], false, 0)).glass.some((g) => g.lit === 4), "floodlights");
  for (const id of ["smokestack", "cooling-tower"]) {
    const s = run(by(id).build, ctxOf(PALETTES.outpost[0], false, 0)).smoke;
    assert.ok(s.length >= 1 && s.every((p) => p.every(Number.isFinite) && p[1] > by(id).h * 0.9), `${id}: smoke at the top`);
  }
});

test("pipe rack and fence: straight 120 mm runs whose ends meet at x = ±60 and continue into the next", () => {
  for (const id of RUNS) {
    const f = by(id), L = f.w / 2;
    assert.deepEqual(f.joins, { axis: "x", length: f.w });
    for (const variant of [0, 1, 2, 3]) {
      const r = run(f.build, ctxOf(PALETTES.outpost[variant], false, variant));
      assert.ok(Math.abs(r.box.min.x + L) < 1e-3 && Math.abs(r.box.max.x - L) < 1e-3, `${id}: ends at ±30`);
      // what runs the length (pipes, rails, wires) touches both ends: it carries on into the next run
      const through = r.parts.filter((p) => p.g.boundingBox.max.x - p.g.boundingBox.min.x > f.w - 1);
      assert.ok(through.length >= 4, `${id}: ${through.length} parts run end to end`);
      for (const p of through) assert.ok(p.g.boundingBox.min.x >= -L - 1e-3 && p.g.boundingBox.max.x <= L + 1e-3);
      // (the pipes; the fence's top rail and its barbed wires)
      assert.ok(through.filter((p) => Math.abs(p.g.boundingBox.min.x + L) < 1e-3 && Math.abs(p.g.boundingBox.max.x - L) < 1e-3).length >= 3, `${id}: flush at both ends`);
    }
  }
  // the fence: a half post at each end (two make one where runs meet), a whole post in the middle
  const fence = by("chain-fence"), L = fence.w / 2;
  const r = run(fence.build, ctxOf(PALETTES.outpost[0], false, 0));
  const posts = r.parts.map((p) => p.g.boundingBox).filter((b) => b.max.y - b.min.y > fence.h * 0.8 && b.max.x - b.min.x < 3);
  const width = (b) => b.max.x - b.min.x;
  const ends = posts.filter((b) => Math.abs(Math.abs(b.min.x) - L) < 1e-6 || Math.abs(Math.abs(b.max.x) - L) < 1e-6), mid = posts.find((b) => Math.abs(b.min.x + b.max.x) < 1e-6);
  assert.equal(ends.length, 2);
  assert.ok(mid && Math.abs(width(ends[0]) + width(ends[1]) - width(mid)) < 1e-4, "two half posts make a whole one");
  // the mesh repeats every 15 mm: a run is a whole number of diamonds, so the mesh is seamless
  assert.equal(fence.w % 15, 0);
});

// ---------------------------------------------------------------- the dormitory

function dorm(floors, { pal = PALETTES.outpost[0], snow = false, variant = 0 } = {}) {
  const lot = homeSize(S, "outpost", floors, "outpost");
  const h = { floors, pal, rnd: mulberry32(3 + variant), w: lot.w, d: lot.d, snow, look: "outpost", variant };
  const near = { toon: [], hull: [], glass: [] }, far = { toon: [], glass: [] };
  const kit = makeKit(near), lowKit = makeKit(far);
  const info = HOUSE_STYLES.outpost(kit, S, h);
  kit.flush();
  LOW_HOMES.outpost(lowKit, S, { w: lot.w, d: lot.d, floors, snow, variant }, pal, info.top);
  lowKit.flush();
  const count = (o) => [...o.toon, ...o.glass].reduce((n, g) => n + tri(g), 0);
  return { h, lot, info, near, far, nearTris: count(near), farTris: count(far) };
}
const bounds = (list) => {
  const b = new Box3();
  for (const g of list) {
    for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), "a coordinate is not finite");
    g.computeBoundingBox();
    b.union(g.boundingBox);
  }
  return b;
};

test("the dormitory: 1–4 storeys, every kind, palette and the snow; on its lot, on the ground, the door in the front wall", () => {
  for (const floors of [1, 2, 3, 4]) for (const variant of [0, 1, 2, 3, 4, 5]) for (const pal of PALETTES.outpost) for (const snow of [false, true]) {
    const r = dorm(floors, { pal, snow, variant }), { w, d } = r.lot;
    const label = `${floors} storeys v${variant} ${pal.name}${snow ? " snow" : ""}`;
    for (const [name, out] of [["near", r.near], ["far", r.far]]) {
      const b = bounds([...out.toon, ...out.glass]);
      assert.ok(Math.abs(b.min.y) < 1e-4, `${label} ${name}: on the ground (${b.min.y})`);
      assert.ok(b.min.x >= -w / 2 - 1e-6 && b.max.x <= w / 2 + 1e-6, `${label} ${name}: within the lot's width`);
      // (only the door canopy reaches over the pavement)
      assert.ok(b.min.z >= -d / 2 - 1e-6 && b.max.z <= d / 2 + q * 0.2, `${label} ${name}: depth ${b.min.z.toFixed(4)}..${b.max.z.toFixed(4)}`);
      assert.ok(b.max.y >= floors * S.storey - 1e-6, `${label} ${name}: as tall as its storeys`);
    }
    const { info } = r;
    assert.ok(info.door.z >= d / 2 && info.door.z - d / 2 < 0.004, `${label}: door at ${info.door.z} for a front at ${d / 2}`);
    assert.ok(info.door.w >= S.door.w - 1e-9 && info.door.h >= 1.25 * q - 1e-9, `${label}: door ${info.door.w} × ${info.door.h}`);
    assert.ok(info.top >= floors * S.storey && info.top < floors * S.storey + q * 1.2, `${label}: top ${info.top}`);
    assert.ok(info.glow.every(Number.isFinite) && info.chimney.every(Number.isFinite), `${label}: a light and a chimney`);
    assert.ok(r.farTris <= r.nearTris * 0.3, `${label}: overview ${r.farTris} of ${r.nearTris}`);
    // the snow lies on its roofs only in the snow
    const snowC = new Color(SNOW);
    const white = r.near.toon.some((g) => { const c = g.attributes.color; return Math.abs(c.getX(0) - snowC.r) < 1e-4 && Math.abs(c.getY(0) - snowC.g) < 1e-4 && Math.abs(c.getZ(0) - snowC.b) < 1e-4; });
    assert.equal(white, snow, `${label}: snow on the roof`);
  }
});

test("the dormitory: three kinds of massing, the stair and walkways upstairs, lights at night, a few hundred triangles a storey", () => {
  for (const floors of [1, 2, 3, 4]) {
    const plans = [0, 1, 2].map((variant) => dormPlan(S, { ...homeSize(S, "outpost", floors, "outpost"), floors, variant }));
    assert.deepEqual(plans.map((p) => p.kind), DORM_KINDS);
    const shapes = new Set(plans.map((p) => p.mods.map((m) => [m.x0, m.x1, m.z1, m.h ?? 0, m.f].map((n) => n.toFixed(2)).join()).join("|")));
    assert.equal(shapes.size, 3, `${floors} storeys: three different massings`);
    // every module sits on the one below it, inside the lot, the door's ground module on the front line
    for (const p of plans) for (const m of p.mods) {
      assert.ok(m.x0 >= -p.W / 2 - 1e-6 && m.x1 <= p.W / 2 + 1e-6 && m.x1 - m.x0 > q * 1000 * 0.4);
      if (m.f === 0 && m.i === 0) assert.ok(Math.abs(m.z1 - p.D / 2) < 1e-6 && m.x0 < -S.door.w * 500 - 2 && m.x1 > S.door.w * 500 + 2, "the door is in the ground module");
      else if (m.f > 0) assert.ok(p.mods.some((u) => u.f === m.f - 1 && u.x0 <= m.x0 + 1e-6 && u.x1 >= m.x1 - 1e-6) || p.kind === "stagger", "on the module below");
    }
  }
  const at = {};
  for (const floors of [1, 2, 3, 4]) for (const variant of [0, 1, 2]) {
    const r = dorm(floors, { variant });
    at[`${floors}/${variant}`] = r.nearTris;
    const lits = r.near.glass.map((g) => g.attributes.aLit.getX(0));
    assert.ok(lits.filter((l) => l === 1).length >= floors + 1, `${floors}/${variant}: windows`);
    assert.ok(lits.includes(5) && lits.includes(4), `${floors}/${variant}: the beacon and the lights`);
    assert.ok(r.far.glass.some((g) => g.attributes.aLit.getX(0) === 5), `${floors}/${variant}: the beacon from afar`);
    assert.ok(r.nearTris < 2600, `${floors}/${variant}: ${r.nearTris} triangles`);
  }
  for (const variant of [0, 1, 2]) {
    const perStorey = (at[`4/${variant}`] - at[`1/${variant}`]) / 3;
    assert.ok(perStorey < 600, `variant ${variant}: ${perStorey} triangles a storey`);
  }
});

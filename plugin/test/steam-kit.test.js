// 蒸汽工坊 street kit (scene/steam-kit.js) and Victorian town houses (scene/steam-terrace.js): the ids,
// sizes and unlock levels the block templates use, the triangle budgets, on the ground and inside the
// lot, every palette and the snow, the night lights, the smoke; the houses at 1–4 storeys in every
// kind with the door on the front line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Color } from "three";
import { FILLERS, fillerFor } from "../src/scene/fillers.js";
import { FILLER_IDS } from "../src/scene/registryIds.js";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { STEAM_KIT, STEAM_KIT_GUIDE, STEAM_KIT_IDS, STEAM_SNOW } from "../src/scene/steam-kit.js";
import { TERRACE_SNOW, lowSteamTerrace, steamTerrace, terraceKind } from "../src/scene/steam-terrace.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { PALETTES } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";

/** The kit at the people's scale (the brief's table × about 2): id → [w, d, h (mm), unlock level, near triangle budget] */
const TABLE = {
  "brick-factory": [160, 100, 300, 2, 2500],
  gasometer: [140, 140, 144, 3, 1500],
  foundry: [160, 120, 300, 4, 2500],
  "brick-warehouse": [110, 70, 140, 1, 1500],
  "tram-stop": [120, 48, 68, 2, 1500],
  "airship-mast": [80, 80, 320, 5, 2500],
  "canal-bridge": [140, 40, 84, 3, 1500],
};
const CHIMNEYS = { "brick-factory": 1, foundry: 3, "brick-warehouse": 1 };
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const pool = FILLERS.steampunk, byId = (id) => pool.find((f) => f.id === id);

/** Build one kit model (near or far) through the work helpers, as build.js does, and look at what it made. */
function run(fn, ctx) {
  const parts = [], glass = [], smoke = [];
  const put = (g, hex) => { g.computeBoundingBox(); parts.push({ g, hex, box: g.boundingBox.clone() }); };
  const pane = (g, hex, lit) => { g.computeBoundingBox(); glass.push({ g, hex, lit, box: g.boundingBox.clone() }); };
  fn(workHelpers(put, pane, (x, y, z) => smoke.push([x, y, z]), 1), ctx);
  const box = new Box3();
  let tris = 0, finite = true;
  for (const p of [...parts, ...glass]) {
    box.union(p.box);
    tris += tri(p.g);
    for (const v of p.g.attributes.position.array) if (!Number.isFinite(v)) finite = false;
  }
  return { parts, glass, smoke, box, tris, finite };
}
const ctxOf = (pal, snow, variant = 0) => ({ pal, rnd: mulberry32(9 + variant), snow, level: 6, variant });

test("the kit: every id in the style's pool, registered and named, at the table's size and level", () => {
  assert.deepEqual([...STEAM_KIT_IDS].sort(), Object.keys(TABLE).sort());
  for (const [id, [w, d, h, level, budget]] of Object.entries(TABLE)) {
    const f = byId(id);
    assert.ok(f, `${id} in FILLERS.steampunk`);
    assert.ok(STEAM_KIT.includes(f), `${id} is the kit's`);
    assert.ok(FILLER_IDS.steampunk.includes(id), `${id} in FILLER_IDS`);
    assert.match(FILLER_NAMES[id] ?? "", /\p{Script=Han}/u, `${id} has a Chinese name`);
    assert.deepEqual([f.w, f.d, f.h, f.minLevel], [w, d, h, level], id);
    assert.equal(f.maxTris, budget, `${id} budget`);
    assert.equal(typeof f.build, "function");
    assert.equal(typeof f.buildLow, "function", `${id} has an overview model`);
  }
  // (ids are one namespace across styles: blueprints and the model library look them up by id alone)
  const all = Object.values(FILLERS).flat().map((f) => f.id);
  assert.equal(new Set(all).size, all.length, "filler ids are unique across styles");
});

test("people's scale: doors a person walks through, the mill and the foundry as tall as a three-storey town house", () => {
  const S = makeScale(), mm = (v) => v * 1000;
  for (const f of STEAM_KIT) {
    if (!f.door) continue;
    assert.ok(f.door.w >= mm(S.door.w) && f.door.h >= mm(S.door.h), `${f.id}: door ${f.door.w} × ${f.door.h} mm`);
    assert.ok(Math.abs(f.door.x) + f.door.w / 2 <= f.w / 2 && Math.abs(f.door.z - f.d / 2) <= f.d / 2, `${f.id}: the door on the lot`);
  }
  assert.deepEqual(STEAM_KIT.filter((f) => f.door).map((f) => f.id).sort(), ["airship-mast", "brick-factory", "brick-warehouse", "foundry", "gasometer"]);
  const town3 = mm(homeSize(S, "steampunk", 3, "steampunk").h);
  for (const id of ["brick-factory", "foundry"]) {
    // (the roofs, not the stacks: the body of the works is at least a three-storey town house's walls)
    const r = run(byId(id).build, ctxOf(PALETTES.steampunk[0], false));
    const body = Math.max(...r.parts.filter((p) => p.box.max.x - p.box.min.x > 40).map((p) => p.box.max.y));
    assert.ok(body >= town3 * 0.75, `${id}: body ${body.toFixed(0)} mm for a three-storey house of ${town3.toFixed(0)} mm`);
  }
  // a person stands under the tram stop's canopy and on the tram's end platform
  assert.ok(STEAM_KIT_GUIDE.tramStop.canopyY >= mm(S.person) * 1.4);
});

test("the canal bridge is only for templates: never drawn on a lot at random, the canal clear under it", () => {
  assert.equal(byId("canal-bridge").templateOnly, true);
  for (const id of STEAM_KIT_IDS) if (id !== "canal-bridge") assert.ok(!byId(id).templateOnly, id);
  for (let i = 0; i < 400; i++) {
    const rnd = mulberry32(i);
    assert.notEqual(fillerFor("steampunk", { level: 6, size: 2.8, rnd })?.id, "canal-bridge");
  }
  for (const variant of [0, 1]) for (const low of [false, true]) {
    const r = run(low ? byId("canal-bridge").buildLow : byId("canal-bridge").build, ctxOf(PALETTES.steampunk[variant], false, variant));
    // (60 mm of water between the abutments, x −30…30: nothing reaches down into it)
    const { clear, archSpring, rampEnd } = STEAM_KIT_GUIDE.canalBridge;
    for (const p of [...r.parts, ...r.glass]) {
      if (p.box.min.y < archSpring * .5) assert.ok(p.box.max.x <= -clear + 0.1 || p.box.min.x >= clear - 0.1, `${low ? "far" : "near"}: a part over the water at y ${p.box.min.y.toFixed(2)}, x ${p.box.min.x.toFixed(1)}…${p.box.max.x.toFixed(1)}`);
    }
    assert.ok(r.box.min.x < -rampEnd + 1 && r.box.max.x > rampEnd - 1);
  }
});

test("triangles: near within the budget, the overview under 30 % of it", () => {
  for (const f of STEAM_KIT) for (const variant of [0, 1, 2]) {
    const pal = PALETTES.steampunk[variant];
    const near = run(f.build, ctxOf(pal, variant === 1, variant)), far = run(f.buildLow, { pal, variant, low: true });
    assert.ok(near.tris >= 150 && near.tris <= f.maxTris, `${f.id} v${variant}: ${near.tris} triangles`);
    assert.ok(far.tris <= near.tris * 0.3, `${f.id} v${variant}: overview ${far.tris} of ${near.tris}`);
    assert.ok(far.tris >= 40, `${f.id}: an overview with some shape`);
  }
});

test("on the ground, inside the lot, as tall as it says; finite; the overview too", () => {
  for (const f of STEAM_KIT) for (const variant of [0, 1, 2]) for (const [name, r] of [
    ["near", run(f.build, ctxOf(PALETTES.steampunk[0], false, variant))],
    ["far", run(f.buildLow, { pal: PALETTES.steampunk[0], variant, low: true })],
  ]) {
    const label = `${f.id} v${variant} ${name}`, b = r.box;
    assert.ok(r.finite, `${label}: finite`);
    assert.ok(Math.abs(b.min.y) < 0.05, `${label}: stands on the ground (${b.min.y})`);
    assert.ok(b.min.x >= -f.w / 2 - 0.06 && b.max.x <= f.w / 2 + 0.06, `${label}: width ${b.min.x.toFixed(2)}…${b.max.x.toFixed(2)}`);
    assert.ok(b.min.z >= -f.d / 2 - 0.06 && b.max.z <= f.d / 2 + 0.06, `${label}: depth ${b.min.z.toFixed(2)}…${b.max.z.toFixed(2)}`);
    assert.ok(Math.abs(b.max.y - f.h) <= Math.max(3, f.h * 0.1), `${label}: height ${b.max.y.toFixed(1)} for ${f.h}`);
  }
});

test("every palette and the snow build; the palette shows; snow lies on the roofs", () => {
  for (const f of STEAM_KIT) {
    const colours = [];
    for (const pal of PALETTES.steampunk) for (const snow of [false, true]) {
      const r = run(f.build, ctxOf(pal, snow));
      const hexes = new Set(r.parts.map((p) => new Color(p.hex).getHex()));
      assert.equal(hexes.has(STEAM_SNOW), snow, `${f.id} ${pal.name}: snow only on a snowy island`);
      if (!snow) colours.push([...hexes].sort().join());
      assert.ok(run(f.buildLow, { pal, variant: 0, low: true }).tris > 0);
    }
    assert.equal(new Set(colours).size, PALETTES.steampunk.length, `${f.id}: each palette its own colours`);
  }
});

test("night: lit windows and lamps; the furnaces glow red; the mast has its beacon", () => {
  for (const f of STEAM_KIT) {
    const near = run(f.build, ctxOf(PALETTES.steampunk[1], false)), far = run(f.buildLow, { pal: PALETTES.steampunk[1], variant: 0, low: true });
    assert.ok(near.glass.some((g) => g.lit >= 1), `${f.id}: something lights up at night`);
    assert.ok(far.glass.some((g) => g.lit >= 1), `${f.id}: its overview lights up too`);
  }
  const lits = (id) => new Set(run(byId(id).build, ctxOf(PALETTES.steampunk[0], false)).glass.map((g) => g.lit));
  for (const id of ["brick-factory", "brick-warehouse"]) assert.ok(lits(id).has(1) && lits(id).has(2), `${id}: warm windows and a lamp`);
  const furnace = run(byId("foundry").build, ctxOf(PALETTES.steampunk[0], false)).glass.filter((g) => g.lit === 4);
  assert.ok(furnace.some((g) => { const c = new Color(g.hex); return c.r > 0.9 && c.g < 0.2; }), "foundry: a red furnace mouth");
  for (const id of ["tram-stop", "canal-bridge", "gasometer", "airship-mast"]) assert.ok(lits(id).has(2), `${id}: a gas lamp`);
  assert.ok(lits("airship-mast").has(5), "airship-mast: a blinking beacon on top");
  assert.ok(lits("tram-stop").has(1), "tram-stop: the tram's windows");
});

test("smoke from every chimney there is, at its top", () => {
  for (const f of STEAM_KIT) {
    const r = run(f.build, ctxOf(PALETTES.steampunk[0], false));
    assert.equal(r.smoke.length, CHIMNEYS[f.id] ?? 0, `${f.id}: ${r.smoke.length} smoke points`);
    for (const [x, y, z] of r.smoke) {
      assert.ok([x, y, z].every(Number.isFinite), f.id);
      assert.ok(y > f.h * 0.6 && Math.abs(x) <= f.w / 2 && Math.abs(z) <= f.d / 2, `${f.id}: smoke at ${x}, ${y}, ${z}`);
    }
  }
});

// ---------------------------------------------------------------- the town houses

const S = makeScale(), q = S.person;
const colourHit = (list, hex) => {
  const c = new Color(hex);
  return list.some((g) => { const a = g.attributes.color; for (let i = 0; i < a.count; i++) if (Math.abs(a.getX(i) - c.r) < 1e-3 && Math.abs(a.getY(i) - c.g) < 1e-3 && Math.abs(a.getZ(i) - c.b) < 1e-3) return true; return false; });
};
function home(floors, { variant = 0, pal = PALETTES.steampunk[0], snow = false } = {}) {
  const lot = homeSize(S, "steampunk", floors, "steampunk");
  const h = { floors, pal, rnd: mulberry32(5 + variant), w: lot.w, d: lot.d, snow, look: "steampunk", variant };
  const near = { toon: [], hull: [], glass: [] }, far = { toon: [], glass: [] };
  const kit = makeKit(near), lowKit = makeKit(far);
  const info = HOUSE_STYLES.steampunk(kit, S, h);
  kit.flush();
  LOW_HOMES.steampunk(lowKit, S, { w: lot.w, d: lot.d, floors, snow, variant }, pal, info.top);
  lowKit.flush();
  const count = (o) => Object.values(o).flat().reduce((n, g) => n + tri(g), 0);
  return { lot, info, near, far, nearTris: count(near), farTris: count(far) };
}
function bounds(list) {
  const b = new Box3();
  for (const g of list) {
    for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), "a coordinate is not finite");
    g.computeBoundingBox();
    b.union(g.boundingBox);
  }
  return b;
}

test("houses.js builds the Victorian town house for 蒸汽工坊, from afar too", () => {
  assert.equal(HOUSE_STYLES.steampunk, steamTerrace);
  assert.equal(LOW_HOMES.steampunk, lowSteamTerrace);
  // three kinds take turns along a street; every other three put the bay on the other side
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((v) => terraceKind(v).kind), [0, 1, 2, 0, 1, 2]);
  assert.deepEqual([0, 3].map((v) => terraceKind(v).hand), [1, -1]);
});

test("every kind at 1–4 storeys: finite, on the ground, in its lot, the door on the front line and big enough", () => {
  for (const variant of [0, 1, 2, 3, 4, 5]) for (const floors of [1, 2, 3, 4]) {
    const r = home(floors, { variant }), { lot, info } = r, label = `v${variant} ${floors}F`;
    assert.equal(info.kind, variant % 3, label);
    for (const [name, out] of [["near", r.near], ["far", r.far]]) {
      const b = bounds([...out.toon, ...out.glass]);
      assert.ok(Math.abs(b.min.y) < 1e-6, `${label} ${name}: on the ground (${b.min.y})`);
      assert.ok(b.min.x >= -lot.w / 2 - 1e-6 && b.max.x <= lot.w / 2 + 1e-6, `${label} ${name}: within the lot's width`);
      // (only the doorsteps and the door lamp reach past the front line, by less than a step)
      assert.ok(b.min.z >= -lot.d / 2 - 1e-6 && b.max.z <= lot.d / 2 + q * 0.25, `${label} ${name}: depth ${b.min.z.toFixed(4)}…${b.max.z.toFixed(4)} for ${(lot.d / 2).toFixed(4)}`);
      assert.ok(b.max.y >= floors * S.storey, `${label} ${name}: as tall as its storeys`);
    }
    assert.ok(info.door.z >= lot.d / 2 - 1e-6 && info.door.z - lot.d / 2 < 0.004, `${label}: door at ${info.door.z} for a front at ${lot.d / 2}`);
    assert.ok(info.door.w >= S.door.w - 1e-9 && info.door.h >= 1.25 * q - 1e-9, `${label}: door ${info.door.w} × ${info.door.h}`);
    assert.ok(info.top > floors * S.storey && info.top < floors * S.storey + q * 2.4, `${label}: top ${info.top}`);
    assert.ok(info.chimney.every(Number.isFinite) && info.chimney[1] > floors * S.storey + q * 0.8, `${label}: the chimney smokes above the roof`);
    assert.ok(Math.abs(info.chimney[0]) <= lot.w / 2, `${label}: the chimney on the house`);
    assert.ok(info.glow.every(Number.isFinite), `${label}: a light by the door`);
  }
});

test("a house's triangles: lighter than the old steam house, a little more a storey, a light overview", () => {
  for (const variant of [0, 1, 2]) {
    const at = [1, 2, 3, 4].map((floors) => home(floors, { variant }));
    for (const [i, r] of at.entries()) {
      // (the old one: about 3 000 at one storey and 7 000 at four, outlines included)
      assert.ok(r.nearTris <= 1800 + 700 * i, `v${variant} ${i + 1}F: near ${r.nearTris}`);
      assert.ok(r.farTris <= r.nearTris * 0.3, `v${variant} ${i + 1}F: overview ${r.farTris} of ${r.nearTris}`);
    }
    const perStorey = (at[3].nearTris - at[0].nearTris) / 3, farStorey = (at[3].farTris - at[0].farTris) / 3;
    assert.ok(perStorey < 600, `v${variant}: ${perStorey} triangles a storey`);
    assert.ok(farStorey < 60, `v${variant}: overview ${farStorey} a storey`);
  }
});

test("the three kinds look different; windows light up at night; the palettes and the snow", () => {
  const sig = (r) => `${r.nearTris}/${r.near.glass.length}`;
  assert.equal(new Set([0, 1, 2].map((v) => sig(home(3, { variant: v })))).size, 3, "three different houses");
  const walls = new Set();
  for (const [pi, pal] of PALETTES.steampunk.entries()) for (const snow of [false, true]) for (const variant of [0, 1, 2]) {
    const r = home(2 + (pi % 3), { variant, pal, snow });
    const lit = (out) => out.glass.filter((g) => g.attributes.aLit.getX(0) === 1).length;
    assert.ok(lit(r.near) >= 4 && lit(r.far) >= 2, `${pal.name} v${variant}: lit windows near and far`);
    assert.equal(colourHit(r.near.toon, TERRACE_SNOW), snow, `${pal.name} v${variant}: snow on the roofs only in the snow`);
    if (!snow && variant === 0) {
      const c = r.near.toon[0].attributes.color;
      walls.add([c.getX(0), c.getY(0), c.getZ(0)].map((v) => v.toFixed(3)).join());
    }
  }
  assert.equal(walls.size, PALETTES.steampunk.length, "each palette its own brick");
});

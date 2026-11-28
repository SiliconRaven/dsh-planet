// The medieval kit (scene/medieval-kit.js, medieval-castle.js, medieval-church.js) and the town houses
// (scene/medieval.js): every building registered with the table's size and unlock, built in every
// palette and in the snow — finite, on the ground, in its footprint, under its triangle budget near and
// far, lit windows at night; the wall's lengths joining end to end; the three house kinds at 1–4 storeys
// keeping the door contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Matrix4 } from "three";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { FILLERS, fillerFor } from "../src/scene/fillers.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { HOUSE_KINDS, MEDIEVAL_SIZE, houseKind } from "../src/scene/medieval.js";
import { GATE, MEDIEVAL_KIT, WALL } from "../src/scene/medieval-kit.js";
import { SNOW, tones } from "../src/scene/medieval-parts.js";
import { FILLER_IDS } from "../src/scene/registryIds.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

/**
 * the table: width × depth × height (real mm, at the houses' and the people's scale: the brief's
 * proportions grown — see medieval-kit.js), the level that unlocks it, its near triangle budget
 */
const TABLE = {
  cathedral: [216, 360, 552, 5, 3500],
  chapel: [80, 120, 152, 2, 1500],
  "castle-keep": [182, 182, 390, 4, 3500],
  "castle-tower": [115.2, 115.2, 366, 3, 1500],
  "castle-wall": [216, 43.2, 180, 3, 250],
  "castle-gate": [180, 108, 306, 3, 1500],
  guildhall: [121.4, 88, 218, 3, 1500],
  "town-well": [48, 48, 92, 1, 1500],
};
const IDS = Object.keys(TABLE);
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const by = (id) => FILLERS.medieval.find((f) => f.id === id);

/** a filler built through the work helpers: its parts (with their colours and options) and glass */
function run(fn, ctx) {
  const parts = [], glass = [];
  fn(workHelpers((g, hex, mat, uv, opt) => parts.push({ g, hex, opt: opt ?? {} }), (g, hex, lit) => glass.push({ g, hex, lit }), () => {}, 1), ctx);
  const box = new Box3();
  let tris = 0;
  for (const { g } of [...parts, ...glass]) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]), "a coordinate is not finite");
    g.computeBoundingBox();
    box.union(g.boundingBox);
    tris += tri(g);
  }
  return { parts, glass, box, tris };
}

/** what the island draws near: the parts, their outlines (as build.js emits them) and the glass */
function nearWithOutlines(fn, ctx) {
  const out = { toon: [], hull: [], glass: [] }, kit = makeKit(out), sc = new Matrix4().makeScale(0.001, 0.001, 0.001);
  fn(workHelpers(
    (g, hex, mat, uv, opt = {}) => kit.part(g.applyMatrix4(sc), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) }),
    (g, hex, lit) => kit.glassGeo(g.applyMatrix4(sc), {}, hex, lit), () => {}, 1), ctx);
  kit.flush();
  return Object.values(out).flat().reduce((n, g) => n + tri(g), 0);
}

const ctxOf = (pal, snow, variant) => ({ pal, snow, variant, rnd: mulberry32(9 + variant), level: 6 });

test("every building of the table is registered: the pool, the ids, a name; its size and unlock; the wall only for templates", () => {
  assert.deepEqual(MEDIEVAL_KIT.map((k) => k.id).sort(), [...IDS].sort());
  for (const id of IDS) {
    const f = by(id), [w, d, h, level] = TABLE[id];
    assert.ok(f, `${id} in FILLERS.medieval`);
    assert.deepEqual([f.w, f.d, f.h, f.minLevel], [w, d, h, level], id);
    assert.equal(typeof f.build, "function", id);
    assert.equal(typeof f.buildLow, "function", `${id}: an overview model`);
    assert.ok(FILLER_IDS.medieval.includes(id), `${id} in FILLER_IDS`);
    assert.ok(FILLER_NAMES[id], `${id} has a name`);
    assert.equal(!!f.templateOnly, id === "castle-wall", `${id}: templateOnly`);
  }
  // the older buildings stay
  for (const id of ["tavern", "smithy", "market-stalls", "curtain-wall"]) assert.ok(by(id), id);
  // a random draw never picks the wall; every other one can be drawn once it is unlocked
  const drawn = new Set();
  for (let i = 0; i < 400; i++) drawn.add(fillerFor("medieval", { level: 6, size: 3, rnd: () => (i + 0.5) / 400 })?.id);
  assert.ok(!drawn.has("castle-wall"), "the wall is never drawn at random");
  for (const id of IDS) if (id !== "castle-wall") assert.ok(drawn.has(id), `${id} can be drawn`);
  for (let i = 0; i < 100; i++) assert.ok(!["cathedral", "castle-keep"].includes(fillerFor("medieval", { level: 3, size: 3, rnd: () => i / 100 })?.id), "locked below their level");
});

test("every palette, both variants, the snow: finite, on the ground, in the footprint, as tall as the table, under budget near and far", () => {
  for (const id of IDS) {
    const f = by(id), [w, d, h, , budget] = TABLE[id];
    for (const [pi, pal] of PALETTES.medieval.entries()) for (const snow of [false, true]) for (const variant of [0, 1]) {
      const label = `${id} pal${pi}${snow ? " snow" : ""} v${variant}`, ctx = ctxOf(pal, snow, variant);
      const near = run(f.build, ctx), far = run(f.buildLow, { ...ctx, low: true });
      for (const [name, r] of [["near", near], ["far", far]]) {
        const b = r.box;
        assert.ok(Math.abs(b.min.y) < 0.02, `${label} ${name}: stands on the ground (${b.min.y})`);
        assert.ok(b.min.x >= -w / 2 - 0.06 && b.max.x <= w / 2 + 0.06, `${label} ${name}: width ${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)}`);
        assert.ok(b.min.z >= -d / 2 - 0.06 && b.max.z <= d / 2 + 0.06, `${label} ${name}: depth ${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}`);
        assert.ok(b.max.y <= h * 1.1 + 0.01, `${label} ${name}: height ${b.max.y.toFixed(1)}`);
      }
      // it fills its lot: no tiny model in a big reservation
      assert.ok(near.box.max.x - near.box.min.x >= w * 0.8 && near.box.max.z - near.box.min.z >= d * 0.8, `${label}: fills its lot`);
      assert.ok(Math.abs(near.box.max.y - h) <= Math.max(3, h * 0.1), `${label}: ${near.box.max.y.toFixed(1)} tall for ${h}`);
      assert.ok(near.tris <= budget, `${label}: ${near.tris} triangles > ${budget}`);
      assert.ok(far.tris <= near.tris * 0.3, `${label}: overview ${far.tris} > 30 % of ${near.tris}`);
      if (pi === 0 && !snow) assert.ok(nearWithOutlines(f.build, ctx) <= budget, `${label}: with its outlines over ${budget}`);
      // the snow lies on what has a roof or a walk; none without it
      assert.equal(near.parts.some((p) => p.hex === SNOW), snow, `${label}: snow ${snow}`);
    }
  }
});

test("the palette shows: a different palette, different colours on the building", () => {
  for (const id of IDS) {
    const colours = PALETTES.medieval.map((pal) => run(by(id).build, ctxOf(pal, false, 0)).parts.map((p) => p.hex).join());
    assert.equal(new Set(colours).size, PALETTES.medieval.length, `${id}: four palettes, four looks`);
  }
});

test("night: windows that light up; the cathedral's lancets warm and its rose window in its own colours", () => {
  for (const id of IDS) for (const variant of [0, 1]) {
    const ctx = ctxOf(PALETTES.medieval[variant], false, variant), near = run(by(id).build, ctx);
    assert.ok(near.glass.some((x) => x.lit >= 1), `${id} v${variant}: something lit at night`);
    if (!["castle-wall", "town-well"].includes(id)) {
      assert.ok(near.glass.filter((x) => x.lit >= 1).length >= 3, `${id} v${variant}: lit windows`);
      assert.ok(run(by(id).buildLow, { ...ctx, low: true }).glass.some((x) => x.lit >= 1), `${id} v${variant}: lit from afar`);
    }
  }
  const c = run(by("cathedral").build, ctxOf(PALETTES.medieval[0], false, 0));
  assert.ok(c.glass.filter((x) => x.lit === 2).length >= 30, "the lancets, warm at night");
  const rose = c.glass.filter((x) => x.lit === 4);
  assert.ok(rose.length >= 12 && new Set(rose.map((x) => x.hex)).size >= 3, "a rose window of coloured glass");
});

test("castle-wall: the two ends are the same section, the outlined body is open at them, the merlons keep their beat across a joint", () => {
  const r = run(by("castle-wall").build, ctxOf(PALETTES.medieval[0], false, 0)), h = WALL.len / 2;
  assert.ok(Math.abs(r.box.min.x + h) < 1e-6 && Math.abs(r.box.max.x - h) < 1e-6, "exactly 60 long");
  const section = (x) => {
    const pts = new Set();
    for (const { g } of r.parts) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - x) < 1e-4) pts.add(`${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`);
    }
    return [...pts].sort();
  };
  assert.deepEqual(section(-h), section(h), "the same section at both ends");
  assert.ok(section(h).length >= 8);
  // (an outline drawn round an end face would show as a dark line at every joint)
  for (const { g, opt } of r.parts.filter((p) => p.opt.hull)) {
    const p = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
    for (let k = 0; k < n; k += 3) {
      const xs = [0, 1, 2].map((j) => p.getX(idx ? idx[k + j] : k + j));
      for (const end of [-h, h]) assert.ok(!xs.every((x) => Math.abs(x - end) < 1e-4), `an outlined face on the end at ${end}`);
    }
    assert.ok(opt.hull);
  }
  // the merlons: eight, a beat (an eighth of the length) apart, half a beat in from each end, so the next
  // length carries on the beat
  const beat = WALL.len / 8;
  const merlons = r.parts.filter(({ g }) => { g.computeBoundingBox(); const b = g.boundingBox; return b.max.y > WALL.h - 0.1 && b.max.x - b.min.x < beat; })
    .map(({ g }) => (g.boundingBox.min.x + g.boundingBox.max.x) / 2).sort((a, b) => a - b);
  assert.equal(merlons.length, 8);
  for (const [i, x] of merlons.entries()) assert.ok(Math.abs(x - (-h + beat * (i + 0.5))) < 1e-4, `merlon ${i} at ${x}`);
  // its real size is the one templates read
  assert.ok(Math.abs(r.box.max.y - WALL.h) < 1e-4 && Math.abs(r.box.max.z - WALL.thick / 2) < 1e-4);
});

test("at the houses' and the people's scale: the cathedral over a four-storey house, the wall over a two-storey one, doors a person walks through", () => {
  const S = makeScale(), person = S.person * 1000;
  const top = (kind, floors) => {
    const lot = homeSize(S, "medieval", floors, "medieval");
    return HOUSE_STYLES.medieval(makeKit({ toon: [], glass: [] }), S, { floors, pal: PALETTES.medieval[0], w: lot.w, d: lot.d, variant: 0, tower: kind }).top * 1000;
  };
  const tallest4 = Math.max(...HOUSE_KINDS.map((k) => top(k, 4))), tallest2 = Math.max(...HOUSE_KINDS.map((k) => top(k, 2)));
  assert.ok(by("cathedral").h > tallest4 * 1.6, `cathedral ${by("cathedral").h} vs a four-storey house ${tallest4}`);
  assert.ok(by("castle-wall").h > tallest2, `wall ${by("castle-wall").h} vs a two-storey house ${tallest2}`);
  assert.ok(by("castle-keep").h > tallest4 && by("castle-tower").h > by("castle-wall").h * 1.5, "the keep and the towers over the walls and the houses");
  // the gate's passage: a person and more; the wall walk's doors in the gate towers, a person's
  assert.ok(GATE.passage > person && GATE.apex > person * 3, `passage ${GATE.passage} × ${GATE.apex}`);
  // every door face a person uses: at least the person's height and a little more, never a giant's
  const doors = { "castle-tower": [60, 80], "castle-gate": [50, 160], "castle-keep": [70, 80], chapel: [60, 80], guildhall: [50, 90], cathedral: [80, 120] };
  for (const [id, [lo, hi]] of Object.entries(doors)) {
    const r = run(by(id).build, ctxOf(PALETTES.medieval[0], false, 0));
    // (the door leaves: wood-coloured flat faces standing on the ground or on the wall walk)
    const door = tones(PALETTES.medieval[0]).door;
    const leaves = r.parts.filter((p) => p.hex === door).map(({ g }) => { g.computeBoundingBox(); return g.boundingBox; });
    assert.ok(leaves.length, `${id}: a door`);
    const tallest = Math.max(...leaves.map((b) => b.max.y - b.min.y));
    assert.ok(tallest >= person * 1.25 && tallest >= lo && tallest <= hi, `${id}: door ${tallest.toFixed(1)} tall`);
  }
});

test("houses: every kind at 1–4 storeys, every palette and the snow — the door contract, in the lot, lit, light from afar", () => {
  const S = makeScale(), q = S.person;
  assert.deepEqual(MEDIEVAL_SIZE, { w: 2.42, d: 1.74, roof: 1.32 }, "the footprint is the old one");
  const near = {};
  for (const kind of HOUSE_KINDS) for (const floors of [1, 2, 3, 4]) for (const [pi, pal] of PALETTES.medieval.entries()) for (const snow of [false, true]) for (const variant of [0, 3]) {
    const lot = homeSize(S, "medieval", floors, "medieval"), label = `${kind} ${floors}F pal${pi}${snow ? " snow" : ""} v${variant}`;
    const h = { floors, pal, rnd: mulberry32(3), w: lot.w, d: lot.d, snow, look: "medieval", variant, tower: kind };
    const outN = { toon: [], hull: [], glass: [] }, outF = { toon: [], glass: [] }, kn = makeKit(outN), kf = makeKit(outF);
    const info = HOUSE_STYLES.medieval(kn, S, h);
    kn.flush();
    // (build.js hands the overview the palette apart from h)
    LOW_HOMES.medieval(kf, S, { w: lot.w, d: lot.d, floors, snow, variant, tower: kind }, pal, info.top);
    kf.flush();
    assert.equal(info.kind, kind, label);
    assert.ok(info.door.z >= lot.d / 2 && info.door.z - lot.d / 2 < 0.004, `${label}: door at ${info.door.z}, front ${lot.d / 2}`);
    assert.ok(info.door.w >= S.door.w - 1e-9 && info.door.h >= 1.25 * q - 1e-9, `${label}: door ${info.door.w} × ${info.door.h}`);
    // (a cottage's upper storeys live under its thatch: lower than the storeys stacked)
    assert.ok(info.top > S.door.h && info.top > (kind === "thatch" ? 1.5 : floors) * S.storey, `${label}: top ${info.top}`);
    assert.ok(info.glow.every(Number.isFinite) && info.chimney.every(Number.isFinite), label);
    for (const [name, out] of [["near", outN], ["far", outF]]) {
      const b = new Box3();
      for (const g of [...out.toon, ...out.glass]) {
        const p = g.attributes.position.array;
        for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]), `${label} ${name}: not finite`);
        g.computeBoundingBox();
        b.union(g.boundingBox);
      }
      assert.ok(Math.abs(b.min.y) < 1e-5, `${label} ${name}: on the ground (${b.min.y})`);
      assert.ok(b.min.x >= -lot.w / 2 - 1e-6 && b.max.x <= lot.w / 2 + 1e-6, `${label} ${name}: within the lot's width`);
      // (jetties and the gable lean a little over the street in front; nothing past the back)
      assert.ok(b.min.z >= -lot.d / 2 - 0.004 && b.max.z <= lot.d / 2 + q * 0.45, `${label} ${name}: depth ${b.min.z.toFixed(4)}..${b.max.z.toFixed(4)}`);
      if (name === "near") assert.ok(Math.abs(b.max.y - info.top) < 0.002, `${label}: top ${info.top} vs ${b.max.y}`);
      assert.ok(out.glass.filter((g) => g.attributes.aLit.getX(0) >= 1).length >= (name === "near" ? floors : 1), `${label} ${name}: lit windows`);
      const white = out.toon.some((g) => { const c = g.attributes.color; return c.getX(0) > 0.84 && c.getY(0) > 0.88 && c.getZ(0) > 0.88; });
      if (name === "near" && snow) assert.ok(white, `${label}: snow on the roof`);
    }
    const n = Object.values(outN).flat().reduce((s, g) => s + tri(g), 0), f = Object.values(outF).flat().reduce((s, g) => s + tri(g), 0);
    assert.ok(f <= n * 0.3, `${label}: overview ${f} > 30 % of ${n}`);
    if (pi === 0 && !snow && variant === 0) near[`${kind}${floors}`] = n;
  }
  // light: a house of four storeys stays under the old one-storey house; each storey adds little
  for (const kind of ["gable", "merchant"]) {
    assert.ok(near[`${kind}4`] < 1400, `${kind}: ${near[`${kind}4`]} triangles at four storeys`);
    assert.ok((near[`${kind}4`] - near[`${kind}1`]) / 3 < 250, `${kind}: ${(near[`${kind}4`] - near[`${kind}1`]) / 3} a storey`);
  }
  // the kinds along a street: thatch for the small houses only, all three at two storeys
  for (let v = 0; v < 12; v++) assert.notEqual(houseKind({ floors: 3, variant: v }), "thatch");
  assert.deepEqual(new Set(Array.from({ length: 6 }, (_, v) => houseKind({ floors: 2, variant: v }))), new Set(HOUSE_KINDS));
  assert.ok(Array.from({ length: 4 }, (_, v) => houseKind({ floors: 1, variant: v })).includes("thatch"));
});

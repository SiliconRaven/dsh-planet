// The specialty buildings of 北欧木屋 / 地中海 / 蒸汽工坊 / 童话蘑菇屋 (works-north.js): each style has all
// six of its own, built as build.js builds them (toon + outline + glass) they stay within 1.5× the
// generic one's triangles and 1.4× its height, what stands below a person's height stays inside the
// generic one's footprint, windows light up at night, and every palette and a snowy island build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Color } from "three";
import { MAT } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { buildStation, workHelpers } from "../src/scene/stations.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_KINDS, WORK_LOOKS, workFor } from "../src/scene/workLooks.js";
import { NORTH_WORKS } from "../src/scene/works-north.js";
import { PALETTES } from "../src/shared/styles.js";

const LOOKS = ["nordic", "mediterranean", "steampunk", "mushroom"];
const PERSON = 36, TOL = 1.5;

/** a building alone, through workHelpers and the island kit (as build.js emits a station) */
function build(fn, look, { pal = PALETTES[look][0], snow = false } = {}) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), near = new Set();
  let inNear = false, lit = 0, smoke = 0;
  const emit = (g, hex, mat = MAT.plain, uv = null, opt = {}) => {
    g.scale(0.001, 0.001, 0.001);
    const part = kit.part(g, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) });
    if (inNear) near.add(part);
  };
  const glass = (g, hex, l) => { g.scale(0.001, 0.001, 0.001); if (l >= 1) lit++; kit.glassGeo(g, {}, hex, l); };
  const P = workHelpers(emit, glass, (...p) => { assert.ok(p.every(Number.isFinite)); smoke++; });
  const near0 = P.near;
  P.near = (f) => { inNear = true; try { near0(f); } finally { inNear = false; } };
  fn(P, { pal, snow, look });
  kit.flush();
  const box = () => ({ x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, top: -Infinity });
  const low = box(), nearLow = box(), all = box();
  const grow = (b, x, y, z) => { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); b.top = Math.max(b.top, y); };
  let finite = true;
  for (const g of [...out.toon, ...out.hull, ...out.glass]) {
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      const [x, y, z] = [a[i] * 1000, a[i + 1] * 1000, a[i + 2] * 1000];
      if (![x, y, z].every(Number.isFinite)) { finite = false; continue; }
      if (!out.toon.includes(g)) continue;
      if (near.has(g)) { if (y < PERSON) grow(nearLow, x, y, z); continue; }
      grow(all, x, y, z);
      if (y < PERSON) grow(low, x, y, z);
    }
  }
  const tris = [...out.toon, ...out.hull, ...out.glass].reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
  return { out, tris, low, nearLow, all, lit, smoke, finite };
}
const within = (b, ref) => b.x0 >= ref.x0 - TOL && b.x1 <= ref.x1 + TOL && b.z0 >= ref.z0 - TOL && b.z1 <= ref.z1 + TOL;
const fmt = (b) => `x ${b.x0.toFixed(1)}..${b.x1.toFixed(1)} z ${b.z0.toFixed(1)}..${b.z1.toFixed(1)}`;

test("the four styles have all six specialty buildings of their own", () => {
  for (const look of LOOKS) {
    assert.deepEqual(Object.keys(NORTH_WORKS[look]).sort(), [...WORK_KINDS].sort(), look);
    for (const kind of WORK_KINDS) {
      assert.equal(typeof WORK_LOOKS[look][kind], "function", `${look}/${kind}`);
      assert.equal(workFor(look, kind), WORK_LOOKS[look][kind]);
      assert.notEqual(workFor(look, kind), WORKS[kind]);
    }
  }
});

test("triangles within 1.5× the generic building's, height within 1.4×, every coordinate finite", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look), base = build(WORKS[kind], look);
    assert.ok(own.finite, `${look}/${kind} finite`);
    assert.ok(own.tris > 0.3 * base.tris, `${look}/${kind} builds something: ${own.tris}`);
    assert.ok(own.tris <= base.tris * 1.5, `${look}/${kind}: ${own.tris} > 1.5 × ${base.tris}`);
    assert.ok(own.all.top <= base.all.top * 1.4, `${look}/${kind} height ${own.all.top.toFixed(1)} > 1.4 × ${base.all.top.toFixed(1)}`);
    assert.ok(own.all.top >= base.all.top * 0.45, `${look}/${kind} keeps some of the generic's height`);
  }
});

test("below a person's height: inside the generic footprint; the worker's own things only where the generic has them", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look), base = build(WORKS[kind], look);
    assert.ok(within(own.low, base.low), `${look}/${kind} footprint ${fmt(own.low)} vs ${fmt(base.low)}`);
    if (Number.isFinite(own.nearLow.x0)) {
      assert.ok(Number.isFinite(base.nearLow.x0), `${look}/${kind}: near pieces where the generic has none`);
      assert.ok(within(own.nearLow, base.nearLow), `${look}/${kind} near ${fmt(own.nearLow)} vs ${fmt(base.nearLow)}`);
    }
    // nothing hangs below the ground
    for (const g of own.out.toon) for (let i = 1; i < g.attributes.position.array.length; i += 3) assert.ok(g.attributes.position.array[i] > -0.0006, `${look}/${kind} below ground`);
  }
});

test("windows and lamps light up at night; chimneys smoke where the building has one", () => {
  const smokes = { nordic: ["engine", "library", "radioHut", "guild"], mediterranean: ["yard", "engine"], steampunk: ["yard", "engine", "library", "guild"], mushroom: ["yard", "engine", "guild"] };
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look);
    assert.ok(own.lit >= 2, `${look}/${kind} lit glass: ${own.lit}`);
    assert.equal(own.smoke > 0, smokes[look].includes(kind), `${look}/${kind} smoke ${own.smoke}`);
  }
});

test("every palette, no palette and a snowy island build; the palette shows and snow whitens the roofs", () => {
  const snowC = new Color(0xf4f8fd);
  const colours = (r) => {
    let sum = 0, white = 0;
    for (const g of r.out.toon) {
      const c = g.attributes.color.array;
      for (let i = 0; i < c.length; i += 3) {
        sum += c[i] * 3 + c[i + 1] * 5 + c[i + 2] * 7;
        if (Math.abs(c[i] - snowC.r) + Math.abs(c[i + 1] - snowC.g) + Math.abs(c[i + 2] - snowC.b) < 0.01) white++;
      }
    }
    return { sum, white };
  };
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const fn = WORK_LOOKS[look][kind], sums = new Set();
    for (const pal of PALETTES[look]) for (const snow of [false, true]) {
      const r = build(fn, look, { pal, snow });
      assert.ok(r.finite && r.tris > 0, `${look}/${kind}/${pal.name}${snow ? "/snow" : ""}`);
      if (!snow) sums.add(colours(r).sum.toFixed(3));
    }
    assert.equal(sums.size, PALETTES[look].length, `${look}/${kind}: each palette its own colours`);
    assert.ok(build(fn, look, { pal: {} }).tris > 0, `${look}/${kind} with no palette`);
    const dry = colours(build(fn, look)), white = colours(build(fn, look, { snow: true }));
    assert.ok(white.white >= dry.white + 20, `${look}/${kind} snow: ${white.white} vs ${dry.white}`);
  }
});

test("a whole station builds in each style: the machine or telescope in front, the building behind", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    let parts = 0, glass = 0, behind = 0;
    const emit = (g) => { parts++; g.computeBoundingBox(); if (g.boundingBox.max.z < -0.012) behind++; g.dispose(); };
    buildStation(emit, { kind, x: 0, z: 0, yaw: 0 }, 0, false, { look, pal: PALETTES[look][1], glass: (g) => { glass++; g.dispose(); }, smoke: () => {} });
    assert.ok(parts > 40 && glass > 0 && behind > 20, `${look}/${kind}: ${parts} parts, ${glass} glass, ${behind} behind`);
  }
});

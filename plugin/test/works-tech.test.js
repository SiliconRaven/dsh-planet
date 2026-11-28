// Cyberpunk, outpost and research islands build their own six specialty buildings (works-tech.js through
// workLooks.js). Each stays within 1.5× the generic building's triangles and 1.4× its height, keeps what
// stands below head height inside the generic one's footprint (what the planner reserved, ±1.5 mm),
// leaves the workers' slots and the station in front of them clear, has windows that light at night,
// and builds with every palette of its style and on snow.
// (From afar an island draws every specialty building as the same block in build.js, whatever the
// style: there is no per-style overview model to budget.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { Color, Matrix4 } from "three";
import { MAT } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { buildStation, STATION_DEFS, WORK_K, workHelpers } from "../src/scene/stations.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_KINDS, WORK_LOOKS, workFor } from "../src/scene/workLooks.js";
import { cyberpunkWorks, outpostWorks, researchWorks } from "../src/scene/works-tech.js";
import { PALETTES } from "../src/shared/styles.js";

const LOOKS = { cyberpunk: cyberpunkWorks, outpost: outpostWorks, research: researchWorks };
const HEAD = 36, TOL = 1.5, SNOW = new Color(0xf4f8fd);
const MM = new Matrix4().makeScale(.001, .001, .001);

/** Build one specialty building alone, as build.js emits it (outlines included), in millimetres. */
function build(fn, pal, snow = false, look) {
  const out = { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out), near = new Set();
  let inNear = false;
  const toon = (g, hex, mat = MAT.plain, uv = null, opt = {}) => {
    if (inNear) near.add(g);
    kit.part(g.applyMatrix4(MM), hex, mat, uv, { ink: hex, w: .8, minHull: .008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) });
  };
  const glass = (g, hex, lit = 1) => {
    if (inNear) near.add(g);
    kit.glassGeo(g.applyMatrix4(MM), {}, hex, lit);
  };
  const P = workHelpers(toon, glass, () => {}, WORK_K);
  const near0 = P.near;
  P.near = (f) => near0(() => { inNear = true; try { f(); } finally { inNear = false; } });
  fn(P, { pal, snow, look });
  kit.flush();
  const tris = [...out.toon, ...out.hull, ...out.glass].reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
  return { out, near, tris };
}

/** Each triangle of the toon and glass parts in mm, clipped to below head height: (x, z) of what remains. */
function* lowPoints(geos) {
  for (const g of geos) {
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
    for (let t = 0; t < n; t += 3) {
      const v = [0, 1, 2].map((k) => { const i = idx ? idx.getX(t + k) : t + k; return [p.getX(i) * 1000, p.getY(i) * 1000, p.getZ(i) * 1000]; });
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        if (a[1] <= HEAD) yield [a[0], a[2]];
        if ((a[1] - HEAD) * (b[1] - HEAD) < 0) { const s = (HEAD - a[1]) / (b[1] - a[1]); yield [a[0] + s * (b[0] - a[0]), a[2] + s * (b[2] - a[2])]; }
      }
    }
  }
}
function footprint(geos) {
  const f = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const [x, z] of lowPoints(geos)) { f.x0 = Math.min(f.x0, x); f.x1 = Math.max(f.x1, x); f.z0 = Math.min(f.z0, z); f.z1 = Math.max(f.z1, z); }
  return f;
}
const topOf = (geos) => geos.reduce((m, g) => { g.computeBoundingBox(); return Math.max(m, g.boundingBox.max.y * 1000); }, 0);
const dispose = (b) => { for (const g of [...b.out.toon, ...b.out.hull, ...b.out.glass]) g.dispose(); };

const generic = Object.fromEntries(WORK_KINDS.map((kind) => {
  const b = build(WORKS[kind], PALETTES.cottage[0]);
  const r = { tris: b.tris, foot: footprint([...b.out.toon, ...b.out.glass]), top: topOf([...b.out.toon, ...b.out.glass]) };
  dispose(b);
  return [kind, r];
}));

test("cyberpunk, outpost and research have all six specialty buildings of their own", () => {
  for (const [look, table] of Object.entries(LOOKS)) {
    assert.equal(WORK_LOOKS[look], table, `${look} is registered in workLooks.js`);
    for (const kind of WORK_KINDS) {
      assert.equal(typeof table[kind], "function", `${look}/${kind}`);
      assert.equal(workFor(look, kind), table[kind]);
      assert.notEqual(table[kind], WORKS[kind]);
    }
  }
});

test("within 1.5× the generic triangles and 1.4× its height; what stands below head height stays in its footprint", () => {
  for (const [look, table] of Object.entries(LOOKS)) for (const kind of WORK_KINDS) {
    const b = build(table[kind], PALETTES[look][0], false, look), g = generic[kind], name = `${look}/${kind}`;
    assert.ok(b.tris > 0, name);
    assert.ok(b.tris <= g.tris * 1.5, `${name}: ${b.tris} triangles > 1.5 × ${g.tris}`);
    const geos = [...b.out.toon, ...b.out.glass];
    for (const geo of geos) for (const v of geo.attributes.position.array) assert.ok(Number.isFinite(v), `${name}: finite coordinates`);
    const top = topOf(geos);
    assert.ok(top <= g.top * 1.4, `${name}: ${top.toFixed(1)} mm tall > 1.4 × ${g.top.toFixed(1)}`);
    assert.ok(top >= g.top * .6, `${name}: ${top.toFixed(1)} mm, much lower than the generic ${g.top.toFixed(1)}`);
    const f = footprint(geos);
    assert.ok(f.x0 >= g.foot.x0 - TOL && f.x1 <= g.foot.x1 + TOL, `${name}: below head height x ${f.x0.toFixed(1)}..${f.x1.toFixed(1)} outside ${g.foot.x0.toFixed(1)}..${g.foot.x1.toFixed(1)}`);
    assert.ok(f.z0 >= g.foot.z0 - TOL && f.z1 <= g.foot.z1 + TOL, `${name}: below head height z ${f.z0.toFixed(1)}..${f.z1.toFixed(1)} outside ${g.foot.z0.toFixed(1)}..${g.foot.z1.toFixed(1)}`);
    let ground = Infinity;
    for (const geo of geos) { geo.computeBoundingBox(); ground = Math.min(ground, geo.boundingBox.min.y * 1000); }
    assert.ok(Math.abs(ground) < .5, `${name} stands on the ground (${ground})`);
    dispose(b);
  }
});

test("the workers' slots and the station in front of them stay clear below head height", () => {
  // (no closer to a worker than the generic building comes, and a body radius and 3 mm where it leaves that)
  const BODY = 9, GAP = 3;
  const nearest = (b, slots) => {
    let d = Infinity;
    for (const [x, z] of lowPoints([...b.out.toon, ...b.out.glass].filter((g) => !b.near.has(g)))) for (const [sx, sz] of slots) d = Math.min(d, Math.hypot(x - sx, z - sz));
    return d;
  };
  for (const kind of WORK_KINDS) {
    const def = STATION_DEFS[kind], base = build(WORKS[kind], PALETTES.cottage[0]);
    const need = Math.min(BODY + GAP, nearest(base, def.slots) - .25);
    dispose(base);
    assert.ok(need > BODY, `generic ${kind} leaves its workers room`);
    for (const [look, table] of Object.entries(LOOKS)) {
      const b = build(table[kind], PALETTES[look][0], false, look), name = `${look}/${kind}`;
      const d = nearest(b, def.slots);
      assert.ok(d >= need, `${name}: ${d.toFixed(1)} mm from a worker (needs ${need.toFixed(1)})`);
      // (the station's own front blocks — the machine, the telescope, what the pose reaches for — not the building's grown circles)
      for (const [x, z] of lowPoints([...b.out.toon, ...b.out.glass].filter((g) => !b.near.has(g)))) {
        for (const [bx, bz, br] of def.blocks.filter(([, bz2]) => bz2 > 0)) assert.ok(Math.hypot(x - bx, z - bz) >= br, `${name}: (${x.toFixed(1)}, ${z.toFixed(1)}) inside the station block at (${bx}, ${bz})`);
      }
      dispose(b);
    }
  }
});

test("windows light at night; cyberpunk's signs are neon", () => {
  for (const [look, table] of Object.entries(LOOKS)) for (const kind of WORK_KINDS) {
    const b = build(table[kind], PALETTES[look][0], false, look), name = `${look}/${kind}`;
    const lits = new Set(b.out.glass.map((g) => g.attributes.aLit.getX(0)));
    assert.ok(lits.has(1), `${name} has a window lit at night`);
    if (look === "cyberpunk") assert.ok(lits.has(4), `${name} has neon`);
    dispose(b);
  }
});

test("every palette of the style and snow build; the palette shows and snow whitens the tops", () => {
  const colours = (b) => {
    const set = new Set();
    for (const g of b.out.toon) {
      const c = g.attributes.color;
      for (let i = 0; i < c.count; i += 3) set.add(`${c.getX(i).toFixed(3)},${c.getY(i).toFixed(3)},${c.getZ(i).toFixed(3)}`);
    }
    return set;
  };
  const snowy = (b) => b.out.toon.some((g) => {
    const c = g.attributes.color, p = g.attributes.position;
    for (let i = 0; i < c.count; i++) if (Math.abs(c.getX(i) - SNOW.r) + Math.abs(c.getY(i) - SNOW.g) + Math.abs(c.getZ(i) - SNOW.b) < .01 && p.getY(i) > .012) return true;
    return false;
  });
  for (const [look, table] of Object.entries(LOOKS)) for (const kind of WORK_KINDS) {
    const name = `${look}/${kind}`, sets = [];
    for (const pal of PALETTES[look]) for (const snow of [false, true]) {
      const b = build(table[kind], pal, snow, look);
      assert.ok(b.tris > 0, `${name} ${pal.name}${snow ? " snow" : ""}`);
      for (const g of [...b.out.toon, ...b.out.glass]) for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v), `${name} ${pal.name} finite`);
      assert.equal(snowy(b), snow, `${name} ${pal.name}: ${snow ? "snow on its tops" : "no snow"}`);
      if (!snow) sets.push([...colours(b)].sort().join(";"));
      dispose(b);
    }
    assert.equal(new Set(sets).size, sets.length, `${name}: each palette looks different`);
    // (and an island without a palette still builds)
    dispose(build(table[kind], {}, false, look));
  }
});

test("on an island: the station builds the styled building, and the styled machine or telescope in front", () => {
  for (const look of Object.keys(LOOKS)) for (const kind of WORK_KINDS) {
    const parts = [];
    const emit = (g) => parts.push(g);
    buildStation(emit, { kind, x: 0, z: 0, yaw: 0 }, 0, false, { look, pal: PALETTES[look][1], glass: emit, smoke: () => {} });
    assert.ok(parts.length > 20, `${look}/${kind}`);
    for (const g of parts) g.dispose();
  }
});

// 欧式小屋, 中世纪, 和风町屋 and 新中式 build the six specialty works in their own look (works-village.js via
// workLooks.js), not the generic brick hall and lattice mast of works.js. Each one stays within 1.5× the
// generic one's triangles and 1.4× its height, below head height inside the generic one's outline and
// clear of the workers and of the machine / telescope in front of them, has glass that lights at night,
// smokes where it has a chimney or a fire, and builds with every palette of its style and on snow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Color, Vector3 } from "three";
import { MAT } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { STATION_DEFS, WORK_K, buildStation, workHelpers } from "../src/scene/stations.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_KINDS, WORK_LOOKS, workFor } from "../src/scene/workLooks.js";
import { VILLAGE_WORKS } from "../src/scene/works-village.js";
import { SNOW } from "../src/scene/village-kit.js";
import { PALETTES } from "../src/shared/styles.js";

const LOOKS = ["cottage", "medieval", "wafu", "chinese"];
const PERSON = 36, BODY = 9, FLOOR = 1.6; // mm: head height, a worker's body radius, floor-level things (cushions)
const SMOKES = { cottage: ["engine", "library", "observatory", "radioHut"], medieval: ["engine", "radioHut"], wafu: ["engine"], chinese: ["engine", "radioHut"] };

/** The building alone, as stations.js grows it, through the island build's emitters (outlines too). */
function build(fn, look, { pal = PALETTES[look][0], snow = false } = {}) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), smoke = [];
  const toon = (g, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(g.scale(0.001, 0.001, 0.001), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) });
  const glass = (g, hex, lit = 1) => kit.glassGeo(g.scale(0.001, 0.001, 0.001), {}, hex, lit);
  fn(workHelpers(toon, glass, (x, y, z) => smoke.push([x, y, z]), WORK_K), { pal, snow, look });
  kit.flush();
  const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  let tris = 0;
  for (const g of [...out.toon, ...out.hull, ...out.glass]) tris += tri(g);
  // every vertex in millimetres; the box of all of it and of what is below head height
  const verts = [], box = new Box3(), low = new Box3(), v = new Vector3();
  for (const g of [...out.toon, ...out.glass]) {
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      v.set(a[i], a[i + 1], a[i + 2]).multiplyScalar(1000);
      verts.push(v.toArray());
      box.expandByPoint(v);
      if (v.y <= PERSON) low.expandByPoint(v);
    }
  }
  return { out, tris, verts, box, low, smoke };
}
const dispose = (r) => { for (const list of Object.values(r.out)) for (const g of list) g.dispose(); };

test("the four village styles define all six works themselves", () => {
  for (const look of LOOKS) {
    assert.equal(WORK_LOOKS[look], VILLAGE_WORKS[look], `${look} registered`);
    for (const kind of WORK_KINDS) {
      assert.equal(typeof WORK_LOOKS[look][kind], "function", `${look}/${kind}`);
      assert.equal(workFor(look, kind), WORK_LOOKS[look][kind]);
      assert.notEqual(workFor(look, kind), WORKS[kind], `${look}/${kind} is its own`);
    }
  }
});

test("within 1.5× the generic triangles and 1.4× its height; finite, on the ground", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look), gen = build(WORKS[kind], look);
    assert.ok(own.tris > 200, `${look}/${kind} builds something`);
    assert.ok(own.tris <= gen.tris * 1.5, `${look}/${kind}: ${own.tris} > 1.5 × ${gen.tris}`);
    assert.ok(own.box.max.y <= gen.box.max.y * 1.4, `${look}/${kind}: ${own.box.max.y.toFixed(1)} mm > 1.4 × ${gen.box.max.y.toFixed(1)}`);
    assert.ok(own.box.max.y >= gen.box.max.y * 0.4, `${look}/${kind}: about the generic one's size`);
    assert.ok(own.verts.every((p) => p.every(Number.isFinite)), `${look}/${kind} finite`);
    assert.ok(own.box.min.y > -0.6 && own.box.min.y < 0.6, `${look}/${kind} stands on the ground (${own.box.min.y.toFixed(2)})`);
    dispose(own); dispose(gen);
  }
});

test("below head height: inside the generic outline, clear of the workers and of what stands in front", () => {
  const tol = 1.5;
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look), gen = build(WORKS[kind], look), g = gen.low;
    const def = STATION_DEFS[kind], front = def.blocks.filter(([, bz]) => bz > 0);
    for (const [x, y, z] of own.verts) {
      if (y > PERSON) continue;
      assert.ok(x >= g.min.x - tol && x <= g.max.x + tol && z >= g.min.z - tol && z <= g.max.z + tol,
        `${look}/${kind}: (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) outside the generic outline x ${g.min.x.toFixed(1)}…${g.max.x.toFixed(1)} z ${g.min.z.toFixed(1)}…${g.max.z.toFixed(1)}`);
      if (y <= FLOOR) continue;
      for (const [sx, sz] of def.slots) assert.ok(Math.hypot(x - sx, z - sz) >= BODY + 0.5, `${look}/${kind}: (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) in the worker at ${sx}, ${sz}`);
      for (const [bx, bz, br] of front) assert.ok(Math.hypot(x - bx, z - bz) >= br, `${look}/${kind}: (${x.toFixed(1)}, ${z.toFixed(1)}) on the station's front block at ${bx}, ${bz}`);
    }
    dispose(own); dispose(gen);
  }
});

test("glass that lights at night, smoke where there is a chimney or a fire", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const own = build(WORK_LOOKS[look][kind], look);
    const lit = own.out.glass.filter((g) => g.attributes.aLit?.array.some((a) => a >= 1));
    assert.ok(lit.length >= 2, `${look}/${kind}: windows or lamps that light (${lit.length})`);
    assert.ok(own.smoke.every((p) => p.every(Number.isFinite) && p[1] > 20), `${look}/${kind}: smoke above the roofs`);
    assert.equal(own.smoke.length > 0, SMOKES[look].includes(kind), `${look}/${kind}: smokes ${own.smoke.length}`);
    dispose(own);
  }
});

test("every palette builds (string colours from paletteOf), its roof colour used; snow whitens the roofs", () => {
  const has = (r, hex) => {
    const c = new Color(hex);
    return r.out.toon.some((g) => { const a = g.attributes.color.array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - c.r) + Math.abs(a[i + 1] - c.g) + Math.abs(a[i + 2] - c.b) < 1e-3) return true; return false; });
  };
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    for (const pal of PALETTES[look]) {
      const r = build(WORK_LOOKS[look][kind], look, { pal });
      assert.ok(r.tris > 200 && r.verts.every((p) => p.every(Number.isFinite)), `${look}/${kind}/${pal.name}`);
      assert.ok(has(r, pal.roof) || has(r, pal.wall), `${look}/${kind}/${pal.name}: the palette shows`);
      dispose(r);
    }
    const day = build(WORK_LOOKS[look][kind], look), snowy = build(WORK_LOOKS[look][kind], look, { snow: true });
    assert.ok(!has(day, SNOW) && has(snowy, SNOW), `${look}/${kind}: snow on the roofs`);
    dispose(day); dispose(snowy);
    // (no palette at all, as a toon-only caller passes: the style's first one)
    const bare = build(WORK_LOOKS[look][kind], look, { pal: {} });
    assert.ok(bare.tris > 200, `${look}/${kind} without a palette`);
    dispose(bare);
  }
});

test("the island's station builds them, with the style's machine and telescope in front", () => {
  for (const look of LOOKS) for (const kind of WORK_KINDS) {
    const parts = [];
    const emit = (g) => { parts.push(g.attributes.position.count); g.dispose(); };
    buildStation(emit, { kind, x: 0.1, z: -0.05, yaw: 0.7 }, 0.02, false, { look, pal: PALETTES[look][1], glass: emit, smoke: () => {} });
    const generic = [];
    buildStation((g) => { generic.push(g.attributes.position.count); g.dispose(); }, { kind, x: 0.1, z: -0.05, yaw: 0.7 }, 0.02, false, { pal: PALETTES[look][1], glass: (g) => g.dispose() });
    assert.ok(parts.length > 30, `${look}/${kind} built through buildStation`);
    assert.notDeepEqual(parts, generic, `${look}/${kind} is not the generic one`);
  }
});

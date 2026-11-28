// The cyberpunk kit (scene/cyber-kit.js, scene/cyber-fillers.js): the home towers at 1–16 storeys in
// every kind, palette and the snow, their overview models, the door, the light, the triangle budget;
// the new shops and the landmark spire in the style's pool.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3, Color } from "three";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { TOWER_KINDS, cyberLotSize, dim, neonSet, neonStyle, towerKind, towerPlan } from "../src/scene/cyber-kit.js";
import { FILLERS } from "../src/scene/fillers.js";
import { FILLER_IDS } from "../src/scene/registryIds.js";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { workHelpers } from "../src/scene/stations.js";
import { PALETTES } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";

const S = makeScale(), q = S.person;
const FLOORS = Array.from({ length: 16 }, (_, i) => i + 1);
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
// the old tower (before the kit), triangles at f storeys: near (toon + outlines + glass), overview
const OLD_NEAR = (f) => 718 + 508 * (f - 1), OLD_FAR = (f) => 286 + 120 * (f - 1);

function build(floors, { kind, pal = PALETTES.cyberpunk[0], snow = false, variant = 0, lot = homeSize(S, "cyberpunk", floors, "cyberpunk") } = {}) {
  const h = { floors, pal, rnd: mulberry32(5), w: lot.w, d: lot.d, snow, look: "cyberpunk", variant, tower: kind };
  const near = { toon: [], hull: [], glass: [] }, far = { toon: [], glass: [] };
  const kit = makeKit(near), lowKit = makeKit(far);
  const info = HOUSE_STYLES.cyberpunk(kit, S, h);
  kit.flush();
  LOW_HOMES.cyberpunk(lowKit, S, { w: lot.w, d: lot.d, floors, snow, variant, tower: kind }, pal, info.top);
  lowKit.flush();
  const count = (o) => Object.values(o).flat().reduce((n, g) => n + tri(g), 0);
  return { h, info, near, far, nearTris: count(near), farTris: count(far) };
}

function bounds(list) {
  const b = new Box3();
  for (const g of list) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]), "a coordinate is not finite");
    g.computeBoundingBox();
    b.union(g.boundingBox);
  }
  return b;
}

const lits = (out) => out.glass.map((g) => g.attributes.aLit.getX(0));
const glassColours = (out, lit) => new Set(out.glass.filter((g) => g.attributes.aLit.getX(0) === lit).map((g) => {
  const c = g.attributes.color;
  return new Color(c.getX(0), c.getY(0), c.getZ(0)).getHexString();
}));

test("every kind builds at 1–16 storeys: finite, on the ground, in its lot, as tall as its storeys", () => {
  for (const kind of TOWER_KINDS) for (const floors of FLOORS) {
    const r = build(floors, { kind, variant: floors });
    const label = `${kind} ${floors}`;
    for (const [name, out] of [["near", r.near], ["far", r.far]]) {
      const b = bounds([...out.toon, ...out.glass]);
      assert.ok(Math.abs(b.min.y) < 1e-6, `${label} ${name}: stands on the ground (${b.min.y})`);
      assert.ok(b.max.x <= r.h.w / 2 + 1e-6 && b.min.x >= -r.h.w / 2 - 1e-6, `${label} ${name}: within the lot's width`);
      // (the canopy and a blade sign reach a little over the pavement in front, nothing past the back)
      assert.ok(b.min.z >= -r.h.d / 2 - 1e-6 && b.max.z <= r.h.d / 2 + q * 0.45, `${label} ${name}: depth ${b.min.z.toFixed(4)}..${b.max.z.toFixed(4)}`);
      assert.ok(b.max.y >= floors * S.storey - 1e-6, `${label} ${name}: as tall as its storeys`);
    }
    assert.ok(r.info.top >= floors * S.storey && r.info.top < floors * S.storey + q * 3.2, `${label}: top ${r.info.top}`);
    assert.equal(r.info.chimney, null);
    assert.ok(r.info.glow.every(Number.isFinite), `${label}: a light point`);
  }
});

test("the door: in the middle of the front wall, on the lot's front line, big enough to walk in", () => {
  for (const kind of TOWER_KINDS) for (const floors of [1, 2, 4, 8, 16]) for (const lot of [homeSize(S, "cyberpunk", floors, "cyberpunk"), cyberLotSize(S, floors)]) {
    const { info, h } = build(floors, { kind, lot });
    assert.ok(info.door.z >= h.d / 2 && info.door.z - h.d / 2 < 0.004, `${kind} ${floors}: door at ${info.door.z} for a front at ${h.d / 2}`);
    assert.ok(info.door.w >= S.door.w - 1e-9 && info.door.h >= 1.25 * q - 1e-9, `${kind} ${floors}: door ${info.door.w} × ${info.door.h}`);
    assert.ok(info.top > S.door.h);
  }
});

test("the triangle budget: near ≤ 1.5 × the old tower, a little more a storey, the overview ≤ 1.5 × the old", () => {
  for (const kind of TOWER_KINDS) {
    const at = {};
    for (const floors of FLOORS) {
      const r = build(floors, { kind });
      at[floors] = r;
      assert.ok(r.nearTris <= 1.5 * OLD_NEAR(floors), `${kind} ${floors}: near ${r.nearTris} > 1.5 × ${OLD_NEAR(floors)}`);
      assert.ok(r.farTris <= 1.5 * OLD_FAR(floors), `${kind} ${floors}: far ${r.farTris} > 1.5 × ${OLD_FAR(floors)}`);
      assert.ok(r.farTris * 1.4 < r.nearTris, `${kind} ${floors}: the overview ${r.farTris} is not lighter than ${r.nearTris}`);
    }
    // (each storey above eight costs well under a fifth of the old tower's 508)
    const perStorey = (at[16].nearTris - at[8].nearTris) / 8;
    assert.ok(perStorey < 100, `${kind}: ${perStorey} triangles a storey`);
    assert.ok((at[16].farTris - at[8].farTris) / 8 < 30, `${kind}: overview a storey`);
  }
});

test("night: window bands that light up; thin, sparse neon whose colour takes turns from house to house", () => {
  /** the thin lit lines up a tower: as tall as a few storeys, thinner than a tenth of a person */
  const uprights = (out) => out.glass.filter((g) => {
    g.computeBoundingBox();
    const s = g.boundingBox.max.clone().sub(g.boundingBox.min);
    return g.attributes.aLit.getX(0) === 4 && s.y > S.storey * 0.9 && s.x < q * 0.1 && s.z < q * 0.1;
  });
  const hexOf = (c) => new Color(c).getHexString();
  for (const [pi, pal] of PALETTES.cyberpunk.entries()) for (const kind of TOWER_KINDS) for (const floors of [1, 6, 16]) {
    const set = neonSet(pal.accent);
    let bare = 0;
    for (const variant of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const r = build(floors, { kind, pal, variant });
      const N = neonStyle({ variant }, set), mine = hexOf(N.color);
      for (const [name, out] of [["near", r.near], ["far", r.far]]) {
        const L = lits(out);
        assert.ok(L.filter((x) => x === 1 || x === 2).length >= floors / 2, `${kind} ${floors} ${name}: warm windows`);
        assert.ok(L.filter((x) => x === 4).length >= 4, `${kind} ${floors} ${name}: light strips and neon`);
        assert.ok(L.includes(5), `${kind} ${floors} ${name}: a blinking beacon`);
        assert.ok(glassColours(out, 4).has(mine), `${kind} ${floors} ${name}: the house's neon ${mine}`);
      }
      // up the street corners: none, one or two a tower block, never the four
      const up = uprights(r.near).length, blocks = towerPlan(S, { ...r.h, pal }).blocks.length;
      if (floors > 1) assert.ok(up <= 2 * blocks, `${kind} ${floors} v${variant}: ${up} upright neon lines`);
      if (floors > 1 && N.corners === 0) assert.equal(up, 0, `${kind} ${floors} v${variant}: no upright neon`);
      if (N.corners === 0) bare++;
      // (neighbours: the next house takes the next colour)
      assert.notEqual(hexOf(neonStyle({ variant: variant + 1 }, set).color), mine);
    }
    assert.ok(bare >= 3 && bare <= 5, `${kind} ${floors}: ${bare} of 10 towers with no upright neon`);
    // the set: the palette's accent first, three or four colours, dimmed below their full light
    assert.equal(set[0], dim(pal.accent));
    assert.ok(set.length >= 3 && set.length <= 4 && new Set(set).size === set.length, `palette ${pi}`);
  }
  // four palettes, four different sets of neon
  assert.equal(new Set(PALETTES.cyberpunk.map((pal) => neonSet(pal.accent).join())).size, 4);
  // the planner can pick the colour (h.neon) to keep neighbours apart
  const lot = homeSize(S, "cyberpunk", 6, "cyberpunk"), pal = PALETTES.cyberpunk[2];
  for (const neon of [0, 1, 2]) {
    const out = { toon: [], glass: [] }, kit = makeKit(out);
    HOUSE_STYLES.cyberpunk(kit, S, { floors: 6, pal, w: lot.w, d: lot.d, variant: 5, neon, tower: "chamfer" });
    kit.flush();
    assert.ok(glassColours(out, 4).has(hexOf(neonSet(pal.accent)[neon])));
  }
});

test("window bands: three thin strips a storey up the tower, long rather than square", () => {
  const r = build(10, { kind: "slab" });
  const strips = r.near.glass.filter((g) => {
    g.computeBoundingBox();
    const s = g.boundingBox.max.clone().sub(g.boundingBox.min), L = g.attributes.aLit.getX(0);
    return L !== 5 && s.y < S.storey * 0.2 && s.y > S.storey * 0.08 && Math.max(s.x, s.z) > s.y * 3;
  });
  const P = towerPlan(S, { ...r.h, pal: PALETTES.cyberpunk[0] }), b = P.blocks[0];
  const rows = new Set(strips.filter((g) => g.boundingBox.min.y > b.y0).map((g) => Math.round(g.boundingBox.min.y * 1e4)));
  assert.equal(rows.size, b.n * 3, `${rows.size} rows of window bands on ${b.n} storeys`);
});

test("every palette and the snow build; the snow lies on the roofs", () => {
  for (const pal of PALETTES.cyberpunk) for (const snow of [false, true]) for (const kind of TOWER_KINDS) {
    const r = build(5, { kind, pal, snow });
    assert.ok(r.nearTris > 200 && r.farTris > 60);
    const white = r.near.toon.some((g) => { const c = g.attributes.color; return c.getX(0) > 0.65 && c.getY(0) > 0.7 && c.getZ(0) > 0.75; });
    assert.equal(white, snow, `${kind}: snow on a roof only in the snow`);
  }
});

test("kinds: h.tower picks one, else neighbours differ; the plan keeps the tower inside the podium", () => {
  for (const kind of TOWER_KINDS) assert.equal(towerKind({ tower: kind, variant: 3 }), kind);
  const pal = PALETTES.cyberpunk[0];
  const seen = new Set([0, 1, 2, 3].map((variant) => towerKind({ variant, pal })));
  assert.equal(seen.size, 4, "four houses in a row, four kinds");
  // (build.js hands the overview the palette apart from h: it still builds the model's kind)
  for (const p of PALETTES.cyberpunk) for (const variant of [0, 1, 2, 3, 7]) {
    const lot = homeSize(S, "cyberpunk", 6, "cyberpunk"), h = { floors: 6, pal: p, w: lot.w, d: lot.d, snow: false, variant };
    const near = { toon: [], hull: [], glass: [] }, far = { toon: [], glass: [] };
    const info = HOUSE_STYLES.cyberpunk(makeKit(near), S, h);
    const low = LOW_HOMES.cyberpunk(makeKit(far), S, { w: lot.w, d: lot.d, floors: 6, snow: false, variant }, p, info.top);
    assert.equal(info.kind, towerKind(h));
    assert.equal(low.kind, info.kind, `variant ${variant}: the overview is the model's kind`);
    assert.ok(Math.abs(low.top - info.top) < q * 0.05, `variant ${variant}: the overview's top is the model's`);
  }
  for (const kind of TOWER_KINDS) for (const floors of FLOORS) {
    const lot = homeSize(S, "cyberpunk", floors, "cyberpunk");
    const P = towerPlan(S, { floors, w: lot.w, d: lot.d, tower: kind, pal });
    const storeys = P.blocks.reduce((m, b) => Math.max(m, b.f0 + b.n), P.pf);
    assert.equal(storeys, floors, `${kind} ${floors}: storeys`);
    for (const b of P.blocks) {
      assert.ok(Math.abs(b.x) + b.w / 2 <= P.podium.w / 2 + 1e-9, `${kind} ${floors}: a block over the podium's side`);
      assert.ok(b.z + b.d / 2 <= P.front + 1e-9 && b.z - b.d / 2 >= P.podium.z - P.podium.d / 2 - 1e-9, `${kind} ${floors}: a block over the podium's front or back`);
    }
    // (slim: above eight storeys a tower block is at least three times as tall as it is wide)
    if (floors >= 9 && kind !== "setback") for (const b of P.blocks.filter((x) => x.role !== "twin")) assert.ok(b.n * S.storey > 3 * Math.min(b.w, b.d), `${kind} ${floors}: slim`);
    if (kind === "twin" && floors >= 5) assert.ok(P.bridge, `twin ${floors}: a skybridge`);
  }
  // the recommended footprint grows slower than homeSize's and still fits the door and shop fronts
  for (const f of FLOORS) {
    const a = cyberLotSize(S, f), b = homeSize(S, "cyberpunk", f, "cyberpunk");
    assert.ok(a.w <= b.w + 1e-9 && a.d <= b.d + 1e-9 && a.w >= S.door.w * 2);
  }
});

test("the new shops and the landmark spire: in the pool, the registry and named, on the right levels", () => {
  const pool = FILLERS.cyberpunk, by = (id) => pool.find((f) => f.id === id);
  for (const [id, level, zone] of [["neonArcadeShops", 2, "commercial"], ["cornerScreenMall", 4, "commercial"], ["beaconSpire", 6, "core"]]) {
    const f = by(id);
    assert.ok(f, id);
    assert.equal(f.minLevel, level, id);
    assert.equal(f.zone, zone, id);
    assert.ok(FILLER_IDS.cyberpunk.includes(id) && FILLER_NAMES[id], id);
  }
  const spire = by("beaconSpire");
  assert.ok(spire.landmark && typeof spire.buildLow === "function");
  assert.equal(Math.max(...pool.map((f) => f.h)), spire.h, "the tallest of the style's buildings");
  // its overview: lighter, the same height, the neon and the beacon kept
  const run = (fn) => {
    let tris = 0;
    const box = new Box3(), lit = new Set();
    const put = (g) => { g.computeBoundingBox(); box.union(g.boundingBox); tris += tri(g); };
    const glass = (g, hex, l) => { put(g); lit.add(l); };
    fn(workHelpers(put, glass, () => {}, 1), { pal: PALETTES.cyberpunk[1], rnd: mulberry32(2), snow: false, level: 6, variant: 0 });
    return { tris, box, lit };
  };
  const near = run(spire.build), far = run(spire.buildLow);
  assert.ok(far.tris * 1.6 < near.tris, `${far.tris} vs ${near.tris}`);
  assert.ok(Math.abs(far.box.max.y - near.box.max.y) < 1);
  assert.ok(far.lit.has(4) && far.lit.has(5) && near.lit.has(5));
});

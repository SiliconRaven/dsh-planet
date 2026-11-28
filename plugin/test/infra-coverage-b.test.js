// Mediterranean, steampunk and mushroom islands build every level unlock in their own look (infra.js):
// all twelve kinds are their own (or deliberately none), the plaza's must-haves exist, and each model's
// near and far versions stay within 1.5× the default's triangles and inside what the planner reserves.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Box3 } from "three";
import { FILLERS } from "../src/scene/fillers.js";
import { MORE_FILLERS } from "../src/scene/fillers-more.js";
import { INFRA, infraFor, infraNone } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { mulberry32 } from "../src/scene/util.js";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { FILLER_IDS } from "../src/scene/registryIds.js";
import { PALETTES } from "../src/shared/styles.js";

const LOOKS = ["mediterranean", "steampunk", "mushroom"];
const KINDS = ["campfire", "well", "pen", "garden", "lamp", "stall", "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse"];
const MUST = ["fountain", "lamp", "stall"];
const TALL = ["windmill", "clockTower", "tallTower", "crane", "lighthouse"];
// the planner's reservations (islands.js), metres of the planet → mm; the garden is a w × d plot
const RESERVED = { campfire: 22, well: 14, pen: 32, lamp: 4, stall: 17, fountain: 21, windmill: 20, clockTower: 20, tallTower: 25, crane: 11, lighthouse: 16 };
const S = makeScale();
const DEFAULT = (kind) => infraFor("__no_such_style__", kind);

function build(fn, look, kind, low, pal = PALETTES[look][0]) {
  const out = low ? { toon: [], glass: [] } : { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out);
  const p = { kind, x: 0, z: 0, yaw: 0, w: .056, d: .04 };
  const r = fn(kit, S, { rnd: mulberry32(11), pal, roofC: pal.roof, accent: pal.accent, low, seed: 11, p, reach: kind === "crane" ? .05 : 0 }) ?? {};
  kit.flush();
  let tris = 0;
  const geos = [...out.toon, ...(out.hull ?? []), ...out.glass];
  for (const g of geos) tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  return { r, tris, geos, out };
}

test("the three styles define all twelve unlocks; the plaza's fountain, lamps and stalls are never left out", () => {
  for (const look of LOOKS) {
    for (const kind of KINDS) {
      assert.ok(Object.hasOwn(INFRA[look], kind), `${look}/${kind} is its own (or null)`);
      const fn = INFRA[look][kind];
      assert.ok(fn === null || typeof fn === "function", `${look}/${kind}`);
      assert.equal(infraNone(look, kind), fn === null);
    }
    for (const kind of MUST) assert.equal(typeof INFRA[look][kind], "function", `${look}/${kind} must exist`);
  }
});

test("near and far models: within 1.5× the default's triangles, on the ground, inside the reservation", () => {
  for (const look of LOOKS) for (const kind of KINDS) {
    const fn = INFRA[look][kind];
    if (fn === null) continue;
    for (const low of [false, true]) {
      const own = build(fn, look, kind, low), def = build(DEFAULT(kind), look, kind, low);
      assert.ok(own.tris > 0, `${look}/${kind} builds something`);
      assert.ok(own.tris <= def.tris * 1.5, `${look}/${kind} ${low ? "far" : "near"}: ${own.tris} > 1.5 × ${def.tris}`);
      const box = new Box3();
      for (const g of own.geos) {
        const a = g.attributes.position.array;
        for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]), `${look}/${kind} finite`);
        g.computeBoundingBox(); box.union(g.boundingBox);
      }
      assert.ok(Math.abs(box.min.y) < .0012, `${look}/${kind} stands on the ground (${box.min.y})`);
      if (low) continue;
      // what stands below head height stays in the planner's circle (the crane's base only: its jib and load are over the water)
      const below = S.person, tol = .0015;
      for (const g of own.out.toon) {
        const a = g.attributes.position.array;
        for (let i = 0; i < a.length; i += 3) {
          const [x, y, z] = [a[i], a[i + 1], a[i + 2]];
          if (y > below) continue;
          if (kind === "garden") {
            assert.ok(Math.abs(x) <= .028 + .006 && Math.abs(z) <= .02 + .006, `${look}/garden plot (${x}, ${z})`);
          } else if (kind === "crane") {
            if (y < .008 && z < .02) assert.ok(Math.hypot(x, z) <= RESERVED.crane * .001 + tol, `${look}/crane base (${x}, ${z})`);
          } else assert.ok(Math.hypot(x, z) <= RESERVED[kind] * .001 + tol, `${look}/${kind} footprint ${Math.hypot(x, z).toFixed(4)}`);
        }
      }
    }
  }
});

test("what the engine needs back: tall kinds have an overview, lights glow, the windmill slot turns", () => {
  for (const look of LOOKS) {
    for (const kind of TALL) if (INFRA[look][kind]) assert.equal(build(INFRA[look][kind], look, kind, false).r.tall, true, `${look}/${kind} tall`);
    for (const kind of ["lamp", "lighthouse", "campfire"]) {
      const l = build(INFRA[look][kind], look, kind, false).r.light;
      assert.ok(Array.isArray(l) && l.length === 3 && l.every(Number.isFinite) && l[1] > 0, `${look}/${kind} light`);
    }
    const mill = build(INFRA[look].windmill, look, "windmill", false).r;
    assert.ok(mill.hub || mill.movers?.length, `${look}/windmill moves`);
    for (const kind of KINDS) for (const m of build(INFRA[look][kind], look, kind, false).r.movers ?? []) {
      assert.ok(["gearBig", "gearSmall"].includes(m.type) && [m.x, m.y, m.z, m.yaw, m.speed].every(Number.isFinite), `${look}/${kind} mover`);
    }
    const f = build(INFRA[look].fountain, look, "fountain", false).r;
    assert.ok(f.flagY > .015 && f.flagY < .04, `${look} fountain flag`);
  }
});

test("every palette of the style builds (string colours from paletteOf)", () => {
  for (const look of LOOKS) for (const pal of PALETTES[look]) for (const kind of KINDS) {
    if (INFRA[look][kind]) assert.ok(build(INFRA[look][kind], look, kind, false, pal).tris > 0, `${look}/${kind}/${pal.name}`);
  }
});

test("the new buildings of the three styles are in the pools, the registry and named", () => {
  for (const look of LOOKS) {
    const ids = MORE_FILLERS[look].map((f) => f.id);
    assert.ok(ids.length >= 2 && ids.length <= 3, look);
    for (const f of MORE_FILLERS[look]) {
      assert.ok(FILLERS[look].includes(f), `${look}/${f.id} in FILLERS`);
      assert.ok(FILLER_IDS[look].includes(f.id), `${look}/${f.id} in FILLER_IDS`);
      assert.ok(FILLER_NAMES[f.id], `${f.id} has a name`);
      assert.ok(f.minLevel >= 2 && f.minLevel <= 5, `${f.id} level`);
    }
    assert.deepEqual([...FILLER_IDS[look]].sort(), FILLERS[look].map((f) => f.id).sort(), `${look} registry matches the pool`);
  }
});

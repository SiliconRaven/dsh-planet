// Every house style builds all twelve level unlocks in its own look (src/scene/infra.js), so an island
// that grows never sprouts another style's well or windmill. Each style's block below checks its table:
// every kind defined (a builder, or null when the style has none), the plaza's fountain, the street lamps
// and the market stalls never null, and each builder's near and overview models within 1.5× the default
// model's triangles, inside the footprint the planner reserves (islands.js), finite, lit where they glow.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Box3 } from "three";
import { triCount } from "../src/scene/geo.js";
import { INFRA, infraFor, infraNone } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { PALETTES } from "../src/shared/styles.js";
import { mulberry32 } from "../src/scene/util.js";

const KINDS = ["campfire", "well", "pen", "garden", "lamp", "stall", "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse"];
const NEVER_NULL = ["fountain", "lamp", "stall"];
const TALL = ["windmill", "clockTower", "tallTower", "crane", "lighthouse"];
/** the planner's circles (islands.js), metres of planet; lamps may overhang the path a little more */
const RAD = { campfire: 0.022, well: 0.014, pen: 0.032, lamp: 0.01, stall: 0.017, fountain: 0.021, windmill: 0.02, clockTower: 0.02, tallTower: 0.025, crane: 0.011, lighthouse: 0.016 };
const GARDEN = { w: 0.056, d: 0.04 };
const S = makeScale();
const hex = (s) => parseInt(String(s).replace("#", ""), 16);

function build(look, kind, low, { palette = 0, snow = false } = {}) {
  const out = low ? { toon: [], glass: [] } : { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out);
  const pal = Object.fromEntries(Object.entries(PALETTES[look]?.[palette] ?? PALETTES.cottage[0]).map(([k, v]) => [k, k === "name" ? v : hex(v)]));
  const result = infraFor(look, kind)(kit, S, {
    rnd: mulberry32(11), pal, roofC: pal.roof, accent: pal.accent, low, snow, seed: 11,
    p: { kind, x: 0, z: 0, yaw: 0, w: GARDEN.w, d: GARDEN.d }, reach: 0.05,
  }) ?? {};
  kit.flush();
  const parts = [...out.toon, ...(out.hull ?? []), ...out.glass], box = new Box3();
  let tris = 0, finite = true;
  for (const g of parts) {
    tris += triCount(g);
    for (const v of g.attributes.position.array) if (!Number.isFinite(v)) finite = false;
  }
  for (const g of [...out.toon, ...out.glass]) { g.computeBoundingBox(); box.union(g.boundingBox); }
  for (const g of parts) g.dispose();
  return { tris, finite, box, result };
}
// (a look with no table of its own builds the defaults: the budget is 1.5× theirs)
const budget = Object.fromEntries(KINDS.map((k) => [k, [build("__default__", k, false).tris, build("__default__", k, true).tris].map((n) => Math.floor(n * 1.5))]));

/** the checks every style's block runs; `legacy`: kinds the style had before (defined, built, not budgeted) */
function checkStyle(look, { legacy = [] } = {}) {
  const table = INFRA[look];
  assert.ok(table, `${look} has its own table`);
  for (const kind of KINDS) {
    assert.ok(Object.hasOwn(table, kind), `${look}.${kind} is defined (a builder or null)`);
    if (table[kind] === null) {
      assert.ok(!NEVER_NULL.includes(kind), `${look}.${kind} must not be null`);
      assert.ok(infraNone(look, kind));
      continue;
    }
    assert.equal(typeof table[kind], "function", `${look}.${kind}`);
    for (const low of [false, true]) for (const variant of [{}, { palette: 1, snow: true }]) {
      const { tris, finite, box, result } = build(look, kind, low, variant);
      const what = `${look}.${kind} ${low ? "far" : "near"}${variant.snow ? " (snow)" : ""}`;
      assert.ok(finite && tris > 0, `${what}: builds something finite`);
      if (!legacy.includes(kind)) {
        assert.ok(tris <= budget[kind][low ? 1 : 0], `${what}: ${tris} triangles, budget ${budget[kind][low ? 1 : 0]}`);
        assert.ok(box.min.y > -0.002, `${what}: nothing far below the ground (${box.min.y})`);
        const slack = 0.003;
        if (kind === "garden") {
          assert.ok(box.max.x - box.min.x <= GARDEN.w + 0.016 && box.max.z - box.min.z <= GARDEN.d + 0.016, `${what}: fits its plot`);
        } else if (kind === "crane") {
          // (the jib reaches out over the water along +Z: only its foot is bounded)
          assert.ok(Math.max(-box.min.x, box.max.x, -box.min.z) <= RAD.crane + slack, `${what}: its foot fits ${RAD.crane}`);
          assert.ok(box.max.z >= 0.04, `${what}: the jib reaches out over the water`);
        } else if (!(kind === "windmill" && low && result.tall)) {
          // (a windmill's overview carries its sails standing still: they turn over the circle's edge)
          const r = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z);
          assert.ok(r <= RAD[kind] + slack, `${what}: reaches ${r.toFixed(4)}, its circle is ${RAD[kind]}`);
        }
      }
      if (TALL.includes(kind)) assert.equal(result.tall, true, `${what}: tall kinds have an overview model`);
      if (kind === "lamp" || kind === "lighthouse") {
        assert.ok(Array.isArray(result.light) && result.light.every(Number.isFinite), `${what}: returns its light`);
        if (!legacy.includes(kind)) assert.ok(result.light[1] > S.person * 0.5, `${what}: the light is up off the ground`);
      }
      if (kind === "fountain" && result.flagY != null) assert.ok(Number.isFinite(result.flagY) && result.flagY > 0, `${what}: flagY`);
      if (result.hub) assert.ok(result.hub[1] - S.person * 1.35 > 0, `${what}: the sails clear the ground`);
    }
  }
}

describe("level unlocks of the village styles: cottage, wafu, nordic, chinese", () => {
  test("欧式小屋 builds all twelve", () => checkStyle("cottage"));
  test("和风町屋 builds all twelve", () => checkStyle("wafu"));
  test("北欧木屋 builds all twelve", () => checkStyle("nordic"));
  // (the pavilion, the pagodas, the lantern posts and the stall predate the budget)
  test("新中式 builds all twelve", () => checkStyle("chinese", { legacy: ["windmill", "stall", "lamp", "clockTower", "tallTower", "lighthouse"] }));
});

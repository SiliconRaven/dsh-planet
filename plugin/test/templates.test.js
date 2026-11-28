/**
 * Unit tests for block-template engine, procedural ground/road surfaces,
 * medieval / outpost / steampunk skeletons & templates (#34).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { GROUND_SURFACES, PAVINGS, surfaceMat } from "../src/scene/geo.js";
import { INFRA } from "../src/scene/infra.js";
import { layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { makeScale } from "../src/scene/scale.js";
import {
  SKELETONS,
  TEMPLATES,
  TEMPLATE_STYLES,
  resolveTemplateModel,
  validateAllTemplates,
  validateSkeleton,
  validateTemplate,
} from "../src/scene/templates/index.js";
import { pickSkeleton } from "../src/scene/templatePlanner.js";

const makeIsland = ({
  id = "ws:tpl-test",
  look = "medieval",
  biome = "meadow",
  level = 6,
  size = 2.1,
  houses = 8,
  seed = 42,
  specialty = [{ kind: "workshop", share: 0.45 }, { kind: "library", share: 0.35 }],
} = {}) => ({
  id,
  name: id,
  kind: "workspace",
  seed,
  residents: houses * 2,
  style: { biome, houseStyle: look, terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
  growth: {
    level,
    size,
    houses: Array.from({ length: houses }, (_, i) => ({ floors: Math.min(3, 1 + (i % 3)) })),
    lively: true,
    specialty,
  },
});

const INFRA_KINDS = new Set([
  "campfire", "well", "pen", "garden", "lamp", "stall",
  "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse",
]);

test("templates schema: all registered skeletons and templates are valid, and invalid data is rejected", () => {
  const errs = validateAllTemplates();
  assert.deepEqual(errs, [], `registered templates/skeletons have validation errors:\n${errs.join("\n")}`);

  // Minimum required skeletons (>=2 each) and templates (>=6 each)
  for (const look of TEMPLATE_STYLES) {
    assert.ok((SKELETONS[look]?.length ?? 0) >= 2, `${look} has >= 2 skeletons`);
    assert.ok((TEMPLATES[look]?.length ?? 0) >= 6, `${look} has >= 6 templates`);
  }

  // Ground surfaces exist in PAVINGS and produce valid surfaceMat ids
  for (const s of GROUND_SURFACES) {
    assert.ok(PAVINGS[s], `PAVINGS has ${s}`);
    assert.ok(Number.isFinite(surfaceMat(s, 0)), `surfaceMat(${s}) finite`);
  }

  // Out-of-bounds item in template must fail validation
  const badOob = validateTemplate({
    id: "bad-oob", look: "medieval", name: "越界测试", tags: ["test"],
    size: [200, 200], ground: "cobble",
    items: [{ model: "town-well", x: 150, z: 0, yaw: 0 }],
    paths: [],
  });
  assert.ok(badOob.some((e) => e.includes("out of bounds")), `expected out-of-bounds error, got ${JSON.stringify(badOob)}`);

  // Unknown model id must fail validation
  const badModel = validateTemplate({
    id: "bad-model", look: "medieval", name: "未知模型", tags: ["test"],
    size: [200, 200], ground: "cobble",
    items: [{ model: "nonexistent-spaceship", x: 0, z: 0, yaw: 0 }],
    paths: [],
  });
  assert.ok(badModel.some((e) => e.includes("unknown model")), `expected unknown model error, got ${JSON.stringify(badModel)}`);

  // Cross-style borrowing must fail (e.g. steampunk using outpost's old warehouse id)
  const badCross = validateTemplate({
    id: "bad-cross", look: "steampunk", name: "跨风格模型", tags: ["test"],
    size: [200, 200], ground: "cinder",
    items: [{ model: "factory-hall", x: 0, z: 0, yaw: 0 }],
    paths: [],
  });
  assert.ok(badCross.some((e) => e.includes("unknown model")), `expected cross-style model error, got ${JSON.stringify(badCross)}`);

  // Invalid skeleton (out-of-unit point + unknown surface + unknown accepts) must fail
  const badSk = validateSkeleton({
    id: "bad-sk", look: "outpost", name: "坏骨架", ground: "lava",
    roads: [{ pts: [[0, 0], [1.5, 0]], tier: "arterial", surface: "asphalt" }],
    slots: [{ at: [0, 0.2], yaw: 0, accepts: ["does-not-exist"], minLevel: 1 }],
  });
  assert.ok(badSk.length >= 3, `expected >=3 skeleton errors, got ${JSON.stringify(badSk)}`);

  // All models referenced in registered templates resolve to real merged kit models (zero missing!)
  for (const look of TEMPLATE_STYLES) {
    for (const tpl of TEMPLATES[look]) {
      for (const it of tpl.items) {
        if (!it.model) continue;
        const r = resolveTemplateModel(look, it.model);
        assert.ok(r && r.kind === "real", `${look}/${tpl.id}: model ${it.model} resolved to real kit model`);
      }
    }
  }
});

test("templates layout & build: all 3 styles across levels 1..6, exact home count, no generic blocks, non-grass city ground", () => {
  const S = makeScale();
  const cases = [
    ["medieval", "meadow"],
    ["outpost", "city"],
    ["steampunk", "highland"],
  ];

  for (const [look, biome] of cases) {
    for (const sk of SKELETONS[look]) {
      for (const level of [1, 2, 3, 4, 5, 6]) {
        const houseCount = level <= 2 ? 4 : level <= 4 ? 8 : 12;
        const isl = makeIsland({ id: `ws:${sk.id}:lv${level}`, look, biome, level, size: 2.2, houses: houseCount, seed: 101 + level });
        const L = layoutIsland(isl, { S, skeletonId: sk.id });

        assert.equal(L.templateMode, true, `${sk.id} lv${level}: templateMode`);
        assert.equal(L.skeletonId, sk.id, `${sk.id} lv${level}: skeletonId`);
        assert.equal(L.houses.length, houseCount, `${sk.id} lv${level}: exact houses (${L.houses.length} !== ${houseCount})`);

        // Zero generic blocks in formal scene: every filler has a real model or custom build
        for (const f of L.fillers) {
          assert.ok(f.model || typeof f.build === "function", `${sk.id} lv${level}: filler ${f.id} must not be generic block`);
          assert.ok(!f.placeholder, `${sk.id} lv${level}: formal scene must not emit placeholders`);
        }

        // Non-grass city ground: outpost is gravel, steampunk is cinder, medieval has innerGround = dirt
        if (look === "outpost") assert.equal(L.templateGround, "gravel");
        if (look === "steampunk") assert.equal(L.templateGround, "cinder");
        if (look === "medieval") assert.equal(L.innerGround, "dirt");
        assert.ok(L.surfacePatches.length >= 4, `${sk.id} lv${level}: has procedural surface patches`);

        // Every door, dock, station slot, and leisure slot is valid (spotProblem === null) and reachable from plaza
        for (const h of L.houses) {
          assert.equal(spotProblem(L, h.door[0], h.door[1]), null, `${sk.id} lv${level}: house ${h.i} door spotProblem`);
          assert.ok(routeOn(L, L.loop[0], h.door).length >= 1, `${sk.id} lv${level}: house ${h.i} door reachable`);
        }
        for (const st of L.stations) {
          for (const sl of st.slots) {
            assert.equal(spotProblem(L, sl[0], sl[1]), null, `${sk.id} lv${level}: station ${st.kind} spotProblem`);
            assert.ok(routeOn(L, L.loop[0], sl).length >= 1, `${sk.id} lv${level}: station ${st.kind} reachable`);
          }
        }
        for (const g of L.leisure) {
          for (const sl of g.slots) {
            assert.equal(spotProblem(L, sl[0], sl[1]), null, `${sk.id} lv${level}: leisure ${g.id} spotProblem`);
            assert.ok(routeOn(L, L.loop[0], sl).length >= 1, `${sk.id} lv${level}: leisure ${g.id} reachable`);
          }
        }

        // Specialty works placed from lv2+, infra unlocks placed by lv6
        if (level >= 2) {
          const specs = L.stations.filter((st) => st.specialty);
          assert.ok(specs.length >= 1, `${sk.id} lv${level}: at least 1 specialty building placed`);
        }
        if (level === 6) {
          const placedInfra = new Set(L.props.filter((p) => !p.hidden).map((p) => p.kind).filter((k) => INFRA_KINDS.has(k)));
          if (L.shape.lightIslet?.light) placedInfra.add("lighthouse");
          for (const req of ["campfire", "well", "pen", "windmill", "garden", "lamp", "stall", "fountain", "clockTower", "tallTower"]) {
            assert.ok(placedInfra.has(req), `${sk.id} lv6: missing infra ${req} (got ${[...placedInfra].join(",")})`);
          }
          // Build geometry at lv6 (and lv1) to verify finite meshes & non-zero triangles
          const built = buildIsland(isl, L);
          assert.ok(built.detail.toon && built.stats.triangles > 1000, `${sk.id} lv6: valid built geometry`);
          assert.equal(built.doors.length, houseCount, `${sk.id} lv6: door count matches homes`);
        }
      }
    }
  }
});

test("templates growth stability: lv1 -> lv6 keeps existing homes and template models fixed in place", () => {
  for (const [look, biome] of [["medieval", "meadow"], ["outpost", "city"], ["steampunk", "highland"]]) {
    const byLv = new Map();
    for (const level of [1, 2, 3, 4, 5, 6]) {
      byLv.set(level, layoutIsland(makeIsland({ id: `ws:tpl-grow-${look}`, look, biome, level, size: 2.2, houses: 8, seed: 7777 })));
    }
    const base = byLv.get(1);
    const skId = base.skeletonId;
    for (const level of [2, 3, 4, 5, 6]) {
      const cur = byLv.get(level);
      assert.equal(cur.skeletonId, skId, `${look} lv${level}: skeleton stayed ${skId}`);
      assert.equal(cur.houses.length, base.houses.length, `${look} lv${level}: house count stable`);
      for (let i = 0; i < base.houses.length; i++) {
        const h0 = base.houses[i], h1 = cur.houses[i];
        assert.ok(Math.hypot(h1.x - h0.x, h1.z - h0.z) < 1e-6, `${look} lv${level}: home ${i} stayed in place`);
        assert.ok(Math.abs(h1.yaw - h0.yaw) < 1e-6, `${look} lv${level}: home ${i} yaw unchanged`);
      }
      // Every template model revealed at level-1 keeps exact (x, z, yaw) at level
      const prev = byLv.get(level - 1);
      const curByKey = new Map(cur.fillers.filter((f) => f.lotKey).map((f) => [f.lotKey, f]));
      for (const f0 of prev.fillers) {
        if (!f0.lotKey) continue;
        const f1 = curByKey.get(f0.lotKey);
        assert.ok(f1, `${look} lv${level}: model ${f0.id} (${f0.lotKey}) remained`);
        assert.ok(Math.hypot(f1.x - f0.x, f1.z - f0.z) < 1e-6, `${look} lv${level}: model ${f0.id} did not move`);
        assert.ok(Math.abs(f1.yaw - f0.yaw) < 1e-6, `${look} lv${level}: model ${f0.id} yaw did not change`);
      }
    }
  }
});

test("templates conversation overflow: adding homes n -> n+1 keeps earlier homes fixed and spawns extra homes cleanly up to 16", () => {
  for (const [look, biome] of [["medieval", "meadow"], ["outpost", "city"], ["steampunk", "highland"]]) {
    let prev = null;
    for (const n of [4, 8, 12, 16]) {
      const L = layoutIsland(makeIsland({ id: `ws:tpl-ovf-${look}`, look, biome, level: 5, size: 2.3, houses: n, seed: 2026 }));
      assert.equal(L.houses.length, n, `${look} n=${n}: exact house count`);
      if (prev) {
        for (let i = 0; i < prev.houses.length; i++) {
          assert.ok(Math.hypot(L.houses[i].x - prev.houses[i].x, L.houses[i].z - prev.houses[i].z) < 1e-6, `${look} n=${n}: earlier home ${i} stayed put`);
        }
      }
      prev = L;
    }
  }
});

test("templates buildLow snow propagation & INFRA null respect", () => {
  const isl = makeIsland({ id: "ws:tpl-snow", look: "medieval", biome: "snow", level: 6, size: 2.2, houses: 6, seed: 55 });
  const L = layoutIsland(isl);
  const built = buildIsland(isl, L);
  assert.ok(built.low.toon && built.stats.low > 100, "snow medieval builds low LOD");

  // Respect INFRA[look][kind] = null
  const saved = { ...INFRA.outpost };
  try {
    INFRA.outpost.windmill = null;
    const L2 = layoutIsland(makeIsland({ id: "ws:tpl-noinfra", look: "outpost", biome: "city", level: 6, size: 2.2, houses: 6, seed: 88 }));
    assert.ok(!L2.props.some((p) => p.kind === "windmill"), "outpost respects INFRA.outpost.windmill = null");
  } finally {
    Object.assign(INFRA.outpost, saved);
  }

  // pickSkeleton deterministic across seeds
  assert.equal(pickSkeleton("steampunk", 2.0, 999).id, pickSkeleton("steampunk", 2.0, 999).id);
});

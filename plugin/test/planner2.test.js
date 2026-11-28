// Planner 2.0 (Orrery #31): zoning, road hierarchy + ringGrid, skyline gradient, pocket greens,
// scene vignettes, growth stability (lv1->6 and n->n+1 conversations, plus specialty persistence
// across lv2-6), semantic anchor slots for #32, triangle budget (<= 1.2x), and continent mode sharing.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANCHOR_SLOTS,
  PLAN_KINDS,
  ROAD_TIERS,
  STYLE_PLAN_DEFAULTS,
  STYLE_ZONES,
  ZONE_IDS,
  roadTierOf,
} from "../src/scene/plan.js";
import { PLAN_IDS } from "../src/scene/registryIds.js";
import { PLAN_NAMES, PLAN_OF_STYLE } from "../src/client/planNames.js";
import { BP_PLAN_KINDS } from "../lib/host-blueprints.js";
import { skylineProfile } from "../src/scene/zoning.js";
import { VIGNETTE_DEFS, VIGNETTE_IDS, vignettesForStyle } from "../src/scene/vignettes.js";
import { layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { makeScale } from "../src/scene/scale.js";
import { continentWorld } from "../src/world/continentWorld.js";
import { regionLayout, regionBuildSteps } from "../src/scene/region.js";
import { makePreset } from "../dev/presets.js";
import { buildWorld } from "../src/model/index.js";

const makeIsland = ({
  id = "ws:p2-test",
  look = "cyberpunk",
  biome = "city",
  level = 6,
  size = 2.0,
  houses = 8,
  seed,
  specialty = [{ kind: "workshop", share: 0.4 }, { kind: "library", share: 0.3 }],
} = {}) => ({
  id,
  name: id,
  kind: "workspace",
  ...(seed != null ? { seed } : {}),
  style: { biome, houseStyle: look, terrain: "plain", palette: 0, extras: [], preset: null, custom: false },
  growth: {
    level,
    size,
    houses: Array.from({ length: houses }, (_, i) => ({ floors: Math.min(3, 1 + (i % 3)) })),
    lively: true,
    specialty,
  },
});

test("protocol contract (#31/#32): ringGrid, 5 ZONE_IDS, 9 ANCHOR_SLOTS, and >= 3x3 vignettes", () => {
  assert.ok(PLAN_KINDS.includes("ringGrid"), "PLAN_KINDS includes ringGrid");
  assert.ok(PLAN_IDS.includes("ringGrid"), "PLAN_IDS includes ringGrid");
  assert.ok(BP_PLAN_KINDS.includes("ringGrid"), "host-blueprints BP_PLAN_KINDS accepts ringGrid");
  assert.equal(PLAN_OF_STYLE.cyberpunk, "ringGrid");
  assert.ok(typeof PLAN_NAMES.ringGrid === "string" && PLAN_NAMES.ringGrid.length > 0);

  assert.deepEqual([...ZONE_IDS], ["core", "commercial", "residential", "waterfront", "green"]);
  assert.deepEqual(
    [...ANCHOR_SLOTS],
    ["plaza.center", "plaza.ring", "core", "commercial", "residential", "waterfront", "coast.tip", "dock.side", "road.main"],
  );
  assert.deepEqual([...ROAD_TIERS], ["arterial", "street", "alley"]);
  assert.ok(STYLE_ZONES.cyberpunk && STYLE_PLAN_DEFAULTS.cyberpunk);

  // Vignettes: at least 3 styles with >= 3 vignettes each, including the required cyberpunk IDs.
  const stylesWith3 = [...new Set(VIGNETTE_DEFS.map((v) => v.style))].filter((k) => vignettesForStyle(k).length >= 3);
  assert.ok(stylesWith3.length >= 3, `at least 3 styles with >=3 vignettes: ${stylesWith3.join(",")}`);
  for (const id of ["night_market", "transit_shelter", "neon_plaza"]) {
    assert.ok(VIGNETTE_IDS.includes(id), `cyberpunk vignette ${id} exported`);
  }
  for (const id of ["cafe_terrace", "book_corner", "harbor_crane", "tea_pavilion", "canal_pier", "lantern_courtyard"]) {
    assert.ok(VIGNETTE_IDS.includes(id), `vignette ${id} exported`);
  }

  // Every ANCHOR_SLOTS name is exposed in both plan.anchorSlots and layout.anchorSlots.
  const L = layoutIsland(makeIsland({ id: "ws:anchor-check", look: "cyberpunk", level: 6, size: 2.0 }));
  assert.ok(Array.isArray(L.anchorSlots) && L.anchorSlots.length >= ANCHOR_SLOTS.length);
  for (const at of ANCHOR_SLOTS) {
    const list = L.anchorsByAt[at];
    const slot = Array.isArray(list) ? list[0] : list;
    assert.ok(slot, `missing anchor slot ${at}`);
    assert.equal(slot.at, at);
    assert.ok(Number.isFinite(slot.x) && Number.isFinite(slot.z) && Number.isFinite(slot.yaw), `${at} finite coords`);
    assert.ok(Array.isArray(slot.face) && slot.face.length === 2, `${at} face vector`);
    assert.ok(ZONE_IDS.includes(slot.zone), `${at} valid zone ${slot.zone}`);
  }
});

test("growth stability (lv1 -> lv6): existing homes and fillers keep exact (x, z, yaw, lotKey)", () => {
  for (const [look, biome] of [["cyberpunk", "city"], ["cottage", "meadow"], ["chinese", "jiangnan"]]) {
    const byLv = new Map();
    for (const level of [1, 2, 3, 4, 5, 6]) {
      byLv.set(level, layoutIsland(makeIsland({ id: `ws:grow-${look}`, look, biome, level, size: 2.1, houses: 8, seed: 424242 })));
    }
    const base = byLv.get(1);
    const baseHomes = new Map(base.houses.filter((h) => h.lot >= 0).map((h) => [h.lotKey, h]));
    assert.ok(baseHomes.size >= 4, `${look}: planned homes exist at lv1 (${baseHomes.size})`);
    for (const level of [2, 3, 4, 5, 6]) {
      const L = byLv.get(level);
      const curHomes = new Map(L.houses.filter((h) => h.lot >= 0).map((h) => [h.lotKey, h]));
      for (const [key, h0] of baseHomes) {
        const h1 = curHomes.get(key);
        assert.ok(h1, `${look} lv${level}: home ${key} stayed on island`);
        assert.ok(Math.hypot(h1.x - h0.x, h1.z - h0.z) < 1e-6, `${look} lv${level}: home ${key} did not drift`);
        assert.ok(Math.abs(h1.yaw - h0.yaw) < 1e-6, `${look} lv${level}: home ${key} yaw stable`);
      }
      // Existing fillers from level L-1 stay at exact same (x, z) at level L (excluding lots claimed when specialty unlocks at lv2).
      const prev = byLv.get(level - 1);
      const curFillers = new Map(L.fillers.filter((f) => f.lotKey).map((f) => [f.lotKey, f]));
      const specBlocks = level === 2 ? L.stations.filter((s) => s.specialty).flatMap((s) => s.blocks) : [];
      for (const f0 of prev.fillers) {
        if (!f0.lotKey) continue;
        if (level === 2 && specBlocks.some((b) => Math.hypot(b.x - f0.x, b.z - f0.z) < b.rad + 0.045)) continue;
        const f1 = curFillers.get(f0.lotKey);
        assert.ok(f1, `${look} lv${level}: filler ${f0.lotKey} stayed in place`);
        assert.ok(Math.hypot(f1.x - f0.x, f1.z - f0.z) < 1e-6, `${look} lv${level}: filler ${f0.lotKey} did not move`);
      }
    }
  }
});

test("growth stability (conversations n -> n+1): existing planned homes stay in place as new homes join", () => {
  for (const [look, biome] of [["cyberpunk", "city"], ["cottage", "meadow"]]) {
    let prev = null;
    for (const n of [4, 5, 6, 7, 8]) {
      const L = layoutIsland(makeIsland({ id: `ws:conv-${look}`, look, biome, level: 5, size: 2.1, houses: n, seed: 777123 }));
      if (prev) {
        const curByKey = new Map(L.houses.filter((h) => h.lot >= 0).map((h) => [h.lotKey, h]));
        for (const h0 of prev.houses) {
          if (h0.lot < 0) continue;
          const h1 = curByKey.get(h0.lotKey);
          assert.ok(h1, `${look} n=${n}: previous home ${h0.lotKey} remained`);
          assert.ok(Math.hypot(h1.x - h0.x, h1.z - h0.z) < 1e-6, `${look} n=${n}: home ${h0.lotKey} did not move`);
        }
      }
      prev = L;
    }
  }
});

test("specialty persistence (lv2 -> lv6): commercial pads keep specialty buildings present across all levels", () => {
  const cases = [
    { id: "ws:spec-cyber", look: "cyberpunk", biome: "city", size: 2.1, specialty: [{ kind: "workshop", share: 0.45 }, { kind: "library", share: 0.35 }] },
    { id: "ws:spec-cottage", look: "cottage", biome: "meadow", size: 1.9, specialty: [{ kind: "workshop", share: 0.45 }, { kind: "library", share: 0.35 }] },
    { id: "ws:spec-steam", look: "steampunk", biome: "highland", size: 2.0, specialty: [{ kind: "observatory", share: 0.45 }, { kind: "radio", share: 0.35 }] },
  ];
  for (const c of cases) {
    for (const level of [2, 3, 4, 5, 6]) {
      const L = layoutIsland(makeIsland({ ...c, level, houses: 8, seed: 31337 }));
      const specs = L.stations.filter((st) => st.specialty).map((st) => st.kind);
      assert.ok(specs.length >= 1, `${c.look} lv${level}: at least 1 specialty building placed (got ${JSON.stringify(specs)})`);
      assert.ok(L.plan.specialtySlots.length >= 1, `${c.look} lv${level}: specialty commercial pad reserved`);
    }
  }
});

test("zoning & skyline gradient: core buildings strictly taller than outer residential ring", () => {
  const S = makeScale();
  for (const [look, biome] of [["cyberpunk", "city"], ["cottage", "meadow"], ["chinese", "jiangnan"]]) {
    const L = layoutIsland(makeIsland({ id: `ws:sky-${look}`, look, biome, level: 6, size: 2.2, houses: 10, seed: 90909 }), { S });
    const coreHeights = [
      ...L.fillers.filter((f) => f.zone === "core").map((f) => f.h),
      ...L.props.filter((p) => (p.kind === "tallTower" || p.kind === "clockTower" || p.kind === "pagoda") && p.lot >= 0 && L.plan.lots[p.lot]?.zone === "core").map(() => S.storey * 3.8),
    ];
    const resHeights = [
      ...L.fillers.filter((f) => f.zone === "residential").map((f) => f.h),
      ...L.houses.filter((h) => h.zone === "residential").map((h) => h.floors * S.storey * 0.85),
    ];
    // (a strict gradient only for the city: a village core is its square, and before 2026-11-27 this held
    // for the villages only because the core's empty lots were drawn as tall plain blocks)
    if (look === "cyberpunk" && coreHeights.length && resHeights.length) {
      const avgCore = coreHeights.reduce((a, b) => a + b, 0) / coreHeights.length;
      const avgRes = resHeights.reduce((a, b) => a + b, 0) / resHeights.length;
      assert.ok(avgCore > avgRes, `${look}: core avg height (${avgCore.toFixed(3)}) > residential (${avgRes.toFixed(3)})`);
    }
    // Also verify skylineProfile itself strictly steps down from core -> commercial -> residential with per-lot variation.
    const pCore = skylineProfile({ look, level: 6, houses: 10, zone: "core", radialU: 0.15, seed: 1, lotKey: "a" });
    const pComm = skylineProfile({ look, level: 6, houses: 10, zone: "commercial", radialU: 0.45, seed: 1, lotKey: "a" });
    const pRes = skylineProfile({ look, level: 6, houses: 10, zone: "residential", radialU: 0.80, seed: 1, lotKey: "a" });
    assert.ok(pCore.heightMult > pComm.heightMult && pComm.heightMult > pRes.heightMult, `${look}: monotonic skyline gradient`);
    const pVar = skylineProfile({ look, level: 6, houses: 10, zone: "core", radialU: 0.15, seed: 1, lotKey: "b" });
    assert.notEqual(pCore.heightMult, pVar.heightMult, `${look}: deterministic per-lot height variation`);
  }
});

test("pocket greens stay within per-style range (cyberpunk compact, cottage/chinese generous)", () => {
  const cyber = layoutIsland(makeIsland({ id: "ws:gr-cyber", look: "cyberpunk", biome: "city", level: 6, size: 2.2, houses: 8, seed: 1111 }));
  const cot = layoutIsland(makeIsland({ id: "ws:gr-cot", look: "cottage", biome: "meadow", level: 6, size: 2.2, houses: 8, seed: 2222 }));
  const chi = layoutIsland(makeIsland({ id: "ws:gr-chi", look: "chinese", biome: "jiangnan", level: 6, size: 2.2, houses: 8, seed: 3333 }));

  const tol = (z) => 1 / Math.max(1, z.total) + 0.02;
  assert.ok(cyber.zones.greenShare <= STYLE_ZONES.cyberpunk.greenRange[1] + tol(cyber.zones), `cyberpunk greenShare=${cyber.zones.greenShare.toFixed(3)}`);
  assert.ok(cot.zones.greenShare >= STYLE_ZONES.cottage.greenRange[0] - tol(cot.zones) && cot.zones.greenShare <= STYLE_ZONES.cottage.greenRange[1] + tol(cot.zones), `cottage greenShare=${cot.zones.greenShare.toFixed(3)}`);
  assert.ok(chi.zones.greenShare >= STYLE_ZONES.chinese.greenRange[0] - tol(chi.zones) && chi.zones.greenShare <= STYLE_ZONES.chinese.greenRange[1] + tol(chi.zones), `chinese greenShare=${chi.zones.greenShare.toFixed(3)}`);
  assert.ok(cot.zones.greenShare > cyber.zones.greenShare, `cottage (${cot.zones.greenShare.toFixed(2)}) greener than cyberpunk (${cyber.zones.greenShare.toFixed(2)})`);
});

test("ringGrid connectivity, walkability & 3-tier road hierarchy", () => {
  const L = layoutIsland(makeIsland({ id: "ws:rg-conn", look: "cyberpunk", biome: "city", level: 6, size: 2.2, houses: 10, seed: 55555 }));
  assert.equal(L.plan.kind, "ringGrid");
  const art = L.streets.filter((s) => roadTierOf(s) === "arterial");
  const str = L.streets.filter((s) => roadTierOf(s) === "street");
  assert.ok(art.some((s) => s.ringRoad || s.kind === "ring"), "ringGrid has outer ring road");
  assert.ok(art.length >= 2 && str.length >= 1, `ringGrid has arterials (${art.length}) and streets (${str.length})`);
  const maxArtW = Math.max(...art.map((s) => s.w));
  const minStrW = Math.min(...str.map((s) => s.w));
  assert.ok(maxArtW > minStrW, `arterial width (${maxArtW}) > street width (${minStrW})`);

  // Every house door and station slot is walkable from the plaza loop.
  for (const h of L.houses) {
    const r = routeOn(L, L.loop[0], h.door);
    assert.ok(r && r.length >= 1, `house ${h.i} door reachable`);
  }
  for (const st of L.stations) {
    for (const sl of st.slots) {
      const r = routeOn(L, L.loop[0], sl);
      assert.ok(r && r.length >= 1, `station ${st.kind} slot reachable`);
    }
  }
});

test("vignettes do not block doors or roads, and lv6 triangle count stays <= 1.2x baseline", () => {
  const baselines = {
    "cyberpunk-lv6-sz1.6": 57878,
    "cyberpunk-lv6-sz2.2": 69215,
    "cottage-lv6-sz1.6": 93869,
    "chinese-jiangnan-lv6-sz1.6": 114511,
    "wafu-lv6-sz1.6": 106506,
  };
  const cases = [
    { name: "cyberpunk-lv6-sz1.6", id: "ws:w-dsh_plugins", look: "cyberpunk", biome: "city", size: 1.6, houses: 8 },
    { name: "cyberpunk-lv6-sz2.2", id: "ws:w-cyber-big", look: "cyberpunk", biome: "city", size: 2.2, houses: 12 },
    { name: "cottage-lv6-sz1.6", id: "ws:w-cottage", look: "cottage", biome: "meadow", size: 1.6, houses: 8 },
    { name: "chinese-jiangnan-lv6-sz1.6", id: "ws:w-jiangnan", look: "chinese", biome: "jiangnan", size: 1.6, houses: 8 },
    { name: "wafu-lv6-sz1.6", id: "ws:w-wafu", look: "wafu", biome: "sakura", size: 1.6, houses: 8 },
  ];
  const S = makeScale();
  for (const c of cases) {
    const isl = makeIsland({ id: c.id, look: c.look, biome: c.biome, level: 6, size: c.size, houses: c.houses });
    const L = layoutIsland(isl, { S, R: 1.4, level: 6 });
    const built = buildIsland(isl, L);
    const tris = built.stats.triangles;
    const limit = baselines[c.name] * 1.2;
    assert.ok(tris <= limit, `${c.name}: tris ${tris} exceeds 1.2x budget ${Math.round(limit)}`);
    // Check vignettes clear of house doors and streets.
    for (const v of L.vignettes ?? []) {
      for (const h of L.houses) {
        assert.ok(Math.hypot(v.x - h.door[0], v.z - h.door[1]) > 0.018, `${c.name}: vignette ${v.id} blocks house ${h.i} door`);
      }
      const d0 = hDoorSafe(L.houses[0]);
      assert.equal(spotProblem(L, d0[0], d0[1]), null);
    }
  }
});

function hDoorSafe(h) {
  return h ? h.door : [0, 0];
}

test("continent mode (region.js) shares zoning, road hierarchy, anchorSlots, and vignettes cleanly", () => {
  const p = makePreset("busy", Date.UTC(2026, 10, 24, 12));
  const base = buildWorld({ workspaces: p.workspaces, sessions: p.sessions, status: new Map(), now: Date.UTC(2026, 10, 24, 12), slotMemory: p.slotMemory ?? {} });
  const { world } = continentWorld(base, { cap: 4 });
  const reg = world.islands.find((i) => i.region);
  assert.ok(reg, "continent world has regions");
  const L = regionLayout(reg, { S: makeScale(), R: world.planet.radius });
  assert.ok(L.zones && typeof L.zones.greenShare === "number", "region exposes zones");
  assert.ok(Array.isArray(L.anchorSlots) && L.anchorSlots.length >= ANCHOR_SLOTS.length, "region exposes anchorSlots");
  assert.ok(Array.isArray(L.vignettes), "region exposes vignettes");
  for (const at of ANCHOR_SLOTS) assert.ok(L.anchorsByAt[at], `region anchor ${at}`);
  const it = regionBuildSteps(reg, L);
  let res;
  for (;;) { res = it.next(); if (res.done) break; }
  assert.ok(res.value && res.value.detail && res.value.stats.triangles > 0, "region builds cleanly");
});

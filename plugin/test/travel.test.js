// Travel & transit tests (docs/M5-proposal.md 「大陆模式」 5):
// - mode selection follows distance & geography rules (continent mode & archipelago mode)
// - recall only picks fast modes (primary mode and every leg)
// - duration compression caps (normal single leg <= 60s, recall total <= 30s)
// - station placement is deterministic, satisfies coverage rules, and never overlaps house interiors
// - ground routes follow the road network and never cross region house interiors
import { test } from "node:test";
import assert from "node:assert/strict";
import { assignContinents, blocksFor, cellXY, continentCoast, continentRoads, layoutContinent } from "../src/world/continent.js";
import {
  FAST_MODES,
  HOUSE_INSET,
  STATION_KINDS,
  STATION_KIND_OF_MODE,
  STATION_MODE_OF_KIND,
  TRAVEL_LIMITS,
  TRAVEL_MODES,
  chooseMode,
  compressDuration,
  createRng,
  isInHouseZone,
  planTrip,
  regionRoadPoint,
  sampleTripAt,
  segmentHitsHouseZone,
  stationsFor,
} from "../src/world/travel.js";

function buildTestContinentWorld() {
  const WS = "C:/Users/me/Documents/workspace";
  const projects = [
    { id: "planet", title: "dsh-planet", path: `${WS}/dsh_plugins/dsh-planet`, size: 1.8 },
    { id: "pulse", title: "dsh-pulse", path: `${WS}/dsh_plugins/dsh-pulse`, size: 1.5 },
    { id: "tokens", title: "dsh-tokens", path: `${WS}/dsh_plugins/dsh-tokens`, size: 1.3 },
    { id: "lens", title: "dsh-lens", path: `${WS}/dsh_plugins/dsh-lens`, size: 1.1 },
    { id: "mods", title: "dsh-mods", path: `${WS}/dsh_plugins/dsh-mods`, size: 0.9 },
    { id: "smash", title: "ai-smash", path: `${WS}/games/ai-smash`, size: 1.6 },
    { id: "arena", title: "knockback", path: `${WS}/games/knockback`, size: 1.4 },
    { id: "tower", title: "tower-def", path: `${WS}/games/tower-def`, size: 1.2 },
    { id: "blog", title: "blog", path: `${WS}/web/blog`, size: 1.1 },
    { id: "shop", title: "shop", path: `${WS}/web/shop`, size: 1.0 },
  ];
  const assign = assignContinents(projects, { cap: 3 });
  const continents = [];
  let cursorX = 0;
  for (const c of assign.continents) {
    const state = layoutContinent(null, c.members.map((id) => {
      const p = projects.find((x) => x.id === id);
      return { id, want: blocksFor(p.size) };
    }));
    const coast = continentCoast(state, { seed: 7 });
    const roads = continentRoads(state);
    const offset = [cursorX - (coast.bounds?.minX ?? 0), -(coast.bounds?.minY ?? 0)];
    cursorX += ((coast.bounds?.maxX ?? 1) - (coast.bounds?.minX ?? 0)) + 5;
    continents.push({ id: c.id, name: c.name, state, offset, coast, roads });
  }
  return { mode: "continent", continents };
}

function buildTestArchipelagoWorld() {
  return {
    mode: "archipelago",
    islands: [
      { id: "i1", x: 0, y: 0, radius: 1.8 },
      { id: "i2", x: 5, y: 1, radius: 1.1 },
      { id: "i3", x: 14, y: 3, radius: 1.7 },
      { id: "i4", x: 26, y: -4, radius: 2.0 },
      { id: "i5", x: 10, y: -12, radius: 1.2 },
    ],
  };
}

test("constants: mode IDs and station kinds align with 3D model naming", () => {
  const expectedModes = ["walk", "run", "taxi", "motorcycle", "lightRail", "highSpeedRail", "ferry", "helicopter", "plane"];
  assert.deepEqual(Object.keys(TRAVEL_MODES).sort(), [...expectedModes].sort());
  assert.deepEqual([...STATION_KINDS], [
    "taxiStand", "motorcycleStop", "lightRailStation", "highSpeedRailStation", "pier", "helipad", "airport",
  ]);
  for (const kind of STATION_KINDS) {
    const m = STATION_MODE_OF_KIND[kind];
    assert.ok(TRAVEL_MODES[m], `station kind ${kind} maps to valid mode ${m}`);
    assert.equal(STATION_KIND_OF_MODE[m], kind);
    assert.equal(TRAVEL_MODES[m].stationKind, kind);
  }
  assert.equal(TRAVEL_LIMITS.maxLegDuration, 60);
  assert.equal(TRAVEL_LIMITS.maxRecallDuration, 30);
});

test("chooseMode follows distance & geography rules in continent mode", () => {
  const R = createRng(42);
  // Very close: walk or run
  const closeModes = new Set();
  for (let i = 0; i < 60; i++) closeModes.add(chooseMode({ distance: 0.8, sameRegion: true, sameContinent: true }, R));
  assert.ok([...closeModes].every((m) => m === "walk" || m === "run"), `got ${[...closeModes]}`);
  assert.equal(closeModes.size, 2, "randomizes between walk and run");

  // Intra-region medium: motorcycle or taxi
  const intraModes = new Set();
  for (let i = 0; i < 80; i++) intraModes.add(chooseMode({ distance: 3.5, sameRegion: true, sameContinent: true }, R));
  assert.ok([...intraModes].every((m) => m === "motorcycle" || m === "taxi"), `got ${[...intraModes]}`);
  assert.equal(intraModes.size, 2, "randomizes between motorcycle and taxi");

  // Same continent farther: lightRail, highSpeedRail, taxi
  const farCont = new Set();
  for (let i = 0; i < 120; i++) farCont.add(chooseMode({ distance: 10.0, sameRegion: false, sameContinent: true }, R));
  assert.ok([...farCont].every((m) => m === "lightRail" || m === "highSpeedRail" || m === "taxi"), `got ${[...farCont]}`);
  assert.ok(farCont.has("lightRail") && farCont.has("highSpeedRail"), `expected rail modes, got ${[...farCont]}`);

  // Cross-continent short: ferry or helicopter
  const shortSea = new Set();
  for (let i = 0; i < 80; i++) shortSea.add(chooseMode({ distance: 5.0, crossSea: true }, R));
  assert.ok([...shortSea].every((m) => m === "ferry" || m === "helicopter"), `got ${[...shortSea]}`);
  assert.equal(shortSea.size, 2);

  // Cross-continent medium-far: ferry, helicopter, plane
  const midSea = new Set();
  for (let i = 0; i < 120; i++) midSea.add(chooseMode({ distance: 15.0, crossSea: true }, R));
  assert.ok([...midSea].every((m) => m === "ferry" || m === "helicopter" || m === "plane"), `got ${[...midSea]}`);
  assert.ok(midSea.has("plane") && midSea.has("helicopter") && midSea.has("ferry"));

  // Cross-continent very far: plane
  for (let i = 0; i < 30; i++) {
    assert.equal(chooseMode({ distance: 35.0, crossSea: true }, R), "plane");
  }
});

test("chooseMode follows archipelago rules: walk on same island, ferry/helicopter/plane across islands", () => {
  const R = createRng(101);
  for (let i = 0; i < 20; i++) {
    assert.equal(chooseMode({ distance: 1.5, sameContinent: true, archipelago: true }, R), "walk");
    assert.equal(chooseMode({ distance: 1.5, sameContinent: true, archipelago: true, recall: true }, R), "run");
  }
  const across = new Set();
  for (let i = 0; i < 100; i++) across.add(chooseMode({ distance: 12.0, crossSea: true, archipelago: true }, R));
  assert.ok([...across].every((m) => m === "ferry" || m === "helicopter" || m === "plane"));
  assert.ok(across.has("ferry") && across.has("helicopter") && across.has("plane"));
});

test("recall always chooses fast modes only (both chooseMode and planTrip legs)", () => {
  const fastSet = new Set(FAST_MODES);
  const R = createRng(99);
  const cases = [
    { distance: 0.6, sameRegion: true, sameContinent: true, recall: true },
    { distance: 3.0, sameRegion: true, sameContinent: true, recall: true },
    { distance: 9.0, sameRegion: false, sameContinent: true, recall: true },
    { distance: 25.0, sameRegion: false, sameContinent: true, recall: true },
    { distance: 4.0, crossSea: true, recall: true },
    { distance: 14.0, crossSea: true, recall: true },
    { distance: 40.0, crossSea: true, recall: true },
    { distance: 1.0, sameContinent: true, archipelago: true, recall: true },
    { distance: 12.0, crossSea: true, archipelago: true, recall: true },
  ];
  for (const c of cases) {
    for (let i = 0; i < 25; i++) {
      const m = chooseMode(c, R);
      assert.ok(fastSet.has(m), `recall picked slow mode ${m} for ${JSON.stringify(c)}`);
    }
  }

  // Full planTrip recall check on continent world and archipelago world
  const cw = buildTestContinentWorld();
  const cStations = stationsFor(cw);
  const allRegions = cw.continents.flatMap((c) => Object.keys(c.state.regions).map((r) => ({ continentId: c.id, regionId: r })));
  for (let i = 0; i < allRegions.length; i++) {
    for (let j = 0; j < allRegions.length; j++) {
      if (i === j) continue;
      const trip = planTrip(allRegions[i], allRegions[j], cw, { recall: true, rng: R, stations: cStations });
      assert.ok(fastSet.has(trip.mode), `recall primary mode ${trip.mode} must be fast`);
      for (const leg of trip.legs) {
        assert.ok(fastSet.has(leg.mode), `recall leg mode ${leg.mode} must be fast`);
      }
      assert.ok(trip.duration <= TRAVEL_LIMITS.maxRecallDuration + 1e-6, `recall duration ${trip.duration}s exceeds 30s`);
    }
  }

  const aw = buildTestArchipelagoWorld();
  const aStations = stationsFor(aw);
  for (const a of aw.islands) {
    for (const b of aw.islands) {
      const trip = planTrip({ islandId: a.id }, { islandId: b.id }, aw, { recall: true, rng: R, stations: aStations });
      assert.ok(fastSet.has(trip.mode), `archipelago recall mode ${trip.mode} must be fast`);
      for (const leg of trip.legs) assert.ok(fastSet.has(leg.mode));
      assert.ok(trip.duration <= TRAVEL_LIMITS.maxRecallDuration + 1e-6);
    }
  }
});

test("duration caps: normal leg <= 60s, recall total <= 30s even over extreme distances", () => {
  assert.ok(compressDuration(10000, 60) <= 60);
  assert.ok(compressDuration(10000, 30) <= 30);
  assert.ok(compressDuration(10, 60) === 10);
  assert.ok(compressDuration(80, 60) > compressDuration(40, 60));

  // Build two huge distant continents 500 units apart
  const s1 = layoutContinent(null, [{ id: "a", want: 18 }, { id: "b", want: 16 }]);
  const s2 = layoutContinent(null, [{ id: "c", want: 18 }, { id: "d", want: 16 }]);
  const farWorld = {
    mode: "continent",
    continents: [
      { id: "c1", state: s1, offset: [0, 0] },
      { id: "c2", state: s2, offset: [500, 200] },
    ],
  };
  const st = stationsFor(farWorld);
  for (const mode of ["ferry", "helicopter", "plane"]) {
    const normal = planTrip({ regionId: "a" }, { regionId: "d" }, farWorld, { mode, stations: st, seed: 5 });
    for (const leg of normal.legs) {
      assert.ok(leg.duration <= TRAVEL_LIMITS.maxLegDuration + 1e-6, `${mode} leg ${leg.mode} duration ${leg.duration}s > 60s`);
    }
  }
  const recall = planTrip({ regionId: "a" }, { regionId: "d" }, farWorld, { recall: true, stations: st, seed: 5 });
  assert.ok(recall.duration <= TRAVEL_LIMITS.maxRecallDuration + 1e-6, `extreme recall ${recall.duration}s > 30s`);
  assert.ok(recall.duration > 0);
});

test("stationsFor is deterministic, covers every station rule, and never overlaps region house interiors", () => {
  const cw = buildTestContinentWorld();
  const sA = stationsFor(cw);
  const sB = stationsFor(cw);
  assert.deepEqual(sA, sB, "same input gives identical stations");

  // Every station carries matching kind & mode and never sits inside any region house zone
  for (const st of sA.stations) {
    assert.equal(STATION_MODE_OF_KIND[st.kind], st.mode);
    for (const cont of cw.continents) {
      assert.equal(isInHouseZone(st.pos, cont, HOUSE_INSET), false, `station ${st.id} (${st.kind}) at ${st.pos} sits inside a house block`);
    }
  }

  for (const cont of cw.continents) {
    const cs = sA.byContinent[cont.id] ?? [];
    // 1 airport per continent
    assert.equal(cs.filter((x) => x.kind === "airport").length, 1, `${cont.id} has 1 airport`);
    // HSR on large continents
    const blocks = Object.keys(cont.state.cells).length + cont.state.parks.length;
    const hsrCount = cs.filter((x) => x.kind === "highSpeedRailStation").length;
    if (blocks >= TRAVEL_LIMITS.highSpeedRailTwoMinBlocks) assert.equal(hsrCount, 2, `${cont.id} (${blocks} blocks) has 2 HSR stations`);
    else if (blocks >= TRAVEL_LIMITS.highSpeedRailMinBlocks) assert.ok(hsrCount >= 1 && hsrCount <= 2);

    // Every region has taxiStand and motorcycleStop; large regions have helipad
    for (const [regId, reg] of Object.entries(cont.state.regions)) {
      const rs = sA.byRegion[regId] ?? [];
      assert.equal(rs.filter((x) => x.kind === "taxiStand").length, 1, `region ${regId} has taxiStand`);
      assert.equal(rs.filter((x) => x.kind === "motorcycleStop").length, 1, `region ${regId} has motorcycleStop`);
      if (reg.cells.length >= TRAVEL_LIMITS.helipadMinBlocks) {
        assert.ok(rs.some((x) => x.kind === "helipad"), `large region ${regId} (${reg.cells.length} blocks) has helipad`);
      }
    }

    // Light rail stations exist on multi-region continents with reasonable spacing
    const regCount = Object.keys(cont.state.regions).length;
    if (regCount >= 2) {
      const lrs = cs.filter((x) => x.kind === "lightRailStation");
      assert.ok(lrs.length >= (regCount >= 3 ? 2 : 1), `${cont.id} has light rail stations (got ${lrs.length})`);
      for (let i = 0; i < lrs.length; i++) {
        for (let j = i + 1; j < lrs.length; j++) {
          const d = Math.hypot(lrs[i].pos[0] - lrs[j].pos[0], lrs[i].pos[1] - lrs[j].pos[1]);
          assert.ok(d >= 1.5 - 1e-6, `light rail stations ${lrs[i].id} and ${lrs[j].id} too close (${d})`);
        }
      }
    }

    // Piers exist for coastal regions
    assert.ok(cs.filter((x) => x.kind === "pier").length >= 1, `${cont.id} has piers`);
  }

  // Archipelago mode determinism and coverage
  const aw = buildTestArchipelagoWorld();
  const a1 = stationsFor(aw);
  const a2 = stationsFor(aw);
  assert.deepEqual(a1, a2);
  for (const isl of aw.islands) {
    const is = a1.byIsland[isl.id] ?? [];
    assert.ok(is.some((s) => s.kind === "pier"), `island ${isl.id} has pier`);
    assert.ok(is.some((s) => s.kind === "helipad"), `island ${isl.id} has helipad`);
  }
  assert.ok(a1.byKind.airport.length >= 2, "archipelago has airports on larger islands");
});

test("ground and rail routes never cross region house block interiors", () => {
  const cw = buildTestContinentWorld();
  const st = stationsFor(cw);
  const R = createRng(777);

  // Test across many same-continent trips (every ground & rail mode)
  for (const cont of cw.continents) {
    const regIds = Object.keys(cont.state.regions);
    for (let trial = 0; trial < 35; trial++) {
      const rA = regIds[Math.floor(R() * regIds.length)];
      const rB = regIds[Math.floor(R() * regIds.length)];
      const pA = regionRoadPoint(cont, rA, R);
      const pB = regionRoadPoint(cont, rB, R);
      const trip = planTrip(
        { x: pA[0], y: pA[1], continentId: cont.id, regionId: rA },
        { x: pB[0], y: pB[1], continentId: cont.id, regionId: rB },
        cw,
        { rng: R, stations: st },
      );
      for (const leg of trip.legs) {
        if (leg.surface !== "ground" && leg.surface !== "rail") continue;
        assert.ok(leg.polyline.length >= 2);
        for (let i = 1; i < leg.polyline.length; i++) {
          assert.equal(
            segmentHitsHouseZone(leg.polyline[i - 1], leg.polyline[i], cont, HOUSE_INSET),
            false,
            `leg ${leg.mode} segment ${leg.polyline[i - 1]} -> ${leg.polyline[i]} crossed house interior`,
          );
        }
      }
    }
  }

  // Also verify feeder legs of cross-continent trips never cross house interiors
  const c0 = cw.continents[0], c1 = cw.continents[1];
  for (const mode of ["ferry", "helicopter", "plane"]) {
    const r0 = Object.keys(c0.state.regions)[0];
    const r1 = Object.keys(c1.state.regions)[0];
    const trip = planTrip({ regionId: r0 }, { regionId: r1 }, cw, { mode, stations: st, seed: 12 });
    assert.ok(trip.legs.some((l) => l.mode === mode), `trip includes ${mode} leg`);
    for (const leg of trip.legs) {
      if (leg.surface !== "ground" && leg.surface !== "rail") continue;
      for (let i = 1; i < leg.polyline.length; i++) {
        for (const cont of cw.continents) {
          assert.equal(
            segmentHitsHouseZone(leg.polyline[i - 1], leg.polyline[i], cont, HOUSE_INSET),
            false,
            `cross-continent ${mode} feeder leg ${leg.mode} crossed house interior`,
          );
        }
      }
    }
  }
});

test("sampleTripAt interpolates smoothly from start to end across multi-leg trips", () => {
  const cw = buildTestContinentWorld();
  const st = stationsFor(cw);
  const c0 = cw.continents[0], c1 = cw.continents[1];
  const r0 = Object.keys(c0.state.regions)[0];
  const r1 = Object.keys(c1.state.regions)[0];
  const trip = planTrip({ regionId: r0 }, { regionId: r1 }, cw, { mode: "plane", stations: st, seed: 3 });

  const start = sampleTripAt(trip, 0);
  assert.deepEqual(start.pos.map((v) => Math.round(v * 1e3) / 1e3), trip.from.pos.map((v) => Math.round(v * 1e3) / 1e3));
  assert.equal(start.progress, 0);

  const mid = sampleTripAt(trip, trip.duration * 0.5);
  assert.ok(mid.progress > 0.45 && mid.progress < 0.55);
  assert.equal(mid.done, false);

  const end = sampleTripAt(trip, trip.duration + 1);
  assert.deepEqual(end.pos.map((v) => Math.round(v * 1e3) / 1e3), trip.to.pos.map((v) => Math.round(v * 1e3) / 1e3));
  assert.equal(end.done, true);
  assert.equal(end.progress, 1);
});

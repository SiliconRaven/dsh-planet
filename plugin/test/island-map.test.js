import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingBox } from "../src/scene/inspectBuild.js";
import { formatIslandMap, placementWarnings } from "../src/scene/islandMap.js";
import { layoutIsland } from "../src/scene/islands.js";
import { boxesOverlap } from "../src/scene/plan.js";

const island = {
  id: "ws:map-fixture", kind: "workspace", seed: 427, residents: 18,
  growth: { size: 2.2, level: 5, houses: Array.from({ length: 6 }, () => ({ floors: 2 })) },
  style: { houseStyle: "cottage", biome: "meadow", terrain: "plain", extras: [], palette: 0 },
};
const lamp = { x: -.24, z: .14, w: .045, d: .012, h: .02, yaw: .75, asset: "asset-test", placementIndex: 17 };
const baseline = layoutIsland(island);
const withLamp = layoutIsland(island, { extraLots: [lamp] });

test("the map reports actual planner geometry and aligns 41×41 cells with island X/Z", () => {
  const assets = [{ id: lamp.asset, name: "紫色灯箱", type: "blocks" }];
  const map = formatIslandMap(withLamp, { assets });
  const lines = map.split("\n");
  assert.ok(map.includes(`名义半径 ${withLamp.rN.toFixed(4)}`));
  assert.match(map, /右为 \+x，下为 \+z/);
  const edges = [...lines.find((line) => line.startsWith("边缘半径")).matchAll(/(\d+)°=([\d.]+)/g)];
  assert.deepEqual(edges.map((m) => Number(m[1])), Array.from({ length: 12 }, (_, i) => i * 30));
  for (const [, direction, distance] of edges) assert.equal(distance, withLamp.edge(Number(direction) * Math.PI / 180).toFixed(4));

  for (const prefix of ["广场 ", "码头 ", "R0 ", "H 住宅 ", "W 工位 ", "F 自带建筑 ", "L 休闲设施 ", "岸边钓鱼 ", "聊天 ", "散步 "]) {
    assert.ok(lines.some((line) => line.startsWith(prefix)), prefix);
  }
  assert.ok(lines.some((line) => /^B 玩家模型 紫色灯箱 placements\[17\].*\(-0\.2400,0\.1400\).*0\.0450×0\.0120.*yaw=0\.7500$/.test(line)));
  const step = Number(/格距 ([\d.]+)/.exec(map)[1]);
  const start = lines.indexOf("```text");
  assert.ok(start >= 0);
  const grid = lines.slice(start + 1, -1);
  assert.equal(lines.at(-1), "```");
  assert.equal(grid.length, 41);
  assert.ok(grid.every((row) => /^[~o.=PDHWFLB?*]{41}$/.test(row)));
  assert.equal(grid[20][20], "P");
  assert.equal(grid[20 + Math.round(lamp.z / step)][20 + Math.round(lamp.x / step)], "B");
  assert.ok("HDWFL=?".split("").every((symbol) => grid.some((row) => row.includes(symbol))));

  const footprint = buildingBox(lamp);
  for (let row = 0; row < 41; row++) for (let col = 0; col < 41; col++) {
    const cell = buildingBox({ x: (col - 20) * step, z: (row - 20) * step, w: step, d: step });
    assert.equal(grid[row][col] === "B", boxesOverlap(cell, footprint), `cell ${row},${col}`);
  }

  const available = lines.filter((line) => line.startsWith("? "));
  assert.ok(available.length > 0);
  for (const line of available) {
    const [, x, z, w, d, yaw] = /\((-?[\d.]+),(-?[\d.]+)\)\s+([\d.]+)×([\d.]+)\s+yaw=(-?[\d.]+)/.exec(line);
    assert.deepEqual(placementWarnings(withLamp, [{ x: +x, z: +z, w: +w, d: +d, yaw: +yaw }]), [], line);
  }
});

test("placement warnings use rotated dimensions and preserve the original placement indices", () => {
  const [a, b] = baseline.streets.find((road) => road.kind === "main").pts;
  const [roadX, roadZ] = a.map((value, i) => (value + b[i]) / 2);
  const house = baseline.houses[0];
  const station = baseline.stations.find((st) => st.kind === "site");
  assert.ok(station);
  const narrow = { w: .012, d: .012, yaw: .3 };
  const nearEdge = { x: baseline.edge(0) - .016, z: 0, w: .006, d: .050, yaw: 0 };
  assert.deepEqual(placementWarnings(baseline, [nearEdge]), []);
  const warnings = placementWarnings(baseline, [
    { ...narrow, x: 0, z: 0, placementIndex: 4 },
    { ...narrow, x: roadX, z: roadZ, id: "bp29:sample" },
    { ...narrow, x: house.x, z: house.z, placementIndex: 19 },
    { ...narrow, x: station.x, z: station.z, placementIndex: 32 },
    { ...nearEdge, yaw: Math.PI / 2, placementIndex: 51 },
  ]);
  assert.equal(warnings.length, 5);
  assert.match(warnings[0], /placements\[4\].*广场/);
  assert.match(warnings[1], /placements\[29\].*道路/);
  assert.match(warnings[2], /placements\[19\].*住宅.*重叠/);
  assert.match(warnings[3], /placements\[32\].*工地.*重叠/);
  assert.match(warnings[4], /placements\[51\].*海岸/);
});

test("checks include existing and sibling placements without colliding with the same index", () => {
  assert.deepEqual(placementWarnings(baseline, [lamp]), []);
  assert.deepEqual(placementWarnings(withLamp, [lamp]), []);
  const [existing] = placementWarnings(withLamp, [{ ...lamp, placementIndex: 99 }]);
  assert.match(existing, /placements\[99\].*重叠/);
  const warnings = placementWarnings(baseline, [lamp, { ...lamp, placementIndex: 29 }]);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /placements\[17\].*重叠/);
  assert.match(warnings[1], /placements\[29\].*重叠/);
  assert.equal(baseline.extraLots.length, 0);
  assert.deepEqual(withLamp.extraLots.map(({ placementIndex }) => placementIndex), [17]);
});

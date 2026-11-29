// What grows an island (docs/M3b-world.md §13): the tokens its conversations wrote → its level (auto ×
// multiplier, or a manual level), its project's files → its size, its conversations → its homes; the
// project-size route counts files without reading them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_GROWTH, PROJECT_BONUS, SIZE_K_MAX, contentSize, devPoints, estimateTokens, housesOf, islandSize, islandSizeOf, levelAt, normGrowth, projectSize } from "../src/shared/growth.js";
import { countFiles, projectSizeRoutes } from "../lib/host-project-size.js";

test("points from tokens: 2000 output tokens = 1 point; unknown tokens estimated from turns", () => {
  assert.equal(devPoints({ tokens: 60000 }), 30);
  assert.equal(devPoints({ tokens: -5 }), 0);
  assert.equal(estimateTokens({ turns: 10, tools: 40 }), 42000);
});

test("growth settings: normalised, manual levels", () => {
  assert.deepEqual(normGrowth(null), DEFAULT_GROWTH);
  assert.deepEqual(normGrowth({ mode: "manual" }), { mode: "manual", mult: 1, level: 1, sizeK: 1 });
  assert.equal(normGrowth({ mult: 3 }).mult, 1, "only the offered multipliers");
  assert.equal(normGrowth({ mode: "manual", level: 9 }).level, 1);
  assert.equal(levelAt(6).name, "城市");
  assert.equal(levelAt(4).next, null);
});

test("island size from the project and the people together, growing fast at first, then ever more slowly", () => {
  assert.ok(Math.abs(projectSize(0) - 1) < 1e-9);
  assert.ok(projectSize(100) > 1.45 && projectSize(100) < 1.6);
  assert.ok(projectSize(2000) > 2.15 && projectSize(2000) < 2.3);
  assert.ok(projectSize(10000) < projectSize(20000) && projectSize(20000) - projectSize(10000) < 0.2, "grows ever more slowly");
  // a handful of conversations is already a town's worth; the next ones add less and less
  assert.ok(Math.abs(islandSize(0) - 1) < 1e-9);
  assert.ok(islandSize(6) > 1.8 && islandSize(6) < 1.9);
  assert.ok(islandSize(30) > 2.65 && islandSize(30) < 2.8);
  assert.ok(islandSize(6) - islandSize(3) > islandSize(30) - islandSize(27), "grows ever more slowly");
  // the size follows the content (homes and level); the project only adds a little (2026-11-27)
  assert.equal(islandSizeOf({ files: null, conversations: 6 }), contentSize(housesOf(6), null), "no count: by the homes");
  const small = islandSizeOf({ files: null, conversations: 3, level: 6 });
  const bigRepo = islandSizeOf({ files: 20000, conversations: 3, level: 6 });
  assert.ok(bigRepo > small && bigRepo <= small * (1 + PROJECT_BONUS) + 1e-9, "a big repository adds at most PROJECT_BONUS");
  assert.ok(islandSizeOf({ files: 500, conversations: 10, level: 6 }) > islandSizeOf({ files: 500, conversations: 4, level: 6 }), "more homes, more land");
  assert.equal(islandSizeOf({ conversations: 8, level: 6 }), islandSizeOf({ conversations: 8, level: 1 }), "not from the level: a level-up must not move a building");
  assert.ok(islandSizeOf({ conversations: 30, level: 6 }) < 2, "thirty conversations: a town, not a continent");
  // apprentices need a little room too
  assert.ok(islandSizeOf({ files: null, conversations: 2, apprentices: 6 }) > islandSizeOf({ files: null, conversations: 2 }));
  // an archipelago's land is spread over islets: drawn bigger, its main island has a town's room too
  assert.ok(Math.abs(islandSizeOf({ conversations: 6, terrain: "archipelago" }) - contentSize(housesOf(6)) * 1.15) < 1e-9);
  // the player's slider: x 0.7 ... x 1.5 of that
  assert.ok(Math.abs(islandSizeOf({ conversations: 6, sizeK: 1.5 }) - contentSize(housesOf(6)) * 1.5) < 1e-9);
  assert.ok(Math.abs(islandSizeOf({ conversations: 6, sizeK: 9 }) - contentSize(housesOf(6)) * SIZE_K_MAX) < 1e-9);
  assert.equal(normGrowth({ sizeK: 0.73 }).sizeK, 0.75);
  // the slider cannot shrink an island below room for its homes; odd shapes get a little more land
  assert.equal(islandSizeOf({ conversations: 30, sizeK: 0.75 }), islandSizeOf({ conversations: 30 }), "fourteen homes: no smaller");
  assert.ok(islandSizeOf({ conversations: 2, sizeK: 0.75 }) < islandSizeOf({ conversations: 2 }), "two homes: smaller");
  assert.ok(islandSizeOf({ conversations: 10, shape: "oval" }) > islandSizeOf({ conversations: 10, shape: "round" }));
  assert.equal(normGrowth({ sizeK: "big" }).sizeK, 1);
  // homes: one each for the first four, then one per two, then one per three; two at least, 18 at most
  assert.deepEqual([0, 1, 2, 4, 6, 8, 12, 18, 24, 30, 40, 80].map(housesOf), [1, 2, 2, 4, 5, 6, 8, 10, 12, 14, 18, 18]);
});

test("project size: counts files, skips dependencies and hidden folders, refuses WSL paths on Windows", async () => {
  const root = mkdtempSync(join(tmpdir(), "dshp-size-"));
  mkdirSync(join(root, "src", "a"), { recursive: true });
  mkdirSync(join(root, "node_modules", "x"), { recursive: true });
  mkdirSync(join(root, ".cache"), { recursive: true });
  for (const f of ["README.md", "src/a/one.js", "src/two.js", "node_modules/x/i.js", ".cache/c", ".hidden"]) writeFileSync(join(root, f), "x");
  assert.deepEqual(await countFiles(root), { files: 3, capped: false });
  assert.equal((await countFiles(root, { maxFiles: 2 })).capped, true);
  const [nativeRoute] = projectSizeRoutes({ count: countFiles });
  const nativeRes = await nativeRoute.fetch(new Request(`http://localhost/api/dsh-planet/project-size?paths=${encodeURIComponent(JSON.stringify([root, join(root, "README.md")]))}`));
  const nativeBody = await nativeRes.json();
  assert.equal(nativeBody.sizes[root].files, 3);
  assert.equal(nativeBody.sizes[join(root, "README.md")].error, "not-a-folder");

  const [winRoute] = projectSizeRoutes({ platform: "win32", count: countFiles });
  const winRes = await winRoute.fetch(new Request(`http://localhost/api/dsh-planet/project-size?paths=${encodeURIComponent(JSON.stringify(["/home/u/p"]))}`));
  const winBody = await winRes.json();
  assert.equal(winBody.sizes["/home/u/p"].error, "unreachable");
});

test("buildWorld: level by setting, size by project, the other islands unchanged", async () => {
  const { makePreset } = await import("../dev/presets.js");
  const { buildWorld } = await import("../src/model/index.js");
  const base = buildWorld(makePreset("busy"));
  const isl = base.islands.find((i) => i.kind === "workspace");
  const other = base.islands.find((i) => i.kind === "workspace" && i.id !== isl.id);
  const at = (islandGrowth, projectSizes = {}) => buildWorld({ ...makePreset("busy"), islandGrowth, projectSizes });
  const manual = at({ [isl.id]: { mode: "manual", level: 2 } });
  assert.equal(manual.islands.find((i) => i.id === isl.id).growth.level, 2);
  assert.equal(manual.islands.find((i) => i.id === other.id).growth.level, other.growth.level);
  const slow = at({ [isl.id]: { mode: "auto", mult: 0.5 } }).islands.find((i) => i.id === isl.id).growth;
  assert.equal(slow.points, Math.round(isl.growth.dev.work * 0.5));
  // the project's size sizes the island with its people; its homes stay the conversations'
  const sized = at({}, { [isl.id]: { files: 2000, source: "git" } }).islands.find((i) => i.id === isl.id);
  assert.equal(sized.growth.size, islandSizeOf({ files: 2000, conversations: sized.residents, terrain: sized.style.terrain, level: sized.growth.level }));
  // (a big project adds a little: the content sets the size, 2026-11-27)
  assert.ok(sized.growth.size > isl.growth.size && sized.growth.size <= isl.growth.size * (1 + PROJECT_BONUS) + 1e-9);
  const roomy = at({ [isl.id]: { sizeK: 1.5 } }).islands.find((i) => i.id === isl.id);
  assert.ok(Math.abs(roomy.growth.size - isl.growth.size * 1.5) < 1e-9, "the size slider");
  assert.equal(sized.growth.houses.length, isl.growth.houses.length);
  assert.equal(sized.growth.dev.projectFiles, 2000);
  assert.equal(isl.growth.dev.projectError, "pending");
});

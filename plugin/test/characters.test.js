// node --test test/characters.test.js — headless checks for the character layer (no WebGL needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Scene, Vector3, PerspectiveCamera } from "three";
import { createCharacterLayer, POSES, PROPS } from "../src/scene/characters/index.js";
import { DEFAULT_PROP } from "../src/scene/characters/poses.js";

const G = 0.045;
function makeLayer(extra = {}) {
  const scene = new Scene();
  const q = new Quaternion();
  const layer = createCharacterLayer({
    scene, capacity: 8,
    frameOf: (id) => (id === "gone" ? null : { position: new Vector3(0, 1, 0), quaternion: q, groundY: G, waterY: 0 }),
    route: (_id, from, to) => [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.01], to],
    ...extra,
  });
  return { scene, layer };
}

function everyone(extra = {}) {
  return POSES.map((pose, i) => ({
    id: `p${i}`, islandId: "a", target: [(i % 5) * 0.06 - 0.12, Math.floor(i / 5) * 0.07 - 0.07], facing: 0,
    pose, prop: DEFAULT_PROP[pose] ?? (pose === "stand" ? "antenna" : null), loop: null, door: [0, 0.15],
    scale: 1, sub: false, tint: 0x4c9aff, ...extra,
  }));
}

test("exports", () => {
  // M1's 15 poses + M3a's 12 (stations and idle activities) + M4's 4 (leisure)
  assert.equal(POSES.length, 31);
  for (const pose of ["arcade", "chess", "drink", "tea"]) assert.ok(POSES.includes(pose), pose);
  for (const pose of ["build", "code", "operate", "blueprint", "telescope", "whiteboard", "radio", "sweep", "water", "stretch", "stargaze", "chat"]) assert.ok(POSES.includes(pose), pose);
  assert.deepEqual([...PROPS].sort(), ["antenna", "book", "box", "broom", "can", "cup", "flag", "hammer", "magnifier", "marker", "radio", "rod", "terminal"]);
});

test("draw calls stay constant with people count; ≤ 31 meshes (M4: the cup)", () => {
  const { layer, scene } = makeLayer();
  layer.setPeople(everyone());
  for (let i = 0; i < 30; i++) layer.update(i / 30, 1 / 30);
  const a = layer.stats();
  assert.ok(a.meshes <= 31, `meshes ${a.meshes}`);
  const many = [];
  for (let k = 0; k < 10; k++) for (const p of everyone()) many.push({ ...p, id: `${p.id}-${k}` });
  layer.setPeople(many); // grows capacity
  for (let i = 0; i < 30; i++) layer.update(1 + i / 30, 1 / 30);
  const b = layer.stats();
  assert.equal(b.meshes, a.meshes);
  assert.ok(b.calls <= 30);
  assert.equal(scene.children.length, a.meshes);
});

test("first setPeople places everyone at the destination; feet / bottom on the ground; no NaN", () => {
  const { layer } = makeLayer();
  layer.setPeople(everyone());
  for (let f = 0; f < 200; f++) {
    layer.update(f / 30, 1 / 30);
    for (const p of layer.positions()) {
      assert.ok([p.x, p.y, p.z].every(Number.isFinite), `${p.id} NaN`);
      assert.equal(p.walking, false, `${p.id} should not walk on first placement`);
      const off = p.y - p.hop - G;
      assert.ok(Math.abs(off) < 0.0013, `${p.pose} t=${(f / 30).toFixed(2)}: lowest point off ground by ${off.toFixed(5)}`);
    }
  }
});

test("M3b §12: on a curved island people stand on the ground under them (groundAt), square to the planet there", () => {
  const R = 1.1;
  const groundAt = (x, z) => G - (R - Math.sqrt(R * R - x * x - z * z));
  const q = new Quaternion();
  const scene = new Scene();
  const layer = createCharacterLayer({
    scene, capacity: 8,
    frameOf: (id) => ({ position: new Vector3(0, R, 0), quaternion: q, groundY: G, waterY: 0, R, groundAt }),
    route: (_id, from, to) => [to],
  });
  // spread out to the edge of a big island (0.25 from the centre: the ground there is 0.03 lower)
  const people = everyone().map((p, i) => ({ ...p, target: [Math.cos(i) * (0.06 + (i % 5) * 0.05), Math.sin(i) * (0.06 + (i % 5) * 0.05)] }));
  layer.setPeople(people);
  let far = 0;
  for (let f = 0; f < 120; f++) {
    layer.update(f / 30, 1 / 30);
    for (const p of layer.positions()) {
      const off = p.y - p.hop - groundAt(p.x, p.z);
      assert.ok(Math.abs(off) < 0.0016, `${p.pose} at ${Math.hypot(p.x, p.z).toFixed(3)}: lowest point off the curved ground by ${off.toFixed(5)}`);
      if (Math.hypot(p.x, p.z) > 0.2) far++;
    }
  }
  assert.ok(far > 0, "some people stood far out, where the ground has dropped");
  // their heads lean out with the planet's normal: the anchor above the head is along the normal
  const p = layer.positions().find((x) => x.pose === "stand" && Math.hypot(x.x, x.z) > 0.1) ?? layer.positions().find((x) => x.pose === "stand");
  const a = layer.anchorOf(p.id, new Vector3());
  const foot = new Vector3(p.x, groundAt(p.x, p.z) + R, p.z);
  const n = foot.clone().normalize(), up = a.clone().sub(foot);
  assert.ok(up.normalize().dot(n) > 0.97, `the head stands along the planet's normal (${up.dot(n).toFixed(3)})`);
});

test("moving targets walk via route in 0.5–1.5 s; removed people walk to the door and vanish", () => {
  const { layer } = makeLayer();
  const ppl = everyone();
  layer.setPeople(ppl);
  layer.update(0, 0);
  const moved = ppl.map((p) => ({ ...p, target: [p.target[0] + 0.05, p.target[1]] }));
  layer.setPeople(moved);
  let t = 0;
  layer.update(t, 0);
  assert.ok(layer.positions().every((p) => p.walking), "everyone walks");
  while (t < 0.45) { t += 1 / 60; layer.update(t, 1 / 60); }
  assert.ok(layer.positions().some((p) => p.walking), "still walking at 0.45 s");
  while (t < 1.6) { t += 1 / 60; layer.update(t, 1 / 60); }
  for (const p of layer.positions()) {
    assert.equal(p.walking, false);
    const tgt = moved.find((m) => m.id === p.id).target;
    if (!["carry", "think", "panic", "lookout", "walk", "telescope", "whiteboard", "sweep"].includes(p.pose)) assert.ok(Math.hypot(p.x - tgt[0], p.z - tgt[1]) < 1e-3, `${p.id} at target`);
  }
  layer.setPeople(moved.slice(0, 3));
  assert.equal(layer.stats().people, POSES.length, "leavers still there while walking home");
  while (t < 4) { t += 1 / 60; layer.update(t, 1 / 60); }
  assert.equal(layer.stats().people, 3);
});

test("someone already standing where a new stroll loop starts strolls on (no stale step from the walk before)", () => {
  // (a four-point route: after it the walker's step index is 4; the loop below has 2 points)
  const { layer } = makeLayer({ route: (_id, from, to) => [[from[0], to[1]], [(from[0] + to[0]) / 2, to[1]], [to[0], (from[1] + to[1]) / 2], to] });
  const p0 = { ...everyone().find((p) => p.pose === "stand"), id: "w", target: [0, 0], loop: null };
  layer.setPeople([p0]);
  layer.update(0, 0);
  layer.setPeople([{ ...p0, target: [0.05, 0.05] }]);
  let t = 0;
  while (t < 2) { t += 1 / 60; layer.update(t, 1 / 60); }
  assert.ok(Math.hypot(layer.positions()[0].x - 0.05, layer.positions()[0].z - 0.05) < 1e-6, "arrived");
  layer.setPeople([{ ...p0, target: [0.05, 0.05], loop: [[0.05, 0.05], [0.09, 0.05]] }]);
  for (let i = 0; i < 120; i++) { t += 1 / 60; layer.update(t, 1 / 60); }
  const p = layer.positions()[0];
  assert.ok([p.x, p.y, p.z].every(Number.isFinite));
  assert.ok(p.x > 0.05 + 1e-4, "strolls along the loop");
});

test("new people come out of the door", () => {
  const { layer } = makeLayer();
  layer.setPeople([]);
  layer.update(0, 0);
  layer.setPeople(everyone().slice(0, 1));
  layer.update(0.0, 0);
  layer.update(0.05, 0.05);
  const p = layer.positions()[0];
  assert.ok(p.walking);
  assert.ok(Math.hypot(p.x - 0, p.z - 0.15) < 0.02, "starts at the door");
});

test("anchorOf / pick / fastForward / isMoving / dispose", () => {
  const { layer, scene } = makeLayer();
  layer.setPeople(everyone());
  layer.update(0, 0);
  const v = layer.anchorOf("p0", new Vector3());
  assert.ok(v && v.y > 1 + G + 0.04 && v.y < 1 + G + 0.07, `anchor y ${v?.y}`);
  assert.equal(layer.anchorOf("nope", new Vector3()), null);
  const cam = new PerspectiveCamera(38, 1, 0.01, 10);
  cam.position.set(0, 1.6, 0.5); cam.lookAt(0, 1.05, 0); cam.updateMatrixWorld();
  _ = 0;
  const pos = new Vector3(); layer.anchorOf("p7", pos);
  // chest is a bit below the anchor; project it and pick right there
  const pr = pos.clone().add(new Vector3(0, -0.03, 0)).project(cam);
  const id = layer.pick((pr.x * 0.5 + 0.5) * 800, (-pr.y * 0.5 + 0.5) * 800, cam, 800, 800);
  assert.ok(id, "picked someone");
  assert.equal(layer.isMoving(), true);
  layer.setPeople([{ ...everyone()[2], id: "s" }]); // sit: calm
  layer.fastForward(5);
  layer.update(10, 1 / 30);
  layer.update(10.5, 0.5);
  assert.equal(layer.isMoving(), false);
  layer.dispose();
  assert.equal(scene.children.length, 0);
});
var _;

// ---------------------------------------------------------------- M2: packs and animation sets
import { readFileSync } from "node:fs";
import { compileAnimSet, applyClip } from "../src/scene/characters/anims.js";
import { F } from "../src/scene/characters/poses.js";

const PACKS = new URL("../packs/", import.meta.url);
const TEST_PACKS = new URL("../dev/test-packs/", import.meta.url);
const readPack = (id, file) => readFileSync(new URL(`${id}/${file}`, id.startsWith("test-") ? TEST_PACKS : PACKS));
// GLTFLoader in node: `self` for blob URLs, and no real image decoding (the face texture stays blank)
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
const fileFetch = async (url) => {
  const [id, file] = decodeURIComponent(url).replace(/^packs\//, "").split("/");
  const b = readPack(id, file);
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};
const blocksDesc = () => ({ ...JSON.parse(readPack("test-blocks", "pack.json")), base: "packs/test-blocks/" });

test("anims: compile, interpolate (loop wraps smoothly), fall back, reject junk", () => {
  const set = compileAnimSet(JSON.parse(readPack("lively", "anims.json")));
  assert.equal(set.id, "lively");
  assert.ok(set.poses.includes("cheer") && set.poses.includes("walk"));
  const P = new Float32Array(F.N).fill(-99);
  applyClip(set.clips.cheer, P, 0.42);
  assert.ok(Math.abs(P[F.BOB] - 13) < 1e-6, "key value hit exactly");
  assert.equal(P[F.QZ], -99, "joints without keys are left alone");
  applyClip(set.clips.cheer, P, 0.84 * 3 + 0.42);
  assert.ok(Math.abs(P[F.BOB] - 13) < 1e-6, "loops");
  // continuity across the loop seam
  const a = new Float32Array(F.N), b = new Float32Array(F.N);
  applyClip(set.clips.stand, a, 2.4 - 1e-4); applyClip(set.clips.stand, b, 2.4 + 1e-4);
  assert.ok(Math.abs(a[F.ROLL] - b[F.ROLL]) < 1e-3);
  const c = new Float32Array(F.N).fill(5);
  applyClip(set.clips.walk, c, 0.25, true);
  assert.equal(c[F.LZ], 5, "keepHands leaves the hands");
  assert.ok(Math.abs(c[F.BOB] - 1.4) < 1e-6);
  assert.throws(() => compileAnimSet({ kind: "anims", poses: { nope: { keys: [{ t: 0, F: { BOB: 1 } }] } } }));
  assert.throws(() => compileAnimSet({ kind: "parts" }));
  const odd = compileAnimSet({ poses: { sit: { loop: false, duration: 1, keys: [{ t: 0, F: { BOB: 0, XYZ: 3 } }, { t: 1, F: { BOB: 2 } }] } } });
  assert.ok(odd.warnings.some((w) => /XYZ/.test(w)));
  const d = new Float32Array(F.N);
  applyClip(odd.clips.sit, d, 7); assert.equal(d[F.BOB], 2, "a non-looping clip holds its last value");
});

test("anims: a data set keeps everyone on the ground, switching back and forth is smooth", () => {
  const { layer } = makeLayer();
  layer.setPeople(everyone());
  layer.update(0, 0);
  layer.setAnims(JSON.parse(readPack("lively", "anims.json")));
  assert.equal(layer.stats().anims, "lively");
  let prev = new Map(layer.positions().map((p) => [p.id, p]));
  for (let f = 1; f < 240; f++) {
    if (f === 120) layer.setAnims(null);
    layer.update(f / 60, 1 / 60);
    for (const p of layer.positions()) {
      assert.ok([p.x, p.y, p.z].every(Number.isFinite), `${p.id} NaN`);
      assert.ok(Math.abs(p.y - p.hop - G) < 0.0013, `${p.pose}: off the ground`);
      const q = prev.get(p.id);
      assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.003, `${p.pose} jumped at frame ${f}`);
    }
    prev = new Map(layer.positions().map((p) => [p.id, p]));
  }
  assert.equal(layer.stats().anims, "default");
});

test("anims: the built-in 女仆 set compiles cleanly and keeps everyone (sub-agents too) on the ground", () => {
  const json = JSON.parse(readPack("maid", "anims.json"));
  const set = compileAnimSet(json);
  assert.equal(set.name, "女仆");
  assert.deepEqual(set.warnings, []);
  for (const pose of ["stand", "sit", "sleep", "read", "type", "fish", "panic"]) assert.ok(set.poses.includes(pose), pose);
  for (const sub of [false, true]) {
    const { layer } = makeLayer({ capacity: 40 });
    layer.setPeople(everyone({ sub, scale: sub ? 0.72 : 1 }));
    layer.setAnims(json);
    for (let f = 0; f < 300; f++) {
      layer.update(f / 60, 1 / 60);
      for (const p of layer.positions()) {
        assert.ok([p.x, p.y, p.z].every(Number.isFinite), `${p.id} NaN`);
        assert.ok(Math.abs(p.y - p.hop - G) < 0.0013, `${p.pose}: off the ground at frame ${f}`);
      }
    }
  }
});

test("parts pack: loads from a glb; slots, outlines and mirrored hands/legs; draw calls stay constant", async () => {
  const { layer, scene } = makeLayer({ fetchImpl: fileFetch });
  layer.setPeople(everyone());
  for (let i = 0; i < 10; i++) layer.update(i / 30, 1 / 30);
  const before = layer.positions();
  const info = await layer.setPack(blocksDesc());
  assert.equal(info.id, "test-blocks");
  assert.equal(info.shading, "toon");
  assert.deepEqual(info.warnings, []);
  for (const s of ["torso", "head", "hair", "hairBack", "eyes", "arm", "armUpper", "armLower", "hand", "leg", "tail"]) assert.ok(info.slots.includes(s), s);
  const after = layer.positions();
  assert.deepEqual(after.map((p) => [p.id, p.x, p.z, p.walking]), before.map((p) => [p.id, p.x, p.z, p.walking]), "nobody moved");
  for (let i = 10; i < 70; i++) layer.update(i / 30, 1 / 30);
  const a = layer.stats();
  assert.ok(a.outlineCalls >= 8, `outlines ${a.outlineCalls}`);
  const many = [];
  for (let k = 0; k < 6; k++) for (const p of everyone()) many.push({ ...p, id: `${p.id}-${k}` });
  layer.setPeople(many);
  for (let i = 0; i < 30; i++) layer.update(3 + i / 30, 1 / 30);
  const b = layer.stats();
  assert.equal(b.meshes, a.meshes);
  assert.ok(b.calls <= a.calls + 2, `calls ${a.calls} → ${b.calls}`);
  assert.equal(scene.children.length, b.meshes);
  const hands = layer.meshes().filter((m) => m.name === "dsh-chars:hand");
  assert.equal(hands.length, 1);
  const side = hands[0].geometry.attributes.aSide.array;
  assert.deepEqual([side[0], side[1], side[2], side[3]], [0, 1, 0, 1], "left, right, left, right");
  for (const m of layer.meshes()) {
    const arr = m.instanceMatrix.array;
    for (let i = 0; i < m.count * 16; i++) assert.ok(Number.isFinite(arr[i]), `${m.name} NaN`);
  }
  for (const p of layer.positions()) assert.ok(Math.abs(p.y - p.hop - G) < 0.0013, `${p.pose} off the ground`);
  // and back to the built-in people: the same meshes as M1
  const back = await layer.setPack("chibi");
  assert.equal(back.id, "chibi");
  layer.update(5, 1 / 30);
  assert.equal(layer.stats().meshes, 31);
  assert.equal(scene.children.length, 31);
  layer.dispose();
  assert.equal(scene.children.length, 0);
});

test("parts pack: a bad pack is rejected and the people keep theirs; a newer switch wins", async () => {
  const { layer } = makeLayer({ fetchImpl: fileFetch });
  layer.setPeople(everyone());
  layer.update(0, 0);
  await assert.rejects(layer.setPack({ ...blocksDesc(), parts: { torso: "torso" } }), /head|leg/);
  assert.equal(layer.pack().id, "chibi");
  await assert.rejects(layer.setPack({ ...blocksDesc(), rig: "other" }));
  const slow = layer.setPack(blocksDesc());
  const fast = layer.setPack("chibi");
  assert.equal((await slow).superseded, true);
  assert.equal((await fast).id, "chibi");
  assert.equal(layer.pack().id, "chibi");
});

// ---------------------------------------------------------------- M3a: turns, stations, who stands where
import { IDLE_TURNS, JOBS, WORK_TURNS, jobsFor, turnClock } from "../src/scene/jobs.js";
import { BODY_R, layoutIsland, routeOn, spotProblem } from "../src/scene/islands.js";
import { housesOf, islandSize } from "../src/shared/growth.js";
import { STATION_ORDER, stationBudget } from "../src/scene/stations.js";
import { assignPeople, bridgeHop, freeAgentIsland, homeOf, scaleOf } from "../src/scene/assign.js";

test("M3a turns: a pure function of id and time; every 20–30 s; staggered; idle starts at the model's activity", () => {
  const p = { id: "s007", state: "working", activity: "edit" };
  for (const t of [0, 13.3, 1e6, 1.7e9]) assert.deepEqual(jobsFor(p, t), jobsFor({ ...p }, t));
  for (const [fam, list] of Object.entries(WORK_TURNS)) {
    const seen = new Set();
    let prev = null, changes = 0;
    for (let t = 0; t < 600; t += 0.5) {
      const j = jobsFor({ id: `w-${fam}`, state: "working", activity: fam }, t);
      assert.deepEqual([...j].sort(), [...list].sort(), `${fam}: every job of the family, once`);
      seen.add(j[0]);
      if (prev && j[0] !== prev) changes++;
      prev = j[0];
    }
    assert.equal(seen.size, list.length, `${fam} goes round all its jobs`);
    if (list.length > 1) assert.ok(changes >= 19 && changes <= 31, `${fam}: ${changes} changes in 600 s`);
  }
  const clocks = Array.from({ length: 24 }, (_, i) => turnClock(`x${i}`, [20, 30]));
  for (const c of clocks) assert.ok(c.period >= 20 && c.period <= 30 && c.phase >= 0 && c.phase < c.period);
  const nextSwitch = new Set(clocks.map((c) => Math.round(c.period - c.phase)));
  assert.ok(nextSwitch.size >= 12, "a crowd does not switch together");
  // idle: the first turn after stopping is the model's own activity; stargazing only at night
  for (const a of ["stroll", "fish", "sit"]) {
    const idle = { id: `i-${a}`, state: "idle", activity: a, updatedAt: 1_700_000_000_000 };
    assert.equal(jobsFor(idle, 1_700_000_000)[0], a === "stroll" ? "stroll" : a);
    let day = new Set(), night = new Set();
    for (let t = 0; t < 3000; t += 5) { day.add(jobsFor(idle, 1_700_000_000 + t)[0]); night.add(jobsFor(idle, 1_700_000_000 + t, { night: true })[0]); }
    assert.ok(!day.has("stargaze") && night.has("stargaze"));
    assert.equal(night.size, new Set(IDLE_TURNS).size); // ("leisure" comes round twice)
  }
  assert.ok(["sleepDoor", "sleepTree"].includes(jobsFor({ id: "z", state: "idle", activity: "doze" }, 5)[0]));
  // waiting for the player (请示 / 有话问你 / 交差): idle turns like anyone else, the bubble reminds; 出事: no turns
  for (const state of ["waiting", "done"]) {
    const j = jobsFor({ id: "q", state, activity: state }, 5);
    assert.ok(Array.isArray(j) && IDLE_TURNS.includes(j[0]), `${state}: ${j}`);
    assert.ok(!jobsFor({ id: "q", state, activity: state }, 5, { night: false }).some((x) => JOBS[x].night));
  }
  assert.equal(jobsFor({ id: "q", state: "error", activity: "error" }, 5), null);
  assert.equal(jobsFor({ id: "h", state: "working", activity: "help", sub: true }, 5), null);
  for (const j of Object.values(JOBS)) assert.ok(POSES.includes(j.pose), j.pose);
});

/** Is there a walkable way (segments sampled every 1.5 mm stay out of houses, trees, stations, the sea)? */
function walkable(L, from, to) {
  const path = routeOn(L, from, to);
  let [x, z] = from;
  for (const [nx, nz] of path) {
    const d = Math.hypot(nx - x, nz - z), n = Math.max(1, Math.ceil(d / 0.0015));
    for (let i = 1; i <= n; i++) {
      const px = x + ((nx - x) * i) / n, pz = z + ((nz - z) * i) / n;
      // the last stretch may brush the thing you walk up to (a door, a desk)
      if (Math.hypot(px - to[0], pz - to[1]) < 0.012) continue;
      if (spotProblem(L, px, pz)) return false;
    }
    x = nx; z = nz;
  }
  return true;
}
// M3b: islands grow (size from residents, homes ⌈n/3⌉, a level) and have a terrain type
const TERRAIN_IDS = ["plain", "hills", "cliffs", "lake", "archipelago"];
const islandOf = (residents, seed, wsl = false, { terrain, level } = {}) => ({
  id: `t${residents}-${seed}`, kind: "workspace", wsl, residents, houses: housesOf(residents), seed: (seed * 2654435761) >>> 0, slot: 0,
  growth: { size: islandSize(residents), level: level ?? 1 + (seed % 6), houses: Array.from({ length: housesOf(residents) }, (_, i) => ({ floors: 1 + ((seed + i) % 3) })), lively: true },
  style: { biome: wsl ? "snow" : "meadow", houseStyle: "cottage", terrain: terrain ?? TERRAIN_IDS[(residents + seed) % 5], palette: 0, extras: [], preset: null, custom: false },
});

test("M3a stations: by priority and island size; reachable; clear of houses, trees, water and every M1 place", () => {
  let total = 0;
  for (const residents of [1, 3, 6, 9, 14, 25, 40]) for (const seed of [11, 22, 33, 44]) for (const wsl of [false, true]) {
    const L = layoutIsland(islandOf(residents, seed, wsl));
    assert.equal(L.houses.length, housesOf(residents), `${residents}/${seed}: every home is there`);
    const kinds = L.stations.map((st) => st.kind);
    total += kinds.length;
    assert.ok(kinds.length <= stationBudget(L.r) && kinds.length >= 3, `${residents}/${seed}: ${kinds}`);
    for (let i = 1; i < kinds.length; i++) assert.ok(STATION_ORDER.indexOf(kinds[i - 1]) < STATION_ORDER.indexOf(kinds[i]), "priority order");
    assert.deepEqual(kinds.slice(0, 3), ["site", "machine", "desk"], `${residents}/${seed}: the work stations come first`);
    const start = L.loop[0];
    const m1 = [...L.spots.dock, ...L.spots.workshop, ...L.spots.shore, ...L.spots.cheer, ...L.spots.sit, ...L.houses.flatMap((h) => [h.door, ...h.front, ...h.side])];
    for (const st of L.stations) {
      for (const [x, z] of st.slots) {
        assert.equal(spotProblem(L, x, z), null, `${st.kind} slot`);
        assert.ok(walkable(L, start, [x, z]), `${residents}/${seed}${wsl ? " wsl" : ""}: ${st.kind} slot reachable`);
        for (const q of m1) assert.ok(Math.hypot(q[0] - x, q[1] - z) >= 2 * BODY_R, `${st.kind} slot on an M1 spot`);
      }
      for (const b of st.blocks) {
        for (const h of L.houses) assert.ok(Math.hypot(h.x - b.x, h.z - b.z) > Math.min(h.w, h.d) / 2 + b.rad, `${st.kind} in a house`);
        for (const t of L.trees) assert.ok(Math.hypot(t.x - b.x, t.z - b.z) > 0.009 + b.rad, `${st.kind} in a tree`);
        assert.ok(L.inside(b.x, b.z, b.rad), `${st.kind} off the grass`);
      }
    }
    // M1's places are still there and still reachable
    assert.ok(L.spots.workshop.length >= 6 && L.spots.shore.length >= 4 && L.spots.dock.length >= 2, `${residents}/${seed}: ${L.spots.workshop.length} work, ${L.spots.shore.length} shore, ${L.spots.dock.length} dock`);
    for (const q of [...L.spots.workshop, ...L.spots.shore, ...L.spots.dock.slice(0, 1), ...L.houses.map((h) => h.door)]) {
      assert.equal(spotProblem(L, q[0], q[1]), null, `${residents}/${seed}: spot (${q[0].toFixed(3)}, ${q[1].toFixed(3)})`);
      assert.ok(walkable(L, start, [q[0], q[1]]), `${residents}/${seed}: M1 spot (${q[0].toFixed(3)}, ${q[1].toFixed(3)}) reachable`);
    }
    for (const q of [...L.spots.tree, ...L.chatPairs.flat()]) assert.equal(spotProblem(L, q[0], q[1]), null);
  }
  assert.ok(total > 7 * 4 * 2 * 4, "most islands get most stations");
});

function crowd(n, islandId, now) {
  const fams = ["edit", "edit", "run", "run", "read", "search", "web", "agent", "think", "edit"];
  const out = [];
  for (let i = 0; i < n; i++) {
    const working = i < 10;
    const activity = working ? fams[i % fams.length] : ["stroll", "fish", "sit", "doze"][i % 4];
    out.push({
      id: `c${i}`, islandId, parentId: null, sub: false, state: working ? "working" : "idle", activity,
      spot: working ? "workshop" : activity === "doze" ? "door" : activity === "stroll" ? "roam" : activity === "fish" ? "shore" : "plaza",
      pose: "stand", prop: null, house: i % 3, updatedAt: now - i * 60000,
    });
  }
  return out;
}

test("M3a assignment: at most one person per station slot, nobody on top of anybody, stations get used", () => {
  const now = 1_700_000_000_000;
  for (const [residents, seed] of [[25, 66], [14, 55], [3, 22]]) {
    const L = layoutIsland(islandOf(residents, seed));
    const people = crowd(14, "a", now);
    let assigned = new Map();
    const jobsSeen = new Set();
    for (let t = now / 1000; t < now / 1000 + 900; t += 3.7) {
      const night = Math.floor(t / 97) % 2 === 1;
      const r = assignPeople({ people, layoutOf: () => L, assigned, t, night });
      assigned = r.assigned;
      assert.equal(r.out.length, people.length, "everyone placed once");
      assert.equal(new Set(r.out.map((o) => o.person.id)).size, people.length);
      const slots = new Set();
      for (const o of r.out) {
        if (o.job) jobsSeen.add(o.job);
        if (o.job && JOBS[o.job].station) {
          const key = `${o.pool}|${o.target[0].toFixed(5)},${o.target[1].toFixed(5)}`;
          assert.ok(!slots.has(key), `two people at ${key}`);
          slots.add(key);
          assert.ok(L.spots[o.pool].some(([x, z]) => Math.hypot(x - o.target[0], z - o.target[1]) < 1e-9), `${o.job} at its station`);
        }
        if (!o.loop) assert.equal(spotProblem(L, o.target[0], o.target[1]), null, `${o.person.id} (${o.job}) on a bad spot`);
      }
      const rest = r.out.filter((o) => !o.loop);
      for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
        const d = Math.hypot(rest[i].target[0] - rest[j].target[0], rest[i].target[1] - rest[j].target[1]);
        assert.ok(d >= 2 * BODY_R - 1e-6, `${rest[i].person.id} (${rest[i].job}) / ${rest[j].person.id} (${rest[j].job}) ${d.toFixed(4)} apart`);
      }
      // a chat is always two people, face to face
      const chat = r.out.filter((o) => o.job === "chat");
      assert.equal(chat.length % 2, 0);
    }
    for (const kind of L.stations.map((st) => st.kind)) {
      const job = Object.keys(JOBS).find((j) => JOBS[j].pool === kind);
      assert.ok(jobsSeen.has(job), `${residents}: nobody ever worked at the ${kind} (${job})`);
    }
    assert.ok(jobsSeen.has("chat") && jobsSeen.has("sweep") && jobsSeen.has("stargaze"), [...jobsSeen].join(","));
  }
});

test("sub-agent stainless-steel basin hat & free agent bridge crossing", () => {
  // 1) Sub-agent wears inverted wide stainless-steel basin (no subAntenna); free agent (sub: false) wears no hat
  const { layer } = makeLayer();
  layer.setPeople([
    { id: "sub1", islandId: "a", target: [-0.04, 0], facing: 0, pose: "stand", prop: null, loop: null, door: [0, 0.1], scale: 0.72, sub: true, tint: 0x4c9aff },
    { id: "free1", islandId: "a", target: [0.04, 0], facing: 0, pose: "stand", prop: null, loop: null, door: [0, 0.1], scale: 0.72, sub: false, tint: 0x2ec4b6 },
  ]);
  layer.update(0.1, 1 / 60);
  const hatMesh = layer.meshes().find((m) => m.name === "dsh-chars:subHat");
  const antMesh = layer.meshes().find((m) => m.name === "dsh-chars:subAntenna");
  assert.equal(hatMesh.count, 1, "only the sub-agent wears the stainless-steel basin");
  assert.equal(antMesh.count, 0, "stainless-steel basin has no hard-hat antenna");
  assert.equal(hatMesh.material.isMeshMatcapMaterial, true, "basin uses chrome MeshMatcapMaterial");
  assert.ok(hatMesh.material.matcap && hatMesh.material.matcap.image.width >= 128, "basin has procedural chrome matcap texture");
  // Check basin proportions: wide shallow basin (mouth diameter ~3× height, wider than head 21.2 cu)
  hatMesh.geometry.computeBoundingBox();
  const bb = hatMesh.geometry.boundingBox;
  const mouthW = bb.max.x - bb.min.x;
  const basinH = bb.max.y - bb.min.y;
  assert.ok(mouthW > 29 && mouthW < 35, `wide basin mouth ${mouthW.toFixed(2)} cu`);
  assert.ok(mouthW / basinH > 2.7 && mouthW / basinH < 3.4, `shallow basin ratio D/H = ${(mouthW / basinH).toFixed(2)}`);
  assert.ok(bb.min.y >= 12.2 && bb.min.y <= 13.0, `rolled rim sits above forehead/eyes (${bb.min.y.toFixed(2)} cu)`);
  // Night light call works cleanly without throwing
  layer.setLight({ r: 0.34, g: 0.36, b: 0.48 });

  // 2) freeAgentIsland: roams across bridged islands during day, returns home at night
  const bridges = [{ a: "islA", b: "islB" }, { a: "islB", b: "islC" }];
  const freeP = { id: "fish-1", islandId: "islA", homeIslandId: "islA", free: true };
  const visited = new Set();
  for (let t = 0; t < 1500; t += 20) visited.add(freeAgentIsland(freeP, bridges, t, false));
  assert.ok(visited.has("islA") && visited.has("islB") && visited.has("islC"), `visited ${[...visited]}`);
  for (let t = 0; t < 300; t += 30) assert.equal(freeAgentIsland(freeP, bridges, t, true), "islA", "returns home at night");
  assert.equal(bridgeHop(bridges, "islA", "islC").nextId, "islB");
  // a free agent was a sub-agent: it keeps the small size, only the bowl goes
  assert.equal(scaleOf({ sub: false, free: true }), scaleOf({ sub: true }));
  assert.ok(scaleOf({ sub: false, free: true }) < scaleOf({ sub: false }));
  // homes by their own number: removing home 1 (blueprint.remove) must not move the residents of 2 and 3
  const gap = { houses: [{ i: 0 }, { i: 2 }, { i: 3 }] };
  assert.equal(homeOf(gap, 2).i, 2);
  assert.equal(homeOf(gap, 3).i, 3);
  assert.ok(homeOf(gap, 1), "a resident of the removed home lives in another one");
  assert.equal(homeOf(gap, undefined), null);
  assert.equal(bridgeHop(bridges, "islC", "islA").nextId, "islB");

  // 3) Character layer bridge crossing animation runs cleanly without NaN and arrives on destination island
  layer.setPeople([
    {
      id: "free1", islandId: "b", target: [0.02, 0.02], facing: 0, pose: "stand", prop: null, loop: null, door: [0, 0.1], scale: 1, sub: false, tint: 0x2ec4b6,
      bridge: {
        fromIslandId: "a", toIslandId: "b", fromEnd: [0.06, 0], toEnd: [-0.06, 0],
        deck: [[0.06, 1.05, 0], [0.08, 1.06, 0], [0.10, 1.06, 0], [0.12, 1.05, 0]],
      },
    },
  ]);
  let sawBridge = false;
  for (let f = 1; f <= 300; f++) {
    layer.update(0.1 + f / 60, 1 / 60);
    const pos = layer.positions().find((x) => x.id === "free1");
    assert.ok([pos.x, pos.y, pos.z].every(Number.isFinite));
    if (pos.onBridge) sawBridge = true;
  }
  assert.ok(sawBridge, "walked across the bridge deck");
  assert.equal(layer.positions().find((x) => x.id === "free1").islandId, "b", "arrived on destination island");
});

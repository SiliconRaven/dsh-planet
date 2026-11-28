// Continent mode layout (docs/M5-proposal.md 「大陆模式」 1–3, 7): grouping projects into at most `cap`
// continents by folder, and the block grid each continent's regions grow on — connected regions that
// never shrink, pushes that move whole regions outward without reshaping them, one landmass, a coast
// that encloses every block, all deterministic.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assignContinents, blocksFor, cellXY, continentCoast, continentRoads, defaultRelate, layoutContinent,
} from "../src/world/continent.js";

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const K = (x, y) => `${x},${y}`;
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function connected(keys) {
  const set = new Set(keys);
  if (set.size <= 1) return true;
  const first = set.values().next().value;
  const seen = new Set([first]), queue = [first];
  while (queue.length) {
    const [x, y] = cellXY(queue.pop());
    for (const [dx, dy] of DIRS) { const k = K(x + dx, y + dy); if (set.has(k) && !seen.has(k)) { seen.add(k); queue.push(k); } }
  }
  return seen.size === set.size;
}
const landOf = (s) => [...Object.keys(s.cells), ...s.parks];
const input = (wants, pins = {}) => Object.keys(wants).map((id) => ({ id, want: wants[id], pin: pins[id] }));

/** Structural invariants of one state. */
function checkState(s, msg) {
  const seen = new Map();
  for (const [id, r] of Object.entries(s.regions)) {
    for (const k of r.cells) {
      assert.ok(!seen.has(k), `${msg}: ${k} in ${seen.get(k)} and ${id}`);
      seen.set(k, id);
      assert.equal(s.cells[k], id, `${msg}: cells map agrees for ${k}`);
    }
    assert.ok(connected(r.cells), `${msg}: region ${id} is connected`);
    assert.ok(r.cells.length >= 2, `${msg}: region ${id} has at least 2 blocks`);
    assert.ok(r.cells.includes(K(...r.seed)), `${msg}: region ${id} holds its seed`);
  }
  assert.equal(Object.keys(s.cells).length, seen.size, `${msg}: no stray cells`);
  for (const p of s.parks) assert.ok(!(p in s.cells), `${msg}: park ${p} is not owned`);
  assert.ok(connected(landOf(s)), `${msg}: one landmass`);
}

/** Invariants between two consecutive states. */
function checkStep(a, b, msg, { moved = [] } = {}) {
  for (const [id, ra] of Object.entries(a.regions)) {
    const rb = b.regions[id];
    if (!rb || moved.includes(id)) continue;
    assert.ok(rb.cells.length >= ra.cells.length, `${msg}: ${id} never shrinks`);
    const t = [rb.seed[0] - ra.seed[0], rb.seed[1] - ra.seed[1]];
    const nb = new Set(rb.cells);
    const shifted = ra.cells.map((k) => { const [x, y] = cellXY(k); return K(x + t[0], y + t[1]); });
    assert.ok(shifted.every((k) => nb.has(k)), `${msg}: ${id} keeps its shape (moved by ${t})`);
    if (rb.cells.length === ra.cells.length) assert.deepEqual([...shifted].sort(), [...rb.cells].sort(), `${msg}: ${id} unchanged but for a translation`);
    if (ra.pin && rb.pin && ra.pin[0] === rb.pin[0] && ra.pin[1] === rb.pin[1]) assert.deepEqual(rb.seed, ra.seed, `${msg}: pinned ${id} never moves`);
  }
  if (!b.step.moved.length) {
    assert.ok(landOf(b).length + (b.step.shrunkParks?.length ?? 0) >= landOf(a).length, `${msg}: the continent never shrinks except for shrunk 1-cell coastal parks`);
    if (!b.step.removed.length) assert.ok(Object.keys(b.cells).length >= Object.keys(a.cells).length, `${msg}: owned city blocks never shrink`);
  }
}

/** A random life of one continent: projects join, grow (often), get removed or pinned (rarely). */
function simulate(seed, steps, check = true) {
  const R = rng(seed);
  const wants = {}, pins = {};
  let next = 0;
  for (let i = 0; i < 5; i++) wants[`p${next++}`] = blocksFor(0.85 + R() * 0.8);
  let s = layoutContinent(null, input(wants));
  if (check) checkState(s, `seed ${seed} start`);
  let pushes = 0;
  for (let i = 0; i < steps; i++) {
    const ids = Object.keys(wants).sort();
    const roll = R();
    let moved = [];
    if (roll < 0.06) wants[`p${next++}`] = blocksFor(0.85 + R() * 0.8);
    else if (roll < 0.08 && ids.length > 3) { const id = ids[Math.floor(R() * ids.length)]; delete wants[id]; delete pins[id]; }
    else if (roll < 0.1) {
      const id = ids[Math.floor(R() * ids.length)];
      pins[id] = [...s.regions[id].seed]; // pin in place: it stays, and nobody pushes it again
      moved = [id];
    } else {
      const k = 1 + Math.floor(R() * R() * 5);
      for (let j = 0; j < k; j++) wants[ids[Math.floor(R() * ids.length)]] += 1;
    }
    const t = layoutContinent(s, input(wants, pins));
    if (check) {
      checkState(t, `seed ${seed} step ${i}`);
      checkStep(s, t, `seed ${seed} step ${i}`, { moved });
      for (const id of Object.keys(wants)) if (!t.step.short[id]) assert.equal(t.regions[id].cells.length, wants[id], `seed ${seed} step ${i}: ${id} got exactly its blocks`);
    }
    pushes += t.step.pushes;
    s = t;
  }
  return { s, pushes, wants, pins };
}

// ---------------------------------------------------------------- assignment

const P = (id, path, size = 1.2) => ({ id, title: path.split("/").pop(), path, size });
const WS = "C:/Users/me/Documents/workspace";
const PROJECTS = [
  P("planet", `${WS}/dsh_plugins/dsh-planet`, 1.6), P("pulse", `${WS}/dsh_plugins/dsh-agent-pulse`), P("tokens", `${WS}/dsh_plugins/dsh-tokens`, 0.9),
  P("smash", `${WS}/games/ai-smash`, 1.4), P("arena", `${WS}/games/knockback-arena`), P("tower", `${WS}/games/tower-defense`),
  P("blog", `${WS}/blog`), P("notes", "C:/Users/me/Documents/notes", 0.9), P("todo", "C:/Users/me/Desktop/todo", 0.85),
  P("dots", "/home/me/dotfiles", 0.85),
];

test("relatedness from folders: same parent 1, cousins less, broad folders never", () => {
  const [planet, pulse, , smash, , , blog, notes, todo, dots] = PROJECTS;
  assert.equal(defaultRelate(planet, pulse), 1);
  assert.equal(defaultRelate(planet, smash), 0.25, "cousins under a generic code root");
  assert.equal(defaultRelate(planet, blog), 0.25);
  assert.equal(defaultRelate(notes, P("x", "C:/Users/me/Documents/x")), 0, "Documents is too broad");
  assert.equal(defaultRelate(todo, P("y", "C:/Users/me/Desktop/y")), 0, "Desktop is too broad");
  assert.equal(defaultRelate(P("a", "C:/Users/me/a"), P("b", "C:/Users/me/b")), 0, "the home folder is too broad");
  assert.equal(defaultRelate(dots, P("z", "/home/me/z")), 0);
  assert.equal(defaultRelate(P("a", "D:\\code\\tools\\a"), P("b", "d:/code/tools/b")), 1, "Windows paths ignore case and slashes");
  assert.equal(defaultRelate(P("a", `${WS}/a`), P("b", `${WS}/b`)), 0.5, "a generic code root joins only weakly");
});

test("assignment: related folders end up together, unrelated ones stay apart while the cap allows", () => {
  const r = assignContinents(PROJECTS, { cap: 10 });
  const of = r.of;
  assert.equal(of.planet, of.pulse); assert.equal(of.planet, of.tokens);
  assert.equal(of.smash, of.arena); assert.equal(of.smash, of.tower);
  assert.notEqual(of.planet, of.smash);
  assert.notEqual(of.notes, of.todo);
  assert.equal(r.continents.length, 6);
  const plugins = r.continents.find((c) => c.id === of.planet);
  assert.equal(plugins.name, "dsh_plugins");
  assert.equal(r.continents.find((c) => c.id === of.notes).name, "notes", "a lone project names its continent");
  assert.equal(r.over, false);
});

test("assignment respects the cap, merging the most related first", () => {
  for (const cap of [1, 2, 3, 4, 5]) {
    const r = assignContinents(PROJECTS, { cap });
    assert.ok(r.continents.length <= cap, `cap ${cap}: ${r.continents.length}`);
    assert.equal(Object.keys(r.of).length, PROJECTS.length, "everyone has a continent");
    assert.equal(r.of.planet, r.of.pulse, "same parent always together");
  }
  const two = assignContinents(PROJECTS, { cap: 2 });
  // the code under workspace (plugins, games, blog) is more related than Documents/Desktop/home leftovers
  assert.equal(two.of.planet, two.of.smash);
  assert.equal(two.of.planet, two.of.blog);
  assert.notEqual(two.of.planet, two.of.notes);
});

test("assignment keeps the player's pins, and two pinned continents never merge", () => {
  const pins = { notes: "c:mine", blog: "c:mine", smash: "c:fun" };
  const r = assignContinents(PROJECTS, { cap: 3, pins });
  assert.equal(r.of.notes, "c:mine"); assert.equal(r.of.blog, "c:mine"); assert.equal(r.of.smash, "c:fun");
  assert.equal(r.of.arena, "c:fun", "its folder follows the pinned project");
  assert.ok(r.continents.length <= 3);
  const tight = assignContinents(PROJECTS, { cap: 1, pins });
  assert.equal(tight.continents.length, 2, "pins win over the cap");
  assert.equal(tight.over, true);
  assert.equal(tight.of.notes, "c:mine"); assert.equal(tight.of.smash, "c:fun");
});

test("assignment is deterministic and stable when a project is added", () => {
  const shuffled = [...PROJECTS].reverse();
  assert.deepEqual(assignContinents(shuffled, { cap: 3 }), assignContinents(PROJECTS, { cap: 3 }));
  const R = rng(5);
  const groups = ["dsh_plugins", "games", "tools", "web", "ml"];
  for (let trial = 0; trial < 40; trial++) {
    const list = [];
    const n = 4 + Math.floor(R() * 10);
    for (let i = 0; i < n + 1; i++) {
      const g = R() < 0.25 ? null : groups[Math.floor(R() * groups.length)];
      const base = R() < 0.15 ? "C:/Users/me/Desktop" : g ? `${WS}/${g}` : WS;
      list.push(P(`p${trial}-${i}`, `${base}/proj${i}`, 0.85 + R()));
    }
    const cap = 1 + Math.floor(R() * 5);
    const before = assignContinents(list.slice(0, n), { cap });
    const after = assignContinents(list, { cap, prev: before });
    for (const p of list.slice(0, n)) assert.equal(after.of[p.id], before.of[p.id], `trial ${trial}: ${p.id} stays`);
    assert.ok(after.continents.length <= cap, `trial ${trial}: cap ${cap}`);
    // prev fed back without changes gives the same answer
    assert.deepEqual(assignContinents(list, { cap, prev: after }).of, after.of);
  }
});

test("assignment: lowering the cap with prev merges whole continents; a related newcomer joins its folder", () => {
  const r4 = assignContinents(PROJECTS, { cap: 4 });
  const r2 = assignContinents(PROJECTS, { cap: 2, prev: r4 });
  assert.ok(r2.continents.length <= 2);
  for (const a of PROJECTS) for (const b of PROJECTS) if (r4.of[a.id] === r4.of[b.id]) assert.equal(r2.of[a.id], r2.of[b.id], "continents merge whole");
  const base = assignContinents(PROJECTS, { cap: 10 });
  const more = [...PROJECTS, P("lens", `${WS}/dsh_plugins/dsh-lens`), P("solo", "E:/scratch/solo")];
  const grown = assignContinents(more, { cap: 10, prev: base });
  assert.equal(grown.of.lens, base.of.planet, "joins its folder's continent");
  assert.equal(grown.continents.length, base.continents.length + 1, "an unrelated newcomer founds its own while the cap allows");
});

// ---------------------------------------------------------------- layout

test("block counts follow the island size: round(4·size²), at least 2", () => {
  assert.equal(blocksFor(0.85), 3);
  assert.equal(blocksFor(1), 4);
  assert.equal(blocksFor(1.5), 9);
  assert.equal(blocksFor(2.8), 31);
  assert.equal(blocksFor(0.1), 2);
});

test("a fresh continent: every region gets its blocks, connected, on one landmass", () => {
  const wants = { a: 6, b: 9, c: 3, d: 13, e: 5 };
  const s = layoutContinent(null, input(wants));
  checkState(s, "fresh");
  for (const [id, w] of Object.entries(wants)) assert.equal(s.regions[id].cells.length, w);
  assert.equal(Object.keys(s.cells).length, 36);
  assert.equal(s.parks.length, 0);
  assert.deepEqual(s.step.joined, ["d", "b", "a", "e", "c"], "biggest first");
  // the input order does not matter
  assert.deepEqual(layoutContinent(null, input(wants).reverse()), s);
});

test("layout invariants hold over many random growth steps (connected, never shrink, rigid pushes, one landmass)", () => {
  let pushes = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) pushes += simulate(seed, 120).pushes;
  assert.ok(pushes > 0, "some regions got enclosed and pushed");
});

test("layout is deterministic: the same seed and inputs give the same state", () => {
  const a = simulate(11, 80, false), b = simulate(11, 80, false);
  assert.deepEqual(a.s, b.s);
  // and recomputing from the same prev with the same input changes nothing
  const again = layoutContinent(a.s, input(a.wants, a.pins));
  assert.deepEqual(again.cells, a.s.cells);
  assert.equal(again.step.changed, 0);
});

test("an enclosed region pushes its neighbours outward instead of taking their blocks", () => {
  // the most inland region: grow the others around it until it has no coast
  const wants = { a: 4, b: 9, c: 6, d: 7, e: 6, f: 5, g: 6 };
  let s = layoutContinent(null, input(wants));
  const coast = (st, id) => {
    const out = new Set();
    for (const k of st.regions[id].cells) { const [x, y] = cellXY(k); for (const [dx, dy] of DIRS) { const n = K(x + dx, y + dy); if (!(n in st.cells)) out.add(n); } }
    return out.size;
  };
  const mid = Object.keys(wants).sort((p, q) => coast(s, p) / wants[p] - coast(s, q) / wants[q] || (p < q ? -1 : 1))[0];
  for (let i = 0; i < 30 && coast(s, mid) > 0; i++) {
    for (const id of Object.keys(wants)) if (id !== mid) wants[id] += 1;
    s = layoutContinent(s, input(wants));
  }
  assert.equal(coast(s, mid), 0, `${mid} is enclosed`);
  const before = s;
  wants[mid] += 5;
  const after = layoutContinent(before, input(wants));
  checkState(after, "after push");
  checkStep(before, after, "after push");
  assert.equal(after.regions[mid].cells.length, before.regions[mid].cells.length + 5);
  assert.ok(after.step.pushes > 0, "it pushed");
  assert.ok(after.step.pushed.length > 0);
  for (const id of Object.keys(wants)) if (id !== mid) assert.equal(after.regions[id].cells.length, before.regions[id].cells.length, `${id} lost nothing`);
  assert.ok(landOf(after).length > landOf(before).length, "the continent grew");
  for (const p of after.step.pushLog) assert.ok(!p.moved.includes(mid));
});

test("pins: a new region starts on its pin, pinned regions are never pushed, re-pinning moves the region", () => {
  let s = layoutContinent(null, input({ a: 8, b: 8, c: 6 }));
  const { minX, maxX, minY } = s.bounds;
  // a free coast cell right of the continent, on the bottom row
  const row = Object.keys(s.cells).map(cellXY).filter(([, y]) => y === minY).map(([x]) => x);
  const pin = [Math.max(...row) + 1, minY];
  const wants = { a: 8, b: 8, c: 6, d: 5 }, pins = { d: pin };
  s = layoutContinent(s, input(wants, pins));
  assert.deepEqual(s.regions.d.seed, pin, "the new region starts on its pin");
  assert.deepEqual(s.regions.d.pin, pin);
  const seed = [...s.regions.d.seed];
  for (let i = 0; i < 40; i++) {
    for (const id of ["a", "b", "c"]) wants[id] += 1;
    const t = layoutContinent(s, input(wants, pins));
    checkState(t, `pinned step ${i}`);
    checkStep(s, t, `pinned step ${i}`);
    assert.deepEqual(t.regions.d.seed, seed, "pinned d never moves");
    for (const p of t.step.pushLog) assert.ok(!p.moved.includes("d"));
    s = t;
  }
  // drag d somewhere else: it moves there as the same shape, its old blocks become park
  const shape = (r) => r.cells.map((k) => { const [x, y] = cellXY(k); return K(x - r.seed[0], y - r.seed[1]); }).sort();
  const old = s.regions.d;
  pins.d = [minX - 6, minY + 2];
  const t = layoutContinent(s, input(wants, pins));
  checkState(t, "re-pinned");
  assert.deepEqual(t.step.moved, ["d"]);
  assert.deepEqual(shape(t.regions.d), shape(old), "dragged as a rigid shape");
  for (const k of old.cells) assert.ok(t.parks.includes(k) || t.cells[k] === "d", "old blocks stay land");
  const d = Math.hypot(t.regions.d.seed[0] - pins.d[0], t.regions.d.seed[1] - pins.d[1]);
  assert.ok(d <= 12, `lands near the pin (${d.toFixed(1)})`);
});

test("removing a project leaves its blocks as park, which growth takes first", () => {
  const wants = { a: 8, b: 8, c: 6, d: 6 };
  const s = layoutContinent(null, input(wants));
  const gone = s.regions.c.cells;
  delete wants.c;
  const t = layoutContinent(s, input(wants));
  checkState(t, "removed");
  assert.deepEqual([...t.parks].sort(), [...gone].sort());
  assert.deepEqual(t.step.removed, ["c"]);
  // a neighbour of the park grows into it before the sea
  const neighbour = Object.keys(wants).find((id) => t.regions[id].cells.some((k) => { const [x, y] = cellXY(k); return DIRS.some(([dx, dy]) => t.parks.includes(K(x + dx, y + dy))); }));
  wants[neighbour] += 1;
  const u = layoutContinent(t, input(wants));
  assert.equal(u.parks.length, gone.length - 1);
  assert.equal(landOf(u).length, landOf(t).length, "no new land needed");
});

// ---------------------------------------------------------------- roads and coast

test("roads: streets inside regions, arterials between them, a ring road on the coast", () => {
  const { s } = simulate(7, 40, false);
  const r = continentRoads(s);
  const len = (list) => list.reduce((n, [x1, y1, x2, y2]) => n + Math.abs(x2 - x1) + Math.abs(y2 - y1), 0);
  const own = new Map([...s.parks.map((k) => [k, null]), ...Object.entries(s.cells)]);
  let street = 0, arterial = 0, ring = 0;
  for (const [k, a] of own) {
    const [x, y] = cellXY(k);
    for (const [dx, dy] of DIRS) {
      const b = own.get(K(x + dx, y + dy));
      if (b === undefined) ring++;
      else if (dx + dy > 0) { if (a === b && a !== null) street++; else if (a !== b) arterial++; }
    }
  }
  assert.equal(len(r.streets), street);
  assert.equal(len(r.arterials), arterial);
  assert.equal(len(r.ring), ring);
  assert.ok(r.width.arterial > r.width.street);
  // collinear runs are merged: fewer segments than edges
  assert.ok(r.arterials.length < arterial);
});

function inside(loops, px, py) {
  let n = 0;
  for (const { pts } of loops) {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) n++;
    }
  }
  return n % 2 === 1;
}
function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

test("coast: closed loops around every block, no self-intersections, deterministic", () => {
  for (const seed of [3, 8]) {
    const { s } = simulate(seed, 60, false);
    const coast = continentCoast(s, { seed });
    assert.ok(coast.loops.length >= 1);
    assert.equal(coast.loops[0].hole, false, "the biggest loop is the outer coast");
    for (const k of landOf(s)) {
      const [x, y] = cellXY(k);
      for (const [px, py] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1], [x + 0.5, y + 0.5]]) assert.ok(inside(coast.loops, px, py), `seed ${seed}: block ${k} corner ${px},${py} ashore`);
    }
    // a beach: the coast keeps some distance from the blocks
    const segs = [];
    coast.loops.forEach((l, li) => l.pts.forEach((p, i) => segs.push({ li, i, n: l.pts.length, a: p, b: l.pts[(i + 1) % l.pts.length] })));
    for (let u = 0; u < segs.length; u++) for (let v = u + 1; v < segs.length; v++) {
      const A = segs[u], B = segs[v];
      if (A.li === B.li && (Math.abs(A.i - B.i) <= 1 || Math.abs(A.i - B.i) === A.n - 1)) continue;
      assert.ok(!segmentsCross(A.a, A.b, B.a, B.b), `seed ${seed}: coast segments ${A.li}:${A.i} and ${B.li}:${B.i} cross`);
    }
    assert.deepEqual(continentCoast(s, { seed }), coast);
    assert.notDeepEqual(continentCoast(s, { seed: seed + 1 }).loops[0].pts, coast.loops[0].pts, "the seed changes the noise");
  }
});

test("coast: a block added far away leaves the rest of the coastline where it was", () => {
  const { s } = simulate(9, 30, false);
  const a = continentCoast(s);
  const ids = Object.keys(s.regions);
  const wants = Object.fromEntries(ids.map((id) => [id, s.regions[id].cells.length]));
  wants[ids[0]] += 1;
  const t = layoutContinent(s, input(wants));
  const b = continentCoast(t);
  const changed = Object.keys(t.cells).filter((k) => s.cells[k] !== t.cells[k]).map(cellXY);
  assert.equal(changed.length, 1);
  const [cx, cy] = changed[0];
  const far = (p) => Math.hypot(p[0] - cx - 0.5, p[1] - cy - 0.5) > 4;
  const key = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const kept = new Set(b.loops.flatMap((l) => l.pts.filter(far).map(key)));
  const farA = a.loops.flatMap((l) => l.pts.filter(far));
  const same = farA.filter((p) => kept.has(key(p))).length;
  assert.ok(same / farA.length > 0.95, `${same}/${farA.length} far coast points unchanged`);
});

// ---------------------------------------------------------------- polish guarantees (task #20)

const DIAG = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const relShape = (r) => r.cells.map((k) => { const [x, y] = cellXY(k); return K(x - r.seed[0], y - r.seed[1]); }).sort();

function checkNoSingleCellTails(s, msg) {
  for (const [id, r] of Object.entries(s.regions)) {
    if (r.cells.length < 4) continue; // 1–3 blocks cannot all have degree >= 2 on a grid
    const set = new Set(r.cells);
    for (const k of r.cells) {
      const [x, y] = cellXY(k);
      let deg = 0, parent = null;
      for (const [dx, dy] of DIRS) {
        const n = K(x + dx, y + dy);
        if (set.has(n)) { deg++; parent = n; }
      }
      if (deg >= 2) continue;
      // A single-cell step on a straight edge has degree 1 transiently on odd increments,
      // but it must sit flush against a solid edge (parent degree >= 3 and at least 1 diagonal
      // own neighbour), never forming a 1-cell-wide tail (length >= 2) or diagonal-less spike.
      const [px, py] = cellXY(parent);
      let pdeg = 0;
      for (const [dx, dy] of DIRS) if (set.has(K(px + dx, py + dy))) pdeg++;
      let diag = 0;
      for (const [dx, dy] of DIAG) if (set.has(K(x + dx, y + dy))) diag++;
      assert.ok(pdeg >= 3 && diag >= 1, `${msg}: region ${id} (${r.cells.length} blocks) has a 1-cell tail at ${k} (pdeg=${pdeg}, diag=${diag})`);
    }
  }
}

test("compact regions: no 1-cell-wide tails or tentacles, and even-sized fresh regions have deg >= 2 everywhere", () => {
  // Fresh regions with rectangle-friendly sizes fill concavities so every block has >= 2 own neighbours
  const fresh = layoutContinent(null, input({ a: 4, b: 6, c: 8, d: 12, e: 16 }), { seed: 7 });
  checkState(fresh, "fresh compact");
  checkNoSingleCellTails(fresh, "fresh compact");
  for (const [id, r] of Object.entries(fresh.regions)) {
    const set = new Set(r.cells);
    for (const k of r.cells) {
      const [x, y] = cellXY(k);
      let deg = 0;
      for (const [dx, dy] of DIRS) if (set.has(K(x + dx, y + dy))) deg++;
      assert.ok(deg >= 2, `fresh region ${id} (${r.cells.length} blocks) cell ${k} has ${deg} own neighbours`);
    }
  }
  // Across many random incremental growth steps, no region develops 1-cell tails or spikes
  for (const seed of [1, 2, 7, 11]) {
    const { s } = simulate(seed, 80, false);
    checkState(s, `tail check seed ${seed}`);
    checkNoSingleCellTails(s, `tail check seed ${seed}`);
  }
});

test("cohesive parks: adjacent deletions merge, growth eats parks without pushing, and stray 1-cell parks shrink or reserve cleanly", () => {
  // Build a continent with 6 regions and delete two adjacent ones -> their blocks merge into one park group
  const wants = { a: 8, b: 8, c: 6, d: 6, e: 6, f: 6 };
  const s0 = layoutContinent(null, input(wants), { seed: 7 });
  const touch = (id1, id2) => s0.regions[id1].cells.some((k) => {
    const [x, y] = cellXY(k);
    return DIRS.some(([dx, dy]) => s0.cells[K(x + dx, y + dy)] === id2);
  });
  const ids = Object.keys(wants).sort();
  let pair = null;
  for (let i = 0; i < ids.length && !pair; i++) {
    for (let j = i + 1; j < ids.length; j++) if (touch(ids[i], ids[j])) { pair = [ids[i], ids[j]]; break; }
  }
  assert.ok(pair, "found two adjacent regions to delete");
  const w1 = { ...wants };
  delete w1[pair[0]];
  delete w1[pair[1]];
  const s1 = layoutContinent(s0, input(w1), { seed: 7 });
  checkState(s1, "after deleting pair");
  assert.equal(s1.parkGroups.length, 1, "adjacent deleted regions merge into a single cohesive park");
  assert.equal(s1.parks.length, s0.regions[pair[0]].cells.length + s0.regions[pair[1]].cells.length);
  // Existing remaining regions did not jump
  for (const id of Object.keys(w1)) assert.deepEqual(s1.regions[id].cells, s0.regions[id].cells, `${id} stayed put on deletion`);

  // Grow a neighbour adjacent to the park: it eats park blocks first without pushing anyone
  const nbr = Object.keys(w1).find((id) => s1.regions[id].cells.some((k) => {
    const [x, y] = cellXY(k);
    return DIRS.some(([dx, dy]) => s1.parks.includes(K(x + dx, y + dy)));
  }));
  const w2 = { ...w1, [nbr]: w1[nbr] + 3 };
  const s2 = layoutContinent(s1, input(w2), { seed: 7 });
  checkState(s2, "after eating park");
  assert.equal(s2.step.pushes, 0, "eating parks never pushes neighbours");
  assert.equal(s2.parks.length, s1.parks.length - 3, "growth consumed 3 park blocks");
  for (const id of Object.keys(w1)) if (id !== nbr) assert.deepEqual(s2.regions[id].cells, s1.regions[id].cells, `non-growing ${id} stayed put`);

  // Stray 1-cell coastal park shrinks back to sea without moving existing regions
  const strayCoastal = {
    v: 1, seed: 7,
    cells: { "0,0": "a", "1,0": "a", "0,1": "a", "1,1": "a" },
    parks: ["2,0"],
    regions: { a: { cells: ["0,0", "1,0", "0,1", "1,1"], seed: [0, 0], want: 4, pin: null } },
  };
  const sCoastal = layoutContinent(strayCoastal, [{ id: "a", want: 4 }], { seed: 7 });
  checkState(sCoastal, "stray coastal park shrunk");
  assert.deepEqual(sCoastal.parks, [], "1-cell coastal stray park shrunk away");
  assert.deepEqual(sCoastal.step.shrunkParks, ["2,0"]);
  assert.deepEqual(sCoastal.regions.a.cells, strayCoastal.regions.a.cells, "existing region did not move");

  // Stray 1-cell interior park (surrounded on all 4 sides) becomes a reserve without moving existing regions,
  // and is absorbed first on next growth without pushing or adding sea land
  const ringCells = {
    "0,0": "a", "1,0": "a", "2,0": "a", "0,1": "a",
    "2,1": "b", "0,2": "b", "1,2": "b", "2,2": "b",
  };
  const strayInterior = {
    v: 1, seed: 7,
    cells: ringCells,
    parks: ["1,1"],
    regions: {
      a: { cells: ["0,0", "1,0", "2,0", "0,1"], seed: [0, 0], want: 4, pin: null },
      b: { cells: ["2,1", "0,2", "1,2", "2,2"], seed: [2, 2], want: 4, pin: null },
    },
  };
  const sInt = layoutContinent(strayInterior, [{ id: "a", want: 4 }, { id: "b", want: 4 }], { seed: 7 });
  checkState(sInt, "stray interior park reserved");
  assert.ok(sInt.reserves["1,1"] === "a" || sInt.reserves["1,1"] === "b", "interior 1-cell park assigned to a neighbour reserve");
  assert.deepEqual(sInt.regions.a.cells, strayInterior.regions.a.cells);
  assert.deepEqual(sInt.regions.b.cells, strayInterior.regions.b.cells);
  const owner = sInt.reserves["1,1"];
  const sAbsorb = layoutContinent(sInt, [
    { id: "a", want: owner === "a" ? 5 : 4 },
    { id: "b", want: owner === "b" ? 5 : 4 },
  ], { seed: 7 });
  checkState(sAbsorb, "reserve absorbed");
  assert.equal(sAbsorb.cells["1,1"], owner, "reserve owner absorbed the interior cell first");
  assert.equal(sAbsorb.parks.length, 0);
  assert.equal(sAbsorb.step.pushes, 0);
});

test("cross-continent drag preserves exact region shape and size (free coast, pushing unpinned, avoiding pinned)", () => {
  const contA = layoutContinent(null, input({ a: 9, b: 7, c: 6 }), { seed: 3 });
  const bWants = { x1: 8, x2: 8, x3: 8, x4: 8, x5: 8, x6: 8, x7: 8 };
  const contB = layoutContinent(null, input(bWants), { seed: 9 });
  const mover = contA.regions.b;
  const shapeArr = mover.cells.map((k) => { const [cx, cy] = cellXY(k); return [cx - mover.seed[0], cy - mover.seed[1]]; });
  const expectedRel = relShape(mover);

  // 1. Drag to the coast of continent B
  const pinCoast = [contB.bounds.maxX + 2, Math.round((contB.bounds.minY + contB.bounds.maxY) / 2)];
  const contB1 = layoutContinent(contB, [
    ...input(bWants),
    { id: "b", want: mover.cells.length, pin: pinCoast, shape: shapeArr },
  ], { seed: 9 });
  checkState(contB1, "cross-continent coastal drop");
  assert.equal(contB1.regions.b.cells.length, mover.cells.length, "size unchanged");
  assert.deepEqual(relShape(contB1.regions.b), expectedRel, "exact shape preserved on coastal drop");
  assert.equal(contB1.step.pushes, 0, "coastal drop does not push existing regions");

  // 2. Drag directly onto the centre of continent B (surrounded by unpinned regions) -> pushes blockers aside and keeps exact shape
  const midX = Math.round((contB.bounds.minX + contB.bounds.maxX) / 2);
  const midY = Math.round((contB.bounds.minY + contB.bounds.maxY) / 2);
  const pinOverlap = [midX, midY];
  const contB2 = layoutContinent(contB, [
    ...input(bWants),
    { id: "b", want: mover.cells.length, pin: pinOverlap, shape: shapeArr },
  ], { seed: 9 });
  checkState(contB2, "cross-continent overlapping drop");
  assert.equal(contB2.regions.b.cells.length, mover.cells.length, "size unchanged when pushing");
  assert.deepEqual(relShape(contB2.regions.b), expectedRel, "exact shape preserved when pushing blockers");
  assert.ok(contB2.step.pushes > 0, "pushed blocking region(s) aside");
  // Existing regions on B kept their own shapes and sizes too
  for (const id of Object.keys(bWants)) {
    assert.equal(contB2.regions[id].cells.length, contB.regions[id].cells.length);
    assert.deepEqual(relShape(contB2.regions[id]), relShape(contB.regions[id]), `${id} kept its rigid shape`);
  }

  // 3. Drag onto a pinned region -> pinned region stays put, mover docks at nearest coast keeping exact shape
  const targetId = contB.cells[K(midX, midY)] ?? "x1";
  const contBp = layoutContinent(contB, input(bWants, { [targetId]: contB.regions[targetId].seed }), { seed: 9 });
  const contB3 = layoutContinent(contBp, [
    ...input(bWants, { [targetId]: contBp.regions[targetId].seed }),
    { id: "b", want: mover.cells.length, pin: contBp.regions[targetId].seed, shape: shapeArr },
  ], { seed: 9 });
  checkState(contB3, "cross-continent drop on pinned");
  assert.deepEqual(contB3.regions[targetId].cells, contBp.regions[targetId].cells, "pinned target did not move");
  assert.equal(contB3.regions.b.cells.length, mover.cells.length);
  assert.deepEqual(relShape(contB3.regions.b), expectedRel, "exact shape preserved when docking around pinned region");
});

test("stability: identical prev + inputs produce identical output, and growth never jumps unrelated regions", () => {
  const wants = { a: 8, b: 8, c: 8, d: 8, e: 8, f: 8 };
  const s0 = layoutContinent(null, input(wants), { seed: 13 });
  // Determinism regardless of input ordering
  const s0Alt = layoutContinent(null, input(wants).reverse(), { seed: 13 });
  assert.deepEqual(s0Alt, s0);

  // Growing a coastal region leaves every other region in the exact same position
  const coastalId = Object.keys(wants).find((id) => s0.regions[id].cells.some((k) => {
    const [x, y] = cellXY(k);
    return DIRS.some(([dx, dy]) => !(K(x + dx, y + dy) in s0.cells));
  }));
  const wGrow = { ...wants, [coastalId]: wants[coastalId] + 4 };
  const s1a = layoutContinent(s0, input(wGrow), { seed: 13 });
  const s1b = layoutContinent(s0, input(wGrow).reverse(), { seed: 13 });
  assert.deepEqual(s1b, s1a, "same prev + same inputs yield byte-identical output");
  assert.equal(s1a.step.pushes, 0, "coastal growth does not push anyone");
  for (const id of Object.keys(wants)) {
    if (id === coastalId) continue;
    assert.deepEqual(s1a.regions[id].cells, s0.regions[id].cells, `unrelated region ${id} did not move`);
    assert.deepEqual(s1a.regions[id].seed, s0.regions[id].seed);
  }
});

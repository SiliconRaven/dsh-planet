// Floating conversation windows, the pure part (src/client/chatWindows.js): the open list with its
// cap and least-recently-focused eviction, geometry (clamp, cascade, move, resize, maximize), the
// remembered geometry and the top bar's jump order.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOTTOM_PX, CASCADE_PX, DEFAULT_H, DEFAULT_W, EDGE_PX, MAX_OPEN, MIN_H, MIN_W, TOP_PX,
  boundsOf, cascadeRect, clampRect, closeWin, defaultSize, focusWin, isNarrow, maxRect, minimizeWin, moveRect,
  nextInCycle, openWin, placeWin, readGeometry, rememberGeometry, resizeRect, sideCover, stackOrder, toggleMaxWin, topWin,
} from "../src/client/chatWindows.js";

const B = boundsOf(1150, 900); // the planet area of a 1440×900 window beside DSH's sidebar
const inside = (r, b) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h;

/** Open ids one after another, stamps 1, 2, 3, …; returns the list and everything evicted. */
function openAll(ids, list = []) {
  const evicted = [];
  let t = list.reduce((m, w) => Math.max(m, w.at), 0);
  for (const id of ids) {
    const r = openWin(list, { id }, ++t);
    list = r.list;
    evicted.push(...r.evicted.map((w) => w.id));
  }
  return { list, evicted, t };
}

test("openWin: new windows are focused, open ones come back to the front instead of opening twice", () => {
  let { list } = openAll(["a", "b"]);
  assert.deepEqual(list.map((w) => w.id), ["a", "b"]);
  assert.equal(topWin(list).id, "b");
  list = minimizeWin(list, "a");
  const again = openWin(list, { id: "a" }, 10);
  assert.equal(again.added, false);
  assert.equal(again.list.length, 2);
  assert.equal(again.list.find((w) => w.id === "a").min, false, "reopening restores a minimized window");
  assert.equal(topWin(again.list).id, "a");
});

test("openWin: a fifth window closes the least recently focused one", () => {
  let { list, evicted, t } = openAll(["a", "b", "c", "d"]);
  assert.equal(list.length, MAX_OPEN);
  assert.deepEqual(evicted, []);
  list = focusWin(list, "a", ++t); // a is used again: b is now the oldest
  const r = openWin(list, { id: "e" }, ++t);
  assert.deepEqual(r.evicted.map((w) => w.id), ["b"]);
  assert.deepEqual(r.list.map((w) => w.id).sort(), ["a", "c", "d", "e"]);
  assert.equal(topWin(r.list).id, "e");
});

test("openWin: minimized windows are evicted by when they were last focused, too", () => {
  let { list, t } = openAll(["a", "b", "c", "d"]);
  list = focusWin(list, "a", ++t);
  list = focusWin(list, "b", ++t);
  list = minimizeWin(list, "d"); // minimizing is not using it: d stays where it was in the order
  const r = openWin(list, { id: "e" }, ++t);
  assert.deepEqual(r.evicted.map((w) => w.id), ["c"]);
  const r2 = openWin(r.list, { id: "f" }, ++t);
  assert.deepEqual(r2.evicted.map((w) => w.id), ["d"]);
});

test("openWin: the extra fields (the session ref) travel with the window; evicted ones are handed back", () => {
  const ref = { release() {} };
  let { list } = openAll(["a", "b", "c"]);
  list = openWin(list, { id: "d", ref }, 9).list;
  assert.equal(list.find((w) => w.id === "d").ref, ref);
  const r = openWin(list, { id: "e" }, 10);
  assert.equal(r.evicted[0].id, "a");
  const r2 = openWin(r.list, { id: "f" }, 11, 2);
  assert.equal(r2.list.length, 2);
  assert.deepEqual(r2.evicted.map((w) => w.id), ["b", "c", "d"]);
  assert.deepEqual(r2.list.map((w) => w.id), ["e", "f"]);
});

test("focus / minimize / maximize / close keep the list honest", () => {
  let { list, t } = openAll(["a", "b", "c"]);
  assert.equal(focusWin(list, "c", ++t), list, "the front window: nothing changes");
  assert.equal(focusWin(list, "zz", ++t), list);
  list = minimizeWin(list, "c");
  assert.equal(topWin(list).id, "b", "minimized windows are never the front one");
  list = focusWin(list, "c", ++t);
  assert.equal(list.find((w) => w.id === "c").min, false);
  list = toggleMaxWin(list, "a", ++t);
  assert.equal(list.find((w) => w.id === "a").max, true);
  assert.equal(topWin(list).id, "a");
  assert.deepEqual(stackOrder(list), ["b", "c", "a"]);
  list = toggleMaxWin(list, "a", ++t);
  assert.equal(list.find((w) => w.id === "a").max, false);
  list = toggleMaxWin(list, "b", ++t);
  list = placeWin(list, "b", { x: 10, y: 70, w: 400, h: 300 });
  assert.equal(list.find((w) => w.id === "b").max, false, "moving a window restores it");
  const { list: l2, closed } = closeWin(list, "b");
  assert.equal(closed.id, "b");
  assert.deepEqual(l2.map((w) => w.id), ["a", "c"]);
  assert.equal(closeWin(l2, "b").closed, null);
  assert.equal(topWin([]), null);
});

test("boundsOf: under the top bar, above the bottom row", () => {
  assert.deepEqual(B, { x: 0, y: TOP_PX, w: 1150, h: 900 - TOP_PX - BOTTOM_PX });
  assert.deepEqual(boundsOf(0, 0), { x: 0, y: 0, w: 0, h: 0 });
  assert.equal(isNarrow(700), true);
  assert.equal(isNarrow(990), false);
  assert.equal(isNarrow(0), false, "not measured yet: not narrow");
});

test("clampRect: inside the bounds, at least the minimum size", () => {
  assert.deepEqual(clampRect({ x: 100, y: 100, w: 400, h: 500 }, B), { x: 100, y: 100, w: 400, h: 500 });
  assert.deepEqual(clampRect({ x: -50, y: 0, w: 100, h: 100 }, B), { x: 0, y: TOP_PX, w: MIN_W, h: MIN_H });
  const big = clampRect({ x: 900, y: 700, w: 5000, h: 5000 }, B);
  assert.deepEqual(big, { x: 0, y: B.y, w: B.w, h: B.h });
  const off = clampRect({ x: 1100, y: 800, w: 420, h: 400 }, B);
  assert.ok(inside(off, B));
  assert.deepEqual([off.w, off.h], [420, 400]);
  // the panel got smaller: windows shrink to it (below the minimum only when it is smaller still)
  const small = boundsOf(300, 320);
  const s = clampRect({ x: 50, y: 60, w: 420, h: 500 }, small);
  assert.ok(inside(s, small));
  assert.deepEqual([s.w, s.h], [300, 320 - TOP_PX - BOTTOM_PX]);
  assert.deepEqual(clampRect(null, B), clampRect({ x: 0, y: B.y, w: DEFAULT_W, h: DEFAULT_H }, B), "nothing stored: defaults");
});

test("defaultSize: a share of the area's width, never below the minimum, never past the area", () => {
  assert.deepEqual(defaultSize(B), { w: Math.round(1150 * 0.38), h: 640 });
  assert.equal(defaultSize(boundsOf(990, 720)).w, 376, "1280×720 beside DSH's sidebar");
  assert.equal(defaultSize(boundsOf(2400, 1300)).w, DEFAULT_W);
  assert.equal(defaultSize(boundsOf(600, 720)).w, MIN_W);
  assert.equal(defaultSize(boundsOf(300, 720)).w, 300);
});

test("cascadeRect: from the right side, each new window a step down-left of the last", () => {
  const size = defaultSize(B);
  const a = cascadeRect(B, []);
  assert.equal(a.x + a.w, B.w - EDGE_PX);
  assert.equal(a.y, B.y);
  assert.deepEqual([a.w, a.h], [size.w, size.h]);
  const b = cascadeRect(B, [a]);
  assert.deepEqual([a.x - b.x, b.y - a.y], [CASCADE_PX, CASCADE_PX]);
  const c = cascadeRect(B, [a, b]);
  assert.deepEqual([b.x - c.x, c.y - b.y], [CASCADE_PX, CASCADE_PX]);
  // a gap in the cascade is filled first
  assert.deepEqual(cascadeRect(B, [b, c]), a);
  for (const r of [a, b, c]) assert.ok(inside(r, B));
  // a short area: windows still fit and still step left
  const short = boundsOf(1000, 420);
  const s1 = cascadeRect(short, []), s2 = cascadeRect(short, [s1]);
  assert.ok(inside(s1, short) && inside(s2, short));
  assert.equal(s1.h, MIN_H, "short: the minimum height, so they can still step down a little");
  assert.equal(s1.x - s2.x, CASCADE_PX);
});

test("moveRect: follows the pointer and stops at the edges", () => {
  const r = { x: 200, y: 100, w: 420, h: 500 };
  assert.deepEqual(moveRect(r, 30, 40, B), { x: 230, y: 140, w: 420, h: 500 });
  assert.deepEqual(moveRect(r, -1000, -1000, B), { x: 0, y: B.y, w: 420, h: 500 });
  const far = moveRect(r, 5000, 5000, B);
  assert.deepEqual(far, { x: B.w - 420, y: B.y + B.h - 500, w: 420, h: 500 });
});

test("resizeRect: every edge and corner, the opposite side stays, minimum size and bounds hold", () => {
  const r = { x: 300, y: 200, w: 420, h: 400 };
  assert.deepEqual(resizeRect(r, "e", 50, 99, B), { x: 300, y: 200, w: 470, h: 400 });
  assert.deepEqual(resizeRect(r, "s", 99, 60, B), { x: 300, y: 200, w: 420, h: 460 });
  assert.deepEqual(resizeRect(r, "w", -40, 0, B), { x: 260, y: 200, w: 460, h: 400 });
  assert.deepEqual(resizeRect(r, "n", 0, -30, B), { x: 300, y: 170, w: 420, h: 430 });
  assert.deepEqual(resizeRect(r, "se", 10, 20, B), { x: 300, y: 200, w: 430, h: 420 });
  assert.deepEqual(resizeRect(r, "nw", 10, 20, B), { x: 310, y: 220, w: 410, h: 380 });
  // too small: stops at the minimum, the far side does not move
  const tiny = resizeRect(r, "nw", 400, 400, B);
  assert.deepEqual(tiny, { x: 300 + 420 - MIN_W, y: 200 + 400 - MIN_H, w: MIN_W, h: MIN_H });
  const tinyE = resizeRect(r, "se", -400, -400, B);
  assert.deepEqual(tinyE, { x: 300, y: 200, w: MIN_W, h: MIN_H });
  // past the bounds: stops there
  const big = resizeRect(r, "nw", -1000, -1000, B);
  assert.deepEqual([big.x, big.y, big.x + big.w, big.y + big.h], [0, B.y, 720, 600]);
  const bigE = resizeRect(r, "se", 5000, 5000, B);
  assert.deepEqual([bigE.x + bigE.w, bigE.y + bigE.h], [B.w, B.y + B.h]);
  assert.deepEqual(resizeRect(r, "ne", 20, -20, B), { x: 300, y: 180, w: 440, h: 420 });
  assert.deepEqual(resizeRect(r, "sw", -20, 20, B), { x: 280, y: 200, w: 440, h: 420 });
});

test("maxRect: the whole bounds with air on the sides", () => {
  const m = maxRect(B);
  assert.deepEqual(m, { x: EDGE_PX, y: B.y, w: B.w - 2 * EDGE_PX, h: B.h });
  assert.ok(inside(m, B));
  const narrow = boundsOf(350, 500);
  assert.deepEqual(maxRect(narrow), { x: 0, y: narrow.y, w: 350, h: narrow.h });
});

test("sideCover: windows against an edge cover that side; the planet keeps some room", () => {
  assert.deepEqual(sideCover([], 1000), { left: 0, right: 0 });
  assert.deepEqual(sideCover([{ x: 560, y: 60, w: 428, h: 600 }], 1000), { left: 0, right: 440 });
  assert.deepEqual(sideCover([{ x: 300, y: 60, w: 400, h: 600 }], 1000), { left: 0, right: 0 }, "a window in the middle covers no side");
  assert.deepEqual(sideCover([{ x: 10, y: 60, w: 380, h: 600 }], 1000), { left: 390, right: 0 });
  const both = sideCover([{ x: 0, y: 60, w: 500, h: 600 }, { x: 500, y: 60, w: 500, h: 600 }], 1000);
  assert.ok(both.left + both.right <= 600 + 1);
});

test("geometry memory: only rects, newest last, the oldest forgotten", () => {
  assert.deepEqual(readGeometry(null), {});
  assert.deepEqual(readGeometry([1, 2]), {});
  assert.deepEqual(readGeometry({ a: { x: 1.4, y: 2, w: 400, h: 300, text: "never" }, b: { x: "1" }, c: { x: 0, y: 0, w: 0, h: 10 } }), { a: { x: 1, y: 2, w: 400, h: 300 } });
  let m = {};
  m = rememberGeometry(m, "a", { x: 1, y: 2, w: 400, h: 300 });
  m = rememberGeometry(m, "b", { x: 5, y: 6, w: 420, h: 310 });
  m = rememberGeometry(m, "a", { x: 9, y: 9, w: 401, h: 301 });
  assert.deepEqual(Object.keys(m), ["b", "a"]);
  assert.deepEqual(m.a, { x: 9, y: 9, w: 401, h: 301 });
  m = rememberGeometry(m, "c", { x: 0, y: 0, w: 500, h: 500 }, 2);
  assert.deepEqual(Object.keys(m), ["a", "c"]);
  assert.equal(rememberGeometry(m, "d", { x: 0 }), m, "not a rect: unchanged");
});

test("nextInCycle: round and round, most recent first, the first again when the last one left", () => {
  const ids = ["s3", "s1", "s7", "s2", "s9"];
  assert.equal(nextInCycle([], null), null);
  assert.equal(nextInCycle(undefined, "x"), null);
  let cur = null;
  const seen = [];
  for (let k = 0; k < 7; k++) {
    const n = nextInCycle(ids, cur);
    seen.push(`${n.id} ${n.index + 1}/${n.total}`);
    cur = n.id;
  }
  assert.deepEqual(seen, ["s3 1/5", "s1 2/5", "s7 3/5", "s2 4/5", "s9 5/5", "s3 1/5", "s1 2/5"]);
  // the list changed under the cursor: go on after the last visited where it is now
  assert.deepEqual(nextInCycle(["s5", "s7", "s1"], "s7"), { id: "s1", index: 2, total: 3 });
  assert.deepEqual(nextInCycle(["s5", "s6"], "s7"), { id: "s5", index: 0, total: 2 });
  assert.deepEqual(nextInCycle(["only"], "only"), { id: "only", index: 0, total: 1 });
});

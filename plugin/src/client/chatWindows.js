// Floating conversation windows, the pure part (no React, no DOM): which windows are open and in
// what order (focus, minimize, maximize, the cap of four with least-recently-focused eviction), where
// they sit (clamp, cascade, move, resize, maximize), the geometry remembered per conversation, and
// the top bar's jump buttons (who is next). ChatWindows.jsx draws them, runtime.js owns the list.
//
// A window: { id, at, openedAt, min, max, rect, ...anything the caller adds (the session ref) }.
//   at: when it was last focused (a stamp that only grows); rect: { x, y, w, h } in planet-area px,
//   null until it is placed. Lists are never mutated: every change returns a new list.

export const MAX_OPEN = 4;
export const MIN_W = 340;
export const MIN_H = 280;
/** Below this panel width there is no room for floating windows: one docked window at a time. */
export const NARROW_PX = 760;
/** The top bar's band and the bottom row (dock buttons, minimized chips) stay clear of windows. */
export const TOP_PX = 58;
export const BOTTOM_PX = 58;
export const CASCADE_PX = 28;
/** A new window's width: this share of the planet area, within MIN_W … DEFAULT_W (the old dock's 38%). */
export const DEFAULT_SHARE = 0.38;
export const DEFAULT_W = 460;
export const DEFAULT_H = 640;
/** Gap between a new window and the right edge; maximized windows keep it on both sides. */
export const EDGE_PX = 12;
/** How many conversations' window geometry is remembered (oldest forgotten first). */
export const GEOMETRY_KEEP = 60;

export const isNarrow = (panelW) => panelW > 0 && panelW < NARROW_PX;

// ---------- the list ----------

/** The front window: the most recently focused one that is not minimized; null when there is none. */
export function topWin(list) {
  let top = null;
  for (const w of list ?? []) if (!w.min && (!top || w.at > top.at)) top = w;
  return top;
}

/** Ids from back to front (z order): least recently focused first. */
export function stackOrder(list) {
  return [...(list ?? [])].sort((a, b) => a.at - b.at).map((w) => w.id);
}

/**
 * Open a conversation's window, or bring it back (focused, restored) when it is open already.
 * A new window past the cap closes the least recently focused others (minimized ones count too).
 * → { list, evicted: windows closed to make room, added: whether a new window was made }
 */
export function openWin(list, entry, stamp, cap = MAX_OPEN) {
  if ((list ?? []).some((w) => w.id === entry.id)) return { list: focusWin(list, entry.id, stamp), evicted: [], added: false };
  const next = [...(list ?? []), { rect: null, ...entry, min: false, max: false, openedAt: stamp, at: stamp }];
  const evicted = [];
  while (next.length > Math.max(1, cap)) {
    let k = -1;
    for (let i = 0; i < next.length; i++) if (next[i].id !== entry.id && (k < 0 || next[i].at < next[k].at)) k = i;
    if (k < 0) break;
    evicted.push(next.splice(k, 1)[0]);
  }
  return { list: next, evicted, added: true };
}

/** Bring a window to the front (and back from minimized). The same list when it is already in front. */
export function focusWin(list, id, stamp) {
  const w = list.find((x) => x.id === id);
  if (!w) return list;
  if (!w.min && topWin(list) === w) return list;
  return list.map((x) => (x.id === id ? { ...x, min: false, at: stamp } : x));
}

export function minimizeWin(list, id) {
  const w = list.find((x) => x.id === id);
  if (!w || w.min) return list;
  return list.map((x) => (x.id === id ? { ...x, min: true } : x));
}

/**
 * The M key: minimize every window, or, when every one is minimized already, bring them all back
 * (in the order they were stacked: the last focused is in front again). The same list when empty.
 */
export function toggleAllMin(list) {
  if (!list?.length) return list;
  const min = !list.every((w) => w.min);
  return list.map((w) => (w.min === min ? w : { ...w, min }));
}

/** Maximize ⇄ restore (and to the front). */
export function toggleMaxWin(list, id, stamp) {
  if (!list.some((x) => x.id === id)) return list;
  return list.map((x) => (x.id === id ? { ...x, max: !x.max, min: false, at: stamp } : x));
}

/** A window was moved or resized: its new rect, no longer maximized. */
export function placeWin(list, id, rect) {
  if (!list.some((x) => x.id === id)) return list;
  return list.map((x) => (x.id === id ? { ...x, rect: { ...rect }, max: false } : x));
}

/** → { list, closed: the window or null } */
export function closeWin(list, id) {
  const closed = list.find((x) => x.id === id) ?? null;
  return { list: closed ? list.filter((x) => x !== closed) : list, closed };
}

// ---------- geometry ----------

/** Where windows may be inside a planet area of w×h: under the top bar, above the bottom row. */
export function boundsOf(w, h, top = TOP_PX, bottom = BOTTOM_PX) {
  const W = Math.max(0, Math.round(w || 0)), H = Math.max(0, Math.round(h || 0));
  const y = Math.min(top, H);
  return { x: 0, y, w: W, h: Math.max(0, H - y - bottom) };
}

const MIN = { w: MIN_W, h: MIN_H };
const num = (v, d) => (Number.isFinite(v) ? v : d);

/**
 * Keep a window inside the bounds: at least the minimum size (less only when the bounds are
 * smaller), at most the bounds, and moved in until it fits.
 */
export function clampRect(r, b, min = MIN) {
  const mw = Math.min(min.w, b.w), mh = Math.min(min.h, b.h);
  const w = Math.round(Math.min(Math.max(num(r?.w, DEFAULT_W), mw), b.w));
  const h = Math.round(Math.min(Math.max(num(r?.h, DEFAULT_H), mh), b.h));
  const x = Math.round(Math.min(Math.max(num(r?.x, b.x), b.x), b.x + b.w - w));
  const y = Math.round(Math.min(Math.max(num(r?.y, b.y), b.y), b.y + b.h - h));
  return { x, y, w, h };
}

/** The size a new window gets: tall enough for a conversation, short enough to cascade a few. */
export function defaultSize(b) {
  return {
    w: Math.min(b.w, Math.max(MIN_W, Math.min(DEFAULT_W, Math.round(b.w * DEFAULT_SHARE)))),
    h: Math.min(b.h, Math.max(MIN_H, Math.min(DEFAULT_H, b.h - 3 * CASCADE_PX))),
  };
}

/**
 * Where a new window goes: against the right side, each further one a step down and to the left,
 * skipping places other windows already hold (taken: their rects).
 */
export function cascadeRect(b, taken = [], size = defaultSize(b)) {
  const near = (r) => taken.some((t) => t && Math.abs(t.x - r.x) < CASCADE_PX / 2 && Math.abs(t.y - r.y) < CASCADE_PX / 2);
  const at = (k) => clampRect({ x: b.x + b.w - size.w - EDGE_PX - k * CASCADE_PX, y: b.y + k * CASCADE_PX, w: size.w, h: size.h }, b);
  for (let k = 0; k < 10; k++) {
    const r = at(k);
    if (!near(r)) return r;
  }
  return at(0);
}

/** Dragged by the header: moved by (dx, dy), never out of the bounds. */
export function moveRect(r, dx, dy, b) {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, b);
}

/**
 * Dragged by an edge or corner (edge: "n", "se", "w", …): those sides follow the pointer, the
 * opposite ones stay put; never below the minimum size, never past the bounds.
 */
export function resizeRect(r, edge, dx, dy, b, min = MIN) {
  const mw = Math.min(min.w, b.w), mh = Math.min(min.h, b.h);
  let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
  if (edge.includes("w")) x1 = Math.min(Math.max(b.x, r.x + dx), x2 - mw);
  if (edge.includes("e")) x2 = Math.max(Math.min(b.x + b.w, x2 + dx), x1 + mw);
  if (edge.includes("n")) y1 = Math.min(Math.max(b.y, r.y + dy), y2 - mh);
  if (edge.includes("s")) y2 = Math.max(Math.min(b.y + b.h, y2 + dy), y1 + mh);
  return { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
}

/** A maximized window: the whole bounds, with a little air on the sides. */
export function maxRect(b) {
  const m = b.w > 2 * EDGE_PX + MIN_W ? EDGE_PX : 0;
  return { x: b.x + m, y: b.y, w: b.w - 2 * m, h: b.h };
}

/**
 * How much of the planet area's sides windows cover, for centring what the camera flies to in the
 * rest: only windows against the left or right edge count, and at least keep% of the width stays.
 */
export function sideCover(rects, w, { reach = 48, keep = 0.4 } = {}) {
  let left = 0, right = 0;
  for (const r of rects ?? []) {
    if (!r || !(r.w > 0)) continue;
    if (r.x + r.w >= w - reach) right = Math.max(right, w - r.x);
    else if (r.x <= reach) left = Math.max(left, r.x + r.w);
  }
  const room = Math.max(0, w * (1 - keep));
  if (left + right > room) {
    const k = room / (left + right);
    left *= k; right *= k;
  }
  return { left: Math.round(left), right: Math.round(right) };
}

// ---------- remembered geometry (localStorage: sizes and places only, never content) ----------

const okRect = (r) => r && typeof r === "object" && ["x", "y", "w", "h"].every((k) => Number.isFinite(r[k])) && r.w > 0 && r.h > 0;

/** What was stored, cleaned: { [sessionId]: { x, y, w, h } } (anything else dropped). */
export function readGeometry(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, r] of Object.entries(raw)) if (id && okRect(r)) out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
  return out;
}

/** Remember one window's rect (it becomes the newest); the oldest are forgotten past keep. */
export function rememberGeometry(map, id, rect, keep = GEOMETRY_KEEP) {
  if (!id || !okRect(rect)) return map;
  const next = {};
  for (const [k, v] of Object.entries(map ?? {})) if (k !== id) next[k] = v;
  next[id] = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
  const ids = Object.keys(next);
  for (const k of ids.slice(0, Math.max(0, ids.length - keep))) delete next[k];
  return next;
}

// ---------- the top bar's jump buttons ----------

/**
 * Who a counter goes to next: the one after the last visited (ids most recent first, as
 * world.byState has them), round and round; the first when the last one is no longer in the list.
 * → { id, index, total } or null when nobody is in that state.
 */
export function nextInCycle(ids, lastId) {
  if (!Array.isArray(ids) || !ids.length) return null;
  const i = lastId == null ? -1 : ids.indexOf(lastId);
  const index = (i + 1) % ids.length;
  return { id: ids[index], index, total: ids.length };
}

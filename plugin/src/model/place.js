/**
 * Where islands sit on the planet (docs/M3b-world.md §8.3): a unit direction per island, remembered for
 * good. Old installs remembered a slot (0..31) on a 32-point Fibonacci sphere; those become the same
 * direction, so nothing moves. New islands go next to islands of the same group (same parent folder)
 * when there is one, else to the emptiest part of the planet. Pure and deterministic (seeded by id).
 */
import { hashString } from "../shared/rules.js";

/** The M1/M2 scene's 32 slot directions (src/scene/util.js fibonacciSphere(32)), as plain arrays. */
export function fibonacciDirs(n) {
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = golden * i;
    out.push([Math.cos(t) * r, y, Math.sin(t) * r]);
  }
  return out;
}
const SLOT32 = fibonacciDirs(32);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const angleOf = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const validDir = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && Math.hypot(v[0], v[1], v[2]) > 0.5;
const round = (v) => v.map((x) => Math.round(x * 1e6) / 1e6);

/** A small deterministic PRNG (mulberry32) seeded by a string. */
function rng(seed) {
  let a = hashString(seed) >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randomDirs(seed, n) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const z = r() * 2 - 1, t = r() * Math.PI * 2, s = Math.sqrt(1 - z * z);
    out.push([Math.cos(t) * s, z, Math.sin(t) * s]);
  }
  return out;
}

/** Rotate b away from a along their great circle until the angle between them is `want`. */
function pushApart(a, b, want) {
  const c = dot(a, b);
  let t = [b[0] - a[0] * c, b[1] - a[1] * c, b[2] - a[2] * c]; // tangent at a towards b
  if (Math.hypot(t[0], t[1], t[2]) < 1e-6) t = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  t = norm([t[0] - a[0] * dot(a, t), t[1] - a[1] * dot(a, t), t[2] - a[2] * dot(a, t)]);
  return norm([a[0] * Math.cos(want) + t[0] * Math.sin(want), a[1] * Math.cos(want) + t[1] * Math.sin(want), a[2] * Math.cos(want) + t[2] * Math.sin(want)]);
}

/**
 * @param islands  [{ id, order, group }] (any order)
 * @param memory   { dirs: {id:[x,y,z]}, slots: {id:slot} }  remembered directions / old slots
 * @param angular  (id) → angular radius of the island on the planet (radians), beach included
 * @param gap      extra angular gap between islands
 * @returns { dirs: {id:[x,y,z]} }  every island's direction (+ remembered ones of islands gone now)
 */
export function placeIslands(islands, memory, angular, gap) {
  const dirs = {};
  for (const [id, v] of Object.entries(memory?.dirs ?? {})) if (validDir(v)) dirs[id] = norm(v);
  const ordered = [...islands].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  const placed = []; // { id, v, th, group }
  for (const isl of ordered) {
    let v = dirs[isl.id] ?? null;
    if (!v) {
      const s = memory?.slots?.[isl.id];
      if (Number.isInteger(s) && s >= 0 && s < 32) v = SLOT32[s];
    }
    if (v) placed.push({ id: isl.id, v, th: angular(isl.id), group: isl.group ?? null });
  }
  const has = new Set(placed.map((p) => p.id));
  for (const isl of ordered) {
    if (has.has(isl.id)) continue;
    const th = angular(isl.id);
    const clearance = (c) => {
      let m = Infinity;
      for (const p of placed) m = Math.min(m, angleOf(c, p.v) - (th + p.th + gap));
      return m;
    };
    const siblings = isl.group ? placed.filter((p) => p.group === isl.group) : [];
    let best = null, bestScore = -Infinity;
    for (const c of randomDirs(`place:${isl.id}`, 160)) {
      const cl = placed.length ? clearance(c) : Math.PI;
      if (cl < 0) continue;
      // next to the family when there is one (closest free spot), else as far from everyone as possible
      const score = siblings.length ? -Math.min(...siblings.map((p) => angleOf(c, p.v))) : cl;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (!best) { // nowhere clear (the planet is about to grow): least crowded candidate
      for (const c of randomDirs(`place:${isl.id}`, 160)) {
        const cl = clearance(c);
        if (cl > bestScore) { bestScore = cl; best = c; }
      }
    }
    placed.push({ id: isl.id, v: best ?? [0, 1, 0], th, group: isl.group ?? null });
  }
  // islands that grew into each other: the newer one moves just far enough away (a few passes)
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i], b = placed[j];
        const want = a.th + b.th + gap;
        if (angleOf(a.v, b.v) + 1e-6 < want) { b.v = pushApart(a.v, b.v, want); moved = true; }
      }
    }
    if (!moved) break;
  }
  for (const p of placed) dirs[p.id] = round(p.v);
  return { dirs };
}

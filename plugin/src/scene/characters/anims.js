/**
 * Data animation sets (docs/M2-character-packs.md §3): anims.json → per-pose clips of joint values.
 *
 *   { "id", "name", "kind": "anims", "rig": "chibi-rig-1",
 *     "poses": { "<pose>": { "loop": true, "duration": 0.9, "keys": [ { "t": 0, "F": { "BOB": 0, ... } }, ... ] } } }
 *
 * Joint names are poses.js F (except N and PT). A clip only overrides the joints it names: the
 * default pose function runs first, so missing joints (and missing poses) stay as in the default set.
 * Each joint is its own track through the keys that name it, interpolated with a Catmull-Rom
 * (cardinal) curve; looping clips wrap round smoothly. Everything is compiled up front into typed
 * arrays so evaluating a clip allocates nothing.
 */
import { F, POSES } from "./poses.js";

export const JOINTS = Object.keys(F).filter((k) => k !== "N" && k !== "PT");
/** Hand targets, elbows and the held prop's grip: left alone while the hands are busy holding something. */
const HAND_JOINTS = new Set(["LX", "LY", "LZ", "RX", "RY", "RZ", "EL", "ER", "LPX", "LPY", "LPZ", "RPX", "RPY", "RPZ", "GX", "GY", "GZ", "QX", "QY", "QZ"]);
const MAX_KEYS = 256;

const finite = (x) => typeof x === "number" && Number.isFinite(x);

/** Compile an anims.json object. Throws (in Chinese) when nothing usable is in it. */
export function compileAnimSet(json) {
  if (!json || typeof json !== "object") throw new Error("动作集不是 JSON 对象");
  if (json.kind && json.kind !== "anims") throw new Error("不是动作集（kind 应为 anims）");
  if (json.rig && json.rig !== "chibi-rig-1") throw new Error(`骨架 ${json.rig} 不支持`);
  const clips = {};
  const warnings = [];
  let n = 0;
  for (const [pose, def] of Object.entries(json.poses ?? {})) {
    if (!POSES.includes(pose)) { warnings.push(`没有姿势 ${pose}`); continue; }
    const clip = compileClip(def, warnings, pose);
    if (clip) { clips[pose] = clip; n++; }
  }
  if (!n) throw new Error("动作集里没有可用的姿势");
  return { id: String(json.id ?? "anims"), name: typeof json.name === "string" ? json.name : String(json.id ?? "anims"), clips, poses: Object.keys(clips), warnings };
}

function compileClip(def, warnings, pose) {
  if (!def || !Array.isArray(def.keys)) { warnings.push(`${pose}: 没有 keys`); return null; }
  const keys = def.keys.filter((k) => k && finite(k.t) && k.t >= 0 && k.F && typeof k.F === "object").slice(0, MAX_KEYS);
  if (!keys.length) { warnings.push(`${pose}: 没有可用的关键帧`); return null; }
  keys.sort((a, b) => a.t - b.t);
  const lastT = keys[keys.length - 1].t;
  const duration = finite(def.duration) && def.duration > 0.05 ? def.duration : Math.max(lastT, 0.5);
  const loop = def.loop !== false;
  const tracks = [];
  for (const name of JOINTS) {
    const ts = [], vs = [];
    for (const k of keys) {
      const v = k.F[name];
      if (!finite(v) || k.t > duration + 1e-9) continue;
      if (ts.length && Math.abs(ts[ts.length - 1] - k.t) < 1e-6) { vs[vs.length - 1] = v; continue; }
      ts.push(k.t); vs.push(v);
    }
    if (!ts.length) continue;
    // a looping clip's key at t = duration is the same moment as t = 0
    if (loop && ts.length > 1 && Math.abs(ts[ts.length - 1] - duration) < 1e-6) { ts.pop(); vs.pop(); }
    const m = tangents(ts, vs, loop, duration);
    tracks.push({ idx: F[name], hand: HAND_JOINTS.has(name), t: Float64Array.from(ts), v: Float64Array.from(vs), m });
  }
  for (const k of keys) for (const name of Object.keys(k.F)) if (!JOINTS.includes(name)) { warnings.push(`${pose}: 没有关节 ${name}`); break; }
  if (!tracks.length) { warnings.push(`${pose}: 关键帧里没有认得的关节`); return null; }
  return { loop, duration, tracks };
}

/** Finite-difference (Catmull-Rom) slopes; wrapping for loops, flat at the ends otherwise. */
function tangents(ts, vs, loop, D) {
  const n = ts.length;
  const m = new Float64Array(n);
  if (n < 2) return m;
  for (let i = 0; i < n; i++) {
    let tp, vp, tn, vn;
    if (i > 0) { tp = ts[i - 1]; vp = vs[i - 1]; } else if (loop) { tp = ts[n - 1] - D; vp = vs[n - 1]; } else { tp = ts[i]; vp = vs[i]; }
    if (i < n - 1) { tn = ts[i + 1]; vn = vs[i + 1]; } else if (loop) { tn = ts[0] + D; vn = vs[0]; } else { tn = ts[i]; vn = vs[i]; }
    m[i] = tn > tp ? (vn - vp) / (tn - tp) : 0;
    if (!loop && (i === 0 || i === n - 1)) m[i] = 0;
  }
  return m;
}

function hermite(v0, m0, v1, m1, h, s) {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * h * m1;
}

/**
 * Write the clip's joints at time t (seconds, any value) into P. keepHands: leave the hand joints as
 * the default pose put them (someone carrying a box while walking, or holding the antenna mast).
 */
export function applyClip(clip, P, t, keepHands = false) {
  const D = clip.duration;
  let u;
  if (clip.loop) { u = t % D; if (u < 0) u += D; } else u = t < 0 ? 0 : t > D ? D : t;
  const tracks = clip.tracks;
  for (let k = 0; k < tracks.length; k++) {
    const tr = tracks[k];
    if (keepHands && tr.hand) continue;
    const T = tr.t, V = tr.v, M = tr.m, n = T.length;
    if (n === 1) { P[tr.idx] = V[0]; continue; }
    if (u < T[0] || u >= T[n - 1]) {
      if (!clip.loop) { P[tr.idx] = u < T[0] ? V[0] : V[n - 1]; continue; }
      // wrap segment: last key → first key one period later
      const t0 = T[n - 1], h = T[0] + D - t0;
      const du = u >= t0 ? u - t0 : u + D - t0;
      P[tr.idx] = hermite(V[n - 1], M[n - 1], V[0], M[0], h, h > 0 ? du / h : 0);
      continue;
    }
    let i = 0;
    while (i < n - 2 && u >= T[i + 1]) i++;
    const h = T[i + 1] - T[i];
    P[tr.idx] = hermite(V[i], M[i], V[i + 1], M[i + 1], h, h > 0 ? (u - T[i]) / h : 0);
  }
}

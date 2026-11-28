/**
 * The poses as pure functions: (P, t, c) → joint values written into P (a Float32Array). M1's 15,
 * and M3a's 12 (work at the stations, idle activities; see the end of this file).
 *
 * Angles in radians, lengths in character units (cu, see geometry.js). Frames:
 *   root  : on the ground at the person's spot, +Z = facing, +Y = up (island normal)
 *   torso : root × T(OX, BOB, OZ) × Ry(YAW) × T(0, HIP, 0) × R(LEAN, TWIST, ROLL)
 * Hand targets (LX..RZ) are in the torso frame; the left hand is the +X one. Arms stretch a little
 * (0.7–1.3×) so hands land exactly on targets. Prop grip offset (GX..GZ) and rotation (QX..QZ) are in
 * the torso frame too, relative to the right hand (or the midpoint of both hands for book and box).
 *
 * t is the person's own animation time (already phase-shifted), so a crowd does not move in lockstep.
 * No allocation in here: everything writes into P.
 */
import { DIM } from "./geometry.js";
import { BOARD, BOARD_CYCLE, BOARD_PLAN, ST, panelZ } from "./stationDims.js";

export const POSES = [
  "stand", "walk", "sit", "sleep", "hammer", "read", "type", "lookout", "wave", "carry", "think", "raise-hand", "panic", "cheer", "fish",
  // M3a: work at the stations, idle activities
  "build", "code", "operate", "blueprint", "telescope", "whiteboard", "radio", "sweep", "water", "stretch", "stargaze", "chat",
  // M4: each style's leisure (docs/M4-style-character.md §4)
  "arcade", "chess", "drink", "tea",
];
export const PROPS = ["hammer", "book", "magnifier", "terminal", "antenna", "box", "flag", "rod", "broom", "can", "marker", "radio", "cup"];

/** Props a pose shows when the caller passes none (the contract's table). */
export const DEFAULT_PROP = {
  hammer: "hammer", read: "book", lookout: "magnifier", type: "terminal", carry: "box", cheer: "flag", fish: "rod",
  build: "hammer", whiteboard: "marker", radio: "radio", sweep: "broom", water: "can", drink: "cup", tea: "cup",
};
export const HAND_PROPS = new Set(["hammer", "book", "magnifier", "box", "flag", "rod", "broom", "can", "marker", "cup"]);
export const TWO_HANDED = new Set(["book", "box", "broom"]);
/** Poses where nothing much moves (used by isMoving for frame-rate throttling). */
export const CALM = new Set(["sit", "sleep", "fish", "stargaze", "tea"]);
/** Sitting poses: the bottom, not the feet, is on the ground. */
export const SEATED = new Set(["sit", "sleep", "read", "type", "fish", "code", "radio", "stargaze", "chess", "tea"]);
/** M3a poses that reach for a station: their hands are ground-referenced (ctx.exact), see index.js. */
export const STATION_POSES = new Set(["build", "code", "operate", "blueprint", "telescope", "whiteboard"]);

let i = 0;
export const F = {
  HIP: i++, BOB: i++, OX: i++, OZ: i++, YAW: i++, LEAN: i++, TWIST: i++, ROLL: i++,
  HP: i++, HY: i++, HR: i++,
  LX: i++, LY: i++, LZ: i++, RX: i++, RY: i++, RZ: i++,
  LLP: i++, RLP: i++, LLS: i++, RLS: i++, LLY: i++, RLY: i++,
  EYE: i++, BR: i++,
  QX: i++, QY: i++, QZ: i++, GX: i++, GY: i++, GZ: i++,
  PA: i++, PT: i++,
  // elbow bend per arm (0 = straight arm) and the direction the elbow points (torso frame)
  EL: i++, ER: i++, LPX: i++, LPY: i++, LPZ: i++, RPX: i++, RPY: i++, RPZ: i++,
  N: 0,
};
F.N = i;
const {
  HIP, BOB, OX, OZ, YAW, LEAN, TWIST, ROLL, HP, HY, HR, LX, LY, LZ, RX, RY, RZ,
  LLP, RLP, LLS, RLS, LLY, RLY, EYE, BR, QX, QY, QZ, GX, GY, GZ, PA, PT,
  EL, ER, LPX, LPY, LPZ, RPX, RPY, RPZ,
} = F;

const PI = Math.PI;
const TAU = PI * 2;
const { sin, cos, abs, max, min, floor, sqrt } = Math;
const LEG = DIM.LEG;
const fract = (x) => x - floor(x);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const mix = (a, b, w) => a + (b - a) * w;
/** 0..1 pulse that is 1 during [a,b] of a cycle with soft edges (width e). */
const window01 = (u, a, b, e) => smooth((u - a) / e) * (1 - smooth((u - b) / e));

/** Blink: eyes close for ~0.12 s every 3–4 s. */
function blink(t) {
  const u = fract(t / 3.6);
  return u < 0.033 ? 0.12 : 1;
}

export const REST = new Float32Array(F.N);
REST[HIP] = LEG;
REST[LX] = 10.2; REST[LY] = 3.0; REST[LZ] = 1.0;
REST[RX] = -10.2; REST[RY] = 3.0; REST[RZ] = 1.0;
REST[EYE] = 1;
REST[LPX] = 1; REST[LPY] = -0.5; REST[LPZ] = -0.3;   // elbows point out, a little down and back
REST[RPX] = -1; REST[RPY] = -0.5; REST[RPZ] = -0.3;

function rest(P, t) {
  P.set(REST);
  P[EYE] = blink(t);
}

/** Hip height that keeps the lower foot on the ground for given leg pitches. */
function standHip(P) { return LEG * min(cos(P[LLP]), cos(P[RLP])) * cos(max(abs(P[LLS]), abs(P[RLS]))); }

/** Set a hand target given in the root frame, converted into the torso frame (assumes TWIST = ROLL = 0). */
function handFromRoot(P, side, x, y, z) {
  const l = P[LEAN], c = cos(l), s = sin(l);
  const yy = y - P[HIP];
  const o = side > 0 ? LX : RX;
  P[o] = x; P[o + 1] = yy * c + z * s; P[o + 2] = -yy * s + z * c;
}

// ------------------------------------------------------------------ walk cycle
/**
 * Leg/arm swing for a walk. ph = cycles walked (advanced by distance so feet do not slide),
 * amp = leg swing amplitude. Both feet stay on the ground (hip drops by LEG·(1−cos)).
 */
function walkLegs(P, ph, amp, armSwing) {
  const s = sin(ph * TAU);
  P[LLP] = amp * s;
  P[RLP] = -amp * s;
  P[HIP] = LEG * cos(amp * s);
  const a = armSwing * s;
  P[LZ] = 1.0 - a; P[RZ] = 1.0 + a;
  P[LY] = 3.0 + abs(a) * 0.25; P[RY] = 3.0 + abs(a) * 0.25;
  P[LX] = 9.6; P[RX] = -9.6;
}

/**
 * Pace back and forth along the facing axis: half-length L, W seconds per leg, pause seconds at each end
 * (turning round). Writes OZ, YAW, legs. Returns 1 while walking, 0 while paused.
 */
function pace(P, t, L, W, pause, amp, armSwing) {
  const T = 2 * (W + pause);
  const k = floor(t / T);
  const u = t - k * T;
  let dist, moving = 0, w;
  if (u < W) {
    w = u / W; P[OZ] = -L + 2 * L * smooth(w); P[YAW] = 0; dist = k * 4 * L + 2 * L * smooth(w); moving = 1;
  } else if (u < W + pause) {
    w = (u - W) / pause; P[OZ] = L; P[YAW] = PI * smooth(w); dist = k * 4 * L + 2 * L;
  } else if (u < 2 * W + pause) {
    w = (u - W - pause) / W; P[OZ] = L - 2 * L * smooth(w); P[YAW] = PI; dist = k * 4 * L + 2 * L + 2 * L * smooth(w); moving = 1;
  } else {
    w = (u - 2 * W - pause) / pause; P[OZ] = -L; P[YAW] = PI + PI * smooth(w); dist = k * 4 * L + 4 * L;
  }
  const stride = 4 * LEG * sin(amp);
  const env = moving ? sqrt(sin(PI * w)) : 0; // legs come together when stopping
  walkLegs(P, dist / stride, amp * env, armSwing * env);
  return moving;
}

/** Jump: height h, period T, airborne for the first `air` fraction. Returns 0..1 air amount. */
function hop(P, t, T, h, air) {
  const u = fract(t / T);
  if (u < air) {
    const a = sin(PI * u / air);
    P[BOB] = h * a;
    P[BR] = 0.05 * a;
    return a;
  }
  const v = (u - air) / (1 - air);
  P[BR] = v < 0.25 ? -0.09 * sin(PI * v / 0.25) : 0; // squash on landing
  P[BOB] = 0;
  return 0;
}

// ------------------------------------------------------------------ hammer wall (shared with the brick writer)
export const WALL = { ROWS: 4, COLS: 3, CYCLE: 15, RATE: 1.45 };
const BRICKS = WALL.ROWS * WALL.COLS;
const BH = DIM.BRICK[1];

/** Wall state at time t: how many bricks stand, how far the wall has sunk, which brick the next strike is for. */
export function wallState(t, out) {
  const s = t * WALL.RATE;
  const n = floor(s);
  const u = s - n;
  const c = ((n % WALL.CYCLE) + WALL.CYCLE) % WALL.CYCLE;
  out.u = u;
  out.placed = min(c + 1, BRICKS);
  out.sink = c === WALL.CYCLE - 1 ? 1 - smooth(u * 1.4) : 1;
  out.fresh = c < BRICKS ? c : -1;   // brick that just landed (pops)
  const cn = (c + 1) % WALL.CYCLE;
  out.cur = min(c, BRICKS - 1);       // brick the hammer rests on after impact
  out.next = cn === 0 ? 0 : min(cn, BRICKS - 1);
  out.curSink = out.sink;
  return out;
}

/** Brick k → [x, y] in the person's root frame (x centre, y bottom). */
export function brickPos(k, out) {
  const row = floor(k / WALL.COLS), col = k % WALL.COLS;
  const off = row % 2 ? DIM.BRICK_PITCH * 0.5 : 0;
  out[0] = DIM.WALL[0] + (col - 1) * DIM.BRICK_PITCH + off - (row % 2 ? DIM.BRICK_PITCH * 0.25 : 0);
  out[1] = row * BH;
  return out;
}

const _ws = { u: 0.5, placed: 0, sink: 0.5, fresh: -1, cur: 0, next: 0, curSink: 0.5 };
const _bp = [0, 0];

// ------------------------------------------------------------------ poses
const P_ = {};

P_.stand = (P, t, c) => {
  rest(P, t);
  P[BR] = 0.018 * sin(t * 2.4);
  P[ROLL] = 0.03 * sin(t * 0.9);
  P[HY] = 0.32 * sin(t * 0.43) * smooth(abs(sin(t * 0.43)) * 2);
  P[HP] = -0.04 + 0.04 * sin(t * 0.7);
  P[LZ] += 0.7 * sin(t * 0.9); P[RZ] -= 0.7 * sin(t * 0.9);
  if (c.prop === "antenna") {
    // right hand on the mast, glancing up at it now and then
    P[ROLL] = 0;
    P[RX] = DIM.MAST[0] + 1.4; P[RY] = 8.0 + 0.4 * sin(t * 1.3); P[RZ] = DIM.MAST[2] + 1.0;
    const look = window01(fract(t / 5.2), 0.45, 0.85, 0.12);
    P[HP] = mix(-0.04, -0.6, look);
    P[HY] = mix(P[HY] * 0.5, -0.9, look);
    P[TWIST] = -0.1;
  }
};

P_.walk = (P, t, c) => {
  rest(P, t);
  if (c.idleWalk) { // 'walk' pose with no loop and nowhere to go: stroll up and down
    pace(P, t, 10, 2.8, 1.1, 0.34, 3.0);
    P[LEAN] = 0.05;
    P[HY] = 0.3 * sin(t * 0.37);
    return;
  }
  const amp = c.walkAmp;
  const fast = clamp01((amp - 0.35) / 0.4);
  walkLegs(P, c.walkPhase, amp, 3.2 + 2.6 * fast);
  P[LEAN] = 0.05 + 0.12 * fast;
  P[HP] = -0.02 - 0.06 * fast;
  P[BR] = 0.02 * abs(sin(c.walkPhase * TAU));
  if (c.stroll) { // idle stroll: look around a bit
    P[HY] = 0.35 * sin(t * 0.37) * smooth(abs(sin(t * 0.37)) * 3);
    P[HP] = -0.06;
  }
  const prop = c.prop;
  if (prop && HAND_PROPS.has(prop)) holdWhileWalking(P, prop, c.walkPhase, c.sub);
};

/** How a hand prop is carried while walking to the spot. */
/** Hands on the sides of the box, box at chest height (a sub-agent's box is smaller, see index.js SUB_BOX). */
function boxHands(P, sub) {
  const hx = sub ? 5.3 : 6.4, hy = sub ? 7.4 : 6.3, hz = sub ? 9.0 : 9.2;
  P[LX] = hx; P[LY] = hy; P[LZ] = hz; P[RX] = -hx; P[RY] = hy; P[RZ] = hz;
  P[GX] = 0; P[GY] = sub ? 1.1 : 1.6; P[GZ] = sub ? 1.0 : 1.6;
}

function holdWhileWalking(P, prop, ph, sub) {
  const sw = sin(ph * TAU) * 0.6;
  switch (prop) {
    case "box":
      boxHands(P, sub);
      P[LY] += sw * 0.3; P[RY] += sw * 0.3; P[LEAN] -= 0.08;
      break;
    case "book":
      P[LX] = 4.3; P[LY] = 6.8; P[LZ] = 8.0; P[RX] = -4.3; P[RY] = 6.8; P[RZ] = 8.0;
      P[GY] = 3.4; P[GZ] = 0.6; P[QX] = 0.55; P[HP] = 0.25;
      break;
    case "hammer":
      P[RX] = -9.8; P[RY] = 3.2; P[RZ] = 1.5 + sw; P[QX] = 2.75; P[QZ] = -0.15;
      break;
    case "magnifier":
      P[RX] = -4.0; P[RY] = 8.6; P[RZ] = 8.4; P[QX] = -0.25 + sw * 0.1;
      break;
    case "flag":
      P[RX] = -9.8; P[RY] = 8.0; P[RZ] = 3.0; P[QX] = 0.05; P[QZ] = 0.18 + sw * 0.25;
      break;
    case "rod":
      P[RX] = -9.6; P[RY] = 4.6; P[RZ] = 2.4; P[QX] = -0.55; P[QZ] = 0.1;
      break;
    case "broom": // over the right shoulder, bristles behind
      P[RX] = -7.2; P[RY] = 9.2; P[RZ] = 3.2; P[LX] = -2.0; P[LY] = 8.0; P[LZ] = 7.2; P[QX] = -2.25; P[QZ] = 0.25; P[GX] = 0; P[GY] = 0; P[GZ] = 0;
      break;
    case "can":
      P[RX] = -9.4; P[RY] = 4.4 + sw * 0.2; P[RZ] = 2.6; P[QX] = -0.05;
      break;
    case "marker":
      P[RX] = -9.6; P[RY] = 3.4; P[RZ] = 1.8 + sw; P[QX] = 0.2;
      break;
    case "cup": // carried in front, careful not to spill
      P[RX] = -3.2; P[RY] = 7.4; P[RZ] = 7.0 + sw * 0.15;
      break;
  }
}

function seat(P) {
  P[HIP] = 3.4;
  P[LLP] = 1.5; P[RLP] = 1.5;
  P[LLY] = 0.1; P[RLY] = 0.1;
}

P_.sit = (P, t) => {
  rest(P, t);
  seat(P);
  P[LEAN] = -0.05 + 0.025 * sin(t * 0.8);
  P[ROLL] = 0.05 * sin(t * 1.05);          // humming, rocking a little
  P[HR] = 0.1 * sin(t * 1.05 + 0.6);
  P[HY] = 0.3 * sin(t * 0.31);
  P[HP] = -0.05;
  P[LX] = 3.7; P[LY] = 1.6; P[LZ] = 9.3; P[RX] = -3.7; P[RY] = 1.6; P[RZ] = 9.3; // hands on the thighs
  P[LLP] = 1.5 - 0.06 * max(0, sin(t * 2.1)); // a foot taps now and then
  P[BR] = 0.015 * sin(t * 2.0);
};

P_.sleep = (P, t) => {
  rest(P, t);
  seat(P);
  P[LLY] = 0.28; P[RLY] = 0.22;
  const breath = sin(t * 1.25);
  P[BR] = 0.03 * breath;
  P[LEAN] = 0.2 + 0.03 * breath;
  // nodding off: head sinks slowly, jerks back a little, sinks again
  const u = fract(t / 6.5);
  const sink = u < 0.85 ? smooth(u / 0.85) : 1 - smooth((u - 0.85) / 0.06);
  P[HP] = 0.42 + 0.2 * sink;
  P[HR] = 0.3;
  P[HY] = -0.1;
  P[ROLL] = 0.07;
  P[LX] = 9.8; P[LY] = -1.6; P[LZ] = 3.0; P[RX] = -9.8; P[RY] = -1.0; P[RZ] = 3.4; // arms limp
  P[EYE] = 0.1;
};

P_.hammer = (P, t, c) => {
  rest(P, t);
  wallState(t, _ws);
  const u = _ws.u;
  // contact point: top of the brick the hammer is about to place (during raise/swing) or just placed
  const idx = u < 0.3 ? _ws.cur : _ws.next;
  brickPos(idx, _bp);
  const top = _bp[1] + BH * (u < 0.3 ? _ws.curSink : 1);
  const low = clamp01(1 - top / (BH * WALL.ROWS));
  // crouch more for low rows
  const spread = mix(0.22, 0.55, low);
  P[LLP] = spread; P[RLP] = -spread * 0.6;
  P[LEAN] = mix(0.22, 0.46, low);
  P[HIP] = standHip(P);
  P[HP] = mix(0.18, 0.42, low);
  P[HY] = -0.15;
  // hammer angle in the root frame: -0.4 raised, 1.75 at impact (handle a bit below horizontal)
  let a, w;
  if (u < 0.3) { a = 1.75 - 0.12 * sin(PI * u / 0.3); w = 1; P[HIP] -= 0.6 * (1 - u / 0.3); P[HP] += 0.08 * (1 - u / 0.3); }
  else if (u < 0.85) { w = 1 - smooth((u - 0.3) / 0.55); a = mix(-0.1, 1.75, w); }
  else { w = ((u - 0.85) / 0.15) ** 2; a = mix(-0.1, 1.75, w); }
  // grip so the face of the hammer head lands on the contact point
  const hy = cos(a), hz = sin(a);          // handle direction
  const fy = -sin(a), fz = cos(a);         // striking face direction
  const cx = _bp[0] + 1.2, cy = top, cz = DIM.WALL[2];
  const sx = cx, sy = cy - 9.0 * hy - 4.2 * fy, sz = cz - 9.0 * hz - 4.2 * fz;
  // raised: hand up beside the head, hammer head clear of it
  const ux = -13.0, uy = P[HIP] + 16.0, uz = 3.0;
  handFromRoot(P, -1, mix(ux, sx, w), mix(uy, sy, w) + 2.5 * sin(PI * w), mix(uz, sz, w));
  P[QX] = a - P[LEAN];
  // other hand: braced on the knee, then up a little while swinging
  handFromRoot(P, 1, 8.2, P[HIP] + 3.5 + 1.5 * (1 - w), 6.0);
  P[TWIST] = -0.08 * w;
};

P_.read = (P, t) => {
  rest(P, t);
  seat(P);
  P[LEAN] = 0.08;
  P[HP] = 0.38 + 0.03 * sin(t * 0.9);
  P[HY] = 0.1 * sin(t * 1.6);              // eyes running along the lines
  // hands on the outer edges of the open book; book tipped back so the pages face up and toward the eyes
  P[LX] = 6.1; P[LY] = 5.6; P[LZ] = 8.6; P[RX] = -6.1; P[RY] = 5.6; P[RZ] = 8.6;
  P[QX] = 0.9; P[GY] = -1.9; P[GZ] = 1.5;
  // turning a page every few seconds: right hand sweeps over, book wiggles
  const u = fract(t / 4.6);
  const turn = window01(u, 0.78, 0.92, 0.05);
  P[RX] = mix(-6.1, 0.5, turn); P[RY] = 5.6 + 3.0 * turn; P[RZ] = 8.6 + 0.6 * turn;
  P[GX] = 3.05 * turn; P[GY] = -1.9 - 1.5 * turn; // keep the book centred while one hand leaves it
  P[QY] = 0.1 * turn;
  P[BR] = 0.012 * sin(t * 1.9);
};

P_.type = (P, t) => {
  rest(P, t);
  P[HIP] = 3.4;
  P[LLP] = 1.5; P[RLP] = 1.5; P[LLY] = 0.72; P[RLY] = 0.72; // legs either side of the terminal
  P[LEAN] = 0.22 + 0.03 * sin(t * 0.7);
  P[HP] = 0.2 + 0.04 * sin(t * 2.3);
  // fingers on the keys, tapping in bursts
  const burst = window01(fract(t / 2.7), 0.0, 0.72, 0.06);
  const ka = max(0, sin(t * 17)) * burst, kb = max(0, sin(t * 17 + PI)) * burst;
  handFromRoot(P, 1, 3.3, 4.4 + 1.3 * ka, 9.0 + 0.4 * sin(t * 3.1));
  handFromRoot(P, -1, -3.3, 4.4 + 1.3 * kb, 9.0 - 0.4 * sin(t * 2.6));
  P[HY] = 0.08 * sin(t * 0.9);
  P[PA] = burst;
};

P_.lookout = (P, t) => {
  rest(P, t);
  P[YAW] = 0.62 * sin(t * 0.55);
  P[HY] = 0.18 * sin(t * 1.1 + 0.5);
  P[LEAN] = 0.3 + 0.04 * sin(t * 1.3);   // bent forward, peering
  P[HP] = -0.12;
  // magnifier held out at arm's length, lens in front of the face
  P[RX] = -3.6; P[RY] = 12.6; P[RZ] = 13.6;
  P[QX] = -0.3; P[QZ] = 0.05;
  // left hand on the hip, elbow out
  P[LX] = 7.6; P[LY] = 3.0; P[LZ] = -2.2; P[EL] = 0.8; P[LPX] = 1; P[LPY] = 0.2; P[LPZ] = -0.6;
  // up on tiptoe at the far end of each sweep
  P[BOB] = 0.9 * max(0, abs(sin(t * 0.55)) - 0.8) * 5;
  P[LLP] = 0.08; P[RLP] = -0.08;
  P[HIP] = standHip(P);
};

P_.wave = (P, t) => {
  rest(P, t);
  // directing traffic: the right arm sweeps a wide horizontal arc at shoulder height, from out at
  // the side to across the front; the left arm points the way. Nothing goes above the head.
  const s = 0.5 + 0.5 * sin(t * 2.4);
  const a = mix(0.05, 1.45, s);
  const r = 11.0;
  P[RX] = -DIM.SHOULDER_X - r * cos(a); P[RY] = 11.2 + 0.8 * sin(a); P[RZ] = 1.0 + r * sin(a);
  P[LX] = 7.2; P[LY] = 11.4; P[LZ] = 10.4;          // pointing forward
  P[TWIST] = -0.18 + 0.26 * s;                        // the body turns with the sweep
  P[HY] = 0.25 - 0.2 * s;
  P[HP] = -0.08;
  P[LLP] = 0.14; P[RLP] = -0.14;
  P[HIP] = standHip(P) - 0.4 * abs(sin(t * 4.8));     // a little bounce on each sweep
};

P_.carry = (P, t, c) => {
  rest(P, t);
  pace(P, t, 9, 1.9, 0.7, 0.3, 0);
  boxHands(P, c.sub);
  P[LEAN] = -0.08;
  P[HP] = -0.05;
  P[BR] = -0.02;
};

P_.think = (P, t) => {
  rest(P, t);
  const moving = pace(P, t, 6, 3.4, 1.8, 0.22, 0);
  // fist under the chin, elbow down and propped on the other forearm, which lies across the belly
  P[RX] = -0.8; P[RY] = 15.6; P[RZ] = 9.0;
  P[ER] = 1; P[RPX] = -0.1; P[RPY] = -1; P[RPZ] = 0.35;
  P[LX] = -2.8; P[LY] = 6.3; P[LZ] = 8.4;
  P[EL] = 0.8; P[LPX] = 1; P[LPY] = -0.5; P[LPZ] = 0.2;
  P[HR] = 0.24;                                       // head tilted
  P[HP] = moving ? -0.12 : -0.26;                     // looks up while stopped to think
  P[HY] = moving ? -0.1 : 0.25 * sin(t * 1.1);
  P[LEAN] = moving ? 0.04 : -0.04;
};

P_["raise-hand"] = (P, t) => {
  rest(P, t);
  const air = hop(P, t, 0.78, 6.0, 0.48);
  // one arm straight up, waving; the other down at the side
  const w = sin(t * 12);
  P[RX] = -12.7 + 0.8 * w; P[RY] = 23.2 - 0.4 * abs(w); P[RZ] = -0.3; // straight up beside the head
  P[LX] = 9.4; P[LY] = 2.4 - 1.2 * air; P[LZ] = 0.6;                      // other arm down
  P[ROLL] = -0.3;                          // lean away from the raised arm: the arm stands vertical
  P[HP] = -0.22; P[HR] = 0.12;
  P[LLP] = -0.35 * air; P[RLP] = -0.2 * air;
};

P_.panic = (P, t) => {
  rest(P, t);
  // scurry round a tiny circle, crouched, both hands clutching the sides of the head, elbows out
  const R = 4.5, w = TAU / 1.1;
  const a = t * w;
  P[OX] = R * sin(a) + 0.5 * sin(t * 37); P[OZ] = R * cos(a) - R;
  P[YAW] = a + PI / 2;
  const amp = 0.45;
  walkLegs(P, (R * a) / (4 * LEG * sin(amp)), amp, 0);
  P[LLS] = 0.3; P[RLS] = 0.3;               // wide, bent-knee stance
  P[LX] = 9.6; P[LY] = 21.6; P[LZ] = 2.6; P[RX] = -9.6; P[RY] = 21.6; P[RZ] = 2.6;
  P[EL] = 1; P[ER] = 1;
  P[LPX] = 1; P[LPY] = 0.15; P[LPZ] = -0.25; P[RPX] = -1; P[RPY] = 0.15; P[RPZ] = -0.25;
  P[HY] = 0.3 * sin(t * 14);                // shaking the head
  P[HP] = 0.12;
  P[LEAN] = 0.3;                            // hunched
  P[ROLL] = 0.1 + 0.05 * sin(t * 29);       // banking + jitter
  P[EYE] = 1.3;
};

P_.cheer = (P, t) => {
  rest(P, t);
  const air = hop(P, t, 1.05, 8.5, 0.46);
  // star jump: arms and legs spread in the air
  const hx = mix(13.6, 13.0, air), hy = mix(16.5, 20.5, air);
  P[RX] = -hx; P[RY] = hy; P[RZ] = 1.5;
  P[LX] = hx; P[LY] = hy; P[LZ] = 1.5;
  P[LLS] = 0.38 * air; P[RLS] = 0.38 * air;
  P[QZ] = 0.45 + 0.22 * sin(t * 7.5);       // flag tilted out along the arm, waving
  P[QX] = 0.05;
  P[HP] = -0.25; P[HR] = 0.12 * sin(t * 3);
  P[EYE] = air > 0.3 ? 0.35 : P[EYE];      // happy squint at the top of the jump
};

P_.fish = (P, t) => {
  rest(P, t);
  seat(P);
  P[LLY] = 0.18; P[RLY] = 0.18;
  P[LEAN] = 0.04 + 0.02 * sin(t * 0.6);
  // a tug now and then
  const u = fract(t / 6.8);
  const tug = window01(u, 0.62, 0.7, 0.03);
  P[PA] = tug;
  P[RX] = -1.6; P[RY] = 4.6 + 1.5 * tug; P[RZ] = 7.2 - 0.8 * tug;
  P[LX] = 0.9; P[LY] = 6.4 + 1.8 * tug; P[LZ] = 9.6 - 0.8 * tug;
  P[QX] = 0.98 - 0.22 * tug;
  P[HP] = 0.1 - 0.15 * tug;
  P[HR] = 0.08 * sin(t * 0.5);
  P[BR] = 0.012 * sin(t * 1.7);
};


// ------------------------------------------------------------------ M3a: jobs at the stations, idle activities
// Station poses (STATION_POSES) reach for static scenery whose numbers are in stationDims.js (planet
// mm): they multiply them by c.unit (1 / the person's scale), and set c.exact so the layer keeps their
// hands where the pose put them relative to the ground (it moves them back down by however much it
// lifts the body to stand the feet or the bottom on the ground) and does not retarget them to a pack's
// head. So the M1 chibi and a smaller pack with a long skirt put their hands on the same keyboard.
// c.dim is the pack's rig (DIM + overrides), c.seatH how high the hip is when sitting on the ground.

const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Turn the head toward a point in the root frame (approximate: from the neck, TWIST ignored). */
function lookAt(P, c, x, y, z, k) {
  const d = c.dim ?? DIM;
  const L = P[LEAN];
  const ny = P[HIP] + d.NECK * cos(L) + d.EYE_Y * 0.8, nz = d.NECK * sin(L);
  const fwd = max(2, z - nz - P[OZ]);
  const pitch = Math.atan2(ny - y, fwd) - L;
  const yaw = Math.atan2(x - P[OX], fwd);
  P[HP] = mix(P[HP], clampN(pitch, -0.7, 0.95), k);
  P[HY] = mix(P[HY], clampN(yaw, -0.9, 0.9), k);
}

/** Whiteboard: which stroke is being drawn at pose time t, and how far along (0..1). */
export function boardState(t, out) {
  const tc = ((t % BOARD_CYCLE) + BOARD_CYCLE) % BOARD_CYCLE;
  const k = floor(tc / BOARD.STROKE);
  out.k = k;
  out.f = k < BOARD_PLAN.length ? smooth(min(1, (tc - k * BOARD.STROKE) / (BOARD.STROKE * 0.8))) : 1;
  out.rest = k < BOARD_PLAN.length ? 0 : (tc - BOARD_PLAN.length * BOARD.STROKE) / BOARD.PAUSE;
  return out;
}
const _bs = { k: 0, f: 0, rest: 0 };

// 盖房子: nailing a stud of the half-built house, nail after nail, three blows each
P_.build = (P, t, c) => {
  rest(P, t);
  c.exact = true;
  const u = c.unit ?? 1;
  const N = ST.site.nails;
  const s = t * 1.4;
  const n = floor(s), w0 = s - n;
  const nail = N[floor(n / 3) % N.length];
  P[LLP] = 0.22; P[RLP] = -0.16; P[LLS] = 0.05; P[RLS] = 0.05;
  P[HIP] = standHip(P);
  P[LEAN] = 0.08;
  const cx = -0.4 * u, cy = nail * u, cz = (ST.site.faceZ - 0.5) * u;
  // hammer angle in the root frame: −1.15 cocked back over the shoulder, 0.35 at the blow (face forward, a little down)
  let a, w;
  if (w0 < 0.25) { a = 0.35 - 0.1 * sin(PI * w0 / 0.25); w = 1; }
  else if (w0 < 0.8) { w = 1 - smooth((w0 - 0.25) / 0.55); a = mix(-1.15, 0.35, w); }
  else { w = ((w0 - 0.8) / 0.2) ** 2; a = mix(-1.15, 0.35, w); }
  const hy = cos(a), hz = sin(a), fy = -sin(a), fz = cos(a);
  const sx = cx, sy = cy - 9.0 * hy - 4.2 * fy, sz = cz - 9.0 * hz - 4.2 * fz;
  // cocked: the fist just above the shoulder and a little forward, out of a big hairdo
  const d = c.dim ?? DIM;
  const ux = -(d.SHOULDER_X + 4.4), uy = P[HIP] + d.SHOULDER_Y + 4.2, uz = 4.5;
  handFromRoot(P, -1, mix(ux, sx, w), mix(uy, sy, w), mix(uz, sz, w));
  P[QX] = a - P[LEAN];
  // the other hand holds the nail, and lets go just before each blow
  const off = window01(w0, 0.72, 0.98, 0.05);
  handFromRoot(P, 1, cx + (3.0 + 1.5 * off) * u, cy - (0.8 + 1.2 * off) * u, cz - (1.4 + 1.6 * off) * u);
  lookAt(P, c, cx, cy, cz, 0.85);
  P[TWIST] = 0;
  P[BR] = 0.015 * sin(t * 2.0);
};

// 写程序: on the floor chair at the computer desk, typing in bursts, sitting back to read now and then
P_.code = (P, t, c) => {
  rest(P, t);
  seat(P);
  c.exact = true;
  const u = c.unit ?? 1, D = ST.desk;
  P[HIP] = c.seatH ?? 3.4;
  P[LLY] = 0.06; P[RLY] = 0.06; // legs straight under the desk
  const pause = window01(fract(t / 9.5), 0.72, 0.95, 0.05);
  const burst = window01(fract(t / 2.6), 0.0, 0.75, 0.06) * (1 - pause);
  const ka = max(0, sin(t * 17)) * burst, kb = max(0, sin(t * 17 + PI)) * burst;
  P[LEAN] = 0.2 + 0.02 * sin(t * 0.7) - 0.16 * pause;
  const ky = D.keyY + 1.9, kz = D.keyZ;
  // keys, or (sitting back) resting on the desk's edge
  const lx = mix(3.0, 4.8, pause), ly = mix(ky + 1.1 * ka, D.topY + 2.0, pause), lz = mix(kz + 0.3 * sin(t * 3.1), D.front + 1.0, pause);
  const rx = mix(-3.0, -4.8, pause), ry = mix(ky + 1.1 * kb, D.topY + 2.0, pause), rz = mix(kz - 0.3 * sin(t * 2.6), D.front + 1.0, pause);
  handFromRoot(P, 1, lx * u, ly * u, lz * u);
  handFromRoot(P, -1, rx * u, ry * u, rz * u);
  lookAt(P, c, 0, D.screen[1] * u, D.screen[2] * u, 1);
  P[HY] += 0.12 * sin(t * 0.9) * (1 - pause);
  P[PA] = burst;
  P[BR] = 0.012 * sin(t * 1.9);
};

// 操控机器: pull the lever, press the three buttons, watch the gauge and the steam
P_.operate = (P, t, c) => {
  rest(P, t);
  c.exact = true;
  const u = c.unit ?? 1, M = ST.machine;
  P[LLP] = 0.12; P[RLP] = -0.1; P[HIP] = standHip(P);
  const v = fract(t / 5.6);
  const pull = window01(v, 0.04, 0.3, 0.07);
  const th = mix(-0.35, 0.62, pull); // lever angle about X: + toward the operator
  P[PA] = th;
  P[LEAN] = 0.12 - 0.08 * pull;
  const [lx, ly, lz] = M.lever;
  const L = M.leverLen * 0.8;
  handFromRoot(P, -1, (lx + 0.4) * u, (ly + L * cos(th)) * u, (lz - L * sin(th) - 1.0) * u);
  // buttons, one after another, between resting on the panel's edge
  const press = window01(v, 0.38, 0.82, 0.05);
  const bw = clamp01((v - 0.38) / 0.44) * 3;
  const i = min(2, floor(bw)), f = bw - i;
  const j = min(2, i + 1);
  const g = smooth((f - 0.75) / 0.25);
  const b0 = M.buttons[i], b1 = M.buttons[j];
  const bx = mix(b0[0], b1[0], g), by = mix(b0[1], b1[1], g);
  const tap = window01(f, 0.3, 0.6, 0.1);
  const px = mix(7.5, bx, press), py = mix(9.2, by + 1.0 - 0.4 * tap, press), pz = mix(panelZ(9.2) - 1.6, panelZ(by) - 2.2 + 1.0 * tap, press);
  handFromRoot(P, 1, px * u, py * u, pz * u);
  // eyes: the lever, the buttons, then the gauge and the pipe puffing
  const G = M.gauge, T = M.pipeTop;
  const up = window01(v, 0.84, 0.99, 0.04);
  lookAt(P, c, G[0] * u, G[1] * u, G[2] * u, 1);
  if (press > 0) lookAt(P, c, bx * u, by * u, panelZ(by) * u, press * 0.7);
  if (up > 0) lookAt(P, c, T[0] * u, T[1] * u, T[2] * u, up);
  P[BR] = 0.02 * sin(t * 2.2);
};

// 看图纸: leaning over the blueprint table, tracing a line with a finger, straightening up to nod
P_.blueprint = (P, t, c) => {
  rest(P, t);
  c.exact = true;
  const u = c.unit ?? 1, B = ST.blueprint;
  P[LLP] = 0.1; P[RLP] = -0.08; P[HIP] = standHip(P);
  const v = fract(t / 8);
  const trace = window01(v, 0.32, 0.68, 0.06);
  const up = window01(v, 0.76, 0.96, 0.05);
  P[LEAN] = 0.4 - 0.24 * up + 0.03 * sin(t * 0.8);
  const ty = B.topY + 2.0; // the hand ball on the table, not in it
  handFromRoot(P, 1, 5.5 * u, ty * u, (B.edgeZ + 2.0) * u);
  const tr = clamp01((v - 0.32) / 0.36);
  const tx = -6 + 11 * (0.5 - 0.5 * cos(TAU * tr));
  const rx = mix(-5.5, tx, trace), ry = ty + 0.6 * trace, rz = mix(B.edgeZ + 2.0, B.edgeZ + 6.0, trace);
  handFromRoot(P, -1, rx * u, ry * u, rz * u);
  lookAt(P, c, mix(0, tx, trace) * u, B.topY * u, (B.edgeZ + 5.5) * u, 1);
  P[HP] += up * 0.12 * sin(t * 7);
  P[HY] += 0.15 * sin(t * 0.9) * (1 - trace);
};

// 望远镜: bending to the eyepiece (it points up: you look down into it), a hand on the focus knob
const _eye = [0, 0];
P_.telescope = (P, t, c) => {
  rest(P, t);
  c.exact = true;
  const u = c.unit ?? 1, d = c.dim ?? DIM, T = ST.telescope;
  P[LLS] = 0.08; P[RLS] = 0.08; P[HIP] = standHip(P);
  const ty = (T.eye[1] + 1.5) * u, tz = T.eye[2] * u;
  // bend s ∈ [0, 1]: lean at the hip 0.75 s, the face turned down 0.45 + 0.85 s in all
  const eye = (s) => {
    const L = 0.75 * s, a = 0.45 + 0.85 * s;
    _eye[0] = P[HIP] + d.NECK * cos(L) + d.EYE_Y * cos(a) - d.EYE_Z * sin(a);
    _eye[1] = d.NECK * sin(L) + d.EYE_Y * sin(a) + d.EYE_Z * cos(a);
    return _eye[0];
  };
  let s = 0;
  if (eye(0) <= ty) P[BOB] = min(3, ty - _eye[0]); // too short: up on tiptoe
  else if (eye(1) >= ty) s = 1;
  else { let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (eye(m) > ty) lo = m; else hi = m; } s = (lo + hi) / 2; }
  eye(s);
  P[LEAN] = 0.75 * s;
  P[HP] = 0.45 + 0.1 * s;
  P[OZ] = clampN(tz - _eye[1], -5 * u, 5 * u);
  // now and then straighten up and look out to sea with the naked eye
  const away = window01(fract(t / 9), 0.8, 0.95, 0.05);
  P[HP] -= 0.95 * away; P[LEAN] -= 0.2 * away * P[LEAN];
  P[BR] = 0.012 * sin(t * 1.4);
  const K = T.knob;
  handFromRoot(P, -1, (K[0] - 1.9) * u, (K[1] + 0.3 * sin(t * 2.3)) * u, K[2] * u - P[OZ]);
  handFromRoot(P, 1, 2.4 * u, 16.6 * u, 17.4 * u - P[OZ]);
  P[EYE] = away > 0.5 ? P[EYE] : 1;
};

// 白板画计划: drawing the plan stroke by stroke, then stepping back to look it over
P_.whiteboard = (P, t, c) => {
  rest(P, t);
  c.exact = true;
  const u = c.unit ?? 1, W = ST.board;
  P[LLP] = 0.08; P[RLP] = -0.06; P[HIP] = standHip(P);
  P[LEAN] = 0.12;
  boardState(t, _bs);
  if (_bs.k < BOARD_PLAN.length) {
    const st = BOARD_PLAN[_bs.k];
    const x = mix(st[0], st[2], _bs.f), y = mix(st[1], st[3], _bs.f);
    handFromRoot(P, -1, x * u, y * u, (W.faceZ - 3.4) * u);
    P[QX] = PI / 2 - P[LEAN];
    P[LX] = 8.0; P[LY] = 3.4; P[LZ] = -1.6; P[EL] = 0.7; P[LPX] = 1; P[LPY] = 0.2; P[LPZ] = -0.6; // hand on the hip
    lookAt(P, c, x * u, y * u, W.faceZ * u, 0.85);
  } else {
    // a step back, marker down, nodding at the plan
    const w = smooth(_bs.rest / 0.2) * (1 - smooth((_bs.rest - 0.8) / 0.2));
    P[OZ] = -3.2 * u * w;
    P[RX] = -9.4; P[RY] = 4.2; P[RZ] = 2.4; P[QX] = 0.25;
    P[LX] = 2.2; P[LY] = 15.0; P[LZ] = 9.0; P[EL] = 0.9; P[LPX] = 0.3; P[LPY] = -1; P[LPZ] = 0.2; // arm folded, hand at the chin
    lookAt(P, c, (W.x0 + W.x1) * 0.5 * u, (W.y0 + W.y1) * 0.5 * u, W.faceZ * u, 1);
    P[HP] += 0.1 * w * max(0, sin(t * 5));
    c.exact = false; // the hand at the chin follows a pack's head
  }
  P[BR] = 0.015 * sin(t * 2.1);
};

// 收音机: sitting by the radio, tuning the dial now and then, nodding to the beat
P_.radio = (P, t) => {
  rest(P, t);
  seat(P);
  P[LLY] = 0.72; P[RLY] = 0.72; // legs either side of the radio
  P[LEAN] = 0.2;
  const beat = max(0, sin(t * 4.4));
  P[PA] = beat;
  const tune = window01(fract(t / 6), 0.1, 0.45, 0.06);
  handFromRoot(P, -1, mix(-5.2, -2.6, tune), mix(3.6 + 0.8 * beat, 4.8, tune), mix(7.0, 8.2, tune));
  handFromRoot(P, 1, 5.0, 3.2 + 0.6 * beat, 7.4);
  P[HP] = 0.3 + 0.08 * beat;
  P[HR] = 0.18 + 0.06 * sin(t * 2.2);
  P[HY] = -0.12;
  P[BR] = 0.02 * beat;
};

// 扫地: sweeping side to side, a few slow steps up and down
P_.sweep = (P, t) => {
  rest(P, t);
  pace(P, t, 5, 3.6, 1.2, 0.16, 0);
  P[LEAN] = 0.22; P[HP] = 0.32;
  const sw = sin(t * 3.4);
  const bx = 4.2 * sw, by = 0.6, bz = 11 + 1.2 * cos(t * 3.4);
  let dx = -2.6 - bx, dy = P[HIP] + 9.0 - by, dz = 1.5 - bz;
  const l = sqrt(dx * dx + dy * dy + dz * dz);
  dx /= l; dy /= l; dz /= l;
  const TIP = 17.6; // grip → bristle tip along the handle (geometry.js broom)
  handFromRoot(P, 1, bx + dx * (TIP + 3.6), by + dy * (TIP + 3.6), bz + dz * (TIP + 3.6));
  handFromRoot(P, -1, bx + dx * (TIP - 3.6), by + dy * (TIP - 3.6), bz + dz * (TIP - 3.6));
  // the broom along the handle direction, in the torso frame
  const cL = cos(P[LEAN]), sL = sin(P[LEAN]);
  const ty = dy * cL + dz * sL, tz = -dy * sL + dz * cL;
  P[QZ] = Math.asin(clampN(-dx, -1, 1)); P[QX] = Math.atan2(tz, ty); P[QY] = 0;
  P[HY] = 0.25 * sw;
};

// 浇花: the watering can held out over the flower bed, tipped to pour, the other hand on the hip
P_.water = (P, t) => {
  rest(P, t);
  P[LLP] = 0.1; P[RLP] = -0.08; P[HIP] = standHip(P);
  P[LEAN] = 0.14;
  const pour = window01(fract(t / 6.5), 0.12, 0.7, 0.1);
  P[PA] = pour;
  const sweep = sin(t * 0.7) * 2.5;
  handFromRoot(P, -1, -3.2 + sweep, P[HIP] + 1.2 + 1.2 * pour, 8.6);
  P[QX] = mix(-0.08, 0.66, pour) - P[LEAN];
  P[QY] = 0.08;
  P[LX] = 7.6; P[LY] = 3.0; P[LZ] = -2.2; P[EL] = 0.8; P[LPX] = 1; P[LPY] = 0.2; P[LPZ] = -0.6;
  P[HP] = 0.42; P[HY] = -0.1 + 0.1 * sin(t * 0.7);
  P[BR] = 0.015 * sin(t * 1.8);
};

// 伸懒腰: arms up beside the head, up on tiptoe, lean one way and the other, a twist, relax
P_.stretch = (P, t) => {
  rest(P, t);
  const v = fract(t / 7.5);
  const up = smooth(v / 0.16) * (1 - smooth((v - 0.5) / 0.14));
  const side = window01(v, 0.2, 0.46, 0.05);
  const twist = window01(v, 0.68, 0.92, 0.06);
  const hx = mix(9.8, 11.6, up), hy = mix(3.0, 23.0, up), hz = mix(1.0, -0.6, up);
  P[LX] = hx; P[LY] = hy; P[LZ] = hz; P[RX] = -hx; P[RY] = hy; P[RZ] = hz;
  P[LEAN] = -0.13 * up; P[HP] = -0.3 * up;
  if (up > 0.6) P[EYE] = 0.12;
  P[ROLL] = 0.16 * side * sin(((v - 0.2) / 0.26) * TAU);
  P[BOB] = 1.0 * up * window01(v, 0.1, 0.3, 0.06); // up on tiptoe
  P[TWIST] = 0.32 * twist * sin(((v - 0.68) / 0.24) * TAU);
  P[BR] = 0.05 * up;
};

// 看星星: sitting, leaning back on both hands, looking up; pointing at a star now and then
P_.stargaze = (P, t, c) => {
  rest(P, t);
  seat(P);
  c.exact = true; // the hands stay on the ground behind
  P[HIP] = c.seatH ?? 3.4;
  P[LLY] = 0.14; P[RLY] = 0.14;
  P[LEAN] = -0.34 + 0.02 * sin(t * 0.6);
  handFromRoot(P, 1, 7.4, 1.0, -6.8);
  const point = window01(fract(t / 9), 0.55, 0.8, 0.06);
  handFromRoot(P, -1, mix(-7.4, -6.0, point), mix(1.0, P[HIP] + 21, point), mix(-6.8, 13, point));
  P[HP] = -0.58 + 0.08 * sin(t * 0.4) - 0.12 * point;
  P[HY] = 0.4 * sin(t * 0.23) - 0.2 * point;
  P[BR] = 0.015 * sin(t * 1.2);
};

// 聊天: standing face to face; talking (a hand gesturing) and listening (nodding) in turns
P_.chat = (P, t) => {
  rest(P, t);
  const v = fract(t / 7);
  const talk = window01(v, 0.0, 0.5, 0.07);
  const g = sin(t * 4.6), g2 = sin(t * 3.1 + 1);
  P[RX] = mix(-3.0, -7.6 + 1.4 * g2, talk); P[RY] = mix(5.4, 9.4 + 2.2 * g, talk); P[RZ] = mix(7.4, 9.6, talk);
  P[ER] = 0.5 * talk; P[RPX] = -1; P[RPY] = -0.6; P[RPZ] = -0.2;
  const lg = talk * max(0, g2);
  P[LX] = mix(3.0, 8.0, lg * 0.7); P[LY] = mix(5.4, 8.4, lg * 0.7); P[LZ] = mix(7.4, 6.6, lg * 0.7);
  P[HP] = mix(0.06 + 0.1 * max(0, sin(t * 2.4)), -0.08 + 0.06 * sin(t * 5.3), talk);
  P[HR] = 0.1 * sin(t * 0.9);
  P[ROLL] = 0.03 * sin(t * 1.3);
  P[BR] = 0.02 * sin(t * 2.2);
  const laugh = window01(v, 0.8, 0.9, 0.03);
  if (laugh > 0.3) P[EYE] = 0.3;
  P[LEAN] = -0.07 * laugh; P[HP] -= 0.25 * laugh;
};

// ------------------------------------------------------------------ M4 leisure (each style's own)
/** 街机: at a cabinet, the stick in the right hand, the buttons under the left; a fist pump on a win. */
P_.arcade = (P, t) => {
  rest(P, t);
  P[LLP] = 0.1; P[RLP] = -0.1;
  P[HIP] = standHip(P);
  const h = P[HIP];
  P[LEAN] = 0.14 + 0.03 * sin(t * 1.7);
  P[HP] = 0.18 + 0.05 * sin(t * 2.9);
  const win = window01(fract(t / 11), 0.86, 0.97, 0.03);
  const sx = 0.9 * sin(t * 6.1), sz = 0.7 * sin(t * 4.3 + 1);
  handFromRoot(P, -1, -3.2 + sx * (1 - win), h + 3.2 + 9 * win, 8.8 + sz * (1 - win) - 4 * win);
  const tap = max(0, sin(t * 15)) * (0.6 + 0.4 * sin(t * 1.3));
  handFromRoot(P, 1, 3.2, h + 3.2 + 0.9 * tap, 8.8);
  P[BOB] = 0.25 * max(0, sin(t * 5.2));
  if (win > 0.3) { P[EYE] = 0.35; P[HP] -= 0.3 * win; }
};

/** 下棋: seated at a low board; thinks (chin on the fist), then moves a piece: reach, lift, set down. */
P_.chess = (P, t) => {
  rest(P, t);
  seat(P);
  const h = P[HIP];
  P[LEAN] = 0.22 + 0.02 * sin(t * 0.7);
  const v = fract(t / 7.5);
  const move = window01(v, 0.55, 0.85, 0.06);
  if (move > 0.01) {
    const w = clamp01((v - 0.55) / 0.3);
    const lift = sin(PI * w) * 1.2;
    handFromRoot(P, -1, mix(-2.6, -0.8, w), h + 2.2 + lift, mix(7.0, 10.6, move));
    P[HP] = 0.42;
  } else {
    // fist under the chin, elbow on the knee
    P[RX] = -0.8; P[RY] = 15.0; P[RZ] = 8.6; P[ER] = 1; P[RPX] = -0.1; P[RPY] = -1; P[RPZ] = 0.35;
    P[HP] = 0.3 + 0.06 * sin(t * 0.9);
    P[HY] = 0.12 * sin(t * 0.45);
  }
  P[LX] = 3.7; P[LY] = 1.6; P[LZ] = 9.3; // the other hand on the thigh
  const glad = window01(v, 0.87, 0.95, 0.02);
  if (glad > 0.3) P[EYE] = 0.35;
};

/** The cup's way to the mouth (drink and tea): rests at the chest, a sip now and then; cheers on a raise. */
function cupArms(P, t, h, cheers) {
  const v = fract(t / 5.2);
  const sip = window01(v, 0.3, 0.62, 0.08);
  const up = cheers ? window01(fract(t / 13), 0.82, 0.94, 0.03) : 0;
  const y = mix(mix(h + 4.4, h + 8.4, sip), h + 11.5, up), z = mix(mix(6.4, 3.0, sip), 8.0, up);
  handFromRoot(P, -1, -2.4 - 1.2 * up, y, z);
  P[QX] = -0.9 * sip;                    // tilted to drink
  P[HP] = -0.28 * sip - 0.15 * up;
  P[LX] = 3.7; P[LY] = h > 4 ? 6.6 : 1.6; P[LZ] = h > 4 ? 3.2 : 9.3;
  if (up > 0.3) P[EYE] = 0.35;
}
/** 举杯: standing by the tavern table with a mug: sips, and a cheers now and then. */
P_.drink = (P, t) => {
  rest(P, t);
  P[LLP] = 0.08; P[RLP] = -0.08;
  P[HIP] = standHip(P);
  P[LEAN] = 0.02 + 0.02 * sin(t * 0.9);
  P[ROLL] = 0.03 * sin(t * 1.4);          // a little merry
  cupArms(P, t, P[HIP], true);
};
/** 喝茶: seated with a cup, slow sips, calm. */
P_.tea = (P, t) => {
  rest(P, t);
  seat(P);
  P[LEAN] = 0.04;
  cupArms(P, t * 0.7, P[HIP], false);
  P[HY] = 0.2 * sin(t * 0.3);
};

export const POSE_FNS = P_;

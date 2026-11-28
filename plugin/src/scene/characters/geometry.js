/**
 * Code-built geometry for the Q-style people and their props.
 *
 * Units: "character units" (cu). At scale 1 one cu is 0.001 planet units, so a person is 46 cu
 * (0.046) tall: legs 12, body ~14 visible, head ~20 across. Every part is one merged, vertex-coloured
 * geometry used by exactly one InstancedMesh; per-instance colour (shirt, skin, hair, pants) multiplies
 * the vertex colour, so parts that take a tint are painted white.
 *
 * Origins (where the instance matrix puts the part):
 *   torso  hip pivot          head/hair  neck (top of torso)     eyes  eye line, on the face
 *   arm    shoulder, hangs -Y (hand centre at y = -ARM)          hand  centre of the hand
 *   leg    hip pivot, hangs -Y (sole at y = -LEG)                held props  the grip point
 *   ground props (terminal, screen, mast, brick)  on the ground  ring  centre, lies in XZ
 */
import {
  BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, LatheGeometry,
  Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const DIM = {
  LEG: 12,            // hip pivot height when standing; leg length to the sole
  HIP_X: 3.3,
  TORSO_BOTTOM: -3.2, // lowest point of the torso below the hip pivot
  NECK: 14.2,         // neck (head origin) above the hip pivot
  SHOULDER_X: 5.2,
  SHOULDER_Y: 10.4,   // above the hip pivot, torso frame
  ARM: 10,            // shoulder → hand centre
  HEAD_CY: 9.4,       // head centre above the neck
  EYE_Y: 8.0,         // eye line above the neck
  EYE_Z: 9.05,
  HEAD_TOP: 19.4,     // top of the hair above the neck
  HAT_TOP: 23.2,      // top of a sub-agent's inverted stainless-steel basin above the neck
  SHOE: [0, -10, 1.0], SHOE_R: [2.9, 2.0, 3.9], // shoe ellipsoid centre / radii in leg space
  ROD_TIP: 34,
  MAST_TOP: 62,       // well above the head (46), so the ball never sits in front of the face
  BRICK: [5.4, 2.6, 3.6], BRICK_PITCH: 5.75,
  WALL: [-2.5, 0, 16],   // wall centre on the ground, person frame
  TERMINAL: [0, 0, 11],
  MAST: [-13.5, 0, -4.5], // beside and a little behind the right shoulder
  // M3a
  BROOM_TIP: 17.6,        // grip → bristle tip along the broom
  CAN_SPOUT: [0, -2.4, 9.6], // the watering can's rose, can space (grip at the origin)
  RADIO: [0, 0, 12],      // on the ground in front of the sitting listener
};

const _c = new Color();
const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();

/** colour: hex (sRGB, converted to linear) or [r,g,b] linear factors. */
function paint(geo, color) {
  if (Array.isArray(color)) _c.setRGB(color[0], color[1], color[2]);
  else _c.setHex(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  geo.setAttribute("color", new BufferAttribute(arr, 3));
  return geo;
}

/** scale, then rotate (Euler, XYZ), then translate. */
function xf(geo, t = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _q.setFromEuler(_e.set(r[0], r[1], r[2], "XYZ"));
  _m.compose(new Vector3(t[0], t[1], t[2]), _q, new Vector3(s[0], s[1], s[2]));
  geo.applyMatrix4(_m);
  return geo;
}

function part(geo, color, t, r, s) { return xf(paint(geo, color), t, r, s); }

function merge(list) {
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  g.computeBoundingSphere();
  return g;
}

const WHITE = [1, 1, 1];

// ---------------------------------------------------------------- body
function torso() {
  const pts = [
    [0.01, -3.2], [3.4, -2.9], [5.5, -1.6], [6.5, 0.6], [6.85, 3.6], [6.7, 6.6],
    [6.0, 9.4], [4.7, 11.9], [3.0, 13.6], [1.6, 14.5], [0.01, 14.8],
  ].map(([r, y]) => new Vector2(r, y));
  const body = paint(new LatheGeometry(pts, 10), WHITE);
  // collar: a slightly lighter ring right under the head
  const collar = part(new CylinderGeometry(3.3, 3.9, 1.1, 10), [1.18, 1.18, 1.18], [0, 13.3, 0]);
  return merge([body, collar]);
}

/** Head = skull + blush + smile (skin colour comes from the instance). */
function head() {
  const R = [10.6, 9.7, 10];
  const C = DIM.HEAD_CY;
  const skull = part(new SphereGeometry(1, 14, 10), WHITE, [0, C, 0], [0, 0, 0], R);
  const onFace = (x, y) => {
    const dx = x / R[0], dy = (y - C) / R[1];
    return R[2] * Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
  };
  const parts = [skull];
  for (const s of [-1, 1]) {
    const x = 6.1 * s, y = 5.4;
    parts.push(part(new SphereGeometry(1, 8, 6), [1.0, 0.66, 0.78], [x, y, onFace(x, y) - 0.35], [0, Math.atan2(x, onFace(x, y)), 0], [1.75, 1.05, 0.45]));
  }
  // smile: half a torus, opening up
  const smile = paint(new TorusGeometry(1.15, 0.36, 4, 8, Math.PI), [0.42, 0.2, 0.2]);
  xf(smile, [0, 4.9, onFace(0, 4.9) - 0.15], [0.35, 0, Math.PI]);
  parts.push(smile);
  return merge(parts);
}

/** Eyes, centred on the eye line so a Y scale blinks / closes them. */
function eyes() {
  const parts = [];
  for (const s of [-1, 1]) {
    const x = 3.5 * s;
    parts.push(part(new SphereGeometry(1, 8, 7), 0x231c26, [x, 0, 0], [0, 0.36 * s, 0], [1.25, 1.8, 0.85]));
    parts.push(part(new SphereGeometry(0.48, 6, 4), 0xffffff, [x + 0.45, 0.65, 0.7], [0, 0, 0], [1, 1, 1]));
  }
  return merge(parts);
}

function hair() {
  const R = [10.6, 9.7, 10];
  // cap over the top and back of the head; tilted back so the hairline sits high on the forehead
  // and frames the face down to the eye line at the sides (a bob)
  const cap = new SphereGeometry(1, 13, 8, 0, Math.PI * 2, 0, 1.86);
  paint(cap, WHITE);
  cap.scale(R[0] * 1.05, R[1] * 1.05, R[2] * 1.05);
  cap.rotateX(-0.74);
  cap.translate(0, DIM.HEAD_CY + 0.2, -0.15);
  const parts = [cap];
  // a side-swept fringe and a little tuft on top (ahoge)
  parts.push(part(new SphereGeometry(1, 9, 6), WHITE, [1.6, 13.6, 7.0], [0.62, 0.0, -0.3], [6.0, 1.9, 2.6]));
  parts.push(part(new SphereGeometry(1, 7, 5), WHITE, [-4.6, 13.0, 6.4], [0.62, 0.3, 0.35], [3.0, 1.6, 2.2]));
  parts.push(part(new ConeGeometry(1.3, 5.2, 5), WHITE, [0.6, DIM.HEAD_CY + 10.6, -1.2], [0.5, 0, -0.35]));
  return merge(parts);
}

function arm() {
  // sleeve runs from the shoulder ball all the way to the hand centre, so a stretched arm never shows a gap
  const ball = part(new SphereGeometry(2.35, 8, 6), WHITE, [0, 0, 0]);
  const sleeve = part(new CylinderGeometry(2.25, 1.85, DIM.ARM, 7), WHITE, [0, -DIM.ARM / 2, 0]);
  const cuff = part(new CylinderGeometry(2.15, 2.15, 1.0, 7), [1.2, 1.2, 1.2], [0, -DIM.ARM + 2.6, 0]);
  return merge([ball, sleeve, cuff]);
}

function hand() { return paint(new SphereGeometry(2.5, 10, 8), WHITE); }

function leg() {
  const pants = part(new CylinderGeometry(3.05, 2.75, 9.2, 8), WHITE, [0, -3.6, 0]);
  const [sx, sy, sz] = DIM.SHOE;
  const shoe = part(new SphereGeometry(1, 9, 7), [0.42, 0.38, 0.38], [sx, sy, sz], [0, 0, 0], DIM.SHOE_R);
  return merge([pants, shoe]);
}

/**
 * Sub-agents wear an inverted mirror-polished stainless-steel basin (倒扣的不锈钢盆) over the head:
 * - Wide shallow frustum: mouth diameter 32.0 cu (~1.51× head width), height 10.6 cu (D/H ≈ 3.02),
 *   flat bottom diameter 17.6 cu (55% of mouth diameter).
 * - Straight flared wall at ~34.5° from vertical with a shallow circumferential strengthening step/rib.
 * - Thick outward-curled tubular rolled rim at y = 12.6 cu (sits right above bangs/eyes, clear of face).
 * - Flat exterior bottom (top when inverted) with a very shallow stamped foot-ring, plus full inner
 *   wall so looking under the wide rim shows metallic interior reflections. Origin = neck.
 */
function subHat() {
  // Profile [radius, y] in cu (origin = neck), traced continuously from inner ceiling → inner wall →
  // outward-curled tubular rolled rim → straight flared outer wall with mid-upper strengthening step →
  // crisp bottom corner → flat exterior bottom with shallow foot-ring → top center.
  const profile = [
    // Inner ceiling & inner sloped wall (normals face inward/downward into the basin interior)
    [0.01, 22.35],
    [4.20, 22.35],
    [8.25, 22.35],
    [8.75, 22.02],
    [12.25, 17.00],
    [14.10, 14.10],
    [14.32, 13.48],
    // Outward-curled tubular rolled rim (diameter ~1.50 cu, bottom at y = 12.60, outer max r = 16.00)
    [14.66, 12.88],
    [15.25, 12.60],
    [15.80, 12.88],
    [16.00, 13.38],
    [15.74, 13.86],
    [15.22, 14.08],
    [14.65, 14.15],
    // Lower straight flared outer wall (~34.5° from vertical)
    [13.42, 16.02],
    // Subtle circumferential pressed strengthening step / rib (upper-mid when right-side up)
    [13.52, 16.26],
    [13.34, 16.64],
    [12.92, 16.86],
    // Upper straight flared outer wall (~34.5° from vertical)
    [9.24, 22.22],
    // Rounded corner into the flat bottom (top when inverted)
    [8.82, 22.74],
    [8.22, 23.02],
    // Flat bottom outer border + very shallow foot-ring (0.18 cu) + flat center
    [7.46, 23.04],
    [7.26, 23.20],
    [6.80, 23.20],
    [6.58, 23.00],
    [3.40, 23.00],
    [0.01, 23.00],
  ];
  const pts = profile.map(([r, y]) => new Vector2(r, y));
  const basin = new LatheGeometry(pts, 32);
  // Keep exterior, rolled rim and visible lower inner wall pure white (1,1,1) so the chrome matcap
  // renders at full high-contrast reflection; gently shade only the deep hidden inner cavity.
  const pos = basin.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const ringVerts = 33; // 32 radial segments + seam
  const innerCount = 6; // first 6 profile rings are the inner ceiling + upper inner wall
  for (let i = 0; i < pos.count; i++) {
    const pIdx = i % profile.length;
    let shade = 1.0;
    if (pIdx < innerCount) {
      // Deeper inside the cavity = darker AO, brightening smoothly toward the visible inner mouth
      const t = pIdx / innerCount;
      shade = 0.42 + 0.46 * t;
    }
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade;
  }
  void ringVerts;
  basin.setAttribute("color", new BufferAttribute(col, 3));
  basin.translate(0, 0, -0.1);
  basin.computeVertexNormals();
  basin.computeBoundingSphere();
  return basin;
}

/** Antenna on top of the hat; origin at its foot. */
function subAntenna() {
  const stalk = part(new CylinderGeometry(0.7, 0.85, 8.4, 6), 0x5d6575, [0, 4.2, 0]);
  const ball = part(new SphereGeometry(2.9, 10, 8), 0xff5a5f, [0, 9.6, 0]);
  return merge([stalk, ball]);
}

// ---------------------------------------------------------------- held props (origin = grip)
function hammer() {
  const handle = part(new CylinderGeometry(0.75, 0.9, 12, 6), 0xa86f3e, [0, 3.5, 0]);
  const headG = part(new BoxGeometry(3.8, 3.8, 8.4), 0x8b95a7, [0, 9.0, 0]);
  const band = part(new BoxGeometry(4.0, 4.0, 1.2), 0x5d6575, [0, 9.0, 0]);
  return merge([handle, headG, band]);
}

function book() {
  const parts = [];
  for (const s of [-1, 1]) {
    const cover = paint(new BoxGeometry(6.6, 8.6, 0.7), 0xe0564b);
    cover.translate(3.3 * s, 0, 0.35);
    cover.rotateY(0.38 * s);
    const pages = paint(new BoxGeometry(6.0, 7.9, 1.3), 0xfff6e2);
    pages.translate(3.1 * s, 0, -0.6);
    pages.rotateY(0.38 * s);
    parts.push(cover, pages);
  }
  // a bookmark ribbon
  parts.push(part(new BoxGeometry(0.8, 3.2, 0.3), 0x4c9aff, [0.2, -5.2, -0.4]));
  return merge(parts);
}

function magnifier() {
  const handle = part(new CylinderGeometry(0.85, 1.0, 7, 6), 0x7a4b2a, [0, 1.5, 0]);
  const ring = part(new TorusGeometry(4.3, 0.85, 5, 16), 0xe3b04b, [0, 9.3, 0]);
  const lens = part(new CylinderGeometry(3.9, 3.9, 0.45, 16), 0xbfeaf5, [0, 9.3, 0], [Math.PI / 2, 0, 0]);
  const neck = part(new CylinderGeometry(1.0, 1.0, 1.6, 6), 0xe3b04b, [0, 5.2, 0]);
  return merge([handle, ring, lens, neck]);
}

function box() {
  const b = part(new BoxGeometry(10.5, 8.2, 8.2), 0xc9935a, [0, 0, 0]);
  const tape = part(new BoxGeometry(2.2, 0.25, 8.3), 0xf1dcae, [0, 4.15, 0]);
  const tapeF = part(new BoxGeometry(2.2, 3.2, 0.25), 0xf1dcae, [0, 2.5, 4.15]);
  return merge([b, tape, tapeF]);
}

function flag() {
  const pole = part(new CylinderGeometry(0.55, 0.6, 27, 6), 0xf3efe6, [0, 8.5, 0]);
  const knob = part(new SphereGeometry(1.1, 7, 5), 0xffc83d, [0, 22.6, 0]);
  // two panels at a slight angle so the cloth looks like it is flapping
  const a = paint(new BoxGeometry(5.2, 7.2, 0.45), 0x3ccb7f);
  a.translate(2.6, 0, 0); a.rotateY(0.28); a.translate(0.5, 18.0, 0);
  const b = paint(new BoxGeometry(5.0, 7.2, 0.45), 0x34b871);
  b.translate(2.5, 0, 0); b.rotateY(-0.3);
  b.translate(0.5 + 5.2 * Math.cos(0.28), 18.0, -5.2 * Math.sin(0.28));
  return merge([pole, knob, a, b]);
}

function rod() {
  const stick = part(new CylinderGeometry(0.32, 0.75, 40, 5), 0x4a3426, [0, 14, 0]);
  const grip = part(new CylinderGeometry(0.95, 0.95, 5, 6), 0x2c2f3a, [0, -1.5, 0]);
  const reel = part(new CylinderGeometry(1.4, 1.4, 1.3, 8), 0xb8bfcc, [1.6, 2.2, 0], [0, 0, Math.PI / 2]);
  const tip = part(new SphereGeometry(0.55, 5, 4), 0xff5a5f, [0, DIM.ROD_TIP, 0]);
  return merge([stick, grip, reel, tip]);
}

/** Unit-length fishing line from y=0 down to y=-1 (scaled per instance). */
function line() { return paint(new CylinderGeometry(0.16, 0.16, 1, 3, 1).translate(0, -0.5, 0), 0xf4f4f4); }

function bobber() {
  const top = part(new SphereGeometry(1.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xff5a5f, [0, 0, 0]);
  const bottom = part(new SphereGeometry(1.5, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xffffff, [0, 0, 0]);
  const stem = part(new CylinderGeometry(0.25, 0.25, 1.6, 4), 0xffffff, [0, 2.0, 0]);
  return merge([top, bottom, stem]);
}

// ---------------------------------------------------------------- ground props
// the terminal's user sits on its -Z side; the screen is hinged at the back and leans away,
// so it also shows to a camera looking down from above.
const SCREEN_TILT = 0.42;
function hinge(geo) { return geo.rotateX(SCREEN_TILT).translate(0, 3.4, 3.2); }

function terminal() {
  const base = part(new BoxGeometry(12.6, 3.4, 7.2), 0x3a4152, [0, 1.7, 0]);
  const keys = part(new BoxGeometry(10.6, 0.5, 4.2), 0xcfd5df, [0, 3.55, -1.0]);
  const housing = paint(new BoxGeometry(12.6, 10.4, 1.6), 0x3a4152);
  hinge(housing.translate(0, 5.2, 0.4));
  const lamp = part(new SphereGeometry(0.7, 6, 4), 0xff9f1c, [5.2, 3.6, 2.6]);
  return merge([base, keys, housing, lamp]);
}

/** Screen face: emissive in the material, brightness and flicker come from the instance colour. */
function screen() {
  const bg = paint(new BoxGeometry(10.8, 8.4, 0.3), [0.07, 0.22, 0.16]);
  const parts = [bg.translate(0, 5.3, -0.55)];
  const lines = [[-2.6, 7.6, 5.0], [-1.0, 6.2, 8.2], [-3.2, 4.8, 3.8], [-1.8, 3.4, 6.6], [-3.6, 2.0, 2.2]];
  for (const [x, y, w] of lines) {
    parts.push(part(new BoxGeometry(w, 0.75, 0.2), [0.55, 1.0, 0.75], [x + w / 2 - 1.2, y + 0.3, -0.75]));
  }
  parts.push(part(new BoxGeometry(0.9, 1.0, 0.2), [1.0, 1.0, 1.0], [-3.6 + 2.9, 2.3, -0.75])); // cursor
  // a small glowing ">_" on the back of the lid, so the terminal flickers from every side
  // (seen from behind the lid, +X is on the viewer's right)
  const G = [0.55, 1.0, 0.75], y0 = 5.6, zb = 1.28;
  parts.push(part(new BoxGeometry(1.55, 0.5, 0.2), G, [-1.0, y0 + 0.45, zb], [0, 0, -0.64]));
  parts.push(part(new BoxGeometry(1.55, 0.5, 0.2), G, [-1.0, y0 - 0.45, zb], [0, 0, 0.64]));
  parts.push(part(new BoxGeometry(1.7, 0.45, 0.2), G, [1.0, y0 - 0.9, zb]));
  return merge(parts.map(hinge));
}

function mast() {
  const foot = part(new CylinderGeometry(3.0, 3.6, 1.6, 8), 0x6b7486, [0, 0.8, 0]);
  const pole = part(new CylinderGeometry(0.6, 1.0, DIM.MAST_TOP - 3.2, 6), 0xd9dee8, [0, 1.6 + (DIM.MAST_TOP - 3.2) / 2, 0]);
  const bar1 = part(new BoxGeometry(8.0, 0.6, 0.6), 0xd9dee8, [0, DIM.MAST_TOP - 12, 0]);
  const bar2 = part(new BoxGeometry(5.6, 0.6, 0.6), 0xd9dee8, [0, DIM.MAST_TOP - 7, 0], [0, Math.PI / 2, 0]);
  const top = part(new SphereGeometry(2.2, 8, 6), 0xff5a5f, [0, DIM.MAST_TOP, 0]);
  return merge([foot, pole, bar1, bar2, top]);
}

function ring() { return paint(new TorusGeometry(1, 0.055, 3, 32).rotateX(Math.PI / 2), WHITE); }

function brick() {
  const [w, h, d] = DIM.BRICK;
  return paint(new BoxGeometry(w, h, d).translate(0, h / 2, 0), WHITE);
}


// ---------------------------------------------------------------- M3a props
/** Broom: grip between the hands at the origin, handle up +Y, bristles at the bottom (tip at y = −BROOM_TIP). */
function broom() {
  const handle = part(new CylinderGeometry(0.55, 0.6, 22, 6), 0xc49058, [0, -2, 0]);
  const band = part(new CylinderGeometry(0.95, 0.95, 1.1, 6), 0xb84a3a, [0, -13, 0]);
  const head = paint(new CylinderGeometry(1.4, 3.4, 4.4, 8), 0xe2c56a);
  head.scale(1, 1, 0.42); head.translate(0, -15.6, 0);
  const stripe = paint(new CylinderGeometry(1.75, 2.0, 0.7, 8), 0xb84a3a);
  stripe.scale(1, 1, 0.46); stripe.translate(0, -14.4, 0);
  return merge([handle, band, head, stripe]);
}

/** Watering can: origin = the grip on top of its handle; spout forward (+Z), rose at DIM.CAN_SPOUT. */
function can() {
  const body = part(new CylinderGeometry(3.0, 3.2, 5.4, 12), 0x4fb39a, [0, -5.3, 1.2]);
  const rim = part(new CylinderGeometry(3.15, 3.15, 0.6, 12), 0x3c9a83, [0, -2.7, 1.2]);
  const handle = paint(new TorusGeometry(2.5, 0.45, 5, 10, Math.PI), 0x3c9a83);
  handle.rotateY(Math.PI / 2); handle.translate(0, -2.5, 1.2);
  const spout = paint(new CylinderGeometry(0.45, 0.65, 7.4, 6), 0x4fb39a);
  spout.rotateX(0.95); spout.translate(0, -4.6, 6.6);
  const [rx, ry, rz] = DIM.CAN_SPOUT;
  const rose = part(new CylinderGeometry(1.15, 0.6, 1.1, 8), 0x3c9a83, [rx, ry - 0.3, rz - 0.4], [0.95, 0, 0]);
  return merge([body, rim, handle, spout, rose]);
}

/**
 * A cup (tea, a mug at the tavern): origin = the grip, inside the hand (radius ~2.5); the cup stands
 * clear of the fingers along +Z (centre at z 3.3, so it shows), the handle bridging hand and cup.
 */
function cup() {
  const body = part(new CylinderGeometry(1.25, 1.0, 2.3, 10), 0xf3efe4, [0, 0.5, 3.3]);
  const tea = part(new CylinderGeometry(1.1, 1.1, 0.12, 10), 0x9a6234, [0, 1.62, 3.3]);
  const handle = paint(new TorusGeometry(0.75, 0.24, 4, 8, Math.PI), 0xe2dccd);
  handle.rotateZ(Math.PI / 2); handle.rotateY(Math.PI / 2); handle.translate(0, 0.55, 1.75);
  return merge([body, tea, handle]);
}

/** Whiteboard marker: grip at the origin, tip at y = +3.2. */
function marker() {
  const body = part(new CylinderGeometry(0.6, 0.6, 4.2, 6), 0xf4f4f4, [0, 0.6, 0]);
  const cap = part(new CylinderGeometry(0.7, 0.7, 1.4, 6), 0x2a5bd7, [0, -1.9, 0]);
  const tip = part(new ConeGeometry(0.45, 1.0, 6), 0x2a5bd7, [0, 3.2, 0]);
  return merge([body, cap, tip]);
}

/** One drop of water. */
function drop() { const g = paint(new SphereGeometry(0.6, 6, 4), 0x7cd0ff); g.scale(1, 1.5, 1); return g; }

/** Radio on the ground in front of a sitting person (who is on its −Z side). */
function radio() {
  const body = part(new BoxGeometry(10, 6.4, 5), 0xd9744a, [0, 3.2, 0]);
  const front = part(new BoxGeometry(9.2, 5.6, 0.3), 0xf0e2c4, [0, 3.2, -2.55]);
  const grille = part(new CylinderGeometry(2.1, 2.1, 0.4, 12), 0x6b4a3a, [2.2, 3.2, -2.7], [Math.PI / 2, 0, 0]);
  const dial = part(new CylinderGeometry(1.0, 1.0, 0.9, 8), 0x3b3b44, [-2.6, 4.4, -2.9], [Math.PI / 2, 0, 0]);
  const scale = part(new BoxGeometry(3.2, 1.2, 0.3), 0xffe9a0, [-2.6, 2.1, -2.75]);
  const handleL = part(new BoxGeometry(0.6, 1.6, 0.6), 0x6b4a3a, [-3.6, 7.2, 0]);
  const handleR = part(new BoxGeometry(0.6, 1.6, 0.6), 0x6b4a3a, [3.6, 7.2, 0]);
  const handleT = part(new BoxGeometry(7.8, 0.6, 0.6), 0x6b4a3a, [0, 8.0, 0]);
  // the aerial leans away from the listener (+Z) and out to the side, clear of a bent-down face
  const aerial = part(new CylinderGeometry(0.22, 0.3, 11, 4), 0xc9ced8, [4.2, 6.4 + 5.5 * Math.cos(0.5), 1.6 + 5.5 * Math.sin(0.5)], [0.5, 0, 0]);
  const ball = part(new SphereGeometry(0.6, 6, 4), 0xc9ced8, [4.2, 6.4 + 11 * Math.cos(0.5), 1.6 + 11 * Math.sin(0.5)]);
  return merge([body, front, grille, dial, scale, handleL, handleR, handleT, aerial, ball]);
}

/** The machine's lever: pivot at the origin, the rod up +Y, a red knob on top. */
function lever() {
  const hub = part(new CylinderGeometry(1.0, 1.0, 2.0, 8), 0x3e4554, [0, 0, 0], [0, 0, Math.PI / 2]);
  const rod = part(new CylinderGeometry(0.42, 0.5, 8.5, 6), 0xc9ced8, [0, 4.25, 0]);
  const knob = part(new SphereGeometry(1.3, 8, 6), 0xff5a5f, [0, 8.6, 0]);
  return merge([hub, rod, knob]);
}

/** The desk monitor's lit screen (faces −Z, toward the person): code lines, emissive like the terminal. */
function monitorScreen() {
  const W = 13.2, H = 8.7;
  const parts = [paint(new BoxGeometry(W, H, 0.15), [0.05, 0.12, 0.2])];
  const rows = [[0, 6.5, 0], [0.6, 4.2, 1], [1.2, 5.6, 2], [1.2, 3.0, 0], [0.6, 7.2, 1], [1.8, 4.4, 2], [1.8, 2.6, 0], [0, 3.4, 1], [0.6, 5.0, 2]];
  const cols = [[0.55, 1.0, 0.75], [1.0, 0.78, 0.4], [0.6, 0.8, 1.0]];
  rows.forEach(([ind, w, c], i) => {
    parts.push(part(new BoxGeometry(w, 0.5, 0.1), cols[c], [-W / 2 + 1.0 + ind + w / 2, H / 2 - 1.0 - i * 0.82, -0.12]));
  });
  parts.push(part(new BoxGeometry(0.6, 0.6, 0.1), [1, 1, 1], [-W / 2 + 1.0 + 0.6 + 5.0 + 0.6, H / 2 - 1.0 - 8 * 0.82, -0.12]));
  return merge(parts);
}

/** One marker stroke on the whiteboard: unit length along +X from the origin (scaled per stroke). */
function stroke() { return paint(new BoxGeometry(1, 1.1, 0.25).translate(0.5, 0, 0), WHITE); }

export function buildGeometries() {
  return {
    torso: torso(), head: head(), eyes: eyes(), hair: hair(), arm: arm(), hand: hand(), leg: leg(),
    subHat: subHat(), subAntenna: subAntenna(),
    hammer: hammer(), book: book(), magnifier: magnifier(), box: box(), flag: flag(), rod: rod(),
    line: line(), bobber: bobber(), terminal: terminal(), screen: screen(), mast: mast(), ring: ring(),
    brick: brick(),
    broom: broom(), can: can(), marker: marker(), drop: drop(), radio: radio(), lever: lever(), monitorScreen: monitorScreen(), stroke: stroke(),
    cup: cup(),
  };
}

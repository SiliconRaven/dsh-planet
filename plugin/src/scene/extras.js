/**
 * The extras a player can add to an island (docs/M3b-world.md §4.1 点缀, style.extras), and the parts
 * of them that move. Each builder models in a local frame with the kit (kit.js), y = 0 on the ground.
 *
 *   on land   bigSakura, torii (when no beach is free), flowerfield, snowman, hotspring (steam),
 *             bonfire (flickering), gearTower (turning gears), stoneLantern (lit at night)
 *   at sea    torii in the shallows, a jetty (木栈道 without a pond), a sailboat (bobbing)
 *   pond      a pier (木栈道 on a lake island)
 *   air       a hot-air balloon (bobbing), an airship (circling the island)
 *   windmill  its sails turn (a mover); lighthouse, campfire: props.js
 *
 * MOVER_PARTS: the geometry of each moving part, made once per size table; the engine poses them
 * every frame (movers in index.js).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, IcosahedronGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from "three";
import { MAT, T, TAU, clamp01, lumpy } from "./geo.js";
import { UV } from "./kit.js";
import { crateParts } from "./outpost.js";

const C = (hex) => new Color(hex);
const VERMILION = 0xd9482b, BLACK = 0x2a2530, STONE = 0xc9c3cf, POST = 0x7d5c4a, WOOD = [0xd9ae7a, 0xcb9f6c];

/** 大樱花树: a thick trunk that forks, a wide pink crown of lumps and leaf cards. Returns the crown centre. */
export function bigSakura(kit, cards, rnd, S, groundY, x, z) {
  const ts = S.tree.h / 0.038;
  const trunkH = 0.022 * ts;
  kit.cyl(0.0034 * ts, 0.0056 * ts, trunkH, { y: trunkH / 2 }, 0x6e4a42, 9, MAT.bark, UV.bark, { ink: 0x5a3a34 });
  const cy = trunkH + 0.015 * ts;
  const knots = [[0.002, 0.009, -0.001, 0.016], [0.014, 0.003, 0.006, 0.013], [-0.014, -0.003, 0, 0.012],
  [-0.008, 0.005, -0.013, 0.011], [0.004, -0.003, 0.014, 0.012], [0.021, -0.004, -0.003, 0.008]];
  const bark = 0x704b4c, rose = C(0xce7396), pale = C(0xffe3df);
  for (const [i, [bx, by, bz, r]] of knots.entries()) {
    const x0 = bx * ts * 0.96, z0 = bz * ts, y0 = cy + by * ts;
    const elbow = [x0 * 0.45, trunkH + 0.003 * ts, z0 * 0.46];
    kit.beam([0, trunkH * 0.74, 0], elbow, 0.0036 * ts, bark, MAT.bark, { hull: false });
    kit.beam(elbow, [x0, y0 - r * ts * 0.22, z0], 0.0022 * ts, bark, MAT.bark, { hull: false });
    const g = lumpy(rnd, r * ts, 1, 8, 0.18);
    g.scale(1, 0.73, 1); g.translate(x0, y0, z0);
    kit.part(g, (px, py, pz, o) => o.copy(rose).lerp(pale, clamp01(0.40 + (py - y0) / (1.6 * r * ts))), MAT.leaf, null, { ink: 0xab6680, w: 0.66 });
    // Small sprays break up the outline of each bough. The overview retains just the broad crown masses.
    if (cards) for (let j = 0; j < 5; j++) {
      const a = i + j * TAU / 5, budR = r * ts * (0.34 + 0.066 * (j % 3));
      const bx = x0 + Math.sin(a) * r * ts * 0.63, bz = z0 + Math.cos(a) * r * ts * 0.65;
      const by = y0 + (j % 2 ? 0.24 : -0.18) * r * ts;
      const spray = lumpy(rnd, budR, 1, 7, 0.27);
      spray.scale(1.02, 0.71, 1); spray.translate(bx, by, bz);
      kit.part(spray, (px, py, pz, o) => o.copy(rose).lerp(pale, clamp01(0.53 + (py - by) / (1.5 * budR))), MAT.leaf, null, { hull: false });
    }
    if (cards) for (let j = 0; j < 22; j++) {
      const a = j * 2.39996 + i, dy = rnd() * 1.5 - 0.62, flat = Math.sqrt(1 - dy * dy), d = [Math.cos(a) * flat, dy, Math.sin(a) * flat];
      const px = x0 + d[0] * r * ts * 0.97, py = y0 + d[1] * r * ts * 0.70, pz = z0 + d[2] * r * ts * 0.97;
      cards.push({
        p: [x + px, groundY + py, z + pz], size: (0.0074 + rnd() * 0.0030) * ts, d, roll: rnd() * TAU,
        col: rose.clone().lerp(pale, 0.48 + rnd() * 0.48), centre: [x + x0, groundY + y0, z + z0]
      });
    }
  }
  return [0, cy, 0];
}

/** 鸟居: two vermilion pillars from `bottom` up, the black-capped kasagi, the nuki, a plaque. */
export function torii(kit, S, bottom = 0) {
  const H = S.person * 1.95, W = 0.046, pr = 0.0022;
  for (const s of [-1, 1]) {
    kit.cyl(pr, pr * 1.12, H - bottom, { x: s * W * 0.36, y: (H + bottom) / 2 }, VERMILION, 10, MAT.plain, null, { ink: 0x8a2a1a });
    kit.cyl(pr * 1.5, pr * 1.6, 0.003, { x: s * W * 0.36, y: Math.max(bottom, 0) + 0.0015 }, BLACK, 10, MAT.plain, null, { hull: false });
  }
  kit.box(W * 0.9, 0.0034, 0.0042, { y: H * 0.78 }, VERMILION, MAT.plain, null, { ink: 0x8a2a1a });
  // A single swept ridge: four longitudinal sections share each joint from foot to cap.
  const ridge = (width, y, h, depth, bend, col) => {
    const pos = [], idx = [], n = 8;
    for (let i = 0; i <= n; i++) {
      const u = i * 2 / n - 1, x = u * width / 2, lift = bend * u * u;
      pos.push(x, y + lift, -depth / 2, x, y + lift, depth / 2, x, y + h + lift, depth / 2, x, y + h + lift, -depth / 2);
      if (i === n) break;
      for (let j = 0; j < 4; j++) {
        const a = i * 4 + j, b = i * 4 + (j + 1) % 4;
        idx.push(a, a + 4, b, b, a + 4, b + 4);
      }
    }
    idx.push(0, 1, 2, 0, 2, 3, n * 4, n * 4 + 2, n * 4 + 1, n * 4, n * 4 + 3, n * 4 + 2);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); geo.setIndex(idx); geo.computeVertexNormals();
    kit.part(geo, col, MAT.plain, null, { hull: false });
  };
  ridge(W * 1.26, H - 0.0005, 0.004, 0.0061, 0.0032, VERMILION);
  ridge(W * 1.32, H + 0.0033, 0.0023, 0.0072, 0.0031, BLACK);
  for (const side of [-1, 1]) {
    kit.box(pr * 3.4, 0.0018, 0.0063, { x: side * W * 0.36, y: H - 0.001 }, 0x7a3531, MAT.wood, UV.wood, { hull: false });
    kit.cyl(pr * 1.18, pr * 1.23, 0.0020, { x: side * W * 0.36, y: H * 0.72 }, 0x8e3327, 10, MAT.plain, null, { hull: false });
  }
  // The hanging rope sags between the posts; folded paper hangs from it.
  const rope = t => [W * t * 0.70, H * (0.738 + 0.12 * t * t), 0.0024];
  for (let i = 0; i < 6; i++) kit.beam(rope(i / 6 - 0.5), rope((i + 1) / 6 - 0.5), 0.0008, 0xcfaf73, MAT.wood, { hull: false });
  for (const t of [-0.32, -0.11, 0.11, 0.32]) {
    const [x, y, z] = rope(t);
    kit.box(0.0013, 0.0027, 0.0004, { x, y: y - 0.0012, z, rz: -0.34 }, 0xf8eed9, MAT.plain, null, { hull: false });
    kit.box(0.0013, 0.0026, 0.0004, { x: x - 0.0001, y: y - 0.0030, z: z + 0.0002, rz: 0.37 }, 0xf8eed9, MAT.plain, null, { hull: false });
  }
  kit.box(0.0026, H * 0.2, 0.0032, { y: H * 0.89 }, VERMILION, MAT.plain, null, { hull: false });
  kit.box(0.0075, 0.009, 0.0012, { y: H * 0.89, z: 0.0018 }, BLACK, MAT.plain, null, { hull: false });
  kit.box(0.0058, 0.007, 0.0008, { y: H * 0.89, z: 0.0026 }, 0xf2c45c, MAT.plain, null, { hull: false });
}

/** Tapered round timber, pipe or rope between two points in an item's local frame. */
function roundRod(kit, from, to, base, tip, col, mat = MAT.wood, sides = 8) {
  const [dx, dy, dz] = to.map((v, i) => v - from[i]), len = Math.hypot(dx, dy, dz);
  kit.cyl(tip, base, len, {
    x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, z: (from[2] + to[2]) / 2,
    rx: Math.acos(Math.max(-1, Math.min(1, dy / len))), yaw: Math.atan2(dx, dz)
  }, col, sides, mat, mat === MAT.bark ? UV.bark : UV.wood, { hull: false });
}

/** A folded radial corolla. Petal tips fan away from a distinct, recessed seed head. */
function sunflower(kit, x, y, z, r, turn) {
  const petals = [];
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12;
    const point = (angle, rad, depth) => [Math.cos(angle) * rad, Math.sin(angle) * rad, depth];
    const root = point(a, 0.36 * r, 0), left = point(a - 0.18, 0.69 * r, 0.11 * r), tip = point(a, r, 0.19 * r), right = point(a + 0.18, 0.69 * r, 0.11 * r);
    for (const triangle of [[root, left, tip], [root, tip, right]]) petals.push(...triangle.flat(), ...triangle.slice().reverse().flat());
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(petals), 3));
  kit.part(T(g, { x, y, z, rx: -0.32, yaw: turn }), 0xf7bc47, MAT.leaf, null, { hull: false });
  kit.cyl(r * 0.40, r * 0.43, r * 0.19, { x, y, z, rx: Math.PI / 2 - 0.32, yaw: turn }, 0x83553b, 10, MAT.plain, null, { hull: false });
}

/** 花田: two timber seedbeds with a stepping path, cut flowers, a scarecrow and a watering can. */
export function flowerfield(kit, rnd, S, w, d) {
  const bedW = w * 0.435, bedD = d * 0.95, lift = 0.0026, leaf = 0x527d4e;
  for (const sign of [-1, 1]) {
    const cx = sign * w * 0.271;
    kit.box(bedW, lift, bedD, { x: cx, y: lift / 2 }, 0x785647, MAT.soil, UV.wall, { hull: false });
    for (const side of [-1, 1]) {
      kit.box(bedW + 0.0011, 0.0036, 0.00135, { x: cx, y: 0.0018, z: side * bedD / 2 }, 0xb78c5f, MAT.wood, UV.woodAlong, { hull: false });
      kit.box(0.00145, 0.0036, bedD, { x: cx + side * bedW / 2, y: 0.0018 }, 0xa77953, MAT.wood, UV.wood, { hull: false });
    }
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) kit.box(0.0021, 0.0046, 0.0021, { x: cx + ex * bedW / 2, y: 0.0023, z: ez * bedD / 2 }, POST, MAT.wood, null, { hull: false });
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const x = cx + (col - 1) * bedW * 0.27 + (rnd() - 0.5) * 0.0008, z = (row - 1) * bedD * 0.33 + (rnd() - 0.5) * 0.0012;
      const tall = sign < 0 && row !== 2, lavender = sign > 0 && row !== 2;
      const h = (tall ? 0.015 : lavender ? 0.0092 : 0.0062) * (0.85 + rnd() * 0.28);
      const tilt = (rnd() - 0.5) * 0.002, stemTop = [x + tilt, lift + h, z];
      roundRod(kit, [x, lift, z], stemTop, 0.00053, tall ? 0.00046 : 0.00029, leaf, MAT.wood, 5);
      for (const hand of [-1, 1]) {
        const ly = lift + h * (hand > 0 ? 0.38 : 0.56);
        const blade = new SphereGeometry(1, 5, 3);
        kit.part(T(blade, { x: x + hand * 0.0012, y: ly, z, rz: -hand * 0.84, sx: 0.0009, sy: tall ? 0.003 : 0.0021, sz: 0.00045 }), leaf, MAT.leaf, null, { hull: false });
      }
      if (tall) sunflower(kit, x + tilt, lift + h, z, Math.min(bedW * 0.148, 0.00365) * (0.91 + rnd() * 0.1), (rnd() - 0.5) * 0.85);
      else if (lavender) {
        for (let j = 0; j < 4; j++) kit.part(T(new IcosahedronGeometry(0.00135 - j * 0.00016, 0), { x: x + tilt, y: lift + h + j * 0.00115, z, sy: 0.9 }),
          j < 2 ? 0x80649f : 0xb294bf, MAT.leaf, null, { hull: false });
      } else {
        const colr = col % 2 ? 0xe58985 : 0xcd575e;
        for (let j = 0; j < 3; j++) {
          const a = j * TAU / 3;
          kit.part(T(new SphereGeometry(1, 6, 4), {
            x: x + tilt + Math.sin(a) * 0.00093, y: lift + h + 0.00092, z: z + Math.cos(a) * 0.00093,
            rx: 0.23, yaw: a, sx: 0.00122, sy: 0.00215, sz: 0.00082
          }), colr, MAT.leaf, null, { hull: false });
        }
      }
    }
  }
  for (let i = 0; i < 5; i++) kit.box(w * 0.083, 0.00082, d * 0.13, { y: 0.00041, z: (i - 2) * d * 0.193, yaw: (i % 2 - 0.5) * 0.18 }, 0xc6b29b, MAT.stone, UV.stone, { hull: false });
  const sx = -w * 0.36, sz = -d * 0.45;
  kit.cyl(0.00065, 0.0009, 0.021, { x: sx, y: 0.012, z: sz }, POST, 6, MAT.wood, UV.wood, { hull: false });
  kit.box(0.0105, 0.0012, 0.0012, { x: sx, y: 0.0185, z: sz, rz: 0.12 }, POST, MAT.wood, null, { hull: false });
  kit.cyl(0.0017, 0.0031, 0.0058, { x: sx, y: 0.0168, z: sz }, 0x55898a, 6, MAT.wall, UV.wall, { hull: false });
  kit.cyl(0.00205, 0.00195, 0.0039, { x: sx, y: 0.022, z: sz }, 0xe0b777, 9, MAT.plain, null, { hull: false });
  kit.cyl(0.004, 0.0042, 0.0007, { x: sx, y: 0.0236, z: sz, rz: 0.12 }, 0xb99050, 10, MAT.wood, null, { hull: false });
  kit.cone(0.0027, 0.0028, { x: sx, y: 0.0251, z: sz }, 0xcda35d, 10, MAT.plain, null, { hull: false });
  const cx = w / 2 + 0.0024, cz = d / 2 - 0.0006;
  kit.cyl(0.0023, 0.00265, 0.0047, { x: cx, y: 0.00235, z: cz }, 0x54888a, 9, MAT.plain, null, { hull: false });
  roundRod(kit, [cx + 0.0017, 0.0026, cz], [cx + 0.0060, 0.0059, cz], 0.00095, 0.00058, 0x537779, MAT.plain);
  const handle = new TorusGeometry(0.00185, 0.00044, 4, 12);
  kit.part(T(handle, { x: cx - 0.0023, y: 0.0036, z: cz }), 0xb9a46f, MAT.plain, null, { hull: false });
}

/** 雪人: a waving snow courier in an enamel pail and a long striped wool scarf. */
export function snowman(kit, rnd, S) {
  const m = S.person / 36, frost = 0xf2f6f7, red = 0xb84342, teal = 0x396d74, cuff = 0xe5bb84;
  const ball = (x, y, z, rx, ry, rz, col) => {
    const g = new SphereGeometry(1, 12, 7);
    kit.part(T(g, { x: x * m, y: y * m, z: z * m, sx: rx * m, sy: ry * m, sz: rz * m }), col, MAT.plain, null, { hull: false });
  };
  const peg = (from, to, r, color) => roundRod(kit, from.map(n => n * m), to.map(n => n * m), r * m, r * 0.76 * m, color, MAT.bark, 6);
  // The packed snow under the middle ball spreads into a low bank with two boot prints.
  ball(-0.5, 1.0, -0.35, 8.8, 1.8, 6.9, 0xdbe8ed);
  ball(-0.35, 6.0, 0, 6.45, 6.05, 6.1, frost);
  ball(0.30, 14.7, 0, 5.35, 4.95, 4.9, 0xf9f9f5);
  ball(-0.36, 22.2, 0.35, 4.45, 4.25, 4.25, frost);
  for (const [x, y] of [[-1.91, 22.95], [1.08, 23.1]]) ball(x, y, 4.18, 0.61, 0.68, 0.47, 0x443d39);
  kit.cone(1.07 * m, 4.75 * m, { x: -0.55 * m, y: 22.04 * m, z: 6.3 * m, rx: 1.42, yaw: -0.17 }, 0xe98b46, 7, MAT.plain, null, { hull: false });
  for (const [x, y, z] of [[-1.55, 21, 4.24], [-0.57, 20.62, 4.21], [0.4, 20.74, 4.18]]) ball(x, y, z, 0.28, 0.29, 0.32, 0x66554a);
  for (const [y, z] of [[12.2, 4.18], [14.7, 4.91], [17.0, 4.37]]) ball(0.30, y, z, 0.68, 0.68, 0.40, 0x564639);
  // Two mittens on forked twigs, one lifted high beside the tilted hat.
  for (const [shoulder, elbow, wrist] of [[[4.5, 15.8, 0], [8.3, 17.1, 0.5], [10.7, 22.1, 0.7]], [[-4.3, 15.5, 0], [-7.8, 15.8, 0.3], [-11.1, 13.7, 1.0]]]) {
    peg(shoulder, elbow, 0.82, POST); peg(elbow, wrist, 0.68, POST);
    peg(elbow, [elbow[0] * 1.13, elbow[1] + 2.0, elbow[2] - 0.4], 0.40, POST);
    const [x, y, z] = wrist;
    ball(x, y + 1.0, z, 1.72, 2.04, 1.48, teal);
    ball(x - 0.95, y + 0.50, z + 0.62, 1.0, 1.12, 0.86, teal);
    kit.cyl(1.45 * m, 1.3 * m, 1.08 * m, { x: x * m, y: (y - 0.65) * m, z: z * m }, cuff, 8, MAT.plain, null, { hull: false });
  }
  const collar = new TorusGeometry(3.62 * m, 1.02 * m, 6, 15);
  kit.part(T(collar, { x: -0.1 * m, y: 18.7 * m, z: 0.25 * m, rx: Math.PI / 2, rz: 0.05 }), red, MAT.plain, null, { hull: false });
  const scarf = (x, y, z, w, h, tilt) => {
    kit.box(w * m, h * m, 1.05 * m, { x: x * m, y: y * m, z: z * m, rz: tilt }, red, MAT.wall, UV.wall, { hull: false });
    for (const f of [-0.31, -0.13]) kit.box(w * m, 0.56 * m, 0.31 * m, { x: (x - Math.sin(tilt) * h * f) * m, y: (y + Math.cos(tilt) * h * f) * m, z: (z + 0.59) * m, rz: tilt }, cuff, MAT.plain, null, { hull: false });
  };
  scarf(2.75, 15.7, 4.15, 2.35, 7.1, 0.19);
  scarf(3.82, 12.0, 3.66, 2.05, 5.5, 0.43);
  // The upturned bucket is narrower at the crown. Its swinging wire handle lies against the side.
  kit.cyl(3.28 * m, 4.85 * m, 5.4 * m, { x: -0.85 * m, y: 27.9 * m, z: 0.32 * m, rz: 0.19 }, teal, 12, MAT.plain, null, { hull: false });
  kit.cyl(4.95 * m, 4.95 * m, 0.72 * m, { x: -0.39 * m, y: 25.35 * m, z: 0.32 * m, rz: 0.19 }, 0x8cacaa, 12, MAT.plain, null, { hull: false });
  kit.cyl(3.45 * m, 3.45 * m, 0.58 * m, { x: -1.37 * m, y: 30.6 * m, z: 0.32 * m, rz: 0.19 }, 0x75989a, 12, MAT.plain, null, { hull: false });
  const wire = new TorusGeometry(3.8 * m, 0.24 * m, 4, 12, Math.PI);
  kit.part(T(wire, { x: -0.15 * m, y: 27.7 * m, z: 1.6 * m, rz: Math.PI + 0.16, rx: 0.54 }), 0xb59662, MAT.plain, null, { hull: false });
}

/** 温泉: an outdoor bath cut into a rock shelf, with a cedar deck and a woven bamboo windbreak. */
export function hotspring(kit, rnd, S, R = 0.019) {
  const n = 24, wood = 0xb28761, dark = 0x785c47, bamboo = 0x9d9c67;
  const box = (w, h, d, x, y, z, c, mat = MAT.wood) => kit.box(w * R, h * R, d * R, { x: x * R, y: y * R, z: z * R }, c, mat, mat === MAT.stone ? UV.stone : UV.wood, { hull: false });
  // A shallower, lighter perimeter follows the same irregular contour as the shore stones.
  const bank = a => {
    const v = 1 + 0.065 * Math.cos(3 * a + 0.5) + 0.036 * Math.sin(5 * a);
    return [0.04 + 0.98 * v * Math.cos(a), 0.87 * v * Math.sin(a)];
  };
  const pos = [0.04 * R, 0.072 * R, 0], idx = [], colors = [], deep = C(0x63b5b1), shelf = C(0xa7d9c7);
  colors.push(deep.r, deep.g, deep.b);
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
    const [x, z] = bank(i * TAU / n), f = ring ? 1 : 0.64, col = ring ? shelf : deep;
    pos.push((0.04 + (x - 0.04) * f) * R, 0.072 * R, z * f * R); colors.push(col.r, col.g, col.b);
    const k = 1 + i, j = 1 + (i + 1) % n;
    if (ring === 0) idx.push(0, j, k); else idx.push(k, j, k + n, j, j + n, k + n);
  }
  // Skirt down to the rock bed so no water edge hangs over the ground between stones.
  for (let i = 0; i < n; i++) {
    const [x, z] = bank(i * TAU / n);
    pos.push(x * R, -0.015 * R, z * R); colors.push(shelf.r * 0.75, shelf.g * 0.75, shelf.b * 0.75);
    const a = 1 + n + i, b = 1 + n + (i + 1) % n;
    idx.push(a, b, b + n, a, b + n, a + n);
  }
  const pool = new BufferGeometry();
  pool.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); pool.setIndex(idx);
  kit.part(pool, 0x78c5bf, MAT.plain, null, { hull: false }).setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  const stoneUnit = Math.max(0.015, Math.min(0.022, R));
  const rocks = Math.max(9, Math.round(17 * R / stoneUnit));
  for (let i = 0; i < rocks; i++) {
    const a = i * TAU / rocks, [x, z] = bank(a), rear = z < -0.34;
    const size = stoneUnit * (0.19 + rnd() * 0.075) * (rear ? 1.22 : 1);
    const g = lumpy(rnd, size, 1, 6, 0.29);
    g.scale(rear ? 1.24 : 1.10, rear ? 0.85 : 0.54, 0.89);
    T(g, { x: x * R, y: rear ? size * 0.42 : size * 0.26, z: z * R, yaw: -a });
    kit.part(g, rear ? 0x787e78 : i % 3 === 0 ? 0xa6a69b : 0x91958f, MAT.boulder, null, { hull: false });
    if (rear && i % 2 === 0) {
      const lichen = lumpy(rnd, size * 0.66, 0, 5, 0.22);
      kit.part(T(lichen, { x: x * R, y: size * 1.04, z: z * R, sy: 0.24 }), 0x98a37c, MAT.leaf, null, { hull: false });
    }
  }
  // A screen raised off the wet rock, lashed to two posts. Its alternating rails show on both sides.
  for (const x of [-1.19, 0.42]) {
    kit.cyl(R * 0.058, R * 0.065, R * 1.05, { x: x * R, y: R * 0.525, z: -R * 1.02 }, dark, 8, MAT.wood, UV.bark, { hull: false });
    box(0.23, 0.20, 0.23, x, 0.10, -1.02, 0x7d8580, MAT.stone);
  }
  for (let i = 0; i < 13; i++) {
    const x = -1.11 + i * 0.121, top = 0.92 + 0.05 * Math.sin(i * 0.73);
    kit.cyl(R * 0.050, R * 0.055, (top - 0.14) * R, { x: x * R, y: (top + 0.14) * R / 2, z: -R * 1.02 }, i % 3 === 0 ? 0xb3a773 : bamboo, 7, MAT.wood, UV.bark, { hull: false });
  }
  for (const y of [0.23, 0.73]) for (const face of [-1, 1]) box(1.68, 0.064, 0.041, -0.39, y, -1.02 + face * 0.052, dark);
  box(1.78, 0.081, 0.17, -0.385, 1.05, -1.02, wood);
  // A plank landing on sleepers, one shallow step into the bath.
  const deckEdge = -1 - 0.0082 / R, deckInner = -0.74;
  for (const x of [deckEdge + 0.07, deckInner - 0.08]) box(0.09, 0.15, 1.28, x, 0.075, -0.03, dark);
  for (let i = 0; i < 7; i++)box(deckInner - deckEdge, 0.083, 0.184, (deckEdge + deckInner) / 2, 0.186, -0.62 + i * 0.198, i % 2 ? wood : 0xc4986d);
  box(0.25, 0.081, 0.54, -0.64, 0.109, 0.22, 0x9f8067);
  const bx = -1.08 * R, bz = -0.30 * R;
  const pail = new LatheGeometry([[0.001, 0], [0.138, 0], [0.169, 0.28], [0.147, 0.28], [0.139, 0.19]].map(([r, y]) => new Vector2(r * R, y * R)), 10);
  kit.part(T(pail, { x: bx, y: 0.228 * R, z: bz }), wood, MAT.wood, UV.bark, { hull: false });
  const bucketHandle = new TorusGeometry(0.153 * R, 0.016 * R, 4, 12, Math.PI);
  kit.part(T(bucketHandle, { x: bx, y: 0.472 * R, z: bz, rx: 0.35 }), dark, MAT.plain, null, { hull: false });
  for (const y of [0.265, 0.448]) kit.cyl(0.165 * R, 0.157 * R, 0.028 * R, { x: bx, y: y * R, z: bz }, 0x61615b, 10, MAT.plain, null, { hull: false });
  kit.cyl(0.140 * R, 0.140 * R, 0.014 * R, { x: bx, y: 0.440 * R, z: bz }, 0x537d73, 10, MAT.plain, null, { hull: false });
  const spout = [0.57 * R, 0.65 * R, -0.53 * R], mouth = [0.43 * R, 0.59 * R, -0.26 * R];
  roundRod(kit, [spout[0], 0, spout[2]], spout, 0.064 * R, 0.062 * R, bamboo, MAT.wood);
  roundRod(kit, spout, mouth, 0.082 * R, 0.08 * R, 0xb6a675, MAT.wood);
  roundRod(kit, mouth, [mouth[0], 0.076 * R, mouth[2]], 0.029 * R, 0.018 * R, 0xe1efdd, MAT.plain, 6);
  for (const r of [0.16, 0.29]) {
    const ripple = new TorusGeometry(r * R, 0.012 * R, 3, 16, Math.PI * 1.65);
    kit.part(T(ripple, { x: mouth[0], y: 0.086 * R, z: mouth[2], rx: Math.PI / 2 }), 0xd0e6d8, MAT.plain, null, { hull: false });
  }
  for (const [x, z, r] of [[-0.87, 0.85, 0.19], [-0.76, 1 + 0.0035 / R, 0.19]]) {
    const step = lumpy(rnd, r * stoneUnit, 0, 5, 0.15);
    kit.part(T(step, { x: x * R, y: 0.033 * R, z: z * R, sx: 1.23, sy: 0.31 }), 0x92998c, MAT.boulder, null, { hull: false });
  }
  const lx = 1 + 0.005 / R, lz = 0.33;
  box(0.35, 0.12, 0.35, lx, 0.06, lz, 0x7d8580, MAT.stone);
  box(0.10, 0.70, 0.10, lx, 0.45, lz, dark);
  box(0.32, 0.07, 0.30, lx, 0.78, lz, dark);
  kit.glow(R * 0.235, R * 0.28, R * 0.225, { x: lx * R, y: 0.945 * R, z: lz * R }, 0xe9af65, 4);
  for (const side of [-1, 1]) box(0.035, 0.30, 0.25, lx + side * 0.123, 0.94, lz, dark);
  kit.cone(0.255 * R, 0.17 * R, { x: lx * R, y: 1.16 * R, z: lz * R, yaw: Math.PI / 4 }, 0x566467, 4, MAT.plain, null, { hull: false });
  return [[R * 0.25, 0.002, -R * 0.2], [-R * 0.3, 0.002, R * 0.25]];
}

/** 篝火: a field kitchen with a weather fly, stacked firewood and a kettle on a swing arm. */
export function bonfire(kit, rnd) {
  const bark = 0x765140, iron = 0x464b50, brass = 0xb58b55;
  // The sloping ochre fly shelters the wood rack. The hearth and kettle are in the open.
  const posts = [[-0.021, 0.028, -0.021], [0.021, 0.027, -0.021], [-0.0205, 0.0200, -0.008], [0.0205, 0.0226, -0.008]];
  for (const [x, y, z] of posts) roundRod(kit, [x, 0, z], [x, y + 0.0012, z], 0.00095, 0.00078, bark, MAT.bark);
  roundRod(kit, posts[2], posts[3], 0.00081, 0.00074, bark, MAT.bark);
  const sections = [[-0.0231, 0.0283, -0.022, 0.0202, -0.007], [-0.009, 0.0270, -0.0226, 0.0192, -0.0064],
  [0.004, 0.0264, -0.0224, 0.0200, -0.0064], [0.0233, 0.0273, -0.022, 0.0228, -0.007]];
  for (let i = 0; i < sections.length - 1; i++) {
    const [x, h1, z1, h2, z2] = sections[i], [xx, hh1, zz1, hh2, zz2] = sections[i + 1];
    fabric(kit, [[x, h1, z1], [xx, hh1, zz1], [xx, hh2, zz2], [x, h2, z2]], i === 1 ? 0xca8b57 : 0xe6b67c);
    fabric(kit, [[x, h2, z2], [xx, hh2, zz2], [xx, hh2 - 0.0017, zz2 + 0.0003], [x, h2 - 0.0017, z2 + 0.0003]], 0x855b43);
  }
  for (const x of [-0.012, 0.011]) kit.box(0.0026, 0.0022, 0.010, { x, y: 0.0011, z: -0.015 }, bark, MAT.wood, UV.wood, { hull: false });
  for (let row = 0; row < 2; row++)for (let j = 0; j < 3 - row; j++) {
    const z = -0.019 + j * 0.0034 + row * 0.0017, y = 0.0037 + row * 0.0026;
    roundRod(kit, [-0.014, y, z], [0.013, y, z + 0.00045], 0.00165, 0.0015, j % 2 ? bark : 0x987256, MAT.bark);
  }
  const fz = 0.0037;
  kit.cyl(0.0105, 0.0115, 0.0017, { y: 0.00085, z: fz }, 0x514139, 12, MAT.soil, UV.wood, { hull: false });
  for (let i = 0; i < 11; i++) {
    const a = i * TAU / 11, sz = 0.0028 + rnd() * 0.0011;
    const g = lumpy(rnd, sz, 0, 5, 0.30);
    kit.part(T(g, { x: Math.sin(a) * 0.0102, y: sz * 0.43, z: fz + Math.cos(a) * 0.0102, sx: 1.22, sy: 0.76, yaw: a }), i % 3 ? 0x93877e : 0xc0aa92, MAT.boulder, null, { hull: false });
    if (i % 2 === 0) kit.glassGeo(new IcosahedronGeometry(0.00155, 0), { x: Math.sin(a) * 0.0061, y: 0.0021, z: fz + Math.cos(a) * 0.0061, sy: 0.64 }, 0xe76639, 4);
  }
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    roundRod(kit, [Math.sin(a) * 0.0063, 0.0027, fz + Math.cos(a) * 0.0063], [Math.sin(a + 0.6) * 0.0015, 0.0112, fz + Math.cos(a + 0.6) * 0.0015],
      0.0017, 0.00135, i % 2 ? bark : 0x4e3730, MAT.bark);
  }
  for (const [x, z, rad, h, tilt] of [[0, 0, 0.0044, 0.018, -0.08], [-0.003, 0.001, 0.0026, 0.011, 0.27], [0.003, 0, 0.0024, 0.014, -0.22]]) {
    const g = new LatheGeometry([[0, 0], [rad, 0.002], [rad * 0.72, h * 0.51], [rad * 0.28, h * 0.80], [0, h]].map(([r, y]) => new Vector2(r, y)), 7);
    const positions = g.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const t = positions.getY(i) / h;
      positions.setX(i, positions.getX(i) + rad * (1.8 * t * t - 0.65 * Math.sin(Math.PI * t)));
    }
    kit.glassGeo(g, { x, y: 0.002, z: z + fz, rz: tilt }, x ? 0xf49334 : 0xffab49, 3);
  }
  // A braced gallows carries the kettle beside the flames.
  const pole = [-0.0142, 0.0278, 0.0052], hook = [-0.0038, 0.0278, 0.0060];
  roundRod(kit, [pole[0], 0, pole[2]], pole, 0.0014, 0.00113, bark, MAT.bark);
  roundRod(kit, pole, hook, 0.0010, 0.00083, bark, MAT.bark);
  roundRod(kit, [pole[0], 0.018, pole[2]], [-0.007, 0.0278, 0.0058], 0.00067, 0.00058, bark);
  roundRod(kit, hook, [hook[0], 0.0212, hook[2]], 0.00032, 0.00032, iron, MAT.plain, 5);
  const pot = new LatheGeometry([[0, 0], [0.0034, 0.0007], [0.0041, 0.0033], [0.0034, 0.0052], [0.0029, 0.0054], [0.0029, 0.0046]].map(([r, y]) => new Vector2(r, y)), 12);
  kit.part(T(pot, { x: hook[0], y: 0.0131, z: hook[2] }), iron, MAT.plain, null, { hull: false });
  kit.cyl(0.0012, 0.0032, 0.00085, { x: hook[0], y: 0.0187, z: hook[2] }, 0xb59060, 10, MAT.plain, null, { hull: false });
  kit.cyl(0.00055, 0.00055, 0.00072, { x: hook[0], y: 0.0194, z: hook[2] }, iron, 7, MAT.plain, null, { hull: false });
  roundRod(kit, [hook[0] + 0.0026, 0.0153, hook[2]], [hook[0] + 0.0050, 0.0184, hook[2]], 0.0014, 0.00074, iron, MAT.plain);
  const bail = new TorusGeometry(0.0034, 0.00038, 4, 12, Math.PI);
  kit.part(T(bail, { x: hook[0], y: 0.018, z: hook[2] }), brass, MAT.plain, null, { hull: false });
  for (const [a, x, z] of [[0.14, 0.017, 0.008], [-1.29, -0.009, 0.0183]]) {
    const dx = Math.sin(a) * 0.0085, dz = Math.cos(a) * 0.0085;
    roundRod(kit, [x - dx, 0.0026, z - dz], [x + dx, 0.0026, z + dz], 0.0026, 0.0027, 0x976d4e, MAT.bark);
    kit.box(0.0042, 0.0010, 0.0168, { x, y: 0.0049, z, yaw: a }, 0xce9f71, MAT.wood, UV.wood, { hull: false });
  }
  return [0, 0.009, 0];
}

/** 石灯笼: a stone lantern; its light box glows at night. Returns the light. */
export function stoneLantern(kit, S) {
  const k = S.person / 0.036;
  kit.box(0.0078 * k, 0.0022 * k, 0.0078 * k, { y: 0.0011 * k }, STONE, MAT.stone, UV.stone, { ink: 0x8a84a8, w: 0.7 });
  kit.cyl(0.0018 * k, 0.0022 * k, 0.012 * k, { y: 0.0082 * k }, STONE, 6, MAT.stone, UV.stone, { ink: 0x8a84a8, w: 0.7 });
  kit.box(0.0084 * k, 0.0016 * k, 0.0084 * k, { y: 0.0148 * k }, STONE, MAT.stone, UV.stone, { hull: false });
  kit.glow(0.0056 * k, 0.0056 * k, 0.0056 * k, { y: 0.0186 * k }, 0xf6dc94, 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0012 * k, 0.0056 * k, 0.0012 * k, { x: sx * 0.0029 * k, y: 0.0186 * k, z: sz * 0.0029 * k }, STONE, MAT.stone, null, { hull: false });
  // Tiered stone kasa with a curled drip edge and a lotus-bud finial.
  const profile = [[0.0078, 0.0219], [0.00765, 0.0233], [0.0054, 0.0238], [0.0032, 0.0255], [0.0018, 0.0262]];
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
    kit.cyl(r1 * k, r0 * k, (y1 - y0) * k, { y: (y1 + y0) * k / 2, yaw: Math.PI / 4 }, i === 1 ? 0x8e8995 : STONE, 4, MAT.stone, UV.stone, { hull: false });
  }
  kit.cyl(0.0022 * k, 0.0014 * k, 0.0015 * k, { y: 0.0269 * k }, STONE, 8, MAT.stone, UV.stone, { hull: false });
  kit.cone(0.0022 * k, 0.0033 * k, { y: 0.029 * k }, 0xb3adb9, 8, MAT.stone, UV.stone, { hull: false });
  for (const s of [-1, 1]) {
    kit.box(0.0065 * k, 0.0007 * k, 0.00065 * k, { y: 0.0186 * k, z: s * 0.0032 * k }, STONE, MAT.stone, UV.stone, { hull: false });
    kit.box(0.00065 * k, 0.0007 * k, 0.0065 * k, { y: 0.0186 * k, x: s * 0.0032 * k }, STONE, MAT.stone, UV.stone, { hull: false });
  }
  return [0, 0.0186 * k, 0];
}

/** 齿轮塔: a brick tower with an iron crown and a copper dome; its gears are movers (returned). */
export function gearTower(kit, S, roofC) {
  const w = 0.022, H = S.person * 3.3;
  kit.box(w, H, w, { y: H / 2 }, 0xb5654a, MAT.stone, (x, y, z) => [x + z, y * 1.2], { ink: 0x6a3428, lines: true });
  kit.box(w + 0.003, 0.003, w + 0.003, { y: 0.0015 }, 0x4b4e55, MAT.plain, null, { hull: false });
  for (const f of [0.35, 0.68, 1]) kit.box(w + 0.0024, 0.0024, w + 0.0024, { y: H * f - 0.0012 }, 0xd49a45, MAT.plain, null, { hull: false });
  const iron = 0x41424c;
  // A dial marks the upper chamber. Full-height piers leave the working gears clear.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0018, H * 0.96, 0.0018,
    { x: sx * w * 0.49, y: H * 0.50, z: sz * w * 0.49 }, iron, MAT.plain, null, { hull: false });
  for (const yaw of [0, Math.PI / 2]) {
    const sn = Math.sin(yaw), cs = Math.cos(yaw), r = w * 0.36, y = H * 0.84;
    const face = (dz) => ({ x: sn * (w / 2 + dz), y, z: cs * (w / 2 + dz), yaw });
    kit.cyl(r * 1.1, r * 1.13, 0.0014, { ...face(0.0004), rx: Math.PI / 2 }, 0xb38c4a, 12, MAT.plain, null, { hull: false });
    kit.cyl(r, r, 0.0012, { ...face(0.0010), rx: Math.PI / 2 }, 0xd4c4a2, 12, MAT.plain, null, { hull: false });
    for (const [len, angle] of [[r * 0.76, -0.75], [r * 0.53, 1.0]]) {
      const hand = new BoxGeometry(0.00072, len, 0.00045); hand.translate(0, len / 2, 0); hand.rotateZ(angle);
      kit.part(T(hand, face(0.0019)), iron, MAT.plain, null, { hull: false });
    }
  }
  // an iron gallery and a copper dome with a lightning rod
  kit.cyl(w * 0.8, w * 0.8, 0.002, { y: H + 0.001 }, 0x4b4e55, 12, MAT.plain, null, { ink: 0x4b4e55, w: 0.6 });
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; kit.box(0.0007, 0.005, 0.0007, { x: Math.cos(a) * w * 0.78, y: H + 0.0045, z: Math.sin(a) * w * 0.78 }, 0x4b4e55, MAT.plain, null, { hull: false }); }
  const rail = new TorusGeometry(w * 0.78, 0.00049, 3, 12);
  kit.part(T(rail, { rx: Math.PI / 2, y: H + 0.0069 }), iron, MAT.plain, null, { hull: false });
  kit.cyl(w * 0.42, w * 0.46, 0.008, { y: H + 0.004 }, 0xb5654a, 10, MAT.stone, null, { hull: false });
  const dome = new SphereGeometry(w * 0.48, 14, 7, 0, TAU, 0, Math.PI / 2);
  T(dome, { y: H + 0.008 });
  kit.part(dome, roofC ?? 0x4e7d72, MAT.plain, null, { ink: 0x2e4d44 });
  kit.cyl(0.0005, 0.0005, 0.012, { y: H + 0.008 + w * 0.48 + 0.006 }, 0xd49a45, 4, MAT.plain, null, { hull: false });
  kit.box(S.door.w * 0.9, S.door.h * 0.85, 0.0016, { y: S.door.h * 0.425, z: w / 2 + 0.0004 }, 0x3d4a5c, MAT.plain, null, { hull: false });
  kit.cyl(0.0014, 0.0014, H * 0.7, { x: w / 2 + 0.002, y: H * 0.35, z: -w * 0.3 }, 0xc7773f, 8, MAT.plain, null, { hull: false });
  // the gears: a big one and a small one on two faces (they turn: movers)
  const movers = [];
  for (const [yaw, sgn] of [[0, 1], [Math.PI / 2, -1]]) {
    const at = (x, y, out = 0.0014) => ({ x: Math.sin(yaw) * (w / 2 + out) + Math.cos(yaw) * x, y, z: Math.cos(yaw) * (w / 2 + out) - Math.sin(yaw) * x, yaw });
    movers.push({ type: "gearBig", ...at(0, H * 0.55), speed: 0.55 * sgn });
    movers.push({ type: "gearSmall", ...at(0.0094, H * 0.55 + 0.0098), speed: -0.95 * sgn, phase: 0.2 });
    // hub plates behind them
    kit.cyl(0.0104, 0.0104, 0.0006, { ...at(0, H * 0.55, 0.0002), rx: Math.PI / 2 }, 0x3e4554, 14, MAT.plain, null, { hull: false });
  }
  return movers;
}

/** A narrow approach opens into a piling-supported landing. A tender sits in the cut-out alongside. */
export function jetty(kit, rnd, { from, to, yDeck, seaAt }) {
  const len = to - from, width = 0.016, top = yDeck + 0.0011, timber = 0x8e6146, teal = 0x467778;
  const at = t => from + len * t;
  // The first run meets the bank above the grass lip, then descends to the level landing.
  const rampLength = len * 0.43, rampRise = Math.min(0.0038, rampLength * 0.27);
  const deckY = z => yDeck + rampRise * Math.max(0, 1 - (z - from) / rampLength);
  const section = (first, last, left, right, n) => {
    const step = (last - first) / n;
    const slope = Math.atan2(deckY(first) - deckY(last), last - first);
    const alongSlope = 1 / Math.cos(slope);
    for (let i = 0; i < n; i++) {
      const z = first + (i + 0.5) * step;
      kit.box(right - left, 0.0021, step * 0.91 * alongSlope, { x: (left + right) / 2, y: deckY(z), z, rx: slope }, WOOD[i % 2], MAT.wood, (x, y, z) => [z * 3, x], { hull: false });
    }
    for (const x of [left + 0.0007, right - 0.0007]) kit.box(0.00125, 0.0017, (last - first) * alongSlope, { x, y: deckY((first + last) / 2) - 0.0019, z: (first + last) / 2, rx: slope }, timber, MAT.wood, UV.woodAlong, { hull: false });
  };
  section(from, at(0.43), -width / 2, 0.0022, Math.max(2, Math.round(len * 0.43 / 0.0054)));
  section(at(0.43), at(0.63), -width / 2, width / 2, Math.max(2, Math.round(len * 0.20 / 0.0050)));
  section(at(0.63), at(0.935), -width / 2, 0.0022, Math.max(2, Math.round(len * 0.305 / 0.0054)));
  section(at(0.935), to, -width / 2, width / 2, Math.max(1, Math.round(len * 0.065 / 0.0050)));
  const supports = Math.max(2, Math.ceil(len / 0.022));
  function post(x, z, h) {
    const bottom = Math.min(yDeck - 0.003, seaAt(z) - 0.006), end = deckY(z) + 0.0011 + h;
    kit.cyl(0.00095, 0.00127, end - bottom, { x, y: (bottom + end) / 2, z }, timber, 7, MAT.bark, UV.bark, { hull: false });
    kit.cyl(0.00112, 0.00112, 0.0011, { x, y: end - 0.0008, z }, 0xcba374, 7, MAT.plain, null, { hull: false });
  }
  const rope = (a, b) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.00165, (a[2] + b[2]) / 2];
    roundRod(kit, a, m, 0.00038, 0.00038, 0xc3aa79, MAT.plain, 5);
    roundRod(kit, m, b, 0.00038, 0.00038, 0xc3aa79, MAT.plain, 5);
  };
  for (let i = 0; i <= supports; i++) {
    const z = at(0.045 + 0.91 * i / supports), x = -0.00685;
    post(x, z, 0.009);
    if (i < supports) {
      const next = at(0.045 + 0.91 * (i + 1) / supports);
      rope([x, deckY(z) + 0.0089, z], [x, deckY(next) + 0.0089, next]);
    }
    if (i === 0 || i === supports) post(i === 0 ? 0.0010 : 0.0063, z, 0.0037);
  }
  // A three-point sail shades the landing, leaving the approach and the outer berth open.
  const corners = [[-0.00675, top + 0.016, at(0.38)], [-0.00675, top + 0.019, at(0.68)], [0.0063, top + 0.024, at(0.54)]];
  for (const [x, y, z] of corners) {
    const foot = Math.min(yDeck - 0.003, seaAt(z) - 0.003);
    roundRod(kit, [x, foot, z], [x, y + 0.0005, z], 0.00083, 0.00062, timber, MAT.bark);
  }
  const [a, b, c] = corners;
  const sailEdge = t => a.map((v, i) => v + (b[i] - v) * t - (i === 1 ? 0.0012 * Math.sin(t * Math.PI) : 0));
  for (let i = 0; i < 3; i++) {
    const lo = sailEdge(i / 3), hi = sailEdge((i + 1) / 3);
    fabric(kit, [lo, hi, c], i === 1 ? 0x5c9394 : 0xf0dbac);
    roundRod(kit, lo, hi, 0.00032, 0.00032, 0xac8863, MAT.plain, 5);
  }
  // The tender's waterline is evaluated at its actual position for both coastal and lake sections.
  const cz = at(0.782), by = seaAt(cz) + 0.00265, bx = 0.0056, bl = Math.min(0.021, len * 0.27), half = 0.00255;
  const hull = [], tri = [], stations = [[-0.50, 0.035], [-0.32, 0.74], [-0.1, 1], [0.23, 0.86], [0.50, 0.06]];
  for (const [i, [s, w]] of stations.entries()) {
    const up = by + 0.0013 + Math.abs(s) * 0.0016, z = cz + s * bl;
    hull.push(bx - half * w, up, z, bx - half * w * 0.43, by - 0.00365, z, bx + half * w * 0.43, by - 0.00365, z, bx + half * w, up, z);
    if (i < stations.length - 1) for (let k = 0; k < 3; k++) {
      const a = i * 4 + k, b = a + 1;
      tri.push(a, b, b + 4, a, b + 4, a + 4, a, b + 4, b, a, a + 4, b + 4);
    }
    if (i > 0) for (const side of [-1, 1]) {
      const [prev, prevW] = stations[i - 1];
      kit.beam([bx + side * half * prevW, by + 0.0013 + Math.abs(prev) * 0.0016, cz + prev * bl],
        [bx + side * half * w, up, z], 0.00052, 0xca9d68, MAT.wood, { hull: false });
    }
  }
  const boat = new BufferGeometry(); boat.setAttribute("position", new BufferAttribute(new Float32Array(hull), 3)); boat.setIndex(tri);
  // The opposite faces of a thin plank need independent normals.
  kit.part(boat.toNonIndexed(), teal, MAT.wood, UV.wood, { hull: false });
  const boards = [], floorTriangles = [];
  for (const [i, [s, w]] of stations.entries()) {
    boards.push(bx - half * w * 0.84, by + 0.00088, cz + s * bl, bx + half * w * 0.84, by + 0.00088, cz + s * bl);
    if (i < stations.length - 1) { const k = i * 2; floorTriangles.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const floor = new BufferGeometry();
  floor.setAttribute("position", new BufferAttribute(new Float32Array(boards), 3)); floor.setIndex(floorTriangles);
  kit.part(floor, 0xa9784f, MAT.wood, UV.woodAlong, { hull: false });
  for (const f of [-0.17, 0.16]) kit.box(half * 1.72, 0.0006, bl * 0.075, { x: bx, y: by + 0.0011, z: cz + bl * f }, 0xc9a477, MAT.wood, UV.woodAlong, { hull: false });
  const bollardZ = at(0.956);
  post(0.0058, bollardZ, 0.0031);
  roundRod(kit, [bx, by + 0.0021, cz + bl / 2], [0.0058, top + 0.0022, bollardZ], 0.00026, 0.00024, 0xb6a487, MAT.plain, 5);
  // A painted post carries a hooded storm lantern; its light stays at the original returned point.
  const lx = width / 2 - 0.002, lz = to - 0.002, ly = yDeck + 0.0155;
  kit.box(0.0018, 0.0186, 0.0018, { x: lx - 0.0032, y: top + 0.0093, z: lz }, teal, MAT.wood, UV.wood, { hull: false });
  kit.box(0.0054, 0.0013, 0.0018, { x: lx - 0.0016, y: ly + 0.0036, z: lz }, timber, MAT.wood, UV.woodAlong, { hull: false });
  kit.glow(0.00245, 0.00355, 0.00245, { x: lx, y: ly, z: lz }, 0xf5c279, 4);
  for (const dx of [-0.0013, 0.0013]) kit.box(0.00045, 0.0037, 0.0026, { x: lx + dx, y: ly, z: lz }, 0x496166, MAT.plain, null, { hull: false });
  for (const sy of [-1, 1]) kit.cyl(0.00195, 0.00185, 0.00085, { x: lx, y: ly + sy * 0.0020, z: lz }, 0x45565a, 8, MAT.plain, null, { hull: false });
  roundRod(kit, [lx, ly + 0.0022, lz], [lx, ly + 0.0036, lz], 0.00039, 0.00039, timber);
  const ring = new TorusGeometry(0.00255, 0.00064, 5, 14);
  kit.part(T(ring, { x: lx - 0.00315, y: top + 0.0061, z: lz + 0.0013 }), 0xc6674f, MAT.plain, null, { hull: false });
  for (let i = 0; i < 4; i++) {
    const band = new TorusGeometry(0.00255, 0.000675, 5, 3, Math.PI / 6);
    kit.part(T(band, { x: lx - 0.00315, y: top + 0.0061, z: lz + 0.0013, rz: i * Math.PI / 2 }), 0xeadcc5, MAT.plain, null, { hull: false });
  }
  return [lx, ly, lz];
}

/** A panel of cloth with its own lit front and back, sharing the existing toon batch. */
function fabric(kit, points, color) {
  const pos = [];
  for (let i = 1; i < points.length - 1; i++) pos.push(...points[0], ...points[i], ...points[i + 1], ...points[0], ...points[i + 1], ...points[i]);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals();
  kit.part(g, color, MAT.wall, UV.wall, { hull: false });
}

// ---------------------------------------------------------------- the moving parts

/** Each builder models one moving part with the kit around its pivot (local), for size table S. */
export const MOVER_PARTS = {
  /** A transparent segmented sweep. All its arcs use only the existing instanced glass material. */
  signalSweep(kit, S) {
    const r = Math.min(.016, S.person * .43);
    for (const [scale, from, len, col] of [[1, .12, 2.1, 0x46d7da], [1, 2.62, 3.15, 0x46d7da], [.67, .55, 3.18, 0xcc65b2], [.67, 4.30, 1.08, 0xcc65b2]]) {
      kit.glassGeo(new TorusGeometry(r * scale, r * .038, 4, 18, len), { rz: from }, col, 4);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3 + .21;
      kit.glow(r * .13, r * .15, r * .075, { x: r * .82 * Math.cos(a), y: r * .82 * Math.sin(a), rz: a }, 0x7dcecd, 4);
    }
  },
  /** Three swept aerofoils about +Z, each with a rounded nose, narrow tip and contrasting tip paint. */
  turbineRotor(kit, S) {
    const r = Math.min(.042, S.person * .88), hub = r * .098;
    kit.part(T(new SphereGeometry(hub, 10, 6), { sz: 1.18 }), 0xc5d2d6, MAT.plain, null, { hull: false });
    const chords = [[.06, -.045, .045], [.26, -.089, .107], [.60, -.056, .077], [.86, -.015, .057], [1, .034, .050]];
    for (let blade = 0; blade < 3; blade++) {
      const a = blade * TAU / 3;
      for (let j = 0; j < chords.length - 1; j++) {
        const pos = [], idx = [];
        for (const [span, leading, trailing] of chords.slice(j, j + 2)) {
          const z = r * (1 - span) * .052;
          pos.push(leading * r, span * r, z, (leading + trailing) * r / 2, span * r, z + r * .038, trailing * r, span * r, z, (leading + trailing) * r / 2, span * r, z - r * .019);
        }
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4;
          idx.push(k, n, k + 4, n, n + 4, k + 4);
        }
        if (j === chords.length - 2) idx.push(4, 5, 6, 4, 6, 7);
        const g = new BufferGeometry();
        g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        kit.part(T(g, { rz: a }), j === chords.length - 2 ? 0xc67b54 : 0xeaf0eb, MAT.plain, null, { hull: false });
      }
    }
  },
  /** windmill sails round a hub on +Z; turns about Z */
  sails(kit, S) {
    const L = S.person * 1.35;
    kit.cyl(0.003, 0.003, 0.006, { rx: Math.PI / 2 }, 0x7d5c4a, 8, MAT.wood, null, { ink: POST, w: 0.7 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const arm = new BoxGeometry(0.0018, L, 0.0016);
      arm.translate(0, L / 2, 0); arm.rotateZ(a); arm.translate(0, 0, 0.004);
      kit.part(arm, 0x7d5c4a, MAT.wood, UV.wood, { ink: POST, w: 0.6 });
      const place = (along, out, depth = 0.005) => [Math.cos(a) * out - Math.sin(a) * along, Math.sin(a) * out + Math.cos(a) * along, depth];
      const cloth = (f0, f1, w0, w1, col) => {
        const points = [place(f0 * L, 0.0008), place(f0 * L, w0), place(f1 * L, w1), place(f1 * L, 0.0008)];
        fabric(kit, points, col);
      };
      cloth(0.23, 0.84, 0.0073, 0.0101, 0xf2e4c8);
      cloth(0.84, 0.936, 0.0101, 0.0106, 0xae5445);
      kit.beam(place(L * 0.16, 0.0068), place(L * 0.96, 0.0106), 0.0007, POST, MAT.wood, { hull: false });
      for (const f of [0.20, 0.42, 0.63, 0.84, 0.94]) kit.beam(place(f * L, -0.0003, 0.0055), place(f * L, 0.0056 + f * 0.0056, 0.0055), 0.00072, POST, MAT.wood, { hull: false });
    }
  },
  gearBig(kit) { gearGeo(kit, 0.0092, 12); },
  gearSmall(kit) { gearGeo(kit, 0.0052, 8, 0xb8863a); },
  /** 热气球: a striped envelope, ropes, a wicker basket, a burner glow */
  balloon(kit, S) {
    const R = S.person * 0.62, cols = [0xb85549, 0xf1dbb2, 0x44778b, 0xe6ba73];
    // Separate gores keep the seams crisp. Each bulges slightly between the two load tapes.
    const envelopeY = y => 0.014 + (y - 0.18) * R * 0.8;
    const rings = [[0.17, 0.18], [0.27, 0.30], [0.59, 0.55], [0.89, 0.91], [1, 1.27], [0.91, 1.62], [0.69, 1.92], [0.32, 2.13], [0.012, 2.20]];
    for (let i = 0; i < 12; i++) {
      const pos = [], idx = [];
      for (const [j, [r, y]] of rings.entries()) for (let lane = 0; lane < 3; lane++) {
        const a = (i + lane / 2) * TAU / 12, radius = R * r * (lane === 1 ? 1 : 0.973);
        pos.push(Math.sin(a) * radius, envelopeY(y), Math.cos(a) * radius);
        if (j < rings.length - 1 && lane < 2) { const k = j * 3 + lane; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); }
      }
      const gore = new BufferGeometry(); gore.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); gore.setIndex(idx); gore.computeVertexNormals();
      kit.part(gore, cols[i % 4], MAT.wall, UV.wall, { hull: false });
    }
    for (const [r, y] of [[0.174, 0.184], [0.276, 0.304], [0.595, 0.555]]) {
      const seam = new TorusGeometry(R * r, R * 0.016, 3, 24);
      kit.part(T(seam, { rx: Math.PI / 2, y: envelopeY(y) }), 0x9b7955, MAT.plain, null, { hull: false });
    }
    const by = 0.0035;
    kit.box(0.0085, 0.0062, 0.0085, { y: by }, 0xb98a5a, MAT.wood, (x, y, z) => [x + z, y * 3], { ink: 0x7a5a3a, w: 0.8 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.beam([sx * 0.0038, by + 0.003, sz * 0.0038], [sx * R * 0.19, envelopeY(0.30), sz * R * 0.19], 0.0006, 0x6a5a4a, MAT.plain, { hull: false });
    kit.box(0.0091, 0.0009, 0.0091, { y: by + 0.00285 }, 0x765747, MAT.wood, UV.wood, { hull: false });
    for (const y of [by - 0.0017, by]) kit.box(0.0088, 0.0004, 0.0088, { y }, 0xd6aa72, MAT.wood, UV.wood, { hull: false });
    kit.glow(0.0026, 0.0032, 0.0026, { y: by + 0.0062 }, 0xffb347, 3);
  },
  /** 飞艇: a ribbed survey dirigible with a glazed bridge, twin nacelles and a keel-mounted propeller. */
  airship(kit, S) {
    const L = S.person * 2.1, R = S.person * 0.42, gy = -R - 0.004;
    const ivory = 0xeadcc3, teal = 0x436c71, iron = 0x4c5660, brass = 0xc8a06b, red = 0xb95847;
    // Each frame is [station along the keel, section radius]. The stern tapers earlier than the bow.
    const frames = [[-0.485, 0.115], [-0.425, 0.36], [-0.32, 0.66], [-0.18, 0.89], [0, 0.98], [0.16, 0.96], [0.30, 0.84], [0.40, 0.64], [0.471, 0.34], [0.493, 0.10]];
    const panelCount = 12;
    function surface(j, a, bulge = 1) {
      const [z, r] = frames[j];
      return [R * r * bulge * Math.sin(a), R * r * 0.86 * bulge * Math.cos(a) + R * 0.08, z * L];
    }
    for (let i = 0; i < panelCount; i++) {
      const a = (i + 0.5) * TAU / panelCount, lower = Math.cos(a) < -0.26;
      const stripe = Math.cos(a) < 0.26 && !lower;
      const color = lower ? teal : stripe ? 0x74918b : i % 2 ? ivory : 0xf5e7c9;
      const pos = [], idx = [];
      for (let j = 0; j < frames.length; j++) for (let lane = 0; lane < 3; lane++) {
        pos.push(...surface(j, (i + lane / 2) * TAU / panelCount, lane === 1 ? 1.017 : 1));
        if (j < frames.length - 1 && lane < 2) {
          const k = j * 3 + lane;
          idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
        }
      }
      const gore = new BufferGeometry(); gore.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); gore.setIndex(idx); gore.computeVertexNormals();
      kit.part(gore, color, MAT.wall, (x, y, z) => [z, y + x], { hull: false });
    }
    for (const j of [1, 3, 6, 8]) {
      const [z, r] = frames[j], radius = r * R;
      const band = new TorusGeometry(radius * 1.008, 0.00043, 4, 24);
      kit.part(T(band, { y: R * 0.08, z: z * L, sy: 0.86 }), brass, MAT.plain, null, { hull: false });
    }
    for (const j of [0, frames.length - 1]) {
      const [z, r] = frames[j];
      kit.cyl(r * R, r * R, 0.0011, { y: R * 0.08, z: z * L, rx: Math.PI / 2 }, brass, 12, MAT.plain, null, { hull: false });
    }
    // Longitudinal stringers follow the fabric seams and finish in the nose and tail collars.
    for (const seam of [1, 3, 9, 11]) for (let j = 0; j < frames.length - 1; j++) {
      const a = TAU * seam / panelCount;
      roundRod(kit, surface(j, a, 1.024), surface(j + 1, a, 1.024), 0.00040, 0.00040, seam === 1 || seam === 11 ? 0xb49a77 : brass, MAT.plain, 5);
    }
    // Tailplanes have swept leading edges and independent inset rudder panels.
    for (let k = 0; k < 4; k++) {
      const a = k * TAU / 4, p = (reach, z) => [-Math.sin(a) * reach * R, R * 0.08 + Math.cos(a) * reach * R, z * L];
      const A = p(0.47, -0.28), B = p(1.11, -0.428), C = p(1.05, -0.515), D = p(0.18, -0.429);
      const middle = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
      const e = middle(A, B, 0.57), f = middle(D, C, 0.57), g = middle(A, B, 0.70), h = middle(D, C, 0.70);
      const paint = k % 2 ? teal : red;
      fabric(kit, [A, e, f, D], paint);
      fabric(kit, [e, g, h, f], ivory);
      fabric(kit, [g, B, C, h], paint);
      kit.beam(A, B, 0.00083, brass, MAT.plain, { hull: false });
    }
    // Segmented engine pods, outboard of the keel, with recessed inlets and suspension struts.
    for (const sign of [-1, 1]) {
      const x = sign * R * 0.79, y = -R * 0.56, z = -L * 0.13;
      const drum = (front, back, len, dz, col) => kit.cyl(front * R, back * R, len * L, { x, y, z: z + dz * L, rx: Math.PI / 2 }, col, 10, MAT.plain, null, { hull: false });
      drum(0.18, 0.13, 0.045, -0.114, iron); drum(0.23, 0.18, 0.17, -0.008, teal);
      drum(0.225, 0.235, 0.024, 0.089, brass); drum(0.171, 0.17, 0.006, 0.104, iron);
      for (const f of [-0.054, -0.017, 0.020]) drum(0.223, 0.226, 0.007, f, 0x788889);
      roundRod(kit, [x, y, z + 0.04 * L], [sign * R * 0.48, -R * 0.72, z + 0.08 * L], 0.0010, 0.00085, iron, MAT.plain);
    }
    // A boat-shaped keel and stepped wheelhouse replace the box gondola. The drive shaft ends on the original pivot.
    const stations = [[-0.165, 0.19, 0.01], [-0.12, 0.39, 0.00], [0.13, 0.42, 0.00], [0.235, 0.29, 0.035], [0.285, 0.04, 0.085]];
    const verts = [], faces = [];
    for (const [j, [s, w, up]] of stations.entries()) {
      verts.push(-w * R, gy + R * (up + 0.09), s * L, -w * R * 0.64, gy + R * (up - 0.20), s * L,
        w * R * 0.64, gy + R * (up - 0.20), s * L, w * R, gy + R * (up + 0.09), s * L);
      if (j < stations.length - 1) for (let k = 0; k < 4; k++) {
        const a = j * 4 + k, b = j * 4 + (k + 1) % 4; faces.push(a, b, b + 4, a, b + 4, a + 4);
      }
    }
    faces.push(0, 2, 1, 0, 3, 2, 16, 17, 18, 16, 18, 19);
    const hull = new BufferGeometry(); hull.setAttribute("position", new BufferAttribute(new Float32Array(verts), 3)); hull.setIndex(faces); hull.computeVertexNormals();
    kit.part(hull, teal, MAT.plain, null, { ink: iron, w: 0.58 });
    const cz = 0.063 * L, cw = 0.66 * R, cd = 0.289 * L, cy = gy + R * 0.24;
    kit.box(cw, R * 0.31, cd, { y: cy, z: cz }, iron, MAT.plain, null, { hull: false });
    kit.box(cw * 1.14, R * 0.062, cd * 1.055, { y: cy + R * 0.175, z: cz }, brass, MAT.plain, null, { hull: false });
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 4; j++)kit.pane(cd * 0.189, R * 0.18, { x: sign * (cw / 2 + 0.00012), y: cy, z: cz + cd * (j - 1.5) / 4, yaw: sign * Math.PI / 2 }, 0x92b7ba, j === 2 ? 0 : 1);
      for (const [from, to] of [[-0.16, -0.08], [0.16, 0.19]]) {
        roundRod(kit, [sign * R * 0.74, -R * 0.40, L * from], [sign * R * 0.35, gy + R * 0.10, L * to], 0.00048, 0.00042, brass, MAT.plain, 5);
      }
    }
    kit.pane(cw * 0.76, R * 0.18, { y: cy, z: cz + cd / 2 + 0.00014 }, 0x9abec3, 1);
    kit.cyl(0.00135, 0.0017, 0.006, { rx: Math.PI / 2, y: gy, z: -L * 0.16 - 0.003 }, iron, 8, MAT.plain, null, { hull: false });
  },
  /** a crate riding a conveyor (M3b §12) */
  crate(kit) { crateParts(kit); },
  /** the airship's propeller: two blades on a hub, turning about Z */
  propeller(kit) {
    kit.cyl(0.0012, 0.0012, 0.002, { rx: Math.PI / 2 }, 0x4b4e55, 6, MAT.plain, null, { hull: false });
    for (const a of [0, Math.PI]) {
      const b = new BoxGeometry(0.0022, 0.0075, 0.0006);
      b.translate(0, 0.0038, 0);
      b.rotateY(0.4);
      b.rotateZ(a);
      kit.part(b, 0xd49a45, MAT.plain, null, { hull: false });
    }
  },
  /** 帆船: a white hull with a blue stripe, a mast, a mainsail and a jib, a pennant */
  boat(kit, S) {
    const L = S.person * 1.5, W = L * 0.34;
    const hull = new SphereGeometry(1, 14, 6, 0, TAU, Math.PI / 2, Math.PI / 2);
    hull.scale(W / 2, L * 0.2, L / 2);
    T(hull, { y: 0.0016 });
    kit.part(hull, (x, y, z, o) => o.set(y > -0.0016 ? 0x3d6fb6 : 0xfbf8f1), MAT.plain, null, { ink: 0x4a5a7a });
    // A deck cut to the waterline leaves the rake of the bow and stern visible.
    const deck = new LatheGeometry([new Vector2(0.001, 0.0005), new Vector2(1, 0.0004), new Vector2(0.98, 0.0012), new Vector2(0, 0.0012)], 14);
    deck.scale(W * 0.49, 1, L * 0.49);
    kit.part(T(deck, { y: 0.0017 }), 0xc49564, MAT.wood, (x, y, z) => [z * 3, x], { hull: false });
    kit.box(W * 0.45, 0.0025, L * 0.17, { y: 0.0041, z: -L * 0.21 }, 0x76604f, MAT.wood, UV.wood, { hull: false });
    const mh = L * 1.05;
    kit.cyl(0.0007, 0.0009, mh, { y: mh / 2 + 0.002, z: L * 0.05 }, 0x7d5c4a, 6, MAT.wood, null, { ink: POST, w: 0.6 });
    // Two seams give each sail a belly and a narrow coloured panel at the foot.
    const tack = [0, 0.006, L * 0.05], head = [0, mh * 0.96, L * 0.05], clew = [0.003, 0.007, -L * 0.43];
    const belly = [0.004, mh * 0.37, -L * 0.11], stripe = [0.001, 0.011, L * 0.05], outer = [0.0032, 0.012, -L * 0.38];
    fabric(kit, [stripe, head, belly], 0xf2e6cd); fabric(kit, [head, outer, belly], 0xfff3dc);
    fabric(kit, [outer, stripe, belly], 0xe7d4b6); fabric(kit, [tack, stripe, outer, clew], 0x598d9e);
    const bow = [0, 0.004, L * 0.46], jib = [0, mh * 0.80, L * 0.06], aft = [0.0035, 0.008, L * 0.11], fold = [0.0034, mh * 0.29, L * 0.18];
    fabric(kit, [bow, jib, fold], 0xf9ecd3); fabric(kit, [fold, jib, aft], 0xe2c891); fabric(kit, [aft, bow, fold], 0xedddbb);
    kit.beam(tack, clew, 0.0009, POST, MAT.wood, { hull: false });
    for (const s of [-1, 1]) kit.beam([0, mh * 0.75, L * 0.05], [s * W * 0.44, 0.0029, -L * 0.095], 0.00042, 0x79644f, MAT.wood, { hull: false });
    kit.box(0.0005, 0.0024, 0.005, { y: mh + 0.0015, z: L * 0.05 - 0.0025 }, 0xd9483b, MAT.plain, null, { hull: false });
  },
};

function gearGeo(kit, r, teeth, col = 0xd49a45) {
  const disc = new CylinderGeometry(r, r, 0.0018, Math.max(12, teeth * 2));
  disc.rotateX(Math.PI / 2);
  kit.part(disc, col, MAT.plain, null, { ink: col, w: 0.7 });
  for (let k = 0; k < teeth; k++) {
    const t = new BoxGeometry(r * 0.3, r * 0.3, 0.0018);
    t.translate(0, r * 1.12, 0);
    t.rotateZ((k / teeth) * TAU);
    kit.part(t, col, MAT.plain, null, { hull: false });
  }
  for (let k = 0; k < 4; k++) {
    const s = new BoxGeometry(r * 0.16, r * 1.5, 0.002);
    s.rotateZ((k / 4) * Math.PI);
    kit.part(s, 0x8a6a3a, MAT.plain, null, { hull: false });
  }
  const h = new CylinderGeometry(r * 0.28, r * 0.28, 0.0028, 8);
  h.rotateX(Math.PI / 2);
  kit.part(h, 0x3e4554, MAT.plain, null, { hull: false });
}

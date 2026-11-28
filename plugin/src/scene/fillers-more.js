/**
 * More small buildings for the planned lots of three styles (fillers.js appends them to its lists):
 * 地中海 an olive press, a seaside café, a dovecote; 蒸汽工坊 a pump house, a clockmaker's shop,
 * steam tanks; 童话蘑菇屋 an acorn granary, a snail-shell house, a straw bee skep. Millimetres, the
 * plot centred on X/Z, ground Y = 0, the front to the street at +Z, through the work helpers' P.
 */
import { Color } from "three";
import { MAT } from "./geo.js";

const entry = (id, w, d, h, minLevel, build, { weight = 1, minSize = 0 } = {}) => ({ id, w, d, h, minLevel, minSize, weight, build });
const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();
const wallUV = { mat: MAT.wall, uv: (x, y, z) => [x + z, y] };
const snowC = 0xe4eff5, glassC = 0x95c0c7;
const arch = (r, h, n = 6) => {
  const pts = [[-r, 0], [r, 0]];
  for (let i = 1; i < n; i++) { const a = Math.PI * i / n; pts.push([r * Math.cos(a), h * Math.sin(a)]); }
  return pts;
};

// ---------------------------------------------------------------- 地中海
const limestone = 0xe2d2b4, sandstone = 0xc9b48f, clay = 0xbf6a40, timber = 0x8a664b, ironM = 0x33383e;

/** A clay storage jar h tall at (x, y, z): a belly, a shoulder, a lip. */
function jar(P, x, y, z, h, col = clay) {
  P.cyl(h * .34, h * .16, h * .5, x, y + h * .25, z, col, { seg: 8 });
  P.cyl(h * .12, h * .34, h * .36, x, y + h * .68, z, col, { seg: 8 });
  P.cyl(h * .1, h * .12, h * .14, x, y + h * .93, z, mix(col, 0xffffff, .15), { seg: 6 });
}

function olivePress(P, { pal, snow }) {
  const white = pal?.wall ?? 0xfaf8f1, blue = pal?.trim ?? 0x2f6fb8;
  P.box(44, 1.6, 34, 0, .8, 0, limestone);
  P.box(24, 20, 18, -8, 11.6, -6, white, wallUV);
  P.box(25.4, .7, 19.4, -8, 21.3, -6, blue);
  P.box(25, 1.6, 19, -8, 22.4, -6, snow ? snowC : white);
  P.box(3, 5, 3, -16, 25.7, -12, white, wallUV);
  P.box(3.8, .8, 3.8, -16, 28.6, -12, blue);
  P.smoke(-16, 29.4, -12);
  P.box(6, 11, .6, -14, 7.1, 3.1, blue);
  P.profile(arch(3, 3), .6, -14, 12.6, 3.1, blue);
  P.pane(4, 5, -4, 12, 3.06, 0, glassC, 1);
  for (const s of [-1, 1]) P.box(2, 5, .5, -4 + s * 3.1, 12, 3.3, blue);
  // the mill: a stone basin of paste, a millstone on edge round a post, a sweep arm
  P.cyl(8, 8.6, 4, 12, 3.6, 5, limestone, { seg: 12 });
  P.cyl(6.6, 6.6, .4, 12, 5.8, 5, 0x6b7a3a, { seg: 12 });
  P.cyl(4.6, 4.6, 2.6, 14.6, 10.4, 5, 0xbfb3a0, { seg: 10, rz: Math.PI / 2 });
  P.box(1.4, 12, 1.4, 12, 11.6, 5, timber);
  P.beam([12, 15.6, 5], [21, 15.6, 5], 1.2, timber);
  jar(P, -17, 1.6, 9, 8);
  jar(P, -10.6, 1.6, 9.6, 6.4, mix(clay, 0xe0a070, .3));
}

function seasideCafe(P, { pal, snow }) {
  const white = pal?.wall ?? 0xfaf8f1, blue = pal?.trim ?? 0x2f6fb8, dome = pal?.roof ?? 0x2f6fb8;
  P.box(50, 1.4, 40, 0, .7, 0, 0xd99a6c);
  P.box(36, 22, 16, -5, 12.4, -11, white, wallUV);
  P.box(37.4, .6, 17.4, -5, 23.2, -11, blue);
  P.box(37, 1.4, 17, -5, 24.1, -11, snow ? snowC : white);
  // a little blue dome on the roof's corner
  P.cyl(3.8, 5.4, 2.8, 7, 26.2, -13, snow ? snowC : dome, { seg: 8 });
  P.cyl(.6, 3.8, 2.8, 7, 29, -13, snow ? snowC : dome, { seg: 8 });
  P.box(6, 11.5, .6, -16, 7.15, -2.7, blue);
  P.profile(arch(3, 3), .6, -16, 12.9, -2.7, blue);
  for (const x of [-4, 6]) {
    P.pane(4, 5, x, 12.4, -2.94, 0, glassC, 1);
    for (const s of [-1, 1]) P.box(2, 5, .5, x + s * 3.1, 12.4, -2.7, blue);
  }
  // a blue canvas awning over the terrace on two iron poles
  P.box(34, .8, 9.4, -5, 19.4, 1.4, blue, { rx: .22 });
  for (const x of [-21, 11]) P.box(.8, 18.4, .8, x, 10.6, 5.8, ironM);
  for (const [x, z] of [[-12, 12], [7, 13]]) {
    P.cyl(3.6, 3.6, .7, x, 9, z, white, { seg: 8 });
    P.cyl(.5, .7, 7.6, x, 5.2, z, ironM, { seg: 6 });
    for (const s of [-1, 1]) { P.box(3.4, .6, 3.4, x + s * 5.4, 5.4, z, blue); P.box(.6, 4.6, 3.4, x + s * 7, 7.9, z, blue); }
  }
  P.cyl(2.2, 1.6, 3.4, 19, 3.1, 16, clay, { seg: 7 });
  P.cyl(0, 2.8, 4.6, 19, 7.1, 16, 0xd8478a, { seg: 6 });
}

function dovecote(P, { pal, snow }) {
  const white = pal?.wall ?? 0xfaf8f1, blue = pal?.trim ?? 0x2f6fb8, dark = 0x46505c;
  P.box(30, 1.6, 30, 0, .8, 0, limestone);
  P.box(22, 24, 22, 0, 13.6, 0, white, wallUV);
  P.box(24, 1.2, 24, 0, 26.2, 0, sandstone);
  P.box(24, 14, 24, 0, 33.8, 0, white, wallUV);
  P.box(25.4, 1.4, 25.4, 0, 41.5, 0, limestone);
  P.cyl(0, 17.8, 5, 0, 44.7, 0, snow ? snowC : clay, { seg: 4, ry: Math.PI / 4, mat: MAT.roof });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.cyl(0, 1.5, 6, sx * 11.2, 45.2, sz * 11.2, white, { seg: 4 });
  P.cyl(0, 1.2, 5, 0, 48.7, 0, white, { seg: 4 });
  // the dovecote's openwork: two rows of little triangles on each face of the upper storey
  for (let f = 0; f < 4; f++) {
    const a = f * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), at = (u, y) => [s * 12.06 + c * u, y, c * 12.06 - s * u];
    for (const [row, y0] of [[0, 29], [1, 34.4]]) for (let i = 0; i < 4 - row; i++) {
      const u = (i - (3 - row) / 2) * 4.6;
      P.tri([at(u - 1.8, y0), at(u + 1.8, y0), at(u, y0 + 3.6)], dark);
    }
  }
  // doves on the ledge
  for (const [x, z, yaw] of [[-6, 12.4, .3], [3, 12.4, -.4], [12.4, -4, 1.4], [12.4, 6, 1.9]]) {
    P.box(1.6, 1.4, 2.8, x, 27.5, z, 0xf4f2ee, { ry: yaw });
    P.box(1, 1, 1, x + Math.sin(yaw) * 1.6, 28.6, z + Math.cos(yaw) * 1.6, 0xf4f2ee, { ry: yaw });
  }
  P.box(6, 10, .6, 0, 6.6, 11.1, blue);
  P.profile(arch(3, 3), .6, 0, 11.6, 11.1, blue);
  for (const x of [-6.5, 6.5]) P.pane(2.4, 4, x, 17, 11.06, 0, glassC, 1);
}

// ---------------------------------------------------------------- 蒸汽工坊
const ironS = 0x424c50, copper = 0xbb734a, bronze = 0xb99457, cream = 0xe9d4ac, steamGlass = 0x8fb7b7;

function pumpHouse(P, { pal, snow }) {
  P.box(40, 2, 30, 0, 1, 0, ironS);
  P.box(20, 18, 18, -9, 11, -4, pal.wall, wallUV);
  P.cyl(9.4, 9.4, 21, -9, 20, -4, snow ? snowC : pal.roof, { seg: 12, rz: Math.PI / 2 });
  P.cyl(9.8, 9.8, .8, -18.6, 20, -4, bronze, { seg: 12, rz: Math.PI / 2 });
  P.box(6, 11, .6, -12, 7.5, 5.3, ironS);
  P.box(7, 12, .4, -12, 8, 5.15, bronze);
  P.pane(4.6, 6, -3.5, 12, 5.06, 0, steamGlass, 1);
  // the boiler lying along Z beside the shed, its firebox glowing at the front
  P.cyl(6, 6, 22, 10, 10, -1, copper, { seg: 12, rx: Math.PI / 2 });
  P.cyl(6.4, 6.4, 1, 10, 10, 4, bronze, { seg: 12, rx: Math.PI / 2 });
  for (const z of [-9, 7]) P.box(10, 4, 2, 10, 4, z, ironS);
  P.cyl(4.2, 4.2, 1.2, 10, 10, 10.4, ironS, { seg: 12, rx: Math.PI / 2 });
  P.glow(3.6, 2.4, .6, 10, 9, 11.1, 0xff9a3c, 2);
  P.cyl(2.2, 2.8, 26, 10, 29, -8, ironS, { seg: 8 });
  P.cyl(3.2, 2.4, 1.6, 10, 42.6, -8, bronze, { seg: 8 });
  P.smoke(10, 44, -8);
  P.beam([4.4, 13, 2], [.6, 13, 2], 1.4, copper);
  P.cyl(1.8, 1.8, .6, 14, 14.4, 10.6, bronze, { seg: 8, rx: Math.PI / 2 });
  P.disc(1.4, 14, 14.4, 10.95, cream);
}

function clockShop(P, { pal, snow }) {
  P.box(36, 1.4, 28, 0, .7, 0, ironS);
  P.box(28, 34, 20, 0, 18.4, -3, pal.wall, wallUV);
  P.box(30, 1.6, 22, 0, 36.2, -3, pal.trim);
  P.profile([[-14, 0], [14, 0], [10, 7], [-10, 7]], 20, 0, 37, -3, snow ? snowC : pal.roof);
  P.pane(6, 4, 0, 40.4, 7.06, 0, steamGlass, 1);
  P.box(3.4, 6, 3.4, -9, 43, -9, pal.wall, wallUV);
  P.smoke(-9, 46.4, -9);
  // the shop front: a warm bay window, a door, the sign band with a brass gear
  P.box(17, 13, 2.4, -4.5, 9, 8.2, pal.accent);
  P.pane(15, 10, -4.5, 9.4, 9.46, 0, 0xe8c886, 1);
  for (const x of [-9.5, .5]) P.box(.7, 10, .5, x, 9.4, 9.5, pal.accent);
  P.box(6, 13, .6, 9, 7.9, 7.3, ironS);
  P.pane(3, 4, 9, 11, 7.66, 0, steamGlass, 1);
  P.box(26, 3, .8, 0, 18, 7.4, pal.accent);
  P.gear(2.4, 6, -6, 18, 8.4, bronze);
  // a clock hung from a bracket over the pavement
  P.beam([10, 25, 7], [10, 25, 12.6], .8, ironS);
  P.cyl(3.4, 3.4, 1.4, 10, 21.6, 12.6, bronze, { seg: 12, rx: Math.PI / 2 });
  P.disc(2.8, 10, 21.6, 13.35, cream);
  P.box(.5, 2.2, .3, 10, 22.5, 13.45, ironS);
  P.box(1.6, .5, .3, 10.6, 21.6, 13.45, ironS);
  for (const x of [-7, 7]) { P.pane(5, 7, x, 27, 7.06, 0, steamGlass, 1); P.box(6, .7, 1.2, x, 23.2, 7.5, pal.trim); }
}

function steamTanks(P, { pal, snow }) {
  P.box(44, 3, 30, 0, 1.5, 0, pal.wall, wallUV);
  P.cyl(9, 9, 30, -11, 18, -3, copper, { seg: 10 });
  P.cyl(4, 9, 4, -11, 35, -3, snow ? snowC : copper, { seg: 10 });
  P.cyl(9.4, 9.4, 1, -11, 20, -3, bronze, { seg: 10 });
  P.cyl(.9, .9, 4, -11, 39, -3, ironS, { seg: 6 });
  P.smoke(-11, 41.4, -3);
  P.cyl(7.5, 7.5, 24, 12, 15, 2, ironS, { seg: 10 });
  P.cyl(3, 7.5, 3.4, 12, 28.7, 2, snow ? snowC : ironS, { seg: 10 });
  P.cyl(7.9, 7.9, 1, 12, 16, 2, bronze, { seg: 10 });
  // a catwalk between them, a ladder up the iron tank, a copper pipe with a valve wheel, a gauge
  P.box(7, .8, 5, 1.2, 24, -1, ironS);
  for (const z of [-3.4, 1.4]) P.beam([-2, 27.4, z], [4.5, 27.4, z], .5, bronze);
  for (const x of [10.2, 13.8]) P.beam([x, 3, 9.6], [x, 25, 9.6], .5, ironS);
  for (let k = 0; k < 4; k++) P.box(3.6, .4, .4, 12, 7 + k * 5, 9.6, ironS);
  P.beam([-2.2, 30, -3], [4.6, 26, 2], 1.2, copper);
  P.beam([-6, 3, 4.8], [-6, 16, 4.8], 1.2, copper);
  P.cyl(2.2, 2.2, .5, -6, 12, 6, ironS, { seg: 10, rx: Math.PI / 2 });
  P.cyl(2, 2, .6, -11, 26, 6.2, bronze, { seg: 10, rx: Math.PI / 2 });
  P.disc(1.6, -11, 26, 6.55, cream);
}

// ---------------------------------------------------------------- 童话蘑菇屋
const stoneM = 0xd6cdbd, stemM = 0xf6eedc, bodyM = 0xc9c48a;

function acornGranary(P, { pal, snow }) {
  const nut = 0xc08a4e, cap = snow ? snowC : 0x7e5432, wood = pal.trim;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.cyl(1.4, 2, 6.6, sx * 8, 3.3, sz * 8, stoneM, { seg: 6 });
    P.cyl(2.2, 3.4, 1.6, sx * 8, 7.4, sz * 8, stoneM, { seg: 6 });
  }
  P.cyl(12.6, 12.6, 1.4, 0, 8.9, 0, wood, { seg: 10 });
  P.cyl(10.6, 7.6, 17, 0, 18.1, 0, nut, { seg: 10 });
  P.cyl(12.2, 12.2, 2, 0, 27.6, 0, cap, { seg: 10 });
  P.cyl(7.6, 12.2, 5, 0, 31.1, 0, cap, { seg: 10 });
  P.cyl(1.8, 7.6, 3, 0, 35.1, 0, cap, { seg: 10 });
  P.cyl(.7, 1.1, 4.4, 0, 38.8, 0, 0x5e4430, { seg: 6 });
  P.box(5.4, 5.4, .8, 0, 12.3, 8.6, wood);
  P.profile(arch(2.7, 2.7), .8, 0, 15, 8.6, wood);
  P.pane(3, 3, 0, 22.4, 9.95, 0, 0xf2cc75, 1);
  for (const x of [-2.2, 2.2]) P.beam([x, 0, 15.4], [x, 9.6, 11], .6, wood);
  for (let k = 0; k < 3; k++) { const t = (k + 1) / 4; P.box(4.4, .4, .5, 0, 9.6 * t, 15.4 - 4.4 * t, wood); }
  P.cyl(.9, 1.3, 5, -12, 2.5, 11, stemM, { seg: 6 });
  P.cyl(.4, 3.4, 2.4, -12, 6.2, 11, pal.roof, { seg: 7 });
}

function snailHouse(P, { pal, snow }) {
  const shell = pal.roof, band = mix(pal.accent, pal.roof, .2), wood = pal.trim, cx = -3, cy = 19;
  // the foot along X, the head raised at +X with two eye stalks
  P.cyl(4.6, 5.4, 30, 1, 5.2, 0, bodyM, { seg: 8, rz: Math.PI / 2 });
  P.cyl(3.4, 4.4, 8, 17, 8.6, 0, bodyM, { seg: 8, rz: -.9 });
  for (const s of [-1, 1]) {
    P.beam([18.6, 11.4, s * 1.2], [20, 16.4, s * 2.4], .6, bodyM);
    P.cyl(.9, .9, 1.4, 20.1, 17, s * 2.4, 0x3a2a22, { seg: 6 });
  }
  // the shell standing on it: a disc with a raised boss, a spiral band on its face
  P.cyl(14.5, 14.5, 10, cx, cy, 0, snow ? snowC : shell, { seg: 14, rx: Math.PI / 2 });
  P.cyl(12.8, 12.8, 12, cx, cy, 0, mix(shell, 0xffffff, .14), { seg: 14, rx: Math.PI / 2 });
  let prev = null;
  for (let k = 0; k <= 12; k++) {
    const t = k / 12, a = Math.PI / 2 + t * Math.PI * 3.2, r = 11.8 - 7 * t;
    const p = [cx + Math.cos(a) * r, cy + Math.sin(a) * r, 6.2];
    if (prev) P.beam(prev, p, 1.1, band);
    prev = p;
  }
  // a round door in the spiral's middle, steps up to it, two windows, a chimney
  P.cyl(3.2, 3.2, .8, cx, cy, 6.3, wood, { seg: 10, rx: Math.PI / 2 });
  for (let k = 0; k < 3; k++) P.box(5, 1.2, 3 - k * .6, cx + 1, 11 + k * 1.6, 7.6 - k * .3, stoneM);
  for (const [x, y] of [[cx - 8.6, cy + 5.4], [cx + 7.6, cy - 4.4]]) P.pane(2.6, 2.6, x, y, 6.12, 0, 0xf2cc75, 1);
  P.cyl(1.2, 1.4, 5, cx, 34.6, 0, wood, { seg: 6 });
  P.smoke(cx, 37.6, 0);
}

function beeSkep(P, { pal, snow }) {
  const straw = 0xd9a84e, straw2 = 0xc8963f, wood = pal.trim;
  P.cyl(15, 16, 2, 0, 1, 0, stoneM, { seg: 10 });
  const rings = [[14, 13.4], [13.2, 12.1], [12, 10.5], [10.4, 8.4], [8.2, 5.4], [5.2, 1.6]];
  rings.forEach(([r0, r1], i) => P.cyl(r1, r0, 5, 0, 4.5 + i * 5, 0, snow && i > 3 ? snowC : i % 2 ? straw2 : straw, { seg: 10 }));
  P.cyl(.8, 1.6, 2.4, 0, 33.2, 0, straw2, { seg: 6 });
  P.box(6, 5.4, .8, 0, 4.7, 13.8, wood);
  P.profile(arch(3, 3), .8, 0, 7.4, 13.8, wood);
  P.pane(3, 3, Math.sin(.7) * 11.6, 14.5, Math.cos(.7) * 11.6, .7, 0xf2cc75, 1);
  // two bees and a honey jar
  for (const [x, y, z, yaw] of [[15.4, 24, 6, .8], [-13.6, 18, 10, -.6]]) {
    P.cyl(1, 1.2, 3.2, x, y, z, 0xf2c23a, { seg: 6, rz: Math.PI / 2, ry: yaw });
    P.cyl(1.25, 1.25, .9, x, y, z, 0x2e2a26, { seg: 6, rz: Math.PI / 2, ry: yaw });
    for (const s of [-1, 1]) P.pane(1.6, 2.2, x, y + 1.6, z + s * .3, yaw + s * .5, 0xe8f2f6, 0);
  }
  P.cyl(1.6, 1.6, 3, 10.4, 1.5, 13.4, 0xe0a03a, { seg: 6 });
  P.cyl(1.8, 1.8, .6, 10.4, 3.3, 13.4, wood, { seg: 6 });
  P.cyl(2.2, 1.6, 3.4, -10, 1.7, 13.6, 0xbf6a40, { seg: 7 });
  P.cyl(0, 2.8, 4.6, -10, 5.7, 13.6, 0xe89ab8, { seg: 6 });
}

/** look → its extra buildings, appended to fillers.js FILLERS[look] */
export const MORE_FILLERS = {
  mediterranean: [
    entry("olive-press", 44, 34, 29, 2, olivePress),
    entry("seaside-cafe", 50, 40, 32, 3, seasideCafe, { weight: 2 }),
    entry("dovecote", 30, 30, 51, 4, dovecote),
  ],
  steampunk: [
    entry("pumpHouse", 40, 30, 43, 2, pumpHouse, { weight: 2 }),
    entry("clockShop", 36, 28, 46, 3, clockShop),
    entry("steamTanks", 44, 30, 41, 5, steamTanks, { minSize: 1.1 }),
  ],
  mushroom: [
    entry("acornGranary", 32, 32, 41, 2, acornGranary, { weight: 2 }),
    entry("snailHouse", 46, 32, 37, 3, snailHouse),
    entry("beeSkep", 36, 36, 34, 4, beeSkep),
  ],
};

/**
 * What each island's main lines of work build (docs/M3b-world.md §3.4): the specialty buildings and
 * the small pieces. Modelled in a station's frame (millimetres, the worker at the origin facing +Z,
 * the building behind them at −Z), through the helpers stations.js hands over (P).
 *
 *   yard         工坊区   an open timber shed, a lumber stack, a jib crane           (edit: craft)
 *   engine       机械区   a brick engine hall, a sawtooth roof, gears, chimneys      (run: tend, at the M3a machine)
 *   library      图书馆   a stone library with columns, a tower of giant books       (read: study)
 *   observatory  天文台   a dome with a slit and a telescope                          (search: observe, at the M3a telescope)
 *   radioHut     电台     a radio hut, a lattice mast with a dish and a red light     (web: broadcast)
 *   guild        公会大厅 a half-timbered hall with banners and a quest board         (agent: muster)
 */
import { Color } from "three";
import { MAT, TAU } from "./geo.js";

const WOOD = 0xc8935a, WOOD_D = 0x8a5d38, PLANK = 0xe2b77c, STEEL = 0x9aa3b4, IRON = 0x4b4e55, BRICK = 0xb5654a, BRASS = 0xd49a45, STONE = 0xe9e2ee, STONE_D = 0xc9c1d6;
const SNOW = 0xf4f8fd;
const uvWall = (x, y, z) => [x + z, y];
const uvBrick = (x, y, z) => [x + z, y * 1.2];
const uvWood = (x, y, z) => [x + z, y];
const uvRoof = (x, y, z) => [x + z, y * 1.6];

/** a gabled roof over w (along x) × d, eaves at y0, ridge rh higher, centred at (x, z) */
function gable(P, { w, d, y0, rh, x = 0, z = 0, col, snow, ovr = 3 }) {
  const th = Math.atan2(rh, d / 2);
  const run = d / 2 + ovr, drop = ovr * Math.tan(th);
  const len = Math.hypot(run, rh + drop) + 0.6;
  for (const s of [1, -1]) {
    const cy = y0 + (rh - drop) / 2 + 0.8 * Math.cos(th), cz = z + (s * run) / 2 + 0.8 * s * Math.sin(th);
    P.box(w + 2 * ovr, 1.6, len, x, cy, cz, col, { rx: s * th, mat: MAT.roof, uv: uvRoof, lines: true });
    if (snow) P.box(w + 2 * ovr - 1, 0.9, len * 0.78, x, cy + 1.2 * Math.cos(th) + len * 0.1 * Math.sin(th), cz + s * (1.2 * Math.sin(th) - len * 0.1 * Math.cos(th)), SNOW, { rx: s * th, hull: false });
  }
  // gable triangles
  P.tri([[x - w / 2, y0, z + d / 2], [x - w / 2, y0 + rh, z], [x - w / 2, y0, z - d / 2]], 0xf1e8d8);
  P.tri([[x + w / 2, y0, z - d / 2], [x + w / 2, y0 + rh, z], [x + w / 2, y0, z + d / 2]], 0xf1e8d8);
}

const mix = (a, b, amount) => new Color(a).lerp(new Color(b), amount).getHex();

/** A glazed opening in the +Z wall. The opaque jambs sit forward of the glass. */
function sash(P, x, y, z, w, h, frame, glass = 0x91b3bb, panes = 2) {
  P.pane(w, h, x, y, z, 0, glass, 1);
  for (const sign of [-1, 1]) {
    P.box(0.85, h + 1.6, 1.4, x + sign * (w + 0.85) / 2, y, z + 0.24, frame, { hull: false });
    P.box(w + 2.4, 0.9, 1.8, x, y + sign * (h / 2 + 0.45), z + 0.35, frame, { hull: false });
  }
  for (let i = 1; i < panes; i++) P.box(0.55, h, 0.65, x + w * (i / panes - 0.5), y, z + 0.45, frame, { hull: false });
}

/** A portico with a timber or stone pediment facing +Z, ridge running into the building. */
function pediment(P, x, z, w, depth, eave, rise, face, roof, trim, snow) {
  const r = w / 2, slope = Math.atan2(rise, r);
  P.tri([[x - r, eave, z], [x + r, eave, z], [x, eave + rise, z]], face);
  P.box(w + 1.2, 1.3, depth, x, eave, z - depth / 2, trim, { hull: false });
  for (const side of [-1, 1]) {
    P.box(Math.hypot(r, rise) + 1.4, 1.35, depth + 1.1, x + side * r / 2, eave + rise / 2, z - depth / 2,
      snow ? SNOW : roof, { rz: -side * slope, mat: MAT.roof, uv: uvRoof });
    P.beam([x + side * r, eave, z + 0.6], [x, eave + rise, z + 0.6], 1.1, trim, false);
  }
}

// ---------------------------------------------------------------- the buildings

export const WORKS = {
  yard(P, { pal, snow }) {
    // the shed: a plank floor, posts, a back wall, half side walls, a gabled roof
    P.box(46, 1.2, 24, 0, 0.6, -26, WOOD, { mat: MAT.wood, uv: uvWood });
    for (const x of [-21.5, 0, 21.5]) for (const z of [-15, -36.5]) P.box(2.4, 29, 2.4, x, 14.5, z, WOOD_D, { mat: MAT.wood, uv: uvWood });
    for (let k = 0; k < 8; k++) P.box(44, 3, 1.1, 0, 2.6 + k * 3.3, -37, k % 2 ? PLANK : WOOD, { mat: MAT.wood, uv: uvWood, hull: k === 0 });
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) P.box(1.1, 3, 21, s * 22.4, 2.6 + k * 3.3, -26, k % 2 ? PLANK : WOOD, { mat: MAT.wood, uv: uvWood, hull: false });
    P.box(46, 2, 2, 0, 29, -15, WOOD_D, { mat: MAT.wood, uv: uvWood });
    gable(P, { w: 46, d: 24, y0: 30, rh: 11, z: -26, col: pal.roof, snow });
    const trim = mix(WOOD_D, pal.trim ?? WOOD_D, 0.48), iron = mix(IRON, pal.roof ?? IRON, 0.25);
    // Stone shoes isolate the timber from the ground; knee braces carry the open loading eave.
    for (const x of [-21.5, 0, 21.5]) {
      P.box(4.2, 3.4, 4.2, x, 1.7, -15, STONE_D, { mat: MAT.stone, uv: uvWall, hull: false });
      for (const s of [-1, 1]) if (Math.abs(x + s * 5.5) < 23) P.beam([x, 22, -15], [x + s * 5.5, 28, -15], 1.5, trim, false);
    }
    P.box(47, 1.3, 4.6, 0, 28, -13.8, iron, { hull: false });
    for (const x of [-12, 12]) {
      P.box(10, 1.3, 1.8, x, 26.8, -14, iron, { hull: false });
      P.glow(8.6, 0.72, 1.15, x, 26.12, -13.9, 0xffc477, 4);
    }
    // The high row of workshop lights is visible over the tool rack, even from across the plaza.
    for (const x of [-13.5, 0, 13.5]) sash(P, x, 23.5, -36.25, 11.2, 6.7, trim, 0xa8bab0, 2);
    P.box(9, 12, 5, 15, 7.2, -32, iron, { hull: false });
    for (const y of [4.4, 7.2, 10]) P.box(7.2, 0.65, 0.9, 15, y, -29.42, BRASS, { hull: false });
    // inside: a workbench with a saw and planks, tools on the back wall
    P.box(22, 1.4, 7, -6, 10.5, -31, PLANK, { mat: MAT.wood, uv: uvWood });
    for (const x of [-16, 4]) for (const z of [-28, -34]) P.box(1.2, 10, 1.2, x, 5, z, WOOD_D, { hull: false });
    P.box(10, 0.6, 2.6, -8, 11.6, -30.5, STEEL, { ry: 0.2, hull: false });
    P.box(3, 1.6, 2, -1, 12, -30.5, 0xc0392b, { hull: false });
    for (const [x, h] of [[-14, 10], [-10, 8], [10, 12], [14, 9]]) P.box(1.2, h, 0.6, x, 18 + h / 2, -36.2, x < 0 ? STEEL : WOOD_D, { hull: false });
    // a lumber stack beside it (planks across sticks)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) P.box(3.4, 1.4, 24, 26 + k * 3.8, 1 + r * 2.1, -10, (r + k) % 2 ? PLANK : WOOD, { mat: MAT.wood, uv: (x, y, z) => [z, x], hull: r === 0 && k === 0 });
    for (const z of [-19, -1]) P.box(16, 1, 1.4, 31.7, 0.5, z, WOOD_D, { hull: false });
    if (snow) P.box(16, 0.8, 23, 31.7, 9.4, -10, SNOW, { hull: false });
    // a jib crane: a timber mast, a boom out over the shed, a rope and a hanging beam, a counterweight
    P.box(3.2, 74, 3.2, -31, 37, -22, WOOD_D, { mat: MAT.wood, uv: uvWood });
    P.beam([-31, 8, -16], [-31, 30, -21], 1.4, WOOD);
    P.beam([-31, 8, -28], [-31, 30, -23], 1.4, WOOD);
    const heel = [-39, 70, -26], tip = [12, 70, -8];
    P.box(8, 6, 6, -40, 69, -26, iron, { mat: MAT.stone, uv: uvWall });
    P.cyl(3.7, 4.1, 3.4, -31, 71, -22, iron, { seg: 8, hull: false });
    P.beam(heel, tip, 2.3, trim);
    P.beam([-39, 73, -26], [12, 73, -8], 1.35, iron, false);
    for (let i = 0; i < 5; i++) {
      const a = i / 5, b = (i + 1) / 5;
      P.beam([-39 + 51 * a, 70, -26 + 18 * a], [-39 + 51 * b, 73, -26 + 18 * b], 0.9, iron, false);
    }
    P.beam([-31, 57, -22], [-9, 70, -15.4], 1.5, trim, false);
    P.box(4.8, 2, 3.9, 10, 70, -8.7, pal.accent ?? BRASS, { hull: false });
    P.cyl(0.36, 0.36, 23, 10, 57.5, -8.7, IRON, { seg: 5, hull: false });
    for (const s of [-1, 1]) P.beam([10, 46, -8.7], [10 + s * 4.8, 41, -8.7], 0.6, iron, false);
    P.box(16, 2.4, 2.8, 10, 40, -8.7, PLANK, { mat: MAT.wood, uv: uvWood });
  },

  engine(P, { pal, snow }) {
    // the hall: brick, a sawtooth roof with glass, big gears on its side, pipes to the machine
    P.box(46, 26, 28, 0, 13, -30, BRICK, { mat: MAT.stone, uv: uvBrick, lines: true });
    P.box(47, 2.4, 29, 0, 1.2, -30, 0x5a5560, { hull: false });
    P.box(47, 1.6, 29, 0, 26.6, -30, BRASS, { hull: false });
    const iron = mix(IRON, pal.roof ?? IRON, 0.40), copper = mix(BRASS, pal.trim ?? BRASS, 0.22);
    // Each tooth is a closed wedge over a northlight. The rear edge of the next tooth meets the glazing sill.
    const pitch = 28 / 3, rise = 7.4, tilt = Math.atan2(rise, pitch);
    for (let k = 0; k < 3; k++) {
      const back = -44 + k * pitch, front = back + pitch, bottom = 27, top = bottom + rise;
      P.box(46.6, 1.15, Math.hypot(pitch, rise), 0, (bottom + top) / 2 + 0.45, (back + front) / 2, snow ? SNOW : iron, { rx: -tilt, mat: MAT.roof, uv: uvRoof });
      for (const sign of [-1, 1]) {
        const pts = [[sign * 23, bottom, back], [sign * 23, bottom, front], [sign * 23, top, front]];
        P.tri(sign > 0 ? pts.reverse() : pts, copper);
      }
      sash(P, 0, (bottom + top) / 2, front, 44, rise - 1.2, iron, 0x9cc8ca, 6);
      P.box(47, 0.9, 1.5, 0, top + 0.45, front, copper, { hull: false });
    }
    for (const x of [-15, 15]) {
      sash(P, x, 14, -15.85, 8, 13, iron, 0xa2c4c6, 2);
      P.box(8, 0.75, 0.75, x, 15.6, -15.1, copper, { hull: false });
    }
    // Pilasters, a loading lintel and foundation vents give the machinery a framed service bay.
    for (const x of [-22, -7.7, 7.7, 22]) P.box(1.5, 23, 1.6, x, 14, -16, iron, { hull: false });
    for (const x of [-15, 15]) for (const y of [3.4, 4.9]) P.box(9, 0.6, 0.6, x, y, -15.65, iron, { hull: false });
    P.box(16.5, 1.6, 3.4, 0, 17.1, -15, copper, { hull: false });
    P.box(12, 16, 1, 0, 8, -15.7, 0x3d4a5c, { hull: false });
    for (const y of [4, 8, 12]) P.box(12.4, 0.8, 1.2, 0, y, -15.3, IRON, { hull: false });
    // gears on the side walls
    P.gear(11, 14, 23.6, 15, -27, BRASS, "x");
    P.gear(6, 9, 23.6, 22, -14.5, 0xb8863a, "x");
    P.gear(8, 11, -23.6, 13, -33, BRASS, "-x");
    // two chimneys with bands, smoking
    for (const [x, z, h] of [[-17, -40, 76], [17, -41, 64]]) {
      P.cyl(3.6, 4.4, h, x, h / 2, z, BRICK, { seg: 10, mat: MAT.stone, uv: uvBrick });
      for (const f of [0.55, 0.8]) P.cyl(4.6, 4.6, 1.6, x, h * f, z, 0xf3efe6, { seg: 10, hull: false });
      P.cyl(5.2, 4, 3, x, h + 1.5, z, IRON, { seg: 10 });
      P.cyl(3.8, 3.8, 0.45, x, h + 3.14, z, 0x353139, { seg: 10, hull: false });
      P.smoke(x, h + 3, z);
    }
    // a pipe from the hall over the worker's right to the machine's boiler (overhead: nothing to trip on)
    P.near(() => {
      const c = 0xc7773f;
      P.cyl(1.6, 1.6, 30, 15, 31, -15.6, c, { seg: 8 });
      P.cyl(1.6, 1.6, 37, 15, 46, 2.9, c, { seg: 8, rx: Math.PI / 2 });
      P.cyl(1.6, 1.6, 22, 15, 35, 21.4, c, { seg: 8 });
      P.cyl(1.6, 1.6, 5, 12.6, 24, 21.4, c, { seg: 8, rz: Math.PI / 2, hull: false });
      for (const [y, z] of [[46, -15.6], [46, 21.4], [24, 21.4]]) P.box(4.4, 4.4, 4.4, 15, y, z, BRASS, { hull: false });
      P.cyl(2.3, 2.3, 1.4, 15, 46, 2.9, BRASS, { seg: 8, rx: Math.PI / 2, hull: false });
    });
  },

  library(P, { pal, snow }) {
    // a stone library: a stepped plinth, four columns, an entablature, a gabled roof, tall windows
    P.box(44, 1.6, 34, 0, 0.8, -28, STONE_D, { mat: MAT.stone, uv: uvWall });
    P.box(44, 1.4, 4, 0, 2.2, -13.5, STONE_D, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(38, 24, 24, 0, 13.6, -32, STONE, { mat: MAT.wall, uv: uvWall, lines: true });
    const trim = mix(STONE_D, pal.trim ?? STONE_D, 0.21), binding = mix(WOOD_D, pal.accent ?? WOOD_D, 0.3);
    for (const x of [-15, -9, 9, 15]) {
      P.box(4.2, 2.2, 4.3, x, 3.3, -15.2, trim, { hull: false });
      P.cyl(1.35, 1.70, 19.2, x, 14, -15.2, 0xf8efd9, { seg: 8 });
      P.cyl(2.1, 1.45, 1.6, x, 24.1, -15.2, trim, { seg: 8, hull: false });
      P.box(4.4, 1.1, 4.4, x, 25.2, -15.2, STONE, { hull: false });
    }
    P.box(44, 3.2, 8, 0, 26.6, -17, STONE_D, { mat: MAT.stone, uv: uvWall });
    P.box(40, 2.6, 26, 0, 26.6, -32, STONE_D, { hull: false });
    gable(P, { w: 44, d: 34, y0: 28, rh: 9, z: -28, col: pal.roof ?? 0x5d6675, snow, ovr: 1.5 });
    pediment(P, 0, -11.9, 35, 17, 28.8, 10.5, STONE, pal.roof ?? IRON, trim, snow);
    P.disc(2.5, 0, 32.7, -11.66, binding);
    for (const x of [-10.8, 10.8]) sash(P, x, 13.7, -19.8, 7.2, 14, binding, 0xe1bc81, 2);
    P.box(8.2, 14, 1.2, 0, 8.5, -19.7, binding, { hull: false });
    sash(P, 0, 19, -19.7, 8.8, 3.5, trim, 0xe1bc81, 3);
    for (const x of [-1.9, 1.9]) P.box(2.9, 8, 0.55, x, 7, -18.88, WOOD_D, { hull: false });
    P.box(15, 2.2, 0.8, 0, 26.4, -12.75, binding, { hull: false });
    P.box(9, 0.45, 0.45, 0, 26.4, -12.15, BRASS, { hull: false });
    // Stack individual bindings: twin covers surround the inset page block and a rounded dark spine.
    const jackets = [0x8f4843, 0x416777, 0x626d53, 0x9a7344, 0x715470, pal.roof ?? 0x416777];
    let y = 0;
    for (let i = 0; i < 6; i++) {
      const w = 21.5 - i * 0.65, d = 15.6 - i * 0.42, h = 5.2 + (i % 3) * 0.76;
      const ry = Math.sin(i * 2.2) * 0.26, c = Math.cos(ry), sn = Math.sin(ry), color = jackets[i];
      const book = (bw, bh, bd, lx, ly, lz, col) => P.box(bw, bh, bd, 30 + c * lx + sn * lz, y + ly, -22 - sn * lx + c * lz, col, { ry, hull: false });
      book(w - 1.0, h - 1.3, d - 1.2, 0, h / 2, -0.12, 0xe9dabc);
      for (const cy of [0.36, h - 0.36]) book(w, 0.72, d, 0, cy, 0, color);
      book(w - 0.15, h, 1.45, 0, h / 2, d / 2 - 0.60, color);
      for (const bx of [-w * 0.35, w * 0.35]) book(0.6, h * 0.89, 0.45, bx, h / 2, d / 2 + 0.16, 0xc5a160);
      book(w * 0.33, 1.55, 0.40, 0, h / 2, d / 2 + 0.12, mix(color, BRASS, 0.37));
      y += h;
    }
    for (const sign of [-1, 1]) {
      const rz = sign * 0.23;
      P.box(9.3, 0.85, 13.2, 30 + sign * 4.5, y + 1.18, -22, binding, { rz, hull: false });
      P.box(8.8, 1.15, 12.6, 30 + sign * 4.45, y + 1.91, -22, snow ? SNOW : 0xffebc6, { rz, hull: false });
      for (const line of [-3, 0, 3]) P.box(5.8, 0.16, 0.28, 30 + sign * 4.25, y + 2.56, -22 + line, 0xbda988, { rz, hull: false });
    }
    // reading cushions where the readers sit
    P.near(() => { for (const x of [-11, 11]) P.box(11, 1.2, 9, x, 0.6, -0.5, pal.accent ?? 0xd9604c, { hull: false }); });
  },

  observatory(P, { pal, snow }) {
    const enamel = mix(0xbac7d2, pal.roof ?? 0x557689, 0.42), frame = mix(IRON, pal.trim ?? IRON, 0.30);
    const radius = 17.6, base = 23, cz = -30;
    P.cyl(17, 17.6, 22, 0, 11, cz, mix(STONE, pal.wall ?? STONE, 0.48), { seg: 20, mat: MAT.wall, uv: uvWall });
    P.cyl(17.8, 18.1, 3, 0, 1.5, cz, frame, { seg: 20, hull: false });
    P.cyl(18.4, 18.4, 2, 0, 22, cz, frame, { seg: 20, hull: false });
    P.cyl(17.3, 17.4, 0.55, 0, 22.88, cz, 0x323947, { seg: 20, hull: false });
    P.cyl(6.2, 7.4, 6.2, 0, 26, cz, frame, { seg: 12, hull: false });
    for (const side of [-1, 1]) P.box(1.4, 7.2, 4.4, side * 3.6, 29.4, cz, frame, { hull: false });
    // Two sliding shell halves leave a real meridian slot. Their rolled edges surround the telescope.
    const gap = 0.21, arcs = 12, rings = 5;
    for (const side of [-1, 1]) {
      const shell = (j, k) => {
        const longitude = gap + (Math.PI / 2 - gap) * j / rings, arc = Math.PI * k / arcs;
        return [side * radius * Math.sin(longitude), base + radius * Math.cos(longitude) * Math.sin(arc), cz + radius * Math.cos(longitude) * Math.cos(arc)];
      };
      const face = (a, b, c, col) => P.tri(side > 0 ? [a, b, c] : [c, b, a], col);
      for (let k = 0; k < arcs; k++) {
        for (let j = 0; j < rings; j++) {
          const a = shell(j, k), b = shell(j + 1, k), c = shell(j + 1, k + 1), d = shell(j, k + 1);
          const col = snow && k > 2 && k < 9 ? SNOW : j === 2 ? mix(enamel, STEEL, 0.45) : enamel;
          if (j < rings - 1) face(a, b, c, col);
          face(a, c, d, col);
        }
        P.beam(shell(0, k), shell(0, k + 1), 1.35, frame, false);
      }
    }
    const tilt = 0.68, dir = [Math.sin(tilt), Math.cos(tilt)];
    const tube = (r0, r1, len, t, col) => P.cyl(r0, r1, len, 0, base + 3 + dir[1] * t, cz + dir[0] * t, col, { seg: 12, rx: tilt, hull: false });
    tube(2.9, 2.5, 24, 15, frame);
    tube(3.5, 3.5, 2.2, 26, BRASS);
    tube(2.85, 2.85, 0.4, 27.15, 0x75a8be);
    for (const a of [-1.3, -0.72, 0.72, 1.3, 2.2, -2.2]) {
      const si = Math.sin(a), co = Math.cos(a);
      P.pane(3.4, 6.5, si * 17.45, 14, cz + co * 17.45, a, 0xc3ad91, 1);
      P.box(5, 0.85, 1.8, si * 17.4, 10.5, cz + co * 17.4, frame, { ry: a, hull: false });
    }
    P.box(7, 12, 1, 0, 6, cz + 17.4, frame, { hull: false });
    P.box(9.5, 1.1, 2.6, 0, 12.6, cz + 17.45, BRASS, { hull: false });
    P.disc(1.45, 0, 9, cz + 17.99, 0x99b7be);
    P.cyl(0.45, 0.65, 9, 0, 43.8, cz - 8, frame, { seg: 5, hull: false });
    P.star(3, 0, 49, cz - 8, pal.accent ?? BRASS);
  },

  radioHut(P, { pal, snow }) {
    // a wooden hut with a flat roof and a window, a lattice mast with a dish and a red light, wires
    P.box(30, 18, 18, -2, 9, -25, 0xd9b48a, { mat: MAT.wood, uv: (x, y, z) => [y * 0.3, x + z], lines: true });
    P.box(34, 2, 22, -2, 19, -25, pal.roof ?? 0x5d6675, { mat: MAT.roof, uv: uvRoof });
    if (snow) P.box(32, 1, 20, -2, 20.3, -25, SNOW, { hull: false });
    const frame = mix(IRON, pal.trim ?? IRON, 0.36), lacquer = mix(0xac5044, pal.accent ?? 0xac5044, 0.36);
    P.box(31.4, 2.2, 19.4, -2, 1.1, -25, frame, { mat: MAT.stone, uv: uvWall, hull: false });
    sash(P, -7, 11.2, -15.85, 12.6, 8, frame, 0x97bfc4, 3);
    for (const x of [-16.4, 12.4]) P.box(1.1, 16, 1.2, x, 9.5, -16, frame, { hull: false });
    P.box(15, 1.1, 3, -7, 16.9, -14.9, frame, { hull: false });
    P.box(10, 5.6, 7, -7, 22.7, -28, pal.wall ?? STONE, { mat: MAT.wall, uv: uvWall, hull: false });
    for (const y of [21.4, 22.9, 24.4]) P.box(8.8, 0.65, 1.1, -7, y, -24.45, frame, { hull: false });
    P.box(12, 1.15, 9, -7, 26, -28, pal.roof ?? IRON, { hull: false });
    P.box(7, 13, 0.8, 7, 6.5, -15.7, 0x6b3f22, { hull: false });
    P.box(6, 4, 0.6, 7, 15.5, -15.6, 0xff6b5b, { hull: false });
    P.cyl(0.4, 0.4, 14, -12, 27, -28, IRON, { seg: 4, hull: false });
    const mx = 26, mz = -26, H = 112;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.4;
      P.beam([mx + Math.cos(a) * 6, 0, mz + Math.sin(a) * 6], [mx + Math.cos(a) * 1.2, H, mz + Math.sin(a) * 1.2], 1.2, k ? STEEL : 0xd9483b);
    }
    const mastAt = (angle, height) => {
      const radius = 6 - 4.8 * height / H;
      return [mx + Math.cos(angle) * radius, height, mz + Math.sin(angle) * radius];
    };
    for (let y = 12; y < H - 10; y += 16) {
      for (let k = 0; k < 3; k++) {
        const a0 = (k / 3) * TAU + 0.4, a1 = ((k + 1) / 3) * TAU + 0.4;
        P.beam(mastAt(a0, y), mastAt(a1, y), 0.8, frame, false);
        P.beam(mastAt(a0, y), mastAt(a1, y + 16), 0.68, y < 44 ? lacquer : STEEL, false);
        P.beam(mastAt(a1, y), mastAt(a0, y + 16), 0.52, STEEL, false);
      }
    }
    for (const y of [46, 76]) {
      P.cyl(5.3, 4.6, 2, mx, y, mz, frame, { seg: 6, hull: false });
      P.box(5.4, 1.1, 2.5, mx, y + 1.35, mz + 2, lacquer, { hull: false });
    }
    P.dish(9, mx - 3, 74, mz + 3, -0.6, 0.5, 0xf1f4f8);
    P.glow(2.6, 2.6, 2.6, mx, H + 1.5, mz, 0xff4a3a, 2);
    // wires from the mast to the hut
    P.beam([mx, 80, mz], [-2, 20, -25], 0.35, 0x3e4554, false);
    P.beam([mx, 60, mz], [-14, 20, -25], 0.35, 0x3e4554, false);
  },

  guild(P, { pal, snow }) {
    // a hall: stone below, half-timbered above, a big gabled roof, banners, a sign, a quest board
    P.box(48, 14, 28, 0, 7, -32, STONE, { mat: MAT.stone, uv: uvWall, lines: true });
    P.box(48, 14, 28, 0, 21, -32, pal.wall ?? 0xf4efe6, { mat: MAT.wall, uv: uvWall, lines: true });
    for (const x of [-24, -12, 0, 12, 24]) P.box(1.6, 14, 1.2, x, 21, -17.6, 0x5b4636, { hull: false });
    P.box(48.6, 1.6, 1.4, 0, 14.4, -17.6, 0x5b4636, { hull: false });
    P.box(48.6, 1.6, 1.4, 0, 27.4, -17.6, 0x5b4636, { hull: false });
    for (const s of [-1, 1]) for (const x of [-18, -6, 6, 18]) P.beam([x - 5 * s, 15, -17.5], [x + 5 * s, 27, -17.5], 1, 0x5b4636, false);
    gable(P, { w: 48, d: 28, y0: 28, rh: 16, z: -32, col: pal.roof ?? 0x8a3b30, snow, ovr: 3 });
    const carved = mix(WOOD_D, pal.trim ?? WOOD_D, 0.45);
    pediment(P, 0, -13.9, 22, 12, 20, 10, pal.wall ?? STONE, pal.roof ?? IRON, carved, snow);
    for (const x of [-9.4, 9.4]) {
      P.box(2, 19, 2.2, x, 9.5, -15, carved, { mat: MAT.wood, uv: uvWood });
      P.box(3.1, 3, 3.1, x, 1.5, -15, STONE_D, { hull: false });
      P.beam([x, 15, -15], [x * 0.60, 19, -15], 1.25, carved, false);
    }
    P.disc(2.2, 0, 23.1, -13.7, BRASS);
    P.box(13, 1.1, 3, 0, 0.55, -15.5, STONE_D, { mat: MAT.stone, uv: uvWall, hull: false });
    // the double door, lanterns and notice board
    P.box(12, 13, 0.8, 0, 6.5, -17.7, 0x6b3f22, { hull: false });
    P.box(0.6, 13, 1, 0, 6.5, -17.3, 0x3a2418, { hull: false });
    for (const s of [-1, 1]) P.glow(2.2, 3, 2.2, s * 9, 11, -16.6, 0xf6dc94, 1);
    for (const x of [-19, 19]) sash(P, x, 21, -17.05, 6.2, 7, carved, 0xdabd88, 2);
    // The hall's side bays repeat the timber frame beneath the gable.
    for (const sign of [-1, 1]) {
      const x = sign * 24.4;
      P.box(1.5, 1.55, 28.6, x, 14.4, -32, carved, { hull: false });
      for (const z of [-45, -32, -19]) P.box(1.4, 14, 1.3, x, 21, z, carved, { hull: false });
      for (const z of [-38.6, -25.4]) {
        P.box(1.5, 8.3, 8.4, x, 21, z, carved, { hull: false });
        P.pane(6.8, 6.8, x + sign * 0.9, 21, z, sign * Math.PI / 2, 0xc7aea0, 1);
        P.box(1, 0.63, 6.8, x + sign * 1.05, 21.8, z, carved, { hull: false });
      }
      P.beam([x, 28, -44.3], [x, 39, -34.8], 1.1, carved, false);
      P.beam([x, 28, -19.7], [x, 39, -29.2], 1.1, carved, false);
    }
    // banners hanging from the eaves (accent colour, gold crest)
    for (const x of [-12.8, 12.8]) {
      P.box(4.7, 18, 0.5, x, 18, -15.7, pal.accent ?? 0xc0392b, { hull: false });
      P.tri([[x - 2.35, 9, -15.44], [x, 6.3, -15.44], [x + 2.35, 9, -15.44]], pal.accent ?? 0xc0392b);
      P.box(5.7, 0.75, 0.78, x, 26.8, -15.68, BRASS, { hull: false });
      P.disc(1.35, x, 20, -15.36, 0xf2c45c);
      P.tri([[x - 1.35, 15.2, -15.36], [x, 12.8, -15.36], [x + 1.35, 15.2, -15.36]], 0xf2c45c);
    }
    P.box(16, 5, 1, 0, 16, -16.9, 0xf2c45c, { hull: false });
    P.box(14, 3.4, 1.2, 0, 16, -16.6, 0x5b2a20, { hull: false });
    // the quest board beside the door: cork with notes
    P.box(9, 11, 1, 18.5, 7.5, -17.2, 0xb48a5a, { hull: false });
    for (const [x, y, c] of [[16.5, 10, 0xfff4d6], [20, 9.5, 0xffe07a], [17.5, 6, 0xfff4d6], [20.5, 5.5, 0x9fe0b6]]) P.box(2.6, 3, 0.4, x, y, -16.6, c, { hull: false });
  },
};

// ---------------------------------------------------------------- small pieces (the other lines of work)

export const PIECES = {
  workshop(P, { pal = {} } = {}) {
    const frame = mix(WOOD_D, pal.trim ?? WOOD_D, 0.30);
    // The open bench has a lower lumber rack, a pegboard and a screw vise on its front apron.
    P.box(19, 1.6, 10.6, 1.5, 9.2, -0.8, PLANK, { mat: MAT.wood, uv: uvWood });
    for (const x of [-6.4, 9.4]) for (const z of [-4.8, 3.4]) P.box(1.5, 8.6, 1.5, x, 4.3, z, frame);
    P.box(17.4, 2.2, 1.1, 1.5, 7.7, 3.55, frame);
    P.box(17.2, 0.85, 7.8, 1.5, 2.4, -0.7, frame, { hull: false });
    for (const z of [-2.8, 0.2]) P.box(14.8, 1.35, 2.2, 1, 3.45, z, WOOD, { hull: false });
    P.box(17.8, 8.8, 1, 1.5, 14.3, -5.4, mix(PLANK, WOOD_D, 0.24), { mat: MAT.wood, uv: uvWood });
    P.box(19.4, 1.1, 2.1, 1.5, 19, -5.4, frame);
    for (const [x, len] of [[-5, 4.4], [-2.6, 3.6], [-0.2, 4.6]]) {
      P.box(0.77, len, 0.75, x, 15.2, -4.57, STEEL, { hull: false });
      P.box(1.04, 1.8, 1.05, x, 12.8, -4.48, frame, { hull: false });
    }
    P.box(4.7, 1.6, 1.25, 5.2, 16.9, -4.5, IRON);
    P.box(0.85, 4.5, 0.85, 5.1, 14.1, -4.45, WOOD_D);
    P.box(4.1, 2.3, 1.5, 5.5, 9.7, 4.8, pal.roof ?? IRON);
    P.cyl(0.6, 0.6, 2.4, 5.5, 9.5, 5.9, STEEL, { rx: Math.PI / 2, seg: 6, hull: false });
    P.box(3.2, 0.5, 0.55, 5.5, 9.5, 7, BRASS, { rz: 0.35, hull: false });
    P.box(4.4, 0.64, 8.6, 5.15, 10.32, 0.15, 0xe5be83, { mat: MAT.wood, uv: uvWood, hull: false });
    // A hand plane resting on its sole; its sloped iron projects through the brass body.
    P.box(4.2, 0.92, 2.0, -3.1, 10.46, 1.0, BRASS, { ry: 0.18, hull: false });
    P.box(0.74, 1.85, 1.65, -3.05, 11.37, 0.98, STEEL, { rz: -0.39, hull: false });
    P.box(1.0, 1.52, 1.16, -4.4, 11.2, 1.2, WOOD_D, { rz: 0.27, hull: false });
    // A split log is clamped on the separate trestle at the end.
    for (const z of [-6.2, 5.8]) for (const s of [-1, 1]) P.beam([13.5 + s * 2.1, 0, z + s * 0.7], [13.5, 5.5, z], 0.95, frame, false);
    P.box(3, 1.6, 15.3, 13.5, 6.2, -0.4, WOOD, { mat: MAT.wood, uv: uvWood });
  },
  machine(P, { pal = {} } = {}) {
    const frame = mix(IRON, pal.roof ?? IRON, 0.52), casing = mix(0x4d8982, pal.trim ?? STEEL, 0.18);
    P.box(21, 1.4, 11.6, 3, 0.7, 0.8, frame);
    for (const x of [-4.8, 4.8]) P.box(2.6, 3.8, 7.6, x, 3.1, -0.5, IRON);
    P.cyl(3.6, 3.6, 11, 0, 7.4, -0.5, casing, { rz: Math.PI / 2, seg: 12 });
    for (const x of [-5.6, -2.4, 2.4, 5.6]) P.cyl(3.9, 3.9, 0.72, x, 7.4, -0.5, BRASS, { rz: Math.PI / 2, seg: 12, hull: false });
    P.cyl(1, 1, 5, 7.6, 7.4, -0.5, STEEL, { rz: Math.PI / 2, seg: 8 });
    P.box(4.4, 6.2, 4.1, 9.8, 4.4, -0.5, frame);
    // The gaps between spokes stay open against the cast pump body.
    const cx = 2.2, cy = 8.2, r = 5.1, z = 6;
    for (let i = 0; i < 12; i++) {
      const a = TAU * i / 12, b = TAU * (i + 1) / 12, end = [cx + r * Math.cos(a), cy + r * Math.sin(a), z];
      P.beam(end, [cx + r * Math.cos(b), cy + r * Math.sin(b), z], 1.0, BRASS, false);
      if (i % 2 === 0) P.beam([cx, cy, z], end, 0.8, frame, false);
    }
    P.cyl(1.35, 1.35, 1.45, cx, cy, z, BRASS, { rx: Math.PI / 2, seg: 8 });
    P.cyl(1.32, 1.6, 16, -5, 16, -2, IRON, { seg: 8 });
    P.cyl(2.1, 1.5, 2, -5, 24.8, -2, BRASS, { seg: 8 });
    P.smoke(-5, 26, -2);
    // The return line enters the pump casting and tees into the exhaust jacket.
    P.cyl(0.68, 0.68, 6.8, 4.5, 12.6, -2.4, BRASS, { seg: 7 });
    P.cyl(0.68, 0.68, 9.6, -0.25, 16, -2.4, BRASS, { rz: Math.PI / 2, seg: 7 });
    P.cyl(1.03, 1.12, 1.05, 4.5, 10.4, -2.4, frame, { seg: 8, hull: false });
    P.box(1.6, 1.6, 1.6, 4.5, 16, -2.4, casing, { hull: false });
    P.box(4.2, 4.2, 2, 0, 13, -0.4, frame);
    P.disc(1.5, 0, 13, 0.69, 0xe6d6af);
    P.box(0.28, 1.5, 0.32, 0.2, 13.25, 0.88, IRON, { rz: -0.6, hull: false });
  },
  library(P, { pal }) {
    const enamel = mix(pal.roof ?? IRON, 0x456e72, 0.45), paper = 0xf4e3bd;
    // A two-wheel lending cart, with an open reading copy on its sloping display shelf.
    for (const sign of [-1, 1]) {
      const z = 0.3 + sign * 5.35;
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12, b = (i + 1) * TAU / 12;
        const point = t => [-2 + 3.05 * Math.cos(t), 3.35 + 3.05 * Math.sin(t), z];
        P.beam(point(a), point(b), 0.65, IRON, false);
        if (i % 2 === 0) P.beam([-2, 3.35, z], point(a), 0.43, WOOD_D, false);
      }
      P.cyl(0.9, 0.9, 1.15, -2, 3.35, z, BRASS, { rx: Math.PI / 2, seg: 8, hull: false });
      P.beam([5.7, 5.2, z * 0.80], [9.1, 10.2, z * 0.80], 0.85, WOOD_D, false);
    }
    P.cyl(0.65, 0.65, 11.1, -2, 3.35, 0.3, IRON, { rx: Math.PI / 2, seg: 8, hull: false });
    for (const z of [-3.6, 4.2]) P.box(1.5, 2.05, 1.5, -2, 4.14, z, enamel, { hull: false });
    P.box(0.9, 0.95, 9.1, 9.1, 10.2, 0.3, WOOD_D);
    P.box(16, 1.2, 9.8, -1.1, 5.4, 0.3, enamel);
    P.box(1.05, 5, 1.05, 6.2, 2.5, 0.3, WOOD_D);
    for (const x of [-8.45, 5.95]) P.box(0.95, 6.7, 9.3, x, 9, 0.3, enamel);
    P.box(15, 5.6, 0.9, -1.1, 8.5, -4.3, WOOD);
    const jackets = [pal.accent ?? BRASS, 0x427a73, 0xab6659, 0x486489, 0xa28c5b, 0x765a70];
    for (let i = 0; i < 8; i++) {
      const x = -7.25 + i * 1.62, h = 4.7 + (i % 3) * 0.75;
      P.box(1.35, h, 4.6, x, 6.1 + h / 2, 1.5, jackets[i % jackets.length], { rz: i === 7 ? -0.12 : 0, hull: false });
      P.box(1.05, 0.39, 0.3, x, 7.35, 3.83, BRASS, { hull: false });
    }
    P.box(16.3, 0.85, 8.9, -1.1, 12.3, -0.35, enamel, { rx: 0.16 });
    for (const sign of [-1, 1]) {
      P.box(5.7, 0.65, 6.8, -1.1 + sign * 2.8, 13.24, -0.1, pal.trim ?? WOOD_D, { rz: sign * 0.23, rx: 0.15, hull: false });
      P.box(5.4, 0.7, 6.4, -1.1 + sign * 2.65, 13.85, -0.1, paper, { rz: sign * 0.23, rx: 0.15, hull: false });
      for (const dz of [-1.2, 0.3, 1.65]) {
        const inkY = 14.26 - dz * Math.sin(0.15);
        P.box(3.45, 0.12, 0.21, -1.1 + sign * 2.65, inkY, -0.1 + dz, 0xb8a17c, { rz: sign * 0.23, rx: 0.15, hull: false });
      }
    }
    P.box(1, 0.32, 3.1, 0.15, 13.4, 2.55, 0xa7464b, { rx: 0.20, hull: false });
  },
  observatory(P, { pal = {} } = {}) {
    const blue = mix(0x315778, pal.roof ?? IRON, 0.26), paperStar = 0xf4d99c;
    const pivot = [-2, 10.8, -1.8];
    for (const foot of [[-5.7, 0, -5.7], [1.2, 0, -5.4], [-2, 0, 4.1]]) P.beam(pivot, foot, 1.05, WOOD_D);
    P.cyl(2.5, 2, 1.8, -2, 11, -1.8, BRASS, { seg: 9 });
    for (const s of [-1, 1]) P.box(0.85, 4.2, 2.0, -2 + s * 1.9, 13, -1.8, blue);
    const angle = 0.96, tube = (r0, r1, len, t, color) => P.cyl(r0, r1, len, -2, 15 + Math.cos(angle) * t, -1.8 + Math.sin(angle) * t, color, { rx: angle, seg: 10 });
    tube(2.35, 1.45, 11.2, 1.2, BRASS); tube(2.55, 2.3, 6.6, 8.5, blue);
    tube(2.75, 2.75, 1.2, 12.0, BRASS); tube(2.12, 2.12, 0.35, 12.68, 0x8abacb);
    tube(0.95, 0.95, 2.8, -5.7, IRON);
    // A star chart has its own easel beside the tripod.
    P.beam([0.3, 0, 7.8], [2.8, 10, 8.6], 0.8, WOOD_D, false);
    P.beam([5.6, 0, 8], [3.4, 10, 8.6], 0.8, WOOD_D, false);
    P.beam([3, 0, 13.7], [3.0, 7.7, 8.4], 0.7, WOOD_D, false);
    P.box(6, 7.6, 0.8, 3.0, 9.1, 8.6, BRASS);
    P.box(5.3, 6.8, 0.35, 3, 9.1, 9.16, blue, { hull: false });
    const stars = [[1, 10.2], [2.65, 11.6], [4.9, 9.4], [3.7, 7.2]];
    stars.forEach(([x, y], i) => { P.disc(0.30, x, y, 9.39, paperStar); if (i) P.beam([...stars[i - 1], 9.37], [x, y, 9.37], 0.14, paperStar, false); });
  },
  radio(P, { pal = {} } = {}) {
    const shell = mix(0x426865, pal.roof ?? IRON, 0.27);
    P.box(10, 1.25, 10.3, 0, 0.625, 0.3, IRON);
    for (const x of [-4.1, 3.7]) P.box(1, 5.4, 6.8, x, 3.65, 1.25, WOOD_D);
    P.box(10.2, 1.1, 7.4, -0.15, 6.3, 1.35, WOOD);
    P.box(8.5, 5.6, 4.8, 0, 9.65, 0.65, shell);
    P.box(7.6, 4.6, 0.48, 0, 9.65, 3.15, 0x30434b, { hull: false });
    P.pane(3.1, 1.45, -1.65, 10.65, 3.46, 0, 0xd6b375, 1);
    for (const x of [-2.4, -0.85, 1.7]) P.disc(0.60, x, 8.8, 3.54, BRASS);
    for (const y of [9.8, 10.6, 11.4]) P.box(2.2, 0.30, 0.4, 2.1, y, 3.47, STEEL, { hull: false });
    // Fold-out antenna and a stay terminate on the same equipment skid as the receiver.
    P.cyl(0.63, 1, 31, -3.25, 16.3, -3.6, STEEL, { seg: 7 });
    P.beam([-3.25, 27, -3.6], [-0.55, 29, -3.6], 0.70, BRASS, false);
    P.beam([-0.55, 29, -4.5], [-0.55, 33, 4.55], 0.77, shell, false);
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      P.box(9.8 - 3.7 * t, 0.51, 0.55, -0.55, 29 + 4 * t, -4.5 + 9.05 * t, STEEL, { hull: false });
    }
    P.box(1.7, 0.5, 1.5, -4.08, 7.08, 4.0, IRON, { hull: false });
    P.cyl(0.34, 0.40, 1.83, -4.08, 8.12, 4.0, BRASS, { seg: 6, hull: false });
    P.cyl(0.81, 0.73, 1.95, -4.08, 9.52, 4.0, STEEL, { seg: 8, rx: -0.22, hull: false });
    P.beam([-3.25, 21.5, -3.6], [4.15, 1, -3.6], 0.33, IRON, false);
    P.glow(1.24, 1.5, 1.24, -3.25, 32.5, -3.6, 0xfc7456, 4);
  },
  guild(P, { pal }) {
    const wood = mix(WOOD_D, pal.trim ?? WOOD_D, 0.4), cloth = pal.roof ?? 0x3d5d80;
    // A double-post contract board with a pitched cap and a swallowtail standard.
    for (const x of [-5.85, 6.9]) {
      P.box(1.30, 23, 1.45, x, 11.5, 0, wood);
      P.box(2.7, 2.3, 2.8, x, 1.15, 0, STONE_D);
    }
    P.box(14, 12.3, 1.2, 0.55, 14.3, -0.05, wood);
    P.box(12.5, 10.6, 0.6, 0.55, 14.2, 0.71, 0xbb956a, { hull: false });
    for (const [x, y, w, h, col, rot] of [[-3.4, 15.4, 3.9, 5, 0xf5e4bd, -0.08], [1.2, 13.1, 3.2, 4.6, 0xe6c28e, 0.10], [3.8, 16.2, 2.3, 3.3, 0xe2d6b9, 0.06]]) {
      P.box(w, h, 0.25, x, y, 1.13, col, { rz: rot, hull: false });
      P.disc(0.32, x, y + h * 0.32, 1.33, 0x9e4d40);
      for (const f of [-0.10, -0.27]) P.box(w * 0.63, 0.14, 0.11, x, y + h * f, 1.29, 0x987c62, { rz: rot, hull: false });
    }
    for (const side of [-1, 1]) P.box(8.55, 0.92, 3.1, 0.55 + side * 3.83, 22.3, 0, cloth, { rz: -side * 0.36 });
    P.box(15.3, 1.12, 2, 0.55, 20.55, 0, wood);
    P.box(0.72, 5, 0.8, -5.8, 24.1, 0, BRASS);
    P.box(4.3, 2.4, 0.42, -3.85, 25.3, 0, cloth);
    P.tri([[-1.7, 26.5, 0.22], [-1.7, 24.1, 0.22], [0.55, 26.5, 0.22]], cloth);
  },
};

/** The station kind for each specialty (growth.specialty[].kind). */
export const WORK_OF = { workshop: "yard", machine: "engine", library: "library", observatory: "observatory", radio: "radioHut", guild: "guild" };

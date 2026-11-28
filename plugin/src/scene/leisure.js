/** Furniture and local leisure activities. Slots [x,z,yaw] and block radii use
 * model millimetres, yaw is in radians from +Z. Pair activities need both slots. */
import { MAT } from "./geo.js";

function easternQuad(P, a, b, c, d, color) {
  P.tri([a, b, c], color);
  P.tri([a, c, d], color);
}

// Arcade cabinet side profile, swept between the two side panels. Z increases away from the player.
function easternArcadeBody(P) {
  const w = 9.7, side = 0x514569, dark = 0x2d3047;
  const levels = [[.8, 10.2, 24], [11.8, 10.2, 24], [13, 7.4, 24], [14.2, 7.4, 24],
  [15.7, 12.8, 24], [28.1, 16.7, 24], [29.4, 13.6, 24], [34.4, 13.6, 24]];
  const corners = ([y, f, b]) => [[-w, y, f], [w, y, f], [w, y, b], [-w, y, b]];
  for (let i = 0; i < levels.length - 1; i++) {
    const lo = corners(levels[i]), hi = corners(levels[i + 1]);
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      easternQuad(P, lo[j], hi[j], hi[k], lo[k], j % 2 ? side : dark);
    }
  }
  const [a, b, c, d] = corners(levels[levels.length - 1]);
  easternQuad(P, a, d, c, b, dark);
}

const pondCarp = [[-4, 36, -.54, 1, 0xd2784c], [5.4, 39, 1.1, .77, 0xe3bc70]];

// Two shallow reliefs on the otherwise opaque pond, whose waterline is 8.5 mm below the bank.
function pondKoi(P, x, z, yaw, size, color) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (a, h, b) => [x + size * (a * c + b * s), -8.15 + size * h, z + size * (b * c - a * s)];
  const body = [[0, 4.15], [1.3, 3.15], [1.65, 1.35], [1.2, -.7], [.45, -2.9],
  [-.45, -2.9], [-1.2, -.7], [-1.65, 1.35], [-1.3, 3.15]];
  for (let i = 0; i < body.length; i++) {
    const [a, b] = body[i], [d, e] = body[(i + 1) % body.length];
    P.tri([at(0, .52, .8), at(a, .09, b), at(d, .09, e)], i === 2 || i === 6 ? 0xf0dfb4 : color);
  }
  P.tri([at(0, .11, -2.5), at(1.75, .07, -4.5), at(0, .09, -4)], color);
  P.tri([at(0, .11, -2.5), at(0, .09, -4), at(-1.75, .07, -4.5)], color);
}

const easternLeisure = {
  cyberpunk: [{
    id: "arcade-cabinet", activity: "arcade-cabinet", pose: "arcade", prop: null, pair: false,
    slots: [[0, 0, 0]], blocks: [[-4.6, 17.1, 6.8], [4.6, 17.1, 6.8], [0, 22.4, 6.3]],
    build(P, { pal }) {
      const cyan = 0x52ece5, pink = 0xf07dac, dark = 0x282e44;
      P.box(18, 1.3, 12, 0, .65, 17.1, 0x25283b);
      easternArcadeBody(P);
      for (const s of [-1, 1]) {
        P.beam([s * 9.6, 16, 12.7], [s * 9.6, 28.1, 16.5], .9, cyan, false);
        P.glow(.75, 3.7, 8.2, s * 9.65, 31.7, 19.1, pal.accent, 2);
        P.box(1, 2.3, 7.1, s * 9.8, 7.4, 16.9, pal.accent, { rx: -.32 });
      }
      const angle = Math.atan2(3.9, 12.4), sn = Math.sin(angle), cs = Math.cos(angle);
      const pixel = (w, h, x, v, relief, color) => P.box(w, h, .5, x, 22 + cs * v + sn * relief,
        14.55 + sn * v - cs * relief, color, { rx: angle, hull: false });
      pixel(17, 11.3, 0, .1, .2, 0x728495);
      pixel(15.3, 9.9, 0, .1, .5, 0x183544);
      // A ship under two enemy sprites, with a shot between them.
      pixel(3.5, .85, .4, -2.9, .83, cyan);
      pixel(1.1, 1.65, .4, -2.3, .84, cyan);
      pixel(.5, 1.25, .4, .1, .83, 0xffdf85);
      for (const x of [-3.9, 3.3]) {
        pixel(2.6, 1.15, x, 2.5, .83, pink);
        for (const s of [-1, 1]) pixel(.68, .72, x + s * .95, 1.75, .83, pink);
      }
      P.box(16.3, 3.4, .7, 0, 31.7, 13.35, dark);
      P.glow(6.3, 1.2, .48, -2.8, 31.7, 12.9, cyan, 2);
      P.glow(4.1, 1.2, .48, 3.9, 31.7, 12.9, pink, 2);
      P.cyl(.58, .7, 1.1, -3.2, 14.6, 8.8, 0xb8b8cb, { seg: 6 });
      P.cyl(1.22, 1.24, 1.4, -3.2, 15.4, 8.8, 0xe86583, { seg: 8 });
      for (const [x, c] of [[3.2, cyan], [5.55, pink]]) P.cyl(.8, .95, .48, x, 14.38, 8.8, c, { seg: 8 });
      P.box(3.8, 4.2, .6, 3.9, 6.6, 10, 0x687080);
      P.box(1.65, .43, .48, 3.9, 7.45, 9.58, dark);
    },
  }],
  chinese: [
    {
      id: "go-table", activity: "go-table", pose: "chess", prop: null, pair: true,
      slots: [[0, -19.1, 0], [0, 19.1, Math.PI]], blocks: [[-6.3, 0, 7], [6.3, 0, 7]],
      build(P) {
        const stone = 0x909b92, wood = 0xc59c62, line = 0x634e3c;
        for (const s of [-1, 1]) {
          // Grounded seated poses can use the feathered edge; the raised lip shows behind the body.
          P.cyl(6.55, 6.95, .72, 0, .36, s * 20.15, stone, { seg: 10 });
          P.box(8.3, .95, 2.35, 0, .475, s * 24.9, 0xa6afa2, { hull: false });
        }
        P.box(10.2, 1.2, 7.6, 0, .6, 0, 0x9b9b89);
        P.box(7.5, 2.95, 6, 0, 2.4, 0, stone);
        P.box(23, .75, 8, 0, 3.95, 0, 0x80684c);
        P.box(13.6, 1.25, 13.6, 0, 4.575, 0, wood, { mat: MAT.wood });
        // Nine lines in each direction, with stones sitting on intersections.
        for (let i = -4; i <= 4; i++) {
          const p = 1.55 * i, u = .105, a = 6.2;
          easternQuad(P, [p - u, 5.214, a], [p + u, 5.214, a], [p + u, 5.214, -a], [p - u, 5.214, -a], line);
          easternQuad(P, [-a, 5.219, p + u], [a, 5.219, p + u], [a, 5.219, p - u], [-a, 5.219, p - u], line);
        }
        const black = 0x333b3b, white = 0xf1eade;
        for (const [i, j, c] of [[-1, -4, black], [1, 4, white], [-1, -2, white], [-2, -2, black], [-2, -1, black],
        [-1, -1, white], [1, 0, black], [1, 1, white], [2, 0, black], [2, 1, white], [3, 0, white]]) {
          P.cyl(.55, .69, .44, 1.55 * i, 5.44, 1.55 * j, c, { seg: 6, hull: false });
        }
        for (const s of [-1, 1]) {
          P.cyl(2.15, 1.45, 1.65, s * 9.2, 5.05, .5, 0x69503c, { seg: 8 });
          P.cyl(1.72, 1.72, .25, s * 9.2, 5.82, .5, s < 0 ? black : white, { seg: 8, hull: false });
        }
      },
    },
    {
      id: "bridge-rail", activity: "bridge-rail", pose: "stand", prop: null, pair: false, needs: "pond",
      waterSpots: pondCarp.map(([x, z, , size]) => [x, z, size * 5]),
      slots: [[0, 0, 0]], blocks: [[-14.5, 15.3, 4.9], [-5.1, 15.3, 4.8], [5.1, 15.3, 4.8], [14.5, 15.3, 4.9]],
      build(P, { snow }) {
        const stone = 0xa5a69c, light = snow ? 0xe4e7df : 0xc9c8b7, moss = 0x858c7e;
        // The standing surface stays flush with the bank; the last course reaches its lip.
        P.box(39.8, 1.1, 32.8, 0, -.45, 7.3, moss, { mat: MAT.stone });
        for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
          P.box(19.35, .45, 10.3, side * 9.84, .02, -3.5 + row * 10.8,
            (row + side) % 2 ? 0xb8b5a5 : 0xc9c5b4, { mat: MAT.stone, hull: false });
        }
        for (const fish of pondCarp) pondKoi(P, ...fish);
        P.box(38.8, 1.8, 6, 0, .9, 15.3, moss, { mat: MAT.stone });
        for (const x of [-17.5, -5.9, 5.9, 17.5]) {
          const h = Math.abs(x) < 7 ? 13.1 : 11.2;
          P.box(4.4, 2.2, 4.6, x, 2.4, 15.3, light);
          P.box(3.05, h - 2.4, 3.1, x, (h + 2.4) / 2, 15.3, stone, { mat: MAT.stone });
          P.box(4.35, 1.35, 4.4, x, h + .2, 15.3, light);
          P.cyl(1.8, 1.15, 1.5, x, h + 1.5, 15.3, stone, { seg: 6 });
          P.cyl(.18, 1.8, 2.05, x, h + 3.2, 15.3, light, { seg: 6 });
        }
        for (const s of [-1, 1]) {
          for (const h of [4.9, 9.4]) P.beam([s * 16.5, h, 15.3], [s * 6.8, h + 1.7, 15.3], 1.65, stone);
          P.box(1.5, 3.9, 1.7, s * 11.8, 8.1, 15.3, stone);
        }
        P.box(12.3, 1.65, 2.2, 0, 11.65, 15.3, light);
        P.box(12.3, 1.55, 2.2, 0, 5.8, 15.3, stone);
        // The carp and its forked tail form an openwork carving in the centre bay.
        P.profile([[-3.2, 0], [-.4, -1.6], [2.1, -.8], [3.5, .45], [1.1, 1.75], [-1.2, 1.4]], 1.6, .4, 8.65, 15.3, moss);
        P.profile([[-4.9, -1.35], [-2.4, .05], [-4.9, 1.7]], 1.55, .4, 8.65, 15.3, moss);
        P.box(.75, 1.9, 1, .65, 6.7, 15.3, moss);
      },
    },
  ],
  wafu: [{
    id: "tea-table", activity: "tea-table", pose: "tea", prop: "cup", pair: false,
    slots: [[0, 0, 0]], blocks: [[-5.6, 17.7, 5.9], [5.6, 17.7, 5.9]],
    build(P) {
      const timber = 0x70503c, lacquer = 0xa15d42, ceramic = 0x56826f;
      P.box(14.2, .26, 12.8, 0, .13, -.7, 0xb7af87, { hull: false });
      P.box(11.7, .55, 10.8, 0, .43, -.9, 0x697c7c, { hull: false });
      for (const x of [-7.7, 7.7]) for (const z of [14.6, 20.7]) P.box(1.9, 5.4, 2.1, x, 2.7, z, timber);
      P.box(18.6, 1.05, 8.9, 0, 5.3, 17.75, timber, { mat: MAT.wood });
      P.box(21.5, 1.05, 10, 0, 6.15, 17.75, lacquer, { mat: MAT.wood });
      P.box(11.4, .5, 6.7, -1.4, 6.9, 17.9, 0x443d34);
      // Side-handle kyusu: the spout, handle and lid occupy three distinct axes.
      P.cyl(2.55, 1.6, 1.55, -3, 7.9, 18.6, ceramic, { seg: 8 });
      P.cyl(1.8, 2.55, 1.8, -3, 9.55, 18.6, ceramic, { seg: 8 });
      P.cyl(.5, 1.95, .65, -3, 10.68, 18.6, 0x415e51, { seg: 8 });
      P.cyl(.43, .45, .7, -3, 11.33, 18.6, ceramic, { seg: 6 });
      P.cyl(.64, .85, 3.5, -3, 8.85, 15.7, 0x5b7059, { seg: 6, rx: Math.PI / 2.2 });
      P.profile([[0, 0], [1.5, .3], [3.5, 2.8], [2.25, 2.8], [1, 1.7]], 1.2, -.9, 8.1, 18.6, ceramic);
      for (const x of [1.4, 4.3]) {
        P.cyl(1.15, .8, 1.95, x, 8.07, 17.1, 0xddd6bd, { seg: 8 });
        P.cyl(.88, .88, .13, x, 9.045, 17.1, 0x8a834f, { seg: 8, hull: false });
      }
      P.cyl(1.55, 1.55, 2.9, 7.4, 8.13, 19.8, 0x566878, { seg: 8 });
      P.cyl(1.65, 1.65, .6, 7.4, 9.8, 19.8, 0xc1a26a, { seg: 8 });
    },
  }],
  research: [{
    id: "coffee-machine", activity: "coffee-machine", pose: "drink", prop: "cup", pair: false,
    slots: [[0, 0, 0]], blocks: [[-6, 17.9, 6.7], [5.9, 17.9, 6.7]],
    build(P, { pal }) {
      const steel = 0x73858c, dark = 0x344954, shell = 0xd3dcd7, brass = 0xc29768;
      P.box(24, 1.1, 9, 0, .55, 18.4, steel);
      P.box(22.8, 12.8, 8.4, 0, 7, 18.4, shell);
      P.box(24.7, 1.25, 11.4, 0, 13.5, 18.2, dark);
      P.box(.6, 9, .48, 1.2, 6.9, 14.05, steel);
      for (const x of [-.5, 3]) P.box(1.05, 2.4, .6, x, 9.6, 13.85, dark);
      // The group head hangs over the drip tray; the cup stays visible between them.
      P.box(13.5, 1.3, 8.4, -3.6, 14.65, 17.9, steel);
      P.box(12.4, 8.7, 2.4, -3.6, 19.4, 20.5, dark);
      for (const x of [-9, 1.8]) P.box(1.65, 6.7, 5.2, x, 17.8, 18.9, shell);
      P.box(13.5, 5.2, 7.9, -3.6, 23.2, 17.7, pal.accent);
      P.box(11.5, 3.1, .6, -3.6, 23.3, 13.55, dark);
      P.glow(4.7, 1.15, .4, -5.9, 23.35, 13.17, 0x8fcab4, 1);
      P.cyl(.85, .85, .45, -.55, 23.35, 13.1, brass, { seg: 8, rx: Math.PI / 2 });
      P.cyl(1.45, 1.13, 1.35, -4, 20.15, 16, steel, { seg: 8 });
      P.beam([-3.25, 20.15, 16], [.45, 19.75, 15.2], .7, dark, false);
      P.cyl(1.5, 1.1, 2.55, -4, 16.45, 16.3, 0xf4ebd9, { seg: 8 });
      P.cyl(1.23, 1.23, .15, -4, 17.73, 16.3, 0x674933, { seg: 8, hull: false });
      P.box(1.1, 1.4, .8, -2.35, 16.7, 16.3, 0xf4ebd9);
      for (const x of [-7, -5.5, -4, -2.5, -1]) P.box(.48, .3, 2.3, x, 15.28, 14.9, dark, { hull: false });
      P.cyl(2.7, 1.8, 2.4, 6.8, 19.65, 18.6, dark, { seg: 8 });
      P.cyl(3.15, 2.1, 4.7, 6.8, 23.15, 18.6, 0xa08367, { seg: 8 });
      P.cyl(3.25, 3.25, .85, 6.8, 25.8, 18.6, steel, { seg: 8 });
      P.box(5.9, 4.95, 5.6, 6.8, 16.6, 18.6, dark);
      P.box(2.2, 1.1, 2.35, 6.8, 18, 15.45, steel);
    },
  }],
  outpost: [{
    id: "basketball-hoop", activity: "basketball-hoop", pose: "raise-hand", prop: null, pair: false,
    slots: [[0, 0, 0]], blocks: [[0, 26.3, 6.3], [10.6, 23.3, 4.6]],
    build(P, { pal }) {
      const steel = 0x63737a, iron = 0x49545b, orange = 0xd7753b, net = 0xe2d9c6;
      P.box(11.8, 2.3, 10.7, 0, 1.15, 26.1, steel);
      P.box(3.4, 22.2, 3.4, 0, 12.7, 26.2, iron);
      P.beam([0, 21.9, 26.2], [0, 31.4, 21.4], 2.9, steel);
      P.beam([0, 18.1, 26.2], [0, 28.5, 21.7], 1.5, iron);
      for (const y of [6, 8]) P.box(3.6, .85, 3.6, 0, y, 26.2, pal.accent);
      P.box(23.2, 13.7, 1.5, 0, 31.8, 21.4, steel);
      P.box(21.3, 11.85, .52, 0, 31.8, 20.49, 0xc5d2cd);
      for (const x of [-3.5, 3.5]) P.box(.55, 4.6, .28, x, 30.4, 20.09, 0xa5533d);
      for (const y of [28.15, 32.65]) P.box(7.5, .6, .28, 0, y, 20.09, 0xa5533d);
      P.box(2.35, 1.25, 2.4, 0, 27.75, 19.45, orange);
      const point = (a, radius, y) => [Math.sin(a) * radius, y, 15.25 + Math.cos(a) * radius];
      const count = 10, step = 2 * Math.PI / count;
      for (let i = 0; i < count; i++) {
        const a = i * step, b = (i + 1) * step;
        P.beam(point(a, 3.95, 27.85), point(b, 3.95, 27.85), .75, orange, false);
        P.beam(point(a, 3.85, 27.5), point(b, 2.05, 22.75), .28, net, false);
        if (i % 2 === 0) P.beam(point(a, 3.85, 27.5), point(a - step, 2.05, 22.75), .28, net, false);
      }
      // A ball rests in a low ball rack next to the post.
      P.box(7.4, 1.2, 5.4, 10, .6, 23.1, iron);
      const bx = 10, bz = 23.1, seam = 0x674f3e;
      const ballRing = [[1.12, 1.3], [2.22, 2.35], [3.64, 2.82], [3.9, 2.82], [5.53, 2.33], [6.7, .62]];
      const ballPoint = ([y, r], a) => [bx + r * Math.sin(a), y, bz + r * Math.cos(a)];
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4;
        for (let j = 0; j < ballRing.length - 1; j++) {
          const lo = ballRing[j], hi = ballRing[j + 1];
          easternQuad(P, ballPoint(lo, a), ballPoint(lo, b), ballPoint(hi, b), ballPoint(hi, a), j === 2 ? seam : orange);
        }
        P.tri([ballPoint(ballRing[5], a), ballPoint(ballRing[5], b), [bx, 6.77, bz]], orange);
      }
      for (const x of [6.75, 13.25]) P.box(.72, 2.6, 5.2, x, 1.8, bz, steel);
      P.box(13.2, .14, .64, 0, .07, 5.8, 0xdacb9b, { hull: false });
    },
  }],
};

const leisureOak = 0x8c6245, leisureIron = 0x4c5556, leisureBrass = 0xc38e48;
const leisureWicker = 0xc39759, leisureLinen = 0xffeac7;
const leisureWood = { mat: MAT.wood, uv: (x, y, z) => [x + z, y] };

function tavernToast(P) {
  const iron = 0x525452, oak = 0x8b5f3e;
  for (const z of [-7.5, 7.5]) {
    for (const s of [-1, 1]) P.beam([s * 5.5, .8, z], [s * 2.9, 10, z], 2, oak);
    P.box(13, 1.8, 3.2, 0, 1, z, oak, leisureWood);
  }
  P.box(2, 1.7, 19, 0, 5.1, 0, 0xad7a50, leisureWood);
  for (let i = 0; i < 5; i++) P.box(4.15, 1.6, 21, (i - 2) * 4.25, 10.2, 0, i % 2 ? 0xba8959 : 0xac7c52, leisureWood);
  // Spare tankard on the far end; each drinker's own cup stays in the right hand.
  P.cyl(2.2, 1.85, 3.8, 0, 12.9, -6.8, 0xb48855, { seg: 8 });
  P.cyl(1.75, 1.75, .3, 0, 14.85, -6.8, 0xffdf9f, { seg: 8 });
  P.box(.9, 1.9, 1.3, 2.5, 12.9, -6.8, 0xb48855);

  // Bung, hoops and tapped cask on raised wooden saddles.
  for (const z of [-25, -15]) {
    for (const s of [-1, 1]) P.beam([s * 7, .9, z], [-s * 3, 12, z], 2, oak);
    P.box(15.5, 1.9, 3.5, 0, .95, z, oak, leisureWood);
  }
  const cap = { seg: 9, rx: Math.PI / 2 };
  P.cyl(7.8, 6.6, 5, 0, 16.8, -24.5, 0xc59158, cap);
  P.cyl(7.8, 7.8, 5, 0, 16.8, -19.5, 0xb9834b, cap);
  P.cyl(6.6, 7.8, 5, 0, 16.8, -14.5, 0xc59158, cap);
  for (const [z, r] of [[-25.2, 7.45], [-21.8, 7.95], [-16.5, 7.95], [-13.1, 7.15]]) P.cyl(r, r, .8, 0, 16.8, z, iron, cap);
  P.cyl(1.3, 1.3, 3.6, 0, 15, -10.7, leisureBrass, { seg: 6, rx: Math.PI / 2 });
  P.box(3.7, .9, .9, 0, 16.4, -9.6, leisureBrass);
}

function leisureBasket(P, x, z, size) {
  const w = size, d = w * .72, h = w * .48, dark = 0xa87845;
  P.box(w, h, d, x, h / 2, z, leisureWicker, leisureWood);
  for (const y of [h * .38, h * .82]) {
    P.box(w + .45, .65, d + .45, x, y, z, dark);
  }
  P.box(w - 1.4, .35, d - 1.3, x, h + .08, z, 0x78583e);
  let previous = [x - w * .46, h, z];
  for (let i = 1; i <= 6; i++) {
    const a = Math.PI - i * Math.PI / 6, next = [x + Math.cos(a) * w * .46, h + Math.sin(a) * w * .55, z];
    P.beam(previous, next, 1, dark, false);
    previous = next;
  }
}

function villagePicnic(P) {
  const cream = 0xf7ddae, pink = 0xd9957f, red = 0xbc685a;
  P.box(41, .55, 31, 0, .275, 0, cream);
  // Printed gingham sits flat under the seated character.
  const patch = (x, z, w, d, y, c) => {
    const a = [x - w / 2, y, z + d / 2], b = [x + w / 2, y, z + d / 2];
    const e = [x - w / 2, y, z - d / 2], f = [x + w / 2, y, z - d / 2];
    P.tri([a, b, f], c);
    P.tri([a, f, e], c);
  };
  const bands = [-16, -8, 0, 8, 16], cross = [-12, -4, 4, 12];
  for (const x of bands) patch(x, 0, 3.6, 31, .58, pink);
  for (const z of cross) {
    patch(0, z, 41, 3.6, .6, pink);
    for (const x of bands) patch(x, z, 3.6, 3.6, .62, red);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    patch(-17 + i * 4.25, s * 16.1, 1.35, 2.4, .35, cream);
  }
  leisureBasket(P, 13.5, -3.3, 11.4);
  for (const [x, z] of [[11.8, -4.6], [15.2, -5]]) P.cyl(1.45, 1.6, 8.5, x, 7.3, z, 0xd5a263, { seg: 6, rz: -.3 });
  P.cyl(4, 3.4, .6, 10.5, .98, 8.7, leisureLinen, { seg: 9 });
  P.profile([[-2.4, 0], [2.3, 0], [1.6, 2.4]], 2.5, 10.1, 1.3, 8.9, 0xe5ab50);
  P.cyl(1.55, 1.9, 2, 13.2, 2.1, 7.8, 0xc46051, { seg: 6 });
}

function beachLounger(P, { pal }) {
  const cedar = 0xa78260, cloth = pal?.trim ?? 0x4584a9, white = 0xffeaca;
  // The webbing meets the sand at the hip. The legs can extend down the front of the chair.
  for (const x of [-10.6, 10.6]) {
    P.beam([x, .9, 13.5], [x, 1.4, -5], 1.25, cedar);
    P.beam([x, 1.4, -5], [x, 15.7, -14], 1.25, cedar);
    P.beam([x, .8, -15.6], [x, 10, -10.5], 1.1, cedar);
  }
  P.box(22, 1.3, 1.4, 0, 15.4, -13.9, cedar);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 2.9, c = i % 2 ? white : cloth;
    P.box(2.9, .48, 18.4, x, .35, 4.1, c);
    P.box(2.9, .7, 16.6, x, 7.65, -9.1, c, { rx: .99 });
  }
  const ux = 17, uz = -9.2, canopyY = 35.2, radius = 13.8;
  P.cyl(2.4, 3.2, 2, ux, 1, uz, cedar, { seg: 7 });
  P.cyl(.7, .9, canopyY, ux, canopyY / 2, uz, cedar, { seg: 7 });
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5, c = i % 2 ? white : cloth;
    const rim = t => [ux + radius * Math.cos(t), canopyY - 4.8, uz + radius * Math.sin(t)];
    const ra = rim(a), rb = rim(b), mid = rim((a + b) / 2);
    mid[1] -= 1.8;
    const crown = [ux, canopyY + .3, uz];
    const under = ([x, y, z]) => [x, y - .52, z];
    P.tri([crown, rb, ra], c);
    P.tri([under(crown), under(ra), under(rb)], c);
    P.tri([rb, mid, ra], c);
    P.tri([under(ra), under(mid), under(rb)], c);
    for (const [a, b] of [[ra, mid], [mid, rb]]) {
      P.tri([a, b, under(b)], c);
      P.tri([a, under(b), under(a)], c);
    }
  }
  P.cyl(.55, .95, 2.2, ux, canopyY + .9, uz, cedar, { seg: 6 });
}

function saunaDoorBench(P, { pal, snow }) {
  const cedar = 0xb58a62, trim = pal?.trim ?? 0xe8d8b2, door = 0x976e50, iron = 0x576970;
  // A door and a short windbreak, with a towel and a pail at the bench end.
  P.box(35, 30, 2, -2, 15, -15.5, 0x8b5f4a, leisureWood);
  for (let i = 0; i < 8; i++) P.box(34.8, 1.1, 2.5, -2, 2 + i * 3.7, -15.4, 0xa07756);
  P.box(17, 27.6, 1.1, -7, 13.8, -13.9, trim);
  P.box(14.4, 25.9, .8, -7, 12.95, -13.2, door, leisureWood);
  P.box(8.3, 8.3, .8, -7, 18.7, -12.65, trim);
  P.pane(6.7, 6.7, -7, 18.7, -12.18, 0, 0xe5b678);
  P.box(1.1, 4, 1.3, -1.8, 10.9, -12.25, iron);
  P.box(38, 2.3, 5.5, -2, 30.5, -15.4, snow ? 0xe6edea : iron, { rx: -.1 });
  for (const z of [-1, 2.3, 5.6]) P.box(34, .55, 3.05, -1, .35, z, cedar, leisureWood);
  for (const x of [-16.5, 14.5]) {
    P.box(1.9, 12, 1.9, x, 6, -7.4, door);
    P.beam([x, .9, 1], [x, 5.7, -7.4], 1.4, door);
  }
  for (const y of [5.5, 9.8]) P.box(33, 2.8, 1.3, -1, y, -7.4, cedar, leisureWood);
  P.box(6.6, 7.2, 1.9, -12.8, 7.3, -6.8, 0xc5dcd4);
  P.box(6.6, .9, 2.1, -12.8, 4.7, -6.7, 0x649c9d);
  P.cyl(4.9, 3.8, 6, 19.5, 3, .6, cedar, { seg: 8 });
  P.cyl(4.5, 4.4, .8, 19.5, 3.3, .6, iron, { seg: 8 });
  P.cyl(4, 4, .35, 19.5, 5.98, .6, 0x779d9f, { seg: 8 });
  P.beam([18.2, 5.9, 1.7], [22.8, 12, -1], .95, door);
  P.cyl(1.6, 1, 1.25, 18, 6, 2, door, { seg: 6 });
}

function clockworkBench(P, { pal }) {
  const iron = pal?.trim ?? 0x5e6160, brass = leisureBrass, copper = 0xb67851, steel = 0x899998;
  for (const x of [-13.5, 13.5]) {
    P.box(3, 8.2, 14.2, x, 4.1, -.4, iron);
    P.box(5, 1.3, 17.2, x, .65, -.4, iron);
  }
  P.box(33, 1.9, 17.2, 0, 8.8, -.2, leisureOak, leisureWood);
  P.box(16.5, 6.2, 3.3, 0, 12.4, 4.4, 0x775640, { rx: -.25 });
  // ST.machine viewed from the front: the operator at z=17 turns toward -Z.
  P.beam([6.2, 10.4, 6.4], [6.2, 17, 6.4], 1.05, brass, false);
  P.cyl(.95, .95, 3.8, 6.2, 17, 6.4, copper, { seg: 6, rz: Math.PI / 2 });
  for (const [x, y, z] of [[-4.4, 12.2, 6.2], [-1.6, 12.6, 6], [-5.8, 10.2, 6.7]]) {
    P.box(2, 1.65, .85, x, y, z + .3, x === -1.6 ? 0xc68f50 : 0x679c91, { rx: -.25 });
  }
  P.box(24, 4, 2.2, -1.8, 16, -5, iron);
  for (const x of [-11, 7.5]) P.box(2.2, 11, 2.3, x, 14.4, -5, iron);
  P.gear(6.2, 8, -6.2, 20, -3.2, brass);
  P.gear(4.65, 6, 5, 18.7, -3.2, copper);
  P.box(10, 1.5, 2, -8, 20.1, -1.2, steel, { rz: -.58 });
  P.box(1.9, 1.9, 2, -11.8, 22.5, .65, brass, { rz: -.58 });
  P.cyl(2.8, 3.1, 5, 12, 12.2, -2.5, copper, { seg: 7 });
  P.cyl(.8, 1.3, 6, 12, 17.5, -2.5, brass, { seg: 6 });
}

function leisureChanterelle(P, x, z, h, r, phase, colour) {
  const stem = 0xf1c385, gills = 0xe7a758;
  P.cyl(r * .29, r * .22, h * .76, x, h * .38, z, stem, { seg: 6 });
  const rim = a => {
    const wave = 1 + Math.cos(a * 3 + phase) * .105;
    return [x + Math.cos(a) * r * wave, h + .47 * Math.sin(a * 3 + phase), z + Math.sin(a) * r * wave];
  };
  const collar = a => [x + Math.cos(a) * r * .29, h * .7, z + Math.sin(a) * r * .29];
  for (let i = 0; i < 8; i++) {
    const a = phase + i * Math.PI / 4, b = a + Math.PI / 4;
    const aRim = rim(a), bRim = rim(b), aStem = collar(a), bStem = collar(b);
    P.tri([[x + r * .12, h - r * .27, z], bRim, aRim], colour);
    P.tri([aStem, aRim, bRim], gills);
    P.tri([aStem, bRim, bStem], gills);
  }
}

function chanterellePatch(P, { snow }) {
  const moss = snow ? 0xcddbc1 : 0x839056;
  for (const [x, z, r] of [[-12, -6.5, 5.2], [-3, -8.5, 6.8], [6, -6.8, 4.4]]) {
    P.cyl(r * .78, r, 1.2, x, .6, z, moss, { seg: 6, ry: x });
  }
  const caps = [
    [-12, -6, 9.3, 4.6, .3, 0xe5923e], [-8, -6.7, 13.8, 5.8, .8, 0xe99d45],
    [-2, -8, 8.3, 4.1, 1.4, 0xf1ad56], [4.5, -7.3, 10.3, 4.9, .2, 0xe89c46],
    [7.5, -4, 5.5, 2.6, 1.8, 0xefae5b], [.7, .4, 4.5, 2.6, 2.3, 0xf2b85c],
  ];
  for (const cap of caps) leisureChanterelle(P, ...cap);
  leisureBasket(P, 15.8, 6.8, 10.6);
  for (const [x, z] of [[13.6, 7.8], [16.4, 5.5], [18, 7.7]]) {
    P.cyl(2.1, 1, 1.25, x, 5.9, z, 0xe6a855, { seg: 6, rz: .23 });
  }
}

const harborLeisure = {
  medieval: [{
    id: "tavern-toast-table", activity: "toast", pose: "drink", prop: "cup", pair: true,
    slots: [[-17.5, 0, Math.PI / 2], [17.5, 0, -Math.PI / 2]],
    blocks: [[0, -7.5, 6.8], [0, 0, 6.8], [0, 7.5, 6.8], [0, -20, 8.4]], build: tavernToast,
  }],
  cottage: [{
    id: "village-picnic", activity: "picnic", pose: "sit", prop: null, pair: false,
    slots: [[-5.3, -.6, 0]], blocks: [[13.5, -3.3, 6.3], [10.5, 8.7, 4]], build: villagePicnic,
  }],
  mediterranean: [{
    id: "beach-lounger", activity: "sunbathe", pose: "stargaze", prop: null, pair: false,
    slots: [[0, 1.4, 0]], blocks: [[0, -12.5, 3.6], [-10.6, -9, 3], [10.6, -9, 3], [17, -9.2, 3.2]], build: beachLounger,
  }],
  nordic: [{
    id: "sauna-door-bench", activity: "sauna", pose: "sit", prop: null, pair: false,
    slots: [[0, 3.8, 0]], blocks: [[-14, -13.4, 5.5], [-3, -13.4, 5.5], [8, -13.4, 5.5], [14.5, -7.4, 2.3], [19.5, .6, 4.9]],
    build: saunaDoorBench,
  }],
  steampunk: [{
    id: "clockwork-bench", activity: "tinker", pose: "operate", prop: null, pair: false,
    slots: [[0, 17, Math.PI]], blocks: [[-11, -.5, 6.6], [0, -.5, 6.6], [11, -.5, 6.6]], build: clockworkBench,
  }],
  mushroom: [{
    id: "chanterelle-patch", activity: "forage", pose: "chess", prop: null, pair: false,
    slots: [[0, 9, Math.PI]], blocks: [[-9, -7, 6.7], [3.6, -7.5, 5.2], [15.8, 6.8, 5.8]], build: chanterellePatch,
  }],
};

// Second leisure places for each style.
const fineDetail = { hull: false };
function topInlay(P, x, y, z, w, d, c) {
  const a = [x - w / 2, y, z + d / 2], b = [x + w / 2, y, z + d / 2], e = [x + w / 2, y, z - d / 2], f = [x - w / 2, y, z - d / 2];
  P.tri([a, b, e], c);
  P.tri([a, e, f], c);
}

// A faceted ellipsoid with a second colour on its shaded underside.
function twoToneEllipsoid(P, x, y, z, rx, ry, rz, light, dark, n = 8, turn = 0) {
  const at = (i, lat) => {
    const a = i * 2 * Math.PI / n + turn;
    return [x + Math.cos(a) * rx * Math.cos(lat), y + Math.sin(lat) * ry, z + Math.sin(a) * rz * Math.cos(lat)];
  };
  for (let i = 0; i < n; i++) {
    const j = i + 1, lo = at(i, -.48), loNext = at(j, -.48), hi = at(i, .46), hiNext = at(j, .46);
    P.tri([[x, y - ry, z], lo, loNext], dark);
    P.tri([lo, hi, hiNext], light);
    P.tri([lo, hiNext, loNext], light);
    P.tri([hi, [x, y + ry, z], hiNext], light);
  }
}

function leisureVR(P, { pal }) {
  const metal = 0x566474, dark = 0x313a4b, ice = 0x73e0dd, neon = pal?.accent ?? 0xe985b5;
  P.cyl(11.2, 11.5, .42, 0, .21, 0, metal, { seg: 12 });
  P.cyl(10.15, 10.15, .19, 0, .50, 0, dark, { seg: 12, hull: false });
  for (const x of [-4.1, 4.1]) {
    topInlay(P, x, .61, -.4, 1.5, 4.8, 0x87b7bc);
    topInlay(P, x, .61, 3.2, 1.7, .8, ice);
  }
  // One offset pedestal leaves the entrance open. Its overhead boom carries the visor's weight.
  P.box(6.5, 1.3, 12, -15, .65, 1, metal);
  P.profile([[-2.1, 0], [2.3, 0], [2.3, 25.4], [.8, 32], [-2.1, 32]], 6.1, -15, 1.3, 1, dark);
  P.box(2.3, 33, 2.6, -15.7, 27.5, 1.1, metal);
  P.glow(.63, 21, .8, -14.86, 19, 4.23, neon, 4);
  P.beam([-15.7, 42.9, 1.2], [-11.5, 46.9, 5], 2.1, metal);
  P.beam([-11.5, 46.9, 5], [0, 46.9, 11.3], 2.1, metal);
  P.cyl(1.8, 1.7, 2.2, 0, 45.8, 11.3, 0x697d86, { seg: 8 });
  P.cyl(.48, .48, 7.4, 0, 41.3, 11.3, dark, { seg: 6 });
  P.box(3.1, 2.15, 2, 0, 37.28, 11.3, metal);
  P.profile([[-7.1, -1.15], [-5.1, -3], [5.1, -3], [7.1, -1.15], [7.1, 1.35], [5.1, 3], [-5.1, 3], [-7.1, 1.35]], 3.5, 0, 34.5, 10.4, dark);
  P.profile([[-6.5, -.85], [-4.8, -2.1], [4.8, -2.1], [6.5, -.85], [6.5, 1.15], [4.9, 2.05], [-5, 2.05], [-6.5, 1.15]], .9, 0, 34.6, 12.45, 0x526f81);
  P.glow(9.2, .93, .46, 0, 34.45, 13.08, ice, 4);
  for (const s of [-1, 1]) {
    P.box(1.8, 3.4, 3.65, s * 6.2, 34.75, 9.6, metal);
    P.glow(.6, 1.45, .65, s * 6.55, 34.75, 11.48, neon, 4);
  }
  P.box(4.35, 6.45, 2, -14.9, 18.4, 4.8, metal, { rx: -.19 });
  P.pane(2.7, 2.4, -14.9, 18.85, 5.91, 0, ice, 4);
}

const leisureChessPitch = 3.3;
function leisureChessman(P, type, file, rank, white) {
  const x = (file - 3.5) * leisureChessPitch - (type === "queen" ? .48 * Math.sign(file - 3.5) : 0), y = 4.46;
  const z = (rank - 3.5) * leisureChessPitch + (type === "queen" ? 1.20 * Math.sign(rank - 3.5) : 0);
  const body = white ? 0xf0e6ce : 0x34404c, edge = white ? 0xd4c7ac : 0x515d68;
  const pawn = type === "pawn", r = pawn ? .62 : .78;
  P.cyl(r * .9, r, .29, x, y + .145, z, edge, { seg: 7, hull: false });
  P.cyl(r * .53, r * .78, pawn ? .73 : 1.12, x, y + (pawn ? .655 : .85), z, body, { seg: 7, hull: false });
  if (pawn) {
    P.cyl(.36, .47, .52, x, y + 1.24, z, body, { seg: 7, hull: false });
  } else if (type === "queen") {
    P.cyl(.57, .47, 1.05, x, y + 1.93, z, body, { seg: 8, hull: false });
    P.cyl(.95, .48, .9, x, y + 2.9, z, body, { seg: 8, hull: false });
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      P.cyl(.13, .26, .65, x + .73 * Math.sin(a), y + 3.61, z + .73 * Math.cos(a), body, { seg: 5, hull: false });
    }
    P.cyl(.26, .38, .83, x, y + 3.66, z, body, { seg: 7, hull: false });
  } else if (type === "rook") {
    P.cyl(.68, .44, .52, x, y + 1.68, z, body, { seg: 8, hull: false });
    for (const dx of [-.42, .42]) P.box(.3, .33, .67, x + dx, y + 2.08, z, body, fineDetail);
  } else if (type === "knight") {
    P.profile([[-.46, 0], [.49, 0], [.63, .85], [.28, 1.7], [-.29, 1.59], [-.12, .76]], .76, x, y + 1.29, z, body);
    P.profile([[-.83, .86], [-.49, .64], [.24, 1.26], [.29, 1.68], [-.31, 1.64]], .76, x, y + 1.29, z, body);
  } else if (type === "king") {
    P.cyl(.49, .56, .42, x, y + 1.65, z, body, { seg: 7, hull: false });
    P.box(.40, 1.24, .41, x, y + 2.42, z, body, fineDetail);
    P.box(1.08, .32, .43, x, y + 2.65, z, body, fineDetail);
  }
}

function leisureChessClub(P, { pal }) {
  const frame = 0x546d78, trim = pal?.trim ?? 0x587f94, light = 0xbdcdc3, dark = 0x718e83;
  for (const s of [-1, 1]) {
    P.box(10.4, .64, 6.8, 0, .32, s * 20.1, frame);
    P.box(9.75, .27, 6.2, 0, .71, s * 20.1, 0x8fa6a5, fineDetail);
  }
  P.box(14.7, .8, 11.5, 0, .4, 0, frame);
  P.cyl(3.4, 4.2, 2.5, 0, 1.7, 0, trim, { seg: 8 });
  P.box(27.4, 1.26, 27.1, 0, 3.8, 0, frame);
  const pitch = leisureChessPitch;
  topInlay(P, 0, 4.44, 0, pitch * 8, pitch * 8, light);
  for (let rank = 0; rank < 8; rank++) for (let file = rank % 2; file < 8; file += 2)
    topInlay(P, (file - 3.5) * pitch, 4.45, (rank - 3.5) * pitch, pitch, pitch, dark);
  // The near queens sit just inside their squares. Their tall crowns meet the smaller rig's hands.
  for (const [white, pieces] of [
    [true, [["king", 6, 0], ["rook", 0, 0], ["knight", 1, 3], ["queen", 3, 0], ["pawn", 3, 1], ["pawn", 4, 3], ["pawn", 7, 2]]],
    [false, [["king", 1, 7], ["rook", 7, 7], ["knight", 5, 4], ["queen", 4, 7], ["pawn", 4, 6], ["pawn", 3, 4], ["pawn", 0, 5]]],
  ]) for (const [type, file, rank] of pieces) leisureChessman(P, type, file, rank, white);
  // A two-button tournament clock on the side of the board.
  P.box(3.2, 2.25, 6.4, 15.1, 5.3, 0, trim);
  P.box(3.4, 1.1, 6, 14.5, 3.72, 0, frame);
  for (const s of [-1, 1]) {
    P.pane(2.35, 1.05, 16.74, 5.45, s * 1.46, Math.PI / 2, 0xc5d6a9, 0);
    P.cyl(.5, .64, .35, 15.1, 6.6, s * 1.7, s > 0 ? 0xeeaa7d : 0xcee1da, { seg: 6, hull: false });
  }
}

function leisureContainerPerch(P, { pal }) {
  const red = 0xb56a51, edge = 0x8e594c, iron = 0x525f62, cap = 0xd4b88a, hazard = pal?.accent ?? 0xe6b751;
  // Two containers in a stepped cargo yard. Only the ribbed roof of the sunken front one is above grade.
  P.box(36, .57, 18, 0, .285, 4.4, 0x668a8b);
  for (let i = 0; i < 10; i++) P.box(.49, .19, 16.4, (i - 4.5) * 3.45, .62, 4.4, 0x769797, fineDetail);
  for (const x of [-17.1, 17.1]) for (const z of [-3.4, 12.2]) {
    P.box(1.65, .62, 1.65, x, .59, z, iron, fineDetail);
    topInlay(P, x, .91, z, .69, .72, cap);
  }
  P.box(35, 12.5, 11.8, 0, 6.25, -10.8, red);
  for (const y of [.7, 12.1]) P.box(35.9, 1.15, 12.5, 0, y, -10.8, edge);
  for (let i = 0; i < 12; i++) P.box(.74, 9.7, .66, (i - 5.5) * 2.76, 6.5, -4.87, edge, fineDetail);
  for (const x of [-17.1, 17.1]) {
    P.box(1.25, 12.7, 12.2, x, 6.35, -10.8, edge);
    for (const z of [-13.4, -8.1]) P.box(.49, 9.55, .5, x + Math.sign(x) * .77, 6.35, z, cap, fineDetail);
    for (const z of [-16.15, -5.5]) P.box(1.65, .8, 1.65, x, 12.75, z, iron);
  }
  P.box(5.2, 2.1, .47, -10.2, 9.15, -4.47, 0xd9c9a0, fineDetail);
  for (const x of [-11.5, -9.7]) P.box(.7, 1, .35, x, 9.15, -4.1, edge, fineDetail);
  // Capped twist-lock, lashing rod and warning paint mark the raised door-end.
  P.box(3.6, 1.15, 1.9, 14.8, 13.19, -11, hazard);
  P.beam([12.7, .8, 9.4], [16.4, .8, 5.7], .48, iron, false);
}

function leisureTeaPavilion(P, { snow }) {
  const post = 0xa45f49, timber = 0x785344, tile = snow ? 0xe8e8de : 0x67827a, edge = 0x4e685f;
  P.box(33, .46, 26, 0, .23, 0, 0xb4aea0);
  P.box(13, .3, 10.1, 0, .57, -2, 0x889489, fineDetail);
  for (const x of [-14.4, 14.4]) for (const z of [-10.5, 10.5]) {
    P.cyl(2.05, 2.4, 1.85, x, .94, z, 0xa69f91, { seg: 8 });
    P.cyl(1.08, 1.35, 34.1, x, 18.85, z, post, { seg: 8 });
    P.box(2.7, 1.1, 2.7, x, 31.7, z, timber);
    P.beam([x, 31.5, z], [x - Math.sign(x) * 3.6, 35.6, z], .86, timber, false);
    P.beam([x, 31.5, z], [x, 35.6, z - Math.sign(z) * 3.4], .86, timber, false);
  }
  for (const z of [-10.5, 10.5]) P.box(31, 1.55, 1.8, 0, 35.55, z, timber);
  for (const x of [-14.4, 14.4]) P.box(1.8, 1.55, 22.5, x, 35.55, 0, timber);
  // A swept hip roof: the four corners rise, the middle of each eave hangs low.
  const rim = [[-19.5, 38.5, -15.9], [0, 36.5, -15.9], [19.5, 38.5, -15.9], [19.5, 36.5, 0],
  [19.5, 38.5, 15.9], [0, 36.5, 15.9], [-19.5, 38.5, 15.9], [-19.5, 36.5, 0]];
  const shoulder = rim.map(([x, y, z]) => [x * .66, 39.8 + (y - 36.5) * .25, z * .65]);
  const ridge = rim.map(([x]) => [Math.sign(x) * 6.8, 44.5, 0]);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, a = rim[i], b = rim[j], c = shoulder[j], d = shoulder[i], p = ridge[i], q = ridge[j];
    P.tri([a, c, b], tile);
    P.tri([a, d, c], tile);
    P.tri([a, b, c], timber);
    P.tri([a, c, d], timber);
    P.tri([d, p, c], tile);
    P.tri([d, c, p], timber);
    if (p[0] !== q[0]) {
      P.tri([p, q, c], tile);
      P.tri([p, c, q], timber);
    }
    P.beam(a, b, .8, edge, false);
    if (i % 2 === 0) {
      P.beam(a, d, .88, edge, false);
      P.beam(d, p, .82, edge, false);
    }
  }
  P.beam([-7.6, 45, 0], [7.6, 45, 0], 1.45, edge);
  for (const s of [-1, 1]) P.beam([s * 7, 45, 0], [s * 8.8, 46.35, 0], .92, edge, false);
  // A side table holds a lidded gaiwan and a pair of porcelain cups.
  P.box(7.7, .75, 8.1, -7.4, .82, 8.5, timber);
  P.box(3.5, 3.85, 3.6, -7.4, 2.94, 8.5, post);
  P.box(10.4, .88, 7.8, -7.4, 5.12, 8.5, 0x986949, { mat: MAT.wood });
  P.cyl(2.3, 1.18, 2.1, -9.3, 6.60, 8.5, 0xd8d7b7, { seg: 9 });
  P.cyl(.53, 2.15, .7, -9.3, 8, 8.5, 0x709a8b, { seg: 9 });
  P.cyl(.43, .48, .55, -9.3, 8.63, 8.5, 0x496e65, { seg: 6 });
  for (const z of [7.1, 10.2]) {
    P.cyl(.87, .58, 1.23, -5.1, 6.17, z, 0xe5ddc2, { seg: 7 });
    P.cyl(.68, .68, .08, -5.1, 6.81, z, 0x997751, { seg: 7, hull: false });
  }
}

function leisureSakuraBench(P, { snow }) {
  const timber = 0x89624c, cream = 0xd2ad80, bark = 0x745846;
  for (const z of [-3.6, -.5, 2.6, 5.7]) P.box(28, .53, 2.85, -2, .32, z, cream, { mat: MAT.wood });
  for (const x of [-14.7, 10.7]) {
    P.box(1.55, 9.8, 1.9, x, 4.9, -6.6, timber);
    P.beam([x, .6, 3.5], [x, 5.4, -6.6], .86, timber, false);
  }
  for (const y of [5.6, 9.0]) P.box(28, 1.95, 1.25, -2, y, -6.7, timber, { mat: MAT.wood });
  // The flowering bough grows into the sitter's sightline. Its trunk stays beside the bench.
  P.cyl(4.6, 5.6, .72, 12.8, .36, 12.2, 0x989c81, { seg: 8 });
  P.beam([12.8, .7, 12.2], [12.4, 14.9, 12.1], 2.75, bark);
  P.beam([12.4, 14.5, 12.1], [9.9, 23.6, 13], 2.45, bark);
  P.beam([10, 22.2, 13], [5.5, 29.6, 13.7], 1.65, bark);
  P.beam([5.5, 29.2, 13.7], [-.6, 33.2, 13.8], 1.25, bark);
  P.beam([11, 19.8, 12.7], [16.1, 26.1, 14.4], 1.8, bark);
  P.beam([16.1, 25.7, 14.4], [17.8, 31.1, 13.2], 1.3, bark);
  P.beam([9.9, 23.4, 13], [10.7, 33.8, 16.1], 1.55, bark);
  const shade = 0xc68b9a;
  for (const [x, y, z, rx, ry, rz, t, color] of [
    [1.5, 35, 15, 6.5, 3.7, 4.4, .18, 0xe9acbb], [-3, 33.6, 14.7, 3.6, 2.45, 3.1, .58, 0xf1c3cf],
    [7.4, 32.4, 14.2, 5.1, 3.6, 4.1, .46, 0xda97aa], [10.5, 36.7, 16.8, 6, 4.5, 4.4, .25, 0xf0c1cc],
    [17, 32.1, 14, 4.8, 3.4, 4, .71, 0xe8a6b7], [15.8, 35, 15.6, 4.3, 3.2, 3.9, .3, 0xedb8c3],
  ]) twoToneEllipsoid(P, x, y, z, rx, ry, rz, snow ? 0xe9ddde : color, shade, 7, t);
  // Five-petal florets face out of both sides of the branch.
  for (const [x, y, z, sign] of [[-2, 34.7, 17.35, 1], [2.35, 36.2, 18.4, 1], [8.05, 32.7, 17.9, 1],
  [9.3, 37.1, 20.55, 1], [16.7, 34.2, 18.5, 1], [-1, 35.2, 11.2, -1], [12.4, 37.2, 13.25, -1]]) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5;
      const dx = Math.sin(a), dy = Math.cos(a);
      const petal = (u, v) => [x + dx * u + dy * v, y + dy * u - dx * v, z];
      const p = [petal(0, 0), petal(.92, .50), petal(1.46, .12), petal(1.42, -.24), petal(.87, -.48)];
      for (let j = 1; j < 4; j++) P.tri(sign > 0 ? [p[0], p[j], p[j + 1]] : [p[0], p[j + 1], p[j]], 0xffe2e3);
    }
    P.cyl(.35, .35, .2, x, y, z + sign * .1, 0xd9a965, { seg: 6, rx: Math.PI / 2, hull: false });
  }
  for (const [x, z] of [[-11.7, 3.1], [6.7, 4.3], [7, 7.2], [4.1, 8.25]]) {
    P.tri([[x - .55, .61, z], [x + .65, .61, z + .23], [x + .38, .61, z - .46]], 0xe7a2b4);
  }
}

function leisureGearOrrery(P) {
  const bronze = 0xa5794d, brass = 0xd3a75c, iron = 0x49585b, walnut = 0x795a45, teal = 0x779d98;
  const z = 13.5;
  P.cyl(7.6, 9.25, 1.7, 0, .85, z, walnut, { seg: 12 });
  P.cyl(5.7, 7.4, 1.6, 0, 2.5, z, bronze, { seg: 12 });
  P.cyl(3.1, 4.5, 5.7, 0, 6, z, iron, { seg: 10 });
  P.cyl(7.4, 4.1, 2, 0, 9.7, z, bronze, { seg: 12 });
  P.cyl(8, 7.6, 1.05, 0, 11.1, z, brass, { seg: 12 });
  P.cyl(6.6, 6.6, .55, 0, 11.83, z, 0x4d6263, { seg: 12 });
  // The moving handle in the operate pose pivots at (-6.2,10.4,-2.2) about X.
  // The return crank on the far cheek stays visible when the instrument is empty.
  P.beam([-3.7, 4.1, z], [-4.9, 10.4, -2.2], 2.3, bronze);
  P.gear(4.55, 8, -5, 10.4, -2.2, brass, "x");
  P.cyl(.85, .85, 3.1, -5.15, 10.4, -2.2, iron, { seg: 7, rz: Math.PI / 2 });
  P.beam([-3.8, 10.4, -2.2], [-3.8, 7.9, -4.5], .85, iron, false);
  P.cyl(.63, .63, 2.1, -2.8, 7.9, -4.5, walnut, { seg: 7, rz: Math.PI / 2 });
  P.gear(2.7, 6, -5, 13.3, 4.2, bronze, "x");
  P.box(11.8, 1.15, 8, 0, 10.95, 1.4, iron);
  P.beam([-4.5, 11.25, 4], [-3.8, 11.25, z], 1.45, bronze, false);
  P.beam([4.5, 10.5, 4], [3.8, 6.5, z], 1.1, bronze, false);
  for (const [x, y] of [[2, 12.25], [4.6, 11.8]]) P.cyl(.85, .97, .81, x, y, -1.25, teal, { seg: 7, hull: false });
  // Two radial arms turn on separate brass collars. The tilted meridian surrounds the sun.
  P.cyl(.9, 1.3, 14, 0, 18.7, z, brass, { seg: 8 });
  const orbit = a => [10.8 * Math.cos(a), 25.2 + 9.7 * Math.sin(a), z + 3.4 * Math.cos(a)];
  for (let i = 0; i < 18; i++) P.beam(orbit(i * Math.PI / 9), orbit((i + 1) * Math.PI / 9), .72, bronze, false);
  twoToneEllipsoid(P, 0, 25.2, z, 3.3, 3.3, 3.3, 0xf1c46e, brass, 9);
  for (const [x, py, pz, r, colour] of [[-10.7, 18.9, z + 3.9, 2.65, teal], [8.3, 21.3, z - 5.5, 2.15, 0xb77c59]]) {
    P.cyl(1.55, 1.55, .85, 0, py - 1.85, z, bronze, { seg: 8 });
    P.beam([0, py - 1.85, z], [x, py - 1.85, pz], .69, brass, false);
    P.beam([x, py - 1.85, pz], [x, py, pz], .48, brass, false);
    twoToneEllipsoid(P, x, py, pz, r, r, r, colour, iron, 8);
  }
  P.beam([-10.7, 18.9, z + 3.9], [-13.5, 20.2, z + 5], .35, bronze, false);
  twoToneEllipsoid(P, -13.5, 20.2, z + 5, .91, .91, .91, 0xe6d6b9, bronze, 7);
}

const modernSecondLeisure = {
  cyberpunk: {
    id: "vr-station", activity: "vr-station", pose: "stand", prop: null, pair: false,
    slots: [[0, 0, 0]], blocks: [[-15, 1, 4.3]], build: leisureVR,
  },
  research: {
    id: "chess-club", activity: "chess-club", pose: "chess", prop: null, pair: true,
    slots: [[0, -21.8, 0], [0, 21.8, Math.PI]], blocks: [[-5.7, 0, 7], [5.7, 0, 7], [14.6, 0, 2.4]], build: leisureChessClub,
  },
  outpost: {
    id: "container-perch", activity: "container-perch", pose: "sit", prop: null, pair: false,
    slots: [[0, 4.6, 0]], blocks: [[-11.7, -10.8, 6.1], [0, -10.8, 6.1], [11.7, -10.8, 6.1]], build: leisureContainerPerch,
  },
  chinese: {
    id: "tea-pavilion", activity: "tea-pavilion", pose: "tea", prop: "cup", pair: false,
    slots: [[0, -2.8, 0]], blocks: [[-14.4, -10.5, 2.4], [14.4, -10.5, 2.4], [-14.4, 10.5, 2.4], [14.4, 10.5, 2.4], [-7.6, 8.7, 3.7]], build: leisureTeaPavilion,
  },
  wafu: {
    id: "sakura-bench", activity: "sakura-bench", pose: "sit", prop: null, pair: false,
    slots: [[-2, 2.4, 0]], blocks: [[-11.7, -6.8, 3.1], [7.8, -6.8, 3.1], [12.8, 12.2, 4.15]], build: leisureSakuraBench,
  },
  steampunk: {
    id: "gear-orrery", activity: "gear-orrery", pose: "operate", prop: null, pair: false,
    slots: [[0, -12.8, 0]], blocks: [[0, 13.5, 8.5], [-6.2, 1, 3], [3.2, 2.4, 3]], build: leisureGearOrrery,
  },
};

const villageCream = 0xffe8bf;

function villageInlay(P, r, x, y, z, colour, side, sides) {
  const vertex = a => side === "top" ? [x + r * Math.cos(a), y, z - r * Math.sin(a)]
    : [x + r * Math.cos(a), y + (side === "back" ? -1 : 1) * r * Math.sin(a), z];
  for (let i = 0; i < sides; i++) P.tri([[x, y, z], vertex(2 * Math.PI * i / sides), vertex(2 * Math.PI * (i + 1) / sides)], colour);
}

function villageArchery(P) {
  const timber = 0x956b48, gold = 0xe7b867, x = 6.5, z = -13, y = 21;
  for (const s of [-1, 1]) {
    P.beam([x + s * 8.5, .8, z + 3.4], [x + s * 3, 24, z - 1.4], 2.3, timber);
    P.box(4.7, 1.4, 4.9, x + s * 8.5, .7, z + 3.4, timber);
  }
  P.beam([x, .7, z - 10.5], [x, 23, z - 2], 2.1, timber);
  P.box(15, 2, 2, x, 9.1, z + 1.1, 0xb18856, leisureWood);
  const face = { rx: Math.PI / 2, seg: 16 };
  P.cyl(10.5, 10.9, 4.5, x, y, z, 0xbd8a52, face);
  P.cyl(10.1, 10.3, 1, x, y, z + 2.3, gold, face);
  for (const [r, c, offset] of [[8.25, 0x557775, 3], [6.25, 0xefce8d, 3.19], [4.45, 0xaf5156, 3.38], [2.1, 0xefc35a, 3.57]]) {
    villageInlay(P, r, x, y, z + offset, c, "front", 16);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    P.box(1.1, 1.75, 4.5, x + 10.25 * Math.sin(a), y + 10.25 * Math.cos(a), z + .1, 0xcfab71, { rz: -a });
  }
  // A painted line across the viewing spot marks the fairground game.
  const yaw = Math.atan2(18.5, -26);
  P.box(19, .4, 1.6, -12 + Math.sin(yaw) * 3.2, .2, 13 + Math.cos(yaw) * 3.2, villageCream, { ry: yaw });
  for (const s of [-1, 1]) {
    P.cyl(1.15, 1.5, .75, -12 + Math.sin(yaw) * 3.2 + s * Math.cos(yaw) * 9.6, .375,
      13 + Math.cos(yaw) * 3.2 - s * Math.sin(yaw) * 9.6, gold, { seg: 6 });
  }
}

function villageRead(P, { pal }) {
  const timber = pal?.trim ?? 0x916848, slats = 0xb4865d, iron = 0x43665f, paper = 0xf6e6c8, ink = 0x545d60;
  for (const z of [-4.3, -1.1, 2.1, 5.3]) P.box(34.5, .55, 3, -4.5, .3, z, slats, leisureWood);
  for (const x of [-21.5, 12.5]) {
    P.beam([x, .75, -5.3], [x, 13.9, -10.9], 1.5, iron);
    P.beam([x, .75, 4.8], [x, 6.5, 5.5], 1.3, iron);
    P.beam([x, 6.5, 5.5], [x, 7.5, -8.1], 1.3, iron);
  }
  for (let i = 0; i < 3; i++) P.box(35, 2.75, 1.3, -4.5, 6.1 + 3.25 * i, -7.75 - 1.39 * i, slats, { rx: -.38, ...leisureWood });
  // A newspaper rack beside the reader holds folded broadsheets with a masthead and columns.
  const x = 19.2, z = -2.3;
  for (const s of [-1, 1]) P.box(1.5, 12.6, 8, x + s * 5.8, 6.3, z, timber, leisureWood);
  P.box(11.9, 5, 1.6, x, 5, z + 3.3, iron);
  P.box(12.7, 1.5, 8.5, x, 1.1, z, iron);
  for (const [xx, w, h, zz] of [[x - 1, 8.3, 10.5, z + 1], [x + 1.5, 7.9, 13.4, z - 1.4]]) {
    P.box(w, h, .8, xx, h / 2 + 2.1, zz, paper);
    P.box(w - 1.4, .9, .3, xx, h + .45, zz + .48, ink);
    for (const dx of [-.22, .22]) for (const dy of [2.7, 4.2, 5.7])
      P.box(w * .34, .38, .27, xx + w * dx, h + 1 - dy, zz + .53, ink);
  }
}

function villageGuitar(P, { pal }) {
  const blue = pal?.trim ?? 0x4382aa, white = 0xf5e9cf, terra = 0xc98258, rim = 0x845236;
  P.box(24, 1.1, 3.2, 0, .55, -10.2, blue);
  P.box(23.4, 4.6, 2.3, 0, 3.3, -10.3, white);
  P.box(24, 1, 3, 0, 5.7, -10.2, blue);
  P.box(16.4, .5, 10.2, 0, .25, -.3, 0xd29d75);
  const flowerpot = (x, z, h) => {
    P.cyl(3.2, 2.2, h, x, h / 2, z, terra, { seg: 7 });
    P.cyl(3.45, 3.5, .95, x, h - .15, z, terra, { seg: 7 });
    for (const [dx, dy, dz] of [[-1.5, 3, 0], [1, 4.7, -.7], [1.7, 2.6, 1.1]]) {
      P.beam([x, h, z], [x + dx, h + dy, z + dz], .65, 0x68805b, false);
      P.cyl(1.7, 1.15, 1.8, x + dx, h + dy, z + dz, 0xd88594, { seg: 5 });
    }
  };
  flowerpot(-16, -6.7, 5.5);
  P.cyl(3.2, 2.8, .8, 16.3, .4, 9.5, blue, { seg: 9 });
  for (const [dx, dz] of [[-.7, -.8], [1, .65]]) P.cyl(.85, .85, .27, 16.3 + dx, .94, 9.5 + dz, 0xddb65e, { seg: 7 });

  // Across the lap: the right hand meets the sound hole and the left rests on the fretboard.
  // Two padded forks hold the instrument in place while the musician is away.
  for (const x of [-8.6, 6.5]) {
    P.box(3, .65, 3.6, x, .33, 10, rim);
    P.beam([x, .65, 10], [x, x < 0 ? 3.4 : 5.8, 9.2], .85, rim, false);
  }
  const surface = (u, v, t) => [u, 6.65 + .075 * u + .64 * v + .77 * t, 8.25 - .77 * v + .64 * t];
  const slices = [[-14.3, 1.45], [-13.45, 3.55], [-10.5, 4.8], [-7.9, 4.75], [-5.3, 3.25], [-3.9, 2.65],
  [-2.35, 3.45], [-.8, 3.4], [.95, 2.05], [1.55, 1.2]];
  const quad = (a, b, c, d, col) => { P.tri([a, b, c], col); P.tri([a, c, d], col); };
  for (let i = 0; i < slices.length - 1; i++) {
    const [a, ra] = slices[i], [b, rb] = slices[i + 1];
    quad(surface(a, -ra, .05), surface(b, -rb, .05), surface(b, rb, .05), surface(a, ra, .05), 0xe5b977);
    quad(surface(a, ra, -1.65), surface(b, rb, -1.65), surface(b, -rb, -1.65), surface(a, -ra, -1.65), rim);
    for (const s of [-1, 1]) {
      const ab = s < 0 ? [b, rb] : [a, ra], cd = s < 0 ? [a, ra] : [b, rb];
      quad(surface(ab[0], s * ab[1], .05), surface(cd[0], s * cd[1], .05),
        surface(cd[0], s * cd[1], -1.65), surface(ab[0], s * ab[1], -1.65), rim);
    }
  }
  for (const [index, sign] of [[0, -1], [slices.length - 1, 1]]) {
    const [u, r] = slices[index];
    quad(surface(u, sign * r, .05), surface(u, -sign * r, .05), surface(u, -sign * r, -1.65), surface(u, sign * r, -1.65), rim);
  }
  for (const [r, t, col] of [[1.65, .08, 0xa96648], [1.22, .11, 0x513f38]]) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
      P.tri([surface(-4.4, 0, t), surface(-4.4 + r * Math.cos(a), r * Math.sin(a), t),
      surface(-4.4 + r * Math.cos(b), r * Math.sin(b), t)], col);
    }
  }
  const slab = (a, b, half, t, shade) => quad(surface(a, -half, t), surface(b, -half, t), surface(b, half, t), surface(a, half, t), shade);
  P.beam(surface(.85, 0, -.25), surface(11.9, 0, -.25), 1.45, rim);
  slab(.6, 10.3, .9, .49, 0x653e31);
  slab(-9.6, -8.4, 1.75, .17, rim);
  for (const u of [2.1, 3.6, 5.2, 7, 9.05]) slab(u, u + .19, .9, .52, 0xd7b789);
  const string = (v) => quad(surface(-9.1, v, .54), surface(11.5, v, .54), surface(11.5, v + .13, .54), surface(-9.1, v + .13, .54), villageCream);
  for (const v of [-.55, -.07, .41]) string(v);
  P.box(3.3, 1.5, 1.9, ...surface(11.6, 0, .13), 0x9e6b43, { rz: .075 });
  for (const u of [10.7, 12, 13]) for (const s of [-1, 1]) {
    P.box(.57, .68, .8, ...surface(u, s * 1.5, .15), 0xe5cda4);
  }
}

function villageWoodBlock(P, { snow }) {
  const bark = 0x886046, cut = 0xe1ba83, iron = 0x586267;
  // The stump flares into the roots. Its light top shows the growth rings.
  P.cyl(6.5, 8.1, 3.1, 0, 1.55, -1.2, bark, { seg: 9 });
  P.cyl(6.2, 6.5, 5.2, 0, 5.6, -1.2, bark, { seg: 9 });
  P.cyl(5.75, 6, .5, 0, 8.32, -1.2, cut, { seg: 9 });
  for (const [r, y, c] of [[4.5, 8.61, 0xc28f5f], [4.18, 8.69, cut], [2.7, 8.77, 0xc28f5f], [2.48, 8.85, cut]]) {
    villageInlay(P, r, -.28, y, -1.2, c, "top", 9);
  }
  // A split billet presents its front face to the existing build/hammer stroke.
  P.box(2.8, 10, 4.1, -1.2, 13.8, 1.05, 0xc19561, { rz: .075, ...leisureWood });
  P.box(3.15, 9.5, 4.3, 1.85, 13.6, .95, 0xe6c28e, { rz: -.095, ...leisureWood });
  P.profile([[-1.0, 2.4], [0, -.7], [1.1, 2.4]], 2.2, .4, 17.6, .9, iron);
  // A low stack of birch logs, with the cut faces turned out towards the path.
  const logs = [[-2.9, 2.45], [2, 2.45], [6.9, 2.45], [-.45, 6.4], [4.45, 6.4], [2, 10.35]];
  for (const [i, [dx, y]] of logs.entries()) {
    const x = 13.3 + dx, z = -7 + (i % 2) * .55, len = i === 5 ? 15 : 18.5;
    P.cyl(2.4, 2.45, len, x, y, z, i % 2 ? 0xc6a580 : 0xb79778, { seg: 7, rx: Math.PI / 2 });
    villageInlay(P, 1.98, x, y, z + len / 2 + .15, cut, "front", 7);
    villageInlay(P, 1.98, x, y, z - len / 2 - .15, cut, "back", 7);
    if (i >= 3) P.box(2.4, .48, .8, x + .35, y + 2.15, z - .8, snow ? 0xf1ece0 : 0x756953, { ry: .28 });
  }
  for (const [x, z, yaw] of [[-7.7, 5, .4], [-4.8, 7, -.6], [-8.2, -3.4, -.2]]) {
    P.box(3.75, .5, 1.05, x, .3, z, cut, { ry: yaw });
  }
}

function villageFirefly(P, { snow }) {
  const bark = 0x8e654e, gold = 0xf5c978, cord = 0x725947, seat = snow ? 0xd4ded3 : 0x9cb580;
  // A rolled leaf forms a low seat with a stitched midrib visible on the empty mat.
  P.cyl(7.8, 8.7, .6, 0, .3, .8, seat, { seg: 7, ry: .23 });
  P.beam([-4.8, .64, -3], [5.2, .64, 6.2], .46, 0xb3c38c, false);
  for (const [x, z, h, r, cap] of [[-18, -6, 50, 5.5, 0xad7aa6], [19, -9, 56, 7, 0xac6f9a]]) {
    const inward = -Math.sign(x);
    P.cyl(2, 3.4, 4.8, x, 2.4, z, 0xa98970, { seg: 7 });
    P.beam([x, 3, z], [x - inward, h * .54, z - 1.2], 2.5, bark);
    P.beam([x - inward, h * .54, z - 1.2], [x + inward, h, z], 2, bark);
    const cx = x + inward;
    const ring = (rad, y, a) => [cx + rad * Math.cos(a), y, z + rad * Math.sin(a)];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4;
      const lo = ring(r, h + .6, a), hi = ring(r, h + .6, b);
      const la = ring(r * .68, h + 2.8, a), lb = ring(r * .68, h + 2.8, b);
      P.tri([[cx, h - 1.4, z], lo, hi], 0xe0c4a2);
      P.tri([lo, la, lb], cap); P.tri([lo, lb, hi], cap);
      P.tri([[cx, h + 5, z], lb, la], snow ? 0xf0e9e6 : cap);
    }
  }
  const knots = [[-17, 48.4, -6], [-10, 46.1, -5.8], [-.5, 46.4, -6.5], [10, 49, -7.25], [18, 54, -9]];
  for (let i = 1; i < knots.length; i++) P.beam(knots[i - 1], knots[i], .72, cord, false);
  for (const [i, [x, y, z]] of knots.slice(1, -1).entries()) {
    const h = y - 2.4 - i * .45;
    P.beam([x, y, z], [x, h, z], .57, cord, false);
    P.box(3.6, .8, 3.3, x, h - .4, z, 0xa17350);
    P.glow(2.7, 3.4, 2.6, x, h - 2.5, z, i % 2 ? 0xffdf92 : gold, 4);
    for (const s of [-1, 1]) P.box(.43, 3.8, .43, x + s * 1.35, h - 2.45, z + .95, cord);
    P.box(3.25, .75, 3.05, x, h - 4.45, z, 0xb78b58);
  }
  for (const [i, [x, y, z]] of [[-16, 18.4, 3.2], [14.8, 23.8, 4.6], [8.8, 37.4, 4.8], [-12.5, 31.8, 2.5]].entries()) {
    P.glow(.93, .93, 1.25, x, y, z, 0xffe7a2, 4);
    for (const s of [-1, 1]) {
      const a = [x, y, z], b = [x + s * 1.75, y + .8, z + .12], c = [x + s * .7, y + .45, z + .95];
      const d = [x + s * .8, y + .53, z + .36];
      const wing = i % 2 ? 0xe5e4ae : 0xdde7b6;
      for (const tri of [[a, b, c], [a, d, b], [b, d, c], [c, d, a]]) P.tri(s > 0 ? tri : [tri[0], tri[2], tri[1]], wing);
    }
  }
}

const villageSecondLeisure = {
  medieval: {
    id: "archery-target", activity: "archery-target", pose: "stand", prop: null, pair: false,
    slots: [[-12, 13, Math.atan2(18.5, -26)]], blocks: [[6.5, -13, 6.4], [-1, -10, 2.6], [14, -10, 2.6], [6.5, -22.5, 2.2]], build: villageArchery,
  },
  cottage: {
    id: "newspaper-bench", activity: "newspaper-bench", pose: "read", prop: "book", pair: false,
    slots: [[-4.5, 1.8, 0]], blocks: [[-20, -7.2, 3], [-11, -11.4, 3], [0, -11.4, 3], [12.5, -7.2, 3], [19.2, -2.3, 6.5]], build: villageRead,
  },
  mediterranean: {
    id: "guitar-corner", activity: "guitar-corner", pose: "sit", prop: null, pair: false,
    slots: [[0, 0, 0]], blocks: [[-6.1, -10.2, 2], [6.1, -10.2, 2], [-16, -6.7, 3.5], [16.3, 9.5, 3.2]], build: villageGuitar,
  },
  nordic: {
    id: "woodcutting-block", activity: "woodcutting-block", pose: "build", prop: "hammer", pair: false,
    slots: [[0, 15.5, Math.PI]], blocks: [[0, -1.2, 7.3], [13.1, -7.1, 6.8], [13.1, -12, 5.3]], build: villageWoodBlock,
  },
  mushroom: {
    id: "firefly-seat", activity: "firefly-seat", pose: "stargaze", prop: null, pair: false,
    slots: [[0, 0, 0]], blocks: [[-18, -6, 3.4], [19, -9, 3.4]], build: villageFirefly,
  },
};

const secondLeisure = { ...modernSecondLeisure, ...villageSecondLeisure };
export const LEISURE = Object.fromEntries(Object.entries({ ...easternLeisure, ...harborLeisure })
  .map(([look, entries]) => [look, [...entries, secondLeisure[look]]]));

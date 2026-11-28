/** Civic buildings for planned lots, independent of the number of residents.
 * Measurements are model millimetres. Each plot is centred on X/Z, ground is Y=0,
 * and the public entrance or display faces the street at +Z. */
import { MAT } from "./geo.js";
import { MORE_FILLERS } from "./fillers-more.js";
import { SHOP_K, beaconSpire, cornerScreenMall, neonArcadeShops } from "./cyber-fillers.js";
import { medievalKitEntries } from "./medieval-kit.js";
import { OUTPOST_KIT } from "./outpost-kit.js";
import { STEAM_KIT } from "./steam-kit.js";

function entry(id, w, d, h, minLevel, build, { weight = 1, minSize = 0 } = {}) {
  return { id, w, d, h, minLevel, minSize, weight, build };
}

const modernSteel = 0x455466, modernGlass = 0x80afbd, modernAqua = 0x65e1dc;
const modernDetail = { hull: false };

// The vestibule ends flush with the pavement. The glazing is proud of its dark metal leaf.
function modernDoor(P, x, bottom, z, w, h, frame, glass = modernGlass) {
  P.box(w + 2, h + 1, 1.6, x, bottom + (h + 1) / 2, z + .66, frame);
  for (const side of [-1, 1]) {
    P.pane(w * .42, h * .69, x + side * w * .238, bottom + h * .57, z + 1.51, 0, glass);
  }
  P.box(w + 3.5, .85, 4, x, bottom + .425, z + 2.7, 0xaeb7bc, modernDetail);
}

function modernWindowBand(P, width, height, x, y, z, yaw, count, glass = modernGlass) {
  const pitch = width / count;
  for (let i = 0; i < count; i++) {
    const dx = (i + .5 - count / 2) * pitch;
    P.pane(pitch - 1.2, height, x + dx * Math.cos(yaw), y, z - dx * Math.sin(yaw), yaw, glass, i % 3 ? 1 : 0);
  }
}

function modernClippedBox(P, w, h, d, cut, x, y, z, col) {
  const a = w / 2, b = h / 2;
  P.profile([[-a + cut, -b], [a - cut, -b], [a, -b + cut], [a, b - cut], [a - cut, b], [-a + cut, b], [-a, b - cut], [-a, -b + cut]], d, x, y, z, col);
}

// Street lamps, cold windows and the warmer shop lights use separate emissive colours at night.
const cityInk = 0x273144, cityViolet = 0x766d8c, cityCoral = 0xec877d, cityGold = 0xe8ba76;
const cityGlass = [0x668998, 0x92bbb7, 0xd0a487, 0x40576b, 0x8d9eb5];

function cityWindows(P, width, height, x, y, z, yaw, count, phase = 0) {
  const pitch = width / count;
  for (let i = 0; i < count; i++) {
    const dx = (i + .5 - count / 2) * pitch, k = (i + phase) % 5;
    P.pane(pitch - .96, height, x + dx * Math.cos(yaw), y, z - dx * Math.sin(yaw), yaw,
      cityGlass[k], [0, 4, 1, 0, 4][k]);
  }
}

// The face is an abstract circuit diagram. Its coloured return is visible down the street.
function cityBlade(P, x, y, z, w, h, color, glyph = 0) {
  P.box(w, h, 2.1, x, y, z, cityInk);
  P.pane(w - 1, h - 1.2, x, y, z + 1.09, 0, color, 4);
  P.glow(.65, h * .76, 1.9, x + w / 2, y, z, color, 4);
  for (let k = 0; k < 3; k++) {
    const shift = (k + glyph) % 2 ? .12 : -.12, yy = y + (k - 1) * h * .23;
    P.pane(w * .44, h * .045, x + w * shift, yy, z + 1.16, 0, cityInk, 4);
    P.pane(w * .10, h * .09, x + w * (shift + .17), yy + h * .038, z + 1.17, 0, cityInk, 4);
  }
}

function cityCondenser(P, x, y, z, w) {
  P.box(w, w * .61, 3.4, x, y, z, 0x86929b);
  P.pane(w * .79, w * .4, x, y, z + 1.74, 0, 0x425061, 0);
  for (const dy of [-.09, .09]) P.pane(w * .75, .43, x, y + w * dy, z + 1.8, 0, 0x94a5ac, 0);
}

function modernShop(P, { pal, snow }) {
  P.box(34.8, 2, 30, 0, 1, 0, modernSteel);
  P.box(31.2, 21, 22, 0, 12.5, -2.2, pal.wall);
  P.box(21, 11, 16, -4.4, 28.4, -3.3, 0x647084);
  P.box(22.6, 1.65, 18, -4.4, 34.1, -3.3, snow ? 0xdce4e8 : pal.roof);
  cityWindows(P, 16.8, 5.2, -4.4, 28.4, 4.8, 0, 3, 2);
  cityCondenser(P, 10.8, 25.2, 4.25, 7);
  P.box(28.8, 10.2, 1.1, -.2, 11, 8.9, cityInk);
  modernDoor(P, 9.6, 2, 9.1, 6.6, 14, pal.trim);
  cityWindows(P, 16.6, 8.1, -5.8, 11.2, 9.53, 0, 2, 1);
  cityWindows(P, 16, 5.8, 15.67, 13.3, -2.2, Math.PI / 2, 2);
  P.box(18.9, 1.45, 3.7, -6, 7.2, 10.7, 0xc79975);
  for (const x of [-10.5, -1.2]) {
    P.cyl(.72, 1.3, 2.7, x, 3.35, 13.6, pal.trim, { seg: 6 });
    P.cyl(1.65, 1.7, 1.05, x, 5.2, 13.6, cityCoral, { seg: 7 });
  }
  P.box(33.5, 1.9, 7.3, 0, 19.8, 10.9, 0x576777, { rx: .13 });
  for (let i = 0; i < 9; i++) P.pane(2.7, 2.4, (i - 4) * 3.58, 18.05, 14.6, 0, i % 2 ? cityCoral : cityGold, 4);
  P.box(2.1, 10.4, 2.2, -4.7, 36.6, 3, pal.trim);
  // The enamel bowl overhangs the serving counter; two chopsticks break its top edge.
  P.profile([[-9.1, 1.55], [-5.2, -3.85], [4.25, -3.85], [8.6, 1.55]], 2.05, -4.7, 41.2, 3.8, pal.accent);
  P.glow(17.2, 1.05, 1.5, -4.7, 43.15, 4.8, modernAqua, 4);
  P.glow(7, .8, 1.25, -4.7, 37.35, 4.7, cityGold, 4);
  for (const x of [-3.2, .25]) P.box(.84, 7.9, .85, x, 45.5, 4.3, cityGold, { rz: -.48, hull: false });
  cityBlade(P, 13.7, 28.8, 8, 4.7, 15.7, pal.accent, 1);
}

function vendingNook(P, { pal, snow }) {
  P.box(23.2, 1, 15, 0, .5, 0, modernSteel);
  P.box(1.2, 20.8, 1.4, -9.7, 11.4, -4.2, cityInk);
  P.box(1.2, 20.8, 1.4, 9.5, 11.4, -4.2, cityInk);
  modernClippedBox(P, 10.4, 17.6, 7.8, 1.1, -4.4, 9.8, -.5, pal.wall);
  modernClippedBox(P, 7.6, 12.5, 7.1, .85, 5.85, 7.25, .05, 0x697985);
  P.box(8.7, 8.1, .46, -4.4, 12.8, 3.5, cityInk, modernDetail);
  for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++) {
    const x = -7 + col * 2.55, y = 10.9 + row * 3.8, c = [modernAqua, cityCoral, cityGold][(col + row) % 3];
    P.pane(1.7, 2.15, x, y, 3.8, 0, c, 4);
    P.pane(.86, .39, x, y + 1.25, 3.8, 0, c, 4);
  }
  P.box(5.8, 1.9, .55, -4.4, 4, 3.55, cityInk, modernDetail);
  P.pane(1.1, 1.5, -.85, 7.18, 3.52, 0, pal.accent, 4);
  for (let j = 0; j < 3; j++) P.pane(4.7, 1.6, 5.6, 5.3 + j * 2.47, 3.66, 0, j === 1 ? cityGold : modernAqua, 4);
  P.pane(2.4, 1.2, 9.7, 8, .5, Math.PI / 2, cityCoral, 4);
  P.box(22.8, 1.4, 11.5, 0, 21.75, .08, snow ? 0xd6e1e3 : 0x738591, { rx: .09 });
  P.glow(17, .55, .65, 0, 20.9, 5.85, modernAqua, 4);
  P.box(1.1, 5.05, 1.1, -7.9, 23.85, -2.4, pal.trim);
  P.box(8.7, 4.2, 1.45, -5.9, 25.7, -2.4, cityInk);
  P.pane(4.9, .75, -5.8, 25.6, -1.63, 0, pal.accent, 4);
  P.pane(1.1, 1.7, -8.15, 25.95, -1.62, 0, pal.accent, 4);
}

function modernApartments(P, { pal, snow, variant = 0, low = false }) {
  const spine = 0x566575, pod = 0x798393;
  if (low) {
    P.box(51, 20, 39, 0, 10, 0, pal.wall);
    P.box(17, 147, 27, 0, 92.8, -4, spine);
    for (let f = 0; f < 5; f++) {
      const s = f % 2 ? 1 : -1;
      P.box(f === 4 ? 29 : 45, 21, f % 2 ? 34 : 29, f === 4 ? -6 : s * 2, 33 + f * 29, 0, f % 2 ? pod : pal.wall);
      P.pane(f === 4 ? 14 : 28, 3.4, f === 4 ? -6 : s * 2, 34 + f * 29, (f % 2 ? 34 : 29) / 2 + .08, 0, modernAqua, 4);
    }
    P.box(2, 16, 2, -3, 174, -4, pal.accent);
    return;
  }
  P.box(54, 2.4, 42, 0, 1.2, 0, modernSteel);
  P.box(50, 17, 36, 0, 10.9, -1, pal.wall);
  modernDoor(P, 3, 2.4, 17, 10, 14, pal.trim);
  cityWindows(P, 14, 6.7, -13.1, 11.3, 17.1, 0, 3);
  P.box(53, 2.2, 38, 0, 20.1, -1, pal.roof);
  P.box(17, 146, 27, 0, 93.7, -4, spine);
  // Clip-on rooms alternate in depth. The open belt between pairs exposes the service spine.
  for (let f = 0; f < 5; f++) for (const s of [-1, 1]) {
    if (f === 4 && s === 1) continue;
    const x = s * (f % 2 ? 9.7 : 11.8), y = 33 + f * 29 + (s > 0 ? 2.3 : 0), d = (f + (s > 0 ? 1 : 0)) % 2 ? 37 : 29;
    modernClippedBox(P, 24, 22, d, 3.9, x, y, -.8, (f + (s > 0 ? 1 : 0)) % 3 ? pod : pal.wall);
    const face = d / 2 - .8;
    P.box(20.5, 11.5, 1.05, x, y, face, pal.trim, modernDetail);
    cityWindows(P, 18.4, 8.8, x, y, face + .59, 0, 3, f + variant);
    cityWindows(P, 18, 7.2, x + s * 12.06, y, -.6, s * Math.PI / 2, 3, 2 + f);
    P.pane(12.6, 1.45, x, y - 7.3, face + .08, 0, s < 0 ? pal.accent : modernAqua, 4);
    if (s < 0 && f % 2 === 0) cityCondenser(P, x + 3.3, y - 8.5, face + 1.6, 5.9);
    if (s > 0) {
      P.box(21.8, 1.15, 4.3, x, y - 10.1, face + 1.55, 0x758a96);
      P.box(19.8, 1.65, .8, x, y - 8.25, face + 3.2, 0x596b78);
      P.pane(7.8, .55, x + 3.7, y - 8.15, face + 3.67, 0, cityGold, 4);
    }
  }
  P.box(3.3, 98, 4.1, 1.25, 74, 16.3, pal.roof);
  cityBlade(P, 1.4, 74, 18.1, 5.2, 50, pal.accent);
  P.box(17.6, 2.7, 27.8, 0, 166.4, -4, snow ? 0xdfebed : modernSteel);
  P.cyl(.58, 1.4, 12.8, -3, 174, -4, 0x92a5b1, { seg: 5 });
  P.glow(1.6, 2, 1.6, -3, 181, -4, pal.accent, 5);
}

function modernBillboard(P, { pal, snow }) {
  P.box(48, 2.5, 37, 0, 1.25, 0, modernSteel);
  modernClippedBox(P, 38, 18, 26, 2.4, 0, 11.5, -1, pal.wall);
  modernDoor(P, -7, 2.5, 12, 8.8, 14, pal.trim);
  cityWindows(P, 18, 6.3, 19.1, 12.1, -1, Math.PI / 2, 3);
  P.box(40.5, 2.1, 29, 0, 21.4, -1, snow ? 0xd9e1e5 : modernSteel);
  P.profile([[-6, 0], [7, 0], [12, 62], [9, 78], [4, 78]], 12, -2, 22, -3, 0x616a83);
  for (const s of [-1, 1]) {
    P.beam([s * 16.8, 22.4, 8], [2 + s * 2.1, 56, -2], 2.8, modernSteel);
    P.beam([3 + s * 1.5, 78, -3], [s * 18, 102, 1], 2.5, 0x718292);
  }
  for (let i = 0; i < 5; i++) P.glow(1.85, 7, .9, 1 + i * .74, 34 + i * 10.1, 3.55, modernAqua, 4);
  modernClippedBox(P, 44, 6.5, 11, 2.4, 0, 102, 0, pal.roof);
  for (const x of [-14, 0, 14]) P.glow(6.5, 1.1, 4.7, x, 105.8, 0, modernAqua, 4);
  // A swimming fish is formed by separate scan lines. The sky stays visible between them.
  for (const [i, [x, w]] of [[-5, 7], [-1, 19], [0, 26], [1.5, 29], [2.5, 27], [2.6, 22], [1.6, 16], [-3.4, 8]].entries()) {
    P.glow(w, 2.1, 3, x, 116 + i * 3.3, .4, i % 3 ? 0x49abb1 : 0x82b8a0, 4);
    if (i > 0 && i < 7) P.glow(4 + Math.abs(3.5 - i) * 2.1, 2.1, 2.6, -17.4, 116 + i * 3.3, .4, pal.accent, 4);
  }
  P.glow(2.1, 1.5, .55, 11, 129, 2.15, cityInk, 4);
  P.glow(3.5, 1.2, 1.4, 21, 133, 0, modernAqua, 4);
  P.glow(1.8, 1.6, 1.4, 23.7, 138.3, -.5, pal.accent, 4);
  P.beam([-19, 104, -2], [-23.1, 112, -2], 2, 0x7a8191);
  P.beam([17, 103, -2], [20.3, 114, -2], 2, 0x7a8191);
}

function modernArcade(P, { pal, snow }) {
  P.box(60, 2, 42, 0, 1, 0, modernSteel);
  P.box(54, 22, 31, 0, 13, -3, pal.wall);
  // Side fins step up to a cabinet-shaped marquee. The arcade doors sit between two real machines.
  for (const s of [-1, 1]) {
    P.box(8.5, 28, 30, s * 23.4, 16, -3, 0x616581);
    P.box(7, 34, 24, s * 18, 19, -4.7, 0x74708b);
    cityWindows(P, 21, 6.7, s * 27.7, 16, -4, s * Math.PI / 2, 4);
    P.pane(4.4, 15, s * 23.4, 20, 12.06, 0, s < 0 ? pal.accent : modernAqua, 4);
  }
  P.box(28.5, 2.1, 31, 0, 31.1, -2, snow ? 0xdce1e5 : pal.roof);
  modernDoor(P, 0, 2, 12.6, 15, 15, pal.trim);
  modernClippedBox(P, 30, 20, 4.2, 4.2, 0, 34.5, 9.5, cityInk);
  P.box(23, 13.1, .28, 0, 34.8, 11.68, 0x454b6c, modernDetail);
  P.pane(7.3, 5.2, 0, 34.5, 11.73, 0, pal.accent, 4);
  for (const s of [-1, 1]) {
    P.pane(4.2, 2, s * 5.3, 35.8, 11.74, 0, modernAqua, 4);
    P.pane(2.4, 2, s * 8.1, 37.5, 11.74, 0, modernAqua, 4);
    P.pane(2, 1.5, s * 2.7, 30.9, 11.74, 0, cityGold, 4);
  }
  P.box(48, 2.3, 8.2, 0, 21, 15.3, pal.roof);
  P.glow(44, 1.1, .72, 0, 20.9, 19.6, pal.accent, 4);
  for (const s of [-1, 1]) {
    const x = s * 19.5, c = s < 0 ? modernAqua : pal.accent;
    P.box(7.6, 9, 5.4, x, 6.55, 15.2, cityViolet);
    P.box(7.1, 7, 3.9, x, 14.3, 14.4, cityInk);
    P.pane(5.05, 4.5, x, 14.2, 16.42, 0, c, 4);
    P.box(8.05, 1.1, 3.85, x, 11.4, 17.2, 0x9e6f88);
    P.box(.7, 1.35, .68, x - 1.5, 12.6, 17.75, modernSteel, modernDetail);
  }
}

function modernSkybridge(P, { pal, snow }) {
  const dark = pal.roof, shell = 0x687583;
  P.box(17, 2.2, 31, -29, 1.1, -1, modernSteel);
  modernClippedBox(P, 14.7, 80, 22, 2.3, -29, 42, -2, pal.wall);
  P.box(18.5, 2.4, 25, -29, 81.8, -2, snow ? 0xdce6e9 : shell);
  modernDoor(P, -29, 2.2, 9, 8, 14, pal.trim);
  cityBlade(P, -29, 54, 10, 6, 31, pal.accent, 1);
  P.box(18.5, 2, 30, 28, 1, 0, modernSteel);
  for (const z of [-10.5, 11.5]) {
    P.beam([23, 2, z], [27.5, 46, z * .75], 2.7, shell);
    P.beam([34, 2, z], [29.7, 46, z * .75], 2.7, shell);
  }
  // The open lift landing reads differently from the solid lift tower at the opposite end.
  P.box(16, 4, 26, 28, 44.5, 0, dark);
  P.box(14.5, 13, 13, 28, 52, -3, 0x596676);
  cityWindows(P, 11, 8, 28, 52, 3.55, 0, 2, 1);
  P.box(19, 1.9, 23, 28, 59.3, -2, snow ? 0xdce6e9 : shell);
  P.box(57, 3.7, 14, -.3, 45.7, 1.2, dark);
  P.box(60, 2, 16, 0, 56.15, 1.2, shell);
  for (const s of [-1, 1]) {
    const z = 1.2 + s * 6.9;
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 10;
      P.pane(9.6, 7.5, x, 51.3, z, s > 0 ? 0 : Math.PI, 0x85b8c0, i % 3 ? 1 : 4);
      P.beam([x - 4.9, 47.3, z + s * .45], [x + 4.9, 55.2, z + s * .45], 1.15, pal.trim, false);
    }
    P.glow(52, .9, .63, 0, 45.4, z + s * .4, modernAqua, 4);
  }
  P.beam([14, 45, -5], [25, 36, -6], 2, shell);
}

function terracedMegablock(P, { pal, snow, variant = 0, low = false }) {
  const tiers = [
    [61, 43, 29, 0, 0], [55, 40, 26, -2, -.8], [46, 36, 28, -5.8, -2],
    [36, 31, 28, -9.7, -3.8], [26, 27, 27, -13.5, -5.4], [16.5, 20, 24, -16.5, -6.8],
  ];
  let base = 0;
  for (const [i, [w, d, h, x, z]] of tiers.entries()) {
    const front = z + d / 2, side = x + w / 2, color = i % 2 ? pal.wall : 0x647185;
    P.box(w, h, d, x, base + h / 2, z, color);
    if (low) {
      P.pane(w * .54, 2.2, x, base + h * .54, front + .09, 0, i % 2 ? modernAqua : cityGold, 4);
    } else {
      P.box(w + 1.4, 1.8, d + 1.3, x, base + h - .35, z, snow ? 0xd9e1e3 : 0x839094);
      for (let row = 0; row < 2; row++) {
        const y = base + 7.1 + row * 10;
        cityWindows(P, w - 5, 5.7, x, y, front + .08, 0, Math.max(2, Math.floor(w / 6)), i + row + variant);
        cityWindows(P, d - 5, 5.5, side + .07, y, z, Math.PI / 2, Math.max(2, Math.floor(d / 7)), i + row + 2);
      }
      if (i < 4) {
        // A continuous balcony projects above the street. Alternating service decks carry condensers.
        P.box(w * .83, 1.35, 4.1, x + .4, base + 12.7, front + 1.75, 0x71828b);
        P.box(w * .83, 1.4, .75, x + .4, base + 14.9, front + 3.4, pal.trim);
        for (const sx of [-1, 0, 1]) P.box(.68, 2.35, .78, x + .4 + sx * w * .35, base + 14.15, front + 3.4, pal.trim, modernDetail);
        cityCondenser(P, x - w * .30, base + 22, front + 1.4, 6.1);
      }
    }
    base += h;
  }
  P.box(3.6, 13.8, 3.5, -16.4, base + 6.9, -7, pal.roof);
  P.pane(2, 4.2, -16.4, base + 11.1, -5.18, 0, pal.accent, 4);
  if (low) return;
  modernDoor(P, 13, 0, 21.50, 10, 15, pal.trim);
  P.box(15.5, 1.6, 5.4, 13, 17, 23, pal.roof);
  cityBlade(P, -24, 33, 22.7, 6.2, 27, pal.accent, 2);
}

function haloSpire(P, { pal, snow, variant = 0, low = false }) {
  const steel = 0x738797, body = 0x526777, n = 8;
  if (low) {
    P.box(40, 17, 32, 0, 8.5, 0, pal.wall);
    P.cyl(10, 16, 82, 0, 58, 0, body, { seg: 6 });
    P.cyl(19, 10, 49, 0, 123, 0, steel, { seg: 6 });
    P.cyl(0, 3.6, 22.8, 0, 156.55, 4.5, pal.roof, { seg: 4, rx: .41 });
  } else {
    P.box(44, 2.4, 38, 0, 1.2, 0, modernSteel);
    modernClippedBox(P, 40, 17, 32, 3, 0, 10.9, 0, pal.wall);
    modernDoor(P, 0, 2.4, 16, 10, 14, pal.trim);
    for (const x of [-13, 13]) cityWindows(P, 8, 5, x, 12, 16.1, 0, 2);
    P.cyl(10.8, 16.5, 80, 0, 59, 0, body, { seg: n });
    P.cyl(19, 10.8, 48, 0, 123, 0, steel, { seg: n });
    P.cyl(19.6, 19.8, 3.4, 0, 147.2, 0, pal.roof, { seg: n });
    P.cyl(13.3, 18.7, 7.8, 0, 152, 0, snow ? 0xdbe4e7 : body, { seg: n });
    for (let band = 0; band < 10; band++) {
      const y = 26 + band * 12.4, r = y <= 99 ? 16.5 - (y - 19) * 5.7 / 80 : 10.8 + (y - 99) * 8.2 / 48;
      for (let face = 0; face < n; face++) {
        const a = (face + .5) * 2 * Math.PI / n, radial = r * Math.cos(Math.PI / n) + .31;
        // A narrow strip on each facet leaves the eight continuous metal ribs visible.
        P.pane(r * .61, 3, Math.sin(a) * radial, y, Math.cos(a) * radial, a, cityGlass[(face + band + variant) % 5], (face + band) % 4 === 0 ? 4 : 1);
      }
    }
    for (const s of [-1, 1]) P.beam([s * 8.2, 154, 0], [s * 6.7, 166.4, 8.5], 2.2, steel);
  }
  // A hollow orbital crown. Four flat trapezoid faces per sector keep the distant aperture open.
  const seg = low ? 6 : 12, quad = (a, b, c, d, color) => {
    P.tri([a, b, c], color);
    P.tri([a, c, d], color);
  };
  const point = (i, r, depth) => {
    const t = i * 2 * Math.PI / seg, dy = Math.sin(t) * r, x = Math.cos(t) * r;
    return [x, 181 + dy * .87 + depth * .49, -dy * .49 + depth * .87];
  };
  for (let i = 0; i < seg; i++) {
    const j = i + 1, a = point(i, 20.5, 1.35), b = point(j, 20.5, 1.35), c = point(j, 15.1, 1.35), d = point(i, 15.1, 1.35);
    const e = point(i, 20.5, -1.35), f = point(j, 20.5, -1.35), g = point(j, 15.1, -1.35), h = point(i, 15.1, -1.35);
    quad(a, b, c, d, i % 3 === 0 ? pal.accent : modernAqua);
    quad(e, h, g, f, steel);
    quad(a, e, f, b, body);
    if (!low) quad(d, c, g, h, pal.roof);
    const t = (i + .5) * 2 * Math.PI / seg, radius = 17.8 * Math.cos(Math.PI / seg);
    const markW = 1.8 + 3.6 * Math.abs(Math.sin(t)), markH = 1.55 + 2.8 * Math.abs(Math.cos(t));
    for (const face of low && i % 3 !== 0 ? [1] : [-1, 1]) {
      const [x, y, z] = point(i + .5, radius, face * 2.9);
      P.pane(markW, markH, x, y, z, face > 0 ? 0 : Math.PI, i % 3 ? modernAqua : pal.accent, 4);
    }
  }
}

function splitCrownTowers(P, { pal, snow, variant = 0, low = false }) {
  const slate = 0x657488, blue = 0x8295a3;
  P.box(49, 27, 36, 0, 13.5, -1, pal.wall);
  const crown = (s, x, y, z, w, d, rise) => {
    const a = w / 2, high = s < 0 ? -a : a;
    // One long sloping shoulder on each tower leaves a notch in the skyline.
    P.profile([[-a, 0], [a, 0], [a, high === a ? rise : 3], [-a, high === -a ? rise : 3]], d, x, y, z, snow ? 0xbfcad2 : slate);
  };
  for (const s of [-1, 1]) {
    const x = s * 16.4, z = s < 0 ? 3 : -4, w = s < 0 ? 18 : 14.9, h = s < 0 ? 141 : 163, d = s < 0 ? 23 : 19, bottom = 26.5, top = bottom + h;
    P.box(w, h, d, x, bottom + h / 2, z, s < 0 ? slate : pal.wall);
    crown(s, x, top, z, w, d, s < 0 ? 16 : 20);
    P.pane(1.6, h * .77, x + s * w * .30, bottom + h * .53, z + d / 2 + .08, 0, s < 0 ? modernAqua : pal.accent, 4);
    if (!low) {
      for (let band = 0; band < 10; band++) {
        const y = bottom + 9 + band * (h - 17) / 9;
        cityWindows(P, w * .66, 5.5, x - s * 1.3, y, z + d / 2 + .09, 0, 3, variant + band);
        cityWindows(P, d - 4, 4.5, x + s * (w / 2 + .06), y, z, s * Math.PI / 2, 3, variant + band + 1);
      }
      P.box(2.2, h * .81, 2.3, x + s * (w / 2 - .25), bottom + h * .47, z - d * .36, blue);
    }
  }
  P.box(20.8, 10.5, 12, .7, 105, 1.4, pal.roof);
  if (low) return;
  P.box(51, 2.1, 38, 0, 26.7, -1, modernSteel);
  P.box(22.5, 2, 17, .7, 111, 1.4, blue);
  cityWindows(P, 16.8, 5.6, .7, 105, 7.47, 0, 3, 2);
  modernDoor(P, 0, 0, 17, 10, 18, pal.trim);
  for (const x of [-16, 16]) cityWindows(P, 12, 8.2, x, 14.6, 17.1, 0, 3);
  P.box(23, 2.1, 6.2, 0, 21, 19.3, slate);
  cityBlade(P, 16.4, 48, 6.5, 5.6, 25, cityGold, 2);
}

function lanternNightMarket(P, { pal, snow }) {
  const posts = 0x655969, pink = 0xb77988, green = 0x718e88;
  P.box(59, 1.5, 39, 0, .75, 0, 0x727984);
  // The aisle between the two stalls stays open. Their cloth awnings pitch in opposite directions.
  for (const s of [-1, 1]) {
    const x = s * 14, z = s < 0 ? -2.8 : -.6, cloth = s < 0 ? pink : green;
    P.box(20, 9.8, 8.8, x, 6.4, z - 1.5, pal.wall);
    for (const dx of [-8.6, 8.6]) P.box(1, 17.2, 1, x + dx, 10.1, z - 4.3, posts);
    P.box(21, 1.05, 10.4, x, 11.6, z + 1, 0xc59d79);
    P.box(22, 1.5, 15, x, 20.7, z + .6, snow ? 0xd3d7d3 : cloth, { rx: .17 });
    P.box(21.7, 3.1, .8, x, 18.1, z + 8.1, cloth);
    for (const dx of [-7.2, -2.4, 2.4, 7.2]) P.pane(2.1, 2.5, x + dx, 18.1, z + 8.57, 0, s < 0 ? cityGold : modernAqua, 4);
    for (const dx of [-4.2, 1.8]) P.cyl(1.65, 1.3, .8, x + dx, 12.65, z + 3.2, s < 0 ? cityGold : 0xcbd1a5, { seg: 6, hull: false });
    P.box(5.3, 2.2, 4.5, x - 5.7, 2.55, z + 9.9, 0x9a725a);
  }
  for (const x of [-27.1, 27.1]) P.box(1.45, 32.1, 1.45, x, 17.5, 8.7, modernSteel);
  const stringPoint = i => [-27 + i * 9, 34 - 6.8 * Math.sin(i * Math.PI / 6), 8.7];
  for (let i = 0; i < 6; i++) P.beam(stringPoint(i), stringPoint(i + 1), .55, cityInk, false);
  for (let i = 0; i < 5; i++) {
    const [x, y, z] = stringPoint(i + 1);
    P.box(.55, 1.8, .55, x, y - .65, z, posts);
    P.glow(2.65, 3.6, 2.4, x, y - 3.05, z, [cityCoral, cityGold, modernAqua][i % 3], 4);
    for (const dy of [-1.25, 1.25]) P.pane(2.6, .38, x, y - 3.05 + dy, z + 1.25, 0, 0x786153, 4);
  }
  P.box(4.3, 15.3, 5.3, 0, 9.15, -13.2, pal.roof);
  cityBlade(P, 0, 23.5, -12, 6.8, 13, pal.accent, 1);
}

function bladeSignAlley(P, { pal, snow, variant = 0 }) {
  P.box(59, 2, 41, 0, 1, 0, modernSteel);
  // Shop houses step back from a narrow passage. Each blade has a mounting arm behind it.
  for (const s of [-1, 1]) {
    const x = s * 17.5, w = s < 0 ? 19 : 20, h = s < 0 ? 46 : 61, front = s < 0 ? 9 : 12;
    P.box(w, h, 28, x, 2 + h / 2, front - 14, pal.wall);
    P.box(w + 2.3, 1.9, 30, x, h + 2.7, front - 14, snow ? 0xd6e0e4 : modernSteel);
    P.box(w - 3.8, 7.2, 18, x - s * .9, h + 6.7, front - 15, 0x70798b);
    cityWindows(P, w - 4, 6.7, x, 11.4, front + .09, 0, 2, variant);
    modernDoor(P, x, 2, front, 6.7, 11.6, pal.trim);
    for (let row = 0; row < (s < 0 ? 3 : 4); row++) {
      const y = 22 + row * 9.4;
      cityWindows(P, w - 3.5, 4, x, y, front + .09, 0, 3, variant + row);
      cityWindows(P, 21, 4.1, x + s * (w / 2 + .09), y, front - 14, s * Math.PI / 2, 3, variant + row + 2);
    }
    for (let i = 0; i < 3; i++) {
      const xx = x + s * (i - 1) * 6.3, yy = h - 6 - i * 5, zz = front + 2.8 + i * 1.65;
      P.box(1.2, 1.2, zz - front, xx, yy + 4.5, (zz + front) / 2, pal.roof);
      cityBlade(P, xx, yy, zz, 4.8, 15.5 + i * 4.5, [pal.accent, modernAqua, cityGold][(i + (s > 0 ? 1 : 0)) % 3], i);
    }
  }
  P.box(17, 2.35, 5.4, 0, 21.5, 1.2, 0x6c7683);
  P.glow(14.8, .85, .9, 0, 21.5, 4.2, pal.accent, 4);
  for (const x of [-4, 0, 4]) P.box(.8, .13, 3.3, x, 2.08, 16, modernAqua, modernDetail);
}

function maglevPlatform(P, { pal, snow }) {
  const steel = 0x607482, light = 0xacb9be;
  for (const x of [-22, 22]) {
    P.box(10, 2.2, 22, x, 1.1, -.5, steel);
    P.box(4.5, 21, 9, x, 12.7, -.8, pal.wall);
    P.beam([x, 15, -.8], [x, 24, 9], 2.3, steel);
    P.beam([x, 15, -.8], [x, 24, -9], 2.3, steel);
  }
  P.box(73, 3.4, 27, 0, 25, -.5, pal.roof);
  P.box(72.6, 1.1, 12.3, 0, 27, -6.5, light);
  for (const z of [3.4, 9.4]) P.box(74, 1.15, .95, 0, 27.2, z, steel);
  // A single streamlined carriage rests on the front guideway. The boarding canopy is behind it.
  P.profile([[-29, 0], [23.8, 0], [29.2, 2.8], [28.7, 5.1], [22, 10.2], [-24, 10.2], [-28.5, 7.6]], 8.5, 1, 28, 6.5, 0xc6c9c3);
  P.box(48, 5.65, .65, -.5, 34.15, 10.75, cityInk, modernDetail);
  cityWindows(P, 44.5, 3.9, -.9, 34.35, 11.12, 0, 7, 2);
  P.profile([[0, 0], [3.1, .4], [.45, 3.45], [-1.65, 3.45]], .56, 25.8, 32.9, 10.77, 0x486775);
  P.pane(47, .95, -.7, 30.45, 10.87, 0, pal.accent, 4);
  P.pane(2.1, 1.1, 27.9, 31.55, 10.87, 0, cityGold, 4);
  for (const x of [-21, 5, 22]) {
    P.box(1.45, 13.5, 1.45, x, 34, -11.9, steel);
    P.beam([x, 37, -11.9], [x, 40.9, -5.5], 1.05, steel, false);
  }
  P.box(55, 1.55, 13, -1, 40.8, -8.5, snow ? 0xe1e8e8 : 0x8196a1, { rx: .15 });
  P.glow(48, .8, .8, -1, 39.9, -2.05, modernAqua, 4);
  P.box(8, 10.8, 7, 30, 6, -6, pal.wall);
  modernDoor(P, 30, 0, -2.5, 4.7, 8.6, pal.trim);
  P.box(14.5, 1.55, 9.4, 28.5, 13, -7, steel);
  P.box(9.5, 2, 8.5, 28.7, 18.2, -7.1, light);
  P.beam([30, 2, -7], [22, 25, -7], 2.5, steel);
}

function cityTowerEntry(id, w, d, h, minLevel, build, options) {
  return { ...entry(id, w, d, h, minLevel, build, options), buildLow: (P, ctx) => build(P, { ...ctx, low: true }) };
}

function modernLaboratory(P, { pal, snow }) {
  const { trim, wall, roof, accent } = pal;
  P.box(63, 2.4, 43, 0, 1.2, 0, 0x8695a0);
  P.box(51, 17.4, 31, 2, 11, -1, wall);
  modernDoor(P, 11.2, 2.4, 14.5, 12, 15, trim);
  modernWindowBand(P, 21, 7.5, -10, 11.5, 14.63, 0, 3);
  P.box(25, 1.7, 7, 10, 19, 16, trim);
  // The upper wet lab overhangs the entrance. One exhaust per fume hood.
  P.box(61, 2.6, 38, -1, 21, -1.5, trim);
  modernClippedBox(P, 59, 17, 35, 2.5, -1, 30.2, -1.5, wall);
  P.box(42, 10.3, .5, -5.8, 29.4, 16.12, 0x516c7c, modernDetail);
  modernWindowBand(P, 40, 8.1, -5.8, 29.5, 16.43, 0, 5, 0x83b7c6);
  modernWindowBand(P, 25, 8.2, 28.6, 29.5, -2.5, Math.PI / 2, 3, 0x83b7c6);
  P.box(61, 2, 36.8, -1, 39, -1.5, snow ? 0xf0f1ef : roof);
  P.box(29, 4.7, 10, -5, 42.2, -7, 0x8195a4);
  for (const [i, x] of [-15, -5, 5].entries()) {
    const h = 7 + i * 2;
    P.cyl(1.9, 2.4, h, x, 44.4 + h / 2, -7, 0xb7c7c9, { seg: 7 });
    P.cyl(2.9, 2.2, 1.8, x, 45.2 + h, -7, trim, { seg: 7 });
  }
  // A small flask painted on the opaque end of the clerestory.
  P.pane(2.1, 4.5, 21.4, 31.5, 16.12, 0, accent, 4);
  P.profile([[-3.5, -2.0], [3.5, -2.0], [1, 2], [-1, 2]], .35, 21.4, 28.1, 16.22, trim);
  P.box(1.8, 13.5, 4.2, -27.4, 10.1, 12, 0x67829a);
}

function modernRadar(P, { pal, snow }) {
  const { wall, roof, trim, accent } = pal;
  P.box(46, 2.2, 39, 0, 1.1, 0, 0x85939e);
  modernClippedBox(P, 37, 15, 28, 2.2, 0, 9.5, -1, wall);
  modernDoor(P, 8, 2.2, 13, 8, 12, trim);
  modernWindowBand(P, 13, 5.8, -8.6, 10.5, 13.13, 0, 2);
  modernWindowBand(P, 15, 5, 18.56, 10.5, -1, Math.PI / 2, 3);
  P.box(40, 2.4, 31, 0, 17.8, -1, snow ? 0xe9edef : roof);
  P.cyl(5.4, 8.8, 5, -2, 21.4, -4, 0x7c919e);
  for (const s of [-1, 1]) P.beam([-2 + s * 4, 23, -4], [-2 + s * 7, 31, -4], 2.4, trim);
  // Concentric rings form a concave reflector tilted upwards. The tripod holds the feed at its focus.
  const radius = 19, base = [-2, 30, -4];
  const dishPoint = (angle, r, depth) => [
    base[0] + r * Math.cos(angle),
    base[1] + r * Math.sin(angle) * .59 + depth * .807,
    base[2] - r * Math.sin(angle) * .807 + depth * .59,
  ];
  const focus = dishPoint(0, 0, 17.8);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
    const p = dishPoint(a, radius * .47, 1.8), q = dishPoint(b, radius * .47, 1.8);
    const r = dishPoint(a, radius, 7.6), t = dishPoint(b, radius, 7.6);
    const front = i % 4 === 1 ? 0xd4e7e8 : 0xe4ece9;
    for (const face of [[base, p, q], [p, r, t], [p, t, q]]) {
      P.tri(face, front);
      P.tri([face[2], face[1], face[0]], i % 2 ? 0x7b97a4 : 0x8ea4af);
    }
    P.beam(r, t, .78, 0x91aab5, false);
    if (i % 4 === 0) P.beam(r, focus, .85, trim, false);
  }
  P.cyl(2, 2.4, 3.2, focus[0], focus[1], focus[2], accent, { seg: 7 });
}

function modernGreenhouse(P, { pal, snow }) {
  const { trim, accent } = pal;
  P.cyl(24, 25, 5, 0, 2.5, -1.4, 0x869d96, { seg: 10 });
  P.cyl(25, 25, 2, 0, 5.5, -1.4, snow ? 0xdde7e5 : 0xc6d6cd, { seg: 10 });
  const ring = (r, y, offset) => Array.from({ length: 10 }, (_, i) => {
    const theta = (i + offset) * Math.PI / 5;
    return [Math.sin(theta) * r, y, Math.cos(theta) * r - 1.4];
  });
  const rings = [ring(25, 6.5, 0), ring(21.4, 20.3, .5), ring(13, 30.5, 0)];
  const glazing = [0x76ad9a, 0xa2cec1, 0x86bdab, 0x91c7b6, 0x6a9d8e];
  const panel = (a, b, c, n) => {
    // Leave the frame visible along all three sides. Each inset sits just outside its triangle.
    P.tri([a, b, c], 0xe2ece1);
    const centre = a.map((v, i) => (v + b[i] + c[i]) / 3);
    const inset = p => p.map((v, i) => centre[i] + (v - centre[i]) * .89 + .002 * (centre[i] - [0, 5, -1.4][i]));
    P.tri([inset(a), inset(b), inset(c)], glazing[n % glazing.length]);
  };
  for (let i = 0; i < 10; i++) {
    const j = (i + 1) % 10, [base, middle, top] = rings;
    panel(base[i], base[j], middle[i], i);
    panel(base[j], middle[j], middle[i], i + 3);
    panel(middle[i], middle[j], top[j], i + 2);
    panel(middle[i], top[j], top[i], i + 1);
    panel(top[i], top[j], [0, 35.4, -1.4], i + 3);
  }
  modernClippedBox(P, 14.5, 13.7, 11, 2.1, 0, 6.86, 20.3, 0xc8d7cd);
  modernDoor(P, 0, 0, 25.8, 9.6, 11.8, trim, 0x95bd9e);
  P.glow(8.5, 1, .6, 0, 12.8, 26.2, accent, 4);
  P.cyl(2.7, 3.6, 2.6, 0, 36.4, -1.4, 0xa6bfb5, { seg: 8 });
}

function modernWeather(P, { pal, snow }) {
  const { roof, trim, accent } = pal;
  P.box(37, 2, 33, 0, 1, 0, 0x87949a);
  const feet = [[-11, 4], [11, 4], [0, -12]], crown = [[-2.9, -2], [2.9, -2], [0, -6.2]];
  for (let i = 0; i < 3; i++) {
    const [x, z] = feet[i], [u, v] = crown[i];
    P.box(4, 2.3, 4, x, 3, z, trim);
    P.beam([x, 3.9, z], [u, 54.5, v], 2.1, 0xc1ced0);
    const cross = (k, t) => [
      feet[k][0] + (crown[k][0] - feet[k][0]) * t,
      3.9 + 50.6 * t,
      feet[k][1] + (crown[k][1] - feet[k][1]) * t,
    ];
    for (let tier = 0; tier < 3; tier++) {
      const t = tier / 3, next = (i + 1) % 3;
      P.beam(cross(i, t), cross(next, t + 1 / 3), 1, trim, false);
      if (tier) P.beam(cross(i, t), cross(next, t), .85, 0x8ea1a7, false);
    }
  }
  // The louvred instrument screen stands clear of the mast on a pair of narrow legs.
  for (const x of [-14, -7]) P.box(1.3, 5.3, 1.7, x, 4.65, 10.4, trim);
  P.box(10.5, 7, 7, -10.5, 10.7, 10.4, 0xb9c9c8);
  for (const y of [8.7, 10.7, 12.7]) P.box(11.1, .6, 7.7, -10.5, y, 10.4, 0xe8eddf, modernDetail);
  P.box(12.5, 1.3, 8.8, -10.5, 14.8, 10.4, snow ? 0xf0f3ed : roof);
  P.cyl(.85, 1.55, 21, 0, 63.3, -3.5, 0x75838b, { seg: 6 });
  // Tapered orange and white windsock on a separate arm below the three-cup anemometer.
  P.beam([0, 58, -3.5], [4.7, 61.4, -3.5], .8, trim, false);
  for (let i = 0; i < 3; i++) {
    const r = 3.35 - i * .65;
    P.cyl(r, r - .65, 3.6, 6.5 + i * 3.54, 61.4 - i * .38, -3.5, i % 2 ? 0xecece3 : 0xea8153, { rz: Math.PI / 2 - .107, seg: 8 });
  }
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3, x = 6.4 * Math.cos(a), z = -3.5 + 6.4 * Math.sin(a);
    P.beam([0, 72.5, -3.5], [x, 72.5, z], .8, trim, false);
    P.cyl(1.8, .75, 2, x, 72.9, z, accent, { rx: Math.PI / 2, ry: -a, seg: 6 });
  }
}

function modernWarehouse(P, { pal, snow }) {
  const { wall, trim, roof, accent } = pal;
  P.box(71, 2.8, 48, 0, 1.4, 0, 0x899095);
  P.box(65, 25, 38, 0, 15.2, -2, wall);
  // Three northlights give the warehouse its sawtooth roof. The steep face carries the glazing.
  for (const x of [-22, 0, 22]) {
    P.profile([[-11, 0], [11, 0], [-6.8, 10.2], [-11, 10.2]], 39.6, x, 27, -2, 0x81929c);
    P.box(20.6, 1.4, 41, x + 2.1, 32.5, -2, snow ? 0xe4e8e8 : roof, { rz: -.52 });
    modernWindowBand(P, 33, 6.5, x - 11.09, 32.7, -2, -Math.PI / 2, 3);
    P.pane(2.3, 6.4, x - 8.6, 32.3, 17.89, 0, modernGlass);
  }
  P.box(32, 18.6, 1.2, -9.4, 12.1, 17.25, trim);
  P.box(27, 15.4, .65, -9.4, 11.1, 18.12, 0x8d9ca3);
  for (const y of [5.5, 8.5, 11.5, 14.5]) P.box(26.5, .58, .5, -9.4, y, 18.55, modernSteel, modernDetail);
  P.box(33, 1.5, 5.1, -9.4, 22.5, 18.6, roof);
  P.pane(10.8, 2.3, -18, 23.8, 17.11, 0, accent, 4);
  modernDoor(P, 19.5, 2.8, 17, 8.2, 13.3, trim);
  modernWindowBand(P, 25, 5, 32.58, 20.8, -2, Math.PI / 2, 4);
  for (const x of [-27.4, 8.2]) {
    P.cyl(.9, 1, 4.8, x, 5.2, 20.8, accent, { seg: 6 });
    P.cyl(.98, .98, 1.4, x, 6.1, 20.8, trim, { seg: 6 });
  }
}

function modernTanks(P, { pal, snow }) {
  const { wall, roof, trim, accent } = pal;
  P.box(61, 2.6, 42, 0, 1.3, 0, 0x8e9699);
  for (const x of [-29.3, 29.3]) P.box(1.7, 3.3, 40, x, 4, 0, 0x9da8a9);
  for (const z of [-19, 19]) P.box(57, 3.3, 1.7, 0, 4, z, 0x9da8a9);
  for (const [x, z, r, h] of [[-12, -2, 12.3, 32], [13, -3.6, 10, 24]]) {
    P.cyl(r, r, h, x, 2.6 + h / 2, z, wall, { seg: 12 });
    P.cyl(r + .45, r + .45, 2.4, x, h * .72 + 2.6, z, accent, { seg: 12 });
    P.cyl(2.8, r + .45, 4.3, x, h + 4.55, z, snow ? 0xe3e9e6 : 0xb0babe, { seg: 12 });
    P.cyl(2.45, 2.45, 2.7, x, h + 7.6, z, trim, { seg: 7 });
  }
  const x = -12, z = 10.6;
  for (const s of [-1, 1]) P.box(.67, 31, .8, x + s * 2.3, 19, z, trim, modernDetail);
  for (const y of [6, 11, 16, 21, 26, 31, 34]) P.box(4.9, .65, 1, x, y, z, roof, modernDetail);
  P.beam([13, 8, 5.8], [13, 8, 14.5], 2.7, 0xa98d59);
  P.beam([13, 8, 14.5], [2, 8, 14.5], 2.7, 0xa98d59);
  P.box(6.3, 6.2, 5.5, 2, 5.6, 14.5, modernSteel);
}

function modernContainerStack(P, { pal, snow, variant = 0 }) {
  const { accent } = pal, red = 0xb86555, teal = 0x598e92, ochre = 0xc99956;
  P.box(51, 1.8, 40, 0, .9, 0, 0x959b98);
  // The long sides are folded sheet. Locking bars and split doors appear on the short ends.
  const crate = (x, y, z, w, col, rib) => {
    const h = 12.4, d = 14.8;
    P.box(w, h, d, x, y + h / 2, z, col);
    for (const s of [-1, 1]) {
      const side = x + s * (w / 2 + .12), yaw = s * Math.PI / 2;
      for (const offset of [-3.4, 3.4]) {
        P.pane(5.8, 9.1, side, y + 6.2, z + offset, yaw, col, 0);
        P.box(.48, 9.3, .63, side + s * .24, y + 6.15, z + offset, 0xb8b6a5, modernDetail);
      }
    }
    for (let i = 1; i < 8; i++) {
      P.box(.82, 9.6, .75, x + w * (i / 8 - .5), y + 6.1, z + d / 2, rib, modernDetail);
    }
    P.box(w + .5, 1.1, d + .45, x, y + h - .4, z, snow ? 0xdbe1dc : col);
    P.box(w * .16, 2.4, .35, x - w * .34, y + 9, z + d / 2 + .08, 0xdfd6aa, modernDetail);
  };
  crate(-2.4, 1.8, 8, 39, variant % 2 ? teal : red, variant % 2 ? 0x4b7b7e : 0x9a564c);
  crate(2.3, 1.8, -8, 39, ochre, 0xaa804d);
  crate(-1.8, 14.2, -6.5, 32.7, variant % 2 ? red : teal, variant % 2 ? 0x9a564c : 0x4b7b7e);
  for (const x of [-23, 23]) P.box(2.2, .55, 7, x, 2.03, 10.5, accent, modernDetail);
}

function modernHarbourCrane(P, { pal, snow }) {
  const { trim, accent, wall } = pal, frame = 0xb29b68, steel = 0x627078;
  for (const z of [-15, 15]) {
    P.box(46, 1.7, 3, -3, .85, z, steel);
    for (const x of [-19, 13]) {
      P.box(7, 4.1, 4.2, x, 3.65, z, trim);
      P.beam([x, 5.5, z], [-4 + (x + 4) * .71, 29, z * .64], 3.6, frame);
    }
    P.beam([-18, 7, z], [6, 27, z * .67], 1.2, steel, false);
  }
  P.box(28, 4, 23, -3, 30, 0, steel);
  P.cyl(6, 7.5, 4, -4, 33.5, 0, trim, { seg: 10 });
  P.box(24, 5.2, 13, -6, 37.4, 0, frame);
  P.box(10.1, 8.6, 10.6, -13, 43.0, -1, steel);
  modernClippedBox(P, 10.4, 10.8, 8, 1.4, 1.7, 44.8, 6.3, wall);
  P.pane(7.6, 5, 1.7, 45.4, 10.37, 0, 0x6b9aab);
  P.pane(5.7, 5.2, 6.97, 45.3, 6.3, Math.PI / 2, 0x6b9aab);
  P.box(11.3, 1.1, 9, 1.7, 50.6, 6.3, snow ? 0xe4e6df : trim);
  // A luffing lattice jib: two triangular webs, hoist cables and the suspended spreader.
  for (const z of [-3.7, 3.7]) {
    const heel = [-2, 40, z], tip = [37, 77, z], shoulder = [4, 52, z];
    P.beam(heel, tip, 2.3, frame);
    P.beam(shoulder, tip, 1.9, frame);
    P.beam(heel, shoulder, 2.1, frame);
    for (const t of [.24, .49, .74]) {
      P.beam([-2 + 39 * t, 40 + 37 * t, z], [4 + 33 * t, 52 + 25 * t, z], 1, steel, false);
    }
    P.beam([-12, 39, z], [-15, 57, z], 1.8, steel);
    P.beam([-15, 57, z], [28, 69.5, z], .86, trim, false);
  }
  P.beam([37, 77, -4.2], [37, 77, 4.2], 2.2, accent);
  for (const z of [-2.3, 2.3]) P.beam([36.8, 76, z], [36.8, 47, z], .62, trim, false);
  P.box(2.7, 4.7, 9.1, 36.8, 45, 0, accent);
  for (const z of [-3.7, 3.7]) P.box(7.5, 1.6, 1.9, 36.8, 43.4, z, steel);
}

function fieldInstrumentCase(P, { pal, snow }) {
  const graphite = 0x495a64, foam = 0x30434b, brass = 0xd7ac62;
  // Two transport cases clipped together; the open lid is an oscilloscope.
  P.box(22, 1.2, 15.5, 0, .6, 0, graphite);
  P.box(19.5, 4.7, 12.9, -.6, 3.25, -.1, pal.wall);
  P.box(20.2, .85, 13.4, -.6, 5.72, -.1, pal.trim);
  P.box(19.1, .6, 11.8, -.6, 6.4, -.1, foam);
  P.box(18.8, 10.3, 1.6, -.6, 11.15, -5.2, pal.trim, { rx: -.12 });
  P.box(16.5, 8.35, .55, -.6, 11.28, -4.05, graphite, { rx: -.12 });
  P.box(10.4, 6.3, .55, -2.75, 11.3, -3.56, 0x274853, { rx: -.12 });
  const wave = [[-7.2,11.2], [-4.8,11.2], [-4,12.7], [-3.1,9.95], [-1.95,12], [-.8,11.2], [1.75,11.2]];
  for (let i = 1; i < wave.length; i++) {
    const [xa, ya] = wave[i - 1], [xb, yb] = wave[i];
    P.beam([xa, ya, -3.13 - (ya - 11.3) * .12], [xb, yb, -3.13 - (yb - 11.3) * .12], .33, 0xa2e5a0, false);
  }
  for (const y of [10.2, 13.1]) P.cyl(.9, .95, .9, 5.8, y, -3.65 - (y - 11.3) * .12, brass, { rx: Math.PI / 2, seg: 6 });
  // Meter and colour-coded probe sockets in the foam tray.
  P.box(5.7, 1.1, 6.5, -5.2, 7.1, 1.1, snow ? 0xdfe9eb : 0x98aeb2);
  P.box(4.2, .42, 2.5, -5.2, 7.82, .2, 0x436772);
  for (const [x, c] of [[2.7, 0xe48862], [6, 0x73c7d4]]) P.cyl(1.05, 1.08, .8, x, 7.1, 2.3, c, { seg: 6 });
  for (const x of [-8.3, 7.1]) P.box(2, 2.2, 1.35, x, 4.2, 6.5, graphite);
  P.box(5.2, .9, 1.35, -.6, 3.1, 7.1, graphite);
}

function secondaryAntennaArray(P, { pal, snow }) {
  const steel = 0x778995, boom = 0xc7d3d8;
  P.box(24.5, 1.3, 17.4, 0, .65, 0, 0x9daeb4);
  P.box(8.7, 6.4, 6, .8, 4.45, 4.2, pal.wall);
  P.box(9.5, .85, 6.8, .8, 8, 4.2, snow ? 0xe6edf0 : pal.trim);
  for (const x of [-1.7, .5, 2.7]) P.box(1, 1.8, .5, x, 5.2, 7.42, steel);
  P.box(16.2, 1.45, 1.8, -.3, 1.75, -1.7, steel);
  // The two receivers have parallel booms and successively shorter transverse dipoles.
  for (const [x, z, h] of [[-6.8, -1.7, 21.5], [6, -1.7, 17.8]]) {
    P.cyl(2.9, 3.1, 1.1, x, 1.85, z, pal.trim, { seg: 7 });
    P.cyl(.65, .9, h - 2.3, x, (h + 2.3) / 2, z, steel, { seg: 6 });
    P.box(1.5, 1.9, 1.6, x, h - .45, z, pal.trim);
    P.box(.78, .8, 12.2, x, h, z, steel);
    for (let i = 0; i < 5; i++) {
      P.box(9.5 - i * 1.1, .68, .78, x, h + .48, z - 5.2 + i * 2.5, boom);
    }
    P.box(3.8, 2.6, 1.35, x, h + .3, z - 5.65, pal.accent);
  }
}

function specimenColdFrame(P, { pal, snow }) {
  const rail = 0x568d86, glass = 0xb0d8ca, soil = 0x6e5744;
  P.box(27.5, 1.45, 16.8, 0, .725, 0, 0x9fada7);
  P.box(26.2, 4.7, 14, 0, 3.6, -.25, pal.wall);
  P.box(25.9, .6, 13.7, 0, 6.05, -.25, soil);
  for (const x of [-12.9, 12.9]) P.box(.8, 2.3, 14.7, x, 6, -.25, rail);
  P.box(26.2, 1.5, .7, 0, 6.3, 6.85, rail);
  // One propped lid exposes the seed trays; a smaller glazed compartment stays closed.
  const hingeZ = -6.9, lidW = 16, lidLen = 13.5, angle = 1.03;
  const centreY = 7.2 + Math.sin(angle) * lidLen / 2, centreZ = hingeZ + Math.cos(angle) * lidLen / 2;
  P.box(lidW, .8, lidLen, -4.4, centreY, centreZ, glass, { rx: -angle });
  for (const x of [-12.35, -4.4, 3.55]) P.box(.72, 1.08, lidLen + .4, x, centreY, centreZ, rail, { rx: -angle });
  for (const s of [0, 1]) {
    P.box(lidW + .6, 1.1, 1.1, -4.4, 7.2 + s * Math.sin(angle) * lidLen, hingeZ + s * Math.cos(angle) * lidLen, snow ? 0xdeebe8 : rail);
  }
  P.beam([3.55, 6.8, 3.3], [3.55, centreY + 2.7, centreZ + 1.6], .6, rail, false);
  P.box(8.3, .85, 14.3, 8.65, 7.55, -.25, glass, { rx: .13 });
  for (const x of [4.3, 12.9]) P.box(.65, 1, 14.4, x, 7.6, -.25, rail, { rx: .13 });
  for (const [x, z, h] of [[-9.8, 3.1, 4.2], [-5.2, 1.45, 4.8], [-.4, 2.7, 3.6]]) {
    P.cyl(1.7, 1.3, 1.6, x, 7.05, z, 0xac7657, { seg: 6 });
    P.box(.52, h, .52, x, 7.7 + h / 2, z, 0x5f8352);
    for (const s of [-1, 1]) P.box(2.8, .65, 1.65, x + s, 7.5 + h * (s > 0 ? .68 : .87), z, s > 0 ? 0x8eaf54 : 0x65a568, { rz: s * .44, ry: s * .24 });
  }
  // Little identification plate on the street-facing sill.
  P.box(6.6, 1.9, .55, 8.8, 4.3, 6.95, pal.trim);
}

function secondaryDrumPallet(P, { pal, snow }) {
  const timber = 0x9b795a, iron = 0x515a5e;
  for (const x of [-8.5, 0, 8.5]) P.box(2.5, 1.05, 17.8, x, .525, 0, timber);
  for (let i = 0; i < 5; i++) P.box(22.8, .85, 3.15, 0, 1.46, (i - 2) * 3.65, 0xb99266);
  // The fourth drum lies across the back pair, cradled between their raised rims.
  for (const [x, z, colour] of [[-5, -4, 0xa8654e], [4, -4, 0x6b8387], [-.5, 4, 0xc78c50]]) {
    P.cyl(3.9, 3.95, 8.8, x, 6.3, z, colour, { seg: 8 });
    for (const y of [4.3, 8.1]) P.cyl(4.09, 4.09, .58, x, y, z, iron, { seg: 8 });
    P.cyl(.67, .67, .37, x + 1.65, 10.85, z + .8, iron, { seg: 5 });
  }
  const lying = { seg: 8, rz: Math.PI / 2 };
  P.cyl(3.45, 3.45, 9.3, -.45, 14.05, -4, snow ? 0xa1b3b6 : 0x779497, lying);
  for (const x of [-3.2, 2.5]) P.cyl(3.62, 3.62, .64, x, 14.05, -4, iron, lying);
  P.box(2.4, 2, .54, -.5, 6.05, 7.78, pal.accent, { rz: Math.PI / 4 });
}

function secondaryContainerOffice(P, { pal, snow }) {
  const trim = pal.trim, wall = pal.wall, dark = 0x4c626a;
  P.box(31, 1.7, 15.3, 0, .85, -.7, trim);
  P.box(29.6, 13, 14, 0, 8.2, -.7, wall);
  for (const x of [-14.6, 14.6]) for (const z of [-7.7, 6.3]) P.box(1.45, 14.25, 1.45, x, 8.1, z, pal.roof);
  P.box(31, 1.45, 15.3, 0, 15, -.7, snow ? 0xe0e7e8 : pal.roof);
  for (const x of [-12.4, -10.65, 2.8, 4.5, 12.25]) P.box(.55, 11.7, .58, x, 8.1, 6.45, 0x95a5a6);
  for (const z of [-5.4, -2.9, -.4, 2.1, 4.6]) P.box(.65, 11.5, .55, 14.94, 8, z, 0x97a5a8);
  P.box(10.25, 5.5, .75, -3.6, 9.85, 6.48, dark);
  for (const x of [-6.1, -1.05]) P.pane(4.35, 4.35, x, 9.9, 6.92, 0, 0x8abdc4);
  P.box(6.25, 11.4, .72, 8.3, 7.45, 6.56, pal.roof);
  P.pane(4.25, 4.8, 8.3, 9.95, 6.98, 0, 0xa4c9ca);
  P.box(2.8, .62, .65, 9.05, 5.25, 7.18, wall);
  P.box(13.3, .9, 3.6, -3.6, 13.45, 7.2, pal.accent, { rx: .12 });
  P.box(7.7, .85, 2.5, 8.3, .43, 7.45, 0xbbafa1);
  P.box(5.9, 2.5, 4.45, -7.6, 16.9, -2.15, dark);
  for (const x of [-9, -7.6, -6.2]) P.box(.68, .48, 3.3, x, 18.35, -2.15, 0x9eacaf);
}

function secondaryCranePedestal(P, { pal, snow }) {
  const yellow = pal.accent, steel = 0x5a6268, concrete = snow ? 0xdce3e5 : 0xb3aca1;
  P.box(19.4, 1.9, 17.6, 0, .95, 0, concrete);
  for (const x of [-5, 5]) for (const z of [-4.2, 4.2]) {
    P.box(4.6, 2.15, 4.25, x, 2.7, z, steel);
    P.box(1.35, 16, 1.35, x, 11.6, z, yellow);
  }
  for (const y of [4.9, 11.8, 18.65]) {
    for (const z of [-4.2, 4.2]) P.box(10.7, .95, .9, 0, y, z, yellow);
    for (const x of [-5, 5]) P.box(.9, .95, 8.5, x, y, 0, yellow);
  }
  for (const s of [-1, 1]) {
    P.beam([-5, 5, s * 4.2], [5, 11.8, s * 4.2], .9, yellow, false);
    P.beam([5, 11.8, s * 4.2], [-5, 18.7, s * 4.2], .9, yellow, false);
    P.beam([s * 5, 5, -4.2], [s * 5, 11.8, 4.2], .9, yellow, false);
    P.beam([s * 5, 11.8, 4.2], [s * 5, 18.7, -4.2], .9, yellow, false);
  }
  P.box(13.4, 1.5, 11.8, 0, 20, 0, steel);
  P.cyl(4.7, 5.2, 1.9, 0, 21.7, 0, 0x8d9a9a, { seg: 8 });
  P.box(18.8, 1.5, 4.8, 1.2, 23.3, -.1, yellow);
  P.box(5.6, 3.5, 5.5, -7.1, 24.4, -.1, steel);
  P.beam([-3.8, 23.9, -.1], [-1.2, 28.3, -.1], 1.1, yellow);
  P.beam([-1.2, 28.3, -.1], [10.4, 23.9, -.1], .95, yellow);
  P.box(.55, 5.5, .55, 10.25, 20.8, -.1, steel);
  P.beam([10.25, 18.2, -.1], [10.25, 17.05, -.1], .72, steel, false);
  P.beam([10.25, 17.05, -.1], [9.12, 16.45, -.1], .72, steel, false);
  P.beam([9.12, 16.45, -.1], [8.3, 17.5, -.1], .72, steel, false);
}

const modernFillers = {
  cyberpunk: [
    entry("neonStorefront", 36, 32, 50, 1, modernShop),
    cityTowerEntry("capsuleApartments", 56, 45, 182, 4, modernApartments, { minSize: 1.05, weight: 1.4 }),
    entry("holoBillboard", 52, 40, 141, 4, modernBillboard, { minSize: 1.1 }),
    entry("arcadeHall", 62, 44, 45, 2, modernArcade),
    entry("skybridge", 78, 35, 84, 6, modernSkybridge, { minSize: 1.3 }),
    cityTowerEntry("terracedMegablock", 64, 54, 176, 3, terracedMegablock, { weight: 1.3 }),
    cityTowerEntry("haloSpire", 47, 43, 200, 5, haloSpire, { minSize: 1.1 }),
    cityTowerEntry("splitCrownTowers", 53, 49, 210, 5, splitCrownTowers, { minSize: 1.1 }),
    entry("lanternNightMarket", 61, 42, 35, 1, lanternNightMarket),
    entry("bladeSignAlley", 61, 44, 72, 2, bladeSignAlley),
    entry("maglevPlatform", 76, 33, 43, 3, maglevPlatform),
    entry("vendingNook", 24, 16, 28, 1, vendingNook, { weight: 1.5 }),
    // (cyber-fillers.js: zone says where the planner puts them — "commercial" street fronts, the "core";
    // landmark: one, on the centre's landmark lot. Until the planner reads those, low weights keep the
    // big shops from crowding out the small ones and the spire from standing on every central lot:
    // the middle of town keeps the tallest of three draws, and nothing is taller)
    { ...entry("neonArcadeShops", 65.4 * SHOP_K, 36 * SHOP_K, 57.8 * SHOP_K, 2, neonArcadeShops, { weight: 0.5 }), zone: "commercial" },
    { ...entry("cornerScreenMall", 56 * SHOP_K, 50 * SHOP_K, 76.5 * SHOP_K, 4, cornerScreenMall, { weight: 0.8 }), zone: "commercial" },
    { ...cityTowerEntry("beaconSpire", 48, 48, 291.2, 6, beaconSpire, { minSize: 1.3, weight: 0.1 }), zone: "core", landmark: true },
  ],
  research: [
    entry("labBuilding", 67, 46, 58, 2, modernLaboratory),
    entry("radarStation", 50, 43, 49, 1, modernRadar),
    entry("geodesicGreenhouse", 53, 62, 38, 3, modernGreenhouse),
    entry("weatherMast", 40, 38, 75, 2, modernWeather),
    entry("fieldInstrumentCase", 23, 16, 17, 1, fieldInstrumentCase),
    entry("antennaArray", 25, 18, 24, 2, secondaryAntennaArray),
    entry("specimenColdFrame", 28, 18, 20, 2, specimenColdFrame),
  ],
  outpost: [
    entry("warehouse", 75, 52, 39, 2, modernWarehouse),
    entry("oilTanks", 64, 46, 42, 3, modernTanks),
    entry("containerStack", 54, 43, 27, 1, modernContainerStack),
    entry("harbourCrane", 84, 39, 80, 4, modernHarbourCrane, { minSize: 1.1 }),
    entry("drumPallet", 23, 19, 18, 1, secondaryDrumPallet),
    entry("containerOffice", 32, 19, 19, 2, secondaryContainerOffice),
    entry("cranePedestal", 23, 18, 29, 3, secondaryCranePedestal),
    // (outpost-kit.js: the plant's buildings for the block templates — factory hall, silos, tanks, pipe
    // racks and fence runs (templateOnly), stack, containers, gantry, pylon, cooling tower, control room)
    ...OUTPOST_KIT,
  ],
};

// Eight points per eave keep the lifted corners and the sag between them visible from above.
function easternHip(P, x, y, z, w, d, rise, ridge, tile, snow = false) {
  const ring = (a, b, up, curl) => [
    [-a, curl, b], [0, 0, b], [a, curl, b], [a, 0, 0],
    [a, curl, -b], [0, 0, -b], [-a, curl, -b], [-a, 0, 0],
  ].map(([dx, dy, dz]) => [x + dx, y + up + dy, z + dz]);
  const curl = Math.min(3.5, rise * .31);
  const bottom = ring(w / 2, d / 2, -1.3, curl);
  const eave = ring(w / 2, d / 2, 0, curl);
  const middle = ring(w * .36, d * .32, rise * .22, curl * .4);
  const spine = ring(ridge / 2, 0, rise, 0);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    P.tri([[x, y - 1.3, z], bottom[j], bottom[i]], 0x645044);
    for (const [lo, hi, color] of [[bottom, eave, 0x43474a], [eave, middle, tile], [middle, spine, snow ? 0xe3e9e7 : tile]]) {
      P.tri([lo[i], lo[j], hi[i]], color);
      if (hi !== spine || hi[i][0] !== hi[j][0]) P.tri([lo[j], hi[j], hi[i]], color);
    }
  }
  // Raised ceramic seams catch light along the four hips even when the tile is very dark.
  if (d > 15) for (const i of [0, 2, 4, 6]) {
    const inward = i === 0 || i === 6 ? 1 : -1;
    const rib = ([px, py, pz]) => [[px, py + .1, pz], [px + inward * .65, py + .85, pz], [px + inward * 1.3, py + .1, pz]];
    const rows = [eave, middle, spine].map(points => rib(points[i]));
    for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const a = rows[j][k], b = rows[j][k + 1], c = rows[j + 1][k], f = rows[j + 1][k + 1];
      const color = snow && j ? 0xe4eae5 : tile;
      if ((b[0] - a[0]) * (c[2] - a[2]) < 0) {
        P.tri([a, b, c], color);
        P.tri([b, f, c], color);
      } else {
        P.tri([a, c, b], color);
        P.tri([b, c, f], color);
      }
    }
  }
  P.box(ridge + 2, 1.9, 2.1, x, y + rise + .5, z, snow ? 0xf1f1eb : tile);
}

// A street-facing gable with solid roof boards and exposed verge planks.
function easternGable(P, x, eave, z, w, d, rise, wall, roof, trim, snow) {
  P.profile([[-w * .45, -1.5], [w * .45, -1.5], [0, rise - .6]], d - 6, x, eave, z, wall);
  for (const side of [-1, 1]) {
    const rz = -side * Math.atan2(rise, w / 2);
    const length = Math.hypot(rise, w / 2) + 1.6;
    P.box(length, 1.9, d, x + side * w / 4, eave + rise / 2, z, snow ? 0xe7e7de : roof, { rz, mat: MAT.roof });
    P.box(length, 2.6, 1.5, x + side * w / 4, eave + rise / 2 - .3, z + d / 2, trim, { rz });
  }
}

const easternFillers = {
  chinese: [
    entry("paifang", 82, 23, 45, 1, (P, { pal, snow }) => {
      const red = 0x994133, gold = 0xd4a456, jade = 0x386960;
      for (const x of [-32, -15, 15, 32]) {
        const tall = Math.abs(x) === 15, h = tall ? 31 : 21;
        P.box(6.6, 3.6, 8.2, x, 1.8, 0, 0x9e9a91, { mat: MAT.stone });
        P.box(4.6, 3, 5.5, x, 4.8, 0, 0xc4bba6);
        P.box(3.1, h - 5.6, 3.5, x, (h + 5.6) / 2, 0, red, { mat: MAT.wood });
        P.profile([[-2.2, 0], [2.2, 0], [5.3, 4], [-5.3, 4]], 4.2, x, h - 5, 0, jade);
        P.box(10.6, 1.5, 5.7, x, h - .7, 0, gold);
      }
      for (const s of [-1, 1]) {
        P.box(18, 3.4, 3.1, s * 23.5, 18.8, 0, red);
        easternHip(P, s * 25, 21.6, 0, 31, 12.6, 5, 18, pal.roof, snow);
      }
      P.box(34, 6.5, 3.7, 0, 26, 0, red);
      P.box(22, 5.7, 4.8, 0, 26.4, 0, gold);
      P.box(20.4, 4.4, 5.2, 0, 26.4, 0, 0x314e50);
      for (const x of [-5.8, 0, 5.8]) P.box(2.2, 2.1, .45, x, 26.4, 2.7, gold, { rz: .78 });
      easternHip(P, 0, 31.4, 0, 44, 18, 10.6, 23, pal.roof, snow);
    }, { minSize: .85 }),

    entry("courtyard-pavilion", 50, 50, 43, 2, (P, { pal, snow }) => {
      const red = 0x9b4b37, wood = 0x754a35;
      P.box(39, 3.6, 35, 0, 1.8, 0, 0x9c9a8d, { mat: MAT.stone });
      P.box(41, 1.7, 37, 0, 4.2, 0, 0xd0c6b5);
      P.box(18, 2, 5.8, 0, 1, 20.8, 0xb5ae9d);
      for (const x of [-15.5, 15.5]) for (const z of [-13.3, 13.3]) {
        P.box(4.4, 2, 4.4, x, 6, z, 0xc2b9a6);
        P.cyl(1.5, 1.7, 17.6, x, 15.5, z, red, { seg: 6 });
        P.profile([[-1.7, 0], [1.7, 0], [4.6, 3.3], [-4.6, 3.3]], 3.4, x, 22, z, 0x9e7352);
      }
      for (const z of [-13.3, 13.3]) P.box(36, 2.4, 3, 0, 25, z, red);
      P.box(30, 2, 4, 0, 11, -12.5, wood);
      for (const x of [-15, 15]) P.box(3.8, 2, 24, x, 11, 0, wood);
      P.cyl(2.3, 3.1, 4.4, 0, 7.2, 0, 0x9c9686, { seg: 6 });
      P.cyl(5.6, 4.8, 1.8, 0, 10.2, 0, 0xc6beaa, { seg: 8 });
      easternHip(P, 0, 25.3, 0, 48, 43, 12.8, 3.3, pal.roof, snow);
      P.cyl(0, 2.3, 3.3, 0, 40.6, 0, 0xc89553, { seg: 6 });
      P.cyl(2.8, 2.6, 4.4, 0, 21.1, 0, 0xb9583a, { seg: 8 });
      P.box(1, 3.5, 1, 0, 24.8, 0, wood);
    }, { minSize: 1.05 }),

    entry("bell-tower", 60, 55, 66, 4, (P, { pal, snow }) => {
      const red = 0x994537, bronze = 0x958252, stone = 0xa39e91;
      P.box(42, 3.4, 40, 0, 1.7, 0, 0xb4a997);
      P.box(37.5, 19.5, 32.5, 0, 12.6, 0, stone, { mat: MAT.stone });
      P.profile([[-5, 0], [5, 0], [5, 8], [3.5, 11], [0, 12.5], [-3.5, 11], [-5, 8]], 1.1, 0, 3.3, 16.4, 0x534c43);
      P.box(43, 2.8, 39, 0, 22.7, 0, red);
      easternHip(P, 0, 24.5, 0, 57, 49, 10.9, 16, pal.roof, snow);
      P.box(26.6, 3.1, 25, 0, 31.8, 0, red);
      for (const x of [-10.6, 10.6]) for (const z of [-9.4, 9.4]) {
        P.box(2.8, 18.4, 2.8, x, 41.3, z, red, { mat: MAT.wood });
        P.profile([[-1.5, 0], [1.5, 0], [4, 3.6], [-4, 3.6]], 3.5, x, 47.1, z, 0xbc8954);
      }
      P.box(26, 2.4, 3.4, 0, 49.9, 0, 0x684734);
      P.cyl(1.2, 1.2, 3.3, 0, 47.5, 0, bronze, { seg: 6 });
      P.cyl(2.7, 4.2, 4.1, 0, 44.8, 0, bronze, { seg: 8 });
      P.cyl(4.1, 5.1, 4.3, 0, 40.7, 0, bronze, { seg: 8 });
      P.cyl(5, 6.2, 2.1, 0, 37.7, 0, 0xb49c61, { seg: 8 });
      easternHip(P, 0, 50.9, 0, 41, 36, 12.7, 9, pal.roof, snow);
      for (const z of [20.8, 24.5]) P.box(15, z < 22 ? 2.6 : 1.3, 4.5, 0, z < 22 ? 1.3 : .65, z, stone);
    }, { minSize: 1.8 }),

    entry("moon-gate", 78, 16, 34, 2, (P, { pal, snow }) => {
      const plaster = 0xeee6d7, slate = 0x595b57;
      // Convex masonry sectors wrap the opening on both faces and through the depth of the wall.
      const ray = (i, radius) => {
        const a = i * Math.PI / 8, c = Math.cos(a), s = Math.sin(a);
        const r = radius ?? 15 / Math.max(Math.abs(c), Math.abs(s));
        return [c * r, s * r + 15];
      };
      for (let i = 0; i < 16; i++) {
        const j = i + 1;
        P.profile([ray(i, 13.35), ray(i, 14.6), ray(j, 14.6), ray(j, 13.35)], 5.8, 0, 0, 0, i % 4 === 0 ? 0x78796f : slate);
        P.profile([ray(i, 14.6), ray(i), ray(j), ray(j, 14.6)], 4.5, 0, 0, 0, plaster);
      }
      P.box(32.8, 2.4, 7, 0, 30.8, 0, pal.roof);
      P.box(32, 1.5, 3.1, 0, 32.3, 0, snow ? 0xf1f0e9 : pal.roof);
      for (const s of [-1, 1]) {
        P.box(21, 20.5, 4.5, s * 25.5, 10.25, 0, plaster, { mat: MAT.wall });
        P.box(21, 3.4, 5.3, s * 25.5, 1.7, 0, 0x989689);
        P.box(23, 2.3, 7.2, s * 26.2, 21.3, 0, pal.roof);
        P.box(4, 25, 6.8, s * 35.6, 12.5, 0, plaster);
        P.box(6, 1.8, 8.4, s * 35.6, 25.4, 0, snow ? 0xebeee8 : pal.roof);
        P.box(6.6, 6.6, .5, s * 25.2, 13, 2.42, 0xad9f89, { rz: Math.PI / 4 });
        P.box(4.6, 4.6, .5, s * 25.2, 13, 2.72, plaster, { rz: Math.PI / 4 });
      }
    }),

    entry("waterside-gallery", 80, 49, 44, 3, (P, { pal, snow }) => {
      const timber = 0x735039, floor = 0xad8059;
      for (const x of [-28.5, 0, 28.5]) for (const z of [-10, 12.5]) {
        P.box(3.8, 10, 4, x, 5, z, 0x635044, { mat: MAT.wood });
        P.box(2.8, 18.2, 2.8, x, 20.4, z, timber);
      }
      for (const z of [-10, 12.5]) P.box(66, 3, 4, 0, 8.7, z, 0x5d4736);
      P.box(68, 2.5, 32, 0, 10.8, 1, floor, { mat: MAT.wood });
      P.box(58.5, 10.5, 1.8, 0, 19.2, -10, 0xe2d4b9);
      for (const x of [-23, -12, 12, 23]) P.box(1.5, 11.2, 2.7, x, 19, -9.5, timber);
      for (const x of [-14.3, 14.3]) {
        P.box(26.8, 1.6, 2, x, 17.3, 13, timber);
        P.box(26.8, 1.2, 1.6, x, 14.1, 13, timber);
        P.box(1.3, 4.4, 1.5, x, 15.5, 13, timber);
      }
      for (const s of [-1, 1]) P.beam([s * 28.5, 2.3, 12.5], [s * 19, 8.9, 12.5], 1.8, timber);
      P.box(63, 2.5, 3.5, 0, 28.8, 12.5, timber);
      easternHip(P, 0, 29.2, 1, 77, 42.5, 12.7, 46, pal.roof, snow);
      for (const x of [-14.3, 14.3]) {
        P.cyl(2.65, 2.65, 4.5, x, 24.5, 12.5, 0xb8553b, { seg: 6 });
        P.box(1, 3.1, 1, x, 27.4, 12.5, 0xd3a662);
      }
    }, { minSize: 1.35 }),
  ],
  wafu: [
    entry("torii", 56, 23, 42, 1, (P, { snow }) => {
      const vermilion = 0xb44532, black = 0x353c40, rope = 0xc8ad77;
      for (const s of [-1, 1]) {
        P.box(8.4, 2.2, 9, s * 15.3, 1.1, 0, 0xa49d8e, { mat: MAT.stone });
        P.cyl(2.5, 3.05, 32.8, s * 14.4, 18.3, 0, vermilion, { seg: 8, rz: s * .055 });
        P.cyl(3.15, 3.65, 4.5, s * 15.1, 4.4, 0, black, { seg: 8, rz: s * .055 });
      }
      P.box(42, 2.8, 3.2, 0, 25.8, 0, vermilion);
      P.box(4.5, 6, 2.7, 0, 29.8, 0, vermilion);
      P.box(41, 4.3, 4.6, 0, 34.2, 0, vermilion);
      P.profile([[-20.5, 0], [20.5, 0], [20.5, 2.5], [-20.5, 2.5]], 6.6, 0, 35.6, 0, black);
      for (const s of [-1, 1]) {
        const points = [[20.5, 35.6], [26.5, 37.6], [27.4, 40.5], [20.5, 38.1]].map(([x, y]) => [s * x, y]);
        P.profile(s < 0 ? points.reverse() : points, 6.6, 0, 0, 0, snow ? 0xd9ddda : black);
        P.beam([s * 12.8, 24, 1.3], [s * 5, 22.1, 1.3], 1.1, rope, false);
        P.box(1.3, 2.8, .8, s * 6.1, 20.8, 1.45, 0xf0e8d3, { rz: -.28 });
        P.box(1.3, 2, .8, s * 6.8, 19, 1.45, 0xf0e8d3, { rz: -.28 });
      }
      P.box(10, 1, 1.1, 0, 22, 1.3, rope);
    }, { minSize: .85 }),

    entry("teahouse", 65, 51, 39, 2, (P, { pal, snow }) => {
      const timber = 0x644a38, straw = 0xaa8962;
      P.box(54, 3.6, 33, 0, 1.8, -2, 0xa59b8b, { mat: MAT.stone });
      P.box(53, 3.2, 37, 0, 4.5, -.5, 0xb38962, { mat: MAT.wood });
      P.box(46, 17.4, 24.5, 0, 14.7, -5, pal.wall, { mat: MAT.wall });
      P.box(21, 15.6, 1.3, -8.3, 13.9, 7.7, timber);
      P.pane(19.5, 13.4, -8.3, 14, 8.45, 0, 0xf0dbad);
      for (const x of [-14.8, -8.3, -1.8]) P.box(1, 14, 1, x, 14, 8.65, timber);
      for (const y of [11.1, 16]) P.box(20, .8, 1, -8.3, y, 8.68, timber);
      P.box(10, 14.9, 1.5, 14.7, 13.4, 7.7, timber);
      for (const x of [11.5, 14.7, 17.9]) P.box(3, 6.1, .9, x, 17.2, 8.7, 0x435971);
      for (const x of [-22.5, 22.5]) P.box(2, 16.5, 2.2, x, 14.3, 13.7, timber);
      P.box(2.2, 17.1, 2.2, 22.7, 14.7, -16.8, timber);
      P.box(1.4, 8.4, 12.1, 23.2, 15, -6.3, timber);
      P.pane(10.7, 7, 24, 15, -6.3, Math.PI / 2, 0xefdfc1);
      P.box(1.2, 7.4, 1.3, 24, 15, -6.3, timber);
      easternHip(P, 0, 23, -1, 63, 44.4, 14.1, 32, straw, snow);
      P.box(19.5, 1.6, 4.8, -9, 9.4, 14.8, 0x9b493e);
      for (const x of [-16, -2]) P.box(2.2, 2.9, 3.3, x, 7.3, 14.8, timber);
      P.box(13.5, 2.4, 5, 14.5, 1.2, 20.3, 0xa7a398);
      P.box(12, 2.3, 4.4, 14.5, 3.5, 17.2, 0xbeb6a6);
    }, { minSize: 1.05 }),

    entry("stone-lantern-walk", 47, 57, 27, 2, (P, { snow }) => {
      const stone = 0x898d82, edge = 0x6a7069;
      for (const x of [-16, 16]) for (const z of [-17.7, 18.3]) {
        const k = z > 0 ? 1 : .82;
        const tier = (top, base, h, y, color) => P.cyl(top * k, base * k, h * k, x, y * k, z, color, { seg: 4, ry: Math.PI / 4 });
        tier(4, 6.7, 2.8, 1.4, stone);
        tier(2.15, 2.6, 8.1, 6.8, stone);
        tier(5.15, 2.5, 2.9, 12, edge);
        P.box(6.3 * k, 5.9 * k, 6.3 * k, x, 16.3 * k, z, stone);
        for (const side of [-1, 1]) {
          P.pane(3.95 * k, 3.7 * k, x, 16.3 * k, z + side * 3.18 * k, side > 0 ? 0 : Math.PI, 0xffdb87);
          P.pane(3.95 * k, 3.7 * k, x + side * 3.18 * k, 16.3 * k, z, side * Math.PI / 2, 0xffdb87);
        }
        tier(7.3, 6.2, 1.2, 19.8, edge);
        tier(2.55, 7.3, 3.4, 22.1, snow ? 0xe5e7df : stone);
        tier(.55, 2.4, 2.7, 25, stone);
      }
      for (const [i, z] of [-22, -11, 0, 11, 22].entries()) {
        P.cyl(4, 4.3, 1.1, i % 2 ? 1.1 : -1.3, .55, z, i % 2 ? 0xb8b8a6 : 0xa2a794, { seg: 6, ry: i * .5 });
      }
    }),

    entry("small-shrine", 51, 57, 52, 3, (P, { pal, snow }) => {
      const red = 0xac4832, cream = 0xe3cfa6, timber = 0x69513e;
      P.box(36, 4, 34.5, 0, 2, -2.6, 0xa69f91, { mat: MAT.stone });
      P.box(37.4, 3.1, 35.5, 0, 5.2, -2.6, timber);
      P.box(27, 18.2, 22, 0, 15.6, -5.7, cream, { mat: MAT.wall });
      for (const x of [-13.2, 13.2]) {
        for (const z of [-15.8, 11.3]) P.box(2.5, 18.6, 2.8, x, 15.5, z, red);
        P.box(2.2, 2, 13.5, x, 12.6, 6.1, red);
      }
      P.box(13, 14.8, 1.2, 0, 14.1, 5.8, timber);
      for (const x of [-3.1, 3.1]) P.pane(5.1, 6.5, x, 16.8, 6.46, 0, 0xe2b96e);
      P.box(31.8, 2.9, 3.3, 0, 24.2, 11.3, red);
      easternGable(P, 0, 25, -2, 43, 43, 17.2, cream, pal.roof, red, snow);
      P.box(1.7, 12.6, 1.2, 0, 31.1, 16.7, red);
      P.box(24, 1.4, 1.2, 0, 29, 16.7, red);
      P.box(12.3, 3.8, 4.6, 0, 8.5, 10, timber);
      P.box(13.6, 1.1, 5.4, 0, 10.4, 10, 0xa4805d);
      P.box(2.7, 2.7, 45, 0, 42.4, -2, red);
      for (const z of [-14, -3.5, 7]) P.cyl(1.55, 1.55, 10, 0, 44.4, z, 0xbf9562, { seg: 6, rz: Math.PI / 2 });
      for (const z of [-22, 18]) for (const s of [-1, 1]) P.beam([s * 6.5, 36.7, z], [-s * 5.9, 50.8, z], 1.7, timber);
      for (const s of [-1, 1]) {
        P.beam([s * 12, 22.7, 12.8], [0, 20.3, 12.8], 1.3, 0xc7a96e);
        P.box(1.4, 3.4, 1, s * 5.9, 19.7, 12.8, 0xf7edda, { rz: -.3 });
      }
      for (let i = 0; i < 3; i++) P.box(17.4, 2.2 * (3 - i), 4.4, 0, 1.1 * (3 - i), 16 + 4 * i, 0xb2a48a);
    }, { minSize: 1.4 }),
  ],
  medieval: [
    entry("tavern", 62, 55, 53, 2, (P, { pal, snow }) => {
      const frame = pal.trim, plaster = pal.wall;
      P.box(37, 3.7, 34, -3, 1.85, -2, 0x918475, { mat: MAT.stone });
      P.box(36, 12.4, 33, -3, 9.5, -2, 0xc0ac8e, { mat: MAT.wall });
      P.box(41, 2.4, 38, -3, 16.1, -1, frame, { mat: MAT.wood });
      P.box(40, 12.8, 37, -3, 23.5, -1, plaster, { mat: MAT.wall });
      easternGable(P, -3, 30, -1, 48, 44, 17.7, plaster, pal.roof, frame, snow);
      for (const x of [-22.5, -3, 16.5]) P.box(2.2, 14.2, 2.3, x, 23.1, 17.7, frame);
      for (const s of [-1, 1]) {
        P.beam([-3 + s * 18.7, 17, 17.9], [-3 + s * 8, 29.2, 17.9], 1.8, frame);
        P.pane(6.5, 5.9, -3 + s * 9, 23.5, 17.9, 0, 0xe8b96c);
        P.box(1, 6.2, .9, -3 + s * 9, 23.5, 18, frame);
      }
      P.box(39.5, 2.2, 2, -3, 30, 18.3, frame);
      P.box(2.1, 15, 2.1, -3, 37, 18.3, frame);
      P.box(2.1, 13.4, 2.2, 16.9, 23.5, -18.8, frame);
      P.beam([17.3, 17, -15.4], [17.3, 29.1, 1.6], 1.8, frame);
      P.box(8.5, 11.2, 1.2, 1.7, 8.8, 14.9, 0x65513d);
      P.box(10.2, 1.6, 3.1, 1.7, 3.6, 15.6, 0xa79681);
      P.pane(7.3, 5, -12.4, 10.1, 14.7, 0, 0xe6b573);
      P.box(6.5, 24, 6.5, 7.4, 38.8, -6.7, 0x9c8b7d, { mat: MAT.stone });
      P.box(8, 2.4, 8, 7.4, 50.3, -6.7, 0x7c6c62);
      // A projecting iron bracket and a tankard with an open handle.
      P.box(2.4, 2.4, 11, 12.8, 19.5, 20.6, frame);
      P.box(1, 3, 1, 12.8, 17.2, 24.5, 0x514e47);
      P.profile([[-4, 1.2], [4, 1.2], [3.3, 8.7], [-3.3, 8.7]], 2.2, 12.8, 6.5, 24.5, 0xcf9c57);
      P.box(8.4, 1.7, 2.7, 12.8, 15.2, 24.5, 0xe6d8b0);
      P.box(1.15, 4.6, 1.4, 18.5, 11.8, 24.5, 0xb28b56);
      for (const y of [9.8, 13.9]) P.box(2.8, 1.1, 1.4, 17.4, y, 24.5, 0xb28b56);
      for (const [top, base, h, y] of [[3.9, 3.2, 3.8, 1.9], [3.25, 3.9, 3.7, 5.65]]) {
        P.cyl(top, base, h, -19.4, y, 18.9, 0xa57d50, { seg: 8 });
      }
      for (const y of [1.5, 5.8]) P.cyl(3.65, 3.65, .75, -19.4, y, 18.9, 0x666560, { seg: 8 });
    }, { minSize: 1.1 }),

    entry("smithy", 66, 52, 48, 3, (P, { pal, snow }) => {
      const iron = 0x555b60, frame = pal.trim, stone = 0xa09481;
      P.box(56, 2.5, 39, 0, 1.25, 0, stone, { mat: MAT.stone });
      P.box(30, 15.5, 24.5, -10, 10, -6.3, pal.wall, { mat: MAT.wall });
      easternGable(P, -10, 18.5, -6, 36, 32, 11.5, pal.wall, pal.roof, frame, snow);
      P.box(10, 12.3, 1.3, -12.5, 8.5, 6.1, 0x57483c);
      P.pane(5.3, 4.9, -21, 12.8, 6.1, 0, 0xcf9b66);
      for (const z of [-14, 7.3]) P.box(2.6, 14.8, 2.6, 26, 9.5, z, frame);
      P.box(26.3, 2.3, 28, 15.1, 20.3, -3.2, snow ? 0xe0e0d8 : 0x796954, { rz: -.18, mat: MAT.wood });
      P.box(3.4, 2.1, 26, 26, 17.6, -3.3, frame);
      P.box(11.6, 5.5, 13.6, 11, 5, -.9, 0x746d65, { mat: MAT.stone });
      P.box(11.4, 8.6, 4.1, 11, 11.6, -5.5, 0x635b50);
      for (const x of [6.2, 15.8]) P.box(2.3, 6.6, 9.4, x, 10.8, -.1, stone);
      P.profile([[-6.7, 0], [6.7, 0], [3.8, 8], [-3.8, 8]], 13, 11, 13.5, -1.9, 0x8d806e);
      P.box(7.6, 23.5, 8, 11, 32.6, -2.7, stone, { mat: MAT.stone });
      P.box(9.9, 2.7, 10.4, 11, 44.7, -2.7, 0x736a60);
      P.box(5.6, .6, 5.7, 11, 46.2, -2.7, 0x4c4946);
      P.glow(6.9, 1.35, 5.2, 11, 8.3, .7, 0xff9142, 2);
      P.profile([[-2.7, 0], [2.7, 0], [.45, 3.6]], 1.6, 10.7, 8.7, 1.7, 0xffae48);
      P.cyl(3.9, 4.8, 5.9, 16, 5.35, 15, 0x806144, { seg: 7 });
      P.profile([[-3, 0], [2.5, 0], [1.8, 3.2], [-1, 3.2]], 3.6, 16, 8.2, 15, iron);
      P.profile([[-7.6, 3.9], [-2.4, 1.9], [3.8, 1.9], [4.6, 4.9], [-2.7, 4.9]], 4.4, 16, 8.2, 15, 0x6e7271);
      P.box(1.1, 1, 5.5, 17.6, 13.5, 16.2, frame, { ry: -.58 });
      P.box(2.9, 1.8, 1.7, 18.9, 13.9, 14.2, iron, { ry: -.58 });
      const copper = 0x9d7651;
      P.box(9, 2, 5.7, -1.8, 5.6, 13.2, copper, { rz: .12 });
      P.beam([1.5, 5.8, 14.2], [7, 8.6, 5.5], 1.3, iron);
    }, { minSize: 1.35 }),

    entry("market-stalls", 76, 35, 24, 1, (P, { pal, variant, snow }) => {
      const wood = 0x876447, linen = 0xe5d4ad;
      for (const [i, x] of [-19, 19].entries()) {
        const z = i ? -3 : 3, cloth = i ? 0x68846b : (variant % 2 ? 0xac5d48 : pal.accent);
        for (const side of [-1, 1]) {
          P.box(2, 21.8, 2, x + side * 13.8, 10.9, z - 6.4, wood);
          P.box(1.8, 18.4, 1.8, x + side * 13.8, 9.2, z + 7, wood);
        }
        P.box(29, 2, 14.8, x, 7.5, z + 1.2, 0xb98b5c);
        P.box(27.8, 5.9, 1.8, x, 4, z + 8, wood, { mat: MAT.wood });
        for (let stripe = 0; stripe < 4; stripe++) {
          const sx = x + (stripe - 1.5) * 8.5;
          const color = stripe % 2 ? linen : cloth;
          P.box(8.5, 1.25, 23, sx, 20.4, z, snow && stripe % 2 ? 0xeeeae1 : color, { rx: .21 });
          P.profile([[-4.25, 0], [0, -1.9], [4.25, 0], [4.25, 2.5], [-4.25, 2.5]], .9, sx, 15.8, z + 11.2, color);
        }
        for (const side of [-1, 1]) {
          const px = x + side * 6.5;
          if (i) {
            P.cyl(2.3, 3.5, 4, px, 10.5, z + 2.5, side < 0 ? 0xb17c57 : 0x9a7b5e, { seg: 6 });
            P.cyl(1.65, 2.3, 1.8, px, 13.3, z + 2.5, 0xbc9069, { seg: 6 });
          } else {
            P.box(10.8, 1.6, 6, px, 9.1, z + 3.3, 0xa77c54);
            for (const [j, dx] of [-2.4, 2.1].entries()) {
              P.cyl(1.45, 2.15, 2.3, px + dx, 10.5, z + 3.3 + j, side < 0 ? 0x9e5340 : 0xb29b58, { seg: 5 });
            }
          }
        }
      }
    }, { minSize: .85 }),

    entry("curtain-wall", 84, 46, 51, 5, (P, { pal, snow }) => {
      const stone = 0xa29e8f, coping = snow ? 0xe6e7e0 : 0xc3beac, shadow = 0x5d5c56;
      const x = 23, z = -4;
      P.box(53, 18.5, 7.7, -12.5, 9.25, z, stone, { mat: MAT.stone });
      P.box(54, 2.4, 9.5, -12.5, 18.6, z, coping);
      for (const mx of [-36.5, -26.5, -16.5, -6.5, 3.5]) P.box(5.2, 4.7, 3.4, mx, 21.8, z + 2.8, stone);
      for (const mx of [-33, -9]) {
        P.profile([[-2.7, 0], [2.7, 0], [1.7, 14], [-1.7, 14]], 5.7, mx, 0, z + 3.8, 0xb1ab9b);
        P.box(1.35, 4.8, .65, mx + 6, 12.4, z + 3.9, shadow);
      }
      P.box(6.8, 16.4, 13.7, x, 8.2, -15.5, stone, { mat: MAT.stone });
      P.box(8.5, 2, 14.3, x, 16.4, -15.4, coping);
      for (const mz of [-20, -12.9]) P.box(3.3, 4.4, 3.9, x + 2.2, 19, mz, stone);
      P.cyl(14.8, 18.5, 8, x, 4, z, 0xaba697, { seg: 4, ry: Math.PI / 4 });
      P.box(20.8, 26.9, 20.8, x, 21, z, stone, { mat: MAT.stone });
      P.cyl(17.6, 14.7, 3.6, x, 35.5, z, 0xaba697, { seg: 4, ry: Math.PI / 4 });
      P.box(25, 2.3, 25, x, 37.8, z, coping);
      P.box(23.7, 1.2, 23.7, x, 39, z, 0x98917e);
      for (const side of [-1, 1]) {
        for (const dx of [-9.9, 0, 9.9]) P.box(5.1, 5.5, 4.3, x + dx, 41.7, z + side * 10.2, stone);
        P.box(4.3, 5.5, 5.1, x + side * 10.2, 41.7, z, stone);
      }
      P.box(1.6, 6.7, 1, x, 28.8, z + 10.2, shadow);
      P.box(1, 5.6, 1.6, x + 10.2, 18.5, z + 2.3, shadow);
      P.box(1.2, 11.8, 1.2, x + 1.2, 44.8, z - 5, 0x685c48);
      P.profile([[0, 0], [7, 1.9], [0, 4.1]], .65, x + 1.5, 46.2, z - 5, pal.accent);
    }, { minSize: 1.8 }),
    // (medieval-kit.js: the cathedral, chapel, castle pieces, guildhall and well; castle-wall is templateOnly)
    ...medievalKitEntries(entry),
  ],
};

const harborWood = { mat: MAT.wood, uv: (x, y, z) => [x + z, y] };
const harborRoofUV = (x, y, z) => [z, x + y];
const harborSnow = 0xe4eff5;
const harborOak = 0x765135;
const harborCream = 0xffe9bb;

// The gable end and both slates share the same pitch. The slates extend past the end walls.
function harborGable(P, x, z, half, depth, eave, rise, wall, roof) {
  P.profile([[-half, 0], [half, 0], [0, rise]], depth, x, eave, z, wall);
  for (const s of [-1, 1]) {
    P.box(Math.hypot(half, rise) + 4, 2.4, depth + 5, x + s * half / 2, eave + rise / 2, z,
      roof, { rz: -s * Math.atan2(rise, half), mat: MAT.roof, uv: harborRoofUV });
  }
}

// Semicircular heads on oven mouths, church doors and the chapel roof.
function harborRoundTop(half, spring, rise, foot = 0) {
  const points = [[-half, foot], [half, foot]];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * i / 8;
    points.push([half * Math.cos(a), spring + rise * Math.sin(a)]);
  }
  return points;
}

function harborBakery(P, { pal, snow }) {
  const trim = pal?.trim ?? harborOak, plaster = pal?.wall ?? 0xf4e1bf;
  const roof = snow ? harborSnow : pal?.roof ?? 0xad5441;
  P.box(47, 34, 32, -8, 17, -5, plaster, { mat: MAT.wall });
  harborGable(P, -8, -5, 23.5, 32, 34, 17, plaster, roof);
  P.box(48, 2.4, 33, -8, 33, -5, trim);
  P.beam([-22, 34, 11.55], [-8, 46, 11.55], 1.6, trim);
  P.beam([6, 34, 11.55], [-8, 46, 11.55], 1.6, trim);
  P.profile([[-6, -.8], [-4.7, -2.2], [4.7, -2.2], [6, -.6], [4.4, 1.8], [0, 2.6], [-4.3, 1.9]],
    1.7, -8, 39.1, 13, 0xe6a34e);
  for (const x of [-10.4, -7.1]) P.tri([[x, 38.1, 13.9], [x + 1.6, 40.8, 13.9], [x + .2, 40.8, 13.9]], harborCream);
  P.box(11, 29, .9, 6, 14.5, 11.5, trim);
  P.box(8.7, 11, 1, 6, 20.5, 12.1, 0x76aab4);
  P.box(24, 13, 1.2, -15, 21, 11.55, trim);
  P.pane(21.6, 10.6, -15, 21, 12.22, 0, 0xf9c37f);
  for (const x of [-22, -14]) P.box(1, 11, 1.3, x, 21, 12.2, trim);

  // Low brick oven with a separate flue above its barrel vault.
  P.profile(harborRoundTop(10, 15, 10), 23, 22, 0, -1, 0xbc694a);
  P.profile(harborRoundTop(7.8, 6, 6), 1.2, 22, 5.4, 11, 0xefbc7e);
  P.profile(harborRoundTop(5.9, 5.2, 5), 1, 22, 5.5, 11.8, 0x49342e);
  P.glow(8, 1.1, 1.3, 22, 7, 12.35, 0xffac41);
  P.box(21, 2, 10, 22, 4.6, 12, 0x926749);
  P.box(6.5, 29, 7, 21.5, 35, -8.5, 0xb76846);
  P.box(9, 3, 9.5, 21.5, 50.3, -8.5, 0x845445);

  for (const x of [-27, -3]) P.box(1.8, 14, 8.5, x, 7, 17, trim, harborWood);
  for (const y of [5.5, 13]) {
    P.box(27, 1.6, 10, -15, y, 17, 0xb7844e, harborWood);
    for (const x of [-23, -15, -7]) {
      P.cyl(2.3, 2.3, 8, x, y + 2.5, 17, 0xe3a34f, { seg: 6, rx: Math.PI / 2, ry: -.18 });
      P.box(2.5, .55, 1.3, x, y + 4.45, 17.4, harborCream, { ry: -.6 });
    }
  }
}

function harborClockTower(P, { pal, snow }) {
  const stone = 0xd1bda4, face = 0xffedc4, iron = 0x334650, slate = snow ? harborSnow : 0x45656b;
  P.box(38, 4, 38, 0, 2, 0, 0xa38f7b);
  P.box(33, 6, 33, 0, 7, 0, stone);
  P.box(26, 44, 26, 0, 31, 0, pal?.wall ?? 0xf0e2c7, { mat: MAT.wall });
  for (const x of [-12, 12]) for (const z of [-12, 12]) P.box(3.5, 42, 3.5, x, 31, z, stone);
  P.profile(harborRoundTop(6.4, 15, 6), 1, 0, 9.5, 13.4, 0x715346);
  P.box(30, 3, 30, 0, 51, 0, stone);
  P.box(27.5, 24, 27.5, 0, 64.5, 0, 0xac8e72);
  for (let k = 0; k < 4; k++) {
    const yaw = k * Math.PI / 2, nx = Math.sin(yaw), nz = Math.cos(yaw);
    P.cyl(10.8, 10.8, 1.2, nx * 14, 65, nz * 14, iron, { seg: 12, rx: Math.PI / 2, ry: yaw });
    P.cyl(9.2, 9.2, .9, nx * 14.9, 65, nz * 14.9, face, { seg: 12, rx: Math.PI / 2, ry: yaw });
    for (let tick = 0; tick < 4; tick++) {
      const a = tick * Math.PI / 2, u = 7.5 * Math.sin(a);
      P.box(1.25, 2.3, .6, nx * 15.5 + nz * u, 65 + 7.5 * Math.cos(a), nz * 15.5 - nx * u, iron, { rz: -a, ry: yaw });
    }
    for (const [u, v] of [[-3.6, 2.2], [3.8, 4.3]]) {
      P.box(1.25, Math.hypot(u, v) + .7, .85, nx * 16 + nz * u / 2, 65 + v / 2, nz * 16 - nx * u / 2,
        iron, { rz: -Math.atan2(u, v), ry: yaw });
    }
  }
  P.box(32, 3, 32, 0, 77, 0, stone);
  P.cyl(11, 23.5, 9, 0, 82.5, 0, slate, { seg: 4, ry: Math.PI / 4 });
  P.cyl(1.4, 11, 13, 0, 93.5, 0, slate, { seg: 4, ry: Math.PI / 4 });
  P.cyl(.5, 1.6, 5, 0, 102, 0, 0xc9974e, { seg: 6 });
}

// A five-petal corolla, pitched towards the street so the colour reads through the canopy.
function harborFlower(P, x, z, foot, h, petal) {
  const y = foot + h, leaf = 0x4a7951, r = 3.5;
  P.box(.85, h, .85, x, foot + h / 2, z, leaf);
  P.tri([[x, y - 2, z], [x - 3.8, y - 1.7, z], [x - 1.8, y - 4.2, z + 1]], leaf);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4, vertex = (angle, length) => [x + Math.cos(angle) * length, y + Math.sin(angle) * length * .8, z - Math.sin(angle) * length * .55];
    const lo = vertex(a - .51, r * .67), tip = vertex(a, r), hi = vertex(a + .51, r * .67), eye = [x, y, z + .45];
    P.tri([eye, lo, tip], petal);
    P.tri([eye, tip, hi], petal);
  }
  P.disc(1.05, x, y, z + 1.15, 0xffc453);
}

function harborFlorist(P, { pal, snow }) {
  const frame = 0x476c64, glass = 0xb5d8cd, wall = pal?.wall ?? 0xf3ded1;
  P.box(42, 33, 29, -7, 16.5, -7, wall, { mat: MAT.wall });
  harborGable(P, -7, -7, 21, 29, 33, 16, wall, snow ? harborSnow : pal?.roof ?? 0x637c6b);
  P.box(9, 24, 1.4, -20, 12, 8.1, frame);
  P.pane(6.8, 11, -20, 16.7, 8.86, 0, glass);
  P.box(20, 17, 1, 0, 21.5, 7.9, frame);
  P.pane(17.8, 14.8, 0, 21.5, 8.45, 0, glass);
  P.box(1.2, 16, 1.2, 0, 21.5, 8.6, frame);
  // A glazed lean-to wraps the shop's sunny end.
  P.box(13, 18, 26, 20, 9, -7, frame);
  P.pane(22.5, 14, 26.55, 9.8, -7, Math.PI / 2, glass);
  P.pane(10.8, 14, 20, 9.8, 6.1, 0, glass);
  P.box(16, 1.6, 29, 20.8, 20.9, -7, glass, { rz: -.41 });
  for (const z of [-20, -7, 6]) {
    P.box(16.5, 1, 1.2, 20.8, 21.9, z, frame, { rz: -.41 });
    P.box(1.5, 18, 1.2, 26.4, 9, z, frame);
  }
  for (let i = 0; i < 5; i++) {
    const x = -12 + i * 9.6, z = i % 2 === 0 ? 17.7 : 13.8;
    P.cyl(4.3, 3.1, 5.7, x, 2.85, z, i % 2 ? 0xcb7458 : 0xad674c, { seg: 6 });
    const c = [0xe97172, 0xf0a63d, 0xf485ab, 0xa27cc1, 0xe8a84c][i];
    harborFlower(P, x - .9, z, 5.4, 6.3 + (i % 2) * 2, c);
    if (i % 2 === 0) harborFlower(P, x + 2, z + .3, 5.4, 3.4, c);
  }
}

function harborGazebo(P, { pal, snow }) {
  const frame = pal?.trim ?? harborOak, paint = 0xeedbb7, metal = snow ? harborSnow : 0x509287;
  P.cyl(22, 23.8, 2.4, 0, 1.2, 0, 0xc4b499, { seg: 6 });
  P.cyl(21, 21.7, 3, 0, 3.8, 0, 0xc89965, { seg: 6 });
  const r = 18.5, points = Array.from({ length: 6 }, (_, i) => [r * Math.sin(i * Math.PI / 3), r * Math.cos(i * Math.PI / 3)]);
  for (let i = 0; i < 6; i++) {
    const [x, z] = points[i], [xx, zz] = points[(i + 1) % 6];
    P.box(2.2, 31, 2.2, x, 20.7, z, paint);
    P.beam([x, 35, z], [xx, 35, zz], 2.1, frame);
    if (z + zz > 0.1) continue;
    const dx = xx - x, dz = zz - z, yaw = -Math.atan2(dz, dx);
    P.box(r - 1.9, 1.9, 4.8, (x + xx) * .43, 12, (z + zz) * .43, frame, { ry: yaw });
    P.box(r - 1.9, 4.2, 1.5, (x + xx) * .49, 17.3, (z + zz) * .49, frame, { ry: yaw });
    P.box(2.2, 6.4, 3.2, (x + xx) * .43, 8.1, (z + zz) * .43, frame);
  }
  P.cyl(11, 26, 7, 0, 38.6, 0, metal, { seg: 6 });
  P.cyl(2.8, 11, 8, 0, 46, 0, metal, { seg: 6 });
  P.cyl(.45, 2.8, 5.6, 0, 52.2, 0, 0xb98844, { seg: 6 });
}

function harborChapel(P, { pal, snow }) {
  const white = pal?.wall ?? 0xfffaeb, blue = pal?.trim ?? 0x347fa8, brass = 0xd99a45;
  const vault = snow ? harborSnow : pal?.roof ?? 0x397eb7;
  P.box(52, 2.4, 47, 0, 1.2, -.5, 0xd6c5aa);
  P.box(31, 31, 40, 6, 17.9, -1, white);
  P.profile(harborRoundTop(16.7, 1.5, 13), 41.6, 6, 33, -1, vault);
  P.profile(harborRoundTop(8.1, 16, 8.1), 1.8, 6, 2.4, 19.5, blue);
  P.box(11, 2, 5, 6, 2.9, 20.4, 0xe7d5b9);
  P.disc(3.6, 6, 29.6, 19.2, 0x8aafa9);
  for (const z of [-12, 6]) P.pane(6.8, 15.5, 21.56, 20, z, Math.PI / 2, 0x71abc0);

  // The bell hangs in a through-opening under a five-piece stone arch.
  const bx = -17.3, bz = 9, spring = 49, outer = 9.8, inner = 5.7;
  P.box(17, 34, 17, bx, 19.3, bz, white);
  P.box(19.5, 2.6, 19, bx, 36.7, bz, blue);
  for (const s of [-1, 1]) P.box(outer - inner, 11.7, 6, bx + s * (inner + outer) / 2, 43.2, bz, white);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5;
    const arc = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
    P.profile([arc(inner, a), arc(outer, a), arc(outer, b), arc(inner, b)], 6, bx, spring, bz, white);
  }
  P.box(8, 1.3, 1.6, bx, 53.5, bz, 0x765d48);
  P.cyl(1, 1, 3.5, bx, 51.5, bz, brass, { seg: 6 });
  P.cyl(1.6, 3.1, 4.2, bx, 48, bz, brass, { seg: 8 });
  P.cyl(3.1, 4.45, 1.7, bx, 45.2, bz, brass, { seg: 8 });
  P.cyl(1.2, .9, 2.2, bx, 43.5, bz, 0x825c31, { seg: 6 });
  P.box(1.5, 7.7, 1.6, bx, 61.5, bz, blue);
  P.box(5.5, 1.5, 1.65, bx, 62.3, bz, blue);
}

function harborPergola(P, { snow }) {
  const limestone = 0xdfd2b3, timber = 0x8a664b, leaf = snow ? 0xb0c9ae : 0x789855;
  P.box(55, 1.8, 36, 0, .9, 0, limestone);
  for (const x of [-22, 22]) for (const z of [-14, 14]) {
    P.box(4.9, 7, 4.9, x, 5.3, z, 0xcaac87);
    P.box(3.1, 25, 3.1, x, 20.4, z, timber, harborWood);
    P.beam([x, 24, z], [x - Math.sign(x) * 8, 32.4, z], 2, timber);
  }
  for (const z of [-14, 14]) P.box(56, 3, 3, 0, 33.5, z, timber, harborWood);
  for (const x of [-23, -12, 0, 12, 23]) P.box(2.3, 2.3, 37, x, 35.5, 0, 0xaa8256, harborWood);
  const canopy = [[-21, 7, 8], [-13, 12, 9], [-5, 11, 7], [3, 13, 6], [11, 11, 8], [20, 6, 8],
  [19, -3, 7], [20, -10, 6], [-21, -3, 7], [-18, -10, 6], [-12, -12, 5]];
  for (const [i, [x, z, r]] of canopy.entries()) {
    const tone = i % 3 === 1 && !snow ? 0x91ab5a : leaf;
    const ring = j => {
      const a = (j + i * .37) * Math.PI * .4;
      return [x + r * Math.cos(a), 37.2 + .55 * Math.sin(2 * a), z + r * .91 * Math.sin(a)];
    };
    for (let j = 0; j < 5; j++) {
      const a = ring(j), b = ring(j + 1);
      P.tri([[x - .8, 40.2 + i % 2, z + .6], b, a], tone);
      P.tri([[x + .6, 34.7, z], a, b], leaf);
    }
  }
  for (const s of [-1, 1]) {
    P.beam([s * 23, 2, 12], [s * 21, 17, 16], 1.8, 0x735442);
    P.beam([s * 21, 17, 16], [s * 24.5, 36, 13], 1.5, 0x735442);
  }
  for (const [x, z] of [[-17, 14], [-2, 12], [17, 12]]) {
    P.beam([x + 2, 36, z], [x, 32.2, z + .5], 1.2, timber);
    for (const [dx, dy, dz] of [[-2, 0, 0], [1.8, .1, .5], [0, -1.2, 1.9], [0, -3.9, .55]]) {
      const xx = x + dx, yy = 32 + dy, zz = z + dz;
      const ring = t => [xx + 2.45 * Math.cos(t), yy, zz + 2.45 * Math.sin(t)];
      for (let j = 0; j < 5; j++) {
        const a = ring(j * Math.PI * .4), b = ring((j + 1) * Math.PI * .4);
        P.tri([[xx, yy + 2.2, zz], b, a], 0x83618b);
        P.tri([[xx, yy - 2.3, zz], a, b], 0x70527b);
      }
    }
  }
}

function harborLighthouse(P, { pal, snow }) {
  const red = 0xc15446, chalk = pal?.wall ?? 0xfff4db, iron = 0x405661;
  P.box(47, 2.8, 35, 0, 1.4, 0, 0xc8baaa);
  // The keeper's lean-to sits against the landward side of the tapered tower.
  P.box(19, 19, 22, 12, 12, -2.5, chalk);
  P.box(23, 2.5, 26, 12, 23, -2.5, snow ? harborSnow : 0x8d6556, { rz: -.18 });
  P.box(7.3, 14.5, 1, 15.5, 10, 8.7, pal?.trim ?? 0x557f90);
  P.pane(7, 7, 21.56, 14.5, -3, Math.PI / 2, 0xa4cdd2);
  const x = -8, z = .5;
  P.cyl(12.5, 14.5, 6.5, x, 6, z, 0xada393, { seg: 10 });
  P.cyl(10.9, 12.5, 21, x, 19.75, z, chalk, { seg: 10 });
  P.cyl(9.6, 10.9, 16.5, x, 38.5, z, red, { seg: 10 });
  P.cyl(8.7, 9.6, 12, x, 52.75, z, chalk, { seg: 10 });
  P.cyl(13, 9.3, 3.5, x, 60.45, z, iron, { seg: 10 });
  P.cyl(8, 8, 10, x, 67, z, 0x9bcbd2, { seg: 8 });
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4;
    const point = (t, r, y) => [x + r * Math.sin(t), y, z + r * Math.cos(t)];
    P.beam(point(a, 12.2, 62), point(a, 12.2, 66.5), .9, iron, false);
    P.beam(point(a, 12.2, 66.5), point(b, 12.2, 66.5), .9, iron, false);
    if (i % 2 === 0) P.beam(point(a, 8, 62.2), point(a, 8, 72.3), 1.05, iron, false);
  }
  P.glow(4, 4, .7, x, 68.3, z + 7.9, 0xffde8d);
  P.cyl(1.9, 10.6, 6, x, 75.1, z, red, { seg: 8 });
  P.cyl(.45, 1.4, 3.8, x, 79.4, z, iron, { seg: 6 });
}

// Convex body and separate forked tail: the same fish can hang by its tail or lie on a counter.
function harborFish(P, x, y, z, length, girth, body, tail, onIce = false) {
  const v = (u, h, t) => onIce ? [x + h * length, y + t, z + u * girth] : [x + u * girth, y + h * length, z + t];
  const nose = v(0, 0, 0), left = v(-1, .30, 0), right = v(.9, .32, 0), stem = v(0, .77, 0);
  const rings = [nose, right, stem, left];
  for (const [i, a] of rings.entries()) {
    const b = rings[(i + 1) % rings.length];
    P.tri([v(0, .35, 1), a, b], body);
    P.tri([v(0, .35, -1), b, a], body);
  }
  const fork = v(0, .88, .12), l = v(-.88, 1, 0), r = v(.88, .98, 0);
  P.tri([stem, r, fork], tail);
  P.tri([stem, fork, l], tail);
  P.tri([stem, fork, r], tail);
  P.tri([stem, l, fork], tail);
  const fin = [v(-.65, .35, .2), v(-1.45, .58, 0), v(-.47, .50, .1)];
  P.tri(fin, tail);
  P.tri([fin[2], fin[1], fin[0]], tail);
  P.tri([v(-.22, .14, .71), v(.2, .14, .71), v(0, .22, .85)], 0x4b5154);
}

function harborFishMarket(P, { pal }) {
  const timber = 0x80624b, tile = 0xd78660, canvas = pal?.trim ?? 0x4b91aa, white = 0xffedd0;
  P.box(51, 2.1, 36, 0, 1.05, 0, tile);
  for (const x of [-21, 21]) for (const z of [-13, 12]) P.box(2.3, 31.5, 2.3, x, 17.3, z, timber, harborWood);
  for (const x of [-21, 21]) P.beam([x, 31.3, -14], [x, 35.5, 0], 2, timber);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 7.5, cloth = i % 2 ? white : canvas;
    for (const s of [-1, 1]) P.box(7.5, 1.2, 20, x, 34, s * 8.8, cloth, { rx: s * .3 });
    P.profile([[-3.75, 0], [0, -2.8], [3.75, 0], [3.75, 1.5], [-3.75, 1.5]], 1.1, x, 30.6, 18.5, cloth);
  }
  P.box(42, 11, 13, 0, 7.5, 7.8, canvas, harborWood);
  P.box(44, 1.4, 15, 0, 13.5, 8, 0xd9ede1);
  for (const x of [-21, 0, 21]) P.box(1.5, 2.8, 14.8, x, 14.3, 8, timber);
  for (const [i, z] of [4.3, 8.1, 12].entries()) {
    harborFish(P, -18 + i % 2, 14.8, z, 11.5, 1.6, 0x839d9c, 0x536a77, true);
    harborFish(P, 3, 14.8, z, 12.9, 1.6, 0xcb8b80, 0x9d6670, true);
  }
  P.box(39, 2.4, 2.3, 0, 25.5, -12.8, timber);
  for (const x of [-13, -4, 6, 14]) harborFish(P, x, 14.6, -12.8, 10, 2.1, 0xabc0ab, 0x827d69);
}

function harborBoathouse(P, { pal, snow }) {
  const boards = pal?.wall ?? 0xa63e35, trim = pal?.trim ?? 0xf4e9cb, tar = 0x5d4638;
  for (const s of [-1, 1]) {
    P.box(3, 30, 43, s * 18, 15, -9, boards, harborWood);
    P.box(3.3, 29.5, 3.3, s * 16.3, 15.1, 12.7, trim);
    for (const z of [-25, -12, 4]) P.box(1.4, 26, 1.7, s * 19.7, 14.3, z, boards, harborWood);
  }
  P.box(37, 30, 2, 0, 15, -29.5, boards, harborWood);
  harborGable(P, 0, -9, 19.5, 43, 29.8, 20, boards, snow ? harborSnow : pal?.roof ?? 0x3f4546);
  P.box(38, 2.2, 1.7, 0, 30.1, 12.8, trim);
  for (const s of [-1, 1]) P.beam([s * 20.7, 28.8, 15], [0, 50, 15], 1.7, trim);
  // A real open bay: the slipway runs through its doors and the skiff projects onto the apron.
  for (const z of [-8, 2, 13, 24, 31]) P.box(22, 1.25, 2.6, 0, .63, z, tar);
  for (const x of [-6, 6]) P.box(1.9, 1.8, 45, x, 1.9, 9.6, 0xa48358);
  const sections = [[-9, 4.8, 8], [-2, 7, 7.6], [12, 7.5, 7.2], [22.5, 5.8, 8.1], [30.5, .45, 11.4]];
  for (const s of [-1, 1]) {
    for (let i = 1; i < sections.length; i++) {
      const [za, wa, ya] = sections[i - 1], [zb, wb, yb] = sections[i];
      const a = [s * wa, ya, za], b = [s * wb, yb, zb];
      const c = [s * wb * .35, 3.3, zb], d = [s * wa * .35, 3.3, za];
      const panels = s > 0 ? [[a, b, c], [a, c, d]] : [[a, c, b], [a, d, c]];
      for (const [p, q, r] of panels) {
        P.tri([p, q, r], 0x47777f);
        P.tri([p, r, q], tar);
      }
      P.beam(a, b, 1.2, 0xe8c68a, false);
    }
  }
  P.box(5, .9, 31, 0, 3.5, 6.4, tar);
  for (const [z, w] of [[-3, 12.2], [8, 13], [18, 11.7]]) P.box(w, 1.2, 2.8, 0, 6.6, z, 0xba8d60, harborWood);
}

function harborSauna(P, { pal, snow }) {
  const cedar = 0xad7753, dark = 0x75503d, rock = 0x837d73, roof = snow ? harborSnow : pal?.roof ?? 0x545355;
  P.box(42, 3, 36, -5, 1.5, -3, rock);
  P.box(39, 28, 30, -5, 17, -3, cedar, harborWood);
  // Notched logs alternate at the ends of the four walls.
  for (let i = 0; i < 7; i++) {
    const y = 5 + 3.9 * i;
    for (const z of [-18, 12]) P.box(42, 2.8, 2.7, -5, y, z, i % 2 ? cedar : 0xb8835e, harborWood);
    for (const x of [-24.5, 14.5]) P.box(2.5, 2.6, 33, x, y + 1.45, -3, i % 2 ? cedar : dark, harborWood);
  }
  harborGable(P, -5, -3, 20, 32, 31, 11, cedar, roof);
  P.box(12, 27, 1.9, -9, 16.5, 13.3, dark);
  P.pane(6.6, 8, -9, 22, 14.3, 0, 0xeab96e);
  P.pane(7.5, 7.5, 6, 22, 13.4, 0, 0xf6c97a);
  P.box(15, 1.7, 5.5, -9, 2, 16.5, rock);
  P.box(7, 18.5, 6.5, 8.5, 41.6, -9, 0x5c6060);
  P.box(8.8, 2, 8.3, 8.5, 51.7, -9, 0x47474a);
  // Stave plunge tub with an inset water surface beside the door.
  P.cyl(7.6, 6.5, 9.3, 21, 4.65, 10, cedar, { seg: 8 });
  P.cyl(7.35, 7.2, 1.25, 21, 6.2, 10, 0x59626a, { seg: 8 });
  P.cyl(6.35, 6.35, .6, 21, 9.4, 10, 0x79b7be, { seg: 8 });
}

function harborLonghouse(P, { pal, snow }) {
  const timber = 0x7a523c, light = 0xc19b70, wall = pal?.wall ?? 0xa45d43;
  const roof = snow ? harborSnow : 0x647a51, eave = 28, rise = 19, half = 20;
  P.box(70, 3, 40, 0, 1.5, -2, 0x9a9382);
  P.box(67, 25, 36, 0, 15.5, -2, wall, harborWood);
  for (const s of [-1, 1]) {
    const x = s * 33.45;
    const ridge = [x, eave + rise, -2], front = [x, eave, 16], rear = [x, eave, -20];
    P.tri(s > 0 ? [rear, ridge, front] : [rear, front, ridge], wall);
    P.box(75, 2.8, Math.hypot(half, rise) + 4.6, 0, eave + rise / 2, -2 + s * half / 2,
      roof, { rx: s * Math.atan2(rise, half), mat: MAT.roof, uv: (x, y, z) => [x, z + y] });
    // The crossed bargeboards stand above the sod at both ends of the hall.
    for (const end of [-1, 1]) P.beam([s * 36, 25.4, -2 + end * 22], [s * 36, 51.5, -2 - end * 5.2], 2.5, light);
  }
  P.box(74, 2.4, 2.4, 0, 47.2, -2, timber, harborWood);
  for (const x of [-29, -19, 19, 29]) {
    P.beam([x, 1.2, 18.2], [x * .97, 27.5, 15.4], 2.6, timber);
    P.beam([x, 1.2, -21.2], [x * .97, 27.5, -19.7], 2.6, timber);
  }
  for (const x of [-23.7, 23.7]) {
    P.box(7.8, 7.8, 1.1, x, 19.4, 16, timber);
    P.pane(5.6, 5.6, x, 19.4, 16.6, 0, 0xecbb7c);
  }
  P.box(19.5, 24, 13, 0, 15, 15, timber, harborWood);
  harborGable(P, 0, 15, 10.5, 14.8, 26.6, 14, wall, snow ? harborSnow : 0x735946);
  P.box(13, 23, 1, 0, 14.4, 21.8, light, harborWood);
  P.box(1.1, 22, .8, 0, 14.2, 22.4, timber);
  for (const s of [-1, 1]) P.beam([s * 11.3, 25.5, 24.8], [-s * 2.6, 43.9, 24.8], 1.9, light);
}

function harborStockfish(P) {
  const timber = 0x926f4d, weathered = 0xba9b73;
  for (const x of [-24, 0, 24]) {
    for (const s of [-1, 1]) {
      P.beam([x, 1.1, s * 14.8], [x, 30, -s * 1.2], 2.3, timber);
      P.box(5.3, 1.7, 4.4, x, .85, s * 14.1, 0x918775);
    }
    P.box(2, 2, 21.3, x, 10.7, 0, timber);
  }
  P.box(55, 2.3, 2.4, 0, 28, 0, weathered, harborWood);
  P.beam([-24, 4, -12.7], [0, 22, -4.4], 1.7, timber);
  P.beam([0, 22, -4.4], [24, 4, -12.7], 1.7, timber);
  for (const [row, [y, z]] of [[24, 2.3], [16.5, 7.3], [21, -4.5]].entries()) {
    P.box(53, 1.8, 2.1, 0, y, z, weathered, harborWood);
    for (let i = 0; i < 6; i++) {
      const x = -20.5 + i * 7.9 + (row % 2) * 1.8, len = 9 + (i + row) % 3;
      const body = [0xcbb492, 0xd9c8a7, 0xbba88c][(i + row) % 3];
      harborFish(P, x, y - len, z + 1.2, len, 2, body, 0x938369);
    }
  }
}

const harborFillers = {
  cottage: [
    entry("bakery", 70, 50, 54, 2, harborBakery),
    entry("clock-tower", 40, 40, 105, 5, harborClockTower),
    entry("florist", 65, 50, 52, 3, harborFlorist),
    entry("bench-gazebo", 48, 54, 56, 1, harborGazebo),
  ],
  mediterranean: [
    entry("chapel-belfry", 58, 52, 66, 3, harborChapel),
    entry("grape-pergola", 62, 46, 42, 1, harborPergola),
    entry("harbour-lighthouse", 50, 38, 82, 5, harborLighthouse),
    entry("fish-market", 55, 42, 38, 2, harborFishMarket),
  ],
  nordic: [
    entry("boathouse", 46, 68, 53, 2, harborBoathouse),
    entry("sauna", 60, 49, 53, 3, harborSauna),
    entry("longhouse", 78, 54, 54, 5, harborLonghouse),
    entry("stockfish-racks", 58, 38, 32, 1, harborStockfish),
  ],
};

const iron = 0x424c50, copper = 0xbb734a, bronze = 0xb99457, cream = 0xe9d4ac;
const foundryBrick = { mat: MAT.wall, uv: (x, y, z) => [x + z, y] };
const timberGrain = { mat: MAT.wood, uv: (x, y, z) => [x + z, y] };

// (the old sawtooth foundry: steam-kit.js builds "foundry" now, a bigger casting hall the templates use)
function gearHall(P, { pal }) {
  P.box(33, 4.4, 29, 0, 2.2, 0, iron);
  P.box(25.5, 30, 21, 0, 19, -1.5, pal.wall, foundryBrick);
  P.box(14.4, 25, 15.4, 0, 45, -2.5, iron);
  for (const x of [-12.6, 12.6]) {
    P.box(2.5, 28, 3, x, 18, 9, bronze);
    P.beam([x, 31, 8], [x * .45, 53, 5], 1.65, pal.trim);
  }
  P.box(29, 2.5, 24, 0, 33, -1.5, copper);
  P.gear(8.2, 8, -2, 39.5, 9.6, bronze);
  P.gear(4.2, 6, 7.8, 50.2, 6.25, copper);
  P.box(18.6, 2, 18.8, 0, 57.5, -2.5, pal.roof);
  P.cyl(0, 7.2, 10.6, 0, 63.8, -2.5, bronze, { seg: 4, ry: Math.PI / 4 });
  P.box(9.3, 14.7, .8, 0, 11.5, 9.4, pal.trim);
  for (const x of [-8.7, 8.7]) P.pane(3.5, 7.4, x, 18.5, 9.2, 0, 0x94acaa, 1);
}
function mooring(P, { pal }) {
  P.box(36, 4.4, 34, 0, 2.2, 0, 0x86877d);
  const footing = 13, head = 5, platform = 49;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    P.box(5.6, 3.8, 5.6, x * footing, 5.2, z * footing, iron);
    P.beam([x * footing, 6, z * footing], [x * head, platform, z * head], 2.5, iron);
  }
  for (const z of [-1, 1]) {
    P.beam([-12, 9, 12 * z], [9, 30, 9 * z], 1.3, copper);
    P.beam([12, 9, 12 * z], [-9, 30, 9 * z], 1.3, copper);
    P.beam([-9, 30, 9 * z], [head, platform, head * z], 1.2, bronze);
  }
  P.box(25, 2.5, 17, 3, platform, 1, pal.trim);
  P.box(10.4, 9.6, 9.4, -3.1, 55, -1.4, pal.wall);
  P.pane(8.7, 4.6, -3.1, 55.6, 3.45, 0, 0x8db7b7, 1);
  P.box(12.8, 1.5, 11.1, -3.1, 60.4, -1.4, pal.roof);
  P.cyl(1.6, 2.35, 18.2, 4.2, 60, 1, bronze);
  P.beam([4.2, 67.5, 1], [15, 71, 1], 1.5, iron);
  P.beam([4.2, 60.9, 1], [15, 71, 1], .9, copper);
  P.glow(2.6, 2.4, 2.6, 15.1, 71.3, 1, 0xe5b96c, 2);
  for (const x of [5.8, 15]) P.box(.9, 5.6, .9, x, 52.8, 8.6, iron);
  P.box(10, .75, .75, 10.4, 55.3, 8.6, bronze);
}
function oreTram(P, { pal, variant }) {
  for (const z of [-9, 9]) P.box(53, 1.6, 1.55, 0, 2.4, z, iron);
  for (const x of [-22, -11, 0, 11, 22]) P.box(3, 1.8, 23, x, .9, 0, 0x785b42, timberGrain);
  for (const x of [-11, 11]) for (const z of [-9, 9]) P.cyl(4.6, 4.6, 1.45, x, 6.5, z, iron, { seg: 8, rx: Math.PI / 2 });
  P.box(34, 2.8, 17.8, 0, 9.2, 0, iron);
  // Flared ore bucket with an open top and a recessed load.
  for (const z of [-1, 1]) P.box(32, 10.9, 1.2, 0, 15.4, z * 8.8, pal.roof, { rx: z * .2 });
  for (const x of [-1, 1]) P.box(1.2, 10.9, 18.3, x * 15.8, 15.4, 0, copper, { rz: -x * .12 });
  P.box(30.6, .9, 16, 0, 15.5, 0, 0x504c48);
  for (const [x, z, r] of [[-8, -3, 4.9], [1, 2, 5.7], [9, -1, 4.4], [-8, 4, 3.3]]) {
    P.cyl(r * .37, r, 4.1, x, 17.6, z, variant % 2 ? 0x766d60 : 0x857a65, { seg: 5 });
  }
  P.box(14, 3.7, .9, 0, 15.7, 9.8, bronze);
  P.box(6.4, .65, .6, 0, 15.75, 10.35, 0x564736);
}

// Ring-built caps share vertices in silhouette; sloping gills are painted only on the underside.
function fungusCap(P, x, y, z, r, h, col, gills, n = 10) {

  const rings = [[.10, 0], [.76, -.12], [1, .06], [.85, .55], [.42, .91], [.12, 1]];
  const point = (ring, i) => {
    const a = i * Math.PI * 2 / n;
    return [x + Math.sin(a) * r * ring[0], y + h * ring[1], z + Math.cos(a) * r * ring[0]];
  };
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
    const a = point(rings[k], i), b = point(rings[k], i + 1), c = point(rings[k + 1], i + 1), d = point(rings[k + 1], i);
    const color = k < 2 ? (i % 2 ? cream : gills) : col;
    P.tri([a, b, c], color);
    P.tri([a, c, d], color);
    if (k === 3 && i % 2 === 0 && r > 7) {
      // A freckle lies on the cap facet, with its slope, instead of floating on a horizontal disk.
      const spot = (u, v) => a.map((n, j) => n + (b[j] - n) * u + (c[j] - n) * v + (j === 1 ? .10 : 0));
      const p = spot(.12, .39), q = spot(.39, .16), s = spot(.63, .21), t = spot(.47, .47), v = spot(.2, .59);
      P.tri([p, q, s], cream);
      P.tri([p, s, t], cream);
      P.tri([p, t, v], cream);
    }
  }
  for (let i = 0; i < n; i++) {
    P.tri([[x, y + h, z], point(rings.at(-1), i), point(rings.at(-1), i + 1)], col);
    P.tri([[x, y, z], point(rings[0], i + 1), point(rings[0], i)], gills);
  }
}
function capPavilion(P, { pal, snow }) {
  const bark = 0x80684d;
  P.cyl(19, 20.8, 3, 0, 1.5, 0, 0xbbaa83, { seg: 10 });
  P.cyl(3.5, 5.4, 23, 0, 14.5, 0, cream, { seg: 8 });
  for (const [x, z] of [[-12, -5], [11, -6], [-10, 8], [11, 8]]) {
    P.cyl(1.4, 1.8, 17, x, 11.5, z, bark, { seg: 6 });
    P.beam([x, 18, z], [x * .62, 27, z * .7], 1.6, cream);
  }
  for (const x of [-10.5, 10.5]) {
    P.box(4.2, 1.5, 11, x, 8, .8, pal.trim, timberGrain);
    P.box(2, 4.4, 6.5, x, 5.2, .8, bark);
  }
  fungusCap(P, 0, 24.5, 0, 24, 13, pal.roof, 0xd5b68e);
  if (snow) P.cyl(2.4, 5.1, .8, 0, 37.5, 0, 0xeee9df, { seg: 10 });
}
function hollowTree(P, { pal }) {
  const bark = 0x866046, dark = 0x503a32;
  P.cyl(14.5, 19.5, 24, 0, 12, 0, bark, { seg: 9, mat: MAT.bark });
  P.cyl(13.6, 14.5, 10, 0, 29, 0, bark, { seg: 9, mat: MAT.bark });
  P.cyl(12.4, 13.2, 1.1, 0, 34.45, 0, 0xbf9a71, { seg: 9 });
  P.cyl(8, 9, .55, 0, 35.05, 0, 0x927053, { seg: 9 });
  for (const [x, z] of [[-12, 7], [13, 6], [-8, -10], [11, -8]]) P.beam([x * .8, 10, z * .8], [x * 1.65, 1.8, z * 1.42], 3.5, bark);
  const arch = [[-6.8, 0], [6.8, 0], [6.8, 10], [4.4, 14.8], [0, 16.4], [-4.6, 14.2], [-6.8, 10]];
  P.profile(arch.map(([x, y]) => [x * 1.13, y * 1.05]), 5, 0, .9, 16.3, 0xb08b62);
  P.profile(arch, 3.5, 0, 1.2, 17.5, dark);
  P.box(10, 1.3, 4, 0, .65, 19.7, 0xb69b77);
  P.box(.7, 6.5, .8, -2.3, 5.1, 19, bronze);
  P.beam([8.5, 18, -1.5], [20.4, 34, -2], 4.4, bark);
  fungusCap(P, 18.2, 31, -2.2, 8.2, 4.75, pal.roof, cream);
  fungusCap(P, -11, 21, 3, 7.4, 4, pal.roof, cream);
  P.cyl(3.5, 3.5, 1.2, -7, 21, 13.1, pal.trim, { seg: 9, rx: Math.PI / 2 });
  P.glow(3.7, 3.5, .55, -7, 21, 13.95, 0xf2cc75, 2);
}
function lanternGrove(P, { pal, variant }) {
  const bark = 0x765c46;
  for (const x of [-18, 18]) {
    P.cyl(1.4, 2.8, 22, x, 11, -1, bark, { seg: 7 });
    P.beam([x, 16, -1], [x * .74, 24, -1], 1.5, bark);
    fungusCap(P, x, 21.7, -1, 5.4, 3.3, pal.roof, cream, 6);
    P.cyl(4.1, 5.1, 2.2, x, 1.1, -1, 0x84935c, { seg: 7 });
  }
  const nodes = [[-15, 23, -1], [-8, 19.6, -.6], [0, 18.2, 0], [8, 19.6, .5], [15, 23, -1]];
  for (let i = 1; i < nodes.length; i++) P.beam(nodes[i - 1], nodes[i], .65, bark, false);
  for (const [x, y, z] of nodes.slice(1, -1)) {
    P.box(.48, 2.8, .48, x, y - 1.3, z, bark);
    P.cyl(1.95, 2.45, 1.1, x, y - 3, z, bronze, { seg: 6 });
    P.glow(3.0, 4.3, 3.0, x, y - 5.55, z, variant % 2 ? 0xdde889 : 0xf7d172, 2);
    P.cyl(1.8, .65, 1.5, x, y - 8.1, z, bronze, { seg: 6 });
  }
  for (const x of [-9.7, 10]) P.cyl(.7, 1.55, 2.6, x, 1.3, 4.1, 0xa9ac62, { seg: 5 });
}
const organicFillers = {
  steampunk: [
    entry("gearHall", 35, 32, 70, 4, gearHall, { minSize: 1.1 }),
    entry("mooringMast", 38, 36, 73, 5, mooring, { minSize: 1.2 }),
    entry("oreTram", 54, 25, 21, 1, oreTram, { weight: 2 }),
    // (steam-kit.js: the street kit the block templates use; its foundry replaces the old one here)
    ...STEAM_KIT,
  ],
  mushroom: [
    entry("capPavilion", 50, 50, 38, 2, capPavilion, { weight: 2 }),
    entry("hollowTree", 55, 45, 36, 3, hollowTree),
    entry("lanternGrove", 49, 15, 26, 1, lanternGrove, { weight: 2 }),
  ],
};

export const FILLERS = { ...harborFillers, ...easternFillers, ...modernFillers, ...organicFillers };
// (fillers-more.js: a few more for some styles, after their own)
for (const [look, list] of Object.entries(MORE_FILLERS)) FILLERS[look] = [...FILLERS[look], ...list];

/** Weighted draw for this plot. Pass the layout's seeded RNG; an omitted RNG picks the first eligible model. */
export function fillerFor(look, { level = 1, size = 1, rnd = () => 0 } = {}) {
  if (!Object.hasOwn(FILLERS, look)) return null;
  const eligible = FILLERS[look].filter(f => !f.templateOnly && level >= f.minLevel && size >= f.minSize);
  if (!eligible.length) return null;
  let roll = rnd() * eligible.reduce((n, f) => n + f.weight, 0);
  for (const f of eligible) {
    roll -= f.weight;
    if (roll < 0) return f;
  }
  return eligible.at(-1);
}

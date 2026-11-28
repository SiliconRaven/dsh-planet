/**
 * One shore chord in mm. X runs between the endpoints, +Z is land, Y=0 is water.
 * ctx.top is the local crest height. Give successive chords their index as ctx.variant
 * (or pass a seeded ctx.rnd) to distribute lamps, pines and steps around the island.
 * For joined natural banks, startTurn/endTurn are the signed changes of heading
 * atan2(dz,dx) at the endpoints, in radians. Both sides use the same turn.
 */
export const COAST_OF_LOOK = {
  cyberpunk: "seawall", research: "seawall", outpost: "seawall",
  chinese: "embankment", medieval: "embankment", wafu: "rocks",
  nordic: "pier", cottage: "beach", mediterranean: "beach",
  steampunk: "ironDock", mushroom: "moss",
};

const shoreDetail = { hull: false };
const clampShore = (v, a, b) => Math.min(b, Math.max(a, v));

// A continuous strip, including both end faces. The section runs from the seaward toe
// along the bottom, up the back, then down the visible face. Each sample is [Z,Y].
function shoreStrip(P, sections, colors, ctx = {}) {
  const halfAngle = turn => Number.isFinite(turn) ? clampShore(turn / 2, -Math.PI / 4, Math.PI / 4) : 0;
  const start = Math.tan(halfAngle(ctx.startTurn)), end = -Math.tan(halfAngle(ctx.endTurn));
  const first = sections[0][0], length = sections.at(-1)[0] - first;
  const vertex = ([x, ring], i) => {
    const [z,y] = ring[i], t = (x - first) / length;
    return [x + z * (start + (end - start) * t), y, z];
  };
  const n = sections[0][1].length;
  for (let k = 1; k < sections.length; k++) {
    const left = sections[k - 1], right = sections[k];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = vertex(left, i), b = vertex(right, i);
      const c = vertex(right, j), d = vertex(left, j);
      P.tri([a, b, c], colors[i]);
      P.tri([a, c, d], colors[i]);
    }
  }
  const left = sections[0], right = sections[sections.length - 1];
  for (let i = 1; i < n - 1; i++) {
    P.tri([vertex(left, 0), vertex(left, i), vertex(left, i + 1)], colors[0]);
    P.tri([vertex(right, 0), vertex(right, i + 1), vertex(right, i)], colors[0]);
  }
}

function shoreBays(length, pitch, visit) {
  const count = Math.max(1, Math.round(length / pitch)), width = length / count;
  for (let i = 0; i < count; i++) visit(-length / 2 + (i + .5) * width, width, i);
}
function shorePiece(build) {
  return {
    segment(P, ctx = {}, length) {
      const top = ctx.top ?? 12;
      if (!Number.isFinite(length) || !Number.isFinite(top) || length <= 0 || top <= 0) return;
      const variant = Math.abs(Math.trunc(ctx.variant ?? (ctx.rnd ? ctx.rnd() * 65536 : 1)));
      build(P, ctx, length, top, variant);
    }
  };
}

function seaWall(P, ctx, length, top, variant) {
  const lip = Math.min(1.4, top * .15), crest = top - lip;
  const section = [[0, 0], [5.8, 0], [5.8, crest], [1.15, crest], [.34, crest * .35]];
  shoreStrip(P, [[-length / 2, section], [length / 2, section]], [0x8b999c, 0x9eaaa9, 0xbdc3bd, 0xaab4b1, 0x7f9092]);
  P.box(length, lip, 6.2, 0, top - lip / 2, 2.8, 0xc3cac2, shoreDetail);
  const steel = ctx.look === "research" ? 0x668398 : 0x586774;
  for (const y of [top + 2.5, top + 5.9]) P.box(length, .55, .62, 0, y, .2, steel, shoreDetail);
  shoreBays(length, 12, (x, width, i) => {
    const post = Math.min(.86, width * .65);
    P.box(post, 6.2, .92, x, top + 3.1, .2, steel, shoreDetail);
    if (width > 4 && (i + variant) % 2 === 0) {
      for (const y of [crest * .45, crest * .77]) {
        const z = .34 + .81 * ((y / crest - .35) / .65);
        P.pane(.72, .72, x, y, z - .12, Math.PI, 0x758185, 0);
      }
    }
  });
  shoreBays(length, 42, (x, width, i) => {
    if (width < 9 || (variant + i) % 4) return;
    const accent = ctx.look === "cyberpunk" ? (ctx.pal?.accent ?? 0x66cfdb) : ctx.look === "outpost" ? 0xeac17e : 0xc8ece7;
    P.cyl(1, 1.5, 2.2, x, top + 1.1, 2.8, steel, { seg: 6 });
    P.box(.84, 10.3, .84, x, top + 7.25, 2.8, steel);
    P.box(.94, .9, 3.3, x, top + 12.45, 1.6, steel);
    P.box(2.4, .8, 2, x, top + 12.15, .3, 0x424e5c);
    P.glow(1.9, .52, 1.6, x, top + 11.63, .3, accent, 4);
  });
}

const ashlar = [0x989891, 0xaea99c, 0x939892, 0xa6a499, 0xb1ab9f];
function stoneEmbankment(P, ctx, length, top, variant) {
  const cap = Math.min(1.45, top * .16), body = top - cap;
  P.box(length, body, 5.1, 0, body / 2, 2.65, 0x727a76, shoreDetail);
  const rows = clampShore(Math.round(body / 4.2), 1, 6), dy = body / rows;
  const count = Math.max(1, Math.round(length / 8.7)), pitch = length / count;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 ? -.5 : 0, n = count + (row % 2);
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, (i + offset) * pitch), hi = Math.min(length, (i + 1 + offset) * pitch);
      const gap = Math.min(.34, (hi - lo) * .06, dy * .12), x = -length / 2 + lo + gap / 2;
      const w = hi - lo - gap, y = row * dy + gap / 2, h = dy - gap;
      const chip = Math.min(.67, w * .13, h * .17), color = ashlar[(variant + i + row * 3) % ashlar.length];
      const face = [[x, y, 0], [x, y + h - chip, 0], [x + chip, y + h, 0], [x + w, y + h, 0], [x + w, y, 0]];
      for (let j = 1; j < 4; j++) P.tri([face[0], face[j], face[j + 1]], color);
    }
  }
  P.box(length, cap, 5.8, 0, top - cap / 2, 2.42, 0xc0b9ab, shoreDetail);
  shoreBays(length, 13, (x, w) => {
    if (w > 6) P.box(.34, .16, 5.4, x + w * .28, top - .05, 2.4, 0x98978b, shoreDetail);
  });
  if (ctx.biome !== "jiangnan" || ctx.look !== "chinese" || length < 14 || variant % 4) return;
  const n = clampShore(Math.round(top / 3.1), 3, 8), tread = 1.65;
  const width = Math.min(12, length * .48), x = length * .12;
  for (let i = 0; i < n; i++) {
    const h = top * (i + 1) / n;
    P.box(width, h, tread + .05, x, h / 2, -(n - i - .5) * tread, ashlar[(i + 2) % ashlar.length], shoreDetail);
  }
}

const shoreBanks = {
  rocks: [0x737c7a, 0x828b80, 0x8e9984, 0x989f92, 0x838581, 0x697374],
  moss: [0x637761, 0x7b8e69, 0x8ca96b, 0x96ad72, 0x849677, 0x687d70],
  beach: [0xbca575, 0xdac694, 0xe7d6ad, 0xe5d3aa, 0xdac79b, 0xc7b186],
};
function naturalBank(P, kind, length, top, variant, ctx) {
  const beach = kind === "beach", span = beach ? clampShore(top * 1.65, 11, 32) : clampShore(top * .84, 7, 18);
  const n = Math.max(1, Math.ceil(length / 11.5)), sections = [];
  for (let i = 0; i <= n; i++) {
    const wave = i === 0 || i === n ? 0 : Math.sin(i * 2.6 + variant % 19);
    sections.push([-length / 2 + i * length / n, [
      [-span * .65 + wave * .9, 0], [5.5, 0], [5.5, top], [2.7 + wave * 1.05, top],
      [-span * .08 + wave * 1.7, top * (.67 + wave * .09)],
      [-span * .47 + wave * .89, top * (.21 + wave * .06)],
    ]]);
  }
  shoreStrip(P, sections, shoreBanks[kind], ctx);
  return span;
}

// Three uneven rings make a broad, worn boulder. A mossy stone changes from slate
// to green part-way up its shoulders, so the moss follows its particular silhouette.
function shoreStone(P, x, baseY, z, rx, h, rz, seed, colors) {
  const n = 7, points = [[], [], []], skew = (seed % 3 - 1) * .09;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n + (seed % 7) * .13, dx = Math.cos(a) * rx;
    const dz = Math.sin(a) * rz, r = .93 + .065 * Math.sin(i * 5 + seed % 23);
    points[0].push([x + dx * r * .79, baseY, z + dz * r * .84]);
    points[1].push([x + dx * r, baseY + h * (.48 + .10 * Math.sin(i * 3 + seed % 19)), z + dz * r]);
    points[2].push([x + rx * skew + dx * r * .62, baseY + h * (.84 + .04 * Math.sin(i + seed % 13)), z + dz * r * .59]);
  }
  const summit = [x + rx * skew, baseY + h, z + rz * .09];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let k = 0; k < 2; k++) {
      const [a, b, c, d] = [points[k][i], points[k + 1][i], points[k + 1][j], points[k][j]];
      const tone = colors[k * 2 + ((seed + i) % 3 === 0 ? 1 : 0)];
      P.tri([a, b, c], tone);
      P.tri([a, c, d], tone);
    }
    P.tri([points[2][i], summit, points[2][j]], colors[4]);
  }
}
const slateColors = [0x626f71, 0x74807f, 0x909997, 0x85908d, 0xa7aea3];
const mossColors = [0x66726b, 0x768075, 0x819857, 0x8ca362, 0xa1b875];
const reefColors = [0x787f78, 0x81877d, 0x999d90, 0x8b9084, 0xabb09e];

function naturalShore(kind) {
  return (P, ctx, length, top, variant) => {
    const span = naturalBank(P, kind, length, top, variant, ctx);
    const beach = kind === "beach", moss = kind === "moss";
    shoreBays(length, beach ? 28 : 11.5, (x, width, i) => {
      const seed = (variant % 997 + i * 17), v = seed % 5;
      if (beach && (seed % 4 || width < 4)) return;
      const drift = Math.sin(seed * .67 + .8), rx = Math.min(width * (.43 + .045 * drift), beach ? 4.6 : 7.3);
      const h = Math.min(rx * (beach ? .75 : moss ? 1.16 : 1.44), top * (.48 + v * .06));
      const z = -span * (beach ? .62 : .52 + drift * .105);
      const stoneX = x + width * .027 * drift;
      shoreStone(P, stoneX, 0, z, rx, h, Math.min(span * .45, rx * .84), seed, beach ? reefColors : moss ? mossColors : slateColors);
      if (!beach && width >= 5.5) {
        const r = Math.min(width * (.37 - .045 * drift), 6.5);
        const y = top * (.29 + .12 * drift), z = -span * (.22 - drift * .10);
        shoreStone(P, x + width * .075 * drift, y, z, r, Math.min(r * 1.48, top * .53), r * .89, seed + 7, moss ? mossColors : slateColors);
      }
      if (beach && width > 11) {
        shoreStone(P, x + rx * 1.09, 0, -span * .66, rx * .41, h * .65, rx * .37, seed + 3, reefColors);
      }
    });
    if (moss) shoreBays(length, 42, (x, w, i) => {
      if (w < 9 || (variant + i) % 4) return;
      for (const [dx, z, s] of [[-.9, 3.3, 1], [1.1, 3.7, .66]]) {
        P.cyl(.29 * s, .47 * s, 1.4 * s, x + dx, top + .7 * s, z, 0xe1cbaa, { seg: 6 });
        P.cyl(.37 * s, 1.35 * s, .84 * s, x + dx, top + 1.7 * s, z, 0xb97d58, { seg: 7 });
      }
    });
    if (kind !== "rocks") return;
    shoreBays(length, 47, (x, width, i) => {
      if (width < 12 || (variant + i) % 7) return;
      // Sea winds push both foliage pads inland. Keep the trunk and the rock bank visible.
      P.beam([x, top - .15, 3.5], [x + .65, top + 5.4, 3.9], .95, 0x705e48, false);
      P.beam([x + .6, top + 4.8, 3.85], [x + 2.1, top + 7.4, 4], .65, 0x705e48, false);
      P.cyl(.4, 3.25, 3.1, x - .45, top + 5.9, 3.9, 0x52775e, { seg: 7 });
      P.cyl(.12, 2.75, 3.5, x + 1.95, top + 7.8, 4, 0x678965, { seg: 7 });
    });
  };
}

function timberPier(P, ctx, length, top, variant) {
  const th = Math.min(1.05, top * .22), girder = Math.min(1.8, top * .23);
  const deck = top - th, wood = [0xb18a62, 0xbc9569, 0xa8815a, 0xb79368];
  for (const z of [0, 6.7]) P.box(length, girder, 1.1, 0, deck - girder / 2, z, 0x86654b, shoreDetail);
  // A dark sub-deck is visible through the narrow joints between the top boards.
  P.box(length, th * .65, 8.4, 0, deck + th * .32, 3.35, 0x7b6049, shoreDetail);
  shoreBays(length, 3.6, (x, w, i) => P.box(w * .962, th, 8.7, x, top - th / 2, 3.35, wood[(variant + i) % wood.length], shoreDetail));
  shoreBays(length, 14, (x, w) => {
    const r = Math.min(1.15, w * .28);
    for (const z of [.3, 6.5]) P.cyl(r, r * .89, deck, x, deck / 2, z, 0x84684e, { seg: 6 });
    if (w > 7 && top > 4) {
      P.beam([x - w * .43, deck - girder * .65, .38], [x, deck * .4, .38], .8, 0x94724e, false);
      P.beam([x, deck * .4, .38], [x + w * .43, deck - girder * .65, .38], .8, 0x94724e, false);
    }
  });
  shoreBays(length, 38, (x, w, i) => {
    if (w < 8 || (variant + i) % 3) return;
    P.cyl(1.3, 1.15, 2.7, x, top + 1.35, .48, 0x765a45, { seg: 7 });
    P.cyl(1.55, 1.3, .55, x, top + 2.9, .48, 0x62635e, { seg: 7 });
  });
}

function ironQuay(P, ctx, length, top, variant) {
  const cap = Math.min(1.55, top * .14), body = top - cap;
  P.box(length, body, 5.7, 0, body / 2, 2.85, 0x785c4e, shoreDetail);
  P.box(length, cap, 7, 0, top - cap / 2, 2.6, 0x68716c, shoreDetail);
  const shades = [0x8e6b55, 0x94735d, 0x846b59, 0x957560];
  shoreBays(length, 11.8, (x, w, i) => {
    const color = shades[(variant + i) % shades.length], plateW = w * .95;
    P.box(plateW, body * .92, .6, x, body * .5, -.21, color, shoreDetail);
    // Domed rivet heads are six facets facing the sea, stamped into the visible plate.
    const r = Math.min(.63, w * .055, body * .09);
    for (const s of [-1, 1]) for (const y of [body * .17, body * .83]) {
      const xx = x + s * plateW * .36;
      for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3, b = (j + 1) * Math.PI / 3;
        P.tri([[xx + r * Math.cos(a), y + r * Math.sin(a), -.53], [xx, y, -.85], [xx + r * Math.cos(b), y + r * Math.sin(b), -.53]], 0xc2a174);
      }
    }
    if (w > 5 && (variant + i) % 3 === 1) {
      P.box(.75, body * .91, .38, x, body * .5, -.56, 0x5e6058, shoreDetail);
    }
  });
  shoreBays(length, 38, (x, w, i) => {
    if (w < 9 || (variant + i) % 3) return;
    P.cyl(1.65, 2.1, 1.15, x, top + .575, .45, 0x615950, { seg: 8 });
    P.cyl(1.05, 1.4, 2.55, x, top + 2.1, .45, 0x72766c, { seg: 8 });
    P.box(3.95, .83, 1.95, x, top + 3.6, .45, 0xb29163);
  });
}

export const COAST = {
  seawall: shorePiece(seaWall), embankment: shorePiece(stoneEmbankment),
  rocks: shorePiece(naturalShore("rocks")), pier: shorePiece(timberPier),
  beach: shorePiece(naturalShore("beach")), ironDock: shorePiece(ironQuay),
  moss: shorePiece(naturalShore("moss")),
};

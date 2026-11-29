/**
 * Infrastructure in each house style (docs/M3b-world.md §13). An island's level unlocks the same kinds
 * of things whatever its style — a landmark at level 3, market stalls and a fountain at level 4, a
 * tower at 5 and 6, street lamps — but each style builds them in its own look, so developing an island
 * never breaks its style (a Chinese village gets a pavilion and pagodas, not a windmill and a clock
 * tower). A style lists only what it builds differently; the rest is the default (props.js).
 *
 *   INFRA[look][kind](kit, S, ctx) → result | undefined
 *     kind     campfire (level 1) · well, pen (2) · windmill (the level-3 landmark), lamp (3, along the
 *              paths), garden (3) · stall, fountain (4, the plaza's middle) · clockTower, lighthouse (5;
 *              the lighthouse on the coast or on its own islet, its lamp `light`) · tallTower, crane (6,
 *              the crane at the shore by the dock)
 *     ctx      { rnd, pal, roofC, accent, low, snow, seed, p (the prop: x, z, yaw, w, d, …), reach (crane:
 *              how far out over the water) }. low: build the overview model (tall kinds only; a few
 *              hundred triangles). snow: the island is snowy (roofs white, as its houses').
 *     result   { tall?: true (has an overview model too: called again with low), light?: [x, y, z]
 *              (a lamp: glows at night), hub?: [x, y, z] (windmill sails turn here), flagY?: number
 *              (fountain: where the flag stands), movers?: [{ type, x, y, z, yaw?, … }] (moving parts,
 *              MOVER_PARTS types, prop-local) }
 *     Footprints stay those of the default kind (layout keeps their circles): windmill 0.02, clockTower
 *     0.02, tallTower 0.025, stall 0.017, well 0.014, pen 0.032, campfire 0.022, fountain 0.021, crane
 *     0.011, lamp 0.004, lighthouse 0.016 (on an islet: fits one of radius ~0.03) (planet units).
 *
 *   EXTRA_MODELS[kind] — extras that come with a style (a new kind needs only an entry here and its id
 *   in shared/styles.js EXTRAS): { rad, rhoF?: [from, to] (fraction of the coast), tall?: true,
 *   ground?: "stone" | "dirt", build(kit, S, ctx) → result (as above), low?(kit, S, ctx) }.
 */
import { campfire, clockTower, crane, fountain, garden, lamp, lighthouse, pen, stall, tallTower, well, windmill } from "./props.js";
import { lanternPost, pagoda, pavilion } from "./guofeng.js";

import { landmarkKit } from "./house-parts.js";
import { cyberStreets, holoTower, neonSigns } from "./cyberpunk.js";
import { medievalStreets, standards, watchTurret } from "./medieval.js";
import { researchStreets, radioDish, turbine, weatherMast } from "./research.js";
import { mediterraneanInfra } from "./infra-mediterranean.js";
import { mushroomInfra } from "./infra-mushroom.js";
import { steampunkInfra } from "./infra-steampunk.js";
import { villageKit } from "./village-kit.js";
import { cottageStreets } from "./cottage.js";
import { wafuStreets } from "./wafu.js";
import { nordicStreets } from "./nordic.js";
import { chineseStreets } from "./guofeng-streets.js";

const builder = fn => (kit, S, c) => fn(landmarkKit(kit), S, c);
const builders = models => Object.fromEntries(Object.entries(models).map(([kind, fn]) => [kind, builder(fn)]));
/** the village styles' models (village-kit.js: the landmark kit with outlines and roofs); null stays null */
const village = models => Object.fromEntries(Object.entries(models).map(([kind, fn]) => [kind, fn && ((kit, S, c) => fn(villageKit(kit), S, c))]));

const DEFAULT = {
  campfire: (kit, S, c) => ({ light: campfire(kit, c.rnd) }),
  well: (kit, S) => { well(kit, S); },
  pen: (kit, S, c) => { pen(kit, c.rnd, S); },
  garden: (kit, S, c) => { garden(kit, c.rnd, S, c.p.w, c.p.d); },
  lamp: (kit, S) => ({ light: lamp(kit, S) }),
  stall: (kit, S, c) => { stall(kit, c.rnd, S, c.accent); },
  fountain: (kit, S) => ({ flagY: fountain(kit, S)[1] }),
  windmill: (kit, S, c) => {
    if (c.low) { windmill(kit, c.rnd, S, c.roofC); return { tall: true }; }
    return { tall: true, hub: windmill(kit, c.rnd, S, c.roofC, false) };
  },
  clockTower: (kit, S, c) => { clockTower(kit, S, c.roofC); return { tall: true }; },
  tallTower: (kit, S, c) => { tallTower(kit, S, c.roofC); return { tall: true }; },
  crane: (kit, S, c) => { crane(kit, S, c.low ? 0.05 : c.reach); return { tall: true }; },
  lighthouse: (kit, S) => ({ tall: true, light: lighthouse(kit, S) }),
};

// Industrial utilities are bolted to common concrete skids. The paired bars are painted on their outward faces.
const concrete = 0x979ba2, steel = 0x58616a, darkSteel = 0x343e48, safety = 0xe5b746;

/** Clean architectural dark-steel modern streetlamp (warm-white LED, no neon). */
const modernLamp = builder((P, S) => {
  const H = S.person * 1680;
  P.cyl(2.2, 2.7, 2.2, 0, 1.1, 0, darkSteel, 8);
  P.cyl(0.95, 1.35, H, 0, H / 2 + 1.4, 0, darkSteel, 8);
  P.box(1.3, 1.1, 6.2, 0, H + 0.8, 2.4, steel);
  P.box(3.4, 1.0, 5.2, 0, H + 0.5, 4.8, darkSteel);
  P.light(2.6, 0.55, 4.0, 0, H - 0.15, 4.8, 0xfff1d6, 2);
  return { light: [0, (H - 0.15) * 0.001, 0.0048] };
});
function stripes(P, x, y, z, w, h, n = 5) {
  P.box(w, h, .8, x, y, z, darkSteel);
  for (let i = 0; i < n; i++) P.box(w / (n * 1.95), h * .94, .30, x + w * ((i + .5) / n - .5), y, z + .51, safety, { rz: -.26 });
}
const outpostStreets = {
  campfire(P, S, c) {
    P.box(26, 2, 17, 0, 1, 0, concrete);
    P.cyl(7, 6.6, 11, 0, 7.4, 0, steel, 10);
    P.cyl(7.5, 7.5, 1.4, 0, 13.2, 0, darkSteel, 10);
    P.flame(-1.9, 13.8, .6, 2.75, 9.7, 0xdb8542, -1.5);
    P.flame(1.35, 13.8, -.6, 3.1, 12.2, 0xf0aa54, 1.4);
    for (const x of [-14, 14]) {
      P.box(5.4, 4.8, 9.5, x, 2.4, 0, steel);
      P.box(5.7, 1, 10, x, 5, 0, safety);
    }
    return { light: [0, .014, 0] };
  },
  well(P, S, c) {
    P.box(18, 2, 15, 0, 1, 0, concrete);
    P.cyl(5.4, 5.7, 14, -2, 9, -1, steel, 10);
    for (const y of [5, 13.2, 16]) P.cyl(5.9, 5.9, 1.1, -2, y, -1, y === 13.2 ? safety : darkSteel, 10);
    P.box(5.1, 7.4, 6, 5.9, 5.5, 2.6, c.pal.wall);
    stripes(P, 5.9, 6, 5.65, 4.5, 1.8, 3);
    P.beam([-2, 17, -1], [5.5, 17, -1], 1.6, darkSteel);
    P.beam([5.5, 17, -1], [5.5, 8.6, -1], 1.6, darkSteel);
  },
  pen(P, S, c) {
    P.box(45, 1.5, 28, 0, .75, 0, concrete);
    for (const x of [-21, 21]) for (const z of [-12, 12]) P.box(1.6, 8, 1.6, x, 4, z, safety);
    for (const y of [3.8, 7.2]) {
      P.box(43, .7, .7, 0, y, -12, steel);
      for (const x of [-21, 21]) P.box(.7, .7, 24, x, y, 0, steel);
    }
    for (const [x, z] of [[-12, 1], [-3, 1], [8, -4], [8, 5]]) {
      P.cyl(3.45, 3.45, 8.3, x, 5.1, z, c.roofC, 8);
      P.cyl(3.61, 3.61, 1.5, x, 6.9, z, safety, 8);
    }
  },
  garden(P, S, c) {
    const w = c.p.w * 1000, d = c.p.d * 1000;
    for (let i = 0; i < 3; i++) {
      const x = w * (i - 1) * .30;
      P.box(w * .274, 4, d * .82, x, 2, 0, steel);
      for (let j = 0; j < 5; j++) P.orb(2.8, 2.3, 2.4, x, 4.7, d * (j - 2) * .15, 0x698e68, { segments: 6, rows: 3 });
      P.box(.8, 1.1, d * .85, x + w * .115, 4.3, 0, safety);
    }
  },
  windmill: (P, S, c) => turbine(P, S, c, true),
  lamp(P, S, c) {
    const H = S.person * 1640;
    P.box(5, 3.4, 5, 0, 1.7, 0, concrete);
    P.box(1.9, H, 1.9, 0, H / 2 + 2, 0, steel);
    P.box(8, 1.3, 2.3, 0, H, 0, safety);
    for (const x of [-2.7, 2.7]) {
      P.box(4.3, 3.1, 3.6, x, H + 1, 1.5, darkSteel, { rx: .21 });
      P.light(3.5, 2.3, .55, x, H + .6, 3.4, 0xbacfc9, 4, { rx: .21 });
    }
    return { light: [0, H * .001, .0034] };
  },
  stall(P, S, c) {
    P.box(24, 2, 17, 0, 1, 0, concrete);
    P.box(23, 14, 15, 0, 9, 0, c.pal.wall);
    for (const x of [-10.9, 10.9]) for (const z of [-7.2, 7.2]) P.box(1.45, 15, 1.45, x, 9, z, steel);
    P.box(19, 8, 1, 0, 10, 7.7, darkSteel);
    P.box(20, 1.2, 5, 0, 6.1, 8.4, steel);
    P.box(20, 1.15, 6, 0, 14.5, 9, c.roofC, { rx: .18 });
    stripes(P, 0, 15.2, 7.5, 18, 1.4, 7);
    for (const x of [-6, -.8, 4.5]) {
      P.box(3.2, 2.5, 2.6, x, 8, 8.8, 0x9d8a63);
      P.box(.55, 2.6, 2.8, x, 8, 8.8, darkSteel);
    }
  },
  fountain(P, S, c) {
    P.cyl(14.5, 18.7, 4, 0, 2, 0, concrete, 8);
    P.cyl(8.7, 11, 3, 0, 5.5, 0, steel, 8);
    P.box(10, 13, 9, 0, 13, 0, c.pal.wall);
    stripes(P, 0, 15, 4.6, 9, 2.3, 4);
    for (const x of [-8.2, 8.2]) {
      P.beam([x, 5, -1], [x, 12, -1], 1.6, steel);
      P.beam([x, 12, -1], [0, 12, -1], 1.6, steel);
    }
    P.cyl(3.8, 4.4, 3.5, 0, 21, 0, darkSteel, 10);
    P.light(3.6, 3.2, 3.6, 0, 24, 0, 0xe3ae55);
    return { flagY: .0256, light: [0, .024, 0] };
  },
  clockTower(P, S, c) {
    const H = S.person * 2810;
    P.box(18, 4, 16, 0, 2, 0, concrete);
    P.box(10.5, H * .71, 11, 0, H * .355 + 2, 0, steel);
    P.box(22, 3.2, 17, 0, H * .71, 0, safety);
    P.box(22.6, H * .18, 17.2, 0, H * .81, 0, c.pal.wall);
    P.box(26, 2.5, 20, 0, H * .91, 0, darkSteel);
    P.cyl(.55, .85, H * .15, 7, H * .98, -4, steel, 6);
    if (!c.low) {
      for (const s of [-1, 1]) {
        P.pane(20, H * .105, 0, H * .82, s * 8.8, 0x8faeb7, 1, s < 0 ? Math.PI : 0);
        P.pane(12.6, H * .10, s * 11.5, H * .82, 0, 0x86a6b3, 1, s * Math.PI / 2);
      }
      for (let y = 10; y < H * .70; y += 7.5) P.box(4, .7, 1.1, 0, y, 5.9, safety);
      P.light(1.6, 1.6, 1.6, 7, H * 1.055, -4, 0xe58650);
    }
    return { tall: true };
  },
  tallTower(P, S, c) {
    const H = S.person * 4090;
    P.box(34, 3, 23, 0, 1.5, 0, concrete);
    for (const [x, h, r] of [[-6, H, 6.1], [8, H * .68, 4.2]]) {
      P.cyl(r * .89, r, h, x, h / 2 + 2, -1, steel, c.low ? 8 : 12);
      for (const f of [.30, .61, .91]) P.cyl(r * 1.23, r * 1.15, 2.0, x, f * h, -1, safety, 8);
      P.cyl(r * .62, r * .85, 4, x, h + 3.8, -1, darkSteel, 8);
      if (!c.low) for (const s of [-1, 1]) P.cyl(.57, .57, h * .78, x + s * r * .82, h * .48, r * .51, 0xb3b6ae, 6);
    }
    P.box(17, 2.2, 4.8, 1, H * .60, 1, steel);
    if (!c.low) {
      P.beam([-6, H * .83, -1], [8, H * .83, -1], 1.9, steel);
      P.beam([8, H * .83, -1], [8, H * .68, -1], 1.9, steel);
      stripes(P, 0, 3.1, 11.3, 28, 2, 8);
    }
    return { tall: true };
  },
  lighthouse(P, S, c) {
    const H = S.person * 2140;
    P.box(18, 3, 17, 0, 1.5, 0, concrete);
    for (const x of [-5.7, 5.7]) for (const z of [-5.2, 5.2]) P.beam([x, 3, z], [x * .64, H * .8, z * .64], 1.65, steel);
    for (let j = 0; j < (c.low ? 2 : 5); j++) {
      const n = c.low ? 2 : 5, lo = 3 + j * (H * .8 - 3) / n, hi = lo + (H * .8 - 3) / n;
      const a = 5.7 * (1 - .36 * lo / (H * .8)), b = 5.7 * (1 - .36 * hi / (H * .8));
      for (const side of [-1, 1]) P.beam([-a, lo, side * a * .92], [b, hi, side * b * .92], 1.02, j % 2 ? steel : safety);
    }
    P.box(14, 2.3, 13, 0, H * .8, 0, darkSteel);
    P.cyl(4.3, 5.3, 3.5, 0, H * .8 + 2.4, 0, safety, 8);
    const ly = H * .8 + 8.2;
    P.light(6.9, 7.8, 6.9, 0, ly, 0, 0xe2b472);
    for (const s of [-1, 1]) P.box(.85, 9.1, .85, s * 3.7, ly, s * 3.7, steel);
    P.cyl(6.4, 5.8, 2.1, 0, ly + 4.9, 0, darkSteel, 8);
    if (!c.low) {
      P.box(8.0, 9.4, 5.1, 0, 7.7, 0, c.pal.wall);
      stripes(P, 0, 9, 2.7, 7, 1.4, 3);
    }
    return { tall: true, light: [0, ly * .001, 0] };
  },
  crane(P, S, c) {
    // A dockside cantilever shares the gantry's base allocation; its long side is over open water.
    const H = S.person * 2210, r = c.reach * 1000;
    P.box(15, 3.2, 14, 0, 1.6, 0, concrete);
    for (const x of [-5.1, 5.1]) {
      P.beam([x, 3, -4], [x * .65, H, -2], 2.4, steel);
      P.beam([x, 3, 4], [x * .65, H, -2], 1.5, safety);
    }
    P.box(9, 3.1, r + 12, 0, H, r * .5 - 4, safety);
    P.box(8.6, 7, 8.5, 0, H - 4.6, -8, darkSteel);
    P.beam([0, H * .61, 0], [0, H, r * .43], 2.1, steel);
    P.beam([0, H - 1, r * .89], [0, H * .46, r * .89], .57, darkSteel);
    P.box(7, 5.6, 5, 0, H * .46 - 2.8, r * .89, c.pal.wall);
    if (!c.low) stripes(P, 0, H * .46 - 2.3, r * .89 + 2.6, 5.7, 1.5, 3);
    return { tall: true };
  }
};

/** look → the kinds it builds its own way */
export const INFRA = {
  cyberpunk: builders(cyberStreets),
  medieval: builders(medievalStreets),
  research: builders(researchStreets),
  outpost: builders(outpostStreets),
  // (infra-*.js: every kind in the style's own look)
  mediterranean: mediterraneanInfra,
  steampunk: steampunkInfra,
  mushroom: mushroomInfra,
  cottage: village(cottageStreets),
  wafu: village(wafuStreets),
  nordic: village(nordicStreets),
  chinese: {
    ...village(chineseStreets),
    windmill: (kit, S, c) => { pavilion(kit, S, c.roofC, { k: 0.75, low: c.low }); return { tall: true }; },
    stall: (kit, S, c) => { stall(kit, c.rnd, S, c.roofC); },
    lamp: (kit, S) => ({ light: lanternPost(kit, S) }),
    clockTower: (kit, S, c) => { pagoda(kit, S, c.roofC, 5, { k: 0.75, low: c.low }); return { tall: true }; },
    tallTower: (kit, S, c) => { pagoda(kit, S, c.roofC, 7, { k: 0.9, low: c.low }); return { tall: true }; },
    // (a small pagoda with a lamp in its top storey keeps the coast's light)
    lighthouse: (kit, S, c) => ({ tall: true, light: pagoda(kit, S, c.roofC, 5, { k: 0.62, low: c.low }).light }),
  },
};

/** Style-specific extras use the same footprint and placement in both levels of detail. */
export const EXTRA_MODELS = {
  neonSigns: { rad: 0.016, rhoF: [0.4, 0.8], ground: "stone", build: builder(neonSigns) },
  holoTower: { rad: 0.022, rhoF: [0.45, 0.85], tall: true, ground: "stone", build: builder(holoTower), low: builder(holoTower) },
  castleTower: { rad: 0.026, rhoF: [0.5, 0.86], tall: true, ground: "stone", build: builder(watchTurret), low: builder(watchTurret) },
  bannerPoles: { rad: 0.014, rhoF: [0.35, 0.75], build: builder(standards) },
  radarDish: { rad: 0.022, rhoF: [0.5, 0.88], tall: true, ground: "stone", build: builder(radioDish), low: builder(radioDish) },
  weatherStation: { rad: 0.014, rhoF: [0.45, 0.85], tall: true, build: builder(weatherMast), low: builder(weatherMast) },
};

/**
 * A style that says it has no `kind` at all (INFRA[look][kind] === null): the planner does not place
 * one (a cyberpunk city grows no sheep pen). Missing from the table is not the same: that still falls
 * back to the default model until the style has its own.
 */
export function infraNone(look, kind) {
  const t = INFRA[look];
  return !!t && Object.hasOwn(t, kind) && t[kind] === null;
}

/** The builder of `kind` in style `look` (falls back to the default). */
export function infraFor(look, kind) {
  if (kind === "lamp" && look === "modern") return modernLamp;
  return INFRA[look]?.[kind] ?? DEFAULT[kind] ?? null;
}

/**
 * Planner 2.0 Scene Vignettes (micro-clusters): coordinated street-edge & corner prop groups
 * that give each zone lived-in scale while obeying strict triangle budgets (~110–170 tris each)
 * and never blocking building doors or walkable street carriageways.
 *
 * Shared between island mode (islands.js / build.js) and continent regions (region.js).
 */
import { MAT } from "./geo.js";
import { LIT_STRIP } from "./guofeng.js";
import { hashString, yawOf } from "./util.js";
import { roadTierOf } from "./zoning.js";

const detail = { hull: false };

/**
 * Canonical vignette definitions exported for Planner 2.0 and #32 recipes.
 * Each entry: { id, style, zones, minLevel, rad, items: [{ kind, dx, dz, dyaw }] }
 * Coordinates of items are vignette-local in planet units (front +Z toward street).
 */
export const VIGNETTE_DEFS = Object.freeze([
  // ---------------------------------------------------------------- cyberpunk (3)
  Object.freeze({
    id: "night_market",
    style: "cyberpunk",
    zones: Object.freeze(["commercial", "waterfront"]),
    minLevel: 2,
    rad: 0.022,
    items: Object.freeze([
      { kind: "stall", dx: 0, dz: -0.004, dyaw: 0 },
      { kind: "neon_sign", dx: 0.011, dz: -0.004, dyaw: 0 },
      { kind: "vending", dx: -0.012, dz: -0.004, dyaw: 0 },
      { kind: "stool", dx: -0.004, dz: 0.005, dyaw: 0 },
      { kind: "stool", dx: 0.004, dz: 0.005, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "transit_shelter",
    style: "cyberpunk",
    zones: Object.freeze(["core", "commercial"]),
    minLevel: 3,
    rad: 0.023,
    items: Object.freeze([
      { kind: "shelter", dx: 0, dz: -0.004, dyaw: 0 },
      { kind: "ad_board", dx: -0.011, dz: -0.003, dyaw: 0 },
      { kind: "bench", dx: 0.003, dz: -0.001, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "neon_plaza",
    style: "cyberpunk",
    zones: Object.freeze(["core", "green", "commercial"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "holo_pillar", dx: 0, dz: -0.002, dyaw: 0 },
      { kind: "bench", dx: -0.010, dz: 0.004, dyaw: 0.35 },
      { kind: "bench", dx: 0.010, dz: 0.004, dyaw: -0.35 },
      { kind: "planter", dx: 0, dz: -0.009, dyaw: 0 },
    ]),
  }),

  // ---------------------------------------------------------------- cottage (3)
  Object.freeze({
    id: "cafe_terrace",
    style: "cottage",
    zones: Object.freeze(["commercial", "core"]),
    minLevel: 2,
    rad: 0.022,
    items: Object.freeze([
      { kind: "umbrella", dx: 0, dz: 0, dyaw: 0 },
      { kind: "table", dx: 0, dz: 0, dyaw: 0 },
      { kind: "chair", dx: -0.007, dz: 0.002, dyaw: Math.PI / 2 },
      { kind: "chair", dx: 0.007, dz: 0.002, dyaw: -Math.PI / 2 },
      { kind: "flowerbox", dx: 0, dz: -0.009, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "book_corner",
    style: "cottage",
    zones: Object.freeze(["residential", "commercial"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "bookstall", dx: -0.004, dz: -0.004, dyaw: 0 },
      { kind: "bench", dx: 0.008, dz: 0.002, dyaw: -0.2 },
      { kind: "lamp", dx: -0.011, dz: -0.004, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "harbor_crane",
    style: "cottage",
    zones: Object.freeze(["waterfront"]),
    minLevel: 3,
    rad: 0.022,
    items: Object.freeze([
      { kind: "davit", dx: 0, dz: -0.005, dyaw: 0 },
      { kind: "crates", dx: -0.009, dz: 0.003, dyaw: 0.25 },
      { kind: "barrels", dx: 0.009, dz: 0.003, dyaw: 0 },
    ]),
  }),

  // ---------------------------------------------------------------- chinese / jiangnan (3)
  Object.freeze({
    id: "tea_pavilion",
    style: "chinese",
    zones: Object.freeze(["green", "core", "commercial"]),
    minLevel: 2,
    rad: 0.022,
    items: Object.freeze([
      { kind: "tea_table", dx: 0, dz: 0, dyaw: 0 },
      { kind: "stone_stool", dx: -0.007, dz: 0.002, dyaw: 0 },
      { kind: "stone_stool", dx: 0.007, dz: 0.002, dyaw: 0 },
      { kind: "bamboo_planter", dx: -0.009, dz: -0.008, dyaw: 0 },
      { kind: "lantern_post", dx: 0.009, dz: -0.007, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "canal_pier",
    style: "chinese",
    zones: Object.freeze(["waterfront"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "balustrade", dx: 0, dz: 0.005, dyaw: 0 },
      { kind: "lantern_post", dx: -0.009, dz: -0.003, dyaw: 0 },
      { kind: "mooring_stone", dx: 0.009, dz: 0.003, dyaw: 0 },
      { kind: "tea_crates", dx: 0.006, dz: -0.005, dyaw: 0.3 },
    ]),
  }),
  Object.freeze({
    id: "lantern_courtyard",
    style: "chinese",
    zones: Object.freeze(["commercial", "residential"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "lantern_pillar", dx: -0.009, dz: -0.004, dyaw: 0 },
      { kind: "lantern_pillar", dx: 0.009, dz: -0.004, dyaw: 0 },
      { kind: "rock_planter", dx: 0, dz: -0.006, dyaw: 0 },
      { kind: "wood_bench", dx: 0, dz: 0.005, dyaw: 0 },
    ]),
  }),

  // ---------------------------------------------------------------- wafu (3)
  Object.freeze({
    id: "wafu_tea_bench",
    style: "wafu",
    zones: Object.freeze(["commercial", "green"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "red_umbrella", dx: 0, dz: -0.003, dyaw: 0 },
      { kind: "red_bench", dx: 0, dz: 0.002, dyaw: 0 },
      { kind: "stone_lantern", dx: 0.010, dz: -0.004, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "wafu_lantern_shrine",
    style: "wafu",
    zones: Object.freeze(["core", "green"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "mini_shrine", dx: 0, dz: -0.005, dyaw: 0 },
      { kind: "stone_lantern", dx: -0.009, dz: 0.003, dyaw: 0 },
      { kind: "stone_lantern", dx: 0.009, dz: 0.003, dyaw: 0 },
    ]),
  }),
  Object.freeze({
    id: "wafu_canal_dock",
    style: "wafu",
    zones: Object.freeze(["waterfront", "residential"]),
    minLevel: 2,
    rad: 0.021,
    items: Object.freeze([
      { kind: "timber_rack", dx: 0, dz: -0.004, dyaw: 0 },
      { kind: "barrels", dx: -0.009, dz: 0.003, dyaw: 0 },
      { kind: "stone_lantern", dx: 0.009, dz: -0.003, dyaw: 0 },
    ]),
  }),
]);

export const VIGNETTE_BY_ID = Object.freeze(Object.fromEntries(VIGNETTE_DEFS.map((v) => [v.id, v])));
export const VIGNETTE_IDS = Object.freeze(VIGNETTE_DEFS.map((v) => v.id));

/** Resolve the vignette catalog for a houseStyle (and optional biome fallback for jiangnan). */
export function vignettesForStyle(look, biome = null) {
  const own = VIGNETTE_DEFS.filter((v) => v.style === look);
  if (own.length) return own;
  if (biome === "jiangnan") return VIGNETTE_DEFS.filter((v) => v.style === "chinese");
  if (look === "research" || look === "outpost") return VIGNETTE_DEFS.filter((v) => v.style === "cyberpunk");
  if (look === "medieval" || look === "mediterranean" || look === "nordic" || look === "steampunk" || look === "mushroom") {
    return VIGNETTE_DEFS.filter((v) => v.style === "cottage");
  }
  return [];
}

/**
 * Deterministically place street-edge / corner / pocket vignettes without blocking doors or roads.
 * Returns [{ id, style, zone, x, z, yaw, rad, lotKey?, items }].
 */
export function placeVignettes({
  look,
  biome = null,
  level = 4,
  seed = 1,
  lots = [],
  streets = [],
  anchorSlots = [],
  canPlace,
  maxCount = 5,
  onlyIds = null,
  excludeIds = null,
  extraIds = null,
} = {}) {
  if (maxCount <= 0 || typeof canPlace !== "function") return [];
  const onlySet = onlyIds ? new Set(onlyIds) : null;
  const exSet = excludeIds ? new Set(excludeIds) : null;
  const extraSet = extraIds ? new Set(extraIds) : null;
  let defs;
  if (onlySet) {
    defs = [];
    for (const id of onlySet) {
      if (exSet?.has(id)) continue;
      const d = VIGNETTE_BY_ID[id];
      if (d) defs.push(d);
    }
  } else {
    if (level < 2 && !(extraSet && extraSet.size)) return [];
    const base = level >= 2 ? vignettesForStyle(look, biome).filter((d) => level >= d.minLevel && !exSet?.has(d.id)) : [];
    const seen = new Set(base.map((d) => d.id));
    defs = [...base];
    if (extraSet) {
      for (const id of extraSet) {
        if (seen.has(id) || exSet?.has(id)) continue;
        const d = VIGNETTE_BY_ID[id];
        if (d) { defs.unshift(d); seen.add(id); }
      }
    }
  }
  if (!defs.length) return [];

  // Build deterministic candidate points:
  // 1) Unused corner / green / waterfront lots (hugging street side without intruding on road)
  // 2) Sidewalk edge points along kept arterial & main streets
  // 3) Semantic anchor slots (dock.side, road.main, plaza.ring, waterfront)
  const candidates = [];
  for (const l of lots) {
    if (!l || (l.use && l.use !== "green" && l.use !== "void")) continue;
    if (l.specialtyReserved || l.landmark || l.anchorReserved) continue;
    const fx = l.fx ?? Math.sin(l.yaw ?? 0), fz = l.fz ?? Math.cos(l.yaw ?? 0);
    candidates.push({
      x: l.x,
      z: l.z,
      yaw: l.yaw ?? yawOf(fx, fz),
      zone: l.zone ?? "commercial",
      lotKey: l.lotKey ?? null,
      lot: l,
      pri: l.corner ? 0 : l.zone === "waterfront" ? 1 : 2,
    });
  }
  for (const st of streets) {
    if (st.plaza || st.kind === "rail" || !st.pts || st.pts.length < 2) continue;
    const tier = roadTierOf(st);
    const off = (st.w ?? 0.04) / 2 + 0.026;
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.06) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len;
      for (const f of [0.3, 0.7]) {
        const mx = ax + (bx - ax) * f, mz = az + (bz - az) * f;
        for (const s of [1, -1]) {
          candidates.push({
            x: mx - tz * off * s,
            z: mz + tx * off * s,
            yaw: yawOf(tz * s, -tx * s),
            zone: tier === "arterial" ? "commercial" : "residential",
            lotKey: null,
            lot: null,
            pri: tier === "arterial" ? 1.5 : 3,
          });
        }
      }
    }
  }
  for (const a of anchorSlots) {
    if (a.at === "plaza.center") continue;
    candidates.push({
      x: a.x,
      z: a.z,
      yaw: a.yaw ?? 0,
      zone: a.zone ?? "commercial",
      lotKey: a.lotKey ?? null,
      lot: null,
      pri: a.at === "dock.side" ? 1.2 : 2.5,
    });
  }

  // Deterministic order by priority + stable spatial hash.
  candidates.sort((a, b) => a.pri - b.pri || hashString(`${seed}:vg:${Math.round(a.x * 200)},${Math.round(a.z * 200)}`) - hashString(`${seed}:vg:${Math.round(b.x * 200)},${Math.round(b.z * 200)}`));

  const placed = [];
  // Pass 1: try to place one of each distinct vignette type for rich visual variety.
  // Pass 2: fill remaining budget up to maxCount.
  const wantOrder = [...defs, ...defs];
  for (const def of wantOrder) {
    if (placed.length >= maxCount) break;
    // Prefer candidates matching def.zones, then any candidate.
    const ordered = [
      ...candidates.filter((c) => def.zones.includes(c.zone)),
      ...candidates.filter((c) => !def.zones.includes(c.zone)),
    ];
    for (const c of ordered) {
      if (placed.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 0.085)) continue;
      if (!canPlace(c.x, c.z, def.rad, c)) continue;
      placed.push({
        id: def.id,
        style: def.style,
        zone: c.zone,
        x: c.x,
        z: c.z,
        yaw: c.yaw,
        rad: def.rad,
        lotKey: c.lotKey,
        items: def.items,
      });
      if (c.lot && !c.lot.use) c.lot.use = "vignette";
      break;
    }
  }
  return placed;
}

/**
 * Render one placed vignette into `kit` (caller flushes at (v.x, gY, v.z, v.yaw)).
 * Keeps geometry ultra-lean (~110–160 tris per vignette) with `{ hull: false }` on small details.
 */
export function buildVignette(kit, S, v, { pal = {}, snow = false, accent = 0x36e6d6 } = {}) {
  const q = S?.person ?? 0.036;
  const dark = 0x262d3d;
  const steel = 0x5c697a;
  const wood = pal.trim ?? 0x6b4a35;
  const roof = snow ? 0xeef3f8 : (pal.roof ?? 0x3b4859);
  const neon = pal.accent ?? accent ?? 0x36e6d6;
  const aqua = 0x55e6dc;
  const warm = 0xffcb78;
  const red = 0xc84339;
  const stone = 0xb5b2a8;
  const leaf = 0x4b9454;

  switch (v.id) {
    case "night_market": {
      // Base mat
      kit.box(0.036, 0.0014, 0.022, { y: 0.0007 }, dark, MAT.plain, null, detail);
      // Ramen/noodle counter + awning
      kit.box(0.016, 0.008, 0.008, { x: 0.001, y: 0.005, z: -0.004 }, steel, MAT.plain, null, detail);
      kit.box(0.018, 0.0012, 0.011, { x: 0.001, y: 0.0165, z: -0.003, rx: 0.14 }, roof, MAT.plain, null, detail);
      kit.glow(0.015, 0.0016, 0.0012, { x: 0.001, y: 0.0155, z: 0.0025 }, neon, LIT_STRIP);
      for (const sx of [-0.007, 0.009]) kit.box(0.0012, 0.015, 0.0012, { x: sx, y: 0.0085, z: -0.007 }, dark, MAT.plain, null, detail);
      // Neon blade sign
      kit.box(0.0014, 0.015, 0.0035, { x: 0.012, y: 0.012, z: -0.003 }, dark, MAT.plain, null, detail);
      kit.glow(0.0018, 0.011, 0.0028, { x: 0.012, y: 0.013, z: -0.003 }, aqua, LIT_STRIP);
      // Vending machine beside stall
      kit.box(0.007, 0.014, 0.006, { x: -0.012, y: 0.008, z: -0.004 }, 0x425268, MAT.plain, null, detail);
      kit.glow(0.005, 0.007, 0.0008, { x: -0.012, y: 0.0095, z: -0.0006 }, warm, LIT_STRIP);
      // Two counter stools
      for (const sx of [-0.004, 0.005]) kit.cyl(0.0018, 0.0016, 0.0045, { x: sx, y: 0.0035, z: 0.0055 }, 0xd46f64, 6, MAT.plain, null, detail);
      return { light: [0, 0.016, 0] };
    }
    case "transit_shelter": {
      kit.box(0.038, 0.0014, 0.020, { y: 0.0007 }, dark, MAT.plain, null, detail);
      // Cantilevered canopy + posts
      kit.box(0.024, 0.0016, 0.011, { x: 0.002, y: 0.019, z: -0.003, rx: -0.08 }, steel, MAT.plain, null, detail);
      kit.glow(0.021, 0.0012, 0.0012, { x: 0.002, y: 0.0185, z: 0.0028 }, aqua, LIT_STRIP);
      for (const sx of [-0.008, 0.012]) kit.box(0.0016, 0.018, 0.0016, { x: sx, y: 0.0098, z: -0.0075 }, dark, MAT.plain, null, detail);
      kit.pane(0.019, 0.012, { x: 0.002, y: 0.010, z: -0.0072 }, 0x7cb9cc, 1);
      // Illuminated holo ad board on left
      kit.box(0.0022, 0.017, 0.008, { x: -0.012, y: 0.0095, z: -0.003 }, dark, MAT.plain, null, detail);
      kit.glow(0.0026, 0.012, 0.0064, { x: -0.012, y: 0.010, z: -0.003 }, neon, LIT_STRIP);
      // Shelter bench
      kit.box(0.014, 0.0014, 0.004, { x: 0.003, y: 0.005, z: -0.002 }, 0x8996a4, MAT.plain, null, detail);
      for (const sx of [-0.002, 0.008]) kit.box(0.0012, 0.004, 0.0032, { x: sx, y: 0.0028, z: -0.002 }, dark, MAT.plain, null, detail);
      return { light: [0, 0.018, 0] };
    }
    case "neon_plaza": {
      kit.box(0.032, 0.0014, 0.024, { y: 0.0007 }, 0x343c4d, MAT.plain, null, detail);
      // Central holo light pillar
      kit.cyl(0.0024, 0.0032, 0.022, { y: 0.012, z: -0.002 }, dark, 6, MAT.plain, null, detail);
      kit.glow(0.0032, 0.012, 0.0032, { y: 0.017, z: -0.002 }, aqua, LIT_STRIP);
      kit.glow(0.006, 0.0012, 0.006, { y: 0.024, z: -0.002 }, neon, LIT_STRIP);
      // Twin benches
      for (const s of [-1, 1]) {
        kit.box(0.009, 0.0014, 0.0038, { x: s * 0.010, y: 0.0045, z: 0.0045, yaw: -s * 0.35 }, steel, MAT.plain, null, detail);
        kit.box(0.007, 0.003, 0.0028, { x: s * 0.010, y: 0.0022, z: 0.0045, yaw: -s * 0.35 }, dark, MAT.plain, null, detail);
      }
      // Illuminated cyber planter box
      kit.box(0.012, 0.0042, 0.0055, { y: 0.0032, z: -0.009 }, steel, MAT.plain, null, detail);
      kit.glow(0.011, 0.0008, 0.0008, { y: 0.005, z: -0.0061 }, neon, LIT_STRIP);
      kit.cyl(0.0028, 0.0018, 0.0045, { y: 0.0072, z: -0.009 }, leaf, 6, MAT.leaf, null, detail);
      return { light: [0, 0.022, -0.002] };
    }

    // ---------------------------------------------------------------- cottage
    case "cafe_terrace": {
      kit.box(0.032, 0.0012, 0.024, { y: 0.0006 }, 0xc8bfae, MAT.stone, null, detail);
      // Bistro table + umbrella
      kit.cyl(0.0052, 0.0052, 0.001, { y: 0.0072 }, 0xf3ede1, 8, MAT.plain, null, detail);
      kit.cyl(0.0007, 0.0009, 0.019, { y: 0.010 }, wood, 6, MAT.wood, null, detail);
      kit.cone(0.0105, 0.005, { y: 0.020 }, pal.accent ?? 0xd96846, 8, MAT.plain, null, detail);
      // Two chairs
      for (const s of [-1, 1]) {
        kit.box(0.0036, 0.001, 0.0036, { x: s * 0.0072, y: 0.0046, z: 0.0015 }, wood, MAT.wood, null, detail);
        kit.box(0.001, 0.0046, 0.0036, { x: s * 0.0088, y: 0.0068, z: 0.0015 }, wood, MAT.wood, null, detail);
      }
      // Wooden flower box
      kit.box(0.014, 0.0038, 0.0048, { y: 0.0026, z: -0.0085 }, wood, MAT.wood, null, detail);
      kit.box(0.012, 0.0025, 0.0034, { y: 0.0052, z: -0.0085 }, leaf, MAT.leaf, null, detail);
      return null;
    }
    case "book_corner": {
      kit.box(0.030, 0.0012, 0.022, { y: 0.0006 }, 0xc8bfae, MAT.stone, null, detail);
      // Timber bookstall
      kit.box(0.013, 0.009, 0.0065, { x: -0.004, y: 0.0052, z: -0.004 }, wood, MAT.wood, null, detail);
      kit.box(0.015, 0.0014, 0.009, { x: -0.004, y: 0.0135, z: -0.003, rx: 0.22 }, roof, MAT.roof, null, detail);
      // Bench
      kit.box(0.011, 0.0012, 0.004, { x: 0.008, y: 0.0048, z: 0.0025, yaw: -0.2 }, wood, MAT.wood, null, detail);
      kit.box(0.011, 0.0032, 0.001, { x: 0.008, y: 0.0068, z: 0.0008, yaw: -0.2 }, wood, MAT.wood, null, detail);
      // Wrought lamp
      kit.cyl(0.0008, 0.0011, q * 0.65, { x: -0.0115, y: q * 0.34, z: -0.004 }, dark, 6, MAT.plain, null, detail);
      kit.glow(0.0026, 0.0032, 0.0026, { x: -0.0115, y: q * 0.68, z: -0.004 }, warm, LIT_STRIP);
      return { light: [-0.0115, q * 0.68, -0.004] };
    }
    case "harbor_crane": {
      kit.box(0.032, 0.0012, 0.022, { y: 0.0006 }, stone, MAT.stone, null, detail);
      // Timber cargo hoist / davit
      kit.box(0.0032, 0.018, 0.0032, { y: 0.0098, z: -0.005 }, wood, MAT.wood, null, detail);
      kit.beam([0, 0.017, -0.005], [0, 0.022, 0.007], 0.0022, wood, MAT.wood, detail);
      kit.beam([0, 0.021, 0.0065], [0, 0.009, 0.0065], 0.0009, dark, MAT.plain, detail);
      // Stacked crates
      kit.box(0.0075, 0.0065, 0.0075, { x: -0.009, y: 0.0042, z: 0.003, yaw: 0.25 }, 0xc2935e, MAT.wood, null, detail);
      kit.box(0.0055, 0.005, 0.0055, { x: -0.0085, y: 0.0098, z: 0.0025, yaw: -0.15 }, 0xb2814c, MAT.wood, null, detail);
      // Oak barrels
      for (const [bx, bz] of [[0.008, 0.003], [0.0125, -0.001]]) {
        kit.cyl(0.0026, 0.0028, 0.0065, { x: bx, y: 0.0042, z: bz }, 0x8f5f3a, 7, MAT.wood, null, detail);
      }
      return null;
    }

    // ---------------------------------------------------------------- chinese / jiangnan
    case "tea_pavilion": {
      kit.box(0.032, 0.0014, 0.024, { y: 0.0007 }, stone, MAT.stone, null, detail);
      // Stone tea table & stools
      kit.cyl(0.0055, 0.0042, 0.0062, { y: 0.0042 }, 0xd8d5cc, 8, MAT.stone, null, detail);
      for (const sx of [-0.0078, 0.0078]) kit.cyl(0.0024, 0.0024, 0.004, { x: sx, y: 0.003, z: 0.002 }, 0xcbc7be, 6, MAT.stone, null, detail);
      // Bamboo planter
      kit.box(0.007, 0.0035, 0.007, { x: -0.0095, y: 0.0028, z: -0.0075 }, stone, MAT.stone, null, detail);
      for (const [bx, bz, bh] of [[-0.0105, -0.008, 0.015], [-0.0085, -0.0068, 0.012]]) {
        kit.cyl(0.0007, 0.0008, bh, { x: bx, y: 0.0045 + bh / 2, z: bz }, 0x5c9b52, 5, MAT.leaf, null, detail);
      }
      // Red lantern post
      kit.cyl(0.0009, 0.0011, 0.021, { x: 0.0095, y: 0.011, z: -0.007 }, 0x5e3429, 6, MAT.wood, null, detail);
      kit.glow(0.0032, 0.0042, 0.0032, { x: 0.0095, y: 0.0205, z: -0.0045 }, red, LIT_STRIP);
      return { light: [0.0095, 0.0205, -0.0045] };
    }
    case "canal_pier": {
      kit.box(0.032, 0.0014, 0.020, { y: 0.0007 }, stone, MAT.stone, null, detail);
      // Stone balustrade along water edge
      kit.box(0.026, 0.0014, 0.002, { y: 0.007, z: 0.006 }, 0xd4d0c6, MAT.stone, null, detail);
      for (const sx of [-0.011, 0, 0.011]) kit.box(0.0022, 0.0075, 0.0024, { x: sx, y: 0.0044, z: 0.006 }, 0xc8c4ba, MAT.stone, null, detail);
      // Hanging lantern post
      kit.cyl(0.0009, 0.0011, 0.020, { x: -0.009, y: 0.0105, z: -0.003 }, 0x5a3428, 6, MAT.wood, null, detail);
      kit.glow(0.003, 0.004, 0.003, { x: -0.009, y: 0.019, z: -0.0005 }, 0xe85a45, LIT_STRIP);
      // Tea crates + stone bollard
      kit.box(0.007, 0.0055, 0.006, { x: 0.006, y: 0.0038, z: -0.004, yaw: 0.3 }, 0xa87a4e, MAT.wood, null, detail);
      kit.cyl(0.0022, 0.0026, 0.0045, { x: 0.010, y: 0.0032, z: 0.002 }, stone, 6, MAT.stone, null, detail);
      return { light: [-0.009, 0.019, -0.0005] };
    }
    case "lantern_courtyard": {
      kit.box(0.032, 0.0014, 0.022, { y: 0.0007 }, 0xb8b5ab, MAT.stone, null, detail);
      for (const sx of [-0.0095, 0.0095]) {
        kit.box(0.0026, 0.016, 0.0026, { x: sx, y: 0.0088, z: -0.004 }, 0x5a3228, MAT.wood, null, detail);
        kit.glow(0.0034, 0.0042, 0.0034, { x: sx, y: 0.0165, z: -0.004 }, 0xeb6448, LIT_STRIP);
      }
      // Taihu scholar rock planter + bench
      kit.box(0.009, 0.003, 0.006, { y: 0.0022, z: -0.006 }, stone, MAT.stone, null, detail);
      kit.cyl(0.0022, 0.0035, 0.007, { y: 0.0065, z: -0.006 }, 0x8b8a84, 5, MAT.stone, null, detail);
      kit.box(0.013, 0.0013, 0.004, { y: 0.0046, z: 0.005 }, 0x6b3e2c, MAT.wood, null, detail);
      return { light: [0, 0.0165, -0.004] };
    }

    // ---------------------------------------------------------------- wafu
    case "wafu_tea_bench": {
      kit.box(0.030, 0.0012, 0.022, { y: 0.0006 }, 0xc2bcb0, MAT.stone, null, detail);
      kit.cyl(0.0008, 0.001, 0.019, { y: 0.010, z: -0.003 }, 0x4b3326, 6, MAT.wood, null, detail);
      kit.cone(0.011, 0.0045, { y: 0.020, z: -0.003 }, red, 8, MAT.plain, null, detail);
      kit.box(0.014, 0.0036, 0.0055, { y: 0.0026, z: 0.002 }, 0xc44138, MAT.plain, null, detail);
      kit.box(0.0032, 0.011, 0.0032, { x: 0.010, y: 0.0062, z: -0.004 }, stone, MAT.stone, null, detail);
      kit.glow(0.0026, 0.0026, 0.0026, { x: 0.010, y: 0.012, z: -0.004 }, warm, LIT_STRIP);
      return { light: [0.010, 0.012, -0.004] };
    }
    case "wafu_lantern_shrine": {
      kit.box(0.030, 0.0012, 0.022, { y: 0.0006 }, 0xc2bcb0, MAT.stone, null, detail);
      kit.box(0.009, 0.009, 0.007, { y: 0.0055, z: -0.005 }, 0x7a4b32, MAT.wood, null, detail);
      kit.box(0.012, 0.002, 0.0095, { y: 0.0115, z: -0.005 }, roof, MAT.roof, null, detail);
      for (const sx of [-0.009, 0.009]) {
        kit.box(0.0028, 0.010, 0.0028, { x: sx, y: 0.0058, z: 0.003 }, stone, MAT.stone, null, detail);
        kit.glow(0.0024, 0.0026, 0.0024, { x: sx, y: 0.0112, z: 0.003 }, warm, LIT_STRIP);
      }
      return { light: [0, 0.0115, 0.003] };
    }
    case "wafu_canal_dock":
    default: {
      kit.box(0.030, 0.0012, 0.020, { y: 0.0006 }, 0x9b7958, MAT.wood, null, detail);
      kit.box(0.014, 0.0016, 0.006, { y: 0.0085, z: -0.004 }, wood, MAT.wood, null, detail);
      for (const sx of [-0.006, 0.006]) kit.box(0.0014, 0.0085, 0.0014, { x: sx, y: 0.0046, z: -0.004 }, wood, MAT.wood, null, detail);
      kit.cyl(0.0028, 0.0028, 0.006, { x: -0.009, y: 0.004, z: 0.003 }, 0x8e5f3b, 6, MAT.wood, null, detail);
      kit.box(0.0028, 0.010, 0.0028, { x: 0.009, y: 0.0058, z: -0.003 }, stone, MAT.stone, null, detail);
      kit.glow(0.0024, 0.0026, 0.0024, { x: 0.009, y: 0.0112, z: -0.003 }, warm, LIT_STRIP);
      return { light: [0.009, 0.0112, -0.003] };
    }
  }
}

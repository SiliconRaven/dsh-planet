/**
 * Pure-data Parametric Building Kit for dsh-planet.
 * Zero Three.js imports — shared cleanly between host validation (lib/host-assets.js)
 * and client rendering (src/scene/customAssets.js).
 *
 * Compiles a declarative building spec into a standard dsh-planet blocks model JSON:
 *   { parts: [...], door?: { pos, w, h, color, arch }, lines: true, parametric: { ... } }
 *
 * Architectural guarantees:
 *   - Grounded at minY === 0, centered at (0, 0), front facade strictly facing +Z.
 *   - Human-scale doors (personHeight = 36mm => door.h >= 42mm, door.w >= 22mm, y = 0).
 *   - Every part physically touches/overlaps its parent mass (zero floating warnings).
 *   - Night-lit windows (mat: "window") plus deterministic warm accent highlights (mat: "glow").
 */

const HEX_RE = /^#[0-9a-f]{6}$/i;

export const PARAMETRIC_PALETTES = Object.freeze({
  haipai: Object.freeze({
    wall: "#7d7b77",
    wallAlt: "#9c5646",
    trim: "#d9cfc0",
    band: "#a6483a",
    roof: "#5c4a44",
    accent: "#c99c52",
    door: "#3b2a22",
    frame: "#4e3a30",
    glass: "#f2d18c",
    plinth: "#595754",
  }),
  bund: Object.freeze({
    wall: "#c9bfa9",
    wallAlt: "#b5aa93",
    trim: "#e5decb",
    band: "#d7ccb4",
    roof: "#4f665f",
    accent: "#c9a659",
    door: "#3a2f29",
    frame: "#4b453e",
    glass: "#f5d796",
    plinth: "#8f8778",
  }),
  modern: Object.freeze({
    wall: "#d8dde3",
    wallAlt: "#b7c0ca",
    trim: "#edf1f5",
    band: "#526273",
    roof: "#647280",
    accent: "#4fa3d1",
    door: "#394857",
    frame: "#3e4c59",
    glass: "#8ec6e6",
    plinth: "#747f8a",
  }),
  jiangnan: Object.freeze({
    wall: "#ede8dc",
    wallAlt: "#dfd8c8",
    trim: "#c9c2b4",
    band: "#6a5646",
    roof: "#3e434a",
    accent: "#b84a39",
    door: "#5a3d2b",
    frame: "#523828",
    glass: "#f5d89a",
    plinth: "#85878a",
  }),
  wafu: Object.freeze({
    wall: "#e8dfc9",
    wallAlt: "#8a6343",
    trim: "#6b4c35",
    band: "#5c412d",
    roof: "#474d56",
    accent: "#c75b46",
    door: "#735036",
    frame: "#4d3726",
    glass: "#f7dea0",
    plinth: "#7a7872",
  }),
  european: Object.freeze({
    wall: "#e3c8a4",
    wallAlt: "#d4b48c",
    trim: "#f2e9d8",
    band: "#e8dcc4",
    roof: "#8c4a38",
    accent: "#c49a4c",
    door: "#4b3428",
    frame: "#f0e8da",
    glass: "#f0cf8b",
    plinth: "#9c9182",
  }),
  nordic: Object.freeze({
    wall: "#a84b3e",
    wallAlt: "#944236",
    trim: "#f0ece1",
    band: "#e6e1d5",
    roof: "#464e57",
    accent: "#d4a657",
    door: "#3f5666",
    frame: "#f2eee4",
    glass: "#f5d993",
    plinth: "#757a7e",
  }),
  cyber: Object.freeze({
    wall: "#383e4a",
    wallAlt: "#2c313b",
    trim: "#525b6b",
    band: "#38e8ff",
    roof: "#2e3440",
    accent: "#ff4791",
    door: "#272d38",
    frame: "#1f242e",
    glass: "#58d5f5",
    plinth: "#262b33",
  }),
  industrial: Object.freeze({
    wall: "#9e5240",
    wallAlt: "#874535",
    trim: "#44484d",
    band: "#3c4045",
    roof: "#54585e",
    accent: "#c98a3e",
    door: "#33373d",
    frame: "#2e3238",
    glass: "#f0cc84",
    plinth: "#5d5c59",
  }),
});

const ATTACH_OPTIONS = Object.freeze(["front", "back", "left", "right", "roof", "eave", "podium"]);

export const PARAMETRIC_OPTIONS = Object.freeze({
  facade: Object.freeze(["brick", "stone", "plaster", "glass", "timber", "concrete"]),
  bands: Object.freeze(["none", "red", "stone", "dark", "gold", "neon"]),
  door: Object.freeze(["stone-arch", "wood", "shopfront", "modern-glass", "double-dark", "none"]),
  windows: Object.freeze(["framed", "ribbon", "arched", "lattice", "balcony", "curtain"]),
  roof: Object.freeze(["gable", "flat", "hip", "mansard", "pagoda", "dome", "spire", "setback"]),
  palette: Object.freeze(Object.keys(PARAMETRIC_PALETTES)),
  attach: ATTACH_OPTIONS,
});

const PALETTE_COLOR_KEYS = ["wall", "wallAlt", "trim", "band", "roof", "accent", "door", "frame", "glass", "plinth"];

const PALETTE_DEFAULTS = {
  haipai: { facade: "brick", bands: "red", door: "stone-arch", windows: "framed", roof: "gable" },
  bund: { facade: "stone", bands: "stone", door: "stone-arch", windows: "arched", roof: "mansard" },
  modern: { facade: "glass", bands: "none", door: "modern-glass", windows: "curtain", roof: "flat" },
  jiangnan: { facade: "plaster", bands: "none", door: "wood", windows: "lattice", roof: "pagoda" },
  wafu: { facade: "timber", bands: "dark", door: "wood", windows: "lattice", roof: "pagoda" },
  european: { facade: "stone", bands: "stone", door: "stone-arch", windows: "arched", roof: "hip" },
  nordic: { facade: "timber", bands: "none", door: "wood", windows: "framed", roof: "gable" },
  cyber: { facade: "concrete", bands: "neon", door: "modern-glass", windows: "ribbon", roof: "setback" },
  industrial: { facade: "brick", bands: "dark", door: "double-dark", windows: "framed", roof: "flat" },
};

const round2 = (n) => {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shiftHexLightness(hex, deltaL) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  let l = (max + min) * 0.5;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  l = clamp(l + deltaL, 0.08, 0.96);
  let nr, ng, nb;
  if (s === 0) {
    nr = ng = nb = l;
  } else {
    const hue2rgb = (p, q, t) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    nr = hue2rgb(p, q, h + 1 / 3);
    ng = hue2rgb(p, q, h);
    nb = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (c) => clamp(Math.round(c * 255), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Compute local axis-aligned extents around part.pos, accounting for Euler XYZ rot and extrude polygons. */
function partExtents(part) {
  const rot = Array.isArray(part.rot) && part.rot.length === 3 && part.rot.every(Number.isFinite) ? part.rot : [0, 0, 0];
  const [a, b, c] = rot.map(Math.cos);
  const [u, v, w] = rot.map(Math.sin);
  const rows = [
    [b * c, -b * w, v],
    [a * w + u * v * c, a * c - u * v * w, -u * b],
    [u * w - a * v * c, u * c + a * v * w, a * b],
  ];
  if (part.shape === "extrude" && Array.isArray(part.points) && part.points.length) {
    const h = Number.isFinite(part.h) ? part.h : Number.isFinite(part.size?.[1]) ? part.size[1] : 0;
    const hy = h * 0.5;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const pt of part.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
      const [px, pz] = pt;
      for (const py of [-hy, hy]) {
        const vx = rows[0][0] * px + rows[0][1] * py + rows[0][2] * pz;
        const vy = rows[1][0] * px + rows[1][1] * py + rows[1][2] * pz;
        const vz = rows[2][0] * px + rows[2][1] * py + rows[2][2] * pz;
        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vy < minY) minY = vy;
        if (vy > maxY) maxY = vy;
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
      }
    }
    if (Number.isFinite(minX)) return { minX, maxX, minY, maxY, minZ, maxZ };
    return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  }
  if (Array.isArray(part.size) && part.size.length === 3 && part.size.every(Number.isFinite)) {
    const [sx, sy, sz] = part.size;
    const rx = Math.abs(rows[0][0]) * sx / 2 + Math.abs(rows[0][1]) * sy / 2 + Math.abs(rows[0][2]) * sz / 2;
    const ry = Math.abs(rows[1][0]) * sx / 2 + Math.abs(rows[1][1]) * sy / 2 + Math.abs(rows[1][2]) * sz / 2;
    const rz = Math.abs(rows[2][0]) * sx / 2 + Math.abs(rows[2][1]) * sy / 2 + Math.abs(rows[2][2]) * sz / 2;
    return { minX: -rx, maxX: rx, minY: -ry, maxY: ry, minZ: -rz, maxZ: rz };
  }
  return { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
}

/** Detect whether a model JSON is a declarative parametric building spec. */
export function isParametricBuilding(obj) {
  return isPlainObject(obj) && obj.kind === "building";
}

/** Validate and normalize a parametric building spec. */
export function validateParametricBuilding(raw) {
  if (!isPlainObject(raw)) {
    return { ok: false, error: "参数化建筑配置必须是 JSON 对象" };
  }
  if (raw.kind !== undefined && raw.kind !== "building") {
    return { ok: false, error: `不支持的参数化类型 "${String(raw.kind)}"，建筑请使用 kind: "building"` };
  }

  // Palette (named string or custom color override object)
  let paletteName = "haipai";
  let customPalette = null;
  if (raw.palette !== undefined) {
    if (typeof raw.palette === "string") {
      if (!Object.hasOwn(PARAMETRIC_PALETTES, raw.palette)) {
        return {
          ok: false,
          error: `无效的 palette "${raw.palette}"，可选：${PARAMETRIC_OPTIONS.palette.join("、")}`,
        };
      }
      paletteName = raw.palette;
    } else if (isPlainObject(raw.palette)) {
      if (raw.palette.base !== undefined) {
        if (typeof raw.palette.base !== "string" || !Object.hasOwn(PARAMETRIC_PALETTES, raw.palette.base)) {
          return {
            ok: false,
            error: `无效的 palette.base "${String(raw.palette.base)}"，可选：${PARAMETRIC_OPTIONS.palette.join("、")}`,
          };
        }
        paletteName = raw.palette.base;
      }
      customPalette = {};
      for (const key of PALETTE_COLOR_KEYS) {
        if (raw.palette[key] !== undefined) {
          if (typeof raw.palette[key] !== "string" || !HEX_RE.test(raw.palette[key])) {
            return { ok: false, error: `自定义配色 palette.${key} 必须是 #rrggbb 十六进制颜色` };
          }
          customPalette[key] = raw.palette[key].toLowerCase();
        }
      }
    } else {
      return { ok: false, error: "palette 必须是预设配色名或包含 #rrggbb 颜色的对象" };
    }
  }

  const baseDefaults = PALETTE_DEFAULTS[paletteName] ?? PALETTE_DEFAULTS.haipai;

  // Floors
  let floors = 2;
  if (raw.floors !== undefined) {
    if (!Number.isInteger(raw.floors) || raw.floors < 1 || raw.floors > 12) {
      return { ok: false, error: "floors 必须是 1–12 之间的整数" };
    }
    floors = raw.floors;
  }

  // Footprint [w, d]
  let footprint = [70, 50];
  if (raw.footprint !== undefined) {
    if (
      !Array.isArray(raw.footprint) ||
      raw.footprint.length !== 2 ||
      !raw.footprint.every((n) => typeof n === "number" && Number.isFinite(n))
    ) {
      return { ok: false, error: "footprint 必须是 [宽, 深] 两个有限数值（单位 mm）" };
    }
    const [fw, fd] = raw.footprint;
    if (fw < 36 || fw > 220 || fd < 32 || fd > 220) {
      return { ok: false, error: "footprint 宽需在 36–220 mm、深需在 32–220 mm 之间" };
    }
    footprint = [round2(fw), round2(fd)];
  }

  // Seed
  let seed = 1;
  if (raw.seed !== undefined) {
    if (typeof raw.seed !== "number" || !Number.isFinite(raw.seed)) {
      return { ok: false, error: "seed 必须是有限数值" };
    }
    seed = Math.trunc(raw.seed);
  }

  // Bays (optional: deterministically derived from footprint & seed when omitted)
  let bays;
  if (raw.bays !== undefined) {
    if (!Number.isInteger(raw.bays) || raw.bays < 1 || raw.bays > 6) {
      return { ok: false, error: "bays 必须是 1–6 之间的整数" };
    }
    bays = raw.bays;
  } else {
    const fw = footprint[0];
    const seedPick = Math.abs((seed * 2654435761) | 0) % 2;
    if (fw < 52) bays = 1;
    else if (fw <= 86) bays = 2 + seedPick;
    else if (fw <= 125) bays = 3 + seedPick;
    else bays = 4 + seedPick;
  }

  // Enum fields
  const enumFields = [
    ["facade", PARAMETRIC_OPTIONS.facade, baseDefaults.facade],
    ["bands", PARAMETRIC_OPTIONS.bands, baseDefaults.bands],
    ["door", PARAMETRIC_OPTIONS.door, baseDefaults.door],
    ["windows", PARAMETRIC_OPTIONS.windows, baseDefaults.windows],
    ["roof", PARAMETRIC_OPTIONS.roof, baseDefaults.roof],
  ];
  const enums = {};
  for (const [key, list, defVal] of enumFields) {
    const val = raw[key] === undefined ? defVal : raw[key];
    if (typeof val !== "string" || !list.includes(val)) {
      return { ok: false, error: `无效的 ${key} "${String(val)}"，可选：${list.join("、")}` };
    }
    enums[key] = val;
  }

  // Boolean modifiers
  const boolFields = [
    ["dormer", false],
    ["awning", false],
    ["podium", false],
    ["lines", true],
  ];
  const bools = {};
  for (const [key, defVal] of boolFields) {
    if (raw[key] !== undefined && typeof raw[key] !== "boolean") {
      return { ok: false, error: `${key} 必须是布尔值 (true / false)` };
    }
    bools[key] = raw[key] === undefined ? defVal : raw[key];
  }

  // Optional mix-in parts
  let extraParts;
  if (raw.parts !== undefined) {
    if (!Array.isArray(raw.parts)) {
      return { ok: false, error: "附加的 parts 必须是积木部件数组" };
    }
    if (raw.parts.length > 1500) {
      return { ok: false, error: "附加的 parts 数量过多（最多 1500 块）" };
    }
    for (let i = 0; i < raw.parts.length; i++) {
      const part = raw.parts[i];
      if (!isPlainObject(part)) {
        return { ok: false, error: `附加的 parts 第 ${i + 1} 块必须是有效对象` };
      }
      if (part.attach !== undefined) {
        if (typeof part.attach !== "string" || !ATTACH_OPTIONS.includes(part.attach)) {
          return {
            ok: false,
            error: `附加的 parts 第 ${i + 1} 块的 attach "${String(part.attach)}" 无效，可选：${ATTACH_OPTIONS.join("、")}`,
          };
        }
      }
    }
    extraParts = raw.parts.map((p) => ({
      ...p,
      ...(Array.isArray(p.size) ? { size: [...p.size] } : {}),
      ...(Array.isArray(p.pos) ? { pos: [...p.pos] } : {}),
      ...(Array.isArray(p.rot) ? { rot: [...p.rot] } : {}),
      ...(Array.isArray(p.points) ? { points: p.points.map((pt) => (Array.isArray(pt) ? [...pt] : pt)) } : {}),
    }));
  }

  const normalized = {
    kind: "building",
    floors,
    bays,
    footprint,
    facade: enums.facade,
    bands: enums.bands,
    door: enums.door,
    windows: enums.windows,
    roof: enums.roof,
    dormer: bools.dormer,
    awning: bools.awning,
    podium: bools.podium,
    palette: customPalette ? { ...customPalette, ...(raw.palette.base ? { base: paletteName } : {}) } : paletteName,
    seed,
    ...(extraParts ? { parts: extraParts } : {}),
  };

  return { ok: true, spec: normalized, _paletteName: paletteName, _customPalette: customPalette, _lines: bools.lines };
}

function resolvePalette(paletteName, customPalette, rng) {
  const base = PARAMETRIC_PALETTES[paletteName] ?? PARAMETRIC_PALETTES.haipai;
  const merged = customPalette ? { ...base, ...customPalette } : { ...base };
  // Subtle deterministic ±4% lightness variation from seed
  const deltaWall = (rng() - 0.5) * 0.08;
  const deltaTrim = (rng() - 0.5) * 0.06;
  const deltaRoof = (rng() - 0.5) * 0.06;
  return {
    ...merged,
    wall: shiftHexLightness(merged.wall, deltaWall),
    wallAlt: shiftHexLightness(merged.wallAlt, deltaWall * 0.8),
    trim: shiftHexLightness(merged.trim, deltaTrim),
    roof: shiftHexLightness(merged.roof, deltaRoof),
  };
}

function resolveBandStyle(bands, pal, paletteName) {
  switch (bands) {
    case "red":
      return { color: paletteName === "haipai" ? pal.band : "#a6483a", mat: "toon", h: 3.4 };
    case "stone":
      return { color: pal.trim, mat: "toon", h: 3.4 };
    case "dark":
      return { color: pal.frame, mat: "toon", h: 3.2 };
    case "gold":
      return { color: pal.accent, mat: "toon", h: 3.0 };
    case "neon":
      return { color: paletteName === "cyber" ? pal.band : "#38e8ff", mat: "glow", h: 2.4 };
    default:
      return null;
  }
}

/**
 * Compile a declarative parametric building spec into a standard dsh-planet blocks model JSON.
 */
export function expandParametricBuilding(rawSpec) {
  const checked = validateParametricBuilding(rawSpec);
  if (!checked.ok) throw new Error(checked.error);

  const { spec, _paletteName: paletteName, _customPalette: customPalette, _lines: lines } = checked;
  const { floors, bays, footprint, facade, bands, door: doorStyle, windows: winStyle, roof: roofStyle, dormer, awning, podium, seed } = spec;

  const rng = mulberry32(((seed * 2654435761) ^ 0x9e3779b9) >>> 0);
  const pal = resolvePalette(paletteName, customPalette, rng);
  const glowGlassColor = paletteName === "cyber" ? "#7ef4ff" : "#ffe6a8";

  const [W, D] = footprint;
  const hasPodiumStep = podium && floors >= 2;

  // Ground floor fills declared footprint [W, D]; if podium && floors >= 2, upper tower steps in cleanly
  const gW = W;
  const gD = D;
  const uW = hasPodiumStep ? round2(clamp(W * 0.86, Math.min(W, 34), W - 4)) : W;
  const uD = hasPodiumStep ? round2(clamp(D * 0.86, Math.min(D, 30), D - 4)) : D;

  const plinthH = podium && floors === 1 ? 8 : facade === "stone" ? 6.5 : 5;
  const groundH = doorStyle === "stone-arch" || doorStyle === "modern-glass" || doorStyle === "shopfront" ? 58 : 55;
  const upperH = floors <= 3 ? 44 : floors <= 6 ? 40 : 36;

  const floorBottoms = [];
  const floorHeights = [];
  for (let f = 0; f < floors; f++) {
    const bot = f === 0 ? 0 : groundH + (f - 1) * upperH;
    const fh = f === 0 ? groundH : upperH;
    floorBottoms.push(bot);
    floorHeights.push(fh);
  }
  const groundTop = groundH;
  const bodyTop = groundH + (floors - 1) * upperH;

  const parts = [];
  const add = (shape, size, pos, color, extra = {}) => {
    const p = {
      shape,
      size: size.map(round2),
      pos: pos.map(round2),
      color,
      mat: extra.mat ?? "toon",
    };
    if (extra.rot) p.rot = extra.rot.map((v) => round2(v));
    if (extra.opening !== undefined) p.opening = round2(extra.opening);
    if (extra.lines !== undefined) p.lines = extra.lines;
    parts.push(p);
  };

  // Pick 1–2 deterministic warm highlight window keys ("f:face:i")
  const glowTargets = new Set();
  {
    const targetFloor = floors >= 2 ? 1 + Math.floor(rng() * (floors - 1)) : 0;
    const targetBay = Math.floor(rng() * Math.max(1, bays));
    glowTargets.add(`${targetFloor}:front:${targetBay}`);
    if (floors >= 2) {
      const sideFloor = Math.floor(rng() * floors);
      glowTargets.add(`${sideFloor}:right:0`);
    } else {
      glowTargets.add(`0:left:0`);
    }
  }
  const paneMatFor = (key) => (glowTargets.has(key) ? { mat: "glow", color: glowGlassColor } : { mat: "window", color: pal.glass });

  // ---------------------------------------------------------------------------
  // 1. Ground Plinth (strictly grounded at y = 0..plinthH, proud by +1.2mm)
  // ---------------------------------------------------------------------------
  const doorW = doorStyle === "none"
    ? 0
    : round2(clamp(
      doorStyle === "modern-glass" || doorStyle === "shopfront" ? gW * 0.40 : gW * 0.36,
      24,
      Math.min(30, gW - 10),
    ));
  const doorH = doorStyle === "none"
    ? 0
    : doorStyle === "modern-glass"
      ? 48
      : doorStyle === "shopfront" || doorStyle === "double-dark"
        ? 46
        : 45;
  const doorClearHalf = doorStyle === "stone-arch" ? doorW * 0.72 + 1.5 : doorW * 0.5 + 2.5;

  // Solid core plinth at y = 0 (always guarantees minY === 0 & full support for everything above)
  add("box", [gW, plinthH, gD], [0, plinthH / 2, 0], pal.plinth);
  // Proud side & back plinth skirts (+1.2mm)
  const proud = podium && floors === 1 ? 1.8 : 1.2;
  add("box", [gW + proud * 2, plinthH, gD], [0, plinthH / 2, 0], pal.plinth);
  add("box", [gW + proud * 2, plinthH, proud + 0.6], [0, plinthH / 2, -(gD / 2 + proud / 2 - 0.3)], pal.plinth);
  if (doorStyle === "none") {
    add("box", [gW + proud * 2, plinthH, proud + 0.6], [0, plinthH / 2, gD / 2 + proud / 2 - 0.3], pal.plinth);
  } else {
    // Split front proud plinth neatly around the doorway so it never clips across the door
    const sideW = gW / 2 + proud - doorClearHalf;
    if (sideW >= 2) {
      for (const s of [-1, 1]) {
        const cx = s * (doorClearHalf + sideW / 2);
        add("box", [sideW, plinthH, proud + 0.6], [cx, plinthH / 2, gD / 2 + proud / 2 - 0.3], pal.plinth);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Main Structural Body Masses (ground + optional stepped upper tower)
  // ---------------------------------------------------------------------------
  const bodyWallColor = facade === "glass" ? pal.wallAlt : pal.wall;
  const groundWallColor = hasPodiumStep ? pal.wallAlt : bodyWallColor;

  if (hasPodiumStep) {
    // Ground podium mass overlaps plinth by 1mm
    const gBodyH = groundTop - plinthH + 1;
    add("box", [gW, gBodyH, gD], [0, plinthH - 1 + gBodyH / 2, 0], groundWallColor);
    // Crisp podium roof terrace / cornice coping
    add("box", [gW + 3.2, 3.0, gD + 3.2], [0, groundTop - 0.5, 0], pal.trim);
    // Upper tower mass overlaps podium top by 1.2mm
    const uBodyH = bodyTop - groundTop + 1.2;
    add("box", [uW, uBodyH, uD], [0, groundTop - 1.2 + uBodyH / 2, 0], bodyWallColor);
  } else {
    const fullH = bodyTop - plinthH + 1;
    add("box", [uW, fullH, uD], [0, plinthH - 1 + fullH / 2, 0], bodyWallColor);
  }

  // ---------------------------------------------------------------------------
  // 3. Facade Detailing (pilasters, timber frames, slab edges, cornice)
  // ---------------------------------------------------------------------------
  const addCornerPilasters = (bw, bd, y0, y1, pThick, color) => {
    const h = y1 - y0;
    if (h <= 2) return;
    const cy = y0 + h / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add("box", [pThick, h, pThick], [sx * (bw / 2 - pThick / 2 + 1.0), cy, sz * (bd / 2 - pThick / 2 + 1.0)], color);
      }
    }
  };

  if (facade === "brick") {
    if (hasPodiumStep) {
      addCornerPilasters(gW, gD, plinthH - 0.5, groundTop - 1.5, 3.4, pal.wallAlt);
      addCornerPilasters(uW, uD, groundTop - 0.5, bodyTop - 1.0, 3.2, pal.wallAlt);
    } else {
      addCornerPilasters(uW, uD, plinthH - 0.5, bodyTop - 1.0, 3.2, pal.wallAlt);
    }
    // Crisp brick cornice
    add("box", [uW + 3.4, 3.0, uD + 3.4], [0, bodyTop - 1.2, 0], pal.trim);
  } else if (facade === "stone") {
    // Rusticated ground zone band
    add("box", [gW + 1.6, 2.8, gD + 1.6], [0, plinthH + 0.8, 0], pal.wallAlt);
    // Classical corner + inter-bay pilasters on front (+Z)
    const pilStart = hasPodiumStep ? groundTop - 0.5 : plinthH - 0.5;
    const pilEnd = bodyTop - 3.5;
    addCornerPilasters(uW, uD, pilStart, pilEnd, 3.6, pal.trim);
    if (hasPodiumStep) {
      addCornerPilasters(gW, gD, plinthH - 0.5, groundTop - 1.5, 3.8, pal.trim);
    }
    if (bays >= 2 && bays <= 5) {
      const pitch = uW / bays;
      const pilH = pilEnd - pilStart;
      if (pilH > 4) {
        for (let i = 1; i < bays; i++) {
          const px = -uW / 2 + i * pitch;
          // Don't drop a pilaster through the ground-floor doorway when not stepped
          const p0 = !hasPodiumStep && doorStyle !== "none" && Math.abs(px) < doorClearHalf + 1.5 ? groundTop - 0.5 : pilStart;
          const ph = pilEnd - p0;
          if (ph > 4) {
            add("box", [2.6, ph, 2.2], [px, p0 + ph / 2, uD / 2 + 0.4], pal.trim);
          }
        }
      }
    }
    // Heavy two-step classical entablature cornice
    add("box", [uW + 2.8, 2.6, uD + 2.8], [0, bodyTop - 3.2, 0], pal.band);
    add("box", [uW + 4.8, 3.0, uD + 4.8], [0, bodyTop - 0.8, 0], pal.trim);
  } else if (facade === "plaster") {
    add("box", [uW + 2.8, 2.4, uD + 2.8], [0, bodyTop - 1.0, 0], pal.trim);
  } else if (facade === "glass") {
    // Sleek vertical mullions & horizontal spandrel bands around glass facade
    const mStart = hasPodiumStep ? groundTop - 0.5 : plinthH - 0.5;
    addCornerPilasters(uW, uD, mStart, bodyTop, 2.8, pal.trim);
    if (hasPodiumStep) {
      addCornerPilasters(gW, gD, plinthH - 0.5, groundTop - 1.0, 3.0, pal.trim);
    }
    for (let f = 1; f < floors; f++) {
      add("box", [uW + 2.4, 3.2, uD + 2.4], [0, floorBottoms[f], 0], pal.wall);
    }
    add("box", [uW + 2.8, 3.0, uD + 2.8], [0, bodyTop - 1.0, 0], pal.trim);
  } else if (facade === "timber") {
    if (hasPodiumStep) {
      addCornerPilasters(gW, gD, plinthH - 0.5, groundTop - 1.0, 3.2, pal.trim);
      addCornerPilasters(uW, uD, groundTop - 0.5, bodyTop - 0.8, 3.0, pal.trim);
    } else {
      addCornerPilasters(uW, uD, plinthH - 0.5, bodyTop - 0.8, 3.0, pal.trim);
    }
    // Horizontal timber floor beams
    for (let f = 1; f < floors; f++) {
      add("box", [uW + 2.4, 2.6, uD + 2.4], [0, floorBottoms[f], 0], pal.trim);
    }
    // Timber eave fascia
    add("box", [uW + 3.2, 2.6, uD + 3.2], [0, bodyTop - 1.0, 0], pal.trim);
  } else if (facade === "concrete") {
    // Crisp projecting floor slab edges + corner structural fins
    if (hasPodiumStep) {
      addCornerPilasters(gW, gD, plinthH - 0.5, groundTop - 1.0, 3.2, pal.wallAlt);
      addCornerPilasters(uW, uD, groundTop - 0.5, bodyTop - 0.8, 3.0, pal.wallAlt);
    } else {
      addCornerPilasters(uW, uD, plinthH - 0.5, bodyTop - 0.8, 3.0, pal.wallAlt);
    }
    for (let f = 1; f < floors; f++) {
      add("box", [uW + 3.2, 2.6, uD + 3.2], [0, floorBottoms[f], 0], pal.trim);
    }
    add("box", [uW + 3.4, 2.8, uD + 3.4], [0, bodyTop - 1.0, 0], pal.trim);
  }

  // ---------------------------------------------------------------------------
  // 4. Horizontal Stringcourse Bands (between every floor, or upper frieze on 1F)
  // ---------------------------------------------------------------------------
  const bandInfo = resolveBandStyle(bands, pal, paletteName);
  if (bandInfo) {
    if (floors >= 2) {
      for (let f = 1; f < floors; f++) {
        const bw = f === 1 && hasPodiumStep ? gW : uW;
        const bd = f === 1 && hasPodiumStep ? gD : uD;
        const yBand = f === 1 && hasPodiumStep ? groundTop - 3.0 : floorBottoms[f];
        add("box", [bw + 2.6, bandInfo.h, bd + 2.6], [0, yBand, 0], bandInfo.color, { mat: bandInfo.mat });
      }
    } else {
      // Single-story building gets a crisp frieze band below the cornice
      add("box", [uW + 2.6, bandInfo.h, uD + 2.6], [0, bodyTop - 4.8, 0], bandInfo.color, { mat: bandInfo.mat });
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Door Assembly (+Z front facade, flush with y = 0, human-scale h >= 42mm)
  // ---------------------------------------------------------------------------
  let doorMeta = null;
  const frontZ0 = gD / 2;
  if (doorStyle !== "none") {
    const zDoor = round2(frontZ0 + 0.8);
    if (doorStyle === "stone-arch") {
      // Shikumen / classical stone arch portal
      const opening = 0.68;
      const portalW = round2(clamp(doorW / opening, doorW + 8, gW - 4));
      const portalH = round2(clamp(doorH / 0.84, doorH + 6, groundH - 3.5));
      add("arch", [portalW, portalH, 3.6], [0, portalH / 2, frontZ0 + 0.5], pal.trim, { opening });
      // Stone lintel crown sitting directly atop the arch portal
      add("box", [portalW + 3.0, 2.8, 4.4], [0, portalH + 0.9, frontZ0 + 0.7], pal.trim);
      // Dark wooden double-door backing + center seam + brass doorknobs
      add("box", [doorW, doorH, 1.4], [0, doorH / 2, frontZ0 + 0.1], pal.door);
      add("box", [1.0, doorH - 2, 1.2], [0, doorH / 2, frontZ0 + 0.6], pal.frame);
      for (const s of [-1, 1]) {
        add("box", [1.6, 1.8, 1.4], [s * 2.4, doorH * 0.44, frontZ0 + 1.0], pal.accent);
      }
      doorMeta = { pos: [0, 0, zDoor], w: doorW, h: doorH, color: pal.door, arch: true };
    } else if (doorStyle === "wood") {
      // Framed warm timber door + stone threshold step + brass handle
      add("box", [doorW + 4.4, doorH + 3.2, 2.4], [0, (doorH + 3.2) / 2, frontZ0 + 0.2], pal.frame);
      add("box", [doorW + 6.0, 2.6, 3.2], [0, doorH + 3.0, frontZ0 + 0.5], pal.trim);
      add("box", [doorW, doorH, 1.6], [0, doorH / 2, frontZ0 + 0.5], pal.door);
      add("box", [1.6, 2.2, 1.6], [doorW * 0.30, doorH * 0.46, frontZ0 + 1.1], pal.accent);
      add("box", [doorW + 5.0, 2.2, 3.6], [0, 1.1, frontZ0 + 1.2], pal.plinth);
      doorMeta = { pos: [0, 0, zDoor], w: doorW, h: doorH, color: pal.door, arch: false };
    } else if (doorStyle === "shopfront") {
      // Wide glazed shopfront + sign fascia + flanking display windows when space allows
      const shopW = round2(clamp(gW - 8, doorW + 6, gW - 6));
      add("box", [shopW, doorH + 4.0, 2.2], [0, (doorH + 4.0) / 2, frontZ0 + 0.1], pal.frame);
      // Shop sign fascia above
      add("box", [shopW + 2.0, 4.4, 3.0], [0, doorH + 5.2, frontZ0 + 0.6], pal.accent);
      // Central shop door (solid kickplate + glazed top)
      add("box", [doorW, doorH, 1.4], [0, doorH / 2, frontZ0 + 0.5], pal.door);
      add("box", [doorW - 3.6, doorH * 0.56, 1.0], [0, doorH * 0.62, frontZ0 + 0.9], pal.glass, { mat: "window" });
      // Flanking storefront vitrines
      const sideSpan = (shopW - doorW - 4) / 2;
      if (sideSpan >= 7) {
        for (const s of [-1, 1]) {
          const sx = s * (doorW / 2 + 2 + sideSpan / 2);
          add("box", [sideSpan - 1.4, doorH - 12, 1.2], [sx, 10 + (doorH - 12) / 2, frontZ0 + 0.9], pal.glass, { mat: "window" });
        }
      }
      doorMeta = { pos: [0, 0, zDoor], w: doorW, h: doorH, color: pal.door, arch: false };
    } else if (doorStyle === "modern-glass") {
      // Sleek tall glazed lobby entrance + cantilevered metal canopy
      add("box", [doorW + 4.0, doorH + 2.4, 2.4], [0, (doorH + 2.4) / 2, frontZ0 + 0.2], pal.frame);
      add("box", [doorW - 1.2, doorH - 1.6, 1.4], [0, doorH / 2, frontZ0 + 0.6], pal.glass, { mat: "window" });
      add("box", [1.2, doorH - 1.0, 1.8], [0, doorH / 2, frontZ0 + 0.8], pal.frame);
      // Metal lobby canopy anchored solidly into front wall
      add("box", [doorW + 10, 2.2, 8.0], [0, doorH + 2.4, frontZ0 + 3.0], pal.trim);
      doorMeta = { pos: [0, 0, zDoor], w: doorW, h: doorH, color: pal.frame, arch: false };
    } else if (doorStyle === "double-dark") {
      // Formal / industrial dark double portal + heavy lintel
      add("box", [doorW + 4.8, doorH + 3.2, 2.6], [0, (doorH + 3.2) / 2, frontZ0 + 0.2], pal.frame);
      add("box", [doorW + 6.4, 3.0, 3.4], [0, doorH + 3.4, frontZ0 + 0.6], pal.trim);
      add("box", [doorW, doorH, 1.6], [0, doorH / 2, frontZ0 + 0.5], pal.door);
      add("box", [1.2, doorH - 1.5, 1.8], [0, doorH / 2, frontZ0 + 0.8], pal.trim);
      doorMeta = { pos: [0, 0, zDoor], w: doorW, h: doorH, color: pal.door, arch: false };
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Optional Front Awning (sloped wedge anchored flush to front wall)
  // ---------------------------------------------------------------------------
  if (awning) {
    const awnW = round2(clamp(Math.max(doorW + 16, gW * 0.72), 28, gW - 4));
    const awnH = 5.4;
    const awnD = 8.4;
    // Place comfortably above the door (around groundTop - 5.5) and embedded 1.4mm into front wall
    const awnY = round2(Math.min(groundTop - 4.0, Math.max(doorH + 4.5, 42)));
    const awnZ = round2(frontZ0 + awnD / 2 - 1.4);
    add("wedge", [awnW, awnH, awnD], [0, awnY, awnZ], pal.accent);
    // Decorative stripe / front trim bar sitting cleanly inside the awning's height range
    add("box", [awnW + 0.4, 1.6, 1.4], [0, awnY - awnH / 2 + 1.0, awnZ + awnD / 2 - 0.5], pal.trim);
  }

  // ---------------------------------------------------------------------------
  // 7. Windows (Front +Z, Sides ±X, and Back -Z)
  // ---------------------------------------------------------------------------
  const compactTall = floors >= 6;

  // Helper to place a single window unit on one of the 4 walls ("front" | "back" | "left" | "right")
  const addWindowUnit = (face, uPos, yCenter, winW, winH, bw, bd, style, floorIdx, bayIdx) => {
    const isFrontBack = face === "front" || face === "back";
    const sign = face === "front" || face === "right" ? 1 : -1;
    const wallCoord = (isFrontBack ? bd : bw) / 2;
    const pane = paneMatFor(`${floorIdx}:${face}:${bayIdx}`);

    // Convert (along-wall u, vertical y, outward offset out) into world [x, y, z] and [sx, sy, sz]
    const wPos = (u, y, out) => (isFrontBack ? [u, y, sign * (wallCoord + out)] : [sign * (wallCoord + out), y, u]);
    const wSize = (along, h, thick) => (isFrontBack ? [along, h, thick] : [thick, h, along]);

    if (style === "arched") {
      // Use real arch shape (68 tris) on hero front (+Z) and low-rise sides; keep tri count lean (< 3k tris)
      const useRealArch =
        (face === "front" && (!compactTall || floorIdx <= 3 || floorIdx === floors - 1)) ||
        ((face === "left" || face === "right") && floors <= 2 && bays <= 3);
      if (useRealArch) {
        const rotY = face === "front" ? 0 : face === "back" ? Math.PI : face === "right" ? Math.PI / 2 : -Math.PI / 2;
        add("arch", [winW + 2.8, winH + 2.6, 2.2], wPos(uPos, yCenter, 0.3), pal.trim, {
          opening: 0.68,
          ...(rotY !== 0 ? { rot: [0, rotY, 0] } : {}),
        });
        add("box", wSize(winW - 0.4, winH - 1.2, 1.4), wPos(uPos, yCenter - 0.4, 0.2), pane.color, { mat: pane.mat });
        add("box", wSize(winW + 3.8, 1.6, 2.6), wPos(uPos, yCenter - winH / 2 - 1.1, 0.6), pal.trim);
        return;
      }
      style = "framed";
    }

    if (style === "balcony") {
      // Framed window + cantilevered balcony slab & safety rail anchored into wall
      add("box", wSize(winW + 2.4, winH + 2.2, 2.0), wPos(uPos, yCenter, 0.2), pal.frame);
      add("box", wSize(winW, winH, 1.4), wPos(uPos, yCenter, 0.7), pane.color, { mat: pane.mat });
      const balcW = winW + 4.4;
      const balcD = 6.2;
      const slabH = 2.0;
      const slabY = yCenter - winH / 2 - 1.4;
      // Balcony slab embedded 1.4mm into wall
      add("box", wSize(balcW, slabH, balcD), wPos(uPos, slabY, balcD / 2 - 1.4), pal.trim);
      // Front safety railing anchored directly onto the balcony slab (minY overlaps slab top)
      const railH = 6.2;
      const railY = slabY + slabH / 2 + railH / 2 - 0.5;
      const railOut = balcD - 1.4 - 0.6;
      add("box", wSize(balcW, railH, 1.2), wPos(uPos, railY, railOut), pal.frame);
      // Top handrail bar + side returns on low-rise buildings
      add("box", wSize(balcW + 0.6, 1.2, 1.6), wPos(uPos, railY + railH / 2 - 0.3, railOut), pal.accent);
      if (floors <= 3 && bays <= 3) {
        for (const s of [-1, 1]) {
          add("box", wSize(1.2, railH, balcD - 1.2), wPos(uPos + s * (balcW / 2 - 0.6), railY, (balcD - 1.2) / 2 - 1.0), pal.frame);
        }
      }
      return;
    }

    if (style === "lattice") {
      add("box", wSize(winW + 2.4, winH + 2.4, 2.0), wPos(uPos, yCenter, 0.2), pal.frame);
      add("box", wSize(winW, winH, 1.4), wPos(uPos, yCenter, 0.6), pane.color, { mat: pane.mat });
      // Crisp vertical + horizontal wooden muntins proud of glass
      add("box", wSize(1.1, winH + 0.6, 1.4), wPos(uPos, yCenter, 0.9), pal.frame);
      if (face === "front" || floors <= 3) {
        add("box", wSize(winW + 0.6, 1.1, 1.4), wPos(uPos, yCenter, 0.9), pal.frame);
      }
      return;
    }

    // Default "framed" (also handles brick/stone lintel & sill detailing)
    add("box", wSize(winW + 2.4, winH + 2.2, 2.0), wPos(uPos, yCenter, 0.2), pal.frame);
    add("box", wSize(winW, winH, 1.4), wPos(uPos, yCenter, 0.7), pane.color, { mat: pane.mat });
    // Sill under window (front & sides; omit redundant sill on tall back faces)
    if (face === "front" || floors <= 3) {
      add("box", wSize(winW + 3.6, 1.6, 2.6), wPos(uPos, yCenter - winH / 2 - 1.1, 0.6), pal.trim);
    }
    // Deep lintel on hero front brick/stone facades
    if ((facade === "brick" || facade === "stone") && face === "front" && !compactTall) {
      add("box", wSize(winW + 3.2, 1.8, 2.4), wPos(uPos, yCenter + winH / 2 + 1.1, 0.5), pal.trim);
    }
  };

  // Helper for ribbon / curtain continuous floor glazing
  const addBandGlazing = (face, yCenter, bandH, bw, bd, isCurtain, floorIdx) => {
    const isFrontBack = face === "front" || face === "back";
    const span = isFrontBack ? bw : bd;
    const wallCoord = (isFrontBack ? bd : bw) / 2;
    const sign = face === "front" || face === "right" ? 1 : -1;
    const wPos = (u, y, out) => (isFrontBack ? [u, y, sign * (wallCoord + out)] : [sign * (wallCoord + out), y, u]);
    const wSize = (along, h, thick) => (isFrontBack ? [along, h, thick] : [thick, h, along]);

    const margin = isCurtain ? 4.2 : 5.0;
    const totalW = span - margin * 2;
    if (totalW < 10) return;

    const count = isFrontBack ? bays : Math.max(1, Math.min(4, Math.round(bays * (bd / bw))));

    // Skip middle door zone on ground floor front
    if (floorIdx === 0 && face === "front" && doorStyle !== "none") {
      if (doorStyle === "shopfront") return; // shopfront already spans ground front
      const sideSpace = gW / 2 - margin - (doorClearHalf + 2);
      if (sideSpace >= 8) {
        for (const s of [-1, 1]) {
          const cx = s * (doorClearHalf + 2 + sideSpace / 2);
          const pane = paneMatFor(`0:front:${s < 0 ? 0 : 1}`);
          add("box", wSize(sideSpace + 1.6, bandH + 1.8, 1.8), wPos(cx, yCenter, 0.1), pal.frame);
          add("box", wSize(sideSpace, bandH, 1.4), wPos(cx, yCenter, 0.6), pane.color, { mat: pane.mat });
        }
      }
      return;
    }

    // Backing frame + continuous glass strip
    add("box", wSize(totalW + 2.0, bandH + 2.0, 1.8), wPos(0, yCenter, 0.1), pal.frame);
    const pane = paneMatFor(`${floorIdx}:${face}:0`);
    add("box", wSize(totalW, bandH, 1.4), wPos(0, yCenter, 0.6), pane.color, { mat: pane.mat });

    // Vertical mullions separating bays (for curtain wall or multi-bay ribbon)
    if (count >= 2 && (isCurtain || !compactTall)) {
      const pitch = totalW / count;
      for (let i = 1; i < count; i++) {
        const u = -totalW / 2 + i * pitch;
        add("box", wSize(1.5, bandH + 2.2, 2.2), wPos(u, yCenter, 0.7), pal.frame);
      }
    }
    // Ribbon top & bottom crisp horizontal rails
    if (!isCurtain && !compactTall) {
      add("box", wSize(totalW + 2.4, 1.2, 2.4), wPos(0, yCenter - bandH / 2 - 0.8, 0.6), pal.trim);
    }
  };

  // Emit windows per floor across front (+Z), sides (±X), and back (-Z)
  for (let f = 0; f < floors; f++) {
    const bw = f === 0 ? gW : uW;
    const bd = f === 0 ? gD : uD;
    const fBot = floorBottoms[f];
    const fh = floorHeights[f];
    const yWin = f === 0 ? Math.max(plinthH + 17, 27) : fBot + fh * 0.52;

    if (winStyle === "ribbon" || winStyle === "curtain" || facade === "glass") {
      const isCurtain = winStyle === "curtain" || (facade === "glass" && winStyle !== "ribbon");
      const bandH = isCurtain ? clamp(fh - 10, 18, 34) : clamp(fh * 0.42, 13, 20);
      addBandGlazing("front", yWin, bandH, bw, bd, isCurtain, f);
      addBandGlazing("left", yWin, bandH, bw, bd, isCurtain, f);
      addBandGlazing("right", yWin, bandH, bw, bd, isCurtain, f);
      if (floors >= 2 || f === 0) {
        addBandGlazing("back", yWin, bandH, bw, bd, isCurtain, f);
      }
      continue;
    }

    const winH = clamp(fh * 0.48, 15, 22);
    const sideBays = clamp(Math.round(bays * (bd / bw)), 1, 4);

    // Front (+Z) windows
    if (f === 0 && doorStyle !== "none") {
      if (doorStyle !== "shopfront") {
        // Flanking windows left and right of entrance if room permits
        const sideAvail = bw / 2 - 4.5 - (doorClearHalf + 2.0);
        if (sideAvail >= 10) {
          const fw = clamp(sideAvail * 0.68, 8.5, 16);
          const fStyle = winStyle === "balcony" ? "framed" : winStyle;
          for (const [idx, s] of [-1, 1].entries()) {
            const cx = s * (doorClearHalf + 2.0 + sideAvail / 2);
            addWindowUnit("front", cx, yWin, fw, winH, bw, bd, fStyle, f, idx);
          }
        }
      }
    } else {
      const margin = 6.0;
      const span = bw - margin * 2;
      const pitch = span / bays;
      const fw = clamp(pitch * 0.54, 8.5, 18);
      // On tall balcony towers, alternate floors or keep hero front balconies clean
      const frontStyle = winStyle === "balcony" && f === 0 ? "framed" : winStyle;
      for (let i = 0; i < bays; i++) {
        const cx = -span / 2 + (i + 0.5) * pitch;
        addWindowUnit("front", cx, yWin, fw, winH, bw, bd, frontStyle, f, i);
      }
    }

    // Side (±X) windows (balcony style uses clean framed windows on sides)
    const sideStyle = winStyle === "balcony" ? (floors === 1 ? "balcony" : "framed") : winStyle;
    const sideMargin = 6.0;
    const sideSpan = bd - sideMargin * 2;
    const sidePitch = sideSpan / sideBays;
    const sw = clamp(sidePitch * 0.52, 8.0, 17);
    if (compactTall) {
      // Compact sleek side window strip on 6+ story towers to keep part count tight
      addBandGlazing("left", yWin, winH * 0.85, bw, bd, false, f);
      addBandGlazing("right", yWin, winH * 0.85, bw, bd, false, f);
    } else {
      for (const face of ["left", "right"]) {
        for (let i = 0; i < sideBays; i++) {
          const cz = -sideSpan / 2 + (i + 0.5) * sidePitch;
          addWindowUnit(face, cz, yWin, sw, winH, bw, bd, sideStyle, f, i);
        }
      }
    }

    // Back (-Z) windows (always on 2+ floors, and on 1 floor for 360° polish)
    if (floors >= 2 || f === 0) {
      if (compactTall) {
        addBandGlazing("back", yWin, winH * 0.85, bw, bd, false, f);
      } else {
        const backBays = Math.min(bays, 3);
        const backMargin = 7.0;
        const backSpan = bw - backMargin * 2;
        const backPitch = backSpan / backBays;
        const backW = clamp(backPitch * 0.50, 8.5, 17);
        const backStyle = winStyle === "balcony" ? "framed" : winStyle;
        for (let i = 0; i < backBays; i++) {
          const cx = -backSpan / 2 + (i + 0.5) * backPitch;
          addWindowUnit("back", cx, yWin, backW, winH, bw, bd, backStyle, f, i);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Roof Assembly + Optional Dormers & Deterministic Chimney
  // ---------------------------------------------------------------------------
  const addFrontDormers = (roofBaseY, slopeDepthZ, roofRiseH, embedZ) => {
    const count = uW >= 62 && bays >= 2 ? 2 : 1;
    const dW = clamp(uW * 0.20, 11, 16);
    const dH = clamp(roofRiseH * 0.48, 10, 14);
    const dD = clamp(slopeDepthZ * 0.56, 11, 18);
    const yBase = roofBaseY + 2.0;
    const zFront = embedZ;
    const xs = count === 2 ? [-uW * 0.24, uW * 0.24] : [0];
    for (let i = 0; i < xs.length; i++) {
      const dx = xs[i];
      // Dormer box extends deeply backward into the roof slope (zero gap!)
      add("box", [dW, dH, dD], [dx, yBase + dH / 2, zFront - dD / 2], pal.wall);
      // Tiny pitched gable cap over the dormer
      add("gable", [dW + 2.4, dH * 0.48, dD + 1.8], [dx, yBase + dH + dH * 0.24 - 0.6, zFront - dD / 2 + 0.3], pal.roof);
      // Dormer front window frame + glowing pane
      add("box", [dW - 3.0, dH - 3.4, 1.4], [dx, yBase + dH * 0.48, zFront + 0.2], pal.frame);
      add("box", [dW - 4.8, dH - 5.2, 1.2], [dx, yBase + dH * 0.48, zFront + 0.6], pal.glass, { mat: "window" });
    }
  };

  const maybeAddChimney = (roofBaseY, roofH) => {
    const chimneyPalettes = new Set(["haipai", "european", "nordic", "industrial"]);
    if (!chimneyPalettes.has(paletteName) || rng() > 0.65) return;
    const side = rng() < 0.5 ? -1 : 1;
    const cx = side * (uW * 0.28);
    const cz = -uD * 0.16;
    const chH = roofH * 0.72 + 7;
    // Start cleanly inside roof base (strictly > body.minY and <= roof.maxY)
    const chBase = roofBaseY + 1.5;
    add("box", [6.4, chH, 6.4], [cx, chBase + chH / 2, cz], pal.wallAlt);
    add("box", [8.0, 2.2, 8.0], [cx, chBase + chH + 0.5, cz], pal.trim);
  };

  const roofBase = bodyTop - 1.0;
  let roofTop = bodyTop;

  if (roofStyle === "gable") {
    const ridgeAlongX = dormer ? uD <= uW * 1.45 : uW >= uD;
    const spanAcross = ridgeAlongX ? uD : uW;
    const roofH = round2(clamp(spanAcross * 0.42, 16, 34));
    const overW = uW + 5.0;
    const overD = uD + 5.0;
    if (ridgeAlongX) {
      // Ridge runs along X so broad pitched slope faces +Z street
      add("gable", [overD, roofH, overW], [0, roofBase + roofH / 2, 0], pal.roof, { rot: [0, Math.PI / 2, 0] });
      // Ridge cap beam anchored into peak
      add("box", [overW + 0.8, 2.4, 3.0], [0, roofBase + roofH - 0.2, 0], pal.trim);
      if (dormer) addFrontDormers(roofBase, overD / 2, roofH, uD / 2 + 0.6);
    } else {
      // Ridge runs along Z so gable triangle faces +Z street
      add("gable", [overW, roofH, overD], [0, roofBase + roofH / 2, 0], pal.roof);
      add("box", [3.0, 2.4, overD + 0.8], [0, roofBase + roofH - 0.2, 0], pal.trim);
      if (dormer) {
        // Place cute attic dormer/window right on front gable triangle
        const aw = clamp(uW * 0.24, 10, 16);
        const ah = clamp(roofH * 0.36, 8, 12);
        add("box", [aw + 2.0, ah + 2.0, 2.2], [0, roofBase + roofH * 0.38, overD / 2 - 0.4], pal.frame);
        add("box", [aw, ah, 1.4], [0, roofBase + roofH * 0.38, overD / 2 + 0.3], pal.glass, { mat: "window" });
      }
    }
    roofTop = roofBase + roofH + 1.0;
    maybeAddChimney(roofBase, roofH);
  } else if (roofStyle === "flat") {
    const paraH = 5.4;
    const paraT = 3.0;
    // Roof deck slab
    add("box", [uW - 1.0, 2.0, uD - 1.0], [0, roofBase + 1.0, 0], pal.roof);
    // 4 perimeter parapet walls overlapping bodyTop
    add("box", [uW + 1.2, paraH, paraT], [0, roofBase + paraH / 2, uD / 2 - paraT / 2 + 0.6], pal.wall);
    add("box", [uW + 1.2, paraH, paraT], [0, roofBase + paraH / 2, -(uD / 2 - paraT / 2 + 0.6)], pal.wall);
    add("box", [paraT, paraH, uD - paraT * 2 + 1.2], [-(uW / 2 - paraT / 2 + 0.6), roofBase + paraH / 2, 0], pal.wall);
    add("box", [paraT, paraH, uD - paraT * 2 + 1.2], [uW / 2 - paraT / 2 + 0.6, roofBase + paraH / 2, 0], pal.wall);
    // Crisp parapet coping rim
    add("box", [uW + 2.2, 1.4, paraT + 1.0], [0, roofBase + paraH + 0.3, uD / 2 - paraT / 2 + 0.6], pal.trim);
    add("box", [uW + 2.2, 1.4, paraT + 1.0], [0, roofBase + paraH + 0.3, -(uD / 2 - paraT / 2 + 0.6)], pal.trim);
    // Rooftop mechanical penthouse & skylight seated solidly on deck
    const mechW = clamp(uW * 0.28, 12, 24);
    const mechD = clamp(uD * 0.28, 10, 20);
    const mechH = 8.5;
    const mechX = (rng() < 0.5 ? -1 : 1) * (uW * 0.16);
    const mechZ = -uD * 0.12;
    add("box", [mechW, mechH, mechD], [mechX, roofBase + 1.5 + mechH / 2, mechZ], pal.wallAlt);
    add("box", [mechW + 1.6, 1.6, mechD + 1.6], [mechX, roofBase + 1.5 + mechH + 0.4, mechZ], pal.trim);
    // Skylight box
    const skyW = clamp(uW * 0.24, 10, 20);
    const skyD = clamp(uD * 0.22, 8, 16);
    add("box", [skyW, 3.2, skyD], [-mechX * 0.8, roofBase + 3.0, uD * 0.10], pal.frame);
    add("box", [skyW - 2.0, 2.0, skyD - 2.0], [-mechX * 0.8, roofBase + 4.4, uD * 0.10], pal.glass, { mat: "window" });
    if (dormer) {
      // Penthouse dormer studio on flat roof
      add("box", [skyW + 2, 7.0, skyD + 2], [-mechX * 0.8, roofBase + 5.0, uD * 0.10], pal.wall);
      add("gable", [skyW + 4.0, 4.8, skyD + 3.6], [-mechX * 0.8, roofBase + 10.6, uD * 0.10], pal.roof);
    }
    // Flat roof deck top surface (guarantees centered/arbitrary attach:"roof" parts rest flush on deck)
    roofTop = roofBase + 2.0;
  } else if (roofStyle === "hip") {
    // Stepped tapered hipped roof with overhanging eaves + ridge cap
    const roofH = round2(clamp(Math.min(uW, uD) * 0.42, 16, 30));
    const overW = uW + 5.2;
    const overD = uD + 5.2;
    const t0H = 3.0;
    const t1H = roofH * 0.34;
    const t2H = roofH * 0.34;
    const t3H = roofH * 0.32;
    // Eave overhang skirt
    add("box", [overW, t0H, overD], [0, roofBase + t0H / 2, 0], pal.roof);
    // 3 gracefully tapered hip tiers
    const y1 = roofBase + t0H - 0.6;
    add("box", [overW - 5.5, t1H, overD - 5.5], [0, y1 + t1H / 2, 0], pal.roof);
    const y2 = y1 + t1H - 0.6;
    add("box", [overW - 14.0, t2H, overD - 14.0], [0, y2 + t2H / 2, 0], pal.roof);
    const y3 = y2 + t2H - 0.6;
    const capW = Math.max(10, overW - 24.0);
    const capD = Math.max(8, overD - 24.0);
    add("gable", [capD, t3H, capW], [0, y3 + t3H / 2, 0], pal.roof, { rot: [0, Math.PI / 2, 0] });
    add("box", [capW + 1.0, 2.2, 2.6], [0, y3 + t3H - 0.2, 0], pal.trim);
    roofTop = y3 + t3H + 0.9;
    if (dormer) addFrontDormers(roofBase + 1.0, overD / 2, roofH, uD / 2 + 0.2);
    maybeAddChimney(roofBase, roofH);
  } else if (roofStyle === "mansard") {
    // Parisian / Bund classical mansard roof: cornice + sloped wedge aprons + flat crown
    const mansardH = round2(clamp(Math.min(uW, uD) * 0.36, 15, 24));
    const inset = clamp(Math.min(uW, uD) * 0.14, 5.5, 9.5);
    const crownW = uW - inset * 2;
    const crownD = uD - inset * 2;
    // Heavy base cornice ledge
    add("box", [uW + 4.4, 3.0, uD + 4.4], [0, roofBase + 1.5, 0], pal.trim);
    const mBase = roofBase + 2.2;
    // Core crown mass
    add("box", [crownW, mansardH, crownD], [0, mBase + mansardH / 2, 0], pal.roof);
    // Lower chamfer skirt to cleanly seal all 4 corners between wedges
    add("box", [uW + 1.0, mansardH * 0.42, uD + 1.0], [0, mBase + mansardH * 0.21, 0], pal.roof);
    // 4 sloped wedge aprons (front +Z, back -Z, right +X, left -X)
    const apronT = inset + 1.2;
    add("wedge", [crownW + 1.0, mansardH, apronT], [0, mBase + mansardH / 2, crownD / 2 + apronT / 2 - 0.6], pal.roof);
    add("wedge", [crownW + 1.0, mansardH, apronT], [0, mBase + mansardH / 2, -(crownD / 2 + apronT / 2 - 0.6)], pal.roof, { rot: [0, Math.PI, 0] });
    add("wedge", [crownD + 1.0, mansardH, apronT], [crownW / 2 + apronT / 2 - 0.6, mBase + mansardH / 2, 0], pal.roof, { rot: [0, Math.PI / 2, 0] });
    add("wedge", [crownD + 1.0, mansardH, apronT], [-(crownW / 2 + apronT / 2 - 0.6), mBase + mansardH / 2, 0], pal.roof, { rot: [0, -Math.PI / 2, 0] });
    // Upper crown molding & iron cresting cap
    add("box", [crownW + 2.6, 2.2, crownD + 2.6], [0, mBase + mansardH + 0.4, 0], pal.trim);
    add("box", [crownW - 3.0, 2.0, crownD - 3.0], [0, mBase + mansardH + 1.8, 0], pal.accent);
    roofTop = mBase + mansardH + 2.8;
    if (dormer) addFrontDormers(mBase, uD / 2, mansardH + 4, uD / 2 + 0.4);
    maybeAddChimney(mBase, mansardH);
  } else if (roofStyle === "pagoda") {
    // Multi-tier upturned eastern eaves + hipped ridge
    const eave1W = uW + 9.0;
    const eave1D = uD + 9.0;
    // Warm timber under-eave soffit
    add("box", [uW + 5.4, 2.4, uD + 5.4], [0, roofBase + 1.2, 0], pal.trim);
    // Lower broad tile eave
    const yE1 = roofBase + 2.0;
    add("box", [eave1W, 2.8, eave1D], [0, yE1 + 1.4, 0], pal.roof);
    // 4 upturned eastern corner eave tips (high edge curls outward, overlapping lower eave cleanly)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rotY = sz > 0 ? (sx > 0 ? -Math.PI * 0.75 : Math.PI * 0.75) : (sx > 0 ? -Math.PI * 0.25 : Math.PI * 0.25);
        add("wedge", [4.6, 2.6, 4.6], [sx * (eave1W / 2 - 1.6), yE1 + 2.4, sz * (eave1D / 2 - 1.6)], pal.roof, { rot: [0, rotY, 0] });
      }
    }
    // Recessed upper attic tier
    const tierW = round2(uW * 0.70);
    const tierD = round2(uD * 0.70);
    const tierH = 10.5;
    const yTier = yE1 + 2.2;
    add("box", [tierW, tierH, tierD], [0, yTier + tierH / 2, 0], pal.wall);
    // Decorative upper tier lattice clerestory panes on all 4 sides
    add("box", [tierW * 0.62, 5.4, tierD + 1.4], [0, yTier + tierH * 0.52, 0], pal.glass, { mat: "window" });
    add("box", [tierW + 1.4, 5.4, tierD * 0.62], [0, yTier + tierH * 0.52, 0], pal.glass, { mat: "window" });
    // Upper overhanging pagoda eave
    const yE2 = yTier + tierH - 0.8;
    add("box", [tierW + 7.6, 2.6, tierD + 7.6], [0, yE2 + 1.3, 0], pal.roof);
    // Top pitched ridge roof + ornamental ridge beam & end finials
    const topH = round2(clamp(tierD * 0.42, 11, 20));
    const yTop = yE2 + 2.0;
    add("gable", [tierD + 4.4, topH, tierW + 4.4], [0, yTop + topH / 2, 0], pal.roof, { rot: [0, Math.PI / 2, 0] });
    add("box", [tierW + 5.6, 2.4, 2.8], [0, yTop + topH - 0.2, 0], pal.trim);
    for (const s of [-1, 1]) {
      add("box", [2.6, 3.8, 3.2], [s * (tierW / 2 + 2.2), yTop + topH + 0.8, 0], pal.accent);
    }
    roofTop = yTop + topH + 1.0;
  } else if (roofStyle === "dome") {
    // Classical drum + copper/stone hemispherical dome + lantern finial
    const minSpan = Math.min(uW, uD);
    const drumD = round2(clamp(minSpan * 0.72, 22, 68));
    const drumH = round2(clamp(drumD * 0.36, 12, 22));
    const domeH = round2(clamp(drumD * 0.66, 16, drumH * 1.55));
    // Parapet deck + square drum plinth
    add("box", [uW + 3.0, 3.2, uD + 3.0], [0, roofBase + 1.6, 0], pal.trim);
    const ySq = roofBase + 2.4;
    add("box", [drumD + 6.0, 5.2, drumD + 6.0], [0, ySq + 2.6, 0], pal.wall);
    // Cylindrical classical drum + proud clerestory window ring + cornice ring
    const yDrum = ySq + 4.2;
    add("cyl", [drumD, drumH, drumD], [0, yDrum + drumH / 2, 0], pal.trim);
    add("cyl", [drumD + 0.6, drumH * 0.42, drumD + 0.6], [0, yDrum + drumH * 0.50, 0], pal.glass, { mat: "window" });
    add("cyl", [drumD + 2.8, 2.4, drumD + 2.8], [0, yDrum + drumH - 0.6, 0], pal.trim);
    // Hemispherical dome (centered at drum top; minY = yDrum + drumH - domeH/2 > yDrum always!)
    const domeCenterY = yDrum + drumH - 0.4;
    add("sphere", [drumD * 0.96, domeH, drumD * 0.96], [0, domeCenterY, 0], pal.roof);
    // Lantern cupola + golden spire finial
    const domeTop = domeCenterY + domeH / 2;
    const cupW = clamp(drumD * 0.24, 6.5, 14);
    add("cyl", [cupW, 6.4, cupW], [0, domeTop + 1.2, 0], pal.trim);
    add("cone", [cupW * 0.95, 9.0, cupW * 0.95], [0, domeTop + 8.0, 0], pal.accent);
    roofTop = domeTop + 12.5;
  } else if (roofStyle === "spire") {
    // Art Deco / classic stepped crown + tapered needle
    add("box", [uW + 3.0, 3.0, uD + 3.0], [0, roofBase + 1.5, 0], pal.trim);
    const t1W = round2(uW * 0.74), t1D = round2(uD * 0.74), t1H = 11.0;
    const y1 = roofBase + 2.2;
    add("box", [t1W, t1H, t1D], [0, y1 + t1H / 2, 0], pal.wall);
    add("box", [t1W + 1.6, 2.2, t1D + 1.6], [0, y1 + t1H - 0.8, 0], pal.accent, { mat: paletteName === "cyber" ? "glow" : "toon" });

    const t2W = round2(uW * 0.48), t2D = round2(uD * 0.48), t2H = 12.0;
    const y2 = y1 + t1H - 0.6;
    add("box", [t2W, t2H, t2D], [0, y2 + t2H / 2, 0], pal.roof);
    add("box", [t2W + 1.4, 2.0, t2D + 1.4], [0, y2 + t2H - 0.6, 0], pal.trim);

    const t3W = round2(Math.min(t2W, t2D) * 0.56), t3H = 9.0;
    const y3 = y2 + t2H - 0.6;
    add("box", [t3W, t3H, t3W], [0, y3 + t3H / 2, 0], pal.trim);

    const needleW = clamp(t3W * 0.58, 4.5, 11);
    const needleH = clamp(Math.max(uW, uD) * 0.48, 22, 46);
    add("cone", [needleW, needleH, needleW], [0, y3 + t3H - 1.0 + needleH / 2, 0], pal.accent);
    roofTop = y3 + t3H - 1.0 + needleH;
  } else if (roofStyle === "setback") {
    // Modern / Art Deco stepped upper tower tiers
    add("box", [uW + 2.4, 3.0, uD + 2.4], [0, roofBase + 1.5, 0], pal.trim);

    // Setback Tier 1
    const s1W = round2(uW * 0.74), s1D = round2(uD * 0.74), s1H = round2(clamp(upperH * 0.68, 22, 32));
    const y1 = roofBase + 2.0;
    add("box", [s1W, s1H, s1D], [0, y1 + s1H / 2, 0], pal.wall);
    // Ribbon glazing around Tier 1
    add("box", [s1W + 1.4, s1H * 0.44, s1D - 5.0], [0, y1 + s1H * 0.52, 0], pal.glass, { mat: "window" });
    add("box", [s1W - 5.0, s1H * 0.44, s1D + 1.4], [0, y1 + s1H * 0.52, 0], pal.glass, { mat: "window" });
    add("box", [s1W + 2.2, 2.6, s1D + 2.2], [0, y1 + s1H - 0.6, 0], pal.trim);

    // Setback Tier 2
    const s2W = round2(uW * 0.48), s2D = round2(uD * 0.48), s2H = round2(clamp(upperH * 0.50, 16, 24));
    const y2 = y1 + s1H - 0.6;
    add("box", [s2W, s2H, s2D], [0, y2 + s2H / 2, 0], pal.wallAlt);
    // Crown accent band (glows on cyber / modern, metallic trim otherwise)
    const crownMat = paletteName === "cyber" || bands === "neon" ? "glow" : "toon";
    add("box", [s2W + 1.8, 2.4, s2D + 1.8], [0, y2 + s2H - 3.2, 0], pal.accent, { mat: crownMat });
    add("box", [s2W + 2.2, 2.4, s2D + 2.2], [0, y2 + s2H - 0.4, 0], pal.trim);

    // Rooftop crown mast anchored into Tier 2
    const mastH = clamp(s2H * 0.9, 14, 24);
    add("cyl", [2.4, mastH, 2.4], [0, y2 + s2H - 1.0 + mastH / 2, 0], pal.trim);
    add("sphere", [3.2, 3.2, 3.2], [0, y2 + s2H - 1.0 + mastH + 0.6, 0], pal.accent, { mat: "glow" });
    roofTop = y2 + s2H - 1.0 + mastH + 2.2;
  }

  // Exact surface anchors for mix-in parts & host inspection reporting
  const anchors = {
    frontZ: round2(uD / 2),
    backZ: round2(-uD / 2),
    leftX: round2(-uW / 2),
    rightX: round2(uW / 2),
    eaveY: round2(bodyTop),
    roofTopY: round2(roofTop),
    podiumFrontZ: round2(podium ? gD / 2 : uD / 2),
    podiumTopY: round2(podium ? (hasPodiumStep ? groundTop : plinthH) : 0),
    doorTopY: round2(doorMeta ? doorMeta.h : 0),
  };

  // ---------------------------------------------------------------------------
  // 9. Append optional mix-in raw block parts (with optional attach snapping)
  // ---------------------------------------------------------------------------
  if (spec.parts?.length) {
    for (const extraPart of spec.parts) {
      const { attach, ...emitted } = extraPart;
      if (attach) {
        const basePos = Array.isArray(emitted.pos) && emitted.pos.length === 3
          ? [emitted.pos[0], emitted.pos[1], emitted.pos[2]]
          : [0, 0, 0];
        const ext = partExtents(emitted);
        if (attach === "front") {
          basePos[2] = round2(anchors.frontZ - ext.minZ - 0.6 + basePos[2]);
        } else if (attach === "back") {
          basePos[2] = round2(anchors.backZ - ext.maxZ + 0.6 + basePos[2]);
        } else if (attach === "left") {
          basePos[0] = round2(anchors.leftX - ext.maxX + 0.6 + basePos[0]);
        } else if (attach === "right") {
          basePos[0] = round2(anchors.rightX - ext.minX - 0.6 + basePos[0]);
        } else if (attach === "roof") {
          basePos[1] = round2(anchors.roofTopY - ext.minY - 0.6 + basePos[1]);
        } else if (attach === "eave") {
          basePos[1] = round2(anchors.eaveY - ext.minY - 0.6 + basePos[1]);
        } else if (attach === "podium") {
          basePos[2] = round2(anchors.podiumFrontZ - ext.minZ - 0.6 + basePos[2]);
        }
        emitted.pos = basePos;
      }
      parts.push(emitted);
    }
  }

  return {
    parts,
    ...(doorMeta ? { door: doorMeta } : {}),
    lines,
    parametric: spec,
    anchors,
  };
}

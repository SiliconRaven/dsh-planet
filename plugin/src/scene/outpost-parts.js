/**
 * 工业前哨的零件 (outpost-kit.js 的厂区模型和 outpost.js 的集装箱宿舍共用): one small modelling interface
 * in millimetres over either the work helpers' P (fillers, build.js buildMM) or a kit in planet units
 * (houses), the palette turned into industrial colours, and the parts every model reuses — hazard
 * bands, ladders, railings, steel stairs, air-conditioning units, floodlights, beacons, containers.
 *
 * Colours come from the palette (PALETTES.outpost): wall → cladding and containers, roof → roof sheet,
 * trim → structural steel, accent → hazard stripes, cranes, railings; concrete and rust are mixed from
 * them, so a palette change shows on every model. In the snow the tops turn white (c.top()).
 *
 * Light (glass aLit): 1 windows (warm at night on lively islands), 4 a light in its own colour
 * (floodlights, strips, status lights), 5 a blinking aviation beacon.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry,
  IcosahedronGeometry, LatheGeometry, Matrix4, OctahedronGeometry, PlaneGeometry, RingGeometry, SphereGeometry, TorusGeometry, Vector2,
} from "three";
import { MAT } from "./geo.js";

/** glass aLit: a blinking beacon (outpost.js LIT_BLINK), a light in its own colour (guofeng.js LIT_STRIP) */
export const BLINK = 5, STRIP = 4, WINDOW = 1;
export const SNOW = 0xf4f8fd;
export const AVIATION = 0xff3b30;
const GO = 0x4cff9a;

export const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();
/** a light's colour at k of its brightness (×1.75 at night: full colour blooms into a smear) */
export const dim = (c, k = 0.62) => new Color(c).multiplyScalar(k).getHex();
const hexOf = (v, def) => {
  if (v == null) return def;
  try { return new Color(v).getHex(); } catch { return def; }
};

/** Corrugated sheet through the roof paint (toon.js aRoofPaint): its rows as ribs 4.2 mm apart. uv in planet units. */
export const RIBS = (x, y, z) => [0.0013, x + z];
/** the same rows lying down: roller-door slats, the courses of a tank or a corrugated bin, ladder rungs */
export const SLATS = (x, y, z) => [0.0013, y];
const ribbed = { mat: MAT.roof, uv: RIBS };
const slatted = { mat: MAT.roof, uv: SLATS };

/**
 * The industrial colours of an outpost palette. Everything is a number (palettes hold strings).
 */
export function kitColors(pal = {}, snow = false) {
  const wall = hexOf(pal.wall, 0xe9ecef), roof = hexOf(pal.roof, 0x4a5058), trim = hexOf(pal.trim, 0x2e3238), accent = hexOf(pal.accent, 0xf2c230);
  const hsl = {};
  new Color(accent).getHSL(hsl);
  // the aviation bands: the accent when it is already an orange or a red, else signal red
  const signal = hsl.h < 0.09 || hsl.h > 0.95 ? mix(accent, 0xd0402c, 0.25) : 0xc9412f;
  return {
    wall, roof, trim, accent, snow, signal,
    clad: wall,
    cladAlt: mix(wall, roof, 0.32),
    cladWarm: mix(wall, accent, 0.28),
    steel: mix(trim, 0x8a939e, 0.42),
    steelLight: mix(trim, 0xb9c0c8, 0.66),
    dark: mix(trim, 0x000000, 0.12),
    hole: mix(trim, 0x000000, 0.55),
    concrete: mix(0xb6b3ab, wall, 0.18),
    concreteDark: mix(0x8f8c86, roof, 0.18),
    rust: mix(0xa4532c, roof, 0.22),
    rustDark: mix(0x70391f, trim, 0.22),
    alu: mix(0xc9ced3, wall, 0.22),
    blue: mix(roof, 0x2f6d9c, 0.62),
    green: mix(roof, 0x4b8a4f, 0.58),
    glass: 0x8fc4d6,
    flood: dim(0xffe9b8, 0.72),
    cool: dim(0xd6ecff, 0.6),
    go: GO,
    white: 0xf2f4f6,
    /** a top face: white in the snow */
    top: (col) => (snow ? SNOW : col),
  };
}

/**
 * The modelling interface, millimetres, +Z the street, y = 0 the ground. put(geo, hex, mat, uv, opt)
 * and glass(geo, hex, lit) are the work helpers' raw channels (or a kit's, see fromKit).
 */
export function makeK(put, glass, smoke = () => {}) {
  const rot = (g, o) => { if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); if (o.ry) g.rotateY(o.ry); return g; };
  const place = (g, x, y, z, o) => { rot(g, o); g.translate(x, y, z); return g; };
  /** a long part along a → b: built along +Z (length), tilted up and turned */
  const along = (g, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    g.rotateX(-Math.atan2(dy, Math.hypot(dx, dz)));
    g.rotateY(Math.atan2(dx, dz));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return g;
  };
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const K = {
    put(g, col, o = {}) { put(g, col, o.mat ?? MAT.plain, o.uv ?? null, { hull: o.hull, lines: o.lines }); return g; },
    glassGeo(g, col, lit = WINDOW) { glass(g, col, lit); return g; },
    box(w, h, d, x, y, z, col, o = {}) { return K.put(place(new BoxGeometry(w, h, d), x, y, z, o), col, o); },
    /** a cylinder (o.seg sides, o.open: no caps) */
    cyl(r0, r1, h, x, y, z, col, o = {}) { return K.put(place(new CylinderGeometry(r0, r1, h, o.seg ?? 8, 1, !!o.open), x, y, z, o), col, o); },
    cone(r, h, x, y, z, col, o = {}) { return K.put(place(new ConeGeometry(r, h, o.seg ?? 8, 1, !!o.open), x, y, z, o), col, o); },
    /** a bar w wide, h high from a to b (its section stays level across) */
    bar(a, b, w, h, col, o = {}) { return K.put(along(new BoxGeometry(w, h, len(a, b)), a, b), col, o); },
    /** a square beam t thick from a to b */
    beam(a, b, t, col, o = {}) { return K.bar(a, b, t, t, col, o); },
    /** a round pipe of radius r from a to b, capped unless o.open */
    pipe(a, b, r, col, o = {}) {
      const g = new CylinderGeometry(r, r, len(a, b), o.seg ?? 6, 1, !!o.open);
      g.rotateX(Math.PI / 2);
      return K.put(along(g, a, b), col, o);
    },
    /** a lathe: [radius, y] points, seg around, standing at (x, y, z) */
    lathe(pts, seg, x, y, z, col, o = {}) {
      return K.put(place(new LatheGeometry(pts.map(([r, h]) => new Vector2(r, h)), seg), x, y, z, o), col, o);
    },
    /** a ring of round bar (a railing round a tank): radius R, bar r */
    hoop(R, r, x, y, z, col, o = {}) {
      const g = new TorusGeometry(R, r, 3, o.seg ?? 16);
      g.rotateX(Math.PI / 2);
      return K.put(place(g, x, y, z, o), col, { hull: false, ...o });
    },
    /** a flat disc facing up (radius r, seg sides), or a flat ring when o.inner */
    disc(r, x, y, z, col, o = {}) {
      const g = o.inner ? new RingGeometry(o.inner, r, o.seg ?? 12, 1) : new CircleGeometry(r, o.seg ?? 12);
      g.rotateX(-Math.PI / 2);
      return K.put(place(g, x, y, z, o), col, { hull: false, ...o });
    },
    /** a dish antenna of radius r looking forward (+z, turned by o.yaw) and up by o.tilt */
    dish(r, x, y, z, col, o = {}) {
      const g = new SphereGeometry(r, 10, 3, 0, Math.PI * 2, 0, Math.PI / 3);
      g.rotateX(Math.PI / 2 - (o.tilt ?? 0.5));
      g.rotateY(o.yaw ?? 0);
      g.translate(x, y, z);
      return K.put(g, col, { hull: false });
    },
    /** a lumpy blob (steam), radius r, squashed by sy */
    blob(r, x, y, z, col, sy = 0.6, detail = 1) {
      const g = new IcosahedronGeometry(r, detail);
      g.scale(1, sy, 1);
      g.translate(x, y, z);
      return K.put(g, col, {});
    },
    /** an extruded convex outline ([x, y] counterclockwise) depth deep along z, centred at (x, y, z) */
    prism(outline, depth, x, y, z, col, o = {}) {
      const v = [], f = depth / 2, P = (i, zz) => [outline[i][0], outline[i][1], zz];
      for (let i = 1; i < outline.length - 1; i++) v.push(...P(0, f), ...P(i, f), ...P(i + 1, f), ...P(0, -f), ...P(i + 1, -f), ...P(i, -f));
      for (let i = 0; i < outline.length; i++) {
        const j = (i + 1) % outline.length;
        v.push(...P(i, f), ...P(i, -f), ...P(j, -f), ...P(i, f), ...P(j, -f), ...P(j, f));
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3));
      g.computeVertexNormals();
      return K.put(place(g, x, y, z, o), col, o);
    },
    /** raw triangles [[a, b, c], …] (each [x, y, z]), counterclockwise seen from outside */
    tris(list, col, o = {}) {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(list.flat(2)), 3));
      g.computeVertexNormals();
      return K.put(g, col, { hull: false, ...o });
    },
    /**
     * Flat strips (wire, lattice bracing) seen from both sides: each [a, b] (or [a, b, its own n]) a strip
     * t wide lying in the plane with normal n. Four triangles a strip, one part for all of them.
     */
    strips(list, t, n0, col, o = {}) {
      const v = [];
      for (const [a, b, n = n0] of list) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let s = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
        const l = Math.hypot(...s) || 1;
        s = s.map((k) => (k / l) * t / 2);
        const A0 = [a[0] - s[0], a[1] - s[1], a[2] - s[2]], A1 = [a[0] + s[0], a[1] + s[1], a[2] + s[2]];
        const B0 = [b[0] - s[0], b[1] - s[1], b[2] - s[2]], B1 = [b[0] + s[0], b[1] + s[1], b[2] + s[2]];
        v.push(A0, B0, B1, A0, B1, A1, A0, B1, B0, A0, A1, B1);
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
      g.computeVertexNormals();
      return K.put(g, col, { hull: false, ...o });
    },
    /** a window pane w × h facing yaw (o.rx tilts it), lit: 0 dark, 1 a room, 4 a light */
    pane(w, h, x, y, z, yaw, col, lit = WINDOW, o = {}) {
      const g = new PlaneGeometry(w, h);
      if (o.rx) g.rotateX(o.rx);
      g.rotateY(yaw);
      g.translate(x, y, z);
      return K.glassGeo(g, col, lit);
    },
    /** a glowing box (a lamp head, a light strip) */
    glow(w, h, d, x, y, z, col, lit = STRIP, o = {}) { return K.glassGeo(place(new BoxGeometry(w, h, d), x, y, z, o), col, lit); },
    /** a small lamp (eight triangles) */
    bulb(r, x, y, z, col, lit = BLINK) { const g = new OctahedronGeometry(r, 0); g.translate(x, y, z); return K.glassGeo(g, col, lit); },
    smoke(x, y, z) { smoke(x, y, z); },
    ribbed, slatted,
  };
  return K;
}

/**
 * The interface over the work helpers' P (a filler in millimetres), everything grown s times about the
 * origin: a model is drawn in its own units and brought to the people's size (outpost-kit.js SCALE).
 */
export function fromP(P, s = 1) {
  const smoke = P.smoke ?? (() => {});
  if (s === 1) return makeK(P.put, P.glass, smoke);
  return makeK((g, ...a) => P.put(g.scale(s, s, s), ...a), (g, ...a) => P.glass(g.scale(s, s, s), ...a), (x, y, z) => smoke(x * s, y * s, z * s));
}

/** The interface over a kit in planet units (a house): millimetres in, scaled by k (0.001 a millimetre). */
export function fromKit(kit, k = 0.001) {
  const sc = new Matrix4().makeScale(k, k, k);
  return makeK(
    (g, col, mat = MAT.plain, uv = null, opt = {}) => kit.part(g.applyMatrix4(sc), col, mat, uv, Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined))),
    (g, col, lit) => kit.glassGeo(g.applyMatrix4(sc), {}, col, lit),
  );
}

// ---------------------------------------------------------------- parts

const flat = { hull: false };

/** Where a point `u` along and `out` off a wall facing yaw (centre x, z) lands. */
export const onWall = (x, z, yaw, u, out = 0) => [x + Math.cos(yaw) * u + Math.sin(yaw) * out, z - Math.sin(yaw) * u + Math.cos(yaw) * out];

/** Yellow-and-black hazard stripes: a dark band w × h on a wall facing yaw, n slanted bars. 12 + 12 n triangles. */
export function hazard(K, c, w, h, x, y, z, yaw = 0, n = Math.max(2, Math.round(w / (h * 1.7)))) {
  K.box(w, h, 0.3, x, y, z, c.dark, { ry: yaw, ...flat });
  const step = w / n;
  for (let i = 0; i < n; i++) {
    const [bx, bz] = onWall(x, z, yaw, -w / 2 + (i + 0.5) * step, 0.18);
    K.box(step * 0.44, h * 0.96, 0.18, bx, y, bz, c.accent, { rz: -0.45, ry: yaw, ...flat });
  }
}

/** A railing from a to b (points on the walking level): top rail at h, posts. 24 + 12 posts. */
export function railing(K, c, a, b, h, posts = 2, col = c.accent, t = 0.45) {
  K.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], t, col, flat);
  K.beam([a[0], a[1] + h * 0.5, a[2]], [b[0], b[1] + h * 0.5, b[2]], t * 0.7, c.steel, flat);
  for (let i = 0; i < posts; i++) {
    const f = posts === 1 ? 0.5 : i / (posts - 1);
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    K.box(t, h, t, p[0], p[1] + h / 2, p[2], c.steel, flat);
  }
}

/**
 * A straight steel stair from (x0, y0, z0) up to (x1, y1, z1), w wide (across its run): two stringers,
 * `steps` treads, a handrail on the `rail` side (+1 left of the climb, −1 right, 0 none).
 */
export function stair(K, c, from, to, w, steps, { rail = 1, col = c.steel, tread = c.steelLight, railC = c.accent, railH = 6.5 } = {}) {
  const [x0, y0, z0] = from, [x1, y1, z1] = to;
  const dx = x1 - x0, dz = z1 - z0, run = Math.hypot(dx, dz), ux = dx / run, uz = dz / run;
  // across the run (left of the climb)
  const sx = -uz, sz = ux;
  for (const s of [-1, 1]) {
    const o = [s * sx * (w / 2 - 0.3), s * sz * (w / 2 - 0.3)];
    K.bar([x0 + o[0], y0 - 0.6, z0 + o[1]], [x1 + o[0], y1 - 0.6, z1 + o[1]], 0.5, 1.4, col, flat);
  }
  const yaw = Math.atan2(dx, dz);
  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps;
    K.box(w - 0.4, 0.4, run / steps * 0.8, x0 + dx * f, y0 + (y1 - y0) * f - 0.2, z0 + dz * f, tread, { ry: yaw, ...flat });
  }
  if (rail) {
    const o = [rail * sx * (w / 2 - 0.2), rail * sz * (w / 2 - 0.2)], H = railH;
    K.beam([x0 + o[0], y0 + H, z0 + o[1]], [x1 + o[0], y1 + H, z1 + o[1]], 0.4, railC, flat);
    for (const f of [0.08, 0.92]) K.box(0.35, H, 0.35, x0 + dx * f + o[0], y0 + (y1 - y0) * f + H / 2, z0 + dz * f + o[1], col, flat);
  }
}

/** A ladder up a wall facing yaw at (x, z), from y0 to y1: two rails and the rungs between (36 triangles). */
export function ladder(K, c, x, z, y0, y1, yaw = 0, w = 2.2, col = c.steel) {
  const h = y1 - y0;
  for (const s of [-1, 1]) {
    const [rx, rz] = onWall(x, z, yaw, s * w / 2, 0.5);
    K.box(0.35, h, 0.35, rx, y0 + h / 2, rz, col, { ry: yaw, ...flat });
  }
  const [px, pz] = onWall(x, z, yaw, 0, 0.35);
  K.box(w, h, 0.2, px, y0 + h / 2, pz, mix(col, 0x000000, 0.25), { ry: yaw, ...slatted, ...flat });
}

/** A split air-conditioner outdoor unit on a wall facing yaw (bracketed), its fan a dark disc. */
export function acUnit(K, c, x, y, z, yaw = 0, s = 1) {
  const [bx, bz] = onWall(x, z, yaw, 0, 2.2 * s);
  K.box(7 * s, 4.8 * s, 3.6 * s, bx, y, bz, mix(c.white, c.wall, 0.4), { ry: yaw, ...flat });
  const [fx, fz] = onWall(x, z, yaw, -0.9 * s, 4.05 * s);
  K.cyl(1.7 * s, 1.7 * s, 0.25, fx, y, fz, c.dark, { seg: 8, rx: Math.PI / 2, ry: yaw, ...flat });
  const [kx, kz] = onWall(x, z, yaw, 0, 1.1 * s);
  K.box(6 * s, 0.4, 2.2 * s, kx, y - 2.6 * s, kz, c.steel, { ry: yaw, ...flat });
}

/** A floodlight on a wall facing yaw, tilted down (24 triangles). */
export function flood(K, c, x, y, z, yaw = 0, s = 1) {
  const [bx, bz] = onWall(x, z, yaw, 0, 0.9 * s);
  K.box(2.6 * s, 1.6 * s, 1.8 * s, bx, y, bz, c.dark, { rx: 0.35, ry: yaw, ...flat });
  const [gx, gz] = onWall(x, z, yaw, 0, 1.85 * s);
  K.glow(2.1 * s, 1.15 * s, 0.25, gx, y - 0.25 * s, gz, c.flood, STRIP, { rx: 0.35, ry: yaw });
}

/** A small status light (green, amber) on a wall facing yaw. */
export function statusLamp(K, c, x, y, z, yaw = 0, col = GO) {
  const [bx, bz] = onWall(x, z, yaw, 0, 0.2);
  K.glow(1.1, 1.1, 0.5, bx, y, bz, col, STRIP, { ry: yaw });
}

/** A tilted solar panel facing the street, on two legs (36 triangles). */
export function solarPanel(K, c, w, d, x, y, z, tilt = 0.38, yaw = 0) {
  const lift = Math.sin(tilt) * d;
  K.box(w, 0.5, d, x, y + lift / 2 + 0.8, z, 0x24365a, { rx: tilt, ry: yaw, hull: false });
  K.box(w * 0.96, 0.55, 0.25, x, y + lift / 2 + 0.85, z, 0x8fa8d0, { rx: tilt, ry: yaw, ...flat });
  const [lx, lz] = onWall(x, z, yaw, 0, -d * 0.4 * Math.cos(tilt));
  K.box(w * 0.8, lift + 0.8, 0.5, lx, (lift + 0.8) / 2 + y, lz, c.steel, { ry: yaw, ...flat });
}

/**
 * A 20-ft-ish container lying along z, its door end at +z: corrugated body, door seam, locking bars; a
 * reefer has its machinery end instead (a grille, a running light). The top one gets a flat roof sheet
 * (white in the snow). 60–96 triangles.
 */
export function container(K, c, x, y, z, w, h, l, col, { bars = 4, top = true, reefer = false } = {}) {
  K.box(w, h, l, x, y + h / 2, z, col, { ...ribbed });
  const fz = z + l / 2, rib = mix(col, 0x000000, 0.28);
  K.box(w + 0.1, 0.7, 0.5, x, y + h - 0.35, fz + 0.05, rib, flat);
  if (reefer) {
    K.box(w * 0.86, h * 0.8, 0.3, x, y + h / 2, fz + 0.12, mix(col, 0xd8dde2, 0.4), flat);
    K.box(w * 0.42, h * 0.38, 0.3, x - w * 0.14, y + h * 0.33, fz + 0.3, c.dark, { ...slatted, ...flat });
    K.glow(0.8, 0.8, 0.2, x + w * 0.26, y + h * 0.62, fz + 0.35, GO, STRIP);
  } else {
    K.box(0.22, h - 1.2, 0.3, x, y + h / 2, fz + 0.12, rib, flat);
    for (let i = 0; i < bars; i++) {
      const bx = x + (-0.36 + (i / Math.max(1, bars - 1)) * 0.72) * w * (bars > 2 ? 1 : 0.5);
      K.box(0.28, h - 1.6, 0.32, bx, y + h / 2, fz + 0.2, mix(col, 0xd8dde2, 0.55), flat);
    }
  }
  if (top) K.box(w - 0.2, 0.3, l - 0.2, x, y + h + 0.15, z, c.snow ? SNOW : mix(col, 0x000000, 0.06), flat);
}

/** A blinking red aviation light (and its little housing below). */
export function beacon(K, c, x, y, z, r = 0.8) {
  K.box(r * 1.6, r * 0.8, r * 1.6, x, y - r * 1.1, z, c.dark, flat);
  K.bulb(r, x, y, z, AVIATION, BLINK);
}

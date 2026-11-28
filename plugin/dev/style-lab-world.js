/**
 * Style lab: island geometry for the restyled looks (B 赛璐璐, C 柔和动画背景).
 *
 * Same layout as the real scene (layoutIsland: house, trees, dock angle, yard), new geometry:
 *   - coastline: periodic noise (harmonics 2..7) + one bay + one headland, pushed out wherever the
 *     layout has something standing, then blurred. Every ring of the island shares it.
 *   - terrain: one lathe with smooth normals, flat at GROUND_Y out to the beach edge (people stand
 *     there), then a shore slope that meets the sea exactly at the waterline ring (T_W), so the
 *     ocean shader's foam line sits on the real waterline.
 *   - house with a gable roof, window frames, sills, a door; puff trees; a dock with a lamp; rocks.
 * Every part also gives an inverted hull (smoothed normals, ink colour, width multiplier aW).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GROUND_Y, SLOPE_RUN, seaY } from "../src/scene/islands.js";
import { angleDiff, mulberry32, smoothstep } from "../src/scene/util.js";

const TAU = Math.PI * 2;
const BEACH_Y = GROUND_Y - 0.0008;
const GF = 0.86;   // grass edge as a fraction of r (layoutIsland's grassR)
const T_W = 0.7;   // the waterline's place on the shore slope
const PROFILE = [[0, 0], [0.04, 0.025], [0.12, 0.17], [0.26, 0.42], [0.44, 0.66], [0.64, 0.84], [0.82, 0.95], [1, 1]];
function slopeF(t) {
  if (t <= 0) return 0;
  for (let i = 1; i < PROFILE.length; i++) {
    const [t1, f1] = PROFILE[i];
    if (t <= t1) { const [t0, f0] = PROFILE[i - 1]; return f0 + ((f1 - f0) * (t - t0)) / (t1 - t0); }
  }
  return 1;
}
const F_W = slopeF(T_W);
/** Shore slope height at fraction t (0 = beach edge), actual distance rho: at T_W it is the sea. */
const slopeY = (t, rho) => BEACH_Y + ((seaY(rho) - BEACH_Y) * slopeF(t)) / F_W;

const HOUSE_W = 0.034, HOUSE_D = 0.03, HOUSE_H = 0.024;

export const LOOKS = {
  b: {
    id: "b", name: "赛璐璐", steps: 2, shadow: "#9496CC", rim: 0, soft: false,
    outline: { px: 0.9, minW: 0.00006, maxW: 0.00022, ink: 0x15132a, mix: 0.3 },
    grass: [0x8dd6a2, 0x8dd6a2], lip: 0x5fb98c, sand: 0xf8efdc, sandBank: 0xebd8b6, sandWet: 0xd9c199,
    crowns: [0x4ab88c, 0x41ab84, 0x57c296, 0x4fb18e], pine: 0x37997e, trunk: 0x8b6758,
    wall: 0xfdf9f2, base: 0xc4c2dc, roof: 0x3d55b4, ridge: 0xe7b84d, chimney: 0xd2cee3, door: 0x2e3b80, gold: 0xe7b84d,
    frame: 0x262447, sill: 0xffffff, mullion: 0xffffff, doorFrame: 0x262447,
    plank: [0xcca172, 0xbf9365], post: 0x7d5c4a, stone: 0xeceaf4, dirt: 0xe6cb9c, rock: 0xb2b0cc, crate: [0xc9985f, 0xab7c4c],
    glassDay: 0xa3dbf6, lampDay: 0xf6dc94,
    water: { deep: 0x2c5cbd, mid: 0x3d88d9, shallow: 0x7dd2ee, foam: 0xffffff, hi: 0xd7efff },
    clouds: false,
  },
  c: {
    id: "c", name: "柔和动画背景", steps: 3, shadow: "#A3A6DA", rim: 0.3, soft: true,
    outline: { px: 1.1, minW: 0.00007, maxW: 0.0003, dark: 0.5 },
    grass: [0xb0e9b0, 0x6cc392], lip: 0x5fb38c, sand: 0xfcf5e6, sandBank: 0xeedec2, sandWet: 0xdcc8a6,
    crowns: [[0x3c9f7f, 0x8edca5], [0x379579, 0x83d39d], [0x42a786, 0x97e2ad], [0x3a9a80, 0x88d6a4]], pine: [0x2f8b73, 0x74c89a], trunk: 0x8f6b5c,
    wall: 0xfffaf2, wallLow: 0xeee5df, base: 0xcac8e0, roof: 0x4862c2, roofTop: 0x6f8ce0, ridge: 0xe9bf5a, chimney: 0xd8d3e8, door: 0x3a4a92, gold: 0xe9bf5a,
    frame: 0xffffff, sill: 0xffffff, mullion: 0xffffff, doorFrame: 0xffffff,
    plank: [0xd2aa7c, 0xc69d70], post: 0x86644f, stone: 0xf1eef6, dirt: 0xe9d2a8, rock: 0xbdbbd5, crate: [0xd0a067, 0xb38556],
    glassDay: 0xb4e3f8, lampDay: 0xf8e2a0,
    water: { deep: 0x3263c0, mid: 0x4f9fe2, shallow: 0x9ae2f0, foam: 0xffffff, hi: 0xf0f9ff, sky: 0xc6e2ff },
    clouds: true,
  },
};

// ---------------------------------------------------------------- geometry helpers

export function prep(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/** col: hex | Color | (x, y, z, out) => void (positions in the part's own frame at paint time) */
export function paint(g, col) {
  const p = g.attributes.position, n = p.count, arr = new Float32Array(n * 3);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    if (typeof col === "function") col(p.getX(i), p.getY(i), p.getZ(i), c);
    else c.set(col);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new BufferAttribute(arr, 3));
  return g;
}

/** Area-weighted normals shared by every corner at the same position (non-indexed geometry). */
export function smoothNormals(g) {
  const p = g.attributes.position.array, n = p.length / 3;
  const keys = new Array(n);
  const acc = new Map();
  const q = (v) => Math.round(v * 2e5);
  for (let f = 0; f < n; f += 3) {
    const ax = p[f * 3], ay = p[f * 3 + 1], az = p[f * 3 + 2];
    const ux = p[f * 3 + 3] - ax, uy = p[f * 3 + 4] - ay, uz = p[f * 3 + 5] - az;
    const vx = p[f * 3 + 6] - ax, vy = p[f * 3 + 7] - ay, vz = p[f * 3 + 8] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    for (let v = f; v < f + 3; v++) {
      const k = (keys[v] = `${q(p[v * 3])},${q(p[v * 3 + 1])},${q(p[v * 3 + 2])}`);
      let s = acc.get(k);
      if (!s) acc.set(k, (s = [0, 0, 0]));
      s[0] += cx; s[1] += cy; s[2] += cz;
    }
  }
  const out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    const s = acc.get(keys[v]);
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    out[v * 3] = s[0] / l; out[v * 3 + 1] = s[1] / l; out[v * 3 + 2] = s[2] / l;
  }
  g.setAttribute("normal", new BufferAttribute(out, 3));
  return g;
}

export function hullFrom(g, ink, w = 1) {
  const h = new BufferGeometry();
  h.setAttribute("position", g.attributes.position.clone());
  smoothNormals(h);
  paint(h, ink);
  h.setAttribute("aW", new BufferAttribute(new Float32Array(h.attributes.position.count).fill(w), 1));
  return h;
}

/** Scale, then rotate (X, Z, then yaw about Y), then move. */
export function T(geo, { x = 0, y = 0, z = 0, yaw = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  if (rx) geo.rotateX(rx);
  if (rz) geo.rotateZ(rz);
  if (yaw) geo.rotateY(yaw);
  geo.translate(x, y, z);
  return geo;
}

/**
 * Union of spheres as one closed star-shaped surface (seen from `c`): an icosphere whose every
 * vertex is pushed out to the farthest sphere hit along its direction. One surface means the hull
 * outlines only its silhouette (C), not every puff.
 */
export function sphereUnion(spheres, detail, c = [0, 0, 0], blend = 0.0014) {
  const g = new IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new Vector3();
  const ts = [];
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    // smooth maximum of the far hits (log-sum-exp), so the puffs blend into each other without creases
    ts.length = 0;
    for (const [sx, sy, sz, r] of spheres) {
      const ox = sx - c[0], oy = sy - c[1], oz = sz - c[2];
      const b = v.x * ox + v.y * oy + v.z * oz;
      const d2 = ox * ox + oy * oy + oz * oz - b * b; // squared miss distance of the ray
      // a ray that misses still gets a value just short of where it would have touched
      ts.push(d2 <= r * r ? b + Math.sqrt(r * r - d2) : b - (Math.sqrt(d2) - r) * 2.5);
    }
    const m = Math.max(...ts);
    let s = 0;
    for (const t of ts) s += Math.exp((t - m) / blend);
    const far = Math.max(1e-4, m + blend * Math.log(s) - blend * Math.log(1.6));
    p.setXYZ(i, c[0] + v.x * far, c[1] + v.y * far, c[2] + v.z * far);
  }
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  return smoothNormals(g);
}

// ---------------------------------------------------------------- coastline

/**
 * k(a): the coastline's radius factor by angle (720 samples, linear in between), wob(a): a finer
 * wobble for the grass edge only. `objects` [{ x, z, rad }] must stay on the grass.
 */
export function makeCoast(L, seed, objects, { amp = 0.15 } = {}) {
  const N = 720, r = L.r;
  const rnd = mulberry32((seed ^ 0x2c1b3c6d) >>> 0);
  const harm = [];
  for (let n = 2; n <= 7; n++) harm.push([n, (0.6 + 0.8 * rnd()) * Math.pow(n, -0.9), rnd() * TAU]);
  const w1 = rnd() * TAU, w2 = rnd() * TAU, w3 = rnd() * TAU;
  const wob = (a) => 1 + 0.022 * Math.sin(11 * a + w1) + 0.014 * Math.sin(19 * a + w2) + 0.008 * Math.sin(31 * a + w3);
  const ang = (i) => (i / N) * TAU;
  let k = new Float64Array(N);
  let mx = 0;
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (const [n, A, ph] of harm) s += A * Math.sin(n * ang(i) + ph);
    k[i] = s; mx = Math.max(mx, Math.abs(s));
  }
  for (let i = 0; i < N; i++) k[i] = 1 + (amp * k[i]) / mx;
  // a bay where the outer band is emptiest, a headland across from it
  const outer = objects.filter((o) => Math.hypot(o.x, o.z) > r * 0.35);
  let bayA = 0, bestGap = -1;
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * TAU;
    let gap = Infinity;
    for (const o of outer) gap = Math.min(gap, Math.abs(angleDiff(a, Math.atan2(o.z, o.x))));
    if (Math.abs(angleDiff(a, L.dockA)) < 0.6) continue;
    if (gap > bestGap) { bestGap = gap; bayA = a; }
  }
  const headA = bayA + Math.PI * (0.62 + 0.2 * rnd());
  for (let i = 0; i < N; i++) {
    const db = angleDiff(ang(i), bayA), dh = angleDiff(ang(i), headA);
    k[i] += 0.17 * Math.exp(-((dh / 0.38) ** 2)) - 0.28 * Math.exp(-((db / 0.28) ** 2));
  }
  // the dock leaves from an ordinary stretch of beach
  for (let i = 0; i < N; i++) {
    const w = Math.exp(-((angleDiff(ang(i), L.dockA) / 0.3) ** 2));
    k[i] = k[i] * (1 - w) + Math.min(1.06, Math.max(0.98, k[i])) * w;
  }
  const need = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = ang(i), ca = Math.cos(a), sa = Math.sin(a);
    let m = 0;
    for (const o of objects) {
      const proj = o.x * ca + o.z * sa, lat = Math.abs(-o.x * sa + o.z * ca);
      if (lat < o.rad) m = Math.max(m, proj + Math.sqrt(o.rad * o.rad - lat * lat));
    }
    need[i] = m / (GF * r * wob(a));
  }
  const blur = (src, sigma) => {
    const out = new Float64Array(N), R = Math.ceil(sigma * 3);
    for (let i = 0; i < N; i++) {
      let s = 0, ws = 0;
      for (let j = -R; j <= R; j++) { const w = Math.exp(-(j * j) / (2 * sigma * sigma)); s += src[(i + j + N) % N] * w; ws += w; }
      out[i] = s / ws;
    }
    return out;
  };
  for (let i = 0; i < N; i++) k[i] = Math.max(k[i], need[i] * 1.04, 0.72);
  k = blur(k, 12);
  for (let i = 0; i < N; i++) k[i] = Math.max(k[i], need[i] * 1.02, 0.72);
  k = blur(k, 5);
  for (let i = 0; i < N; i++) k[i] = Math.max(k[i], need[i]);
  const kAt = (a) => {
    const f = ((((a / TAU) * N) % N) + N) % N;
    const i = Math.floor(f), t = f - i;
    return k[i] * (1 - t) + k[(i + 1) % N] * t;
  };
  return {
    k: kAt, wob, bayA, headA,
    grassR: (a) => GF * r * kAt(a) * wob(a),
    beachR: (a) => r * kAt(a),
    waterR: (a) => (r + SLOPE_RUN * T_W) * kAt(a),
    /** ground height under a point at distance rho along angle a */
    groundAt(a, rho) {
      const kk = kAt(a);
      if (rho <= r * kk) return BEACH_Y;
      const t = (rho / kk - r) / SLOPE_RUN;
      return slopeY(Math.min(1, t), rho);
    },
  };
}

// ---------------------------------------------------------------- the island

/**
 * @returns {{ toon, hull, glass, cloudToon, cloudHull, coast, glowPts: number[][] }} island-local
 */
export function buildStyledIsland(look, L, isl, extraObjects = []) {
  const r = L.r;
  const soft = look.soft;
  const rnd = mulberry32((isl.seed ^ 0x7f4a7c15) >>> 0);
  // terrain: receives shadows but does not cast them (the toon ramp already draws its form)
  const parts = { terrain: [], toon: [], hull: [], glass: [], cloudToon: [], cloudHull: [] };
  const tmp = new Color();
  const inkOf = (hex) => {
    const base = new Color(hex);
    if (soft) {
      const c = base.multiplyScalar(look.outline.dark);
      return c.setRGB(c.r * 0.8, c.g * 0.82, Math.min(1, c.b * 1.05 + 0.012));
    }
    return new Color(look.outline.ink).lerp(base.multiplyScalar(0.45), look.outline.mix);
  };
  /** add a toon part; opt.hull: true | false | geometry, opt.ink: hex the ink derives from */
  function add(geo, col, { hull = true, ink, w = 1, cloud = false } = {}) {
    const g = paint(prep(geo), col);
    (cloud ? parts.cloudToon : parts.toon).push(g);
    if (hull) {
      const src = hull === true ? g : prep(hull);
      const inkHex = ink ?? (typeof col === "number" ? col : 0x777777);
      (cloud ? parts.cloudHull : parts.hull).push(hullFrom(src, typeof inkHex === "number" ? inkOf(inkHex) : inkHex, w));
    }
    return g;
  }
  const grad = (c0, c1, y0, y1) => {
    const a = new Color(c0), b = new Color(c1);
    return (x, y, z, out) => out.copy(a).lerp(b, smoothstep(y0, y1, y));
  };

  // ---- what must stay on the grass
  const h0 = L.houses[0];
  const yard = { x: Math.cos(L.workA) * r * 0.58, z: Math.sin(L.workA) * r * 0.58, rad: r * 0.24 };
  const crateAt = { x: Math.cos(L.workA) * (L.grassR - 0.012), z: Math.sin(L.workA) * (L.grassR - 0.012) };
  const objects = [
    ...L.trees.map((t) => ({ x: t.x, z: t.z, rad: 0.017 * t.s + 0.004 })),
    ...L.houses.map((h) => ({ x: h.x, z: h.z, rad: 0.029 })),
    { x: 0, z: 0, rad: 0.034 }, { ...yard, rad: yard.rad + 0.006 }, { ...crateAt, rad: 0.02 },
    ...extraObjects,
  ];
  const coast = makeCoast(L, isl.seed, objects);

  // ---- terrain: one lathe
  {
    const NA = 216;
    const gC = new Color(look.grass[0]), gE = new Color(look.grass[1]);
    const sand = new Color(look.sand), wet = new Color(look.sandWet), lip = new Color(look.lip);
    const st = [];
    const grassCol = (rhoN, out) => (soft ? out.copy(gC).lerp(gE, smoothstep(0.05, 1.0, rhoN) ** 1.3) : out.copy(gC));
    for (const f of [0, 0.18, 0.36, 0.52, 0.66, 0.78, 0.87, 0.94, 1]) {
      st.push({ rho: (a) => f * coast.grassR(a), y: () => GROUND_Y, col: (a, out) => grassCol(f, out) });
    }
    // grass lip: a low rounded bank down onto the sand (B: a hard colour seam)
    st.push({ rho: (a) => coast.grassR(a), y: () => GROUND_Y, col: (a, out) => out.copy(soft ? gE : lip) });
    st.push({ rho: (a) => coast.grassR(a) + 0.0016, y: () => GROUND_Y - 0.0005, col: (a, out) => out.copy(lip) });
    st.push({ rho: (a) => coast.grassR(a) + 0.0028, y: () => BEACH_Y, col: (a, out) => out.copy(lip) });
    st.push({ rho: (a) => coast.grassR(a) + 0.0028, y: () => BEACH_Y, col: (a, out) => out.copy(sand) });
    st.push({ rho: (a) => coast.beachR(a) * 0.96, y: () => BEACH_Y, col: (a, out) => out.copy(sand) });
    st.push({ rho: (a) => coast.beachR(a), y: () => BEACH_Y, col: (a, out) => out.copy(sand) });
    // the bank: dry sand under the shoulder, wet sand toward the water (B: two hard seams)
    const bank = new Color(look.sandBank);
    const bandOf = (t) => (t < 0.05 ? sand : t < 0.3 ? bank : wet);
    const slopeTs = [0.05, 0.12, 0.2, 0.3, 0.44, 0.56, T_W, 0.82, 1];
    for (const t of slopeTs) {
      const rhoF = (a) => (r + SLOPE_RUN * t) * coast.k(a);
      if (!soft && (t === 0.05 || t === 0.3)) st.push({ rho: rhoF, y: (rho) => slopeY(t, rho), col: (a, out) => out.copy(bandOf(t - 0.01)) });
      st.push({
        rho: rhoF, y: (rho) => slopeY(t, rho),
        col: (a, out) => (soft ? out.copy(sand).lerp(bank, smoothstep(0.0, 0.2, t)).lerp(wet, smoothstep(0.2, 0.62, t)) : out.copy(bandOf(t))),
      });
    }
    const pos = [], col = [];
    const vtx = (s, j) => {
      const a = (j / NA) * TAU;
      const rho = s.rho(a);
      s.col(a, tmp);
      return [[Math.cos(a) * rho, s.y(rho), Math.sin(a) * rho], [tmp.r, tmp.g, tmp.b]];
    };
    const tri = (...vs) => { for (const [p, c] of vs) { pos.push(...p); col.push(...c); } };
    for (let i = 0; i + 1 < st.length; i++) {
      for (let j = 0; j < NA; j++) {
        const A = vtx(st[i], j), D = vtx(st[i], j + 1), B = vtx(st[i + 1], j), C = vtx(st[i + 1], j + 1);
        if (i > 0) tri(A, D, C);
        tri(A, C, B);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    smoothNormals(g);
    g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
    parts.terrain.push(g);
    parts.hull.push(hullFrom(g, inkOf(soft ? look.lip : look.lip), 1));
  }

  // ---- plaza and workshop yard
  add(T(new CylinderGeometry(0.03, 0.03, 0.0022, 48), { y: GROUND_Y + 0.0003 }), soft ? grad(look.stone, look.stone, 0, 1) : look.stone, { hull: !soft, ink: look.stone });
  {
    const yg = new CylinderGeometry(1, 1, 0.0018, 48);
    const p = yg.attributes.position;
    const ph = rnd() * TAU;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x);
      const f = yard.rad * (1 + 0.09 * Math.sin(3 * a + ph) + 0.05 * Math.sin(5 * a + ph * 2));
      p.setXYZ(i, x * f, p.getY(i), z * f);
    }
    yg.computeVertexNormals();
    add(T(yg, { x: yard.x, y: GROUND_Y + 0.0002, z: yard.z }), look.dirt, { hull: !soft, ink: look.dirt });
  }
  // crates at the back of the yard
  add(T(new BoxGeometry(0.014, 0.012, 0.014), { x: crateAt.x, y: GROUND_Y + 0.006, z: crateAt.z, yaw: L.workA }), look.crate[0]);
  add(T(new BoxGeometry(0.011, 0.01, 0.011), { x: crateAt.x + Math.cos(L.workA + 1.6) * 0.014, y: GROUND_Y + 0.005, z: crateAt.z + Math.sin(L.workA + 1.6) * 0.014, yaw: L.workA + 0.4 }), look.crate[1]);

  // ---- houses
  const glowPts = [];
  for (const h of L.houses) {
    const W = HOUSE_W, D = HOUSE_D, H = HOUSE_H;
    const local = [];      // [geo, col, opt] in house space (+Z = front)
    const glass = [];
    const P = (geo, col, opt) => local.push([geo, col, opt]);
    P(T(new BoxGeometry(W, H, D), { y: H / 2 }), soft ? grad(look.wallLow, look.wall, 0, H * 0.6) : look.wall, { ink: look.wall });
    P(T(new BoxGeometry(W + 0.0016, 0.0032, D + 0.0016), { y: 0.0016 }), look.base, { ink: look.base });
    // gable fill under the roof (wall colour), ridge along x
    const RH = 0.0185, OV = 0.0038, TH = 0.0024;
    {
      const gb = new BufferGeometry();
      const x0 = -W / 2, x1 = W / 2, zf = D / 2, zb = -D / 2, y0 = H, y1 = H + RH;
      const v = [
        [x0, y0, zf], [x0, y1, 0], [x0, y0, zb], [x1, y0, zb], [x1, y1, 0], [x1, y0, zf],
      ];
      const tris = [[0, 1, 2], [3, 4, 5], [0, 5, 4], [0, 4, 1], [2, 1, 4], [2, 4, 3]];
      const arr = [];
      for (const t of tris) for (const i of t) arr.push(...v[i]);
      gb.setAttribute("position", new BufferAttribute(new Float32Array(arr), 3));
      gb.computeVertexNormals();
      P(gb, soft ? look.wall : look.wall, { hull: false });
    }
    // roof: two slabs meeting at the ridge, overhanging the walls
    {
      const th = Math.atan2(RH, D / 2);
      const ez = D / 2 + OV, ey = H - OV * Math.tan(th);
      const len = Math.hypot(ez, H + RH - ey) + 0.0012;
      for (const side of [1, -1]) {
        const slab = new BoxGeometry(W + 0.0072, TH, len);
        const cz = (side * ez) / 2, cy = (ey + H + RH) / 2;
        const nx = 0, ny = Math.cos(th), nz = side * Math.sin(th);
        T(slab, { rx: side * th, x: nx, y: cy + (ny * TH) / 2, z: cz + (nz * TH) / 2 });
        P(slab, soft ? grad(look.roof, look.roofTop, H, H + RH) : look.roof, { ink: look.roof });
      }
      // ridge cap (gold)
      P(T(new BoxGeometry(W + 0.008, 0.0022, 0.0034), { y: H + RH + TH * 0.9 }), look.ridge, { ink: look.ridge, w: 0.8 });
    }
    // chimney on the back slope
    {
      const cx = -W * 0.26, cz = -D * 0.2;
      const yRoof = H + RH * (1 - Math.abs(cz) / (D / 2));
      P(T(new BoxGeometry(0.0056, 0.015, 0.0056), { x: cx, y: yRoof + 0.003, z: cz }), look.chimney, { ink: look.chimney });
      P(T(new BoxGeometry(0.0072, 0.0022, 0.0072), { x: cx, y: yRoof + 0.0105, z: cz }), look.chimney, { ink: look.chimney });
    }
    // door
    const fz = D / 2;
    P(T(new BoxGeometry(0.0106, 0.0154, 0.0011), { y: 0.0077, z: fz + 0.00055 }), look.doorFrame, { hull: false });
    P(T(new BoxGeometry(0.0084, 0.0138, 0.0008), { y: 0.0069, z: fz + 0.0012 }), look.door, { hull: false });
    P(T(new BoxGeometry(0.0013, 0.0013, 0.0008), { x: 0.0024, y: 0.0068, z: fz + 0.0019 }), look.gold, { hull: false });
    // windows: frame, glass, mullion cross, sill (two front, one each side)
    const WY = 0.0148;
    for (const [wx, wz, wyaw] of [[-0.0105, fz, 0], [0.0105, fz, 0], [W / 2, 0, Math.PI / 2], [-W / 2, 0, -Math.PI / 2]]) {
      const put = (geo, dz) => {
        // window space: +Z out of the wall
        geo.translate(0, 0, dz);
        geo.rotateY(wyaw);
        geo.translate(wx, WY, wz);
        return geo;
      };
      P(put(new BoxGeometry(0.0082, 0.0082, 0.0008), 0.0004), look.frame, { hull: false });
      glass.push(paint(prep(put(new PlaneGeometry(0.0064, 0.0064), 0.001)), look.glassDay));
      P(put(new BoxGeometry(0.0007, 0.0066, 0.0006), 0.0011), look.mullion, { hull: false });
      P(put(new BoxGeometry(0.0066, 0.0007, 0.0006), 0.0011), look.mullion, { hull: false });
      const sill = put(new BoxGeometry(0.0096, 0.0012, 0.0024), 0.0010);
      sill.translate(0, -0.0047, 0);
      P(sill, look.sill, { hull: false });
    }
    const toIsland = (geo) => { geo.rotateY(h.yaw); geo.translate(h.x, GROUND_Y, h.z); return geo; };
    for (const [geo, col, opt] of local) {
      if (typeof col === "function") {
        // gradients are in house space: paint before moving
        const g = paint(prep(geo), col);
        toIsland(g);
        parts.toon.push(g);
        if (opt?.hull !== false) parts.hull.push(hullFrom(g, inkOf(opt?.ink ?? 0x777777), opt?.w ?? 1));
      } else add(toIsland(geo), col, opt);
    }
    for (const g of glass) parts.glass.push(toIsland(g));
    const tx = -Math.cos(h.a), tz = -Math.sin(h.a);
    glowPts.push([h.x + tx * 0.006, GROUND_Y + 0.052, h.z + tz * 0.006]);
  }

  // ---- trees
  for (const t of L.trees) {
    const s = t.s;
    const yaw = rnd() * TAU;
    add(T(new CylinderGeometry(0.0021 * s, 0.0031 * s, 0.017 * s, 8, 1), { x: t.x, y: GROUND_Y + 0.0085 * s, z: t.z }), look.trunk, { w: 0.9 });
    const pine = t.kind === "pine";
    const puffs = pine
      ? [[0, 0, 0, 0.0088], [0, 0.0094, 0, 0.0069], [0, 0.0172, 0, 0.0049]]
      : [[0, 0.004, 0, 0.0088], [0.0062, -0.0008, 0.0022, 0.0068], [-0.0058, -0.0004, 0.0026, 0.0071], [0.0008, -0.0012, -0.0062, 0.0069], [0.0015, 0.0094, -0.0006, 0.0056]];
    const cy = (pine ? 0.022 : 0.025) * s;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const placed = puffs.map(([x, y, z, rad]) => [(x * cs + z * sn) * s, y * s, (-x * sn + z * cs) * s, rad * s]);
    const ci = L.trees.indexOf(t) % 4;
    if (!soft) {
      const colr = pine ? look.pine : look.crowns[ci];
      for (const [x, y, z, rad] of placed) add(T(new IcosahedronGeometry(rad, 2), { x: t.x + x, y: GROUND_Y + cy + y, z: t.z + z }), colr);
    } else {
      const [c0, c1] = pine ? look.pine : look.crowns[ci];
      const blob = sphereUnion(placed, 3, [0, pine ? 0.006 * s : 0.002 * s, 0]);
      const g = paint(blob, grad(c0, c1, -0.007 * s, (pine ? 0.02 : 0.011) * s));
      g.translate(t.x, GROUND_Y + cy, t.z);
      parts.toon.push(g);
      parts.hull.push(hullFrom(g, inkOf(c0), 1));
    }
  }

  // ---- dock: planks over stringers and posts, a lamp at the far end
  {
    const a = L.dockA, ca = Math.cos(a), sa = Math.sin(a), yaw = Math.atan2(ca, sa);
    const from = coast.grassR(a) - 0.008, to = coast.waterR(a) + 0.03, len = to - from, width = 0.036;
    const D = (geo) => { geo.rotateY(yaw); return geo; }; // dock space (+Z outward) → island
    const n = Math.round(len / 0.0085);
    for (let i = 0; i < n; i++) {
      const z = from + (i + 0.5) * (len / n);
      add(D(T(new BoxGeometry(width, 0.0026, (len / n) * 0.93), { y: GROUND_Y - 0.0008, z })), look.plank[i % 2], { hull: false });
    }
    // one hull for the whole deck, not one per plank
    parts.hull.push(hullFrom(prep(D(T(new BoxGeometry(width, 0.0026, len), { y: GROUND_Y - 0.0008, z: (from + to) / 2 }))), inkOf(look.plank[0]), 1));
    for (const side of [-1, 1]) {
      const x = side * (width / 2 - 0.0022);
      add(D(T(new BoxGeometry(0.003, 0.004, len), { x, y: GROUND_Y - 0.0041, z: (from + to) / 2 })), look.post, { hull: false });
      const beach = coast.beachR(a);
      const np = Math.max(1, Math.round((to - 0.004 - beach) / 0.013));
      for (let i = 1; i <= np; i++) {
        const d = beach + ((to - 0.004 - beach) * i) / np;
        const top = GROUND_Y - 0.004;
        const bottom = Math.max(coast.groundAt(a, d) - 0.002, seaY(d) - 0.008);
        if (top - bottom < 0.004) continue;
        add(D(T(new CylinderGeometry(0.0026, 0.0026, top - bottom, 8), { x, y: (top + bottom) / 2, z: d })), look.post, { w: 0.9 });
      }
    }
    // lamp post at the far corner
    const lx = width / 2 - 0.0035, lz = to - 0.004;
    add(D(T(new CylinderGeometry(0.0011, 0.0013, 0.021, 8), { x: lx, y: GROUND_Y + 0.0105, z: lz })), look.post, { w: 0.8 });
    parts.glass.push(paint(prep(D(T(new BoxGeometry(0.0042, 0.0048, 0.0042), { x: lx, y: GROUND_Y + 0.0234, z: lz }))), look.lampDay));
    add(D(T(new ConeGeometry(0.0039, 0.0032, 4), { x: lx, y: GROUND_Y + 0.0274, z: lz, yaw: Math.PI / 4 })), look.roof, { w: 0.8 });
    add(D(T(new BoxGeometry(0.0046, 0.0008, 0.0046), { x: lx, y: GROUND_Y + 0.0208, z: lz })), look.gold, { w: 0.6 });
    const lp = new Vector3(lx, GROUND_Y + 0.0234, lz).applyAxisAngle(new Vector3(0, 1, 0), yaw);
    glowPts.push([lp.x, lp.y, lp.z]);
  }

  // ---- rocks at the waterline
  for (let n = 0, tries = 0; n < 3 && tries < 40; tries++) {
    const a = rnd() * TAU;
    if (Math.abs(angleDiff(a, L.dockA)) < 0.5) continue;
    const rho = coast.waterR(a) + 0.001;
    const g = new IcosahedronGeometry(0.0055 + rnd() * 0.004, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const f = 1 + 0.12 * Math.sin(p.getX(i) * 900 + p.getZ(i) * 700); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
    g.deleteAttribute("normal");
    smoothNormals(g);
    add(T(g, { sy: 0.62, yaw: rnd() * 6, x: Math.cos(a) * rho, y: seaY(rho) + 0.0012, z: Math.sin(a) * rho }), look.rock, { ink: look.rock });
    n++;
  }

  // ---- clouds (C): soft lumps hovering behind the island
  if (look.clouds) {
    const cloud = (cx, cy, cz, sc, yaw) => {
      const puffs = [[0, 0, 0, 0.016], [0.018, -0.003, 0.002, 0.012], [-0.017, -0.004, 0.001, 0.0115], [0.006, 0.008, -0.002, 0.0125],
        [-0.007, 0.006, 0.004, 0.0105], [0.031, -0.006, 0, 0.0082], [-0.03, -0.007, 0, 0.0076]].map(([x, y, z, rr]) => [x * sc, y * sc, z * sc, rr * sc]);
      const g = sphereUnion(puffs, 4, [0, -0.002 * sc, 0]);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, Math.max(p.getY(i), -0.0075 * sc)); // flat bottom
      g.deleteAttribute("normal");
      smoothNormals(g);
      paint(g, grad(0xd9e3f8, 0xffffff, -0.008 * sc, 0.012 * sc));
      g.rotateY(yaw);
      g.translate(cx, cy, cz);
      parts.cloudToon.push(g);
      parts.cloudHull.push(hullFrom(g, new Color(0x9aa9d6), 1));
    };
    return { parts, coast, glowPts, cloud };
  }
  return { parts, coast, glowPts, cloud: null };
}

/** Merge a part list into one geometry (or null). */
export function mergeParts(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  return g;
}

/**
 * 中世纪套件的零件：大教堂、礼拜堂、城堡（medieval-church.js、medieval-castle.js）、行会厅和井
 * （medieval-kit.js）以及城镇住宅（medieval.js）共用。全部以毫米建模，+Z 朝前（街），y = 0 是地面。
 *
 *   mmTools(put, glass)  毫米工具：box / cyl / cone / prism / prismX / strip / tris / flat / beam，
 *                        玻璃 pane / glassPoly / glassDisc；o.hull 只给撑起轮廓的大块（默认不描边）
 *   fromP(P)             fillers 的 P（stations.js workHelpers，毫米）
 *   fromKit(kit)         住宅的 kit（kit.js，行星单位）
 *   tones(pal, snow)     调色板 → 石、灰泥、木、瓦、旗色……（四套配色都从 pal 派生）
 *   pointed(...)         尖拱轮廓；gable / hip 屋顶；lancet 尖拱窗；archWall 带真开口的拱墙；
 *   rose 玫瑰窗；banner 挂旗；flag 旗杆；merlonsX / merlonRing 垛口
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, PlaneGeometry } from "three";
import { MAT, T } from "./geo.js";
import { UV } from "./kit.js";

export const SNOW = 0xeef2f3;
export const hexOf = (c) => new Color(c).getHex();
export const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- colours

export const IRON = 0x45484b, GILT = 0xc9a24f, DARK = 0x2a2421, BELL = 0xa97f42;
/** day colours of glass: plain leaded panes, the cathedral's stained glass */
export const GLASS = 0x9fb4b2, GLASS_WARM = 0xe6bd7c;
export const STAINED = [0x3f63b0, 0xc0434c, 0xe7b04c, 0x3f8a6a, 0x8a4f9e];

/** The palette's colours as the kit uses them (pal: the island's palette, hex strings or numbers). */
export function tones(pal, snow = false) {
  const wall = hexOf(pal.wall), roof = hexOf(pal.roof), trim = hexOf(pal.trim), accent = hexOf(pal.accent);
  const stone = mix(wall, 0x8c8474, 0.42);
  return {
    wall, trim, accent, snow,
    stone, stoneDk: mix(stone, 0x4a443d, 0.32), stoneLt: mix(stone, 0xf3ecdc, 0.38),
    plaster: mix(wall, 0xfbf7ee, 0.55), timber: mix(trim, 0x2e2520, 0.25),
    roof: snow ? SNOW : roof,
    // (the cathedral's and the castle's roofs: lead and slate, still in the palette's hue)
    slate: snow ? SNOW : mix(roof, 0x4d5866, 0.45),
    thatch: snow ? SNOW : mix(0xc9a25a, roof, 0.16),
    // (the second heraldic colour: the roof's hue, deepened, never a pale cloth that reads as a white flag)
    door: mix(trim, 0x7a4a2c, 0.35), cloth: accent, cloth2: mix(roof, 0x7a1f22, 0.35),
  };
}

// ---------------------------------------------------------------- the millimetre tools

const roofUV = (x, y, z) => [x + z, y * 1.3];
const UVS = { [MAT.stone]: UV.stone, [MAT.wall]: UV.wall, [MAT.wood]: UV.wood, [MAT.roof]: roofUV, [MAT.bark]: UV.bark };

function nonIndexed(list) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(list), 3));
  g.computeVertexNormals();
  return g;
}

/** Flip each triangle so that its normal points away from `inside` (a point within the solid). */
function outward(tris, inside) {
  const out = [];
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = [(a[0] + b[0] + c[0]) / 3 - inside[0], (a[1] + b[1] + c[1]) / 3 - inside[1], (a[2] + b[2] + c[2]) / 3 - inside[2]];
    out.push(...(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? [a, c, b] : [a, b, c]));
  }
  return out;
}

/** a counterclockwise copy of a convex outline */
function ccw(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? [...pts].reverse() : pts;
}

/** Fan triangles of a convex outline, uv by its bounding box (the glass shader's gradient and curtains). */
function fanGeo(pts) {
  const p = ccw(pts), xs = p.map((v) => v[0]), ys = p.map((v) => v[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pos = [], uv = [];
  for (let i = 1; i < p.length - 1; i++) for (const v of [p[0], p[i], p[i + 1]]) {
    pos.push(v[0], v[1], 0);
    uv.push((v[0] - x0) / (x1 - x0 || 1), (v[1] - y0) / (y1 - y0 || 1));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * The tools, in millimetres, over a part emitter `put(geometry, hex, mat, uv, { hull, lines })` and a
 * glass emitter `glass(geometry, hex, lit)` that take millimetre geometry. Placement options o:
 * rx, rz (radians, in that order) then yaw about Y; mat (MAT.*), uv, hull (an outline: only for the
 * masses that carry the silhouette), lines (crease lines on big masonry).
 */
export function mmTools(put, glass) {
  const emit = (g, col, o = {}) => {
    const mat = o.mat ?? MAT.plain;
    put(g, hexOf(col), mat, o.uv ?? UVS[mat] ?? null, { hull: !!o.hull, lines: o.lines ? true : undefined });
    return g;
  };
  const place = (g, x, y, z, o) => T(g, { x, y, z, rx: o.rx ?? 0, rz: o.rz ?? 0, yaw: o.yaw ?? 0 });
  const M = {
    /** a finished geometry (millimetres, placed) */
    raw(g, col, o = {}) { return emit(g, col, o); },
    /** a box; o.skip: faces left out where something covers them ("px", "nx", "py", "ny", "pz", "nz") */
    box(w, h, d, x, y, z, col, o = {}) {
      const g = new BoxGeometry(w, h, d);
      if (o.skip) {
        const idx = g.index.array, keep = [];
        for (const [f, name] of ["px", "nx", "py", "ny", "pz", "nz"].entries()) if (!o.skip.includes(name)) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]);
        g.setIndex(keep);
      }
      return emit(place(g, x, y, z, o), col, o);
    },
    /** a cylinder (o.open: no caps; o.t0 / o.tl: a part of the round, θ = 0 is +Z) */
    cyl(r0, r1, h, x, y, z, col, seg = 8, o = {}) {
      return emit(place(new CylinderGeometry(r0, r1, h, seg, 1, !!o.open, o.t0 ?? 0, o.tl ?? TAU), x, y, z, o), col, o);
    },
    /** a cone standing on y (its base centre), o.open: no base */
    cone(r, h, x, y, z, col, seg = 8, o = {}) {
      return emit(place(new ConeGeometry(r, h, seg, 1, !!o.open, o.t0 ?? 0, o.tl ?? TAU), x, y + h / 2, z, o), col, o);
    },
    /** a convex outline in x/y extruded `depth` along z (centred), then placed; o.noCaps: the two ends left open */
    prism(pts, depth, x, y, z, col, o = {}) {
      const p = ccw(pts), f = depth / 2, v = [];
      if (!o.noCaps) for (let i = 1; i < p.length - 1; i++) v.push(...p[0], f, ...p[i], f, ...p[i + 1], f, ...p[0], -f, ...p[i + 1], -f, ...p[i], -f);
      for (let i = 0; i < p.length; i++) {
        const j = (i + 1) % p.length;
        v.push(...p[i], f, ...p[i], -f, ...p[j], -f, ...p[i], f, ...p[j], -f, ...p[j], f);
      }
      return emit(place(nonIndexed(v), x, y, z, o), col, o);
    },
    /** a convex cross-section given as [z, y] extruded `len` along x (a battered wall, a roof's section) */
    prismX(ptsZY, len, x, y, z, col, o = {}) {
      return M.prism(ptsZY.map(([pz, py]) => [-pz, py]), len, x, y, z, col, { ...o, yaw: (o.yaw ?? 0) + Math.PI / 2 });
    },
    /**
     * A slab between a top and a bottom line in the x/y plane (points [x, y] at the same x), from z0 to
     * z1: flying buttresses, the spandrels over an arch (o.noTop: the top is hidden under something).
     */
    strip(top, bottom, z0, z1, col, o = {}) {
      const tris = [];
      const P = (p, z) => [p[0], p[1], z];
      for (let i = 0; i < top.length - 1; i++) {
        const a = top[i], b = top[i + 1], c = bottom[i + 1], d = bottom[i];
        const mid = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (z0 + z1) / 2];
        const faces = [
          [P(a, z1), P(b, z1), P(c, z1)], [P(a, z1), P(c, z1), P(d, z1)],
          [P(a, z0), P(b, z0), P(c, z0)], [P(a, z0), P(c, z0), P(d, z0)],
          [P(d, z0), P(c, z0), P(c, z1)], [P(d, z0), P(c, z1), P(d, z1)],
        ];
        if (!o.noTop) faces.push([P(a, z0), P(b, z0), P(b, z1)], [P(a, z0), P(b, z1), P(a, z1)]);
        tris.push(...outward(faces, mid));
      }
      if (o.ends) for (const [i, k] of [[0, 1], [top.length - 1, top.length - 2]]) {
        const a = top[i], d = bottom[i], ref = [(top[k][0] + bottom[k][0]) / 2, (top[k][1] + bottom[k][1]) / 2, (z0 + z1) / 2];
        tris.push(...outward([[P(a, z0), P(d, z0), P(d, z1)], [P(a, z0), P(d, z1), P(a, z1)]], ref));
      }
      const g = nonIndexed(tris.flat());
      return emit(place(g, o.x ?? 0, o.y ?? 0, o.z ?? 0, o), col, o);
    },
    /** raw triangles (three [x, y, z] corners each), flipped to face away from o.inside when given */
    tris(list, col, o = {}) {
      const tri = [];
      for (let i = 0; i + 2 < list.length; i += 3) tri.push([list[i], list[i + 1], list[i + 2]]);
      const g = nonIndexed((o.inside ? outward(tri, o.inside) : tri.flat()).flat());
      return emit(g, col, o);
    },
    /** a flat strip lying on a wall (timber framing, an arrow slit, a shutter): a plane facing yaw */
    flat(w, h, x, y, z, yaw, col, o = {}) {
      return emit(place(new PlaneGeometry(w, h), x, y, z, { ...o, yaw }), col, { mat: MAT.wood, ...o });
    },
    /** a flat convex outline facing yaw (a dark opening, a pointed tympanum) */
    face(pts, x, y, z, yaw, col, o = {}) {
      const g = fanGeo(pts);
      g.deleteAttribute("uv");
      return emit(place(g, x, y, z, { ...o, yaw }), col, o);
    },
    beam(a, b, t, col, o = {}) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      const g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
      g.rotateY(Math.atan2(dx, dz));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      return emit(g, col, { mat: MAT.wood, ...o });
    },
    pane(w, h, x, y, z, yaw, col, lit = 1) { glass(T(new PlaneGeometry(w, h), { x, y, z, yaw }), hexOf(col), lit); },
    /** glass in a convex outline facing yaw (a lancet, a pointed light) */
    glassPoly(pts, x, y, z, yaw, col, lit = 1) { glass(T(fanGeo(pts), { x, y, z, yaw }), hexOf(col), lit); },
    glassDisc(r, seg, x, y, z, yaw, col, lit = 1) { glass(T(new CircleGeometry(r, seg), { x, y, z, yaw }), hexOf(col), lit); },
    /** a glowing box (a lantern, embers): lit 2 always warm at night */
    glow(w, h, d, x, y, z, col, lit = 2) { glass(T(new BoxGeometry(w, h, d), { x, y, z }), hexOf(col), lit); },
  };
  return M;
}

/**
 * The tools over a filler's P (stations.js workHelpers at K = 1: millimetres already). K: the model is
 * drawn in design millimetres and grown K times on the way out (the kit's buildings are drawn at the
 * table's proportions and grown to the houses' and the people's scale; their doors are given in
 * real millimetres ÷ K so that they stay the size of a door).
 */
export const fromP = (P, K = 1) => mmTools(
  (g, hex, mat, uv, opt) => P.put(K === 1 ? g : g.scale(K, K, K), hex, mat, uv, opt),
  (g, hex, lit) => P.glass(K === 1 ? g : g.scale(K, K, K), hex, lit),
);

/** The tools over a house kit (kit.js, planet units): millimetres scaled down on the way in. */
export function fromKit(kit) {
  const mm = (g) => g.scale(0.001, 0.001, 0.001);
  return mmTools(
    (g, hex, mat, uv, opt) => kit.part(mm(g), hex, mat, uv, { ink: hex, w: 0.8, hull: opt.hull, lines: opt.lines }),
    (g, hex, lit) => kit.glassGeo(mm(g), {}, hex, lit),
  );
}

// ---------------------------------------------------------------- shapes

/**
 * A pointed (Gothic) arch outline of half width hw: straight jambs from y = 0 up to `spring`, two arcs
 * meeting at spring + rise. n points per arc. rise = hw·√3 is the equilateral arch.
 */
function arcRight(hw, spring, rise, n) {
  const R = (hw * hw + rise * rise) / (2 * hw), cx = hw - R, top = Math.asin(Math.min(1, rise / R));
  const right = [];
  for (let i = 0; i <= n; i++) { const a = top * i / n; right.push([cx + R * Math.cos(a), spring + R * Math.sin(a)]); }
  right[n] = [0, spring + rise];
  return right;
}
export function pointed(hw, spring, rise = hw * 1.73, n = 3) {
  const right = arcRight(hw, spring, rise, n);
  return [[-hw, 0], [hw, 0], ...right, ...right.slice(0, n).map(([x, y]) => [-x, y]).reverse()];
}

/** The arc of a pointed arch alone, from the left springing over the apex to the right (2n + 1 points). */
export function pointedArc(hw, spring, rise = hw * 1.73, n = 3) {
  const right = arcRight(hw, spring, rise, n);
  return [...right.slice(0, n).map(([x, y]) => [-x, y]), ...right.reverse()];
}

/**
 * A moulded band round a pointed opening on a wall facing yaw (an archivolt, a hood mould): the strip
 * between the arcs of half width hw0 and hw1 (rises rise0, rise1, the same springing) and the jambs
 * under them, standing on y at (x, z).
 */
export function archBand(M, x, y, z, yaw, hw0, hw1, spring, rise0, rise1, col, n = 3) {
  const a = pointedArc(hw0, spring, rise0, n), b = pointedArc(hw1, spring, rise1, n), tri = [];
  for (let i = 0; i < a.length - 1; i++) tri.push([a[i], b[i], b[i + 1]], [a[i], b[i + 1], a[i + 1]]);
  for (const s of [-1, 1]) tri.push([[s * hw0, 0], [s * hw1, 0], [s * hw1, spring]], [[s * hw0, 0], [s * hw1, spring], [s * hw0, spring]]);
  const v = [];
  for (const [p, q, r] of tri) {
    const cross = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    for (const c of cross < 0 ? [p, r, q] : [p, q, r]) v.push(c[0], c[1], 0);
  }
  return M.raw(T(nonIndexed(v), { x, y, z, yaw }), col, { mat: MAT.stone });
}

/** A flat ring (an annulus) facing yaw, centred at (x, y, z): tracery, a clock's rim. */
export function ringFace(M, r0, r1, seg, x, y, z, yaw, col, o = {}) {
  const v = [], q = (a, r) => [Math.sin(a) * r, Math.cos(a) * r, 0];
  for (let i = 0; i < seg; i++) {
    const a0 = TAU * i / seg, a1 = TAU * (i + 1) / seg;
    v.push(...q(a0, r0), ...q(a1, r0), ...q(a1, r1), ...q(a0, r0), ...q(a1, r1), ...q(a0, r1));
  }
  return M.raw(T(nonIndexed(v), { x, y, z, yaw }), col, { mat: MAT.stone, ...o });
}

/** A round (Romanesque) arch outline: jambs to `spring`, a half circle over them. */
export function roundArch(hw, spring, n = 4) {
  const pts = [[-hw, 0], [hw, 0]];
  for (let i = 0; i <= 2 * n; i++) { const a = Math.PI * i / (2 * n); pts.push([hw * Math.cos(a), spring + hw * Math.sin(a)]); }
  return pts.filter((p, i, all) => i < 2 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-6);
}

/**
 * A gable roof whose ridge runs along x for `len` (o.yaw turns it), at (x, z): the walls' top at y0,
 * the ridge `rise` above; the slabs reach `ovr` past the walls (span wide between them) and `side`
 * past the gable ends; the gable triangles (a prism the length of the roof) in `wall` unless null.
 * Returns the ridge height.
 */
export function gable(M, { x = 0, z = 0, y0, len, span, rise, ovr = 2, side = 2, th = 1.6, col, wall = null, wallMat = MAT.stone, yaw = 0, hull = true, ridge = null, lines = false }) {
  const hs = span / 2, S = Math.atan2(rise, hs), e = th * Math.tan(S);
  const L = Math.hypot(hs + ovr, rise + ovr * Math.tan(S)) + e;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  if (wall != null) {
    const [px, pz] = at(0, 0);
    M.prismX([[-hs, 0], [hs, 0], [0, rise]], len, px, y0, pz, wall, { mat: wallMat, yaw, hull, lines });
  }
  for (const s of [-1, 1]) {
    // (the underside runs from the ridge to past the eave; lengthened by e so the tops meet at the ridge)
    const ux = 0, uy = y0 + rise, ex = s * (hs + ovr), ey = y0 - ovr * Math.tan(S);
    const mz = (ux + ex) / 2 - s * e * Math.cos(S) / 2, my = (uy + ey) / 2 + e * Math.sin(S) / 2;
    const cz = mz + s * Math.sin(S) * th / 2, cy = my + Math.cos(S) * th / 2;
    const [px, pz] = at(0, cz);
    const g = new BoxGeometry(len + 2 * side, th, L);
    g.rotateX(s * S);
    g.rotateY(yaw);
    g.translate(px, cy, pz);
    M.raw(g, col, { mat: MAT.roof, hull });
  }
  const top = y0 + rise + th / Math.cos(S);
  if (ridge != null) {
    const [px, pz] = at(0, 0);
    M.box(len + 2 * side + 0.6, th * 0.9, th * 1.5, px, top - th * 0.2, pz, ridge, { yaw, mat: MAT.wood });
  }
  return top;
}

/**
 * A hip roof over (±w/2, ±d/2) at y0 with a ridge along x of half length rl at y1: four sloping faces,
 * their underside and the eave's edge, th thick. o.yaw turns it about (x, z).
 */
export function hip(M, { x = 0, z = 0, y0, y1, w, d, rl, th = 1.6, col, under = null, yaw = 0, hull = true, mat = MAT.roof }) {
  const a = w / 2, b = d / 2, r = Math.min(rl, a - 0.01);
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const P = (px, py, pz) => [x + px * cs + pz * sn, py, z - px * sn + pz * cs];
  const faces = (dy) => [
    [P(-a, y0 + dy, b), P(a, y0 + dy, b), P(r, y1 + dy, 0)], [P(-a, y0 + dy, b), P(r, y1 + dy, 0), P(-r, y1 + dy, 0)],
    [P(a, y0 + dy, -b), P(-a, y0 + dy, -b), P(-r, y1 + dy, 0)], [P(a, y0 + dy, -b), P(-r, y1 + dy, 0), P(r, y1 + dy, 0)],
    [P(a, y0 + dy, b), P(a, y0 + dy, -b), P(r, y1 + dy, 0)], [P(-a, y0 + dy, -b), P(-a, y0 + dy, b), P(-r, y1 + dy, 0)],
  ];
  const ref = P(0, y0 - th * 4, 0);
  M.tris(outward(faces(0), ref), col, { mat, hull });
  const below = outward(faces(-th), P(0, y1 + d, 0));
  const rim = [];
  const E = [P(-a, y0, b), P(a, y0, b), P(a, y0, -b), P(-a, y0, -b)];
  for (let i = 0; i < 4; i++) {
    const p = E[i], q = E[(i + 1) % 4], p2 = [p[0], p[1] - th, p[2]], q2 = [q[0], q[1] - th, q[2]];
    rim.push([p, p2, q2], [p, q2, q]);
  }
  const ctr = P(0, y0 - th / 2, 0);
  M.tris([...outward(rim, ctr), ...below], under ?? mix(col, 0x000000, 0.35), { mat });
}

/** a pointed window on a wall facing yaw at (x, y = its sill, z): a stone surround, the glass, a mullion */
export function lancet(M, x, y, z, yaw, w, h, { glass = GLASS_WARM, lit = 2, frame = null, mullion = null, n = 2 } = {}) {
  const hw = w / 2, rise = hw * 1.5, spring = h - rise, s = Math.sin(yaw), c = Math.cos(yaw);
  if (frame != null) M.face(pointed(hw + 0.9, spring + 0.3, rise + 0.9, n), x + s * 0.25, y - 0.6, z + c * 0.25, yaw, frame);
  M.glassPoly(pointed(hw, spring, rise, n), x + s * 0.45, y, z + c * 0.45, yaw, glass, lit);
  if (mullion != null) M.flat(0.6, spring + rise * 0.6, x + s * 0.6, y + (spring + rise * 0.6) / 2, z + c * 0.6, yaw, mullion, { mat: MAT.stone });
}

/** a rectangular window with open board shutters on a wall facing yaw, centred at (x, y, z) */
export function shuttered(M, x, y, z, yaw, w, h, { frame, shutter, glass = GLASS, lit = 1, bars = true }) {
  const s = Math.sin(yaw), c = Math.cos(yaw), along = (k, out) => [x + c * k + s * out, z - s * k + c * out];
  const [fx, fz] = along(0, 0.3);
  M.face([[-w / 2 - 0.7, -h / 2 - 0.9], [w / 2 + 0.7, -h / 2 - 0.9], [w / 2 + 0.7, h / 2 + 0.7], [-w / 2 - 0.7, h / 2 + 0.7]], fx, y, fz, yaw, frame);
  const [gx, gz] = along(0, 0.5);
  M.pane(w, h, gx, y, gz, yaw, glass, lit);
  if (bars) { const [bx, bz] = along(0, 0.65); M.flat(0.5, h, bx, y, bz, yaw, frame); }
  for (const k of [-1, 1]) {
    const [sx, sz] = along(k * (w / 2 + w * 0.27 + 0.4), 0.45);
    M.flat(w * 0.52, h + 0.6, sx, y, sz, yaw, shutter);
  }
}

/**
 * A wall slab (local x across, w wide, h tall, from z0 to z1 deep) with arched openings: `arches`
 * [{ x, hw, spring, rise }] pointed (rise > 0) or round (rise < 0: a half circle); the piers between
 * and the spandrels over them. Top at h. Placed at (x, y, z) and turned by yaw.
 */
export function archWall(M, { w, h, z0, z1, arches, col, mat = MAT.stone, hull = true, lines = false, n = 3 }, X = 0, Y = 0, Z = 0, yaw = 0) {
  const sorted = [...arches].sort((a, b) => a.x - b.x);
  const put = (g) => { g.rotateY(yaw); g.translate(X, Y, Z); return g; };
  let left = -w / 2;
  const piers = [];
  for (const a of sorted) { piers.push([left, a.x - a.hw]); left = a.x + a.hw; }
  piers.push([left, w / 2]);
  for (const [l, r] of piers) if (r - l > 1e-3) M.raw(put(new BoxGeometry(r - l, h, z1 - z0).translate((l + r) / 2, h / 2, (z0 + z1) / 2)), col, { mat, hull, lines });
  for (const a of sorted) {
    // (the piers stand under the springing line; the spandrels fill from the arc up to the top)
    const arc = a.rise >= 0 ? pointedArc(a.hw, a.spring, a.rise || a.hw * 1.73, n) : roundArc(a.hw, a.spring, n);
    const mid = Math.floor(arc.length / 2);
    for (const half of [arc.slice(0, mid + 1), arc.slice(mid)]) {
      const top = half.map(([px]) => [px + a.x, h]), bottom = half.map(([px, py]) => [px + a.x, py]);
      M.strip(top, bottom, z0, z1, col, { mat, noTop: true, x: X, y: Y, z: Z, yaw });
    }
  }
}
const roundArc = (hw, spring, n) => {
  const pts = [];
  for (let i = 0; i <= 2 * n; i++) { const a = Math.PI - Math.PI * i / (2 * n); pts.push([hw * Math.cos(a), spring + hw * Math.sin(a)]); }
  return pts;
};

/**
 * A rose window facing yaw centred at (x, y, z): a stone disc, stained glass in `petals` wedges round a
 * golden heart, tracery spokes and a ring. lit 4: the glass glows in its own colours at night.
 */
export function rose(M, x, y, z, yaw, R, { stone, tracery, petals = 12, seg = 16, colours = STAINED, lit = 4 }) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (out) => [x + s * out, y, z + c * out];
  M.cyl(R + 1.4, R + 1.4, 1.2, ...at(0.6), stone, seg, { rx: Math.PI / 2, yaw, mat: MAT.stone });
  const [gx, gy, gz] = at(1.3), r0 = R * 0.34;
  for (let i = 0; i < petals; i++) {
    const a0 = TAU * i / petals, a1 = TAU * (i + 1) / petals, am = (a0 + a1) / 2;
    const pts = [[Math.sin(a0) * r0, Math.cos(a0) * r0], [Math.sin(a0) * R, Math.cos(a0) * R], [Math.sin(am) * R * 1.02, Math.cos(am) * R * 1.02], [Math.sin(a1) * R, Math.cos(a1) * R], [Math.sin(a1) * r0, Math.cos(a1) * r0]];
    M.glassPoly(pts, gx, gy, gz, yaw, colours[i % 2 ? 0 : 1 + (i >> 1) % (colours.length - 1)], lit);
  }
  M.glassDisc(R * 0.34, 8, gx, gy, gz, yaw, colours[2], lit);
  // tracery: spokes through the heart and a ring round it
  const [tx, ty, tz] = at(1.6);
  for (let i = 0; i < petals / 2; i++) M.flat(0.7, R * 2, tx, ty, tz, yaw, tracery, { rz: Math.PI * i / (petals / 2), mat: MAT.stone });
  ringFace(M, R * 0.34, R * 0.44, seg / 2, tx, ty, tz, yaw, tracery);
  ringFace(M, R * 0.96, R * 1.1, seg, tx, ty, tz, yaw, tracery);
}

/** a heraldic banner hung on a wall facing yaw, its top centre at (x, y, z): cloth, swallowtail, a gilt bar and a lozenge */
export function banner(M, x, y, z, yaw, w, h, cloth, emblem = GILT) {
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (out, dy) => [x + s * out, y + dy, z + c * out];
  M.box(w + 1.2, 0.7, 0.7, ...at(0.5, 0), GILT, { yaw });
  M.box(w, h, 0.4, ...at(0.5, -h / 2 - 0.3), cloth, { yaw });
  // (the swallowtail: two points under the cloth)
  M.prism([[-w / 2, 0], [-w * 0.05, 0], [-w / 2, -w * 0.45]], 0.42, ...at(0.5, -h - 0.3), cloth, { yaw });
  M.prism([[w * 0.05, 0], [w / 2, 0], [w / 2, -w * 0.45]], 0.42, ...at(0.5, -h - 0.3), cloth, { yaw });
  M.flat(w * 0.34, w * 0.34, ...at(0.75, -h * 0.42), yaw, emblem, { rz: Math.PI / 4, mat: MAT.plain });
  M.flat(w * 0.8, 0.6, ...at(0.75, -h * 0.78), yaw, emblem, { mat: MAT.plain });
}

/** a flag on a pole standing on (x, y, z), the cloth `len` long blowing toward +x turned by yaw */
export function flag(M, x, y, z, pole, len, cloth, yaw = 0) {
  M.cyl(0.35, 0.45, pole, x, y + pole / 2, z, IRON, 4, { open: true });
  M.cyl(0.7, 0.7, 0.9, x, y + pole + 0.3, z, GILT, 4);
  const h = len * 0.55, top = y + pole - 0.6;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (u, v, w) => [x + u * c + w * s, top + v, z - u * s + w * c];
  // two panels with a fold, both faces drawn (thin cloth), and the swallowtail
  const a = P(0, 0, 0), b = P(len * 0.5, -0.4, 1.0), d = P(len, -0.2, 0), a2 = P(0, -h, 0), b2 = P(len * 0.5, -h - 0.4, 1.0), d2 = P(len * 0.86, -h * 0.5, 0), e2 = P(len, -h, 0);
  const quads = [[a, b, b2, a2], [b, d, d2, b2], [b2, d2, e2]];
  const list = [];
  for (const q of quads) {
    if (q.length === 4) list.push(q[0], q[1], q[2], q[0], q[2], q[3], q[0], q[2], q[1], q[0], q[3], q[2]);
    else list.push(q[0], q[1], q[2], q[0], q[2], q[1]);
  }
  M.tris(list, cloth);
}

/** merlons along x from x0 to x1 (n of them, w wide, pitch (x1 - x0) / n), standing on y at z */
export function merlonsX(M, x0, x1, n, w, h, d, y, z, col, o = {}) {
  const pitch = (x1 - x0) / n;
  for (let i = 0; i < n; i++) M.box(w, h, d, x0 + pitch * (i + 0.5), y + h / 2, z, col, { mat: MAT.stone, ...o });
}

/** merlons round a circle of radius r at (x, z), standing on y */
export function merlonRing(M, x, z, r, n, w, h, d, y, col, phase = 0) {
  for (let i = 0; i < n; i++) {
    const a = phase + TAU * i / n;
    M.box(w, h, d, x + Math.sin(a) * r, y + h / 2, z + Math.cos(a) * r, col, { yaw: a, mat: MAT.stone });
  }
}

/** a pinnacle: a square shaft and a pointed cap (and a little ball), standing on y at (x, z) */
export function pinnacle(M, x, y, z, w, h, col, cap = col) {
  M.box(w, h * 0.45, w, x, y + h * 0.225, z, col, { mat: MAT.stone });
  M.cone(w * 0.78, h * 0.55, x, y + h * 0.45, z, cap, 4, { open: true, yaw: Math.PI / 4 });
}

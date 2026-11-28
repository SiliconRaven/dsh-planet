/**
 * Parts for the level unlocks of the village styles (cottage.js, wafu.js, nordic.js, guofeng-streets.js):
 * the landmark kit's millimetre parts (house-parts.js) plus an outline on the parts that carry a model's
 * silhouette (o.hull: true, as the houses have), and the roof shapes those styles share. Everything is in
 * millimetres in the prop's own frame (+Z the front, y = 0 the ground).
 *
 *   P.box / cyl / beam / profile / pane / light / ring / flame / orb   as landmarkKit; o.hull adds the ink
 *   P.hip(...)     a hip roof (or a pyramid) whose corners can turn up (wafu, Chinese eaves)
 *   P.gable(...)   two slabs on a ridge along x and the gable triangles under them
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, ConeGeometry, SphereGeometry, TorusGeometry } from "three";
import { MAT, T, lumpy, paint, tag } from "./geo.js";
import { UV } from "./kit.js";
import { mix, solidProfile } from "./house-parts.js";

export const SNOW = 0xf4f8fd;
const mm = 0.001;
const xyz = (a) => a.map((v) => v * mm);
const at = (x, y, z, o = {}) => ({ x: x * mm, y: y * mm, z: z * mm, rx: o.rx, yaw: o.yaw, rz: o.rz });
const uvOf = (mat) => (mat === MAT.wood ? UV.wood : mat === MAT.roof ? (x, y, z) => [x + z, y] : mat ? UV.wall : null);
/** outline or not: the kit's options */
const opt = (col, o) => (o.hull ? { ink: typeof col === "number" ? col : 0x777777, w: typeof o.hull === "number" ? o.hull : 0.75 } : { hull: false });

export function villageKit(kit) {
  const P = {
    box(w, h, d, x, y, z, col, o = {}) {
      kit.box(w * mm, h * mm, d * mm, at(x, y, z, o), col, o.mat ?? MAT.plain, o.uv ?? uvOf(o.mat), opt(col, o));
    },
    cyl(top, bottom, h, x, y, z, col, n = 8, o = {}) {
      kit.cyl(top * mm, bottom * mm, h * mm, at(x, y, z, o), col, n, o.mat ?? MAT.plain, o.uv ?? uvOf(o.mat), opt(col, o));
    },
    cone(r, h, x, y, z, col, n = 8, o = {}) {
      kit.cone(r * mm, h * mm, at(x, y, z, o), col, n, o.mat ?? MAT.plain, o.uv ?? uvOf(o.mat), opt(col, o));
    },
    beam(a, b, t, col, o = {}) {
      kit.beam(xyz(a), xyz(b), t * mm, col, o.mat ?? MAT.wood, opt(col, o));
    },
    /** a convex counterclockwise outline in x/y extruded `depth` along z */
    profile(points, depth, x, y, z, col, o = {}) {
      if (!o.hull) return solidProfile(kit, points.map(xyz), depth * mm, at(x, y, z, o), col, o.mat ?? MAT.plain);
      const n = points.length, h = depth / 2, v = [];
      for (let i = 1; i < n - 1; i++) for (const [j, s] of [[0, h], [i, h], [i + 1, h], [0, -h], [i + 1, -h], [i, -h]]) v.push(points[j][0], points[j][1], s);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, [a, b] = [points[i], points[j]];
        v.push(a[0], a[1], h, a[0], a[1], -h, b[0], b[1], -h, a[0], a[1], h, b[0], b[1], -h, b[0], b[1], h);
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(v.map((q) => q * mm)), 3));
      kit.part(T(g, at(x, y, z, o)), col, o.mat ?? MAT.plain, o.mat === MAT.roof ? (px, py, pz) => [pz, px + py] : uvOf(o.mat), opt(col, o));
    },
    /** triangles from a flat list of [x, y, z] corners (three per triangle) */
    tris(points, col, o = {}) {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(points.flat().map((q) => q * mm)), 3));
      g.computeVertexNormals();
      kit.part(T(g, at(o.x ?? 0, o.y ?? 0, o.z ?? 0, o)), col, o.mat ?? MAT.plain, o.uv ?? uvOf(o.mat), opt(col, o));
    },
    /** a glass pane facing +z turned by yaw (rx tilts it back first: a cold frame's lid) */
    pane(w, h, x, y, z, col, lit = 1, yaw = 0, rx = 0) {
      kit.pane(w * mm, h * mm, at(x, y, z, { yaw, rx }), col, lit);
    },
    light(w, h, d, x, y, z, col, lit = 4, o = {}) {
      kit.glow(w * mm, h * mm, d * mm, at(x, y, z, o), col, lit);
    },
    /** a lumpy rock of radius r (lumpy() in geo.js), stretched by sx, sy, sz: a scholar's stone, boulders */
    rock(rnd, r, x, y, z, col, { sx = 1, sy = 1, sz = 1, detail = 1, amp = 0.34, hull = true } = {}) {
      const g = lumpy(rnd, r * mm, detail, 7, amp);
      g.scale(sx, sy, sz);
      g.translate(x * mm, y * mm, z * mm);
      g.computeVertexNormals();
      kit.add(tag(paint(g, col), MAT.boulder), hull ? { ink: col, w: 0.8 } : { hull: false });
    },
    /** a flat disc facing +z turned by yaw (clock dials, lotus leaves with rx) */
    disc(r, x, y, z, col, n = 12, o = {}) {
      kit.part(T(new CircleGeometry(r * mm, n), at(x, y, z, o)), col, o.mat ?? MAT.plain, null, opt(col, o));
    },
    ring(r, t, x, y, z, col, o = {}) {
      const g = new TorusGeometry(r * mm, t * mm, o.tube ?? 4, o.segments ?? 16, o.arc ?? Math.PI * 2);
      if (o.lit) kit.glassGeo(g, at(x, y, z, o), col, o.lit);
      else kit.part(T(g, at(x, y, z, o)), col, MAT.plain, null, opt(col, o));
    },
    flame(x, base, z, r, h, col, lean = 0) {
      const g = new ConeGeometry(r * mm, h * mm, 6, 3), v = g.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const t = v.getY(i) / (h * mm) + 0.5;
        v.setX(i, v.getX(i) + mm * (lean * t * t - r * 0.24 * Math.sin(Math.PI * t)));
      }
      kit.glassGeo(g, at(x, base + h / 2, z, {}), col, 3);
    },
    orb(rx, ry, rz, x, y, z, col, o = {}) {
      const g = new SphereGeometry(1, o.segments ?? 8, o.rows ?? 4, 0, Math.PI * 2, 0, o.dome ? Math.PI / 2 : Math.PI);
      g.scale(rx * mm, ry * mm, rz * mm);
      if (o.lit) kit.glassGeo(g, at(x, y, z, o), col, o.lit);
      else kit.part(T(g, at(x, y, z, o)), col, o.mat ?? MAT.plain, uvOf(o.mat), opt(col, o));
    },
    /**
     * A hip roof: eaves round (±w/2, ±d/2) at y0, a ridge of length `ridge` along x at y1 (0: a pyramid);
     * the eave sags between corners that turn up by `lift`. A slab `th` thick: top (tiles), underside
     * (darker), the fascia along the eave. `n` stations per side (2 is enough for a sweep); rows 2: the
     * slope sags too (flatter at the eave, as the Chinese roofs in guofeng.js); thin: the top only (overviews).
     */
    hip({ w, d, y0, y1, ridge = 0, lift = 0, col, under = null, fascia = null, th = 1.2, n = 2, rows = 1, x = 0, z = 0, yaw = 0, hull = true, mat = MAT.roof, thin = false }) {
      const ex = w / 2, ez = d / 2, rl = Math.min(ridge / 2, ex - 0.01);
      const sides = [
        [[-ex, ez], [ex, ez], [-rl, 0], [rl, 0]],
        [[ex, ez], [ex, -ez], [rl, 0], [rl, 0]],
        [[ex, -ez], [-ex, -ez], [rl, 0], [-rl, 0]],
        [[-ex, -ez], [-ex, ez], [-rl, 0], [-rl, 0]],
      ];
      const top = [], bot = [], rim = [];
      // a point on a side: u along the eave, v from the eave (0) up to the ridge (1)
      const pt = (A, B, A2, B2, u, v, dy) => {
        const ex0 = A[0] + (B[0] - A[0]) * u, ez0 = A[1] + (B[1] - A[1]) * u, rx0 = A2[0] + (B2[0] - A2[0]) * u, rz0 = A2[1] + (B2[1] - A2[1]) * u;
        const k = rows > 1 ? 0.4 * v + 0.6 * v * v : v;
        return [ex0 + (rx0 - ex0) * v, y0 + (y1 - y0) * k + lift * Math.pow(Math.abs(2 * u - 1), 2.2) * (1 - v) * (1 - v) + dy, ez0 + (rz0 - ez0) * v];
      };
      for (const [A, B, A2, B2] of sides) {
        for (let i = 0; i < n; i++) {
          const u0 = i / n, u1 = (i + 1) / n;
          for (let j = 0; j < rows; j++) {
            const v0 = j / rows, v1 = (j + 1) / rows;
            const e0 = pt(A, B, A2, B2, u0, v0, 0), e1 = pt(A, B, A2, B2, u1, v0, 0), r0 = pt(A, B, A2, B2, u0, v1, 0), r1 = pt(A, B, A2, B2, u1, v1, 0);
            top.push(e0, e1, r1, e0, r1, r0);
            const f0 = pt(A, B, A2, B2, u0, v0, -th), f1 = pt(A, B, A2, B2, u1, v0, -th), s0 = pt(A, B, A2, B2, u0, v1, -th), s1 = pt(A, B, A2, B2, u1, v1, -th);
            bot.push(f0, s1, f1, f0, s0, s1);
          }
          const e0 = pt(A, B, A2, B2, u0, 0, 0), e1 = pt(A, B, A2, B2, u1, 0, 0), f0 = pt(A, B, A2, B2, u0, 0, -th), f1 = pt(A, B, A2, B2, u1, 0, -th);
          rim.push(e0, f0, f1, e0, f1, e1);
        }
      }
      const place = (pts) => pts.map(([px, py, pz]) => [x + px * Math.cos(yaw) + pz * Math.sin(yaw), py, z - px * Math.sin(yaw) + pz * Math.cos(yaw)]);
      P.tris(place(top), col, { mat, hull, uv: (px, py, pz) => [px + pz, py * 1.4] });
      if (thin) return;
      P.tris(place(bot), under ?? mix(col, 0x000000, 0.45), {});
      P.tris(place(rim), fascia ?? mix(col, 0x000000, 0.2), {});
    },
    /**
     * Two roof slabs on a ridge along x (length w + 2·side), the eaves at ±(d/2 + ovr), the walls' top at
     * y0, the ridge at y1; the gable triangles under them in `wall` (null: none). Returns the slope.
     */
    gable({ w, d, y0, y1, ovr = 2, side = 2, th = 1.6, col, wall = null, x = 0, z = 0, yaw = 0, hull = true, mat = MAT.roof, ridgeCap = null }) {
      const rise = y1 - y0, slope = Math.atan2(rise, d / 2), len = Math.hypot(d / 2 + ovr, rise + ovr * Math.tan(slope)) + 0.4;
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const put = (px, pz) => [x + px * cs + pz * sn, z - px * sn + pz * cs];
      if (wall != null) {
        for (const s of [-1, 1]) {
          const [gx, gz] = put(s * (w / 2 - 0.15), 0);
          P.profile([[-d / 2, 0], [d / 2, 0], [0, rise]], 0.3, gx, y0, gz, wall, { yaw: yaw + Math.PI / 2, mat: MAT.wall });
        }
      }
      for (const s of [-1, 1]) {
        // (the slab's underside runs from the ridge to the eave; its top is th above along the normal)
        const cy = y0 + rise / 2 - ovr * Math.tan(slope) / 2 + th / 2 * Math.cos(slope), cz = s * ((d / 2 + ovr) / 2 + th / 2 * Math.sin(slope));
        const [px, pz] = put(0, cz);
        P.box(w + 2 * side, th, len, px, cy, pz, col, { rx: s * slope, yaw, mat, hull, uv: (ux, uy, uz) => [ux * cs - uz * sn, uy * 1.3] });
      }
      if (ridgeCap != null) {
        const [px, pz] = put(0, 0);
        P.box(w + 2 * side + 0.4, th * 1.1, th * 1.6, px, y1 + th * 0.75, pz, ridgeCap, { yaw });
      }
      return slope;
    },
  };
  return P;
}

/** a colour with the roof's snow on a snowy island */
export const snowy = (c, col) => (c.snow ? SNOW : col);

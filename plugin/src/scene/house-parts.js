/** Local-frame masonry, glazing and entrances shared by the house models. */
import { BufferAttribute, BufferGeometry, Color, ConeGeometry, SphereGeometry, TorusGeometry } from "three";
import { MAT, T } from "./geo.js";
import { UV } from "./kit.js";

export const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();
export const detail = { hull: false };

/** at(out, up, across) on a wall whose outward normal points along yaw. */
export const wallAt = (wx, wy, wz, wyaw) => (dz = 0, dy = 0, dx = 0) => ({
  x: wx + Math.sin(wyaw) * dz + Math.cos(wyaw) * dx, y: wy + dy, z: wz + Math.cos(wyaw) * dz - Math.sin(wyaw) * dx, yaw: wyaw,
});

/** Map a sash to a portion of the sheet so the glass shader retains the room's gradients and curtains. */
export function sashGlass(glass, u = 0.22, spanX = 0.48, spanY = 0.48) {
  const uv = glass.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * spanX, 0.25 + uv.getY(i) * spanY);
}

/** Extrude a convex, counterclockwise XY section along Z, centred at at. Flat faces keep the edges crisp. */
export function solidProfile(kit, outline, depth, at, color, mat = MAT.wall) {
  const verts = [], front = depth / 2, back = -front;
  const v = (i, z) => [...outline[i], z];
  for (let i = 1; i < outline.length - 1; i++) {
    verts.push(...v(0, front), ...v(i, front), ...v(i + 1, front), ...v(0, back), ...v(i + 1, back), ...v(i, back));
  }
  for (let i = 0; i < outline.length; i++) {
    const j = (i + 1) % outline.length;
    verts.push(...v(i, front), ...v(i, back), ...v(j, back), ...v(i, front), ...v(j, back), ...v(j, front));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(verts), 3));
  kit.part(T(g, at), color, mat, mat === MAT.roof ? (x, y, z) => [z, x + y] : UV.wall, detail);
}

/** A window bank backed by a continuous dark reveal. The mullions stand proud of the inset panes. */
export function windowBank(kit, S, at, w, h, frame, glass, count, pattern = 0, low = false) {
  const q = S.person, t = q * 0.033, pitch = w / count;
  if (!low) kit.box(w + t * 2, h + t * 2, q * 0.041, at(q * 0.018), frame, MAT.plain, null, detail);
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * pitch - w / 2, lit = (i + pattern) % 4 === 0 ? 0 : 1;
    sashGlass(kit.pane(pitch - t, h, at(q * 0.041, 0, x), glass, lit), 0.14 + 0.51 * i / count, 0.51 / count, 0.30);
    if (!low && i > 0) kit.box(t, h, q * 0.056, at(q * 0.033, 0, x - pitch / 2), frame, MAT.plain, null, detail);
  }
  if (!low) for (const s of [-1, 1]) kit.box(w + t * 2, t, q * 0.078, at(q * 0.032, s * (h + t) / 2), frame, MAT.plain, null, detail);
}

/** Central double door at the layout's front wall. The animation covers the stationary leaf when in use. */
export function panelDoor(kit, S, front, frame, color, glass, low = false) {
  const q = S.person, { w, h } = S.door;
  kit.box(w + q * 0.12, h + q * 0.06, q * 0.067, { y: (h + q * 0.06) / 2, z: front - q * 0.005 }, frame, MAT.plain, null, detail);
  kit.box(w, h, q * 0.032, { y: h / 2, z: front + q * 0.031 }, color, MAT.plain, null, detail);
  if (!low) {
    for (const s of [-1, 1]) sashGlass(kit.pane(w * 0.33, h * 0.44, { x: s * w * 0.21, y: h * 0.65, z: front + q * 0.049 }, glass, 1), s < 0 ? 0.06 : 0.28, 0.17, 0.22);
    kit.box(q * 0.025, h, q * 0.022, { y: h / 2, z: front + q * 0.046 }, frame, MAT.plain, null, detail);
    kit.box(w + q * 0.14, q * 0.04, q * 0.17, { y: q * 0.02, z: front + q * 0.064 }, frame, MAT.stone, UV.stone, detail);
  }
  return { w, h, z: front + q * 0.058, color };
}

/** Millimetre-scale parts for street furniture and landmarks. Rotations are in the kit's local frame. */
export function landmarkKit(kit) {
  const mm = 0.001, xyz = a => a.map(v => v * mm);
  const at = (x, y, z, o) => ({ x: x * mm, y: y * mm, z: z * mm, rx: o.rx, yaw: o.yaw, rz: o.rz });
  return {
    box(w, h, d, x, y, z, col, o = {}) {
      kit.box(w * mm, h * mm, d * mm, at(x, y, z, o), col, o.mat ?? MAT.plain, o.mat ? UV.wall : null, detail);
    },
    cyl(top, bottom, h, x, y, z, col, n = 8, o = {}) {
      kit.cyl(top * mm, bottom * mm, h * mm, at(x, y, z, o), col, n, o.mat ?? MAT.plain, o.mat ? UV.wall : null, detail);
    },
    beam(a, b, t, col, mat = MAT.plain) {
      kit.beam(xyz(a), xyz(b), t * mm, col, mat, detail);
    },
    profile(points, depth, x, y, z, col, o = {}) {
      solidProfile(kit, points.map(xyz), depth * mm, at(x, y, z, o), col, o.mat ?? MAT.plain);
    },
    face(points, col) {
      const vertices = [];
      for (let i = 1; i < points.length - 1; i++) for (const j of [0, i, i + 1, 0, i + 1, i]) vertices.push(...xyz(points[j]));
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
      kit.part(g, col, MAT.plain, null, detail);
    },
    pane(w, h, x, y, z, col, lit = 1, yaw = 0) {
      sashGlass(kit.pane(w * mm, h * mm, at(x, y, z, { yaw }), col, lit), 0.18, 0.26, 0.34);
    },
    light(w, h, d, x, y, z, col, lit = 4, o = {}) {
      kit.glow(w * mm, h * mm, d * mm, at(x, y, z, o), col, lit);
    },
    ring(r, t, x, y, z, col, o = {}) {
      const g = new TorusGeometry(r * mm, t * mm, 4, o.segments ?? 20, o.arc ?? Math.PI * 2);
      if (o.lit) kit.glassGeo(g, at(x, y, z, o), col, o.lit);
      else kit.part(T(g, at(x, y, z, o)), col, MAT.plain, null, detail);
    },
    flame(x, base, z, r, h, col, lean = 0) {
      const g = new ConeGeometry(r * mm, h * mm, 7, 4), v = g.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const t = v.getY(i) / (h * mm) + 0.5;
        v.setX(i, v.getX(i) + mm * (lean * t * t - r * 0.24 * Math.sin(Math.PI * t)));
      }
      kit.glassGeo(g, at(x, base + h / 2, z, {}), col, 3);
    },
    orb(rx, ry, rz, x, y, z, col, o = {}) {
      const g = new SphereGeometry(1, o.segments ?? 10, o.rows ?? 5, 0, Math.PI * 2, 0, o.dome ? Math.PI / 2 : Math.PI);
      g.scale(rx * mm, ry * mm, rz * mm);
      if (o.lit) kit.glassGeo(g, at(x, y, z, o), col, o.lit);
      else kit.part(T(g, at(x, y, z, o)), col, MAT.plain, null, detail);
    }
  };
}

/**
 * Helpers for the level unlocks that a house style builds in its own look (infra.js): the millimetre
 * kit of house-parts.js landmarkKit plus a few shapes it lacks (glass cylinders and discs, spots that
 * lie on a dome, toadstool caps, gears). A style's table is { kind: fn(P, S, c, kit) | null }.
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry } from "three";
import { MAT, T } from "./geo.js";
import { detail, landmarkKit } from "./house-parts.js";

const mm = 0.001;

/** { kind: fn(P, S, c, kit) | null } → infra.js builders (kit, S, c); null stays null (the style has none). */
export function styleBuilders(models) {
  return Object.fromEntries(Object.entries(models).map(([kind, fn]) => [kind, fn === null ? null : (kit, S, c) => fn(landmarkKit(kit), S, c, kit)]));
}

/** A glass cylinder (a lantern room), radius r, height h, centred at (x, y, z). */
export function glassCyl(kit, r, h, x, y, z, col, seg = 8, lit = 4) {
  kit.glassGeo(new CylinderGeometry(r * mm, r * mm, h * mm, seg), { x: x * mm, y: y * mm, z: z * mm }, col, lit);
}

/** A round pane of radius r facing along yaw (a porthole, a round window), centred at (x, y, z). */
export function glassDisc(kit, r, x, y, z, yaw, col, seg = 8, lit = 1) {
  kit.glassGeo(new CircleGeometry(r * mm, seg), { x: x * mm, y: y * mm, z: z * mm, yaw }, col, lit);
}

/** A round window: a frame ring of radius r (a short cylinder) with a pane, on a wall facing yaw. */
export function roundWin(P, kit, r, x, y, z, yaw, frame, glass, lit = 1, seg = 8) {
  P.cyl(r, r, .8, x, y, z, frame, seg, { rx: Math.PI / 2, yaw });
  glassDisc(kit, r * .76, x + Math.sin(yaw) * .45, y, z + Math.cos(yaw) * .45, yaw, glass, seg, lit);
}

/**
 * A flattened round spot lying on the dome of radii (R, H, R) centred at (cx, cy, cz): azimuth a
 * (0 = +Z), elevation e (0 = the rim, π/2 = the top), radius r. Tilted to the dome's normal so it
 * never floats off the curve.
 */
export function domeSpot(P, cx, cy, cz, R, H, a, e, r, col, low = false) {
  const ce = Math.cos(e), se = Math.sin(e);
  const sink = 1 - r * r / (2 * R * R);
  const x = cx + R * ce * Math.sin(a) * sink, y = cy + H * se * sink, z = cz + R * ce * Math.cos(a) * sink;
  const tilt = Math.atan2(ce / R, se / H);
  P.orb(r, r * .3, r, x, y, z, col, { rx: tilt, yaw: a, segments: low ? 4 : 6, rows: low ? 2 : 3 });
}

/**
 * A toadstool cap: a dome of radii (R, H, R) whose rim is at y, its gills below it (down to the stem
 * radius), spots of colour `dot` on top. lean: azimuth offset of the spots.
 */
export function toadCap(P, x, y, z, R, H, cap, gill, dot, { seg = 12, rows = 4, spots = 5, stemR = R * .28, gillH = H * .3, spotR = R * .16, phase = .6, low = false } = {}) {
  P.orb(R, H, R, x, y, z, cap, { dome: true, segments: seg, rows });
  if (gill != null) P.cyl(R * .97, stemR, gillH, x, y - gillH / 2, z, gill, seg);
  for (let k = 0; k < spots; k++) {
    const a = phase + k * 2.39996, e = .3 + ((k * 3) % 5) * .13;
    domeSpot(P, x, y, z, R, H, a, e, spotR * (k % 3 === 1 ? .78 : 1), dot, low);
  }
}

/**
 * A gear in the XY plane (facing +Z before at.yaw / at.rx): n square teeth, radius r to the tooth tips,
 * thickness t, millimetres. 16·n triangles.
 */
export function gear(kit, r, n, t, at, col) {
  const root = r * .8, pts = [];
  for (let k = 0; k < n; k++) {
    const a0 = k * Math.PI * 2 / n, s = Math.PI * 2 / n;
    pts.push([root, a0], [r, a0 + s * .12], [r, a0 + s * .42], [root, a0 + s * .54]);
  }
  const xy = pts.map(([rr, a]) => [Math.cos(a) * rr * mm, Math.sin(a) * rr * mm]);
  const f = t / 2 * mm, pos = [];
  for (let i = 0; i < xy.length; i++) {
    const [ax, ay] = xy[i], [bx, by] = xy[(i + 1) % xy.length];
    pos.push(0, 0, f, ax, ay, f, bx, by, f, 0, 0, -f, bx, by, -f, ax, ay, -f);
    pos.push(ax, ay, f, ax, ay, -f, bx, by, -f, ax, ay, f, bx, by, -f, bx, by, f);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  kit.part(T(g, { x: at.x * mm, y: at.y * mm, z: at.z * mm, yaw: at.yaw ?? 0, rx: at.rx ?? 0, rz: at.rz ?? 0 }), col, MAT.plain, null, detail);
}

/** A sloping pane (a glasshouse roof): w × h, turned rx about X then yaw, centred at (x, y, z). */
export function slopePane(kit, w, h, x, y, z, rx, yaw, col, lit = 1) {
  kit.pane(w * mm, h * mm, { x: x * mm, y: y * mm, z: z * mm, rx, yaw }, col, lit);
}

/** A half-disc arch top (a door or window head) of half width r and rise h, depth d, standing at y. */
export const archTop = (r, h, n = 6) => {
  const pts = [[-r, 0], [r, 0]];
  for (let i = 1; i < n; i++) { const a = Math.PI * i / n; pts.push([r * Math.cos(a), h * Math.sin(a)]); }
  return pts;
};

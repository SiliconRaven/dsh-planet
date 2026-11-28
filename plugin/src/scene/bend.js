/**
 * Islands follow the planet (docs/M3b-world.md §12). An island is designed flat in its own frame
 * (origin on the sea under its centre, +Y out of the planet, the sea at y = 0), then bent onto the
 * sphere of radius R:
 *   ground   every vertex drops by the sphere's sag under it, R − √(R² − d²) (d: its distance from
 *            the island's axis), along the island's up axis: the flat top becomes a cap of the
 *            planet, the flat sea becomes the planet's sea, and x / z stay where they were (routes,
 *            spots and stations keep their island-local x / z; only heights change);
 *   objects  a house, a tree, a prop is moved and tilted as a whole: the drop and the planet's normal
 *            at its footprint (its anchor), so its walls stand square to the ground under it.
 * A part says how to bend it in geometry.userData: `anchor` [x, y, z] (rigid about that point) or
 * `anchors` (Float32Array, 3 per vertex; NaN = that vertex on its own); neither: every vertex on its own.
 */
import { Matrix4, Quaternion, Vector3 } from "three";

const UP = new Vector3(0, 1, 0);
const _n = new Vector3(), _v = new Vector3(), _q = new Quaternion(), _m4 = new Matrix4();

/** How far the sphere of radius R falls below its tangent plane at distance √(x² + z²) from the axis. */
export function sagAt(R, x, z) {
  if (!(R > 0) || !Number.isFinite(R)) return 0;
  const d2 = x * x + z * z, r2 = R * R;
  return d2 >= r2 ? R : R - Math.sqrt(r2 - d2);
}

/** The rotation taking the island's up axis to the planet's normal under (x, z). */
export function tiltAt(R, x, z, out = new Quaternion()) {
  if (!(R > 0) || !Number.isFinite(R)) return out.identity();
  const ny = Math.sqrt(Math.max(1e-12, R * R - x * x - z * z));
  return out.setFromUnitVectors(UP, _n.set(x, ny, z).normalize());
}

/** The island-local ground height at (x, z) for a top designed flat at groundY. */
export const groundAt = (R, groundY, x, z) => groundY - sagAt(R, x, z);

/**
 * A bend for one island on a planet of radius R (no R, or Infinity: nothing bends).
 *   point(p, anchor?)   a point [x, y, z] bent on its own, or with the object based at `anchor` [x, y, z]
 *   quat(anchor)        the object's tilt (a Quaternion), for parts posed later (doors, movers)
 *   geometry(g)         a geometry in place (positions, normals), as its userData says
 */
export function makeBend(R) {
  const on = R > 0 && Number.isFinite(R);
  function point(p, anchor = null) {
    if (!on) return [p[0], p[1], p[2]];
    if (!anchor) return [p[0], p[1] - sagAt(R, p[0], p[2]), p[2]];
    const [bx, by, bz] = anchor;
    tiltAt(R, bx, bz, _q);
    _v.set(p[0] - bx, p[1] - by, p[2] - bz).applyQuaternion(_q);
    return [bx + _v.x, by + _v.y - sagAt(R, bx, bz), bz + _v.z];
  }
  function quat(anchor) { return on && anchor ? tiltAt(R, anchor[0], anchor[2]) : new Quaternion(); }
  function geometry(g) {
    if (!on || !g) return g;
    const pos = g.attributes.position, nrm = g.attributes.normal;
    const P = pos.array, N = nrm ? nrm.array : null, n = pos.count;
    const one = g.userData?.anchor ?? null, per = g.userData?.anchors ?? null;
    if (one) {
      const [bx, by, bz] = one;
      const e = _m4.makeRotationFromQuaternion(tiltAt(R, bx, bz, _q)).elements;
      const drop = sagAt(R, bx, bz);
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        const x = P[k] - bx, y = P[k + 1] - by, z = P[k + 2] - bz;
        P[k] = bx + e[0] * x + e[4] * y + e[8] * z;
        P[k + 1] = by - drop + e[1] * x + e[5] * y + e[9] * z;
        P[k + 2] = bz + e[2] * x + e[6] * y + e[10] * z;
        if (N) {
          const nx = N[k], ny = N[k + 1], nz = N[k + 2];
          N[k] = e[0] * nx + e[4] * ny + e[8] * nz;
          N[k + 1] = e[1] * nx + e[5] * ny + e[9] * nz;
          N[k + 2] = e[2] * nx + e[6] * ny + e[10] * nz;
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        const anch = per && Number.isFinite(per[k]);
        const ax = anch ? per[k] : P[k], az = anch ? per[k + 2] : P[k + 2];
        const ny0 = Math.sqrt(Math.max(1e-12, R * R - ax * ax - az * az));
        const drop = R - ny0;
        if (!anch) P[k + 1] -= drop;
        else {
          const ay = per[k + 1];
          const x = P[k] - ax, y = P[k + 1] - ay, z = P[k + 2] - az;
          const r = rot(x, y, z, ax / R, ny0 / R, az / R);
          P[k] = ax + r[0]; P[k + 1] = ay - drop + r[1]; P[k + 2] = az + r[2];
        }
        if (N) { const r = rot(N[k], N[k + 1], N[k + 2], ax / R, ny0 / R, az / R); N[k] = r[0]; N[k + 1] = r[1]; N[k + 2] = r[2]; }
      }
    }
    pos.needsUpdate = true;
    if (nrm) nrm.needsUpdate = true;
    g.boundingSphere = null; g.boundingBox = null;
    return g;
  }
  return { R: on ? R : Infinity, on, point, quat, geometry, sag: (x, z) => (on ? sagAt(R, x, z) : 0) };
}

const _r = [0, 0, 0];
/** (x, y, z) rotated by the rotation taking up to the unit (nx, ny, nz) (Rodrigues; axis up × n). */
function rot(x, y, z, nx, ny, nz) {
  const s2 = nx * nx + nz * nz;
  if (s2 < 1e-14) { _r[0] = x; _r[1] = y; _r[2] = z; return _r; }
  const c = ny, k1 = (1 - c) / s2;
  const ax = nz, az = -nx; // axis a = (nz, 0, −nx), |a| = sin θ
  const dot = ax * x + az * z;
  _r[0] = c * x - az * y + k1 * ax * dot;
  _r[1] = c * y + az * x - ax * z;
  _r[2] = c * z + ax * y + k1 * az * dot;
  return _r;
}

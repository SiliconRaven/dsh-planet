/**
 * Outlines of a set of blocks on the continent grid (continent.js: block "x,y" is the unit square
 * [x, x+1] × [y, y+1]), for the continent's road surface, a region's ground and a park: closed loops
 * along the block edges, land on the left (outer loops counter-clockwise with y up, holes clockwise),
 * collinear runs merged, every edge moved `inset` toward the land (negative: out into the sea).
 *
 * Two blocks that touch only at a corner: kept apart (`join` false: each its own loop, so an inset
 * cannot cross itself there) or joined into one loop (`join` true: what an outward offset needs).
 * Pure; grid units in and out.
 */
const K = (x, y) => `${x},${y}`;

export function blockOutline(cells, { inset = 0, join = false } = {}) {
  const set = new Set(cells.map(([x, y]) => K(x, y)));
  const has = (x, y) => set.has(K(x, y));
  // directed boundary edges, the block on their left: start vertex → [end vertex…]
  const out = new Map();
  const add = (ax, ay, bx, by) => { const k = K(ax, ay); if (!out.has(k)) out.set(k, []); out.get(k).push([bx, by]); };
  for (const [x, y] of cells) {
    if (!has(x, y - 1)) add(x, y, x + 1, y);
    if (!has(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!has(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!has(x - 1, y)) add(x, y + 1, x, y);
  }
  const used = new Set();
  const loops = [];
  const starts = [...out.keys()].sort();
  for (const s of starts) {
    for (const first of out.get(s)) {
      const ek = `${s}>${first}`;
      if (used.has(ek)) continue;
      const pts = [];
      let [cx, cy] = s.split(",").map(Number);
      let [nx, ny] = first;
      used.add(ek);
      for (let guard = 0; guard < 100000; guard++) {
        pts.push([cx, cy]);
        const dx = nx - cx, dy = ny - cy;
        const cand = out.get(K(nx, ny)) ?? [];
        if (!cand.length) break;
        // at a corner two blocks share: turn left (keep them apart) or right (join them); the way on
        // is fixed by the geometry, so the loop closes on the edge it started with
        let pick = cand[0];
        if (cand.length > 1) {
          const turn = ([ex, ey]) => dx * (ey - ny) - dy * (ex - nx); // > 0: a left turn
          pick = [...cand].sort((a, b) => (join ? turn(a) - turn(b) : turn(b) - turn(a)))[0];
        }
        const pk = `${K(nx, ny)}>${pick[0]},${pick[1]}`;
        if (used.has(pk)) break;
        used.add(pk);
        cx = nx; cy = ny;
        [nx, ny] = pick;
      }
      loops.push(simplify(pts));
    }
  }
  return loops.filter((p) => p.length >= 4).map((p) => {
    const pts = inset ? offset(p, inset) : p;
    const a = area(pts);
    return { pts, hole: a < 0, area: Math.abs(a) };
  }).sort((a, b) => b.area - a.area);
}

/** Collinear points dropped. */
function simplify(pts) {
  const n = pts.length, keep = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) keep.push(b);
  }
  return keep;
}

/** Every vertex moved by d along both of its edges' left normals (right angles: the corner of the inset). */
function offset(pts, d) {
  const n = pts.length;
  return pts.map((b, i) => {
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n];
    const ux = Math.sign(b[0] - a[0]), uy = Math.sign(b[1] - a[1]);
    const vx = Math.sign(c[0] - b[0]), vy = Math.sign(c[1] - b[1]);
    // left normals of the edge in (a→b) and out (b→c)
    return [b[0] + d * (-uy - vy), b[1] + d * (ux + vx)];
  });
}

/** Signed area (y up: counter-clockwise > 0). */
export function area(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/** Points along a closed loop no farther apart than `step` (the corners kept). */
export function densify(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

/** Even-odd point in polygon. */
export function inLoop(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

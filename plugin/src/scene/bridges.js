/**
 * Bridges between islands of the same group (same parent folder, docs/M3b-world.md §5, §8.2) that sit
 * close together: a plank bridge over the sea from coast to coast, following the planet's curve. Only
 * short gaps get one (never across half the planet); within a group the shortest gaps are bridged
 * first and only as many as connect the group (a spanning forest), at most two per island.
 *
 * Built in world space (the planet frame), parts in the world toon / hull lists.
 */
import { BoxGeometry, CylinderGeometry, Matrix4, Quaternion, Vector3 } from "three";
import { MAT, hullOf, mk } from "./geo.js";
import { inkOf } from "./kit.js";
import { sagAt } from "./bend.js";

/**
 * Planet units of open water a bridge may span (coast to coast): a short hop between neighbours, never
 * a long stick laid over the curving sea (M3b §12). About four people long.
 */
export const MAX_GAP = 0.16;
const WOOD = [0xd9ae7a, 0xcb9f6c], POST = 0x7d5c4a, RAIL = 0xcaa173, GIRDER = 0xa8794f;

/**
 * entries: [{ id, group, dir: Vector3, quat, matrix, layout }], R: planet radius.
 * → [{ a, b, gap, ends: [{ id, local: [x, y, z] }, …] , toon: [geo], hull: [geo], low: [geo] }]
 */
export function groupBridges(entries, R) {
  const byGroup = new Map();
  for (const e of entries) {
    if (!e.group || e.layout.kind === "raft" || !e.layout.edge) continue;
    if (!byGroup.has(e.group)) byGroup.set(e.group, []);
    byGroup.get(e.group).push(e);
  }
  const out = [];
  const inv = new Matrix4();
  const v = new Vector3();
  for (const list of byGroup.values()) {
    if (list.length < 2) continue;
    const cands = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      const theta = A.dir.angleTo(B.dir);
      // the direction to the other island in each one's frame
      const aAng = localAngle(A, B.dir, inv, v), bAng = localAngle(B, A.dir, inv, v);
      const eA = A.layout.edge(aAng), eB = B.layout.edge(bAng);
      const gap = theta * R - eA - eB;
      if (gap > MAX_GAP || gap < 0.012) continue;
      cands.push({ A, B, gap, aAng, bAng, eA, eB });
    }
    cands.sort((p, q) => p.gap - q.gap);
    const parent = new Map(list.map((e) => [e.id, e.id]));
    const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    const count = new Map();
    for (const c of cands) {
      const ra = find(c.A.id), rb = find(c.B.id);
      if (ra === rb) continue;
      if ((count.get(c.A.id) ?? 0) >= 2 || (count.get(c.B.id) ?? 0) >= 2) continue;
      // land where nothing stands (not on the dock, a house, a station or an islet's bridge)
      const la = landing(c.A, c.aAng), lb = landing(c.B, c.bAng);
      if (la == null || lb == null) continue;
      c.aAng = la; c.bAng = lb; c.eA = c.A.layout.edge(la); c.eB = c.B.layout.edge(lb);
      parent.set(ra, rb);
      count.set(c.A.id, (count.get(c.A.id) ?? 0) + 1);
      count.set(c.B.id, (count.get(c.B.id) ?? 0) + 1);
      out.push(build(c, R));
    }
  }
  return out;
}

/** The bearing (island-local angle) from island E toward a direction on the planet. */
function localAngle(E, otherDir, inv, v) {
  inv.copy(E.matrix).invert();
  v.setFromMatrixPosition(E.matrix);
  const p = otherDir.clone().multiplyScalar(v.length()).applyMatrix4(inv);
  return Math.atan2(p.z, p.x);
}

/** The nearest bearing to `a0` where a bridge can come ashore on this island (null: none near). */
function landing(E, a0) {
  const L = E.layout;
  const diff = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  for (const d of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.42, -0.42]) {
    const a = a0 + d;
    const e = L.edge(a);
    if (L.dock && diff(a, L.dockA) < 0.4) continue;
    if ((L.shape?.islets ?? []).some((q) => diff(a, q.a) < 0.35)) continue;
    if ((L.offshore ?? []).some((o) => diff(a, o) < 0.45)) continue;
    let ok = true;
    for (const k of [0.006, 0.02]) {
      const x = Math.cos(a) * (e - k), z = Math.sin(a) * (e - k);
      if (L.obstacles.some((o) => o.kind !== "tree" && Math.hypot(o.x - x, o.z - z) < o.rad + 0.014)) ok = false;
    }
    if (ok) return a;
  }
  return null;
}

function build(c, R) {
  const { A, B } = c;
  const inA = 0.008;
  const endA = new Vector3(Math.cos(c.aAng) * (c.eA - inA), A.layout.groundY, Math.sin(c.aAng) * (c.eA - inA));
  const endB = new Vector3(Math.cos(c.bAng) * (c.eB - inA), B.layout.groundY, Math.sin(c.bAng) * (c.eB - inA));
  // (the islands are bent onto the planet: the ends sit on the curved ground, bend.js)
  const onGround = (p) => new Vector3(p.x, p.y - sagAt(R, p.x, p.z), p.z);
  const wA = onGround(endA).applyMatrix4(A.matrix), wB = onGround(endB).applyMatrix4(B.matrix);
  const hA = wA.length() - R, hB = wB.length() - R;
  const nA = wA.clone().normalize(), nB = wB.clone().normalize();
  const ang = nA.angleTo(nB);
  const span = ang * R;
  const arch = Math.min(0.02, 0.008 + span * 0.04);
  const at = (t) => {
    const s = Math.sin(ang) || 1e-6;
    const d = nA.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(nB, Math.sin(t * ang) / s).normalize();
    return { d, p: d.clone().multiplyScalar(R + hA + (hB - hA) * t + arch * Math.sin(Math.PI * t) - 0.0006) };
  };
  const toon = [], hull = [], low = [];
  const width = 0.024;
  const n = Math.max(4, Math.round(span / 0.0075));
  const m = new Matrix4(), q = new Quaternion(), basis = new Matrix4();
  const xAxis = new Vector3(), yAxis = new Vector3(), zAxis = new Vector3();
  /** a box of size (w, h, len) centred at point p, its length along the deck, up along the planet normal */
  const place = (geo, p, d, tangent) => {
    yAxis.copy(d);
    zAxis.copy(tangent).addScaledVector(yAxis, -tangent.dot(yAxis)).normalize();
    xAxis.copy(yAxis).cross(zAxis).normalize();
    basis.makeBasis(xAxis, yAxis, zAxis);
    q.setFromRotationMatrix(basis);
    m.compose(p, q, new Vector3(1, 1, 1));
    return geo.applyMatrix4(m);
  };
  const deckPts = [];
  for (let i = 0; i <= n; i++) deckPts.push(at(i / n));
  for (let i = 0; i < n; i++) {
    const a = deckPts[i], b = deckPts[i + 1];
    const mid = at((i + 0.5) / n);
    const tangent = b.p.clone().sub(a.p);
    const len = tangent.length();
    const g = place(new BoxGeometry(width, 0.0024, len * 0.92), mid.p, mid.d, tangent);
    toon.push(mk(g, WOOD[i % 2], MAT.wood, (x, y, z) => [x * 3 + z * 3 + i * 0.37, y]));
  }
  // side girders under the deck edges: a solid beam all along (no ladder of planks and posts from the side)
  const side = new Vector3();
  for (let i = 0; i < n; i++) {
    const a = deckPts[i], b = deckPts[i + 1];
    const mid = at((i + 0.5) / n);
    const tangent = b.p.clone().sub(a.p);
    const ahead = tangent.clone().normalize();
    for (const s of [-1, 1]) {
      side.copy(mid.d).cross(ahead).normalize().multiplyScalar(s * (width / 2 + 0.0006));
      const g = place(new BoxGeometry(0.0022, 0.0062, tangent.length() * 1.01), mid.p.clone().add(side).addScaledVector(mid.d, -0.0024), mid.d, tangent);
      const gg = mk(g, GIRDER, MAT.wood, (x, y, z) => [y * 3, x * 3 + z * 3]);
      toon.push(gg);
      if (i % 2 === 0) hull.push(hullOf(gg, inkOf(GIRDER), 0.7));
    }
  }
  // railings on posts every ~30 mm (a handrail and a mid rail); piles down into the sea every ~45 mm
  const posts = Math.max(2, Math.round(span / 0.03));
  for (const s of [-1, 1]) {
    let prev = null;
    for (let k = 0; k <= posts; k++) {
      const t = k / posts;
      const { d, p } = at(t);
      const ahead = at(Math.min(1, t + 0.01)).p.sub(at(Math.max(0, t - 0.01)).p);
      side.copy(d).cross(ahead).normalize().multiplyScalar(s * (width / 2 - 0.0012));
      const top = p.clone().add(side).addScaledVector(d, 0.019);
      const post = place(new BoxGeometry(0.0026, 0.019, 0.0026), p.clone().add(side).addScaledVector(d, 0.0095), d, ahead);
      const pg = mk(post, POST, MAT.wood);
      toon.push(pg);
      if (prev) {
        const seg = top.clone().sub(prev);
        const rail = place(new BoxGeometry(0.0018, 0.0018, seg.length()), prev.clone().add(top).multiplyScalar(0.5), d, seg);
        const rg = mk(rail, RAIL, MAT.wood);
        toon.push(rg);
        hull.push(hullOf(rg, inkOf(RAIL), 0.5));
        const midR = place(new BoxGeometry(0.0012, 0.0012, seg.length()), prev.clone().add(top).multiplyScalar(0.5).addScaledVector(d, -0.0095), d, seg);
        toon.push(mk(midR, RAIL, MAT.wood));
      }
      prev = top;
    }
  }
  const piles = Math.max(1, Math.round(span / 0.045));
  for (let k = 1; k <= piles; k++) {
    const t = k / (piles + 1);
    const { d, p } = at(t);
    const ahead = at(Math.min(1, t + 0.01)).p.sub(at(Math.max(0, t - 0.01)).p);
    const h = p.length() - (R - 0.006);
    for (const s of [-1, 1]) {
      side.copy(d).cross(ahead).normalize().multiplyScalar(s * (width / 2 - 0.002));
      const c = place(new CylinderGeometry(0.0026, 0.003, h, 7), p.clone().add(side).addScaledVector(d, -h / 2), d, ahead);
      const g = mk(c, POST, MAT.wood);
      toon.push(g);
      hull.push(hullOf(g, inkOf(POST), 0.6));
    }
    // a cross beam under the deck between the two piles
    side.copy(d).cross(ahead).normalize();
    const cb = new BoxGeometry(width + 0.004, 0.0034, 0.0034);
    const xb = place(cb, p.clone().addScaledVector(d, -0.0062), d, ahead);
    toon.push(mk(xb, POST, MAT.wood));
  }
  // the deck's outline: one long thin box per stretch would poke out of the arch; outline each plank pair instead
  for (let i = 0; i < n; i += 2) {
    const a = deckPts[i], b = deckPts[Math.min(n, i + 2)];
    const mid = at((i + 1) / n);
    const tangent = b.p.clone().sub(a.p);
    hull.push(hullOf(place(new BoxGeometry(width, 0.0024, tangent.length()), mid.p, mid.d, tangent), inkOf(WOOD[0]), 1));
  }
  {
    // the overview: the deck in a few pieces along the arc, with its side beams (not one straight plank)
    const nl = Math.max(3, Math.round(span / 0.03));
    for (let i = 0; i < nl; i++) {
      const a = at(i / nl), b = at((i + 1) / nl), mid = at((i + 0.5) / nl);
      const tangent = b.p.clone().sub(a.p);
      low.push(mk(place(new BoxGeometry(width, 0.0026, tangent.length() * 1.02), mid.p, mid.d, tangent), WOOD[0], MAT.wood));
      for (const s of [-1, 1]) {
        side.copy(mid.d).cross(tangent.clone().normalize()).normalize().multiplyScalar(s * (width / 2 + 0.0008));
        low.push(mk(place(new BoxGeometry(0.0026, 0.0068, tangent.length() * 1.02), mid.p.clone().add(side).addScaledVector(mid.d, -0.0016), mid.d, tangent), GIRDER, MAT.wood));
      }
    }
  }
  return {
    a: A.id, b: B.id, gap: c.gap, span,
    ends: [{ id: A.id, local: endA.toArray(), world: wA }, { id: B.id, local: endB.toArray(), world: wB }],
    deck: deckPts.map((x) => x.p),
    toon, hull, low,
  };
}

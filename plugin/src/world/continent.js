/**
 * Continent mode (docs/M5-proposal.md, 「大陆模式」 1–3 and 7): which projects share a continent, and
 * where each project's region lies on its continent's block grid. Pure and deterministic: no three, no
 * DOM, no Math.random; the same input always gives the same output.
 *
 *  - assignContinents(projects, { cap, pins, relate, prev }) — agglomerative grouping by relatedness
 *    (same parent folder first), at most `cap` continents, the player's pins kept, the previous
 *    assignment fed back in so a new project never reshuffles the others.
 *  - layoutContinent(prev, regions, opts) — a continent is a set of square blocks (街区) on an integer
 *    grid; each region (project) owns a connected set of them. New regions join at the coast (or keep
 *    their rigid shape when moved across continents via `region.shape`); a growing region fills concavities
 *    and avoids single-cell tails, eats parks first without pushing, or pushes neighbours outward as rigid
 *    shapes when enclosed. Adjacent parks merge into cohesive park groups; stray single-cell coastal parks
 *    shrink back to sea without moving existing regions, while enclosed single-cell parks become reserves
 *    for their tightest neighbour.
 *  - continentRoads(state) — streets inside regions, arterials between regions, a coastal ring road.
 *  - continentCoast(state, { margin, seed }) — a natural coastline (marching squares on a smooth field
 *    around the blocks with domain-warped multi-octave noise and Chaikin smoothing) with realistic bays
 *    and peninsulas while keeping the city block grid crisp and every block safely ashore.
 *
 * Grid: block "x,y" covers the unit square [x, x+1] × [y, y+1]; roads and coasts are in the same units.
 */

// ---------------------------------------------------------------- relatedness and grouping

/** Folders that say nothing about a project: drive roots, home folders and their standard children. */
const BROAD = new Set(["documents", "desktop", "downloads", "onedrive", "文档", "桌面", "下载", "users", "home", "mnt", "volumes", "root", "tmp"]);
/** Generic code roots: projects directly in one are related, but weakly (they do not join by themselves). */
const WEAK = new Set(["workspace", "workspaces", "projects", "project", "repos", "repo", "code", "src", "source", "dev", "git", "github", "work", "项目", "代码"]);
/** Relatedness at or above which two projects always share a continent (default: the same parent folder). */
export const JOIN = 0.75;

/** Path → normalised segments ("C:\\Users\\me\\x" → ["c:", "users", "me", "x"]); case kept for POSIX. */
export function pathSegments(path) {
  if (typeof path !== "string") return [];
  let s = path.trim().replace(/\\/g, "/");
  const posix = s.startsWith("/") && !s.startsWith("//");
  if (!posix) s = s.toLowerCase();
  return s.split("/").filter(Boolean);
}

/** True for a folder too broad to make a continent (home folder, Documents, Desktop, a drive root…). */
export function isBroadFolder(segs) {
  const n = segs.length;
  if (n <= 1) return true;
  const last = segs[n - 1].toLowerCase(), up = segs[n - 2].toLowerCase();
  if (BROAD.has(last)) return true;
  if (up === "users" || up === "home" || up === "mnt" || up === "volumes") return true; // C:/Users/me, /home/me, /mnt/c
  if (/^wsl(\$|\.localhost)$/.test(segs[0]) && n <= 2) return true; // //wsl$/Ubuntu
  return false;
}

/**
 * Default relatedness 0..1 from the folders: the same parent folder 1; a shared ancestor `d` levels up
 * 0.5^d; halved when that folder is a generic code root ("workspace", "projects"…); 0 when the only
 * shared folder is too broad (home, Documents, Desktop, a drive root).
 */
export function defaultRelate(a, b) {
  const A = pathSegments(a?.path), B = pathSegments(b?.path);
  if (!A.length || !B.length) return 0;
  const pa = A.slice(0, -1), pb = B.slice(0, -1);
  let k = 0;
  while (k < pa.length && k < pb.length && pa[k] === pb[k]) k++;
  if (k === 0) return 0;
  const common = pa.slice(0, k);
  if (isBroadFolder(common)) return 0;
  let r = 0.5 ** (Math.max(pa.length, pb.length) - k);
  if (WEAK.has(common[k - 1].toLowerCase())) r *= 0.5;
  return r;
}

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Group projects into continents.
 *   projects: [{ id, title, path, size }]
 *   cap:      the most continents allowed (pins to more distinct continents than this win over it)
 *   pins:     { [projectId]: continentId } the player set; kept, and two pinned continents never merge
 *   relate:   (a, b) → 0..1 (default: defaultRelate)
 *   prev:     the previous result (or its `of` map): its continents are kept, a new project joins the most
 *             related one (or founds its own while the cap allows); two established continents merge only
 *             when the cap forces it. Leave it out to regroup from scratch (e.g. after raising the cap).
 *   join:     relatedness at which projects always share a continent, whatever the cap (default JOIN)
 * → { continents: [{ id, name, members: [projectId…], size }], of: { [projectId]: continentId }, over }
 *   (`over`: more continents than the cap, because of pins)
 */
export function assignContinents(projects, { cap = 4, pins = {}, relate = defaultRelate, prev = null, join = JOIN } = {}) {
  const list = (projects ?? []).map((p) => ({ ...p, id: String(p.id) })).sort((a, b) => cmpStr(a.id, b.id));
  const n = list.length;
  const idx = new Map(list.map((p, i) => [p.id, i]));
  const R = list.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const r = Math.min(1, Math.max(0, ((Number(relate(list[i], list[j])) || 0) + (Number(relate(list[j], list[i])) || 0)) / 2));
    R[i][j] = R[j][i] = r;
  }
  const prevOf = prev?.of ?? prev ?? {};
  const pinOf = pins ?? {};
  const byCid = new Map();
  let clusters = [];
  const make = (cid, pinned, est) => { const c = { members: [], cid, pinned, est }; clusters.push(c); if (cid != null) byCid.set(cid, c); return c; };
  for (const p of list) {
    if (pinOf[p.id] == null) continue;
    const cid = String(pinOf[p.id]);
    const c = byCid.get(cid) ?? make(cid, cid, true);
    c.pinned = cid;
    c.members.push(idx.get(p.id));
  }
  for (const p of list) {
    if (pinOf[p.id] != null) continue;
    const cid = prevOf[p.id] != null ? String(prevOf[p.id]) : null;
    if (cid == null) { make(null, null, false).members.push(idx.get(p.id)); continue; }
    (byCid.get(cid) ?? make(cid, null, true)).members.push(idx.get(p.id));
  }
  const keyOf = (c) => Math.min(...c.members);
  const link = (A, B) => {
    let max = 0, sum = 0;
    for (const i of A.members) for (const j of B.members) { const r = R[i][j]; sum += r; if (r > max) max = r; }
    return { max, avg: sum / (A.members.length * B.members.length) };
  };
  const compatible = (A, B) => !(A.pinned && B.pinned && A.pinned !== B.pinned);
  const merge = (A, B) => {
    let cid = A.pinned ?? B.pinned ?? null;
    if (cid == null && A.cid != null && B.cid != null) cid = A.members.length > B.members.length || (A.members.length === B.members.length && A.cid < B.cid) ? A.cid : B.cid;
    if (cid == null) cid = A.cid ?? B.cid ?? null;
    const c = { members: [...A.members, ...B.members].sort((a, b) => a - b), cid, pinned: A.pinned ?? B.pinned ?? null, est: A.est || B.est };
    clusters = clusters.filter((x) => x !== A && x !== B);
    clusters.push(c);
  };
  const order = () => clusters.sort((a, b) => keyOf(a) - keyOf(b));
  // phase 1: strongly related projects always share a continent (never two established ones: the player
  // or an earlier layout kept them apart)
  for (;;) {
    order();
    let best = null;
    for (let a = 0; a < clusters.length; a++) for (let b = a + 1; b < clusters.length; b++) {
      const A = clusters[a], B = clusters[b];
      if (!compatible(A, B) || (A.est && B.est)) continue;
      const l = link(A, B);
      if (l.max < join) continue;
      if (!best || l.max > best.l.max || (l.max === best.l.max && l.avg > best.l.avg)) best = { A, B, l };
    }
    if (!best) break;
    merge(best.A, best.B);
  }
  // phase 2: while over the cap, merge the most related pair (average linkage); a fresh project joins
  // before two established continents merge; ties go to the smaller pair, then the lower ids
  const sizeOf = (c) => c.members.reduce((s, i) => s + (Number(list[i].size) || 1), 0);
  while (clusters.length > Math.max(1, cap | 0)) {
    order();
    let best = null;
    for (let a = 0; a < clusters.length; a++) for (let b = a + 1; b < clusters.length; b++) {
      const A = clusters[a], B = clusters[b];
      if (!compatible(A, B)) continue;
      const cand = { A, B, both: A.est && B.est ? 1 : 0, avg: link(A, B).avg, count: A.members.length + B.members.length, size: sizeOf(A) + sizeOf(B) };
      if (!best || cand.both < best.both || (cand.both === best.both && (cand.avg > best.avg + 1e-12
        || (Math.abs(cand.avg - best.avg) <= 1e-12 && (cand.count < best.count || (cand.count === best.count && cand.size < best.size - 1e-12)))))) best = cand;
    }
    if (!best) break;
    merge(best.A, best.B);
  }
  // ids for fresh continents, from their name, never clashing with an established one
  order();
  const used = new Set(clusters.map((c) => c.cid).filter((c) => c != null));
  const out = clusters.map((c) => {
    const members = c.members.map((i) => list[i]);
    const name = continentName(members);
    let id = c.cid;
    if (id == null) {
      const base = "c:" + name.toLowerCase().replace(/\s+/g, "-");
      id = base;
      for (let k = 2; used.has(id); k++) id = `${base}-${k}`;
      used.add(id);
    }
    return { id, name, members: members.map((p) => p.id), size: sizeOf(c) };
  });
  out.sort((a, b) => b.members.length - a.members.length || cmpStr(a.id, b.id));
  const of = {};
  for (const c of out) for (const m of c.members) of[m] = c.id;
  return { continents: out, of, over: out.length > Math.max(1, cap | 0) };
}

/** A continent's name: its projects' shared folder (when not too broad), else its biggest project's title. */
function continentName(members) {
  if (!members.length) return "continent";
  const biggest = [...members].sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0) || cmpStr(a.id, b.id))[0];
  const title = String(biggest.title ?? biggest.id);
  if (members.length === 1) return title;
  const raw = members.map((p) => String(p.path ?? "").replace(/\\/g, "/").split("/").filter(Boolean).slice(0, -1));
  const segs = members.map((p) => pathSegments(p.path).slice(0, -1));
  let k = 0;
  while (segs.every((s) => k < s.length && s[k] === segs[0][k])) k++;
  if (k === 0 || isBroadFolder(segs[0].slice(0, k))) return title;
  return raw[0][k - 1] ?? title;
}

// ---------------------------------------------------------------- block grid

/** Blocks per unit² of island size: an island of size 1 wants 4 blocks, 2.8 (the largest) 31. */
export const BLOCK_K = 4;
export const MIN_BLOCKS = 2;
/** The blocks a region wants for an island growth size (0.85–2.8): round(k·size²), at least 2. */
export function blocksFor(size, k = BLOCK_K) {
  return Math.max(MIN_BLOCKS, Math.round(k * (Number(size) || 0) ** 2));
}
/** Suggested road widths in grid units (a block is 1 × 1). */
export const ROAD_WIDTH = { street: 0.07, arterial: 0.2, ring: 0.2 };

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const DIAG = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
const PARK = 0; // owner of a park block in the working map (region ids are strings)
const K = (x, y) => `${x},${y}`;
/** "x,y" → [x, y] */
export function cellXY(k) { const i = k.indexOf(","); return [Number(k.slice(0, i)), Number(k.slice(i + 1))]; }
/** Row-major order of cell keys (y, then x): the one order every decision iterates in. */
export function cmpCell(a, b) { const [ax, ay] = cellXY(a), [bx, by] = cellXY(b); return ay - by || ax - bx; }

// Fast non-negative 30-bit integer packing for coordinates in [-16384, 16383]
const HALF = 16384;
const MASK = 32767;
const pack = (x, y) => ((x + HALF) << 15) | (y + HALF);
const pxOf = (p) => (p >> 15) - HALF;
const pyOf = (p) => (p & MASK) - HALF;
const packToKey = (p) => `${(p >> 15) - HALF},${(p & MASK) - HALF}`;
const keyToPack = (k) => { const i = k.indexOf(","); return pack(Number(k.slice(0, i)), Number(k.slice(i + 1))); };
const cmpPack = (a, b) => ((a & MASK) - (b & MASK)) || (a - b);
const D_STEP = [32768, 1, -32768, -1];
const DIAG_STEP = [32769, -32767, -32769, 32767];
const shiftPack = (p, d) => p + (d[0] << 15) + d[1];

/** Deterministic string hash → 32-bit int. */
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h | 0;
}

/** Deterministic unit growth bias vector for a region (for organic coastal peninsulas). */
function regionBiasDir(id, seed) {
  const h = hashStr(`${seed}:${id}`);
  const angle = (((h >>> 0) % 3600) / 3600) * Math.PI * 2;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Deterministic low-frequency terrain preference field on the grid (values in [-1, 1]). */
function terrainPref(x, y, seed) {
  return 0.65 * valueNoise(x * 0.18 + 5.3, y * 0.18 - 8.1, seed + 503)
    + 0.35 * valueNoise(x * 0.42 - 11.7, y * 0.42 + 4.9, seed + 709);
}

function load(prev, seed) {
  const own = new Map(), regs = new Map(), reserves = new Map();
  if (prev) {
    for (const id of Object.keys(prev.regions ?? {}).sort(cmpStr)) {
      const r = prev.regions[id];
      const cells = new Set();
      for (const c of r.cells) {
        const p = keyToPack(c);
        cells.add(p);
        own.set(p, id);
      }
      regs.set(id, {
        cells,
        seed: [r.seed[0], r.seed[1]],
        want: r.want ?? r.cells.length,
        pin: r.pin ? [r.pin[0], r.pin[1]] : null,
      });
    }
    for (const c of prev.parks ?? []) {
      const p = keyToPack(c);
      if (!own.has(p)) own.set(p, PARK);
    }
    if (prev.reserves) {
      for (const [c, owner] of Object.entries(prev.reserves)) {
        const p = keyToPack(c);
        if (own.get(p) === PARK && regs.has(owner)) reserves.set(p, owner);
      }
    }
  }
  return { own, regs, reserves, seed, parkDirty: true, parkCompSize: new Map(), stats: null };
}

function centroidPack(cells) {
  let x = 0, y = 0, n = 0;
  for (const p of cells) { x += pxOf(p); y += pyOf(p); n++; }
  return n ? [x / n, y / n] : [0, 0];
}

function bboxPack(cells) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of cells) {
    const x = pxOf(p), y = pyOf(p);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return [minX, maxX, minY, maxY];
}

/** Weights of the growth choices (tuned for compact rectangular/L-shaped regions and organic coasts). */
export const WEIGHTS = {
  park: 32, reserve: 16, own: 10, fixLeaf: 16, diag: 1.5, inBox: 3.5, land: 0.72,
  near: 1.0, reach: 1.4, terrain: 0.95, regionDir: 0.62,
  ray: 1.0, wasted: 2.2, taken: 0.5, moved: 0.015, movedRegs: 0.8, perim: 0.65, pushNear: 0.25, pushOwn: 0.8,
};

/** Recompute park connected component sizes when dirty (fast: only touches park cells). */
function ensureParkInfo(W) {
  if (!W.parkDirty) return;
  W.parkDirty = false;
  W.parkCompSize.clear();
  const seen = new Set();
  for (const [p, o] of W.own) {
    if (o !== PARK || seen.has(p)) continue;
    const comp = [p];
    seen.add(p);
    for (let i = 0; i < comp.length; i++) {
      const u = comp[i];
      for (let d = 0; d < 4; d++) {
        const n = u + D_STEP[d];
        if (W.own.get(n) === PARK && !seen.has(n)) { seen.add(n); comp.push(n); }
      }
    }
    const sz = comp.length;
    for (const u of comp) W.parkCompSize.set(u, sz);
  }
}

/** True if removing park cell `p` splits its park component into two or more disconnected pieces. */
function isParkCutVertex(W, p) {
  const nbs = [];
  for (let d = 0; d < 4; d++) {
    const n = p + D_STEP[d];
    if (W.own.get(n) === PARK) nbs.push(n);
  }
  if (nbs.length <= 1) return false;
  // Quick local check: if two park neighbours share a diagonal park cell, they stay connected.
  // General exact check: BFS in park subgraph from nbs[0] avoiding p, see if all nbs are reached.
  const seen = new Set([p, nbs[0]]);
  const queue = [nbs[0]];
  let found = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (let d = 0; d < 4; d++) {
      const m = u + D_STEP[d];
      if (seen.has(m) || W.own.get(m) !== PARK) continue;
      seen.add(m);
      if (nbs.includes(m)) {
        found++;
        if (found === nbs.length) return false;
      }
      queue.push(m);
    }
  }
  return true;
}

/** Degree of cell `p` within region cell set `cells`. */
function regDeg(cells, p) {
  let deg = 0;
  for (let d = 0; d < 4; d++) if (cells.has(p + D_STEP[d])) deg++;
  return deg;
}

/** Build the set of current degree-1 (leaf) cells of a region. */
function leafCells(cells) {
  const leaves = new Set();
  if (cells.size < 3) return leaves;
  for (const p of cells) if (regDeg(cells, p) === 1) leaves.add(p);
  return leaves;
}

/**
 * Evaluate a free (sea or park) candidate cell `p` adjacent to region `id`.
 * Prioritises:
 *  1. Parks (especially reserves and small park fragments, avoiding splitting cohesive parks).
 *  2. Concavity filling (own >= 2) and repairing any 1-cell step (fixesLeaf).
 *  3. Avoiding 1-cell tails/tentacles (never extending a leaf, requiring diagonal support + pairability).
 *  4. Compact rectangular/L-shaped bounding boxes with gentle deterministic coastal noise/bias.
 */
function evalFreeCell(W, id, g, p, cen, box, leaves, biasDir) {
  const w = W.w;
  const x = pxOf(p), y = pyOf(p);
  const sz = g.cells.size;
  let own = 0, land = 0, diag = 0, fixesLeaf = 0, singleParent = -1, singleDir = -1;
  for (let d = 0; d < 4; d++) {
    const n = p + D_STEP[d];
    const o = W.own.get(n);
    if (o !== undefined) {
      land++;
      if (o === id) {
        own++;
        singleParent = n;
        singleDir = d;
        if (leaves.has(n)) fixesLeaf = 1;
      }
    }
  }
  for (let d = 0; d < 4; d++) if (g.cells.has(p + DIAG_STEP[d])) diag++;

  const isPark = W.own.get(p) === PARK;
  let extendsTail = false, noDiag = false, canPair = true, edgeAligned = false;
  if (own === 1) {
    if (sz >= 3 && regDeg(g.cells, singleParent) <= 1) extendsTail = true;
    if (sz >= 2 && diag === 0) noDiag = true;
    if (sz >= 4) {
      // Check perpendicular sides of the parent->candidate edge:
      // 1) canPair: is there a side where parent has a region neighbour AND candidate has a free neighbour?
      // 2) edgeAligned: start a new row from a corner of the straight edge (or flush against neighbour land)
      //    rather than jutting out from the middle of a flat edge like a lone bump.
      canPair = false;
      const side1 = (singleDir + 1) & 3;
      const side2 = (singleDir + 3) & 3;
      let parentSideOwn = 0;
      for (const sd of [side1, side2]) {
        const parentSide = singleParent + D_STEP[sd];
        const candSide = p + D_STEP[sd];
        const co = W.own.get(candSide);
        if (g.cells.has(parentSide)) {
          parentSideOwn++;
          if (co === undefined || co === PARK) canPair = true;
        }
        if (co !== undefined && co !== id) edgeAligned = true;
      }
      if (parentSideOwn === 1) edgeAligned = true; // parent sits at a corner of this face
    }
  }

  let score = w.own * own + w.diag * diag + w.land * land - w.near * Math.hypot(x - cen[0], y - cen[1]);

  if (own >= 2 && fixesLeaf) score += w.fixLeaf;
  if (extendsTail) score -= 45;
  if (noDiag) score -= 24;
  if (own === 1 && sz >= 4 && !canPair && land < 3) score -= 18;
  // Avoid spawning a second leaf step while an existing leaf step is still open
  if (own === 1 && sz >= 4 && leaves.size > 0) score -= 10;
  // Prefer starting a new row at a corner or flush with neighbour land (avoid middle-of-edge bumps)
  if (own === 1 && sz >= 4 && edgeAligned) score += 2.6;
  // Close 1-cell narrow sea slots enclosed on 3+ sides by the continent (never creating a no-diag spike)
  if (!isPark && !extendsTail && !noDiag && land >= 3) score += 3.2;

  // Bounding-box compactness (favours rectangles and L-shapes over elongated strips)
  const [minX, maxX, minY, maxY] = box;
  const inBox = x >= minX && x <= maxX && y >= minY && y <= maxY;
  if (inBox) {
    score += w.inBox;
  } else if (sz >= 4) {
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    const nw = Math.max(maxX, x) - Math.min(minX, x) + 1;
    const nh = Math.max(maxY, y) - Math.min(minY, y) + 1;
    const oldLong = Math.max(bw, bh), oldShort = Math.min(bw, bh);
    const newLong = Math.max(nw, nh), newShort = Math.min(nw, nh);
    if (newShort > oldShort) score += 1.0; // widening the shorter side
    if (newLong > oldLong && newLong / newShort > 1.45) score -= 1.6 * (newLong / newShort - 1.35);
  }

  if (isPark) {
    ensureParkInfo(W);
    const compSz = W.parkCompSize.get(p) ?? 1;
    score += w.park + 8 / compSz;
    if (W.reserves.get(p) === id) score += w.reserve;
    if (compSz >= 3 && isParkCutVertex(W, p)) score -= 12;
  } else if (sz >= 3) {
    // Organic coastal variation: deterministic spatial preference + subtle per-region heading.
    // Kept well below concavity-filling (`own`) and anti-tail penalties so blocks stay crisp and compact.
    score += w.terrain * terrainPref(x, y, W.seed);
    const vx = x - cen[0], vy = y - cen[1];
    const len = Math.hypot(vx, vy);
    if (len > 1e-6) score += w.regionDir * ((vx * biasDir[0] + vy * biasDir[1]) / len);
  }

  // Decide whether taking this cell fits without needing a push.
  const reach = Math.sqrt(sz / Math.PI) + w.reach;
  let fits;
  if (isPark) {
    // Parks never trigger pushes unless taking the cell would extend an existing 1-cell tail.
    fits = !extendsTail && !(sz >= 4 && own === 1 && noDiag);
  } else if (own >= 2) {
    fits = true;
  } else if (sz <= 1) {
    fits = true;
  } else if (sz === 2) {
    fits = !noDiag;
  } else if (sz === 3) {
    fits = !extendsTail && !noDiag;
  } else {
    fits = !extendsTail && !noDiag && (canPair || land >= 3) && Math.hypot(x - cen[0], y - cen[1]) <= reach;
  }

  return { p, score, fits, isPark, own };
}

/** The free (sea or park) packed cells next to a region, sorted in row-major order. */
function freeAround(W, g) {
  const out = new Set();
  for (const p of g.cells) {
    for (let d = 0; d < 4; d++) {
      const n = p + D_STEP[d];
      const o = W.own.get(n);
      if (o === undefined || o === PARK) out.add(n);
    }
  }
  return [...out].sort(cmpPack);
}

function take(W, id, p) {
  const g = W.regs.get(id);
  if (W.own.get(p) === PARK) {
    W.parkDirty = true;
    W.reserves.delete(p);
  }
  W.own.set(p, id);
  g.cells.add(p);
}

/** The best free cell next to the region (null: enclosed). */
function bestFree(W, id) {
  const g = W.regs.get(id);
  const free = freeAround(W, g);
  if (!free.length) return null;
  const cen = centroidPack(g.cells);
  const box = bboxPack(g.cells);
  const leaves = leafCells(g.cells);
  const biasDir = regionBiasDir(id, W.seed);
  let best = null;
  for (const p of free) {
    const ev = evalFreeCell(W, id, g, p, cen, box, leaves, biasDir);
    if (!best || ev.score > best.score + 1e-9) best = ev;
  }
  return best;
}

/**
 * The regions that move when `starts` (one or more region ids) are pushed one cell along d: every
 * region in front of a moving one, transitively (rigid shapes). Returns null if the push would move
 * `forbidId` (optional) or any pinned region.
 */
function closure(W, starts, d, forbidId = null) {
  const M = new Set();
  const stack = [];
  for (const s of starts) {
    if (s === forbidId || W.regs.get(s)?.pin) return null;
    if (!M.has(s)) { M.add(s); stack.push(s); }
  }
  const step = (d[0] << 15) + d[1];
  while (stack.length) {
    const u = stack.pop();
    for (const p of W.regs.get(u).cells) {
      const o = W.own.get(p + step);
      if (o === undefined || o === PARK || M.has(o)) continue;
      if (o === forbidId || W.regs.get(o).pin) return null;
      M.add(o);
      stack.push(o);
    }
  }
  return M;
}

/** Every non-land cell connected to the outside (within bounds + 1): the open sea (packed ints). */
function openSea(W) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of W.own.keys()) {
    const x = pxOf(p), y = pyOf(p);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  minX--; minY--; maxX++; maxY++;
  const w = maxX - minX + 1, h = maxY - minY + 1;
  const visited = new Uint8Array(w * h);
  const sea = new Set();
  const qx = new Int32Array(w * h), qy = new Int32Array(w * h);
  let head = 0, tail = 0;
  visited[0] = 1;
  qx[tail] = minX; qy[tail] = minY; tail++;
  sea.add(pack(minX, minY));
  while (head < tail) {
    const x = qx[head], y = qy[head]; head++;
    for (let d = 0; d < 4; d++) {
      const a = x + DIRS[d][0], b = y + DIRS[d][1];
      if (a < minX || a > maxX || b < minY || b > maxY) continue;
      const idx = (b - minY) * w + (a - minX);
      if (visited[idx]) continue;
      const p = pack(a, b);
      if (W.own.has(p)) continue;
      visited[idx] = 1;
      sea.add(p);
      qx[tail] = a; qy[tail] = b; tail++;
    }
  }
  return sea;
}

/**
 * True if removing cell `p` from `W.own` keeps all remaining land 4-connected.
 * Fast path: if `p` has <= 1 land neighbour, removing it can never disconnect the landmass.
 */
function canRemoveWithoutSplit(W, p) {
  const nbs = [];
  for (let d = 0; d < 4; d++) {
    const n = p + D_STEP[d];
    if (W.own.has(n)) nbs.push(n);
  }
  if (nbs.length <= 1) return true;
  // Quick local 3x3 check: if all land neighbours are connected within the 3x3 ring around p, safe!
  const local = new Set([nbs[0]]);
  const lq = [nbs[0]];
  const cx = pxOf(p), cy = pyOf(p);
  for (let i = 0; i < lq.length; i++) {
    const u = lq[i];
    for (let d = 0; d < 4; d++) {
      const m = u + D_STEP[d];
      if (m === p || local.has(m) || !W.own.has(m)) continue;
      if (Math.abs(pxOf(m) - cx) <= 1 && Math.abs(pyOf(m) - cy) <= 1) {
        local.add(m);
        lq.push(m);
      }
    }
  }
  if (nbs.every((n) => local.has(n))) return true;
  // Exact global BFS from nbs[0] avoiding p
  const seen = new Set([p, nbs[0]]);
  const queue = [nbs[0]];
  let found = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (let d = 0; d < 4; d++) {
      const m = u + D_STEP[d];
      if (seen.has(m) || !W.own.has(m)) continue;
      seen.add(m);
      if (nbs.includes(m)) {
        found++;
        if (found === nbs.length) return true;
      }
      queue.push(m);
    }
  }
  return false;
}

/**
 * Peel coastal cells from `candidates` (temporary PARK cells left behind by a push) back to sea,
 * without ever disconnecting the continent. Keeps interior cells so no lakes/holes form.
 */
function peelCoastalParks(W, candidates, trackShrunk = false) {
  if (!candidates.size) return;
  const sea = openSea(W);
  let changed = true;
  while (changed && candidates.size) {
    changed = false;
    for (const p of [...candidates].sort(cmpPack)) {
      if (W.own.get(p) !== PARK) { candidates.delete(p); continue; }
      let touchesSea = false;
      for (let d = 0; d < 4; d++) if (sea.has(p + D_STEP[d])) { touchesSea = true; break; }
      if (!touchesSea) continue;
      if (!canRemoveWithoutSplit(W, p)) continue;
      W.own.delete(p);
      W.reserves.delete(p);
      W.parkDirty = true;
      sea.add(p);
      candidates.delete(p);
      if (trackShrunk) W.stats.shrunkParks.push(packToKey(p));
      changed = true;
    }
  }
}

/**
 * An enclosed (or tail-blocked) region grows by pushing: for each neighbouring region and direction,
 * everything on that side moves one cell outward (rigid, transitive), freeing its back face.
 * Deduplicates closure computation per (neighbour, dir) for high performance on large continents.
 * Leftover coastal freed cells return cleanly to sea instead of scattering fragmented parks.
 */
function pushGrow(W, id, need) {
  const g = W.regs.get(id);
  const cen = centroidPack(g.cells);
  const leaves = leafCells(g.cells);
  const closureCache = new Map();
  let best = null;
  const gSorted = [...g.cells].sort(cmpPack);

  for (const c of gSorted) {
    const cx = pxOf(c), cy = pyOf(c);
    for (let di = 0; di < 4; di++) {
      const d = DIRS[di];
      const nk = c + D_STEP[di];
      const o = W.own.get(nk);
      if (o === undefined || o === PARK || o === id || W.regs.get(o).pin) continue;

      const cacheKey = `${o}|${di}`;
      let cached = closureCache.get(cacheKey);
      if (cached === undefined) {
        const M = closure(W, [o], d, id);
        if (!M) {
          closureCache.set(cacheKey, null);
          continue;
        }
        const moved = new Set();
        for (const u of M) for (const p of W.regs.get(u).cells) moved.add(p);
        const backStep = (-d[0] << 15) - d[1];
        const freed = new Set();
        for (const p of moved) if (!moved.has(p + backStep)) freed.add(p);
        cached = { M, moved, freed };
        closureCache.set(cacheKey, cached);
      }
      if (!cached) continue;
      const { M, moved, freed } = cached;

      // blocks between the region and the sea along this ray
      let ray = 0;
      for (let x = cx + d[0], y = cy + d[1]; W.own.has(pack(x, y)); x += d[0], y += d[1]) ray++;

      // simulate taking freed blocks connected to `nk` (up to `need`), measuring perimeter growth
      let taken = 0, perim = 0;
      const got = new Set();
      const seen = new Set([nk]), queue = [nk];
      let qi = 0;
      while (qi < queue.length && taken < need) {
        const p = queue[qi++];
        taken++;
        let touch = 0;
        for (let k = 0; k < 4; k++) {
          const m = p + D_STEP[k];
          if (g.cells.has(m) || got.has(m)) touch++;
        }
        perim += 4 - 2 * touch;
        got.add(p);
        for (let k = 0; k < 4; k++) {
          const m = p + D_STEP[k];
          if (freed.has(m) && !seen.has(m)) { seen.add(m); queue.push(m); }
        }
      }
      const wasted = freed.size - taken;
      let own = 0, fixesLeaf = 0, diag = 0;
      for (let k = 0; k < 4; k++) {
        const m = nk + D_STEP[k];
        if (g.cells.has(m)) { own++; if (leaves.has(m)) fixesLeaf = 1; }
      }
      for (let k = 0; k < 4; k++) if (g.cells.has(nk + DIAG_STEP[k])) diag++;
      const tailPenalty = own === 1 && g.cells.size >= 3 && (regDeg(g.cells, c) <= 1 || diag === 0) ? 120 : 0;

      const w = W.w;
      const score = w.ray * ray + w.wasted * wasted - w.taken * taken + w.moved * moved.size
        + w.movedRegs * M.size + w.perim * perim
        + w.pushNear * Math.hypot(cx + d[0] - cen[0], cy + d[1] - cen[1])
        - w.pushOwn * own - (own >= 2 && fixesLeaf ? 4 : 0) + tailPenalty;
      if (!best || score < best.score - 1e-9) best = { score, M, d, freed };
    }
  }
  if (!best) return 0;

  const { M, d, freed } = best;
  const ids = [...M].sort(cmpStr);
  const step = (d[0] << 15) + d[1];
  const moving = [];
  for (const u of ids) for (const p of [...W.regs.get(u).cells].sort(cmpPack)) moving.push([p, u]);
  for (const [p] of moving) W.own.delete(p);
  for (const [p, u] of moving) {
    const np = p + step;
    if (W.own.get(np) === PARK) { W.parkDirty = true; W.reserves.delete(np); }
    W.own.set(np, u);
  }
  const leftover = new Set();
  for (const [p] of moving) {
    if (!W.own.has(p)) {
      W.own.set(p, PARK);
      leftover.add(p);
      W.parkDirty = true;
    }
  }
  for (const u of ids) {
    const r = W.regs.get(u);
    const nextCells = new Set();
    for (const p of r.cells) nextCells.add(p + step);
    r.cells = nextCells;
    r.seed = [r.seed[0] + d[0], r.seed[1] + d[1]];
    W.stats.pushed.add(u);
  }
  W.stats.pushes++;
  W.stats.pushLog.push({ by: id, dir: d, moved: ids });

  // Take freed blocks adjacent to `id` (up to `need`) using the compact scorer
  let gained = 0;
  while (gained < need) {
    const free = freeAround(W, g).filter((p) => leftover.has(p) || W.own.get(p) === PARK);
    if (!free.length) break;
    const gCen = centroidPack(g.cells);
    const gBox = bboxPack(g.cells);
    const gLeaves = leafCells(g.cells);
    const gBias = regionBiasDir(id, W.seed);
    let pick = null;
    for (const p of free) {
      const ev = evalFreeCell(W, id, g, p, gCen, gBox, gLeaves, gBias);
      if (gained > 0 && !ev.fits) continue;
      // Strongly prefer the newly freed cells from this push so we don't wander away
      const bonus = leftover.has(p) ? 10 : 0;
      if (!pick || ev.score + bonus > pick.score + 1e-9) pick = { p, score: ev.score + bonus };
    }
    if (!pick) break;
    take(W, id, pick.p);
    leftover.delete(pick.p);
    gained++;
  }

  // Return coastal leftover gap cells back to sea so pushes don't scatter tiny fragmented parks
  peelCoastalParks(W, leftover, true);

  return gained;
}

/**
 * Grow a region by up to `need` blocks in one turn: a free cell that fits, else a push, else any free
 * cell (no push possible: pinned neighbours). → blocks gained (0: stuck).
 */
function growOne(W, id, need) {
  const b = bestFree(W, id);
  if (b?.fits) { take(W, id, b.p); return 1; }
  const got = pushGrow(W, id, need);
  if (got || !b) return got;
  take(W, id, b.p);
  return 1;
}

/** Cells in rings of growing distance around p (nearest first, row-major within a distance). */
function* around(p, maxR = 64) {
  for (let r = 0; r <= maxR; r++) {
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([p[0] + dx, p[1] + dy]);
    ring.sort((a, b) => (a[0] - p[0]) ** 2 + (a[1] - p[1]) ** 2 - ((b[0] - p[0]) ** 2 + (b[1] - p[1]) ** 2) || a[1] - b[1] || a[0] - b[0]);
    yield* ring;
  }
}

function touchesLandPack(W, x, y, except) {
  const p = pack(x, y);
  for (let d = 0; d < 4; d++) {
    const n = p + D_STEP[d];
    if (W.own.has(n) && !except?.has(n)) return true;
  }
  return false;
}

/** Where a new region starts: its pin (or nearest free cell touching land), else an organic coast cell. */
function joinCell(W, id, pin) {
  if (!W.own.size) return pack(pin?.[0] ?? 0, pin?.[1] ?? 0);
  if (pin) {
    for (const [x, y] of around(pin, 128)) {
      const p = pack(x, y);
      const o = W.own.get(p);
      if (o === PARK || (o === undefined && touchesLandPack(W, x, y))) return p;
    }
  }
  // Organic coastal landing: open-sea cells next to land, guided by terrain preference & region heading,
  // with room to grow into a compact block rather than getting squeezed into a 1-cell cove.
  const sea = openSea(W);
  const cen = centroidPack(W.own.keys());
  const biasDir = regionBiasDir(id, W.seed);
  let best = -1, bs = -Infinity;
  for (const p of [...sea].sort(cmpPack)) {
    let land = 0;
    for (let d = 0; d < 4; d++) if (W.own.has(p + D_STEP[d])) land++;
    if (!land) continue;
    const x = pxOf(p), y = pyOf(p);
    // Count open space in 3x3 neighbourhood so newcomers don't spawn inside tight 1-cell alleys
    let open3 = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const o = W.own.get(pack(x + dx, y + dy));
      if (o === undefined || o === PARK) open3++;
    }
    const vx = x - cen[0], vy = y - cen[1];
    const dist = Math.hypot(vx, vy);
    const dirDot = dist > 1e-6 ? (vx * biasDir[0] + vy * biasDir[1]) / dist : 0;
    const s = 1.0 * land
      + (open3 >= 5 ? 0.8 : open3 >= 4 ? 0.3 : -1.4)
      + 0.85 * terrainPref(x, y, W.seed)
      + 0.55 * dirDot
      - 0.62 * dist;
    if (s > bs + 1e-9) { bs = s; best = p; }
  }
  return best;
}

/** Normalise a region's relative shape to deduplicated row-major [[dx, dy], ...]. */
function normaliseShape(rawShape) {
  if (!Array.isArray(rawShape) || !rawShape.length) return null;
  const seen = new Set();
  const pts = [];
  for (const item of rawShape) {
    let x, y;
    if (Array.isArray(item) && item.length >= 2) { x = Math.round(item[0]); y = Math.round(item[1]); }
    else if (typeof item === "string") { [x, y] = cellXY(item); }
    else continue;
    const p = pack(x, y);
    if (!seen.has(p)) { seen.add(p); pts.push([x, y]); }
  }
  if (!pts.length) return null;
  pts.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return pts;
}

/** Test if placing `shape` at anchor (sx, sy) fits on free (sea/park) cells and touches the continent. */
function canPlaceFreeAt(W, shape, sx, sy, alone) {
  const ps = new Set();
  let touches = alone;
  for (const [dx, dy] of shape) {
    const p = pack(sx + dx, sy + dy);
    const o = W.own.get(p);
    if (o !== undefined && o !== PARK) return null;
    if (o === PARK) touches = true;
    ps.add(p);
  }
  if (!touches) {
    for (const p of ps) {
      for (let d = 0; d < 4; d++) {
        const n = p + D_STEP[d];
        if (W.own.has(n) && !ps.has(n)) { touches = true; break; }
      }
      if (touches) break;
    }
  }
  return touches ? ps : null;
}

/** True if all land cells in `own` (plus optional extra cells) form one 4-connected landmass. */
function isLandConnected(own, extra) {
  const total = own.size + (extra ? extra.size : 0);
  if (total <= 1) return true;
  const start = extra && extra.size ? extra.values().next().value : own.keys().next().value;
  const seen = new Set([start]);
  const queue = [start];
  for (let qi = 0; qi < queue.length; qi++) {
    const u = queue[qi];
    for (let d = 0; d < 4; d++) {
      const m = u + D_STEP[d];
      if (!seen.has(m) && (own.has(m) || extra?.has(m))) { seen.add(m); queue.push(m); }
    }
  }
  return seen.size === total;
}

/**
 * Try pushing blocking unpinned regions along one of the 4 cardinal directions to clear room for
 * `shape` right at `pin = [px, py]`. Returns true on success (having applied the pushes and placed `id`).
 */
function tryPushToPlace(W, id, shape, pin) {
  const [px, py] = pin;
  const targetPs = shape.map(([dx, dy]) => pack(px + dx, py + dy));
  const targetSet = new Set(targetPs);

  // Collect initial blockers
  const initialBlockers = new Set();
  for (const p of targetPs) {
    const o = W.own.get(p);
    if (o !== undefined && o !== PARK && o !== id) {
      if (W.regs.get(o).pin) return false; // cannot push a pinned region
      initialBlockers.add(o);
    }
  }
  if (!initialBlockers.size) return false;

  // Estimate shape extent along each axis to bound max push steps
  let minDx = Infinity, maxDx = -Infinity, minDy = Infinity, maxDy = -Infinity;
  for (const [dx, dy] of shape) {
    if (dx < minDx) minDx = dx; if (dx > maxDx) maxDx = dx;
    if (dy < minDy) minDy = dy; if (dy > maxDy) maxDy = dy;
  }
  const maxSteps = Math.max(maxDx - minDx + 1, maxDy - minDy + 1) + 4;

  let bestPlan = null;
  for (let di = 0; di < 4; di++) {
    const d = DIRS[di];
    const step = (d[0] << 15) + d[1];
    // Simulate pushes on a lightweight clone of cell ownership
    const simOwn = new Map(W.own);
    const simRegCells = new Map();
    for (const [rid, r] of W.regs) simRegCells.set(rid, new Set(r.cells));

    const stepLogs = [];
    const allMoved = new Set();
    let totalMovedCells = 0;
    let ok = false;

    for (let s = 0; s < maxSteps; s++) {
      const blockers = new Set();
      let pinnedHit = false;
      for (const p of targetPs) {
        const o = simOwn.get(p);
        if (o !== undefined && o !== PARK && o !== id) {
          if (W.regs.get(o).pin) { pinnedHit = true; break; }
          blockers.add(o);
        }
      }
      if (pinnedHit) break;
      if (!blockers.size) { ok = true; break; }

      // Compute transitive closure on sim state
      const M = new Set();
      const stack = [];
      for (const b of blockers) { M.add(b); stack.push(b); }
      let blockedByPin = false;
      while (stack.length) {
        const u = stack.pop();
        for (const p of simRegCells.get(u)) {
          const o = simOwn.get(p + step);
          if (o === undefined || o === PARK || M.has(o)) continue;
          if (o === id || W.regs.get(o).pin) { blockedByPin = true; break; }
          M.add(o);
          stack.push(o);
        }
        if (blockedByPin) break;
      }
      if (blockedByPin) break;

      const ids = [...M].sort(cmpStr);
      const moving = [];
      for (const u of ids) for (const p of simRegCells.get(u)) moving.push([p, u]);
      for (const [p] of moving) simOwn.delete(p);
      for (const [p, u] of moving) simOwn.set(p + step, u);
      for (const [p] of moving) if (!simOwn.has(p) && !targetSet.has(p)) simOwn.set(p, PARK);
      for (const u of ids) {
        const nc = new Set();
        for (const p of simRegCells.get(u)) nc.add(p + step);
        simRegCells.set(u, nc);
        allMoved.add(u);
      }
      totalMovedCells += moving.length;
      stepLogs.push({ dir: d, moved: ids });
    }

    if (!ok) continue;
    // Check that targetSet touches remaining land and the whole continent is connected
    let touches = false;
    for (const p of targetPs) {
      if (simOwn.get(p) === PARK) { touches = true; break; }
      for (let k = 0; k < 4; k++) if (simOwn.has(p + D_STEP[k]) && !targetSet.has(p + D_STEP[k])) { touches = true; break; }
      if (touches) break;
    }
    if (!touches) continue;
    // Remove parks inside targetSet before checking connectivity with targetSet added
    for (const p of targetPs) if (simOwn.get(p) === PARK) simOwn.delete(p);
    if (!isLandConnected(simOwn, targetSet)) continue;

    const cost = totalMovedCells + allMoved.size * 6 + stepLogs.length * 4;
    if (!bestPlan || cost < bestPlan.cost - 1e-9) bestPlan = { cost, di, stepLogs };
  }

  if (!bestPlan) return false;

  // Apply the winning push plan to W
  const d = DIRS[bestPlan.di];
  const step = (d[0] << 15) + d[1];
  const leftover = new Set();
  for (const log of bestPlan.stepLogs) {
    const moving = [];
    for (const u of log.moved) for (const p of [...W.regs.get(u).cells].sort(cmpPack)) moving.push([p, u]);
    for (const [p] of moving) W.own.delete(p);
    for (const [p, u] of moving) {
      const np = p + step;
      if (W.own.get(np) === PARK) { W.parkDirty = true; W.reserves.delete(np); }
      W.own.set(np, u);
    }
    for (const [p] of moving) {
      if (!W.own.has(p)) {
        W.own.set(p, PARK);
        leftover.add(p);
        W.parkDirty = true;
      }
    }
    for (const u of log.moved) {
      const r = W.regs.get(u);
      const nc = new Set();
      for (const p of r.cells) nc.add(p + step);
      r.cells = nc;
      r.seed = [r.seed[0] + d[0], r.seed[1] + d[1]];
      W.stats.pushed.add(u);
    }
    W.stats.pushes++;
    W.stats.pushLog.push({ by: id, dir: log.dir, moved: log.moved });
  }

  for (const p of targetPs) {
    take(W, id, p);
    leftover.delete(p);
  }
  W.regs.get(id).seed = [px, py];
  peelCoastalParks(W, leftover);
  return true;
}

/**
 * Place a region `id` with rigid `shape` onto the continent, keeping its exact shape and size.
 *   1. If continent is empty, place right at `pin ?? [0, 0]`.
 *   2. If `pin` is given: try placing free within small radius of `pin`; else if `allowPush`, push
 *      blocking unpinned regions aside to fit at `pin`; else find the nearest valid coastal placement.
 *   3. If no `pin`: find a natural coastal placement touching the continent.
 * Guaranteed to always succeed without ever breaking the shape (an exterior bounding placement always exists).
 */
function placeShape(W, id, shape, pin, { allowPush = true } = {}) {
  const g = W.regs.get(id);
  const alone = ![...W.own.values()].some((o) => o !== PARK);
  if (alone) {
    W.own.clear();
    W.reserves.clear();
    W.parkDirty = true;
    const [sx, sy] = pin ?? [0, 0];
    for (const [dx, dy] of shape) take(W, id, pack(sx + dx, sy + dy));
    g.seed = [sx, sy];
    return;
  }

  // 1. If pinned, first check free placements very close to the pin (exact, or within 1 cell when
  //    dropping over existing land, or within 2 cells when dropping in open sea near the shore)
  if (pin) {
    const overlapsExisting = shape.some(([dx, dy]) => {
      const o = W.own.get(pack(pin[0] + dx, pin[1] + dy));
      return o !== undefined && o !== PARK && o !== id;
    });
    const snapR = overlapsExisting ? 1 : 2;
    for (const [sx, sy] of around(pin, snapR)) {
      const ps = canPlaceFreeAt(W, shape, sx, sy, false);
      if (ps) {
        for (const p of ps) take(W, id, p);
        g.seed = [sx, sy];
        return;
      }
    }
    // 2. If the drop lands on top of unpinned regions, try pushing them aside cleanly
    if (allowPush && overlapsExisting && tryPushToPlace(W, id, shape, pin)) return;
  }

  // 3. Coastal candidate search: enumerate anchors where any boundary cell of `shape` touches
  //    any coastal land cell (or park cell) of the continent. Mathematically guaranteed non-empty!
  const shapeSet = new Set(shape.map(([dx, dy]) => pack(dx, dy)));
  const shapeEdge = shape.filter(([dx, dy]) => {
    const p = pack(dx, dy);
    return D_STEP.some((st) => !shapeSet.has(p + st));
  });
  const ref = pin ?? centroidPack(W.own.keys());
  const biasDir = regionBiasDir(id, W.seed);

  // Collect boundary land cells of the continent (cells that have at least one sea or park neighbour)
  const landEdge = [];
  for (const p of W.own.keys()) {
    for (let d = 0; d < 4; d++) {
      const o = W.own.get(p + D_STEP[d]);
      if (o === undefined || o === PARK) { landEdge.push(p); break; }
    }
  }
  landEdge.sort(cmpPack);

  const tried = new Set();
  let best = null;
  for (const lp of landEdge) {
    const lx = pxOf(lp), ly = pyOf(lp);
    for (let d = 0; d < 4; d++) {
      const nx = lx + DIRS[d][0], ny = ly + DIRS[d][1];
      const no = W.own.get(pack(nx, ny));
      if (no !== undefined && no !== PARK) continue;
      for (const [bdx, bdy] of shapeEdge) {
        const sx = nx - bdx, sy = ny - bdy;
        const ap = pack(sx, sy);
        if (tried.has(ap)) continue;
        tried.add(ap);
        const ps = canPlaceFreeAt(W, shape, sx, sy, false);
        if (!ps) continue;
        // Count how many sides touch existing land / cover parks (prefer snug coastal docking)
        let contact = 0, parkHits = 0;
        for (const p of ps) {
          if (W.own.get(p) === PARK) parkHits++;
          for (let k = 0; k < 4; k++) {
            const n = p + D_STEP[k];
            if (W.own.has(n) && !ps.has(n)) contact++;
          }
        }
        let score;
        if (pin) {
          // Closest to the player's pin wins; ties broken by better contact and row-major anchor
          score = -Math.hypot(sx - ref[0], sy - ref[1]) * 10 + contact * 0.3 + parkHits * 0.8;
        } else {
          const vx = sx - ref[0], vy = sy - ref[1];
          const dist = Math.hypot(vx, vy);
          const dirDot = dist > 1e-6 ? (vx * biasDir[0] + vy * biasDir[1]) / dist : 0;
          score = contact * 0.6 + parkHits * 1.5 + 1.5 * terrainPref(sx, sy, W.seed) + 1.0 * dirDot - 0.5 * dist;
        }
        if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && cmpPack(ap, best.ap) < 0)) {
          best = { score, ap, sx, sy, ps };
        }
      }
    }
  }

  // Fallback (should never trigger since extreme coastal docking always exists)
  if (best) {
    for (const p of best.ps) take(W, id, p);
    g.seed = [best.sx, best.sy];
  }
}

/** Move a region (the player dragged it within the same continent) as a rigid shape to its pin. */
function relocate(W, id, pin) {
  const g = W.regs.get(id);
  const shape = [...g.cells].sort(cmpPack).map((p) => [pxOf(p) - g.seed[0], pyOf(p) - g.seed[1]]);
  for (const p of g.cells) { W.own.set(p, PARK); W.parkDirty = true; }
  g.cells = new Set();
  placeShape(W, id, shape, pin, { allowPush: true });
}

/**
 * Clean up fragmented single-cell parks without ever moving existing regions:
 *  - A lone 1-cell park on the open coast whose removal preserves landmass connectivity shrinks back to sea.
 *  - A lone 1-cell park trapped inside the landmass (removing it would split land or leave a pinhole lake)
 *    is assigned as a reserve for its tightest neighbouring region (absorbed first on its next growth).
 * Cohesive multi-cell parks (size >= 2) are merged into `parkGroups`.
 */
function cleanupParks(W) {
  // Fast check: any parks at all?
  let hasPark = false;
  for (const o of W.own.values()) if (o === PARK) { hasPark = true; break; }
  if (!hasPark) {
    W.reserves.clear();
    return [];
  }

  // Drop stale reserve entries
  for (const [p, owner] of [...W.reserves]) {
    if (W.own.get(p) !== PARK || !W.regs.has(owner)) W.reserves.delete(p);
  }

  // Find all isolated 1-cell park cells
  const singleParks = [];
  for (const [p, o] of W.own) {
    if (o !== PARK) continue;
    let parkNbs = 0;
    for (let d = 0; d < 4; d++) if (W.own.get(p + D_STEP[d]) === PARK) parkNbs++;
    if (parkNbs === 0) singleParks.push(p);
  }

  if (singleParks.length) {
    singleParks.sort(cmpPack);
    const sea = openSea(W);
    for (const p of singleParks) {
      if (W.own.get(p) !== PARK) continue;
      let touchesSea = false;
      for (let d = 0; d < 4; d++) if (sea.has(p + D_STEP[d])) { touchesSea = true; break; }
      if (touchesSea && canRemoveWithoutSplit(W, p)) {
        W.own.delete(p);
        W.reserves.delete(p);
        W.parkDirty = true;
        sea.add(p);
        W.stats.shrunkParks.push(packToKey(p));
      } else {
        // Assign interior single-cell park to the adjacent region sharing the most edges
        const counts = new Map();
        for (let d = 0; d < 4; d++) {
          const o = W.own.get(p + D_STEP[d]);
          if (o !== undefined && o !== PARK) counts.set(o, (counts.get(o) ?? 0) + 1);
        }
        let bestOwner = null, bestCnt = -1;
        for (const [owner, cnt] of [...counts.entries()].sort((a, b) => cmpStr(a[0], b[0]))) {
          if (cnt > bestCnt) { bestCnt = cnt; bestOwner = owner; }
        }
        if (bestOwner != null) W.reserves.set(p, bestOwner);
      }
    }
  }

  // Build merged park groups (connected components of remaining parks)
  const seen = new Set();
  const groups = [];
  for (const p of [...W.own.keys()].sort(cmpPack)) {
    if (W.own.get(p) !== PARK || seen.has(p)) continue;
    const comp = [p];
    seen.add(p);
    for (let i = 0; i < comp.length; i++) {
      const u = comp[i];
      for (let d = 0; d < 4; d++) {
        const m = u + D_STEP[d];
        if (W.own.get(m) === PARK && !seen.has(m)) { seen.add(m); comp.push(m); }
      }
    }
    comp.sort(cmpPack);
    if (comp.length >= 2) {
      // Multi-cell cohesive park: clear any stale reserve tags inside it
      for (const u of comp) W.reserves.delete(u);
    }
    groups.push(comp.map(packToKey));
  }
  groups.sort((a, b) => b.length - a.length || cmpCell(a[0], b[0]));
  return groups;
}

/**
 * Lay out one continent.
 *   prev:    the last state (null at first)
 *   regions: [{ id, want, pin?: [x, y], shape?: [[dx, dy]…] }] — want in blocks (see blocksFor);
 *            pin: the block the player put the region on (pinned regions never get pushed; changing
 *            the pin moves the region there); shape: optional relative block offsets to preserve when
 *            a region arrives from another continent (cross-continent drag / merge).
 *   opts:    { minBlocks = 2, weights, seed } (weights: overrides of WEIGHTS, for tuning; seed:
 *            deterministic seed for organic coastal preferences)
 * → { v, cells: { "x,y": regionId }, parks: ["x,y"…], parkGroups: [["x,y"…]…], reserves: { "x,y": regionId },
 *     regions: { id: { cells, seed, want, pin } }, bounds: { minX, minY, maxX, maxY },
 *     step: { changed, pushes, pushed, pushLog, joined, removed, moved, shrunkParks, short } }
 */
export function layoutContinent(prev, regions, opts = {}) {
  const minBlocks = opts.minBlocks ?? MIN_BLOCKS;
  const input = new Map();
  for (const r of regions ?? []) input.set(String(r.id), r);
  // Deterministic seed: explicit opts.seed, else preserved from prev, else derived from sorted region ids
  const derivedSeed = opts.seed != null
    ? (Number(opts.seed) | 0)
    : prev?.seed != null
      ? (Number(prev.seed) | 0)
      : (hashStr([...input.keys()].sort(cmpStr).join("|")) & 0x7fffffff) || 1;

  const W = load(prev, derivedSeed);
  W.w = { ...WEIGHTS, ...opts.weights };
  const before = new Map(W.own);
  W.stats = { pushes: 0, pushed: new Set(), pushLog: [], joined: [], removed: [], moved: [], shrunkParks: [], short: {} };
  const pinOf = (r) => (Array.isArray(r?.pin) && r.pin.length >= 2 ? [Math.round(r.pin[0]), Math.round(r.pin[1])] : null);

  // 1. removed projects leave their blocks as park
  for (const id of [...W.regs.keys()].sort(cmpStr)) {
    if (input.has(id)) continue;
    for (const p of W.regs.get(id).cells) { W.own.set(p, PARK); W.parkDirty = true; }
    W.regs.delete(id);
    W.stats.removed.push(id);
  }
  // 2. pins: a new or changed pin moves the region there (keeping its rigid shape); no pin unlocks it
  for (const id of [...W.regs.keys()].sort(cmpStr)) {
    const g = W.regs.get(id), pin = pinOf(input.get(id));
    if (!pin) { g.pin = null; continue; }
    if (g.pin && g.pin[0] === pin[0] && g.pin[1] === pin[1]) continue;
    relocate(W, id, pin);
    g.pin = pin;
    W.stats.moved.push(id);
  }
  // 3. wants: regions only grow
  for (const [id, g] of W.regs) g.want = Math.max(g.cells.size, minBlocks, Math.round(Number(input.get(id).want) || 0));
  // 4. new regions join one by one (shaped arrivals first if pinned, then biggest first)
  const fresh = [...input.keys()].filter((id) => !W.regs.has(id))
    .sort((a, b) => (Number(input.get(b).want) || 0) - (Number(input.get(a).want) || 0) || cmpStr(a, b));
  for (const id of fresh) {
    const r = input.get(id), pin = pinOf(r);
    const shape = normaliseShape(r.shape);
    const want = Math.max(shape ? shape.length : 0, minBlocks, Math.round(Number(r.want) || 0));
    const g = { cells: new Set(), seed: [0, 0], want, pin };
    W.regs.set(id, g);
    if (shape) {
      // Cross-continent move / merge: keep exact shape and size, dock at coast or push blockers aside
      placeShape(W, id, shape, pin, { allowPush: true });
    } else {
      const p = joinCell(W, id, pin);
      take(W, id, p);
      g.seed = [pxOf(p), pyOf(p)];
    }
    while (g.cells.size < g.want) {
      const got = growOne(W, id, g.want - g.cells.size);
      if (!got) break;
    }
    W.stats.joined.push(id);
  }
  // 5. growth, round robin by id so neighbours grow fairly
  const stuck = new Set();
  for (;;) {
    const active = [...W.regs.keys()].sort(cmpStr).filter((id) => !stuck.has(id) && W.regs.get(id).cells.size < W.regs.get(id).want);
    if (!active.length) break;
    for (const id of active) {
      const g = W.regs.get(id);
      if (g.cells.size >= g.want) continue;
      if (!growOne(W, id, g.want - g.cells.size)) stuck.add(id);
    }
  }
  // 6. park consolidation: shrink coastal 1-cell strays, assign interior 1-cell strays as reserves
  const parkGroups = cleanupParks(W);
  for (const [id, g] of W.regs) if (g.cells.size < g.want) W.stats.short[id] = g.want - g.cells.size;
  return save(W, before, parkGroups);
}

function save(W, before, parkGroups) {
  const keys = [...W.own.keys()].sort(cmpPack);
  const cells = {}, parks = [];
  let minX = 0, minY = 0, maxX = -1, maxY = -1;
  keys.forEach((p, i) => {
    const o = W.own.get(p);
    const k = packToKey(p);
    if (o === PARK) parks.push(k); else cells[k] = o;
    const x = pxOf(p), y = pyOf(p);
    if (i === 0) { minX = maxX = x; minY = maxY = y; }
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  });
  const regions = {};
  for (const id of [...W.regs.keys()].sort(cmpStr)) {
    const g = W.regs.get(id);
    regions[id] = {
      cells: [...g.cells].sort(cmpPack).map(packToKey),
      seed: [g.seed[0], g.seed[1]],
      want: g.want,
      pin: g.pin ? [g.pin[0], g.pin[1]] : null,
    };
  }
  const reserves = {};
  for (const p of [...W.reserves.keys()].sort(cmpPack)) {
    if (W.own.get(p) === PARK) reserves[packToKey(p)] = W.reserves.get(p);
  }
  let changed = 0;
  for (const p of new Set([...before.keys(), ...W.own.keys()])) if (before.get(p) !== W.own.get(p)) changed++;
  const s = W.stats;
  return {
    v: 1, seed: W.seed, cells, parks, parkGroups, reserves, regions, bounds: { minX, minY, maxX, maxY },
    step: {
      changed, pushes: s.pushes, pushed: [...s.pushed].sort(cmpStr), pushLog: s.pushLog,
      joined: s.joined, removed: s.removed, moved: s.moved, shrunkParks: s.shrunkParks, short: s.short,
    },
  };
}

/** Owner map of a state: "x,y" → region id, or null for a park. */
export function ownerMap(state) {
  const own = new Map();
  for (const k of state?.parks ?? []) own.set(k, null);
  for (const [k, id] of Object.entries(state?.cells ?? {})) own.set(k, id);
  return own;
}

// ---------------------------------------------------------------- roads

function mergeSegments(list) {
  const h = new Map(), v = new Map();
  for (const [x1, y1, x2, y2] of list) {
    if (y1 === y2) { const a = Math.min(x1, x2), b = Math.max(x1, x2); if (!h.has(y1)) h.set(y1, []); h.get(y1).push([a, b]); }
    else { const a = Math.min(y1, y2), b = Math.max(y1, y2); if (!v.has(x1)) v.set(x1, []); v.get(x1).push([a, b]); }
  }
  const out = [];
  const run = (m, emit) => {
    for (const c of [...m.keys()].sort((a, b) => a - b)) {
      const spans = m.get(c).sort((a, b) => a[0] - b[0]);
      let [s, e] = spans[0];
      for (let i = 1; i < spans.length; i++) {
        if (spans[i][0] <= e) e = Math.max(e, spans[i][1]);
        else { emit(c, s, e); [s, e] = spans[i]; }
      }
      emit(c, s, e);
    }
  };
  run(h, (y, a, b) => out.push([a, y, b, y]));
  run(v, (x, a, b) => out.push([x, a, x, b]));
  return out;
}

/**
 * The road network on the block edges, in grid units: `streets` (both sides the same region), `arterials`
 * (between two regions, or a region and a park), `ring` (the coastal ring road: land on one side, sea on
 * the other, lakes included). Segments [x1, y1, x2, y2], collinear runs merged; widths in ROAD_WIDTH.
 */
export function continentRoads(state) {
  const own = ownerMap(state);
  const streets = [], arterials = [], ring = [];
  for (const k of [...own.keys()].sort(cmpCell)) {
    const [x, y] = cellXY(k), a = own.get(k);
    const edge = (b, seg, other) => {
      if (!other) { if (b === undefined) ring.push(seg); return; }
      if (b === undefined) ring.push(seg);
      else if (a === null && b === null) return;
      else if (a === b) streets.push(seg);
      else arterials.push(seg);
    };
    edge(own.get(K(x + 1, y)), [x + 1, y, x + 1, y + 1], true);
    edge(own.get(K(x, y + 1)), [x, y + 1, x + 1, y + 1], true);
    edge(own.get(K(x - 1, y)), [x, y, x, y + 1], false);
    edge(own.get(K(x, y - 1)), [x, y, x + 1, y], false);
  }
  return { streets: mergeSegments(streets), arterials: mergeSegments(arterials), ring: mergeSegments(ring), width: { ...ROAD_WIDTH } };
}

// ---------------------------------------------------------------- coast

function hash2(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
function valueNoise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
/**
 * Coast noise in [-1, 1], in grid coordinates (so a block added elsewhere never moves this coast).
 * Uses gentle domain warping + 3 octaves to form organic headlands, bays, and shoreline variation.
 */
export function coastNoise(x, y, seed = 1) {
  const wx = x + 0.95 * valueNoise(x * 0.24 + 3.1, y * 0.24 - 7.4, seed + 31);
  const wy = y + 0.95 * valueNoise(x * 0.24 - 11.7, y * 0.24 + 5.3, seed + 67);
  return 0.50 * valueNoise(wx * 0.25, wy * 0.25, seed)
    + 0.34 * valueNoise(wx * 0.56 + 17.3, wy * 0.56 - 5.1, seed + 101)
    + 0.16 * valueNoise(x * 1.22 - 9.2, y * 1.22 + 13.7, seed + 211);
}

/** Distance from a point to the unit square of block (cx, cy). */
const toSquare = (px, py, cx, cy) => Math.hypot(Math.max(cx - px, 0, px - cx - 1), Math.max(cy - py, 0, py - cy - 1));

/**
 * The land field the coast is a level set of: every block adds (1 − (d/r)²)² within r of it (d: distance to
 * the block), modulated by domain-warped multi-octave noise. ≥ 1 on every block, and negative noise is
 * capped well below 1 − LEVEL so every block (and its coastal ring road) stays safely ashore, while
 * positive noise stretches outward into headlands and peninsulas without spawning detached sea specks.
 */
const LEVEL = 0.54;
function fieldAt(mask, px, py, r, noise, seed) {
  let f = 0;
  const x0 = Math.floor(px - r - 1), x1 = Math.floor(px + r), y0 = Math.floor(py - r - 1), y1 = Math.floor(py + r);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    if (!mask.has(cx, cy)) continue;
    const d = toSquare(px, py, cx, cy);
    if (d >= r) continue;
    const t = 1 - (d / r) ** 2;
    f += t * t;
  }
  if (f <= 1e-6 || noise <= 0) return f;
  const n = coastNoise(px, py, seed);
  // Envelope fades noise to 0 in open sea so detached islets don't pop up; asymmetric gain lets
  // headlands project gracefully outward while bays indent gently without clipping city blocks.
  const delta = n >= 0
    ? noise * 2.15 * n * Math.min(1, f * 3.4)
    : noise * 1.05 * n * Math.min(1, f * 2.5);
  return f + delta;
}

function chaikin(pts, iterations) {
  let p = pts;
  for (let it = 0; it < iterations; it++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = q;
  }
  return p;
}

function signedArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/**
 * A natural coastline around a continent's blocks (parks included), in grid units.
 *   margin: beach width scale (≈ the beach along a straight coast, in blocks; default 0.8)
 *   seed:   noise seed; noise: amplitude (0..0.35); res: samples per block; smooth: Chaikin passes
 * → { loops: [{ pts: [[x, y]…], hole, area }], bounds } — closed polylines, land on the left: outer coasts
 *   counter-clockwise (y up), lakes clockwise with hole: true. Use the even-odd rule to fill.
 */
export function continentCoast(state, { margin = 0.8, seed = 1, noise = 0.30, res = 4, smooth = 2 } = {}) {
  const land = new Set([...Object.keys(state?.cells ?? {}), ...(state?.parks ?? [])]);
  if (!land.size) return { loops: [], bounds: null };
  const amp = Math.min(Math.max(0, noise), 0.35);
  const r = Math.max(0.3, margin) * 2.05;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const k of land) { const [x, y] = cellXY(k); if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  const pad = Math.ceil(r) + 1;
  const X0 = minX - pad, Y0 = minY - pad;
  const nx = (maxX + 1 + pad - X0) * res + 1, ny = (maxY + 1 + pad - Y0) * res + 1;
  // the land as a flat mask (string lookups per sample would dominate the cost)
  const mw = maxX - minX + 1, bits = new Uint8Array(mw * (maxY - minY + 1));
  for (const k of land) { const [x, y] = cellXY(k); bits[(y - minY) * mw + x - minX] = 1; }
  const mask = { has: (x, y) => x >= minX && x <= maxX && y >= minY && y <= maxY && bits[(y - minY) * mw + x - minX] === 1 };
  const F = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let v = fieldAt(mask, X0 + i / res, Y0 + j / res, r, amp, seed) - LEVEL;
    if (Math.abs(v) < 1e-9) v = -1e-9; // never exactly on the level: crossings stay strictly inside edges
    F[j * nx + i] = v;
  }
  const at = (i, j) => F[j * nx + i];
  const P = (i, j) => [X0 + i / res, Y0 + j / res];
  const pts = new Map(); // edge id → point
  const cross = (id, i0, j0, i1, j1) => {
    if (!pts.has(id)) {
      const a = at(i0, j0), b = at(i1, j1), t = a / (a - b);
      const p0 = P(i0, j0), p1 = P(i1, j1);
      pts.set(id, [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
    }
    return id;
  };
  const next = new Map(); // edge id → next edge id along the coast (land on the left)
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    const inside = v.map((x) => x > 0);
    const n = inside.filter(Boolean).length;
    if (n === 0 || n === 4) continue;
    const corner = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    // edges: 0 bottom (c0-c1), 1 right (c1-c2), 2 top (c3-c2), 3 left (c0-c3)
    const E = [
      () => cross(`h${i},${j}`, i, j, i + 1, j), () => cross(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1),
      () => cross(`h${i},${j + 1}`, i, j + 1, i + 1, j + 1), () => cross(`v${i},${j}`, i, j, i, j + 1),
    ];
    const crossing = [0, 1, 2, 3].filter((e) => inside[e] !== inside[(e + 1) % 4]);
    let segs;
    if (crossing.length === 2) segs = [[crossing[0], crossing[1], null]];
    else {
      // saddle: the centre decides which pair of corners connects
      const centre = (v[0] + v[1] + v[2] + v[3]) / 4 > 0;
      const cutOff = inside[0] === centre ? [1, 3] : [0, 2]; // the two corners isolated from the centre
      segs = cutOff.map((c) => [(c + 3) % 4, c, c]); // the edges either side of corner c
    }
    for (const [ea, eb, cut] of segs) {
      const a = E[ea](), b = E[eb]();
      const pa = pts.get(a), pb = pts.get(b);
      // reference: the cut-off corner (saddle) or the mean of the inside corners — which side is land?
      let ref, refInside;
      if (cut != null) { ref = P(...corner[cut]); refInside = inside[cut]; }
      else {
        const ins = corner.filter((_, c) => inside[c]).map((c) => P(...c));
        ref = [ins.reduce((s, p) => s + p[0], 0) / ins.length, ins.reduce((s, p) => s + p[1], 0) / ins.length];
        refInside = true;
      }
      const side = (pb[0] - pa[0]) * (ref[1] - pa[1]) - (pb[1] - pa[1]) * (ref[0] - pa[0]);
      if ((side > 0) === refInside) next.set(a, b); else next.set(b, a);
    }
  }
  const loops = [];
  const done = new Set();
  for (const start of [...next.keys()].sort()) {
    if (done.has(start)) continue;
    const ring = [];
    let k = start;
    while (k != null && !done.has(k)) { done.add(k); ring.push(pts.get(k)); k = next.get(k); }
    if (ring.length < 3) continue;
    const sm = chaikin(ring, smooth);
    const area = signedArea(sm);
    loops.push({ pts: sm.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]), hole: area < 0, area: Math.abs(area) });
  }
  loops.sort((a, b) => b.area - a.area);
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const l of loops) for (const [x, y] of l.pts) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  return { loops, bounds: { minX: bx0, minY: by0, maxX: bx1, maxY: by1 } };
}

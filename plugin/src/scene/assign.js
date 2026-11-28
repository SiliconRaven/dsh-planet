// Who stands where on an island, and doing what (M1 §2.1 spots, M3a §3 turns at the stations).
// Pure: the engine calls assignPeople() on every world update and whenever someone's turn changes.
import { BODY_R, spotProblem } from "./islands.js";
import { SEATED } from "./characters/poses.js";
import { IDLE_TURNS, JOBS, jobsFor } from "./jobs.js";
import { hashString, yawOf } from "./util.js";

// ---------- personal space ----------
// Where a resting person's body can be (and the prop standing on the ground in front of them), as
// capsules { ax, az, bx, bz, r, body } in island-local planet units. Pacing poses walk up and down
// their facing axis, someone panicking runs round a small circle just behind their spot, sitting legs
// stick out forward. Lengths from characters/poses.js (pace(), panic) and geometry.js (DIM).
export const GAP = 0.003; // personal distance on top of bodies touching
export const PACE = { walk: 0.010, carry: 0.009, think: 0.006, sweep: 0.005, telescope: 0.005, whiteboard: 0.003 };
export const PANIC_R = 0.0045;
/**
 * A resident's home by the house's own number h.i, not its place in L.houses: a home the player removed
 * (blueprint.remove) leaves a gap, and the residents of the homes after it must not move one house over.
 * A resident whose home was removed lives in another one.
 */
export function homeOf(L, idx) {
  const hs = L?.houses;
  if (!hs?.length || !Number.isInteger(idx) || idx < 0) return null;
  return hs.find((h) => h.i === idx) ?? hs[idx % hs.length];
}
// (a free agent 「大肥鱼」 was a sub-agent and keeps its small size; it only loses the bowl)
export const scaleOf = (p) => (p.sub || p.free ? 0.72 : 1);

/**
 * Which island a free agent visits at time `t` (seconds): at night, always returns to its master's
 * island (`homeIslandId`); during the day, wanders across sibling islands connected by bridges.
 */
export function freeAgentIsland(person, bridges, t, night = false) {
  const home = person?.homeIslandId ?? person?.islandId ?? null;
  if (!person?.free || !home || night || !Array.isArray(bridges) || !bridges.length) return home;
  const adj = new Map();
  for (const b of bridges) {
    if (!b?.a || !b?.b) continue;
    if (!adj.has(b.a)) adj.set(b.a, []);
    if (!adj.has(b.b)) adj.set(b.b, []);
    adj.get(b.a).push(b.b);
    adj.get(b.b).push(b.a);
  }
  if (!adj.has(home)) return home;
  const seen = new Set([home]);
  const comp = [home];
  for (let i = 0; i < comp.length; i++) {
    const nexts = [...(adj.get(comp[i]) ?? [])].sort();
    for (const n of nexts) if (!seen.has(n)) { seen.add(n); comp.push(n); }
  }
  if (comp.length < 2) return home;
  const h = hashString(`wander:${person.id}`);
  const period = 45 + (h % 45);
  const phase = (((h >>> 8) % 1000) / 1000) * period;
  const k = Math.max(0, Math.floor((t + phase) / period));
  const pick = hashString(`visit:${person.id}:${k}`) % (comp.length + 1);
  return pick < comp.length ? comp[pick] : home;
}

/**
 * First bridge hop along the shortest path from `fromId` to `toId` across `bridges`, or null.
 * → { bridge, nextId, forward }
 */
export function bridgeHop(bridges, fromId, toId) {
  if (!fromId || !toId || fromId === toId || !Array.isArray(bridges) || !bridges.length) return null;
  const adj = new Map();
  for (const b of bridges) {
    if (!b?.a || !b?.b) continue;
    if (!adj.has(b.a)) adj.set(b.a, []);
    if (!adj.has(b.b)) adj.set(b.b, []);
    adj.get(b.a).push({ bridge: b, nextId: b.b, forward: true });
    adj.get(b.b).push({ bridge: b, nextId: b.a, forward: false });
  }
  const first = new Map();
  const q = [fromId];
  first.set(fromId, null);
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    for (const edge of adj.get(cur) ?? []) {
      if (first.has(edge.nextId)) continue;
      const hop = cur === fromId ? edge : first.get(cur);
      if (edge.nextId === toId) return hop;
      first.set(edge.nextId, hop);
      q.push(edge.nextId);
    }
  }
  return null;
}
const cap = (ax, az, bx, bz, r, body) => ({ ax, az, bx, bz, r, body });

export function footprint(pose, prop, x, z, yaw, scale) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  // person-local (lx, lz: forward) → island-local, same transform as the character layer
  const P = (lx, lz) => [x + (lx * c + lz * s) * scale, z + (-lx * s + lz * c) * scale];
  const C = (a, b, r, body) => cap(a[0], a[1], b[0], b[1], r * scale, body);
  const out = [];
  if (pose === "panic") out.push(C(P(0, -PANIC_R), P(0, -PANIC_R), BODY_R + PANIC_R, true));
  else if (SEATED.has(pose)) out.push(C(P(0, 0), P(0, 0.005), BODY_R, true));
  else { const L = PACE[pose] ?? 0; out.push(C(P(0, -L), P(0, L), BODY_R, true)); }
  if (prop === "terminal" || prop === "radio") out.push(C(P(0, 0.011), P(0, 0.011), 0.0055, false));
  if (prop === "antenna") out.push(C(P(-0.0135, -0.0045), P(-0.0135, -0.0045), 0.002, false));
  if (pose === "hammer") out.push(C(P(-0.0092, 0.016), P(0.0042, 0.016), 0.002, false)); // the wall they build
  return out;
}

function segPt(ax, az, bx, bz, px, pz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 1e-12 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - px, az + dz * t - pz);
}
function segSeg(a, b) {
  const o = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
  if (o(a.ax, a.az, a.bx, a.bz, b.ax, b.az) * o(a.ax, a.az, a.bx, a.bz, b.bx, b.bz) < 0
    && o(b.ax, b.az, b.bx, b.bz, a.ax, a.az) * o(b.ax, b.az, b.bx, b.bz, a.bx, a.bz) < 0) return 0;
  return Math.min(segPt(a.ax, a.az, a.bx, a.bz, b.ax, b.az), segPt(a.ax, a.az, a.bx, a.bz, b.bx, b.bz),
    segPt(b.ax, b.az, b.bx, b.bz, a.ax, a.az), segPt(b.ax, b.az, b.bx, b.bz, a.bx, a.bz));
}
/** How much room is left between two footprints (< 0: they clash). Props only clash with bodies. */
export function clearance(A, B) {
  let m = Infinity;
  for (const a of A) for (const b of B) {
    if (!a.body && !b.body) continue;
    m = Math.min(m, segSeg(a, b) - a.r - b.r - (a.body && b.body ? GAP : 0.001));
  }
  return m;
}
const clash = (A, B) => clearance(A, B) < 0;
/** Someone pacing (or panicking) stays on the ground at both ends of their way, not just at the spot. */
function groundOk(L, pose, x, z, yaw, scale) {
  if (spotProblem(L, x, z)) return false;
  const reach = (pose === "panic" ? 2 * PANIC_R : PACE[pose] ?? 0) * scale;
  if (!reach) return true;
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return !spotProblem(L, x + s * reach, z + c * reach) && !spotProblem(L, x - s * reach, z - c * reach);
}

const HELPER_DA = [Math.PI / 2, -Math.PI / 2, Math.PI / 2 + 0.7, -Math.PI / 2 - 0.7, Math.PI / 2 - 0.7, -Math.PI / 2 + 0.7, Math.PI];
/** Candidate spots for a sub-agent helping someone at `base` who faces `yaw`: beside them first. */
function helperSpots(base, yaw) {
  const out = [];
  for (const d of [0.028, 0.034, 0.042]) for (const da of HELPER_DA) out.push([base[0] + Math.sin(yaw + da) * d, base[1] + Math.cos(yaw + da) * d]);
  return out;
}

/** The stroll loop, each corner pushed in or out (as little as possible) to keep clear of `occ`. */
function strollLoop(L, occ) {
  const out = [];
  for (const q of L.loop) {
    // (each corner from its own radius: a loop pushed out round a placement is not a circle)
    const base = Math.hypot(q[0], q[1]);
    const a = Math.atan2(q[1], q[0]);
    let best = null, bestScore = -Infinity;
    for (const dr of [0, 0.008, -0.006, 0.016, -0.012, 0.024, 0.032]) {
      const rad = base + dr;
      if (rad < 0.026) continue;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (spotProblem(L, x, z) || L.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.rad + BODY_R)) continue;
      const prev = out[out.length - 1];
      const me = [cap(prev ? prev[0] : x, prev ? prev[1] : z, x, z, BODY_R, true)];
      let score = Infinity;
      for (const o of occ) score = Math.min(score, clearance(me, o));
      if (score >= 0) { best = [x, z]; break; }
      if (score > bestScore) { bestScore = score; best = [x, z]; }
    }
    out.push(best ?? [q[0], q[1]]);
  }
  return out;
}

/** A free spot anywhere on the island (pool full): first candidate whose footprint fits. */
/**
 * 搬箱子 (the user: pacing on the spot with a box did not look like work): where a haul from spot A
 * goes — a house door 0.035–0.15 away (one of the three nearest, by seed), else null (the old pacing).
 */
export function haulEnd(L, A, seed) {
  const doors = (L.houses ?? []).map((h) => h?.door).filter((d) => Array.isArray(d) && Number.isFinite(d[0]) && Number.isFinite(d[1]));
  const near = doors.map((d) => [d, Math.hypot(d[0] - A[0], d[1] - A[1])]).filter(([, r]) => r >= 0.035 && r <= 0.15).sort((a, b) => a[1] - b[1]);
  if (!near.length) return null;
  const [d] = near[seed % Math.min(3, near.length)];
  return [d[0], d[1]];
}

function extraSpot(L, fits, seed, pose, prop, scale) {
  let fallback = null;
  for (let k = 0; k < 90; k++) {
    const a = seed * 2.399 + k * 2.399963;
    const rad = L.r * (0.25 + 0.6 * ((k * 0.618 + seed * 0.1) % 1));
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const yaw = yawOf(x, z);
    if (!groundOk(L, pose, x, z, yaw, scale)) continue;
    // (never inside a building or a placed model: on an island an AI built over, this is where
    // everyone without a place of their own ends up)
    if (L.obstacles?.some((o) => Math.hypot(x - o.x, z - o.z) < o.rad + BODY_R)) continue;
    if (fits(footprint(pose, prop, x, z, yaw, scale))) return [x, z, yaw];
    fallback ??= [x, z, yaw];
  }
  return fallback ?? [0.02, 0.02, 0];
}

/**
 * Place everyone. people: world.people on known islands; layoutOf(islandId) → layout; assigned:
 * last call's memory (`${islandId}|${pool}` → Map(personId → spot index)); t: wall-clock seconds for
 * the turns; night: stargazing allowed.
 * → { out: [{ person, target, facing, loop, door, pose, prop, job, pool }], assigned }
 *    job: the JOBS key someone is doing (null for M1's fixed places), pool: where (station kind, …).
 */
export function assignPeople({ people, layoutOf, assigned = new Map(), t = 0, night = false, forceJob = null }) {
  const next = new Map();
  const out = [];
  const byIsland = new Map();
  for (const p of people) {
    if (!layoutOf(p.islandId)) continue;
    if (!byIsland.has(p.islandId)) byIsland.set(p.islandId, []);
    byIsland.get(p.islandId).push(p);
  }
  const placed = new Map();
  for (const [islandId, list] of byIsland) {
    const L = layoutOf(islandId);
    const raft = L.kind === "raft";
    // personal space: footprints of everyone resting here, plus the door points (people come and go)
    const occ = L.houses.map((h) => [cap(h.door[0], h.door[1], h.door[0], h.door[1], BODY_R, true)]);
    const fits = (fp) => occ.every((o) => !clash(fp, o));
    /** M1's places for people without turns (waiting, error, done) */
    const fixedPool = (p) => {
      if (raft) return ["raft", L.raftSpots];
      const h = homeOf(L, p.house) ?? L.houses[0];
      switch (p.spot) {
        case "dock": return ["dock", L.spots.dock];
        case "workshop": return ["workshop", L.spots.workshop];
        case "shore": return ["shore", L.spots.shore];
        case "plaza": return p.pose === "cheer" ? ["cheer", L.spots.cheer] : ["sit", L.spots.sit];
        case "door": return h ? [`door${h.i}`, h.side.map(([x, z]) => [x, z, h.faceIn])] : ["sit", L.spots.sit];
        case "house": return h ? [`house${h.i}`, h.front.map(([x, z]) => [x, z, h.faceOut])] : ["cheer", L.spots.cheer];
        default: return null;
      }
    };
    /** the spots of a job's pool here: [name, spots] (null: not on this island) */
    const jobPool = (p, job) => {
      const j = JOBS[job];
      if (raft) return j.station || j.pool === "tree" || j.pool === "chat" ? null : ["raft", L.raftSpots];
      if (j.pool === "door") { const h = homeOf(L, p.house) ?? L.houses[0]; return h ? [`door${h.i}`, h.side.map(([x, z]) => [x, z, h.faceIn])] : null; }
      const spots = L.spots[j.pool];
      return spots ? [j.pool, spots] : null;
    };
    const finish = (p, target, facing, loop, extra) => {
      const house = homeOf(L, p.house);
      const door = house ? house.door : raft ? L.raftSpots[0] : target;
      const rec = { person: p, target, facing, loop, door: [door[0], door[1]], pose: p.pose, prop: p.prop, job: null, pool: null, ...extra };
      placed.set(p.id, rec);
      out.push(rec);
    };
    // (forceJob, dev only: everyone at work tries that job first; an idle job: everyone idle)
    const forceIdle = forceJob ? IDLE_TURNS.includes(forceJob) : false;
    const jobs = new Map(list.map((p) => {
      const j = p.spot === "parent" ? null : jobsFor(p, t, { night });
      const force = forceJob && j && (forceIdle ? p.state !== "working" && !JOBS[j[0]].station && j.includes(forceJob) : p.state === "working");
      return [p.id, force ? [forceJob, ...j.filter((x) => x !== forceJob)] : j];
    }));
    // Who keeps their spot from last time goes first (nobody gets bumped by a newcomer): people
    // without turns (waiting, error, done), then those at work, helpers (they stand by their parent),
    // idle people, strollers last.
    const firstPool = (p) => { const j = jobs.get(p.id); const pl = j ? jobPool(p, j[0]) : fixedPool(p); return pl ? pl[0] : null; };
    const prevIdx = (p) => { const pool = firstPool(p); return pool ? assigned.get(`${islandId}|${pool}`)?.get(p.id) : undefined; };
    const klass = (p) => {
      if (p.spot === "parent") return 2;
      const j = jobs.get(p.id);
      if (!j) return 0;
      return p.state === "working" ? 1 : JOBS[j[0]].pool === "loop" ? 4 : 3;
    };
    // (urgent people first; then everyone who keeps the spot they had, so nobody moves off theirs
    // because someone else's turn came; then by kind)
    const keeps = new Map(list.map((p) => [p.id, prevIdx(p) !== undefined ? 0 : 1]));
    const order = [...list].sort((a, b) => (klass(a) ? 1 : 0) - (klass(b) ? 1 : 0) || keeps.get(a.id) - keeps.get(b.id) || klass(a) - klass(b) || (a.id < b.id ? -1 : 1));
    const helperPrev = assigned.get(`${islandId}|helper`);
    const helperNext = new Map();
    next.set(`${islandId}|helper`, helperNext);
    const roamers = [];
    /** take a free spot of a pool for p (pose/prop decide the footprint) → [x, z, yaw] | null */
    const take = (p, name, spots, pose, prop) => {
      const s = scaleOf(p);
      const key = `${islandId}|${name}`;
      const prev = assigned.get(key);
      const mine = next.get(key) ?? new Map();
      next.set(key, mine);
      const used = new Set(mine.values());
      const ok = (i) => !used.has(i) && fits(footprint(pose, prop, spots[i][0], spots[i][1], spots[i][2], s));
      let idx = prev?.get(p.id);
      if (idx === undefined || idx >= spots.length || !ok(idx)) {
        idx = -1;
        for (let i = 0; i < spots.length; i++) if (ok(i)) { idx = i; break; }
      }
      if (idx < 0) return null;
      mine.set(p.id, idx);
      return spots[idx];
    };
    const rest = (p, target, facing, pose, prop, extra) => {
      occ.push(footprint(pose, prop, target[0], target[1], facing, scaleOf(p)));
      finish(p, target, facing, null, { pose, prop, ...extra });
    };
    for (const p of order) {
      if (placed.has(p.id)) continue; // pulled into a chat already
      const s = scaleOf(p);
      if (p.spot === "parent") {
        // beside the parent, facing them, wherever there is room
        const par = placed.get(p.parentId);
        const base = par ? par.target : (homeOf(L, p.house)?.door ?? [0.03, 0]);
        const cands = helperSpots(base, par?.facing ?? yawOf(base[0], base[1]));
        const tryAt = (i) => {
          const [x, z] = cands[i];
          const yaw = yawOf(base[0] - x, base[1] - z);
          if (!groundOk(L, p.pose, x, z, yaw, s)) return null;
          return fits(footprint(p.pose, p.prop, x, z, yaw, s)) ? [x, z, yaw] : null;
        };
        let i = helperPrev?.get(p.id);
        let pick = i !== undefined && i < cands.length ? tryAt(i) : null;
        for (let j = 0; j < cands.length && !pick; j++) { pick = tryAt(j); i = j; }
        if (pick) helperNext.set(p.id, i);
        else pick = extraSpot(L, fits, hashString(p.id) % 97, p.pose, p.prop, s);
        rest(p, [pick[0], pick[1]], pick[2], p.pose, p.prop, {});
        continue;
      }
      const jl = jobs.get(p.id);
      if (!jl) {
        // M1's fixed places
        const pl = fixedPool(p);
        const spot = pl ? take(p, pl[0], pl[1], p.pose, p.prop) : null;
        const at = spot ?? extraSpot(L, fits, hashString(p.id) % 97, p.pose, p.prop, s);
        rest(p, [at[0], at[1]], at[2], p.pose, p.prop, {});
        continue;
      }
      let done = false;
      let fallback = null; // first job with an ordinary pool: where to go when every place is taken
      for (const job of jl) {
        const J = JOBS[job];
        if (J.pool === "loop") {
          if (!L.loop) continue;
          roamers.push([p, job]);
          done = true;
          break;
        }
        if (J.pool === "leisure") {
          // the island's own leisure places (docs/M4-style-character.md §4): one with room; a pair
          // place (go, a toast at the tavern) only with a mate (an idle person, as for a chat)
          const places = L.leisure ?? [];
          if (!places.length || raft) continue;
          const key = `${islandId}|leisure`;
          const mine = next.get(key) ?? new Map();
          next.set(key, mine);
          const usedSlot = new Set(mine.values());
          const prev = assigned.get(key)?.get(p.id);
          const h = hashString(`leisure:${p.id}`);
          const order2 = places.map((_, i) => i).sort((a, b) => ((a + h) % places.length) - ((b + h) % places.length));
          if (prev !== undefined && (prev >> 4) < places.length) order2.unshift(prev >> 4);
          let got = false;
          for (const ei of order2) {
            const e = places[ei];
            const slots = e.slots ?? [];
            const free = (si) => si < slots.length && !usedSlot.has((ei << 4) | si);
            const fitsAt = (si, q) => fits(footprint(e.pose, e.prop, slots[si][0], slots[si][1], slots[si][2], scaleOf(q)));
            if (e.pair) {
              if (slots.length < 2 || !free(0) || !free(1) || !fitsAt(0, p)) continue;
              const mates = order.filter((q) => q !== p && !placed.has(q.id) && klass(q) >= 3 && jobs.get(q.id)?.[0] !== "sleepDoor"
                && jobs.get(q.id)?.[0] !== "sleepTree" && !roamers.some(([r]) => r === q));
              mates.sort((a, b) => (jobs.get(a.id)[0] === "leisure" ? 0 : 1) - (jobs.get(b.id)[0] === "leisure" ? 0 : 1));
              const mate = mates.find((q) => fitsAt(1, q));
              if (!mate) continue;
              mine.set(p.id, ei << 4);
              mine.set(mate.id, (ei << 4) | 1);
              rest(p, [slots[0][0], slots[0][1]], slots[0][2], e.pose, e.prop, { job: "leisure", pool: "leisure", activity: e.activity });
              rest(mate, [slots[1][0], slots[1][1]], slots[1][2], e.pose, e.prop, { job: "leisure", pool: "leisure", activity: e.activity });
              got = true;
              break;
            }
            let si = prev !== undefined && (prev >> 4) === ei ? prev & 15 : -1;
            if (si < 0 || !free(si) || !fitsAt(si, p)) { si = -1; for (let k = 0; k < slots.length; k++) if (free(k) && fitsAt(k, p)) { si = k; break; } }
            if (si < 0) continue;
            mine.set(p.id, (ei << 4) | si);
            rest(p, [slots[si][0], slots[si][1]], slots[si][2], e.pose, e.prop, { job: "leisure", pool: "leisure", activity: e.activity });
            got = true;
            break;
          }
          if (!got) continue;
          done = true;
          break;
        }
        if (J.pair) {
          // a chat: another idle person on this island joins in (one who would chat anyway first)
          const mates = order.filter((q) => q !== p && !placed.has(q.id) && klass(q) >= 3 && jobs.get(q.id)?.[0] !== "sleepDoor"
            && jobs.get(q.id)?.[0] !== "sleepTree" && !roamers.some(([r]) => r === q));
          mates.sort((a, b) => (jobs.get(a.id)[0] === "chat" ? 0 : 1) - (jobs.get(b.id)[0] === "chat" ? 0 : 1));
          const mate = mates[0];
          if (!mate || raft) continue;
          const key = `${islandId}|chat`;
          const mine = next.get(key) ?? new Map();
          next.set(key, mine);
          const usedPairs = new Set([...mine.values()].map((v) => v >> 1));
          const prev = assigned.get(key)?.get(p.id);
          const pairs = L.chatPairs ?? [];
          const fitsPair = (k) => !usedPairs.has(k)
            && fits(footprint("chat", null, pairs[k][0][0], pairs[k][0][1], pairs[k][0][2], s))
            && fits(footprint("chat", null, pairs[k][1][0], pairs[k][1][1], pairs[k][1][2], scaleOf(mate)));
          let k = prev !== undefined && prev >> 1 < pairs.length && fitsPair(prev >> 1) ? prev >> 1 : -1;
          for (let i = 0; i < pairs.length && k < 0; i++) if (fitsPair(i)) k = i;
          if (k < 0) continue;
          mine.set(p.id, k * 2);
          mine.set(mate.id, k * 2 + 1);
          const [A, B] = pairs[k];
          rest(p, [A[0], A[1]], A[2], "chat", null, { job: "chat", pool: "chat" });
          rest(mate, [B[0], B[1]], B[2], "chat", null, { job: "chat", pool: "chat" });
          done = true;
          break;
        }
        const pl = jobPool(p, job);
        if (!pl) continue;
        const spot = pl[1].length ? take(p, pl[0], pl[1], J.pose, J.prop) : null;
        if (!spot) { if (!J.station && !fallback && J.pool !== "tree") fallback = [job, pl]; continue; }
        // 搬箱子: back and forth between the work place and a house door, the box there, empty-handed back
        const end = job === "carry" ? haulEnd(L, spot, hashString(p.id)) : null;
        if (end) {
          occ.push(footprint("stand", "box", spot[0], spot[1], spot[2], s), footprint("stand", null, end[0], end[1], spot[2], s));
          finish(p, [spot[0], spot[1]], spot[2], [[spot[0], spot[1]], end], { pose: "walk", prop: "box", job, pool: pl[0], haul: true });
          done = true;
          break;
        }
        rest(p, [spot[0], spot[1]], spot[2], J.pose, J.prop, { job, pool: pl[0] });
        done = true;
        break;
      }
      if (done) continue;
      // every place for every job is taken: the first ordinary job, anywhere there is room
      const [job] = fallback ?? [jl.find((j) => !JOBS[j].station && JOBS[j].pool !== "loop" && !JOBS[j].pair) ?? "sit"];
      const J = JOBS[job];
      const at = extraSpot(L, fits, hashString(p.id) % 97, J.pose, J.prop, s);
      rest(p, [at[0], at[1]], at[2], J.pose, J.prop, { job, pool: "extra" });
    }
    // strollers: the loop round the plaza, bent away from everyone resting; each starts elsewhere
    if (roamers.length) {
      const path = strollLoop(L, occ);
      const n = path.length;
      const starts = [];
      for (const [p, job] of roamers) {
        const h = hashString(p.id);
        let k = h % n;
        for (let j = 0; j < n; j++) {
          const kk = (h + j) % n;
          if (starts.every((u) => Math.min(Math.abs(u - kk), n - Math.abs(u - kk)) >= 2)) { k = kk; break; }
        }
        starts.push(k);
        const loop = [...path.slice(k), ...path.slice(0, k)];
        if ((h >>> 3) % 2) { loop.reverse(); loop.unshift(loop.pop()); } // the other way round, same start
        finish(p, loop[0], 0, loop, { pose: "walk", prop: null, job, pool: "loop" });
      }
    }
  }
  return { out, assigned: next };
}

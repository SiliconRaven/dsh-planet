// 2D test page for the continent layout (src/world/continent.js): projects grouped into continents,
// regions of square blocks with streets, arterials and a coastal ring road, a natural coast. Add
// projects, grow regions, play random growth, drag a region to pin it, change the cap.
//
// URL: ?seed=7&n=5&cap=3&steps=50&enclose=1&speed=6&play=1
// Debug hook: window.__cont { world, add, grow, growRandom, pin, setCap, reset, encloseDemo, check }
import {
  ROAD_WIDTH, assignContinents, blocksFor, cellXY, continentCoast, continentRoads, layoutContinent,
} from "../src/world/continent.js";

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const K = (x, y) => `${x},${y}`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(...n) {
  let h = 2166136261;
  for (const v of n) { h ^= v | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; }
  return ((h >>> 0) % 100000) / 100000;
}

// ---------------------------------------------------------------- the random projects
const HOME = "C:/Users/me";
const WS = `${HOME}/Documents/workspace`;
const GROUPS = [
  { dir: `${WS}/dsh_plugins`, w: 4, names: ["dsh-planet", "dsh-agent-pulse", "dsh-tokens", "dsh-lens", "dsh-mods", "dsh-themes", "dsh-notify"] },
  { dir: `${WS}/games`, w: 3, names: ["ai-smash", "knockback-arena", "tower-defense", "dungeon-lab", "kart-league", "card-duel"] },
  { dir: `${WS}/web`, w: 2, names: ["blog", "portfolio", "shop-front", "docs-site", "link-hub"] },
  { dir: `${WS}/ml`, w: 2, names: ["tiny-llm", "vision-lab", "rl-gym", "embed-search"] },
  { dir: WS, w: 1.5, names: ["scratch", "playground", "notes-app", "dotfiles"] },
  { dir: `${HOME}/Desktop`, w: 1, names: ["todo", "receipts", "slides"] },
];

const W = {
  seed: 7, rnd: null, projects: [], wants: {}, gridPins: {}, contPins: {}, cap: 3, assign: null,
  states: {}, coasts: {}, roads: {}, order: [], offsets: {}, colours: {}, nextColour: 0,
  last: null, playing: false, speed: 6, addToo: false, selected: null, drag: null, hover: null,
};

function newProject() {
  const R = W.rnd;
  const used = new Set(W.projects.map((p) => p.path));
  const total = GROUPS.reduce((s, g) => s + g.w, 0);
  for (let tries = 0; tries < 40; tries++) {
    let r = R() * total, g = GROUPS[0];
    for (const x of GROUPS) { r -= x.w; if (r <= 0) { g = x; break; } }
    const free = g.names.filter((n) => !used.has(`${g.dir}/${n}`));
    if (!free.length) continue;
    const name = free[Math.floor(R() * free.length)];
    return { id: `p${W.projects.length + 1}`, title: name, path: `${g.dir}/${name}`, size: 0.85 + R() * 0.75 };
  }
  const n = W.projects.length + 1;
  return { id: `p${n}`, title: `project-${n}`, path: `${WS}/misc/project-${n}`, size: 0.85 + R() * 0.5 };
}

/** A region colour: the hue farthest from every hue in use (well spread for the first dozen). */
function colourOf(id) {
  if (!W.colours[id]) {
    const i = W.nextColour++;
    const used = Object.values(W.colours).map((c) => c.hue);
    let hue = 18, best = -1;
    for (let h = 0; h < 360; h += 4) {
      const d = used.length ? Math.min(...used.map((u) => Math.min(Math.abs(h - u), 360 - Math.abs(h - u)))) : 360;
      if (d > best) { best = d; hue = h; }
    }
    W.colours[id] = { hue, sat: 46 + (i % 3) * 8, light: 64 - (i % 2) * 7 };
  }
  return W.colours[id];
}
const hsl = (c, dl = 0, ds = 0, a = 1) => `hsla(${c.hue.toFixed(1)}, ${Math.max(0, Math.min(100, c.sat + ds))}%, ${Math.max(0, Math.min(100, c.light + dl))}%, ${a})`;

// ---------------------------------------------------------------- the world
function addProject() {
  const p = newProject();
  W.projects.push(p);
  W.wants[p.id] = blocksFor(p.size);
  colourOf(p.id);
  return p;
}

/** Group, lay out every continent, and gather the step's numbers. */
function relayout({ regroup = false } = {}) {
  // Remember each existing region's relative shape so cross-continent drags / merges preserve it rigidly
  const prevShapes = {};
  for (const st of Object.values(W.states)) {
    for (const [id, r] of Object.entries(st.regions ?? {})) {
      prevShapes[id] = r.cells.map((k) => { const [x, y] = cellXY(k); return [x - r.seed[0], y - r.seed[1]]; });
    }
  }
  const assign = assignContinents(W.projects, { cap: W.cap, pins: W.contPins, prev: regroup ? null : W.assign });
  const states = {}, step = { changed: 0, pushes: 0, pushed: [], pushLog: [], joined: [], removed: [], moved: [], short: {}, flash: [] };
  for (const c of assign.continents) {
    const prev = W.states[c.id] ?? null;
    // (a grid pin always comes with a continent pin: dragging sets both)
    const s = layoutContinent(prev, c.members.map((id) => ({
      id,
      want: W.wants[id],
      pin: W.gridPins[id],
      shape: prev?.regions?.[id] ? undefined : prevShapes[id],
    })), { seed: W.seed });
    states[c.id] = s;
    step.changed += s.step.changed;
    step.pushes += s.step.pushes;
    step.pushed.push(...s.step.pushed);
    step.pushLog.push(...s.step.pushLog.map((p) => ({ ...p, cont: c.id })));
    step.joined.push(...s.step.joined);
    step.removed.push(...s.step.removed);
    step.moved.push(...s.step.moved);
    Object.assign(step.short, s.step.short);
    // highlight the blocks regions gained (not the ones a push only translated) and the new parks
    if (!prev) continue;
    for (const [id, r] of Object.entries(s.regions)) {
      const o = prev.regions[id];
      const was = new Set(o && !s.step.moved.includes(id) ? o.cells.map((k) => { const [x, y] = cellXY(k); return K(x + r.seed[0] - o.seed[0], y + r.seed[1] - o.seed[1]); }) : []);
      for (const k of r.cells) if (!was.has(k)) step.flash.push([c.id, k]);
    }
    const parks = new Set(prev.parks);
    for (const k of s.parks) if (!parks.has(k)) step.flash.push([c.id, k]);
  }
  W.assign = assign;
  W.states = states;
  for (const id of Object.keys(states)) {
    if (W.coasts[id] && states[id].step.changed === 0) continue; // nothing moved here: keep coast and roads
    W.coasts[id] = continentCoast(states[id], { seed: W.seed });
    W.roads[id] = continentRoads(states[id]);
  }
  W.order = W.order.filter((id) => states[id]);
  for (const c of assign.continents) if (!W.order.includes(c.id)) W.order.push(c.id);
  W.last = step;
  arrange();
  refreshPanel();
  draw();
}

/** Continents side by side (rows of up to ⌈√n⌉), in the order they first appeared. */
function arrange() {
  const ids = W.order;
  const cols = Math.max(1, Math.ceil(Math.sqrt(ids.length)));
  const GAP = 3;
  let x = 0, y = 0, rowH = 0;
  ids.forEach((id, i) => {
    if (i > 0 && i % cols === 0) { y -= rowH + GAP; x = 0; rowH = 0; }
    const b = W.coasts[id].bounds ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    W.offsets[id] = [x - b.minX, y - b.maxY];
    x += b.maxX - b.minX + GAP;
    rowH = Math.max(rowH, b.maxY - b.minY);
  });
}

function reset(seed) {
  W.seed = seed;
  W.rnd = mulberry32(seed * 9301 + 49297);
  Object.assign(W, { projects: [], wants: {}, gridPins: {}, contPins: {}, assign: null, states: {}, coasts: {}, roads: {}, order: [], offsets: {}, colours: {}, nextColour: 0, selected: null });
}

function growRandom(k = 1) {
  const ids = W.projects.map((p) => p.id);
  for (let i = 0; i < k; i++) {
    if (W.addToo && W.rnd() < 0.06 && W.projects.length < 26) { addProject(); continue; }
    W.wants[ids[Math.floor(W.rnd() * ids.length)]] += 1;
  }
}

function regionAt(world) {
  for (const id of W.order) {
    const [ox, oy] = W.offsets[id];
    const k = K(Math.floor(world[0] - ox), Math.floor(world[1] - oy));
    const owner = W.states[id].cells[k];
    if (owner) return { cont: id, region: owner, cell: cellXY(k) };
  }
  return null;
}

/** The continent a world point belongs to: the one whose coast box holds it, else the nearest. */
function continentAt(world) {
  let best = null, bd = Infinity;
  for (const id of W.order) {
    const b = W.coasts[id].bounds, [ox, oy] = W.offsets[id];
    if (!b) continue;
    const dx = Math.max(b.minX + ox - world[0], 0, world[0] - b.maxX - ox), dy = Math.max(b.minY + oy - world[1], 0, world[1] - b.maxY - oy);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = id; }
  }
  return best;
}

// ---------------------------------------------------------------- drawing
const cv = $("#map"), ctx = cv.getContext("2d");
let view = { S: 30, ox: 0, oy: 0 };
const toScreen = (wx, wy) => [view.ox + wx * view.S, view.oy - wy * view.S];
const toWorld = (sx, sy) => [(sx - view.ox) / view.S, (view.oy - sy) / view.S];

function fit() {
  const r = cv.getBoundingClientRect();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of W.order) {
    const b = W.coasts[id].bounds, [ox, oy] = W.offsets[id];
    if (!b) continue;
    x0 = Math.min(x0, b.minX + ox); x1 = Math.max(x1, b.maxX + ox); y0 = Math.min(y0, b.minY + oy); y1 = Math.max(y1, b.maxY + oy - 0);
  }
  if (!isFinite(x0)) { x0 = -5; x1 = 5; y0 = -5; y1 = 5; }
  y1 += 1.6; // room for the continent names
  const pad = 28, legend = 52; // keep the legend strip at the bottom clear
  const S = Math.max(6, Math.min(54, Math.min((r.width - pad * 2) / (x1 - x0), (r.height - pad - legend) / (y1 - y0))));
  view = { S, ox: r.width / 2 - ((x0 + x1) / 2) * S, oy: pad + (r.height - pad - legend) / 2 + ((y0 + y1) / 2) * S };
}

function pathLoops(loops, ox, oy) {
  ctx.beginPath();
  for (const l of loops) {
    l.pts.forEach(([x, y], i) => { const [sx, sy] = toScreen(x + ox, y + oy); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
    ctx.closePath();
  }
}

function drawSea(w, h) {
  const g = ctx.createRadialGradient(w * 0.45, h * 0.4, 50, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  g.addColorStop(0, "#2a7591");
  g.addColorStop(1, "#163f55");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // faint swell lines
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  for (let y = 18; y < h; y += 22) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + y * 0.7) * 3);
    ctx.stroke();
  }
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!W.drag) fit();
  drawSea(r.width, r.height);
  const S = view.S;
  const flash = new Set((W.last?.flash ?? []).map(([c, k]) => `${c}|${k}`));
  for (const cid of W.order) {
    const s = W.states[cid], coast = W.coasts[cid], roads = W.roads[cid], [ox, oy] = W.offsets[cid];
    // shallow water, then the beach
    pathLoops(coast.loops, ox, oy);
    ctx.strokeStyle = "rgba(140, 214, 214, 0.28)";
    ctx.lineJoin = "round";
    ctx.lineWidth = S * 1.1;
    ctx.stroke();
    ctx.lineWidth = S * 0.45;
    ctx.strokeStyle = "rgba(170, 230, 225, 0.35)";
    ctx.stroke();
    ctx.fillStyle = "#e8d6a2";
    ctx.fill("evenodd");
    ctx.strokeStyle = "rgba(255, 248, 225, 0.8)";
    ctx.lineWidth = Math.max(1, S * 0.05);
    ctx.stroke();
    // asphalt under every block (the ring road shows outside the blocks)
    const own = new Map([...s.parks.map((k) => [k, null]), ...Object.entries(s.cells)]);
    const rw = ROAD_WIDTH.ring;
    ctx.fillStyle = "#4b4f53";
    for (const k of own.keys()) {
      const [x, y] = cellXY(k);
      const [sx, sy] = toScreen(x + ox - rw, y + oy + 1 + rw);
      ctx.fillRect(sx, sy, S * (1 + 2 * rw), S * (1 + 2 * rw));
    }
    // ring road edge line (kerb towards the beach)
    ctx.strokeStyle = "rgba(240, 232, 205, 0.55)";
    ctx.lineWidth = Math.max(0.8, S * 0.025);
    ctx.setLineDash([S * 0.18, S * 0.14]);
    for (const [x1, y1, x2, y2] of roads.ring) {
      // the centre of the ring road: half a road outward from the block edge, the side with no land
      const vertical = x1 === x2;
      let nx = 0, ny = 0;
      if (vertical) nx = own.has(K(x1, Math.floor((y1 + y2) / 2))) ? -1 : 1;
      else ny = own.has(K(Math.floor((x1 + x2) / 2), y1)) ? -1 : 1;
      const off = rw * 0.45;
      const [a, b] = toScreen(x1 + ox + nx * off, y1 + oy + ny * off), [c, d] = toScreen(x2 + ox + nx * off, y2 + oy + ny * off);
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
    }
    ctx.setLineDash([]);
    // blocks, inset by half the road on each side
    for (const [k, id] of own) {
      const [x, y] = cellXY(k);
      const inset = DIRS.map(([dx, dy]) => {
        const b = own.get(K(x + dx, y + dy));
        if (b === undefined) return ROAD_WIDTH.street / 2;
        if (b === id && id !== null) return ROAD_WIDTH.street / 2;
        if (b === null && id === null) return 0;
        return ROAD_WIDTH.arterial / 2;
      });
      const x0 = x + inset[2], x1 = x + 1 - inset[0], y0 = y + inset[3], y1 = y + 1 - inset[1];
      const reserveOwner = id === null ? (s.reserves?.[k] ?? null) : null;
      const parkMerge = id === null ? DIRS.map(([dx, dy]) => own.get(K(x + dx, y + dy)) === null) : null;
      drawBlock(k, id, x0 + ox, y0 + oy, x1 + ox, y1 + oy, x, y, reserveOwner, parkMerge);
    }
    // arterial centre lines
    ctx.strokeStyle = "rgba(243, 210, 122, 0.9)";
    ctx.lineWidth = Math.max(0.8, S * 0.022);
    ctx.setLineDash([S * 0.16, S * 0.12]);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of roads.arterials) {
      const [a, b] = toScreen(x1 + ox, y1 + oy), [c, d] = toScreen(x2 + ox, y2 + oy);
      ctx.moveTo(a, b); ctx.lineTo(c, d);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    // what changed in the last step
    if (flash.size) {
      ctx.fillStyle = "rgba(255, 220, 130, 0.3)";
      ctx.strokeStyle = "rgba(255, 226, 140, 0.95)";
      ctx.lineWidth = 2;
      for (const k of own.keys()) {
        if (!flash.has(`${cid}|${k}`)) continue;
        const [x, y] = cellXY(k);
        const [sx, sy] = toScreen(x + ox + 0.06, y + oy + 0.94);
        ctx.fillRect(sx, sy, S * 0.88, S * 0.88);
        ctx.strokeRect(sx, sy, S * 0.88, S * 0.88);
      }
    }
    // pushes: the pusher outlined solid, the pushed dashed, with the direction
    const log = (W.last?.pushLog ?? []).filter((p) => p.cont === cid);
    const pushed = new Map();
    for (const p of log) for (const m of p.moved) pushed.set(m, p.dir);
    for (const [id, dir] of pushed) {
      outlineRegion(s, id, ox, oy, "#ff8a4c", [S * 0.2, S * 0.12], 2.5);
      const c = centreOf(s.regions[id].cells);
      arrow(c[0] + ox, c[1] + oy, dir, "#ff8a4c");
    }
    for (const by of new Set(log.map((p) => p.by))) outlineRegion(s, by, ox, oy, "#fff3d6", null, 3);
    if (W.selected && s.regions[W.selected]) outlineRegion(s, W.selected, ox, oy, "#ffffff", null, 2.5);
    if (W.hover && W.hover !== W.selected && s.regions[W.hover]) outlineRegion(s, W.hover, ox, oy, "rgba(255,255,255,0.7)", [4, 3], 1.5);
    // labels and pins
    for (const [id, r] of Object.entries(s.regions)) label(id, r, ox, oy);
    // the continent's name above it
    const cont = W.assign.continents.find((c) => c.id === cid);
    const b = coast.bounds;
    const [nx, ny] = toScreen((b.minX + b.maxX) / 2 + ox, b.maxY + oy + 0.35);
    ctx.font = `600 ${Math.max(13, Math.min(20, S * 0.55))}px "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(225, 244, 245, 0.92)";
    const blocks = Object.keys(s.cells).length;
    ctx.fillText(`${cont?.name ?? cid}  ·  ${cont?.members.length ?? 0} 个项目 · ${blocks} 街区`, nx, ny);
  }
  if (W.drag?.ghost) drawGhost();
}

function drawBlock(k, id, x0, y0, x1, y1, gx, gy, reserveOwner = null, parkMerge = null) {
  const S = view.S;
  const [sx, sy] = toScreen(x0, y1);
  const w = (x1 - x0) * S, h = (y1 - y0) * S;
  const rad = Math.min(S * 0.07, 4);
  if (id === null) {
    if (reserveOwner) {
      // Interior single-cell reserve assigned to its tightest neighbour
      const rc = colourOf(reserveOwner);
      ctx.fillStyle = "#95be7c";
      roundRect(sx, sy, w, h, rad);
      ctx.fill();
      ctx.fillStyle = hsl(rc, 12, -18, 0.35);
      roundRect(sx + 2, sy + 2, Math.max(0, w - 4), Math.max(0, h - 4), Math.max(0, rad - 1));
      ctx.fill();
      ctx.strokeStyle = hsl(rc, -12, -4, 0.65);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(sx + 2.5, sy + 2.5, Math.max(0, w - 5), Math.max(0, h - 5));
      ctx.setLineDash([]);
      return;
    }
    // Cohesive park: seamless fill across adjacent park cells (no rounded corner gaps between merged cells)
    const [mR, mT, mL, mB] = parkMerge ?? [false, false, false, false];
    const exL = mL ? 0.6 : 0, exR = mR ? 0.6 : 0, exT = mT ? 0.6 : 0, exB = mB ? 0.6 : 0;
    ctx.fillStyle = "#7fb668";
    if (mR || mT || mL || mB) {
      ctx.fillRect(sx - exL, sy - exT, w + exL + exR, h + exT + exB);
    } else {
      roundRect(sx, sy, w, h, rad);
      ctx.fill();
    }
    // Subtle meadow highlight and natural tree clusters
    if (hash(gx, gy, 31) > 0.45) {
      ctx.fillStyle = "rgba(165, 212, 122, 0.32)";
      ctx.beginPath();
      ctx.ellipse(sx + w * 0.5, sy + h * 0.5, w * 0.34, h * 0.28, hash(gx, gy, 32) * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#548c48";
    for (let t = 0; t < 4; t++) {
      const tx = sx + w * (0.16 + 0.68 * hash(gx, gy, t, 1)), ty = sy + h * (0.16 + 0.68 * hash(gx, gy, t, 2));
      ctx.beginPath(); ctx.arc(tx, ty, S * (0.07 + 0.055 * hash(gx, gy, t, 3)), 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  const c = colourOf(id);
  const j = (hash(gx, gy, 7) - 0.5) * 7;
  ctx.fillStyle = hsl(c, j - 8, -6);
  roundRect(sx, sy, w, h, rad);
  ctx.fill();
  if (S < 14) return;
  // 2 × 2 lots: rooftops, now and then a courtyard
  const g = S * 0.05, lw = (w - g * 3) / 2, lh = (h - g * 3) / 2;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const r = hash(gx, gy, a, b, 11);
    const lx = sx + g + a * (lw + g), ly = sy + g + b * (lh + g);
    if (r < 0.14) { ctx.fillStyle = "rgba(120, 175, 100, 0.85)"; roundRect(lx, ly, lw, lh, 2); ctx.fill(); continue; }
    const shrink = 0.08 + 0.12 * hash(gx, gy, a, b, 12);
    ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
    roundRect(lx + lw * shrink + 1.5, ly + lh * shrink + 1.5, lw * (1 - 2 * shrink), lh * (1 - 2 * shrink), 2);
    ctx.fill();
    ctx.fillStyle = hsl(c, j + 6 + 10 * (r - 0.5), 4);
    roundRect(lx + lw * shrink, ly + lh * shrink, lw * (1 - 2 * shrink), lh * (1 - 2 * shrink), 2);
    ctx.fill();
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else ctx.rect(x, y, w, h);
}

function centreOf(cells) {
  let x = 0, y = 0;
  for (const k of cells) { const [a, b] = cellXY(k); x += a + 0.5; y += b + 0.5; }
  return [x / cells.length, y / cells.length];
}

/** The region's cell nearest its centre (labels sit on land of their own region). */
function labelCell(cells) {
  const c = centreOf(cells);
  let best = cells[0], bd = Infinity;
  for (const k of cells) { const [x, y] = cellXY(k); const d = Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]); if (d < bd) { bd = d; best = k; } }
  const [x, y] = cellXY(best);
  // between the nearest cell and the true centre, so long shapes still read well
  return [(x + 0.5) * 0.6 + c[0] * 0.4, (y + 0.5) * 0.6 + c[1] * 0.4];
}

function label(id, r, ox, oy) {
  const p = W.projects.find((x) => x.id === id);
  const [lx, ly] = labelCell(r.cells);
  const [sx, sy] = toScreen(lx + ox, ly + oy);
  const fs = Math.max(11, Math.min(15, view.S * 0.42));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${fs}px "Microsoft YaHei", system-ui, sans-serif`;
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(20, 30, 32, 0.78)";
  const name = p?.title ?? id;
  ctx.strokeText(name, sx, sy - fs * 0.35);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(name, sx, sy - fs * 0.35);
  ctx.font = `${fs * 0.8}px "Microsoft YaHei", system-ui, sans-serif`;
  const sub = `${r.cells.length} 街区${r.pin ? " · 钉住" : ""}`;
  ctx.lineWidth = 3;
  ctx.strokeText(sub, sx, sy + fs * 0.7);
  ctx.fillStyle = "rgba(255, 246, 225, 0.95)";
  ctx.fillText(sub, sx, sy + fs * 0.7);
  if (r.pin) {
    // a map pin on the region's seed block
    const [px, py] = toScreen(r.seed[0] + 0.5 + ox, r.seed[1] + 0.5 + oy);
    ctx.fillStyle = "#d8413a";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 5, py - 9); ctx.arc(px, py - 11, 5.5, Math.PI * 0.8, Math.PI * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function outlineRegion(s, id, ox, oy, colour, dash, width) {
  const r = s.regions[id];
  if (!r) return;
  const set = new Set(r.cells);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash ?? []);
  ctx.beginPath();
  for (const k of r.cells) {
    const [x, y] = cellXY(k);
    const e = 0.02;
    if (!set.has(K(x + 1, y))) seg(x + 1 - e, y + e, x + 1 - e, y + 1 - e, ox, oy);
    if (!set.has(K(x - 1, y))) seg(x + e, y + e, x + e, y + 1 - e, ox, oy);
    if (!set.has(K(x, y + 1))) seg(x + e, y + 1 - e, x + 1 - e, y + 1 - e, ox, oy);
    if (!set.has(K(x, y - 1))) seg(x + e, y + e, x + 1 - e, y + e, ox, oy);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}
function seg(x1, y1, x2, y2, ox, oy) {
  const [a, b] = toScreen(x1 + ox, y1 + oy), [c, d] = toScreen(x2 + ox, y2 + oy);
  ctx.moveTo(a, b); ctx.lineTo(c, d);
}

function arrow(wx, wy, dir, colour) {
  const S = view.S;
  const [cx, cy] = toScreen(wx, wy);
  const dx = dir[0], dy = -dir[1];
  const L = Math.max(16, S * 0.75);
  ctx.save();
  ctx.translate(cx + dx * S * 0.5, cy + dy * S * 0.5);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = colour;
  ctx.strokeStyle = "rgba(40, 20, 10, 0.6)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-L / 2, -3); ctx.lineTo(L / 2 - 7, -3); ctx.lineTo(L / 2 - 7, -7); ctx.lineTo(L / 2 + 3, 0);
  ctx.lineTo(L / 2 - 7, 7); ctx.lineTo(L / 2 - 7, 3); ctx.lineTo(-L / 2, 3); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawGhost() {
  const g = W.drag.ghost, S = view.S;
  const c = colourOf(W.drag.id);
  ctx.fillStyle = hsl(c, 8, 0, 0.55);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  for (const [x, y] of g) {
    const [sx, sy] = toScreen(x, y + 1);
    ctx.fillRect(sx + 1, sy + 1, S - 2, S - 2);
    ctx.strokeRect(sx + 1, sy + 1, S - 2, S - 2);
  }
}

// ---------------------------------------------------------------- panel
const names = (ids) => ids.map((id) => W.projects.find((p) => p.id === id)?.title ?? id).join("、") || "—";

function refreshPanel() {
  const s = W.last ?? { changed: 0, pushes: 0, pushed: [] };
  const blocks = Object.values(W.states).reduce((n, st) => n + Object.keys(st.cells).length, 0);
  const parks = Object.values(W.states).reduce((n, st) => n + st.parks.length, 0);
  $("#stats").innerHTML = `
    <span>变化的街区</span><b>${s.changed}</b>
    <span>推了几次</span><b>${s.pushes}</b>
    <span>被推的区域</span><b>${s.pushed.length}</b>
    <span class="wide">${s.pushed.length ? names(s.pushed) : "这一步没有推挤"}</span>
    <span>街区总数</span><b>${blocks}</b>
    <span>公园（空出的街区）</span><b>${parks}</b>
    <span>项目</span><b>${W.projects.length}</b>
    <span>大陆</span><b>${W.assign?.continents.length ?? 0}${W.assign?.over ? "（钉住超出上限）" : ""}</b>
    ${Object.keys(s.short ?? {}).length ? `<span class="wide">没长够：${names(Object.keys(s.short))}</span>` : ""}`;
  const sel = $("#region");
  const cur = W.selected ?? sel.value;
  sel.innerHTML = W.projects.map((p) => {
    const cont = W.assign?.of[p.id];
    const n = W.states[cont]?.regions[p.id]?.cells.length ?? 0;
    return `<option value="${p.id}">${p.title} · ${n} 街区${W.gridPins[p.id] ? " · 钉住" : ""}</option>`;
  }).join("");
  if (cur && W.projects.some((p) => p.id === cur)) sel.value = cur;
  $("#conts").innerHTML = (W.assign?.continents ?? []).map((c) => `
    <div class="cont"><div class="cont-h">${c.name}<small>${c.members.length} 个项目 · ${Object.keys(W.states[c.id].cells).length} 街区</small></div>
    <div class="chips">${c.members.map((id) => {
      const p = W.projects.find((x) => x.id === id);
      return `<span class="chip${W.selected === id ? " sel" : ""}" data-id="${id}" title="${p.path}"><i style="background:${hsl(colourOf(id), -4)}"></i>${p.title}</span>`;
    }).join("")}</div></div>`).join("");
  $("#play").textContent = W.playing ? "⏸ 暂停" : "▶ 播放";
  $("#speedv").textContent = `${W.speed} 步/秒`;
}

// ---------------------------------------------------------------- input
function pointer(e) {
  const r = cv.getBoundingClientRect();
  return toWorld(e.clientX - r.left, e.clientY - r.top);
}
cv.addEventListener("pointerdown", (e) => {
  const w = pointer(e), hit = regionAt(w);
  if (!hit) return;
  const s = W.states[hit.cont], r = s.regions[hit.region], [ox, oy] = W.offsets[hit.cont];
  // the grabbed point relative to the region's seed, in cells
  W.drag = { id: hit.region, from: hit.cont, start: w, moved: false, grab: [w[0] - ox - r.seed[0], w[1] - oy - r.seed[1]], shape: r.cells.map((k) => { const [x, y] = cellXY(k); return [x - r.seed[0], y - r.seed[1]]; }) };
  try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic events (screenshot runs) */ }
  cv.classList.add("dragging");
});
cv.addEventListener("pointermove", (e) => {
  const w = pointer(e);
  if (!W.drag) {
    const h = regionAt(w)?.region ?? null;
    if (h !== W.hover) { W.hover = h; draw(); }
    return;
  }
  if (Math.hypot(w[0] - W.drag.start[0], w[1] - W.drag.start[1]) > 0.4) W.drag.moved = true;
  if (!W.drag.moved) return;
  const cid = continentAt(w), [ox, oy] = W.offsets[cid];
  const sx = Math.floor(w[0] - ox - W.drag.grab[0] + 0.5), sy = Math.floor(w[1] - oy - W.drag.grab[1] + 0.5);
  W.drag.target = { cid, seed: [sx, sy] };
  W.drag.ghost = W.drag.shape.map(([x, y]) => [x + sx + ox, y + sy + oy]);
  draw();
});
cv.addEventListener("pointerup", (e) => {
  const d = W.drag;
  W.drag = null;
  cv.classList.remove("dragging");
  if (!d) return;
  if (!d.moved || !d.target) { W.selected = d.id; refreshPanel(); draw(); return; }
  pin(d.id, d.target.seed, d.target.cid);
  W.selected = d.id;
});

function pin(id, cell, cid) {
  W.gridPins[id] = [cell[0], cell[1]];
  if (cid) W.contPins[id] = cid;
  relayout();
}

$("#reset").onclick = () => { start(Number($("#seed").value) || 1, 5); };
$("#add").onclick = () => { addProject(); relayout(); };
$("#cap").onchange = () => setCap(Number($("#cap").value) || 1);
$("#region").onchange = () => { W.selected = $("#region").value; refreshPanel(); draw(); };
$("#g1").onclick = () => grow($("#region").value, 1);
$("#g5").onclick = () => grow($("#region").value, 5);
$("#unpin").onclick = () => { const id = $("#region").value; delete W.gridPins[id]; delete W.contPins[id]; relayout(); };
if ($("#del")) $("#del").onclick = () => removeProject($("#region").value);
$("#conts").onclick = (e) => { const c = e.target.closest(".chip"); if (!c) return; W.selected = c.dataset.id; refreshPanel(); draw(); };
$("#speed").oninput = () => { W.speed = Number($("#speed").value); refreshPanel(); };
$("#addtoo").onchange = () => { W.addToo = $("#addtoo").checked; };
$("#play").onclick = () => { W.playing = !W.playing; refreshPanel(); if (W.playing) tick(); };
window.addEventListener("resize", () => draw());

function grow(id, k) {
  if (!id || !(id in W.wants)) return;
  W.wants[id] += k;
  W.selected = id;
  relayout();
}
function removeProject(id) {
  if (!id || W.projects.length <= 1) return;
  W.projects = W.projects.filter((p) => p.id !== id);
  delete W.wants[id];
  delete W.gridPins[id];
  delete W.contPins[id];
  if (W.selected === id) W.selected = null;
  relayout();
}
function setCap(c) {
  const regroup = c > W.cap; // a higher cap regroups from scratch; a lower one merges whole continents
  W.cap = Math.max(1, Math.min(12, c));
  $("#cap").value = W.cap;
  relayout({ regroup });
}
let timer = 0;
function tick() {
  clearTimeout(timer);
  if (!W.playing) return;
  growRandom(1);
  relayout();
  timer = setTimeout(tick, 1000 / W.speed);
}

/** Grow the others around the most inland region until it has no coast, then grow it: shows a push. */
function encloseDemo(extra = 5) {
  const coast = (s, id) => {
    const out = new Set();
    for (const k of s.regions[id].cells) { const [x, y] = cellXY(k); for (const [dx, dy] of DIRS) { const n = K(x + dx, y + dy); if (!(n in s.cells)) out.add(n); } }
    return out.size;
  };
  const cid = W.order[0], s0 = W.states[cid];
  const id = Object.keys(s0.regions).sort((a, b) => coast(s0, a) / s0.regions[a].cells.length - coast(s0, b) / s0.regions[b].cells.length || (a < b ? -1 : 1))[0];
  for (let i = 0; i < 40 && coast(W.states[cid], id) > 0; i++) {
    for (const other of Object.keys(W.states[cid].regions)) if (other !== id) W.wants[other] += 1;
    relayout();
  }
  grow(id, extra);
  return id;
}

/** Invariants of what is on screen (for the screenshot runs). */
function check() {
  const bad = [];
  for (const [cid, s] of Object.entries(W.states)) {
    for (const [id, r] of Object.entries(s.regions)) {
      const set = new Set(r.cells), seen = new Set([r.cells[0]]), qq = [r.cells[0]];
      while (qq.length) { const [x, y] = cellXY(qq.pop()); for (const [dx, dy] of DIRS) { const k = K(x + dx, y + dy); if (set.has(k) && !seen.has(k)) { seen.add(k); qq.push(k); } } }
      if (seen.size !== set.size) bad.push(`${cid}/${id} not connected`);
      if (r.cells.length < W.wants[id] && !s.step.short[id]) bad.push(`${cid}/${id} short`);
    }
  }
  return { ok: !bad.length, bad, continents: W.order.length, blocks: Object.values(W.states).reduce((n, s) => n + Object.keys(s.cells).length, 0), pushes: W.last?.pushes ?? 0, pushed: W.last?.pushed ?? [] };
}

function start(seed, n) {
  reset(seed);
  $("#seed").value = seed;
  for (let i = 0; i < n; i++) addProject();
  relayout({ regroup: true });
}

/** Screen point (client px) of a region's label, or of a block of a continent (for scripted drags). */
function screenOf(id) {
  for (const cid of W.order) {
    const r = W.states[cid].regions[id];
    if (!r) continue;
    const [lx, ly] = labelCell(r.cells), [ox, oy] = W.offsets[cid], b = cv.getBoundingClientRect();
    const [sx, sy] = toScreen(lx + ox, ly + oy);
    return [sx + b.left, sy + b.top];
  }
  return null;
}
function screenOfCell(cid, x, y) {
  const [ox, oy] = W.offsets[cid], b = cv.getBoundingClientRect();
  const [sx, sy] = toScreen(x + 0.5 + ox, y + 0.5 + oy);
  return [sx + b.left, sy + b.top];
}

window.__cont = { world: W, add: () => { addProject(); relayout(); }, remove: removeProject, grow, growRandom: (k = 1) => { growRandom(k); relayout(); }, pin, setCap, reset: start, encloseDemo, check, screenOf, screenOfCell };

// ---------------------------------------------------------------- boot
W.cap = Number(q.get("cap")) || 3;
W.speed = Number(q.get("speed")) || 6;
$("#cap").value = W.cap;
$("#speed").value = W.speed;
start(Number(q.get("seed")) || 7, Number(q.get("n")) || 5);
const steps = Number(q.get("steps")) || 0;
for (let i = 0; i < steps; i++) { growRandom(1); relayout(); }
if (q.get("enclose")) encloseDemo(Number(q.get("enclose")) > 1 ? Number(q.get("enclose")) : 5);
if (q.get("play") === "1") { W.playing = true; refreshPanel(); tick(); }

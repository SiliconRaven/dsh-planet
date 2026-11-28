// 2D interactive playground for the travel & station system (src/world/travel.js).
// Supports continent mode (powered by src/world/continent.js) and archipelago mode, renders all 7
// station kinds, animates 10 random trips with mode-coded trajectories, and simulates fast recalls.
//
// URL query params: ?mode=continent|archipelago&seed=7&action=stations|trips|recall&t=4.5&pause=1
// Debug hook: window.__travel
import {
  ROAD_WIDTH, assignContinents, blocksFor, cellXY, continentCoast, continentRoads, layoutContinent,
} from "../src/world/continent.js";
import {
  STATION_KINDS,
  TRAVEL_LIMITS,
  TRAVEL_MODES,
  createRng,
  planTrip,
  regionRoadPoint,
  sampleTripAt,
  stationsFor,
} from "../src/world/travel.js";

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const K = (x, y) => `${x},${y}`;

function hash(...n) {
  let h = 2166136261;
  for (const v of n) { h ^= v | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; }
  return ((h >>> 0) % 100000) / 100000;
}

const STATION_META = {
  airport: { label: "机场", short: "✈", color: "#ff595e", dark: false },
  highSpeedRailStation: { label: "高铁站", short: "G", color: "#6c63ff", dark: false },
  lightRailStation: { label: "轻轨站", short: "L", color: "#4ea8de", dark: false },
  pier: { label: "码头", short: "P", color: "#00b4d8", dark: false },
  helipad: { label: "停机坪", short: "H", color: "#f72585", dark: false },
  taxiStand: { label: "出租车点", short: "T", color: "#e9c46a", dark: true },
  motorcycleStop: { label: "摩托点", short: "M", color: "#f4a261", dark: true },
};

const WS = "C:/Users/me/Documents/workspace";
const PROJECT_POOL = [
  { dir: `${WS}/dsh_plugins`, names: ["dsh-planet", "dsh-pulse", "dsh-tokens", "dsh-lens", "dsh-mods", "dsh-themes"] },
  { dir: `${WS}/games`, names: ["ai-smash", "knockback", "tower-def", "dungeon-lab", "kart-league"] },
  { dir: `${WS}/web`, names: ["blog", "shop-front", "docs-site", "portfolio"] },
];

const S = {
  mode: "continent",
  seed: 7,
  world: null,
  stations: null,
  projects: [],
  colours: {},
  trips: [], // [{ id, trip, fromLabel, toLabel, recall, startDelay }]
  clock: 0,
  playing: true,
  speed: 1.5,
  showStations: true,
  showPaths: true,
  showLabels: true,
  tripCounter: 0,
  lastAction: "stations",
};

// ---------------------------------------------------------------- colour palette
function assignColours(ids) {
  S.colours = {};
  ids.forEach((id, i) => {
    const hue = (22 + i * 137.508) % 360;
    S.colours[id] = { hue, sat: 44 + (i % 3) * 7, light: 61 - (i % 2) * 6 };
  });
}
const hsl = (c, dl = 0, ds = 0, a = 1) =>
  `hsla(${c.hue.toFixed(1)}, ${Math.max(0, Math.min(100, c.sat + ds))}%, ${Math.max(0, Math.min(100, c.light + dl))}%, ${a})`;

// ---------------------------------------------------------------- world builders
function buildContinentWorld(seed) {
  const R = createRng(seed * 7919 + 13);
  const projects = [];
  let idx = 1;
  // Take 5 plugins, 4 games, 3 web projects with varied sizes (small 3-5 blocks up to large 10-14 blocks)
  const counts = [5, 4, 3];
  const sizePresets = [
    [1.75, 1.45, 1.25, 1.0, 0.9],
    [1.65, 1.35, 1.05, 0.9],
    [1.55, 1.1, 0.95],
  ];
  PROJECT_POOL.forEach((grp, gi) => {
    for (let i = 0; i < counts[gi]; i++) {
      const title = grp.names[i];
      const base = sizePresets[gi][i] ?? 1.1;
      const size = Math.max(0.85, base + (R() - 0.5) * 0.22);
      projects.push({ id: `p${idx++}`, title, path: `${grp.dir}/${title}`, size });
    }
  });
  S.projects = projects;
  assignColours(projects.map((p) => p.id));

  const assign = assignContinents(projects, { cap: 3 });
  const rawConts = [];
  for (const c of assign.continents) {
    const state = layoutContinent(null, c.members.map((id) => {
      const p = projects.find((x) => x.id === id);
      return { id, want: blocksFor(p.size) };
    }));
    const coast = continentCoast(state, { seed });
    const roads = continentRoads(state);
    rawConts.push({ id: c.id, name: c.name, state, coast, roads });
  }
  // Arrange continents with navigable sea channels: near pair (~3.4 gap) + far span (~16+ units)
  const GAP = 3.4;
  const continents = [];
  let x = 0;
  rawConts.forEach((c, i) => {
    const b = c.coast.bounds ?? { minX: 0, minY: 0, maxX: 5, maxY: 5 };
    const w = b.maxX - b.minX;
    const yShift = i === 1 ? -1.4 : i === 2 ? 1.0 : 0;
    const offset = [x - b.minX, yShift - (b.minY + b.maxY) / 2];
    continents.push({ ...c, offset });
    x += w + GAP;
  });
  return { mode: "continent", continents };
}

function buildArchipelagoWorld(seed) {
  const R = createRng(seed * 4871 + 29);
  const names = ["dsh-planet", "dsh-pulse", "dsh-tokens", "ai-smash", "knockback", "tower-def", "blog", "docs-site", "tiny-llm"];
  S.projects = names.map((title, i) => ({ id: `i${i + 1}`, title }));
  assignColours(S.projects.map((p) => p.id));

  // Place 9 islands on a relaxed grid with jitter so there are close, medium, and far sea crossings
  const islands = [];
  const cols = 3, rows = 3;
  for (let i = 0; i < names.length; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const radius = 1.05 + R() * 0.95;
    const x = col * 9.5 + (R() - 0.5) * 3.0;
    const y = (1 - row) * 7.6 + (R() - 0.5) * 2.6;
    islands.push({ id: `i${i + 1}`, title: names[i], x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, radius: Math.round(radius * 100) / 100 });
  }
  return { mode: "archipelago", islands };
}

function rebuild(mode = S.mode, seed = S.seed) {
  S.mode = mode;
  S.seed = Math.max(1, Number(seed) || 1);
  $("#seed").value = S.seed;
  $("#mode-continent").classList.toggle("active", S.mode === "continent");
  $("#mode-archipelago").classList.toggle("active", S.mode === "archipelago");
  S.world = S.mode === "archipelago" ? buildArchipelagoWorld(S.seed) : buildContinentWorld(S.seed);
  S.stations = stationsFor(S.world);
  S.world.stations = S.stations;
  S.trips = [];
  S.clock = 0;
  S.lastAction = "stations";
  fit();
  renderLegend();
  refreshSidebar();
  draw();
}

// ---------------------------------------------------------------- trip spawning
function nameOfRegion(id) {
  return S.projects.find((p) => p.id === id)?.title ?? id ?? "—";
}

function randomEndpoint(R) {
  if (S.mode === "archipelago") {
    const isl = S.world.islands[Math.floor(R() * S.world.islands.length)];
    const a = R() * Math.PI * 2;
    const r = isl.radius * (0.15 + R() * 0.45);
    return {
      end: { islandId: isl.id, x: isl.x + Math.cos(a) * r, y: isl.y + Math.sin(a) * r },
      label: isl.title,
    };
  }
  const conts = S.world.continents;
  const cont = conts[Math.floor(R() * conts.length)];
  const regIds = Object.keys(cont.state.regions);
  const regId = regIds[Math.floor(R() * regIds.length)];
  const pt = regionRoadPoint(cont, regId, R);
  return {
    end: { x: pt[0], y: pt[1], continentId: cont.id, regionId: regId },
    label: nameOfRegion(regId),
  };
}

function spawnRandomTrips(count = 10, tripSeed = null) {
  const seed = tripSeed ?? (S.seed * 1009 + (++S.tripCounter) * 97);
  const R = createRng(seed);
  const list = [];

  if (S.mode === "continent") {
    const conts = S.world.continents;
    // Guarantee a diverse mix across short local, intra-continent, and cross-continent trips
    const intents = [
      "near", "intraRegion", "sameCont", "sameContFar", "sameContFar",
      "crossNear", "crossFar", "crossFar", "any", "any",
    ];
    for (let i = 0; i < count; i++) {
      const intent = intents[i % intents.length];
      let from, to;
      if (intent === "near" || intent === "intraRegion") {
        const cont = conts[Math.floor(R() * conts.length)];
        const regs = Object.keys(cont.state.regions);
        const regId = regs[Math.floor(R() * regs.length)];
        const p1 = regionRoadPoint(cont, regId, R);
        let p2 = regionRoadPoint(cont, regId, R);
        for (let k = 0; k < 10; k++) {
          const cand = regionRoadPoint(cont, regId, R);
          const d = Math.hypot(cand[0] - p1[0], cand[1] - p1[1]);
          if (intent === "near" ? (d >= 0.6 && d <= 2.1) : (d >= 2.2 && d <= 5.5)) { p2 = cand; break; }
        }
        from = { end: { x: p1[0], y: p1[1], continentId: cont.id, regionId: regId }, label: nameOfRegion(regId) };
        to = { end: { x: p2[0], y: p2[1], continentId: cont.id, regionId: regId }, label: nameOfRegion(regId) };
      } else if (intent === "sameCont" || intent === "sameContFar") {
        // Pick largest continent for long rail/taxi trips
        const cont = intent === "sameContFar" ? conts[0] : conts[Math.floor(R() * conts.length)];
        const regs = Object.keys(cont.state.regions);
        let best = null, bestD = -1;
        for (let k = 0; k < 12; k++) {
          const r1 = regs[Math.floor(R() * regs.length)], r2 = regs[Math.floor(R() * regs.length)];
          if (r1 === r2 && regs.length > 1) continue;
          const p1 = regionRoadPoint(cont, r1, R), p2 = regionRoadPoint(cont, r2, R);
          const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
          if (intent === "sameContFar" ? d > bestD : !best) {
            bestD = d;
            best = {
              from: { end: { x: p1[0], y: p1[1], continentId: cont.id, regionId: r1 }, label: nameOfRegion(r1) },
              to: { end: { x: p2[0], y: p2[1], continentId: cont.id, regionId: r2 }, label: nameOfRegion(r2) },
            };
          }
        }
        from = best.from; to = best.to;
      } else if ((intent === "crossNear" || intent === "crossFar") && conts.length >= 2) {
        const cA = intent === "crossFar" ? conts[0] : conts[0];
        const cB = intent === "crossFar" ? conts[conts.length - 1] : conts[1];
        const rA = Object.keys(cA.state.regions)[Math.floor(R() * Object.keys(cA.state.regions).length)];
        const rB = Object.keys(cB.state.regions)[Math.floor(R() * Object.keys(cB.state.regions).length)];
        const pA = regionRoadPoint(cA, rA, R), pB = regionRoadPoint(cB, rB, R);
        from = { end: { x: pA[0], y: pA[1], continentId: cA.id, regionId: rA }, label: nameOfRegion(rA) };
        to = { end: { x: pB[0], y: pB[1], continentId: cB.id, regionId: rB }, label: nameOfRegion(rB) };
      } else {
        from = randomEndpoint(R);
        to = randomEndpoint(R);
      }
      const trip = planTrip(from.end, to.end, S.world, { rng: R, stations: S.stations });
      list.push({ id: `t${i + 1}`, trip, fromLabel: from.label, toLabel: to.label, recall: false });
    }
  } else {
    for (let i = 0; i < count; i++) {
      const from = randomEndpoint(R);
      let to = randomEndpoint(R);
      if (i === 0) {
        // Ensure at least one same-island walk trip
        const isl = S.world.islands.find((x) => x.id === from.end.islandId);
        to = { end: { islandId: isl.id, x: isl.x - (from.end.x - isl.x), y: isl.y - (from.end.y - isl.y) }, label: isl.title };
      } else if (to.end.islandId === from.end.islandId) {
        const others = S.world.islands.filter((x) => x.id !== from.end.islandId);
        const isl = others[Math.floor(R() * others.length)];
        to = { end: { islandId: isl.id, x: isl.x, y: isl.y }, label: isl.title };
      }
      const trip = planTrip(from.end, to.end, S.world, { rng: R, stations: S.stations });
      list.push({ id: `t${i + 1}`, trip, fromLabel: from.label, toLabel: to.label, recall: false });
    }
  }

  S.trips = list;
  S.clock = 0;
  S.lastAction = "trips";
  refreshSidebar();
  draw();
}

function spawnRecallTrips(count = 7, tripSeed = null) {
  const seed = tripSeed ?? (S.seed * 3571 + (++S.tripCounter) * 53);
  const R = createRng(seed);
  const list = [];

  if (S.mode === "continent") {
    // Recall scattered agents across all continents back to home base on continent 0 (first project)
    const homeCont = S.world.continents[0];
    const homeReg = Object.keys(homeCont.state.regions)[0];
    const homePt = regionRoadPoint(homeCont, homeReg);
    const homeLabel = nameOfRegion(homeReg);

    // Gather distinct origin regions across all continents
    const origins = [];
    for (const cont of S.world.continents) {
      for (const regId of Object.keys(cont.state.regions)) {
        if (cont.id === homeCont.id && regId === homeReg) continue;
        origins.push({ cont, regId });
      }
    }
    // Deterministically shuffle & pick `count` origins spanning near, same-continent, and cross-continent
    for (let i = origins.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      [origins[i], origins[j]] = [origins[j], origins[i]];
    }
    // Always include one very close recall on homeReg itself + farthest origins
    const closePt = regionRoadPoint(homeCont, homeReg, R);
    const chosen = [
      { end: { x: closePt[0], y: closePt[1], continentId: homeCont.id, regionId: homeReg }, label: homeLabel },
    ];
    for (const o of origins.slice(0, Math.max(1, count - 1))) {
      const pt = regionRoadPoint(o.cont, o.regId, R);
      chosen.push({ end: { x: pt[0], y: pt[1], continentId: o.cont.id, regionId: o.regId }, label: nameOfRegion(o.regId) });
    }
    chosen.forEach((src, i) => {
      const trip = planTrip(
        src.end,
        { x: homePt[0], y: homePt[1], continentId: homeCont.id, regionId: homeReg },
        S.world,
        { recall: true, rng: R, stations: S.stations },
      );
      list.push({ id: `r${i + 1}`, trip, fromLabel: src.label, toLabel: homeLabel, recall: true });
    });
  } else {
    const home = S.world.islands[0];
    const others = S.world.islands.slice(1, count + 1);
    others.forEach((isl, i) => {
      const trip = planTrip(
        { islandId: isl.id, x: isl.x, y: isl.y },
        { islandId: home.id, x: home.x, y: home.y },
        S.world,
        { recall: true, rng: R, stations: S.stations },
      );
      list.push({ id: `r${i + 1}`, trip, fromLabel: isl.title, toLabel: home.title, recall: true });
    });
  }

  S.trips = list;
  S.clock = 0;
  S.lastAction = "recall";
  refreshSidebar();
  draw();
}

// ---------------------------------------------------------------- canvas projection
const cv = $("#map"), ctx = cv.getContext("2d");
let view = { S: 28, ox: 0, oy: 0 };
const toScreen = (wx, wy) => [view.ox + wx * view.S, view.oy - wy * view.S];

function fit() {
  const r = cv.getBoundingClientRect();
  if (!r.width || !r.height) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (S.mode === "archipelago") {
    for (const isl of S.world.islands) {
      x0 = Math.min(x0, isl.x - isl.radius - 1.2);
      x1 = Math.max(x1, isl.x + isl.radius + 1.2);
      y0 = Math.min(y0, isl.y - isl.radius - 1.2);
      y1 = Math.max(y1, isl.y + isl.radius + 1.5);
    }
  } else {
    for (const cont of S.world.continents) {
      const b = cont.coast.bounds ?? cont.state.bounds;
      const [ox, oy] = cont.offset;
      if (!b) continue;
      x0 = Math.min(x0, b.minX + ox - 0.8);
      x1 = Math.max(x1, b.maxX + ox + 0.8);
      y0 = Math.min(y0, b.minY + oy - 0.8);
      y1 = Math.max(y1, b.maxY + oy + 1.8);
    }
  }
  if (!isFinite(x0)) { x0 = -5; x1 = 5; y0 = -5; y1 = 5; }
  const padTop = 52, padBottom = 68, padX = 28;
  const availW = Math.max(100, r.width - padX * 2);
  const availH = Math.max(100, r.height - padTop - padBottom);
  const scale = Math.max(8, Math.min(50, Math.min(availW / (x1 - x0), availH / (y1 - y0))));
  view = {
    S: scale,
    ox: r.width / 2 - ((x0 + x1) / 2) * scale,
    oy: padTop + availH / 2 + ((y0 + y1) / 2) * scale,
  };
}

// ---------------------------------------------------------------- drawing helpers
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else ctx.rect(x, y, w, h);
}

function drawSea(w, h) {
  const g = ctx.createRadialGradient(w * 0.45, h * 0.42, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
  g.addColorStop(0, "#246b87");
  g.addColorStop(1, "#13394e");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  for (let y = 20; y < h; y += 24) {
    ctx.beginPath();
    for (let x = 0; x <= w; x += 18) ctx.lineTo(x, y + Math.sin(x * 0.028 + y * 0.65) * 2.8);
    ctx.stroke();
  }
}

function pathLoops(loops, ox, oy) {
  ctx.beginPath();
  for (const l of loops) {
    l.pts.forEach(([x, y], i) => {
      const [sx, sy] = toScreen(x + ox, y + oy);
      if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
    });
    ctx.closePath();
  }
}

function drawBlock(id, x0, y0, x1, y1, gx, gy) {
  const sc = view.S;
  const [sx, sy] = toScreen(x0, y1);
  const w = (x1 - x0) * sc, h = (y1 - y0) * sc;
  const rad = Math.min(sc * 0.07, 3.5);
  if (id === null) {
    ctx.fillStyle = "#84b66c";
    roundRect(sx, sy, w, h, rad);
    ctx.fill();
    ctx.fillStyle = "#5b914d";
    for (let t = 0; t < 3; t++) {
      const tx = sx + w * (0.2 + 0.6 * hash(gx, gy, t, 1));
      const ty = sy + h * (0.2 + 0.6 * hash(gx, gy, t, 2));
      ctx.beginPath(); ctx.arc(tx, ty, sc * 0.08, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  const c = S.colours[id] ?? { hue: 200, sat: 40, light: 60 };
  const j = (hash(gx, gy, 7) - 0.5) * 6;
  ctx.fillStyle = hsl(c, j - 9, -8);
  roundRect(sx, sy, w, h, rad);
  ctx.fill();
  if (sc < 14) return;
  const g = sc * 0.055, lw = (w - g * 3) / 2, lh = (h - g * 3) / 2;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
    const r = hash(gx, gy, a, b, 11);
    const lx = sx + g + a * (lw + g), ly = sy + g + b * (lh + g);
    if (r < 0.14) { ctx.fillStyle = "rgba(122, 175, 102, 0.85)"; roundRect(lx, ly, lw, lh, 1.5); ctx.fill(); continue; }
    const shrink = 0.09 + 0.1 * hash(gx, gy, a, b, 12);
    ctx.fillStyle = hsl(c, j + 4 + 8 * (r - 0.5), 2);
    roundRect(lx + lw * shrink, ly + lh * shrink, lw * (1 - 2 * shrink), lh * (1 - 2 * shrink), 1.5);
    ctx.fill();
  }
}

function labelCell(cells) {
  let sx = 0, sy = 0;
  for (const k of cells) { const [a, b] = cellXY(k); sx += a + 0.5; sy += b + 0.5; }
  const c = [sx / cells.length, sy / cells.length];
  let best = cells[0], bd = Infinity;
  for (const k of cells) {
    const [x, y] = cellXY(k);
    const d = Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]);
    if (d < bd) { bd = d; best = k; }
  }
  const [x, y] = cellXY(best);
  return [(x + 0.5) * 0.65 + c[0] * 0.35, (y + 0.5) * 0.65 + c[1] * 0.35];
}

function drawContinentMap() {
  const sc = view.S;
  const dim = S.trips.length > 0;
  for (const cont of S.world.continents) {
    const s = cont.state, coast = cont.coast, roads = cont.roads, [ox, oy] = cont.offset;
    // Shallow water halo + beach
    pathLoops(coast.loops, ox, oy);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(130, 210, 212, 0.25)";
    ctx.lineWidth = sc * 1.05;
    ctx.stroke();
    ctx.strokeStyle = "rgba(168, 228, 224, 0.32)";
    ctx.lineWidth = sc * 0.42;
    ctx.stroke();
    ctx.fillStyle = "#e5d3a1";
    ctx.fill("evenodd");
    ctx.strokeStyle = "rgba(255, 248, 225, 0.78)";
    ctx.lineWidth = Math.max(1, sc * 0.045);
    ctx.stroke();

    // Road asphalt base
    const own = new Map([...s.parks.map((k) => [k, null]), ...Object.entries(s.cells)]);
    const rw = ROAD_WIDTH.ring;
    ctx.fillStyle = "#484d52";
    for (const k of own.keys()) {
      const [x, y] = cellXY(k);
      const [sx, sy] = toScreen(x + ox - rw, y + oy + 1 + rw);
      ctx.fillRect(sx, sy, sc * (1 + 2 * rw), sc * (1 + 2 * rw));
    }

    // Blocks
    for (const [k, id] of own) {
      const [x, y] = cellXY(k);
      const inset = DIRS.map(([dx, dy]) => {
        const b = own.get(K(x + dx, y + dy));
        if (b === undefined) return ROAD_WIDTH.street / 2;
        if (b === id && id !== null) return ROAD_WIDTH.street / 2;
        if (b === null && id === null) return 0;
        return ROAD_WIDTH.arterial / 2;
      });
      drawBlock(id, x + inset[2] + ox, y + inset[3] + oy, x + 1 - inset[0] + ox, y + 1 - inset[1] + oy, x, y);
    }

    // Arterial dashed centre lines
    ctx.strokeStyle = "rgba(243, 210, 122, 0.72)";
    ctx.lineWidth = Math.max(0.8, sc * 0.02);
    ctx.setLineDash([sc * 0.16, sc * 0.12]);
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of roads.arterials) {
      const [a, b] = toScreen(x1 + ox, y1 + oy), [c, d] = toScreen(x2 + ox, y2 + oy);
      ctx.moveTo(a, b); ctx.lineTo(c, d);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Continent title
    const b = coast.bounds;
    const [nx, ny] = toScreen((b.minX + b.maxX) / 2 + ox, b.maxY + oy + 0.55);
    ctx.font = `700 ${Math.max(12, Math.min(16, sc * 0.48))}px "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(230, 247, 248, 0.94)";
    ctx.fillText(`${cont.name}  ·  ${Object.keys(s.regions).length} 区`, nx, ny);
  }
}

function drawContinentLabels() {
  if (!S.showLabels || S.mode !== "continent") return;
  const sc = view.S;
  const dim = S.trips.length > 0;
  const stationScreenPts = S.showStations && S.stations
    ? S.stations.stations.map((st) => toScreen(st.pos[0], st.pos[1]))
    : [];

  ctx.save();
  ctx.globalAlpha = dim ? 0.72 : 0.95;
  const fs = Math.max(10.5, Math.min(13, sc * 0.36));
  ctx.font = `600 ${fs}px "Microsoft YaHei", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  for (const cont of S.world.continents) {
    const [ox, oy] = cont.offset;
    for (const [id, r] of Object.entries(cont.state.regions)) {
      const [lx, ly] = labelCell(r.cells);
      let [sx, sy] = toScreen(lx + ox, ly + oy);
      // Nudge label vertically if a station badge sits too close to its center
      const near = stationScreenPts.filter(([px, py]) => Math.abs(px - sx) < 36 && Math.abs(py - sy) < 15);
      if (near.length) {
        const avgY = near.reduce((s, p) => s + p[1], 0) / near.length;
        sy += avgY <= sy ? 14 : -14;
      }
      const title = nameOfRegion(id);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "rgba(15, 24, 28, 0.86)";
      ctx.fillStyle = "#ffffff";
      ctx.strokeText(title, sx, sy);
      ctx.fillText(title, sx, sy);
    }
  }
  ctx.restore();
}

function drawArchipelagoMap() {
  const sc = view.S;
  for (let idx = 0; idx < S.world.islands.length; idx++) {
    const isl = S.world.islands[idx];
    const [cx, cy] = toScreen(isl.x, isl.y);
    const R = isl.radius * sc;

    // Build an organic wavy contour
    const pts = [];
    const N = 32;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const w = 1 + 0.08 * Math.sin(a * 3 + idx * 1.7) + 0.05 * Math.cos(a * 5 - idx * 2.3);
      pts.push([cx + Math.cos(a) * R * w, cy - Math.sin(a) * R * w]);
    }
    const trace = (scale = 1) => {
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        const x = cx + (px - cx) * scale, y = cy + (py - cy) * scale;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.closePath();
    };

    // Shallow water
    trace(1.24);
    ctx.fillStyle = "rgba(130, 212, 214, 0.22)";
    ctx.fill();
    // Sandy beach
    trace(1.04);
    ctx.fillStyle = "#e8d6a2";
    ctx.fill();
    // Lush island interior
    const col = S.colours[isl.id] ?? { hue: 140, sat: 42, light: 54 };
    trace(0.88);
    ctx.fillStyle = hsl(col, -6, -6);
    ctx.fill();

    // Miniature central town dots
    ctx.fillStyle = hsl(col, 14, 4);
    for (let k = 0; k < 4; k++) {
      const ang = k * 1.55 + idx;
      const rr = R * 0.28;
      ctx.fillRect(cx + Math.cos(ang) * rr - sc * 0.14, cy - Math.sin(ang) * rr - sc * 0.14, sc * 0.28, sc * 0.28);
    }

    if (S.showLabels) {
      ctx.font = `600 ${Math.max(11, Math.min(13, sc * 0.42))}px "Microsoft YaHei", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(14, 34, 46, 0.85)";
      ctx.fillStyle = "#f2fbfb";
      ctx.strokeText(isl.title, cx, cy - R - 6);
      ctx.fillText(isl.title, cx, cy - R - 6);
    }
  }
}

function drawStations() {
  if (!S.showStations || !S.stations) return;
  const sc = view.S;
  // Draw smaller stops first, major hubs on top
  const order = ["motorcycleStop", "taxiStand", "lightRailStation", "pier", "helipad", "highSpeedRailStation", "airport"];
  for (const kind of order) {
    const meta = STATION_META[kind];
    for (const st of S.stations.byKind[kind] ?? []) {
      const [sx, sy] = toScreen(st.pos[0], st.pos[1]);
      const [ax, ay] = toScreen(st.access[0], st.access[1]);

      // Short connector/dock for coastal stations (pier, airport)
      if (kind === "pier" || kind === "airport") {
        ctx.save();
        ctx.strokeStyle = kind === "pier" ? "#c29b61" : "#646c73";
        ctx.lineWidth = kind === "pier" ? Math.max(3, sc * 0.14) : Math.max(4, sc * 0.22);
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(sx, sy); ctx.stroke();
        ctx.restore();
      }

      // Airport runway strip
      if (kind === "airport") {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-(st.heading ?? 0));
        const rw = Math.max(22, sc * 1.15), rh = Math.max(8, sc * 0.34);
        ctx.fillStyle = "#363c42";
        roundRect(-rw / 2, -rh / 2, rw, rh, 3);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(-rw * 0.38, 0); ctx.lineTo(rw * 0.38, 0); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Icon badge
      const radius = kind === "airport" ? 10.5
        : kind === "highSpeedRailStation" ? 9.2
        : kind === "helipad" || kind === "pier" ? 8.2
        : kind === "lightRailStation" ? 7.6
        : 5.8;

      ctx.save();
      ctx.fillStyle = meta.color;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.8;
      ctx.shadowColor = "rgba(0,0,0,0.38)";
      ctx.shadowBlur = 4;

      if (kind === "highSpeedRailStation") {
        // Diamond hub
        ctx.beginPath();
        ctx.moveTo(sx, sy - radius - 1.5);
        ctx.lineTo(sx + radius + 1.5, sy);
        ctx.lineTo(sx, sy + radius + 1.5);
        ctx.lineTo(sx - radius - 1.5, sy);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (kind === "lightRailStation") {
        // Rounded square
        roundRect(sx - radius, sy - radius, radius * 2, radius * 2, 4);
        ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }

      ctx.shadowBlur = 0;
      ctx.fillStyle = meta.dark ? "#1b2422" : "#ffffff";
      ctx.font = `700 ${Math.round(radius * 1.18)}px "Microsoft YaHei", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(meta.short, sx, sy + 0.5);
      ctx.restore();
    }
  }
}

function drawTrips() {
  if (!S.trips.length) return;

  // 1. Draw route polylines
  if (S.showPaths) {
    for (const item of S.trips) {
      const { trip } = item;
      for (const leg of trip.legs) {
        const spec = TRAVEL_MODES[leg.mode] ?? TRAVEL_MODES.walk;
        const pts = leg.polyline.map(([x, y]) => toScreen(x, y));
        if (pts.length < 2) continue;

        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        const drawPath = () => {
          ctx.beginPath();
          pts.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
          ctx.stroke();
        };

        // Dark outline casing for contrast on both land and sea
        ctx.strokeStyle = "rgba(10, 22, 30, 0.55)";
        ctx.lineWidth = leg.surface === "rail" ? 6.5 : leg.surface === "air" ? 4.8 : 5;
        if (leg.mode === "walk" || leg.mode === "run") ctx.lineWidth = 3.5;
        drawPath();

        // Mode-colored core stroke
        ctx.strokeStyle = spec.color;
        if (leg.mode === "walk" || leg.mode === "run") {
          ctx.lineWidth = 2.2;
          ctx.setLineDash([4, 4]);
        } else if (leg.mode === "ferry") {
          ctx.lineWidth = 3.2;
          ctx.setLineDash([8, 5]);
        } else if (leg.mode === "helicopter") {
          ctx.lineWidth = 2.8;
          ctx.setLineDash([6, 4]);
        } else if (leg.mode === "plane") {
          ctx.lineWidth = 3.2;
          ctx.setLineDash([12, 5]);
        } else if (leg.surface === "rail") {
          ctx.lineWidth = 4.2;
        } else {
          ctx.lineWidth = 3.2;
        }
        drawPath();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Origin & destination markers
      const [fx, fy] = toScreen(trip.from.pos[0], trip.from.pos[1]);
      const [tx, ty] = toScreen(trip.to.pos[0], trip.to.pos[1]);
      ctx.save();
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#18282f";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(fx, fy, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.strokeStyle = item.recall ? "#ff4d8d" : "#ffe082";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(tx, ty, item.recall ? 7.5 : 5.5, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  // 2. Draw moving travelers on top
  for (const item of S.trips) {
    const { trip } = item;
    const dur = Math.max(0.5, trip.duration);
    // Loop cleanly during live playback, or clamp when paused at explicit snapshot time
    const localT = S.playing ? (S.clock % (dur + 1.2)) : Math.min(S.clock, dur);
    const sample = sampleTripAt(trip, localT);
    const spec = TRAVEL_MODES[sample.mode] ?? TRAVEL_MODES.walk;
    const [sx, sy] = toScreen(sample.pos[0], sample.pos[1]);

    ctx.save();
    // Outer pulse ring (stronger on recall)
    const pulseR = item.recall ? 12 + Math.sin(S.clock * 7) * 2.5 : 10;
    ctx.fillStyle = item.recall ? "rgba(255, 77, 141, 0.28)" : "rgba(255, 255, 255, 0.22)";
    ctx.beginPath(); ctx.arc(sx, sy, pulseR, 0, Math.PI * 2); ctx.fill();

    // Directional chevron / dot
    ctx.translate(sx, sy);
    ctx.rotate(-sample.heading);
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-5.5, -5.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-5.5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Compact tag for recall trips showing mode + total compressed duration
    if (item.recall && !sample.done) {
      ctx.save();
      const tag = `${TRAVEL_MODES[trip.mode].label} ${trip.duration.toFixed(1)}s`;
      ctx.font = `700 10.5px "Microsoft YaHei", system-ui, sans-serif`;
      const tw = ctx.measureText(tag).width + 10;
      const bx = sx - tw / 2, by = sy - 24;
      ctx.fillStyle = "rgba(18, 24, 34, 0.86)";
      ctx.strokeStyle = spec.color;
      ctx.lineWidth = 1.2;
      roundRect(bx, by, tw, 17, 4);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, sx, by + 8.8);
      ctx.restore();
    }
  }
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  if (!r.width || !r.height) return;
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fit();
  drawSea(r.width, r.height);
  if (S.mode === "archipelago") drawArchipelagoMap();
  else drawContinentMap();
  drawStations();
  drawContinentLabels();
  drawTrips();
  updateHud();
}

// ---------------------------------------------------------------- UI updates
function renderLegend() {
  const modeItems = Object.values(TRAVEL_MODES)
    .filter((m) => S.mode === "continent" || ["walk", "run", "ferry", "helicopter", "plane"].includes(m.id))
    .map((m) => `<span class="lg-item"><i class="lg-line" style="background:${m.color}"></i>${m.label}</span>`)
    .join("");
  const stationItems = STATION_KINDS
    .filter((k) => S.mode === "continent" || ["pier", "helipad", "airport"].includes(k))
    .map((k) => {
      const meta = STATION_META[k];
      return `<span class="lg-item"><i class="lg-badge${meta.dark ? " dark" : ""}" style="background:${meta.color}">${meta.short}</i>${meta.label}</span>`;
    })
    .join("");
  $("#legend").innerHTML = `<div class="lg-row"><span class="lg-title">站点</span>${stationItems}</div><div class="lg-row"><span class="lg-title">方式</span>${modeItems}</div>`;
}

function updateHud() {
  $("#hud-world").textContent = S.mode === "archipelago"
    ? `群岛模式 · ${S.world.islands.length} 座岛`
    : `大陆模式 · ${S.world.continents.length} 块大陆`;
  const badge = $("#hud-mode-badge");
  if (!S.trips.length) {
    badge.textContent = "站点分布";
    badge.className = "badge normal";
  } else if (S.lastAction === "recall") {
    const maxDur = Math.max(...S.trips.map((x) => x.trip.duration));
    badge.textContent = `召回中 · ${S.trips.length} 趟（最长 ${maxDur.toFixed(1)}s ≤ ${TRAVEL_LIMITS.maxRecallDuration}s）`;
    badge.className = "badge recall";
  } else {
    const modes = new Set(S.trips.map((x) => x.trip.mode));
    badge.textContent = `随机出行 · ${S.trips.length} 趟 · ${modes.size} 种方式`;
    badge.className = "badge normal";
  }
  $("#hud-clock").textContent = `t = ${S.clock.toFixed(1)}s`;
}

function refreshSidebar() {
  // Station summary
  const total = S.stations?.stations.length ?? 0;
  $("#station-total").textContent = `${total} 处`;
  $("#station-stats").innerHTML = STATION_KINDS
    .filter((k) => S.mode === "continent" || ["pier", "helipad", "airport"].includes(k))
    .map((k) => {
      const meta = STATION_META[k];
      const n = S.stations?.byKind[k]?.length ?? 0;
      return `<div class="st-row"><span><i class="lg-badge${meta.dark ? " dark" : ""}" style="background:${meta.color};width:15px;height:15px;font-size:9px">${meta.short}</i>${meta.label}</span><b>${n}</b></div>`;
    }).join("");

  // Trips list
  $("#trip-count").textContent = `${S.trips.length} 趟`;
  if (!S.trips.length) {
    $("#trips").innerHTML = `<div class="empty">点击「随机出行 10 次」或「召回」查看动画</div>`;
  } else {
    $("#trips").innerHTML = S.trips.map((item) => {
      const { trip } = item;
      const spec = TRAVEL_MODES[trip.mode];
      const legText = trip.legs.map((l) => `${TRAVEL_MODES[l.mode].label}(${l.duration.toFixed(1)}s)`).join(" → ");
      const dur = Math.max(0.5, trip.duration);
      const localT = S.playing ? (S.clock % (dur + 1.2)) : Math.min(S.clock, dur);
      const pct = Math.min(100, Math.round((localT / dur) * 100));
      return `<div class="trip-card${item.recall ? " recall" : ""}">
        <div class="trip-top">
          <span class="trip-mode"><i class="lg-dot" style="background:${spec.color};border-color:#fff"></i>${spec.label}${item.recall ? " · 召回" : ""}</span>
          <span class="trip-dur${item.recall ? " fast" : ""}">${trip.duration.toFixed(1)}s</span>
        </div>
        <div class="trip-route"><span>${item.fromLabel} → ${item.toLabel}</span><span>${trip.distance.toFixed(1)} 格</span></div>
        <div class="trip-legs">${legText}</div>
        <div class="prog"><i style="width:${pct}%;background:${spec.color}"></i></div>
      </div>`;
    }).join("");
  }
  $("#btn-play").textContent = S.playing ? "⏸ 暂停" : "▶ 播放";
  $("#speed-val").textContent = `${S.speed.toFixed(1)}×`;
}

// ---------------------------------------------------------------- animation loop
let lastFrame = performance.now();
let uiAcc = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (S.playing && S.trips.length) {
    S.clock += dt * S.speed;
    draw();
    uiAcc += dt;
    if (uiAcc > 0.25) {
      uiAcc = 0;
      refreshSidebar();
    }
  }
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- events
$("#mode-continent").onclick = () => rebuild("continent", S.seed);
$("#mode-archipelago").onclick = () => rebuild("archipelago", S.seed);
$("#rebuild").onclick = () => rebuild(S.mode, Number($("#seed").value) || 1);
$("#btn-random10").onclick = () => { S.playing = true; spawnRandomTrips(10); };
$("#btn-recall").onclick = () => { S.playing = true; spawnRecallTrips(7); };
$("#btn-clear").onclick = () => { S.trips = []; S.clock = 0; S.lastAction = "stations"; refreshSidebar(); draw(); };
$("#btn-play").onclick = () => { S.playing = !S.playing; refreshSidebar(); draw(); };
$("#speed").oninput = () => { S.speed = Number($("#speed").value) || 1; refreshSidebar(); };
$("#show-stations").onchange = () => { S.showStations = $("#show-stations").checked; draw(); };
$("#show-paths").onchange = () => { S.showPaths = $("#show-paths").checked; draw(); };
$("#show-labels").onchange = () => { S.showLabels = $("#show-labels").checked; draw(); };
window.addEventListener("resize", () => draw());

// ---------------------------------------------------------------- debug hook & boot
window.__travel = {
  state: S,
  rebuild,
  spawnRandomTrips,
  spawnRecallTrips,
  setTime(t) { S.clock = Number(t) || 0; refreshSidebar(); draw(); },
  pause() { S.playing = false; refreshSidebar(); draw(); },
  resume() { S.playing = true; refreshSidebar(); },
  check() {
    return {
      mode: S.mode,
      stations: S.stations?.stations.length ?? 0,
      trips: S.trips.length,
      tripModes: [...new Set(S.trips.map((x) => x.trip.mode))],
      maxDuration: S.trips.length ? Math.max(...S.trips.map((x) => x.trip.duration)) : 0,
      allRecallFast: S.trips.filter((x) => x.recall).every((x) => x.trip.legs.every((l) => TRAVEL_MODES[l.mode].fast)),
    };
  },
};

const initMode = q.get("mode") === "archipelago" ? "archipelago" : "continent";
const initSeed = Number(q.get("seed")) || 7;
rebuild(initMode, initSeed);

const action = q.get("action");
if (action === "trips") spawnRandomTrips(10, initSeed * 1009 + 97);
else if (action === "recall") spawnRecallTrips(7, initSeed * 3571 + 53);

if (q.has("t")) S.clock = Number(q.get("t")) || 0;
if (q.get("pause") === "1") S.playing = false;
refreshSidebar();
draw();
requestAnimationFrame(loop);

// 蒸汽工坊: the street kit (steam-kit.js) and the Victorian town houses (steam-terrace.js) side by side,
// each with a 36 mm stand-in person and its lot outlined in red; then a street put together from them
// (a brick street with a tram line, a row of town houses, the factory and warehouse across the road,
// the tram stop on the corner, the foundry and the gas holder further on, an iron bridge over a canal).
//   ?view=all|kit|homes|street  ?pal=0..3  ?night=1  ?snow=1  ?far=1 (the overview models)
// (one live canvas, a scissored viewport per cell, a cell per task: a headless browser hands back a
// stale picture from toDataURL of a WebGL canvas, and a software GPU drops the context on a long frame)
import {
  Box3, Color, DirectionalLight, Group, Matrix4, Mesh, OrthographicCamera, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { FILLERS } from "../src/scene/fillers.js";
import { MAT, PAVINGS, mergeParts } from "../src/scene/geo.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { STEAM_KIT_GUIDE, STEAM_KIT_IDS } from "../src/scene/steam-kit.js";
import { terraceKind } from "../src/scene/steam-terrace.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

const KIND_NAMES = ["双凸窗", "两层凸窗", "哥特山墙"];
const q = new URLSearchParams(location.search);
const view = ["all", "kit", "homes", "street"].includes(q.get("view")) ? q.get("view") : "all";
const night = q.get("night") === "1", far = q.get("far") === "1", snow = q.get("snow") === "1";
const palI = Math.abs(Number(q.get("pal") ?? 0)) % PALETTES.steampunk.length;
const pal = { ...PALETTES.steampunk[palI] };
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const palSel = document.getElementById("pal");
for (const [i, p] of PALETTES.steampunk.entries()) palSel.add(new Option(p.name, i, false, i === palI));
document.getElementById("view").value = view;
for (const id of ["night", "far", "snow"]) document.getElementById(id).checked = q.get(id) === "1";
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("view").onchange = (e) => go("view", e.target.value);
for (const id of ["night", "far", "snow"]) document.getElementById(id).onchange = (e) => go(id, e.target.checked ? 1 : 0);

const S = makeScale();
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const count = (list) => list.reduce((n, g) => n + tri(g), 0);

// ---------------------------------------------------------------- the cells and the one canvas
const kitCells = [...STEAM_KIT_IDS.map((id) => ({ filler: id, variant: 0 })), { filler: "airship-mast", variant: 2 }];
const homeCells = [0, 1, 2].flatMap((kind) => [1, 2, 3, 4].map((floors) => ({ kind, floors })));
// (?only=tram-stop[&variant=1] or ?only=home&kind=2&floors=3: one, big, to look at the details)
const only = q.get("only");
const single = only === "home" ? [{ kind: Number(q.get("kind") ?? 0) % 3, floors: Math.min(4, Math.max(1, Number(q.get("floors") ?? 2))) }]
  : only ? [{ filler: only, variant: Number(q.get("variant") ?? 0) }] : null;
const cells = single ?? (view === "kit" ? kitCells : view === "homes" ? homeCells : view === "street" ? [] : [...kitCells, ...homeCells]);
const withStreet = !single && (view === "all" || view === "street");
const cols = single ? 1 : 4, rows = Math.ceil(cells.length / cols);
const CW = single ? 1400 : 420, CH = single ? 900 : 520, CAP = 64, SW = single ? CW : cols * CW, SH = view === "street" ? 1000 : 900;
const canvasH = rows * CH + (withStreet ? SH : 0);
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(SW, canvasH, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
renderer.setScissorTest(true);
const sheet = document.getElementById("grid");
sheet.style.setProperty("--cols", cols);
sheet.style.setProperty("--ratio", `${CW} / ${CH}`);
sheet.style.setProperty("--sratio", `${SW} / ${SH}`);
sheet.prepend(renderer.domElement);

const scene = new Scene();
const bg = night ? 0x1c2030 : 0xe6e0d4;
scene.background = new Color(bg);
const uniforms = worldUniforms(createLookUniforms());
uniforms.uHazeK.value = 0;
uniforms.uNightK.value = night ? 1 : 0;
if (night) uniforms.uLight.value.setRGB(0.31, 0.36, 0.53);
const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms), outline = outlineMaterial(uniforms);
glass.uniforms.uNight.value = uniforms.uNightK.value;
const sun = new DirectionalLight(0xffffff, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.00018;
const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: night ? 0.3 : 0.17 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.00025;
ground.receiveShadow = true;
scene.add(sun, sun.target, ground);

/** A stand-in person S.person (36 mm) tall: legs, body, head, in the maid's indigo. */
function person(kit, tint = 0x4b5bb0) {
  const h = S.person;
  for (const s of [-1, 1]) kit.cyl(h * 0.045, h * 0.05, h * 0.42, { x: s * h * 0.06, y: h * 0.21 }, 0x3a3f66, 6);
  kit.cyl(h * 0.1, h * 0.15, h * 0.33, { y: h * 0.58 }, tint, 8);
  kit.part(new SphereGeometry(h * 0.14, 10, 6).translate(0, h * 0.86, 0), 0xf3d6c4);
}

/** The lot as a thin red outline on the ground. */
function lotLines(kit, w, d) {
  const t = 0.0007, c = 0xd0503a;
  for (const s of [-1, 1]) {
    kit.box(w, 0.0003, t, { y: 0.0002, z: s * d / 2 }, c, MAT.plain, null, { hull: false });
    kit.box(t, 0.0003, d, { x: s * w / 2, y: 0.0002 }, c, MAT.plain, null, { hull: false });
  }
}

/** Smoke where the engine puts it: a few grey puffs rising off each chimney point (island units). */
function puffs(kit, pts, r = 0.0026) {
  for (const [x, y, z] of pts) for (const [dx, dy, k] of [[0, 0.003, 0.8], [0.002, 0.009, 1.1], [0.005, 0.016, 1.45]]) {
    kit.part(new SphereGeometry(r * k, 8, 6).translate(x + dx, y + dy, z), night ? 0x8a8f9c : 0xd8d5d0, MAT.plain, null, { hull: false });
  }
}

/** A kit building into `kit` (k × its millimetres); its smoke points go into `smoke` (island units). */
function filler(kit, id, { variant = 0, k = 1, low = far, smoke = null } = {}) {
  const f = FILLERS.steampunk.find((x) => x.id === id);
  if (!f) return null;
  const sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
  (low ? f.buildLow : f.build)(workHelpers(
    (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo.applyMatrix4(sc), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) }),
    (geo, hex, lit = 1) => kit.glassGeo(geo.applyMatrix4(sc), {}, hex, lit),
    (x, y, z) => smoke?.push([x * 0.001 * k, y * 0.001 * k, z * 0.001 * k]), 1,
  ), { pal, rnd: mulberry32(3 + variant), snow, level: 6, variant, low });
  return f;
}

/** A town house into `kit`: { info, lot }. */
function home(kit, kind, floors, variant = kind, low = far) {
  const lot = homeSize(S, "steampunk", floors, "steampunk");
  const h = { floors, pal, rnd: mulberry32(7 + variant), w: lot.w, d: lot.d, snow, look: "steampunk", variant };
  let info;
  if (low) {
    info = HOUSE_STYLES.steampunk(makeKit({ toon: [], glass: [] }), S, h);
    LOW_HOMES.steampunk(kit, S, { w: lot.w, d: lot.d, floors, snow, variant }, pal, info.top);
  } else info = HOUSE_STYLES.steampunk(kit, S, h);
  return { info, lot };
}

function draw(out, [vx, vy, vw, vh], cam) {
  const group = new Group();
  for (const [list, mat] of [[out.toon, toon], [out.glass, glass]]) {
    const geo = mergeParts(list);
    if (!geo) continue;
    if (mat === toon) geo.setAttribute("aLocal", geo.attributes.position);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = mat === toon;
    group.add(mesh);
  }
  if (out.hull?.length) {
    const geo = mergeParts(out.hull);
    if (geo) group.add(new Mesh(geo, outline));
  }
  scene.add(group);
  renderer.setViewport(vx, vy, vw, vh);
  renderer.setScissor(vx, vy, vw, vh);
  cam(group, vw, vh);
  scene.remove(group);
  group.traverse((o) => o.isMesh && o.geometry.dispose());
}

/** An orthographic three-quarter view fitted to what is in the group (the caption strip kept clear). */
function fit(group, w, h) {
  const camera = new OrthographicCamera();
  const box = new Box3().setFromObject(group), center = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
  const R = Math.max(size.x, size.y, size.z);
  camera.position.copy(center).add(new Vector3(0.62, 0.42, 1).normalize().multiplyScalar(R * 3 + 0.2));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const ext = new Box3(), v = new Vector3(), m = new Matrix4();
  group.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) ext.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m));
  });
  const s = ext.getSize(new Vector3()), mid = ext.getCenter(new Vector3());
  const hh = h - CAP, halfH = Math.max(s.y, (s.x * hh) / w, 0.001) * 0.53, halfW = (halfH * w) / hh, k = CAP / hh;
  Object.assign(camera, { left: mid.x - halfW, right: mid.x + halfW, top: mid.y + halfH, bottom: mid.y - halfH * (1 + 2 * k), near: 0.001, far: R * 8 + 2 });
  camera.updateProjectionMatrix();
  sun.position.copy(center).add(new Vector3(-0.5, 0.9, 0.6).multiplyScalar(R + 0.3));
  sun.target.position.copy(center);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.01, far: R * 4 + 1 });
  sun.shadow.camera.updateProjectionMatrix();
  ground.scale.setScalar(R * 6 + 0.3);
  ground.position.set(center.x, -0.00025, center.z);
  renderer.render(scene, camera);
}

function caption(fig, title, line) {
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = title;
  small.textContent = line;
  cap.append(b, small);
  fig.append(cap);
}

// ---------------------------------------------------------------- the cells
for (const [i, c] of cells.entries()) {
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out), smoke = [];
  const fig = document.createElement("figure");
  let title, line, w, d, door = null;
  if (c.filler) {
    const f = filler(kit, c.filler, { variant: c.variant, smoke });
    kit.flush();
    // (the counts: the near model with its outlines apart, and the overview model)
    const near = { toon: [], glass: [], hull: [] }, low = { toon: [], glass: [] };
    const nk = makeKit(near), lk = makeKit(low);
    filler(nk, c.filler, { variant: c.variant, low: false });
    filler(lk, c.filler, { variant: c.variant, low: true });
    nk.flush(); lk.flush();
    title = `${FILLER_NAMES[f.id] ?? f.id} · ${f.id}${c.variant ? ` · 变体 ${c.variant}` : ""}`;
    w = f.w / 1000; d = f.d / 1000;
    line = `Lv.${f.minLevel} · ${f.w}×${f.d}×${f.h} mm · 近景 ${count(near.toon) + count(near.glass)} 三角（+描边 ${count(near.hull)}）· 远景 ${count(low.toon) + count(low.glass)}${f.templateOnly ? " · 只给模板用" : ""}`;
  } else {
    // (even storeys show the mirrored house: its bay on the other side)
    const variant = c.kind + 3 * (c.floors % 2 === 0 ? 1 : 0);
    const r = home(kit, c.kind, c.floors, variant);
    kit.flush();
    if (r.info.chimney && !far) smoke.push(r.info.chimney);
    const near = { toon: [], glass: [], hull: [] }, nk = makeKit(near);
    home(nk, c.kind, c.floors, variant, false); nk.flush();
    const low = { toon: [], glass: [] }, lk = makeKit(low);
    home(lk, c.kind, c.floors, variant, true); lk.flush();
    w = r.lot.w; d = r.lot.d; door = r.info.door;
    title = `维多利亚联排 · ${KIND_NAMES[c.kind]} · ${c.floors} 层`;
    line = `占地 ${(w * 1000).toFixed(0)}×${(d * 1000).toFixed(0)} · 高 ${(r.info.top * 1000).toFixed(0)} mm · 门 ${(door.w * 1000).toFixed(0)}×${(door.h * 1000).toFixed(0)} · 近景 ${count(near.toon) + count(near.glass)}（+描边 ${count(near.hull)}）· 远景 ${count(low.toon) + count(low.glass)}`;
  }
  const ex = { toon: [], glass: [], hull: [] }, ek = makeKit(ex);
  lotLines(ek, w, d);
  if (!far) puffs(ek, smoke);
  ek.flush();
  // (the person: at the house's door, or at the kit building's front corner on the street side)
  person(ek);
  if (door) ek.flush(door.w / 2 + 0.009, 0, d / 2 + 0.011);
  else ek.flush(w / 2 + 0.01, 0, d / 2 + 0.008);
  out.toon.push(...ex.toon);
  out.glass.push(...ex.glass);
  if (out.hull) out.hull.push(...ex.hull);
  const col = i % cols, row = Math.floor(i / cols);
  draw(out, [col * CW, canvasH - (row + 1) * CH, CW, CH], fit);
  caption(fig, title, line);
  sheet.append(fig);
  await new Promise((res) => setTimeout(res, 40));
}
for (let i = cells.length; i < rows * cols; i++) {
  const fig = document.createElement("figure");
  fig.className = "empty";
  sheet.append(fig);
}

// ---------------------------------------------------------------- the street demo
if (withStreet) {
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out), smoke = [];
  const mm = 0.001, pav = PAVINGS.steampunk;
  // (the kit is at the people's scale: the street is a carriageway with a tram line and two pavements)
  const kerbN = -30, kerbS = 30, backN = -56, backS = 56, TS = STEAM_KIT_GUIDE.tramStop, CB = STEAM_KIT_GUIDE.canalBridge;
  // the town houses along the north pavement, facing the street
  const row = [[2, 0], [3, 1], [2, 2], [4, 3], [3, 4], [2, 5]];
  const lots = row.map(([floors]) => homeSize(S, "steampunk", floors, "steampunk"));
  const gap = 0.003, rowW = lots.reduce((n, l) => n + l.w, 0) + gap * (row.length - 1);
  let x = -rowW / 2 - 0.04;
  const doors = [];
  for (const [i, [floors, variant]] of row.entries()) {
    const lot = lots[i], cx = x + lot.w / 2, cz = backN * mm - lot.d / 2;
    const { info } = home(kit, terraceKind(variant).kind, floors, variant);
    kit.flush(cx, 0, cz, 0);
    if (info.chimney && !far) smoke.push([cx + info.chimney[0], info.chimney[1], cz + info.chimney[2]]);
    doors.push([cx, cz + lot.d / 2 + 0.01]);
    x += lot.w + gap;
  }
  const north = [-rowW / 2 - 0.04, x - gap];
  // across the road (facing north): the tram stop on the corner, the mill, the warehouse, then set
  // back the foundry and the gas holder
  const south = [["tram-stop", 0], ["brick-factory", 0], ["brick-warehouse", 0], ["foundry", 40], ["gasometer", 60]];
  let sx = north[1] + 0.01;
  const placed = [];
  for (const [id, back] of south) {
    const f = FILLERS.steampunk.find((e) => e.id === id), w = f.w * mm, d = f.d * mm;
    const cx = sx - w / 2;
    const cz = id === "tram-stop" ? (kerbS + TS.kerbZ) * mm : backS * mm + d / 2 + back * mm;
    const sub = [];
    filler(kit, id, { variant: placed.length, smoke: sub });
    kit.flush(cx, 0, cz, Math.PI);
    for (const [px, py, pz] of sub) smoke.push([cx - px, py, cz - pz]);
    placed.push({ id, cx, cz, w, d });
    sx -= w + 0.024;
  }
  const west = Math.min(north[0], sx), east = Math.max(north[1], placed[0].cx + placed[0].w / 2);
  // the canal across the east end, the iron bridge over it carrying a lane of the street
  const xc = east + 0.03 + CB.rampEnd * mm, half = CB.clear * mm, zr = [-0.42, 0.42];
  const bridge = [];
  filler(kit, "canal-bridge", { variant: 1, smoke: bridge });
  kit.flush(xc, 0, 0, 0);
  const g = makeKit(out), dark = night ? 0.55 : 1;
  const shade = (hex) => new Color(hex).multiplyScalar(dark).getHex();
  const plain = { hull: false };
  const streetEnd = xc - CB.rampEnd * mm, x0 = west - 0.06, x1 = xc + CB.rampEnd * mm + 0.1;
  // the ground: cinder by the works, grass elsewhere, cut by the canal
  for (const [a, b] of [[x0 - 0.1, xc - half - 0.003], [xc + half + 0.003, x1 + 0.1]]) {
    g.box(b - a, 0.002, zr[1] - zr[0], { x: (a + b) / 2, y: -0.0011, z: (zr[0] + zr[1]) / 2 }, shade(0x8f9b6d), MAT.plain, null, plain);
  }
  g.box(east - west + 0.02, 0.0004, 0.15, { x: (east + west) / 2, y: 0.0001, z: backS * mm + 0.075 }, shade(0x6c635b), MAT.plain, null, plain);
  // the brick street with its kerbs and flagged pavements, the tram track by the south kerb
  const brickUv = (px, py, pz) => [(px + pz) * 1.2, pz * 1.2];
  for (const [a, b] of [[x0, streetEnd], [xc + CB.rampEnd * mm, x1]]) {
    const L = b - a, cx = (a + b) / 2;
    g.box(L, 0.0016, (kerbS - kerbN) * mm, { x: cx, y: -0.0008 + 0.0003, z: 0 }, shade(pav.a), MAT.stone, brickUv, plain);
    for (const [z0, z1] of [[backN, kerbN], [kerbS, backS]]) g.box(L, 0.0022, (z1 - z0) * mm, { x: cx, y: 0.0001, z: (z0 + z1) / 2 * mm }, shade(0xb7afa2), MAT.stone, (px, py, pz) => [(px + pz) * 0.6, pz * 0.6], plain);
    for (const z of [kerbN, kerbS]) g.box(L, 0.0024, 0.0018, { x: cx, y: 0.0002, z: z * mm }, shade(0x8e877c), MAT.plain, null, plain);
  }
  for (const z of TS.railZ.map((r) => kerbS + TS.kerbZ - r)) g.box(streetEnd - x0, 0.0006, 0.0013, { x: (x0 + streetEnd) / 2, y: 0.0007, z: z * mm }, shade(0xaeb2b6), MAT.plain, null, plain);
  // the canal: stone quays and dark water
  g.box(half * 2, 0.002, zr[1] - zr[0], { x: xc, y: -0.0045, z: 0 }, shade(0x2f5560), MAT.plain, null, plain);
  for (const s of [-1, 1]) g.box(0.003, 0.006, zr[1] - zr[0], { x: xc + s * (half + 0.0015), y: -0.003, z: 0 }, shade(0x9d968a), MAT.stone, null, plain);
  // gas lamps (people's size) along both kerbs
  for (let lx = x0 + 0.05; lx < streetEnd - 0.02; lx += 0.13) for (const z of [kerbN - 2.5, kerbS + 2.5]) {
    const H = S.lamp, lz = z * mm;
    if (placed.some((p) => p.id === "tram-stop" && Math.abs(lx - p.cx) < p.w / 2 + 0.006) && z > 0) continue;
    g.cyl(0.0007, 0.0009, H - 0.006, { x: lx, y: (H - 0.006) / 2, z: lz }, 0x34383d, 6, MAT.plain, null, plain);
    g.glow(0.004, 0.0055, 0.004, { x: lx, y: H - 0.0035, z: lz }, 0xf7d58c, 2);
    g.cyl(0.0004, 0.0032, 0.0022, { x: lx, y: H - 0.0003, z: lz }, 0x34383d, 6, MAT.plain, null, plain);
  }
  g.flush();
  // people: at a door, waiting at the stop, on the pavements
  const pk = makeKit(out);
  const stop = placed.find((p) => p.id === "tram-stop");
  for (const [px, pz, tint] of [[doors[1][0] + 0.022, doors[1][1], 0x4b5bb0], [stop.cx + 0.008, (kerbS + 10) * mm, 0xa8452f], [stop.cx - 0.024, (kerbS + 14) * mm, 0x3d6e7a], [north[0] + 0.2, (kerbN - 9) * mm, 0x6a4b8a], [placed[2].cx, (kerbS + 10) * mm, 0x4b5bb0]]) {
    person(pk, tint);
    pk.flush(px, 0, pz);
  }
  if (!far) puffs(pk, smoke, 0.0032);
  pk.flush();
  const total = count(out.toon) + count(out.glass) + count(out.hull ?? []);
  draw(out, [0, 0, SW, SH], (group, w, h) => {
    // (from over the canal at the east end, looking down the street: both rows of fronts, the works
    // and the gas holder further off)
    const box = new Box3().setFromObject(group), span = Math.max(box.max.x - box.min.x, 0.4);
    const target = new Vector3(xc - span * 0.4, 0, 0.02);
    const camera = new PerspectiveCamera(32, w / h, 0.01, 20);
    camera.position.set(xc + span * 0.6, span * 0.55, span * 0.3);
    camera.lookAt(target);
    sun.position.set(target.x - 0.6, 1.3, target.z + 0.8);
    sun.target.position.copy(target);
    Object.assign(sun.shadow.camera, { left: -span * 0.75, right: span * 0.75, top: span * 0.75, bottom: -span * 0.75, near: 0.05, far: 4 });
    sun.shadow.camera.updateProjectionMatrix();
    ground.scale.setScalar(span * 4);
    ground.position.set(target.x, -0.0024, 0);
    renderer.render(scene, camera);
  });
  const fig = document.createElement("figure");
  fig.className = "street";
  caption(fig, "街区拼接演示", `砖铺街道与电车轨 · ${row.length} 座维多利亚联排 · 电车站、红砖工厂、砖砌仓库、铸造厂、储气柜 · 运河铁桥 · 小人 36 mm · ${far ? "远景" : "近景"}共 ${Math.round(total)} 三角`);
  sheet.append(fig);
}
document.querySelector("main").dataset.ready = "true";

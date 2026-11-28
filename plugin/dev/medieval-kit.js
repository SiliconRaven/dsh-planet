// The medieval kit side by side (scene/medieval-kit.js and the town houses of scene/medieval.js): every
// building of the kit in its variants, the three house kinds at their storeys, each with a 36 mm person
// for scale and its lot outlined on the ground. ?pal=0..3  ?night=1  ?snow=1  ?far=1 (the overview models)
// ?only=cathedral[&v=1] (one, big)  ?house=gable&floors=3 (one house, big)
// ?view=town: castle-wall, castle-tower and castle-gate put together into a ring with corners, the keep,
// the cathedral, the guildhall and the well inside it, houses along the street from the gate.
// (one live canvas, a scissored viewport per cell, a cell per task: a headless browser hands back a
// stale picture from toDataURL of a WebGL canvas, and a software GPU drops the context on a long frame)
import {
  Box3, Color, DirectionalLight, Group, Matrix4, Mesh, OrthographicCamera, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { FILLERS } from "../src/scene/fillers.js";
import { MAT, mergeParts } from "../src/scene/geo.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { GATE, MEDIEVAL_KIT, WALL } from "../src/scene/medieval-kit.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

const q = new URLSearchParams(location.search);
const view = q.get("view") === "town" ? "town" : "kit";
const night = q.get("night") === "1", far = q.get("far") === "1", snow = q.get("snow") === "1";
const palI = Math.abs(Number(q.get("pal") ?? 0)) % PALETTES.medieval.length;
const pal = { ...PALETTES.medieval[palI] };
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const palSel = document.getElementById("pal");
for (const [i, p] of PALETTES.medieval.entries()) palSel.add(new Option(p.name, i, false, i === palI));
document.getElementById("view").value = view;
for (const id of ["night", "far", "snow"]) document.getElementById(id).checked = q.get(id) === "1";
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("view").onchange = (e) => go("view", e.target.value);
for (const id of ["night", "far", "snow"]) document.getElementById(id).onchange = (e) => go(id, e.target.checked ? 1 : 0);

const S = makeScale();
// (?yaw=: turn a single model to look at its back and sides)
const turn = Number(q.get("yaw") ?? 0) || 0;
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const HOUSE_NAMES = { gable: "半木构山墙屋", merchant: "石砌商人宅", thatch: "茅草农舍" };

// ---------------------------------------------------------------- the cells
const KIT_CELLS = [
  ["cathedral", 0], ["chapel", 0], ["chapel", 1], ["castle-keep", 0], ["castle-tower", 0], ["castle-tower", 1],
  ["wallRun", 0], ["castle-gate", 0], ["castle-gate", 1], ["guildhall", 0], ["town-well", 0], ["town-well", 1],
].map(([id, v]) => (id === "wallRun" ? { wallRun: true } : { filler: id, v }));
KIT_CELLS.push({ lineup: true });
const HOUSE_CELLS = [["gable", [1, 2, 3, 4]], ["merchant", [1, 2, 3, 4]], ["thatch", [1, 2]]]
  .flatMap(([kind, fl]) => fl.map((floors) => ({ house: kind, floors })));
const cells = view === "town" ? [{ town: true }]
  : q.has("only") ? [{ filler: q.get("only"), v: Number(q.get("v") ?? 0) }]
  : q.has("house") ? [{ house: q.get("house"), floors: Number(q.get("floors") ?? 2) }]
  : q.has("lineup") ? [{ lineup: true }]
  : [...KIT_CELLS, ...HOUSE_CELLS];
const big = cells.length === 1;
const cols = big ? 1 : 6, rows = Math.ceil(cells.length / cols);
const wide = view === "town" || (big && cells[0].lineup);
const CW = wide ? 1600 : big ? 1000 : 360, CH = view === "town" ? 1000 : wide ? 760 : big ? 1000 : 470, CAP = view === "town" ? 0 : 58;
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(CW * cols, CH * rows, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
renderer.setScissorTest(true);
const sheet = document.getElementById("grid");
sheet.style.setProperty("--cols", cols);
sheet.style.setProperty("--ratio", `${CW} / ${CH}`);
sheet.prepend(renderer.domElement);

const scene = new Scene();
scene.background = new Color(night ? 0x1c2030 : 0xe6e2d8);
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

/** A stand-in person S.person tall (legs, body, head) in the maid's indigo. */
function person(kit) {
  const h = S.person;
  for (const s of [-1, 1]) kit.cyl(h * 0.045, h * 0.05, h * 0.42, { x: s * h * 0.06, y: h * 0.21 }, 0x3a3f66, 6);
  kit.cyl(h * 0.1, h * 0.15, h * 0.33, { y: h * 0.58 }, 0x4b5bb0, 8);
  kit.part(new SphereGeometry(h * 0.14, 10, 6).translate(0, h * 0.86, 0), 0xf3d6c4);
}

/** The lot as a thin red outline on the ground. */
function lotLines(kit, w, d, x = 0, z = 0) {
  const t = 0.0007, c = 0xd0503a;
  for (const s of [-1, 1]) {
    kit.box(w, 0.0003, t, { x, y: 0.0002, z: z + s * d / 2 }, c, MAT.plain, null, { hull: false });
    kit.box(t, 0.0003, d, { x: x + s * w / 2, y: 0.0002, z }, c, MAT.plain, null, { hull: false });
  }
}

const countOf = (out) => [...out.toon, ...(out.hull ?? []), ...out.glass].reduce((n, g) => n + tri(g), 0);

/** one of the style's buildings into `kit` (the island's emitters: outlines on what asks for them) */
function filler(kit, id, v = 0) {
  const f = FILLERS.medieval.find((x) => x.id === id);
  if (!f) return null;
  const sc = new Matrix4().makeScale(0.001, 0.001, 0.001);
  const fn = far ? f.buildLow : f.build;
  fn(workHelpers(
    (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo.applyMatrix4(sc), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, x]) => x !== undefined)) }),
    (geo, hex, lit = 1) => kit.glassGeo(geo.applyMatrix4(sc), {}, hex, lit),
    () => {}, 1,
  ), { pal, rnd: mulberry32(3), snow, level: 6, variant: v, low: far });
  return f;
}

/** one town house of `kind` and `floors` into `kit`: its lot and its info */
function house(kit, kind, floors, variant = 0) {
  const lot = homeSize(S, "medieval", floors, "medieval");
  const h = { floors, pal, rnd: mulberry32(7 + variant), w: lot.w, d: lot.d, snow, look: "medieval", variant, tower: kind };
  const info = far ? (LOW_HOMES.medieval(kit, S, { w: lot.w, d: lot.d, floors, snow, variant, tower: kind }, pal, 0), HOUSE_STYLES.medieval(makeKit({ toon: [], glass: [] }), S, h)) : HOUSE_STYLES.medieval(kit, S, h);
  return { info, lot };
}

function draw(out, i, cam) {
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
  const col = i % cols, row = Math.floor(i / cols), y = (rows - 1 - row) * CH;
  renderer.setViewport(col * CW, y, CW, CH);
  renderer.setScissor(col * CW, y, CW, CH);
  cam(group);
  scene.remove(group);
  group.traverse((o) => o.isMesh && o.geometry.dispose());
}

/** An orthographic three-quarter view fitted to what is in the group (the caption strip kept clear). */
function fit(group) {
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
  const h = CH - CAP, halfH = Math.max(s.y, (s.x * h) / CW, 0.001) * 0.53, halfW = (halfH * CW) / h, k = CAP / h;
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

function caption(fig, label, info) {
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = label;
  small.textContent = info;
  cap.append(b, small);
  fig.append(cap);
}

// ---------------------------------------------------------------- the town: the pieces put together

/** The walled town of ?view=town, everything into `kit`. Returns how many pieces. */
function town(kit) {
  const n = 5, seg = WALL.len / 1000, L = n * seg, T = L / 2;
  let pieces = 0;
  const put = (id, x, z, yaw, v = 0) => { if (filler(kit, id, v)) { kit.flush(x, 0, z, yaw); pieces++; } };
  const home = (kind, floors, x, z, yaw, v) => { house(kit, kind, floors, v); kit.flush(x, 0, z, yaw); pieces++; };
  // the ring: five wall lengths a side (field side +Z of each turned outward); the front has the gate in
  // the middle and two lengths either side, their outer ends a little short of the corner towers' centres
  for (let i = 0; i < n; i++) {
    const a = -T + seg * (i + 0.5);
    put("castle-wall", a, -T, Math.PI);
    put("castle-wall", -T, a, -Math.PI / 2);
    put("castle-wall", T, a, Math.PI / 2);
  }
  const gw = GATE.w / 1000, e = (L - gw - 4 * seg) / 2;
  for (let i = 0; i < 2; i++) for (const s of [-1, 1]) put("castle-wall", s * (T - e - seg * (i + 0.5)), T, 0);
  put("castle-gate", 0, T, 0, 0);
  // towers on the corners and over joints, their doors turned to the town
  const j = 2 * seg;
  const towers = [[-T, -T], [T, -T], [-T, T], [T, T], [-T, -T + j], [T, -T + j], [-T, T - j], [T, T - j], [-T + j, -T], [T - j, -T]];
  for (const [i, [x, z]] of towers.entries()) put("castle-tower", x, z, Math.atan2(-x, -z), i < 4 ? 0 : 1);
  // inside: the keep at the back, the cathedral facing the plaza, the guildhall and the well on it
  put("castle-keep", -0.32, -0.31, 0);
  put("cathedral", 0.27, -0.18, 0);
  put("guildhall", -0.12, 0.08, Math.PI / 2);
  put("town-well", 0.0, 0.1, 0);
  // houses along the inner walls and the street from the gate
  home("gable", 4, -0.12, -0.46, 0, 1);
  home("merchant", 3, 0.03, -0.46, 0, 2);
  home("gable", 2, -0.46, -0.08, Math.PI / 2, 3);
  home("merchant", 2, -0.46, 0.06, Math.PI / 2, 4);
  home("thatch", 1, -0.46, 0.2, Math.PI / 2, 0);
  home("gable", 2, -0.1, 0.4, Math.PI / 2, 5);
  home("gable", 3, 0.1, 0.38, -Math.PI / 2, 6);
  home("merchant", 2, 0.25, 0.39, -Math.PI / 2, 7);
  home("thatch", 1, 0.42, 0.25, -Math.PI / 2, 2);
  home("gable", 1, -0.25, 0.4, Math.PI / 2, 8);
  // outside the walls: a chapel and two cottages along the road
  put("chapel", -0.35, 0.78, Math.PI / 2, 0);
  home("thatch", 1, -0.12, 0.75, Math.PI / 2, 2);
  home("thatch", 2, 0.13, 0.78, -Math.PI / 2, 5);
  // the ground: paving inside the ring, grass outside, the road out of the gate
  const g = { hull: false };
  kit.box(3.2, 0.002, 3.2, { y: -0.0012, z: 0.3 }, night ? 0x3f4c38 : 0x8ea66a, MAT.plain, null, g);
  kit.box(L, 0.0012, L, { y: -0.0002 }, night ? 0x4c4a45 : 0xb7ab93, MAT.plain, null, g);
  kit.box(0.06, 0.0013, 0.8, { y: -0.00015, z: T + 0.4 }, night ? 0x56534c : 0xc4b9a2, MAT.plain, null, g);
  kit.flush();
  return pieces;
}

// ---------------------------------------------------------------- draw

if (view === "kit") {
  for (const [i, c] of cells.entries()) {
    const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
    const kit = makeKit(out);
    const fig = document.createElement("figure");
    let label, info, w, d;
    if (c.lineup) {
      // the scale side by side: a two- and a four-storey house, a length of wall, the gate, the cathedral
      let x = 0;
      for (const [kind, a, b] of [["house", "gable", 2], ["house", "merchant", 4], ["filler", "castle-wall"], ["filler", "castle-gate"], ["filler", "cathedral"]]) {
        if (kind === "house") { const r = house(kit, a, b, 3); kit.flush(x + r.lot.w / 2, 0, 0, 0); x += r.lot.w + 0.03; }
        else { const f = filler(kit, a); kit.flush(x + f.w / 2000, 0, 0, 0); x += f.w / 1000 + 0.03; }
      }
      label = "比例 · 2 层、4 层住宅，城墙、城门、大教堂";
      info = "和 36 mm 小人同一比例";
    } else if (c.wallRun) {
      // two lengths end to end: the joint must not show
      for (const s of [-1, 1]) { filler(kit, "castle-wall"); kit.flush(s * WALL.len / 2000, 0, 0, 0); }
      label = "城墙段 × 2 · castle-wall（首尾相接）";
      w = WALL.len / 500; d = WALL.thick / 1000;
      info = `Lv.3 · ${WALL.len}×${WALL.thick}×${WALL.h} mm 一段 · 只给模板`;
    } else if (c.filler) {
      const f = filler(kit, c.filler, c.v);
      kit.flush(0, 0, 0, turn);
      label = f ? `${FILLER_NAMES[f.id] ?? f.id} · ${f.id}${c.v ? ` · 变体 ${c.v}` : ""}` : `${c.filler}（未登记）`;
      if (f) { w = f.w / 1000; d = f.d / 1000; info = `Lv.${f.minLevel} · 表 ${f.w}×${f.d}×${f.h} mm`; }
    } else {
      const r = house(kit, c.house, c.floors, i);
      kit.flush(0, 0, 0, turn);
      w = r.lot.w; d = r.lot.d;
      label = `${HOUSE_NAMES[c.house] ?? c.house} · ${c.floors} 层`;
      info = `占地 ${(w * 1000).toFixed(0)}×${(d * 1000).toFixed(0)} · 高 ${(r.info.top * 1000).toFixed(0)} mm`;
    }
    const box = new Box3();
    for (const g of [...out.toon, ...out.glass]) { g.computeBoundingBox(); box.union(g.boundingBox); }
    const sz = box.getSize(new Vector3()).multiplyScalar(1000);
    const tris = countOf(out), own = [...out.toon, ...out.glass].reduce((n, g) => n + tri(g), 0);
    const ex = { toon: [], glass: [], hull: [] }, ek = makeKit(ex);
    if (w) lotLines(ek, w, d);
    ek.flush(0, 0, 0);
    // (the person stands at the lot's front corner, on the street side)
    person(ek);
    if (c.lineup) ek.flush(-0.02, 0, 0.03);
    else ek.flush((w ?? 0.05) / 2 + 0.012, 0, (d ?? 0.04) / 2 + 0.01);
    out.toon.push(...ex.toon);
    if (out.hull) out.hull.push(...ex.hull);
    draw(out, i, fit);
    caption(fig, label, `${info ?? ""} · 实测 ${sz.x.toFixed(0)}×${sz.z.toFixed(0)}×${sz.y.toFixed(0)} · ${far ? "远景" : "近景"} ${Math.round(own)} 三角${far ? "" : `（含描边 ${Math.round(tris)}）`}`);
    sheet.append(fig);
    await new Promise((res) => setTimeout(res, 40));
  }
} else {
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out);
  const pieces = town(kit);
  const total = countOf(out);
  draw(out, 0, () => {
    const camera = new PerspectiveCamera(30, CW / CH, 0.01, 20);
    camera.position.set(1.32, 1.72, 2.16);
    camera.lookAt(0.0, 0.04, 0.16);
    sun.position.set(-1.2, 2.4, 1.6);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.1, far: 8 });
    sun.shadow.camera.updateProjectionMatrix();
    ground.scale.setScalar(6);
    ground.position.set(0, -0.0015, 0);
    renderer.render(scene, camera);
  });
  const fig = document.createElement("figure");
  caption(fig, `拼接演示 · ${pieces} 件`, `城墙 ${MEDIEVAL_KIT.find((k) => k.id === "castle-wall").w} mm 一段，五段一边，转角和接缝上是圆塔（门朝城里），正面中间是城门楼；和住宅、小人同比例 · ${far ? "远景" : "近景"} 共 ${Math.round(total)} 三角`);
  sheet.append(fig);
}
document.querySelector("main").dataset.ready = "true";

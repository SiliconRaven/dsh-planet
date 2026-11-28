// The outpost kit side by side (scene/outpost-kit.js): each plant building with a 36 mm person and its
// footprint outlined on the ground, the two runs (pipe rack, fence) three segments joined; the container
// dormitory (scene/outpost.js) at 1–4 storeys; and a plant put together from them on concrete.
//   ?view=kit | dorm | plant   ?pal=0..3   ?night=1   ?snow=1   ?far=1 (the overview models)
//   ?filler=factory-hall (one, big)
// (one live canvas, a scissored viewport per cell, a cell per task: a headless browser hands back a
// stale picture from toDataURL of a WebGL canvas, and a software GPU drops the context on a long frame)
import {
  Box3, Color, DirectionalLight, Group, Matrix4, Mesh, OrthographicCamera, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, mergeParts } from "../src/scene/geo.js";
import { HOUSE_STYLES, LOW_HOMES, homeSize } from "../src/scene/houses.js";
import { infraFor } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { OUTPOST_KIT } from "../src/scene/outpost-kit.js";
import { DORM_KINDS } from "../src/scene/outpost.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

const KIND_NAMES = { gallery: "走廊式", stagger: "错层式", split: "拼箱式" };
const q0 = new URLSearchParams(location.search);
const view = ["kit", "dorm", "plant"].includes(q0.get("view")) ? q0.get("view") : "kit";
const night = q0.get("night") === "1", far = q0.get("far") === "1", snow = q0.get("snow") === "1";
const palI = Math.abs(Number(q0.get("pal") ?? 0)) % PALETTES.outpost.length;
const pal = { ...PALETTES.outpost[palI] };
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const palSel = document.getElementById("pal");
for (const [i, p] of PALETTES.outpost.entries()) palSel.add(new Option(p.name, i, false, i === palI));
document.getElementById("view").value = view;
for (const id of ["night", "far", "snow"]) document.getElementById(id).checked = q0.get(id) === "1";
const go = (k, v) => { q0.set(k, v); location.search = q0.toString(); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("view").onchange = (e) => { q0.delete("filler"); go("view", e.target.value); };
for (const id of ["night", "far", "snow"]) document.getElementById(id).onchange = (e) => go(id, e.target.checked ? 1 : 0);

const S = makeScale();
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const RUNS = new Set(["pipe-rack", "chain-fence"]);

// ---------------------------------------------------------------- one canvas, a viewport per cell
const only = q0.get("filler");
const cells = view === "plant" ? [{ plant: true }]
  : only ? [{ filler: only }]
  : view === "dorm" ? [1, 2, 3, 4].flatMap((floors) => [0, 1, 2].map((variant) => ({ dorm: true, floors, variant: variant + (floors % 2) * 3 })))
  : [...OUTPOST_KIT.map((f) => ({ filler: f.id })), ...[1, 2, 3, 4].map((floors) => ({ dorm: true, floors, variant: floors - 1 }))];
const big = view === "plant" || cells.length === 1;
const cols = view === "plant" || big ? 1 : view === "dorm" ? 3 : 5, rows = Math.ceil(cells.length / cols);
const CW = view === "plant" ? 1600 : big ? 1000 : 380, CH = view === "plant" ? 1000 : big ? 900 : 470, CAP = view === "plant" ? 0 : 58;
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
scene.background = new Color(night ? 0x1c2030 : 0xdedbd3);
const uniforms = worldUniforms(createLookUniforms());
uniforms.uHazeK.value = 0;
uniforms.uNightK.value = night ? 1 : 0;
if (night) uniforms.uLight.value.setRGB(0.31, 0.36, 0.53);
const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms), outline = outlineMaterial(uniforms);
glass.uniforms.uNight.value = uniforms.uNightK.value;
uniforms.uTime.value = 0.3;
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

/** The footprint as a thin red outline on the ground. */
function lotLines(kit, w, d, x = 0, z = 0) {
  const t = 0.0006, c = 0xd0503a;
  for (const s of [-1, 1]) {
    kit.box(w, 0.0003, t, { x, y: 0.0002, z: z + s * d / 2 }, c, MAT.plain, null, { hull: false });
    kit.box(t, 0.0003, d, { x: x + s * w / 2, y: 0.0002, z }, c, MAT.plain, null, { hull: false });
  }
}

/** Grey puffs where the engine lets smoke rise (it draws its own, moving: these only show where). */
function puffs(kit, pts) {
  for (const [x, y, z] of pts) for (let i = 0; i < 3; i++) {
    const r = 0.004 + i * 0.0018;
    kit.part(new SphereGeometry(r, 8, 5).translate(x + i * 0.003, y + 0.004 + i * 0.0075, z), night ? 0x8d93a3 : 0xd7dbe0, MAT.plain, null, { hull: false });
  }
}

/** A kit model (millimetres) into `kit` (planet units), as build.js draws it; returns its smoke points (planet units). */
function filler(kit, f, ctx, low = far) {
  const sc = new Matrix4().makeScale(0.001, 0.001, 0.001), smoke = [];
  (low ? f.buildLow : f.build)(workHelpers(
    (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo.applyMatrix4(sc), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) }),
    (geo, hex, lit = 1) => kit.glassGeo(geo.applyMatrix4(sc), {}, hex, lit),
    (x, y, z) => smoke.push([x * 0.001, y * 0.001, z * 0.001]), 1,
  ), { ...ctx, low });
  return smoke;
}
const fctx = (variant = 0) => ({ pal, rnd: mulberry32(3 + variant), snow, level: 6, variant });

/** A dormitory into `kit`; returns its info and lot. */
function dorm(kit, floors, variant) {
  const lot = homeSize(S, "outpost", floors, "outpost");
  const h = { floors, pal, rnd: mulberry32(7 + variant), w: lot.w, d: lot.d, snow, look: "outpost", variant };
  const info = HOUSE_STYLES.outpost(far ? makeKit({ toon: [], glass: [], hull: [] }) : kit, S, h);
  if (far) LOW_HOMES.outpost(kit, S, { w: lot.w, d: lot.d, floors, snow, variant }, pal, info.top);
  return { info, lot };
}

function countTris(fn) {
  const out = { toon: [], glass: [] }, k = makeKit(out);
  fn(k);
  k.flush();
  return out.toon.concat(out.glass).reduce((n, g) => n + tri(g), 0);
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
  camera.position.copy(center).add(new Vector3(0.62, 0.46, 1).normalize().multiplyScalar(R * 3 + 0.2));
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

function caption(fig, title, info) {
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = title;
  small.textContent = info;
  cap.append(b, small);
  fig.append(cap);
  sheet.append(fig);
}

if (view !== "plant") {
  for (const [i, c] of cells.entries()) {
    const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
    const kit = makeKit(out), ex = makeKit(out);
    const fig = document.createElement("figure");
    let title, info, w, d;
    if (c.filler) {
      const f = OUTPOST_KIT.find((x) => x.id === c.filler);
      if (!f) { caption(fig, `${c.filler}（没有这个模型）`, ""); continue; }
      const n = RUNS.has(f.id) ? 3 : 1, smoke = [];
      for (let k = 0; k < n; k++) {
        smoke.push(...filler(kit, f, fctx(k)).map(([x, y, z]) => [x + (k - (n - 1) / 2) * f.w * 0.001, y, z]));
        kit.flush((k - (n - 1) / 2) * f.w * 0.001, 0, 0);
      }
      if (!far) { puffs(ex, smoke); ex.flush(); }
      w = (f.w * n) / 1000; d = f.d / 1000;
      const near = countTris((k) => filler(k, f, fctx(), false)), lowT = countTris((k) => filler(k, f, fctx(), true));
      title = `${FILLER_NAMES[f.id] ?? f.id} · ${f.id}`;
      info = `Lv.${f.minLevel} · ${f.w}×${f.d}×${f.h} mm · 近景 ${near} / 远景 ${lowT} 三角（上限 ${f.budget}）${n > 1 ? " · 仅模板，3 段拼接" : ""}`;
    } else {
      const r = dorm(kit, c.floors, c.variant);
      kit.flush();
      w = r.lot.w; d = r.lot.d;
      const near = countTris((k) => dorm(k, c.floors, c.variant));
      title = `集装箱宿舍 · ${c.floors} 层 · ${KIND_NAMES[r.info.kind] ?? r.info.kind}（变体 ${c.variant}）`;
      info = `占地 ${(w * 1000).toFixed(0)}×${(d * 1000).toFixed(0)} · 高 ${(r.info.top * 1000).toFixed(0)} mm · 近景 ${near} 三角`;
    }
    if (w) lotLines(ex, w, d);
    ex.flush(0, 0, 0);
    // (the person stands at the footprint's front right corner, on the street side)
    person(ex);
    ex.flush((w ?? 0.05) / 2 + 0.012, 0, (d ?? 0.04) / 2 + 0.01);
    draw(out, i, fit);
    caption(fig, title, info);
    await new Promise((res) => setTimeout(res, 40));
  }
} else {
  // ---------------------------------------------------------------- the plant
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out), smoke = [];
  const F = (id) => OUTPOST_KIT.find((x) => x.id === id);
  const put = (id, x, z, yaw = 0, variant = 0) => {
    const pts = filler(kit, F(id), fctx(variant));
    for (const [px, py, pz] of pts) smoke.push([x + px * Math.cos(yaw) + pz * Math.sin(yaw), py, z - px * Math.sin(yaw) + pz * Math.cos(yaw)]);
    kit.flush(x, 0, z, yaw);
  };
  const mm = (v) => v / 1000;
  const g = makeKit(out);
  // the ground: concrete over the site, asphalt roads, gravel under the tanks and the pylons, a rail track
  const conc = snow ? 0xe8edf2 : night ? 0x8a8c90 : 0xb9b8b2, asph = snow ? 0xc9d0d8 : 0x4a4d53, grav = snow ? 0xdfe5ec : 0x9c978c;
  // (everything at the people's scale: the site is 1200 × 840 mm, fence runs 120 mm)
  const X = 600, Z = 420;
  g.box(mm(2 * X + 40), 0.0016, mm(2 * Z + 40), { y: -0.0008 }, conc, MAT.boulder, null, { hull: false });
  g.box(mm(60), 0.0006, mm(620), { x: 0, y: 0.0003, z: mm(110) }, asph, MAT.plain, null, { hull: false });
  g.box(mm(2 * X - 40), 0.0006, mm(50), { x: 0, y: 0.00031, z: mm(40) }, asph, MAT.plain, null, { hull: false });
  for (const [x, z0, z1] of [[-360, -28, 15], [300, -38, 15]]) g.box(mm(80), 0.0006, mm(z1 - z0), { x: mm(x), y: 0.00029, z: mm((z0 + z1) / 2) }, asph, MAT.plain, null, { hull: false });
  for (let x = -520; x <= 520; x += 80) if (Math.abs(x) > 40) g.box(mm(30), 0.0002, mm(2), { x: mm(x), y: 0.0007, z: mm(40) }, 0xe8e2c8, MAT.plain, null, { hull: false });
  for (let z = -160; z <= 380; z += 80) if (Math.abs(z - 40) > 40) g.box(mm(2), 0.0002, mm(30), { x: 0, y: 0.0007, z: mm(z) }, 0xe8e2c8, MAT.plain, null, { hull: false });
  g.box(mm(184), 0.0005, mm(160), { x: mm(230), y: 0.00028, z: mm(-310) }, grav, MAT.boulder, null, { hull: false });
  g.box(mm(80), 0.0005, mm(620), { x: mm(540), y: 0.00028, z: mm(100) }, grav, MAT.boulder, null, { hull: false });
  // the rail siding under the gantry: sleepers and two rails along z
  for (let z = 92; z <= 410; z += 14) g.box(mm(36), 0.0016, mm(5), { x: mm(-255), y: 0.0008, z: mm(z) }, 0x6b5a4a, MAT.wood, null, { hull: false });
  for (const s of [-1, 1]) g.box(mm(2.2), 0.0024, mm(326), { x: mm(-255 + s * 12), y: 0.0028, z: mm(250) }, 0x8a9099, MAT.plain, null, { hull: false });
  g.flush();
  // the dormitories along the back left (person-scaled like everything else now)
  for (const [x, z, floors, variant] of [[-500, -350, 2, 0], [-390, -350, 3, 5], [-270, -350, 4, 1]]) {
    const lot = homeSize(S, "outpost", floors, "outpost");
    const h = { floors, pal, rnd: mulberry32(variant), w: lot.w, d: lot.d, snow, look: "outpost", variant };
    const info = HOUSE_STYLES.outpost(far ? makeKit({ toon: [], glass: [], hull: [] }) : kit, S, h);
    if (far) LOW_HOMES.outpost(kit, S, { w: lot.w, d: lot.d, floors, snow, variant }, pal, info.top);
    kit.flush(mm(x), 0, mm(z), 0);
  }
  // the buildings: silos, tanks and the cooling tower at the back; the two halls in the middle either
  // side of the main road, the stack by the first; the crane yard in front left; the control room by the road
  put("smokestack", mm(-130), mm(-330));
  put("silo-cluster", mm(40), mm(-340));
  put("tank-farm", mm(230), mm(-310), 0, 1);
  put("cooling-tower", mm(450), mm(-300));
  put("factory-hall", mm(-360), mm(-100));
  put("factory-hall", mm(300), mm(-110), 0, 1);
  put("control-room", mm(90), mm(120), -Math.PI / 2);
  put("gantry-crane", mm(-330), mm(230));
  put("container-stack", mm(-350), mm(230), Math.PI / 2, 1);
  put("container-stack", mm(-530), mm(300), Math.PI / 2, 2);
  put("container-stack", mm(330), mm(330), 0, 3);
  // the pipe rack: from behind the first hall, over the main road, into the tank farm — three runs end to end
  for (const x of [-154, -34, 86]) put("pipe-rack", mm(x), mm(-230), 0, 0);
  // the power line coming in along the right edge
  const pylons = [[540, 330], [540, 90], [540, -150]];
  for (const [x, z] of pylons) put("power-pylon", mm(x), mm(z), 0);
  // the fence round it all (a gate where the road comes in)
  for (let k = 0; k < 10; k++) {
    const x = -540 + 120 * k;
    if (Math.abs(x) > 100) put("chain-fence", mm(x), mm(Z), 0);
    put("chain-fence", mm(x), mm(-Z), Math.PI);
  }
  for (let k = 0; k < 7; k++) {
    const z = -360 + 120 * k;
    put("chain-fence", mm(X), mm(z), Math.PI / 2);
    put("chain-fence", mm(-X), mm(z), -Math.PI / 2);
  }
  // street lamps along the roads
  const lamp = infraFor("outpost", "lamp");
  for (const [x, z] of [[44, 380], [44, 250], [-44, 160], [-44, -60], [44, -170], [-200, 80], [180, 80], [440, 80], [-480, 80]]) {
    lamp(kit, S, { rnd: mulberry32(1), pal, roofC: pal.roof, accent: pal.accent, low: far, seed: 1, p: { kind: "lamp", x: 0, z: 0, yaw: 0 }, reach: 0 });
    kit.flush(mm(x), 0, mm(z), 0);
  }
  // wires between the pylons (the demo's: the template draws its own), at the insulators' clamps
  if (!far) {
    const k3 = 3, tips = [[80, 8.4], [92, 8.8], [103, 7.8]];
    for (let i = 0; i < pylons.length - 1; i++) for (const [y, r] of tips) for (const s of [-1, 1]) {
      const [x0, z0] = pylons[i], [x1, z1] = pylons[i + 1];
      const a = [x0 + s * r * k3, (y - 7.6) * k3, z0], b = [x1 + s * r * k3, (y - 7.6) * k3, z1];
      let prev = a;
      for (let k = 1; k <= 8; k++) {
        const t = k / 8, sag = 30 * 4 * t * (1 - t);
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag, a[2] + (b[2] - a[2]) * t];
        g.beam(prev.map(mm), p.map(mm), 0.0006, 0x2a2e34, MAT.plain, { hull: false });
        prev = p;
      }
    }
    g.flush();
  }
  // people: at the gate, at the halls' doors, on the roads, by the homes
  for (const [x, z] of [[14, 400], [-360, -10], [300, -20], [-14, 140], [120, 40], [-430, -290], [-250, 120], [60, -160]]) { person(kit); kit.flush(mm(x), 0, mm(z), 0); }
  if (!far) { puffs(kit, smoke); kit.flush(); }
  const total = [...out.toon, ...out.glass].reduce((n, x) => n + tri(x), 0);
  draw(out, 0, () => {
    const camera = new PerspectiveCamera(30, CW / CH, 0.01, 20);
    camera.position.set(0.66, 0.98, 1.54);
    camera.lookAt(0.0, 0.03, -0.02);
    sun.position.set(-1.2, 2.8, 1.8);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 8 });
    sun.shadow.camera.updateProjectionMatrix();
    ground.scale.setScalar(6);
    ground.position.set(0, -0.0012, 0);
    renderer.render(scene, camera);
  });
  const fig = document.createElement("figure");
  caption(fig, "厂区拼接演示", `厂房 ×2、筒仓、储罐、管廊（3 段）、烟囱、集装箱 ×3、龙门吊、输电线、冷却塔、控制室、宿舍 ×3、围栏（32 段）· 地面和道路是演示用的 · ${far ? "远景" : "近景"} 共 ${Math.round(total)} 三角`);
}
document.querySelector("main").dataset.ready = "true";

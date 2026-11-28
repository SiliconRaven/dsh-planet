// The six specialty buildings of one house style (works-north.js), each with its station (the worker's
// machine or telescope in front), a little person at each worker slot for scale, and the generic
// building's footprint below person height as a red outline on the ground.
//   ?look=nordic|mediterranean|steampunk|mushroom  ?pal=0..  ?night=1  ?snow=1  ?generic=1 (works.js, for comparison)
//   ?kind=yard (one, large)  ?turn=0.6 (the camera swung round the building, radians)
// (one live canvas, a scissored viewport per kind, one per task: a headless browser hands back a stale
// picture from toDataURL of a WebGL canvas, and a software GPU drops the context on one long frame)
import {
  Box3, BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, Matrix4, Mesh,
  MeshBasicMaterial, OrthographicCamera, PCFSoftShadowMap, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, mergeParts } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { STATION_DEFS, buildStation, workHelpers } from "../src/scene/stations.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_LOOKS } from "../src/scene/workLooks.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";

const KINDS = [["yard", "工坊区"], ["engine", "机械区"], ["library", "图书馆"], ["observatory", "天文台"], ["radioHut", "电台"], ["guild", "公会大厅"]];
const LOOKS = ["nordic", "mediterranean", "steampunk", "mushroom"];
const q = new URLSearchParams(location.search);
const look = LOOKS.includes(q.get("look")) ? q.get("look") : "nordic";
const night = q.get("night") === "1", snow = q.get("snow") === "1", generic = q.get("generic") === "1";
const palI = Number(q.get("pal") ?? 0) % PALETTES[look].length, turn = Number(q.get("turn") ?? 0);
const only = q.get("kind");
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const sel = document.getElementById("look"), palSel = document.getElementById("pal");
for (const id of LOOKS) sel.add(new Option(HOUSE_STYLES[id].name, id, false, id === look));
for (const [i, p] of PALETTES[look].entries()) palSel.add(new Option(p.name, i, false, i === palI));
for (const k of ["night", "snow", "generic"]) document.getElementById(k).checked = q.get(k) === "1";
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
sel.onchange = () => { q.delete("pal"); go("look", sel.value); };
palSel.onchange = () => go("pal", palSel.value);
for (const k of ["night", "snow", "generic"]) document.getElementById(k).onchange = (e) => go(k, e.target.checked ? 1 : 0);

const pal = { ...PALETTES[look][palI] };
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const emitTo = (kit) => (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v !== undefined)) });

/** the building alone, as build.js emits it: triangles (toon + hull + glass), its size, the part below a person's height */
function measure(fn) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), emit = emitTo(kit);
  let near = false, lit = 0, smoke = 0;
  const low = new Box3(), all = new Box3(), v = new Vector3(), nearParts = new Set();
  const P = workHelpers((g, ...a) => { g.scale(0.001, 0.001, 0.001); const p = emit(g, ...a); if (near) nearParts.add(p); }, (g, hex, l) => { g.scale(0.001, 0.001, 0.001); lit++; kit.glassGeo(g, {}, hex, l); }, () => smoke++);
  const n0 = P.near;
  P.near = (f) => { near = true; try { n0(f); } finally { near = false; } };
  fn(P, { pal, snow, look });
  kit.flush();
  for (const g of out.toon) {
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).multiplyScalar(1000);
      if (nearParts.has(g)) continue;
      all.expandByPoint(v);
      if (v.y < 36) low.expandByPoint(v);
    }
  }
  const tris = [...out.toon, ...out.hull, ...out.glass].reduce((n, g) => n + tri(g), 0);
  for (const g of [...out.toon, ...out.hull, ...out.glass]) g.dispose();
  return { tris, all, low, lit, smoke };
}

const cols = only ? 1 : 3, kinds = KINDS.filter(([k]) => !only || only === k), rows = Math.ceil(kinds.length / cols);
const CW = only ? 1200 : 600, CH = only ? 900 : 560, CAP = only ? 0 : 74;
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
scene.background = new Color(night ? 0x30384c : snow ? 0xe6ecf2 : 0xeae6dc);
const uniforms = worldUniforms(createLookUniforms());
uniforms.uHazeK.value = 0;
uniforms.uNightK.value = night ? 1 : 0;
if (night) uniforms.uLight.value.setRGB(0.31, 0.36, 0.53);
const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms), ink = outlineMaterial(uniforms);
glass.uniforms.uNight.value = uniforms.uNightK.value;
ink.userData.uni.uResY.value = CH;
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(-0.23, 0.41, 0.29);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -0.2, right: 0.2, top: 0.24, bottom: -0.2, near: 0.03, far: 1.5 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.00018;
const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.17 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.00025;
ground.receiveShadow = true;
scene.add(sun, sun.target, ground);
const camera = new OrthographicCamera();

/** A stand-in person 36 mm tall (legs, body, head) in the maid's indigo, at (x, z) metres. */
function person(kit, x, z) {
  const h = 0.036;
  for (const s of [-1, 1]) kit.cyl(h * 0.045, h * 0.05, h * 0.42, { x: x + s * h * 0.06, y: h * 0.21, z }, 0x3a3f66, 6);
  kit.cyl(h * 0.1, h * 0.15, h * 0.33, { x, y: h * 0.58, z }, 0x4b5bb0, 8);
  kit.part(new SphereGeometry(h * 0.14, 10, 6).translate(x, h * 0.86, z), 0xf3d6c4);
}

function draw(kind, footprint, i) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), smokes = [];
  buildStation(emitTo(kit), { kind, x: 0, z: 0, yaw: 0 }, 0, snow, { look: generic ? "__generic__" : look, pal, glass: (g, hex, l) => kit.glassGeo(g, {}, hex, l), smoke: (p) => smokes.push(p) });
  for (const [x, z] of STATION_DEFS[kind].slots) person(kit, x * 0.001, z * 0.001);
  // smoke puffs where the chimneys smoke
  for (const [x, y, z] of smokes) for (let k = 0; k < 3; k++) kit.part(new SphereGeometry(0.0022 + k * 0.0009, 8, 5).translate(x + k * 0.0012, y + 0.0016 + k * 0.0034, z), 0xc8c8cc, MAT.plain, null, { hull: false });
  kit.flush();
  const group = new Group();
  for (const [list, mat] of [[out.toon, toon], [out.hull, ink], [out.glass, glass]]) {
    const geo = mergeParts(list);
    if (!geo) continue;
    if (mat === toon) geo.setAttribute("aLocal", geo.attributes.position);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = mat === toon;
    group.add(mesh);
  }
  // the generic building's footprint below a person's height
  const f = footprint, line = new BufferGeometry();
  line.setAttribute("position", new Float32BufferAttribute([f.min.x, 0.4, f.min.z, f.max.x, 0.4, f.min.z, f.max.x, 0.4, f.max.z, f.min.x, 0.4, f.max.z].map((c) => c * 0.001), 3));
  const lineMat = new LineBasicMaterial({ color: 0xd0503a });
  group.add(new LineLoop(line, lineMat));
  scene.add(group);
  const center = new Box3().setFromObject(group).getCenter(new Vector3());
  const dir = new Vector3(0.63, 0.62, 1).applyAxisAngle(new Vector3(0, 1, 0), turn).normalize();
  camera.position.copy(center).add(dir.multiplyScalar(0.7));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const ext = new Box3(), v = new Vector3(), m = new Matrix4();
  group.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) ext.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m));
  });
  const size = ext.getSize(new Vector3()), mid = ext.getCenter(new Vector3());
  const h = CH - CAP, halfH = Math.max(size.y, size.x * h / CW, 0.001) * 0.53, halfW = halfH * CW / h, k = CAP / h;
  Object.assign(camera, { left: mid.x - halfW, right: mid.x + halfW, top: mid.y + halfH, bottom: mid.y - halfH * (1 + 2 * k), near: 0.005, far: 2 });
  camera.updateProjectionMatrix();
  const col = i % cols, row = Math.floor(i / cols), y = (rows - 1 - row) * CH;
  renderer.setViewport(col * CW, y, CW, CH);
  renderer.setScissor(col * CW, y, CW, CH);
  renderer.render(scene, camera);
  scene.remove(group);
  group.traverse((o) => (o.isMesh || o.isLine) && o.geometry.dispose());
  lineMat.dispose();
}

for (const [i, [kind, name]] of kinds.entries()) {
  const cell = document.createElement("figure");
  cell.dataset.kind = kind;
  const own = WORK_LOOKS[look]?.[kind], base = measure(WORKS[kind]);
  const mine = generic || !own ? base : measure(own);
  draw(kind, base.low, i);
  await new Promise((res) => setTimeout(res, 40));
  const s = mine.all.getSize(new Vector3()), tol = 1.5, lo = mine.low, bl = base.low;
  const inside = lo.min.x >= bl.min.x - tol && lo.max.x <= bl.max.x + tol && lo.min.z >= bl.min.z - tol && lo.max.z <= bl.max.z + tol;
  const ratio = mine.tris / base.tris, hr = mine.all.max.y / base.all.max.y;
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small"), small2 = document.createElement("small");
  b.textContent = `${name} · ${kind}${generic || !own ? "（通用）" : ""}`;
  small.textContent = `${s.x.toFixed(0)}×${s.z.toFixed(0)}×${s.y.toFixed(0)} mm（高 ×${hr.toFixed(2)}）· 近景 ${Math.round(mine.tris)} 三角（通用 ${Math.round(base.tris)}，×${ratio.toFixed(2)}）· 远景＝通用方块`;
  small2.innerHTML = `窗灯 ${mine.lit} · 烟囱 ${mine.smoke} · 人高以下占地 ${inside ? "在内" : "<span class=bad>超出</span>"}${ratio > 1.5 ? " · <span class=bad>超预算</span>" : ""}${hr > 1.4 ? " · <span class=bad>过高</span>" : ""}`;
  cap.append(b, small, small2);
  cell.append(cap);
  sheet.append(cell);
}
document.querySelector("main").dataset.ready = "true";

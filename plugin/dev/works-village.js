// The six specialty buildings of one house style (works-village.js), each as the island builds it (the
// styled machine or telescope in front, the workers at their slots), a 36 mm person beside it for scale,
// the generic building's outline below head height as a red rectangle, smoke points as grey puffs.
//   ?look=cottage|medieval|wafu|chinese|all|generic  ?pal=0..  ?night=1  ?snow=1  ?kind=yard (one, large)
// (one live canvas, a scissored viewport per cell, drawn a cell per task: a headless browser hands back
// a stale picture from toDataURL of a WebGL canvas, and a software GPU drops the context on long frames)
import {
  BufferGeometry, Color, DirectionalLight, Box3, Group, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  OrthographicCamera, PCFSoftShadowMap, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer, BufferAttribute,
} from "three";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, TAU, mergeParts } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { STATION_DEFS, WORK_K, buildStation, workHelpers } from "../src/scene/stations.js";
import { glassMaterial, lineMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_KINDS, workFor } from "../src/scene/workLooks.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";

const LOOKS = ["cottage", "medieval", "wafu", "chinese"];
const KIND_NAMES = { yard: "工坊区", engine: "机械区", library: "图书馆", observatory: "天文台", radioHut: "电台", guild: "公会大厅" };
const NAMES = {
  cottage: { yard: "木匠谷仓", engine: "水磨坊", library: "村图书室", observatory: "穹顶观星塔", radioHut: "邮电所", guild: "钟亭村公所" },
  medieval: { yard: "石匠工场·踏轮吊机", engine: "铁匠铺", library: "缮写室", observatory: "浑天仪塔", radioHut: "烽火信鸽塔", guild: "拱廊行会厅" },
  wafu: { yard: "材木屋", engine: "鍛冶屋", library: "文庫蔵·寺子屋", observatory: "天文台（渾天儀）", radioHut: "飛脚問屋·電信柱", guild: "寄合所·太鼓櫓" },
  chinese: { yard: "营造坊", engine: "铸造坊", library: "藏书阁", observatory: "观星台", radioHut: "驿站·烽火台", guild: "会馆·大鼓" },
  generic: { yard: "通用", engine: "通用", library: "通用", observatory: "通用", radioHut: "通用", guild: "通用" },
};
const q = new URLSearchParams(location.search);
const look = q.get("look") ?? "cottage", night = q.get("night") === "1", snow = q.get("snow") === "1";
const looks = look === "all" ? LOOKS : [look];
const palI = Number(q.get("pal") ?? 0);
const only = q.get("kind");
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const sel = document.getElementById("look"), palSel = document.getElementById("pal");
for (const id of [...LOOKS, "all", "generic"]) sel.add(new Option(id === "all" ? "四种一起" : id === "generic" ? "通用版（对照）" : HOUSE_STYLES[id].name, id, false, id === look));
const palLook = looks[0] === "generic" ? "cottage" : looks[0];
for (const [i, p] of PALETTES[palLook].entries()) palSel.add(new Option(p.name, i, false, i === palI % PALETTES[palLook].length));
document.getElementById("night").value = night ? "1" : "0";
document.getElementById("snow").value = snow ? "1" : "0";
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
sel.onchange = () => { q.delete("pal"); go("look", sel.value); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("night").onchange = (e) => go("night", e.target.value);
document.getElementById("snow").onchange = (e) => go("snow", e.target.value);

const S = makeScale();
const cells = looks.flatMap((l) => WORK_KINDS.filter((k) => !only || only === k).map((k) => [l, k]));
const workers = q.get("workers") !== "0", turn = Number(q.get("turn") ?? 0);
const cols = only ? Math.min(4, cells.length) : looks.length > 1 ? 6 : 3, rows = Math.ceil(cells.length / cols);
const CW = only ? 900 : cols === 3 ? 640 : 420, CH = only ? 760 : cols === 3 ? 600 : 520, CAP = only ? 0 : 64;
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
const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms), outline = outlineMaterial(uniforms), lines = lineMaterial(uniforms);
glass.uniforms.uNight.value = uniforms.uNightK.value;
outline.userData.uni.uResY.value = CH;
glass.uniforms.uResY.value = CH;
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(-0.23, 0.41, 0.29);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -0.2, right: 0.2, top: 0.24, bottom: -0.2, near: 0.03, far: 1.5 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.00018;
uniforms.uLightDir?.value.copy(sun.position).normalize();
const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.17 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.00025;
ground.receiveShadow = true;
scene.add(sun, sun.target, ground);
const camera = new OrthographicCamera();

const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const palOf = (l) => ({ ...(PALETTES[l === "generic" ? "cottage" : l][palI % PALETTES[l === "generic" ? "cottage" : l].length]) });
/** the island build's emitters (build.js emitToon / emitGlass) into a kit */
function emitters(kit) {
  return {
    toon: (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) }),
    glass: (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit),
  };
}
/** the building alone (as stations.js grows it): its triangles (toon + outline + glass), its box, its box below head height */
function measure(fn, l, pal) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), { toon: t, glass: gl } = emitters(kit);
  const P = workHelpers((g, ...a) => t(g.scale(0.001, 0.001, 0.001), ...a), (g, ...a) => gl(g.scale(0.001, 0.001, 0.001), ...a), () => {}, WORK_K);
  fn(P, { pal, snow, look: l });
  kit.flush();
  let tris = 0;
  for (const g of [...out.toon, ...out.hull, ...out.glass]) tris += tri(g);
  const box = new Box3(), low = new Box3(), v = new Vector3();
  for (const g of [...out.toon, ...out.glass]) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); box.expandByPoint(v); if (v.y <= S.person) low.expandByPoint(v); }
  }
  for (const g of [...out.toon, ...out.hull, ...out.glass, ...out.lines]) g.dispose();
  return { tris, box, low };
}
/** the overview stand-in build.js draws for every style's specialty building (a block, a roof, a dome or a mast) */
function overviewTris(kind) {
  const out = { toon: [], glass: [] }, k = makeKit(out);
  k.box(0.044, 0.026, 0.028, { y: 0.013 }, 0xe9e2ee, MAT.wall);
  k.cone(0.032, 0.014, { y: 0.033, yaw: Math.PI / 4 }, 0x888888, 4, MAT.roof);
  if (kind === "observatory") k.part(new SphereGeometry(0.018, 10, 5, 0, TAU, 0, Math.PI / 2).translate(0, 0.026, 0), 0xdfe6f0, MAT.plain);
  if (kind === "radioHut" || kind === "engine") k.cyl(0.002, 0.004, 0.09, { x: 0.024, y: 0.045 }, 0x9aa3b4, 5, MAT.plain);
  k.flush();
  let n = 0;
  for (const g of [...out.toon, ...out.glass]) { n += tri(g); g.dispose(); }
  return n;
}

/** A stand-in person S.person tall (legs, body, head) in the maid's indigo, facing +z. */
function person(kit) {
  const h = S.person;
  for (const s of [-1, 1]) kit.cyl(h * 0.045, h * 0.05, h * 0.42, { x: s * h * 0.06, y: h * 0.21 }, 0x3a3f66, 6);
  kit.cyl(h * 0.1, h * 0.15, h * 0.33, { y: h * 0.58 }, 0x4b5bb0, 8);
  kit.part(new SphereGeometry(h * 0.14, 10, 6).translate(0, h * 0.86, 0), 0xf3d6c4);
  kit.box(h * 0.12, h * 0.05, h * 0.06, { y: h * 0.88, z: h * 0.13 }, 0x2a2a3a);
}

function build(l, kind) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, kit = makeKit(out), em = emitters(kit), smoke = [];
  const pal = palOf(l);
  buildStation(em.toon, { kind, x: 0, z: 0, yaw: 0 }, 0, snow, { look: l === "generic" ? undefined : l, pal, glass: em.glass, smoke: (p) => smoke.push(p) });
  kit.flush();
  if (workers) for (const [sx, sz] of STATION_DEFS[kind].slots) { person(kit); kit.flush(sx * 0.001, 0, sz * 0.001); }
  const own = measure(workFor(l === "generic" ? null : l, kind), l, pal), gen = measure(WORKS[kind], l, pal);
  person(kit);
  kit.flush(Math.max(own.box.max.x, gen.low.max.x) + 0.01, 0, -0.03);
  return { out, smoke, own, gen };
}

function draw({ out, smoke, gen }, i) {
  const group = new Group();
  const toonGeo = mergeParts(out.toon);
  if (toonGeo) { toonGeo.setAttribute("aLocal", toonGeo.attributes.position); const m = new Mesh(toonGeo, toon); m.castShadow = m.receiveShadow = true; group.add(m); }
  const hullGeo = mergeParts(out.hull);
  if (hullGeo) group.add(new Mesh(hullGeo, outline));
  const glassGeo = mergeParts(out.glass);
  if (glassGeo) { const m = new Mesh(glassGeo, glass); m.castShadow = true; group.add(m); }
  if (out.lines.length) {
    let n = 0;
    for (const g of out.lines) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3);
    let o = 0;
    for (const g of out.lines) { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; g.dispose(); }
    const lg = new BufferGeometry();
    lg.setAttribute("position", new BufferAttribute(pos, 3));
    group.add(new LineSegments(lg, lines));
  }
  // the generic building's outline below head height, smoke points
  const lb = gen.low, y = 0.0003;
  const rect = new BufferGeometry().setFromPoints([[lb.min.x, lb.min.z], [lb.max.x, lb.min.z], [lb.max.x, lb.max.z], [lb.min.x, lb.max.z], [lb.min.x, lb.min.z]].map(([x, z]) => new Vector3(x, y, z)));
  const rectMat = new LineBasicMaterial({ color: 0xd0503a });
  group.add(new Line(rect, rectMat));
  const puffMat = new MeshBasicMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.55 });
  for (const p of smoke) { const s = new Mesh(new SphereGeometry(0.0035, 8, 5), puffMat); s.position.set(...p); group.add(s); }
  scene.add(group);
  const center = new Box3().setFromObject(group).getCenter(new Vector3());
  const va = Math.atan2(0.55, 1) + turn;
  camera.position.copy(center).add(new Vector3(Math.sin(va), 0.5, Math.cos(va)).normalize().multiplyScalar(0.7));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const ext = new Box3(), v = new Vector3(), m = new Matrix4();
  group.traverse((ob) => {
    if (!ob.isMesh) return;
    m.multiplyMatrices(camera.matrixWorldInverse, ob.matrixWorld);
    const pos = ob.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) ext.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m));
  });
  const size = ext.getSize(new Vector3()), mid = ext.getCenter(new Vector3());
  const h = CH - CAP, halfH = Math.max(size.y, size.x * h / CW, 0.001) * 0.53, halfW = halfH * CW / h, k = CAP / h;
  Object.assign(camera, { left: mid.x - halfW, right: mid.x + halfW, top: mid.y + halfH, bottom: mid.y - halfH * (1 + 2 * k), near: 0.005, far: 2 });
  camera.updateProjectionMatrix();
  const col = i % cols, row = Math.floor(i / cols), yy = (rows - 1 - row) * CH;
  renderer.setViewport(col * CW, yy, CW, CH);
  renderer.setScissor(col * CW, yy, CW, CH);
  renderer.render(scene, camera);
  scene.remove(group);
  group.traverse((ob) => (ob.isMesh || ob.isLine) && ob.geometry.dispose());
  rectMat.dispose(); puffMat.dispose();
}

const results = [];
const farN = Object.fromEntries(WORK_KINDS.map((k) => [k, overviewTris(k)]));
for (const [i, [l, kind]] of cells.entries()) {
  const cell = document.createElement("figure");
  cell.dataset.kind = kind;
  const built = build(l, kind);
  draw(built, i);
  // (one viewport per task: a software GPU drops the context on one long frame)
  await new Promise((res) => setTimeout(res, 40));
  const { own, gen } = built;
  const s = own.box.getSize(new Vector3()).multiplyScalar(1000), tol = 0.0015;
  const outside = own.low.min.x < gen.low.min.x - tol || own.low.max.x > gen.low.max.x + tol || own.low.min.z < gen.low.min.z - tol || own.low.max.z > gen.low.max.z + tol;
  const ratio = own.tris / gen.tris, hRatio = own.box.max.y / gen.box.max.y;
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small"), small2 = document.createElement("small");
  b.textContent = `${KIND_NAMES[kind]} · ${(NAMES[l] ?? NAMES.generic)[kind]}${look === "all" ? ` · ${HOUSE_STYLES[l].name}` : ""}`;
  small.textContent = `${s.x.toFixed(0)}×${s.z.toFixed(0)}×${s.y.toFixed(0)} mm（高 ${hRatio.toFixed(2)}× 通用）`;
  small2.textContent = `近景 ${Math.round(own.tris)} 三角（${ratio.toFixed(2)}× 通用 ${Math.round(gen.tris)}）· 远景 ${farN[kind]}（与通用同一块）${outside ? " · 超出外框" : ""}`;
  if (ratio > 1.5 || hRatio > 1.4 || outside) small2.className = "bad";
  results.push({ look: l, kind, tris: Math.round(own.tris), ratio: +ratio.toFixed(2), size: [s.x, s.z, s.y].map((x) => +x.toFixed(1)), hRatio: +hRatio.toFixed(2), outside, smoke: built.smoke.length });
  cap.append(b, small, small2);
  cell.append(cap);
  sheet.append(cell);
}
window.__worksVillage = results;
document.querySelector("main").dataset.ready = "true";

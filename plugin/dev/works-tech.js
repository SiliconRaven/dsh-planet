// The six specialty buildings (works.js, workLooks.js) of one house style side by side, as an island
// builds them (the machine or telescope in front where the station has one), a 36 mm person at each
// worker slot for scale, the planner's circles (red) and the generic building's footprint below head
// height (blue) on the ground.
//   ?look=cyberpunk|outpost|research|…  ?pal=0..  ?night=1  ?snow=1  ?cmp=1 (a second row: the generic ones)
//   ?kind=library (one, large)  ?nobody=1 (no people: see the fronts)  ?turn=1.2 (the camera turned about the building)
// (one live canvas, a scissored viewport per cell, one cell per task: a headless browser hands back a
// stale picture from toDataURL of a WebGL canvas, so nothing here goes through data URLs)
import {
  Box3, BoxGeometry, Color, DirectionalLight, Group, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera,
  PCFSoftShadowMap, PlaneGeometry, Quaternion, RingGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { createCharacterLayer } from "../src/scene/characters/index.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, mergeParts, triCount } from "../src/scene/geo.js";
import { makeKit } from "../src/scene/kit.js";
import { buildStation, STATION_DEFS, WORK_K, workHelpers } from "../src/scene/stations.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { WORKS } from "../src/scene/works.js";
import { WORK_KINDS, WORK_LOOKS, workFor } from "../src/scene/workLooks.js";
import { HOUSE_STYLES, PALETTES } from "../src/shared/styles.js";

const NAMES = { yard: "工坊区", engine: "机械区", library: "图书馆", observatory: "天文台", radioHut: "电台", guild: "公会大厅" };
const q = new URLSearchParams(location.search);
const look = HOUSE_STYLES[q.get("look")] ? q.get("look") : "cyberpunk";
const night = q.get("night") === "1", snow = q.get("snow") === "1", cmp = q.get("cmp") === "1", only = q.get("kind");
const nobody = q.get("nobody") === "1", turn = Number(q.get("turn") ?? 0) || 0;
const palI = Math.max(0, Number(q.get("pal") ?? 0)) % PALETTES[look].length;
const pal = PALETTES[look][palI];
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const sel = document.getElementById("look"), palSel = document.getElementById("pal");
for (const [id, info] of Object.entries(HOUSE_STYLES)) sel.add(new Option(`${info.name}${WORK_LOOKS[id] ? "" : "（通用）"}`, id, false, id === look));
for (const [i, p] of PALETTES[look].entries()) palSel.add(new Option(p.name, i, false, i === palI));
for (const [id, on] of [["night", night], ["snow", snow], ["cmp", cmp]]) {
  const box = document.getElementById(id);
  box.checked = on;
  box.onchange = () => go(id, box.checked ? 1 : 0);
}
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
sel.onchange = () => { q.delete("pal"); go("look", sel.value); };
palSel.onchange = () => go("pal", palSel.value);

// ---------------------------------------------------------------- measuring (as the island builds it)
const MM = new Matrix4().makeScale(0.001, 0.001, 0.001);
function emitter(out) {
  const kit = makeKit(out);
  const toon = (geo, hex, mat = MAT.plain, uv = null, opt = {}) =>
    kit.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) });
  const glass = (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit);
  return { kit, toon, glass };
}
/** the building alone: triangles (toon + outlines + glass), its box and what stands below head height (mm) */
function measure(fn) {
  const out = { toon: [], hull: [], lines: [], glass: [] };
  const { kit, toon, glass } = emitter(out);
  const P = workHelpers((g, ...a) => toon(g.applyMatrix4(MM), ...a), (g, hex, lit) => glass(g.applyMatrix4(MM), hex, lit), () => {}, WORK_K);
  fn(P, { pal, snow, look });
  kit.flush();
  const tris = [...out.toon, ...out.hull, ...out.glass].reduce((n, g) => n + triCount(g), 0);
  const all = new Box3(), low = new Box3(), H = 36, v = [new Vector3(), new Vector3(), new Vector3()];
  for (const g of [...out.toon, ...out.glass]) {
    const p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count;
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k).multiplyScalar(1000);
      for (let k = 0; k < 3; k++) {
        const a = v[k], b = v[(k + 1) % 3];
        all.expandByPoint(a);
        if (a.y <= H) low.expandByPoint(a);
        if ((a.y - H) * (b.y - H) < 0) low.expandByPoint(a.clone().lerp(b, (H - a.y) / (b.y - a.y)));
      }
    }
  }
  for (const g of [...out.toon, ...out.hull, ...out.glass]) g.dispose();
  return { tris, all, low };
}

// ---------------------------------------------------------------- the renderer
const kinds = WORK_KINDS.filter((k) => !only || only === k);
const cols =only ? (cmp ? 2 : 1) : cmp ? 6 : 3, rows = only ? 1 : cmp ? 2 : 2;
const CW = only ? 1100 : cmp ? 420 : 600, CH = only ? 820 : cmp ? 400 : 470, CAP = only ? 0 : 62;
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
scene.background = new Color(night ? 0x30384c : 0xeae6dc);
const W = worldUniforms(createLookUniforms());
W.uHazeK.value = 0;
W.uNightK.value = night ? 1 : 0;
if (night) W.uLight.value.setRGB(.31, .36, .53);
const toonM = toonMaterial(W), glassM = glassMaterial(W), outlineM = outlineMaterial(W);
glassM.uniforms.uNight.value = W.uNightK.value;
glassM.uniforms.uResY.value = CH;
outlineM.userData.uni.uResY.value = CH;
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(-.23, .41, .29);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -.16, right: .16, top: .2, bottom: -.16, near: .03, far: 1.5 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -.00018;
const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: .17 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -.00025;
ground.receiveShadow = true;
scene.add(sun, sun.target, ground);
const camera = new OrthographicCamera();
const ringMat = new MeshBasicMaterial({ color: 0xd0503a, transparent: true, opacity: .6 });
const boxMat = new MeshBasicMaterial({ color: 0x2f7fb8, transparent: true, opacity: .75 });
const puffMat = new MeshBasicMaterial({ color: night ? 0x8d93a6 : 0xb8bcc4, transparent: true, opacity: .55 });

/** 36 mm people at the station's worker slots, facing the camera side */
function addPeople(group, slots) {
  const frame = new Map([["scale", { position: new Vector3(), quaternion: new Quaternion(), groundY: 0, waterY: -.05 }]]);
  const layer = createCharacterLayer({ scene: group, capacity: slots.length, frameOf: (id) => frame.get(id) });
  layer.setLight(night ? { r: .61, g: .69, b: .85 } : { r: 1, g: 1, b: 1 });
  layer.setPeople(slots.map(([x, z], i) => ({ id: `p${i}`, islandId: "scale", target: [x * .001, z * .001], facing: .35, pose: "stand", prop: null, scale: 36 / 45.6, sub: false, tint: [0xb85f44, 0x4b6fb0][i % 2] })));
  layer.update(0, 0);
  layer.update(1.2, 1 / 30);
  return () => layer.dispose();
}

function draw(cell, lk, kind, generic, footprint) {
  const out = { toon: [], hull: [], lines: [], glass: [] }, puffs = [];
  const { kit, toon, glass } = emitter(out);
  buildStation(toon, { kind, x: 0, z: 0, yaw: 0 }, 0, snow, { look: generic ? undefined : lk, pal, glass, smoke: (p) => puffs.push(p) });
  kit.flush();
  const group = new Group();
  for (const [list, mat] of [[out.toon, toonM], [out.hull, outlineM], [out.glass, glassM]]) {
    const geo = mergeParts(list);
    if (!geo) continue;
    if (mat === toonM) geo.setAttribute("aLocal", geo.attributes.position);
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = mat === toonM;
    group.add(mesh);
  }
  for (const g of [...out.toon, ...out.hull, ...out.glass]) g.dispose();
  for (const [x, y, z] of puffs) for (let k = 0; k < 3; k++) {
    const m = new Mesh(new SphereGeometry(.0026 + k * .0012, 8, 6), puffMat);
    m.position.set(x + k * .0018, y + .003 + k * .004, z);
    group.add(m);
  }
  // the planner's circles and the generic footprint below head height
  const def = STATION_DEFS[kind];
  for (const [bx, bz, br] of def.blocks) {
    const ring = new Mesh(new RingGeometry(br * .001 - .0005, br * .001, 48), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(bx * .001, .0002, bz * .001);
    group.add(ring);
  }
  const f = footprint, t = .0005, cx = (f.min.x + f.max.x) / 2000, cz = (f.min.z + f.max.z) / 2000, w = (f.max.x - f.min.x) / 1000, d = (f.max.z - f.min.z) / 1000;
  for (const [bw, bd, x, z] of [[w, t, cx, f.min.z / 1000], [w, t, cx, f.max.z / 1000], [t, d, f.min.x / 1000, cz], [t, d, f.max.x / 1000, cz]]) {
    const m = new Mesh(new BoxGeometry(bw, .0003, bd), boxMat);
    m.position.set(x, .0003, z);
    group.add(m);
  }
  scene.add(group);
  // an orthographic view from the front right, fitted to everything but the people (they stand inside it)
  const center = new Box3().setFromObject(group).getCenter(new Vector3());
  camera.position.copy(center).add(new Vector3(.55, .5, 1).applyAxisAngle(new Vector3(0, 1, 0), turn).normalize().multiplyScalar(.8));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const ext = new Box3(), v = new Vector3(), m = new Matrix4();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let k = 0; k < pos.count; k++) ext.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m));
  });
  const size = ext.getSize(new Vector3()), mid = ext.getCenter(new Vector3());
  const h = CH - CAP, halfH = Math.max(size.y, size.x * h / CW, .001) * .53, halfW = halfH * CW / h, k = CAP / h;
  Object.assign(camera, { left: mid.x - halfW, right: mid.x + halfW, top: mid.y + halfH, bottom: mid.y - halfH * (1 + 2 * k), near: .005, far: 3 });
  camera.updateProjectionMatrix();
  const people = new Group();
  scene.add(people);
  const clean = nobody ? () => {} : addPeople(people, def.slots);
  const col = cell % cols, row = Math.floor(cell / cols), y = (rows - 1 - row) * CH;
  renderer.setViewport(col * CW, y, CW, CH);
  renderer.setScissor(col * CW, y, CW, CH);
  renderer.render(scene, camera);
  scene.remove(group, people);
  clean();
  group.traverse((o) => o.isMesh && o.geometry.dispose());
}

const list = [];
for (const kind of kinds) list.push([kind, false]);
if (cmp) for (const kind of kinds) list.push([kind, true]);
// (with ?cmp the generic row goes under the style's; on a 3-wide sheet the six fill two rows)
const order = cmp && !only ? [...kinds.map((k) => [k, false]), ...kinds.map((k) => [k, true])] : list;
for (const [i, [kind, generic]] of order.entries()) {
  const own = !generic && Object.hasOwn(WORK_LOOKS[look] ?? {}, kind);
  const base = measure(WORKS[kind]), mine = generic ? base : measure(workFor(look, kind));
  const cell = document.createElement("figure");
  cell.dataset.kind = kind;
  const cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = `${NAMES[kind]} · ${kind}`;
  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = generic ? "通用版" : own ? HOUSE_STYLES[look].name : "通用（本风格未定义）";
  b.append(tag);
  const s = mine.all.getSize(new Vector3()), ratio = mine.tris / base.tris;
  const tol = 1.5, outside = ["x", "z"].some((a) => mine.low.min[a] < base.low.min[a] - tol || mine.low.max[a] > base.low.max[a] + tol);
  const tall = mine.all.max.y > base.all.max.y * 1.4;
  for (const [bad, text] of [[ratio > 1.5, "超三角预算"], [outside, "超出占地"], [tall, "超高"]]) {
    if (!bad) continue;
    const warn = document.createElement("span");
    warn.className = "tag warn";
    warn.textContent = text;
    b.append(warn);
  }
  small.textContent = `宽×深×高 ${s.x.toFixed(0)}×${s.z.toFixed(0)}×${mine.all.max.y.toFixed(0)} mm · 近 ${mine.tris} △（通用 ${base.tris}，×${ratio.toFixed(2)}）· 远：共用方块`;
  cap.append(b, small);
  cell.append(cap);
  sheet.append(cell);
  draw(i, look, kind, generic, base.low);
  // (one viewport per task: a software GPU drops the context on one long frame)
  await new Promise((res) => setTimeout(res, 40));
}
document.querySelector("main").dataset.ready = "true";

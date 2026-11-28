// The cyberpunk kit side by side: the four tower kinds at 1/3/6/10/16 storeys, then the new shop
// buildings and the landmark spire, each with a little person for scale and its lot outlined on the
// ground. ?pal=0..3  ?night=1  ?far=1 (the overview models; a shop with none: build.js's plain block)
// ?snow=1  ?kind=slab (one row; with one ?floors, one big cell)  ?filler=beaconSpire (one, big)
// ?floors=1,3,6,10,16  ?view=city (7 × 7 lots of cyberLotSize, 16 storeys in the middle down to 2 at
// the edge, the spire grown 3.6× in the centre: the planner 2.0's skyline the islands cannot show yet)
// (one live canvas, a scissored viewport per cell, a cell per task: a headless browser hands back a
// stale picture from toDataURL of a WebGL canvas, and a software GPU drops the context on a long frame)
import {
  Box3, Color, DirectionalLight, Group, Matrix4, Mesh, OrthographicCamera, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { FILLER_NAMES } from "../src/client/planNames.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { TOWER_KINDS, TOWER_NAMES, cyberLotSize, cyberTower, lowCyberTower } from "../src/scene/cyber-kit.js";
import { FILLERS } from "../src/scene/fillers.js";
import { MAT, mergeParts } from "../src/scene/geo.js";
import { homeSize } from "../src/scene/houses.js";
import { makeKit } from "../src/scene/kit.js";
import { makeScale } from "../src/scene/scale.js";
import { workHelpers } from "../src/scene/stations.js";
import { glassMaterial, outlineMaterial, toonMaterial, worldUniforms } from "../src/scene/toon.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

const NEW_FILLERS = ["neonArcadeShops", "cornerScreenMall", "beaconSpire"];
const q = new URLSearchParams(location.search);
const view = q.get("view") === "city" ? "city" : "kit";
const night = q.get("night") === "1", far = q.get("far") === "1", snow = q.get("snow") === "1";
const palI = Math.abs(Number(q.get("pal") ?? 0)) % PALETTES.cyberpunk.length;
const pal = { ...PALETTES.cyberpunk[palI] };
const floorsList = (q.get("floors") ?? "1,3,6,10,16").split(",").map(Number).filter((n) => n >= 1 && n <= 40);
const kinds = TOWER_KINDS.filter((k) => !q.has("kind") || q.get("kind") === k);
document.body.classList.toggle("night", night);

// the controls reload the page with their values
const palSel = document.getElementById("pal");
for (const [i, p] of PALETTES.cyberpunk.entries()) palSel.add(new Option(p.name, i, false, i === palI));
document.getElementById("view").value = view;
for (const id of ["night", "far", "snow"]) document.getElementById(id).checked = q.get(id) === "1";
const go = (k, v) => { q.set(k, v); location.search = q.toString(); };
palSel.onchange = () => go("pal", palSel.value);
document.getElementById("view").onchange = (e) => go("view", e.target.value);
for (const id of ["night", "far", "snow"]) document.getElementById(id).onchange = (e) => go(id, e.target.checked ? 1 : 0);

const S = makeScale();
const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------------------------------------------------------------- one canvas, a viewport per cell
// (?filler=id: that one alone; with ?kind and one storey count, a cell is big enough to look at the details)
const only = q.get("filler");
const cells = view === "city" ? [{ kind: "city" }]
  : only ? [{ filler: only }]
  : [...kinds.flatMap((kind) => floorsList.map((floors) => ({ kind, floors }))),
    ...(q.has("kind") ? [] : NEW_FILLERS.map((id) => ({ filler: id })))];
const big = view === "city" || cells.length <= 2;
const cols = view === "city" ? 1 : Math.min(cells.length, floorsList.length), rows = Math.ceil(cells.length / cols);
const CW = view === "city" ? 1500 : big ? 900 : 360, CH = view === "city" ? 900 : big ? 1000 : 540, CAP = view === "city" ? 0 : 58;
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
scene.background = new Color(night ? 0x191b2c : 0xe4e1d9);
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

function countOf(out) { return [...out.toon, ...(out.hull ?? []), ...out.glass].reduce((n, g) => n + tri(g), 0); }

/** One home tower into `kit` at (x, z): returns its info and the lot. */
function home(kit, kind, floors, variant, lot = homeSize(S, "cyberpunk", floors, "cyberpunk")) {
  const h = { floors, pal, rnd: mulberry32(7 + variant), w: lot.w, d: lot.d, snow, look: "cyberpunk", variant, tower: kind };
  const info = far ? (lowCyberTower(kit, S, h, pal), cyberTower(makeKit({ toon: [], glass: [] }), S, h)) : cyberTower(kit, S, h);
  return { info, lot };
}

function filler(kit, id, k = 1) {
  const f = FILLERS.cyberpunk.find((x) => x.id === id);
  if (!f) return null;
  if (far && !f.buildLow) {
    // (as build.js draws one from afar: a plain block in the island's colours)
    const w = f.w / 1000, d = f.d / 1000, lh = (f.h / 1000) * (f.h > 90 ? 0.8 : 1);
    kit.box(w * 0.92, lh, d * 0.92, { y: lh / 2 }, pal.wall, MAT.wall);
    kit.box(w * 0.96, 0.004, d * 0.96, { y: lh + 0.002 }, pal.roof, MAT.roof);
    return f;
  }
  const sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
  const fn = far && f.buildLow ? f.buildLow : f.build;
  fn(workHelpers(
    (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo.applyMatrix4(sc), hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)) }),
    (geo, hex, lit = 1) => kit.glassGeo(geo.applyMatrix4(sc), {}, hex, lit),
    () => {}, 1,
  ), { pal, rnd: mulberry32(3), snow, level: 6, variant: 0, low: far });
  return f;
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

if (view === "kit") {
  for (const [i, c] of cells.entries()) {
    const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
    const kit = makeKit(out);
    const fig = document.createElement("figure"), cap = document.createElement("figcaption");
    const b = document.createElement("b"), small = document.createElement("small");
    let label, info, w, d;
    if (c.filler) {
      const f = filler(kit, c.filler);
      kit.flush();
      label = f ? `${FILLER_NAMES[f.id] ?? f.id} · ${f.id}` : `${c.filler}（未登记）`;
      if (f) { w = f.w / 1000; d = f.d / 1000; info = `Lv.${f.minLevel} · ${f.w}×${f.d}×${f.h} mm`; }
    } else {
      const r = home(kit, c.kind, c.floors, i);
      kit.flush();
      w = r.lot.w; d = r.lot.d;
      label = `${TOWER_NAMES[c.kind]} · ${c.floors} 层`;
      info = `占地 ${(w * 1000).toFixed(0)}×${(d * 1000).toFixed(0)} · 高 ${(r.info.top * 1000).toFixed(0)} mm`;
    }
    const tris = countOf(out);
    const ex = { toon: [], glass: [], hull: [] }, ek = makeKit(ex);
    if (w) lotLines(ek, w, d);
    ek.flush(0, 0, 0);
    // (the person stands at the lot's front corner, on the street side)
    person(ek);
    ek.flush((w ?? 0.05) / 2 + 0.012, 0, (d ?? 0.04) / 2 + 0.01);
    out.toon.push(...ex.toon);
    if (out.hull) out.hull.push(...ex.hull);
    draw(out, i, fit);
    b.textContent = label;
    small.textContent = `${info ?? ""} · ${far ? "远景" : "近景"} ${Math.round(tris)} 三角`;
    cap.append(b, small);
    fig.append(cap);
    sheet.append(fig);
    await new Promise((res) => setTimeout(res, 40));
  }
} else {
  // a block of towers on a grid of streets: storeys fall off from the middle (16) to the edge (2)
  const out = far ? { toon: [], glass: [] } : { toon: [], glass: [], hull: [] };
  const kit = makeKit(out);
  const N = 7, pitchX = 0.2, pitchZ = 0.16, rnd = mulberry32(11 + palI);
  let total = 0, count = 0;
  for (let gx = 0; gx < N; gx++) for (let gz = 0; gz < N; gz++) {
    const x = (gx - (N - 1) / 2) * pitchX, z = (gz - (N - 1) / 2) * pitchZ;
    const r = Math.hypot(x / pitchX, z / pitchZ) / ((N - 1) / 2 * Math.SQRT2);
    if (r < 0.01) {
      // (the landmark in the middle, grown — a filler's k — to stand over the 16-storey towers)
      const f = filler(kit, "beaconSpire", 3.6);
      kit.flush(x, 0, z, 0);
      if (f) continue;
    }
    const floors = Math.max(2, Math.min(16, Math.round(16 * Math.pow(1 - r, 1.6) * (0.75 + rnd() * 0.5))));
    const lot = cyberLotSize(S, floors);
    const yaw = gz < (N - 1) / 2 ? Math.PI : 0;
    home(kit, TOWER_KINDS[(gx * 3 + gz * 5) % 4], floors, gx * N + gz, lot);
    kit.flush(x, 0, z, yaw);
    count++;
  }
  // streets: a dark asphalt sheet with lighter kerbs under the towers
  const g = makeKit(out);
  g.box(N * pitchX + 0.1, 0.002, N * pitchZ + 0.1, { y: -0.001 }, night ? 0x24273a : 0x3b3f4e, MAT.plain, null, { hull: false });
  for (let gx = 0; gx < N; gx++) for (let gz = 0; gz < N; gz++) {
    g.box(pitchX * 0.86, 0.0012, pitchZ * 0.84, { x: (gx - (N - 1) / 2) * pitchX, y: 0.0006, z: (gz - (N - 1) / 2) * pitchZ }, night ? 0x3a3e54 : 0x6b7080, MAT.plain, null, { hull: false });
  }
  g.flush();
  total = countOf(out);
  draw(out, 0, (group) => {
    const camera = new PerspectiveCamera(32, CW / CH, 0.01, 20);
    camera.position.set(1.15, 1.25, 1.75);
    camera.lookAt(0, 0.16, 0);
    sun.position.set(-0.8, 1.6, 1.0);
    sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.05, far: 5 });
    sun.shadow.camera.updateProjectionMatrix();
    ground.scale.setScalar(4);
    renderer.render(scene, camera);
    void group;
  });
  const fig = document.createElement("figure"), cap = document.createElement("figcaption"), b = document.createElement("b"), small = document.createElement("small");
  b.textContent = `街区天际线 · ${count} 座塔楼 + 地标`;
  small.textContent = `中心 16 层 → 边缘 2 层 · 占地 cyberLotSize · ${far ? "远景" : "近景"} 共 ${Math.round(total)} 三角`;
  cap.append(b, small);
  fig.append(cap);
  sheet.append(fig);
}
document.querySelector("main").dataset.ready = "true";

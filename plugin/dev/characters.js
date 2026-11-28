/**
 * Dev page for the character layer (no build step: import map → node_modules/three).
 *
 * URL params
 *   pose=<name>          just that pose, close-up, seen from three sides (+ a sub-agent copy)
 *   zoom=overview|island|close   camera preset (default close; pose mode is always close)
 *   t=<seconds>          freeze animation at t (walkers are simulated up to t, then stop)
 *   n=<count>            stress: n people spread over the planet, some walking
 *   yaw=<deg> pitch=<deg> dist=<planet units>  camera overrides
 *   focus=<island id>    centre the close/island camera on another island (e.g. walk)
 *   labels=0  hud=0  walkers=0  shadows=0  ff=<seconds>  sub=1 (grid as sub-agents)  nolayer=1
 *   pack=<id>            character pack from ../packs/<id>/ (M2; default: the built-in chibi)
 *   anims=<id>           animation set from ../packs/<id>/anims.json (default: poses.js)
 *   light=<0..1>         day/night colour for toon packs (1 = noon)
 *   set=m3a              M3a's 12 poses in a grid, each at its station (station poses also get theirs in pose mode)
 *   stations=0           leave the stations out
 *
 * window.__chars = { layer, setPeople, fastForward, stats, checkInvariants, bench, render, setPack, setAnims }
 */
import {
  Color, CylinderGeometry, DirectionalLight, HemisphereLight, IcosahedronGeometry, Matrix4,
  Mesh, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3,
  WebGLRenderer, BoxGeometry, ConeGeometry, BufferAttribute, Points, PointsMaterial, BufferGeometry, Float32BufferAttribute,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createCharacterLayer, POSES, PROPS } from "../src/scene/characters/index.js";
import { DEFAULT_PROP } from "../src/scene/characters/poses.js";
import { STATION_DEFS, buildStation } from "../src/scene/stations.js";

/** M3a: the station each work pose reaches for (built in front of the person, as on an island) */
const STATION_OF = { build: "site", code: "desk", operate: "machine", blueprint: "blueprint", telescope: "telescope", whiteboard: "whiteboard", water: "flowers" };

const qs = new URLSearchParams(location.search);
const num = (k, d) => (qs.has(k) && Number.isFinite(+qs.get(k)) ? +qs.get(k) : d);
const ONLY = qs.get("pose");
const M3A = qs.get("set") === "m3a";
/** pose studio: views=front,side,back,34,left → one big copy per view (with pose=…; prop=none|<prop> overrides the prop) */
const VIEWS = ONLY && qs.get("views") ? qs.get("views").split(",").filter(Boolean) : null;
const VIEW_FACING = { front: 0, "34": -Math.PI / 4, side: -Math.PI / 2, back: Math.PI, left: Math.PI / 2, "34back": -Math.PI * 0.75 };
const STRESS = num("n", 0);
const ZOOM = ONLY ? "pose" : qs.get("zoom") || (STRESS ? "overview" : qs.get("set") === "m3a" ? "island" : "close");
const FREEZE = qs.has("t") ? num("t", 0) : null;
const SHOW_LABELS = qs.get("labels") !== "0" && ZOOM !== "overview";
const SHOW_HUD = qs.get("hud") !== "0";
const WALKERS = qs.get("walkers") !== "0" && !ONLY;
const SHADOWS = qs.get("shadows") !== "0";
const SUBGRID = qs.get("sub") === "1";
const G = 0.045;                 // grass top, island-local
const TINTS = [0x4c9aff, 0xff9f1c, 0x3ccb7f, 0xff5a5f, 0xb07cff, 0x2ec4b6, 0xf15bb5, 0xffd166, 0x7fd3e0, 0xef8354];

// ------------------------------------------------------------------ renderer, scene
const stage = document.getElementById("stage");
const labelsEl = document.getElementById("labels");
const hud = document.getElementById("hud");
if (!SHOW_HUD) hud.style.display = "none";
document.getElementById("sub").textContent = ONLY ? `pose = ${ONLY}` : STRESS ? `stress n = ${STRESS}` : `zoom = ${ZOOM}`;

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = SHADOWS;
renderer.shadowMap.type = PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x0b1030);
const camera = new PerspectiveCamera(38, 1, 0.005, 100);
scene.add(camera);
const hemi = new HemisphereLight(0xcfe4ff, 0x23314d, 1.1);
scene.add(hemi);
const sun = new DirectionalLight(0xfff1d6, 2.2);
sun.position.set(3, 4, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.004;
scene.add(sun, sun.target);
const headlight = new DirectionalLight(0xffffff, 0.45);
camera.add(headlight);
headlight.position.set(0, 0, 1);

// stars
{
  const n = 900, pos = new Float32Array(n * 3);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const v = new Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(30 + rnd() * 10);
    pos.set([v.x, v.y, v.z], i * 3);
  }
  const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  scene.add(new Points(g, new PointsMaterial({ color: 0xbfd2ff, size: 0.09, transparent: true, opacity: 0.8 })));
}

// ocean
const ocean = new Mesh(new IcosahedronGeometry(1, 24), new MeshStandardMaterial({ color: 0x3f9fc8, roughness: 0.85, flatShading: true }));
ocean.receiveShadow = true;
scene.add(ocean);

// ------------------------------------------------------------------ islands (stub of the real scene)
function paint(geo, hex) {
  const c = new Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute("color", new BufferAttribute(a, 3));
  return geo;
}
const islandMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
const UP = new Vector3(0, 1, 0);
/** id → { pos, quat, r, mesh, hut, door } */
const islands = new Map();
function addIsland(id, dir, r, { hut = null, trees = 0, seed = 1 } = {}) {
  dir = dir.clone().normalize();
  const quat = new Quaternion().setFromUnitVectors(UP, dir);
  const parts = [];
  parts.push(paint(new CylinderGeometry(r, r * 1.1, 0.125, 40).translate(0, 0.025 - 0.0625, 0), 0xf2dfa7));
  parts.push(paint(new CylinderGeometry(r * 0.92, r * 0.95, 0.02, 40).translate(0, G - 0.01, 0), 0x8bcb6a));
  let door = null;
  if (hut) {
    const [hx, hz] = hut;
    parts.push(paint(new BoxGeometry(0.05, 0.036, 0.044).translate(hx, G + 0.018, hz), 0xf1e3c6));
    parts.push(paint(new ConeGeometry(0.042, 0.032, 4).rotateY(Math.PI / 4).translate(hx, G + 0.036 + 0.016, hz), 0xc0573e));
    parts.push(paint(new BoxGeometry(0.014, 0.022, 0.002).translate(hx, G + 0.011, hz + 0.0225), 0x7a5232));
    door = [hx, hz + 0.032];
  }
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < trees; i++) {
    const a = (i / trees) * Math.PI * 2 + rnd() * 0.4, d = r * (0.7 + rnd() * 0.12);
    const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.9 - r * 0.25;
    if (z > -r * 0.1) continue; // keep the front clear
    parts.push(paint(new CylinderGeometry(0.0035, 0.0045, 0.02, 5).translate(x, G + 0.01, z), 0x7a5232));
    parts.push(paint(new ConeGeometry(0.017, 0.045, 7).translate(x, G + 0.0425, z), i % 2 ? 0x3f8f4a : 0x2f7a3e));
  }
  const mesh = new Mesh(mergeGeometries(parts, false), islandMat);
  mesh.position.copy(dir); mesh.quaternion.copy(quat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  islands.set(id, { id, pos: dir.clone(), quat, r, mesh, door });
  return islands.get(id);
}

const dirGrid = new Vector3(0, 0.42, 1).normalize();
const dirWalk = new Vector3(0.36, 0.62, 0.82);
addIsland("grid", dirGrid, ONLY ? 0.2 : M3A ? 0.26 : 0.24, { trees: ONLY || M3A ? 0 : 7, seed: 3 });
if (!ONLY) {
  addIsland("walk", dirWalk, 0.17, { hut: [0, -0.05], trees: 6, seed: 11 });
  addIsland("deco1", new Vector3(-0.5, 0.55, 0.75), 0.13, { hut: [0.0, -0.03], trees: 4, seed: 5 });
  addIsland("deco2", new Vector3(-0.15, -0.25, 1), 0.15, { hut: [0.02, -0.03], trees: 5, seed: 9 });
  addIsland("deco3", new Vector3(0.62, 0.05, 0.85), 0.12, { hut: [0, -0.03], trees: 4, seed: 13 });
  addIsland("deco4", new Vector3(-0.72, 0.0, 0.7), 0.11, { hut: [0, -0.02], trees: 3, seed: 17 });
  addIsland("deco5", new Vector3(0.1, 0.95, 0.3), 0.14, { hut: [0, -0.03], trees: 4, seed: 21 });
  addIsland("deco6", new Vector3(0.35, -0.45, 0.85), 0.12, { hut: [0, -0.03], trees: 3, seed: 23 });
}

function frameOf(id) {
  const isl = islands.get(id);
  return isl ? { position: isl.pos, quaternion: isl.quat, groundY: G, waterY: 0 } : null;
}
/** Stub router: straight line with a midpoint (the real scene walks round houses and trees). */
function route(_id, from, to) {
  return [[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [to[0], to[1]]];
}

// ------------------------------------------------------------------ the layer
const layer = createCharacterLayer({ scene, capacity: 64, frameOf, route });
async function setPack(id) {
  if (!id || id === "chibi") return layer.setPack("chibi");
  const pack = await (await fetch(`../packs/${id}/pack.json`, { cache: "no-store" })).json();
  return layer.setPack({ ...pack, base: `../packs/${id}/` });
}
async function setAnims(id) {
  if (!id || id === "default") return layer.setAnims(null);
  return layer.setAnims(await (await fetch(`../packs/${id}/anims.json`, { cache: "no-store" })).json());
}
let packInfo = null;
try {
  if (qs.get("pack")) packInfo = await setPack(qs.get("pack"));
  if (qs.get("anims")) await setAnims(qs.get("anims"));
} catch (err) { document.getElementById("sub").textContent += `  pack error: ${err.message}`; console.error(err); }
if (qs.has("light")) {
  const l = num("light", 1);
  layer.setLight({ r: l, g: l, b: Math.min(1, l * 1.25) });
  hemi.intensity = 1.1 * Math.max(0.28, l);
  sun.intensity = 2.2 * Math.max(0.22, l);
  headlight.intensity = 0.45 * Math.max(0.25, l);
}
if (packInfo) document.getElementById("sub").textContent += `  pack = ${packInfo.id}${qs.get("anims") ? `  anims = ${qs.get("anims")}` : ""}`;

const propFor = (pose) => DEFAULT_PROP[pose] ?? (pose === "stand" ? "antenna" : null);
const PROP_NOTE = { stand: "antenna", wave: "agent", think: "…", "raise-hand": "waiting", panic: "error", cheer: "flag", sleep: "doze", walk: "stroll" };

/** M3a: the 12 new poses, three rows of four, each at its station; chat in a pair */
function m3aPeople() {
  const rows = [["build", "operate", "blueprint", "whiteboard"], ["code", "telescope", "water", "radio"], ["sweep", "stretch", "stargaze", "chat"]];
  const xs = [-0.135, -0.045, 0.045, 0.135], zs = [-0.115, -0.005, 0.1];
  const list = [];
  let i = 0;
  rows.forEach((row, r) => row.forEach((pose, col) => {
    const tx = xs[col] + (pose === "chat" ? -0.012 : 0), tz = zs[r];
    list.push({
      id: `m-${pose}`, islandId: "grid", target: [tx, tz], facing: pose === "chat" ? Math.PI / 2 : 0, pose, prop: propFor(pose), loop: null,
      door: [tx, tz + 0.05], scale: 1, sub: false, tint: TINTS[i++ % TINTS.length], label: pose,
    });
    if (pose === "chat") list.push({ id: "m-chat-2", islandId: "grid", target: [tx + 0.023, tz], facing: -Math.PI / 2, pose, prop: null, loop: null, door: [tx, tz + 0.05], scale: 1, sub: false, tint: TINTS[i++ % TINTS.length] });
  }));
  return list;
}

/** grid island: 14 poses in a grid, fish on the shore to the right */
function gridPeople() {
  const list = [];
  // tall / jumping poses at the back, seated ones in front so nobody hides anybody
  const rows = [
    ["stand", "walk", "hammer", "carry", "wave"],
    ["lookout", "think", "raise-hand", "panic", "cheer"],
    ["sit", "sleep", "read", "type"],
  ];
  const xs = [-0.13, -0.065, 0, 0.065, 0.13];
  const zs = [-0.1, -0.02, 0.065];
  let i = 0;
  rows.forEach((row, r) => row.forEach((pose, col) => {
    const tx = xs[col] + (r > 0 ? 0.0325 : 0), tz = zs[r]; // rows 2 and 3 sit between the back-row people
    list.push({
      id: `g-${pose}`, islandId: "grid", target: [tx, tz], facing: 0, pose, prop: propFor(pose),
      loop: pose === "walk" ? [[tx - 0.02, tz - 0.012], [tx + 0.02, tz - 0.012], [tx + 0.02, tz + 0.012], [tx - 0.02, tz + 0.012]] : null,
      door: [tx, tz + 0.05], scale: SUBGRID ? 0.72 : 1, sub: SUBGRID, tint: TINTS[i++ % TINTS.length], label: pose,
    });
  }));
  // the fisher sits on the right-hand shore, facing the sea, so the line drops into the water
  list.push({ id: "g-fish", islandId: "grid", target: [0.213, 0.0], facing: Math.PI / 2, pose: "fish", prop: "rod", loop: null, door: [0.15, 0], scale: SUBGRID ? 0.72 : 1, sub: SUBGRID, tint: 0x2ec4b6, label: "fish" });
  return list;
}

/** pose mode: one pose seen from three sides, plus a sub-agent copy */
function poseOnly(pose) {
  const list = [];
  if (VIEWS) {
    // close-up studio (views=front,side,back,34,left): one full-size copy per view, side by side
    const n = VIEWS.length;
    const step = STATION_OF[pose] ? 0.062 : 0.042;
    const customLabel = qs.get("label");
    VIEWS.forEach((v, i) => {
      const x = (i - (n - 1) / 2) * step;
      const f = VIEW_FACING[v] ?? 0;
      const fishR = 0.172, fa = x * 3.2;
      list.push({
        id: `v-${i}`, islandId: "grid",
        target: pose === "fish" ? [fishR * Math.sin(fa), fishR * Math.cos(fa)] : [x, 0],
        facing: pose === "fish" ? fa + f : f, pose, prop: qs.has("prop") ? (qs.get("prop") === "none" ? null : qs.get("prop")) : propFor(pose),
        loop: null, door: [x, 0.1], scale: SUBGRID ? 0.72 : 1, sub: SUBGRID, tint: TINTS[i], label: customLabel ? `${customLabel} (${v})` : v,
      });
    });
    return list;
  }
  const facings = [0, -Math.PI / 4, -Math.PI / 2, -0.6]; // the 4th copy is a sub-agent, seen 3/4 from the front
  const xs = [-0.072, -0.024, 0.024, 0.072];
  const fishZ = pose === "fish" ? 0.168 : 0.0;
  facings.forEach((f, i) => {
    const sub = i === 3;
    list.push({
      id: `o-${i}`, islandId: "grid",
      // fishers sit on the shore facing the sea (the smaller sub-agent a little closer to the edge)
      target: pose === "fish" ? [(sub ? 0.181 : 0.172) * Math.sin(xs[i] * 3.2), (sub ? 0.181 : 0.172) * Math.cos(xs[i] * 3.2)] : [xs[i], 0],
      facing: pose === "fish" ? xs[i] * 3.2 : f, pose, prop: propFor(pose),
      loop: null, door: [xs[i], 0.1], scale: sub ? 0.72 : 1, sub, tint: TINTS[i], label: sub ? "sub-agent" : ["front", "3/4", "side", ""][i],
    });
  });
  return list;
}

// walkers on the second island: a schedule that keeps changing targets and poses
const W_SPOTS = { A: [-0.085, 0.045], B: [0.075, 0.05], C: [0.0, 0.105], D: [0.105, -0.015], E: [-0.105, -0.01] };
const W_POSES = [["hammer", "A"], ["type", "B"], ["wave", "C"], ["raise-hand", "D"], ["read", "E"], ["cheer", "C"], ["think", "A"], ["lookout", "B"]];
function walkerPeople(t) {
  const isl = islands.get("walk");
  const door = isl.door;
  const list = [];
  for (let k = 0; k < 3; k++) {
    const step = Math.floor(t / 2.6 + k * 0.33) + k * 3;
    const [pose, spot] = W_POSES[((step % W_POSES.length) + W_POSES.length) % W_POSES.length];
    const tgt = W_SPOTS[spot];
    const off = k * 0.012;
    list.push({ id: `w${k}`, islandId: "walk", target: [tgt[0] + off, tgt[1] - off], facing: 0.3 * (k - 1), pose, prop: propFor(pose), loop: null, door, scale: 1, sub: false, tint: TINTS[(k + 3) % TINTS.length] });
  }
  // a sub-agent helps w1, carrying boxes next to it
  const w1 = list[1];
  list.push({ id: "w1-sub", islandId: "walk", target: [w1.target[0] + 0.03, w1.target[1] + 0.012], facing: -0.6, pose: "carry", prop: "box", loop: null, door, scale: 0.72, sub: true, tint: 0x9aa5b8 });
  // a stroller round the hut
  list.push({ id: "w-stroll", islandId: "walk", target: [0, 0], facing: 0, pose: "walk", prop: null, loop: [[-0.09, -0.075], [-0.04, -0.118], [0.045, -0.118], [0.095, -0.075], [0.03, -0.09], [-0.035, -0.09]], door, scale: 1, sub: false, tint: 0xf15bb5 });
  // a guest that comes out of the door and goes back in
  if (Math.floor(t / 4) % 2 === 1) list.push({ id: "w-guest", islandId: "walk", target: [-0.035, 0.085], facing: 0.4, pose: "cheer", prop: "flag", loop: null, door, scale: 1, sub: false, tint: 0xffd166 });
  return list;
}

// stress: n people over all islands
function stressPeople(t, n) {
  const ids = [...islands.keys()];
  const list = [];
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const islandId = ids[i % ids.length];
    const isl = islands.get(islandId);
    const epoch = Math.floor(t / 3 + rnd()); // each person changes every ~3 s at its own moment
    let s2 = (i * 7919 + epoch * 104729) % 2147483647 || 1;
    const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
    const pose = POSES[Math.floor(r2() * POSES.length)];
    const a = r2() * Math.PI * 2, d = isl.r * 0.62 * Math.sqrt(r2());
    const sub = i % 9 === 8;
    list.push({
      id: `s${i}`, islandId, target: [Math.cos(a) * d, Math.sin(a) * d], facing: r2() * 6.28, pose, prop: propFor(pose),
      loop: pose === "walk" ? [[-0.04, -0.03], [0.04, -0.03], [0.04, 0.03], [-0.04, 0.03]] : null,
      door: isl.door ?? [0, 0], scale: sub ? 0.72 : 1, sub, tint: TINTS[i % TINTS.length],
    });
  }
  return list;
}

function peopleAt(t) {
  if (qs.get("nolayer") === "1") return [];
  if (STRESS) return stressPeople(t, STRESS);
  if (ONLY) return poseOnly(ONLY);
  if (M3A) return m3aPeople();
  const list = gridPeople();
  if (WALKERS) list.push(...walkerPeople(t));
  return list;
}

// ------------------------------------------------------------------ labels
const labelEls = new Map();
function syncLabels(list) {
  const want = new Set();
  if (SHOW_LABELS) for (const p of list) if (p.label) {
    want.add(p.id);
    let el = labelEls.get(p.id);
    if (!el) { el = document.createElement("div"); el.className = "lab"; labelsEl.appendChild(el); labelEls.set(p.id, el); }
    const note = p.prop && p.prop !== p.label ? p.prop : PROP_NOTE[p.label] ?? "";
    el.innerHTML = `${p.label}${note && !ONLY ? `<small>${note}</small>` : ""}`;
  }
  for (const [id, el] of labelEls) if (!want.has(id)) { el.remove(); labelEls.delete(id); }
}
const _a = new Vector3();
function placeLabels() {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const [id, el] of labelEls) {
    if (!layer.anchorOf(id, _a)) { el.style.transform = "translate(-9999px,0)"; continue; }
    _a.project(camera);
    const x = (_a.x * 0.5 + 0.5) * w, y = (-_a.y * 0.5 + 0.5) * h;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}

// ------------------------------------------------------------------ camera presets
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
function islandPoint(id, x, y, z) { const isl = islands.get(id); return new Vector3(x, y, z).applyQuaternion(isl.quat).add(isl.pos); }
function placeCamera() {
  const yaw = (num("yaw", 0) * Math.PI) / 180;
  camera.up.copy(ZOOM === "overview" ? UP : islands.get(islands.has(qs.get("focus")) ? qs.get("focus") : "grid").pos);
  if (ZOOM === "overview") {
    const d = num("dist", 3.9);
    const dir = new Vector3(0, 0.41, 0.91).normalize().applyAxisAngle(UP, yaw);
    camera.position.copy(dir.multiplyScalar(d));
    controls.target.set(0, 0, 0);
    if (SHADOWS) fitShadow(new Vector3(0, 0, 0), 1.35);
  } else {
    const preset = VIEWS ? [0.05 + (STATION_OF[ONLY] ? 0.05 : 0.034) * VIEWS.length, 9] : { island: [0.82, 42], close: [0.46, 31], pose: [0.25, 16] }[ZOOM] ?? [0.46, 31];
    const d = num("dist", preset[0]);
    const pitch = (num("pitch", preset[1]) * Math.PI) / 180;
    const targetLocal = VIEWS ? [0, G + 0.016, ONLY === "fish" ? 0.168 : STATION_OF[ONLY] ? 0.01 : 0.0] : M3A ? [0, G + 0.01, 0.0] : ZOOM === "pose" ? [0, G + 0.02, ONLY === "fish" ? 0.16 : 0.0] : ZOOM === "close" ? [0.035, G + 0.012, -0.012] : [0.02, G, 0.03];
    const off = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d);
    const focus = islands.has(qs.get("focus")) ? qs.get("focus") : "grid";
    const tgt = islandPoint(focus, ...(focus === "grid" ? targetLocal : [0, G + 0.01, 0.02]));
    const isl = islands.get(focus);
    camera.position.copy(off.applyQuaternion(isl.quat).add(tgt));
    controls.target.copy(tgt);
    if (SHADOWS) fitShadow(tgt, ZOOM === "island" ? 0.5 : 0.3);
  }
  controls.update();
}
/** Sun from the camera side, up and to the left (M1 design §6: the side you look at is always lit). */
function fitShadow(center, half) {
  const sc = sun.shadow.camera;
  sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 0.1; sc.far = 12;
  sc.updateProjectionMatrix();
  sun.target.position.copy(center);
  const view = camera.position.clone().sub(center).normalize();
  const up = camera.up.clone().normalize();
  const left = new Vector3().crossVectors(up, view).normalize();
  const dir = view.multiplyScalar(0.55).add(up.multiplyScalar(0.75)).add(left.multiplyScalar(0.45)).normalize();
  sun.position.copy(center).add(dir.multiplyScalar(4));
  sun.shadow.normalBias = half < 0.6 ? 0.0012 : 0.004;
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();
placeCamera();

// ------------------------------------------------------------------ clock, schedule
let simT = 0;
let lastSig = "";
let current = [];
function schedule(t) {
  const list = peopleAt(t);
  const sig = JSON.stringify(list.map((p) => [p.id, p.target, p.pose, p.prop, p.islandId, !!p.loop]));
  if (sig !== lastSig) { lastSig = sig; current = list; layer.setPeople(list); syncLabels(list); }
}
function setPeople(list) { lastSig = "manual"; current = list; layer.setPeople(list); syncLabels(list); }

schedule(0);
layer.update(0, 0);
if (qs.get("stations") !== "0") {
  const parts = [];
  for (const q of current) {
    const kind = STATION_OF[q.pose];
    if (!kind) continue;
    // the station placed so that its first slot is where this person stands, facing it
    const [sx, sz] = STATION_DEFS[kind].slots[0];
    const c = Math.cos(q.facing), sn = Math.sin(q.facing);
    buildStation((geo, hex) => { const g = geo.index ? geo.toNonIndexed() : geo; if (g.attributes.uv) g.deleteAttribute("uv"); parts.push(paint(g, hex)); }, { kind, x: q.target[0] - (sx * c + sz * sn) * 0.001, z: q.target[1] - (-sx * sn + sz * c) * 0.001, yaw: q.facing }, G, false);
  }
  if (parts.length) {
    const isl = islands.get("grid");
    const mesh = new Mesh(mergeGeometries(parts, false), islandMat);
    mesh.position.copy(isl.pos); mesh.quaternion.copy(isl.quat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
if (FREEZE != null) {
  // simulate up to t with the same schedule so walkers are caught mid-walk, then stop the clock
  const step = 1 / 60;
  while (simT + step <= FREEZE) { simT += step; schedule(simT); layer.update(simT, step); }
  simT = FREEZE;
  layer.update(simT, 0);
}
const ff0 = num("ff", 0);
if (ff0 > 0) layer.fastForward(ff0);

// ------------------------------------------------------------------ invariants, bench
let baseline = null;
function checkInvariants() {
  const bad = [];
  const pos = layer.positions();
  for (const p of pos) {
    if (![p.x, p.y, p.z, p.hop].every(Number.isFinite)) { bad.push(`${p.id}: NaN position`); continue; }
    if (!p.visible) continue;
    const off = p.y - p.hop - p.groundY;
    if (Math.abs(off) > 0.0012) bad.push(`${p.id} (${p.pose}): lowest point ${(off * 1000).toFixed(2)} cu off the ground (hop ${(p.hop * 1000).toFixed(1)})`);
    const isl = islands.get(p.islandId);
    if (isl && Math.hypot(p.x, p.z) > isl.r * 0.97) bad.push(`${p.id}: off the island (${Math.hypot(p.x, p.z).toFixed(3)} > ${isl.r})`);
  }
  // NaN in the instance matrices
  for (const m of layer.meshes()) {
    const a = m.instanceMatrix.array;
    for (let i = 0; i < m.count * 16; i++) if (!Number.isFinite(a[i])) { bad.push(`${m.name}: NaN in instance matrix`); break; }
  }
  const st = layer.stats();
  // body (torso, head, hair, hair back, eyes, 4 arm segments, hands, legs, tail) + hat + antenna + prop + line/bobber + rings + bricks
  // (M3a: the whiteboard strokes are the most a person adds: one per stroke of the plan)
  const perPerson = 1 + 1 + 1 + 1 + 1 + 4 + 2 + 2 + 1 + 1 + 1 + 1 + 2 + 3 + 12 + 17;
  if (st.instances > st.people * perPerson) bad.push(`instances ${st.instances} > ${st.people} people × ${perPerson}`);
  const maxCalls = st.pack === "chibi" ? 30 : 56; // packs: + optional slots, material groups, outlines (M3a: + 8 props)
  if (st.calls > maxCalls) bad.push(`layer draw calls ${st.calls} > ${maxCalls}`);
  const snap = { meshes: st.meshes, children: scene.children.length, geometries: renderer.info.memory.geometries, capacity: st.capacity };
  if (!baseline) baseline = snap;
  else for (const k of Object.keys(snap)) if (snap[k] > baseline[k]) bad.push(`${k} grew ${baseline[k]} → ${snap[k]}`);
  return { ok: bad.length === 0, bad, people: pos.length, stats: st, snap };
}

function bench(frames = 300) {
  const ts = new Float64Array(frames);
  let t = simT;
  for (let i = 0; i < frames; i++) {
    t += 1 / 60;
    const a = performance.now();
    layer.update(t, 1 / 60);
    ts[i] = performance.now() - a;
  }
  const sorted = Array.from(ts).sort((x, y) => x - y);
  const avg = sorted.reduce((x, y) => x + y, 0) / frames;
  renderer.render(scene, camera);
  const st = layer.stats();
  return {
    frames, people: st.people, avgUpdateMs: +avg.toFixed(3), p50: +sorted[frames >> 1].toFixed(3), p95: +sorted[Math.floor(frames * 0.95)].toFixed(3),
    layerCalls: st.calls, layerShadowCalls: st.shadowCalls, instances: st.instances, totalCalls: renderer.info.render.calls,
  };
}

// ------------------------------------------------------------------ loop
let last = performance.now();
const upd = new Float32Array(120); let updN = 0;
let frames = 0, fpsT = performance.now(), fps = 0;
function render() {
  renderer.render(scene, camera);
  placeLabels();
}
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); // rAF's timestamp can precede the last performance.now()
  last = now;
  if (FREEZE == null) { simT += dt; schedule(simT); }
  const a = performance.now();
  layer.update(simT, FREEZE == null ? dt : 0);
  upd[updN++ % upd.length] = performance.now() - a;
  render();
  frames++;
  if (now - fpsT > 500) { fps = Math.round((frames * 1000) / (now - fpsT)); frames = 0; fpsT = now; }
  if (SHOW_HUD && updN % 10 === 0) {
    const k = Math.min(updN, upd.length);
    let s = 0; for (let i = 0; i < k; i++) s += upd[i];
    const st = layer.stats();
    hud.textContent = `people ${st.people}  instances ${st.instances}\nlayer draw calls ${st.calls} (+${st.shadowCalls} shadow)  total ${renderer.info.render.calls}\nlayer update ${(s / k).toFixed(3)} ms  fps ${fps}  t ${simT.toFixed(2)}${FREEZE != null ? " (frozen)" : ""}\nmoving ${layer.isMoving()}`;
  }
}
// compile every program once with the real light setup: in headless Chrome, depth programs first built
// inside the shadow pass of frame 1 can report a transient link failure (they link fine a moment later)
renderer.compile(scene, camera);
requestAnimationFrame(tick);

window.__chars = {
  layer, setPeople, fastForward: (s) => layer.fastForward(s), stats: () => layer.stats(), checkInvariants, bench, render,
  camera, renderer, scene, POSES, PROPS, people: () => current, setPack, setAnims,
};

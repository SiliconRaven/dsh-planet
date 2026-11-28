// Standalone check for an M2 character pack (docs/M2-character-packs.md), without the plugin:
// loads packs/<id>/pack.json + model.glb, puts every slot at its rest-pose rig position (same maths as
// src/scene/characters/index.js), draws a two-step toon look plus an inverted-hull outline, and lets you orbit.
//
// URL: pack-viewer.html?pack=whale-maid
//   &view=front|three|back|side|face|small|top     camera preset (default three)
//   &yaw=0.3&pitch=0.4&roll=0                       head turn (HY, HP, HR, radians) to check the hair split
//   &blink=0.12                                      eye squash (EYE)        &pose=bend   bent elbows (armUpper/armLower)
//   &outline=0   &width=0.45   &clean=1 (no HUD)   &bg=bfc6d1
import {
  BackSide, Color, Group, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, SRGBColorSpace, Vector3,
  WebGLRenderer, Euler, MeshBasicMaterial,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const DIM = {
  LEG: 12, HIP_X: 3.3, TORSO_BOTTOM: -3.2, NECK: 14.2, SHOULDER_X: 5.2, SHOULDER_Y: 10.4, ARM: 10,
  HEAD_CY: 9.4, EYE_Y: 8.0, EYE_Z: 9.05, HEAD_TOP: 19.4, HAT_TOP: 20.4,
};
const REST = { L: [10.2, 3.0, 1.0], R: [-10.2, 3.0, 1.0], LP: [1, -0.5, -0.3], RP: [-1, -0.5, -0.3] };
// light from the upper front left of the figure, as in the Blender toon renders (toonify.py LIGHT_DIR, Y up)
const LIGHT = new Vector3(-0.42, 0.66, 0.62).normalize();

const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const packId = q.get("pack") || "whale-maid";
const view = q.get("view") || "three";
if (q.get("clean") === "1") document.body.classList.add("clean");
const bg = "#" + (q.get("bg") || "bfc6d1");
document.body.style.background = bg;

const stage = document.getElementById("stage");
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = SRGBColorSpace;
stage.appendChild(renderer.domElement);
const scene = new Scene();
scene.background = new Color(bg);
const camera = new PerspectiveCamera(22, 1, 0.5, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// ---------------------------------------------------------------- materials
const VS = /* glsl */`
varying vec3 vN; varying vec3 vCol; varying vec2 vUv;
void main() {
  vN = normalize(mat3(modelMatrix) * normal);
#ifdef USE_COLOR
  vCol = color;
#else
  vCol = vec3(1.0);
#endif
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FS = /* glsl */`
uniform vec3 lightDir; uniform vec3 deep; uniform vec3 soft; uniform sampler2D map; uniform float hasMap;
varying vec3 vN; varying vec3 vCol; varying vec2 vUv;
float ease(float t) { t = clamp(t, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
void main() {
  vec3 base = vCol;
  if (hasMap > 0.5) base *= texture2D(map, vUv).rgb;
  float h = dot(normalize(vN), lightDir) * 0.5 + 0.5;
  vec3 r = h < 0.40 ? deep : (h < 0.50 ? mix(deep, soft, ease((h - 0.40) / 0.10)) : mix(soft, vec3(1.0), ease((h - 0.50) / 0.03)));
  gl_FragColor = vec4(base * r, 1.0);
  #include <colorspace_fragment>
}`;
const INK_VS = /* glsl */`
uniform float width;
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normalize(normal) * width, 1.0); }`;
const INK_FS = /* glsl */`
uniform vec3 ink;
void main() { gl_FragColor = vec4(ink, 1.0);
  #include <colorspace_fragment>
}`;

/** "#RRGGBB" read as raw 0..1 multipliers (the toon ramp factors are not colour-managed). */
function rawHex(h) {
  const n = parseInt(String(h).replace("#", ""), 16);
  return new Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function toonMaterial(src, look) {
  if (src.isMeshBasicMaterial) { // KHR_materials_unlit (eyes): keep it, just no tone mapping
    const m = src.clone();
    m.toneMapped = false;
    return m;
  }
  const ex = src.userData || {};
  const flat = ex.toonShadow === "none";
  const deep = flat ? new Vector3(1, 1, 1) : rawHex(ex.toonShadow || look.shadow || "#9496CC");
  const soft = deep.clone().lerp(new Vector3(1, 1, 1), 0.45);
  return new ShaderMaterial({
    vertexColors: !!src.vertexColors,
    uniforms: {
      lightDir: { value: LIGHT }, deep: { value: deep }, soft: { value: soft },
      map: { value: src.map || null }, hasMap: { value: src.map ? 1 : 0 },
    },
    vertexShader: VS, fragmentShader: FS,
  });
}

function inkMaterial(color, width) {
  return new ShaderMaterial({
    side: BackSide,
    uniforms: { ink: { value: new Color(color) }, width: { value: width } },
    vertexShader: INK_VS, fragmentShader: INK_FS,
  });
}

// ---------------------------------------------------------------- rig maths (index.js)
const DOWN = new Vector3(0, -1, 0);
const T = (x, y, z) => new Matrix4().makeTranslation(x, y, z);
const MIRROR = new Matrix4().makeScale(-1, 1, 1);

function armMatrices(D, side, target, bend, pole) {
  const sx = side === 0 ? 1 : -1;
  const sh = new Vector3(sx * D.SHOULDER_X, D.SHOULDER_Y, 0);
  const d = new Vector3(...target).sub(sh);
  let len = d.length();
  if (len < 1e-5) { d.set(0, -1, 0); len = 1; }
  const L = (len > D.ARM ? len : D.ARM) * (1 + 0.4 * bend);
  const out = { segs: [], hand: null };
  if (bend > 0.02 && L > len * 1.02 && len <= D.ARM * 1.6) {
    const hand = new Vector3(...target);
    const u = d.clone().divideScalar(len);
    const p = new Vector3(...pole);
    p.addScaledVector(u, -p.dot(u));
    let pl = p.length();
    if (pl < 1e-4) { p.set(sx, 0, 0); pl = 1; }
    const half = L * 0.5, x = len * 0.5, hh = Math.sqrt(half * half - x * x);
    const elbow = sh.clone().addScaledVector(u, x).addScaledVector(p, hh / pl);
    const up = elbow.clone().sub(sh).divideScalar(half);
    out.segs.push({ kind: "upper", m: new Matrix4().compose(sh, new Quaternion().setFromUnitVectors(DOWN, up), new Vector3(1, half / D.ARM, 1)) });
    const lo = hand.clone().sub(elbow).divideScalar(half);
    out.segs.push({ kind: "lower", m: new Matrix4().compose(elbow, new Quaternion().setFromUnitVectors(DOWN, lo), new Vector3(1, half / D.ARM, 1)) });
    out.hand = hand;
  } else {
    const l = Math.min(Math.max(len, D.ARM * 0.7), D.ARM * 1.45);
    const dir = d.clone().divideScalar(len);
    out.segs.push({ kind: "arm", m: new Matrix4().compose(sh, new Quaternion().setFromUnitVectors(DOWN, dir), new Vector3(1, l / D.ARM, 1)) });
    out.hand = sh.clone().addScaledVector(dir, l);
  }
  return out;
}

// ---------------------------------------------------------------- load + assemble
const hud = document.getElementById("hud");
document.getElementById("sub").textContent = packId;

async function main() {
  const base = `../packs/${packId}/`;
  const pack = await fetch(base + "pack.json").then((r) => r.json());
  const D = { ...DIM, ...(pack.dims || {}) };
  const gltf = await new GLTFLoader().loadAsync(base + pack.model);
  const look = pack.look || {};
  const width = num("width", look.outline?.width ?? 0.45);
  const showInk = q.get("outline") !== "0";
  const inkDefault = look.outline?.color || "#15132A";

  const parts = {}, tris = {};
  for (const [slot, node] of Object.entries(pack.parts)) {
    const o = gltf.scene.getObjectByName(node);
    if (!o || !o.isMesh) { console.warn("missing part", slot, node); continue; }
    const mat = toonMaterial(o.material, look);
    const ex = o.material.userData || {};
    const ink = ex.outline === "none" ? null : inkMaterial(ex.outline || inkDefault, width);
    parts[slot] = { geo: o.geometry, mat, ink };
    tris[slot] = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  }

  const root = new Group();
  scene.add(root);
  function place(slot, m, mirror = false) {
    const p = parts[slot];
    if (!p) return;
    const g = new Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(mirror ? m.clone().multiply(MIRROR) : m);
    g.add(new Mesh(p.geo, p.mat));
    if (p.ink && showInk) g.add(new Mesh(p.geo, p.ink));
    root.add(g);
  }

  const torso = T(0, D.LEG, 0);
  const neck = torso.clone().multiply(T(0, D.NECK, 0));
  const head = neck.clone().multiply(new Matrix4().makeRotationFromEuler(new Euler(num("pitch", 0), num("yaw", 0), num("roll", 0), "YXZ")));
  place("torso", torso);
  place("tail", torso);
  place("hairBack", neck);
  place("head", head);
  place("hair", head);
  place("eyes", head.clone().multiply(T(0, D.EYE_Y, D.EYE_Z)).multiply(new Matrix4().makeScale(1, Math.max(0.08, num("blink", 1)), 1)));
  place("leg", T(D.HIP_X, D.LEG, 0));
  place("leg", T(-D.HIP_X, D.LEG, 0), true);
  const bent = q.get("pose") === "bend";
  const targets = bent ? [[4.6, 13.0, 6.5], [-10.5, 6.0, 2.5]] : [REST.L, REST.R];
  const bends = bent ? [0.9, 0.7] : [0, 0];
  const poles = bent ? [[1, -0.6, 0.2], [-1, -0.5, -0.3]] : [REST.LP, REST.RP];
  for (let side = 0; side < 2; side++) {
    const a = armMatrices(D, side, targets[side], bends[side], poles[side]);
    for (const s of a.segs) {
      const slot = s.kind === "arm" ? "arm" : parts[s.kind === "upper" ? "armUpper" : "armLower"] ? (s.kind === "upper" ? "armUpper" : "armLower") : "arm";
      place(slot, torso.clone().multiply(s.m));
    }
    place("hand", torso.clone().multiply(T(a.hand.x, a.hand.y, a.hand.z)), side === 1);
  }

  // camera presets
  const tgt = new Vector3(0, 25, 0);
  const headC = new Vector3(0, D.LEG + D.NECK + D.HEAD_CY * 0.62, 4);
  const at = {
    front: [new Vector3(0, 27, 150), tgt], back: [new Vector3(0, 27, -150), tgt], side: [new Vector3(150, 27, 0), tgt],
    three: [new Vector3(150 * Math.sin(0.6), 40, 150 * Math.cos(0.6)), tgt],
    face: [headC.clone().add(new Vector3(9, 3, 62)), headC], top: [new Vector3(60, 150, 90), tgt],
    small: [new Vector3(520 * Math.sin(0.6), 240, 520 * Math.cos(0.6)), tgt],
  }[view] || [new Vector3(150 * Math.sin(0.6), 40, 150 * Math.cos(0.6)), tgt];
  const vec = (k) => (q.has(k) ? new Vector3(...q.get(k).split(",").map(Number)) : null);
  camera.position.copy(vec("cam") || at[0]);
  controls.target.copy(vec("at") || at[1]);
  if (view === "face") camera.fov = 16;
  if (q.has("fov")) camera.fov = num("fov", 22);
  camera.updateProjectionMatrix();
  controls.update();

  const person = Object.keys(tris).reduce((s, k) => s + (["leg", "hand"].includes(k) ? 2 * tris[k] : ["arm", "armUpper", "armLower"].includes(k) ? 0 : tris[k]), 0)
    + 2 * Math.max(tris.arm || 0, (tris.armUpper || tris.arm || 0) + (tris.armLower || tris.arm || 0));
  hud.textContent = Object.entries(tris).map(([k, v]) => `${k.padEnd(9)} ${String(v).padStart(5)}`).join("\n")
    + `\nperson   ${String(person).padStart(6)}  (bent arms, mirrored leg/hand)`;
  window.__stats = { tris, person, dims: D };
}

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
let frames = 0;
main().then(() => {
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
    if (++frames === 3) window.__ready = true;
  });
}).catch((e) => { hud.textContent = "error: " + e.message; console.error(e); window.__ready = true; });

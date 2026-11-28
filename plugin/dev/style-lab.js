/**
 * Style lab (M3 §2): the same island drawn five ways, with the whale maid on it.
 * No build step: import map → node_modules/three; scene modules are imported read-only.
 *
 * URL params
 *   style=a|b|c|d|e a 现状 (the real scene's geometry and materials), b 赛璐璐, c 柔和动画背景,
 *                   d 二次元三渲二 (painted cel world, rock cliff, leaf cards, sky, bloom), e 厚涂动画背景 (D, painterly)
 *   hour=<0..24>    day/night through the real sky.applyHour (default 13)
 *   cam=island|close   island view, or close on the standing maid with the house behind her
 *   dist= pitch=<deg> az=<rad>   camera overrides;  t=<seconds> freeze the clock (default: running;
 *                   a frozen clock stops drawing after 6 frames unless live is set)  debug: log frame times
 *   seed=<n>        island seed;  hud=0  outline=0 (hide world outlines, B/C)  px=<n> outline width
 *
 * window.__ready = true once the pack is on screen and a frame has rendered.
 * window.__lab = { stats(), scene, camera, renderer, layer, layout }
 */
import {
  Color, DirectionalLight, Group, HemisphereLight, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { buildIslandGeometry, GROUND_Y, layoutIsland, routeOn } from "../src/scene/islands.js";
import { createSky } from "../src/scene/sky.js";
import { createCharacterLayer } from "../src/scene/characters/index.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { smoothstep, yawOf } from "../src/scene/util.js";
import { coastSdfTexture, toonOceanMaterial, worldOutlineMaterial, worldToonMaterial } from "./style-lab-toon.js";
import { buildStyledIsland, LOOKS, mergeParts } from "./style-lab-world.js";
import { buildAnimeIsland } from "./style-lab-anime.js";
import { ANIME_LOOKS, createAnimeWorld } from "./style-lab-anime-fx.js";

const qs = new URLSearchParams(location.search);
const num = (k, d) => (qs.has(k) && Number.isFinite(+qs.get(k)) ? +qs.get(k) : d);
const STYLE = ["a", "b", "c", "d", "e"].includes(qs.get("style")) ? qs.get("style") : "b";
const HOUR = num("hour", 13);
const CAM = qs.get("cam") === "close" ? "close" : "island";
const FREEZE = qs.has("t") ? num("t", 0) : null;
const SEED = num("seed", 3964193037) >>> 0;
const DEBUG = qs.has("debug");
const NAMES = { a: "A · 现状", b: "B · 赛璐璐", c: "C · 柔和动画背景", d: "D · 二次元三渲二", e: "E · 厚涂动画背景" };
const DEG = Math.PI / 180;

const stage = document.getElementById("stage");
const hud = document.getElementById("hud");
if (qs.get("hud") === "0") { hud.style.display = "none"; document.getElementById("nav").style.display = "none"; }
hud.innerHTML = `${NAMES[STYLE]}<small>${String(Math.floor(HOUR)).padStart(2, "0")}:${String(Math.round((HOUR % 1) * 60)).padStart(2, "0")} · ${CAM === "close" ? "近景" : "岛视角"}</small>`;
{
  const nav = document.getElementById("nav");
  const link = (label, over) => {
    const p = new URLSearchParams(qs);
    for (const [k, v] of Object.entries(over)) p.set(k, v);
    const a = document.createElement("a");
    a.href = `?${p}`; a.textContent = label;
    if (Object.entries(over).every(([k, v]) => (qs.get(k) ?? { style: "b", hour: "13", cam: "island" }[k]) === v)) a.className = "on";
    nav.append(a);
  };
  link("A", { style: "a" }); link("B", { style: "b" }); link("C", { style: "c" }); link("D", { style: "d" }); link("E", { style: "e" });
  link("白天", { hour: "13" }); link("夜晚", { hour: "22" }); link("岛", { cam: "island" }); link("近景", { cam: "close" });
}

// ------------------------------------------------------------------ renderer, lights, sky (as src/scene/index.js)
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(36, 1, 0.01, 100);
scene.add(camera);
const hemi = new HemisphereLight(0xd6e8ff, 0x31415f, 1.1);
scene.add(hemi);
const sun = new DirectionalLight(0xfff3dc, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 2, far: 8 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.008;
scene.add(sun, sun.target);
const fill = new DirectionalLight(0xffffff, 0.35);
fill.position.set(0, 0, 1);
camera.add(fill);
const lights = { hemi, sun, fill };
const sky = createSky(scene);

// ------------------------------------------------------------------ the island and where the maids are
const DIR = new Vector3(0, 1, 0);
const QUAT = new Quaternion();
const isl = { id: "lab", kind: "project", residents: 9, houses: 1, seed: SEED, wsl: false, slot: 0, active7d: true };
const L = layoutIsland(isl);
const root = new Group();
root.position.copy(DIR);
root.quaternion.copy(QUAT);
scene.add(root);
root.updateMatrixWorld(true);

const house = L.houses[0];
// the island camera looks at the house front from across the plaza, turned a little
const camAz = house.a + Math.PI + num("az", 0.5);
const camH = [Math.cos(camAz), Math.sin(camAz)];
const towardCam = (p) => p[0] * camH[0] + p[1] * camH[1];
const standAt = [...house.front].sort((p, q) => towardCam(q) - towardCam(p))[0];
// she faces between the island camera (front axis + 0.5 rad) and the close camera (− 0.55 rad)
const frontAz = house.a + Math.PI;
const standFacing = yawOf(Math.cos(frontAz - 0.05), Math.sin(frontAz - 0.05));
const sitAt = [...L.spots.sit].sort((p, q) => towardCam(q) - towardCam(p))[0];
const sitFacing = yawOf(camH[0], camH[1]) + 0.65;

// ------------------------------------------------------------------ world, per style
const U = createLookUniforms(); // the world's own copy of the maid's light uniforms
const worldMeshes = [];
let glowPts = [];
let glassU = null;
let oceanMat = null;
let outlineMat = null;
let fx = null; // D / E: their own world, sky and post chain
const named = (m, name) => { m.name = name; worldMeshes.push(m); return m; };

if (STYLE === "a") {
  const local = buildIslandGeometry(isl, L);
  const islandMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true });
  const land = named(new Mesh(local.geometry, islandMat), "land");
  land.castShadow = land.receiveShadow = true;
  const shelf = named(new Mesh(local.shelf, sky.shelfMat), "shelf");
  shelf.receiveShadow = true;
  const win = named(new Mesh(local.windows, sky.litMat), "windows");
  root.add(land, shelf, win);
  named(sky.ocean, "ocean");
  for (const h of L.houses) glowPts.push([h.x - Math.cos(h.a) * 0.006, GROUND_Y + 0.052, h.z - Math.sin(h.a) * 0.006]);
} else if (STYLE === "d" || STYLE === "e") {
  const extra = [{ x: standAt[0], z: standAt[1], rad: 0.013 }, { x: sitAt[0], z: sitAt[1], rad: 0.016 }];
  const built = buildAnimeIsland(L, isl, extra);
  glowPts = [];
  fx = createAnimeWorld({ look: ANIME_LOOKS[STYLE], U, scene, root, sky, renderer, camera, built, named });
  fx.setRef(new Vector3(-camH[0], 0, -camH[1]));
  window.__built = built.stats;
} else {
  const look = LOOKS[STYLE];
  const extra = [{ x: standAt[0], z: standAt[1], rad: 0.013 }, { x: sitAt[0], z: sitAt[1], rad: 0.016 }];
  const built = buildStyledIsland(look, L, isl, extra);
  glowPts = built.glowPts;
  const toonMat = worldToonMaterial({ U, steps: look.steps, shadow: look.shadow, rim: look.rim });
  outlineMat = worldOutlineMaterial({ U, ...look.outline, px: num("px", look.outline.px) });
  const terrain = named(new Mesh(mergeParts(built.parts.terrain), toonMat), "terrain");
  terrain.receiveShadow = true;
  const land = named(new Mesh(mergeParts(built.parts.toon), toonMat), "props");
  land.castShadow = land.receiveShadow = true;
  root.add(terrain);
  const hull = named(new Mesh(mergeParts(built.parts.hull), outlineMat), "outline");
  hull.visible = qs.get("outline") !== "0";
  const glassMat = new MeshBasicMaterial({ vertexColors: true });
  glassU = { uNight: { value: 0 }, uWarm: { value: new Color(0xffd27a) } };
  glassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = U.uLight;
    Object.assign(sh.uniforms, glassU);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uLight;\nuniform float uNight;\nuniform vec3 uWarm;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb = mix( diffuseColor.rgb * uLight, uWarm * 1.2, uNight );");
  };
  const glass = named(new Mesh(mergeParts(built.parts.glass), glassMat), "glass");
  root.add(land, hull, glass);
  // clouds (C): behind the island as seen from the island camera, high enough to clear it
  if (built.cloud && qs.get("clouds") !== "0") {
    // over the sea to the sides of the island, low enough to sit between the island and the horizon
    const back = [-camH[0], -camH[1]], side = [-camH[1], camH[0]];
    const at = (b, s) => [back[0] * b + side[0] * s, back[1] * b + side[1] * s];
    const [x1, z1] = at(num("c1b", -0.03), num("c1s", 0.29));
    const [x2, z2] = at(num("c2b", 0.02), num("c2s", -0.31));
    built.cloud(x1, num("c1y", 0.035), z1, 1.2, camAz);
    built.cloud(x2, num("c2y", 0.03), z2, 0.85, camAz + 0.5);
    const cloudMat = worldToonMaterial({ U, steps: 3, shadow: "#C4CBEF", rim: 0.25 });
    const clouds = named(new Mesh(mergeParts(built.parts.cloudToon), cloudMat), "clouds");
    const cloudLines = named(new Mesh(mergeParts(built.parts.cloudHull), outlineMat), "cloud-outline");
    root.add(clouds, cloudLines);
  }
  // toon ocean instead of the real one
  sky.ocean.visible = false;
  const sdf = coastSdfTexture(built.coast.waterR);
  oceanMat = toonOceanMaterial({ U, sdf, colors: look.water, soft: look.soft, time: sky.time });
  oceanMat.uniforms.uIslandInv.value = root.matrixWorld.clone().invert();
  scene.add(named(new Mesh(new IcosahedronGeometry(1, 40), oceanMat), "ocean"));
}

// ------------------------------------------------------------------ the maids
const layer = createCharacterLayer({
  scene, capacity: 8,
  frameOf: (id) => (id === "lab" ? { position: DIR, quaternion: QUAT, groundY: GROUND_Y } : null),
  route: (_id, from, to) => routeOn(L, from, to),
});
let packError = null;
try {
  const pack = await (await fetch("../packs/whale-maid/pack.json", { cache: "no-store" })).json();
  await layer.setPack({ ...pack, base: "../packs/whale-maid/" });
  layer.setAnims(await (await fetch("../packs/maid/anims.json", { cache: "no-store" })).json());
} catch (err) { packError = err; console.error(err); hud.innerHTML += ` <small>pack error: ${err.message}</small>`; }
layer.setPeople([
  { id: "maid-stand", islandId: "lab", target: standAt, facing: standFacing, pose: "stand", prop: null, loop: null, door: house.door, scale: 1, sub: false, tint: 0x4c9aff },
  { id: "maid-sit", islandId: "lab", target: sitAt, facing: sitFacing, pose: "sit", prop: null, loop: null, door: house.door, scale: 1, sub: false, tint: 0xff9f1c },
]);

// ------------------------------------------------------------------ day / night (as the real scene)
const toonOf = (out) => out.setRGB(
  hemi.color.r * hemi.intensity * 0.55 + sun.color.r * sun.intensity * 0.2,
  hemi.color.g * hemi.intensity * 0.55 + sun.color.g * sun.intensity * 0.2,
  hemi.color.b * hemi.intensity * 0.55 + sun.color.b * sun.intensity * 0.2);
sky.applyHour(12, lights, null);
const toonNoon = toonOf(new Color());
const dayF = sky.applyHour(HOUR, lights, stage);
{
  const now = toonOf(new Color());
  const k = (a, b) => Math.min(1.05, Math.max(0.32, a / b));
  const tl = { r: k(now.r, toonNoon.r), g: k(now.g, toonNoon.g), b: k(now.b, toonNoon.b) };
  layer.setLight(tl);
  U.uLight.value.setRGB(tl.r, tl.g, tl.b);
  if (glassU) glassU.uNight.value = 1 - smoothstep(0.15, 0.8, dayF.day);
  if (fx) fx.setHour(dayF);
}
sky.setGlows(glowPts.map(([x, y, z]) => new Vector3(x, y, z).applyMatrix4(root.matrixWorld)));

// ------------------------------------------------------------------ camera
const local = (x, y, z) => new Vector3(x, y, z).applyMatrix4(root.matrixWorld);
const drawSize = new Vector2();
function placeCamera() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(drawSize);
  if (outlineMat) outlineMat.userData.uni.uResY.value = drawSize.y;
  let target, az, pitch, dist;
  if (CAM === "island") {
    target = local(camH[0] * 0.035, GROUND_Y, camH[1] * 0.035);
    az = camAz; pitch = num("pitch", 38) * DEG; dist = num("dist", 0.8);
  } else {
    // in front of the house, a little off its axis, low: the maid with the house and trees behind
    const k = 0.35;
    target = local(standAt[0] + (house.x - standAt[0]) * k, GROUND_Y + 0.016, standAt[1] + (house.z - standAt[1]) * k);
    az = frontAz + num("az2", -0.55); pitch = num("pitch", 11) * DEG; dist = num("dist", 0.16);
  }
  const off = new Vector3(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch)).multiplyScalar(dist).applyQuaternion(QUAT);
  camera.position.copy(target).add(off);
  camera.up.copy(DIR);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  // sun: the real scene's (camera's upper left); B/C put it exactly on the maid's view-space light
  // direction, so cast shadows and the toon ramp agree
  const v = new Vector3();
  if (STYLE === "a") {
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    v.copy(camera.position).normalize().multiplyScalar(0.8).addScaledVector(up, 0.55).addScaledVector(right, -0.45).normalize();
  } else v.copy(U.uLightDir.value).transformDirection(camera.matrixWorld);
  if (STYLE === "a" || qs.get("tightShadow") === "0") {
    sun.position.copy(v).multiplyScalar(5);
    sun.target.position.set(0, 0, 0);
  } else {
    // cel shadows want crisp edges: fit the shadow camera to this island (as an island-view mode could)
    const c = local(0, GROUND_Y, 0);
    Object.assign(sun.shadow.camera, { left: -0.34, right: 0.34, top: 0.34, bottom: -0.34, near: 0.5, far: 3.5 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = 0.0015;
    sun.shadow.radius = 1.5;
    sun.position.copy(c).addScaledVector(v, 2);
    sun.target.position.copy(c);
  }
  sun.target.updateMatrixWorld();
  // the atmosphere shell fades out near the surface (real scene: (|camera| − 1.5) / 1.1). This island
  // camera is closer than the real island view, where |camera| ≈ 2.13 → 0.57: use that value, or the
  // faint shell shows as a dark ring above the horizon. Close up it is 0, as in the real scene.
  sky.setAtmosphereFade(CAM === "island" ? 0.57 : Math.min(1, Math.max(0, (camera.position.length() - 1.5) / 1.1)));
  if (fx) fx.place();
  if (oceanMat) {
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).applyQuaternion(QUAT.clone().invert());
    oceanMat.uniforms.uStreak.value.set(right.x, right.z).normalize();
  }
}
window.addEventListener("resize", placeCamera);
placeCamera();

// ------------------------------------------------------------------ loop
let simT = FREEZE ?? 0;
let last = performance.now();
let frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // a frozen clock draws the same picture every frame: stop after a few (software WebGL is slow)
  if (FREEZE != null && frames >= 6 && !qs.has("live")) return;
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  if (FREEZE == null) simT += dt;
  sky.time.value = simT;
  layer.update(simT, FREEZE == null ? dt : 0);
  const tf = performance.now();
  if (fx) fx.render(); else renderer.render(scene, camera);
  frames++;
  if (DEBUG) console.info(`[lab] frame ${frames} at ${Math.round(tf)} ms took ${Math.round(performance.now() - tf)} ms`);
  if (frames === 3 && !packError) window.__ready = true;
}

function triCount(g) { return Math.round((g.index ? g.index.count : g.attributes.position.count) / 3); }
function stats() {
  const world = worldMeshes.filter((m) => m.visible);
  // the renderer resets its counters after the shadow pass, so count the frame by hand
  const info = renderer.info.render;
  renderer.render(scene, camera);
  const main = { calls: info.calls, triangles: info.triangles };
  renderer.info.autoReset = false;
  renderer.info.reset();
  renderer.render(scene, camera);
  const all = { calls: info.calls, triangles: info.triangles };
  renderer.info.autoReset = true;
  let post = null;
  if (fx) {
    // the scene alone (shadow pass + main pass), then the whole composer frame: the difference is post
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.render(scene, camera);
    const scene1 = { calls: info.calls, triangles: info.triangles };
    renderer.info.reset();
    fx.render();
    post = { sceneCalls: scene1.calls, frameCalls: info.calls, postCalls: info.calls - scene1.calls, postTriangles: info.triangles - scene1.triangles };
    renderer.info.autoReset = true;
  }
  const ls = layer.stats();
  const island = world.filter((m) => m.name !== "ocean" && m.name !== "sky");
  return {
    style: STYLE,
    world: world.map((m) => `${m.name} ${triCount(m.geometry)}`),
    islandCalls: island.length, islandTriangles: island.reduce((s, m) => s + triCount(m.geometry), 0),
    oceanTriangles: world.filter((m) => m.name === "ocean").reduce((s, m) => s + triCount(m.geometry), 0),
    mainPass: main, withShadowPass: all, post, dressing: window.__built ?? null,
    maids: { people: ls.people, calls: ls.calls, outlineCalls: ls.outlineCalls, trianglesPerPerson: ls.trianglesPerPerson },
  };
}

renderer.compile(scene, camera);
requestAnimationFrame(frame);
window.__lab = { stats, scene, camera, renderer, layer, layout: L, standAt, sitAt };

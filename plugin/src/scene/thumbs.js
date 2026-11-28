/**
 * The model library's pictures (自定义 → 模型, src/client/CustomModels.jsx): renderThumb(spec) →
 * a PNG/WebP data URL of one model on a transparent background with a soft contact shadow.
 *
 * One small offscreen WebGLRenderer of its own (never the planet's; made on the first picture and
 * let go after a while of not being used, its WebGL context with it), the planet's own toon, outline,
 * crease-line and glass materials, a 3/4 view from the front fitted to the model. The models are
 * built by the same functions the islands use: a style's own buildings (fillers.js), leisure places
 * (leisure.js), work stations (stations.js / stationLooks.js), homes (houses.js), and the player's
 * and the AI's models (customAssets.js, loaded from the host like blueprint.js does).
 *
 * At most a couple of pictures per animation frame (and a few ms), so the planet keeps its frames.
 * Everything built for a picture is disposed after it; a model that fails rejects its own promise
 * (the panel shows "?"), nothing throws past here.
 *
 * spec: { kind: "filler" | "leisure", id, look }       a style's building / leisure place
 *       { kind: "station", id: <station kind>, look }   a work station as that style draws it
 *       { kind: "home", id: "home" | "tent", look, floors? }
 *       { kind: "asset", asset: { id, type: "glb" | "blocks", url, at } }
 *       + w, h (px, default 256 × 192)
 */
import {
  Box3, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, DirectionalLight, Group, LineBasicMaterial,
  LineSegments, Matrix4, Mesh, MeshBasicMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene,
  ShadowMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "three";
import { createLookUniforms } from "./characters/materials.js";
import { MAT, mergeParts } from "./geo.js";
import { makeKit } from "./kit.js";
import { glassMaterial, lineMaterial, outlineMaterial, toonMaterial, worldUniforms } from "./toon.js";
import { buildStation, workHelpers } from "./stations.js";
import { FILLERS } from "./fillers.js";
import { LEISURE } from "./leisure.js";
import { homeSize, houseStyleFn } from "./houses.js";
import { DEFAULT_PERSON_H, makeScale } from "./scale.js";
import { blocksToGeometry, emitAsset, loadGlbAsset } from "./customAssets.js";
import { mulberry32 } from "./util.js";
import { PALETTES } from "../shared/styles.js";

export const THUMB_W = 256, THUMB_H = 192;
const IDLE_MS = 45_000;     // the renderer goes after this long without a picture
const FRAME_MS = 9;         // GL work per animation frame (a second picture only if the first was quick)
const PER_FRAME = 2;
const FILL = 0.84;          // the model's share of the picture (its longer side)
const BLOCKS_LIMIT = 2 * 1024 * 1024;
const LOAD_MS = 10_000;
/** The views (from the model toward the camera): +Z is the front (the door, the street). */
const FRONT = [0.62, 0.5, 1];
const STATION_VIEW = [0.62, 0.5, -1]; // the worker's side (they stand at z = 0 facing +Z)
/** Leisure places face their people, not the street: the views of the leisure contact sheet (dev/leisure-studio.js). */
const LEISURE_VIEWS = {
  "arcade-cabinet": [-1, 0.49, -0.38], "go-table": [1, 0.6, 0.23], "bridge-rail": [0.72, 0.8, 1], "tea-table": [-1, 0.48, 0.28],
  "coffee-machine": [-1, 0.49, -0.36], "basketball-hoop": [-0.88, 0.46, -0.52], "tavern-toast-table": [0.82, 0.56, 1],
  "beach-lounger": [0.36, 0.59, 1], "clockwork-bench": [1, 0.5, -0.26], "chanterelle-patch": [-0.86, 0.63, -1],
  "vr-station": [0.82, 0.5, 1], "chess-club": [1, 1.05, 0], "container-perch": [0.78, 0.53, 1], "tea-pavilion": [-0.72, 0.38, 1],
  "sakura-bench": [-0.68, 0.49, 1], "gear-orrery": [-0.94, 0.73, 0.56], "archery-target": [0.9, 0.5, 1], "newspaper-bench": [0.56, 0.58, 1],
  "guitar-corner": [0.5, 0.9, 0.8], "woodcutting-block": [1, 0.52, 0.18], "firefly-seat": [0.65, 0.52, 1],
};

const msgOf = (err) => { try { return String(err?.message ?? err).slice(0, 160); } catch { return "出错了"; } };
const lookOk = (look) => typeof look === "string" && Object.hasOwn(PALETTES, look);

// ---------------------------------------------------------------- the studio (one per page)

let studio = null;
let idleTimer = 0;

function makeStudio() {
  const canvas = document.createElement("canvas");
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const uniforms = worldUniforms(createLookUniforms());
  uniforms.uHazeK.value = 0;
  uniforms.uNightK.value = 0;
  const toon = toonMaterial(uniforms), glass = glassMaterial(uniforms), outline = outlineMaterial(uniforms), lines = lineMaterial(uniforms);
  const scene = new Scene();
  const sun = new DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(768, 768); // (a soft contact shadow under a small picture)
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.0002;
  // (the toon paint lights itself from uLightDir and reads this sun's shadow map)
  const ground = new Mesh(new PlaneGeometry(1, 1), new ShadowMaterial({ opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(sun, sun.target, ground);
  const camera = new PerspectiveCamera(26, THUMB_W / THUMB_H, 0.001, 50);
  const lost = (e) => { e.preventDefault?.(); disposeStudio(); };
  renderer.domElement.addEventListener("webglcontextlost", lost, { once: true });
  return { renderer, uniforms, toon, glass, outline, lines, scene, sun, ground, camera, lost };
}

function disposeStudio() {
  clearTimeout(idleTimer);
  idleTimer = 0;
  const s = studio;
  studio = null;
  if (!s) return;
  try {
    s.renderer.domElement.removeEventListener("webglcontextlost", s.lost);
    s.ground.geometry.dispose(); s.ground.material.dispose();
    for (const m of [s.toon, s.glass, s.outline, s.lines]) m.dispose();
    s.sun.shadow.dispose?.();
    s.uniforms.uGround.value.dispose?.();
    s.renderer.dispose();
    s.renderer.forceContextLoss?.();
  } catch { /* going anyway */ }
}

function getStudio() {
  if (!studio) studio = makeStudio();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(disposeStudio, IDLE_MS);
  return studio;
}

// ---------------------------------------------------------------- building a model into lists

/** The emitters the island build uses (build.js emitToon / emitGlass), into `kit`, geometry in planet units. */
function emitters(kit) {
  const toon = (geo, hex, mat = MAT.plain, uv = null, opt = {}) => kit.part(geo, hex, mat, uv, {
    ink: hex, w: 0.8, minHull: 0.008, ...Object.fromEntries(Object.entries(opt ?? {}).filter(([, v]) => v !== undefined)),
  });
  const glass = (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit);
  return { toon, glass };
}

/** A model in millimetres (the work helpers' P) built at the origin, k × its size. */
function buildMM(kit, fn, k = 1) {
  const { toon, glass } = emitters(kit);
  const sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
  fn(workHelpers(
    (geo, hex, mat, uv, opt) => toon(geo.applyMatrix4(sc), hex, mat, uv, opt),
    (geo, hex, lit) => glass(geo.applyMatrix4(sc), hex, lit),
    () => {}, 1,
  ));
  kit.flush();
}

const ctxFor = (look, seed = 1) => ({ look, biome: "meadow", pal: PALETTES[look][0], level: 6, variant: 0, snow: false, rnd: mulberry32(seed) });

/** Build a built-in model (sync) → the view to look at it from. Throws when there is no such model. */
function buildBuiltin(spec, kit) {
  const { kind, id, look } = spec;
  if (!lookOk(look)) throw new Error(`没有这个风格：${String(look).slice(0, 20)}`);
  if (kind === "filler") {
    const f = (FILLERS[look] ?? []).find((x) => x.id === id) ?? Object.values(FILLERS).flat().find((x) => x.id === id);
    if (!f || typeof f.build !== "function") throw new Error(`没有这个自带建筑：${String(id).slice(0, 30)}`);
    buildMM(kit, (P) => f.build(P, ctxFor(look)));
    return FRONT;
  }
  if (kind === "leisure") {
    const e = (LEISURE[look] ?? []).find((x) => x.id === id) ?? Object.values(LEISURE).flat().find((x) => x.id === id);
    if (!e || typeof e.build !== "function") throw new Error(`没有这个休闲设施：${String(id).slice(0, 30)}`);
    buildMM(kit, (P) => e.build(P, { ...ctxFor(look), biome: id === "bridge-rail" ? "jiangnan" : "meadow" }));
    return LEISURE_VIEWS[id] ?? FRONT;
  }
  if (kind === "station") {
    const { toon, glass } = emitters(kit);
    buildStation(toon, { kind: id, x: 0, z: 0, yaw: 0 }, 0, false, { look, pal: PALETTES[look][0], glass, smoke: () => {} });
    kit.flush();
    return STATION_VIEW;
  }
  if (kind === "home") {
    const S = makeScale(DEFAULT_PERSON_H);
    const tent = id === "tent";
    const floors = tent ? 1 : Math.max(1, Math.min(4, Math.round(Number(spec.floors) || 2)));
    const style = tent ? "tent" : look;
    const size = homeSize(S, style, floors, look);
    houseStyleFn(style, look)(kit, S, { floors, pal: PALETTES[look][0], rnd: mulberry32(7), w: size.w, d: size.d, snow: false, look, variant: 0 });
    kit.flush();
    return FRONT;
  }
  throw new Error(`不认识的模型：${String(kind).slice(0, 20)}`);
}

// ---------------------------------------------------------------- the player's and the AI's models

async function readBlocks(url) {
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), LOAD_MS);
  try {
    const res = await fetch(url, { credentials: "same-origin", signal: ctl?.signal });
    if (!res.ok) throw new Error(`读不到模型文件（HTTP ${res.status}）`);
    const text = await res.text();
    if (text.length > BLOCKS_LIMIT) throw new Error("积木模型超过 2 MB");
    let model;
    try { model = JSON.parse(text); } catch { throw new Error("积木模型不是 JSON"); }
    return { result: blocksToGeometry(model), own: true };
  } catch (err) {
    throw new Error(ctl?.signal?.aborted ? "模型加载超时（10 秒）" : msgOf(err));
  } finally { clearTimeout(timer); }
}

/** Load an asset's geometry: { result, own } (own: ours to dispose; a glb's is shared with the planet). */
async function loadAsset(meta) {
  if (!meta || typeof meta.url !== "string" || !meta.url) throw new Error("模型没有文件地址");
  if (meta.type === "glb") return { result: await loadGlbAsset(meta.url), own: false };
  if (meta.type === "blocks") return readBlocks(meta.url);
  throw new Error(`不认识的模型类型 ${String(meta.type).slice(0, 20)}`);
}

function buildAsset(result, kit) {
  const { toon, glass } = emitters(kit);
  const sc = (g) => g.scale(0.001, 0.001, 0.001);
  const P = workHelpers((g, ...a) => toon(sc(g), ...a), (g, ...a) => glass(sc(g), ...a), () => {}, 1);
  const r = emitAsset(result, P.put, P.glass);
  kit.flush();
  if (r?.ok === false) throw new Error(r.error || "无法加载模型");
  return FRONT;
}

function disposeResult(loaded) {
  // (a failed one is the shared question-mark template: never ours to dispose)
  if (!loaded?.own || loaded.result?.ok === false) return;
  loaded.result?.toon?.dispose?.();
  loaded.result?.glass?.dispose?.();
}

// ---------------------------------------------------------------- one picture

function mergeLines(list) {
  if (!list.length) return null;
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; g.dispose(); }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  return g;
}

/** Every vertex of the model on the screen → its box in normalised device coordinates (for the fit). */
function ndcBox(meshes, camera) {
  const box = new Box3(), v = new Vector3(), m = new Matrix4();
  for (const mesh of meshes) {
    if (mesh.isLineSegments) continue;
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    const p = mesh.geometry.attributes.position;
    const step = p.count > 60_000 ? Math.ceil(p.count / 60_000) : 1;
    for (let i = 0; i < p.count; i += step) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m));
  }
  return box;
}

/** Turn the lists into meshes, fit the camera, render, read the picture back, dispose it all. */
function shoot(out, view, w, h) {
  const s = getStudio();
  const { renderer, scene, camera, sun, ground } = s;
  const group = new Group();
  const meshes = [];
  try {
    const toonGeo = mergeParts(out.toon);
    if (toonGeo) toonGeo.setAttribute("aLocal", toonGeo.attributes.position);
    const hullGeo = mergeParts(out.hull);
    const glassGeo = mergeParts(out.glass);
    const lineGeo = mergeLines(out.lines);
    if (toonGeo) { const m = new Mesh(toonGeo, s.toon); m.castShadow = m.receiveShadow = true; meshes.push(m); }
    if (hullGeo) meshes.push(new Mesh(hullGeo, s.outline));
    if (glassGeo) { const m = new Mesh(glassGeo, s.glass); m.castShadow = true; meshes.push(m); }
    if (lineGeo) meshes.push(new LineSegments(lineGeo, s.lines));
    if (!toonGeo && !glassGeo) throw new Error("模型是空的");
    group.add(...meshes);
    scene.add(group);
    group.updateMatrixWorld(true);

    const bounds = new Box3();
    for (const m of meshes) { if (m.isLineSegments) continue; m.geometry.computeBoundingBox(); bounds.union(m.geometry.boundingBox); }
    if (bounds.isEmpty() || ![bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y, bounds.min.z, bounds.max.z].every(Number.isFinite)) throw new Error("模型的范围不对");
    const size = bounds.getSize(new Vector3());
    const r = Math.max(1e-4, size.length() / 2);
    const center = bounds.getCenter(new Vector3());

    // the ground under it, and a sun whose shadow box just holds it
    ground.position.set(center.x, bounds.min.y - r * 0.002, center.z);
    ground.scale.setScalar(r * 8);
    const toSun = new Vector3(-0.42, 0.78, 0.46).normalize();
    sun.position.copy(center).addScaledVector(toSun, r * 4);
    sun.target.position.copy(center);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -r * 1.6, right: r * 1.6, top: r * 1.6, bottom: -r * 1.6, near: r * 0.5, far: r * 8 });
    sun.shadow.camera.updateProjectionMatrix();
    s.uniforms.uLightDir.value.copy(toSun);

    // a 3/4 view: aim at the centre from the view direction, then fit what the camera sees (a few
    // rounds: centre the picture of the model, then move in or out until it fills FILL of the frame)
    camera.aspect = w / h;
    camera.zoom = 1;
    camera.clearViewOffset();
    const dir = new Vector3(...view).normalize();
    const fitAt = (d, at) => {
      camera.position.copy(at).addScaledVector(dir, d);
      camera.near = Math.max(1e-5, d - r * 1.5);
      camera.far = d + r * 2;
      camera.lookAt(at);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    };
    const halfV = Math.tan((camera.fov * Math.PI) / 360);
    const minDist = r * 1.05;
    let dist = Math.max(minDist, r / halfV);
    const target = center.clone();
    const right = new Vector3(), up = new Vector3();
    for (let k = 0; k < 4; k++) {
      fitAt(dist, target);
      const b = ndcBox(meshes, camera);
      if (b.isEmpty()) break;
      const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2;
      const ext = Math.max((b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, 1e-3);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      target.addScaledVector(right, cx * dist * halfV * camera.aspect).addScaledVector(up, cy * dist * halfV);
      dist = Math.max(minDist, dist * (ext / FILL));
    }
    fitAt(dist, target);

    s.outline.userData.uni.uResY.value = h;
    s.glass.uniforms.uResY.value = h;
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    if (renderer.getContext().isContextLost?.()) throw new Error("画图的 WebGL 丢了");
    let url = renderer.domElement.toDataURL("image/webp", 0.9);
    if (!url.startsWith("data:image/webp")) url = renderer.domElement.toDataURL("image/png");
    return url;
  } finally {
    scene.remove(group);
    for (const m of meshes) m.geometry.dispose();
  }
}

function disposeOut(out) {
  for (const list of Object.values(out)) for (const g of list) g?.dispose?.();
}

// ---------------------------------------------------------------- the queue

const queue = [];
let raf = 0;
const nextFrame = (fn) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : setTimeout(fn, 16));

function pump() {
  raf = 0;
  const t0 = performance.now();
  for (let n = 0; n < PER_FRAME && queue.length; n++) {
    if (n && performance.now() - t0 > FRAME_MS) break;
    const job = queue.shift();
    try { job.resolve(job.run()); } catch (err) { job.reject(err instanceof Error ? err : new Error(msgOf(err))); }
  }
  if (queue.length && !raf) raf = nextFrame(pump);
}

/** Run fn on a coming animation frame (a couple per frame) → its result. */
function onFrame(run) {
  return new Promise((resolve, reject) => {
    queue.push({ run, resolve, reject });
    if (!raf) raf = nextFrame(pump);
  });
}

const clampPx = (n, def) => (Number.isFinite(n) ? Math.max(48, Math.min(1024, Math.round(n))) : def);

/** The picture of one model (see the top of this file) → a data URL; rejects with a message a player can read. */
export async function renderThumb(spec) {
  const w = clampPx(spec?.w, THUMB_W), h = clampPx(spec?.h, THUMB_H);
  if (!spec || typeof spec !== "object") throw new Error("不认识的模型");
  if (spec.kind === "asset") {
    let loaded;
    try { loaded = await loadAsset(spec.asset); } catch (err) { throw new Error(msgOf(err)); }
    if (loaded.result?.ok === false) throw new Error(String(loaded.result.error ?? "无法加载模型"));
    return onFrame(() => {
      const out = { toon: [], hull: [], lines: [], glass: [] };
      try { return shoot(out, buildAsset(loaded.result, makeKit(out)), w, h); }
      catch (err) { disposeOut(out); throw err; }
      finally { disposeResult(loaded); }
    });
  }
  return onFrame(() => {
    const out = { toon: [], hull: [], lines: [], glass: [] };
    try { return shoot(out, buildBuiltin(spec, makeKit(out)), w, h); }
    catch (err) { disposeOut(out); throw err; }
  });
}

/** The built-in buildings' sizes ({ id: [w, h, d] mm }), for the library's size sort and detail view. */
export function modelSizes() {
  const out = {};
  for (const list of Object.values(FILLERS)) for (const f of list) if (f?.id && !out[f.id]) out[f.id] = [f.w, f.h ?? 30, f.d];
  return out;
}

// ---------------------------------------------------------------- single-asset 4-view sheet

function makeLineSegments(coords, color) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(coords), 3));
  const m = new LineBasicMaterial({ color });
  return new LineSegments(g, m);
}

/** Bright stylized reference person standing on y = 0 with exact height `ph` (default 0.036 = 36 mm). */
function buildReferencePerson(ph) {
  const group = new Group();
  const bodyMat = new MeshBasicMaterial({ color: 0xff5a2f });
  const headMat = new MeshBasicMaterial({ color: 0xff7b4d });
  const baseMat = new MeshBasicMaterial({ color: 0xd9480f });
  const meshes = [];
  const add = (geo, mat, x, y, z) => {
    geo.translate(x, y, z);
    const m = new Mesh(geo, mat);
    m.castShadow = true;
    meshes.push(m);
    group.add(m);
  };
  const baseH = Math.max(0.0005, ph * 0.02);
  add(new CylinderGeometry(0.19 * ph, 0.19 * ph, baseH, 12), baseMat, 0, baseH / 2, 0);
  add(new CylinderGeometry(0.055 * ph, 0.05 * ph, 0.39 * ph, 8), bodyMat, -0.085 * ph, 0.195 * ph, 0);
  add(new CylinderGeometry(0.055 * ph, 0.05 * ph, 0.39 * ph, 8), bodyMat, 0.085 * ph, 0.195 * ph, 0);
  add(new CylinderGeometry(0.135 * ph, 0.12 * ph, 0.35 * ph, 10), bodyMat, 0, 0.545 * ph, 0);
  add(new CylinderGeometry(0.045 * ph, 0.04 * ph, 0.30 * ph, 8), bodyMat, -0.195 * ph, 0.53 * ph, 0);
  add(new CylinderGeometry(0.045 * ph, 0.04 * ph, 0.30 * ph, 8), bodyMat, 0.195 * ph, 0.53 * ph, 0);
  add(new SphereGeometry(0.15 * ph, 12, 10), headMat, 0, 0.85 * ph, 0);
  return {
    group,
    meshes,
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      bodyMat.dispose();
      headMat.dispose();
      baseMat.dispose();
    },
  };
}

/** Ground grid at y = 0: 10 mm minor lines, 50 mm major lines, red +X axis, blue +Z front arrow. */
function buildGroundGrid(gridHalf) {
  const group = new Group();
  const items = [];
  const minor = [], major = [];
  const steps = Math.round(gridHalf / 0.01);
  const yMin = 0.0001, yMaj = 0.00016;
  for (let i = -steps; i <= steps; i++) {
    if (i === 0) continue;
    const p = i * 0.01;
    const target = i % 5 === 0 ? major : minor;
    const y = i % 5 === 0 ? yMaj : yMin;
    target.push(-gridHalf, y, p, gridHalf, y, p);
    target.push(p, y, -gridHalf, p, y, gridHalf);
  }
  if (minor.length) items.push(makeLineSegments(minor, 0xc7d2df));
  if (major.length) items.push(makeLineSegments(major, 0x94a3b8));

  const yAxis = 0.00028;
  const arrow = Math.max(0.006, Math.min(0.018, gridHalf * 0.14));
  // Red X axis (+X arrow)
  items.push(makeLineSegments([
    -gridHalf, yAxis, 0, gridHalf, yAxis, 0,
    gridHalf, yAxis, 0, gridHalf - arrow, yAxis, -arrow * 0.45,
    gridHalf, yAxis, 0, gridHalf - arrow, yAxis, arrow * 0.45,
  ], 0xe11d48));
  // Blue Z axis (+Z front arrow)
  items.push(makeLineSegments([
    0, yAxis, -gridHalf, 0, yAxis, gridHalf,
    0, yAxis, gridHalf, -arrow * 0.5, yAxis, gridHalf - arrow,
    0, yAxis, gridHalf, arrow * 0.5, yAxis, gridHalf - arrow,
  ], 0x2563eb));

  group.add(...items);
  return {
    group,
    dispose() {
      for (const item of items) { item.geometry.dispose(); item.material.dispose(); }
    },
  };
}

/** Diagnostic wireframe box + drop-line when the model floats (minY > 1 mm / < -1 mm) or is off-center. */
function buildDiagnostics(bounds, floating, offCenter) {
  if (!floating && !offCenter) return null;
  const group = new Group();
  const items = [];
  const { min, max } = bounds;
  const boxCoords = [
    min.x, min.y, min.z, max.x, min.y, min.z,  max.x, min.y, min.z, max.x, min.y, max.z,
    max.x, min.y, max.z, min.x, min.y, max.z,  min.x, min.y, max.z, min.x, min.y, min.z,
    min.x, max.y, min.z, max.x, max.y, min.z,  max.x, max.y, min.z, max.x, max.y, max.z,
    max.x, max.y, max.z, min.x, max.y, max.z,  min.x, max.y, max.z, min.x, max.y, min.z,
    min.x, min.y, min.z, min.x, max.y, min.z,  max.x, min.y, min.z, max.x, max.y, min.z,
    max.x, min.y, max.z, max.x, max.y, max.z,  min.x, min.y, max.z, min.x, max.y, max.z,
  ];
  items.push(makeLineSegments(boxCoords, floating ? 0xef4444 : 0xf59e0b));
  const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2;
  if (floating) {
    const tick = Math.max(0.004, Math.min(0.012, Math.max(max.x - min.x, max.z - min.z) * 0.1));
    items.push(makeLineSegments([
      cx, min.y, cz, cx, 0, cz,
      cx - tick, 0.0004, cz, cx + tick, 0.0004, cz,
      cx, 0.0004, cz - tick, cx, 0.0004, cz + tick,
    ], 0xef4444));
  }
  if (offCenter) {
    items.push(makeLineSegments([0, 0.0004, 0, cx, 0.0004, cz], 0xd97706));
  }
  group.add(...items);
  return {
    group,
    dispose() {
      for (const item of items) { item.geometry.dispose(); item.material.dispose(); }
    },
  };
}

function drawBadge(ctx, text, x, y, { align = "left", bg = "rgba(15, 23, 42, 0.84)", fg = "#ffffff", dot = null } = {}) {
  ctx.font = '600 13px system-ui, "Microsoft YaHei", "PingFang SC", sans-serif';
  const padX = 9, h = 24, dotW = dot ? 13 : 0;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2 + dotW;
  const left = align === "right" ? x - w : x;
  const r = 6;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(left + r, y);
  ctx.lineTo(left + w - r, y);
  ctx.quadraticCurveTo(left + w, y, left + w, y + r);
  ctx.lineTo(left + w, y + h - r);
  ctx.quadraticCurveTo(left + w, y + h, left + w - r, y + h);
  ctx.lineTo(left + r, y + h);
  ctx.quadraticCurveTo(left, y + h, left, y + h - r);
  ctx.lineTo(left, y + r);
  ctx.quadraticCurveTo(left, y, left + r, y);
  ctx.closePath();
  ctx.fill();
  if (dot) {
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(left + padX + 4, y + h / 2, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, left + padX + dotW, y + h / 2 + 0.5);
  return w;
}

/**
 * Render a single custom asset (blocks JSON or GLB) into a 4-view contact sheet (1200×900, 2×2):
 * Front (+Z), Side (+X), Top (+Y), and 3/4 Perspective, with a 36 mm reference person silhouette,
 * y = 0 grid (10/50 mm + red +X / blue +Z arrow), diagnostic wireframe if floating/off-center, and labels.
 */
export async function renderAssetSheet(asset, { personHeight = DEFAULT_PERSON_H, width = 1200, height = 900, canvas = null } = {}) {
  const ph = Number.isFinite(personHeight) && personHeight > 0.005 && personHeight < 0.2 ? personHeight : DEFAULT_PERSON_H;
  const W = Math.max(400, Math.min(2400, Math.round(width)));
  const H = Math.max(300, Math.min(1800, Math.round(height)));
  const pw = Math.floor(W / 2), pHeight = Math.floor(H / 2);

  let loaded;
  try { loaded = await loadAsset(asset); } catch (err) { throw new Error(msgOf(err)); }
  if (loaded.result?.ok === false) throw new Error(String(loaded.result.error ?? "无法加载模型"));

  const out = { toon: [], hull: [], lines: [], glass: [] };
  const s = getStudio();
  const { renderer, scene, camera, sun, ground } = s;
  const prevFov = camera.fov;
  const prevUp = camera.up.clone();
  const group = new Group();
  const meshes = [];
  let person = null, grid = null, diag = null;
  try {
    buildAsset(loaded.result, makeKit(out));
    const toonGeo = mergeParts(out.toon);
    if (toonGeo) toonGeo.setAttribute("aLocal", toonGeo.attributes.position);
    const hullGeo = mergeParts(out.hull);
    const glassGeo = mergeParts(out.glass);
    const lineGeo = mergeLines(out.lines);
    if (toonGeo) { const m = new Mesh(toonGeo, s.toon); m.castShadow = m.receiveShadow = true; meshes.push(m); }
    if (hullGeo) meshes.push(new Mesh(hullGeo, s.outline));
    if (glassGeo) { const m = new Mesh(glassGeo, s.glass); m.castShadow = true; meshes.push(m); }
    if (lineGeo) meshes.push(new LineSegments(lineGeo, s.lines));
    if (!toonGeo && !glassGeo) throw new Error("模型是空的");
    group.add(...meshes);
    scene.add(group);
    group.updateMatrixWorld(true);

    // Exact model bounds (excluding outline/lines so mm readout is accurate)
    const modelBounds = new Box3();
    for (const g of [toonGeo, glassGeo]) {
      if (!g) continue;
      g.computeBoundingBox();
      modelBounds.union(g.boundingBox);
    }
    if (modelBounds.isEmpty() || ![modelBounds.min.x, modelBounds.min.y, modelBounds.max.x, modelBounds.max.y, modelBounds.min.z, modelBounds.max.z].every(Number.isFinite)) {
      throw new Error("模型的范围不对");
    }
    const size = modelBounds.getSize(new Vector3());
    const center = modelBounds.getCenter(new Vector3());
    const wMm = size.x * 1000, dMm = size.z * 1000, hMm = size.y * 1000;
    const minYMm = modelBounds.min.y * 1000;
    const cxMm = center.x * 1000, czMm = center.z * 1000;
    const floating = minYMm > 1 || minYMm < -1;
    const offCenter = Math.hypot(cxMm, czMm) > Math.max(5, Math.max(wMm, dMm) * 0.15);

    person = buildReferencePerson(ph);
    scene.add(person.group);
    const gap = Math.max(0.012, Math.min(0.03, Math.max(size.x, size.z) * 0.15));
    const personAtX = [modelBounds.max.x + gap + ph * 0.22, 0, center.z];
    const personAtZ = [center.x, 0, modelBounds.max.z + gap + ph * 0.22];

    const maxReach = Math.max(
      Math.abs(modelBounds.min.x), Math.abs(modelBounds.max.x),
      Math.abs(modelBounds.min.z), Math.abs(modelBounds.max.z),
      Math.abs(personAtX[0]) + ph * 0.3, Math.abs(personAtZ[2]) + ph * 0.3,
    );
    const gridHalf = Math.max(0.05, Math.min(1.0, Math.ceil((maxReach + 0.015) / 0.05) * 0.05));
    grid = buildGroundGrid(gridHalf);
    scene.add(grid.group);

    diag = buildDiagnostics(modelBounds, floating, offCenter);
    if (diag) scene.add(diag.group);

    const rModel = Math.max(1e-4, Math.hypot(size.x, Math.max(size.y, ph), size.z) / 2);
    ground.position.set(center.x, -0.0002, center.z);
    ground.scale.setScalar(Math.max(rModel * 10, gridHalf * 4));
    const toSun = new Vector3(-0.42, 0.78, 0.46).normalize();
    const shadowR = Math.max(rModel, gridHalf) * 1.6;
    sun.position.copy(center).addScaledVector(toSun, shadowR * 3);
    sun.target.position.copy(center);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -shadowR, right: shadowR, top: shadowR, bottom: -shadowR, near: shadowR * 0.4, far: shadowR * 7 });
    sun.shadow.camera.updateProjectionMatrix();
    s.uniforms.uLightDir.value.copy(toSun);
    s.uniforms.uNightK.value = 0;
    s.glass.uniforms.uNight.value = 0;

    const sheet = canvas ?? document.createElement("canvas");
    sheet.width = W;
    sheet.height = H;
    const ctx = sheet.getContext("2d");
    ctx.fillStyle = "#eef2f7";
    ctx.fillRect(0, 0, W, H);

    const panelFill = 0.74;
    const renderPanel = ({ qx, qy, dir, up, fov, personPos }) => {
      person.group.position.set(personPos[0], personPos[1], personPos[2]);
      person.group.updateMatrixWorld(true);

      const fitMeshes = [...meshes.filter((m) => !m.isLineSegments), ...person.meshes];
      const combined = modelBounds.clone();
      for (const pm of person.meshes) {
        pm.geometry.computeBoundingBox();
        const b = pm.geometry.boundingBox.clone().applyMatrix4(pm.matrixWorld);
        combined.union(b);
      }
      // Include ground y = 0 under the model so floating gaps remain visible.
      combined.expandByPoint(new Vector3(center.x, 0, center.z));
      const cSize = combined.getSize(new Vector3());
      const cCenter = combined.getCenter(new Vector3());
      const r = Math.max(1e-4, cSize.length() / 2);

      camera.fov = fov;
      camera.aspect = pw / pHeight;
      camera.up.set(up[0], up[1], up[2]);
      camera.zoom = 1;
      camera.clearViewOffset();

      const viewDir = new Vector3(dir[0], dir[1], dir[2]).normalize();
      const halfV = Math.tan((camera.fov * Math.PI) / 360);
      const minDist = r * 1.15;
      let dist = Math.max(minDist, r / halfV);
      const target = cCenter.clone();
      const right = new Vector3(), camUp = new Vector3(), pt = new Vector3(), proj = new Matrix4();

      const fitAt = (d, at) => {
        camera.position.copy(at).addScaledVector(viewDir, d);
        camera.near = Math.max(1e-4, d - Math.max(r, gridHalf) * 3);
        camera.far = d + Math.max(r, gridHalf) * 4;
        camera.lookAt(at);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      };

      for (let k = 0; k < 4; k++) {
        fitAt(dist, target);
        const b = ndcBox(fitMeshes, camera);
        proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        b.expandByPoint(pt.set(center.x, 0, center.z).applyMatrix4(proj));
        if (b.isEmpty()) break;
        const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2;
        const ext = Math.max((b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, 1e-3);
        right.setFromMatrixColumn(camera.matrixWorld, 0);
        camUp.setFromMatrixColumn(camera.matrixWorld, 1);
        target.addScaledVector(right, cx * dist * halfV * camera.aspect).addScaledVector(camUp, cy * dist * halfV);
        dist = Math.max(minDist, dist * (ext / panelFill));
      }
      fitAt(dist, target);

      s.outline.userData.uni.uResY.value = pHeight;
      s.glass.uniforms.uResY.value = pHeight;
      renderer.setSize(pw, pHeight, false);
      renderer.render(scene, camera);
      if (renderer.getContext().isContextLost?.()) throw new Error("画图的 WebGL 丢了");
      ctx.drawImage(renderer.domElement, qx, qy, pw, pHeight);
    };

    const panels = [
      { title: "正面 (+Z)", qx: 0, qy: 0, dir: [0, 0, 1], up: [0, 1, 0], fov: 14, personPos: personAtX },
      { title: "侧面 (+X)", qx: pw, qy: 0, dir: [1, 0, 0], up: [0, 1, 0], fov: 14, personPos: personAtZ },
      { title: "俯视 (+Y)", qx: 0, qy: pHeight, dir: [0, 1, 0], up: [0, 0, -1], fov: 14, personPos: personAtX },
      { title: "3/4 斜视", qx: pw, qy: pHeight, dir: [0.72, 0.50, 1.0], up: [0, 1, 0], fov: 26, personPos: personAtX },
    ];
    for (const p of panels) renderPanel(p);

    // Crisp 2×2 dividers
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pw, 0); ctx.lineTo(pw, H);
    ctx.moveTo(0, pHeight); ctx.lineTo(W, pHeight);
    ctx.stroke();

    // Quadrant titles & technical readouts
    for (const p of panels) drawBadge(ctx, p.title, p.qx + 12, p.qy + 12);

    const dimText = `${Math.round(wMm)}×${Math.round(dMm)}×${Math.round(hMm)} mm`;
    const minYText = `minY ${minYMm.toFixed(1)}mm${minYMm > 1 ? " ⚠悬空" : minYMm < -1 ? " ⚠下陷" : ""}`;
    drawBadge(ctx, `${dimText}  |  ${minYText}`, pw - 12, 12, {
      align: "right",
      bg: floating ? "rgba(185, 28, 28, 0.90)" : "rgba(30, 41, 59, 0.80)",
    });

    const personMm = Math.round(ph * 1000);
    drawBadge(ctx, `小人 ${personMm}mm`, W - 12, 12, {
      align: "right",
      bg: "rgba(30, 41, 59, 0.80)",
      dot: "#ff5a2f",
    });

    const gridLegend = offCenter
      ? `红 +X · 蓝 +Z 正面 · 格 10/50mm · ⚠偏移 (${Math.round(cxMm)},${Math.round(czMm)})mm`
      : "红 +X · 蓝 +Z 正面 · 格 10/50mm";
    drawBadge(ctx, gridLegend, 12, H - 36, {
      bg: offCenter ? "rgba(180, 83, 9, 0.88)" : "rgba(30, 41, 59, 0.76)",
    });

    const labelName = typeof asset?.name === "string" && asset.name.trim() ? asset.name.trim().slice(0, 32) : (asset?.id ?? "");
    const triInfo = loaded.result.triangles ? `${loaded.result.triangles} tris` : "";
    const metaText = [labelName, triInfo].filter(Boolean).join(" · ");
    if (metaText) {
      drawBadge(ctx, metaText, W - 12, H - 36, { align: "right", bg: "rgba(30, 41, 59, 0.76)" });
    }

    return canvas ? { width: W, height: H, bounds: { w: wMm, d: dMm, h: hMm, minY: minYMm, cx: cxMm, cz: czMm, floating, offCenter } }
      : sheet.toDataURL("image/png");
  } catch (err) {
    disposeOut(out);
    throw err;
  } finally {
    camera.fov = prevFov;
    camera.up.copy(prevUp);
    scene.remove(group);
    for (const m of meshes) m.geometry.dispose();
    if (person) { scene.remove(person.group); person.dispose(); }
    if (grid) { scene.remove(grid.group); grid.dispose(); }
    if (diag) { scene.remove(diag.group); diag.dispose(); }
    disposeResult(loaded);
  }
}

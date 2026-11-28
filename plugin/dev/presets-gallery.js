/**
 * 12 Presets × 3 Sizes (1.0 / 1.6 / 2.4) × 3 Levels (1 / 3 / 6) quality-gate gallery (#35).
 * Uses a single shared offscreen WebGLRenderer + EffectComposer (with UnrealBloomPass) and
 * paints each island's ground mask texture into uGround before capturing crisp data-URL thumbnails.
 * Query params: ?night=0|1  ?bloom=1|0  ?seed=42
 */
import {
  BufferAttribute, CanvasTexture, Color, DirectionalLight, Group, LineSegments,
  Mesh, PCFSoftShadowMap, PerspectiveCamera, Scene, Vector2, WebGLRenderer,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, TAU } from "../src/scene/geo.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import { makeScale } from "../src/scene/scale.js";
import { flatPolygon } from "../src/scene/terrain.js";
import {
  LOOK, glassMaterial, lineMaterial, outlineMaterial, toonMaterial, worldUniforms,
} from "../src/scene/toon.js";
import { PRESETS } from "../src/shared/styles.js";
import { evaluateIslandQuality, makePresetIsland } from "../src/scene/presetQuality.js";

const GALLERY_SIZES = [
  { label: "小", size: 1.0 },
  { label: "中", size: 1.6 },
  { label: "大", size: 2.4 },
];
const GALLERY_LEVELS = [1, 3, 6];
const THUMB_W = 360;
const THUMB_H = 300;
const MASK_SIZE = 512;

const q = new URLSearchParams(location.search);
const state = {
  night: q.get("night") === "1",
  bloom: q.get("bloom") !== "0",
  seed: Math.max(0, Number(q.get("seed") ?? 42) || 42),
};

const elNight = document.getElementById("night");
const elBloom = document.getElementById("bloom");
const elSeed = document.getElementById("seed");
const elBtn = document.getElementById("rerender");
const elSummary = document.getElementById("summary");
const elGrid = document.getElementById("grid");

elNight.checked = state.night;
elBloom.checked = state.bloom;
elSeed.value = String(state.seed);

function syncTheme() {
  document.body.classList.toggle("day", !state.night);
}
syncTheme();

// ---- Shared offscreen Three.js pipeline (1 WebGL context for all 108 cells!)
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(THUMB_W, THUMB_H, false);
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;

const scene = new Scene();
const camera = new PerspectiveCamera(36, THUMB_W / THUMB_H, 0.01, 20);

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(new Vector2(THUMB_W, THUMB_H), 0.45, 0.42, 0.92);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);
composer.setSize(THUMB_W, THUMB_H);

const maskCanvas = document.createElement("canvas");
maskCanvas.width = MASK_SIZE;
maskCanvas.height = MASK_SIZE;
const maskCtx = maskCanvas.getContext("2d");
const maskTex = new CanvasTexture(maskCanvas);
maskTex.flipY = false;

const lookU = createLookUniforms();
const W = worldUniforms(lookU);
W.uHazeK.value = 0;
W.uGround.value = maskTex;

const sun = new DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.00025;
sun.shadow.camera.near = 0.1;
sun.shadow.camera.far = 6;
sun.shadow.camera.left = -1.2;
sun.shadow.camera.right = 1.2;
sun.shadow.camera.top = 1.2;
sun.shadow.camera.bottom = -1.2;
scene.add(sun, sun.target);

const toonMat = toonMaterial(W);
const outlineMat = outlineMaterial(W);
const lineMat = lineMaterial(W);
const glassMat = glassMaterial(W);

function withLocalAttr(g, gy = 0) {
  const p = g.attributes.position, n = p.count;
  const loc = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    loc[i * 3] = p.getX(i);
    loc[i * 3 + 1] = p.getY(i) - gy;
    loc[i * 3 + 2] = p.getZ(i);
  }
  g.setAttribute("aLocal", new BufferAttribute(loc, 3));
  return g;
}

function applyLighting(night, glowPts = []) {
  scene.background = new Color(night ? 0x0d152b : 0xaad4f5);
  W.uNightK.value = night ? 1 : 0;
  glassMat.uniforms.uNight.value = night ? 1 : 0;
  if (night) {
    W.uLight.value.setRGB(0.36, 0.42, 0.62);
    W.uRimCol.value.setRGB(0.42, 0.58, 1.0);
    W.uGlowR.value = 0.16;
    sun.position.set(-0.8, 1.4, 0.9);
    const [s, r, t] = LOOK.bloom.night;
    bloomPass.strength = s * 0.78;
    bloomPass.radius = r;
    bloomPass.threshold = t;
  } else {
    W.uLight.value.setRGB(1.0, 0.99, 0.96);
    W.uRimCol.value.setRGB(1.0, 0.96, 0.9);
    sun.position.set(1.1, 1.8, 0.9);
    const [s, r, t] = LOOK.bloom.day;
    bloomPass.strength = s * 0.6;
    bloomPass.radius = r;
    bloomPass.threshold = t;
  }
  const n = Math.min(16, glowPts.length);
  W.uGlowN.value = n;
  for (let i = 0; i < n; i++) {
    W.uGlow.value[i].set(glowPts[i][0], glowPts[i][1], glowPts[i][2]);
  }
}

function renderOneCell(preset, size, level, seed) {
  const S = makeScale();
  const isl = makePresetIsland(preset, { size, level, seed });
  const L = layoutIsland(isl, { S, R: 100 });
  const metrics = evaluateIslandQuality(isl, L, preset, { checkWalk: true });
  const built = buildIsland(isl, L);

  // Paint ground mask for Planner 2.0 paths/plazas/gardens
  maskCtx.fillStyle = "#000000";
  maskCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
  if (built.mask?.draw) {
    built.mask.draw(maskCtx, { x0: 0, y0: 0, size: MASK_SIZE });
  }
  maskTex.needsUpdate = true;

  const grp = new Group();
  if (built.detail.toon) {
    const m = new Mesh(built.detail.toon, toonMat);
    m.castShadow = true;
    m.receiveShadow = true;
    grp.add(m);
  }
  if (built.detail.hull) grp.add(new Mesh(built.detail.hull, outlineMat));
  if (built.detail.lines) grp.add(new LineSegments(built.detail.lines, lineMat));
  if (built.detail.glass) grp.add(new Mesh(built.detail.glass, glassMat));
  if (built.detail.cards) {
    const cm = new Mesh(built.detail.cards, toonMat);
    cm.castShadow = true;
    grp.add(cm);
  }

  // Ocean disc below the island
  const seaR = L.shape.reach * 2.4;
  const seaPoly = Array.from({ length: 48 }, (_, k) => {
    const a = (k / 48) * TAU;
    return [Math.cos(a) * seaR, Math.sin(a) * seaR];
  });
  const seaGeo = withLocalAttr(
    flatPolygon(seaPoly, [], -0.002, MAT.pond, (x, z) => [Math.min(1, Math.hypot(x, z) / seaR), 0], 0),
    L.groundY,
  );
  grp.add(new Mesh(seaGeo, toonMat));

  applyLighting(state.night, built.glowPts);
  scene.add(grp);

  const dist = L.shape.maxEdge * 2.55;
  camera.position.set(dist * 0.68, dist * 0.84, dist * 0.68);
  camera.lookAt(0, L.groundY + 0.018, 0);

  if (state.bloom) composer.render();
  else renderer.render(scene, camera);

  const dataUrl = renderer.domElement.toDataURL("image/jpeg", 0.86);

  // Dispose geometries cleanly to keep GPU memory flat across 108 cells
  scene.remove(grp);
  grp.traverse((obj) => { if (obj.geometry) obj.geometry.dispose(); });
  for (const g of [built.low?.toon, built.low?.glass, built.low?.shore, built.detail?.shore]) g?.dispose?.();

  return { dataUrl, metrics, L };
}

let renderRunId = 0;

async function renderAll() {
  const runId = ++renderRunId;
  syncTheme();
  elGrid.innerHTML = "";

  // Header row
  const corner = document.createElement("div");
  corner.className = "col-head";
  corner.textContent = "预设 / 形状";
  elGrid.appendChild(corner);
  for (let si = 0; si < GALLERY_SIZES.length; si++) {
    const sz = GALLERY_SIZES[si];
    for (let li = 0; li < GALLERY_LEVELS.length; li++) {
      const lv = GALLERY_LEVELS[li];
      const h = document.createElement("div");
      h.className = `col-head${li === 0 ? " size-sep" : ""}`;
      h.textContent = `${sz.label}(${sz.size}) · Lv${lv}`;
      elGrid.appendChild(h);
    }
  }

  const jobs = [];
  for (const preset of PRESETS) {
    const rowEl = document.createElement("div");
    rowEl.className = "row-label";
    const isTpl = ["medieval", "outpost", "steampunk"].includes(preset.houseStyle);
    rowEl.innerHTML = `
      <div class="name">${preset.name}</div>
      <div class="meta">${preset.houseStyle} · ${preset.shape}</div>
      <div class="meta">${preset.biome} / ${preset.terrain}</div>
      <span class="pill${isTpl ? " tpl" : ""}">${isTpl ? "街区模板" : "Planner 2.0"}</span>
    `;
    elGrid.appendChild(rowEl);

    for (let si = 0; si < GALLERY_SIZES.length; si++) {
      const sz = GALLERY_SIZES[si];
      for (let li = 0; li < GALLERY_LEVELS.length; li++) {
        const lv = GALLERY_LEVELS[li];
        const cell = document.createElement("div");
        cell.className = `cell${li === 0 ? " size-sep" : ""}`;
        cell.innerHTML = `<div class="badge-tl">${sz.label}·Lv${lv}</div>`;
        elGrid.appendChild(cell);
        jobs.push({ preset, sz, lv, cell });
      }
    }
  }

  const total = jobs.length;
  let done = 0, passed = 0, failed = 0, totalOnRoad = 0;
  const cellsOut = [];
  window.__presetsGallery = { done: 0, total, passed: 0, failed: 0, night: state.night, bloom: state.bloom, cells: cellsOut };

  for (const job of jobs) {
    if (runId !== renderRunId) return;
    const { dataUrl, metrics, L } = renderOneCell(job.preset, job.sz.size, job.lv, state.seed);
    done++;
    if (metrics.pass) passed++; else failed++;
    totalOnRoad += metrics.onRoad;

    const emptyPct = Math.round(metrics.emptyRatio * 100);
    const tplStr = metrics.templateMode && metrics.templateExpected > 0
      ? `<span class="${metrics.templateRatio >= 0.95 ? "metric-ok" : "metric-bad"}">模:${Math.round(metrics.templateRatio * 100)}%</span>`
      : "";
    const roadCls = metrics.onRoad === 0 ? "metric-ok" : "metric-bad";
    const ovlCls = metrics.overlaps === 0 ? "metric-ok" : "metric-bad";
    const empCls = metrics.emptyRatio <= 0.15 ? "metric-ok" : "metric-bad";
    const hmCls = metrics.homesOk ? "metric-ok" : "metric-bad";
    const wkCls = metrics.walkIssues === 0 ? "metric-ok" : "metric-bad";

    if (!metrics.pass) job.cell.classList.add("fail");
    job.cell.innerHTML = `
      <img src="${dataUrl}" alt="${job.preset.name} ${job.sz.label} Lv${job.lv}">
      <div class="badge-tl">${job.sz.label}·Lv${job.lv}${L.sizeTier ? `·${L.sizeTier[0].toUpperCase()}` : ""}</div>
      <div class="badge-tr${metrics.pass ? "" : " fail"}">${metrics.pass ? "PASS" : "FAIL"}</div>
      <div class="badge-bl">
        <span class="${roadCls}">路:${metrics.onRoad}</span>
        <span class="${ovlCls}">叠:${metrics.overlaps}</span>
        ${tplStr}
        <span class="${empCls}">空:${emptyPct}%</span>
        <span class="${hmCls}">房:${metrics.homes}</span>
        <span class="${wkCls}">走:${metrics.walkIssues}</span>
      </div>
    `;

    cellsOut.push({
      preset: job.preset.id, size: job.sz.size, level: job.lv,
      pass: metrics.pass, onRoad: metrics.onRoad, overlaps: metrics.overlaps,
      emptyRatio: metrics.emptyRatio, templateRatio: metrics.templateRatio,
      homes: metrics.homes, walkIssues: metrics.walkIssues,
    });
    window.__presetsGallery = { done, total, passed, failed, totalOnRoad, night: state.night, bloom: state.bloom, cells: cellsOut };

    elSummary.textContent = `${done}/${total} 已渲染 · 通过 ${passed}/${done} · 压路 ${totalOnRoad} · ${state.night ? "夜晚" : "白天"}${state.bloom ? "+泛光" : ""}`;
    elSummary.classList.toggle("bad", failed > 0);

    // Yield to browser paint every 3 cells so the page stays responsive
    if (done % 3 === 0) await new Promise((r) => setTimeout(r, 0));
  }
}

elNight.addEventListener("change", () => { state.night = elNight.checked; renderAll(); });
elBloom.addEventListener("change", () => { state.bloom = elBloom.checked; renderAll(); });
elSeed.addEventListener("change", () => { state.seed = Math.max(0, Number(elSeed.value) || 42); renderAll(); });
elBtn.addEventListener("click", () => { state.seed = Math.max(0, Number(elSeed.value) || 42); renderAll(); });

renderAll();

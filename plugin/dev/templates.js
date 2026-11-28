/**
 * Interactive viewer for block templates and template-planned islands (#34).
 * Query params:
 *   ?view=island|block  ?look=medieval|outpost|steampunk  ?skeleton=<id>  ?template=<id>
 *   ?level=1..6  ?seed=<n>  ?night=0|1  ?bloom=1|0  ?houses=<n>  ?size=<f>  ?clean=1
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, LineSegments,
  Matrix4, Mesh, PCFSoftShadowMap, PerspectiveCamera, Scene, SphereGeometry, Vector2, Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createLookUniforms } from "../src/scene/characters/materials.js";
import { MAT, TAU, biomeIndex, mergeParts, surfaceMat } from "../src/scene/geo.js";
import { HOUSE_STYLES, houseStyleFn, homeSize } from "../src/scene/houses.js";
import { infraFor } from "../src/scene/infra.js";
import { makeKit } from "../src/scene/kit.js";
import { LEISURE } from "../src/scene/leisure.js";
import { tree } from "../src/scene/props.js";
import { makeScale } from "../src/scene/scale.js";
import { buildStation, workHelpers } from "../src/scene/stations.js";
import { flatPolygon } from "../src/scene/terrain.js";
import {
  LOOK, glassMaterial, lineMaterial, outlineMaterial, toonMaterial, worldUniforms,
} from "../src/scene/toon.js";
import { layoutIsland } from "../src/scene/islands.js";
import { buildIsland } from "../src/scene/build.js";
import {
  SKELETONS, TEMPLATES, TEMPLATE_STYLES, resolveTemplateModel,
} from "../src/scene/templates/index.js";
import { mulberry32 } from "../src/scene/util.js";
import { PALETTES } from "../src/shared/styles.js";

const q = new URLSearchParams(location.search);
const state = {
  view: q.get("view") === "block" ? "block" : "island",
  look: TEMPLATE_STYLES.includes(q.get("look")) ? q.get("look") : "medieval",
  skeleton: q.get("skeleton") || "",
  template: q.get("template") || "",
  level: Math.max(1, Math.min(6, Number(q.get("level") ?? 6) || 6)),
  seed: Math.max(0, Number(q.get("seed") ?? 42) || 42),
  night: q.get("night") === "1",
  bloom: q.get("bloom") !== "0",
  houses: q.has("houses") ? Math.max(1, Number(q.get("houses"))) : null,
  size: q.has("size") ? Math.max(0.9, Number(q.get("size"))) : null,
};
if (q.get("clean") === "1") document.body.classList.add("clean");

const elView = document.getElementById("view");
const elLook = document.getElementById("look");
const elSk = document.getElementById("skeleton");
const elTpl = document.getElementById("template");
const elSkWrap = document.getElementById("skWrap");
const elTplWrap = document.getElementById("tplWrap");
const elLevel = document.getElementById("level");
const elSeed = document.getElementById("seed");
const elNight = document.getElementById("night");
const elBloom = document.getElementById("bloom");
const elLabels = document.getElementById("labels");
const elInfo = document.getElementById("info");
const stage = document.getElementById("stage");

function populatePickers() {
  const sks = SKELETONS[state.look] ?? [];
  elSk.innerHTML = "";
  for (const s of sks) elSk.add(new Option(`${s.name} (${s.id})`, s.id));
  if (!sks.some((s) => s.id === state.skeleton)) state.skeleton = sks[0]?.id ?? "";
  elSk.value = state.skeleton;

  const tpls = TEMPLATES[state.look] ?? [];
  elTpl.innerHTML = "";
  for (const t of tpls) elTpl.add(new Option(`${t.name} (${t.id})`, t.id));
  if (!tpls.some((t) => t.id === state.template)) state.template = tpls[0]?.id ?? "";
  elTpl.value = state.template;

  elSkWrap.style.display = state.view === "island" ? "flex" : "none";
  elTplWrap.style.display = state.view === "block" ? "flex" : "none";
}

function syncControls() {
  elView.value = state.view;
  elLook.value = state.look;
  elLevel.value = String(state.level);
  elSeed.value = String(state.seed);
  elNight.checked = state.night;
  elBloom.checked = state.bloom;
  populatePickers();
}

function syncUrl() {
  const p = new URLSearchParams();
  p.set("view", state.view);
  p.set("look", state.look);
  if (state.view === "island" && state.skeleton) p.set("skeleton", state.skeleton);
  if (state.view === "block" && state.template) p.set("template", state.template);
  p.set("level", String(state.level));
  p.set("seed", String(state.seed));
  p.set("night", state.night ? "1" : "0");
  p.set("bloom", state.bloom ? "1" : "0");
  if (q.get("clean") === "1") p.set("clean", "1");
  history.replaceState(null, "", `?${p.toString()}`);
}

// ---------------------------------------------------------------- Three.js setup
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(38, 1, 0.01, 20);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(new Vector2(800, 600), 0.45, 0.42, 0.92);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

const lookU = createLookUniforms();
const W = worldUniforms(lookU);
W.uHazeK.value = 0;

const sun = new DirectionalLight(0xffffff, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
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

let currentGroup = null;
let placeholderLabels = [];

function applyLighting(night, glowPts = []) {
  scene.background = new Color(night ? 0x101830 : 0xaad4f5);
  W.uNightK.value = night ? 1 : 0;
  glassMat.uniforms.uNight.value = night ? 1 : 0;
  if (night) {
    W.uLight.value.setRGB(0.36, 0.42, 0.62);
    W.uRimCol.value.setRGB(0.42, 0.58, 1.0);
    W.uGlowR.value = 0.16;
    sun.position.set(-0.8, 1.4, 0.9);
    const [s, r, t] = LOOK.bloom.night;
    bloomPass.strength = s * 0.72;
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

function addMergedGroup(parent, out, gy = 0) {
  if (out.toon?.length) {
    const g = withLocalAttr(mergeParts(out.toon), gy);
    const m = new Mesh(g, toonMat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
  }
  if (out.hull?.length) {
    parent.add(new Mesh(mergeParts(out.hull), outlineMat));
  }
  if (out.lines?.length) {
    let n = 0;
    for (const l of out.lines) n += l.attributes.position.count;
    const arr = new Float32Array(n * 3);
    let o = 0;
    for (const l of out.lines) { arr.set(l.attributes.position.array, o); o += l.attributes.position.array.length; l.dispose(); }
    const lg = new BufferGeometry();
    lg.setAttribute("position", new BufferAttribute(arr, 3));
    parent.add(new LineSegments(lg, lineMat));
  }
  if (out.glass?.length) {
    parent.add(new Mesh(mergeParts(out.glass), glassMat));
  }
}

function disposeGroup(grp) {
  if (!grp) return;
  grp.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  scene.remove(grp);
}

function makeScalePerson(kit, S, x, z) {
  const h = S.person;
  for (const s of [-1, 1]) kit.cyl(h * 0.045, h * 0.05, h * 0.42, { x: x + s * h * 0.06, y: h * 0.21, z }, 0x3a3f66, 6);
  kit.cyl(h * 0.1, h * 0.15, h * 0.33, { x, y: h * 0.58, z }, 0x4b5bb0, 8);
  kit.part(new SphereGeometry(h * 0.14, 10, 6).translate(x, h * 0.86, z), 0xf3d6c4);
}

// ---------------------------------------------------------------- Whole Island view
function renderIslandView() {
  const S = makeScale();
  const biome = state.look === "medieval" ? "meadow" : state.look === "steampunk" ? "highland" : "city";
  const defaultHouses = [3, 5, 7, 9, 11, 12][state.level - 1];
  const defaultSize = [1.55, 1.75, 1.95, 2.15, 2.35, 2.55][state.level - 1];
  const houses = state.houses ?? defaultHouses;
  const size = state.size ?? defaultSize;
  const isl = {
    id: `dev-tpl-${state.look}-${state.seed}`,
    name: `${state.look} #${state.seed}`,
    kind: "workspace",
    seed: state.seed,
    residents: houses * 2,
    style: {
      houseStyle: state.look,
      biome,
      terrain: "plain",
      palette: state.seed % (PALETTES[state.look]?.length || 1),
      extras: state.look === "steampunk" ? ["airship"] : [],
      preset: null,
      custom: false,
    },
    growth: {
      level: state.level,
      size,
      lively: true,
      houses: Array.from({ length: houses }, (_, i) => ({
        floors: state.level <= 1 ? 1 : Math.min(state.level >= 6 ? 3 : 2, 1 + (i % 3)),
      })),
      specialty: [{ kind: "workshop", share: 0.45 }, { kind: "library", share: 0.35 }],
    },
  };

  const L = layoutIsland(isl, { S, R: 100, skeletonId: state.skeleton, allowPlaceholders: true });
  const built = buildIsland(isl, L);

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
  // Subtle ocean disc below the island
  const seaR = L.shape.reach * 2.2;
  const seaPoly = Array.from({ length: 48 }, (_, k) => {
    const a = (k / 48) * TAU;
    return [Math.cos(a) * seaR, Math.sin(a) * seaR];
  });
  const seaGeo = withLocalAttr(flatPolygon(seaPoly, [], -0.002, MAT.pond, (x, z) => [Math.min(1, Math.hypot(x, z) / seaR), 0], 0), L.groundY);
  grp.add(new Mesh(seaGeo, toonMat));

  // Track placeholder labels (if any)
  placeholderLabels = L.fillers
    .filter((f) => f.placeholder)
    .map((f) => ({ id: f.id, pos: new Vector3(f.x, L.groundY + f.h + 0.014, f.z) }));

  applyLighting(state.night, built.glowPts);
  scene.add(grp);
  currentGroup = grp;

  const dist = L.shape.maxEdge * 2.35;
  camera.position.set(dist * 0.72, dist * 0.68, dist * 0.78);
  controls.target.set(0, L.groundY + 0.03, 0);
  controls.update();

  const realCount = L.fillers.filter((f) => f.model).length;
  const phCount = L.fillers.filter((f) => f.placeholder).length;
  elInfo.innerHTML = `
    <div><b>${L.plan.skeletonName}</b> (${L.skeletonId}) · ${state.level} 级 · 种子 ${state.seed}</div>
    <div class="meta">主地面: ${L.templateGround}${L.innerGround ? ` / 城内: ${L.innerGround}` : ""} · 住宅: ${L.houses.length} · 建筑: ${realCount}${phCount ? ` (占位 ${phCount})` : ""} · 设施: ${L.props.filter((p) => !p.hidden).length} · 工位: ${L.stations.length} · 三角面: ${built.stats.triangles.toLocaleString()}</div>
  `;
  window.__templateViewer = { mode: "island", layout: L, built, state: { ...state } };
}

// ---------------------------------------------------------------- Single Template Block view
function renderBlockView() {
  const S = makeScale();
  const tpl = (TEMPLATES[state.look] ?? []).find((t) => t.id === state.template) ?? TEMPLATES[state.look]?.[0];
  if (!tpl) return;

  const palList = PALETTES[state.look] ?? PALETTES.medieval;
  const pal = { ...palList[state.seed % palList.length] };
  const biome = state.look === "medieval" ? "meadow" : state.look === "steampunk" ? "highland" : "city";
  const biomeK = 16 * biomeIndex(biome);
  const rnd = mulberry32((state.seed ^ 0x517cc1b7) >>> 0);

  const out = { toon: [], hull: [], lines: [], glass: [] };
  const kit = makeKit(out);
  const glowPts = [];
  const grp = new Group();
  placeholderLabels = [];

  const bw = tpl.size[0] * 0.001, bd = tpl.size[1] * 0.001;
  // Ground slab using procedural MAT.surface!
  const slabPts = [[-bw / 2, -bd / 2], [bw / 2, -bd / 2], [bw / 2, bd / 2], [-bw / 2, bd / 2]];
  out.toon.push(flatPolygon(slabPts, [], 0, surfaceMat(tpl.ground, biomeK), () => [-1, -1], 0.02));
  // Subtle plinth edge below ground slab
  kit.box(bw, 0.008, bd, { y: -0.0042 }, 0x45434c, MAT.plain, null, { hull: false });
  kit.flush();

  // Front (+Z street) indicator bar
  kit.box(bw * 0.72, 0.0014, 0.004, { y: 0.0009, z: bd / 2 - 0.003 }, 0xe2a84b, MAT.plain, null, { hull: false });
  kit.flush();

  // Internal block paths
  for (const p of tpl.paths ?? []) {
    const mat = surfaceMat(p.surface, biomeK);
    const hw = p.w * 0.0005;
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const [ax, az] = [p.pts[i][0] * 0.001, p.pts[i][1] * 0.001];
      const [bx, bz] = [p.pts[i + 1][0] * 0.001, p.pts[i + 1][1] * 0.001];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-5) continue;
      const nx = -(bz - az) / len * hw, nz = (bx - ax) / len * hw;
      out.toon.push(flatPolygon(
        [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]],
        [], 0.0006, mat, () => [-1, -1], 0.02,
      ));
    }
  }

  const emitToon = (geo, hex, mat = MAT.plain, uv = null, opt = {}) =>
    kit.part(geo, hex, mat, uv, { ink: hex, w: 0.8, minHull: 0.008, ...opt });
  const emitGlass = (geo, hex, lit = 1) => kit.glassGeo(geo, {}, hex, lit);
  const buildMM = (x, z, yaw, fn, k = 1) => {
    const m = new Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const sc = new Matrix4().makeScale(0.001 * k, 0.001 * k, 0.001 * k);
    fn(workHelpers(
      (geo, hex, mat, uv, opt) => { geo.applyMatrix4(sc).applyMatrix4(m); emitToon(geo, hex, mat, uv, opt); },
      (geo, hex, lit) => { geo.applyMatrix4(sc).applyMatrix4(m); emitGlass(geo, hex, lit); },
      () => {},
      1,
    ));
    kit.flush();
  };

  let homeIdx = 0;
  let shownModels = 0, shownPlaceholders = 0;
  const houseStyle = state.level <= 1 ? "tent" : state.look;
  const styleFn = houseStyleFn(houseStyle, state.look);
  const leisureList = LEISURE[state.look] ?? [];

  for (let ii = 0; ii < (tpl.items ?? []).length; ii++) {
    const it = tpl.items[ii];
    const minLv = it.minLevel ?? 1, maxLv = it.maxLevel ?? 6;
    if (state.level < minLv || state.level > maxLv) continue;
    const x = it.x * 0.001, z = it.z * 0.001;
    const yaw = ((it.yaw ?? 0) * Math.PI) / 180;

    if (it.model != null) {
      const res = resolveTemplateModel(state.look, it.model);
      if (!res) continue;
      if (state.level < (res.minLevel ?? 1)) continue;
      const k = it.k ?? 1;
      if (res.kind === "real") {
        buildMM(x, z, yaw, (P) => res.model.build(P, { rnd, pal, snow: false, level: state.level, variant: ii }), k);
        glowPts.push([x, 0.05, z]);
        shownModels++;
      } else {
        const w = (res.w / 1000) * k, d = (res.d / 1000) * k, h = (res.h / 1000) * k;
        kit.box(w, h, d, { y: h / 2 }, res.meta?.color ?? 0xd98a52, MAT.plain, null, { lines: true, ink: 0x201c2a });
        kit.flush(x, 0, z, yaw);
        placeholderLabels.push({ id: it.model, pos: new Vector3(x, h + 0.012, z) });
        shownPlaceholders++;
      }
    } else if (it.home === true) {
      const floors = state.level <= 1 ? 1 : Math.min(state.level >= 6 ? 3 : 2, 1 + (homeIdx % 2));
      const sz = homeSize(S, houseStyle, floors, state.look);
      const info = styleFn(kit, S, {
        floors, pal, rnd, w: sz.w, d: sz.d, snow: false, look: state.look, variant: homeIdx,
        ...(it.houseKind ? { tower: it.houseKind } : {}),
      });
      kit.flush(x, 0, z, yaw);
      if (info?.glow) glowPts.push([x, info.glow[1], z]);
      homeIdx++;
    } else if (it.slot === "works") {
      buildStation(emitToon, { kind: "yard", x, z, yaw, specialty: "workshop" }, 0, false, { look: state.look, pal, glass: emitGlass, smoke: () => {} });
      kit.flush();
    } else if (it.slot === "station") {
      buildStation(emitToon, { kind: "site", x, z, yaw }, 0, false, { look: state.look, pal, glass: emitGlass, smoke: () => {} });
      kit.flush();
    } else if (it.slot === "leisure" && leisureList.length) {
      const entry = leisureList[ii % leisureList.length];
      buildMM(x, z, yaw + Math.PI, (P) => entry.build(P, { rnd, pal, snow: false, level: state.level, variant: ii }), 1);
    } else if (typeof it.slot === "string" && it.slot.startsWith("infra:")) {
      const ik = it.slot.slice(6);
      const fn = infraFor(state.look, ik);
      if (fn) {
        const r = fn(kit, S, { rnd, pal, roofC: pal.roof, accent: pal.accent, low: false, snow: false, seed: state.seed, p: { kind: ik, x, z, yaw, w: 0.056, d: 0.04 }, reach: 0.04 }) ?? {};
        kit.flush(x, 0, z, yaw);
        if (r.light) glowPts.push([x + r.light[0], r.light[1], z + r.light[2]]);
      }
    } else if (it.tree) {
      const cards = [];
      tree(kit, cards, rnd, { x, z, s: 0.95, kind: it.tree }, { S, groundY: 0, biome });
      kit.flush(x, 0, z);
    }
  }

  // Reference 36 mm person near front street edge (+Z)
  makeScalePerson(kit, S, 0, bd / 2 - 0.018);
  kit.flush();

  addMergedGroup(grp, out, 0);
  applyLighting(state.night, glowPts.length ? glowPts : [[0, 0.08, 0.08]]);
  scene.add(grp);
  currentGroup = grp;

  const maxH = (tpl.items ?? []).reduce((m, it) => {
    if (!it.model) return m;
    const r = resolveTemplateModel(state.look, it.model);
    return r ? Math.max(m, (r.h / 1000) * (it.k ?? 1)) : m;
  }, 0.16);
  const span = Math.max(bw, bd, maxH * 0.92, 0.30);
  camera.position.set(span * 1.05, span * 0.88, span * 1.25);
  controls.target.set(0, Math.min(0.18, maxH * 0.34), 0);
  controls.update();

  elInfo.innerHTML = `
    <div><b>${tpl.name}</b> (${tpl.id}) · ${state.level} 级</div>
    <div class="meta">尺寸: ${tpl.size[0]}×${tpl.size[1]} mm · 地面: ${tpl.ground} · 标签: ${tpl.tags.join(", ")} · 模型: ${shownModels}${shownPlaceholders ? ` (占位 ${shownPlaceholders})` : ""} · 住宅位: ${homeIdx}</div>
  `;
  window.__templateViewer = { mode: "block", template: tpl, state: { ...state } };
}

function rebuild() {
  syncUrl();
  disposeGroup(currentGroup);
  currentGroup = null;
  elLabels.innerHTML = "";
  if (state.view === "block") renderBlockView();
  else renderIslandView();
  for (const ph of placeholderLabels) {
    const div = document.createElement("div");
    div.className = "ph-tag";
    div.textContent = ph.id;
    elLabels.appendChild(div);
    ph.el = div;
  }
}

function resize() {
  const w = stage.clientWidth || window.innerWidth;
  const h = stage.clientHeight || (window.innerHeight - 44);
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  if (outlineMat.userData?.uni?.uResY) outlineMat.userData.uni.uResY.value = h;
}

window.addEventListener("resize", resize);

// Controls wiring
elView.onchange = () => { state.view = elView.value; populatePickers(); rebuild(); };
elLook.onchange = () => { state.look = elLook.value; populatePickers(); rebuild(); };
elSk.onchange = () => { state.skeleton = elSk.value; rebuild(); };
elTpl.onchange = () => { state.template = elTpl.value; rebuild(); };
elLevel.onchange = () => { state.level = Number(elLevel.value); rebuild(); };
elSeed.onchange = () => { state.seed = Math.max(0, Number(elSeed.value) || 0); rebuild(); };
document.getElementById("randSeed").onclick = () => {
  state.seed = Math.floor(Math.random() * 100000);
  elSeed.value = String(state.seed);
  rebuild();
};
elNight.onchange = () => { state.night = elNight.checked; rebuild(); };
elBloom.onchange = () => { state.bloom = elBloom.checked; syncUrl(); };

syncControls();
resize();
rebuild();

const proj = new Vector3();
let t0 = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  W.uTime.value = (now - t0) * 0.001;
  controls.update();
  if (state.bloom) composer.render();
  else renderer.render(scene, camera);

  // Project placeholder id tags
  if (placeholderLabels.length) {
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const ph of placeholderLabels) {
      proj.copy(ph.pos).project(camera);
      if (proj.z > 1) { ph.el.style.display = "none"; continue; }
      ph.el.style.display = "block";
      ph.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
      ph.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
    }
  }
}
requestAnimationFrame(tick);

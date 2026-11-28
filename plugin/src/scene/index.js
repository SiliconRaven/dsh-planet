/**
 * dsh-planet — the three.js scene (bundled into lib/client.three.js, loaded with require.async).
 *
 * The engine lives outside React: DSH unmounts the main panel on every switch, so the panel only
 * calls attach(container) / detach(). One renderer and one WebGL context per page.
 * API: docs/M1-contracts.md §3. World: §2 (+ M3b §8.2: growth, style, dir, group, planet). Characters: §4.
 *
 * M3b phase 1 (docs/M3b-world.md §9): the style-D world. Every island's terrain, homes, props and
 * stations are merged into one mesh per material for the whole planet (toon, leaf cards, outlines,
 * crease lines, glass, shore water), plus a coarse copy of each for the overview; draw calls do not
 * grow with islands or houses. Islands sit at island.dir on a planet of world.planet.radius.
 */
import {
  BatchedMesh, BoxGeometry, BufferAttribute, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, HalfFloatType, HemisphereLight,
  InstancedMesh, LineSegments, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, PCFSoftShadowMap, PerspectiveCamera,
  Quaternion, Raycaster, RingGeometry, Scene, ShaderMaterial, Sphere, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createCameraRig } from "./camera.js";
import { createLabels } from "./labels.js";
import { BODY_R, islandRadius, layoutSteps, routeOn, spotProblem } from "./islands.js";
import { buildSteps } from "./build.js";
import { builtinModel, createAssetStore, islandBlueprint } from "./blueprint.js";
import { checkPlacementValid, collectBuildings, pickBuilding, snapToGrid } from "./inspectBuild.js";
import { createBuildOverlay } from "./buildOverlay.js";
import { modelSizes, renderAssetSheet, renderThumb } from "./thumbs.js";
import { createBatch } from "./batches.js";
import { createLevelUp, createMovers, createWeather } from "./fx.js";
import { MAX_GAP, groupBridges } from "./bridges.js";
import { createSky, dayFactors } from "./sky.js";
import { cardsDepthMaterial, glassMaterial, leafTexture, lineMaterial, outlineMaterial, toonMaterial, worldUniforms } from "./toon.js";
import { DEFAULT_PERSON_H, REBUILD_K, heightOfDesc, makeScale, personHeightOf } from "./scale.js";
import { MAT, triCount } from "./geo.js";
import { createCharacterLayer } from "./characters/index.js";
import { createLookUniforms } from "./characters/materials.js";
import { PACE, PANIC_R, assignPeople, bridgeHop, freeAgentIsland, homeOf, scaleOf } from "./assign.js";
import { stationFx, turnKey } from "./jobs.js";
import { ST } from "./characters/stationDims.js";
import { STATION_DEFS } from "./stations.js";
import { homeSize } from "./houses.js";
import { fibonacciSphere, hashString, smoothstep } from "./util.js";
import { clampSize, planetRadius } from "../shared/growth.js";
import { defaultStyle } from "../shared/styles.js";
import { cameraKeyControl, cameraKeyFromRelease } from "../shared/cameraKeys.js";
import { SHORE_ROOM, SKIRT } from "./terrain.js";
import { makeBend, sagAt, tiltAt } from "./bend.js";
// continent mode (docs/M5-proposal.md 「大陆模式」): a project's region, a continent's land
import { regionBuildSteps, regionLayoutSteps } from "./region.js";
import { continentBuildSteps, continentLayout } from "./continentTerrain.js";

// eslint-disable-next-line no-undef
export const BUILD_ID = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";

const UP = new Vector3(0, 1, 0);
/** props that are extras or small pieces (M3b-2), for the invariants */
const EXTRA_KINDS = new Set(["windmill", "lighthouse", "bigSakura", "torii", "flowerfield", "snowman", "hotspring", "bonfire", "gearTower", "stoneLantern", "piece",
  "pagoda", "pavilion", "moonGate", "redLanterns", "lanternPost", "archBridge", "conveyor", "relayTower", "outcrop"]);
const TINTS = [0xf6a6b2, 0x9ad0ec, 0xf9d56e, 0xb5e48c, 0xc3aed6, 0xffb38a, 0x8fd3c7, 0xf28fad, 0xa0c4ff, 0xffd6a5];
const RESERVE = 220; // px kept free in the top-right and bottom-right corners (other plugins' widgets)
const ATLAS = 2048;  // ground-mask atlas size (px)

let createdCount = 0;

export function homeLabelHeight(H, S) {
  const customH = H?.custom?.h;
  const baseH = Number.isFinite(customH) && customH > 0
    ? customH
    : (S.storey * (H?.floors ?? 1) + S.house.roof);
  return baseH + 0.01;
}

export function createPlanet({ onSelect, onEvent, personHeight, capture = false } = {}) {
  createdCount++;
  const emit = (type, data) => { try { onEvent?.({ type, ...data }); } catch { /* debug only */ } };

  const root = document.createElement("div");
  root.style.cssText = "position:absolute;inset:0;overflow:hidden;outline:none;";
  root.tabIndex = -1;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%;outline:none;touch-action:none;cursor:grab;";
  root.append(canvas);

  // (window.__dshPlanetDev.antialias === false: the dev harness with ?aa=0, for tools/perf to measure what MSAA costs)
  const devOpts = (typeof window !== "undefined" && window.__dshPlanetDev) || {};
  const renderer = new WebGLRenderer({ canvas, antialias: devOpts.antialias !== false, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const gl = renderer.getContext();
  let gpuName = null;
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    gpuName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch { /* ignore */ }
  const stats = { frames: 0, rendered: 0, attaches: 0, detaches: 0, lost: 0, islandRebuilds: 0, worldUpdates: 0, buildMs: 0, mergeMs: 0 };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stats.lost++; emit("context-lost"); });

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.02, 100);
  scene.add(camera);

  // lights: the characters (M1 chibi) are lit by these; the sun also casts the world's shadows, from
  // the same view-space direction as the cel ramp (WU.uLightDir), so shadows and shading agree
  const hemi = new HemisphereLight(0xd6e8ff, 0x31415f, 1.1);
  scene.add(hemi);
  const sun = new DirectionalLight(0xfff3dc, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.0015;
  sun.shadow.radius = 1.5;
  scene.add(sun, sun.target);
  const fill = new DirectionalLight(0xffffff, 0.35);
  fill.position.set(0, 0, 1);
  camera.add(fill);
  const lights = { hemi, sun, fill };

  // ---------- world materials (style D) ----------
  const WU = createLookUniforms(); // the world's copy of the characters' light uniforms
  const W = worldUniforms(WU);
  const sky = createSky(scene, W);
  const toonMat = toonMaterial(W);
  const leafTex = leafTexture();
  const cardsMat = toonMaterial(W, { side: DoubleSide, map: leafTex });
  const cardsDepth = cardsDepthMaterial(leafTex);
  const outlineMat = outlineMaterial(W);
  const linesMat = lineMaterial(W);
  const glassMat = glassMaterial(W);
  const atlasCanvas = document.createElement("canvas");
  atlasCanvas.width = atlasCanvas.height = ATLAS;
  const atlasTex = new CanvasTexture(atlasCanvas);
  atlasTex.minFilter = LinearFilter;
  atlasTex.generateMipmaps = false;
  atlasTex.flipY = false;
  W.uGround.value = atlasTex;

  // ---------- islands ----------
  let S = makeScale(Number.isFinite(personHeight) && personHeight >= 0.024 && personHeight <= 0.07 ? personHeight : DEFAULT_PERSON_H);
  /** dev overrides (?level= / ?terrain= / ?biome= / ?houseStyle= / ?extras= / ?palette= / ?specialty=) */
  let dev = { level: null, terrain: null, biome: null, houseStyle: null, extras: null, palette: null, specialty: null, only: null, houses: null, floors: null, size: null };
  // ---------- island blueprints and the player's own models (blueprint.js, docs/blueprint-api.md) ----------
  /** the host's asset list (world.assets, from the client's blueprint sync) */
  let bpAssets = [];
  /** island id → the blueprint rev it threw with: built without it until the next rev */
  const bpBroken = new Map();
  /** island id → { rev, ok, at, errors, warnings, error? } how its blueprint went */
  const bpStatus = new Map();
  let bpRefresh = 0;
  const assetStore = createAssetStore({
    // (a model came in: the islands that use it are built again, a few at once; also refresh active build ghost)
    onChange: () => {
      if (interactMode === "build" && buildTool && ghostState) {
        const e = islands.get(ghostState.islandId);
        if (e) updateGhostAtLocal(e, ghostState.x, ghostState.z, buildTool);
      }
      if (world && !bpRefresh) bpRefresh = setTimeout(() => { bpRefresh = 0; if (world) setWorld(world); }, 80);
    },
  });
  /** what the island's blueprint adds to its build key ("" without one) */
  function bpKey(isl) {
    const rev = isl.blueprint?.current ? isl.blueprint.rev : null;
    if (rev == null) return "";
    if (bpBroken.get(isl.id) === rev) return `bad${rev}`;
    try { return islandBlueprint(isl, { assets: bpAssets, store: assetStore })?.sig ?? ""; } catch { return `bad${rev}`; }
  }
  const devFor = (isl) => !dev.only || dev.only.includes(isl.id);
  const devLevel = (isl) => (devFor(isl) ? dev.level : null);
  const devTerrain = (isl) => (devFor(isl) ? dev.terrain : null);
  /** the island as the dev overrides want it (a copy; the world's own object is never changed) */
  function withDev(isl) {
    if (isl.kind === "raft") return isl;
    if (dev.only && !dev.only.includes(isl.id)) return isl;
    const st = dev.biome || dev.houseStyle || dev.extras || dev.palette != null;
    const gr = dev.specialty || dev.houses != null || dev.floors != null || dev.size != null;
    if (!st && !gr) return isl;
    const style = { ...(isl.style ?? defaultStyle(isl)) };
    if (dev.biome) style.biome = dev.biome;
    if (dev.houseStyle) style.houseStyle = dev.houseStyle;
    if (dev.extras) style.extras = dev.extras;
    if (dev.palette != null) style.palette = dev.palette;
    let growth = isl.growth;
    if (gr && growth) {
      growth = { ...growth };
      if (dev.specialty) growth.specialty = dev.specialty;
      if (dev.houses != null) growth.houses = Array.from({ length: dev.houses }, (_, i) => growth.houses?.[i] ?? { floors: 1, residents: 3 });
      if (dev.floors != null) growth.houses = (growth.houses ?? []).map((h) => ({ ...h, floors: dev.floors }));
      if (dev.size != null) growth.size = dev.size;
    }
    return { ...isl, style, growth };
  }
  /** id → entry: { isl, key, layout, built, dir, quat, pos, matrix, r, reach, top, ground, group, rN } */
  const islands = new Map();
  let planetR = 1;
  let landKey = "", glassKey = "";
  let bridges = [];
  let glowAll = []; // world positions of every lamp / lit window
  let lod = "detail";
  // shaders compiled ahead (see warmShaders): a warm walks the whole scene twice, tens of ms, so it runs at
  // the first frame, when a wave of builds is done, and when a program was made on the way (for its other
  // output); never on a mere status change
  let warmDue = true, lastWarm = 0, warmedPrograms = -1;
  // (and what is added to the scene since, on its own: batches grown, glass and lines remade, …)
  const freshObjects = new Set();
  scene.addEventListener("childadded", (e) => { if (e.child) freshObjects.add(e.child); });
  // the plaza flag (pole + cloth) only stands while someone there has unread finished work
  const flagGeo = (() => {
    const tint = (g, hex) => {
      const c = new Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new BufferAttribute(a, 3));
      g.deleteAttribute("uv");
      return g.index ? g.toNonIndexed() : g;
    };
    const pole = tint(new CylinderGeometry(0.0018, 0.0024, 0.075, 6).translate(0, -0.0375, 0), 0x7a5232);
    const cloth = tint(new BoxGeometry(0.026, 0.016, 0.001).translate(0.013, -0.009, 0), 0x3ccb7f);
    return mergeGeometries([pole, cloth], false);
  })();
  const flagMat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  flagMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLight = WU.uLight;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uLight;").replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= uLight;");
  };
  const flags = new InstancedMesh(flagGeo, flagMat, 64);
  flags.count = 0;
  flags.castShadow = true;
  flags.frustumCulled = false;
  scene.add(flags);
  let flagIslands = [];
  // open doors: a dark doorway and the door leaf swung out, while someone goes in or comes out
  const doorGeo = (() => {
    // unit door (1 wide, 1 high), scaled per instance by (w, h, w): z offsets are in door widths
    const hole = new BoxGeometry(1, 1, 0.02).translate(0, 0.5, 0.03);
    const leaf = new BoxGeometry(1, 1, 0.05).translate(0.5, 0.5, 0);
    leaf.rotateY(-1.25); leaf.translate(-0.5, 0, 0.06);
    const col = (g, v) => { const n = g.attributes.position.count; g.setAttribute("aShade", new BufferAttribute(new Float32Array(n).fill(v), 1)); g.deleteAttribute("uv"); g.deleteAttribute("normal"); return g; };
    return mergeGeometries([col(hole, 0), col(leaf, 1)], false);
  })();
  const doorMat = new ShaderMaterial({
    uniforms: { uLight: WU.uLight, uNight: { value: 0 } },
    vertexShader: "attribute float aShade; varying float vS; varying vec3 vC; void main(){ vS = aShade; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uLight; uniform float uNight; varying float vS; varying vec3 vC; void main(){ vec3 inside = mix(vec3(0.16, 0.12, 0.2) * uLight, vec3(1.0, 0.62, 0.3) * 0.9, uNight); gl_FragColor = vec4(mix(inside, vC * uLight, vS), 1.0); \n#include <colorspace_fragment>\n}",
  });
  const doorMesh = new InstancedMesh(doorGeo, doorMat, 32);
  doorMesh.count = 0;
  doorMesh.frustumCulled = false;
  doorMesh.setColorAt(0, new Color(1, 1, 1));
  scene.add(doorMesh);

  /** where an island sits when the model has not said (M1's 32 Fibonacci slots, or more) */
  const fallbackDirs = new Map();
  function dirOf(isl, count) {
    if (Array.isArray(isl.dir) && isl.dir.length === 3 && isl.dir.every(Number.isFinite)) return new Vector3(...isl.dir).normalize();
    const n = Math.max(32, count);
    if (!fallbackDirs.has(n)) fallbackDirs.set(n, fibonacciSphere(n));
    return fallbackDirs.get(n)[Math.max(0, Math.min(n - 1, isl.slot ?? 0))].clone();
  }

  /** what the island's work builds: the top two lines of work, and how many small pieces the rest get */
  function specSig(g) {
    const sp = g?.specialty ?? [];
    return sp.map((x, i) => (i < 2 ? x.kind : x.share >= 0.22 ? `${x.kind}2` : x.share >= 0.1 ? x.kind : "")).filter(Boolean).join(",");
  }
  function keyOf(isl) {
    isl = withDev(isl);
    const g = isl.growth;
    const st = isl.style;
    return [isl.kind, isl.seed, (g?.size ?? isl.residents ?? 0).toFixed(3), levelOfIsl(isl), (g?.houses ?? []).map((h) => h.floors).join(""), isl.houses,
      st ? `${st.biome}/${st.houseStyle}/${st.terrain}/${st.palette}/${(st.extras ?? []).join("+")}` : isl.wsl, planetR.toFixed(4), S.person, devTerrain(isl), specSig(g), bpKey(isl),
      isl.region?.key ?? isl.continent?.key ?? ""].join("|");
  }
  /** the level an island is drawn at (the dev override, or its growth) */
  const levelOfIsl = (isl) => devLevel(isl) ?? isl.growth?.level ?? 1;

  // ---------- islands: built across frames (M3b-2), installed whole, the world meshes updated per island ----------
  /** id → the direction of every island in the world (built or not), for the camera and placeholders */
  const worldDir = new Map();
  /** id → { isl, key, it, done, result, spent, steps } a build in progress */
  const jobs = new Map();
  /** focus requests for islands that are not built yet: done when they are */
  let pendingFocus = null;
  const batches = {
    land: createBatch(scene, toonMat, { name: "land", cast: true, receive: true }),
    cards: createBatch(scene, cardsMat, { name: "cards", cast: true, receive: true, depth: cardsDepth }),
    outline: createBatch(scene, outlineMat, { name: "outline" }),
    landLow: createBatch(scene, toonMat, { name: "land-low", receive: true, lodKey: "low" }),
  };
  let linesMesh = null;
  /** group → its bridges (each with its batch key) */
  const bridgesByGroup = new Map();
  /**
   * id → the island's shore water in the planet frame { detail, low }. The sea shows the detailed rings
   * only round the islands drawn in detail (nearNow), the coarse ones elsewhere: one mesh for the whole
   * planet that is not culled, and the detailed rings of every island were a third of an island view's
   * triangles (2026-11-26 perf check).
   */
  const shoreParts = new Map();
  let shoreKey = "";
  let glassMeshes = { detail: null, low: null };
  const buildLog = { slices: 0, maxSliceMs: 0, totalMs: 0, installs: 0, maxInstallMs: 0, firstAt: 0, doneAt: 0, lastInstallMs: 0 };

  function placeEntry(e, dir) {
    if (!e.dir || !e.dir.equals(dir) || e.R !== planetR) {
      e.dir = dir;
      e.R = planetR;
      e.quat = new Quaternion().setFromUnitVectors(UP, dir);
      e.pos = dir.clone().multiplyScalar(planetR);
      e.matrix = new Matrix4().compose(e.pos, e.quat, new Vector3(1, 1, 1));
      e.top = dir.clone().multiplyScalar(planetR + e.layout.groundY + 0.09);
      e.ground = dir.clone().multiplyScalar(planetR + e.layout.groundY);
      return true;
    }
    return false;
  }
  function disposeBuilt(b) {
    for (const set of [b.detail, b.low]) for (const g of Object.values(set)) g?.dispose?.();
  }

  /** a build job: layout then geometry, a generator that yields between its costly parts */
  function* buildJob(isl) {
    // (continent mode: a region on a continent, or a continent's land; no blueprints there yet)
    if (isl.region || isl.kind === "continent") {
      const o = { S, R: planetR, level: devLevel(isl) ?? undefined };
      const layout = isl.region ? yield* regionLayoutSteps(withDev(isl), o) : continentLayout(isl, o);
      yield;
      return { layout, built: yield* (isl.region ? regionBuildSteps(isl, layout) : continentBuildSteps(isl, layout)) };
    }
    const src = withDev(isl);
    // (dev pages: ?bp= puts one blueprint on every island, or the ?only= ones)
    const base = { S, R: planetR, level: devLevel(isl) ?? undefined, terrain: devTerrain(isl) ?? undefined, ...(dev.bp && devFor(isl) ? { bp: dev.bp } : {}) };
    // with its blueprint; if that throws, the island is built without it and the client hears of it
    // (it reports the rev to the host, which goes back to the last good one: docs/blueprint-api.md)
    const rev = isl.blueprint?.current ? isl.blueprint.rev : null;
    if (rev != null && bpBroken.get(isl.id) !== rev) {
      let bx = null;
      try {
        bx = islandBlueprint(src, { assets: bpAssets, store: assetStore });
        if (bx) {
          const layout = yield* layoutSteps(src, { ...base, bp: bx.bp, extraLots: bx.extraLots });
          yield;
          const built = yield* buildSteps(src, layout);
          const warnings = [...(bx.warnings ?? []), ...(layout.warnings ?? [])];
          const st = { rev, ok: true, at: Date.now(), errors: bx.errors, warnings, loading: bx.loading };
          bpStatus.set(isl.id, st);
          emit("blueprint", { id: isl.id, ...st });
          return { layout, built };
        }
      } catch (err) {
        bpBroken.set(isl.id, rev);
        const st = { rev, ok: false, at: Date.now(), errors: bx?.errors ?? [], warnings: bx?.warnings ?? [], error: String(err?.message ?? err).slice(0, 200) };
        bpStatus.set(isl.id, st);
        emit("blueprint", { id: isl.id, ...st });
      }
    }
    if (rev == null) bpStatus.delete(isl.id);
    const layout = yield* layoutSteps(src, base);
    yield;
    const built = yield* buildSteps(src, layout);
    return { layout, built };
  }
  function startJob(isl, key) {
    const j = jobs.get(isl.id);
    if (j && j.key === key) { j.isl = isl; return; }
    jobs.set(isl.id, { isl, key, it: buildJob(isl), spent: 0, steps: 0, result: null, born: performance.now() });
    if (!buildLog.firstAt) buildLog.firstAt = performance.now();
    wake();
    schedulePump();
  }
  /** lower = sooner: what the camera is looking at first, the island that needs you, then by distance */
  function jobPriority(j) {
    const id = j.isl.id;
    if (pendingFocus?.islandId === id) return -3;
    if (rig.mode === "island" && rig.focusId === id) return -2;
    if (world?.attention?.islandId === id) return -1;
    const d = worldDir.get(id);
    if (!d) return 9;
    return 1 - d.dot(camera.position.clone().normalize());
  }
  /**
   * Run build jobs for up to `budget` ms (always at least one step), then install every finished one
   * at once. `all`: run everything to the end (tests, bench, a dev flush).
   */
  function pump(budget, all = false) {
    if (!jobs.size) return 0;
    const t0 = performance.now();
    const order = [...jobs.values()].filter((j) => !j.result).sort((a, b) => jobPriority(a) - jobPriority(b));
    for (const j of order) {
      while (!j.result) {
        const s0 = performance.now();
        const r = j.it.next();
        const ms = performance.now() - s0;
        j.spent += ms; j.steps++;
        buildLog.maxSliceMs = Math.max(buildLog.maxSliceMs, ms);
        buildLog.totalMs += ms;
        if (r.done) j.result = r.value;
        if (!all && performance.now() - t0 > budget) break;
      }
      if (!all && performance.now() - t0 > budget) break;
    }
    buildLog.slices++;
    const done = [...jobs.values()].filter((j) => j.result);
    // (a level-up waits for its scaffolds to be up before the new island is swapped in)
    for (const j of done) if (j.levelUp && !j.held && !all) { j.held = true; startLevelUp(j); }
    const now = performance.now();
    const ready = done.filter((j) => all || !j.holdUntil || j.holdUntil <= now);
    if (!ready.length) return 0;
    for (const j of ready) jobs.delete(j.isl.id);
    install(ready);
    if (smallDirty && (!jobs.size || performance.now() - smallAt > 400)) mergeSmall();
    if (bridgeDirty.size && ![...jobs.values()].some((j) => bridgeDirty.has(j.isl.group ?? null))) updateWorldMeshes([]);
    if (!jobs.size) { buildLog.doneAt = performance.now(); warmDue = true; }
    return ready.length;
  }
  /** Finish every build now (dev pages, tests, bench). */
  function flushBuilds() { while (jobs.size) pump(0, true); }

  /** Swap finished islands in: entries, the world meshes, people, labels. */
  function install(done) {
    const t0 = performance.now();
    const changed = [];
    for (const j of done) {
      const id = j.isl.id;
      const old = islands.get(id);
      const e = { isl: j.isl, key: j.key, layout: j.result.layout, built: j.result.built, rN: islandRadius(j.isl), group: j.isl.group ?? null, level: levelOfIsl(j.isl) };
      placeEntry(e, worldDir.get(id) ?? dirOf(j.isl, worldDir.size));
      e.reach = e.layout.shape?.reach ?? e.layout.r;
      e.r = e.layout.kind === "raft" ? 0.085 : e.layout.shape.maxEdge;
      if (old) disposeBuilt(old.built);
      islands.set(id, e);
      changed.push(id);
      stats.islandRebuilds++;
      stats.buildMs += j.spent;
      if (j.levelUp) finishLevelUp(j, e);
    }
    updateWorldMeshes(changed);
    // people stand on the new layout; labels, emitters, the halo follow (M4 §5: a restyled island
    // has other places: everyone is placed again, and whoever was on the way somewhere finds a new way)
    if (world) {
      assigned = new Map([...assigned].filter(([k]) => !changed.some((id) => k.startsWith(`${id}|`))));
      labels.setIslands(world.islands ?? []);
      replan(new Set(changed));
      labels.setHomes(homesOf(world));
    }
    if (pendingFocus && islands.has(pendingFocus.islandId)) { const f = pendingFocus; pendingFocus = null; f.run(); }
    const ms = performance.now() - t0;
    if (ms > buildLog.maxInstallMs) buildLog.maxInstallParts = buildLog.lastMerge;
    buildLog.lastJobs = done.map((j) => ({ id: j.isl.id, ms: Math.round(j.spent), steps: j.steps, wallMs: Math.round(performance.now() - j.born) }));
    buildLog.installs++;
    buildLog.lastInstallMs = ms;
    buildLog.maxInstallMs = Math.max(buildLog.maxInstallMs, ms);
    wake();
  }
  function uninstall(id) {
    const e = islands.get(id);
    if (!e) return;
    disposeBuilt(e.built);
    islands.delete(id);
    for (const b of Object.values(batches)) b.set(id, null);
    tiles.delete(id);
  }

  /**
   * A point of the island's layout (island-local, the flat design: x, z on the island, y = groundY on
   * the ground) where it is on the planet: the island bends with the sphere (bend.js, M3b §12).
   */
  function onPlanet(e, x, y, z, out = new Vector3()) {
    return out.set(x, y - sagAt(e.layout?.bendR ?? e.R ?? planetR, x, z), z).applyMatrix4(e.matrix);
  }
  /** Copy a local geometry into the planet frame: aLocal (island-local, y from the ground), atlas uvs. */
  function toWorld(g, e, tile) {
    const c = g.clone();
    if (c.attributes.aMat && !c.attributes.aLocal) {
      const p = c.attributes.position, n = p.count, loc = new Float32Array(n * 3);
      const gy = e.layout.groundY;
      for (let i = 0; i < n; i++) { loc[i * 3] = p.getX(i); loc[i * 3 + 1] = p.getY(i) - gy; loc[i * 3 + 2] = p.getZ(i); }
      c.setAttribute("aLocal", new BufferAttribute(loc, 3));
    }
    if (c.attributes.aMat) {
      const n = c.attributes.position.count;
      if (tile) {
        const m = c.attributes.aMat, uv = c.attributes.aUv;
        for (let i = 0; i < n; i++) {
          if (((m.getX(i) + 0.5) | 0) % 16 !== MAT.grass) continue;
          const u = uv.getX(i), v = uv.getY(i);
          if (u < 0) continue;
          uv.setXY(i, (tile.x0 + u * tile.size) / ATLAS, (tile.y0 + v * tile.size) / ATLAS);
        }
      }
    }
    c.applyMatrix4(e.matrix);
    return c;
  }
  /** world-space parts (bridges) get an empty aLocal */
  function withLocal(g) {
    if (g.attributes.aMat && !g.attributes.aLocal) g.setAttribute("aLocal", new BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  }

  // ---- the ground-mask atlas: a tile per island, kept when the island is rebuilt (only its tile is redrawn)
  const tiles = new Map(); // id → { x0, y0, size }
  let shelf = { x: 8, y: 8, rowH: 0 };
  let atlasOnGpu = false;
  const tileCanvas = document.createElement("canvas"), tileSmall = document.createElement("canvas");
  const tileTex = new CanvasTexture(tileCanvas);
  tileTex.flipY = false;
  tileTex.generateMipmaps = false;
  const wantTile = (e) => (e.built.mask ? Math.min(512, Math.max(96, Math.ceil((2 * e.built.mask.half) / 0.0018))) : 0);
  /** a tile's size for an island not built yet: from the room the model leaves it */
  const guessTile = (isl) => (isl.kind === "raft" ? 0 : Math.min(512, Math.max(96, Math.ceil((2 * (SHORE_ROOM * islandRadius(isl) + 0.012)) / 0.0018))));
  /** the world's islands get their tiles up front (biggest first); a new island later takes a free place */
  function reserveTiles(list) {
    if (!islands.size && list.some((isl) => !tiles.has(isl.id))) {
      // nothing built yet: pack the whole world now, shrinking the tiles until they all fit
      const all = list.filter((isl) => guessTile(isl)).sort((a, b) => guessTile(b) - guessTile(a));
      for (let scale = 1; scale > 0.05; scale *= 0.88) {
        tiles.clear();
        shelf = { x: 8, y: 8, rowH: 0 };
        let ok = true;
        for (const isl of all) {
          const want = Math.floor(guessTile(isl) * scale);
          if (shelf.x + want > ATLAS) { shelf.x = 8; shelf.y += shelf.rowH + 2; shelf.rowH = 0; }
          if (shelf.y + want > ATLAS) { ok = false; break; }
          tiles.set(isl.id, { x0: shelf.x, y0: shelf.y, size: want, reserved: true });
          shelf.x += want + 2; shelf.rowH = Math.max(shelf.rowH, want);
        }
        if (ok) return;
      }
      return;
    }
    const fresh = list.filter((isl) => !tiles.has(isl.id) && guessTile(isl)).sort((a, b) => guessTile(b) - guessTile(a));
    for (const isl of fresh) {
      const want = guessTile(isl);
      if (shelf.x + want > ATLAS) { shelf.x = 8; shelf.y += shelf.rowH + 2; shelf.rowH = 0; }
      if (shelf.y + want > ATLAS) return; // (full: allocTiles packs again when the island is installed)
      tiles.set(isl.id, { x0: shelf.x, y0: shelf.y, size: want });
      shelf.x += want + 2; shelf.rowH = Math.max(shelf.rowH, want);
    }
  }
  /** a tile for each island in `ids` (true: every tile moved, so every island's uvs must be redone) */
  function allocTiles(ids) {
    let repack = false;
    for (const id of ids) {
      const e = islands.get(id);
      const want = wantTile(e);
      if (!want) { tiles.delete(id); continue; }
      const t = tiles.get(id);
      if (t && (t.size >= Math.floor(want * 0.7) || t.reserved)) continue;
      if (shelf.x + want > ATLAS) { shelf.x = 8; shelf.y += shelf.rowH + 2; shelf.rowH = 0; }
      if (shelf.y + want > ATLAS) { repack = true; break; }
      tiles.set(id, { x0: shelf.x, y0: shelf.y, size: want });
      shelf.x += want + 2; shelf.rowH = Math.max(shelf.rowH, want);
    }
    if (!repack) return false;
    // full: pack every island again, shrinking the tiles until they fit
    const list = [...islands.values()];
    for (let scale = 1; scale > 0.05; scale *= 0.85) {
      tiles.clear();
      shelf = { x: 8, y: 8, rowH: 0 };
      let ok = true;
      const order = list.map((e) => [e, Math.floor(Math.max(wantTile(e), world ? guessTile(e.isl) : 0) * scale)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
      for (const [e, s] of order) {
        if (shelf.x + s > ATLAS) { shelf.x = 8; shelf.y += shelf.rowH + 2; shelf.rowH = 0; }
        if (shelf.y + s > ATLAS) { ok = false; break; }
        tiles.set(e.isl.id, { x0: shelf.x, y0: shelf.y, size: s });
        shelf.x += s + 2; shelf.rowH = Math.max(shelf.rowH, s);
      }
      if (ok) break;
    }
    return true;
  }
  const g2 = atlasCanvas.getContext("2d");
  function drawTiles(ids, full) {
    g2.setTransform(1, 0, 0, 1, 0, 0);
    g2.globalCompositeOperation = "source-over";
    g2.filter = "none";
    if (full) { g2.fillStyle = "#000"; g2.fillRect(0, 0, ATLAS, ATLAS); }
    const gt = tileCanvas.getContext("2d"), gs = tileSmall.getContext("2d");
    for (const id of ids) {
      const e = islands.get(id), t = tiles.get(id);
      if (!e || !t || !e.built.mask) continue;
      // drawn at half size and scaled up smoothly: the soft edge the shader cuts comes free (a canvas
      // blur filter on the full tile cost tens of ms)
      const hs = Math.max(8, Math.round(t.size / 2));
      if (tileCanvas.width !== t.size) { tileCanvas.width = tileCanvas.height = t.size; }
      if (tileSmall.width !== hs) { tileSmall.width = tileSmall.height = hs; }
      gs.setTransform(1, 0, 0, 1, 0, 0);
      gs.globalCompositeOperation = "source-over";
      gs.filter = "none";
      gs.fillStyle = "#000";
      gs.fillRect(0, 0, hs, hs);
      e.built.mask.draw(gs, { x0: 0, y0: 0, size: hs, noBlur: true });
      gt.setTransform(1, 0, 0, 1, 0, 0);
      gt.globalCompositeOperation = "source-over";
      gt.filter = "none";
      gt.imageSmoothingEnabled = true;
      gt.imageSmoothingQuality = "high";
      gt.drawImage(tileSmall, 0, 0, t.size, t.size);
      g2.globalCompositeOperation = "source-over";
      g2.filter = "none";
      g2.drawImage(tileCanvas, t.x0, t.y0);
      if (atlasOnGpu && !full) {
        const tex = renderer.properties.get(atlasTex).__webglTexture;
        if (tex) {
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, t.x0, t.y0, gl.RGBA, gl.UNSIGNED_BYTE, tileCanvas);
          renderer.resetState(); // (three's state cache: the texture binding changed behind its back)
        } else atlasTex.needsUpdate = true;
      }
    }
    if (full || !atlasOnGpu) {
      atlasTex.needsUpdate = true;
      // (uploaded now, so the next island can be copied into its tile alone)
      try { renderer.initTexture(atlasTex); atlasOnGpu = true; } catch { /* on the next draw */ }
    }
  }

  /** The world meshes after islands `changed` were (re)installed or moved; `all` re-sets every island. */
  function updateWorldMeshes(changed, all = false, extraGroups = []) {
    const t0 = performance.now();
    const lap = { t: performance.now() }, parts = {};
    const mark = (k) => { const n = performance.now(); parts[k] = Math.round((n - lap.t) * 10) / 10; lap.t = n; };
    const repack = allocTiles(changed) || all;
    const set = repack ? [...islands.keys()] : changed;
    drawTiles(set, repack || !atlasOnGpu && set.length === islands.size);
    mark("tiles");
    for (const id of set) {
      const e = islands.get(id);
      if (!e) continue;
      const tile = tiles.get(id);
      const put = (b, part, lodKey, withTile) => { const g = e.built[lodKey]?.[part]; b.set(id, g ? toWorld(g, e, withTile ? tile : null) : null); };
      put(batches.land, "toon", "detail", true);
      put(batches.cards, "cards", "detail", false);
      put(batches.outline, "hull", "detail", false);
      put(batches.landLow, "toon", "low", true);
    }
    mark("batches");
    // bridges between islands of one group: only the groups with a changed island are built again
    const list = [...islands.values()];
    const groups = new Set([...set.map((id) => islands.get(id)?.group), ...extraGroups, ...bridgeDirty].filter(Boolean));
    if (repack || all) for (const e of list) if (e.group) groups.add(e.group);
    for (const g of [...bridgesByGroup.keys()]) if (!list.some((e) => e.group === g)) groups.add(g);
    // (while islands are still coming in, a group's bridges wait until its islands are all in)
    for (const grp of [...groups]) if ([...jobs.values()].some((j) => (j.isl.group ?? null) === grp)) { groups.delete(grp); bridgeDirty.add(grp); }
    for (const grp of groups) {
      bridgeDirty.delete(grp);
      for (const b of Object.values(batches)) for (const id of [...b.ids()]) if (id.startsWith(`bridge:${grp}:`)) b.set(id, null);
      const members = list.filter((e) => e.group === grp);
      const made = members.length >= 2 ? groupBridges(members.map((e) => ({ id: e.isl.id, group: e.group, dir: e.dir, quat: e.quat, matrix: e.matrix, layout: e.layout, offshore: e.layout.offshore })), planetR) : [];
      made.forEach((b, k) => {
        b.key = `bridge:${grp}:${k}`;
        if (b.toon.length) batches.land.set(b.key, mergeGeometries(b.toon.map((g) => withLocal(g.clone())), false));
        if (b.hull.length) batches.outline.set(b.key, mergeGeometries(b.hull.map((g) => g.clone()), false));
        if (b.low.length) batches.landLow.set(b.key, mergeGeometries(b.low.map((g) => withLocal(g.clone())), false));
        for (const g of [...b.toon, ...b.hull, ...b.low]) g.dispose();
        b.toon = b.hull = b.low = [];
      });
      if (made.length) bridgesByGroup.set(grp, made); else bridgesByGroup.delete(grp);
    }
    bridges = [...bridgesByGroup.values()].flat();
    mark("bridges");
    // crease lines, shore water, glass: merged again (small; while islands are still coming in, at most
    // every 400 ms, and once more when the last one is in)
    if (jobs.size && performance.now() - smallAt < 400) smallDirty = true;
    else mergeSmall(list);
    mark("lines+shore+glass");
    rebuildMovers();
    updatePlaceholders();
    syncLandBounds();
    updateEmitters();
    landKey = list.map((e) => e.isl.id).join(",");
    applyLod(true);
    mark("rest");
    stats.mergeMs = Math.round(performance.now() - t0);
    buildLog.lastMerge = parts;
  }
  let smallDirty = false, smallAt = 0;
  const bridgeDirty = new Set();
  function mergeSmall(list = [...islands.values()]) {
    smallDirty = false;
    smallAt = performance.now();
    if (linesMesh) { scene.remove(linesMesh); linesMesh.geometry.dispose(); linesMesh = null; }
    const lineGeos = list.map((e) => e.built.detail.lines && toWorld(e.built.detail.lines, e, null)).filter(Boolean);
    if (lineGeos.length) {
      linesMesh = new LineSegments(mergeGeometries(lineGeos, false), linesMat);
      for (const g of lineGeos) g.dispose();
      linesMesh.frustumCulled = false;
      linesMesh.renderOrder = 2;
      linesMesh.name = "lines";
      scene.add(linesMesh);
    }
    for (const p of shoreParts.values()) { p.detail?.dispose(); p.low?.dispose(); }
    shoreParts.clear();
    for (const e of list) {
      const part = (lodKey) => (e.built[lodKey]?.shore ? toWorld(e.built[lodKey].shore, e, null) : null);
      shoreParts.set(e.isl.id, { detail: part("detail"), low: part("low") });
    }
    shoreKey = "";
    glassKey = "";
    rebuildGlass();
  }

  /** windows: lit at night only on lively islands (aLit 1 → 0 elsewhere) */
  function rebuildGlass() {
    for (const m of Object.values(glassMeshes)) if (m) { scene.remove(m); m.geometry.dispose(); }
    glassMeshes = { detail: null, low: null };
    glowAll = [];
    for (const lodKey of ["detail", "low"]) {
      const geos = [];
      for (const e of islands.values()) {
        const g = e.built[lodKey]?.glass;
        if (!g) continue;
        const c = g.clone();
        const lively = e.isl.growth?.lively ?? !!e.isl.active7d;
        if (!lively) { const a = c.attributes.aLit; for (let i = 0; i < a.count; i++) if (a.getX(i) > 0.5 && a.getX(i) < 1.5) a.setX(i, 0); }
        c.applyMatrix4(e.matrix);
        geos.push(c);
      }
      if (!geos.length) continue;
      const m = new Mesh(mergeGeometries(geos, false), glassMat);
      for (const g of geos) g.dispose();
      m.frustumCulled = false;
      m.name = `glass-${lodKey}`;
      scene.add(m);
      glassMeshes[lodKey] = m;
    }
    for (const e of islands.values()) {
      const lively = e.isl.growth?.lively ?? !!e.isl.active7d;
      for (const [x, y, z] of e.built.glowPts ?? []) glowAll.push({ p: new Vector3(x, y, z).applyMatrix4(e.matrix), lively });
    }
    sky.setGlows(glowAll.filter((g) => g.lively).map((g) => g.p));
    glowFor = null;
    applyLod(true);
  }

  /** which islands are near enough for their detailed model (the rest show their overview model) */
  const nearNow = new Map();
  function islandLod() {
    const detailSet = lod === "detail";
    const cp = camera.position;
    // (quality "lean": the island looked at, or the one under the camera's target, and no others)
    const lean = !capture && QUALITY[quality.level].lean;
    const tgt = lean ? rig.target() : null;
    const looked = (e) => (rig.mode === "island" && rig.focusId === e.isl.id) || tgt.distanceTo(e.ground) < e.reach + 0.05;
    for (const e of islands.values()) nearNow.set(e.isl.id, detailSet && (capture || cp.distanceTo(e.ground) < 1.5 + e.reach) && (!lean || looked(e)));
    for (const b of bridges) nearNow.set(b.key, detailSet && (nearNow.get(b.a) || nearNow.get(b.b)));
    for (const b of [batches.land, batches.cards, batches.outline]) for (const id of b.ids()) b.setVisibleAt(id, !!nearNow.get(id));
    for (const id of batches.landLow.ids()) batches.landLow.setVisibleAt(id, !nearNow.get(id));
  }
  function applyLod(force) {
    const d = camera.position.length() / planetR;
    const want = capture ? "detail" : lod === "low" ? (d < 2.5 ? "detail" : "low") : d > 2.7 ? "low" : "detail";
    if (force || want !== lod || lod === "detail") islandLod();
    if (!force && want === lod) { updateShore(); return; }
    lod = want;
    islandLod();
    for (const b of [batches.land, batches.cards]) b.visible = lod === "detail";
    batches.outline.visible = lod === "detail" && !QUALITY[quality.level].noInk;
    if (linesMesh) linesMesh.visible = lod === "detail";
    batches.landLow.visible = true;
    if (glassMeshes.detail) glassMeshes.detail.visible = lod === "detail";
    if (glassMeshes.low) glassMeshes.low.visible = lod === "low";
    updateShore();
  }
  /** The sea's shore rings: detailed round the islands drawn in detail, coarse round the rest (merged again when that changes). */
  function updateShore() {
    let key = lod;
    for (const id of shoreParts.keys()) key += lod === "detail" && nearNow.get(id) ? "d" : "l";
    if (key === shoreKey) return;
    shoreKey = key;
    const geos = [];
    for (const [id, p] of shoreParts) {
      const g = lod === "detail" && nearNow.get(id) ? p.detail ?? p.low : p.low ?? p.detail;
      if (g) geos.push(g);
    }
    sky.setShore(geos.length ? mergeGeometries(geos, false) : null);
  }

  function updateEmitters() {
    const list = [];
    for (const e of islands.values()) {
      const smoke = new Set(e.isl.smokeHouses ?? []);
      const lively = e.isl.growth?.lively ?? !!e.isl.active7d;
      for (const c of e.built.chimneys) {
        const err = smoke.has(c.house);
        if (!err && (!lively || c.house % 2 === 1)) continue;
        list.push({ pos: new Vector3(c.x, c.y, c.z).applyMatrix4(e.matrix), up: e.dir, quat: e.quat, kind: err ? "error" : "chimney", seed: (hashString(e.isl.id + c.house) % 100) / 100 });
      }
      // work chimneys smoke on lively islands; hot springs always steam
      if (lively) (e.built.stacks ?? []).forEach((q, i) => list.push({ pos: new Vector3(q[0] ?? q.x, q[1] ?? q.y, q[2] ?? q.z).applyMatrix4(e.matrix), up: e.dir, quat: e.quat, kind: "chimney", seed: ((hashString(e.isl.id) + i * 37) % 100) / 100 }));
      (e.built.steam ?? []).forEach((q, i) => list.push({ pos: new Vector3(q.x, q.y, q.z).applyMatrix4(e.matrix), up: e.dir, quat: e.quat, kind: "spring", seed: ((hashString(e.isl.id) + i * 53) % 100) / 100 }));
    }
    sky.setEmitters(steamList.length ? [...list, ...steamList] : list);
    flagIslands = [...islands.values()].filter((e) => e.isl.flag && e.layout.kind !== "raft");
  }

  // ---- placeholders: a sandbank where an island is still being built
  const phGeo = (() => {
    const top = new CylinderGeometry(0.92, 1, 0.035, 28, 1);
    top.translate(0, 0.0175, 0);
    const col = new Float32Array(top.attributes.position.count * 3);
    for (let i = 0; i < top.attributes.position.count; i++) { const y = top.attributes.position.getY(i); const c = y > 0.03 ? [0.55, 0.78, 0.45] : [0.93, 0.85, 0.68]; col.set(c, i * 3); }
    top.setAttribute("color", new BufferAttribute(col, 3));
    top.deleteAttribute("uv");
    return top;
  })();
  const placeholders = new InstancedMesh(phGeo, flagMat, 64);
  placeholders.count = 0;
  placeholders.frustumCulled = false;
  scene.add(placeholders);
  function updatePlaceholders() {
    let n = 0;
    const m4 = new Matrix4(), q = new Quaternion();
    for (const [id, dir] of worldDir) {
      if (islands.has(id) || n >= 64) continue;
      const isl = jobs.get(id)?.isl;
      const r = isl ? islandRadius(isl) : 0.17;
      q.setFromUnitVectors(UP, dir);
      m4.compose(dir.clone().multiplyScalar(planetR - 0.012), q, new Vector3(r * 1.05, 1, r * 1.05));
      placeholders.setMatrixAt(n++, m4);
    }
    placeholders.count = n;
    placeholders.instanceMatrix.needsUpdate = true;
  }

  // ---------- people ----------
  /**
   * The character layer's island frame (M1 §4). The island bends with the planet (M3b §12): groundY is
   * the ground under the island's centre; R lets the layer find the ground (and its tilt) under anyone:
   * groundAt(x, z) = groundY − (R − √(R² − x² − z²)).
   */
  const frameOf = (id) => {
    const e = islands.get(id);
    if (!e) return null;
    const R = e.layout.kind === "raft" ? Infinity : e.layout.bendR ?? e.R;
    return { position: e.pos, quaternion: e.quat, groundY: e.layout.groundY, waterY: 0, R, groundAt: (x, z) => e.layout.groundY - sagAt(R, x, z) };
  };
  const layer = createCharacterLayer({
    scene, capacity: 64, frameOf,
    route: (id, from, to) => routeAround(id, from, to),
    // walkers stepping aside for each other never step into a house, a tree or the sea
    canStand: (id, x, z) => { const e = islands.get(id); return !e || !spotProblem(e.layout, x, z); },
  });
  /** `${islandId}|${pool}` → Map(personId → index) */
  let assigned = new Map();
  let people = []; // [{ person, target, facing, loop, door }]
  const prevState = new Map();
  let firstWorld = true;

  /**
   * A way across the island that also goes round the people resting there (their spots, as just
   * assigned), passing through free work cells and spots if need be.
   */
  function routeAround(id, from, to) {
    const e = islands.get(id);
    if (!e) return [to];
    const L = e.layout;
    const obstacles = [];
    for (const r of people) {
      if (r.person.islandId !== id || r.loop) continue;
      const [x, z] = r.target;
      if (Math.abs(x - to[0]) < 1e-9 && Math.abs(z - to[1]) < 1e-9) continue; // the walker's own spot
      const s = scaleOf(r.person);
      const rad = (BODY_R + (r.pose === "panic" ? 2 * PANIC_R : PACE[r.pose] ?? 0)) * s;
      if (Math.hypot(x - from[0], z - from[1]) < rad + BODY_R || Math.hypot(x - to[0], z - to[1]) < rad + BODY_R) continue;
      obstacles.push({ kind: "person", x, z, rad });
    }
    const nodes = [];
    if (L.kind !== "raft") {
      const more = (L.stations ?? []).flatMap((st) => st.slots);
      for (const s of [...L.spots.workshop, ...L.spots.sit, ...L.spots.shore, ...more, ...(L.spots.tree ?? []), ...(L.chatPairs ?? []).flat()]) {
        if (!obstacles.some((o) => Math.hypot(o.x - s[0], o.z - s[1]) < o.rad + BODY_R)) nodes.push([s[0], s[1]]);
      }
    }
    return routeOn(L, from, to, { obstacles, nodes });
  }

  const agentIsland = new Map(); // free agent id -> current effective islandId
  const agentBridge = new Map(); // free agent id -> pending bridge crossing spec for layer.setPeople

  function assignAll(world) {
    const t = turnClock(), night = isNight();
    agentBridge.clear();
    const liveIds = new Set();
    const routedPeople = (world.people ?? []).map((p) => {
      liveIds.add(p.id);
      if (!p.free) { agentIsland.delete(p.id); return p; }
      const home = p.homeIslandId ?? p.islandId;
      let want = freeAgentIsland(p, bridges, t, night);
      if (!islands.has(want)) want = home;
      const prev = agentIsland.get(p.id);
      let eff = want;
      if (prev && prev !== want && islands.has(prev)) {
        const hop = bridgeHop(bridges, prev, want);
        if (hop && islands.has(hop.nextId)) {
          eff = hop.nextId;
          const b = hop.bridge;
          const e0 = hop.forward ? b.ends[0] : b.ends[1];
          const e1 = hop.forward ? b.ends[1] : b.ends[0];
          const deck = (hop.forward ? b.deck : [...b.deck].reverse()).map((v) => [v.x, v.y, v.z]);
          agentBridge.set(p.id, { fromIslandId: prev, toIslandId: eff, fromEnd: [e0.local[0], e0.local[2]], toEnd: [e1.local[0], e1.local[2]], deck });
        }
      }
      agentIsland.set(p.id, eff);
      return eff === p.islandId ? p : { ...p, islandId: eff };
    });
    for (const id of [...agentIsland.keys()]) if (!liveIds.has(id)) agentIsland.delete(id);
    const r = assignPeople({
      forceJob: dev.job ?? null,
      people: routedPeople, layoutOf: (id) => islands.get(id)?.layout ?? null, assigned, t, night,
    });
    assigned = r.assigned;
    return r.out;
  }

  // ---------- turns (M3a §3) ----------
  const turnClock = () => Date.now() / 1000 + timeOffset;
  const isNight = () => dayFactors(currentHour()).day < 0.35;
  let turnSig = "";
  let lastTurnCheck = 0;
  function turnSignature() {
    if (!world) return "";
    const t = turnClock(), night = isNight();
    let sig = night ? "n" : "d";
    for (const p of world.people ?? []) sig += `|${turnKey(p, t, { night })}${p.free ? `@${freeAgentIsland(p, bridges, t, night)}` : ""}`;
    return sig;
  }
  const tintOf = (p) => TINTS[hashString(p.id) % TINTS.length];
  /** rebuilt: islands whose layout just changed (their walkers' routes were made on the old one) */
  function replan(rebuilt = null) {
    if (!world) return;
    turnSig = turnSignature();
    people = assignAll(world);
    const list = people.map(({ person: p, target, facing, loop, door, pose, prop, haul }) => ({
      id: p.id, islandId: p.islandId, target, facing, pose, prop, loop, door, haul: haul === true,
      bridge: agentBridge.get(p.id) ?? null,
      look: islands.get(p.islandId)?.isl?.style?.houseStyle ?? null, // (the work places' effects: stationFx)
      scale: scaleOf(p), sub: p.sub, tint: tintOf(p),
    }));
    agentBridge.clear();
    if (rebuilt?.size) {
      // (a walker keeps a route only while its target is unchanged: stop them where they are first, so
      // the real targets below are new to them and routed on the new layout)
      const here = new Map(layer.positions().filter((q) => q.walking && !q.onBridge && rebuilt.has(q.islandId)).map((q) => [q.id, q]));
      if (here.size) layer.setPeople(list.map((s) => (here.has(s.id) && !s.loop && !s.bridge ? { ...s, target: [here.get(s.id).x, here.get(s.id).z] } : s)));
    }
    layer.setPeople(list);
    const recById = new Map(people.map((r) => [r.person.id, r])); // effective island & activity (free agents may visit bridged islands)
    labels.setPeople((world.people ?? []).map((p) => {
      const r = recById.get(p.id);
      const islId = r?.person.islandId ?? p.islandId;
      return islands.has(islId) ? { ...p, islandId: islId, islandTitle: titleOfIsland(islId), job: r ? (r.activity ?? r.job) : null } : null;
    }).filter(Boolean));
    updateSteam();
  }
  function checkTurns(now) {
    if (now - lastTurnCheck < 1000) return;
    lastTurnCheck = now;
    if (turnSignature() !== turnSig) { replan(); wake(); }
  }
  let steamList = [];
  function updateSteam() {
    steamList = [];
    const T = ST.machine.pipeTop;
    for (const r of people) {
      if (r.job !== "operate") continue;
      const e = islands.get(r.person.islandId);
      if (!stationFx(e?.isl?.style?.houseStyle).steam) continue; // (a water wheel does not steam)
      const st = e?.layout.stations?.find((x) => x.kind === "machine");
      if (!st) continue;
      const c = Math.cos(st.yaw), sn = Math.sin(st.yaw);
      const x = st.x + (T[0] * c + T[2] * sn) * 0.001, z = st.z + (-T[0] * sn + T[2] * c) * 0.001;
      steamList.push({ pos: onPlanet(e, x, e.layout.groundY + T[1] * 0.001, z), up: e.dir, quat: e.quat, kind: "steam", seed: (hashString(r.person.id) % 100) / 100 });
    }
    updateEmitters();
  }
  function homesOf(w) {
    const list = [];
    for (const [islandId, rs] of Object.entries(w.residents ?? {})) {
      const e = islands.get(islandId);
      if (!e || !e.layout.houses.length) continue;
      const n = new Map();
      for (const r of rs) {
        const home = r.place ? r.place === "indoors" : r.outdoor === false;
        if (!home) continue;
        const h = (homeOf(e.layout, r.house) ?? e.layout.houses[0]).i;
        n.set(h, (n.get(h) ?? 0) + 1);
      }
      for (const [h, count] of n) {
        const H = homeOf(e.layout, h);
        const tx = -Math.cos(H.a), tz = -Math.sin(H.a);
        const top = homeLabelHeight(H, S);
        list.push({ key: `${islandId}|${h}`, islandId, house: h, n: count, pos: onPlanet(e, H.x + tx * 0.006, e.layout.groundY + top, H.z + tz * 0.006) });
      }
    }
    return list;
  }

  // ---------- selection ring ----------
  const ringMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
  const ringGeo = new RingGeometry(0.82, 1, 40);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new Mesh(ringGeo, ringMat);
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);
  const HALO_W = 0.02;
  const haloMat = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new Color(0xd6ecff) }, uOpacity: { value: 0.8 }, uInner: { value: 0.88 } },
    vertexShader: "varying float vR; void main() { vR = length(position.xz); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; uniform float uInner; varying float vR;
      void main() {
        float t = clamp((vR - uInner) / (1.0 - uInner), 0.0, 1.0);
        float line = smoothstep(0.62, 0.8, t) * (1.0 - smoothstep(0.9, 1.0, t));
        float glow = 0.22 * t * t;
        float a = max(line, glow) * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }`,
  });
  const haloGeo = new RingGeometry(0.7, 1, 96);
  haloGeo.rotateX(-Math.PI / 2);
  const halo = new Mesh(haloGeo, haloMat);
  halo.visible = false;
  halo.renderOrder = 2;
  scene.add(halo);
  let selection = null;

  // ---------- world ----------
  let world = null;
  const titleOfIsland = (id) => islands.get(id)?.isl.title ?? "";

  function setWorld(w) {
    world = w;
    stats.worldUpdates++;
    bpAssets = Array.isArray(w.assets) ? w.assets : [];
    // (continent mode: the continents' land is built like an island, under its own id)
    const list = [...(w.islands ?? []), ...(w.continents ?? [])];
    const R = Number.isFinite(w.planet?.radius) && w.planet.radius > 0 ? w.planet.radius : planetRadius(list.map((i) => i.growth?.size ?? 1));
    if (Math.abs(R - planetR) > 1e-6) { planetR = R; sky.setPlanet(R); rig.setPlanet(R); }
    worldDir.clear();
    for (const isl of list) worldDir.set(isl.id, dirOf(isl, list.length));
    reserveTiles(list);
    // islands gone; builds no longer wanted
    const gone = [...islands.keys()].filter((id) => !worldDir.has(id));
    const goneGroups = gone.map((id) => islands.get(id).group);
    for (const id of gone) uninstall(id);
    for (const id of [...jobs.keys()]) if (!worldDir.has(id)) jobs.delete(id);
    // M3b-2: an island whose look changed (a makeover, a new level, more homes) is built again across
    // frames; the old one stays on screen until the new one is swapped in whole (no flicker)
    const moved = [];
    const first = !islands.size && !jobs.size;
    for (const isl of list) {
      const key = keyOf(isl);
      const e = islands.get(isl.id);
      if (e && e.key === key) {
        if ((e.group ?? null) !== (isl.group ?? null)) moved.push(isl.id);
        e.isl = isl;
        e.group = isl.group ?? null;
        if (placeEntry(e, worldDir.get(isl.id))) moved.push(isl.id);
        jobs.delete(isl.id);
        continue;
      }
      startJob(isl, key);
      // a level-up while the scene runs: the 「建成」 moment (not for new islands, not on the first world)
      if (e && !firstWorld && levelOfIsl(isl) > (e.level ?? 1)) jobs.get(isl.id).levelUp = { from: e.level, to: levelOfIsl(isl) };
    }
    if (moved.length || gone.length) updateWorldMeshes([...new Set(moved)], false, goneGroups);
    // the first world: the island the camera opens on is built straight away (never an empty page)
    if (first) pump(40);
    updatePlaceholders();
    syncLandBounds();
    const gk = [...islands.values()].map((e) => `${e.isl.id}:${(e.isl.growth?.lively ?? e.isl.active7d) ? 1 : 0}`).join(",") + landKey;
    if (gk !== glassKey) { glassKey = gk; rebuildGlass(); }
    updateEmitters();
    labels.setIslands(w.islands ?? []);
    replan();
    labels.setHomes(homesOf(w));
    const t = clock();
    for (const p of w.people ?? []) {
      const was = prevState.get(p.id);
      if (!firstWorld && p.state === "done" && was !== undefined && was !== "done") {
        const e = islands.get(p.islandId);
        if (e) sky.burst(new Vector3(0, e.layout.groundY + 0.03, 0).applyMatrix4(e.matrix), e.quat, t);
      }
    }
    prevState.clear();
    for (const p of w.people ?? []) prevState.set(p.id, p.state);
    firstWorld = false;
    wake();
  }

  // ---------- day / night ----------
  let dayMode = "auto";
  let hourOverride = null;
  let lastHourApplied = -1;
  const currentHour = () => {
    if (hourOverride !== null) return hourOverride;
    if (dayMode === "day") return 12;
    if (dayMode === "night") return 22.5;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  };
  const toonOf = (out) => {
    const { hemi: hm, sun: sn } = lights;
    return out.setRGB(
      hm.color.r * hm.intensity * 0.55 + sn.color.r * sn.intensity * 0.2,
      hm.color.g * hm.intensity * 0.55 + sn.color.g * sn.intensity * 0.2,
      hm.color.b * hm.intensity * 0.55 + sn.color.b * sn.intensity * 0.2);
  };
  sky.applyHour(12, lights, null);
  const toonNoon = toonOf(new Color());
  const toonNow = new Color();
  function applyHour(force) {
    const h = currentHour();
    if (!force && Math.abs(h - lastHourApplied) < 0.02) return;
    lastHourApplied = h;
    sky.applyHour(h, lights, root);
    const day = dayFactors(h).day;
    haloMat.uniforms.uOpacity.value = 0.45 + 0.35 * day;
    haloMat.uniforms.uColor.value.setHex(0xd6ecff).lerp(new Color(0x8fb8ff), 1 - day);
    toonOf(toonNow);
    const k = (a, b) => Math.min(1.05, Math.max(0.32, a / b));
    toonNow.setRGB(k(toonNow.r, toonNoon.r), k(toonNow.g, toonNoon.g), k(toonNow.b, toonNoon.b));
    layer.setLight(toonNow);
    WU.uLight.value.copy(toonNow);
    glassMat.uniforms.uNight.value = sky.night;
    doorMat.uniforms.uNight.value = sky.night;
    glowFor = null;
  }

  // ---------- labels, picking, camera ----------
  const labels = createLabels(root, { onMarker: (id) => turnTo(id) });
  let hoverId = null;
  let pendingHover = null;
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const hitSphere = new Sphere(new Vector3(), 1.045);
  const hitPoint = new Vector3();

  function islandAt(x, y) {
    ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    hitSphere.radius = planetR + 0.045;
    if (!raycaster.ray.intersectSphere(hitSphere, hitPoint)) return null;
    const d = hitPoint.clone().normalize();
    let best = null, bestA = Infinity;
    for (const e of islands.values()) {
      if (e.layout.kind === "continent") continue;
      const a = d.angleTo(e.dir);
      if (a < (e.reach / planetR) * 1.05 + 0.01 && a < bestA) { bestA = a; best = e; }
    }
    return best;
  }
  const pv = new Vector3();
  function houseAt(x, y) {
    let best = null, bestD = 26;
    for (const e of islands.values()) {
      if (e.dir.dot(camera.position) < planetR * 1.02) continue;
      for (const h of e.layout.houses) {
        onPlanet(e, h.x, e.layout.groundY + S.storey * 0.6, h.z, pv).project(camera);
        const d = Math.hypot((pv.x * 0.5 + 0.5) * width - x, (-pv.y * 0.5 + 0.5) * height - y);
        if (d < bestD) { bestD = d; best = { islandId: e.isl.id, house: h.i }; }
      }
    }
    return best;
  }

  const overlay = createBuildOverlay(scene);
  let interactMode = "normal"; // "normal" | "inspect" | "build"
  let buildTool = null; // null | { kind: "place"|"move", assetId?, builtinId?, look?, w, d, h, yaw, scale, ignorePlacementIndex?, ignorePlotKey?, plotKey?, placementIndex?, name?, assetMeta? }
  let hoveredBuilding = null; // { islandId, building } | null
  let ghostState = null; // { islandId, x, z, y, yaw, scale, w, d, h, ok, reason, label } | null
  let lastGhostSig = "";
  let draggingPlacement = null; // { entry, building, moved } | null
  const buildingsCache = new WeakMap(); // entry → { sig, list }

  function buildingsOfEntry(e) {
    if (!e || !e.layout || e.layout.kind === "raft") return [];
    const sig = `${e.key}|${e.isl.blueprint?.rev ?? 0}|${bpAssets.length}`;
    const cached = buildingsCache.get(e);
    if (cached && cached.sig === sig) return cached.list;
    const list = collectBuildings(e.layout, { islandId: e.isl.id, islandTitle: e.isl.title, assets: bpAssets, blueprint: e.isl.blueprint });
    buildingsCache.set(e, { sig, list });
    return list;
  }

  function rayToIsland(x, y, preferIslandId = null) {
    ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    let e = preferIslandId ? islands.get(preferIslandId) ?? null : null;
    const tryHit = (entry) => {
      if (!entry || entry.layout.kind === "raft") return null;
      hitSphere.radius = planetR + entry.layout.groundY;
      if (!raycaster.ray.intersectSphere(hitSphere, hitPoint)) return null;
      const inv = new Matrix4().copy(entry.matrix).invert();
      const loc = hitPoint.clone().applyMatrix4(inv);
      const reach = (entry.reach ?? entry.r ?? 0.25) * 1.45;
      if (Math.hypot(loc.x, loc.z) > reach) return null;
      const ro = raycaster.ray.origin.clone().applyMatrix4(inv);
      const rd = raycaster.ray.direction.clone().transformDirection(inv);
      return { entry, localX: loc.x, localZ: loc.z, rayLocal: { ox: ro.x, oy: ro.y, oz: ro.z, dx: rd.x, dy: rd.y, dz: rd.z } };
    };
    const preferred = tryHit(e);
    if (preferred) return preferred;
    const other = islandAt(x, y);
    return tryHit(other);
  }

  function buildingAt(x, y) {
    const hit = rayToIsland(x, y, rig.mode === "island" ? rig.focusId : null);
    if (!hit) return null;
    const b = pickBuilding(buildingsOfEntry(hit.entry), hit.localX, hit.localZ, hit.rayLocal, hit.entry.layout.groundY);
    return b ? { entry: hit.entry, building: b } : null;
  }

  function resolveToolDims(tool) {
    if (!tool) return { w: 0.028, d: 0.028, h: 0.028, scale: 1 };
    const scale = Number.isFinite(tool.scale) && tool.scale > 0 ? tool.scale : 1;
    if (Number.isFinite(tool.w) && tool.w > 0 && Number.isFinite(tool.d) && tool.d > 0) {
      return { w: tool.w, d: tool.d, h: Number.isFinite(tool.h) && tool.h > 0 ? tool.h : 0.028, scale };
    }
    if (tool.builtinId) {
      const bm = builtinModel(tool.builtinId);
      if (bm) return { w: Math.max(0.008, bm.w * 0.001), d: Math.max(0.008, bm.d * 0.001), h: Math.max(0.008, (bm.h ?? 24) * 0.001), scale: 1 };
    }
    if (tool.assetMeta?.size?.length === 3) {
      const [mw, mh, md] = tool.assetMeta.size;
      return { w: Math.max(0.008, mw * scale * 0.001), d: Math.max(0.008, md * scale * 0.001), h: Math.max(0.008, mh * scale * 0.001), scale };
    }
    return { w: 0.028 * scale, d: 0.028 * scale, h: 0.028 * scale, scale };
  }

  function updateGhostAtLocal(entry, lx, lz, tool = buildTool) {
    if (!entry || !tool) {
      overlay.hideGhost();
      ghostState = null;
      if (lastGhostSig !== "") { lastGhostSig = ""; emit("build-ghost", { ghost: null }); }
      return null;
    }
    const snapped = snapToGrid(lx, lz, 0.01);
    const dims = resolveToolDims(tool);
    const yaw = Number.isFinite(tool.yaw) ? tool.yaw : 0;
    const cand = { x: snapped.x, z: snapped.z, w: dims.w, d: dims.d, yaw };
    const check = checkPlacementValid(entry.layout, cand, {
      ignorePlacementIndex: tool.ignorePlacementIndex ?? null,
      ignorePlotKey: tool.ignorePlotKey ?? null,
    });
    ghostState = {
      islandId: entry.isl.id, x: snapped.x, z: snapped.z, y: tool.y ?? 0,
      yaw, scale: dims.scale, w: dims.w, d: dims.d, h: dims.h,
      ok: check.ok, reason: check.reason, label: check.label,
    };
    const assetState = tool.assetId ? assetStore.peek(tool.assetId)?.state ?? "" : "";
    overlay.setGhost(entry, ghostState, check.ok, {
      assetId: tool.assetId, builtinId: tool.builtinId, look: tool.look ?? entry.layout.spec?.look, assetState,
    }, assetStore, planetR);
    const sig = `${ghostState.islandId}|${ghostState.ok}|${ghostState.reason ?? ""}`;
    if (sig !== lastGhostSig) { lastGhostSig = sig; emit("build-ghost", { ghost: { ...ghostState } }); }
    wake();
    return ghostState;
  }

  function updateGhostAt(x, y, tool = buildTool) {
    const hit = rayToIsland(x, y, rig.mode === "island" ? rig.focusId : null);
    if (!hit) return updateGhostAtLocal(null, 0, 0, null);
    return updateGhostAtLocal(hit.entry, hit.localX, hit.localZ, tool);
  }

  function select(sel, notify = true) {
    selection = sel;
    if (!sel || sel.kind !== "person") rig.setFollow(null);
    if (notify) onSelect?.(sel);
    wake();
  }

  const _fAnchor = new Vector3();
  function personWorldTarget(id, out) {
    const rec = people.find((r) => r.person.id === id);
    const e = rec ? islands.get(rec.person.islandId) : null;
    const gy = e ? e.layout.groundY : 0.026;
    const a = layer.anchorOf(id, _fAnchor);
    if (a && _fAnchor.lengthSq() > 1e-8) {
      return out.copy(_fAnchor).normalize().multiplyScalar(planetR + gy + 0.02);
    }
    if (rec && e) return onPlanet(e, rec.target[0], gy + 0.02, rec.target[1], out);
    return null;
  }
  const makePersonFollower = (id) => (out) => Boolean(personWorldTarget(id, out));

  function syncLandBounds() {
    const list = [];
    for (const e of islands.values()) {
      const reach = e.layout.kind === "raft" ? 0.095 : (e.reach ?? e.r ?? 0.2);
      list.push({
        id: e.isl.id, dir: e.dir,
        angularRadius: Math.asin(Math.min(0.99, reach / Math.max(0.2, planetR))),
        isContinent: e.layout.kind === "continent",
      });
    }
    for (const [id, dir] of worldDir) {
      if (islands.has(id)) continue;
      const isl = jobs.get(id)?.isl;
      const reach = isl ? (isl.kind === "continent" ? (isl.continent?.reach ?? 0.45) : islandRadius(isl)) : 0.2;
      list.push({
        id, dir,
        angularRadius: Math.asin(Math.min(0.99, reach / Math.max(0.2, planetR))),
        isContinent: isl?.kind === "continent",
      });
    }
    rig.setLandBounds(list);
  }

  const rig = createCameraRig(camera, canvas, {
    onClick(x, y) {
      root.focus({ preventScroll: true });
      if (interactMode === "build" && buildTool) {
        const g = updateGhostAt(x, y, buildTool);
        if (g?.ok) {
          emit("build-commit", { mode: buildTool.kind ?? "place", islandId: g.islandId, x: g.x, z: g.z, y: g.y ?? 0, yaw: g.yaw, scale: g.scale, tool: buildTool });
        } else {
          emit("build-blocked", { reason: g?.reason ?? "water", label: g?.label ?? "这里不能放置" });
        }
        return;
      }
      const id = layer.pick(x, y, camera, width, height);
      if (id) {
        select({ kind: "person", id });
        if (rig.mode === "island" && !rig.freeCamera) rig.setFollow(makePersonFollower(id));
        return;
      }
      if (interactMode === "inspect" || interactMode === "build") {
        const hit = buildingAt(x, y);
        if (hit) {
          select({ kind: "building", islandId: hit.entry.isl.id, id: hit.building.id, building: hit.building });
          return;
        }
        const e = islandAt(x, y);
        if (e) {
          select({ kind: "island", islandId: e.isl.id });
          if (rig.mode !== "island" || rig.focusId !== e.isl.id) focusIsland(e.isl.id);
          return;
        }
        select(null);
        return;
      }
      if (rig.mode === "island") {
        const h = houseAt(x, y);
        if (h) { select({ kind: "house", ...h }); return; }
      }
      const e = islandAt(x, y);
      if (e) {
        select({ kind: "island", islandId: e.isl.id });
        if (rig.mode !== "island" || rig.focusId !== e.isl.id) focusIsland(e.isl.id);
        return;
      }
      select(null);
    },
    onDoubleClick(x, y) {
      if (interactMode === "build" && buildTool) return;
      if (layer.pick(x, y, camera, width, height) || islandAt(x, y)) return;
      overview();
    },
    onHover(x, y) { pendingHover = [x, y]; wake(); },
    onDragStart(x, y) {
      if (interactMode !== "build" || buildTool || selection?.kind !== "building") return false;
      const hit = buildingAt(x, y);
      if (!hit || hit.entry.isl.id !== selection.islandId || hit.building.id !== selection.id) return false;
      if (hit.building.kind !== "placement" || hit.building.placementIndex == null) return false;
      draggingPlacement = { entry: hit.entry, building: hit.building, moved: false };
      return true;
    },
    onDragMove(x, y) {
      if (!draggingPlacement) return;
      draggingPlacement.moved = true;
      const b = draggingPlacement.building;
      const hit = rayToIsland(x, y, draggingPlacement.entry.isl.id);
      if (!hit || hit.entry !== draggingPlacement.entry) { overlay.hideGhost(); ghostState = null; return; }
      updateGhostAtLocal(hit.entry, hit.localX, hit.localZ, {
        kind: "drag-move", assetId: b.assetId, builtinId: b.builtinId, look: hit.entry.layout.spec?.look,
        w: b.w, d: b.d, h: b.h, yaw: b.yaw, scale: b.scale, y: b.y ?? 0,
        ignorePlacementIndex: b.placementIndex, placementIndex: b.placementIndex,
      });
    },
    onDragEnd() {
      if (!draggingPlacement) return;
      const dp = draggingPlacement;
      draggingPlacement = null;
      const g = ghostState;
      overlay.hideGhost();
      ghostState = null;
      if (dp.moved && g?.ok && g.islandId === dp.entry.isl.id) {
        emit("build-commit", {
          mode: "drag-move", islandId: g.islandId, x: g.x, z: g.z, y: dp.building.y ?? 0,
          yaw: dp.building.yaw ?? 0, scale: dp.building.scale ?? 1, placementIndex: dp.building.placementIndex,
          building: dp.building,
        });
      } else if (dp.moved && g && !g.ok) {
        emit("build-blocked", { reason: g.reason, label: g.label });
      }
      wake();
    },
  });
  root.addEventListener("keydown", (e) => { if (e.key === "Escape" && interactMode === "normal" && !selection) overview(); });
  // Standalone keyboard fallback (e.g. dev/scene.html); yields whenever PlanetPage already claimed the event.
  const CAM_TYPING = "input, select, textarea, [contenteditable=''], [contenteditable='true'], .dpl-chat, .dpl-mk:not(.dpl-bld), .dpl-finder, .dpl-keys";
  const onCamKeyDown = (e) => {
    if (e.defaultPrevented || e.isComposing || rig.mode !== "island") return;
    if (e.target?.closest?.(CAM_TYPING)) return;
    const ctrl = cameraKeyControl(e, { mode: rig.mode, buildingRotate: interactMode === "build" || selection?.kind === "building" });
    if (!ctrl) return;
    e.preventDefault();
    if (rig.setKey(ctrl, true)) wake();
  };
  const onCamKeyUp = (e) => {
    const ctrl = cameraKeyFromRelease(e);
    if (ctrl) rig.setKey(ctrl, false);
  };
  const onCamBlur = () => { rig.clearKeys(); };
  window.addEventListener("keydown", onCamKeyDown);
  window.addEventListener("keyup", onCamKeyUp);
  window.addEventListener("blur", onCamBlur);

  /** an island not built yet: turn toward it now, finish the move when it is in */
  function deferFocus(id, run, opts = {}) {
    if (!worldDir.has(id)) return false;
    pendingFocus = { islandId: id, run };
    if (rig.mode !== "island") rig.turnTo(worldDir.get(id), { ms: opts.ms ?? 800 });
    wake();
    return true;
  }
  let capturePose = null;
  function focusIsland(id, opts = {}) {
    capturePose = null;
    if (camera.fov !== 36) { camera.fov = 36; camera.updateProjectionMatrix(); }
    const e = islands.get(id);
    if (!e) return deferFocus(id, () => focusIsland(id, opts), opts);
    let center;
    if (opts.targetOffset) {
      const off = Array.isArray(opts.targetOffset)
        ? opts.targetOffset
        : [opts.targetOffset.x ?? 0, opts.targetOffset.y ?? 0, opts.targetOffset.z ?? 0];
      const ox = Number.isFinite(off[0]) ? off[0] : 0;
      const oy = Number.isFinite(off[1]) ? off[1] : 0;
      const oz = Number.isFinite(off[2]) ? off[2] : 0;
      center = onPlanet(e, ox, e.layout.groundY + oy, oz);
    } else {
      center = e.dir.clone().multiplyScalar(planetR + e.layout.groundY);
    }
    // (by default from the island's camera side, M3b-2: the workers at the stations face it)
    if (opts.yaw == null && !opts.fromDir && e.layout.viewA != null) opts = { ...opts, fromDir: new Vector3(Math.cos(e.layout.viewA), 0, Math.sin(e.layout.viewA)).applyQuaternion(e.quat) };
    rig.toIsland(id, center, e.dir, e.r + 0.03, opts);
    wake();
    return true;
  }
  /** Capture only: place the camera directly at island-local `from` looking at `lookAt` (planet units; y above groundY). */
  function setCaptureCamera(id, { from, lookAt, fov = 42 } = {}) {
    if (!capture) return false;
    const e = islands.get(id);
    if (!e || !Array.isArray(from) || from.length !== 3 || !Array.isArray(lookAt) || lookAt.length !== 3) return false;
    if (!from.every(Number.isFinite) || !lookAt.every(Number.isFinite)) return false;
    if (rig.mode !== "island" || rig.focusId !== id) focusIsland(id, { ms: 1 });
    const pos = onPlanet(e, from[0], e.layout.groundY + from[1], from[2]);
    const target = onPlanet(e, lookAt[0], e.layout.groundY + lookAt[1], lookAt[2]);
    const dir = target.clone().sub(pos);
    const dist = dir.length();
    if (!(dist > 1e-5)) return false;
    dir.divideScalar(dist);
    const up = e.dir.clone();
    if (Math.abs(dir.dot(up)) > 0.995) up.set(0, 0, -1).applyQuaternion(e.quat);
    const camFov = Number.isFinite(fov) ? Math.max(15, Math.min(90, fov)) : 42;
    capturePose = { islandId: id, pos, target, up, fov: camFov, dist };
    camera.fov = camFov;
    camera.position.copy(pos);
    camera.up.copy(up);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    return true;
  }
  /** dev: look at a station (a specialty building) from where its workers face */
  function focusStation(id, kind, opts = {}) {
    const e = islands.get(id);
    if (!e) return deferFocus(id, () => focusStation(id, kind, opts), opts);
    const st = e.layout.stations.find((x) => x.kind === kind);
    if (!st) return focusIsland(id, opts);
    const back = st.specialty ? 0.024 : -0.01;
    const center = onPlanet(e, st.x - Math.sin(st.yaw) * back, e.layout.groundY + 0.024, st.z - Math.cos(st.yaw) * back);
    // from the island's default camera side (what a player sees), turned a little
    const va = (e.layout.viewA ?? 0) + (opts.turn ?? 0);
    const fromDir = new Vector3(Math.cos(va), 0, Math.sin(va)).applyQuaternion(e.quat);
    rig.toIsland(e.isl.id, center, e.dir, 0.09, { dist: opts.dist ?? 0.27, pitch: opts.pitch ?? 0.5, fromDir, ms: opts.ms });
    wake();
    return true;
  }
  /** dev: look at an extra or a prop of this kind from close by */
  function focusThing(id, kind, opts = {}) {
    const e = islands.get(id);
    if (!e) return deferFocus(id, () => focusThing(id, kind, opts), opts);
    const L = e.layout;
    const aliases = { sakura: "bigSakura", campfire: "bonfire", boardwalk: ["jetty", "pier"] };
    const want = [...[aliases[kind] ?? []].flat(), kind];
    let p = null;
    for (const k of want) { p = L.props.find((q) => q.kind === k || q.piece === k) ?? (L.extras ?? []).find((q) => q.kind === k); if (p) break; }
    // (M4: one of the island's leisure places — "leisure" for the first, or by its id or activity)
    if (!p) { const g = (L.leisure ?? []).find((q) => kind === "leisure" || q.id === kind || q.activity === kind); if (g) p = { kind: "leisure", x: g.x, z: g.z }; }
    if (!p) return focusIsland(id, opts);
    let x = p.x ?? 0, z = p.z ?? 0, y = L.groundY + 0.015, size = 0.12;
    if (p.kind === "jetty") { const r = L.shape.prof.waterR(p.a); x = Math.cos(p.a) * r; z = Math.sin(p.a) * r; y = L.groundY - 0.02; }
    if (p.kind === "pier" && L.shape.pond) { x = L.shape.pond.x; z = L.shape.pond.z; }
    if (p.kind === "airship") { x = 0; z = 0; y = L.groundY + p.y * 0.8; size = 0.36; }
    if (p.kind === "balloon") { y = L.groundY + p.y + 0.012; size = 0.13; }
    if ((p.kind === "sailboat" || p.kind === "torii") && p.rho) y = L.shape.seaY(p.rho) + (p.kind === "torii" ? 0.03 : 0.012);
    if (["windmill", "lighthouse", "gearTower", "bigSakura"].includes(p.kind)) { y = L.groundY + (p.kind === "gearTower" ? 0.07 : 0.045); size = p.kind === "gearTower" ? 0.26 : 0.2; }
    if (p.kind === "pagoda" || p.kind === "relayTower") { y = L.groundY + 0.06; size = 0.3; }
    if (p.kind === "pavilion" || p.kind === "moonGate" || p.kind === "redLanterns" || p.kind === "conveyor" || p.kind === "archBridge") { y = L.groundY + 0.02; size = 0.15; }
    if (p.kind === "archBridge" && p.ground === "pond" && L.shape.pond) { x = L.shape.pond.x; z = L.shape.pond.z; size = 0.2; }
    let pitch0 = null;
    if (["bonfire", "stoneLantern", "snowman", "hotspring", "flowerfield", "piece", "leisure"].includes(p.kind)) { size = 0.11; pitch0 = p.kind === "bonfire" || p.kind === "stoneLantern" ? 1.2 : 0.95; }
    const center = onPlanet(e, x, y, z);
    // (things in the air: from the island's camera side; on land: from above, so little is in the way)
    const air = p.kind === "balloon" || p.kind === "airship";
    const a = (air ? L.viewA ?? 0 : Math.atan2(z, x)) + (opts.turn ?? (air ? 0 : 0.5));
    const fromDir = new Vector3(Math.cos(a), 0, Math.sin(a)).applyQuaternion(e.quat);
    rig.toIsland(e.isl.id, center, e.dir, 0.09, { dist: opts.dist ?? size * (air ? 1.4 : 1.15), pitch: opts.pitch ?? pitch0 ?? (air ? 0.25 : p.kind === "sailboat" ? 0.45 : 0.72), fromDir, ms: opts.ms });
    wake();
    return true;
  }
  /** dev: look at a home from in front of its door */
  function focusHouse(id, i, opts = {}) {
    const e = islands.get(id);
    if (!e) return deferFocus(id, () => focusHouse(id, i, opts), opts);
    const h = homeOf(e?.layout, i);
    if (!h) return false;
    const hs = homeSize(S, h.style, h.floors, h.look);
    const center = onPlanet(e, h.x, e.layout.groundY + hs.h * 0.42, h.z);
    const fromDir = new Vector3(-Math.cos(h.a + 0.35), 0, -Math.sin(h.a + 0.35)).applyQuaternion(e.quat);
    rig.toIsland(e.isl.id, center, e.dir, 0.09, { dist: opts.dist ?? 0.07 + hs.h * 1.9, pitch: opts.pitch ?? 0.3, fromDir, ms: opts.ms });
    wake();
    return true;
  }
  function focusPerson(id, opts = {}) {
    const rec = people.find((r) => r.person.id === id);
    if (!rec) {
      const p = world?.people?.find((x) => x.id === id);
      return p ? deferFocus(p.islandId, () => focusPerson(id, opts), opts) : false;
    }
    const e = islands.get(rec.person.islandId);
    const center = personWorldTarget(id, new Vector3()) ?? onPlanet(e, rec.target[0], e.layout.groundY + 0.02, rec.target[1]);
    const fromDir = new Vector3(Math.sin(rec.facing), 0, Math.cos(rec.facing)).applyQuaternion(e.quat);
    rig.toIsland(e.isl.id, center, e.dir, 0.09, { dist: opts.dist ?? 0.46, pitch: opts.pitch ?? 0.5, fromDir, ms: opts.ms });
    if (!rig.freeCamera) rig.setFollow(makePersonFollower(id));
    select({ kind: "person", id }, false);
    wake();
    return true;
  }
  function turnTo(id, opts = {}) {
    const dir = worldDir.get(id);
    if (!dir) return false;
    const isl = world?.islands?.find((x) => x.id === id);
    if (isl?.kind === "empty") return focusIsland(id, { ...opts, dist: 1.3, pitch: 0.75 });
    rig.turnTo(dir, opts);
    wake();
    return true;
  }
  function overview() { rig.toOverview(); wake(); }

  // ---------- post: bloom on what is brighter than white (island view only) ----------
  let composer = null, bloomPass = null, composerSize = "";
  function ensureComposer() {
    const dpr = renderer.getPixelRatio();
    const sizeKey = `${width}x${height}@${dpr}`;
    if (composer && composerSize === sizeKey) return composer;
    if (!composer) {
      const rt = new WebGLRenderTarget(Math.max(1, width * dpr), Math.max(1, height * dpr), { type: HalfFloatType, samples: dpr >= 2 ? 2 : 4 });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new Vector2(width, height), 0.5, 0.42, 1.04);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    composerSize = sizeKey;
    return composer;
  }

  // ---------- frame loop ----------
  let width = 1, height = 1;
  let avoid = [];
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const viewOff = { x: 0, y: 0 };
  function stepViewOffset() {
    const k = rig.mode === "island" ? 1 : 0.5;
    const tx = ((insets.left - insets.right) / 2) * k, ty = ((insets.top - insets.bottom) / 2) * k;
    const dx = tx - viewOff.x, dy = ty - viewOff.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
      if (dx === 0 && dy === 0) return false;
      viewOff.x = tx; viewOff.y = ty;
    } else {
      viewOff.x += dx * 0.18;
      viewOff.y += dy * 0.18;
    }
    if (Math.abs(viewOff.x) < 0.01 && Math.abs(viewOff.y) < 0.01) camera.clearViewOffset();
    else camera.setViewOffset(width, height, -viewOff.x, -viewOff.y, width, height);
    camera.updateProjectionMatrix();
    return true;
  }
  let raf = 0, running = false, lastRender = 0, lastTick = 0, lastCost = 0, renderEnd = 0, frameHold = 0;
  let timeOffset = 0;
  const clock = () => performance.now() / 1000 + timeOffset;
  const cpu = new Float32Array(240); let cpuN = 0;
  const gap = new Float32Array(240); let gapN = 0;
  let awakeUntil = 0;
  function wake(ms = 1500) { awakeUntil = Math.max(awakeUntil, performance.now() + ms); }

  // ---------- power (省电): how often to draw when nobody needs every frame ----------
  // mode "auto" (default): full rate while something moves, 20 fps idle; like "saver" on battery.
  // mode "smooth": never slower than that. mode "saver": 30 fps moving, 8 fps idle.
  // blurred (another app is in front of DSH): 30 fps moving, 5 fps idle, whatever the mode but smooth.
  // covered (the client says windows hide nearly all of the planet): nothing is drawn at all; the
  // people and the clock are time-based, so the first frame after uncovering is simply up to date.
  const power = { mode: "auto", covered: false, blurred: typeof document !== "undefined" && typeof document.hasFocus === "function" ? !document.hasFocus() : false, battery: false };
  const onFocus = () => { power.blurred = false; wake(); };
  const onBlur = () => { power.blurred = true; };
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", onBlur);
  let batteryRef = null;
  const onBattery = () => { power.battery = batteryRef ? !batteryRef.charging : false; };
  try {
    navigator.getBattery?.().then((b) => { batteryRef = b; onBattery(); b.addEventListener?.("chargingchange", onBattery); }, () => {});
  } catch { /* no battery API */ }
  /** → [min ms between frames while moving, min ms while idle] */
  function powerGaps() {
    if (power.mode === "smooth") return [0, 48];
    if (power.blurred) return [33, 200];
    if (power.mode === "saver" || power.battery) return [33, 125];
    return [0, 48];
  }
  const sunDir = new Vector3();
  const shadowTarget = new Vector3();
  let shadowIdle = false, shadowTick = 0;
  /** 0 near the surface (sky, clouds, haze, bloom), 1 out in space (the overview) */
  let space = 1;
  /** the warm night pools: the 16 lamps and windows nearest to what the camera looks at */
  let glowFor = null;
  function updateNightGlow() {
    const tgt = capturePose ? capturePose.target : rig.target();
    if (sky.night < 0.05) { W.uGlowN.value = 0; return; }
    if (glowFor && glowFor.distanceTo(tgt) < 0.02) return;
    glowFor = tgt.clone();
    const near = glowAll.filter((g) => g.lively).map((g) => [g.p, g.p.distanceToSquared(tgt)]).sort((a, b) => a[1] - b[1]).slice(0, 16);
    near.forEach(([p], i) => W.uGlow.value[i].copy(p));
    W.uGlowN.value = near.length;
  }

  // ---------- moving parts, weather, the 「建成」 moment (fx.js) ----------
  const movers = createMovers(scene, { toonMat, outlineMat, glassMat });
  const weather = createWeather(scene, WU.uLight);
  const levelFx = createLevelUp(scene, { toonMat, sky });
  function rebuildMovers() {
    const list = [];
    for (const e of islands.values()) for (const m of e.built.movers ?? []) list.push({ entry: e, m });
    movers.set(list, S);
  }
  const camDirV = new Vector3();
  function updateMovers(t) {
    camDirV.copy(camera.position).normalize();
    return movers.update(t, (e, m) => e.dir.dot(camDirV) > -0.15 && (lod === "detail" ? nearNow.get(e.isl.id) || m.low : m.low));
  }
  const frameOfEntry = (e) => ({ id: e.isl.id, matrix: e.matrix, quat: e.quat, reach: e.reach, R: e.R });
  /** the scaffolds go up round what the new level brings; the island is swapped in under them */
  function startLevelUp(j) {
    const e = islands.get(j.isl.id);
    if (!e) return;
    j.holdUntil = performance.now() + levelFx.RISE_MS;
    levelFx.start(frameOfEntry(e), levelTargets(e.layout, j.result.layout), clock(), j.result.layout.groundY);
    emit("level-up", { islandId: j.isl.id, from: j.levelUp.from, to: j.levelUp.to });
    wake(levelFx.RISE_MS + 3000);
  }
  function finishLevelUp(j, e) { levelFx.swapped(frameOfEntry(e), clock()); wake(3000); }
  /** what is new on the island at its new level: homes that changed, props and buildings that came */
  function levelTargets(old, L) {
    const out = [];
    const q = L.S.person;
    for (const h of L.houses) {
      const o = old.houses[h.i];
      if (o && o.floors === h.floors && o.style === h.style && Math.hypot(o.x - h.x, o.z - h.z) < 0.002) continue;
      out.push({ x: h.x, z: h.z, w: h.w, d: h.d, h: L.S.storey * h.floors + q * 0.9, yaw: h.yaw });
    }
    const had = new Map();
    for (const p of old.props) if (!p.hidden) had.set(p.kind, (had.get(p.kind) ?? 0) + 1);
    const seen = new Map();
    for (const p of L.props) {
      if (p.hidden || p.kind === "mound" || p.kind === "lamp" || p.kind === "stoneLantern" || p.kind === "treeSpace") continue;
      const k = (seen.get(p.kind) ?? 0) + 1;
      seen.set(p.kind, k);
      if (k <= (had.get(p.kind) ?? 0)) continue;
      const tall = { windmill: 2.6, clockTower: 3.4, tallTower: 5.6, lighthouse: 2.9, crane: 2.6, gearTower: 3.5 }[p.kind] ?? 1.1;
      out.push({ x: p.x, z: p.z, w: p.rad * 1.8, d: p.rad * 1.8, h: q * tall, yaw: p.yaw ?? 0 });
    }
    // (the style's own buildings that are new: scaffolding too)
    for (const f of L.fillers ?? []) {
      if ((old.fillers ?? []).some((o) => o.id === f.id && Math.hypot(o.x - f.x, o.z - f.z) < 0.002)) continue;
      out.push({ x: f.x, z: f.z, w: f.w, d: f.d, h: f.h, yaw: f.yaw });
    }
    const hadSt = new Set(old.stations.map((st) => st.kind));
    for (const st of L.stations) {
      if (hadSt.has(st.kind) || !st.specialty) continue;
      const c = Math.cos(st.yaw), sn = Math.sin(st.yaw);
      out.push({ x: st.x - sn * 0.028, z: st.z - c * 0.028, w: 0.05, d: 0.034, h: 0.046, yaw: st.yaw });
    }
    return out.sort((a, b) => b.h * b.w - a.h * a.w).slice(0, 10);
  }
  /** dev: play the level-up moment on an island now (its next level, or `to`) */
  function devLevelUp(id, to) {
    const e = islands.get(id);
    if (!e) return false;
    const lv = Math.min(6, to ?? (e.level ?? 1) + 1);
    const only = dev.only ? [...new Set([...dev.only, id])] : [id];
    dev = { ...dev, level: lv, only };
    if (world) setWorld(world);
    return true;
  }

  // ---------- adaptive quality (M3b-2): step down when frames are slow on this device, back up with headroom ----------
  // (the last level, for weak GPUs: only the island looked at gets its detailed model; its neighbours
  // in view keep the overview one: up to a sixth fewer triangles in an island view)
  const QUALITY = [
    { name: "full", bloom: true, dpr: 2 },
    { name: "no-bloom", bloom: false, dpr: 2 },
    { name: "dpr-1.5", bloom: false, dpr: 1.5 },
    { name: "dpr-1", bloom: false, dpr: 1 },
    { name: "lean", bloom: false, dpr: 1, lean: true },
    // Weak GPUs (a small Intel UHD: a close-up drew 21-37 fps even at "lean", most of it per-pixel work;
    // tools/perf, 2026-11-28). "lite": the ground painted with less detail (DSHP_LITE in toon.js: two fbm
    // octaves, no fine grain or blades, about a third less GPU time in a close-up) and the sun's shadow map
    // redrawn every other frame. "low": also drawn at three quarters of the resolution (the browser scales
    // it up), and the buildings without their ink lines; the people keep theirs.
    { name: "lite", bloom: false, dpr: 1, lean: true, lite: true, shadowEvery: 2 },
    { name: "low", bloom: false, dpr: 0.75, lean: true, lite: true, shadowEvery: 2, noInk: true },
  ];
  // (the lite programs are compiled in the background from this level on, before they are needed)
  const LITE_PREWARM_FROM = 3;
  // (a software renderer — no usable GPU, e.g. a blocklisted driver or a VM — starts at the bottom)
  const softwareGL = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpuName ?? "");
  // The level this GPU settled on last time (auto steps only), so a weak one does not stutter down
  // through every level again at each start (a small Intel UHD took ~15 s from full to low); it still
  // climbs back when frames have headroom. Another GPU starts from the top. tools/perf clears it.
  const QUALITY_KEY = "dsh-planet:quality:v1";
  const rememberedLevel = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(QUALITY_KEY) ?? "null");
      return v && v.gpu === (gpuName ?? "") && Number.isInteger(v.level) ? Math.max(0, Math.min(QUALITY.length - 1, v.level)) : null;
    } catch { return null; }
  })();
  const quality = { level: softwareGL ? QUALITY.length - 1 : rememberedLevel ?? 0, remembered: rememberedLevel, auto: true, frameMs: 0, gpuMs: null, gpuLast: null, changedAt: 0, samples: [], steps: [] };
  const QUALITY_DOWN_MS = 12, QUALITY_UP_MS = 6.5, QUALITY_WINDOW = 2500;
  function applyQuality() {
    const q = QUALITY[quality.level];
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    if (Math.abs(renderer.getPixelRatio() - dpr) > 1e-3) { renderer.setPixelRatio(dpr); renderer.setSize(width, height, false); composerSize = ""; }
    if (quality.level >= LITE_PREWARM_FROM) prewarmLite();
    setLite(!!q.lite);
    batches.outline.visible = lod === "detail" && !q.noInk;
    if (islands.size) islandLod();
  }
  // ---------- the lite ground paint (DSHP_LITE) ----------
  let liteOn = false, litePrewarmed = false;
  function liteDefine(on) {
    for (const m of [toonMat, cardsMat, sky.dome.material]) {
      const has = !!m.defines && "DSHP_LITE" in m.defines;
      if (has === on) continue;
      if (on) m.defines = { ...(m.defines ?? {}), DSHP_LITE: "" };
      else { const { DSHP_LITE: _off, ...rest } = m.defines; m.defines = rest; }
      m.needsUpdate = true;
    }
  }
  function setLite(on) {
    if (on === liteOn) return;
    liteOn = on;
    liteDefine(on);
    // (a program the prewarm missed — something added since — is compiled ahead before the next frame)
    warmDue = true;
  }
  /** Ask for the lite programs now, keep drawing the full ones: three.js keeps both per material. */
  function prewarmLite() {
    if (litePrewarmed || liteOn) return;
    litePrewarmed = true;
    const ahead = new Set(renderer.info.programs);
    liteDefine(true);
    try { renderer.compile(scene, camera); } catch { /* compiled when switched to, then */ }
    liteDefine(false);
    markNew(ahead, "lite");
  }
  function setQualityLevel(level, why) {
    const l = Math.max(0, Math.min(QUALITY.length - 1, level));
    if (l === quality.level) return;
    quality.steps.push({ at: Math.round(performance.now()), from: quality.level, to: l, why, frameMs: Math.round(quality.frameMs * 100) / 100 });
    if (quality.steps.length > 20) quality.steps.shift();
    quality.level = l;
    quality.changedAt = performance.now();
    quality.samples = [];
    if (why === "slow" || why === "headroom") {
      try { localStorage.setItem(QUALITY_KEY, JSON.stringify({ gpu: gpuName ?? "", level: l, at: Date.now() })); } catch { /* no storage */ }
    }
    applyQuality();
    emit("quality", { level: l, name: QUALITY[l].name });
    wake();
  }
  // GPU time per frame, where the browser exposes the timer query (else the frame interval stands in)
  const timerExt = (() => { try { return gl.getExtension("EXT_disjoint_timer_query_webgl2"); } catch { return null; } })();
  const gpuQueries = [];
  let gpuQuery = null;
  function gpuBegin() {
    if (!timerExt || gpuQuery || gpuQueries.length > 4) return;
    gpuQuery = gl.createQuery();
    gl.beginQuery(timerExt.TIME_ELAPSED_EXT, gpuQuery);
  }
  function gpuEnd() {
    if (!gpuQuery) return;
    gl.endQuery(timerExt.TIME_ELAPSED_EXT);
    gpuQueries.push(gpuQuery);
    gpuQuery = null;
  }
  function gpuPoll() {
    while (gpuQueries.length) {
      const qy = gpuQueries[0];
      if (!gl.getQueryParameter(qy, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(qy, gl.QUERY_RESULT);
      gl.deleteQuery(qy);
      gpuQueries.shift();
      if (!disjoint) {
        quality.gpuLast = ns / 1e6;
        quality.gpuMs = quality.gpuMs == null ? ns / 1e6 : quality.gpuMs * 0.8 + (ns / 1e6) * 0.2;
      }
    }
  }
  /**
   * One frame drawn while things move: its cost is the larger of the CPU time, the GPU time, a dropped
   * vsync. due: the gap the power mode asked for (省电, battery, DSH in the background draw at most every
   * 33 ms): a frame that came that late was held back on purpose, not slow.
   */
  function sampleQuality(now, cpuMs, interval, due = 0) {
    if (timerExt) gpuPoll();
    // (not while islands are being built or just after: those frames are not the scene's own cost)
    if (jobs.size || now - (buildLog.doneAt || 0) < 1200) return;
    // (the last GPU time as it came, not the smoothed one: a shader compile's second would stay in
    // the smoothed value for dozens of frames)
    let cost = Math.max(cpuMs, quality.gpuLast ?? 0);
    // (a frame that came late although we drew as soon as we could: the device could not keep up; a
    // gap of more than 1.5 s is a pause — a hidden tab — not a slow frame)
    if (interval > due + 21 && interval < 1500) cost = Math.max(cost, (interval - due) * 0.72);
    quality.samples.push([now, cost]);
    while (quality.samples.length && now - quality.samples[0][0] > QUALITY_WINDOW) quality.samples.shift();
    // (enough frames to judge: two dozen, or a few spread over two seconds on a very slow device)
    if (quality.samples.length < 24 && !(quality.samples.length >= 3 && now - quality.samples[0][0] > 2000)) return;
    // (the median: a few frames held up once — shaders compiled on first use, a GC — do not lower the
    // quality for good; a device that is slow on most frames still steps down)
    const sorted = quality.samples.map((s) => s[1]).sort((a, b) => a - b);
    const avg = sorted[Math.floor(sorted.length / 2)];
    quality.frameMs = avg;
    if (!quality.auto || now - quality.changedAt < QUALITY_WINDOW) return;
    // (far too slow — 2.5x the limit — two levels at once; and a level that draws exactly like the
    // current one on this screen, e.g. no-bloom and dpr-1.5 at a device pixel ratio of 1.5, is skipped)
    if (avg > QUALITY_DOWN_MS && quality.level < QUALITY.length - 1) {
      let l = quality.level;
      for (let k = avg > QUALITY_DOWN_MS * 2.5 ? 2 : 1; k > 0; k--) l = nextDistinct(l, +1);
      setQualityLevel(l, "slow");
    } else if (avg < QUALITY_UP_MS && quality.level > 0 && now - quality.changedAt > QUALITY_WINDOW * 2.4) {
      setQualityLevel(nextDistinct(quality.level, -1), "headroom");
    }
  }
  /** What a level does on this screen: two levels that come out the same are one step. */
  function levelLooks(l) {
    const q = QUALITY[l];
    return [Math.min(window.devicePixelRatio || 1, q.dpr), !!q.bloom, !!q.lean, !!q.lite, !!q.noInk, q.shadowEvery ?? 1].join();
  }
  function nextDistinct(l, dir) {
    const here = levelLooks(l);
    let n = l + dir;
    while (n > 0 && n < QUALITY.length - 1 && levelLooks(n) === here) n += dir;
    return Math.max(0, Math.min(QUALITY.length - 1, n));
  }

  // ---------- build jobs run in their own tasks, a slice at a time, between frames ----------
  const pumpChannel = typeof MessageChannel !== "undefined" ? new MessageChannel() : null;
  let pumpQueued = false, pumpTimer = 0;
  const PUMP_MS = 12;
  const trace = [];
  function runPump() {
    pumpQueued = false;
    if (!jobs.size) return;
    const t0 = performance.now();
    // how long the last frame kept the main thread after it was drawn (a slow GL rasterises then)
    if (renderEnd) { frameHold = frameHold * 0.5 + (t0 - renderEnd) * 0.5; renderEnd = 0; }
    pump(islands.size ? PUMP_MS : 30);
    trace.push(["p", Math.round(t0), Math.round(performance.now() - t0)]);
    if (trace.length > 60) trace.shift();
    schedulePump();
  }
  function schedulePump() {
    if (pumpQueued || !jobs.size) return;
    const all = [...jobs.values()];
    // (only level-ups waiting for their scaffolds: come back when the first one is due)
    if (all.every((j) => j.result && j.holdUntil)) {
      clearTimeout(pumpTimer);
      pumpTimer = setTimeout(runPump, Math.max(0, Math.min(...all.map((j) => j.holdUntil)) - performance.now()) + 5);
      return;
    }
    pumpQueued = true;
    if (pumpChannel) pumpChannel.port2.postMessage(0);
    else setTimeout(runPump, 0);
  }
  if (pumpChannel) pumpChannel.port1.onmessage = runPump;

  // ---------- shaders: compiled ahead, waited for without blocking ----------
  // three.js links a program when a material first meets an object kind, and asks for the result at its
  // first draw: that question blocks the whole page until the GPU process is done. The world material is
  // big (seconds per variant with D3D's compiler), and the island view draws into the bloom composer's
  // target, which needs every material's linear-output variant too: a browser without a shader cache
  // froze for up to ~20 s on the first close-up (tools/perf, 2026-11-28). So whatever is new on the
  // planet is compiled ahead for both outputs, and while a program is still linking (where the browser
  // can say so, KHR_parallel_shader_compile) drawing waits a frame, keeping the last picture.
  const parallelCompile = renderer.extensions.has("KHR_parallel_shader_compile");
  const warmTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  const shaderStats = { parallel: parallelCompile, warms: 0, fresh: 0, warmMs: 0, ahead: 0, waits: 0, waitMs: 0, waitFrom: 0, gaveUp: 0 };
  // (warmDue, lastWarm, warmedPrograms: declared up top, the build steps set warmDue)
  // Programs compiled ahead for later are not waited for until they are needed: the bloom ones ("rt")
  // once the camera is near enough for bloom, the lite ones once a lite level is on. Waiting for them
  // all kept the overview blank for seconds while variants it does not draw were linking.
  const backgroundPrograms = new Map();
  function markNew(before, kind) {
    for (const p of renderer.info.programs) if (!before.has(p)) backgroundPrograms.set(p, kind);
  }
  function warmShaders(now) {
    warmDue = false;
    lastWarm = now;
    const t = performance.now(), before = renderer.info.programs.length, prev = renderer.getRenderTarget();
    freshObjects.clear();
    try {
      renderer.compile(scene, camera);
      if (QUALITY.some((q) => q.bloom) && !liteOn) {
        const ahead = new Set(renderer.info.programs);
        renderer.setRenderTarget(warmTarget);
        renderer.compile(scene, camera);
        markNew(ahead, "rt");
      }
    } catch { /* compiled when first drawn, then */ } finally { renderer.setRenderTarget(prev); }
    shaderStats.warms++;
    shaderStats.warmMs += performance.now() - t;
    shaderStats.ahead += renderer.info.programs.length - before;
    warmedPrograms = renderer.info.programs.length;
  }
  /** Only what was added to the scene since the last warm (with the scene's lights). */
  function warmFresh() {
    const t = performance.now(), before = renderer.info.programs.length, prev = renderer.getRenderTarget();
    const bloom = QUALITY.some((q) => q.bloom) && !liteOn;
    try {
      for (const o of freshObjects) {
        if (o.parent !== scene) continue;
        renderer.compile(o, camera, scene);
        if (bloom) {
          const ahead = new Set(renderer.info.programs);
          renderer.setRenderTarget(warmTarget);
          renderer.compile(o, camera, scene);
          renderer.setRenderTarget(prev);
          markNew(ahead, "rt");
        }
      }
    } catch { /* compiled when first drawn, then */ } finally { renderer.setRenderTarget(prev); freshObjects.clear(); }
    shaderStats.fresh++;
    shaderStats.warmMs += performance.now() - t;
    shaderStats.ahead += renderer.info.programs.length - before;
    warmedPrograms = renderer.info.programs.length;
  }
  /** Some program is still linking: draw later (never more than 20 s in a row). */
  function shadersPending(now) {
    if (!parallelCompile) return false;
    let pending = false;
    const bloomSoon = QUALITY[quality.level].bloom && space < 0.6;
    for (const p of renderer.info.programs) {
      const kind = backgroundPrograms.get(p);
      if (p.isReady()) { if (kind) backgroundPrograms.delete(p); continue; }
      if ((kind === "rt" && !bloomSoon) || (kind === "lite" && !liteOn)) continue;
      pending = true;
      break;
    }
    if (!pending) {
      if (shaderStats.waitFrom) { shaderStats.waitMs += now - shaderStats.waitFrom; shaderStats.waitFrom = 0; }
      return false;
    }
    if (!shaderStats.waitFrom) { shaderStats.waitFrom = now; shaderStats.waits++; }
    if (now - shaderStats.waitFrom > 20000) { shaderStats.gaveUp++; return false; }
    return true;
  }

  function renderFrame(now) {
    const t = clock();
    const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0.016;
    lastTick = now;
    W.uTime.value = t;
    applyHour(false);
    // near / far from the camera's height; how much of the sky is space
    const dCam = camera.position.length();
    const alt = Math.max(0.005, dCam - planetR);
    camera.near = Math.min(0.5, Math.max(0.006, alt * 0.06));
    camera.far = dCam + planetR * 1.6 + 2;
    camera.updateProjectionMatrix();
    space = smoothstep(2.3, 3.5, dCam / planetR);
    applyLod(false);
    sky.place(camera, { R: planetR, space, far: camera.far });
    sky.setAtmosphereFade(space);
    sky.setGlowFade(space);
    W.uSpace.value = space;
    W.uHazeK.value = 0.85 * (1 - space);
    // seen from space at night the islands stay readable: their light is lifted toward dusk
    const lift = 1 + 0.55 * space * sky.night;
    WU.uLight.value.setRGB(Math.min(1, toonNow.r * lift), Math.min(1, toonNow.g * lift), Math.min(1, toonNow.b * lift));
    sky.oceanU.uLiftK.value = 0.8 * space * sky.night;
    outlineMat.userData.uni.uResY.value = height * renderer.getPixelRatio();
    glassMat.uniforms.uResY.value = height * renderer.getPixelRatio();
    updateNightGlow();
    // the sun: along the cel ramp's light (view space) — shadows where the shading says
    sunDir.copy(WU.uLightDir.value).transformDirection(camera.matrixWorld);
    if (lod === "detail") {
      const focus = rig.mode === "island" ? islands.get(rig.focusId) : (capturePose ? islands.get(capturePose.islandId) : null);
      const camDist = capturePose ? capturePose.dist : rig.distance;
      const ext = rig.mode === "island"
        ? Math.min(planetR * 1.15, Math.max(focus ? focus.reach + 0.14 : 0.45, camDist * 0.62))
        : Math.min(planetR * 1.1, Math.max(0.5, alt * 0.9));
      if (rig.mode === "island") shadowTarget.copy(capturePose ? capturePose.target : rig.target());
      else shadowTarget.copy(camera.position).normalize().multiplyScalar(planetR);
      Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 0.05, far: ext * 2 + 2 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.position.copy(shadowTarget).addScaledVector(sunDir, ext + 1);
      sun.target.position.copy(shadowTarget);
      const every = QUALITY[quality.level].shadowEvery ?? 1;
      if (every > 1) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = ++shadowTick % every === 0; }
      else renderer.shadowMap.autoUpdate = true;
      shadowIdle = false;
    } else if (!shadowIdle) {
      // overview: no cast shadows (the cel ramp carries the form); one last empty update, then none
      Object.assign(sun.shadow.camera, { left: -0.001, right: 0.001, top: 0.001, bottom: -0.001, near: 0.01, far: 0.02 });
      sun.shadow.camera.updateProjectionMatrix();
      sun.position.copy(camera.position).multiplyScalar(5);
      sun.target.position.copy(camera.position).multiplyScalar(6);
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      shadowIdle = true;
    }
    sun.target.updateMatrixWorld();
    layer.update(t, dt);
    // (sails and airships keep every frame coming only in an island view with some of them in it; from
    // up high they turn at the idle rate, like the waves: a windmill anywhere on the planet used to keep
    // it drawing at the full rate for good, 省电 自动 never idled — 2026-11-26 perf check)
    if (updateMovers(t) && lod === "detail") wake(60);
    {
      // petals, leaves or snow round the island the camera is on
      const we = rig.mode === "island" ? islands.get(rig.focusId) : null;
      const b = we?.layout.spec?.biome;
      const fall = b === "sakura" || b === "autumn" || b === "snow" ? b : we?.layout.spec?.extras?.includes("sakura") ? "sakura" : null;
      // (in a box a third of the way from the island toward the camera: they drift past close to the eye)
      let centre = null;
      if (we) {
        const camL = camera.position.clone().applyMatrix4(new Matrix4().copy(we.matrix).invert());
        centre = new Vector3(camL.x * 0.4, Math.max(0, camL.y * 0.4 - 0.1), camL.z * 0.4);
      }
      const mistBiome = b === "jiangnan" || b === "highland" ? b : null;
      weather.update(t, { biome: lod === "detail" ? fall : null, matrix: we?.matrix, quat: we?.quat, span: we ? Math.min(0.3, we.r * 0.7) : 0.3, height: 0.24, k: 1 - space, centre, mistBiome: lod === "detail" ? mistBiome : null, camQuat: camera.quaternion, R: we?.R });
      if (weather.active) wake(60);
    }
    if (levelFx.update(t)) wake(60);
    sky.updateSmoke(t);
    const confetti = sky.updateConfetti(t);
    if (confetti) wake(100);
    sky.updateGull(t);
    // flags wave
    let n = 0;
    const m4 = new Matrix4(), q = new Quaternion(), qa = new Quaternion();
    for (const e of flagIslands) {
      const [fx, fy, fz] = e.built.flagAt;
      q.copy(e.quat).multiply(qa.setFromAxisAngle(UP, Math.sin(t * 2.2 + e.isl.seed) * 0.35 + e.layout.dockA));
      m4.compose(new Vector3(fx, fy + 0.075, fz).applyMatrix4(e.matrix), q, new Vector3(1, 1, 1));
      flags.setMatrixAt(n++, m4);
    }
    flags.count = n;
    flags.instanceMatrix.needsUpdate = true;
    updateDoors();
    // selection ring & building highlight
    ring.visible = false;
    halo.visible = false;
    overlay.setSelected(null);
    if (selection) {
      const pulse = 1 + Math.sin(t * 4) * 0.06;
      if (selection.kind === "person") {
        const a = layer.anchorOf(selection.id, pv);
        const rec = people.find((r) => r.person.id === selection.id);
        const e = rec && islands.get(rec.person.islandId);
        if (a && e) {
          // (under the person's feet, on the curved ground)
          const loc = pv.clone().applyMatrix4(new Matrix4().copy(e.matrix).invert());
          onPlanet(e, loc.x, e.layout.groundY + 0.0015, loc.z, ring.position);
          ring.quaternion.copy(e.quat).multiply(tiltAt(e.R, loc.x, loc.z));
          ring.scale.setScalar(0.017 * pulse);
          ring.visible = true;
        }
      } else if (selection.kind === "building") {
        const e = islands.get(selection.islandId);
        if (e) {
          const list = buildingsOfEntry(e);
          const b = list.find((x) => x.id === selection.id || (selection.building?.plotKey && x.plotKey === selection.building.plotKey)) ?? selection.building;
          if (b) overlay.setSelected(e, b, planetR, interactMode === "build" ? 0x5ec8ff : 0xffd166);
        }
      } else {
        const e = islands.get(selection.islandId);
        if (e) {
          ring.quaternion.copy(e.quat);
          if (selection.kind === "house") {
            const h = homeOf(e.layout, selection.house);
            if (h) { onPlanet(e, h.x, e.layout.groundY + 0.0015, h.z, ring.position); ring.quaternion.copy(e.quat).multiply(tiltAt(e.R, h.x, h.z)); ring.scale.setScalar(Math.hypot(h.w, h.d) * 0.62 * pulse); ring.visible = true; }
          } else {
            const raft = e.layout.kind === "raft";
            const s = (raft ? 0.1 : e.reach + 0.006) * (1 + (pulse - 1) * 0.4);
            halo.quaternion.copy(e.quat);
            halo.position.copy(e.dir).multiplyScalar(planetR + (raft ? 0.003 : 0.0015));
            halo.scale.setScalar(s);
            haloMat.uniforms.uInner.value = Math.max(0.7, 1 - HALO_W / s);
            halo.visible = true;
          }
        }
      }
    }
    // draw: with bloom near the surface, straight to the screen from up high
    const [bs, br, bt] = sky.bloom;
    const bloomK = 1 - smoothstep(0.15, 0.55, space);
    gpuBegin();
    if (bloomK > 0.02 && QUALITY[quality.level].bloom) {
      const c = ensureComposer();
      bloomPass.strength = bs * bloomK; bloomPass.radius = br; bloomPass.threshold = bt;
      c.render();
    } else renderer.render(scene, camera);
    gpuEnd();
    if (pendingHover) {
      const [x, y] = pendingHover;
      pendingHover = null;
      if (interactMode === "build" && buildTool) {
        hoverId = null;
        hoveredBuilding = null;
        overlay.setHover(null);
        const g = updateGhostAt(x, y, buildTool);
        canvas.style.cursor = g ? (g.ok ? "crosshair" : "not-allowed") : "grab";
      } else if (interactMode === "inspect" || interactMode === "build") {
        overlay.hideGhost();
        const id = layer.pick(x, y, camera, width, height);
        if (id) {
          hoverId = id;
          hoveredBuilding = null;
          overlay.setHover(null);
          canvas.style.cursor = "pointer";
        } else {
          hoverId = null;
          const hit = buildingAt(x, y);
          hoveredBuilding = hit ? { islandId: hit.entry.isl.id, building: hit.building } : null;
          overlay.setHover(hit?.entry ?? null, hit?.building ?? null, planetR, interactMode === "build" ? 0x5ec8ff : 0x5be7ff);
          canvas.style.cursor = hit ? "pointer" : "grab";
        }
      } else {
        hoveredBuilding = null;
        overlay.setHover(null);
        overlay.hideGhost();
        const id = layer.pick(x, y, camera, width, height);
        if (id !== hoverId) { hoverId = id; }
        canvas.style.cursor = id ? "pointer" : "grab";
      }
    }
    const dist = rig.distance;
    labels.update({
      camera, width, height, mode: rig.mode, focusIslandId: rig.focusId, planetR,
      zoom: rig.mode === "overview" || dist > 1.85 ? "far" : dist > 0.62 ? "island" : "close",
      islandInfo: (id) => {
        const e = islands.get(id);
        if (e) return { top: e.top, dir: e.dir, r: e.layout.kind === "raft" ? 0.07 : e.layout.kind === "region" ? 0.05 : e.reach, ground: e.ground }; // (a region: its name by its plaza)
        // (still being built: its name over the sandbank)
        const d = worldDir.get(id);
        return d ? { top: d.clone().multiplyScalar(planetR + 0.08), dir: d, r: 0.2, ground: d.clone().multiplyScalar(planetR + 0.02) } : null;
      },
      anchorOf: (id, out) => layer.anchorOf(id, out),
      hoverId, selectedId: selection?.kind === "person" ? selection.id : null,
      reserve: [{ x: width - RESERVE, y: 0, w: RESERVE, h: RESERVE }, { x: width - RESERVE, y: height - RESERVE, w: RESERVE, h: RESERVE }, ...avoid],
    });
    stats.rendered++;
  }

  /** Doors stand open while someone walks in or out of them (they fade in / out at the doorway). */
  const doorUse = new Map(); // `${islandId}|${house}` → until (ms)
  const dm = new Matrix4(), dq = new Quaternion(), dv = new Vector3(), ds = new Vector3(), dc = new Color();
  function updateDoors() {
    const now = performance.now();
    for (const p of layer.positions()) {
      if (!p.walking && !p.fading) continue;
      const e = islands.get(p.islandId);
      if (!e || !e.layout.houses.length) continue;
      for (const h of e.layout.houses) {
        if (Math.hypot(p.x - h.door[0], p.z - h.door[1]) < 0.024) doorUse.set(`${p.islandId}|${h.i}`, now + 450);
      }
    }
    let n = 0;
    for (const [k, until] of doorUse) {
      if (until < now) { doorUse.delete(k); continue; }
      const [id, hi] = k.split("|");
      const e = islands.get(id);
      const d = e?.built.doors.find((x) => x.house === +hi);
      if (!d || d.tent || n >= 32) continue;
      dv.set(d.x, d.y, d.z).applyMatrix4(e.matrix);
      dq.copy(e.quat);
      if (d.tilt) dq.multiply(new Quaternion().fromArray(d.tilt));
      dq.multiply(new Quaternion().setFromAxisAngle(UP, d.yaw));
      ds.set(d.w, d.h, d.w);
      dm.compose(dv, dq, ds);
      doorMesh.setMatrixAt(n, dm);
      doorMesh.setColorAt(n, dc.set(d.color ?? 0x8a5c44));
      n++;
    }
    doorMesh.count = n;
    doorMesh.instanceMatrix.needsUpdate = true;
    if (doorMesh.instanceColor) doorMesh.instanceColor.needsUpdate = true;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    stats.frames++;
    if (power.covered) return; // hidden behind windows: draw nothing (see power above)
    const camMoving = rig.update(now) | stepViewOffset();
    checkTurns(now);
    // (people walking keep the full rate only close enough to see them walk: seen from space they are a
    // few pixels, and the wandering free agents would keep the planet drawing every frame for good)
    const active = camMoving || (layer.isMoving() && lod === "detail") || now < awakeUntil;
    // nothing moving: 20 fps is enough for waves and smoke (less when saving power); islands still being built: 12 fps
    const [moveGap, idleGap] = powerGaps();
    if (!active && now - lastRender < idleGap) return;
    if (active && moveGap && now - lastRender < moveGap) return;
    // (a slow device draws even less often then: drawing gets at most a fifth of the time)
    if (jobs.size && islands.size && now - lastRender < Math.max(80, Math.min(3000, frameHold * 3))) { schedulePump(); return; }
    // (from the very first frame, as the flags' and doors' instanced meshes are drawn with no islands yet;
    // then at most every 2 s)
    if (!warmDue && renderer.info.programs.length !== warmedPrograms) warmDue = true;
    if (warmDue && (!lastWarm || now - lastWarm > 2000)) warmShaders(now);
    else if (freshObjects.size) warmFresh();
    if (shadersPending(now)) { if (jobs.size) schedulePump(); return; }
    const t0 = performance.now();
    const interval = lastRender ? now - lastRender : 0;
    if (lastRender) gap[gapN++ % gap.length] = interval;
    lastRender = now;
    renderFrame(now);
    const ms = performance.now() - t0;
    if (jobs.size) { trace.push(["r", Math.round(t0), Math.round(ms)]); if (trace.length > 60) trace.shift(); }
    lastCost = ms;
    renderEnd = performance.now();
    cpu[cpuN++ % cpu.length] = ms;
    if (active) sampleQuality(now, ms, interval, moveGap);
    if (jobs.size) schedulePump();
  }
  function start() {
    if (running) return;
    running = true;
    applyQuality();
    lastRender = 0;
    lastTick = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!running) return;
    cancelAnimationFrame(raf);
    running = false;
  }

  let ro = null;
  function resize(w, h) {
    width = Math.max(1, Math.floor(w));
    height = Math.max(1, Math.floor(h));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (camera.view?.enabled) camera.setViewOffset(width, height, -viewOff.x, -viewOff.y, width, height);
    camera.updateProjectionMatrix();
    rig.resize(width, height);
    wake();
  }
  rig.init();
  sky.setPlanet(planetR);
  applyHour(true);

  // ---------- invariants ----------
  let lastCounts = null;
  function checkInvariants() {
    const bad = [];
    const warn = [];
    for (const p of layer.positions()) {
      const e = islands.get(p.islandId);
      if (!e) { bad.push(`${p.id}: no island ${p.islandId}`); continue; }
      if (![p.x, p.y, p.z].every(Number.isFinite)) { bad.push(`${p.id}: NaN position`); continue; }
      if (p.onBridge) continue;
      const problem = spotProblem(e.layout, p.x, p.z);
      if (problem) (p.walking || p.fading ? warn : bad).push(`${p.id} (${p.pose}${p.walking ? ", walking" : ""}) on ${e.isl.title}: ${problem}`);
      // feet on the curved ground: the ground under them is groundY less the sphere's sag (M3b §12)
      const gAt = e.layout.kind === "raft" ? e.layout.groundY : e.layout.groundY - sagAt(planetR, p.x, p.z);
      if (p.visible !== false && Math.abs(p.y - (p.hop ?? 0) - gAt) > 0.003) bad.push(`${p.id} (${p.pose}): feet at ${(p.y - (p.hop ?? 0)).toFixed(4)}, ground ${gAt.toFixed(4)}`);
    }
    const pos = layer.positions().filter((p) => p.visible !== false && !p.fading && !p.onBridge && islands.has(p.islandId));
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
      const a = pos[i], b = pos[j];
      if (a.islandId !== b.islandId) continue;
      const need = BODY_R * ((a.scale ?? 1) + (b.scale ?? 1));
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d >= need) continue;
      const moving = a.walking || a.roaming || b.walking || b.roaming;
      (moving ? warn : bad).push(`people overlap on ${islands.get(a.islandId).isl.title}: ${a.id} (${a.pose}${a.walking ? ", walking" : ""}) / ${b.id} (${b.pose}${b.walking ? ", walking" : ""}): ${d.toFixed(4)} < ${need.toFixed(4)}`);
    }
    const packR = (layer.pack().bodyRadius ?? 9) * (layer.pack().scale ?? 1) * 0.001;
    if (packR > BODY_R + 1e-6) {
      let n = 0;
      for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
        const a = pos[i], b = pos[j];
        if (a.islandId !== b.islandId || a.walking || a.roaming || b.walking || b.roaming) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) < (packR / (layer.pack().scale ?? 1)) * ((a.scale ?? 1) + (b.scale ?? 1))) n++;
      }
      if (n) warn.push(`${layer.pack().id}: body radius ${(packR * 1000).toFixed(1)} cu > scene spacing ${(BODY_R * 1000).toFixed(1)} cu; ${n} resting pairs closer than that`);
    }
    // M3b: doors fit the people (≥ 1.25 × their height), storeys ≈ 1.6 ×
    const ph = personHeightOf(layer.pack());
    // (before any pack is chosen the builtin chibi stands in; homes are sized for the default pack)
    if ((packRequested || layer.pack().id !== "chibi") && S.door.h < 1.25 * ph - 1e-4) bad.push(`doors ${(S.door.h * 1000).toFixed(1)} mm < 1.25 × person ${(ph * 1000).toFixed(1)} mm`);
    // islands: land within the room the model leaves, no two islands' land overlapping on the planet
    const list = [...islands.values()];
    for (const e of list) {
      if (e.layout.kind === "raft") continue;
      const room = SHORE_ROOM * e.rN + 0.0005;
      if (e.reach > room) bad.push(`${e.isl.title}: land reaches ${e.reach.toFixed(3)} > room ${room.toFixed(3)}`);
    }
    // (on the planet as it is now: an island's land reaching ρ on its tangent plane covers asin(ρ / R))
    const angOf = (e) => Math.asin(Math.min(1, e.reach / planetR));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const ang = a.dir.angleTo(b.dir);
      const need = angOf(a) + angOf(b);
      if (ang < need - 1e-4) bad.push(`islands overlap: ${a.isl.title} / ${b.isl.title} (${(ang * planetR).toFixed(3)} < ${(need * planetR).toFixed(3)})`);
    }
    // islands bent onto this planet, their coast meeting the sea all round: the top's edge above the
    // sea, the beach's skirt under it (no plate floating over the water or sunk under it)
    for (const e of list) {
      if (e.layout.kind === "raft" || !e.layout.shape?.prof) continue;
      if (Math.abs((e.layout.R ?? 0) - planetR) > 1e-6) { bad.push(`${e.isl.title}: built for a planet of ${e.layout.R}, not ${planetR.toFixed(3)}`); continue; }
      const prof = e.layout.shape.prof, bend = makeBend(planetR);
      let floating = 0, sunk = 0;
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const top = e.layout.edge(a), wr = prof.waterR(a) + SKIRT;
        const pTop = bend.point([Math.cos(a) * top, prof.yTop(a), Math.sin(a) * top]);
        const pSkirt = bend.point([Math.cos(a) * wr, -0.008, Math.sin(a) * wr]);
        if (onPlanet(e, pTop[0], pTop[1] + sagAt(planetR, pTop[0], pTop[2]), pTop[2]).length() < planetR + 0.002) sunk++;
        if (new Vector3(...pSkirt).applyMatrix4(e.matrix).length() > planetR - 0.001) floating++;
      }
      if (sunk) bad.push(`${e.isl.title}: the coast is under the sea at ${sunk} of 48 bearings`);
      if (floating) bad.push(`${e.isl.title}: the beach floats over the sea at ${floating} of 48 bearings`);
    }
    // bridges: both ends on the walkable top at ground height, a continuous deck over the water
    for (const b of bridges) {
      for (const end of b.ends) {
        const e = islands.get(end.id);
        const [x, y, z] = end.local;
        if (!e || !e.layout.inside(x, z, 0)) bad.push(`bridge ${b.a} ↔ ${b.b}: the end on ${e?.isl.title ?? end.id} is not on the land`);
        else if (Math.abs(y - e.layout.groundY) > 0.003) bad.push(`bridge ${b.a} ↔ ${b.b}: the end on ${e.isl.title} is ${(y - e.layout.groundY).toFixed(4)} off the ground`);
        else if (end.world && onPlanet(e, x, y, z).distanceTo(end.world) > 0.002) bad.push(`bridge ${b.a} ↔ ${b.b}: the end on ${e.isl.title} is off the curved ground`);
      }
      for (let i = 1; i < b.deck.length; i++) if (b.deck[i].distanceTo(b.deck[i - 1]) > 0.012) bad.push(`bridge ${b.a} ↔ ${b.b}: a gap in the deck`);
      // (the deck follows the planet: never lower than the sea, never a straight stick over it)
      for (const p of b.deck) if (p.length() < planetR + 0.004) bad.push(`bridge ${b.a} ↔ ${b.b}: the deck dips into the sea`);
      if (b.gap > MAX_GAP + 1e-6 || b.span > MAX_GAP + 0.06) bad.push(`bridge ${b.a} ↔ ${b.b}: ${b.span.toFixed(2)} long (gap ${b.gap.toFixed(2)})`);
    }
    for (const e of list) {
      for (const q of e.layout.shape?.islets ?? []) {
        if (!q.bridge) { bad.push(`${e.isl.title}: islet without a bridge`); continue; }
        const [p0, p1] = q.bridge;
        if (!e.layout.inside(p0[0], p0[1], 0)) bad.push(`${e.isl.title}: islet bridge does not start on the land`);
        if (!q.inside(p1[0], p1[1], 0)) bad.push(`${e.isl.title}: islet bridge does not reach the islet`);
      }
    }
    const rects = labels.islandRects();
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) bad.push(`island labels overlap: ${a.id} / ${b.id}`);
    }
    // stations, props: clear of houses, trees and each other, on the walkable top; slots reachable
    for (const e of list) {
      const L = e.layout;
      if (!L.stations?.length) continue;
      if (L.stationCheck === undefined) {
        const msgs = [];
        const blocks = L.stations.flatMap((st) => st.blocks.map((b) => ({ ...b, kind: st.kind })));
        for (const b of blocks) {
          for (const h of L.houses) if (Math.hypot(h.x - b.x, h.z - b.z) < Math.min(h.w, h.d) / 2 + b.rad) msgs.push(`${b.kind} in house ${h.i}`);
          for (const t of L.trees) if (Math.hypot(t.x - b.x, t.z - b.z) < 0.009 + b.rad) msgs.push(`${b.kind} in a tree`);
          for (const o of blocks) if (o.kind !== b.kind && Math.hypot(o.x - b.x, o.z - b.z) < o.rad + b.rad) msgs.push(`${b.kind} in the ${o.kind}`);
          if (!L.inside(b.x, b.z, b.rad)) msgs.push(`${b.kind} off the ground`);
          for (const p of L.props) if (!p.hidden && p.kind !== "fountain" && Math.hypot(p.x - b.x, p.z - b.z) < p.rad + b.rad) msgs.push(`${b.kind} in the ${p.kind}`);
        }
        for (const p of L.props) {
          if (p.hidden || p.kind === "fountain") continue;
          if (!L.inside(p.x, p.z, p.rad * 0.5)) msgs.push(`${p.kind} off the ground`);
          for (const h of L.houses) if (Math.hypot(h.x - p.x, h.z - p.z) < Math.min(h.w, h.d) / 2 + p.rad) msgs.push(`${p.kind} in house ${h.i}`);
        }
        for (const st of L.stations) for (const [x, z] of st.slots) {
          const pr = spotProblem(L, x, z);
          if (pr) msgs.push(`${st.kind} slot: ${pr}`);
          let [px, pz] = L.loop[0], blocked = false;
          for (const [nx, nz] of routeOn(L, L.loop[0], [x, z])) {
            for (let k = 1; k <= 12 && !blocked; k++) {
              const sx = px + ((nx - px) * k) / 12, sz = pz + ((nz - pz) * k) / 12;
              if (Math.hypot(sx - x, sz - z) > 0.012 && spotProblem(L, sx, sz)) blocked = true;
            }
            px = nx; pz = nz;
          }
          if (blocked) msgs.push(`${st.kind} slot cannot be walked to`);
        }
        // M3b-2: extras, small pieces and specialty buildings keep off doors, paths, work places and the
        // dock street; land things stand on the land, sea things in the water (nothing floats)
        {
          const doorPts = L.houses.flatMap((h) => [h.door, [h.door[0] - Math.cos(h.a) * 0.014, h.door[1] - Math.sin(h.a) * 0.014]]);
          const slots = L.stations.flatMap((st) => st.slots.map(([x, z]) => [x, z, st]));
          const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const t2 = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9))); return Math.hypot(x - a[0] - dx * t2, z - a[1] - dz * t2); };
          const pathDist = (x, z) => { let m = Infinity; for (const p of L.paths ?? []) for (let i = 0; i + 1 < p.length; i++) m = Math.min(m, segD(x, z, p[i], p[i + 1])); return m; };
          const dockOff = (x, z) => { if (!L.dock) return Infinity; const ca = Math.cos(L.dockA), sa = Math.sin(L.dockA); const along = x * ca + z * sa; return along < L.loopR ? Infinity : Math.abs(-x * sa + z * ca); };
          const things = [
            ...L.props.filter((p) => !p.hidden && EXTRA_KINDS.has(p.kind)).map((p) => ({ what: p.piece ? `piece:${p.piece}` : p.kind, x: p.x, z: p.z, rad: p.rad, beside: p.kind === "stoneLantern" || p.kind === "lanternPost" })),
            ...L.stations.filter((st) => st.specialty).flatMap((st) => st.blocks.map((b) => ({ what: st.kind, x: b.x, z: b.z, rad: b.rad, own: st }))),
          ];
          for (const t of things) {
            if (doorPts.some(([x, z]) => Math.hypot(x - t.x, z - t.z) < t.rad + BODY_R * 0.6)) msgs.push(`${t.what} blocks a door`);
            if (slots.some(([x, z, st]) => st !== t.own && Math.hypot(x - t.x, z - t.z) < t.rad + BODY_R)) msgs.push(`${t.what} on a work place`);
            if (!t.beside && pathDist(t.x, t.z) < L.S.path * 0.5 + t.rad * 0.5) msgs.push(`${t.what} on a path`);
            if (L.dock && dockOff(t.x, t.z) < L.dock.width / 2 + t.rad * 0.6) msgs.push(`${t.what} on the dock street`);
            if (!L.inside(t.x, t.z, 0)) msgs.push(`${t.what} off the land`);
          }
          for (const x of L.extras ?? []) {
            if (x.ground !== "sea" || x.x == null) continue;
            const a = Math.atan2(x.z, x.x);
            if (L.inside(x.x, x.z, -0.004) || Math.hypot(x.x, x.z) < L.shape.prof.waterR(a) - 0.002) msgs.push(`${x.kind} aground (should stand in the water)`);
            if (Math.hypot(x.x, x.z) > L.shape.room + 0.004) msgs.push(`${x.kind} out of the island's room`);
          }
          for (const x of L.extras ?? []) if (x.ground === "air" && !(x.y > L.S.person * 2.5)) msgs.push(`${x.kind} too low to float`);
          // the dock can be walked to
          const ds = L.spots.dock?.[L.spots.dock.length - 1];
          if (ds) {
            let [px, pz] = L.loop[0], blocked = false;
            for (const [nx, nz] of routeOn(L, L.loop[0], ds)) {
              for (let k = 1; k <= 12 && !blocked; k++) {
                const sx = px + ((nx - px) * k) / 12, sz = pz + ((nz - pz) * k) / 12;
                if (Math.hypot(sx - ds[0], sz - ds[1]) > 0.014 && spotProblem(L, sx, sz)) blocked = true;
              }
              px = nx; pz = nz;
            }
            if (blocked) msgs.push("the dock cannot be walked to");
          }
        }
        // every home's door can be walked to from the plaza
        for (const h of L.houses) {
          let [px, pz] = L.loop[0], blocked = false;
          for (const [nx, nz] of routeOn(L, L.loop[0], h.door)) {
            for (let k = 1; k <= 12 && !blocked; k++) {
              const sx = px + ((nx - px) * k) / 12, sz = pz + ((nz - pz) * k) / 12;
              if (Math.hypot(sx - h.door[0], sz - h.door[1]) > 0.014 && spotProblem(L, sx, sz)) blocked = true;
            }
            px = nx; pz = nz;
          }
          if (blocked) msgs.push(`the door of house ${h.i} cannot be walked to`);
        }
        L.stationCheck = [...new Set(msgs)];
      }
      for (const m of L.stationCheck) bad.push(`${e.isl.title}: ${m}`);
    }
    const taken = new Map();
    for (const r of people) {
      if (!r.job || !(r.pool in STATION_DEFS)) continue;
      const L = islands.get(r.person.islandId)?.layout;
      const key = `${r.person.islandId}|${r.pool}|${r.target[0].toFixed(5)},${r.target[1].toFixed(5)}`;
      if (taken.has(key)) bad.push(`${r.person.id} and ${taken.get(key)} both at the ${r.pool} on ${titleOfIsland(r.person.islandId)}`);
      taken.set(key, r.person.id);
      if (!L?.spots[r.pool]?.some(([x, z]) => Math.hypot(x - r.target[0], z - r.target[1]) < 1e-6)) bad.push(`${r.person.id} (${r.job}) is not at a ${r.pool} slot`);
    }
    const outdoor = layer.positions().length;
    if (outdoor > 64) bad.push(`${outdoor} people outside (max 64)`);
    const counts = { children: scene.children.length, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, dom: labels.count() };
    if (lastCounts && (counts.children > lastCounts.children || counts.geometries > lastCounts.geometries + 2 || counts.textures > lastCounts.textures)) {
      warn.push(`object counts grew: ${JSON.stringify(lastCounts)} → ${JSON.stringify(counts)}`);
    }
    lastCounts = counts;
    return { ok: bad.length === 0, bad, warn, counts, people: outdoor, islands: list.length, bridges: bridges.length, planetR };
  }

  /** Rebuild every island for a new size table (a pack whose people are a lot taller or shorter). */
  let packRequested = false;
  function rescale(height) {
    const h = height ?? personHeightOf(layer.pack());
    if (Math.abs(h - S.person) / S.person < REBUILD_K) return false;
    S = makeScale(h);
    if (world) setWorld(world);
    return true;
  }

  return {
    BUILD_ID,
    /** 自定义 → 模型: one model's picture (thumbs.js: its own small renderer, never this one) → Promise<data URL>. */
    renderThumb,
    /** The built-in buildings' sizes { id: [w, h, d] mm } (the model library's size sort). */
    modelSizes,
    attach(container) {
      if (root.parentNode !== container) container.appendChild(root);
      stats.attaches++;
      ro?.disconnect();
      if (!capture) {
        ro = new ResizeObserver((entries) => { const r = entries[0].contentRect; resize(r.width, r.height); });
        ro.observe(container);
      }
      const r = container.getBoundingClientRect();
      resize(r.width, r.height);
      applyHour(true);
      if (!capture) start();
      emit("attach", { attaches: stats.attaches });
    },
    detach() {
      stop();
      ro?.disconnect();
      ro = null;
      root.remove();
      stats.detaches++;
      emit("detach", { detaches: stats.detaches });
    },
    setWorld,
    /** Capture only: use the regular asset cache before the first island build. */
    preloadCaptureAssets(assets) {
      const entries = assets.map((asset) => assetStore.want(asset)).filter(Boolean);
      return () => entries.every((entry) => entry.state !== "loading");
    },
    /** Capture only: place camera at island-local from/lookAt (planet units). */
    setCaptureCamera,
    /** Capture only: finish a short focus move and render a single scene frame on demand. */
    renderCapture() {
      if (!capture || !root.isConnected || gl.isContextLost()) return false;
      const rect = root.getBoundingClientRect();
      if (Math.floor(rect.width) !== width || Math.floor(rect.height) !== height) resize(rect.width, rect.height);
      const now = performance.now();
      if (capturePose) {
        camera.fov = capturePose.fov;
        camera.position.copy(capturePose.pos);
        camera.up.copy(capturePose.up);
        camera.lookAt(capturePose.target);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
      } else {
        rig.update(now + 2);
      }
      renderFrame(now);
      gl.flush();
      return !gl.isContextLost() && renderer.info.render.triangles > 0;
    },
    /**
     * What is under a point of the canvas (px from its top-left): for the right-click menu.
     * → { kind: "person", id } | { kind: "island", islandId, house? } | { kind: "planet" } | { kind: "space" }
     */
    hitAt(x, y) {
      const id = layer.pick(x, y, camera, width, height);
      if (id) return { kind: "person", id };
      if (rig.mode === "island") {
        const h = houseAt(x, y);
        if (h) return { kind: "island", islandId: h.islandId, house: h.house };
      }
      const e = islandAt(x, y);
      if (e) return { kind: "island", islandId: e.isl.id };
      ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      hitSphere.radius = planetR;
      return raycaster.ray.intersectSphere(hitSphere, hitPoint) ? { kind: "planet" } : { kind: "space" };
    },
    setSelection(sel) { select(sel ?? null, false); },
    /** M5a: "normal" | "inspect" | "build" */
    setInteractMode(mode) {
      const next = mode === "inspect" || mode === "build" ? mode : "normal";
      if (interactMode === next) return interactMode;
      interactMode = next;
      if (next !== "build") { buildTool = null; ghostState = null; draggingPlacement = null; overlay.hideGhost(); }
      if (next === "normal") { hoveredBuilding = null; overlay.setHover(null); }
      canvas.style.cursor = next === "build" && buildTool ? "crosshair" : "grab";
      wake();
      return interactMode;
    },
    /** M5a: active build placement/move tool (or null to clear ghost preview). */
    setBuildTool(tool) {
      buildTool = tool ? { ...tool } : null;
      if (buildTool?.assetMeta) assetStore.want(buildTool.assetMeta);
      if (!buildTool) {
        overlay.hideGhost();
        ghostState = null;
        if (lastGhostSig !== "") { lastGhostSig = ""; emit("build-ghost", { ghost: null }); }
      } else if (ghostState) {
        const e = islands.get(ghostState.islandId);
        if (e) updateGhostAtLocal(e, ghostState.x, ghostState.z, buildTool);
      }
      wake();
      return buildTool;
    },
    /** M5a: list all pickable buildings on an island (for inspect/build UI and tests). */
    buildingsOf(islandId) {
      const e = islands.get(islandId);
      return e ? buildingsOfEntry(e) : [];
    },
    /** M5a: people currently assigned to a work station kind on an island. */
    stationWorkers(islandId, stationKind) {
      return people.filter((r) => r.person.islandId === islandId && r.pool === stationKind).map((r) => r.person.id);
    },
    /** M5a: people currently using a leisure piece on an island. */
    leisureUsers(islandId, leisureId) {
      return people.filter((r) => r.person.islandId === islandId && r.pool === `leisure:${leisureId}`).map((r) => r.person.id);
    },
    /** M5a: inspect/build hover or ghost preview at exact island-local (x, z) (useful for dev/screenshots). */
    hoverLocal(islandId, x, z) {
      const e = islands.get(islandId);
      if (!e) return null;
      if (interactMode === "build" && buildTool) return updateGhostAtLocal(e, x, z, buildTool);
      const b = pickBuilding(buildingsOfEntry(e), x, z, null, e.layout.groundY);
      hoveredBuilding = b ? { islandId: e.isl.id, building: b } : null;
      overlay.setHover(b ? e : null, b, planetR, interactMode === "build" ? 0x5ec8ff : 0x5be7ff);
      wake();
      return b;
    },
    /** M5a: current hovered building or ghost state. */
    interactState: () => ({ mode: interactMode, hovered: hoveredBuilding, ghost: ghostState, tool: buildTool }),
    /** 省电: { mode?: "auto"|"smooth"|"saver", covered?: boolean } (see power above) */
    setPower(p) {
      if (["auto", "smooth", "saver"].includes(p?.mode)) power.mode = p.mode;
      if (p && "covered" in p) {
        const was = power.covered;
        power.covered = !!p.covered;
        if (was && !power.covered) { lastRender = 0; wake(); }
      }
      return { ...power, gaps: powerGaps() };
    },
    setAvoid(rects) { avoid = Array.isArray(rects) ? rects.filter((r) => r && r.w > 0 && r.h > 0) : []; wake(); },
    setInsets(ins) {
      const n = (x) => (Number.isFinite(x) && x > 0 ? Math.min(x, 2000) : 0);
      insets = { top: n(ins?.top), right: n(ins?.right), bottom: n(ins?.bottom), left: n(ins?.left) };
      wake();
    },
    setDayMode(m) { dayMode = m === "day" || m === "night" ? m : "auto"; applyHour(true); wake(); },
    setHour(h) { hourOverride = typeof h === "number" && Number.isFinite(h) ? ((h % 24) + 24) % 24 : null; applyHour(true); wake(); },
    turnTo, focusIsland, focusPerson, focusHouse, focusStation, focusThing, overview,
    setFreeCamera(on) { const v = rig.setFreeCamera(on); wake(); return v; },
    freeCamera: () => rig.freeCamera,
    setCameraKey(ctrl, down) { const changed = rig.setKey(ctrl, down); if (changed || down) wake(); return changed; },
    clearCameraKeys() { rig.clearKeys(); },
    consumeRightDrag: () => rig.consumeRightDrag(),
    panCamera(dr, df, opts) { const ok = rig.panSurface(dr, df, opts); if (ok) wake(); return ok; },
    orbitCamera(dx, dy) { rig.orbitBy(dx, dy); wake(); },
    zoomCamera(factor) { rig.zoomBy(factor); wake(); },
    cameraState: () => {
      const t = rig.target();
      return {
        mode: rig.mode, focusId: rig.focusId, freeCamera: rig.freeCamera, following: rig.following,
        distance: rig.distance, targetDistance: rig.targetDistance, exitDistance: rig.islandExitDistance(),
        pitch: rig.pitch, yaw: rig.yaw, surfaceRadius: rig.surfaceRadius, planetR,
        target: [t.x, t.y, t.z], camPos: [camera.position.x, camera.position.y, camera.position.z],
      };
    },
    /** dev: everyone at work tries this job first (null: their own turns) */
    devForceJob(job) { dev = { ...dev, job: job || null }; replan(); wake(); },
    /** island id → how its blueprint went: { rev, ok, at, errors, warnings, loading, error? } */
    blueprintStatus: () => Object.fromEntries(bpStatus),
    isZoomed: () => rig.mode === "island",
    /** the island the camera is zoomed in on, or null */
    focusedIslandId: () => (rig.mode === "island" ? rig.focusId ?? null : null),
    fastForward(sec) { timeOffset += sec; layer.fastForward(sec); wake(); },
    setCharacterPack(pack) {
      // size the homes for the people that are coming (from pack.json: no need to wait for the model)
      packRequested = true;
      rescale(heightOfDesc(pack));
      return Promise.resolve().then(() => layer.setPack(pack)).then((info) => {
        if (!info.superseded) { lastCounts = null; emit("pack", { id: info.id }); rescale(); }
        wake();
        return info;
      });
    },
    setAnimationSet(set) {
      const info = layer.setAnims(set);
      emit("anims", { id: info.id });
      wake();
      return info;
    },
    characterPack: () => layer.pack(),
    animationSet: () => layer.anims(),
    /** dev: force every island's level (1–6) or terrain ('plain'|'hills'|'cliffs'|'lake'|'archipelago'); null = the world's own */
    setDevOverrides(o = {}) {
      const str = (v) => (typeof v === "string" && v ? v : null);
      dev = {
        level: Number.isFinite(o.level) ? o.level : null, terrain: str(o.terrain), biome: str(o.biome), houseStyle: str(o.houseStyle),
        extras: Array.isArray(o.extras) ? o.extras.slice(0, 6) : null, palette: Number.isInteger(o.palette) ? o.palette : null,
        specialty: Array.isArray(o.specialty) && o.specialty.length ? o.specialty : null, only: Array.isArray(o.only) && o.only.length ? o.only : null,
        houses: Number.isInteger(o.houses) ? o.houses : null, floors: Number.isInteger(o.floors) ? o.floors : null, size: Number.isFinite(o.size) ? o.size : null,
        bp: o.bp && typeof o.bp === "object" ? o.bp : null, // (a blueprint on every island: islands.js readBlueprint)
      };
      if (world) setWorld(world);
    },
    /** 'auto' (default) or a fixed level 0 full … 4 (no bloom, pixel ratio 1, detail on the island looked at only) */
    setQuality(q) {
      if (q === "auto" || q == null) { quality.auto = true; return; }
      quality.auto = false;
      // (a level 0..4 or its name: "full", "no-bloom", "dpr-1.5", "dpr-1", "lean")
      const byName = QUALITY.findIndex((x) => x.name === q);
      const l = byName >= 0 ? byName : Number(q);
      if (Number.isFinite(l)) setQualityLevel(l, "set");
    },
    /** dev / tests: finish every island being built now */
    flushBuilds() { flushBuilds(); wake(); },
    /** dev: play an island's level-up (to its next level) as if the world had said so */
    devLevelUp,
    /** dev: the level-up moment k times slower; where it is now */
    devLevelUpSlow(k) { levelFx.slow = k; },
    levelUpPhase: () => levelFx.phase(clock()),
    __trace: () => trace,
    /** dev: the renderer and the shared materials (tools/perf experiments) */
    __render: () => ({ renderer, scene, camera, sun, materials: { toonMat, cardsMat, outlineMat, linesMat, glassMat } }),
    checkInvariants, __layer: layer, __route: (...a) => routeAround(...a), __people: () => people, // DEBUG-REMOVE
    __islands: () => islands, __scale: () => S, // DEBUG-REMOVE
    screenOf(id) {
      const v = layer.anchorOf(id, new Vector3());
      if (!v) return null;
      camera.updateMatrixWorld();
      const visible = v.dot(camera.position) > v.lengthSq();
      v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, visible };
    },
    /** dev: the screen position of an island-local point */
    screenOfLocal(islandId, x, y, z) {
      const e = islands.get(islandId);
      if (!e) return null;
      const v = new Vector3(x, y, z).applyMatrix4(e.matrix).project(camera);
      return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height };
    },
    bench(n = 120) {
      flushBuilds();
      const px = new Uint8Array(4);
      const t0 = performance.now();
      let now = t0;
      for (let i = 0; i < n; i++) {
        now += 16.7;
        rig.update(now);
        renderFrame(now);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      }
      const ms = (performance.now() - t0) / n;
      // one more frame counting everything (shadow pass and post too: info.reset() runs per render)
      renderer.info.autoReset = false;
      renderer.info.reset();
      renderFrame(now + 16.7);
      const callsAll = renderer.info.render.calls, trianglesAll = renderer.info.render.triangles;
      renderer.info.reset();
      renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      renderer.info.autoReset = true;
      const ch = layer.stats();
      const lodMeshes = lod === "detail" ? [batches.land, batches.cards, batches.outline] : [batches.landLow];
      const world = { lod, meshes: [...lodMeshes.map((b) => `${b.mesh?.name} ${b.triangles()}`), ...[glassMeshes[lod], lod === "detail" ? linesMesh : null].filter(Boolean).map((m) => `${m.name} ${triCount(m.geometry)}`)], movers: movers.stats() };
      return {
        n, avgMs: Math.round(ms * 100) / 100, calls, callsWithShadowsAndPost: callsAll, triangles, trianglesAll, people: layer.positions().length, size: [width, height], pixelRatio: renderer.getPixelRatio(),
        pack: ch.pack, anims: ch.anims, characterCalls: ch.calls, outlineCalls: ch.outlineCalls, characterShadowCalls: ch.shadowCalls,
        islands: islands.size, planetR: Math.round(planetR * 1000) / 1000, space: Math.round(space * 100) / 100, bloom: space < 0.55, world,
        buildMs: Math.round(stats.buildMs), mergeMs: stats.mergeMs, quality: QUALITY[quality.level].name,
      };
    },
    stats() {
      const k = Math.min(cpuN, cpu.length);
      const arr = Array.from(cpu.slice(0, k)).sort((a, b) => a - b);
      const avg = k ? arr.reduce((a, b) => a + b, 0) / k : 0;
      const g = Math.min(gapN, gap.length);
      const gavg = g ? Array.from(gap.slice(0, g)).reduce((a, b) => a + b, 0) / g : 0;
      const r2 = (x) => Math.round(x * 100) / 100;
      return {
        buildId: BUILD_ID, created: createdCount, gpu: gpuName, isContextLost: gl.isContextLost(), running, attached: root.isConnected,
        ...stats, cpuMs: r2(avg), cpuP50: r2(arr[Math.floor(k * 0.5)] ?? 0), cpuP95: r2(arr[Math.floor(k * 0.95)] ?? 0), intervalMs: r2(gavg), fps: gavg ? Math.round(1000 / gavg) : 0,
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries,
        islands: islands.size, people: layer.positions().length, mode: rig.mode, distance: r2(rig.distance), hour: r2(currentHour()),
        size: [width, height], pixelRatio: renderer.getPixelRatio(), characters: layer.stats?.() ?? null, planetR: r2(planetR), lod, space: r2(space),
        quality: { level: quality.level, name: QUALITY[quality.level].name, auto: quality.auto, remembered: quality.remembered, frameMs: r2(quality.frameMs), gpuMs: quality.gpuMs == null ? null : r2(quality.gpuMs), timer: !!timerExt, bloom: QUALITY[quality.level].bloom, dpr: renderer.getPixelRatio(), steps: quality.steps.slice(-6) },
        build: { pending: jobs.size, ...Object.fromEntries(Object.entries(buildLog).map(([k, v]) => [k, typeof v === "number" ? Math.round(v * 10) / 10 : v])), firstToDoneMs: buildLog.doneAt && buildLog.firstAt ? Math.round(buildLog.doneAt - buildLog.firstAt) : null },
        movers: movers.count(),
        shaders: { ...shaderStats, warmMs: Math.round(shaderStats.warmMs), waitMs: Math.round(shaderStats.waitMs), programs: renderer.info.programs.length },
        power: { ...power, gaps: powerGaps() },
      };
    },
    dispose() {
      stop();
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onCamKeyDown);
      window.removeEventListener("keyup", onCamKeyUp);
      window.removeEventListener("blur", onCamBlur);
      rig.dispose();
      batteryRef?.removeEventListener?.("chargingchange", onBattery);
      ro?.disconnect();
      layer.dispose();
      labels.dispose();
      sky.dispose();
      for (const e of islands.values()) disposeBuilt(e.built);
      for (const b of Object.values(batches)) b.dispose();
      if (linesMesh) linesMesh.geometry.dispose();
      movers.dispose(); weather.dispose(); levelFx.dispose(); overlay.dispose();
      placeholders.dispose(); phGeo.dispose(); tileTex.dispose();
      clearTimeout(pumpTimer); jobs.clear();
      for (const m of Object.values(glassMeshes)) m?.geometry.dispose();
      for (const p of shoreParts.values()) { p.detail?.dispose(); p.low?.dispose(); }
      flags.dispose(); flagGeo.dispose(); doorMesh.dispose(); doorGeo.dispose();
      ringGeo.dispose(); haloGeo.dispose();
      for (const m of [toonMat, cardsMat, cardsDepth, outlineMat, linesMat, glassMat, flagMat, doorMat, ringMat, haloMat]) m.dispose();
      leafTex.dispose(); atlasTex.dispose();
      composer?.dispose?.();
      warmTarget.dispose();
      renderer.dispose();
      root.remove();
      emit("dispose");
    },
  };
}

export { clampSize, renderAssetSheet };

// Free-camera rig (src/scene/camera.js) and persisted freeCamera setting (src/client/settings.js):
//   - Geodesic spherical panning (right-drag, middle-drag, WASD/Arrows) keeps target on surface radius
//     and glides smoothly to neighbouring islands / continent regions
//   - Right-drag pan vs right-click context menu distinction
//   - Open-ocean pullback rule: free over land & straits, gently springs back from empty open sea
//   - Wide zoom range in island mode; only exits to overview past whole-planet threshold or explicitly
//   - Widened pitch range (near eye-level to near top-down) that never penetrates ground or sea
//   - Keyboard Q/E yaw and R/F pitch with smooth inertia
//   - Free camera toggle: no lock-follow when on, follow works when off, persists via planetSettings
import { test } from "node:test";
import assert from "node:assert/strict";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { CAMERA_CONFIG, createCameraRig } from "../src/scene/camera.js";
import { normPlanetSettings, planetSettings, setPlanetSettings } from "../src/client/settings.js";

function createMockDom(w = 1280, h = 720) {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }),
    setPointerCapture() {},
    releasePointerCapture() {},
    fire(type, props = {}) {
      let defaultPrevented = false;
      let propagationStopped = false;
      const ev = {
        clientX: 0, clientY: 0, button: 0, pointerId: 1, deltaY: 0,
        preventDefault() { defaultPrevented = true; },
        stopPropagation() { propagationStopped = true; },
        get defaultPrevented() { return defaultPrevented; },
        get propagationStopped() { return propagationStopped; },
        ...props,
      };
      for (const fn of listeners.get(type) ?? []) fn(ev);
      return ev;
    },
  };
}

function makeRig({ R = 1.2, w = 1280, h = 720, hooks = {} } = {}) {
  const camera = new PerspectiveCamera(36, w / h, 0.02, 100);
  const dom = createMockDom(w, h);
  const rig = createCameraRig(camera, dom, hooks);
  rig.setPlanet(R);
  rig.resize(w, h);
  rig.init();
  return { camera, dom, rig };
}

function stepFrames(rig, startNow, count, stepMs = 16.67) {
  let t = startNow;
  for (let i = 0; i < count; i++) {
    t += stepMs;
    rig.update(t);
  }
  return t;
}

test("spherical panning keeps look-at target on planet surface and glides to neighbouring island", () => {
  const R = 1.2;
  const { rig, dom } = makeRig({ R });
  const dirA = new Vector3(0, 1, 0);
  const dirB = new Vector3(Math.sin(0.45), Math.cos(0.45), 0).normalize();
  const surfaceR = R + 0.026;

  rig.setLandBounds([
    { id: "island-a", dir: dirA, angularRadius: 0.22 },
    { id: "island-b", dir: dirB, angularRadius: 0.22 },
  ]);
  rig.toIsland("island-a", dirA.clone().multiplyScalar(surfaceR), dirA, 0.2, { dist: 0.9, pitch: 0.8, ms: 1 });
  let now = performance.now() + 20;
  rig.update(now);
  assert.equal(rig.mode, "island");
  assert.equal(rig.focusId, "island-a");
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6);

  // Pan rightward via right-mouse drag across the strait toward island-b
  dom.fire("pointerdown", { button: 2, clientX: 600, clientY: 360 });
  for (let i = 1; i <= 12; i++) {
    dom.fire("pointermove", { button: 2, clientX: 600 - i * 35, clientY: 360 });
  }
  dom.fire("pointerup", { button: 2, clientX: 600 - 12 * 35, clientY: 360 });

  // Right-drag exceeding threshold suppresses contextmenu
  const cmAfterDrag = dom.fire("contextmenu", { clientX: 180, clientY: 360 });
  assert.equal(cmAfterDrag.defaultPrevented, true, "right-drag pan suppresses contextmenu");
  assert.equal(cmAfterDrag.propagationStopped, true, "right-drag pan stops contextmenu propagation");

  now = stepFrames(rig, now, 40);
  // Target radius remains locked onto the sphere surface
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6, `radius drifted: ${rig.target().length()} vs ${surfaceR}`);
  // Target moved significantly across the surface toward island-b
  const angFromA = rig.target().clone().normalize().angleTo(dirA);
  assert.ok(angFromA > 0.2, `expected pan > 0.2 rad from island-a, got ${angFromA.toFixed(3)}`);

  // In-place right-click (< 5px) does NOT suppress contextmenu
  dom.fire("pointerdown", { button: 2, clientX: 500, clientY: 300 });
  dom.fire("pointermove", { button: 2, clientX: 501, clientY: 301 });
  dom.fire("pointerup", { button: 2, clientX: 501, clientY: 301 });
  const cmClick = dom.fire("contextmenu", { clientX: 501, clientY: 301 });
  assert.equal(cmClick.defaultPrevented, false, "in-place right-click allows contextmenu");

  // Middle-drag pan also moves smoothly along the surface and prevents default autoscroll
  const beforeMid = rig.target().clone();
  const md = dom.fire("mousedown", { button: 1, clientX: 500, clientY: 360 });
  assert.equal(md.defaultPrevented, true, "middle mousedown prevents browser autoscroll");
  dom.fire("pointerdown", { button: 1, clientX: 500, clientY: 360 });
  dom.fire("pointermove", { button: 1, clientX: 500, clientY: 460 });
  dom.fire("pointerup", { button: 1, clientX: 500, clientY: 460 });
  assert.ok(rig.target().distanceTo(beforeMid) > 0.05, "middle-drag panned target");
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6, "middle-drag keeps target on surface");

  // Direct pan onto island-b switches focusId cleanly (fromDir +Z → looking north -Z, screen right is +X toward dirB)
  rig.toIsland("island-a", dirA.clone().multiplyScalar(surfaceR), dirA, 0.2, { dist: 0.9, pitch: 0.8, fromDir: new Vector3(0, 0, 1), ms: 1 });
  now = stepFrames(rig, now, 3);
  // Pan right (+X) toward dirB at angle 0.45 rad (arc ≈ 0.45 * surfaceR ≈ 0.55)
  for (let i = 0; i < 6; i++) rig.panSurface(0.1, 0, { elastic: true });
  assert.equal(rig.focusId, "island-b", "panning across strait updates focusId to island-b");
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6);
  rig.dispose();
});

test("open-ocean pullback: free near land and across straits, gently springs back from open sea", () => {
  const R = 1.2;
  const surfaceR = R + 0.026;
  const { rig } = makeRig({ R });
  const dirA = new Vector3(0, 1, 0);
  const dirB = new Vector3(Math.sin(0.65), Math.cos(0.65), 0).normalize();

  rig.setLandBounds([
    { id: "a", dir: dirA, angularRadius: 0.2 },
    { id: "b", dir: dirB, angularRadius: 0.2 },
  ]);
  rig.toIsland("a", dirA.clone().multiplyScalar(surfaceR), dirA, 0.2, { dist: 0.9, pitch: 0.8, fromDir: new Vector3(0, 0, 1), ms: 1 });
  let now = performance.now() + 20;
  rig.update(now);

  // 1. Midpoint between A and B is at angle 0.325 from each (margin = 0.125 < seaMarginRad ≈ 0.35): stays put without pullback
  rig.panSurface(0.325 * surfaceR, 0, { elastic: true });
  const midBefore = rig.target().clone();
  now = stepFrames(rig, now, 45);
  assert.ok(rig.target().distanceTo(midBefore) < 1e-4, "mid-strait point within sea margin is not pulled back");

  // 2. Pan far into open ocean (-X direction, away from both A and B)
  rig.toIsland("a", dirA.clone().multiplyScalar(surfaceR), dirA, 0.2, { dist: 0.9, pitch: 0.8, fromDir: new Vector3(0, 0, 1), ms: 1 });
  now = stepFrames(rig, now, 3);
  // Push far past seaMarginRad into open ocean
  for (let i = 0; i < 12; i++) rig.panSurface(-0.12, 0, { elastic: false });
  const farNormal = rig.target().clone().normalize();
  const farMargin = farNormal.angleTo(dirA) - 0.2;
  const allow = rig.seaMarginRad();
  assert.ok(farMargin > allow + 0.15, `expected far over open ocean (${farMargin.toFixed(3)} > ${allow.toFixed(3)})`);

  // Release and step frames: should smoothly spring back to the coastal margin edge
  now = stepFrames(rig, now, 90);
  const settledNormal = rig.target().clone().normalize();
  const settledMargin = settledNormal.angleTo(dirA) - 0.2;
  assert.ok(Math.abs(settledMargin - allow) < 0.015, `expected pullback to coastal margin ${allow.toFixed(3)}, got ${settledMargin.toFixed(3)}`);
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6, "pullback preserves surface radius");
  rig.dispose();
});

test("zoom range is greatly widened in island mode and only exits past whole-planet threshold or explicitly", () => {
  const R = 1.4;
  const { rig, dom } = makeRig({ R });
  const dir = new Vector3(0, 1, 0);
  rig.toIsland("isl", dir.clone().multiplyScalar(R + 0.026), dir, 0.25, { dist: 0.8, pitch: 0.8, ms: 1 });
  let now = performance.now() + 20;
  rig.update(now);

  const exitDist = rig.islandExitDistance();
  assert.ok(exitDist >= R * CAMERA_CONFIG.exitMinRadiusMult, `exit threshold ${exitDist} should be >= ${R * CAMERA_CONFIG.exitMinRadiusMult}`);

  // Zoom out repeatedly to ~3x R (far beyond old 1.2–1.6 cap, able to see whole continent / multiple islands)
  while (rig.targetDistance < R * 3.1) {
    dom.fire("wheel", { deltaY: 100 });
  }
  now = stepFrames(rig, now, 60);
  assert.equal(rig.mode, "island", "stays in island mode when zoomed far out (~3.1×R)");
  assert.ok(rig.distance > R * 2.8, `distance ${rig.distance.toFixed(2)} should be far out`);

  // Continue zooming out past whole-planet exit threshold → switches to overview
  for (let i = 0; i < 10 && rig.mode === "island"; i++) {
    dom.fire("wheel", { deltaY: 120 });
  }
  assert.equal(rig.mode, "overview", "exits to overview once past whole-planet threshold");

  // Explicit exit (toOverview / Esc / button) always exits immediately from any island zoom
  rig.toIsland("isl", dir.clone().multiplyScalar(R + 0.026), dir, 0.25, { dist: 0.7, pitch: 0.8, ms: 1 });
  now = stepFrames(rig, now, 3);
  assert.equal(rig.mode, "island");
  rig.toOverview({ ms: 1 });
  now = stepFrames(rig, now, 3);
  assert.equal(rig.mode, "overview");
  rig.dispose();
});

test("widened pitch reaches near top-down and near eye-level without ever penetrating ground or sea", () => {
  const R = 1.0;
  const surfaceR = R + 0.026;
  const { rig, camera } = makeRig({ R });
  const dir = new Vector3(0, 1, 0);
  rig.toIsland("isl", dir.clone().multiplyScalar(surfaceR), dir, 0.2, { dist: 0.2, pitch: 0.8, ms: 1 });
  let now = performance.now() + 20;
  rig.update(now);

  // Pitch up to maximum (near vertical top-down ~84.5°)
  rig.orbitBy(0, 5000);
  assert.ok(Math.abs(rig.pitch - CAMERA_CONFIG.maxPitchRad) < 1e-6);
  assert.ok(MathUtils.radToDeg(rig.pitch) >= 82 && MathUtils.radToDeg(rig.pitch) <= 85);

  // Pitch down to minimum (near eye-level ~7°) at very close zoom
  rig.zoomBy(0.5);
  now = stepFrames(rig, now, 40);
  rig.orbitBy(0, -5000);
  assert.ok(Math.abs(rig.pitch - CAMERA_CONFIG.minPitchRad) < 1e-6);
  assert.ok(MathUtils.radToDeg(rig.pitch) >= 6 && MathUtils.radToDeg(rig.pitch) <= 8);
  assert.ok(camera.position.length() > surfaceR + 0.01, `camera (${camera.position.length().toFixed(4)}) must stay above ground (${surfaceR})`);
  assert.ok(camera.position.length() > R + 0.02, `camera must stay above sea (${R})`);

  // Keyboard Q/E yaw and R/F pitch work smoothly with inertia
  const yaw0 = rig.yaw;
  rig.setKey("yaw-right", true);
  now = stepFrames(rig, now, 20);
  rig.setKey("yaw-right", false);
  assert.ok(rig.yaw > yaw0 + 0.2, "E rotates yaw smoothly");
  const yawAfterRelease = rig.yaw;
  now = stepFrames(rig, now, 15);
  assert.ok(rig.yaw > yawAfterRelease, "yaw has smooth inertia after release");

  const pitch0 = rig.pitch;
  rig.setKey("pitch-up", true);
  now = stepFrames(rig, now, 25);
  rig.setKey("pitch-up", false);
  assert.ok(rig.pitch > pitch0 + 0.2, "R raises pitch smoothly");

  // WASD keyboard pan moves along surface
  const targetBeforeKeyPan = rig.target().clone();
  rig.setKey("pan-forward", true);
  now = stepFrames(rig, now, 25);
  rig.setKey("pan-forward", false);
  assert.ok(rig.target().distanceTo(targetBeforeKeyPan) > 0.05, "W pans along sphere surface");
  assert.ok(Math.abs(rig.target().length() - surfaceR) < 1e-6, "keyboard pan stays on sphere surface");
  rig.dispose();
});

test("freeCamera toggle: no lock-follow when on, tracks walking person when off, and persists in planetSettings", () => {
  const R = 1.2;
  const surfaceR = R + 0.046;
  const { rig } = makeRig({ R });
  const dir = new Vector3(0, 1, 0);
  const walker = new Vector3(0, surfaceR, 0);
  const followFn = (out) => { out.copy(walker); return true; };

  // 1. freeCamera OFF (default): focusing a person enables follow as they walk
  assert.equal(rig.freeCamera, false);
  rig.toIsland("isl", walker.clone(), dir, 0.1, { dist: 0.46, pitch: 0.5, ms: 1 });
  assert.equal(rig.setFollow(followFn), true);
  assert.equal(rig.following, true);
  let now = performance.now() + 20;
  rig.update(now);

  // Person walks along the island surface
  walker.set(Math.sin(0.18), Math.cos(0.18), 0).normalize().multiplyScalar(surfaceR);
  now = stepFrames(rig, now, 50);
  assert.ok(rig.target().distanceTo(walker) < 0.03, `follow mode should track walking person (dist=${rig.target().distanceTo(walker).toFixed(4)})`);

  // 2. Turning freeCamera ON clears follow and refuses new follow locks
  rig.setFreeCamera(true);
  assert.equal(rig.following, false);
  rig.toIsland("isl", walker.clone(), dir, 0.1, { dist: 0.46, pitch: 0.5, ms: 1 });
  assert.equal(rig.setFollow(followFn), false, "freeCamera on rejects follow lock");
  now = stepFrames(rig, now, 3);
  const anchoredAt = rig.target().clone();

  // Person walks away further; camera MUST stay put and NOT chase them
  walker.set(Math.sin(0.36), Math.cos(0.36), 0).normalize().multiplyScalar(surfaceR);
  now = stepFrames(rig, now, 50);
  assert.ok(rig.target().distanceTo(anchoredAt) < 1e-5, "freeCamera stays put when person walks away");
  assert.ok(rig.target().distanceTo(walker) > 0.15, "camera did not chase walking person");

  // 3. Settings persistence (planetSettings / setPlanetSettings)
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    assert.equal(normPlanetSettings(null).freeCamera, false);
    assert.equal(planetSettings().freeCamera, false);
    const savedOn = setPlanetSettings({ freeCamera: true });
    assert.equal(savedOn.freeCamera, true);
    assert.equal(planetSettings().freeCamera, true, "freeCamera=true persists across reads");
    const savedOff = setPlanetSettings({ freeCamera: false });
    assert.equal(savedOff.freeCamera, false);
    assert.equal(planetSettings().freeCamera, false, "freeCamera=false persists across reads");
  } finally {
    globalThis.localStorage = prevStorage;
  }
  rig.dispose();
});

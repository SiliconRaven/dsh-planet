// Camera rig: a free trackball around the planet (overview) and a free-roaming spherical orbit
// around islands / continents (island mode, where the local surface normal is "up").
//
// Island mode controls:
//   - Left-drag: 360° yaw orbit & widened pitch (7° near eye-level to 84.5° near top-down, never below ground/sea)
//   - Right-drag / Middle-drag: smooth geodesic pan along the planet surface (right-click in place still opens menu)
//   - Scroll wheel: smooth wide-range zoom; stays in island mode far enough to frame continents or neighbouring islands,
//     only returning to overview past the whole-planet threshold (or via 「回到全景」 / Esc / double-click space)
//   - Keyboard (island mode): WASD / Arrow pan, Q/E yaw, R/F pitch with smooth inertia
//   - Open-ocean pullback: gently springs back toward the nearest land edge if panned too far over open sea,
//     while keeping the allowed coastal band wide enough to glide smoothly across neighbouring islands / continents
//   - Free camera toggle: when on, focus moves fly smoothly once and never lock-follow moving characters
import { MathUtils, Quaternion, Vector3 } from "three";
import { clamp, easeInOutCubic } from "./util.js";

/** planet radius (world.planet.radius) × this = the planet with its islands, for framing */
const FRAME_K = 1.06;
const TILT = 0.34; // overview: the focus island sits this far (rad) below the screen centre

export const CAMERA_CONFIG = Object.freeze({
  minPitchDeg: 7,
  maxPitchDeg: 84.5,
  minPitchRad: MathUtils.degToRad(7),
  maxPitchRad: MathUtils.degToRad(84.5),
  minIslandDist: 0.14,
  exitOverviewRatio: 0.95,
  exitMinRadiusMult: 3.6,
  panDragThresholdPx: 5,
  seaMarginArc: 0.42,
  seaMarginMinRad: 0.22,
  seaMarginMaxRad: 0.45,
  maxOvershootRad: 0.25,
  pullbackRate: 7.0,
  followRate: 6.0,
  zoomSmoothRate: 14.0,
  orbitDecayRate: 6.5,
  panDecayRate: 8.0,
  keyAccelRate: 12.0,
  keyDecelRate: 10.0,
  keyYawSpeed: 1.65,
  keyPitchSpeed: 1.15,
});

export function createCameraRig(camera, dom, { onClick, onDoubleClick, onHover, onDragStart, onDragMove, onDragEnd } = {}) {
  const ov = { dir: new Vector3(0.28, 0.42, 0.86).normalize(), up: new Vector3(0, 1, 0), dist: 4, targetDist: 4 };
  const isl = {
    center: new Vector3(0, 1, 0),
    normal: new Vector3(0, 1, 0),
    t1: new Vector3(1, 0, 0),
    t2: new Vector3(0, 0, 1),
    surfaceR: 1.026,
    yaw: Math.PI / 2,
    pitch: 0.8,
    dist: 1,
    targetDist: 1,
    maxDist: 4,
  };
  let mode = "overview";
  let focusId = null;
  let freeCamera = false;
  let followGetter = null;
  let anim = null; // { from: pose, to: pose, t0, ms, then: fn }
  let drag = null; // { kind: "orbit"|"pan"|"custom", button, x, y, moved }
  const vel = { x: 0, y: 0 }; // orbit screen-px inertia (normalized to 60fps frame)
  const panVel = { r: 0, f: 0 }; // surface pan velocity (world units/sec)
  const keyVel = { r: 0, f: 0, yaw: 0, pitch: 0 };
  const keysDown = {
    "pan-forward": false,
    "pan-back": false,
    "pan-left": false,
    "pan-right": false,
    "yaw-left": false,
    "yaw-right": false,
    "pitch-up": false,
    "pitch-down": false,
  };
  let landBounds = []; // [{ id, dir: Vector3 (unit), angularRadius: number, isContinent?: boolean }]
  let width = 1, height = 1;
  let R = 1; // planet radius
  let lastUpdateNow = 0;
  let rightDraggedAt = 0;

  // Pre-allocated scratch objects (zero per-frame allocations)
  const currentTarget = new Vector3();
  const _posePos = new Vector3();
  const _poseTarget = new Vector3();
  const _poseUp = new Vector3();
  const _poseOff = new Vector3();
  const _poseRes = { pos: _posePos, target: _poseTarget, up: _poseUp };
  const _a = new Vector3();
  const _b = new Vector3();
  const _dir = new Vector3();
  const _tmp1 = new Vector3();
  const _tmp2 = new Vector3();
  const _right = new Vector3();
  const _fwd = new Vector3();
  const _move = new Vector3();
  const _axis = new Vector3();
  const _followPos = new Vector3();
  const _quat = new Quaternion();

  ov.up.addScaledVector(ov.dir, -ov.up.dot(ov.dir)).normalize();

  function overviewDistance() {
    const vfov = MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const short = Math.min(vfov, hfov);
    return (R * FRAME_K) / Math.sin(short * 0.4); // the planet spans ~80% of the short side
  }

  function islandExitDistance() {
    return Math.max(overviewDistance() * CAMERA_CONFIG.exitOverviewRatio, R * CAMERA_CONFIG.exitMinRadiusMult);
  }

  function seaMarginRad() {
    return clamp(CAMERA_CONFIG.seaMarginArc / Math.max(0.5, R), CAMERA_CONFIG.seaMarginMinRad, CAMERA_CONFIG.seaMarginMaxRad);
  }

  function hasPanKeys() {
    return keysDown["pan-forward"] || keysDown["pan-back"] || keysDown["pan-left"] || keysDown["pan-right"];
  }
  function hasAnyKeys() {
    return hasPanKeys() || keysDown["yaw-left"] || keysDown["yaw-right"] || keysDown["pitch-up"] || keysDown["pitch-down"];
  }
  function isPanningActive() {
    return (drag?.kind === "pan") || hasPanKeys();
  }

  // ---- poses (zero allocation) ----
  const clonePose = () => ({ pos: camera.position.clone(), target: currentTarget.clone(), up: camera.up.clone() });

  function overviewPose() {
    _posePos.copy(ov.dir).multiplyScalar(ov.dist);
    _poseTarget.set(0, 0, 0);
    _poseUp.copy(ov.up);
    return _poseRes;
  }

  function islandPose() {
    const cy = Math.cos(isl.yaw), sy = Math.sin(isl.yaw);
    const cp = Math.cos(isl.pitch), sp = Math.sin(isl.pitch);
    _poseOff.copy(isl.t1).multiplyScalar(cy).addScaledVector(isl.t2, sy).multiplyScalar(cp).addScaledVector(isl.normal, sp);
    _posePos.copy(isl.center).addScaledVector(_poseOff, isl.dist);
    // Safety floor: camera must never penetrate the planet's ground or sea surface
    const minCamR = Math.max(R + 0.025, isl.surfaceR + 0.012);
    if (_posePos.lengthSq() < minCamR * minCamR) _posePos.normalize().multiplyScalar(minCamR);
    _poseTarget.copy(isl.center);
    _poseUp.copy(isl.normal);
    return _poseRes;
  }

  function apply(p) {
    camera.position.copy(p.pos);
    camera.up.copy(p.up);
    currentTarget.copy(p.target);
    camera.lookAt(p.target);
    camera.updateMatrixWorld();
  }

  function clearMotion() {
    vel.x = vel.y = 0;
    panVel.r = panVel.f = 0;
    keyVel.r = keyVel.f = keyVel.yaw = keyVel.pitch = 0;
  }

  function flyTo(toPoseRef, ms, then) {
    const to = { pos: toPoseRef.pos.clone(), target: toPoseRef.target.clone(), up: toPoseRef.up.clone() };
    anim = { from: clonePose(), to, t0: performance.now(), ms: Math.max(1, ms), then };
    clearMotion();
  }

  function stepAnim(now) {
    const k = clamp((now - anim.t0) / anim.ms, 0, 1);
    const e = easeInOutCubic(k);
    const { from, to } = anim;
    // position: slerp the direction from the planet centre, lerp the distance
    const la = from.pos.length(), lb = to.pos.length();
    _a.copy(from.pos).normalize();
    _b.copy(to.pos).normalize();
    const ang = _a.angleTo(_b);
    if (ang < 1e-4) {
      _dir.copy(_b);
    } else {
      const s = Math.sin(ang);
      _dir.copy(_a).multiplyScalar(Math.sin((1 - e) * ang) / s).addScaledVector(_b, Math.sin(e * ang) / s);
      if (_dir.lengthSq() < 1e-8) _dir.copy(_b);
    }
    _dir.normalize();
    // keep safely above the surface while flying low, while still reaching low-pitch endpoints cleanly
    const floorR = Math.max(R + 0.03, Math.min(la, lb, R + 0.12));
    const len = Math.max(MathUtils.lerp(la, lb, e), floorR);
    _posePos.copy(_dir).multiplyScalar(len);
    _poseTarget.copy(from.target).lerp(to.target, e);
    _poseUp.copy(from.up).lerp(to.up, e).normalize();
    apply(_poseRes);
    if (k >= 1) {
      const then = anim.then;
      anim = null;
      then?.();
    }
  }

  // ---- spherical parallel transport & land bounds ----
  function computeTangentAxes() {
    const cy = Math.cos(isl.yaw), sy = Math.sin(isl.yaw);
    // horiz points from target toward camera; fwd is camera look direction projected onto tangent plane
    _fwd.copy(isl.t1).multiplyScalar(-cy).addScaledVector(isl.t2, -sy).normalize();
    _right.crossVectors(_fwd, isl.normal).normalize();
  }

  /** Rotate the local surface frame (normal, t1, t2) along the great circle in unit direction `unitDir` by `arcAngle`. */
  function transportNormal(unitDir, arcAngle) {
    if (Math.abs(arcAngle) < 1e-9) return;
    _axis.crossVectors(isl.normal, unitDir);
    if (_axis.lengthSq() < 1e-12) return;
    _axis.normalize();
    _quat.setFromAxisAngle(_axis, arcAngle);
    isl.normal.applyQuaternion(_quat).normalize();
    isl.t1.applyQuaternion(_quat);
    isl.t1.addScaledVector(isl.normal, -isl.t1.dot(isl.normal)).normalize();
    isl.t2.crossVectors(isl.t1, isl.normal).normalize();
    isl.center.copy(isl.normal).multiplyScalar(isl.surfaceR);
  }

  /** Find nearest land body to `unitNormal`, writing result into `out`. */
  const _nearOut = { land: null, angle: Infinity, margin: Infinity };
  function nearestLandTo(unitNormal) {
    let best = null, bestAngle = Infinity, bestMargin = Infinity;
    for (let i = 0; i < landBounds.length; i++) {
      const l = landBounds[i];
      const dot = clamp(unitNormal.dot(l.dir), -1, 1);
      const ang = Math.acos(dot);
      const m = ang - l.angularRadius;
      if (m < bestMargin) { best = l; bestAngle = ang; bestMargin = m; }
    }
    _nearOut.land = best;
    _nearOut.angle = bestAngle;
    _nearOut.margin = bestMargin;
    return _nearOut;
  }

  /** Update focusId when panning moves the gaze onto another island / continent region. */
  function updateFocusFromLand() {
    if (!landBounds.length) return;
    let bestId = null, bestMargin = Infinity, curMargin = Infinity;
    for (let i = 0; i < landBounds.length; i++) {
      const l = landBounds[i];
      if (l.isContinent || !l.id) continue;
      const ang = Math.acos(clamp(isl.normal.dot(l.dir), -1, 1));
      const m = ang - l.angularRadius;
      if (l.id === focusId) curMargin = m;
      if (m < bestMargin) { bestMargin = m; bestId = l.id; }
    }
    if (bestId && bestId !== focusId && (bestMargin < 0 || bestMargin < curMargin - 0.04)) {
      focusId = bestId;
    }
  }

  /** Pan the island-mode look-at point along the sphere surface by (deltaRight, deltaFwd) in world units. */
  function panSurface(deltaRight, deltaFwd, elastic = false) {
    if (mode !== "island") return false;
    computeTangentAxes();
    _move.copy(_right).multiplyScalar(deltaRight).addScaledVector(_fwd, deltaFwd);
    const arcLen = _move.length();
    if (arcLen < 1e-9) return false;
    _move.divideScalar(arcLen);
    let arcAngle = arcLen / Math.max(0.1, isl.surfaceR);

    if (elastic && landBounds.length) {
      const before = nearestLandTo(isl.normal);
      const allow = seaMarginRad();
      // Preview target normal to check if moving deeper into open ocean
      _axis.crossVectors(isl.normal, _move);
      if (_axis.lengthSq() >= 1e-12) {
        _axis.normalize();
        _quat.setFromAxisAngle(_axis, arcAngle);
        _tmp1.copy(isl.normal).applyQuaternion(_quat).normalize();
        const after = nearestLandTo(_tmp1);
        if (after.margin > allow && after.margin > before.margin) {
          const over = Math.max(0, before.margin - allow);
          const resist = clamp(1 - over / CAMERA_CONFIG.maxOvershootRad, 0.05, 1);
          arcAngle *= resist;
          const room = Math.max(0, allow + CAMERA_CONFIG.maxOvershootRad - before.margin);
          if (after.margin - before.margin > 1e-6) {
            const maxStep = (room / (after.margin - before.margin)) * arcAngle;
            if (maxStep < arcAngle) arcAngle = Math.max(0, maxStep);
          }
        }
      }
    }

    if (arcAngle < 1e-9) return false;
    transportNormal(_move, arcAngle);
    updateFocusFromLand();
    apply(islandPose());
    return true;
  }

  function stepPullback(dt) {
    if (mode !== "island" || anim || isPanningActive() || !landBounds.length) return false;
    const near = nearestLandTo(isl.normal);
    if (!near.land) return false;
    const allow = seaMarginRad();
    const excess = near.margin - allow;
    if (excess <= 1e-4) return false;

    const k = 1 - Math.exp(-CAMERA_CONFIG.pullbackRate * dt);
    const step = excess < 4e-4 ? excess : excess * k;
    _move.copy(near.land.dir).addScaledVector(isl.normal, -near.land.dir.dot(isl.normal));
    if (_move.lengthSq() < 1e-10) _move.copy(isl.t1);
    else _move.normalize();
    transportNormal(_move, step);
    // Damp pan inertia while springing back so it settles smoothly without oscillation
    const damp = Math.exp(-12 * dt);
    panVel.r *= damp;
    panVel.f *= damp;
    updateFocusFromLand();
    apply(islandPose());
    return true;
  }

  function stepFollow(dt) {
    if (freeCamera || !followGetter || mode !== "island" || anim || isPanningActive()) return false;
    const ok = followGetter(_followPos);
    if (!ok) return false;
    const len = _followPos.length();
    if (len < 1e-6) return false;
    _tmp1.copy(_followPos).divideScalar(len);
    const ang = Math.acos(clamp(isl.normal.dot(_tmp1), -1, 1));
    const rDiff = len - isl.surfaceR;
    if (ang < 1e-4 && Math.abs(rDiff) < 1e-4) return false;
    const k = 1 - Math.exp(-CAMERA_CONFIG.followRate * dt);
    if (ang >= 1e-4) {
      _move.copy(_tmp1).addScaledVector(isl.normal, -_tmp1.dot(isl.normal));
      if (_move.lengthSq() >= 1e-10) {
        _move.normalize();
        transportNormal(_move, ang * k);
      }
    }
    isl.surfaceR += rDiff * k;
    isl.center.copy(isl.normal).multiplyScalar(isl.surfaceR);
    updateFocusFromLand();
    apply(islandPose());
    return true;
  }

  // ---- public moves ----
  function setIsland(center, normal, r, opts = {}) {
    const { dist, pitch, yaw } = opts;
    const cLen = center.length();
    isl.surfaceR = Math.max(R + 0.005, cLen > 1e-6 ? cLen : R + 0.026);
    if (cLen > 1e-6) isl.normal.copy(center).divideScalar(cLen);
    else isl.normal.copy(normal).normalize();
    isl.center.copy(isl.normal).multiplyScalar(isl.surfaceR);

    // tangent basis: keep the current screen "up" direction where possible so the flight does not roll;
    // always keep right-handed convention (t1 × normal = t2) so orbit and Q/E match in every case
    _tmp1.copy(camera.up).addScaledVector(isl.normal, -camera.up.dot(isl.normal));
    if (_tmp1.lengthSq() < 1e-4) _tmp1.set(1, 0, 0).addScaledVector(isl.normal, -isl.normal.x);
    if (_tmp1.lengthSq() < 1e-4) _tmp1.set(0, 0, 1).addScaledVector(isl.normal, -isl.normal.z);
    isl.t2.copy(_tmp1.normalize()).negate(); // camera sits opposite to screen-up → looks "north"
    isl.t1.crossVectors(isl.normal, isl.t2).normalize();
    isl.yaw = yaw ?? Math.PI / 2;
    if (opts.fromDir) {
      // an explicit side to look from (e.g. in front of a person)
      _tmp2.copy(opts.fromDir).addScaledVector(isl.normal, -opts.fromDir.dot(isl.normal));
      if (_tmp2.lengthSq() > 1e-6) {
        isl.t1.copy(_tmp2.normalize());
        isl.t2.crossVectors(isl.t1, isl.normal).normalize();
        isl.yaw = 0;
      }
    }
    isl.pitch = clamp(pitch ?? MathUtils.degToRad(48), CAMERA_CONFIG.minPitchRad, CAMERA_CONFIG.maxPitchRad);
    const vfov = MathUtils.degToRad(camera.fov);
    const fit = (2 * r) / (Math.tan(vfov / 2) * 2 * 0.5 * Math.min(1, camera.aspect));
    // (at most 1.25 from the island whatever the planet's size — a bigger planet (M3b §12) does not push
    // the island view out — and well inside the blue sky on a small one)
    isl.dist = dist ?? clamp(fit, 0.32, 1.25 * Math.min(1, R));
    isl.targetDist = isl.dist;
    isl.maxDist = islandExitDistance();
  }

  function toIsland(id, center, normal, r, opts = {}) {
    setIsland(center, normal, r, opts);
    mode = "island";
    focusId = id;
    followGetter = null;
    flyTo(islandPose(), opts.ms ?? 850);
  }

  /** Overview with `worldDir` (a point on the planet) brought to the front, slightly below centre. */
  function turnTo(worldDir, { ms = 800 } = {}) {
    _tmp1.copy(worldDir).normalize();
    _tmp2.copy(mode === "overview" ? ov.up : camera.up);
    _tmp2.addScaledVector(_tmp1, -_tmp2.dot(_tmp1));
    if (_tmp2.lengthSq() < 1e-4) _tmp2.set(0, 1, 0).addScaledVector(_tmp1, -_tmp1.y);
    if (_tmp2.lengthSq() < 1e-4) _tmp2.set(1, 0, 0).addScaledVector(_tmp1, -_tmp1.x);
    _tmp2.normalize();
    ov.dir.copy(_tmp1).multiplyScalar(Math.cos(TILT)).addScaledVector(_tmp2, Math.sin(TILT)).normalize();
    ov.up.copy(_tmp2).addScaledVector(ov.dir, -_tmp2.dot(ov.dir)).normalize();
    ov.dist = overviewDistance();
    ov.targetDist = ov.dist;
    mode = "overview";
    focusId = null;
    followGetter = null;
    clearKeys();
    flyTo(overviewPose(), ms);
  }

  function toOverview({ ms = 800 } = {}) {
    followGetter = null;
    clearKeys();
    if (mode === "island") { turnTo(isl.center, { ms }); return; }
    ov.dist = overviewDistance();
    ov.targetDist = ov.dist;
    flyTo(overviewPose(), ms);
  }

  // ---- input ----
  function rotate(dx, dy) {
    if (mode === "overview") {
      const k = (2.4 / Math.max(1, height)) * clamp((ov.dist - R) / (3 * R), 0.25, 1.2);
      _right.crossVectors(ov.up, ov.dir).normalize();
      ov.dir.applyAxisAngle(ov.up, -dx * k);
      ov.dir.applyAxisAngle(_right, -dy * k);
      ov.up.applyAxisAngle(_right, -dy * k);
      ov.dir.normalize();
      ov.up.addScaledVector(ov.dir, -ov.up.dot(ov.dir)).normalize();
      apply(overviewPose());
    } else {
      const k = 3 / Math.max(1, height);
      isl.yaw -= dx * k;
      isl.pitch = clamp(isl.pitch + dy * k, CAMERA_CONFIG.minPitchRad, CAMERA_CONFIG.maxPitchRad);
      apply(islandPose());
    }
  }

  function panPixels(dx, dy) {
    const vfov = MathUtils.degToRad(camera.fov);
    const scale = (2 * isl.dist * Math.tan(vfov * 0.5)) / Math.max(1, height);
    return { dr: -dx * scale, df: dy * scale };
  }

  function zoomByFactor(factor) {
    anim = null;
    if (mode === "overview") {
      ov.targetDist = clamp(ov.targetDist * factor, R * 1.55, R * 7.5);
    } else {
      isl.maxDist = islandExitDistance();
      const next = isl.targetDist * factor;
      if (next > isl.maxDist && factor > 1) {
        toOverview();
        return;
      }
      isl.targetDist = clamp(next, CAMERA_CONFIG.minIslandDist, isl.maxDist);
    }
  }

  let downAt = null;
  let lastMove = 0;

  const onMouseDown = (e) => {
    // Prevent Windows browser middle-click autoscroll icon while panning in island mode
    if (e.button === 1 && mode === "island") e.preventDefault();
  };

  const onPointerDown = (e) => {
    if (drag) return;
    const isLeft = e.button === 0;
    const isPanBtn = (e.button === 1 || e.button === 2) && mode === "island";
    if (!isLeft && !isPanBtn) return;

    if (isPanBtn) {
      if (e.button === 1) e.preventDefault();
      dom.setPointerCapture?.(e.pointerId);
      downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      drag = { kind: "pan", button: e.button, x: e.clientX, y: e.clientY, moved: 0 };
      anim = null;
      vel.x = vel.y = 0;
      panVel.r = panVel.f = 0;
      return;
    }

    const r = dom.getBoundingClientRect();
    const lx = e.clientX - r.left, ly = e.clientY - r.top;
    if (onDragStart?.(lx, ly)) {
      dom.setPointerCapture?.(e.pointerId);
      downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      drag = { kind: "custom", button: 0, x: e.clientX, y: e.clientY, moved: 0 };
      anim = null;
      clearMotion();
      return;
    }
    dom.setPointerCapture?.(e.pointerId);
    downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
    drag = { kind: "orbit", button: 0, x: e.clientX, y: e.clientY, moved: 0 };
    anim = null;
    vel.x = vel.y = 0;
  };

  const onPointerMove = (e) => {
    if (!drag) {
      const r = dom.getBoundingClientRect();
      onHover?.(e.clientX - r.left, e.clientY - r.top);
      return;
    }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.moved += Math.abs(dx) + Math.abs(dy);

    if (drag.kind === "custom") {
      if (drag.moved >= 4) {
        const r = dom.getBoundingClientRect();
        onDragMove?.(e.clientX - r.left, e.clientY - r.top);
      }
      return;
    }

    if (drag.kind === "pan") {
      if (drag.moved < CAMERA_CONFIG.panDragThresholdPx) return;
      if (drag.button === 2) rightDraggedAt = performance.now();
      followGetter = null;
      const now = performance.now();
      const dtSec = Math.max(0.004, (now - (lastMove || now - 16)) / 1000);
      lastMove = now;
      const { dr, df } = panPixels(dx, dy);
      panVel.r = panVel.r * 0.4 + (dr / dtSec) * 0.6;
      panVel.f = panVel.f * 0.4 + (df / dtSec) * 0.6;
      panSurface(dr, df, true);
      return;
    }

    if (drag.moved < 4) return;
    const now = performance.now();
    const dt = Math.max(1, now - (lastMove || now - 16));
    lastMove = now;
    vel.x = (dx / dt) * 16;
    vel.y = (dy / dt) * 16;
    rotate(dx, dy);
  };

  const onPointerEnd = (e) => {
    if (!drag) return;
    const cur = drag;
    drag = null;
    dom.releasePointerCapture?.(e.pointerId);
    const r = dom.getBoundingClientRect();
    if (cur.kind === "custom") {
      onDragEnd?.(e.clientX - r.left, e.clientY - r.top);
      if (cur.moved < 5 && downAt) onClick?.(e.clientX - r.left, e.clientY - r.top);
      clearMotion();
      downAt = null;
      return;
    }
    if (cur.kind === "pan") {
      if (cur.button === 2 && cur.moved >= CAMERA_CONFIG.panDragThresholdPx) {
        rightDraggedAt = performance.now();
      }
      if (cur.moved < CAMERA_CONFIG.panDragThresholdPx || performance.now() - lastMove > 80) {
        panVel.r = panVel.f = 0;
      }
      downAt = null;
      return;
    }
    if (cur.moved < 5 && downAt) {
      onClick?.(e.clientX - r.left, e.clientY - r.top);
      vel.x = vel.y = 0;
    } else if (performance.now() - lastMove > 80) {
      vel.x = vel.y = 0; // held still before letting go
    }
    downAt = null;
  };

  const onContextMenu = (e) => {
    const activeRightPan = drag?.kind === "pan" && drag.button === 2 && drag.moved >= CAMERA_CONFIG.panDragThresholdPx;
    if (activeRightPan || (rightDraggedAt && performance.now() - rightDraggedAt < 300)) {
      rightDraggedAt = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const onDoubleClickDom = (e) => {
    const r = dom.getBoundingClientRect();
    onDoubleClick?.(e.clientX - r.left, e.clientY - r.top);
  };

  const onWheel = (e) => {
    e.preventDefault();
    const f = Math.exp(clamp(e.deltaY, -120, 120) * 0.0014);
    zoomByFactor(f);
  };

  dom.addEventListener("mousedown", onMouseDown);
  dom.addEventListener("pointerdown", onPointerDown);
  dom.addEventListener("pointermove", onPointerMove);
  dom.addEventListener("pointerup", onPointerEnd);
  dom.addEventListener("pointercancel", onPointerEnd);
  dom.addEventListener("contextmenu", onContextMenu);
  dom.addEventListener("dblclick", onDoubleClickDom);
  dom.addEventListener("wheel", onWheel, { passive: false });

  function setKey(control, down) {
    if (!(control in keysDown)) return false;
    const next = Boolean(down);
    if (keysDown[control] === next) return false;
    keysDown[control] = next;
    if (next && mode === "island") {
      anim = null;
      if (control.startsWith("pan-")) followGetter = null;
    }
    return true;
  }

  function clearKeys() {
    for (const k in keysDown) keysDown[k] = false;
  }

  function stepKeyboard(dt) {
    if (mode !== "island") {
      keyVel.r = keyVel.f = keyVel.yaw = keyVel.pitch = 0;
      return false;
    }
    const panInputR = (keysDown["pan-right"] ? 1 : 0) - (keysDown["pan-left"] ? 1 : 0);
    const panInputF = (keysDown["pan-forward"] ? 1 : 0) - (keysDown["pan-back"] ? 1 : 0);
    const yawInput = (keysDown["yaw-right"] ? 1 : 0) - (keysDown["yaw-left"] ? 1 : 0);
    const pitchInput = (keysDown["pitch-up"] ? 1 : 0) - (keysDown["pitch-down"] ? 1 : 0);

    const panSpeed = clamp(isl.dist * 0.95, 0.22, 2.8);
    let tr = panInputR, tf = panInputF;
    const norm = Math.hypot(tr, tf);
    if (norm > 1) { tr /= norm; tf /= norm; }
    tr *= panSpeed;
    tf *= panSpeed;
    const tyaw = yawInput * CAMERA_CONFIG.keyYawSpeed;
    const tpitch = pitchInput * CAMERA_CONFIG.keyPitchSpeed;

    const ak = 1 - Math.exp(-CAMERA_CONFIG.keyAccelRate * dt);
    const dk = 1 - Math.exp(-CAMERA_CONFIG.keyDecelRate * dt);
    keyVel.r += (tr - keyVel.r) * (panInputR ? ak : dk);
    keyVel.f += (tf - keyVel.f) * (panInputF ? ak : dk);
    keyVel.yaw += (tyaw - keyVel.yaw) * (yawInput ? ak : dk);
    keyVel.pitch += (tpitch - keyVel.pitch) * (pitchInput ? ak : dk);

    if (Math.abs(keyVel.r) < 1e-4 && !panInputR) keyVel.r = 0;
    if (Math.abs(keyVel.f) < 1e-4 && !panInputF) keyVel.f = 0;
    if (Math.abs(keyVel.yaw) < 1e-4 && !yawInput) keyVel.yaw = 0;
    if (Math.abs(keyVel.pitch) < 1e-4 && !pitchInput) keyVel.pitch = 0;

    let moved = false;
    if (keyVel.r !== 0 || keyVel.f !== 0) {
      if (panSurface(keyVel.r * dt, keyVel.f * dt, true)) moved = true;
    }
    if (keyVel.yaw !== 0 || keyVel.pitch !== 0) {
      isl.yaw += keyVel.yaw * dt;
      isl.pitch = clamp(isl.pitch + keyVel.pitch * dt, CAMERA_CONFIG.minPitchRad, CAMERA_CONFIG.maxPitchRad);
      apply(islandPose());
      moved = true;
    }
    return moved || hasAnyKeys();
  }

  function stepZoom(dt) {
    const k = 1 - Math.exp(-CAMERA_CONFIG.zoomSmoothRate * dt);
    if (mode === "overview") {
      const d = ov.targetDist - ov.dist;
      if (Math.abs(d) < 1e-4) {
        if (d === 0) return false;
        ov.dist = ov.targetDist;
      } else {
        ov.dist += d * k;
      }
      apply(overviewPose());
      return true;
    }
    const d = isl.targetDist - isl.dist;
    if (Math.abs(d) < 1e-4) {
      if (d === 0) return false;
      isl.dist = isl.targetDist;
    } else {
      isl.dist += d * k;
    }
    apply(islandPose());
    return true;
  }

  return {
    get mode() { return mode; },
    get focusId() { return focusId; },
    get distance() { return mode === "overview" ? ov.dist : isl.dist; },
    get targetDistance() { return mode === "overview" ? ov.targetDist : isl.targetDist; },
    get pitch() { return isl.pitch; },
    get yaw() { return isl.yaw; },
    get freeCamera() { return freeCamera; },
    get following() { return Boolean(!freeCamera && followGetter); },
    get surfaceRadius() { return isl.surfaceR; },
    target: () => currentTarget,
    islandExitDistance,
    seaMarginRad,
    setFreeCamera(on) {
      freeCamera = Boolean(on);
      if (freeCamera) followGetter = null;
      return freeCamera;
    },
    setFollow(getter) {
      if (freeCamera || typeof getter !== "function") {
        followGetter = null;
        return false;
      }
      followGetter = getter;
      return true;
    },
    setLandBounds(list) {
      landBounds = Array.isArray(list) ? list : [];
    },
    setKey,
    clearKeys,
    panSurface(dr, df, opts = {}) { return panSurface(dr, df, Boolean(opts.elastic)); },
    orbitBy(dx, dy) { anim = null; rotate(dx, dy); },
    zoomBy(factor) { zoomByFactor(factor); },
    consumeRightDrag() {
      if (rightDraggedAt && performance.now() - rightDraggedAt < 300) {
        rightDraggedAt = 0;
        return true;
      }
      return false;
    },
    resize(w, h) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      isl.maxDist = islandExitDistance();
      if (mode === "overview" && !anim) {
        ov.dist = clamp(overviewDistance(), R * 1.55, R * 7.5);
        ov.targetDist = ov.dist;
        apply(overviewPose());
      }
    },
    init() {
      ov.dist = overviewDistance();
      ov.targetDist = ov.dist;
      apply(overviewPose());
    },
    update(now) {
      const dt = lastUpdateNow ? clamp((now - lastUpdateNow) / 1000, 0.001, 0.05) : 1 / 60;
      lastUpdateNow = now;
      if (anim) { stepAnim(now); return true; }
      let moved = false;
      if (stepZoom(dt)) moved = true;
      if (stepKeyboard(dt)) moved = true;
      if (!drag && (Math.abs(vel.x) > 0.05 || Math.abs(vel.y) > 0.05)) {
        const stepScale = dt * 60;
        rotate(vel.x * stepScale, vel.y * stepScale);
        const decay = Math.exp(-CAMERA_CONFIG.orbitDecayRate * dt);
        vel.x *= decay;
        vel.y *= decay;
        if (Math.abs(vel.x) <= 0.05) vel.x = 0;
        if (Math.abs(vel.y) <= 0.05) vel.y = 0;
        moved = true;
      }
      if (!drag && mode === "island" && (Math.abs(panVel.r) > 1e-3 || Math.abs(panVel.f) > 1e-3)) {
        panSurface(panVel.r * dt, panVel.f * dt, true);
        const decay = Math.exp(-CAMERA_CONFIG.panDecayRate * dt);
        panVel.r *= decay;
        panVel.f *= decay;
        if (Math.abs(panVel.r) <= 1e-3) panVel.r = 0;
        if (Math.abs(panVel.f) <= 1e-3) panVel.f = 0;
        moved = true;
      }
      if (stepPullback(dt)) moved = true;
      if (stepFollow(dt)) moved = true;
      return moved || Boolean(drag);
    },
    busy: () => Boolean(
      anim || drag || hasAnyKeys()
      || Math.abs(vel.x) > 0.05 || Math.abs(vel.y) > 0.05
      || Math.abs(panVel.r) > 1e-3 || Math.abs(panVel.f) > 1e-3
      || Math.abs(keyVel.r) > 1e-4 || Math.abs(keyVel.f) > 1e-4
      || Math.abs(keyVel.yaw) > 1e-4 || Math.abs(keyVel.pitch) > 1e-4
      || Math.abs((mode === "overview" ? ov.targetDist - ov.dist : isl.targetDist - isl.dist)) > 1e-4
    ),
    turnTo, toIsland, toOverview, overviewDistance,
    /** The planet grew (or shrank): keep the overview framing it and preserve island surface height. */
    setPlanet(r) {
      const oldR = R;
      const k = r / oldR;
      R = r;
      isl.maxDist = islandExitDistance();
      if (mode === "overview") {
        ov.dist *= k;
        ov.targetDist *= k;
        if (!anim) apply(overviewPose());
      } else {
        const h = Math.max(0.005, isl.surfaceR - oldR);
        isl.surfaceR = r + h;
        isl.center.copy(isl.normal).multiplyScalar(isl.surfaceR);
        if (!anim) apply(islandPose());
      }
    },
    dispose() {
      dom.removeEventListener("mousedown", onMouseDown);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerEnd);
      dom.removeEventListener("pointercancel", onPointerEnd);
      dom.removeEventListener("contextmenu", onContextMenu);
      dom.removeEventListener("dblclick", onDoubleClickDom);
      dom.removeEventListener("wheel", onWheel);
    },
  };
}

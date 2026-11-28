/**
 * Things in the world that move every frame (docs/M3b-world.md §4.1, §3.2), M3b phase 2:
 *
 *   movers    windmill sails, tower gears, balloons, airships (+ propellers), sailboats: one instanced
 *             mesh per kind of part (toon, outline, glass), posed from each island's frame every frame
 *   weather   cherry petals, autumn leaves or snow drifting down round the camera's island
 *   levelUp   the 「建成」 moment: scaffolds rise round what the new level brings, the island is
 *             swapped in under them, they drop away, confetti, a golden ring runs out over the island
 *
 * Nothing here moves the camera.
 */
import {
  BoxGeometry, BufferAttribute, Color, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, RingGeometry,
  ShaderMaterial, Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeKit } from "./kit.js";
import { MOVER_PARTS } from "./extras.js";
import { MAT, mk } from "./geo.js";
import { mulberry32 } from "./util.js";
import { sagAt, tiltAt } from "./bend.js";

const UP = new Vector3(0, 1, 0);

/** Merge a kit's output into { toon, hull, glass } geometries (toon with aLocal for the world shader). */
function kitGeos(build) {
  const out = { toon: [], hull: [], lines: null, glass: [] };
  const kit = makeKit(out);
  build(kit);
  kit.flush();
  const merge = (l) => (l.length ? (l.length === 1 ? l[0] : mergeGeometries(l, false)) : null);
  const toon = merge(out.toon), hull = merge(out.hull), glass = merge(out.glass);
  if (toon) {
    const p = toon.attributes.position, loc = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { loc[i * 3] = p.getX(i); loc[i * 3 + 1] = p.getY(i) + 0.05; loc[i * 3 + 2] = p.getZ(i); }
    toon.setAttribute("aLocal", new BufferAttribute(loc, 3));
  }
  return { toon, hull, glass };
}

// ---------------------------------------------------------------- movers

export function createMovers(scene, { toonMat, outlineMat, glassMat }) {
  const kinds = new Map(); // type → { geos, meshes: { toon, hull, glass }, cap }
  let sKey = null;
  let list = []; // [{ type, island (entry), local: { x, y, z, yaw }, speed, phase, anim, r, low }]
  function ensure(type, S, cap) {
    let k = kinds.get(type);
    if (k && k.cap >= cap) return k;
    if (k) for (const m of Object.values(k.meshes)) if (m) { scene.remove(m); m.dispose(); }
    const geos = k?.geos ?? kitGeos((kit) => MOVER_PARTS[type](kit, S));
    const cap2 = Math.max(8, cap * 2);
    const mk2 = (g, mat, opt = {}) => {
      if (!g) return null;
      const m = new InstancedMesh(g, mat, cap2);
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = !!opt.cast;
      m.receiveShadow = !!opt.receive;
      m.name = `mover-${type}`;
      scene.add(m);
      return m;
    };
    k = { geos, cap: cap2, meshes: { toon: mk2(geos.toon, toonMat, { cast: true, receive: true }), hull: mk2(geos.hull, outlineMat), glass: mk2(geos.glass, glassMat) } };
    kinds.set(type, k);
    return k;
  }
  function reset() {
    for (const k of kinds.values()) {
      for (const m of Object.values(k.meshes)) if (m) { scene.remove(m); m.dispose(); }
      for (const g of Object.values(k.geos)) g?.dispose();
    }
    kinds.clear();
  }
  const m4 = new Matrix4(), base = new Matrix4(), q = new Quaternion(), q2 = new Quaternion(), qt = new Quaternion(), v = new Vector3(), s1 = new Vector3(1, 1, 1);
  const AX_Z = new Vector3(0, 0, 1), AX_X = new Vector3(1, 0, 0);
  return {
    /** entries: [{ entry (an installed island), m (a built mover) }]; S: the size table (parts are made for it) */
    set(entries, S) {
      if (sKey !== S.person) { reset(); sKey = S.person; }
      list = entries;
      const count = new Map();
      for (const it of entries) { count.set(it.m.type, (count.get(it.m.type) ?? 0) + 1); if (it.m.type === "airship") count.set("propeller", (count.get("propeller") ?? 0) + 1); }
      for (const [type, n] of count) ensure(type, S, n);
    },
    /** pose everything for time t; visible(entry, mover) → show it this frame */
    update(t, visible) {
      const n = new Map();
      const put = (type, matrix) => {
        const k = kinds.get(type);
        if (!k) return;
        const i = n.get(type) ?? 0;
        if (i >= k.cap) return;
        for (const m of Object.values(k.meshes)) if (m) m.setMatrixAt(i, matrix);
        n.set(type, i + 1);
      };
      for (const { entry: e, m } of list) {
        if (!visible(e, m)) continue;
        const ph = m.phase ?? 0;
        if (m.anim === "orbit") {
          // round the island at height m.y, nose along the way, rising and dipping a little
          const a = t * m.speed + ph;
          // (over the bent island: as high above the ground under it as above the island's centre)
          const ox = Math.cos(a) * m.r, oz = Math.sin(a) * m.r;
          v.set(ox, m.y - sagAt(e.R, ox, oz) + Math.sin(t * 0.5 + ph) * 0.004, oz);
          q.copy(tiltAt(e.R, ox, oz, qt)).multiply(q2.setFromAxisAngle(UP, -a));
          q2.setFromAxisAngle(AX_Z, Math.sin(t * 0.4 + ph) * 0.05);
          q.multiply(q2);
          base.compose(v, q, s1);
          m4.multiplyMatrices(e.matrix, base);
          put(m.type, m4);
          // the propeller at the tail, spinning
          const L = sKey * 2.1;
          q2.setFromAxisAngle(AX_Z, t * 14);
          const pm = new Matrix4().compose(new Vector3(0, -sKey * 0.42 - 0.004, -L * 0.16 - 0.0068), q2, s1);
          put("propeller", m4.clone().multiply(pm));
          continue;
        }
        if (m.anim === "belt") {
          // a crate on a conveyor: from one machine to the other, then round again (inside the machines)
          const f = (t * (m.speed ?? 0.1) + ph) % 1;
          v.set(m.x + (m.x1 - m.x) * f, m.y + (m.y1 - m.y) * f, m.z + (m.z1 - m.z) * f);
          if (m.tilt) q.fromArray(m.tilt).multiply(q2.setFromAxisAngle(UP, m.yaw ?? 0)); else q.setFromAxisAngle(UP, m.yaw ?? 0);
          base.compose(v, q, s1);
          m4.multiplyMatrices(e.matrix, base);
          put(m.type, m4);
          continue;
        }
        v.set(m.x, m.y, m.z);
        // (built already bent onto the planet; m.tilt: the tilt of the object it belongs to)
        if (m.tilt) q.fromArray(m.tilt).multiply(q2.setFromAxisAngle(UP, m.yaw ?? 0));
        else q.setFromAxisAngle(UP, m.yaw ?? 0);
        if (m.anim === "float") {
          v.y += Math.sin(t * 0.55 + ph) * 0.005;
          v.x += Math.sin(t * 0.21 + ph) * 0.003;
          q2.setFromAxisAngle(AX_Z, Math.sin(t * 0.7 + ph) * 0.035);
          q.multiply(q2);
        } else if (m.anim === "bob") {
          v.y += Math.sin(t * 1.3 + ph) * 0.0012;
          q2.setFromAxisAngle(AX_Z, Math.sin(t * 1.1 + ph) * 0.09);
          q.multiply(q2);
          q2.setFromAxisAngle(AX_X, Math.sin(t * 0.8 + ph) * 0.05);
          q.multiply(q2);
        } else {
          // turning parts (sails, gears) about their own Z
          q2.setFromAxisAngle(AX_Z, t * (m.speed ?? 0.5) + ph);
          q.multiply(q2);
        }
        base.compose(v, q, s1);
        m4.multiplyMatrices(e.matrix, base);
        put(m.type, m4);
      }
      let shown = 0;
      for (const [type, k] of kinds) {
        const c = n.get(type) ?? 0;
        shown += c;
        for (const m of Object.values(k.meshes)) if (m) { m.count = c; m.instanceMatrix.needsUpdate = true; }
      }
      return shown;
    },
    count: () => list.length,
    stats() { let tris = 0; for (const k of kinds.values()) { const g = k.geos.toon; if (g) tris += (k.meshes.toon?.count ?? 0) * (g.index ? g.index.count : g.attributes.position.count) / 3; } return { movers: list.length, triangles: Math.round(tris) }; },
    dispose() { reset(); list = []; },
  };
}

// ---------------------------------------------------------------- weather

const WEATHER = {
  sakura: { cols: [0xffd6e6, 0xffc2d8, 0xfff4f8, 0xf7a8c4], size: 0.0034, fall: 0.012, sway: 0.01, spin: 2.2 },
  autumn: { cols: [0xe2662b, 0xd9482b, 0xf2a93b, 0xc8452f], size: 0.004, fall: 0.016, sway: 0.012, spin: 2.8 },
  snow: { cols: [0xffffff, 0xf2f7ff, 0xe8f0ff], size: 0.0026, fall: 0.01, sway: 0.006, spin: 0.6 },
};

export function createWeather(scene, uLight) {
  const N = 140;
  const geo = new PlaneGeometry(1, 0.62);
  const mat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uLight },
    vertexShader: "varying vec3 vC; void main(){ vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uLight; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * (0.35 + 0.75 * uLight), 1.0);\n#include <colorspace_fragment>\n}",
  });
  const mesh = new InstancedMesh(geo, mat, N);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.setColorAt(0, new Color(1, 1, 1));
  scene.add(mesh);
  const rnd = mulberry32(4242);
  const seeds = Array.from({ length: N }, () => [rnd(), rnd(), rnd(), rnd(), rnd()]);
  const m4 = new Matrix4(), q = new Quaternion(), q2 = new Quaternion(), v = new Vector3(), s = new Vector3(), c = new Color();
  let kind = null;
  // M3b §12: low mist over 江南 and 高原 islands — soft round puffs facing the camera, drifting slowly
  const MN = 22;
  const mistGeo = new PlaneGeometry(1, 0.55);
  const mistMat = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uLight, uA: { value: 0.3 } },
    vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 uLight; uniform float uA; varying vec2 vU; void main(){ vec2 d = (vU - 0.5) * vec2(2.0, 2.0); float r = dot(d, d); float a = (1.0 - smoothstep(0.15, 1.0, r)) * uA; gl_FragColor = vec4(mix(vec3(0.55, 0.62, 0.78), vec3(0.96, 0.97, 1.0), clamp(uLight.g, 0.0, 1.0)), a);\n#include <colorspace_fragment>\n}",
  });
  const mist = new InstancedMesh(mistGeo, mistMat, MN);
  mist.count = 0;
  mist.frustumCulled = false;
  mist.renderOrder = 5;
  scene.add(mist);
  const mseeds = Array.from({ length: MN }, () => [rnd(), rnd(), rnd(), rnd()]);
  const MIST = { jiangnan: 0.26, highland: 0.2 };
  function updateMist(t, { biome, matrix, quat, camQuat, span, k, R }) {
    const A = biome ? MIST[biome] : null;
    if (!A || !camQuat || k <= 0.01) { mist.count = 0; return; }
    mistMat.uniforms.uA.value = A * Math.min(1, k);
    for (let i = 0; i < MN; i++) {
      const [a, b, h, sp] = mseeds[i];
      const ang = a * Math.PI * 2, rr = Math.sqrt(b) * span * 1.15;
      let x = Math.cos(ang) * rr + Math.sin(t * 0.05 + sp * 6) * 0.02, z = Math.sin(ang) * rr + Math.cos(t * 0.04 + sp * 5) * 0.02;
      const sag = R > 0 && Number.isFinite(R) ? R - Math.sqrt(Math.max(0, R * R - x * x - z * z)) : 0;
      v.set(x, 0.03 + h * 0.018 - sag, z).applyMatrix4(matrix);
      const sz = 0.06 + sp * 0.05;
      s.set(sz, sz, sz);
      m4.compose(v, camQuat, s);
      mist.setMatrixAt(i, m4);
    }
    mist.count = MN;
    mist.instanceMatrix.needsUpdate = true;
    void quat;
  }
  return {
    /** what falls (null: nothing), in a box round island-local `centre` (between the island and the camera) */
    update(t, { biome, matrix, quat, span = 0.35, height = 0.22, k = 1, centre = null, mistBiome = null, camQuat = null, R = Infinity }) {
      updateMist(t, { biome: mistBiome, matrix, quat, camQuat, span, k, R });
      const W = biome ? WEATHER[biome] : null;
      if (!W || k <= 0.01) { mesh.count = 0; return; }
      if (kind !== biome) {
        kind = biome;
        for (let i = 0; i < N; i++) mesh.setColorAt(i, c.set(W.cols[i % W.cols.length]));
        mesh.instanceColor.needsUpdate = true;
      }
      const n = Math.round(N * Math.min(1, k));
      for (let i = 0; i < n; i++) {
        const [a, b, h0, sp, ph] = seeds[i];
        const fall = W.fall * (0.7 + 0.6 * sp);
        const y = height - ((t * fall + h0 * height) % height);
        v.set((a - 0.5) * span * 2 + Math.sin(t * 0.9 + ph * 6) * W.sway + (centre?.x ?? 0), y + 0.01 + (centre?.y ?? 0), (b - 0.5) * span * 2 + Math.cos(t * 0.7 + ph * 6) * W.sway + (centre?.z ?? 0));
        v.applyMatrix4(matrix);
        q.copy(quat);
        q2.setFromAxisAngle(UP, t * W.spin * (0.5 + sp) + ph * 6);
        q.multiply(q2);
        q2.setFromAxisAngle(new Vector3(1, 0, 0), Math.sin(t * W.spin + ph * 9) * 1.2);
        q.multiply(q2);
        const sz = W.size * (0.75 + 0.5 * ph) * Math.min(1, y / 0.03, (height - y) / 0.03);
        s.set(sz, sz, sz);
        m4.compose(v, q, s);
        mesh.setMatrixAt(i, m4);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
    get active() { return mesh.count > 0 || mist.count > 0; },
    dispose() { scene.remove(mesh, mist); geo.dispose(); mat.dispose(); mistGeo.dispose(); mistMat.dispose(); },
  };
}

// ---------------------------------------------------------------- the level-up moment

/** A scaffold frame in a unit box (x, z ∈ [-0.5, 0.5], y ∈ [0, 1]): poles, three plank decks, braces. */
function scaffoldGeo() {
  const parts = [];
  const pole = 0xc9d0dc, plank = 0xe2b77c, brace = 0x9aa3b4;
  const box = (w, h, d, x, y, z, col, rz = 0, rx = 0) => {
    const g = new BoxGeometry(w, h, d);
    if (rz) g.rotateZ(rz);
    if (rx) g.rotateX(rx);
    g.translate(x, y, z);
    parts.push(mk(g, col, MAT.wood, (px, py, pz) => [px + pz, py]));
  };
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) box(0.035, 1, 0.035, sx, 0.5, sz, pole);
  for (const y of [0.33, 0.66, 0.98]) {
    for (const sz of [-0.5, 0.5]) box(1.02, 0.03, 0.09, 0, y, sz, plank);
    for (const sx of [-0.5, 0.5]) box(0.09, 0.03, 1.02, sx, y, 0, plank);
  }
  for (const sz of [-0.5, 0.5]) box(0.02, 0.55, 0.02, 0, 0.17, sz, brace, 1.1);
  for (const sx of [-0.5, 0.5]) box(0.02, 0.55, 0.02, sx, 0.5, 0, brace, 0, 1.1);
  const g = mergeGeometries(parts, false);
  const p = g.attributes.position, loc = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { loc[i * 3] = p.getX(i); loc[i * 3 + 1] = 0.05; loc[i * 3 + 2] = p.getZ(i); }
  g.setAttribute("aLocal", new BufferAttribute(loc, 3));
  return g;
}

export function createLevelUp(scene, { toonMat, sky }) {
  const geo = scaffoldGeo();
  const mesh = new InstancedMesh(geo, toonMat, 24);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  scene.add(mesh);
  const ringMat = new MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide });
  const ringGeo = new RingGeometry(0.9, 1, 64);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new Mesh(ringGeo, ringMat);
  ring.visible = false;
  ring.renderOrder = 3;
  scene.add(ring);
  /** [{ e (entry), targets: [{ x, z, w, d, h, yaw }], t0 (s), swapAt (s), swapped, burst }] */
  let shows = [];
  const m4 = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3();
  const RISE0 = 0.55, HOLD0 = 0.35, DROP0 = 0.6;
  let slow = 1, RISE = RISE0, HOLD = HOLD0, DROP = DROP0;
  return {
    get RISE_MS() { return (RISE + 0.1) * 1000; },
    /** dev: play it k times slower (to look at it frame by frame) */
    set slow(k) { slow = Math.max(1, k || 1); RISE = RISE0 * slow; HOLD = HOLD0 * slow; DROP = DROP0 * slow; },
    get slow() { return slow; },
    /** where the show is: null, "rise", "up", "drop" */
    phase(t) {
      const sh = shows[shows.length - 1];
      if (!sh) return null;
      if (!sh.swapped) return t - sh.t0 < RISE ? "rise" : "up";
      return t - sh.tSwap < HOLD ? "up" : t - sh.tSwap < HOLD + DROP ? "drop" : "ring";
    },
    /** start: scaffolds rise round `targets` (island-local) on the island with this entry frame */
    start(frame, targets, t, groundY) { shows.push({ frame, targets: targets.slice(0, 24), t0: t, groundY, swapped: false }); },
    /** the new island is in: confetti, then the scaffolds drop away */
    swapped(frame, t) {
      for (const sh of shows) {
        if (sh.frame.id !== frame.id) continue;
        sh.frame = frame;
        sh.swapped = true;
        sh.tSwap = Math.max(t, sh.t0 + RISE);
        const pts = sh.targets.slice(0, 4);
        for (const tg of pts) sky.burst(new Vector3(tg.x, sh.groundY - sagAt(frame.R, tg.x, tg.z) + tg.h * 0.9, tg.z).applyMatrix4(frame.matrix), frame.quat, t);
        if (!pts.length) sky.burst(new Vector3(0, sh.groundY + 0.03, 0).applyMatrix4(frame.matrix), frame.quat, t);
      }
    },
    update(t) {
      shows = shows.filter((sh) => !sh.swapped || t - sh.tSwap < HOLD + DROP + 1.4 * slow);
      let n = 0;
      let ringOn = false;
      for (const sh of shows) {
        const up = Math.min(1, (t - sh.t0) / RISE);
        const e1 = 1 - Math.pow(1 - up, 3);
        let k = e1, sink = 0;
        if (sh.swapped) {
          const d = (t - sh.tSwap - HOLD) / DROP;
          if (d > 0) { k = Math.max(0, 1 - d); sink = Math.min(1, d); }
          // the golden ring runs out over the island after the swap
          const rr = (t - sh.tSwap) / (1.4 * slow);
          if (rr >= 0 && rr <= 1 && !ringOn) {
            ringOn = true;
            ring.visible = true;
            ring.quaternion.copy(sh.frame.quat);
            ring.position.copy(new Vector3(0, sh.groundY + 0.002, 0).applyMatrix4(sh.frame.matrix));
            ring.scale.setScalar(0.04 + rr * (sh.frame.reach ?? 0.3) * 1.15);
            ringMat.opacity = 0.85 * (1 - rr);
          }
        }
        if (k <= 0.001) continue;
        for (const tg of sh.targets) {
          if (n >= 24) break;
          const R = sh.frame.R;
          v.set(tg.x, sh.groundY - sagAt(R, tg.x, tg.z) - sink * tg.h * 0.4, tg.z).applyMatrix4(sh.frame.matrix);
          q.copy(sh.frame.quat).multiply(tiltAt(R, tg.x, tg.z)).multiply(new Quaternion().setFromAxisAngle(UP, tg.yaw ?? 0));
          s.set(tg.w + 0.006, Math.max(0.001, tg.h * 1.08 * k), tg.d + 0.006);
          m4.compose(v, q, s);
          mesh.setMatrixAt(n++, m4);
        }
      }
      if (!ringOn) ring.visible = false;
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      return shows.length > 0;
    },
    get active() { return shows.length > 0; },
    dispose() { scene.remove(mesh, ring); geo.dispose(); ringGeo.dispose(); ringMat.dispose(); },
  };
}

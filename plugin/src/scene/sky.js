// The sky (a dome round the camera: blue sky and clouds near the surface, space from high up), the
// toon ocean and the islands' shore water, the atmosphere rim, the day/night palette, chimney smoke,
// confetti, window halos for the overview and a seagull. Style D (docs/M3b-world.md §1).
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, Points, PointsMaterial, Quaternion, ShaderMaterial,
  SphereGeometry, Vector3,
} from "three";
import { applyPalette, oceanMaterials, skyMaterial, worldUniforms } from "./toon.js";
import { createLookUniforms } from "./characters/materials.js";
import { clamp, lerp, mulberry32, smoothstep } from "./util.js";

// ---------- day / night ----------

/** 0 = night, 1 = full day; warm peaks at dawn and dusk. */
export function dayFactors(hour) {
  const h = ((hour % 24) + 24) % 24;
  const day = smoothstep(5.6, 8, h) * (1 - smoothstep(17, 19.4, h));
  const warm = clamp(Math.max(1 - Math.abs(h - 7) / 1.4, 1 - Math.abs(h - 18.2) / 1.4), 0, 1);
  return { day, warm, night: 1 - day };
}

const C = (hex) => new Color(hex);
const PAL = {
  hemiSky: [C(0x6f86c9), C(0xd6e8ff)], hemiGround: [C(0x141a36), C(0x31415f)],
  sun: [C(0x9fb2ff), C(0xfff3dc)], warm: C(0xffb27a),
  bgInner: [C(0x10153a), C(0x1a2560)], bgOuter: [C(0x04060f), C(0x05081a)],
};
const tmpC = new Color();
const mix = (pair, t, out = tmpC) => out.copy(pair[0]).lerp(pair[1], t);

export function createSky(scene, W = worldUniforms(createLookUniforms())) {
  const time = W.uTime;

  // ---- the ocean: a sphere of the planet's radius, and the shore water round every island
  const oc = oceanMaterials(W, time);
  const ocean = new Mesh(new IcosahedronGeometry(1, 40), oc.ocean); // r170: 20·(d+1)² faces
  ocean.renderOrder = -10;
  ocean.name = "sea";
  scene.add(ocean);
  let shoreMesh = null;
  function setShore(geo) {
    if (shoreMesh) { scene.remove(shoreMesh); shoreMesh.geometry.dispose(); shoreMesh = null; }
    if (!geo) return;
    shoreMesh = new Mesh(geo, oc.shore);
    shoreMesh.renderOrder = -5;
    shoreMesh.name = "shore";
    shoreMesh.frustumCulled = false;
    scene.add(shoreMesh);
  }

  const compat = {
    shelf: new MeshStandardMaterial({ color: 0x6cc6dc, roughness: 0.85, metalness: 0, flatShading: true }),
    lit: new MeshStandardMaterial({ color: 0x5d7ea6, emissive: 0xffd27a, emissiveIntensity: 0, roughness: 0.4, metalness: 0 }),
    dark: new MeshStandardMaterial({ color: 0x5d7ea6, roughness: 0.4, metalness: 0 }),
  };
  // ---- the atmosphere rim, seen from space
  const atmoMat = new ShaderMaterial({
    side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false,
    uniforms: { uColor: { value: new Color(0.45, 0.7, 1.0) }, uStrength: { value: 0.9 } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform vec3 uColor; uniform float uStrength; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.4); gl_FragColor = vec4(uColor * f * uStrength, 1.0); }",
  });
  const atmo = new Mesh(new SphereGeometry(1.05, 48, 32), atmoMat);
  atmo.name = "atmosphere";
  let atmoBase = 0.9;
  function setAtmosphereFade(k) { atmoMat.uniforms.uStrength.value = atmoBase * k; atmo.visible = k > 0.02; }
  scene.add(atmo);

  // ---- the sky dome, centred on the camera
  const skyM = skyMaterial(time);
  const dome = new Mesh(new SphereGeometry(1, 48, 24), skyM.material);
  // (last of the opaque objects: toon.js skyMaterial draws only where they left the far plane)
  dome.renderOrder = 10000;
  dome.name = "sky";
  dome.frustumCulled = false;
  scene.add(dome);
  const ref = new Vector3(0.31, 0.18, 0.93).normalize();
  const up = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), v = new Vector3();
  /**
   * Sky geometry for this camera: the horizon (from the camera's height over the planet), the
   * cloud frame (fixed to the planet, so clouds and the moon stay put as the camera turns), the sun
   * glow (upper left of the view, where the light comes from), how much of it is space.
   */
  function place(camera, { R, space, far }) {
    const cp = camera.position;
    const dCam = Math.max(cp.length(), R * 1.0001);
    dome.position.copy(cp);
    dome.scale.setScalar(far * 0.5);
    const s = skyM.u;
    up.copy(cp).normalize();
    s.uUp.value.copy(up);
    s.uDip.value = Math.acos(Math.min(1, R / dCam));
    e1.copy(ref).addScaledVector(up, -ref.dot(up));
    if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0).addScaledVector(up, -up.x);
    e1.normalize();
    e2.copy(e1).cross(up).normalize();
    s.uE1.value.copy(e1);
    s.uE2.value.copy(e2);
    s.uSunDir.value.copy(v.set(-0.55, 0.62, -0.55).normalize().transformDirection(camera.matrixWorld));
    // the moon: a fixed place in this part of the sky (it does not follow the camera)
    s.uMoonDir.value.copy(up).multiplyScalar(0.36).addScaledVector(e1, Math.cos(2.4) * 0.93).addScaledVector(e2, Math.sin(2.4) * 0.93).normalize();
    s.uPlanetDir.value.copy(cp).negate().normalize();
    s.uPlanetAng.value = Math.asin(Math.min(1, (R * 1.02) / dCam));
    s.uSpace.value = space;
    W.uHorizonD.value = Math.sqrt(Math.max(1e-4, dCam * dCam - R * R));
  }

  // ---- warm halos at lit windows, so lit islands read at night from the overview
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,214,140,1)");
    grd.addColorStop(0.22, "rgba(255,190,100,.6)");
    grd.addColorStop(1, "rgba(255,170,80,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new CanvasTexture(c);
  })();
  const glowMat = new PointsMaterial({ color: 0xffffff, map: glowTex, size: 0.12, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
  const glowGeo = new BufferGeometry();
  glowGeo.setAttribute("position", new Float32BufferAttribute(new Float32Array(3), 3));
  const glows = new Points(glowGeo, glowMat);
  glows.frustumCulled = false;
  glows.renderOrder = 3;
  scene.add(glows);
  function setGlows(points) {
    const arr = new Float32Array(Math.max(1, points.length) * 3);
    points.forEach((p, i) => arr.set([p.x, p.y, p.z], i * 3));
    glowGeo.setAttribute("position", new Float32BufferAttribute(arr, 3));
    glowGeo.setDrawRange(0, points.length);
  }
  let glowNight = 0;
  function setGlowFade(space) { glowMat.opacity = glowNight * smoothstep(0.2, 0.8, space); glows.visible = glowMat.opacity > 0.01; }

  let night = 0, bloomParams = [0.5, 0.42, 1.04];
  function applyHour(hour, lights, root) {
    const f = dayFactors(hour);
    lights.hemi.intensity = lerp(0.78, 1.12, f.day);
    mix(PAL.hemiSky, f.day, lights.hemi.color);
    mix(PAL.hemiGround, f.day, lights.hemi.groundColor);
    lights.sun.intensity = lerp(0.95, 2.2, f.day);
    mix(PAL.sun, f.day, lights.sun.color).lerp(PAL.warm, f.warm * 0.55);
    lights.fill.intensity = lerp(0.22, 0.4, f.day);
    atmoBase = lerp(0.45, 0.8, f.day);
    atmoMat.uniforms.uColor.value.setRGB(lerp(0.35, 0.45, f.day), lerp(0.5, 0.7, f.day), 1).lerp(PAL.warm, f.warm * 0.35);
    night = 1 - smoothstep(0.15, 0.8, f.day);
    glowNight = lerp(0.95, 0, smoothstep(0.1, 0.6, f.day));
    bloomParams = applyPalette(night, { W, ocean: oc.u, sky: skyM.u, glass: null });
    if (root) {
      const a = mix(PAL.bgInner, f.day, new Color()).getStyle();
      const b = mix(PAL.bgOuter, f.day, new Color()).getStyle();
      root.style.background = `radial-gradient(ellipse at 50% 46%, ${a} 0%, ${b} 72%)`;
    }
    return f;
  }

  function setPlanet(R) {
    ocean.scale.setScalar(R - 0.0003);
    atmo.scale.setScalar(R);
    W.uPlanetR.value = R;
    oc.u.uSparkPx.value = 5;
  }

  // ---------- chimney and error smoke ----------
  const PUFFS = 260;
  const puffGeo = new IcosahedronGeometry(1, 1);
  const puffMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, emissive: 0x666666, emissiveIntensity: 0.35 });
  const puffs = new InstancedMesh(puffGeo, puffMat, PUFFS);
  puffs.frustumCulled = false;
  puffs.count = 0;
  puffs.setColorAt(0, new Color(1, 1, 1));
  scene.add(puffs);
  /** [{ pos: Vector3 (world chimney top), up: Vector3, kind: 'chimney'|'error'|'steam', seed }] (steam: a working machine) */
  let emitters = [];
  const m4 = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  const side = new Vector3();
  const grey = new Color(0xf4f4f2), dark = new Color(0x2e2a28), ember = new Color(0xff7a2f);
  function setEmitters(list) { emitters = list; }
  function updateSmoke(t) {
    let n = 0;
    for (const e of emitters) {
      const err = e.kind === "error", steam = e.kind === "steam", spring = e.kind === "spring";
      const K = err ? 9 : steam ? 6 : spring ? 4 : 5;
      const rate = err ? 0.5 : steam ? 0.9 : spring ? 0.14 : 0.2;
      const height = err ? 0.1 : steam ? 0.03 : spring ? 0.028 : 0.07;
      side.set(1, 0, 0).applyQuaternion(e.quat);
      for (let k = 0; k < K && n < PUFFS; k++) {
        const a = (t * rate + k / K + e.seed) % 1;
        p.copy(e.pos).addScaledVector(e.up, a * height).addScaledVector(side, Math.sin(a * 3 + e.seed * 6) * 0.008 * a + a * 0.012);
        const chuff = steam ? 0.55 + 0.45 * Math.sin((t * 2.6 + e.seed * 7) * Math.PI * 2 + k) : 1;
        const size = (err ? 0.012 : steam ? 0.0042 : spring ? 0.0038 : 0.0055) * chuff * Math.sin(Math.min(1, a * 1.15) * Math.PI) * (0.6 + a * 0.9);
        s.setScalar(Math.max(size, 1e-5));
        m4.compose(p, q.copy(e.quat), s);
        puffs.setMatrixAt(n, m4);
        puffs.setColorAt(n, err ? (k === 0 && a < 0.35 ? ember : dark) : grey);
        n++;
      }
    }
    puffs.count = n;
    puffs.instanceMatrix.needsUpdate = true;
    if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
  }

  // ---------- confetti ----------
  const BITS = 160;
  const bitGeo = new BoxGeometry(0.005, 0.0007, 0.003);
  const bitMat = new MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  const bits = new InstancedMesh(bitGeo, bitMat, BITS);
  bits.frustumCulled = false;
  bits.count = 0;
  bits.setColorAt(0, new Color(1, 1, 1));
  scene.add(bits);
  const CONF = [0xff5a5f, 0xffc93c, 0x3ccb7f, 0x4c9aff, 0xb983ff, 0xff8fb1].map((h) => new Color(h));
  let live = [];
  function burst(origin, quat, now) {
    const rnd = mulberry32((now * 1000) | 0);
    for (let i = 0; i < 28; i++) {
      const a = rnd() * Math.PI * 2, sp = 0.03 + rnd() * 0.05;
      live.push({ origin: origin.clone(), quat: quat.clone(), v: [Math.cos(a) * sp * 0.5, 0.1 + rnd() * 0.08, Math.sin(a) * sp * 0.5], born: now, spin: rnd() * 10, c: CONF[i % CONF.length] });
    }
    if (live.length > BITS) live = live.slice(live.length - BITS);
  }
  const e3 = new Object3D();
  function updateConfetti(t) {
    live = live.filter((b) => t - b.born < 2.4);
    let n = 0;
    for (const b of live) {
      const a = t - b.born;
      const y = b.v[1] * a - 0.11 * a * a;
      p.set(b.v[0] * a, Math.max(y, -0.0) + 0.01, b.v[2] * a).applyQuaternion(b.quat).add(b.origin);
      e3.position.copy(p);
      e3.quaternion.copy(b.quat);
      e3.rotateX(b.spin + a * 9);
      e3.rotateZ(b.spin * 0.7 + a * 5);
      e3.scale.setScalar(a > 2 ? (2.4 - a) / 0.4 : 1);
      e3.updateMatrix();
      bits.setMatrixAt(n, e3.matrix);
      bits.setColorAt(n, b.c);
      n++;
    }
    bits.count = n;
    bits.instanceMatrix.needsUpdate = true;
    if (bits.instanceColor) bits.instanceColor.needsUpdate = true;
    return n > 0;
  }

  // ---------- a seagull on a slow tilted orbit ----------
  const gullMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, flatShading: true });
  const gull = new Object3D();
  const wingGeo = new BoxGeometry(0.02, 0.0014, 0.006);
  wingGeo.translate(0.01, 0, 0);
  const wl = new Mesh(wingGeo, gullMat), wr = new Mesh(wingGeo, gullMat);
  wr.scale.x = -1;
  const body = new Mesh(new BoxGeometry(0.005, 0.0036, 0.012), gullMat);
  gull.add(wl, wr, body);
  scene.add(gull);
  const gullAxis = new Vector3(0.3, 1, 0.2).normalize();
  const gullStart = new Vector3(1, 0, 0).cross(gullAxis).normalize();
  let gullR = 1.17;
  function updateGull(t) {
    const ang = t * 0.11 / gullR;
    p.copy(gullStart).applyAxisAngle(gullAxis, ang).multiplyScalar(gullR + Math.sin(t * 0.7) * 0.01);
    const ahead = s.copy(gullStart).applyAxisAngle(gullAxis, ang + 0.02).multiplyScalar(gullR);
    gull.position.copy(p);
    gull.up.copy(p).normalize();
    gull.lookAt(ahead);
    const flap = Math.sin(t * 9) * 0.5;
    wl.rotation.z = flap;
    wr.rotation.z = -flap;
  }

  return {
    time, ocean, oceanU: oc.u, shoreMat: oc.shore, dome, skyU: skyM.u, place, setShore, setPlanet: (R) => { setPlanet(R); gullR = R + 0.2; },
    setAtmosphereFade, applyHour, setEmitters, setGlows, setGlowFade, updateSmoke, burst, updateConfetti, updateGull,
    get night() { return night; }, get bloom() { return bloomParams; },
    // (M1's materials, for dev/style-lab.js style A only)
    shelfMat: compat.shelf, litMat: compat.lit, darkMat: compat.dark,
    dispose() {
      for (const m of [ocean, atmo, puffs, bits, wl, body, dome]) m.geometry.dispose();
      setShore(null);
      for (const m of [oc.ocean, oc.shore, atmoMat, skyM.material, puffMat, bitMat, gullMat, glowMat]) m.dispose();
      glowGeo.dispose();
      glowTex.dispose();
    },
  };
}

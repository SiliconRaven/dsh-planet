/**
 * dsh-planet — character layer: Q-style people, their poses (M1's 15 + M3a's 12), props, and walking
 * between spots.
 *
 * Contract: docs/M1-contracts.md §4, docs/M2-character-packs.md. Everything is drawn with one
 * InstancedMesh per body-part slot and per prop type (a mesh with no instances this frame is hidden,
 * so it costs no draw call). Poses are computed per person every frame (joint values → instance
 * matrices) with no per-frame allocation.
 *
 * M2: what the body parts look like comes from a character pack (setPack: the built-in "chibi" =
 * M1's code-built people, or a "parts" pack loaded from a glb, see packs.js), and how the poses move
 * from an animation set (setAnims: poses.js, or keyframes from anims.json, see anims.js). Switching
 * either keeps everyone where they are, walking or not. A slot's material groups and its outline
 * (toon packs) are extra InstancedMeshes sharing the slot's instance buffers.
 */
import {
  Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  MeshStandardMaterial, Quaternion, Vector3,
} from "three";
import { buildGeometries, DIM } from "./geometry.js";
import {
  CALM, DEFAULT_PROP, F, HAND_PROPS, POSE_FNS, POSES, PROPS, SEATED, TWO_HANDED, WALL, boardState, brickPos, wallState,
} from "./poses.js";
import { BOARD_PLAN, ST } from "./stationDims.js";
import { BODY_SLOTS, loadPartsPack } from "./packs.js";
import { applyClip, compileAnimSet } from "./anims.js";
import { tiltAt } from "../bend.js";
import { stationFx } from "../jobs.js";
import { createLookUniforms, depthMaterial, outlineMaterial, standardMaterial, steelMatcapMaterial, toonMaterial, unlitMaterial } from "./materials.js";

export { POSES, PROPS, BODY_SLOTS };

/** Planet units per character unit at scale 1 (a person is 46 cu = 0.046 tall). */
export const CU = 0.001;
const WALK_SPEED = 0.12;     // planet units / s for a scale-1 person (trip time is then clamped to 0.5–1.5 s)
const STROLL_SPEED = 0.02;   // loop strolling
const BLEND = 0.28;          // pose cross-fade, seconds
const FADE = 0.32;           // pop in / out at the door, seconds
const PICK_PX = 16;
const BODY_CU = 9;           // default body radius (cu): personal space (a pack may set its own bodyRadius)
let packScale = 1;         // the current pack's render scale (pack.json "scale")
const SPACE = 0.003;         // extra room a walker keeps when stepping round someone
const MAX_DEV = 0.026;       // how far stepping aside may take a walker off the line to its next waypoint

const SKIN = [0xf7d5b5, 0xf0c6a2, 0xe4b28c, 0xf9dfc8, 0xd8a47c];
const HAIR = [0x4a3426, 0x8a5434, 0xc4622d, 0x2f2a2e, 0xb88a52, 0x9b3f2a, 0x6b5a4c, 0xd8b06a, 0x5a3a2a];
const PANTS = [0x3d4a6b, 0x5b4a3e, 0x44556a, 0x2f3b57, 0x4f5d4a];
const SUB_HAIR = 0x6b4a33;   // mostly hidden under the yellow hard hat
const SUB_PANTS = 0x6b7486;
const BRICK_COLORS = [0xd9774b, 0xc8673f, 0xe38a5c, 0xcf6e45, 0xdb8152, 0xc35f3a];

const {
  HIP, BOB, OX, OZ, YAW, LEAN, TWIST, ROLL, HP, HY, HR, LX, LY, LZ, RX, RY, RZ,
  LLP, RLP, LLS, RLS, LLY, RLY, EYE, BR, QX, QY, QZ, GX, GY, GZ, PA, PT, EL, ER, LPX, RPX,
} = F;

function hashString(s) {
  let h = 2166136261;
  s = String(s);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
function wrapAngle(a) { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2; return a; }
function backOut(x) { x = clamp(x, 0, 1); const c = 1.6; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }

// ---------------------------------------------------------------- materials
function makeMaterials(U) {
  const base = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0 });
  const eyes = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 });
  // skin: smooth-shaded, with a little fill light of its own colour so the underside of the big round
  // face does not go near-black (flat facets + the dark ground colour of a hemisphere light read as a beard)
  const skin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.2 });
  skin.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;");
  };
  skin.customProgramCacheKey = () => "dshp-char-skin";
  // terminal screen: emissive pattern = vertex colour × instance colour (the flicker)
  const screen = new MeshStandardMaterial({ color: 0x0e1218, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.45, metalness: 0, flatShading: true });
  screen.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;");
  };
  screen.customProgramCacheKey = () => "dshp-char-screen";
  // antenna rings: per-instance fade through an instanced attribute
  const ring = new MeshStandardMaterial({ color: 0xa8ecf7, emissive: 0x5cc8ea, emissiveIntensity: 1.1, transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, flatShading: true });
  ring.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aFade;\nvarying float vFade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvFade = aFade;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFade;")
      .replace("#include <opaque_fragment>", "diffuseColor.a *= vFade;\n#include <opaque_fragment>");
  };
  ring.customProgramCacheKey = () => "dshp-char-ring";
  // mirror-polished stainless-steel basin for sub-agents: procedural chrome matcap with day/night light
  const steel = steelMatcapMaterial({ U });
  return { base, eyes, skin, steel, screen, ring };
}

/** Instances per person of each body slot. `arm` takes 2 per arm when the elbow bends and the pack has no armUpper/armLower. */
const SLOT_PER = { torso: 1, head: 1, hair: 1, hairBack: 1, eyes: 1, arm: 4, armUpper: 2, armLower: 2, hand: 2, leg: 2, tail: 1 };
/** Per-instance colour sources (person fields). */
const CK = { none: 0, shirt: 1, skin: 2, hair: 3, pants: 4, tint: 5 };

/** M1's people as the built-in pack: slot → geometry key, material key, colour, casts shadow. */
const CHIBI_SLOTS = {
  torso: ["torso", "base", CK.shirt, true],
  head: ["head", "skin", CK.skin, true],
  hair: ["hair", "base", CK.hair, true],
  eyes: ["eyes", "eyes", CK.none, false],
  arm: ["arm", "base", CK.shirt, true],
  hand: ["hand", "skin", CK.skin, true],
  leg: ["leg", "base", CK.pants, true],
};

// props (shared by every pack): name, geometry key, material key, instances per person, casts shadow, per-instance colour
const PART_DEFS = [
  ["subHat", "subHat", "steel", 1, true, false],
  ["subAntenna", "subAntenna", "base", 1, true, false],
  ["hammer", "hammer", "base", 1, true, false],
  ["book", "book", "base", 1, true, false],
  ["magnifier", "magnifier", "base", 1, true, false],
  ["box", "box", "base", 1, true, false],
  ["flag", "flag", "base", 1, true, false],
  ["rod", "rod", "base", 1, true, false],
  ["line", "line", "base", 1, false, false],
  ["bobber", "bobber", "base", 1, true, false],
  ["terminal", "terminal", "base", 1, true, false],
  ["screen", "screen", "screen", 1, false, true],
  ["mast", "mast", "base", 1, true, false],
  ["rings", "ring", "ring", 3, false, false],
  ["bricks", "brick", "base", WALL.ROWS * WALL.COLS, true, true],
  // M3a: hand props, the radio, and the moving bits of the stations (lever, lit screen, marker strokes)
  ["broom", "broom", "base", 1, true, false],
  ["can", "can", "base", 1, true, false],
  ["marker", "marker", "base", 1, false, false],
  ["drops", "drop", "base", 3, false, false],
  ["radio", "radio", "base", 1, true, false],
  ["lever", "lever", "base", 1, true, false],
  ["monitor", "monitorScreen", "screen", 1, false, true],
  ["strokes", "stroke", "base", BOARD_PLAN.length, false, true],
  // M4: leisure (a cup of tea, a mug at the tavern)
  ["cup", "cup", "base", 1, true, false],
];
const STROKE_COLORS = [0x26324f, 0xe0524f, 0x2f9e63];

const ONE = new Vector3(1, 1, 1);
const DOWN = new Vector3(0, -1, 0);

/**
 * createCharacterLayer({ scene, capacity, frameOf, route }) — see docs/M1-contracts.md §4.
 * frameOf(islandId) → { position, quaternion, groundY, waterY?, R?, groundAt? } | null. `waterY` (island-local y of
 * the sea surface) is an optional extension used for the fishing line; default groundY − 0.045.
 * M3b §12: islands bend with the planet. `groundAt(x, z)` (optional) is the island-local ground height
 * under a spot and `R` the planet's radius: people stand on that ground, tilted with the planet's
 * normal under them (the routes, spots and stations stay in island-local x / z).
 */
// canStand(islandId, x, z) → boolean (optional extension): walkers stepping aside for each other only
// step where this allows (not into houses, trees or the sea).
// fetchImpl(url, init) → Response (optional): how a parts pack's model is fetched (default: fetch).
export function createCharacterLayer({ scene, capacity = 64, frameOf, route, canStand, fetchImpl } = {}) {
  const geos = buildGeometries();
  const U = createLookUniforms();
  const mats = makeMaterials(U);
  let cap = 0;
  const parts = {};      // props by name
  const partList = [];   // props
  let ringFade = null;
  let subHatOutline = null; // inverted-hull outline for the stainless-steel basin on toon packs
  let subHatOutlineMat = null;

  // ---------------------------------------------------------------- the character pack (body parts)
  const chibi = chibiPack(geos, mats);
  let pack = chibi;
  let dim = DIM;               // the pack's rig dimensions (DIM + its overrides)
  let seatPts = SEAT_DEFAULT;  // seat contact points, torso frame
  let seatH = -DIM.TORSO_BOTTOM; // hip height when sitting on the ground (the lowest seat point)
  let BODY = BODY_CU * CU;     // body radius (planet units, scale 1): personal space, picking
  let armMin = DIM.ARM * 0.7, armMax = DIM.ARM * 1.45;
  let hatScale = 1, hatDy = 0;
  let tint = null;             // { parts, palette } of the pack, or null
  /** slot → record (or null when the pack has no such part) */
  const B = {};
  for (const s of BODY_SLOTS) B[s] = null;
  const bodyList = [];
  let packMats = [];           // materials made for the current pack (disposed with it)
  let packToken = 0;
  let anims = null;            // compiled animation set, or null = poses.js

  function disposeSubHatOutline() {
    if (subHatOutline) { scene?.remove(subHatOutline); subHatOutline.dispose(); subHatOutline = null; }
    if (subHatOutlineMat) { subHatOutlineMat.dispose(); subHatOutlineMat = null; }
  }

  function syncSubHatOutline() {
    disposeSubHatOutline();
    if (!parts.subHat || pack.look.shading !== "toon" || !pack.look.outline) return;
    subHatOutlineMat = outlineMaterial({ color: pack.look.outline.color, width: pack.look.outline.width, sided: false });
    const mesh = new InstancedMesh(geos.subHat, subHatOutlineMat, 0);
    mesh.instanceMatrix = parts.subHat.mesh.instanceMatrix;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.count = parts.subHat.n;
    mesh.visible = parts.subHat.n > 0;
    mesh.name = "dsh-chars:subHat:outline";
    mesh.userData.characterPart = "subHat";
    scene?.add(mesh);
    subHatOutline = mesh;
  }

  function disposeBody() {
    for (const r of bodyList) for (const m of r.meshes) { scene?.remove(m); m.dispose(); }
    bodyList.length = 0;
    for (const s of BODY_SLOTS) B[s] = null;
  }

  /** Materials for a parts pack's groups (and its outline); chibi brings its own. */
  function packMaterials(pk) {
    if (pk.kind === "builtin") return;
    const toon = pk.look.shading === "toon";
    const made = [];
    const mk = (m) => { made.push(m); return m; };
    const inks = new Map(); // outline colour + sided → material
    const ink = (color, sided) => {
      const k = `${color}|${sided}`;
      if (!inks.has(k)) inks.set(k, mk(outlineMaterial({ color, width: pk.look.outline.width, sided })));
      return inks.get(k);
    };
    for (const [slot, s] of Object.entries(pk.slots)) {
      for (const g of s.groups) {
        // toon: unlit parts, and parts whose hints say toonShadow "none" (the face), get no shading;
        // without hints a textured head is taken to be the face
        const flat = g.unlit || (toon && (g.shadow === "none" || (g.shadow == null && slot === "head" && g.map)));
        const o = { map: g.map, sided: s.sided, alphaTest: g.alphaTest, transparent: g.transparent, doubleSided: g.doubleSided };
        g.material = mk(flat ? unlitMaterial({ ...o, U })
          : toon ? toonMaterial({ ...o, shadow: g.shadow ?? pk.look.shadow, U })
            : standardMaterial(o));
        g.castShadow = slot !== "eyes" && !g.unlit && !g.transparent;
        g.depthMaterial = g.castShadow ? mk(depthMaterial(o)) : null;
      }
      s.inks = toon && pk.look.outline ? s.outlines.map((h) => ({ geometry: h.geometry, material: ink(h.color ?? pk.look.outline.color, s.sided) })) : [];
      s.colorKey = pk.tint?.parts.has(slot) ? CK.tint : CK.none;
    }
    packMats = made;
  }

  function buildBody(n) {
    disposeBody();
    for (const slot of BODY_SLOTS) {
      const s = pack.slots[slot];
      if (!s) continue;
      const per = SLOT_PER[slot];
      const total = n * per;
      const attrM = new InstancedBufferAttribute(new Float32Array(total * 16), 16);
      attrM.setUsage(DynamicDrawUsage);
      const attrC = s.colorKey ? new InstancedBufferAttribute(new Float32Array(total * 3).fill(1), 3) : null;
      attrC?.setUsage(DynamicDrawUsage);
      const attrS = s.sided ? new InstancedBufferAttribute(new Float32Array(total), 1) : null;
      attrS?.setUsage(DynamicDrawUsage);
      const meshes = [];
      const add = (geo, mat, shadow, kind, depth) => {
        if (attrS) { geo.dispose(); geo.setAttribute("aSide", attrS); } // drop the old buffers before swapping
        const mesh = new InstancedMesh(geo, mat, 0);
        mesh.instanceMatrix = attrM;
        mesh.instanceColor = kind === "outline" ? null : attrC;
        mesh.castShadow = shadow;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.visible = false;
        if (shadow && depth) mesh.customDepthMaterial = depth;
        mesh.name = `dsh-chars:${slot}${kind ? `:${kind}` : ""}`;
        mesh.userData.characterPart = slot;
        scene?.add(mesh);
        meshes.push(mesh);
      };
      s.groups.forEach((g, i) => add(g.geometry, g.material, g.castShadow ?? s.shadow, i ? `g${i}` : "", g.depthMaterial));
      for (const [i, h] of (s.inks ?? []).entries()) add(h.geometry, h.material, false, `outline${i || ""}`);
      const rec = {
        name: slot, per, n: 0, meshes, shadow: meshes.some((m) => m.castShadow), ck: s.colorKey,
        attrM, attrC, attrS, mat: attrM.array, col: attrC ? attrC.array : null, side: attrS ? attrS.array : null,
        rangeM: ownRange(attrM), rangeC: attrC ? ownRange(attrC) : null, rangeS: attrS ? ownRange(attrS) : null,
        outline: !!s.inks?.length, groups: s.groups.length,
      };
      B[slot] = rec;
      bodyList.push(rec);
    }
  }

  /** Make `next` the current pack: new body meshes at the same capacity; people keep their state. */
  function usePack(next) {
    const old = pack;
    const oldMats = packMats;
    packMaterials(next);
    pack = next;
    dim = next.dims;
    seatPts = next.seat ?? seatDefault(dim);
    seatH = 0;
    for (let j = 1; j < seatPts.length; j += 3) if (-seatPts[j] > seatH) seatH = -seatPts[j];
    BODY = (next.bodyRadius ?? BODY_CU) * CU;
    packScale = next.scale ?? 1;
    for (const q of persons.values()) if (q.baseScale) q.scale = q.baseScale * packScale;
    armMin = dim.ARM * 0.7; armMax = dim.ARM * 1.45;
    hatScale = next.hat?.scale ?? 1; hatDy = next.hat?.dy ?? 0;
    setRetarget(next.kind === "builtin" ? null : next.head, dim);
    tint = next.tint ?? null;
    buildBody(cap);
    syncSubHatOutline();
    if (old !== next) {
      for (const m of oldMats) m.dispose();
      if (old.kind !== "builtin") old.dispose();
    }
    for (const p of persons.values()) applyLook(p, p.spec);
  }

  function buildParts(n) {
    for (const p of partList) { scene?.remove(p.mesh); p.mesh.dispose(); }
    partList.length = 0;
    cap = n;
    buildBody(n);
    for (const [name, g, m, per, shadow, colors] of PART_DEFS) {
      const geo = geos[g];
      const total = cap * per;
      if (name === "rings") {
        geo.dispose(); // drop the old attribute's GL buffer before replacing it
        ringFade = new InstancedBufferAttribute(new Float32Array(total), 1);
        ringFade.setUsage(DynamicDrawUsage);
        geo.setAttribute("aFade", ringFade);
      }
      const mesh = new InstancedMesh(geo, mats[m], total);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      if (colors) {
        mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(total * 3).fill(1), 3);
        mesh.instanceColor.setUsage(DynamicDrawUsage);
      }
      mesh.castShadow = shadow;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      mesh.name = `dsh-chars:${name}`;
      mesh.userData.characterPart = name;
      scene?.add(mesh);
      const rec = {
        name, mesh, per, n: 0, colors, mat: mesh.instanceMatrix.array, col: colors ? mesh.instanceColor.array : null, shadow,
        rangeM: ownRange(mesh.instanceMatrix), rangeC: colors ? ownRange(mesh.instanceColor) : null,
        rangeF: name === "rings" ? ownRange(ringFade) : null,
      };
      parts[name] = rec;
      partList.push(rec);
    }
    syncSubHatOutline();
  }
  buildParts(Math.max(1, capacity | 0));

  const brickColors = BRICK_COLORS.map((h) => new Color(h));
  const strokeColors = STROKE_COLORS.map((h) => new Color(h));
  const _bs = { k: 0, f: 0, rest: 0 };

  // ---------------------------------------------------------------- islands
  /** islandId → { m, groundY, waterY, up, ok, stamp } refreshed once per update */
  const frames = new Map();
  let stamp = 0;
  const _fp = new Vector3(); const _fq = new Quaternion();
  function frame(islandId) {
    let f = frames.get(islandId);
    if (!f) { f = { m: new Matrix4(), groundY: 0.5, waterY: -0.045, up: new Vector3(0, 1, 0), ok: false, stamp: -1, groundAt: null, R: Infinity }; frames.set(islandId, f); }
    if (f.stamp !== stamp) {
      f.stamp = stamp;
      let r = null;
      try { r = frameOf ? frameOf(islandId) : null; } catch { r = null; }
      if (r && r.position && r.quaternion) {
        _fp.copy(r.position); _fq.copy(r.quaternion);
        f.m.compose(_fp, _fq, ONE);
        f.groundY = Number.isFinite(r.groundY) ? r.groundY : 0;
        f.waterY = Number.isFinite(r.waterY) ? r.waterY : f.groundY - 0.045;
        f.groundAt = typeof r.groundAt === "function" ? r.groundAt : null;
        f.R = Number.isFinite(r.R) && r.R > 0 ? r.R : Infinity;
        f.up.set(0, 1, 0).applyQuaternion(_fq);
        f.ok = true;
      } else f.ok = false;
    }
    return f;
  }

  // ---------------------------------------------------------------- people
  /** id → person */
  const persons = new Map();
  let order = [];
  let initialized = false;
  let now = 0;          // layer time (seconds): t from update() plus fast-forward
  let ffOffset = 0;
  let moving = false;

  // unit: planet mm → this person's cu (1 / scale); dim: the pack's rig; seatH: hip height when sitting;
  // exact: set by a pose whose hands are ground-referenced (stations, poses.js)
  const ctx = { prop: null, walkPhase: 0.5, walkAmp: 0.4, stroll: false, idleWalk: false, sub: false, unit: 1.5, dim: DIM, seatH: 3.5, exact: false };

  function routeOf(p, tx, tz) {
    let pts = null;
    try { pts = route ? route(p.islandId, [p.x, p.z], [tx, tz]) : null; } catch { pts = null; }
    const path = [];
    if (Array.isArray(pts)) for (const q of pts) if (q && Number.isFinite(+q[0]) && Number.isFinite(+q[1])) path.push([+q[0], +q[1]]);
    const last = path[path.length - 1];
    if (!last || Math.hypot(last[0] - tx, last[1] - tz) > 1e-6) path.push([tx, tz]);
    return path;
  }

  function pathLength(x, z, path, from = 0) {
    let L = 0;
    for (let i = from; i < path.length; i++) { L += Math.hypot(path[i][0] - x, path[i][1] - z); x = path[i][0]; z = path[i][1]; }
    return L;
  }

  function applyLook(p, s) {
    const h = p.seed;
    p.shirt.setHex(Number.isFinite(s.tint) ? s.tint : 0x4c9aff);
    p.skin.setHex(SKIN[h % SKIN.length]);
    p.hair.setHex(s.sub ? SUB_HAIR : HAIR[(h >>> 5) % HAIR.length]);
    p.pants.setHex(s.sub ? SUB_PANTS : PANTS[(h >>> 9) % PANTS.length]);
    // a pack's tinted parts: its palette by id, else the shirt colour the scene picked
    if (tint?.palette.length) p.tintC.copy(tint.palette[(h >>> 7) % tint.palette.length]);
    else p.tintC.copy(p.shirt);
  }
  function colorOf(p, ck) {
    switch (ck) {
      case CK.shirt: return p.shirt;
      case CK.skin: return p.skin;
      case CK.hair: return p.hair;
      case CK.pants: return p.pants;
      case CK.tint: return p.tintC;
      default: return null;
    }
  }

  function normPose(s) {
    const pose = POSES.includes(s.pose) ? s.pose : "stand";
    let prop = s.prop === undefined ? DEFAULT_PROP[pose] ?? null : s.prop;
    if (prop != null && !PROPS.includes(prop)) prop = null;
    return [pose, prop];
  }

  function loopSig(loop) {
    if (!Array.isArray(loop) || loop.length < 2) return "";
    let s = String(loop.length);
    for (const q of loop) s += `|${(+q[0]).toFixed(4)},${(+q[1]).toFixed(4)}`;
    return s;
  }

  // Numeric fields start as non-integer doubles so V8 gives every person the same hidden class with
  // unboxed double fields from the start (Smi → double transitions would deopt the per-frame code).
  const D = 0.5;
  const NUM_FIELDS = ["ph", "rate", "scale", "x", "z", "yaw", "lx", "lz", "speed", "walkPhase", "walkAmp", "pauseT", "fade", "fadeV",
    "blendT0", "arrivedAt", "lowY", "hop", "k", "tx", "tz", "wantYaw", "sx", "sz", "bridgeSpeed", "wx", "wy", "wz", "btx", "bty", "btz"];
  function createPerson(s) {
    const seed = hashString(s.id) & 0x3fffffff; // stays a small integer (Smi)
    const p = {
      id: s.id, islandId: s.islandId, seed,
      ph: D, rate: D, spec: s, pose: "stand", prop: null, scale: D, sub: false,
      x: D, z: D, yaw: D, lx: D, lz: D,
      mode: "idle", path: null, pathI: 0, speed: D, walkPhase: D, walkAmp: D,
      loop: null, loopKey: "", pauseT: D,
      bridge: null, bridgeI: 0, bridgeSpeed: D, wx: D, wy: D, wz: D, btx: D, bty: D, btz: D, nextLoop: null, nextLoopKey: "",
      fade: D, fadeV: D,
      P: new Float32Array(F.N), S: new Float32Array(F.N), blendT0: D,
      arrivedAt: D,
      anchor: new Float32Array(3), chest: new Float32Array(3), lowY: D, hop: D, k: D, visible: false, drawn: false, exact: false,
      tx: D, tz: D, wantYaw: D, pathLoopI: 0, sx: D, sz: D,
      shirt: new Color(), skin: new Color(), hair: new Color(), pants: new Color(), tintC: new Color(),
    };
    for (const f of NUM_FIELDS) p[f] = 0;
    p.ph = (seed % 997) / 997 * 40; p.rate = 0.9 + ((seed >>> 11) % 200) / 1000;
    p.scale = 1; p.walkAmp = 0.4; p.fade = 1; p.blendT0 = -1e9; p.arrivedAt = -1e9;
    return p;
  }

  /** Snapshot the current pose and cross-fade into whatever comes next. */
  function startBlend(p) {
    p.S.set(p.P);
    p.blendT0 = now;
  }

  function isWalking(p) { return p.mode === "walk" || p.mode === "leave" || p.mode === "bridgeOut" || p.mode === "bridge" || (p.mode === "loop" && p.pauseT <= 0); }
  /** What is in their hands now: a haul carries the box out (towards loop[1]) and comes back empty. */
  function heldOf(p) {
    if (!p.spec?.haul || p.mode !== "loop" || !p.loop || p.loop.length !== 2) return p.prop;
    return p.pathI === 1 ? p.prop : null;
  }

  /** Fold pacing/circling offsets into the position so starting to walk does not jump. */
  function settle(p) {
    const P = p.P;
    if (P[OX] || P[OZ] || P[YAW]) {
      const k = CU * p.scale;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      p.x += (P[OX] * c + P[OZ] * s) * k;
      p.z += (-P[OX] * s + P[OZ] * c) * k;
      p.yaw = wrapAngle(p.yaw + P[YAW]);
      P[OX] = 0; P[OZ] = 0; P[YAW] = 0;
    }
  }

  function goTo(p, tx, tz, mode) {
    settle(p);
    const path = routeOf(p, tx, tz);
    const L = pathLength(p.x, p.z, path);
    const wasWalking = isWalking(p);
    if (L < 1e-4) {
      p.x = tx; p.z = tz; p.path = null;
      if (mode === "leave") { p.mode = "vanish"; p.fadeV = -1; } else arrive(p);
      return;
    }
    const dur = clamp(L / (WALK_SPEED * p.scale), 0.5, 1.5);
    p.speed = L / dur;
    p.path = path; p.pathI = 0;
    p.sx = p.x; p.sz = p.z;
    p.walkAmp = clamp(0.3 + (p.speed / (CU * p.scale)) * 0.0028, 0.3, 0.78);
    p.mode = mode;
    if (!wasWalking) startBlend(p);
  }

  function arrive(p) {
    // (onto a stroll: on to the loop point after the one they stand on, unless the walk that brought
    // them set it; pathI may still point into that walk, or into a longer loop they had before)
    if (p.loop && (p.path !== p.loop || !(p.pathI < p.loop.length))) p.pathI = (nearestLoopIndex(p) + 1) % p.loop.length;
    p.path = null;
    if (p.loop) {
      p.mode = "loop";
      p.walkAmp = clamp(0.3 + (STROLL_SPEED / CU) * 0.0028, 0.3, 0.5);
      return;
    }
    p.mode = "idle";
    p.arrivedAt = now;
    startBlend(p);
  }

  function nearestLoopIndex(p) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < p.loop.length; i++) {
      const d = Math.hypot(p.loop[i][0] - p.x, p.loop[i][1] - p.z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function setPeople(list) {
    const first = !initialized;
    initialized = true;
    const seen = new Set();
    for (const s of Array.isArray(list) ? list : []) {
      if (!s || s.id == null || seen.has(s.id)) continue;
      seen.add(s.id);
      const [pose, prop] = normPose(s);
      const scale = Number.isFinite(s.scale) && s.scale > 0 ? s.scale : s.sub ? 0.72 : 1;
      const tx = Array.isArray(s.target) ? +s.target[0] || 0 : 0;
      const tz = Array.isArray(s.target) ? +s.target[1] || 0 : 0;
      const loop = Array.isArray(s.loop) && s.loop.length >= 2 ? s.loop.map((q) => [+q[0] || 0, +q[1] || 0]) : null;
      const lk = loopSig(loop);
      let p = persons.get(s.id);
      if (!p) {
        p = createPerson(s);
        persons.set(s.id, p);
        p.pose = pose; p.prop = prop; p.baseScale = scale; p.scale = scale * packScale; p.sub = !!s.sub; p.spec = s;
        p.loop = loop; p.loopKey = lk;
        applyLook(p, s);
        if (first) {
          if (loop) { p.x = loop[0][0]; p.z = loop[0][1]; p.sx = p.x; p.sz = p.z; p.pathI = 1 % loop.length; p.mode = "loop"; p.walkAmp = 0.36; }
          else { p.x = tx; p.z = tz; p.mode = "idle"; }
          p.yaw = Number.isFinite(s.facing) ? s.facing : 0;
          p.blendT0 = -1e9;
        } else {
          const door = Array.isArray(s.door) ? s.door : s.target;
          p.x = +door[0] || 0; p.z = +door[1] || 0;
          p.yaw = Math.atan2(tx - p.x, tz - p.z);
          p.fade = 0; p.fadeV = 1;
          p.mode = "walk"; // so goTo does not blend from an unset pose
          evalPose(p, now); // give the snapshot something sensible
          if (loop) { const i = nearestLoopIndex(p); goTo(p, loop[i][0], loop[i][1], "walk"); p.pathLoopI = i; }
          else goTo(p, tx, tz, "walk");
        }
        continue;
      }
      // existing person
      const bridging = p.mode === "bridgeOut" || p.mode === "bridge";
      if (bridging && p.bridge && s.islandId === p.bridge.toIslandId) {
        // already crossing a bridge toward this exact destination island: keep walking cleanly
        p.spec = s; p.baseScale = scale; p.scale = scale * packScale; p.sub = !!s.sub;
        p.pose = pose; p.prop = prop;
        p.nextLoop = loop; p.nextLoopKey = lk;
        applyLook(p, s);
        continue;
      }
      const islandChanged = s.islandId !== p.islandId;
      const poseChanged = pose !== p.pose || prop !== p.prop;
      const leaving = p.mode === "leave" || p.mode === "vanish";
      p.spec = s; p.baseScale = scale; p.scale = scale * packScale; p.sub = !!s.sub;
      applyLook(p, s);
      if (islandChanged && !bridging && s.bridge && s.bridge.fromIslandId === p.islandId && Array.isArray(s.bridge.deck) && s.bridge.deck.length >= 2) {
        // cross over a bridge to a sibling island instead of teleporting
        if (leaving) { p.fadeV = p.fade < 1 ? 1 : 0; }
        p.bridge = s.bridge;
        p.nextLoop = loop; p.nextLoopKey = lk;
        p.loop = null; p.loopKey = "";
        p.pose = pose; p.prop = prop;
        goTo(p, +s.bridge.fromEnd[0] || 0, +s.bridge.fromEnd[1] || 0, "bridgeOut");
        continue;
      }
      if (bridging) p.bridge = null;
      if (islandChanged) {
        p.islandId = s.islandId;
        const door = Array.isArray(s.door) ? s.door : s.target;
        p.x = +door[0] || 0; p.z = +door[1] || 0; p.fade = 0; p.fadeV = 1;
        p.P[OX] = p.P[OZ] = p.P[YAW] = 0;
      }
      if (leaving) { p.fadeV = p.fade < 1 ? 1 : 0; }
      const loopChanged = lk !== p.loopKey;
      p.loop = loop; p.loopKey = lk;
      p.pose = pose; p.prop = prop;
      if (loop) {
        if (loopChanged || leaving || islandChanged || p.mode !== "loop") {
          const i = nearestLoopIndex(p);
          goTo(p, loop[i][0], loop[i][1], "walk");
          p.pathLoopI = i;
        }
        continue;
      }
      const tgtChanged = Math.hypot(tx - p.tx, tz - p.tz) > 1e-5;
      if (tgtChanged || leaving || islandChanged || p.mode === "loop" || p.mode === "walk" && tgtChanged) {
        goTo(p, tx, tz, "walk");
      } else if (poseChanged && p.mode === "idle") {
        settle(p);
        startBlend(p);
        p.arrivedAt = now;
      }
    }
    // remember targets (for change detection)
    for (const s of Array.isArray(list) ? list : []) {
      const p = s && persons.get(s.id);
      if (p) { p.tx = Array.isArray(s.target) ? +s.target[0] || 0 : 0; p.tz = Array.isArray(s.target) ? +s.target[1] || 0 : 0; }
    }
    for (const p of persons.values()) {
      if (seen.has(p.id) || p.mode === "leave" || p.mode === "vanish") continue;
      const door = Array.isArray(p.spec.door) ? p.spec.door : [p.x, p.z];
      p.loop = null; p.loopKey = "";
      goTo(p, +door[0] || 0, +door[1] || 0, "leave");
    }
    order = [...persons.values()];
    // forget islands nobody stands on
    const used = new Set(order.map((p) => p.islandId));
    for (const k of frames.keys()) if (!used.has(k)) frames.delete(k);
    if (order.length > cap) {
      let n = cap;
      while (n < order.length) n *= 2;
      buildParts(n);
    }
  }

  // ---------------------------------------------------------------- simulation (positions, no matrices)
  function advance(p, dist, cyclic) {
    let moved = 0, dx = 0, dz = 0;
    const path = p.path;
    let guard = 0;
    while (dist > 1e-9 && path?.length && guard++ < 64) {
      if (!cyclic && p.pathI >= path.length) break;
      if (cyclic && !(p.pathI < path.length)) p.pathI = 0; // (a loop that changed under them)
      const q = path[p.pathI];
      dx = q[0] - p.x; dz = q[1] - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 1e-7) p.wantYaw = Math.atan2(dx, dz);
      if (d <= dist) {
        p.x = q[0]; p.z = q[1]; dist -= d; moved += d;
        p.sx = q[0]; p.sz = q[1];
        p.pathI++;
        if (cyclic) {
          if (p.pathI >= path.length) p.pathI = 0;
          // stop and look around at some corners (not right next to someone)
          if (p.spec?.haul) { p.pauseT = 0.9 + (p.seed % 5) * 0.1; startBlend(p); break; } // (a haul: at both ends)
          if ((p.pathI + (p.seed >>> 3)) % 3 === 0 && !crowded(p)) { p.pauseT = 1.4 + (p.seed % 7) * 0.15; startBlend(p); break; }
        }
      } else {
        p.x += (dx / d) * dist; p.z += (dz / d) * dist; moved += dist; dist = 0;
      }
    }
    const k = CU * p.scale;
    p.walkPhase += moved / (4 * dim.LEG * Math.sin(p.walkAmp) * k);
    return !cyclic && p.pathI >= (path ? path.length : 0);
  }

  // ---------------------------------------------------------------- personal space
  /** Current size (scale × pop-in/out). */
  function sizeOf(p) { return p.fade < 1 ? p.scale * Math.max(0, backOut(p.fade)) : p.scale; }
  /** Where someone stands now: someone resting includes their pacing offset (from the last frame). */
  function nowX(o) { return o.mode === "idle" && o.drawn ? o.lx : o.x; }
  function nowZ(o) { return o.mode === "idle" && o.drawn ? o.lz : o.z; }
  function others(p, o) { return o !== p && o.islandId === p.islandId && o.mode !== "gone" && o.mode !== "vanish"; }

  /** Someone within arm's reach (a stroller does not stop to look around there). */
  function crowded(p) {
    const rp = BODY * sizeOf(p) + SPACE + 0.004;
    for (const o of order) {
      if (!others(p, o)) continue;
      const need = rp + BODY * sizeOf(o);
      const dx = nowX(o) - p.x, dz = nowZ(o) - p.z;
      if (dx * dx + dz * dz < need * need) return true;
    }
    return false;
  }

  function segDist(ax, az, bx, bz, px, pz) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-12 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
    return Math.hypot(ax + dx * t - px, az + dz * t - pz);
  }

  /**
   * Walkers step aside for each other and for people resting. Each frame a few sideways offsets are
   * tried (none, then a little left or right, up to a body width); for each, the next stretch of the
   * way towards the next waypoint is checked against everyone nearby, and the one with the least
   * crowding (then the smallest detour) wins. They only move sideways, a little per frame, never more
   * than MAX_DEV off the line to the waypoint and never where canStand says no; following the path
   * brings them back after. Near the end of the way, other walkers (all heading for the same door,
   * say) count less, so everyone still gets there; people resting always count (the destination was
   * chosen clear of them).
   */
  const OFFS = [0, 0.003, -0.003, 0.006, -0.006, 0.01, -0.01, 0.015, -0.015, 0.021, -0.021];
  const STUCK_S = 2.5, GHOST_S = 1.5;
  const near = [];
  function steer(p, dt, speed) {
    const path = p.path;
    if (!path || !path.length) return;
    const qi = p.pathI < path.length ? p.pathI : 0;
    const q = path[qi];
    const toGo = Math.hypot(q[0] - p.x, q[1] - p.z);
    if (toGo < 1e-6) return;
    // two walkers that keep stepping aside for each other spin on the spot (fun for a moment): no
    // closer to the waypoint for STUCK_S seconds, and this one walks through for GHOST_S seconds
    if (p.ghostUntil > now) return;
    if (p.stuckPath !== path || p.stuckQ !== qi) { p.stuckPath = path; p.stuckQ = qi; p.stuckBest = toGo; p.stuckAt = now; }
    else if (toGo < p.stuckBest - 0.002) { p.stuckBest = toGo; p.stuckAt = now; }
    else if (now - p.stuckAt > STUCK_S) { p.ghostUntil = now + GHOST_S; p.stuckAt = now; p.stuckBest = toGo; return; }
    const nx = -(q[1] - p.z) / toGo, nz = (q[0] - p.x) / toGo;
    const lastLeg = p.mode !== "loop" && qi >= path.length - 1;
    const rp = BODY * sizeOf(p);
    const look = 0.012 + speed * 0.35;
    // the last body width or two: other walkers no longer count (several may share a door)
    const arriving = lastLeg ? smooth((toGo - 2 * BODY * p.scale) / (2 * BODY * p.scale)) : 1;
    near.length = 0;
    for (const o of order) {
      if (!others(p, o)) continue;
      const need = rp + BODY * sizeOf(o) + SPACE;
      const ox = nowX(o), oz = nowZ(o);
      const reach = need + look + 0.022;
      if (ox - p.x > reach || p.x - ox > reach || oz - p.z > reach || p.z - oz > reach) continue;
      near.push(ox, oz, need, o.mode === "idle" ? 1 : arriving);
    }
    if (!near.length) return;
    let best = 0, bestCost = Infinity;
    for (const off of OFFS) {
      const x0 = p.x + nx * off, z0 = p.z + nz * off;
      let hx = q[0] - x0, hz = q[1] - z0;
      const l = Math.hypot(hx, hz) || 1;
      const H = Math.min(look, l);
      const x1 = x0 + (hx / l) * H, z1 = z0 + (hz / l) * H;
      let cost = Math.abs(off) * 0.5;
      for (let i = 0; i < near.length; i += 4) {
        const ox = near[i], oz = near[i + 1], need = near[i + 2], wgt = near[i + 3];
        const c0 = Math.hypot(x0 - ox, z0 - oz) - need;
        if (c0 < 0) cost -= c0 * 80 * wgt;
        const c = segDist(x0, z0, x1, z1, ox, oz) - need;
        if (c < 0) cost -= c * 40 * wgt;
      }
      if (off) {
        const dev = segDist(p.sx, p.sz, q[0], q[1], x0, z0);
        if (dev > MAX_DEV) cost += (dev - MAX_DEV) * 60;
        if (canStand) { let ok = true; try { ok = canStand(p.islandId, x0, z0) !== false; } catch { ok = true; } if (!ok) cost += 1; }
      }
      if (cost < bestCost - 1e-9) { bestCost = cost; best = off; }
    }
    if (!best) return;
    const maxStep = (0.05 + 1.3 * speed) * dt;
    const mv = best > maxStep ? maxStep : best < -maxStep ? -maxStep : best;
    const x = p.x + nx * mv, z = p.z + nz * mv;
    if (canStand) { let ok = true; try { ok = canStand(p.islandId, x, z) !== false; } catch { ok = true; } if (!ok) return; }
    p.x = x; p.z = z;
  }

  function turnTo(p, want, dt, rate) {
    const d = wrapAngle(want - p.yaw);
    p.yaw = wrapAngle(p.yaw + d * Math.min(1, rate * dt));
  }

  function simulate(dt) {
    let removed = false;
    for (const p of order) {
      if (p.fadeV) {
        p.fade = clamp(p.fade + (p.fadeV * dt) / FADE, 0, 1);
        if (p.fadeV > 0 && p.fade >= 1) p.fadeV = 0;
        if (p.fadeV < 0 && p.fade <= 0) { p.mode = "gone"; removed = true; continue; }
      }
      switch (p.mode) {
        case "walk":
        case "leave":
        case "bridgeOut": {
          const done = advance(p, p.speed * dt, false);
          turnTo(p, p.wantYaw ?? p.yaw, dt, 14);
          if (done) {
            if (p.mode === "leave") { p.mode = "vanish"; p.fadeV = -1; }
            else if (p.mode === "bridgeOut" && p.bridge?.deck?.length >= 2) {
              const dk = p.bridge.deck;
              let bLen = 0;
              for (let i = 1; i < dk.length; i++) bLen += Math.hypot(dk[i][0] - dk[i - 1][0], dk[i][1] - dk[i - 1][1], dk[i][2] - dk[i - 1][2]);
              const dur = clamp(bLen / (WALK_SPEED * p.scale * 0.65), 1.0, 3.2);
              p.bridgeSpeed = bLen > 1e-5 ? bLen / dur : WALK_SPEED;
              p.wx = dk[0][0]; p.wy = dk[0][1]; p.wz = dk[0][2];
              p.btx = dk[1][0] - dk[0][0]; p.bty = dk[1][1] - dk[0][1]; p.btz = dk[1][2] - dk[0][2];
              p.bridgeI = 1;
              p.path = null;
              p.walkAmp = 0.42;
              p.mode = "bridge";
            } else if (p.loop) { p.path = p.loop; p.pathI = ((p.pathLoopI ?? 0) + 1) % p.loop.length; p.sx = p.x; p.sz = p.z; arrive(p); }
            else arrive(p);
          } else steer(p, dt, p.speed);
          break;
        }
        case "bridge": {
          const dk = p.bridge?.deck;
          if (!dk || dk.length < 2) { p.mode = "idle"; p.bridge = null; break; }
          let dist = p.bridgeSpeed * dt, moved = 0, guard = 0;
          while (dist > 1e-9 && p.bridgeI < dk.length && guard++ < 64) {
            const q = dk[p.bridgeI];
            const dx = q[0] - p.wx, dy = q[1] - p.wy, dz = q[2] - p.wz;
            const d = Math.hypot(dx, dy, dz);
            if (d > 1e-7) { p.btx = dx / d; p.bty = dy / d; p.btz = dz / d; }
            if (d <= dist) { p.wx = q[0]; p.wy = q[1]; p.wz = q[2]; dist -= d; moved += d; p.bridgeI++; }
            else { p.wx += (dx / d) * dist; p.wy += (dy / d) * dist; p.wz += (dz / d) * dist; moved += dist; dist = 0; }
          }
          const k = CU * p.scale;
          p.walkPhase += moved / (4 * dim.LEG * Math.sin(p.walkAmp) * k);
          if (p.bridgeI >= dk.length) {
            const br = p.bridge;
            p.bridge = null;
            p.islandId = br.toIslandId;
            p.x = +br.toEnd[0] || 0; p.z = +br.toEnd[1] || 0;
            p.loop = p.nextLoop; p.loopKey = p.nextLoopKey;
            p.nextLoop = null; p.nextLoopKey = "";
            if (p.loop) {
              const i = nearestLoopIndex(p);
              goTo(p, p.loop[i][0], p.loop[i][1], "walk");
              p.pathLoopI = i;
            } else goTo(p, p.tx, p.tz, "walk");
          }
          break;
        }
        case "loop": {
          if (!p.loop) { p.mode = "idle"; break; }
          p.path = p.loop;
          if (p.pauseT > 0) {
            p.pauseT -= dt;
            if (p.pauseT > 0 && crowded(p)) p.pauseT = 0;
            if (p.pauseT <= 0) startBlend(p);
            break;
          }
          advance(p, STROLL_SPEED * p.scale * dt, true);
          if (p.pauseT <= 0) steer(p, dt, STROLL_SPEED * p.scale);
          turnTo(p, p.wantYaw ?? p.yaw, dt, 6);
          break;
        }
        case "idle":
          turnTo(p, Number.isFinite(p.spec.facing) ? p.spec.facing : p.yaw, dt, 7);
          break;
        default: break;
      }
    }
    if (removed) {
      order = order.filter((p) => p.mode !== "gone");
      for (const [id, p] of persons) if (p.mode === "gone") persons.delete(id);
    }
  }

  // ---------------------------------------------------------------- pose → matrices
  const _q = new Quaternion();
  const _v = new Vector3();
  const _s = new Vector3();
  const _m = new Matrix4();
  const _w = new Matrix4();
  const R0 = new Matrix4();   // island-local spot → world (includes scale)
  const G0 = new Matrix4();   // the spot on the curved ground, tilted with the planet (M3b §12)
  const _gq = new Quaternion(), _gv = new Vector3(), ONE3 = new Vector3(1, 1, 1);
  const _bx = new Vector3(), _by = new Vector3(), _bz = new Vector3();
  const Rl = new Matrix4();   // person root (pacing, hop) in R0 space
  const Tl = new Matrix4();   // torso
  const Hl = new Matrix4();   // head
  const Al = new Matrix4();   // scratch (arms, legs, props)
  const Pl = new Matrix4();   // held prop
  const hand = [new Vector3(), new Vector3()];
  const elbow = new Vector3();
  const _pole = new Vector3();
  const legM = [new Matrix4(), new Matrix4()];
  const _ws = { u: 0.5, placed: 0, sink: 0.5, fresh: -1, cur: 0, next: 0, curSink: 0.5 };
  const _bp = new Float64Array(2);
  const SUB_BOX = 0.72; // a sub-agent's box, relative to a full-size one (on top of the 0.72 body scale)
  const TAU = Math.PI * 2;

  /**
   * Poses put hands on the M1 head (chin, sides of the head, beside it). For a pack whose head sits
   * elsewhere or is bigger, hand targets near the head are moved with it: a target is taken relative
   * to the M1 head (centre NECK + HEAD_CY, radii 10.6 × 9.7 × 10) and put at the same relative place
   * on the pack's head; below the shoulders nothing changes, between shoulder and neck it blends in.
   * Hands up there are also kept well in front of the head's middle (z ≥ cz + 0.85 rz): a pack's hair can
   * be much wider than the M1 head, and a hand beside the head would vanish in it.
   * RT = [on, cx, cy, cz, rx, ry, rz] in the torso frame (0 = off: the built-in pack).
   */
  const RT = new Float64Array(7);
  const RT_LO = DIM.SHOULDER_Y, RT_HI = DIM.NECK + 2, RT_C = DIM.NECK + DIM.HEAD_CY;
  function setRetarget(head, d) {
    if (!head) { RT[0] = 0; return; }
    RT[0] = 1; RT[1] = head.cx; RT[2] = d.NECK + head.cy; RT[3] = head.cz; RT[4] = head.rx; RT[5] = head.ry; RT[6] = head.rz;
  }
  function retargetHands(P) {
    for (let k = 0; k < 2; k++) {
      const o = k === 0 ? LX : RX;
      const x = P[o], y = P[o + 1], z = P[o + 2];
      const w = smooth((y - RT_LO) / (RT_HI - RT_LO));
      if (w <= 0) continue;
      const nx = RT[1] + (x / 10.6) * RT[4], ny = RT[2] + ((y - RT_C) / 9.7) * RT[5];
      let nz = RT[3] + (z / 10) * RT[6];
      const front = RT[3] + 0.85 * RT[6];
      if (nz < front) nz = front;
      P[o] = x + (nx - x) * w; P[o + 1] = y + (ny - y) * w; P[o + 2] = z + (nz - z) * w;
    }
  }

  // Transform helper. Parameters go through a shared Float64Array instead of function arguments:
  // doubles passed to a non-inlined call are boxed by V8, and this runs ~20 times per person per frame.
  // A = [tx, ty, tz, rx, ry, rz, sx, sy, sz]; rotation order XYZ (Rx·Ry·Rz) or YXZ (Ry·Rx·Rz), same
  // formulas as three's Matrix4.makeRotationFromEuler.
  const A = new Float64Array(9);
  const XYZ = 0, YXZ = 1;
  /** Reset rotation and scale in A (translation is written by the caller: A[0..2]). */
  function rs() { A[3] = 0; A[4] = 0; A[5] = 0; A[6] = 1; A[7] = 1; A[8] = 1; }
  function trsA(out, parent, order) {
    const te = _m.elements;
    const a = Math.cos(A[3]), b = Math.sin(A[3]), c = Math.cos(A[4]), d = Math.sin(A[4]), e = Math.cos(A[5]), f = Math.sin(A[5]);
    const sx = A[6], sy = A[7], sz = A[8];
    if (order === XYZ) {
      const ae = a * e, af = a * f, be = b * e, bf = b * f;
      te[0] = c * e * sx; te[4] = -c * f * sy; te[8] = d * sz;
      te[1] = (af + be * d) * sx; te[5] = (ae - bf * d) * sy; te[9] = -b * c * sz;
      te[2] = (bf - ae * d) * sx; te[6] = (be + af * d) * sy; te[10] = a * c * sz;
    } else {
      const ce = c * e, cf = c * f, de = d * e, df = d * f;
      te[0] = (ce + df * b) * sx; te[4] = (de * b - cf) * sy; te[8] = a * d * sz;
      te[1] = a * f * sx; te[5] = a * e * sy; te[9] = -b * sz;
      te[2] = (cf * b - de) * sx; te[6] = (df + ce * b) * sy; te[10] = a * c * sz;
    }
    te[3] = 0; te[7] = 0; te[11] = 0;
    te[12] = A[0]; te[13] = A[1]; te[14] = A[2]; te[15] = 1;
    if (parent) out.multiplyMatrices(parent, _m); else out.copy(_m);
    return out;
  }

  function put(part, local, color) {
    const i = part.n;
    if (i * 16 >= part.mat.length) return -1;
    part.n++;
    _w.multiplyMatrices(R0, local);
    _w.toArray(part.mat, i * 16);
    if (color && part.col) { part.col[i * 3] = color.r; part.col[i * 3 + 1] = color.g; part.col[i * 3 + 2] = color.b; }
    return i;
  }
  /** put() for hand / leg: side 0 = left (+X, as modelled), 1 = right (the mirror copy in sided geometry). */
  function putSided(part, local, color, side) {
    const i = put(part, local, color);
    if (i >= 0 && part.side) part.side[i] = side;
    return i;
  }

  /** out[0..2] = R0 · m · (0, y, 0): world position of a point on the local Y axis of m. */
  function worldOnAxis(out, m, y) {
    const e = m.elements;
    _v.x = e[4] * y + e[12]; _v.y = e[5] * y + e[13]; _v.z = e[6] * y + e[14];
    _v.applyMatrix4(R0);
    out[0] = _v.x; out[1] = _v.y; out[2] = _v.z;
  }

  /** Joint values for this frame into p.P (pose function, cross-faded from the snapshot); P[PT] = pose time. */
  function evalPose(p, tl) {
    const walking = isWalking(p);
    const tp = tl * p.rate + p.ph;
    ctx.prop = heldOf(p);
    ctx.sub = p.sub;
    ctx.walkPhase = p.walkPhase;
    ctx.walkAmp = p.walkAmp;
    ctx.stroll = p.mode === "loop";
    ctx.idleWalk = !walking && p.mode === "idle" && p.pose === "walk";
    ctx.unit = 1 / p.scale;
    ctx.dim = dim;
    ctx.seatH = seatH;
    ctx.exact = false;
    const P = p.P;
    const pose = walking ? "walk" : p.mode === "loop" ? "stand" : POSE_FNS[p.pose] ? p.pose : "stand"; // "stand": paused on a stroll
    POSE_FNS[pose](P, tp, ctx);
    p.exact = ctx.exact;
    // a data animation set overrides the joints it has keys for; a walk clip runs once per stride
    const clip = anims !== null ? anims.clips[pose] : undefined;
    if (clip !== undefined) {
      // hands that hold something in place (a box carried along, the antenna mast) stay where they are
      const held = heldOf(p);
      const keepHands = held !== null && ((pose === "walk" && HAND_PROPS.has(held)) || (pose === "stand" && held === "antenna"));
      applyClip(clip, P, walking && !ctx.idleWalk ? p.walkPhase * clip.duration : tp, keepHands);
    }
    if (RT[0] !== 0 && !ctx.exact) retargetHands(P);
    const w = smooth((tl - p.blendT0) / BLEND);
    if (w < 1) {
      const S = p.S;
      for (let i = 0; i < F.N; i++) P[i] = S[i] + (P[i] - S[i]) * w;
    }
    P[PT] = tp;
  }

  function writePerson(p, f, tl) {
    const P = p.P;
    evalPose(p, tl);
    const tp = P[PT];
    const walking = isWalking(p);
    const k = CU * p.scale * (p.fade < 1 ? backOut(p.fade) : 1);
    p.k = k;
    if (k <= 1e-7) return false;

    // R0: the spot on the island — on the ground under it, square to the planet there (M3b §12)
    if (p.mode === "bridge") {
      // walking on a bridge deck in world space: up = radial normal, forward = deck tangent
      _by.set(p.wx, p.wy, p.wz).normalize();
      _bz.set(p.btx, p.bty, p.btz).addScaledVector(_by, -(p.btx * _by.x + p.bty * _by.y + p.btz * _by.z));
      if (_bz.lengthSq() < 1e-8) _bz.set(0, 0, 1); else _bz.normalize();
      _bx.crossVectors(_by, _bz).normalize();
      const te = R0.elements;
      te[0] = _bx.x * k; te[1] = _bx.y * k; te[2] = _bx.z * k; te[3] = 0;
      te[4] = _by.x * k; te[5] = _by.y * k; te[6] = _by.z * k; te[7] = 0;
      te[8] = _bz.x * k; te[9] = _bz.y * k; te[10] = _bz.z * k; te[11] = 0;
      te[12] = p.wx + _by.x * 0.0012; te[13] = p.wy + _by.y * 0.0012; te[14] = p.wz + _by.z * 0.0012; te[15] = 1;
    } else if (f.groundAt) {
      _gv.set(p.x, f.groundAt(p.x, p.z), p.z);
      G0.compose(_gv, tiltAt(f.R, p.x, p.z, _gq), ONE3).premultiply(f.m);
      A[0] = 0; A[1] = 0; A[2] = 0; rs(); A[4] = p.yaw; A[6] = k; A[7] = k; A[8] = k;
      trsA(R0, G0, XYZ);
    } else {
      A[0] = p.x; A[1] = f.groundY; A[2] = p.z; rs(); A[4] = p.yaw; A[6] = k; A[7] = k; A[8] = k;
      trsA(R0, f.m, XYZ);
    }

    // root without the hop; legs and seat first, then snap the lowest point onto the ground (+ hop)
    A[0] = P[OX]; A[1] = 0; A[2] = P[OZ]; rs(); A[4] = P[YAW];
    trsA(Rl, null, XYZ);
    A[0] = 0; A[1] = P[HIP]; A[2] = 0; rs(); A[3] = P[LEAN]; A[4] = P[TWIST]; A[5] = P[ROLL];
    trsA(Tl, Rl, YXZ);
    let low = Infinity;
    const SHOE = dim.SHOE, SHOE_R = dim.SHOE_R;
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1;
      const L = legM[side];
      A[0] = sx * dim.HIP_X; A[1] = P[HIP]; A[2] = 0; rs();
      A[3] = -P[side === 0 ? LLP : RLP]; A[4] = sx * P[side === 0 ? LLY : RLY]; A[5] = sx * P[side === 0 ? LLS : RLS];
      trsA(L, Rl, YXZ);
      const e = L.elements;
      // the shoe ellipsoid (modelled on the left leg: mirrored in x for the right one)
      const cx = sx * SHOE[0];
      const yc = e[1] * cx + e[5] * SHOE[1] + e[9] * SHOE[2] + e[13];
      const q0 = SHOE_R[0] * e[1], q1 = SHOE_R[1] * e[5], q2 = SHOE_R[2] * e[9];
      const ext = Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2);
      if (yc - ext < low) low = yc - ext;
    }
    {
      const e = Tl.elements;
      const S = seatPts;
      for (let j = 0; j < S.length; j += 3) {
        const y = e[1] * S[j] + e[5] * S[j + 1] + e[9] * S[j + 2] + e[13];
        if (y < low) low = y;
      }
    }
    const hopY = P[BOB] > 0 ? P[BOB] : 0;
    const lift = hopY - low;
    Rl.elements[13] += lift; Tl.elements[13] += lift; legM[0].elements[13] += lift; legM[1].elements[13] += lift;
    p.lowY = hopY;
    p.hop = hopY;
    if (p.exact && lift !== 0) {
      // ground-referenced hands (a station pose): undo the lift, so they stay on the desk / lever / board
      const cL = Math.cos(P[LEAN]), sL = Math.sin(P[LEAN]);
      P[LY] -= lift * cL; P[LZ] += lift * sL; P[RY] -= lift * cL; P[RZ] += lift * sL;
    }
    const legs = B.leg;
    if (legs !== null) {
      const c = colorOf(p, legs.ck);
      putSided(legs, legM[0], c, 0);
      putSided(legs, legM[1], c, 1);
    }
    const br = P[BR];
    // torso (breathing squash and stretch)
    A[0] = 0; A[1] = 0; A[2] = 0; rs(); A[6] = 1 - br * 0.35; A[7] = 1 + br; A[8] = 1 - br * 0.35;
    put(B.torso, trsA(Al, Tl, XYZ), colorOf(p, B.torso.ck));
    // long hair at the back: follows the body, not the head's nods and turns
    const neckY = dim.NECK * (1 + br);
    if (B.hairBack !== null) {
      A[0] = 0; A[1] = neckY; A[2] = 0; rs();
      put(B.hairBack, trsA(Al, Tl, XYZ), colorOf(p, B.hairBack.ck));
    }
    // tail at the hip, swaying (with the stride while walking)
    if (B.tail !== null) {
      const sway = walking ? 0.22 * Math.sin(p.walkPhase * TAU) : 0.12 * Math.sin(tp * 1.9) + 0.05 * Math.sin(tp * 4.7);
      A[0] = 0; A[1] = 0; A[2] = 0; rs(); A[4] = sway; A[3] = 0.04 * Math.sin(tp * 2.3);
      put(B.tail, trsA(Al, Tl, YXZ), colorOf(p, B.tail.ck));
    }
    // head, hair, eyes
    A[0] = 0; A[1] = neckY; A[2] = 0; rs(); A[3] = P[HP]; A[4] = P[HY]; A[5] = P[HR];
    trsA(Hl, Tl, YXZ);
    put(B.head, Hl, colorOf(p, B.head.ck));
    const hair = B.hair;
    if (p.sub) { // hair squashed a little so it stays under the inverted stainless-steel bowl
      if (hair !== null) {
        A[0] = 0; A[1] = 0; A[2] = 0; rs(); A[7] = 0.86;
        put(hair, trsA(Al, Hl, XYZ), colorOf(p, hair.ck));
      }
      A[0] = 0; A[1] = hatDy; A[2] = 0; rs(); A[6] = hatScale; A[7] = hatScale; A[8] = hatScale;
      put(parts.subHat, trsA(Al, Hl, XYZ));
    } else if (hair !== null) put(hair, Hl, colorOf(p, hair.ck));
    if (B.eyes !== null) {
      A[0] = 0; A[1] = dim.EYE_Y; A[2] = dim.EYE_Z; rs(); A[7] = P[EYE] > 0.08 ? P[EYE] : 0.08;
      put(B.eyes, trsA(Al, Hl, XYZ), colorOf(p, B.eyes.ck));
    }
    // arms + hands (left = +X). A straight arm stretches a little (0.7–1.45×) so the hand lands on its
    // target; with an elbow bend (EL/ER > 0) the arm is drawn as two segments, the elbow pushed
    // towards the pose's pole direction (e.g. out to the side when clutching the head). The two
    // segments are the pack's armUpper / armLower when it has them, else `arm` twice; all three are
    // modelled ARM long and scaled to the segment.
    const ARM = dim.ARM;
    const arm = B.arm, up = B.armUpper, lo = B.armLower;
    const split = up !== null && lo !== null;
    const armC = colorOf(p, arm !== null ? arm.ck : split ? up.ck : 0);
    for (let side = 0; side < 2; side++) {
      const sx = side === 0 ? 1 : -1;
      const o = side === 0 ? LX : RX;
      const shx = sx * dim.SHOULDER_X, shy = dim.SHOULDER_Y * (1 + br);
      let dx = P[o] - shx, dy = P[o + 1] - shy, dz = P[o + 2];
      let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-5) { dx = 0; dy = -1; dz = 0; len = 1; }
      const h = hand[side];
      const bend = P[side === 0 ? EL : ER];
      const L = (len > ARM ? len : ARM) * (1 + 0.4 * bend); // bent arm: total length
      if (bend > 0.02 && L > len * 1.02 && len <= ARM * 1.6) {
        h.x = P[o]; h.y = P[o + 1]; h.z = P[o + 2];
        const ux = dx / len, uy = dy / len, uz = dz / len;
        const po = side === 0 ? LPX : RPX;
        let px = P[po], py = P[po + 1], pz = P[po + 2];
        const dot = px * ux + py * uy + pz * uz;
        px -= dot * ux; py -= dot * uy; pz -= dot * uz;
        let pl = Math.sqrt(px * px + py * py + pz * pz);
        if (pl < 1e-4) { px = sx; py = 0; pz = 0; pl = 1; }
        const half = L * 0.5, x = len * 0.5;
        const hh = Math.sqrt(half * half - x * x);
        elbow.x = shx + ux * x + (px / pl) * hh; elbow.y = shy + uy * x + (py / pl) * hh; elbow.z = uz * x + (pz / pl) * hh;
        const segY = half / ARM;
        // upper arm: shoulder → elbow
        _pole.x = elbow.x - shx; _pole.y = elbow.y - shy; _pole.z = elbow.z;
        _v.x = _pole.x / half; _v.y = _pole.y / half; _v.z = _pole.z / half;
        _q.setFromUnitVectors(DOWN, _v);
        _v.x = shx; _v.y = shy; _v.z = 0; _s.x = 1; _s.y = segY; _s.z = 1;
        _m.compose(_v, _q, _s);
        if (split || arm !== null) put(split ? up : arm, Al.multiplyMatrices(Tl, _m), armC);
        // forearm: elbow → hand
        _v.x = (h.x - elbow.x) / half; _v.y = (h.y - elbow.y) / half; _v.z = (h.z - elbow.z) / half;
        _q.setFromUnitVectors(DOWN, _v);
        _s.x = 1; _s.y = segY; _s.z = 1;
        _m.compose(elbow, _q, _s);
        if (split || arm !== null) put(split ? lo : arm, Al.multiplyMatrices(Tl, _m), split ? colorOf(p, lo.ck) : armC);
      } else {
        const l = len < armMin ? armMin : len > armMax ? armMax : len;
        _v.x = dx / len; _v.y = dy / len; _v.z = dz / len;
        _q.setFromUnitVectors(DOWN, _v);
        h.x = shx + _v.x * l; h.y = shy + _v.y * l; h.z = _v.z * l;
        if (arm !== null) {
          _v.x = shx; _v.y = shy; _v.z = 0;
          _s.x = 1; _s.y = l / ARM; _s.z = 1;
          _m.compose(_v, _q, _s);
          put(arm, Al.multiplyMatrices(Tl, _m), armC);
        } else if (split) { // no straight arm in the pack: both segments in a line
          const ex = _v.x * l * 0.5, ey = _v.y * l * 0.5, ez = _v.z * l * 0.5;
          _s.x = 1; _s.y = (l * 0.5) / ARM; _s.z = 1;
          _v.x = shx; _v.y = shy; _v.z = 0;
          _m.compose(_v, _q, _s);
          put(up, Al.multiplyMatrices(Tl, _m), armC);
          _v.x = shx + ex; _v.y = shy + ey; _v.z = ez;
          _m.compose(_v, _q, _s);
          put(lo, Al.multiplyMatrices(Tl, _m), colorOf(p, lo.ck));
        }
      }
      if (B.hand !== null) {
        A[0] = h.x; A[1] = h.y; A[2] = h.z; rs();
        putSided(B.hand, trsA(Al, Tl, XYZ), colorOf(p, B.hand.ck), side);
      }
    }
    // held props
    const prop = heldOf(p);
    if (prop !== null && HAND_PROPS.has(prop)) {
      const two = TWO_HANDED.has(prop);
      const h0 = hand[0], h1 = hand[1];
      A[0] = (two ? (h0.x + h1.x) * 0.5 : h1.x) + P[GX]; A[1] = (two ? (h0.y + h1.y) * 0.5 : h1.y) + P[GY]; A[2] = (two ? (h0.z + h1.z) * 0.5 : h1.z) + P[GZ]; rs();
      A[3] = P[QX]; A[4] = P[QY]; A[5] = P[QZ];
      if (prop === "box" && p.sub) { A[6] = SUB_BOX; A[7] = SUB_BOX; A[8] = SUB_BOX; } // small helper, small box
      put(parts[prop], trsA(Pl, Tl, XYZ));
      if (prop === "rod" && !walking) {
        // line straight down from the tip to the water, bobber on the surface (R0 space: +Y is up)
        const e = Pl.elements, T = DIM.ROD_TIP;
        const tx = e[4] * T + e[12], ty = e[5] * T + e[13], tz = e[6] * T + e[14];
        const lim = ty - 6;
        let water = (f.waterY - f.groundY) / k;
        if (water < -90) water = -90; else if (water > lim) water = lim;
        const yb = water + 0.45 * Math.sin(tp * 2.3) - 1.6 * P[PA] + 0.6;
        const len = ty - yb - 2.6;
        A[0] = tx; A[1] = ty; A[2] = tz; rs(); A[7] = len > 0.5 ? len : 0.5;
        put(parts.line, trsA(Al, null, XYZ));
        A[0] = tx; A[1] = yb; A[2] = tz; rs(); A[3] = 0.15 * Math.sin(tp * 1.7); A[5] = 0.15 * Math.sin(tp * 2.1);
        put(parts.bobber, trsA(Al, null, XYZ));
      }
      if (prop === "can" && !walking && P[PA] > 0.15) {
        // water from the rose down onto the flower bed (its soil, in this person's units)
        const e = Pl.elements, S = DIM.CAN_SPOUT;
        const tx = e[0] * S[0] + e[4] * S[1] + e[8] * S[2] + e[12];
        const ty = e[1] * S[0] + e[5] * S[1] + e[9] * S[2] + e[13];
        const tz = e[2] * S[0] + e[6] * S[1] + e[10] * S[2] + e[14];
        const soil = ST.flowers.soilY / p.scale;
        for (let j = 0; j < 3; j++) {
          const fr = (tp * 1.7 + j / 3) % 1;
          A[0] = tx + 0.4 * Math.sin(j * 2.1 + tp); A[1] = ty - (ty - soil) * fr; A[2] = tz + 1.2 * fr; rs();
          const sz = P[PA] * (1 - 0.3 * fr);
          A[6] = sz; A[7] = sz; A[8] = sz;
          put(parts.drops, trsA(Al, null, XYZ));
        }
      }
    }

    // ground props: only once arrived (pop in)
    if (!walking && p.mode === "idle" && (prop === "terminal" || prop === "antenna" || prop === "radio" || p.pose === "hammer")) {
      const pop = backOut((tl - p.arrivedAt) / 0.4);
      if (pop > 0.01) {
        if (prop === "terminal") {
          A[0] = DIM.TERMINAL[0]; A[1] = DIM.TERMINAL[1]; A[2] = DIM.TERMINAL[2]; rs(); A[6] = pop; A[7] = pop; A[8] = pop;
          trsA(Al, null, XYZ);
          put(parts.terminal, Al);
          const i = put(parts.screen, Al);
          if (i >= 0) {
            const fl = 0.78 + 0.18 * Math.sin(tp * 31) * Math.sin(tp * 17.3) + 0.22 * P[PA] * (Math.sin(tp * 9) > 0.6 ? 1 : 0);
            const c = parts.screen.col; c[i * 3] = fl; c[i * 3 + 1] = fl; c[i * 3 + 2] = fl;
          }
        } else if (prop === "radio") {
          const b = 1 + 0.05 * P[PA]; // thumping to the beat
          A[0] = DIM.RADIO[0]; A[1] = DIM.RADIO[1]; A[2] = DIM.RADIO[2]; rs(); A[4] = 0.04 * Math.sin(tp * 1.3);
          A[6] = pop * b; A[7] = pop / b; A[8] = pop * b;
          put(parts.radio, trsA(Al, null, XYZ));
        } else if (prop === "antenna") {
          const mx = DIM.MAST[0], mz = DIM.MAST[2];
          A[0] = mx; A[1] = DIM.MAST[1]; A[2] = mz; rs(); A[6] = pop; A[7] = pop; A[8] = pop;
          put(parts.mast, trsA(Al, null, XYZ));
          for (let j = 0; j < 3; j++) {
            const u = (tp * 0.5 + j / 3) % 1;
            const r = 3 + 30 * u;
            A[0] = mx; A[1] = DIM.MAST_TOP * pop + 1.5 * u; A[2] = mz; rs(); A[6] = r; A[7] = 14; A[8] = r;
            const i = put(parts.rings, trsA(Al, null, XYZ));
            if (i >= 0) ringFade.array[i] = (1 - u) ** 1.6 * smooth(u * 7) * pop;
          }
        }
        if (p.pose === "hammer") {
          wallState(tp, _ws);
          for (let b = 0; b < _ws.placed; b++) {
            brickPos(b, _bp);
            let s = pop;
            if (b === _ws.fresh) s *= 1 + 0.35 * (1 - smooth(_ws.u / 0.22));
            A[0] = _bp[0]; A[1] = _bp[1] * _ws.sink; A[2] = DIM.WALL[2]; rs(); A[6] = s; A[7] = s * _ws.sink; A[8] = s;
            put(parts.bricks, trsA(Al, null, XYZ), brickColors[(b * 7 + (p.seed & 3)) % brickColors.length]);
          }
        }
      }
    }

    // the moving bits of a station (static scenery, so in planet mm: × u = 1 / scale), once arrived
    if (!walking && p.mode === "idle" && (p.pose === "operate" || p.pose === "code" || p.pose === "whiteboard")) {
      const pop = backOut((tl - p.arrivedAt) / 0.4);
      const u = 1 / p.scale;
      if (pop > 0.01 && p.pose === "operate") {
        const L = ST.machine.lever;
        A[0] = L[0] * u; A[1] = L[1] * u; A[2] = L[2] * u; rs(); A[3] = -P[PA]; A[6] = u * pop; A[7] = u * pop; A[8] = u * pop;
        put(parts.lever, trsA(Al, null, XYZ));
      } else if (pop > 0.01 && p.pose === "code" && stationFx(p.spec?.look).screen) {
        const S = ST.desk.screen;
        A[0] = S[0] * u; A[1] = S[1] * u; A[2] = (S[2] - 0.05) * u; rs(); A[6] = u; A[7] = u * Math.min(1, pop); A[8] = u;
        const i = put(parts.monitor, trsA(Al, null, XYZ));
        if (i >= 0) {
          const fl = 0.8 + 0.14 * Math.sin(tp * 29) * Math.sin(tp * 13.7) + 0.18 * P[PA] * (Math.sin(tp * 11) > 0.5 ? 1 : 0);
          const c = parts.monitor.col; c[i * 3] = fl; c[i * 3 + 1] = fl; c[i * 3 + 2] = fl;
        }
      } else if (pop > 0.01 && p.pose === "whiteboard") {
        boardState(tp, _bs);
        const z = (ST.board.faceZ - 0.15) * u;
        for (let j = 0; j < BOARD_PLAN.length && j <= _bs.k; j++) {
          if (j === _bs.k && _bs.f < 0.02) continue;
          const st = BOARD_PLAN[j];
          const dx = st[2] - st[0], dy = st[3] - st[1];
          const full = Math.hypot(dx, dy) || 1;
          // start a little early and run a little long, so the corners close
          const len = full * (j < _bs.k ? 1 : _bs.f) + 0.4;
          A[0] = (st[0] - (dx / full) * 0.2) * u; A[1] = (st[1] - (dy / full) * 0.2) * u; A[2] = z; rs(); A[5] = Math.atan2(dy, dx);
          A[6] = len * u; A[7] = u; A[8] = u;
          put(parts.strokes, trsA(Al, null, XYZ), strokeColors[st[4]]);
        }
      }
    }

    // anchors (world): above the head (or stainless-steel bowl), and the chest for picking
    worldOnAxis(p.anchor, Hl, (p.sub ? Math.max(dim.HEAD_TOP, dim.HAT_TOP) : dim.HEAD_TOP) + 4);
    worldOnAxis(p.chest, Tl, 7);
    // effective island-local position (pacing offsets included)
    {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw), kk = CU * p.scale;
      p.lx = p.x + (P[OX] * c + P[OZ] * s) * kk;
      p.lz = p.z + (-P[OX] * s + P[OZ] * c) * kk;
    }
    return true;
  }

  /**
   * Each instanced attribute keeps one permanent update range (its clearUpdateRanges is a no-op), so
   * uploading only the used part allocates nothing per frame.
   */
  function ownRange(attr) {
    const range = { start: 0, count: 0 };
    attr.updateRanges.length = 0;
    attr.updateRanges.push(range);
    attr.clearUpdateRanges = noop;
    return range;
  }
  function noop() {}
  function markRange(attr, range, count) {
    range.count = count;
    attr.needsUpdate = true;
  }

  function finish() {
    for (const rec of bodyList) {
      const n = rec.n;
      for (const mesh of rec.meshes) { mesh.count = n; mesh.visible = n > 0; }
      if (!n) continue;
      markRange(rec.attrM, rec.rangeM, n * 16);
      if (rec.attrC) markRange(rec.attrC, rec.rangeC, n * 3);
      if (rec.attrS) markRange(rec.attrS, rec.rangeS, n);
    }
    for (const part of partList) {
      const mesh = part.mesh;
      mesh.count = part.n;
      mesh.visible = part.n > 0;
      if (!part.n) continue;
      markRange(mesh.instanceMatrix, part.rangeM, part.n * 16);
      if (part.col) markRange(mesh.instanceColor, part.rangeC, part.n * 3);
      if (part.name === "rings") markRange(ringFade, part.rangeF, part.n);
    }
    if (subHatOutline) {
      subHatOutline.count = parts.subHat.n;
      subHatOutline.visible = parts.subHat.n > 0;
    }
  }

  function update(t, dt) {
    if (!Number.isFinite(t)) t = 0;
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    now = t + ffOffset;
    stamp++;
    simulate(dt);
    for (const part of partList) part.n = 0;
    for (const rec of bodyList) rec.n = 0;
    let anyMoving = false;
    for (const p of order) {
      const f = frame(p.islandId);
      p.visible = f.ok;
      p.drawn = f.ok ? writePerson(p, f, now) : false;
      if (!anyMoving && (p.mode !== "idle" || p.fadeV || now - p.blendT0 < BLEND || !CALM.has(p.pose))) anyMoving = true;
    }
    moving = anyMoving;
    finish();
  }

  // ---------------------------------------------------------------- queries
  const _cp = new Vector3();
  const _pv = new Vector3();

  /**
   * Nearest person to a screen point: within 16 px of the chest, or within the body radius (on
   * screen) when zoomed in close enough for that to be bigger. Distances are normalised by each
   * person's own reach, so the one whose body you are on wins over a bigger one nearby.
   */
  function pick(sx, sy, camera, width, height) {
    if (!camera) return null;
    camera.updateMatrixWorld?.();
    _cp.setFromMatrixPosition(camera.matrixWorld);
    const persp = camera.isPerspectiveCamera === true;
    const pxPerUnit = persp ? height / (2 * Math.tan(((camera.fov ?? 36) * Math.PI) / 360)) : 0;
    let best = null, bestD = 1;
    for (const p of order) {
      if (!p.drawn || p.mode === "leave" || p.mode === "vanish") continue;
      const f = frames.get(p.islandId);
      if (!f || !f.ok) continue;
      const c = p.chest;
      if ((_cp.x - c[0]) * f.up.x + (_cp.y - c[1]) * f.up.y + (_cp.z - c[2]) * f.up.z <= 0) continue;
      let reach = PICK_PX;
      if (persp) {
        const dist = Math.hypot(_cp.x - c[0], _cp.y - c[1], _cp.z - c[2]);
        const r = (BODY * sizeOf(p) * 1.15 * pxPerUnit) / Math.max(1e-6, dist);
        if (r > reach) reach = r;
      }
      _pv.set(c[0], c[1], c[2]).project(camera);
      if (_pv.z > 1 || _pv.z < -1) continue;
      const x = (_pv.x * 0.5 + 0.5) * width, y = (-_pv.y * 0.5 + 0.5) * height;
      const d = ((x - sx) ** 2 + (y - sy) ** 2) / (reach * reach);
      if (d < bestD) { bestD = d; best = p.id; }
    }
    return best;
  }

  function anchorOf(id, out) {
    const p = persons.get(id);
    if (!p || !p.drawn || !out) return null;
    return out.set(p.anchor[0], p.anchor[1], p.anchor[2]);
  }

  /**
   * Debug positions, island-local. `y` is the lowest point of the body (soles, or the bottom when
   * sitting); `hop` is the current jump height. On the ground ⇔ |y − hop − groundY| is tiny.
   */
  function positions() {
    const tq = new Quaternion(), tv = new Vector3();
    return order.map((p) => {
      const f = frames.get(p.islandId);
      const k = p.k ?? CU * p.scale;
      const walking = isWalking(p);
      const x = p.drawn ? p.lx : p.x, z = p.drawn ? p.lz : p.z;
      // the lowest point, island-local: up from the ground under the spot, along the planet's normal there
      let g = f ? f.groundY : 0, y = g + p.lowY * k;
      if (f?.groundAt) {
        g = f.groundAt(p.x, p.z);
        tv.set(x - p.x, p.lowY * k, z - p.z).applyQuaternion(tiltAt(f.R, p.x, p.z, tq));
        y = g + tv.y;
        g = f.groundAt(x, z);
      }
      return {
        id: p.id, islandId: p.islandId, x, y, z,
        pose: walking ? "walk" : p.mode === "loop" ? "stand" : p.pose, walking,
        hop: p.hop * k, groundY: g, mode: p.mode, visible: p.drawn, scale: p.scale, sub: p.sub,
        seated: !walking && SEATED.has(p.pose), prop: p.prop,
        roaming: p.mode === "loop", onBridge: p.mode === "bridge", fading: p.fade < 1 || p.fadeV !== 0 || p.mode === "vanish",
      };
    });
  }

  function fastForward(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    const step = 1 / 20;
    let left = Math.min(seconds, 3600);
    while (left > 1e-9) {
      const d = Math.min(step, left);
      ffOffset += d; now += d;
      simulate(d);
      left -= d;
    }
    ffOffset += seconds - Math.min(seconds, 3600);
  }

  function stats() {
    let calls = 0, shadowCalls = 0, instances = 0, outlineCalls = 0, meshes = partList.length + (subHatOutline ? 1 : 0);
    for (const r of bodyList) {
      meshes += r.meshes.length;
      if (!r.n) continue;
      instances += r.n;
      for (const m of r.meshes) { calls++; if (m.castShadow) shadowCalls++; if (m.material.side === 1) outlineCalls++; }
    }
    for (const p of partList) if (p.n) { calls++; instances += p.n; if (p.shadow) shadowCalls++; }
    if (subHatOutline && parts.subHat.n) { calls++; outlineCalls++; }
    return {
      people: persons.size, calls, shadowCalls, outlineCalls, instances, meshes, capacity: cap,
      pack: pack.id, shading: pack.look.shading, anims: anims ? anims.id : "default", trianglesPerPerson: pack.triangles,
    };
  }

  // ---------------------------------------------------------------- packs, animation sets, light
  const info = () => ({
    id: pack.id, name: pack.name, kind: pack.kind, shading: pack.look.shading, outline: !!pack.look.outline, bodyRadius: pack.bodyRadius ?? BODY_CU, scale: packScale,
    // standing height in character units × the pack's scale (sole to the top of the hair): the scene sizes doors by it
    height: (dim.LEG + dim.NECK + dim.HEAD_TOP) * packScale,
    slots: bodyList.map((r) => r.name), triangles: pack.triangles, warnings: [...(pack.warnings ?? [])],
  });

  /**
   * Switch the character pack: "chibi" / { kind: "builtin" } / null → M1's people; a "parts" pack
   * description ({ ...pack.json, base }) → loaded from its glb. Resolves to the pack's info once it
   * is on screen ({ superseded: true } if another switch started meanwhile); rejects if it cannot be
   * loaded, and the people keep the pack they have.
   */
  async function setPack(desc) {
    const token = ++packToken;
    const builtin = desc == null || desc === "chibi" || desc.id === "chibi" || desc.kind === "builtin";
    const next = builtin ? chibi : await loadPartsPack(desc, { fetchImpl });
    if (disposed || token !== packToken) {
      if (next !== chibi && next !== pack) next.dispose();
      return { superseded: true };
    }
    if (next !== pack) usePack(next);
    return info();
  }

  /** Switch the animation set: null / "default" → poses.js; an anims.json object → its clips. */
  function setAnims(json) {
    const next = json == null || json === "default" || json.id === "default" ? null : compileAnimSet(json);
    anims = next;
    for (const p of persons.values()) startBlend(p); // cross-fade into the new moves
    return next ? { id: next.id, name: next.name, poses: next.poses, warnings: next.warnings } : { id: "default", name: "默认", poses: [], warnings: [] };
  }

  /** Day/night colour for toon, outline-free unlit and face parts (1,1,1 = full day). */
  function setLight(color) {
    if (color && Number.isFinite(color.r)) U.uLight.value.setRGB(color.r, color.g, color.b);
  }

  let disposed = false;
  function dispose() {
    disposed = true;
    packToken++;
    disposeBody();
    disposeSubHatOutline();
    for (const m of packMats) m.dispose();
    packMats = [];
    if (pack.kind !== "builtin") pack.dispose();
    for (const p of partList) { scene?.remove(p.mesh); p.mesh.dispose(); }
    partList.length = 0;
    for (const g of Object.values(geos)) g.dispose();
    for (const m of Object.values(mats)) { m.userData?.ownedMatcap?.dispose?.(); m.dispose(); }
    persons.clear(); order = []; frames.clear();
  }

  return {
    setPeople,
    update,
    isMoving: () => moving,
    anchorOf,
    pick,
    positions,
    fastForward,
    stats,
    dispose,
    setPack,
    setAnims,
    setLight,
    pack: info,
    anims: () => (anims ? { id: anims.id, name: anims.name, poses: anims.poses } : { id: "default", name: "默认", poses: [] }),
    /** Debug: every InstancedMesh (body slots with their material groups and outlines, then props). */
    meshes: () => [...bodyList.flatMap((r) => r.meshes), ...partList.map((p) => p.mesh), ...(subHatOutline ? [subHatOutline] : [])],
    __order: () => order, // DEBUG-REMOVE
    __pack: () => pack, // DEBUG-REMOVE
  };
}

// ---------------------------------------------------------------- the built-in pack
// points on the rounded bottom of the M1 torso (torso frame) for the seat contact
const SEAT_DEFAULT = [0, DIM.TORSO_BOTTOM, 0, 3.4, -2.9, 0, -3.4, -2.9, 0, 0, -2.9, 3.4, 0, -2.9, -3.4, 0, -1.6, 5.5, 0, -1.6, -5.5];
function seatDefault(d) {
  if (d.TORSO_BOTTOM === DIM.TORSO_BOTTOM) return SEAT_DEFAULT;
  const s = SEAT_DEFAULT.slice();
  s[1] = d.TORSO_BOTTOM;
  return s;
}

function chibiPack(geos, mats) {
  const slots = {};
  let triangles = 0;
  for (const [slot, [g, m, ck, shadow]] of Object.entries(CHIBI_SLOTS)) {
    const geo = geos[g];
    slots[slot] = {
      groups: [{ geometry: geo, material: mats[m], castShadow: shadow }], sided: false, shadow, colorKey: ck,
      outlines: [], inks: [],
    };
    triangles += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * (slot === "arm" ? 2 : SLOT_PER[slot]);
  }
  return {
    id: "chibi", name: "Q 版小人", kind: "builtin", look: { shading: "standard", outline: null, shadow: null },
    dims: DIM, seat: null, bodyRadius: BODY_CU, tint: null, hat: { scale: 1, dy: 0 }, slots, triangles: Math.round(triangles), warnings: [],
  };
}

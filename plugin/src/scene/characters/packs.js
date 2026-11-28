/**
 * Character packs (docs/M2-character-packs.md §1–2): turn a pack description into the body-part
 * geometries the character layer instances.
 *
 *   { id: "chibi", kind: "builtin" }      M1's code-built people (characters/index.js builds those)
 *   { ...pack.json, base }                kind "parts": one glTF node per part slot in `model`;
 *                                         a file's URL is base + encodeURIComponent(file)
 *
 * Every node's mesh (and the meshes below it, in the node's frame) becomes the part: vertices are in
 * the node's local frame (its rotation and scale are kept, its position is dropped: the local origin
 * is the slot's origin, table §1), units cu. Primitives are merged per kind of material so a slot
 * costs one draw call per kind: lit (vertex colour × base colour), lit with a texture, unlit
 * (KHR_materials_unlit), unlit with a texture. hand and leg are modelled on the left (+X); the right
 * one is their mirror image ("sided" geometry, see materials.js).
 *
 * glTF material extras are toon hints from the exporter: toonShadow "none" (no light/shadow split,
 * e.g. the face) or "#RRGGBB" (this part's shadow multiplier instead of look.shadow), outline "none"
 * or "#RRGGBB" (this part's outline colour). Shadow colours are raw linear multipliers, not sRGB.
 * Arm segments (arm, armUpper, armLower) are all modelled ARM long and scaled to the segment length.
 */
import { BufferAttribute, BufferGeometry, Color, LoadingManager, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DIM } from "./geometry.js";

export const RIG = "chibi-rig-1";
export const BODY_SLOTS = ["torso", "head", "hair", "hairBack", "eyes", "arm", "armUpper", "armLower", "hand", "leg", "tail"];
export const SIDED_SLOTS = new Set(["hand", "leg"]);
const REQUIRED = ["torso", "head", "leg"];
/** DIM keys a pack may override (the props' dimensions stay the layer's own). */
const DIM_KEYS = ["LEG", "HIP_X", "TORSO_BOTTOM", "NECK", "SHOULDER_X", "SHOULDER_Y", "ARM", "HEAD_CY", "EYE_Y", "EYE_Z", "HEAD_TOP", "HAT_TOP", "SHOE", "SHOE_R"];
const MAX_TRIANGLES = 8000;

const finite = (x) => typeof x === "number" && Number.isFinite(x);
const vec3 = (a) => Array.isArray(a) && a.length === 3 && a.every(finite);

/** Look of a pack: shading "standard" | "toon", outline { color, width } (toon only), shadow multiplier ("#RRGGBB", raw). */
export function normLook(look) {
  const toon = look?.shading === "toon";
  const o = look?.outline;
  const width = finite(o?.width) ? Math.max(0, Math.min(3, o.width)) : 0.45;
  return {
    shading: toon ? "toon" : "standard",
    outline: toon && o !== null && width > 0 ? { color: colorOr(o?.color, "#15132A"), width } : null,
    shadow: colorOr(look?.shadow, "#9496CC"),
  };
}
function colorOr(c, fallback) {
  if (typeof c !== "string" || !/^#?[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c.trim())) return fallback;
  return c.trim().startsWith("#") ? c.trim() : `#${c.trim()}`;
}

/** pack.json "dims": known keys with finite values only, merged over DIM. */
export function mergeDims(dims) {
  const out = { ...DIM, SHOE: [...DIM.SHOE], SHOE_R: [...DIM.SHOE_R] };
  if (!dims || typeof dims !== "object") return out;
  for (const k of DIM_KEYS) {
    const v = dims[k];
    if (k === "SHOE" || k === "SHOE_R") { if (vec3(v)) out[k] = [...v]; } else if (finite(v)) out[k] = v;
  }
  return out;
}

/**
 * Seat contact points (torso frame) as a flat array: whichever is lowest touches the ground. A list
 * of four or more points is taken as it is (a hem traced all round); with fewer, each point also
 * counts with its quarter turns about the vertical axis, so a hem given at one side counts all round.
 */
export function seatPoints(seat) {
  if (!Array.isArray(seat)) return null;
  const pts = seat.filter(vec3);
  const out = [];
  for (const [x, y, z] of pts) {
    const turns = pts.length >= 4 ? [[x, z]] : [[x, z], [-z, x], [-x, -z], [z, -x]];
    for (const [a, b] of turns) out.push(a, y, b);
  }
  return out.length ? out : null;
}

/** A toon hint from material extras: "none", a "#RRGGBB" colour, or null when absent / unreadable. */
function hint(v) {
  if (v === "none") return "none";
  return typeof v === "string" ? colorOr(v, null) : null;
}

export function normTint(tint) {
  if (!tint || typeof tint !== "object" || !Array.isArray(tint.parts)) return null;
  const parts = new Set(tint.parts.filter((s) => BODY_SLOTS.includes(s)));
  const palette = Array.isArray(tint.palette) ? tint.palette.map((c) => colorOr(c, null)).filter(Boolean).map((c) => new Color(c)) : [];
  return parts.size ? { parts, palette } : null;
}

// ---------------------------------------------------------------- geometry helpers
const _m = new Matrix4();
const _n = new Matrix4();
const _v = new Vector3();
const _c = new Color();

/** Flat arrays of one primitive, transformed into the part frame; colour = vertex colour × base colour. */
function extract(mesh, rel) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  if (!pos) return null;
  if (!g.attributes.normal) g.computeVertexNormals();
  const nor = g.attributes.normal;
  const col = g.attributes.color;
  const uv = g.attributes.uv;
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const base = mat?.color ?? _c.setRGB(1, 1, 1);
  const n = pos.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), T = uv ? new Float32Array(n * 2) : null;
  _n.copy(rel).invert().transpose();
  const flip = rel.determinant() < 0;
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i).applyMatrix4(rel);
    P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
    _v.fromBufferAttribute(nor, i).applyMatrix4(_n).normalize();
    N[i * 3] = _v.x; N[i * 3 + 1] = _v.y; N[i * 3 + 2] = _v.z;
    const r = col ? col.getX(i) : 1, gg = col ? col.getY(i) : 1, b = col ? col.getZ(i) : 1;
    C[i * 3] = r * base.r; C[i * 3 + 1] = gg * base.g; C[i * 3 + 2] = b * base.b;
    if (T) { T[i * 2] = uv.getX(i); T[i * 2 + 1] = uv.getY(i); }
  }
  let I;
  if (g.index) I = Uint32Array.from(g.index.array);
  else { I = new Uint32Array(n); for (let i = 0; i < n; i++) I[i] = i; }
  if (flip) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  return { P, N, C, T, I };
}

/** Concatenate flat parts (optionally with their X-mirror images, tagged aPart 0 / 1) into one geometry. */
function build(parts, { uv = false, color = true, sided = false } = {}) {
  const list = sided ? [...parts.map((p) => ({ ...p, part: 0 })), ...parts.map((p) => ({ ...mirror(p), part: 1 }))] : parts;
  let nv = 0, ni = 0;
  for (const p of list) { nv += p.P.length / 3; ni += p.I.length; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
  const C = color ? new Float32Array(nv * 3) : null, T = uv ? new Float32Array(nv * 2) : null;
  const S = sided ? new Float32Array(nv) : null;
  const I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of list) {
    const n = p.P.length / 3;
    P.set(p.P, ov * 3); N.set(p.N, ov * 3);
    if (C) C.set(p.C, ov * 3);
    if (T && p.T) T.set(p.T, ov * 2);
    if (S) S.fill(p.part, ov, ov + n);
    for (let i = 0; i < p.I.length; i++) I[oi + i] = p.I[i] + ov;
    ov += n; oi += p.I.length;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(P, 3));
  g.setAttribute("normal", new BufferAttribute(N, 3));
  if (C) g.setAttribute("color", new BufferAttribute(C, 3));
  if (T) g.setAttribute("uv", new BufferAttribute(T, 2));
  if (S) g.setAttribute("aPart", new BufferAttribute(S, 1));
  g.setIndex(new BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

function mirror(p) {
  const P = p.P.slice(), N = p.N.slice(), I = p.I.slice();
  for (let i = 0; i < P.length; i += 3) { P[i] = -P[i]; N[i] = -N[i]; }
  for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  return { ...p, P, N, I };
}

/** Normals averaged over vertices at the same place, so the hull does not split at hard edges. */
function smoothNormals(p) {
  const n = p.P.length / 3;
  const key = (i) => `${Math.round(p.P[i * 3] * 200)},${Math.round(p.P[i * 3 + 1] * 200)},${Math.round(p.P[i * 3 + 2] * 200)}`;
  const acc = new Map();
  for (let i = 0; i < n; i++) {
    const k = key(i);
    let a = acc.get(k);
    if (!a) { a = [0, 0, 0]; acc.set(k, a); }
    a[0] += p.N[i * 3]; a[1] += p.N[i * 3 + 1]; a[2] += p.N[i * 3 + 2];
  }
  const N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = acc.get(key(i));
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    N[i * 3] = a[0] / l; N[i * 3 + 1] = a[1] / l; N[i * 3 + 2] = a[2] / l;
  }
  return { P: p.P, N, I: p.I };
}

function bbox(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.P.length; i += 3) {
    for (let k = 0; k < 3; k++) { const v = p.P[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return min[0] <= max[0] ? { min, max } : null;
}

/** Shoe ellipsoid (leg frame) from the bottom of the leg geometry: used to put the feet on the ground. */
function footOf(parts) {
  const b = bbox(parts);
  if (!b) return null;
  const h = Math.min(4.5, (b.max[1] - b.min[1]) * 0.35);
  const lim = b.min[1] + h;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.P.length; i += 3) {
    if (p.P[i + 1] > lim) continue;
    for (let k = 0; k < 3; k++) { const v = p.P[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  }
  return {
    SHOE: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    SHOE_R: [Math.max(0.3, (max[0] - min[0]) / 2), Math.max(0.3, (max[1] - min[1]) / 2), Math.max(0.3, (max[2] - min[2]) / 2)],
  };
}

const sanitize = (s) => String(s).replace(/\s/g, "_").replace(/[[\]\\.:/]/g, "");

/** The glTF node for a part: by its original name, else by three's sanitized name. */
function findNode(root, name) {
  let hit = null;
  root.traverse((o) => { if (!hit && o.userData?.name === name) hit = o; });
  if (!hit) { const s = sanitize(name); root.traverse((o) => { if (!hit && o.name === s) hit = o; }); }
  return hit;
}

/** Primitives of one part, grouped by kind of material. */
function collectSlot(node) {
  node.updateMatrixWorld(true);
  // the part frame: the node's own rotation and scale, without its position
  const frame = new Matrix4().compose(new Vector3(), node.quaternion, node.scale);
  const toNode = new Matrix4().copy(node.matrixWorld).invert();
  const groups = new Map();
  node.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const rel = new Matrix4().multiplyMatrices(frame, _m.multiplyMatrices(toNode, o.matrixWorld));
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const unlit = !!mat?.isMeshBasicMaterial;
    const map = mat?.map ?? null;
    // glTF alphaMode MASK -> alphaTest, BLEND -> transparent; doubleSided
    const alphaTest = mat?.alphaTest > 0 ? mat.alphaTest : 0;
    const transparent = !!mat?.transparent;
    const doubleSided = mat?.side === 2;
    const ex = mat?.userData ?? {};
    const shadow = hint(ex.toonShadow), outline = hint(ex.outline);
    const key = `${unlit ? "u" : "l"}:${map ? map.uuid : "-"}:${alphaTest}:${transparent ? 1 : 0}:${doubleSided ? 1 : 0}:${shadow}:${outline}`;
    const flat = extract(o, rel);
    if (!flat) return;
    if (!groups.has(key)) groups.set(key, { unlit, map, alphaTest, transparent, doubleSided, shadow, outline, parts: [] });
    groups.get(key).parts.push(flat);
  });
  return [...groups.values()];
}

/**
 * Load a "parts" pack. desc: pack.json contents plus `base`. fetchImpl defaults to window.fetch (the
 * harness answers the pack routes there). Resolves to the layer's pack object; rejects with a
 * readable message.
 */
export async function loadPartsPack(desc, { fetchImpl } = {}) {
  if (!desc || desc.kind !== "parts") throw new Error("不是模型包（kind 应为 parts）");
  if (desc.rig && desc.rig !== RIG) throw new Error(`骨架 ${desc.rig} 不支持（需要 ${RIG}）`);
  if (!desc.parts || typeof desc.parts !== "object") throw new Error("pack.json 缺少 parts");
  const base = typeof desc.base === "string" ? desc.base : "";
  const urlOf = (file) => base + encodeURIComponent(file);
  const f = fetchImpl ?? ((u, o) => fetch(u, o));
  const res = await f(urlOf(desc.model || "model.glb"), { credentials: "same-origin", cache: "no-cache" });
  if (!res.ok) throw new Error(`模型文件读不到（HTTP ${res.status}）`);
  const buf = await res.arrayBuffer();
  const manager = new LoadingManager();
  // relative resources (a .gltf's .bin, external textures) resolve through the pack's file route
  manager.setURLModifier((u) => (/^(data:|blob:|https?:|\/)/.test(u) ? u : urlOf(decodeURIComponent(u))));
  const loader = new GLTFLoader(manager);
  const gltf = await loader.parseAsync(buf, "");
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const slots = {};
  const warnings = [];
  const textures = new Set();
  const flats = {};
  for (const slot of BODY_SLOTS) {
    const name = desc.parts[slot];
    if (typeof name !== "string" || !name) continue;
    const node = findNode(root, name);
    if (!node) { warnings.push(`没有节点 ${name}（${slot}）`); continue; }
    const groups = collectSlot(node);
    if (!groups.length) { warnings.push(`节点 ${name} 没有网格`); continue; }
    flats[slot] = groups.flatMap((g) => g.parts);
    const sided = SIDED_SLOTS.has(slot);
    const out = [];
    for (const g of groups) {
      if (g.map) textures.add(g.map);
      out.push({
        geometry: build(g.parts, { uv: !!g.map, sided }), unlit: g.unlit, map: g.map,
        alphaTest: g.alphaTest, transparent: g.transparent, doubleSided: g.doubleSided, shadow: g.shadow,
      });
    }
    // outline hulls, one per outline colour (null = the pack's): every opaque primitive, except
    // unlit ones (eyes) unless they ask for one, and those whose extras say outline "none"
    const hulls = new Map();
    for (const g of groups) {
      if (g.outline === "none" || g.alphaTest || g.transparent || (g.unlit && !g.outline)) continue;
      if (!hulls.has(g.outline)) hulls.set(g.outline, []);
      hulls.get(g.outline).push(...g.parts);
    }
    let tris = 0;
    for (const p of flats[slot]) tris += p.I.length / 3;
    slots[slot] = {
      groups: out, sided, triangles: tris,
      outlines: [...hulls].map(([color, parts]) => ({ color, geometry: build(parts.map(smoothNormals), { color: false, sided }) })),
    };
  }
  for (const s of REQUIRED) if (!slots[s]) throw new Error(`模型缺少必需的零件 ${s}`);
  if (!slots.arm && !(slots.armUpper && slots.armLower)) warnings.push("没有手臂零件（arm 或 armUpper + armLower）");

  // dims: pack.json first, then what the geometry says (feet, top of the head), then the default rig
  const dims = mergeDims(desc.dims);
  const given = desc.dims && typeof desc.dims === "object" ? desc.dims : {};
  const foot = flats.leg ? footOf(flats.leg) : null;
  if (foot && !vec3(given.SHOE)) dims.SHOE = foot.SHOE;
  if (foot && !vec3(given.SHOE_R)) dims.SHOE_R = foot.SHOE_R;
  const headBox = bbox([...(flats.head ?? []), ...(flats.hair ?? [])]);
  if (headBox && !finite(given.HEAD_TOP)) dims.HEAD_TOP = headBox.max[1];
  const skull = bbox(flats.head ?? []);
  if (skull && !finite(given.HEAD_CY)) dims.HEAD_CY = (skull.min[1] + skull.max[1]) / 2;
  // where the head is and how big (neck frame): hand targets near the head are moved onto this one
  const head = skull ? {
    cx: (skull.min[0] + skull.max[0]) / 2, cy: (skull.min[1] + skull.max[1]) / 2, cz: (skull.min[2] + skull.max[2]) / 2,
    rx: (skull.max[0] - skull.min[0]) / 2, ry: (skull.max[1] - skull.min[1]) / 2, rz: (skull.max[2] - skull.min[2]) / 2,
  } : null;
  const torsoBox = bbox(flats.torso ?? []);
  if (torsoBox && !finite(given.TORSO_BOTTOM)) dims.TORSO_BOTTOM = torsoBox.min[1];
  // a sub-agent's hard hat is made for the M1 head (half-width 10.6): fit it to this head (hair that
  // sticks out at the sides, twin tails and the like, stays outside it)
  const halfW = skull ? Math.max(-skull.min[0], skull.max[0]) : 10.6;
  const hatScale = Math.max(0.7, Math.min(1.6, halfW / 10.6));
  if (!finite(given.HAT_TOP)) dims.HAT_TOP = Math.max(dims.HEAD_TOP + 1, DIM.HAT_TOP * hatScale + (dims.HEAD_CY - DIM.HEAD_CY * hatScale));

  // drawn per person: everything once, hands and legs twice, two arms (straight, or upper + lower)
  const tri = (k) => slots[k]?.triangles ?? 0;
  let triangles = 0;
  for (const [slot, s] of Object.entries(slots)) if (!slot.startsWith("arm")) triangles += s.triangles * (slot === "hand" || slot === "leg" ? 2 : 1);
  triangles += 2 * Math.max(tri("arm"), tri("armUpper") + tri("armLower"));
  if (triangles > MAX_TRIANGLES) warnings.push(`一个人 ${triangles} 个三角形，超过 ${MAX_TRIANGLES}`);

  return {
    id: String(desc.id ?? "pack"),
    name: typeof desc.name === "string" ? desc.name : String(desc.id ?? "pack"),
    kind: "parts",
    look: normLook(desc.look),
    dims,
    seat: seatPoints(desc.seat),
    bodyRadius: finite(desc.bodyRadius) && desc.bodyRadius > 2 && desc.bodyRadius < 30 ? desc.bodyRadius : 9,
    // render scale for everyone wearing this pack (people wider than the scene's spacing are drawn smaller)
    scale: finite(desc.scale) && desc.scale >= 0.4 && desc.scale <= 1.5 ? desc.scale : 1,
    tint: normTint(desc.tint),
    hat: { scale: hatScale, dy: dims.HEAD_CY - DIM.HEAD_CY * hatScale },
    head,
    slots,
    triangles,
    warnings,
    dispose() {
      for (const s of Object.values(slots)) { for (const g of s.groups) g.geometry.dispose(); for (const o of s.outlines) o.geometry.dispose(); }
      for (const t of textures) t.dispose();
    },
  };
}

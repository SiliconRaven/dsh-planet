/**
 * Homes (docs/M3b-world.md §2, §3.3, §4): sized from the scale table (scale.js), so a person walks in
 * through the door — door ≥ 1.25 × person, one storey ≈ 1.6 × person, window sills at chest height.
 *
 * A house style is a function (kit, S, h) → { chimney, glow, door, top } that models one house in its
 * own frame (+Z = front, the door; y = 0 on the ground) with the kit (kit.js);
 * h = { floors, pal, rnd, w, d, snow }. The door contract is the same for every style: the door is
 * centred on x = 0 in the front wall at z = d / 2 (door.z a hair in front), at least S.door tall and
 * wide, so the layout's door point (S.step in front of the wall) is in the doorway.
 *
 *   cottage        欧式小屋   gabled plaster house, tiled roof, flower boxes
 *   wafu           和风町屋   dark kawara hip roof, wooden lattice, pent roofs between storeys, noren
 *   nordic         北欧木屋   steep gable, vertical board-and-batten in a strong colour, white trim
 *   mediterranean  地中海     white stacked cubes with terraces, a blue dome or a flat roof, arches
 *   steampunk      蒸汽工坊   brick and iron, barrel roof, chimney stacks, a gear, pipes, portholes
 *   mushroom       童话蘑菇屋 a round stem with a big dotted cap, round windows, a rounded door
 *   chinese        新中式     horse-head walls, flying eaves, red columns, lattice glass (guofeng.js)
 *   outpost        工业前哨   prefab modules, hazard stripes, pipes, solar, status lights (outpost.js)
 *
 *   cyberpunk      赛博朋克   staggered street modules, illuminated signs and external service lines
 *   medieval       中世纪     a stone gatehouse, jettied timber storeys and a round corner tower
 *   research       研究所     white glazed galleries and a domed laboratory bay
 *
 * Level 1 homes are tents, one per style (tentFor). LOW_HOMES: the overview model of each, a few
 * hundred triangles that still read as their style from space.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, Matrix4, Quaternion,
  Shape, SphereGeometry, TorusGeometry, Vector3,
} from "three";
import { MAT, T, TAU } from "./geo.js";
import { UV } from "./kit.js";
import { CHINESE_SIZE, chinese, chineseHut, hutSize, roofFace, lowChinese, lowHut } from "./guofeng.js";
import { OUTPOST_SIZE, lowOutpost, lowShelter, outpost, outpostShelter, shelterSize } from "./outpost.js";

import { wallAt, sashGlass } from "./house-parts.js";
import { CYBER_SIZE, cyberpunk, capsule, capsuleSize, cyberLotSize, lowCyberpunk, lowCapsule } from "./cyberpunk.js";
import { MEDIEVAL_SIZE, medieval, croft, croftSize, lowMedieval, lowCroft } from "./medieval.js";
import { RESEARCH_SIZE, research, fieldStation, fieldStationSize, lowResearch, lowFieldStation } from "./research.js";
import { steamTerrace, lowSteamTerrace } from "./steam-terrace.js";

const C = (hex) => new Color(hex);
/** a colour nudged by up to ±k in lightness (houses on one island are never quite the same) */
function vary(hex, rnd, k = 0.06) {
  const c = C(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL((hsl.h + (rnd() - 0.5) * 0.02 + 1) % 1, Math.min(1, hsl.s * (0.94 + rnd() * 0.12)), Math.min(0.95, Math.max(0.05, hsl.l + (rnd() - 0.5) * 2 * k)));
  return c.getHex();
}
const mixHex = (a, b, t) => C(a).lerp(C(b), t).getHex();
const SNOW = 0xf4f8fd;
const PANE = 0xa8dcf7;

/** Per style: width / depth (× person), roof height (× person), how much wider each storey makes it. */
const SIZES = {
  cottage: { w: 2.05, d: 1.75, roof: 0.95 },
  wafu: { w: 2.2, d: 1.75, roof: 0.82 },
  nordic: { w: 1.9, d: 1.75, roof: 1.4 },
  mediterranean: { w: 2.0, d: 1.8, roof: 0.75 },
  steampunk: { w: 2.1, d: 1.8, roof: 1.25 },
  mushroom: { w: 2.45, d: 1.9, roof: 1.1 },
  chinese: CHINESE_SIZE,
  outpost: OUTPOST_SIZE,
  cyberpunk: CYBER_SIZE, medieval: MEDIEVAL_SIZE, research: RESEARCH_SIZE,
};

/** Footprint (w across, d deep) and the height to the top, for layout. `look`: the style a tent is pitched in. */
export function homeSize(S, style, floors, look = "cottage") {
  if (style === "tent") {
    if (look === "mushroom") return { w: S.tent.w * 1.25, d: S.tent.w * 1.05, h: S.person * 2.3 };
    if (look === "nordic") return { w: S.tent.w * 1.25, d: S.tent.w * 1.25, h: S.person * 2.1 };
    if (look === "chinese") return hutSize(S);
    if (look === "outpost") return shelterSize(S);
    if (look === "cyberpunk") return capsuleSize(S);
    if (look === "medieval") return croftSize(S);
    if (look === "research") return fieldStationSize(S);
    return { w: S.tent.w, d: S.tent.d, h: S.tent.h };
  }
  const z = SIZES[style] ?? SIZES.cottage;
  const q = S.person;
  if (style === "cyberpunk") return cyberLotSize(S, floors, z);
  // taller houses are a little wider and deeper, so a town house does not read as a tower
  const k = 1 + 0.16 * (floors - 1);
  const w = z.w * q * k, d = z.d * q * (1 + 0.08 * (floors - 1));
  // (a mushroom stays squat: its upper storeys are tucked up under the cap)
  if (style === "mushroom") return { w, d, h: S.storey * mushStem(floors) + z.roof * q * (1 + 0.12 * (floors - 1)) };
  return { w, d, h: S.storey * floors + z.roof * q * k };
}

// ---------------------------------------------------------------- shared parts

/** A framed window: frame, pane (lit at night on lively islands), mullions; kind 'cross' | 'grid' | 'plain'. */
function windowAt(kit, at, { w, h, frame, kind = "cross", sill = 0xffffff, rnd, lit = null, paneC = PANE, mull = 0xffffff, frameW = 0.0034, lintel = null }) {
  const rail = frameW * 0.54, depth = frameW * 1.12;
  kit.box(w + rail, h + rail, 0.0016, at(0.001), mixHex(frame, 0x231e2a, 0.65), MAT.plain, null, { hull: false });
  sashGlass(kit.pane(w, h, at(0.002), paneC, lit ?? (rnd() < 0.82 ? 1 : 0)), 0.24 + 0.10 * Math.sin(at().x * 90));
  for (const s of [-1, 1]) {
    kit.box(rail, h + 2 * rail, depth, at(depth / 2, 0, s * (w + rail) / 2), frame, MAT.wood, UV.wood, { hull: false });
    kit.box(w, rail, depth, at(depth / 2, s * (h + rail) / 2), frame, MAT.wood, UV.woodAlong, { hull: false });
  }
  if (lintel !== false) kit.box(w + frameW + 0.0036, 0.0022, 0.0026, at(0.0013, h / 2 + frameW / 2 + 0.0011), lintel ?? frame, MAT.plain, null, { hull: false });
  if (kind === "cross") {
    kit.box(0.0011, h, 0.0009, at(0.0024), mull, MAT.plain, null, { hull: false });
    kit.box(w, 0.0011, 0.0009, at(0.0024), mull, MAT.plain, null, { hull: false });
  } else if (kind === "grid") {
    for (const f of [-1 / 6, 1 / 6]) kit.box(0.0008, h, 0.0008, at(0.0024, 0, f * w * 2), mull, MAT.plain, null, { hull: false });
    for (const f of [-1 / 4, 1 / 4]) kit.box(w, 0.0008, 0.0008, at(0.0024, f * h), mull, MAT.plain, null, { hull: false });
  }
  if (sill != null) kit.box(w + 0.006, 0.0018, 0.0046, at(0.0019, -h / 2 - 0.0009), sill, MAT.plain, null, { hull: false });
}

/** Stone quoins up a corner: alternating long and short blocks (sx, sz: which corner). */
function quoins(kit, W, D, H, sx, sz, col, k0 = 0.006) {
  const n = Math.floor(H / k0);
  for (let i = 0; i < n; i++) {
    const long = i % 2 === 0, y = (i + 0.5) * k0;
    kit.box(long ? 0.0082 : 0.0054, k0 - 0.0007, 0.0012, { x: sx * (W / 2 - (long ? 0.0041 : 0.0027) + 0.0004), y, z: sz * (D / 2 + 0.0004) }, col, MAT.stone, UV.stone, { hull: false });
    kit.box(0.0012, k0 - 0.0007, long ? 0.0054 : 0.0082, { x: sx * (W / 2 + 0.0004), y, z: sz * (D / 2 - (long ? 0.0027 : 0.0041) + 0.0004) }, col, MAT.stone, UV.stone, { hull: false });
  }
}

/** A gable: the triangle under a roof whose ridge runs along x, at x = ±W/2 (wall colour). */
function gableEnds(kit, W, D, H, RH, col, mat = MAT.wall, uv = UV.wall) {
  const gb = new BufferGeometry();
  const x0 = -W / 2, x1 = W / 2, zf = D / 2, zb = -D / 2, y0 = H, y1 = H + RH;
  const v = [[x0, y0, zf], [x0, y1, 0], [x0, y0, zb], [x1, y0, zb], [x1, y1, 0], [x1, y0, zf]];
  const arr = [];
  for (const t of [[0, 1, 2], [3, 4, 5]]) for (const i of t) arr.push(...v[i]);
  gb.setAttribute("position", new BufferAttribute(new Float32Array(arr), 3));
  gb.computeVertexNormals();
  kit.part(gb, col, mat, uv, { hull: false });
}

/** Two roof slabs meeting at a ridge along x (and their snow), overhanging the walls by `ovr`. */
function gableRoof(kit, { W, D, H, RH, ovr, side = 0.0055, TH = 0.0038, col, snow, uvSwap = false, fascia = null }) {
  const th = Math.atan2(RH, D / 2);
  const ez = D / 2 + ovr, ey = H - ovr * Math.tan(th);
  if (fascia != null) {
    // a fascia board under each eave and a rounded cap on the ridge (layered, not a folded card)
    for (const s of [1, -1]) kit.box(W + 2 * side + 0.0008, 0.0034, 0.0014, { y: ey - 0.0006, z: s * (ez + 0.0004) }, fascia, MAT.wood, UV.woodAlong, { hull: false });
    kit.cyl(0.0022, 0.0022, W + 2 * side, { rz: Math.PI / 2, y: H + RH + TH * 0.9 }, snow ? SNOW : mixHex(col, 0x000000, 0.18), 8, MAT.plain, null, { hull: false });
  }
  const len = Math.hypot(ez, H + RH - ey) + 0.002;
  for (const s of [1, -1]) {
    const slab = new BoxGeometry(W + 2 * side, TH, len);
    if (s < 0) slab.rotateY(Math.PI);
    const cz = (s * ez) / 2, cy = (ey + H + RH) / 2;
    T(slab, { rx: s * th, y: cy + (Math.cos(th) * TH) / 2, z: cz + (s * Math.sin(th) * TH) / 2 });
    const uv = (x, y, z) => { const v = (s > 0 ? z : -z) + len / 2 + (y > 0 ? 0 : 0.0006); return uvSwap ? [v, x] : [x, v]; };
    kit.part(slab, col, MAT.roof, uv, { ink: col, lines: true });
    if (snow) {
      const sl = new BoxGeometry(W + 2 * side - 0.002, 0.0022, len * 0.86);
      if (s < 0) sl.rotateY(Math.PI);
      const k = 0.07; // shifted up toward the ridge
      T(sl, { rx: s * th, y: cy + Math.cos(th) * (TH + 0.0022) / 2 + Math.sin(th) * len * k, z: cz + s * Math.sin(th) * (TH + 0.0022) / 2 - s * Math.cos(th) * len * k });
      kit.part(sl, SNOW, MAT.plain, null, { ink: 0xb9c8dc, w: 0.7 });
    }
  }
  return { th, ey, len };
}

/** Irimoya: a tiled skirt breaks into a short gable with plaster and timber at both ends. */
function machiyaRoof(kit, h, H, rise, tile, wall, wood, low = false) {
  const ex = h.w * 0.60, ez = h.d * 0.63;
  const upperX = h.w * (0.29 + ((h.variant ?? 0) % 3) * 0.018), upperZ = h.d * 0.225;
  const knee = H + rise * 0.46, eave = H - rise * 0.085;
  const faces = [
    [[-ex, ez], [ex, ez], [-upperX, upperZ], [upperX, upperZ]],
    [[ex, ez], [ex, -ez], [upperX, upperZ], [upperX, -upperZ]],
    [[ex, -ez], [-ex, -ez], [upperX, -upperZ], [-upperX, -upperZ]],
    [[-ex, -ez], [-ex, ez], [-upperX, -upperZ], [-upperX, upperZ]],
  ];
  const nu = low ? 1 : 3;
  for (const [A, B, A2, B2] of faces) {
    roofFace(kit, { A, B, A2, B2, y0: eave, y1: knee, lift: rise * 0.045,
      col: tile, fascia: wood, snow: h.snow, nu, nv: low ? 1 : 2, hull: false });
    // Close the outward face of the turned-up verge. Its profile follows the same eave stations as the tiles.
    const rim = [], indices = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, x = A[0] + (B[0] - A[0]) * u, z = A[1] + (B[1] - A[1]) * u;
      const y = eave + rise * 0.045 * Math.abs(2 * u - 1) ** 3;
      rim.push(x, y, z, x, y - 0.0026, z);
      const k = 2 * i;
      if (i < nu) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    const fascia = new BufferGeometry();
    fascia.setAttribute("position", new BufferAttribute(new Float32Array(rim), 3));
    fascia.setIndex(indices);
    kit.part(fascia, wood, MAT.wood, UV.woodAlong, { hull: false });
  }
  if (!low) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const ridge = mixHex(tile, 0x555c62, 0.32);
    const m = [sx * (ex + upperX) / 2, eave + (knee - eave) * 0.35 + rise * 0.013, sz * (ez + upperZ) / 2];
    kit.beam([sx * ex, eave + rise * 0.045, sz * ez], m, h.d * 0.033, ridge, MAT.plain, { hull: false });
    kit.beam(m, [sx * upperX, knee + rise * 0.008, sz * upperZ], h.d * 0.033, ridge, MAT.plain, { hull: false });
  }
  gableEnds(kit, 2 * upperX, 2 * upperZ, knee, H + rise - knee, wall);
  gableRoof(kit, { W: 2 * upperX, D: 2 * upperZ, H: knee, RH: H + rise - knee,
    ovr: h.d * 0.019, side: h.w * 0.022, TH: h.d * 0.029, col: tile, snow: h.snow, uvSwap: true });
  if (!low) for (const sign of [-1, 1]) {
    const x = sign * (upperX + 0.0003);
    kit.box(0.0015, rise * 0.50, 0.0024, { x, y: knee + rise * 0.25 }, wood, MAT.wood, UV.wood, { hull: false });
    kit.box(0.0015, 0.0022, upperZ * 1.25, { x, y: knee + rise * 0.14 }, wood, MAT.wood, UV.wood, { hull: false });
  }
  return upperX;
}

/** A street-facing gable. The ridge runs back from the front verge; the same envelope works for dormers. */
function streetGable(kit, x, y, z, width, depth, rise, wall, roof, trim, snow, low = false) {
  const half = width / 2, back = z - depth, over = width * 0.055;
  const verts = [
    x - half, y, z, x + half, y, z, x, y + rise, z,
    x + half, y, back, x - half, y, back, x, y + rise, back,
  ];
  const ends = new BufferGeometry();
  ends.setAttribute("position", new BufferAttribute(new Float32Array(verts), 3));
  kit.part(ends, wall, MAT.wall, UV.wall, { hull: false });
  const slope = Math.atan2(rise, half), span = half + over;
  const eaveY = y - over * rise / half, verge = depth * 0.055;
  for (const s of [-1, 1]) {
    kit.box(span / Math.cos(slope) + 0.0005, width * 0.043, depth + 2 * verge,
      { x: x + s * span / 2, y: (eaveY + y + rise) / 2, z: z - depth / 2, rz: -s * slope },
      snow ? SNOW : roof, MAT.roof, (xx, yy, zz) => [zz, xx / Math.cos(slope)], { hull: false });
    if (!low) {
      kit.beam([x + s * span, eaveY, z + verge], [x, y + rise, z + verge],
        width * 0.055, trim, MAT.wood, { hull: false });
    }
  }
}

function cottageDormer(kit, h, H, RH, wall, roof, wood, low) {
  const { w, d, snow } = h, hand = (h.variant ?? 0) % 2 ? 1 : -1;
  const width = w * 0.43, x = hand * w * 0.17, z = d * 0.50;
  const sill = H - RH * 0.07, eave = H + RH * 0.36;
  kit.box(width, eave - sill, d * 0.34, { x, y: (sill + eave) / 2, z: z - d * 0.17 },
    wall, MAT.wall, UV.wall, { hull: false });
  streetGable(kit, x, eave, z, width, d * 0.45, RH * 0.45, wall, roof, wood, snow, low);
  if (low) return;
  const at = wallAt(x, H + RH * 0.27, z, 0);
  windowAt(kit, at, { w: width * 0.48, h: RH * 0.36, frame: wood, kind: "cross", lit: 1, sill: wood, lintel: false });
  kit.box(width * 1.07, RH * 0.09, d * 0.043, { x, y: sill, z }, wood, MAT.wood, UV.woodAlong, { hull: false });
}

/** An object with its +Y axis along `n` at p (for dots on a cap, gears on a wall). */
function alongNormal(g, p, n) {
  const m = new Matrix4().compose(new Vector3(...p), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...n).normalize()), new Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/** A gear facing +Z (local), radius r, `teeth` teeth, at `at`. */
export function gearParts(kit, r, teeth, at, col, hub = 0x3e4554, depth = 0.0018) {
  const disc = new CylinderGeometry(r, r, depth, Math.max(10, teeth * 2));
  disc.rotateX(Math.PI / 2);
  T(disc, at);
  kit.part(disc, col, MAT.plain, null, { ink: col, w: 0.7 });
  for (let k = 0; k < teeth; k++) {
    const a = (k / teeth) * TAU;
    const t = new BoxGeometry(r * 0.32, r * 0.3, depth);
    t.translate(0, r + r * 0.1, 0);
    t.rotateZ(a);
    T(t, at);
    kit.part(t, col, MAT.plain, null, { hull: false });
  }
  const h = new CylinderGeometry(r * 0.3, r * 0.3, depth * 1.6, 8);
  h.rotateX(Math.PI / 2);
  T(h, at);
  kit.part(h, hub, MAT.plain, null, { hull: false });
}

/** A rounded-top door leaf (w × h, arch radius w/2) facing +Z at z, and its frame. */
function archDoor(kit, { w, h, z, leaf, frame, x = 0, y = 0 }) {
  const r = w / 2, spring = h - r;
  kit.box(w, spring, 0.0012, { x, y: y + spring / 2, z: z + 0.0012 }, leaf, MAT.wood, (xx, y) => [y * 0.2, xx * 3], { hull: false });
  const top = new CircleGeometry(r, 12, 0, Math.PI);
  T(top, { x, y: y + spring, z: z + 0.0012 });
  kit.part(top, leaf, MAT.wood, (xx, y) => [y * 0.2, xx * 3], { hull: false });
  if (frame != null) {
    const ring = new TorusGeometry(r + 0.0012, 0.0013, 4, 12, Math.PI);
    T(ring, { x, y: y + spring, z: z + 0.0008 });
    kit.part(ring, frame, MAT.plain, null, { hull: false });
    for (const s of [-1, 1]) kit.box(0.0026, spring, 0.0018, { x: x + s * (r + 0.0012), y: y + spring / 2, z: z + 0.0008 }, frame, MAT.plain, null, { hull: false });
  }
  kit.box(0.0019, 0.0019, 0.0012, { x: x + w * 0.3, y: y + h * 0.45, z: z + 0.0024 }, 0xf2c45c, MAT.plain, null, { hull: false });
}

/** A round window (porthole) on a wall facing `at.yaw`: a ring frame and a round pane. */
function roundWindow(kit, at, r, frame, rnd, tube = 0.0012) {
  const reveal = new CylinderGeometry(r + tube, r + tube * 1.4, tube * 2.4, 12);
  reveal.rotateX(Math.PI / 2);
  kit.part(T(reveal, at(-tube * 0.99)), mixHex(frame, 0x32252c, 0.28), MAT.plain, null, { hull: false });
  const ring = new TorusGeometry(r + tube * 0.6, tube, 4, 14);
  T(ring, at(0.0008));
  kit.part(ring, frame, MAT.plain, null, { hull: false });
  sashGlass(kit.glassGeo(new CircleGeometry(r, 14), at(0.0006), PANE, rnd() < 0.82 ? 1 : 0));
  kit.box(r * 2, 0.0009, 0.0008, at(0.0012), frame, MAT.plain, null, { hull: false });
}

// ---------------------------------------------------------------- 欧式小屋 cottage

/** A gabled cottage: plaster walls, tiled roof, framed door with an awning, windows with sills and flower boxes. */
function cottage(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w ?? S.house.w, D = h.d ?? S.house.d, ST = S.storey, H = ST * floors;
  const roofC = vary(pal.roof, rnd, 0.05), wallC = vary(pal.wall, rnd, 0.02), trim = pal.trim, accent = pal.accent;
  const RH = S.house.roof * (W / S.house.w), OVR = S.house.eave * 1.6;
  // walls, a stone base, a band between storeys
  kit.box(W, H, D, { y: H / 2 }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), lines: true });
  kit.box(W + 0.0022, S.house.base, D + 0.0022, { y: S.house.base / 2 }, 0xcdc6dd, MAT.stone, UV.stone, { ink: 0xcdc6dd, lines: true });
  for (let f = 1; f < floors; f++) kit.box(W + 0.0016, 0.0026, D + 0.0016, { y: f * ST }, trim, MAT.wood, UV.wood, { ink: trim, w: 0.7 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) quoins(kit, W, D, H, sx, sz, mixHex(0xcdc6dd, wallC, 0.25));
  // a moulded cornice under the eaves (two steps)
  kit.box(W + 0.0026, 0.0022, D + 0.0026, { y: H - 0.0011 }, mixHex(trim, wallC, 0.55), MAT.wood, UV.woodAlong, { hull: false });
  kit.box(W + 0.0046, 0.0012, D + 0.0046, { y: H + 0.0004 }, trim, MAT.wood, UV.woodAlong, { hull: false });
  gableEnds(kit, W, D, H, RH, wallC);
  gableRoof(kit, { W, D, H, RH, ovr: OVR, col: roofC, snow, fascia: trim });
  cottageDormer(kit, { ...h, w: W, d: D }, H, RH, wallC, roofC, trim, false);
  // a downlight under the awning (warm at night)
  kit.glow(0.0034, 0.001, 0.0028, { y: S.door.h + 0.0036, z: D / 2 + 0.0044 }, 0xfff0c8, 1);
  // A weathered tiled ridge, with a copper shoe at either end.
  for (const s of [-1, 1]) kit.box(0.004, 0.0034, 0.0052, { x: s * (W / 2 + 0.004), y: H + RH + 0.0034 }, snow ? SNOW : 0xb58662, MAT.plain, null, { hull: false });
  // chimney on the back slope (left or right, a little different per house)
  const cx = (rnd() < 0.5 ? -1 : 1) * W * (0.22 + rnd() * 0.08), cz = -D * 0.22;
  const yRoof = H + RH * (1 - Math.abs(cz) / (D / 2));
  const chimH = 0.024 + rnd() * 0.006;
  const chimC = mixHex(0xdcd3e6, roofC, 0.15);
  kit.box(0.0085, chimH, 0.0085, { x: cx, y: yRoof + chimH / 2 - 0.006, z: cz }, chimC, MAT.stone, UV.stone, { ink: chimC, lines: true });
  kit.box(0.011, 0.003, 0.011, { x: cx, y: yRoof + chimH - 0.006, z: cz }, snow ? SNOW : chimC, MAT.plain, null, { ink: chimC, w: 0.7 });
  // door: frame, leaf, knob, step, awning
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  kit.box(dw + 0.004, dh + 0.002, 0.0016, { y: (dh + 0.002) / 2, z: fz + 0.0008 }, trim, MAT.wood, UV.wood, { hull: false });
  const doorPaint = vary(accent, rnd, 0.04);
  kit.box(dw, dh, 0.0012, { y: dh / 2, z: fz + 0.0016 }, doorPaint, MAT.wood, (x, y) => [y * 0.2, x * 3], { hull: false });
  for (const s of [-1, 1]) kit.box(dw * 0.32, dh * 0.42, 0.0008, { x: s * dw * 0.206, y: dh * 0.31, z: fz + 0.00255 },
    mixHex(doorPaint, 0x231e29, 0.28), MAT.wood, UV.wood, { hull: false });
  sashGlass(kit.pane(dw * 0.68, dh * 0.20, { y: dh * 0.78, z: fz + 0.00265 }, 0x9cbdba, 1));
  kit.box(0.0012, dh * 0.20, 0.0009, { y: dh * 0.78, z: fz + 0.0031 }, trim, MAT.wood, null, { hull: false });
  kit.box(0.0019, 0.0019, 0.0012, { x: dw * 0.32, y: dh * 0.48, z: fz + 0.0026 }, 0xf2c45c, MAT.plain, null, { hull: false });
  kit.box(dw + 0.008, 0.0016, 0.006, { y: 0.0008, z: fz + 0.003 }, 0xcdc6dd, MAT.stone, UV.stone, { hull: false });
  kit.box(dw + 0.01, 0.0016, 0.0075, { rx: 0.32, y: dh + 0.0045, z: fz + 0.0034 }, snow ? SNOW : roofC, MAT.roof, (x, y, z) => [x, z + 0.004], { ink: roofC, w: 0.7, lines: true });
  // windows: ground floor beside the door, upper floors three across, one per floor on each side
  const ww = S.win.w, wh = S.win.h;
  for (let f = 0; f < floors; f++) {
    const y = f * ST + S.sill + wh / 2;
    if (f > 0) {
      // Herringbone timber aprons beneath the windows read at village scale.
      const faceZ = fz + 0.001, sillY = f * ST + S.sill * 0.73, footY = f * ST + 0.0015;
      kit.box(W * 0.97, 0.0024, 0.0024, { y: sillY, z: faceZ }, trim, MAT.wood, UV.woodAlong, { hull: false });
      for (const s of [-1, 1]) {
        kit.beam([s * W * 0.45, sillY, faceZ], [s * W * 0.31, footY, faceZ], 0.0023, trim, MAT.wood, { hull: false });
        kit.beam([s * W * 0.31, footY, faceZ], [s * W * 0.17, sillY, faceZ], 0.0023, trim, MAT.wood, { hull: false });
      }
    }
    const xs = f === 0 ? [-(dw / 2 + 0.0058 + ww / 2), dw / 2 + 0.0058 + ww / 2] : [-W * 0.3, 0, W * 0.3];
    const list = xs.map((x) => [x, y, fz, 0]).concat([[W / 2, y, 0, Math.PI / 2], [-W / 2, y, 0, -Math.PI / 2], [-W * 0.25, y, -fz, Math.PI], [W * 0.25, y, -fz, Math.PI]]);
    for (const [wx, wy, wz, wyaw] of list) {
      const at = wallAt(wx, wy, wz, wyaw);
      if (wyaw === 0 && f > 0 && wx === 0) {
        // A three-light oriel. The two returns and sloped corbels carry the projection into the wall.
        const bayW = W * 0.24, bayH = wh * 1.46, dep = D * 0.095;
        kit.box(bayW, bayH, dep, at(dep / 2), trim, MAT.wood, UV.wood, { hull: false });
        windowAt(kit, wallAt(0, y, fz + dep, 0), { w: bayW * 0.79, h: wh, frame: trim, rnd, mull: trim, sill: trim });
        for (const s of [-1, 1]) {
          kit.pane(dep * 0.68, wh, { x: s * (bayW / 2 + 0.0003), y, z: fz + dep / 2, yaw: s * Math.PI / 2 }, PANE, 1);
          kit.beam([s * bayW * 0.33, y - bayH * 0.75, fz], [s * bayW * 0.33, y - bayH / 2, fz + dep * 0.83], 0.002, trim, MAT.wood, { hull: false });
        }
        kit.box(bayW * 1.15, 0.0019, dep * 1.35, at(dep * 0.56, bayH / 2 + 0.0008), roofC, MAT.roof, UV.woodAlong, { hull: false });
      } else windowAt(kit, at, { w: ww, h: wh, frame: trim, rnd, mull: mixHex(trim, wallC, 0.52) });
      if (f === 0 && wyaw === 0 && rnd() < 0.85) flowerBox(kit, at, ww, wh, rnd);
    }
  }
  return {
    chimney: [cx, yRoof + chimH - 0.004, cz],
    glow: [0, S.sill + wh / 2, fz + 0.004],
    door: { z: fz + 0.0030, w: dw, h: dh, color: accent },
    top: H + RH,
  };
}

/** a flower box under a window (at: the window's wall frame) */
function flowerBox(kit, at, ww, wh, rnd, cols = [0xff8fb8, 0xfff3f6]) {
  kit.box(ww + 0.002, 0.0034, 0.004, at(0.0034, -wh / 2 - 0.0034), 0x9b6a4c, MAT.wood, (x, y) => [x, y * 4], { ink: 0x9b6a4c, w: 0.7 });
  kit.box(ww, 0.0018, 0.0032, at(0.0034, -wh / 2 - 0.0012), 0x5aa35a, MAT.plain, null, { hull: false });
  for (let k = 0; k < 5; k++) {
    const fl = new IcosahedronGeometry(0.0016 + rnd() * 0.0004, 0);
    T(fl, at(0.0036, -wh / 2 - 0.0004 + rnd() * 0.0008, -ww / 2 + 0.0012 + (k * (ww - 0.0024)) / 4));
    kit.part(fl, cols[k % cols.length], MAT.plain, null, { hull: false });
  }
}

// ---------------------------------------------------------------- 和风町屋 wafu

function wafu(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w, D = h.d, ST = S.storey, H = ST * floors, q = S.person;
  const roofC = vary(pal.roof, rnd, 0.035), wallC = vary(pal.wall, rnd, 0.015), wood = vary(pal.trim, rnd, 0.03), accent = pal.accent;
  const woodLight = mixHex(wood, 0xc8a27a, 0.35);
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  // ground floor in dark wood, upper floors white plaster; a dark stone footing
  kit.box(W, ST, D, { y: ST / 2 }, woodLight, MAT.wood, (x, y, z) => [y * 0.4, x + z], { ink: wood, lines: true });
  if (floors > 1) kit.box(W, H - ST, D, { y: ST + (H - ST) / 2 }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), lines: true });
  kit.box(W + 0.002, S.house.base * 0.8, D + 0.002, { y: S.house.base * 0.4 }, 0x6a6470, MAT.stone, UV.stone, { hull: false });
  // timber: corner posts, beams at every storey
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0034, H, 0.0034, { x: sx * (W / 2 - 0.0008), y: H / 2, z: sz * (D / 2 - 0.0008) }, wood, MAT.wood, UV.wood, { hull: false });
  for (let f = 1; f <= floors; f++) kit.box(W + 0.0012, 0.0026, D + 0.0012, { y: f * ST - 0.0013 }, wood, MAT.wood, UV.woodAlong, { hull: false });
  // timber posts in the plaster of the upper storeys (front and sides), a slatted window band
  for (let f = 1; f < floors; f++) {
    for (const x of [-W * 0.12, W * 0.12, -W * 0.44, W * 0.44]) kit.box(0.0022, ST - 0.003, 0.0012, { x, y: f * ST + ST / 2, z: D / 2 + 0.0006 }, wood, MAT.wood, UV.wood, { hull: false });
    for (const s of [-1, 1]) kit.box(0.0012, ST - 0.003, 0.0022, { x: s * (W / 2 + 0.0006), y: f * ST + ST / 2, z: 0 }, wood, MAT.wood, UV.wood, { hull: false });
    kit.box(W * 0.18, 0.0042, 0.0012, { y: f * ST + ST - 0.009, z: D / 2 + 0.0008 }, mixHex(wood, 0x000000, 0.2), MAT.plain, null, { hull: false });
    for (let k = 0; k < 6; k++) kit.box(0.0007, 0.0042, 0.0012, { x: -W * 0.08 + (k / 5) * W * 0.16, y: f * ST + ST - 0.009, z: D / 2 + 0.0014 }, wallC, MAT.plain, null, { hull: false });
  }
  // pent roofs (hisashi) over the front of each lower storey
  for (let f = 1; f < floors; f++) {
    const y = f * ST - 0.002, dep = 0.0105;
    const g = new BoxGeometry(W + 0.006, 0.0026, dep);
    T(g, { rx: 0.42, y: y + 0.0016, z: fz + dep / 2 - 0.0008 });
    kit.part(g, roofC, MAT.roof, (x, yy, z) => [z * 2, x], { ink: roofC, w: 0.8, lines: true });
    if (snow) kit.part(T(new BoxGeometry(W + 0.004, 0.0016, dep * 0.8), { rx: 0.42, y: y + 0.0036, z: fz + dep / 2 - 0.0016 }), SNOW, MAT.plain, null, { hull: false });
    // An engawa behind the rail sits above the awning, supported by its cantilever beams.
    const deckW = W * 0.80, deckD = D * 0.083, deckY = f * ST + q * 0.085;
    kit.box(deckW, q * 0.055, deckD, { y: deckY, z: fz + deckD / 2 }, wood, MAT.wood, UV.woodAlong, { hull: false });
    for (const sf of [-1, 1]) kit.box(q * 0.045, q * 0.085, deckD, { x: sf * deckW * 0.42, y: deckY - q * 0.047, z: fz + deckD / 2 }, wood, MAT.wood, UV.wood, { hull: false });
    const railY = deckY + S.rail * 0.64;
    kit.box(deckW, q * 0.044, q * 0.043, { y: railY, z: fz + deckD }, wood, MAT.wood, UV.woodAlong, { hull: false });
    for (let k = 0; k <= 8; k++) kit.box(q * 0.032, railY - deckY, q * 0.038,
      { x: deckW * (k / 8 - 0.5), y: (railY + deckY) / 2, z: fz + deckD }, wood, MAT.wood, null, { hull: false });
  }
  // the hip roof, its ridge with raised ends, a smoke vent
  const RH = SIZES.wafu.roof * q * (W / (SIZES.wafu.w * q));
  const rl = machiyaRoof(kit, h, H, RH, roofC, wallC, wood);
  const ridgeC = mixHex(roofC, 0x000000, 0.25);
  kit.box(2 * rl + 0.006, 0.0042, 0.0042, { y: H + RH + 0.0012 }, snow ? SNOW : ridgeC, MAT.plain, null, { ink: ridgeC, w: 0.8 });
  for (const s of [-1, 1]) kit.box(0.0034, 0.0075, 0.0055, { x: s * (rl + 0.004), y: H + RH + 0.0028, z: 0 }, ridgeC, MAT.plain, null, { ink: ridgeC, w: 0.7 });
  const vx = (rnd() - 0.5) * rl;
  kit.box(0.0065, 0.004, 0.0065, { x: vx, y: H + RH + 0.004 }, wood, MAT.wood, null, { hull: false });
  kit.box(0.009, 0.0016, 0.009, { x: vx, y: H + RH + 0.0068, yaw: Math.PI / 4 }, snow ? SNOW : roofC, MAT.plain, null, { ink: roofC, w: 0.6 });
  // The shop canopy shades both lattice bays and the noren, including on single-storey houses.
  const canopyY = dh + q * 0.20, canopyD = D * 0.16;
  if (floors === 1) kit.box(W * 1.04, q * 0.055, canopyD, { rx: 0.25, y: canopyY, z: fz + canopyD * 0.43 }, roofC, MAT.roof, (x,y,z) => [z,x], { hull: false });
  for (const s of [-1, 1]) {
    const x = s * W * 0.43;
    kit.beam([x, dh * 0.96, fz], [x, canopyY - q * 0.04, fz + canopyD * 0.80], q * 0.053, wood, MAT.wood, { hull: false });
  }
  // 犬矢来: curved bamboo slats leaning on the front wall either side of the door
  for (const s of [-1, 1]) {
    const x0 = s * (dw / 2 + 0.0046), x1 = s * (W / 2 - 0.002);
    const n = Math.max(3, Math.floor(Math.abs(x1 - x0) / 0.0017));
    for (let k = 0; k <= n; k++) kit.box(0.0009, 0.0092, 0.0008, { x: x0 + ((x1 - x0) * k) / n, y: 0.0046, z: fz + 0.0024, rx: 0.42 }, 0x9a7a4a, MAT.wood, null, { hull: false });
    kit.box(Math.abs(x1 - x0), 0.0008, 0.0009, { x: (x0 + x1) / 2, y: 0.0088, z: fz + 0.0006 }, 0x7a5a32, MAT.plain, null, { hull: false });
  }
  // the door: a dark sliding door with slats, a step, the noren over it
  kit.box(dw + 0.0036, dh + 0.0024, 0.0014, { y: (dh + 0.0024) / 2, z: fz + 0.0007 }, wood, MAT.wood, UV.wood, { hull: false });
  kit.box(dw, dh, 0.0012, { y: dh / 2, z: fz + 0.0015 }, mixHex(wood, 0x2a1a14, 0.35), MAT.wood, (x, y) => [y * 0.3, x * 3], { hull: false });
  for (let k = 1; k < 6; k++) kit.box(0.0007, dh * 0.94, 0.0008, { x: -dw / 2 + (k / 6) * dw, y: dh / 2, z: fz + 0.0024 }, woodLight, MAT.plain, null, { hull: false });
  kit.box(dw + 0.01, 0.0018, 0.0062, { y: 0.0009, z: fz + 0.0032 }, 0x9a92a6, MAT.stone, UV.stone, { hull: false });
  const nh = dh * 0.36, ny = dh + 0.0016 - nh / 2;
  for (let k = 0; k < 3; k++) {
    const nw = dw * 0.34;
    kit.box(nw - 0.0006, nh, 0.0007, { x: (k - 1) * nw, y: ny, z: fz + 0.0036, rx: -0.04 }, accent, MAT.plain, null, { hull: k !== 1, ink: accent, w: 0.6 });
  }
  kit.box(dw * 1.04, 0.0012, 0.0012, { y: dh + 0.0018, z: fz + 0.0036 }, wood, MAT.plain, null, { hull: false });
  const crest = new CircleGeometry(0.0028, 10);
  T(crest, { y: ny + 0.001, z: fz + 0.0041 });
  kit.part(crest, 0xfaf3e6, MAT.plain, null, { hull: false });
  // a red paper lantern beside the door
  const lx = dw / 2 + 0.0075, ly = dh * 0.82;
  kit.box(0.0008, 0.0042, 0.0008, { x: lx, y: ly + 0.0062, z: fz + 0.006 }, wood, MAT.plain, null, { hull: false });
  const lan = new SphereGeometry(0.0034, 10, 8);
  lan.scale(1, 1.3, 1);
  kit.glassGeo(lan, { x: lx, y: ly, z: fz + 0.006 }, 0xf06a4a, 2);
  // windows: lattice (koshi) beside the door, paper screens (shoji) above and at the sides
  const ww = S.win.w, wh = S.win.h;
  for (const s of [-1, 1]) {
    const x = s * (dw / 2 + 0.0052 + ww * 0.62);
    const bayDepth = D * 0.064, cy = S.sill + wh / 2;
    kit.box(ww * 1.4, wh * 1.32, bayDepth, { x, y: cy, z: fz + bayDepth / 2 }, wood, MAT.wood, UV.wood, { hull: false });
    const at = wallAt(x, cy, fz + bayDepth, 0);
    kit.box(ww * 1.53, q * 0.055, bayDepth * 1.38, { x, y: cy - wh * 0.66, z: fz + bayDepth * 0.57 }, woodLight, MAT.wood, UV.woodAlong, { hull: false });
    kit.box(ww * 1.24 + 0.003, wh + 0.003, 0.0012, at(0.0006), wood, MAT.plain, null, { hull: false });
    sashGlass(kit.pane(ww * 1.24, wh, at(0.0013), 0x5f6f8c, rnd() < 0.8 ? 1 : 0));
    for (let k = 0; k < 8; k++) kit.box(0.0011, wh, 0.0014, at(0.0022, 0, -ww * 0.62 + ((k + 0.5) / 8) * ww * 1.24), wood, MAT.wood, null, { hull: false });
  }
  for (let f = 1; f < floors; f++) {
    const y = f * ST + S.sill + wh / 2;
    const span = W * 0.76, panels = (h.variant ?? 0) % 2 ? 4 : 3, panelW = span / panels;
    kit.box(span + q * 0.07, wh * 1.51, q * 0.085, { y, z: fz + q * 0.035 }, woodLight, MAT.wood, UV.wood, { hull: false });
    for (let j = 0; j < panels; j++) {
      const x = span * ((j + 0.5) / panels - 0.5);
      windowAt(kit, wallAt(x, y, fz + q * 0.079, 0), { w: panelW * 0.87, h: wh * 1.27, frameW: q * 0.052,
        frame: wood, kind: "grid", rnd, paneC: 0xd7ba96, mull: wood, sill: null, lintel: false });
    }
  }
  for (let f = 0; f < floors; f++) {
    const y = f * ST + S.sill + wh / 2;
    for (const s of [1, -1]) windowAt(kit, wallAt(s * W / 2, y, 0, s * Math.PI / 2), { w: ww, h: wh * 0.9, frame: wood, kind: "grid", rnd, paneC: 0xfff3dc, mull: wood, sill: null });
    for (const s of [1, -1]) windowAt(kit, wallAt(s * W * 0.26, y, -fz, Math.PI), { w: ww, h: wh * 0.9, frame: wood, kind: "grid", rnd, paneC: 0xfff3dc, mull: wood, sill: null });
  }
  return { chimney: [vx, H + RH + 0.007, 0], glow: [lx, ly, fz + 0.006], door: { z: fz + 0.0015, w: dw, h: dh, color: mixHex(wood, 0x2a1a14, 0.35) }, top: H + RH + 0.005 };
}

// ---------------------------------------------------------------- 北欧木屋 nordic

function nordic(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w, D = h.d, ST = S.storey, H = ST * floors, q = S.person;
  const wallC = vary(pal.wall, rnd, 0.03), roofC = vary(pal.roof, rnd, 0.03), white = pal.trim, accent = pal.accent;
  const batC = mixHex(wallC, 0x000000, 0.16);
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  // vertical boards (the grain runs up), battens over the joints, a dark stone plinth
  kit.box(W, H, D, { y: H / 2 }, wallC, MAT.wood, (x, y, z) => [y * 0.25, (x + z) * 0.9], { ink: mixHex(wallC, 0x000000, 0.3), lines: true });
  kit.box(W + 0.0024, S.house.base, D + 0.0024, { y: S.house.base / 2 }, 0x77727f, MAT.stone, UV.stone, { hull: false });
  const pitch = 0.0062;
  for (const [len, along, other, yaw] of [[W, "x", D / 2, 0], [W, "x", -D / 2, Math.PI], [D, "z", W / 2, Math.PI / 2], [D, "z", -W / 2, -Math.PI / 2]]) {
    const n = Math.floor((len - 0.008) / pitch);
    for (let k = 1; k < n; k++) {
      const t = -len / 2 + 0.004 + k * ((len - 0.008) / n);
      // (not over the door or the windows: those sit on top anyway, a batten behind them is hidden)
      const x = along === "x" ? t : other + Math.sin(yaw) * 0.0006, z = along === "x" ? other + Math.cos(yaw) * 0.0006 : t;
      kit.box(along === "x" ? 0.0011 : 0.0009, H - S.house.base, along === "x" ? 0.0009 : 0.0011, { x, y: S.house.base + (H - S.house.base) / 2, z }, batC, MAT.plain, null, { hull: false });
    }
  }
  // white trim: corner boards, a band at each storey
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0036, H, 0.0036, { x: sx * (W / 2 - 0.0006), y: H / 2, z: sz * (D / 2 - 0.0006) }, white, MAT.plain, null, { hull: false });
  for (let f = 1; f < floors; f++) kit.box(W + 0.0024, 0.0024, D + 0.0024, { y: f * ST }, white, MAT.plain, null, { hull: false });
  // The ridge points toward the street. Pale verge boards and a king-post truss frame the attic glazing.
  const RH = SIZES.nordic.roof * W / SIZES.nordic.w;
  streetGable(kit, 0, H, fz, W, D, RH, wallC, roofC, white, snow);
  for (const s of [-1, 1]) {
    const z = s * (fz + 0.0009);
    windowAt(kit, wallAt(0, H + RH * 0.31, z, s > 0 ? 0 : Math.PI), {
      w: W * 0.25, h: RH * 0.32, frame: white, mull: white, rnd, sill: null, lintel: false,
    });
    kit.box(W, q * 0.085, q * 0.07, { y: H, z }, white, MAT.wood, UV.woodAlong, { hull: false });
    kit.box(q * 0.075, RH * 0.42, q * 0.076, { y: H + RH * 0.71, z }, white, MAT.wood, UV.wood, { hull: false });
    for (const hand of [-1, 1]) kit.beam([hand * W * 0.43, H, z], [hand * W * 0.18, H + RH * 0.51, z], q * 0.062, white, MAT.wood, { hull: false });
  }
  const cx = ((h.variant ?? 0) % 2 ? 1 : -1) * W * 0.22, cz = -D * 0.25;
  const chimneyBase = H + RH * 0.40, chimH = RH * 0.68;
  kit.box(q * 0.26, chimH, q * 0.29, { x: cx, y: chimneyBase + chimH / 2, z: cz }, 0xd5c3ae, MAT.stone, UV.stone, { ink: 0xb9b2cf });
  kit.box(q * 0.32, q * 0.075, q * 0.34, { x: cx, y: chimneyBase + chimH, z: cz }, snow ? SNOW : roofC, MAT.plain, null, { hull: false });
  // door: white frame, coloured leaf with a small window, a little gabled porch roof on brackets
  kit.box(dw + 0.005, dh + 0.0028, 0.0016, { y: (dh + 0.0028) / 2, z: fz + 0.0008 }, white, MAT.plain, null, { hull: false });
  kit.box(dw, dh, 0.0012, { y: dh / 2, z: fz + 0.0016 }, vary(accent, rnd, 0.04), MAT.wood, (x, y) => [x * 0.2, y * 3], { hull: false });
  sashGlass(kit.pane(dw * 0.5, dh * 0.18, { y: dh * 0.78, z: fz + 0.0024 }, PANE, 1));
  kit.box(0.0019, 0.0019, 0.0012, { x: dw * 0.32, y: dh * 0.48, z: fz + 0.0026 }, 0xf2c45c, MAT.plain, null, { hull: false });
  kit.box(dw + 0.01, 0.0018, 0.0064, { y: 0.0009, z: fz + 0.0032 }, 0x9a92a6, MAT.stone, UV.stone, { hull: false });
  const galleryFloor = floors > 1 ? 1 + (h.variant ?? 0) % (floors - 1) : 0;
  const pw = W * 0.61, pd = D * 0.17, py = galleryFloor === 1 ? ST + q * 0.05 : dh + q * 0.12;
  if (galleryFloor !== 1) streetGable(kit, 0, py, fz + pd, pw, pd, pw * 0.26, wallC, roofC, white, snow);
  kit.glow(q * 0.10, q * 0.035, q * 0.06, { y: py - q * 0.022, z: fz + pd * 0.72 }, 0xffdb98, 1);
  for (const s of [-1, 1]) {
    const x = s * pw * 0.48;
    kit.box(q * 0.062, py, q * 0.072, { x, y: py / 2, z: fz + pd * 0.88 }, white, MAT.wood, UV.wood, { hull: false });
    kit.beam([x, py - q * 0.24, fz + pd * 0.88], [s * pw * 0.28, py, fz + pd * 0.88], q * 0.045, white, MAT.wood, { hull: false });
  }
  // windows: white frames with a cross, flower boxes on the ground floor
  const ww = S.win.w, wh = S.win.h;
  for (let f = 0; f < floors; f++) {
    const y = f * ST + S.sill + wh / 2;
    if (f > 0 && f === galleryFloor) {
      const width = W * 0.71, depth = f === 1 ? pd : D * 0.115, base = f * ST + q * 0.08;
      const rail = S.rail * 0.8, face = fz + depth;
      kit.box(width, q * 0.07, depth, { y: base, z: fz + depth / 2 }, batC, MAT.wood, UV.woodAlong, { hull: false });
      kit.box(width, q * 0.044, q * 0.052, { y: base + rail, z: face }, white, MAT.wood, UV.woodAlong, { hull: false });
      for (const sx of [-1, 0, 1]) kit.box(q * 0.044, rail, q * 0.052, { x: sx * width * 0.48, y: base + rail / 2, z: face }, white, MAT.wood, UV.wood, { hull: false });
      for (const sx of [-1, 1]) {
        kit.beam([0, base + rail * 0.10, face], [sx * width * 0.47, base + rail * 0.92, face], q * 0.042, white, MAT.wood, { hull: false });
        kit.beam([sx * width * 0.47, base + rail * 0.10, face], [0, base + rail * 0.92, face], q * 0.042, white, MAT.wood, { hull: false });
        kit.beam([sx * width * 0.43, base - q * 0.15, fz], [sx * width * 0.43, base, face], q * 0.055, batC, MAT.wood, { hull: false });
      }
    }
    const xs = f === 0 ? [-(dw / 2 + 0.0064 + ww / 2), dw / 2 + 0.0064 + ww / 2] : [-W * 0.26, W * 0.26];
    for (const x of xs) {
      const at = wallAt(x, y, fz, 0);
      windowAt(kit, at, { w: ww, h: wh, frame: white, rnd, frameW: 0.0042 });
      if (f === 0 && rnd() < 0.6) flowerBox(kit, at, ww, wh, rnd, [0xff5a5f, 0xfff3f6]);
    }
    for (const s of [1, -1]) windowAt(kit, wallAt(s * W / 2, y, 0, s * Math.PI / 2), { w: ww, h: wh, frame: white, rnd, frameW: 0.0042 });
    for (const s of [1, -1]) windowAt(kit, wallAt(s * W * 0.25, y, -fz - 0.0006, Math.PI), { w: ww, h: wh, frame: white, rnd, frameW: 0.0042 });
  }
  return { chimney: [cx, chimneyBase + chimH + q * 0.04, cz], glow: [0, dh * 0.78, fz + 0.004], door: { z: fz + 0.0016, w: dw, h: dh, color: accent }, top: chimneyBase + chimH + q * 0.04 };
}

// ---------------------------------------------------------------- 地中海 mediterranean

/** A load-bearing arch across the front of a coastal loggia; the open middle clears the door. */
function loggia(kit, S, front, wall, trim, low = false) {
  const q = S.person, r = S.door.w * 0.61, half = r + q * 0.115;
  const spring = S.door.h - r + q * 0.14, top = spring + r + q * 0.12, depth = q * 0.24;
  const outline = new Shape();
  outline.moveTo(-half, 0);
  outline.lineTo(-r, 0);
  outline.lineTo(-r, spring);
  outline.absarc(0, spring, r, Math.PI, 0, true);
  outline.lineTo(r, 0);
  outline.lineTo(half, 0);
  outline.lineTo(half, top);
  outline.lineTo(-half, top);
  outline.closePath();
  const g = new ExtrudeGeometry(outline, { depth: q * 0.092, bevelEnabled: false, curveSegments: low ? 4 : 9 });
  kit.part(T(g, { z: front + depth - q * 0.092 }), wall, MAT.wall, UV.wall, { hull: false });
  kit.box(half * 2.12, q * 0.065, depth * 1.10, { y: top + q * 0.018, z: front + depth / 2 }, trim, MAT.stone, UV.stone, { hull: false });
  if (!low) for (const s of [-1, 1]) {
    const x = s * (half + r) / 2;
    kit.box(half - r + q * 0.045, q * 0.062, q * 0.13, { x, y: spring, z: front + depth - q * 0.042 }, trim, MAT.stone, UV.stone, { hull: false });
    kit.box(half - r + q * 0.055, q * 0.145, q * 0.14, { x, y: q * 0.0725, z: front + depth - q * 0.046 }, wall, MAT.stone, UV.stone, { hull: false });
  }
}

function mediterranean(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w, D = h.d, ST = S.storey, q = S.person;
  const wallC = vary(pal.wall, rnd, 0.012), blue = vary(pal.roof, rnd, 0.03), trim = pal.trim, accent = pal.accent;
  const edgeC = mixHex(wallC, 0x9aa8c8, 0.25);
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  const side = (h.variant ?? 0) % 2 ? 1 : -1;
  // stacked white cubes, each storey a little smaller and set back: a terrace on the front of each
  const boxes = [];
  for (let f = 0; f < floors; f++) {
    const wf = W * (1 - 0.13 * f), df = D * (1 - 0.2 * f);
    const xc = f ? side * (W - wf) * 0.5 : 0, zc = -(D - df) / 2;
    boxes.push({ wf, df, xc, zc, y0: f * ST });
    kit.box(wf, ST, df, { x: xc, y: f * ST + ST / 2, z: zc }, wallC, MAT.wall, UV.wall, { ink: edgeC, lines: true });
    // a rounded parapet round the roof of this storey
    kit.box(wf + 0.0024, 0.0034, df + 0.0024, { x: xc, y: (f + 1) * ST + 0.0012, z: zc }, wallC, MAT.wall, UV.wall, { hull: false });
    kit.box(wf + 0.0032, 0.0009, df + 0.0032, { x: xc, y: (f + 1) * ST + 0.0031, z: zc }, trim, MAT.plain, null, { hull: false });
    if (snow) kit.box(wf, 0.0014, df, { x: xc, y: (f + 1) * ST + 0.0004, z: zc }, SNOW, MAT.plain, null, { hull: false });
  }
  kit.box(W + 0.002, S.house.base * 0.7, D + 0.002, { y: S.house.base * 0.35 }, mixHex(trim, 0xffffff, 0.35), MAT.plain, null, { hull: false });
  // terrace railings (in the trim blue) and pots on the exposed roof in front of each upper storey
  for (let f = 1; f < floors; f++) {
    const lo = boxes[f - 1], up = boxes[f];
    const zFront = lo.zc + lo.df / 2 - 0.002, y = f * ST;
    const x0 = lo.xc - lo.wf / 2 + 0.002, x1 = lo.xc + lo.wf / 2 - 0.002;
    kit.box(x1 - x0, 0.0014, 0.0014, { x: (x0 + x1) / 2, y: y + 0.0115, z: zFront }, trim, MAT.plain, null, { ink: trim, w: 0.5 });
    const n = Math.max(4, Math.round((x1 - x0) / 0.0042));
    for (let k = 0; k <= n; k++) kit.box(0.0008, 0.0098, 0.0008, { x: x0 + ((x1 - x0) * k) / n, y: y + 0.0064, z: zFront }, trim, MAT.plain, null, { hull: false });
    // festoon lights along the terrace rail (warm at night)
    for (let k = 0; k < 7; k++) kit.glow(0.0013, 0.0013, 0.0013, { x: x0 + ((x1 - x0) * (k + 0.5)) / 7, y: y + 0.0128 - 0.0016 * Math.sin(((k + 0.5) / 7) * Math.PI), z: zFront + 0.0012 }, 0xffe7a8, 1);
    const potX = up.xc - side * (up.wf / 2 - 0.006);
    const potZ = Math.min(zFront - 0.006, up.zc + up.df / 2 + 0.006);
    kit.cyl(0.0032, 0.0024, 0.0048, { x: potX, y: y + 0.0024, z: potZ }, 0xc46a3d, 8, MAT.plain, null, { hull: false });
    plantBlob(kit, rnd, [potX, y + 0.0068, potZ], 0.0048, 0x3f9a4f, 0xe0428a);
  }
  // the top: a blue dome on a drum, or a flat roof with a little stair house and a chimney
  const top = boxes[floors - 1], yTop = floors * ST;
  let chimney, topY = yTop + 0.004;
  if ((h.variant ?? 0) % 3 !== 2) {
    const r = Math.min(top.wf * 0.44, top.df * 0.47);
    kit.cyl(r * 1.02, r * 1.06, 0.0062, { x: top.xc, y: yTop + 0.0031, z: top.zc }, wallC, 16, MAT.wall, UV.wall, { ink: edgeC });
    const dome = new SphereGeometry(r, 16, 8, 0, TAU, 0, Math.PI / 2);
    T(dome, { x: top.xc, y: yTop + 0.0062, z: top.zc });
    kit.part(dome, snow ? SNOW : blue, MAT.plain, null, { ink: blue });
    kit.cyl(0.0006, 0.0006, 0.007, { x: top.xc, y: yTop + 0.0062 + r + 0.0035, z: top.zc }, 0xf2c45c, 4, MAT.plain, null, { hull: false });
    kit.box(0.0036, 0.0007, 0.0007, { x: top.xc, y: yTop + 0.0062 + r + 0.005, z: top.zc }, 0xf2c45c, MAT.plain, null, { hull: false });
    // little arched windows round the drum
    for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + Math.PI / 4; kit.pane(0.0022, 0.0036, { x: top.xc + Math.sin(a) * (r * 1.04 + 0.0004), y: yTop + 0.0031, z: top.zc + Math.cos(a) * (r * 1.04 + 0.0004), yaw: a }, PANE, 1); }
    topY = yTop + 0.0062 + r + 0.007;
    const cx = top.xc - side * (top.wf / 2 - 0.006), cz = top.zc - top.df / 2 + 0.006;
    kit.box(0.0058, 0.011, 0.0058, { x: cx, y: yTop + 0.0055, z: cz }, wallC, MAT.wall, UV.wall, { ink: edgeC });
    kit.box(0.0078, 0.0016, 0.0078, { x: cx, y: yTop + 0.0118, z: cz }, blue, MAT.plain, null, { hull: false });
    chimney = [cx, yTop + 0.013, cz];
  } else {
    const sw = top.wf * 0.36, sd = top.df * 0.42;
    const sx = top.xc + side * (top.wf / 2 - sw / 2 - 0.002), sz = top.zc - top.df / 2 + sd / 2 + 0.002;
    kit.box(sw, q * 0.62, sd, { x: sx, y: yTop + q * 0.31, z: sz }, wallC, MAT.wall, UV.wall, { ink: edgeC, lines: true });
    kit.box(sw + 0.002, 0.0026, sd + 0.002, { x: sx, y: yTop + q * 0.62 + 0.0013, z: sz }, snow ? SNOW : blue, MAT.plain, null, { ink: blue, w: 0.6 });
    archDoor(kit, { w: sw * 0.5, h: q * 0.5, y: yTop + 0.0035, z: sz + sd / 2, leaf: blue, frame: null, x: sx });
    const cx = top.xc - side * (top.wf / 2 - 0.006), cz = top.zc - top.df / 2 + 0.007;
    kit.box(0.0058, 0.012, 0.0058, { x: cx, y: yTop + 0.006, z: cz }, wallC, MAT.wall, UV.wall, { ink: edgeC });
    kit.box(0.0082, 0.0016, 0.0082, { x: cx, y: yTop + 0.0128, z: cz }, blue, MAT.plain, null, { hull: false });
    const shadeW = top.wf * 0.62, shadeD = top.df * 0.49;
    const shadeX = top.xc - side * top.wf * 0.12, shadeZ = top.zc + top.df * 0.19;
    const shadeY = yTop + q * 0.52;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(q * 0.043, shadeY - yTop, q * 0.043,
      { x: shadeX + sx * shadeW * 0.47, y: (shadeY + yTop) / 2, z: shadeZ + sz * shadeD * 0.45 }, trim, MAT.wood, UV.wood, { hull: false });
    for (let i = 0; i < 5; i++) kit.box(shadeW / 5, q * 0.04, shadeD, {
      x: shadeX + (i - 2) * shadeW / 5, y: shadeY, z: shadeZ, rx: 0.08,
    }, i % 2 && !snow ? blue : SNOW, MAT.plain, null, { hull: false });
    chimney = [cx, yTop + 0.014, cz];
    topY = yTop + q * 0.62 + 0.003;
  }
  loggia(kit, S, fz, wallC, mixHex(trim, wallC, 0.58));
  // A climbing vine is rooted in its urn and trained up the loggia's outer pier.
  const vx = -side * dw * 0.86, vz = fz + q * 0.17;
  kit.cyl(q * 0.086, q * 0.062, q * 0.18, { x: vx, y: q * 0.09, z: vz }, 0xb66d4f, 9, MAT.plain, null, { hull: false });
  let previous = [vx, q * 0.16, vz];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6, bend = Math.max(0, (t - 0.66) / 0.34);
    const p = [vx + side * (Math.sin(t * 12) * q * 0.052 + bend * dw * 0.48), dh * (0.10 + t), vz + q * 0.065];
    kit.beam(previous, p, q * 0.035, 0x6c7752, MAT.wood, { hull: false });
    plantBlob(kit, rnd, p, q * (i > 3 ? 0.16 : 0.10), 0x5e8946, i % 3 === 0 ? 0x638c49 : 0xcc5480, 5);
    previous = p;
  }
  // The arched door and its stone step.
  archDoor(kit, { w: dw, h: dh, z: fz, leaf: vary(trim, rnd, 0.04), frame: edgeC });
  kit.box(dw + 0.01, 0.0016, 0.006, { y: 0.0008, z: fz + 0.003 }, mixHex(trim, 0xffffff, 0.6), MAT.plain, null, { hull: false });
  kit.box(dw * 0.68, dh * 0.40, q * 0.027, { y: dh * 0.35, z: fz + 0.0021 }, mixHex(trim, 0x142e42, 0.30), MAT.wood, UV.wood, { hull: false });
  const fan = new CircleGeometry(dw * 0.33, 12, 0, Math.PI);
  kit.glassGeo(fan, { y: dh - dw / 2, z: fz + 0.0023 }, 0x95c0c7, 1);
  // windows: small arches with blue shutters
  const ww = S.win.w * 0.86, wh = S.win.h;
  const archWin = (at, shutters = true, w = ww, height = wh) => {
    const lit = rnd() < 0.82 ? 1 : 0;
    sashGlass(kit.pane(w, height * 0.72, at(0.0008, -height * 0.14), PANE, lit));
    sashGlass(kit.glassGeo(new CircleGeometry(w / 2, 10, 0, Math.PI), at(0.0008, height * 0.22), PANE, lit));
    if (shutters) for (const s of [-1, 1]) {
      const dx = s * w * 0.76, shutterW = w * 0.43;
      kit.box(shutterW, height, 0.0018, at(0.0013, 0, dx), trim, MAT.wood, UV.wood, { hull: false });
      for (const k of [-0.29, -0.09, 0.11, 0.31]) kit.box(shutterW * 0.86, height * 0.055, 0.0012,
        at(0.0026, height * k, dx), mixHex(trim, wallC, 0.17), MAT.plain, null, { hull: false });
    }
    else { const ring = new TorusGeometry(w / 2 + 0.0009, 0.0009, 4, 10, Math.PI); T(ring, at(0.001, height * 0.22)); kit.part(ring, trim, MAT.plain, null, { hull: false }); }
    kit.box(w + 0.003, 0.0014, 0.0032, at(0.0014, -height / 2 - 0.0006), shutters ? 0xffffff : trim, MAT.plain, null, { hull: false });
  };
  for (let f = 0; f < floors; f++) {
    const b = boxes[f], y = f * ST + S.sill + wh / 2, zf = b.zc + b.df / 2;
    if (f === 0) {
      // beside the door there is only room for plain arches (no shutters)
      const x = dw / 2 + 0.0045 + ww / 2 + 0.001;
      if (x + ww / 2 + 0.002 < b.wf / 2) for (const s of [-1, 1]) archWin(wallAt(s * x, y, zf, 0), false);
    } else {
      const glassW = Math.min(b.wf * 0.36, q * 0.79), glassH = ST * 0.60;
      const at = wallAt(b.xc, f * ST + ST * 0.45, zf, 0);
      archWin(at, true, glassW, glassH);
      kit.box(q * 0.045, glassH * 0.86, q * 0.044, at(q * 0.05, -glassH * 0.05), trim, MAT.wood, UV.wood, { hull: false });
      kit.box(glassW, q * 0.054, q * 0.043, at(q * 0.05, glassH * 0.22), trim, MAT.wood, UV.woodAlong, { hull: false });
    }
    for (const s of [1, -1]) archWin(wallAt(b.xc + s * b.wf / 2, y, b.zc, s * Math.PI / 2));
    for (const s of [1, -1]) if (b.wf > 0.05) archWin(wallAt(b.xc + s * b.wf * 0.24, y, b.zc - b.df / 2, Math.PI));
  }
  return { chimney, glow: [0, dh * 0.6, fz + 0.004], door: { z: fz + 0.0012, w: dw, h: dh, color: trim, arch: true }, top: topY };
}

/** A blob of leaves with flowers (bougainvillea, potted plants). */
function plantBlob(kit, rnd, [x, y, z], r, leaf, flower, n = 6) {
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU, d = rnd() * r * 0.7;
    const g = new IcosahedronGeometry(r * (0.45 + rnd() * 0.25), 0);
    T(g, { x: x + Math.cos(a) * d, y: y + (rnd() - 0.4) * r * 0.6, z: z + Math.sin(a) * d * 0.5 });
    kit.part(g, k % 3 === 0 ? leaf : flower, MAT.leaf, null, { hull: false });
  }
}

// ---------------------------------------------------------------- 蒸汽工坊 steampunk

/** Riveted roof monitor: a bank of northlights above the vault, stepped to one side of the stacks. */
function roofMonitor(kit, S, h, y, iron, brass, low = false) {
  const w = h.w * 0.76, d = h.d * 0.28, ht = S.person * (0.33 + (h.variant ?? 0) % 3 * 0.065);
  const z = h.d * 0.10, bottom = y - S.person * 0.10;
  kit.box(w, ht, d, { y: bottom + ht / 2, z }, iron, MAT.plain, null, { hull: false });
  const n = low ? 1 : 4;
  for (const sign of [-1, 1]) {
    const paneZ = z + sign * (d / 2 + S.person * 0.006);
    for (let i = 0; i < n; i++) sashGlass(kit.pane(w / n * 0.83, ht * 0.58, {
      x: w * ((i + 0.5) / n - 0.5), y: bottom + ht * 0.60, z: paneZ, yaw: sign < 0 ? Math.PI : 0,
    }, 0x90bfc0, i % 3 === 2 ? 0 : 1), 0.08 + 0.38 * i / n);
  }
  kit.box(w * 1.09, ht * 0.10, d * 1.19, { y: bottom + ht, z }, brass, MAT.plain, null, { hull: false });
  kit.box(w * 1.065, ht * 0.080, d * 1.14, { y: bottom + ht * 1.075, z }, h.snow ? SNOW : mixHex(iron, 0x506a6e, 0.34), MAT.plain, null, { hull: false });
  return bottom + ht * 1.115;
}

function steampunk(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w, D = h.d, ST = S.storey, H = ST * floors;
  const brick = vary(pal.wall, rnd, 0.03), iron = vary(pal.roof, rnd, 0.03), brass = pal.trim, accent = pal.accent;
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  // brick walls, an iron plinth, brass bands at each storey, iron pilasters
  kit.box(W, H, D, { y: H / 2 }, brick, MAT.stone, (x, y, z) => [x + z, y * 1.2], { ink: mixHex(brick, 0x000000, 0.4), lines: true });
  kit.box(W + 0.0026, S.house.base * 1.2, D + 0.0026, { y: S.house.base * 0.6 }, mixHex(iron, 0x000000, 0.2), MAT.plain, null, { hull: false });
  for (let f = 1; f <= floors; f++) kit.box(W + 0.0022, 0.0022, D + 0.0022, { y: f * ST - (f === floors ? 0.0011 : 0) }, brass, MAT.plain, null, { hull: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0042, H, 0.0042, { x: sx * (W / 2 - 0.0004), y: H / 2, z: sz * (D / 2 - 0.0004) }, iron, MAT.plain, null, { hull: false });
  // the barrel roof: an iron vault with brass ribs, brick half-moons at the ends
  const Rb = D / 2 + 0.003;
  {
    const g = new CylinderGeometry(Rb, Rb, W + 0.006, 18, 1, true, 0, Math.PI);
    g.rotateZ(Math.PI / 2);
    g.translate(0, H - 0.0005, 0);
    g.scale(1, 0.62, 1);
    g.translate(0, H * 0.38 - 0.0002, 0);
    kit.part(g, iron, MAT.roof, (x, y, z) => [x, Math.atan2(z, y - H) * Rb * 1.4], { ink: iron, lines: false });
    for (const s of [-1, 1]) {
      const end = new CircleGeometry(Rb - 0.0006, 16, 0, Math.PI);
      end.scale(1, 0.62, 1);
      end.rotateY(s * Math.PI / 2);
      end.translate(s * (W / 2), H - 0.0005, 0);
      kit.part(end, brick, MAT.stone, (x, y, z) => [z, y * 1.2], { hull: false });
    }
    for (const x of [-W / 2 + 0.003, -W / 6, W / 6, W / 2 - 0.003]) {
      const rib = new TorusGeometry(Rb + 0.0006, 0.0011, 4, 14, Math.PI);
      rib.rotateY(Math.PI / 2);
      rib.scale(1, 0.62, 1);
      rib.translate(x, H - 0.0005, 0);
      kit.part(rib, brass, MAT.plain, null, { hull: false });
    }
    if (snow) {
      const sg = new CylinderGeometry(Rb + 0.0016, Rb + 0.0016, W + 0.004, 12, 1, true, Math.PI / 6, (2 * Math.PI) / 3);
      sg.rotateZ(Math.PI / 2);
      sg.scale(1, 0.62, 1);
      sg.translate(0, H - 0.0005, 0);
      kit.part(sg, SNOW, MAT.plain, null, { hull: false });
    }
  }
  const roofTop = H + Rb * 0.62;
  // chimney stacks at the back: brick, brass bands, flared iron tops
  const hand = (h.variant ?? 0) % 2 ? -1 : 1;
  const stacks = [[-hand * W * 0.30, -D * 0.28, S.person * 1.48], [hand * W * 0.18, -D * 0.3, S.person * 0.82]];
  if (rnd() < 0.5) stacks.reverse();
  let chimney = null, topY = roofMonitor(kit, S, h, roofTop, iron, brass);
  for (const [x, z, ht] of stacks) {
    kit.cyl(0.0042, 0.005, ht, { x, y: H + ht / 2, z }, brick, 10, MAT.stone, (xx, yy, zz) => [Math.atan2(zz - z, xx - x) * 0.006, yy * 1.2], { ink: mixHex(brick, 0x000000, 0.4) });
    for (const f of [0.55, 0.85]) kit.cyl(0.0051, 0.0051, 0.0016, { x, y: H + ht * f, z }, brass, 10, MAT.plain, null, { hull: false });
    kit.cyl(0.0062, 0.0046, 0.0036, { x, y: H + ht + 0.0016, z }, snow ? SNOW : iron, 10, MAT.plain, null, { ink: iron, w: 0.7 });
    if (!chimney) chimney = [x, H + ht + 0.004, z];
    topY = Math.max(topY, H + ht + 0.004);
  }
  // a big brass gear on the front gable (upper storey) or beside the door
  const gy = floors > 1 ? ST + S.sill + S.win.h * 0.7 : ST * 0.72, gx = floors > 1 ? 0 : -(dw / 2 + 0.012);
  const gr = floors > 1 ? 0.0105 : 0.0068;
  gearParts(kit, gr, floors > 1 ? 12 : 9, { x: gx, y: gy, z: fz + 0.0014 }, brass);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    const recess = new CircleGeometry(gr * 0.14, 8);
    kit.part(T(recess, { x: gx + gr * 0.62 * Math.cos(a), y: gy + gr * 0.62 * Math.sin(a), z: fz + 0.0024 }), mixHex(iron, 0x26282c, 0.65), MAT.plain, null, { hull: false });
  }
  if (floors > 1) gearParts(kit, gr * 0.55, 8, { x: gx + gr * 0.82, y: gy + gr * 1.38, z: fz + 0.0012 }, mixHex(brass, 0x8a5a2a, 0.3));
  // a copper pipe up the front corner with a valve wheel
  const px = W / 2 - 0.0062;
  kit.cyl(0.0016, 0.0016, H - 0.002, { x: px, y: H / 2, z: fz + 0.0024 }, accent, 8, MAT.plain, null, { ink: accent, w: 0.6 });
  for (const y of [0.012, H * 0.5, H - 0.008]) kit.box(0.0042, 0.0018, 0.0026, { x: px, y, z: fz + 0.0022 }, brass, MAT.plain, null, { hull: false });
  const wheel = new TorusGeometry(0.0034, 0.0007, 4, 12);
  T(wheel, { x: px, y: S.sill + 0.002, z: fz + 0.0046 });
  kit.part(wheel, 0xc0392b, MAT.plain, null, { hull: false });
  // a furnace grate glowing at the foot of the front wall (orange at night)
  {
    const gx = -(dw / 2 + 0.006 + S.win.w / 2);
    kit.box(0.0098, 0.0058, 0.0014, { x: gx, y: 0.0062, z: fz + 0.0007 }, mixHex(iron, 0x000000, 0.3), MAT.plain, null, { hull: false });
    kit.glow(0.0078, 0.0036, 0.0008, { x: gx, y: 0.0062, z: fz + 0.0014 }, 0xff8a3a, 4);
    for (let k = 0; k < 4; k++) kit.box(0.0006, 0.0038, 0.0008, { x: gx - 0.0029 + k * 0.00195, y: 0.0062, z: fz + 0.002 }, iron, MAT.plain, null, { hull: false });
  }
  // door: riveted iron with a brass frame, an iron awning; a gas lamp
  kit.box(dw + 0.0046, dh + 0.003, 0.0018, { y: (dh + 0.003) / 2, z: fz + 0.0009 }, brass, MAT.plain, null, { hull: false });
  const leafC = mixHex(iron, accent, 0.45);
  kit.box(dw, dh, 0.0013, { y: dh / 2, z: fz + 0.0017 }, leafC, MAT.plain, null, { hull: false });
  for (const fy of [0.15, 0.5, 0.85]) kit.box(dw * 0.94, 0.0014, 0.0008, { y: dh * fy, z: fz + 0.0026 }, mixHex(leafC, 0x000000, 0.25), MAT.plain, null, { hull: false });
  for (const sx of [-1, 1]) for (const fy of [0.15, 0.5, 0.85]) kit.box(0.0012, 0.0012, 0.0008, { x: sx * dw * 0.4, y: dh * fy, z: fz + 0.0031 }, brass, MAT.plain, null, { hull: false });
  kit.box(dw + 0.012, 0.0018, 0.0085, { rx: 0.25, y: dh + 0.0052, z: fz + 0.004 }, snow ? SNOW : iron, MAT.plain, null, { ink: iron, w: 0.7 });
  kit.box(dw + 0.01, 0.0018, 0.0062, { y: 0.0009, z: fz + 0.0031 }, 0x6a6470, MAT.stone, UV.stone, { hull: false });
  const lx = dw / 2 + 0.0068;
  kit.box(0.001, 0.001, 0.005, { x: lx, y: dh * 0.86, z: fz + 0.0025 }, iron, MAT.plain, null, { hull: false });
  kit.glow(0.0032, 0.0042, 0.0032, { x: lx, y: dh * 0.82, z: fz + 0.0052 }, 0xf6dc94, 1);
  // windows: tall factory windows with an iron grid on the ground floor, portholes above and at the sides
  const ww = S.win.w, wh = S.win.h;
  for (const s of [-1, 1]) {
    const x = s * (dw / 2 + 0.006 + ww / 2) + (floors > 1 ? 0 : s > 0 ? 0 : -0.0005);
    if (floors === 1 && s < 0) { roundWindow(kit, wallAt(x - 0.002, S.sill + wh * 0.9, fz, 0), 0.0042, brass, rnd); continue; }
    windowAt(kit, wallAt(x, S.sill + wh * 0.55, fz, 0), { w: ww, h: wh * 1.2, frame: iron, kind: "grid", rnd, mull: iron, sill: brass });
  }
  for (let f = 1; f < floors; f++) {
    const y = f * ST + S.sill + S.win.h * 0.55, deck = f * ST + S.person * 0.065;
    const depth = D * 0.105, width = W * 0.85;
    kit.box(width, S.person * 0.063, depth, { y: deck, z: fz + depth / 2 }, iron, MAT.plain, null, { hull: false });
    kit.box(width, S.person * 0.034, S.person * 0.032, { y: deck + S.rail * 0.75, z: fz + depth }, brass, MAT.plain, null, { hull: false });
    for (const k of [-0.46, -0.16, 0.16, 0.46]) {
      const x = width * k;
      kit.box(S.person * 0.032, S.rail * 0.75, S.person * 0.032, { x, y: deck + S.rail * 0.375, z: fz + depth }, iron, MAT.plain, null, { hull: false });
      kit.beam([x, deck - S.person * 0.16, fz], [x, deck, fz + depth], S.person * 0.038, iron, MAT.plain, { hull: false });
    }
    for (const x of [-W * 0.29, W * 0.29]) windowAt(kit, wallAt(x, y, fz, 0), {
      w: W * 0.17, h: S.win.h * 1.32, frame: iron, mull: brass, rnd, kind: "grid", sill: iron, lintel: false,
    });
    if (f > 1) roundWindow(kit, wallAt(0, y, fz, 0), S.person * 0.17, brass, rnd);
  }
  for (let f = 0; f < floors; f++) for (const s of [1, -1]) {
    roundWindow(kit, wallAt(s * W / 2, f * ST + S.sill + wh * 0.55, 0, s * Math.PI / 2), 0.0058, brass, rnd);
    roundWindow(kit, wallAt(s * W * 0.22, f * ST + S.sill + wh * 0.55, -fz, Math.PI), 0.0058, brass, rnd);
  }
  return { chimney, glow: [lx, dh * 0.82, fz + 0.0052], door: { z: fz + 0.0017, w: dw, h: dh, color: leafC }, top: topY };
}

// ---------------------------------------------------------------- 童话蘑菇屋 mushroom

/** stem height of a mushroom house in storeys */
const mushStem = (floors) => 1 + 0.62 * (floors - 1);

/** The crown, rolled lip and radial gills share their edge vertices. Spots follow the same surface. */
function fairyCap(kit, S, h, H, rS, cap, cream, mini, low = false) {
  const variant = h.variant ?? 0, phase = variant * 1.71 + 0.46;
  const rise = S.person * (mini ? 0.62 : SIZES.mushroom.roof * (1 + 0.12 * (h.floors - 1)));
  const radius = rS * (mini ? 1.5 : 1.42 * (1 + 0.07 * (h.floors - 1)));
  const rim = H - rise * 0.12;
  const rings = [[rS / radius * 0.82, -0.21], [0.85, -0.22], [0.99, -0.15], [1, -0.025],
    [0.94, 0.22], [0.80, 0.43], [0.64, 0.62], [0.47, 0.82], [0.26, 0.99], [0, 1.08]];
  const point = (a, r, lift) => {
    const curve = Math.sin(a * 5 + phase) + 0.42 * Math.sin(a * 3 - phase);
    const R = radius * r * (1 + 0.039 * r * curve);
    const lean = (variant % 2 ? 1 : -1) * (1 - r) * radius * 0.27;
    return [Math.cos(a) * R + lean, rim + rise * (lift + 0.115 * r * r * curve), Math.sin(a) * R];
  };
  const segments = low ? 15 : 30, pos = [], idx = [], colors = [];
  const gill = C(mixHex(cream, 0x8c535c, 0.53)), lip = C(mixHex(cream, cap, 0.22));
  const crown = C(cap), highlight = C(0xffcca5), shade = new Color();
  for (const [j, [r, lift]] of rings.entries()) {
    const n = r === 0 ? 1 : segments;
    for (let k = 0; k < n; k++) {
      const a = k * TAU / segments;
      pos.push(...point(a, r, lift));
      if (j < 2) shade.copy(gill).multiplyScalar(k % 2 ? 1.12 : 0.78);
      else if (j === 2) shade.copy(lip);
      else {
        shade.copy(crown).lerp(j < 5 ? lip : highlight, j < 5 ? 0.16 : 0.065 * lift);
        shade.multiplyScalar(j === 3 ? 0.62 : 0.84 + lift * 0.19 + 0.055 * Math.cos(a * 5 + phase));
      }
      colors.push(shade.r, shade.g, shade.b);
      if (j === rings.length - 1) continue;
      const i = j * segments + k, next = j * segments + (k + 1) % segments, up = (j + 1) * segments;
      if (j === rings.length - 2) idx.push(i, up, next);
      else idx.push(i, i + segments, next, next, i + segments, next + segments);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  kit.part(g, cap, MAT.plain, null, { hull: false }).setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  // Use the crown's own cross section for the glaze and snow line so a sloping spot cannot float.
  const skin = (a, r, above) => {
    let i = 4;
    while (i < rings.length - 1 && rings[i][0] > r) i++;
    const [r0, y0] = rings[i - 1], [r1, y1] = rings[i];
    const p = point(a, r, y0 + (y1 - y0) * (r - r0) / (r1 - r0));
    p[1] += above;
    return p;
  };
  const spots = mini ? 6 : low ? 7 : 12;
  for (let k = 0; k < spots; k++) {
    const a = k * 2.39996 + phase, r = 0.40 + ((k * 7) % 9) * 0.055;
    const half = 0.056 + ((k + variant) % 3) * 0.018, p = [], tri = [], edges = low ? 6 : 10;
    p.push(...skin(a, r, rise * 0.035));
    for (let i = 0; i < edges; i++) {
      const t = i * TAU / edges;
      p.push(...skin(a + Math.cos(t) * half / r, r + Math.sin(t) * half, rise * 0.018));
      tri.push(0, 1 + i, 1 + (i + 1) % edges);
    }
    const spot = new BufferGeometry();
    spot.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    spot.setIndex(tri);
    kit.part(spot, cream, MAT.plain, null, { hull: false });
  }
  if (h.snow) {
    const p = [...point(0, 0, 1.105)], tri = [];
    for (let row = 0; row < 2; row++) for (let i = 0; i < segments; i++) {
      const a = i * TAU / segments, next = (i + 1) % segments;
      p.push(...skin(a, row ? 0.42 + 0.07 * Math.cos(3 * a) : 0.26, rise * 0.025));
      if (row === 0) tri.push(0, 1 + next, 1 + i);
      else tri.push(1 + i, 1 + next, 1 + segments + i, 1 + next, 1 + segments + next, 1 + segments + i);
    }
    const snow = new BufferGeometry();
    snow.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
    snow.setIndex(tri);
    kit.part(snow, SNOW, MAT.plain, null, { hull: false });
  }
  if (!low) for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8 + phase, p = point(a, 0.92, -0.18);
    kit.glassGeo(new IcosahedronGeometry(S.person * 0.033, 0), { x: p[0], y: p[1], z: p[2] }, 0xffc373, 4);
  }
  return { rise, rim, skin };
}

/** A crescent gallery between the cap and the entrance. Radial supports follow the taper of the stalk. */
function stemGallery(kit, S, h, wood, low = false) {
  if (h.floors < 2) return;
  const q = S.person, r = h.d / 2, deck = S.door.h + q * 0.27;
  const side = (h.variant ?? 0) % 2 ? -1 : 1, rail = q * 0.31, spans = low ? 4 : 7;
  const point = (i, radius, y) => {
    const a = side * 0.43 + (i / spans - 0.5) * Math.PI * 0.86;
    return [Math.sin(a) * radius, y, Math.cos(a) * radius];
  };
  const pos = [], edge = mixHex(wood, 0x473036, 0.28);
  for (let i = 0; i < spans; i++) {
    const a = point(i, r * 0.89, deck), b = point(i, r * 1.17, deck);
    const c = point(i + 1, r * 1.17, deck), d = point(i + 1, r * 0.89, deck);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    kit.beam(b, c, q * 0.067, edge, MAT.wood, { hull: false });
    if (low) continue;
    kit.beam(point(i, r * 1.16, deck + rail), point(i + 1, r * 1.16, deck + rail), q * 0.034, wood, MAT.wood, { hull: false });
  }
  const floor = new BufferGeometry();
  floor.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  kit.part(floor, wood, MAT.wood, UV.woodAlong, { hull: false });
  if (!low) for (let i = 0; i <= spans; i++) {
    kit.beam(point(i, r * 1.16, deck), point(i, r * 1.16, deck + rail), q * 0.043, wood, MAT.wood, { hull: false });
    if (i % 2 === 0) kit.beam(point(i, r * 0.97, deck - q * 0.21), point(i, r * 1.16, deck), q * 0.053, edge, MAT.wood, { hull: false });
  }
}

function mushroom(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const D = h.d, ST = S.storey, H = ST * mushStem(floors), q = S.person;
  const rS = D / 2;
  const stemC = vary(pal.wall, rnd, 0.015), capC = vary(pal.roof, rnd, 0.03), wood = pal.trim, dotC = pal.accent;
  const small = !!h.mini;
  // the stem: a little wider at the foot
  const stem = new CylinderGeometry(rS * 0.9, rS * 1.04, H, 22, Math.max(2, floors * 2));
  T(stem, { y: H / 2 });
  kit.part(stem, (x, y, z, o) => o.set(stemC).multiplyScalar(0.94 + 0.06 * Math.min(1, y / (H * 0.6))), MAT.wall, (x, y, z) => [Math.atan2(z, x) * rS, y], { ink: mixHex(stemC, 0x8a84a8, 0.55) });
  const { rise: capH, rim: yRim, skin } = fairyCap(kit, S, h, H, rS, capC, dotC, small);
  if (!small) stemGallery(kit, S, h, wood);
  // Carved buttresses curve into the stem, leaving the door bay clear.
  const rootC = mixHex(wood, stemC, 0.39);
  for (const a of [0.61, -0.61, 1.72, -1.72, 2.73, -2.73]) {
    const toe = [Math.sin(a) * rS * 1.12, q * 0.04, Math.cos(a) * rS * 1.12];
    const elbow = [Math.sin(a) * rS * 1.01, q * 0.31, Math.cos(a) * rS * 1.01];
    const shoulder = [Math.sin(a + 0.13) * rS * 0.97, H * 0.68, Math.cos(a + 0.13) * rS * 0.97];
    kit.beam(toe, elbow, q * 0.12, rootC, MAT.wood, { hull: false });
    kit.beam(elbow, shoulder, q * 0.091, rootC, MAT.wood, { hull: false });
  }
  const ca = -Math.PI / 2 + (rnd() - 0.5) * 0.8;
  const [cxp, yC, czp] = skin(ca, 0.42, -q * 0.035);
  kit.cyl(q * 0.079, q * 0.095, q * 0.33, { x: cxp, y: yC + q * 0.13, z: czp, rz: 0.15 }, 0xb38b76, 8, MAT.stone, UV.stone, { hull: false });
  kit.cyl(q * 0.12, q * 0.096, q * 0.075, { x: cxp - q * 0.025, y: yC + q * 0.29, z: czp, rz: 0.15 }, snow ? SNOW : wood, 8, MAT.plain, null, { hull: false });
  // the rounded door in a wooden frame, a stepping stone
  const dw = S.door.w, dh = S.door.h, fz = rS;
  kit.box(dw + 0.004, 0.006, 0.0032, { y: 0.0, z: fz - 0.0006 }, 0x9a92a6, MAT.stone, UV.stone, { hull: false });
  kit.box(dw + 0.0044, dh - dw / 2, 0.0042, { y: (dh - dw / 2) / 2, z: fz - 0.0018 }, mixHex(wood, 0x000000, 0.1), MAT.wood, UV.wood, { hull: false });
  archDoor(kit, { w: dw, h: dh, z: fz + 0.0004, leaf: vary(wood, rnd, 0.05), frame: mixHex(wood, 0x000000, 0.25) });
  kit.cyl(0.0042, 0.0046, 0.0012, { y: 0.0006, z: fz + 0.0082 }, 0xb9b2c6, 10, MAT.stone, null, { hull: false });
  // a little mushroom grown onto the side (two storeys and up)
  if (floors >= 2) {
    const ax = ((h.variant ?? 0) % 2 ? 1 : -1) * rS * 0.98, az = -rS * 0.35, ar = rS * 0.42, aH = H * 0.62, aR = ar * 1.9, aCap = capH * 0.55;
    kit.part(T(new CylinderGeometry(ar * 0.9, ar * 1.05, aH, 14), { x: ax, y: aH / 2, z: az }), stemC, MAT.wall, (x, y, z) => [Math.atan2(z - az, x - ax) * ar, y], { ink: mixHex(stemC, 0x8a84a8, 0.55) });
    const ac = new SphereGeometry(1, 18, 8, 0, TAU, 0, Math.PI / 2);
    ac.scale(aR, aCap, aR);
    T(ac, { x: ax, y: aH - aCap * 0.12, z: az });
    kit.part(ac, snow ? SNOW : mixHex(capC, dotC, 0.15), MAT.plain, null, { ink: capC });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.5, el = 0.5;
      const dot = new CylinderGeometry(0.0026, 0.0026, 0.0014, 8);
      alongNormal(dot, [ax + Math.cos(a) * Math.cos(el) * aR, aH - aCap * 0.12 + Math.sin(el) * aCap, az + Math.sin(a) * Math.cos(el) * aR], [Math.cos(a) * Math.cos(el) / aR, Math.sin(el) / aCap, Math.sin(a) * Math.cos(el) / aR]);
      kit.part(dot, snow ? 0xffffff : dotC, MAT.plain, null, { hull: false });
    }
    roundWindow(kit, wallAt(ax + Math.sin(-0.9) * ar * 1.02, aH * 0.45, az + Math.cos(-0.9) * ar * 1.02, -0.9), 0.0042, mixHex(wood, 0x000000, 0.15), rnd, 0.0012);
  }
  // round windows round the stem
  const wr = small ? 0.0046 : 0.0058;
  for (let f = 0; f < floors; f++) {
    const y = f * ST * 0.62 + S.sill + S.win.h * 0.55 + (f ? ST * 0.12 : 0);
    if (y > yRim - 0.006) continue;
    const angs = f === 0 ? [0.95, -0.95, Math.PI * 0.62, -Math.PI * 0.62] : [0, 1.1, -1.1, Math.PI];
    for (const a of angs) {
      if (small && Math.abs(a) > 2) continue;
      const rr = rS * (1.04 - 0.14 * (y / H));
      roundWindow(kit, wallAt(Math.sin(a) * rr, y, Math.cos(a) * rr, a), wr, mixHex(wood, 0x000000, 0.15), rnd, 0.0014);
    }
  }
  // A shell-shaped entrance hood springs from the carved arch.
  const hoodR = dw * 0.61, hoodZ = fz + dw * 0.12, hoodY = dh - dw * 0.10;
  const hood = new SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  kit.part(T(hood, { x: 0, y: hoodY, z: hoodZ, sx: hoodR, sy: dw * 0.22, sz: dw * 0.37 }), mixHex(capC, wood, 0.23), MAT.plain, null, { hull: false });
  sashGlass(kit.pane(dw * 0.34, dh * 0.17, { y: dh * 0.68, z: fz + 0.0024 }, 0x9abab4, 1));
  // a lantern on a crooked post and a couple of little mushrooms at the foot
  const la = 0.62, lx = Math.sin(la) * (rS + 0.0045), lz = Math.cos(la) * (rS + 0.0045);
  kit.beam([Math.sin(la) * rS * 0.95, dh * 0.83, Math.cos(la) * rS * 0.95], [lx, dh * 0.94, lz], q * 0.048, wood, MAT.wood, { hull: false });
  kit.box(q * 0.033, dh * 0.06, q * 0.033, { x: lx, y: dh * 0.91, z: lz }, wood, MAT.plain, null, { hull: false });
  kit.glow(0.0034, 0.0042, 0.0034, { x: lx, y: dh * 0.86, z: lz }, 0xf6dc94, 1);
  for (const [a, s] of [[2.2, 0.8], [2.5, 0.55], [-2.3, 0.7]]) {
    const mx = Math.sin(a) * (rS + 0.006), mz = Math.cos(a) * (rS + 0.006);
    kit.cyl(0.0012 * s * 1.4, 0.0016 * s * 1.4, 0.006 * s, { x: mx, y: 0.003 * s, z: mz }, 0xf6eedc, 6, MAT.plain, null, { hull: false });
    const c = new SphereGeometry(0.004 * s, 8, 4, 0, TAU, 0, Math.PI / 2);
    T(c, { x: mx, y: 0.0056 * s, z: mz, sy: 0.7 });
    kit.part(c, capC, MAT.plain, null, { hull: false });
  }
  return { chimney: [cxp - q * 0.025, yC + q * 0.33, czp], glow: [lx, dh * 0.86, lz], door: { z: fz + 0.0016, w: dw, h: dh, color: wood, arch: true }, top: yRim + capH * 1.08 };
}

// ---------------------------------------------------------------- tents (level 1)

/** A level-1 home: a ridge tent with its door flaps tied back (the opening clears a person's head). */
function tent(kit, S, h) {
  const { pal, rnd } = h;
  const look = h.look ?? "cottage";
  const W = S.tent.w, D = S.tent.d, Ht = S.tent.h;
  const base = { cottage: 0xf3ead8, wafu: mixHex(pal.roof ?? 0x3b4250, 0xf3ead8, 0.55), mediterranean: 0xfbf8f1, steampunk: 0xcbb48a }[look] ?? 0xf3ead8;
  const canvas = vary(base, rnd, 0.03), stripe = vary((look === "mediterranean" ? pal.trim : pal.accent) ?? 0xd98c3f, rnd, 0.04), shade = mixHex(canvas, 0xb8a98f, 0.4);
  const half = W / 2 + 0.003;
  const th = Math.atan2(Ht, half);
  const len = Math.hypot(half, Ht) + 0.001;
  // two sloped panels from the ridge to the ground (a stripe along the hem)
  for (const side of [1, -1]) {
    const p = new BoxGeometry(0.0022, len, D);
    T(p, { rz: side * (Math.PI / 2 - th), x: (side * half) / 2, y: Ht / 2 });
    kit.part(p, canvas, MAT.wall, UV.wall, { ink: shade, lines: true });
    const s = new BoxGeometry(0.0026, 0.006, D + 0.0008);
    T(s, { rz: side * (Math.PI / 2 - th), x: side * (half - 0.0026), y: 0.0028 });
    kit.part(s, stripe, MAT.plain, null, { hull: false });
    if (h.snow) {
      const sn = new BoxGeometry(0.0016, len * 0.55, D * 0.96);
      T(sn, { rz: side * (Math.PI / 2 - th), x: side * (half * 0.27 + 0.0012), y: Ht * 0.73 + 0.0008 });
      kit.part(sn, SNOW, MAT.plain, null, { hull: false });
    }
  }
  // front and back gables: the back closed, the front open (a dark doorway, flaps tied back)
  const tri = (z, open) => {
    const g = new BufferGeometry();
    const v = open
      ? [[-half, 0, z], [-S.door.w * 0.62, 0, z], [0, Ht, z], [S.door.w * 0.62, 0, z], [half, 0, z], [0, Ht, z]]
      : [[-half, 0, z], [half, 0, z], [0, Ht, z]];
    g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
    g.computeVertexNormals();
    return g;
  };
  kit.part(tri(-D / 2, false).rotateY(Math.PI).translate(0, 0, -D), canvas, MAT.wall, UV.wall, { hull: false });
  kit.part(tri(D / 2 - 0.0004, true), shade, MAT.wall, UV.wall, { hull: false });
  {
    const g = new BufferGeometry();
    const v = [[-S.door.w * 0.62, 0, D / 2 - 0.004], [S.door.w * 0.62, 0, D / 2 - 0.004], [0, Ht * 0.97, D / 2 - 0.004]];
    g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
    g.computeVertexNormals();
    kit.part(g, 0x3a2f45, MAT.plain, null, { hull: false });
  }
  for (const side of [1, -1]) {
    kit.box(0.006, Ht * 0.7, 0.0016, { rz: side * 0.22, x: side * (S.door.w * 0.62 + 0.004), y: Ht * 0.35, z: D / 2 + 0.001 }, stripe, MAT.plain, null, { hull: false });
    kit.cyl(0.0008, 0.0008, 0.012, { rz: side * 0.9, x: side * (half + 0.004), y: 0.004, z: D / 2 + 0.004 }, 0xd8c39a, 4, MAT.plain, null, { hull: false });
  }
  const poleC = look === "steampunk" ? pal.trim ?? 0xc9a24a : 0x7d5c4a;
  for (const z of [D / 2 + 0.0015, -D / 2 - 0.0015]) kit.cyl(0.0011, 0.0011, Ht + 0.006, { y: (Ht + 0.006) / 2, z }, poleC, 6, MAT.wood, UV.bark, { ink: poleC, w: 0.6 });
  kit.box(0.0018, 0.0018, D + 0.004, { y: Ht + 0.0006 }, poleC, MAT.wood, UV.woodAlong, { ink: poleC, w: 0.6 });
  let chimney = null;
  if (look === "steampunk") {
    // a stovepipe through the canvas, a brass cap
    kit.cyl(0.0016, 0.0016, Ht * 0.55, { x: half * 0.42, y: Ht * 0.72, z: -D * 0.25 }, 0x4b4e55, 8, MAT.plain, null, { ink: 0x4b4e55, w: 0.6 });
    kit.cyl(0.0026, 0.0018, 0.002, { x: half * 0.42, y: Ht + 0.0012, z: -D * 0.25 }, pal.trim ?? 0xc9a24a, 8, MAT.plain, null, { hull: false });
    chimney = [half * 0.42, Ht + 0.003, -D * 0.25];
  }
  // a lantern by the door (warm at night): a paper one for wafu
  kit.cyl(0.0006, 0.0006, 0.016, { x: half + 0.004, y: 0.008, z: D / 2 + 0.002 }, 0x7d5c4a, 4, MAT.plain, null, { hull: false });
  if (look === "wafu") {
    const lan = new SphereGeometry(0.0032, 10, 8);
    lan.scale(1, 1.3, 1);
    kit.glassGeo(lan, { x: half + 0.004, y: 0.0185, z: D / 2 + 0.002 }, 0xf06a4a, 2);
  } else kit.glow(0.0042, 0.005, 0.0042, { x: half + 0.004, y: 0.0185, z: D / 2 + 0.002 }, 0xf6dc94, 1);
  return { chimney, glow: [half + 0.004, 0.0185, D / 2 + 0.002], door: { z: D / 2, w: S.door.w, h: S.door.h, color: 0x3a2f45, tent: true }, top: Ht };
}

/** 北欧 level 1: a lavvu (cone tent) with crossed poles out of its top and a door flap tied open. */
function lavvu(kit, S, h) {
  const { pal, rnd, snow } = h;
  const R = homeSize(S, "tent", 1, "nordic").d / 2, Ht = S.person * 1.95;
  const canvas = vary(0xe9dcc4, rnd, 0.03), band = vary(pal.wall ?? 0xa8322d, rnd, 0.03);
  const cone = new CylinderGeometry(0.0012, R, Ht, 18, 3, true);
  T(cone, { y: Ht / 2 });
  kit.part(cone, (x, y, z, o) => o.set(y < Ht * 0.16 || (y > Ht * 0.6 && y < Ht * 0.68) ? band : canvas), MAT.wall, (x, y, z) => [Math.atan2(z, x) * R, y], { ink: mixHex(canvas, 0x6a5a4a, 0.5) });
  if (snow) {
    const sc = new CylinderGeometry(0.0013, R * 0.45, Ht * 0.45, 18, 1, true);
    T(sc, { y: Ht * 0.775 + 0.0004 });
    sc.scale(1.03, 1, 1.03);
    kit.part(sc, SNOW, MAT.plain, null, { hull: false });
  }
  // the doorway: a dark triangle on the front, the flap tied to one side
  const dz = R * 0.98;
  {
    const g = new BufferGeometry();
    const w = S.door.w * 0.58, top = S.door.h * 1.02;
    const v = [[-w, 0, 0], [w, 0, 0], [0, top, -top * (R / Ht)]];
    g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
    g.computeVertexNormals();
    g.translate(0, 0, dz + 0.0016);
    kit.part(g, 0x3a2f45, MAT.plain, null, { hull: false });
    kit.box(0.006, S.door.h * 0.8, 0.0014, { rz: 0.32, x: w + 0.002, y: S.door.h * 0.4, z: dz + 0.002 }, band, MAT.plain, null, { hull: false });
  }
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.3;
    kit.beam([Math.cos(a) * 0.0018, Ht - 0.004, Math.sin(a) * 0.0018], [Math.cos(a) * 0.0045, Ht + 0.011, Math.sin(a) * 0.0045], 0.001, 0x7d5c4a, MAT.wood, { hull: false });
  }
  kit.cyl(0.0006, 0.0006, 0.016, { x: S.door.w * 0.9, y: 0.008, z: dz + 0.004 }, 0x7d5c4a, 4, MAT.plain, null, { hull: false });
  kit.glow(0.0042, 0.005, 0.0042, { x: S.door.w * 0.9, y: 0.0185, z: dz + 0.004 }, 0xf6dc94, 1);
  return { chimney: [0, Ht + 0.006, 0], glow: [S.door.w * 0.9, 0.0185, dz + 0.004], door: { z: dz + 0.0016, w: S.door.w, h: S.door.h, color: 0x3a2f45, tent: true }, top: Ht + 0.011 };
}

/** The tent a style pitches at level 1 (the mushroom folk start in a small mushroom). */
export function tentFor(look) {
  if (look === "nordic") return lavvu;
  if (look === "mushroom") return (kit, S, h) => mushroom(kit, S, { ...h, floors: 1, mini: true, d: homeSize(S, "tent", 1, "mushroom").d });
  if (look === "chinese") return chineseHut;
  if (look === "outpost") return outpostShelter;
  if (look === "cyberpunk") return capsule;
  if (look === "medieval") return croft;
  if (look === "research") return fieldStation;
  return (kit, S, h) => tent(kit, S, { ...h, look });
}

/** Styles by id; an unknown one falls back to the cottage (in its own palette). */
export const HOUSE_STYLES = { cottage, wafu, nordic, mediterranean, steampunk: steamTerrace, mushroom, chinese, outpost, cyberpunk, medieval, research, tent };
export const houseStyleFn = (id, look) => (id === "tent" ? tentFor(look) : HOUSE_STYLES[id] ?? HOUSE_STYLES.cottage);

// ---------------------------------------------------------------- overview models

/** Window panes for the overview (they light up at night: the villages glow from space). */
function lowPanes(kit, S, h, W, D, floors, zOff = 0) {
  for (let f = 0; f < floors; f++) {
    const y = f * S.storey + S.sill + S.win.h / 2;
    const xs = f === 0 ? [-(S.door.w / 2 + 0.0058 + S.win.w / 2), S.door.w / 2 + 0.0058 + S.win.w / 2] : [-W * 0.3, W * 0.3];
    for (const x of xs) kit.pane(S.win.w, S.win.h, { x, y, z: D / 2 + 0.0012 + zOff }, PANE, 1);
    for (const s of [1, -1]) kit.pane(S.win.w, S.win.h, { x: s * (W / 2 + 0.0012), y, yaw: s * Math.PI / 2 }, PANE, 1);
  }
}
function prism(kit, W, D, y0, y1, col, ovr = 0.004) {
  const g = new BufferGeometry();
  const x0 = -W / 2 - ovr, x1 = W / 2 + ovr, zf = D / 2 + ovr * 1.5, zb = -D / 2 - ovr * 1.5;
  const v = [[x0, y0, zf], [x1, y0, zf], [x1, y1, 0], [x0, y0, zf], [x1, y1, 0], [x0, y1, 0], [x1, y0, zb], [x0, y0, zb], [x0, y1, 0], [x1, y0, zb], [x0, y1, 0], [x1, y1, 0],
    [x0, y0, zf], [x0, y1, 0], [x0, y0, zb], [x1, y0, zb], [x1, y1, 0], [x1, y0, zf]];
  g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
  kit.part(g, col, MAT.roof);
}
/** walls with a darker band where each storey's windows are (it reads as a house from afar) */
function lowWalls(kit, S, W, H, D, floors, wallC, winMix = 0.45, at = {}) {
  const winC = new Color(wallC).lerp(new Color(0x5d7ea6), winMix), wc = new Color(wallC);
  const box = new BoxGeometry(W, H, D, 1, floors * 4, 1);
  box.translate(at.x ?? 0, H / 2 + (at.y ?? 0), at.z ?? 0);
  kit.part(box, (x, y, z, o) => { const f = (y / S.storey) % 1; o.copy(f > S.sill / S.storey && f < (S.sill + S.win.h) / S.storey ? winC : wc); }, MAT.wall);
}

export const LOW_HOMES = {
  cyberpunk: lowCyberpunk, medieval: lowMedieval, research: lowResearch,
  cottage(kit, S, h, pal, top) {
    const H = S.storey * h.floors;
    lowWalls(kit, S, h.w, H, h.d, h.floors, pal.wall);
    // (snow sits on the roof, its dark eaves still show: from afar a roof, not a white box)
    prism(kit, h.w, h.d, H - 0.004, top, pal.roof, 0.0055);
    if (h.snow) prism(kit, h.w * 0.94, h.d * 0.86, H + 0.0012, top + 0.0012, SNOW, 0.003);
    cottageDormer(kit, h, H, top - H, pal.wall, pal.roof, pal.trim, true);
    kit.box(0.007, 0.014, 0.007, { x: h.w * 0.25, y: top - 0.004, z: -h.d * 0.2 }, 0xdcd3e6, MAT.stone);
    kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: h.d / 2 + 0.001 }, pal.accent, MAT.wood);
    lowPanes(kit, S, h, h.w, h.d, h.floors);
  },
  wafu(kit, S, h, pal, top) {
    const H = S.storey * h.floors;
    lowWalls(kit, S, h.w, S.storey, h.d, 1, mixHex(pal.trim, 0xc8a27a, 0.35), 0.3);
    if (h.floors > 1) lowWalls(kit, S, h.w, H - S.storey, h.d, h.floors - 1, pal.wall, 0.4, { y: S.storey });
    machiyaRoof(kit, h, H, top - 0.005 - H, pal.roof, pal.wall, pal.trim, true);
    for (let f = 1; f < h.floors; f++) kit.box(h.w + 0.006, 0.003, 0.011, { rx: 0.42, y: f * S.storey, z: h.d / 2 + 0.004 }, pal.roof, MAT.roof);
    kit.box(S.door.w, S.door.h * 0.36, 0.002, { y: S.door.h * 0.82, z: h.d / 2 + 0.0035 }, pal.accent, MAT.plain);
    lowPanes(kit, S, h, h.w, h.d, h.floors);
  },
  nordic(kit, S, h, pal, top) {
    const H = S.storey * h.floors;
    lowWalls(kit, S, h.w, H, h.d, h.floors, pal.wall, 0.3);
    const rise = SIZES.nordic.roof * h.w / SIZES.nordic.w, pd = h.d * 0.17;
    streetGable(kit, 0, H, h.d / 2, h.w, h.d, rise, pal.wall, pal.roof, pal.trim, h.snow, true);
    const galleryFloor = h.floors > 1 ? 1 + (h.variant ?? 0) % (h.floors - 1) : 0;
    if (galleryFloor !== 1) streetGable(kit, 0, S.door.h + S.person * 0.12, h.d / 2 + pd, h.w * 0.61, pd, h.w * 0.1586, pal.wall, pal.roof, pal.trim, h.snow, true);
    if (galleryFloor) kit.box(h.w * 0.71, S.person * 0.07, galleryFloor === 1 ? pd : h.d * 0.115,
      { y: galleryFloor * S.storey + S.person * 0.08, z: h.d / 2 + (galleryFloor === 1 ? pd : h.d * 0.115) / 2 }, pal.trim, MAT.wood);
    kit.box(S.person * 0.26, rise * 0.68, S.person * 0.29, { x: ((h.variant ?? 0) % 2 ? 1 : -1) * h.w * 0.22, y: top - rise * 0.34, z: -h.d * 0.25 }, 0xd5c3ae, MAT.stone);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0042, H, 0.0042, { x: sx * h.w / 2, y: H / 2, z: sz * h.d / 2 }, pal.trim, MAT.plain);
    kit.box(S.door.w + 0.004, S.door.h + 0.002, 0.002, { y: S.door.h / 2, z: h.d / 2 + 0.001 }, pal.trim, MAT.plain);
    kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: h.d / 2 + 0.0018 }, pal.accent, MAT.wood);
    lowPanes(kit, S, h, h.w, h.d, h.floors);
  },
  mediterranean(kit, S, h, pal, top) {
    let last = null;
    const side = (h.variant ?? 0) % 2 ? 1 : -1;
    for (let f = 0; f < h.floors; f++) {
      const wf = h.w * (1 - 0.13 * f), df = h.d * (1 - 0.2 * f), zc = -(h.d - df) / 2;
      const xc = side * (h.w - wf) / 2;
      kit.box(wf, S.storey + 0.003, df, { x: xc, y: f * S.storey + S.storey / 2 + 0.0015, z: zc }, pal.wall, MAT.wall);
      kit.box(wf + 0.003, 0.0022, df + 0.003, { x: xc, y: (f + 1) * S.storey + 0.002, z: zc }, pal.trim, MAT.plain);
      last = { wf, df, zc, xc };
    }
    const yTop = S.storey * h.floors;
    if ((h.variant ?? 0) % 3 !== 2) {
      const r = Math.min(last.wf * 0.44, last.df * 0.47);
      kit.cyl(r, r, 0.006, { x: last.xc, y: yTop + 0.003, z: last.zc }, pal.wall, 8, MAT.wall);
      const dome = new SphereGeometry(r, 8, 4, 0, TAU, 0, Math.PI / 2);
      T(dome, { x: last.xc, y: yTop + 0.006, z: last.zc });
      kit.part(dome, h.snow ? SNOW : pal.roof, MAT.plain);
    } else {
      kit.box(last.wf * 0.36, S.person * 0.62, last.df * 0.42, { x: last.xc + side * (last.wf * 0.32 - 0.002), y: yTop + S.person * 0.31, z: last.zc - last.df * 0.29 + 0.002 }, pal.wall, MAT.wall);
      kit.box(last.wf * 0.62, S.person * 0.04, last.df * 0.49, { x: last.xc - side * last.wf * 0.12, y: yTop + S.person * 0.52, z: last.zc + last.df * 0.19 }, h.snow ? SNOW : pal.roof, MAT.plain);
    }
    loggia(kit, S, h.d / 2, pal.wall, mixHex(pal.trim, pal.wall, 0.58), true);
    kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: h.d / 2 + 0.001 }, pal.trim, MAT.wood);
    for (let f = 0; f < h.floors; f++) {
      const y = f * S.storey + S.sill + S.win.h / 2, zf = (f ? -(h.d * 0.2 * f) / 2 + (h.d * (1 - 0.2 * f)) / 2 : h.d / 2) + 0.0012;
      for (const x of f ? [side * h.w * 0.065 * f] : [-h.w * 0.34, h.w * 0.34]) kit.pane(S.win.w * 0.86, S.win.h, { x, y, z: zf }, PANE, 1);
    }
  },
  steampunk: lowSteamTerrace,
  chinese(kit, S, h, pal, top) { lowChinese(kit, S, h, pal, top, lowWalls, lowPanes); },
  outpost(kit, S, h, pal, top) { lowOutpost(kit, S, h, pal, top, lowWalls, lowPanes); },
  mushroom(kit, S, h, pal, top, mini = false) {
    const H = S.storey * (mini ? 1 : mushStem(h.floors)), rS = h.d / 2;
    kit.cyl(rS * 0.9, rS * 1.04, H, { y: H / 2 }, pal.wall, 10, MAT.wall);
    const { rise } = fairyCap(kit, S, h, H, rS, pal.roof, pal.accent, mini, true);
    if (!mini && h.floors >= 2) {
      stemGallery(kit, S, h, pal.trim, true);
      const x = ((h.variant ?? 0) % 2 ? 1 : -1) * rS * 0.98, z = -rS * 0.35, ar = rS * 0.42, ah = H * 0.62;
      kit.cyl(ar * 0.9, ar * 1.05, ah, { x, y: ah / 2, z }, pal.wall, 8, MAT.wall);
      const annex = new SphereGeometry(1, 10, 4, 0, TAU, 0, Math.PI / 2);
      kit.part(T(annex, { x, y: ah - rise * 0.066, z, sx: ar * 1.9, sy: rise * 0.55, sz: ar * 1.9 }), h.snow ? SNOW : mixHex(pal.roof, pal.accent, 0.15), MAT.plain);
    }
    kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: rS + 0.001 }, pal.trim, MAT.wood);
    for (const a of [0.95, -0.95]) kit.pane(0.009, 0.009, { x: Math.sin(a) * rS * 1.0, y: S.sill + S.win.h * 0.55, z: Math.cos(a) * rS * 1.0, yaw: a }, PANE, 1);
  },
};
/** Overview model of a level-1 home in this style. */
export function lowTent(kit, S, h, pal, look, top) {
  if (look === "mushroom") return LOW_HOMES.mushroom(kit, S, h, pal, top, true);
  if (look === "chinese") return lowHut(kit, S, h, pal);
  if (look === "outpost") return lowShelter(kit, S, h, pal);
  if (look === "cyberpunk") return lowCapsule(kit, S, h, pal);
  if (look === "medieval") return lowCroft(kit, S, h, pal);
  if (look === "research") return lowFieldStation(kit, S, h, pal);
  if (look === "nordic") {
    const R = h.d / 2;
    kit.cone(R, top - 0.008, { y: (top - 0.008) / 2 }, h.snow ? SNOW : 0xe9dcc4, 8, MAT.wall);
    kit.box(S.door.w * 0.8, S.door.h * 0.7, 0.002, { y: S.door.h * 0.35, z: R * 0.6 }, 0x3a2f45, MAT.plain);
    return;
  }
  const g = new BufferGeometry();
  const w = h.w / 2, d = h.d / 2, H = S.tent.h;
  const v = [[-w, 0, d], [w, 0, d], [0, H, d], [w, 0, -d], [-w, 0, -d], [0, H, -d], [-w, 0, d], [0, H, d], [0, H, -d], [-w, 0, d], [0, H, -d], [-w, 0, -d], [w, 0, d], [w, 0, -d], [0, H, -d], [w, 0, d], [0, H, -d], [0, H, d]];
  g.setAttribute("position", new BufferAttribute(new Float32Array(v.flat()), 3));
  kit.part(g, h.snow ? SNOW : { mediterranean: 0xfbf8f1, steampunk: 0xcbb48a }[look] ?? 0xf3ead8, MAT.wall);
}

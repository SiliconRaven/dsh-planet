/**
 * 新中式 (neo-Chinese, docs/M3b-world.md §12): the Chinese house style, its level-1 hut, its overview
 * model, the 江南 plants and the Chinese extras. Traditional silhouettes — layered upturned eaves,
 * ridge ornaments, stepped horse-head gable walls, round moon gates, multi-eave towers — built with
 * crisp modern materials: white or pale stone walls, dark slate or teal tile, slim gold trims, big
 * glass panels in lattice frames, clean stone plinths and steps, soft light strips that glow at night.
 * Red only where it belongs: columns and lanterns.
 *
 * Same contracts as houses.js (a house in its own frame, +Z the front, the door centred in the front
 * wall at z = d / 2) and extras.js (a prop in its own frame, y = 0 on the ground).
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Path, Shape, SphereGeometry, TorusGeometry } from "three";
import { MAT, T, TAU, clamp01, lumpy, paint, tag } from "./geo.js";
import { UV } from "./kit.js";

const C = (hex) => new Color(hex);
const mixHex = (a, b, t) => C(a).lerp(C(b), t).getHex();
export const RED = 0xb3322b, GOLD = 0xc9a65a, STONE_W = 0xe6e5e1, STONE_D = 0xbfc1c7, SLATE = 0x4b5462, LAMP = 0xffe2a6;
const PANE_C = 0xbcdfe6, SNOW = 0xf4f8fd;
/** glass that glows its own colour (always; brighter at night): light strips, status lights */
export const LIT_STRIP = 4;

function vary(hex, rnd, k = 0.05) {
  const c = C(hex), hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(0.96, Math.max(0.04, hsl.l + (rnd() - 0.5) * 2 * k)));
  return c.getHex();
}

// ---------------------------------------------------------------- curved roofs (飞檐)

/**
 * One face of a curved tile roof: the eave A→B (plan [x, z]) at y0 up to the ridge A2→B2 at y1
 * (A2 = B2: a hip end or a pyramid face). The slope sags (a concave curve, flatter at the eave), the
 * two corners of the eave turn up by `lift`. Tile channels run down the slope (MAT.roof). Adds the top,
 * a dark underside and the eave's fascia (in `fascia`, the slim trim colour).
 */
export function roofFace(kit, { A, B, A2, B2, y0, y1, lift = 0, col, fascia = null, nu = 8, nv = 4, th = 0.0022, snow = false, hull = true, ink = null }) {
  const pt = (u, v, dy = 0) => {
    const ex = A[0] + (B[0] - A[0]) * u, ez = A[1] + (B[1] - A[1]) * u;
    const rx = A2[0] + (B2[0] - A2[0]) * u, rz = A2[1] + (B2[1] - A2[1]) * u;
    const c = Math.pow(Math.abs(2 * u - 1), 3);
    return [ex + (rx - ex) * v, y0 + (y1 - y0) * (0.4 * v + 0.6 * v * v) + lift * c * (1 - v) * (1 - v) + dy, ez + (rz - ez) * v];
  };
  const eaveLen = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const midE = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], midR = [(A2[0] + B2[0]) / 2, (A2[1] + B2[1]) / 2];
  const slopeLen = Math.hypot(Math.hypot(midR[0] - midE[0], midR[1] - midE[1]), y1 - y0);
  const grid = (dy, flip, vMax = 1, vMin = 0) => {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = vMin + (vMax - vMin) * (j / nv);
      pos.push(...pt(u, v, dy));
      uv.push(v * slopeLen, (u - 0.5) * eaveLen);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return { g, uv };
  };
  // the top faces up: find the winding that makes its normal point up
  let top = grid(0, false);
  const ny = top.g.attributes.normal.getY(Math.floor(top.g.attributes.normal.count / 2));
  const flip = ny < 0;
  if (flip) top = grid(0, true);
  const put = ({ g, uv }, hex, mat, opt) => {
    paint(g, hex); tag(g, mat);
    if (uv) g.setAttribute("aUv", new BufferAttribute(new Float32Array(uv), 2));
    return kit.add(g, opt);
  };
  put(top, col, MAT.roof, { ink: ink ?? col, w: 0.8, hull });
  put(grid(-th, !flip), mixHex(col, 0x000000, 0.5), MAT.plain, { hull: false });
  // the fascia along the eave: from the top's edge down to the underside's
  {
    const pos = [], idx = [];
    for (let i = 0; i <= nu; i++) { pos.push(...pt(i / nu, 0, 0), ...pt(i / nu, 0, -th - 0.0004)); }
    for (let i = 0; i < nu; i++) { const a = i * 2; if (flip) idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); else idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    put({ g, uv: null }, fascia ?? mixHex(col, 0x000000, 0.25), MAT.plain, { hull: false });
  }
  if (snow) put(grid(0.0014, flip, 0.92, 0.12), SNOW, MAT.plain, { hull: false });
}

/** A hip roof with flying eaves: eaves round (±ex, ±ez) at y0, a ridge along x of half length rl (0: a pyramid). */
export function hipFly(kit, { ex, ez, rl, y0, y1, lift, col, fascia, snow, nu = 8, nv = 4, ridge = true, finial = GOLD }) {
  const faces = [
    [[-ex, ez], [ex, ez], [-rl, 0], [rl, 0]],
    [[ex, ez], [ex, -ez], [rl, 0], [rl, 0]],
    [[ex, -ez], [-ex, -ez], [rl, 0], [-rl, 0]],
    [[-ex, -ez], [-ex, ez], [-rl, 0], [-rl, 0]],
  ];
  for (const [A, B, A2, B2] of faces) roofFace(kit, { A, B, A2, B2, y0, y1, lift, col, fascia, snow, nu: A2[0] === B2[0] && A2[1] === B2[1] ? Math.max(4, nu >> 1) : nu, nv });
  if (!ridge) return;
  const rc = mixHex(col, 0x000000, 0.3);
  if (rl > 0.001) ridgeLine(kit, rl, y1, rc, snow);
  else finialAt(kit, y1, finial);
}

/** The ridge: a capped beam with its ends curling up (鸱吻, stylised), a gold pearl in the middle. */
export function ridgeLine(kit, rl, y, col, snow = false, { pearl = true } = {}) {
  kit.box(2 * rl + 0.003, 0.0034, 0.0036, { y: y + 0.0012 }, snow ? SNOW : col, MAT.plain, null, { ink: col, w: 0.8 });
  kit.box(2 * rl + 0.003, 0.0008, 0.0042, { y: y + 0.0031 }, mixHex(col, 0x000000, 0.2), MAT.plain, null, { hull: false });
  for (const s of [-1, 1]) {
    kit.box(0.0036, 0.0078, 0.0034, { x: s * (rl + 0.0012), y: y + 0.0042, rz: s * 0.42 }, col, MAT.plain, null, { ink: col, w: 0.7 });
    kit.box(0.0024, 0.003, 0.0026, { x: s * (rl + 0.0036), y: y + 0.0078, rz: s * 1.1 }, col, MAT.plain, null, { hull: false });
  }
  if (pearl) {
    kit.cyl(0.0012, 0.0016, 0.0028, { y: y + 0.0044 }, GOLD, 8, MAT.plain, null, { hull: false });
    const s = new SphereGeometry(0.0022, 10, 6);
    T(s, { y: y + 0.0072 });
    kit.part(s, GOLD, MAT.plain, null, { hull: false });
  }
}

/** A gold finial: a stack of rings and a pearl on top of a pyramid roof (宝顶). */
export function finialAt(kit, y, col = GOLD, k = 1) {
  kit.cyl(0.0022 * k, 0.003 * k, 0.003 * k, { y: y + 0.0012 * k }, col, 8, MAT.plain, null, { hull: false });
  for (let i = 0; i < 3; i++) kit.cyl(0.0016 * k * (1 - i * 0.15), 0.0016 * k * (1 - i * 0.15), 0.0012 * k, { y: y + (0.0042 + i * 0.0024) * k }, col, 8, MAT.plain, null, { hull: false });
  kit.cyl(0.0005 * k, 0.0007 * k, 0.012 * k, { y: y + 0.009 * k }, col, 5, MAT.plain, null, { hull: false });
  const s = new SphereGeometry(0.0021 * k, 10, 6);
  T(s, { y: y + 0.0148 * k });
  kit.part(s, col, MAT.plain, null, { hull: false });
}

/** A ring of eaves round a storey (腰檐): from the outer rectangle (±ox, ±oz) at y0 up to the wall (±ix, ±iz) at y1. */
export function eaveRing(kit, { ox, oz, ix, iz, y0, y1, lift, col, fascia, snow, nu = 6, nv = 2 }) {
  const faces = [
    [[-ox, oz], [ox, oz], [-ix, iz], [ix, iz]],
    [[ox, oz], [ox, -oz], [ix, iz], [ix, -iz]],
    [[ox, -oz], [-ox, -oz], [ix, -iz], [-ix, -iz]],
    [[-ox, -oz], [-ox, oz], [-ix, -iz], [-ix, iz]],
  ];
  for (const [A, B, A2, B2] of faces) roofFace(kit, { A, B, A2, B2, y0, y1, lift, col, fascia, snow, nu, nv, th: 0.0018 });
}

/** A polygon roof (pavilion, pagoda): n faces from the eave polygon of radius R at y0 to the apex (or a ring of radius Ri) at y1. */
export function polyFly(kit, { n, R, Ri = 0, y0, y1, lift, col, fascia, snow, rot = 0, nu = 4, nv = 3 }) {
  for (let k = 0; k < n; k++) {
    const a0 = rot + (k / n) * TAU, a1 = rot + ((k + 1) / n) * TAU;
    roofFace(kit, {
      A: [Math.cos(a0) * R, Math.sin(a0) * R], B: [Math.cos(a1) * R, Math.sin(a1) * R],
      A2: [Math.cos(a0) * Ri, Math.sin(a0) * Ri], B2: [Math.cos(a1) * Ri, Math.sin(a1) * Ri],
      y0, y1, lift, col, fascia, snow, nu, nv, th: 0.0018,
    });
  }
}

// ---------------------------------------------------------------- windows, doors

/** A lattice window: a slim frame, a glass pane (lit at night), a grid of fine bars (棂格). at(dz, dy, dx) as in houses.js. */
function latticeWindow(kit, at, { w, h, frame, bars = GOLD, nx = 3, ny = 4, rnd, lit = null, paneC = PANE_C, sill = true }) {
  kit.box(w + 0.0028, h + 0.0028, 0.0014, at(0.0004), frame, MAT.plain, null, { hull: false });
  kit.pane(w, h, at(0.0012), paneC, lit ?? (rnd() < 0.85 ? 1 : 0));
  for (let i = 1; i < nx; i++) kit.box(0.0007, h, 0.0008, at(0.0018, 0, -w / 2 + (i / nx) * w), bars, MAT.plain, null, { hull: false });
  for (let j = 1; j < ny; j++) kit.box(w, 0.0007, 0.0008, at(0.0018, -h / 2 + (j / ny) * h), bars, MAT.plain, null, { hull: false });
  // the inner square of a 冰裂/回纹 grille, a little lighter
  kit.box(w * 0.42, 0.0006, 0.0009, at(0.002, h * 0.18), bars, MAT.plain, null, { hull: false });
  kit.box(w * 0.42, 0.0006, 0.0009, at(0.002, -h * 0.18), bars, MAT.plain, null, { hull: false });
  if (sill) kit.box(w + 0.004, 0.0014, 0.003, at(0.0014, -h / 2 - 0.0012), STONE_W, MAT.stone, null, { hull: false });
}

/** Where a window sits: a point on a wall facing `yaw`; at(dz, dy, dx) moves out of / up / along the wall. */
const wallAt = (wx, wy, wz, wyaw) => (dz = 0, dy = 0, dx = 0) => ({
  x: wx + Math.sin(wyaw) * dz + Math.cos(wyaw) * dx, y: wy + dy, z: wz + Math.cos(wyaw) * dz - Math.sin(wyaw) * dx, yaw: wyaw,
});

/** The glass lattice double door in its frame (centred at x = 0, front at z). Returns the door's colour. */
function latticeDoor(kit, S, z, frame, rnd) {
  const dw = S.door.w, dh = S.door.h;
  const dark = mixHex(frame, 0x000000, 0.25);
  kit.box(dw + 0.0038, dh + 0.0026, 0.0016, { y: (dh + 0.0026) / 2, z: z + 0.0008 }, dark, MAT.wood, UV.wood, { hull: false });
  for (const s of [-1, 1]) {
    kit.pane(dw / 2 - 0.0016, dh - 0.0042, { x: (s * dw) / 4, y: dh / 2 + 0.0006, z: z + 0.0018 }, 0xa9cdd6, rnd() < 0.85 ? 1 : 0);
    for (let i = 0; i <= 2; i++) kit.box(0.0007, dh - 0.004, 0.0008, { x: (s * dw) / 4 + (i - 1) * (dw / 2 - 0.002) / 2, y: dh / 2 + 0.0006, z: z + 0.0023 }, GOLD, MAT.plain, null, { hull: false });
    for (let j = 0; j <= 5; j++) kit.box(dw / 2 - 0.0018, 0.0007, 0.0008, { x: (s * dw) / 4, y: 0.002 + (j / 5) * (dh - 0.0042), z: z + 0.0023 }, GOLD, MAT.plain, null, { hull: false });
    kit.box(0.0012, 0.0036, 0.0012, { x: s * 0.0018, y: dh * 0.48, z: z + 0.0028 }, GOLD, MAT.plain, null, { hull: false });
  }
  kit.box(0.0012, dh, 0.0016, { y: dh / 2, z: z + 0.0021 }, dark, MAT.plain, null, { hull: false });
  return dark;
}

/** A red paper lantern (灯笼): a glowing globe with gold caps and a tassel. */
export function redLantern(kit, at, r = 0.0032) {
  const g = new SphereGeometry(r, 12, 8);
  g.scale(1, 1.18, 1);
  // (its own red, day and night: a lantern glows red, not window-orange)
  kit.glassGeo(g, at, 0xe24234, LIT_STRIP);
  for (const s of [-1, 1]) kit.cyl(r * 0.52, r * 0.52, r * 0.28, { x: at.x, y: at.y + s * r * 1.08, z: at.z }, GOLD, 8, MAT.plain, null, { hull: false });
  kit.box(0.0005, r * 1.1, 0.0005, { x: at.x, y: at.y - r * 1.75, z: at.z }, 0xd6a13b, MAT.plain, null, { hull: false });
}

/** A soft light strip (always a little lit, glowing at night): a slim glass bar. */
function strip(kit, w, at, col = LAMP, d = 0.0009) { kit.glow(w, 0.0008, d, at, col, LIT_STRIP); }

// ---------------------------------------------------------------- the house

export const CHINESE_SIZE = { w: 2.15, d: 1.8, roof: 0.95 };

/** Three storeys: every other house a tower, the rest Hui-style; four: always a tower (楼阁). */
export const isTower = (h) => h.floors >= 4 || (h.floors === 3 && (h.variant ?? 0) % 2 === 0);

/**
 * 中式 (新中式): floors 1–3 are a Hui-style house — whitewashed walls on a dark slate footing, a gable
 * roof between stepped horse-head walls (马头墙), a porch on red columns under an upturned eave (or a
 * round moon-gate frame), lattice glass; floors 3–4 become a multi-eave tower (楼阁).
 */
export function chinese(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  if (isTower(h)) return chineseTower(kit, S, h);
  const W = h.w, D = h.d, ST = S.storey, H = ST * floors, q = S.person;
  const wallC = vary(pal.wall, rnd, 0.012), roofC = vary(pal.roof, rnd, 0.025), trim = pal.trim;
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  const moon = rnd() < 0.4;
  plinthAndWalls(kit, { W, D, H, wallC, dw, fz, roofC });
  // corner piers in the slim trim colour
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0024, H - 0.004, 0.0024, { x: sx * (W / 2 - 0.0002), y: 0.004 + (H - 0.004) / 2, z: sz * (D / 2 - 0.0002) }, mixHex(wallC, 0x8a8f9a, 0.5), MAT.plain, null, { hull: false });
  // the gable roof between the horse-head walls (a little sag, its ends hidden by the walls)
  const RH = CHINESE_SIZE.roof * q * 0.85, ovr = 0.0095;
  const th0 = Math.atan2(RH, D / 2);
  const ey = H - ovr * Math.tan(th0);
  for (const s of [1, -1]) roofFace(kit, { A: [-W / 2, s * (D / 2 + ovr)], B: [W / 2, s * (D / 2 + ovr)], A2: [-W / 2, 0], B2: [W / 2, 0], y0: ey, y1: H + RH, lift: 0.0012, col: roofC, fascia: GOLD, snow, nu: 6, nv: 4 });
  ridgeLine(kit, W / 2 - 0.004, H + RH, mixHex(roofC, 0x000000, 0.3), snow, { pearl: true });
  horseHeadWalls(kit, { W, D, H, RH, wallC, roofC, snow, ovr });
  // upper floors: a pent eave (腰檐) across the front, a wide lattice glass band above it
  for (let f = 1; f < floors; f++) {
    const y = f * ST;
    roofFace(kit, { A: [-W / 2 - 0.004, fz + 0.0105], B: [W / 2 + 0.004, fz + 0.0105], A2: [-W / 2 - 0.001, fz], B2: [W / 2 + 0.001, fz], y0: y - 0.0006, y1: y + 0.0062, lift: 0.0034, col: roofC, fascia: GOLD, snow, nu: 6, nv: 2, th: 0.0016 });
    strip(kit, W * 0.86, { y: y - 0.0034, z: fz + 0.0012 });
    const gw = W * 0.64, gh = q * 0.56;
    latticeWindow(kit, wallAt(0, y + 0.0072 + gh / 2 + 0.003, fz, 0), { w: gw, h: gh, frame: mixHex(trim, 0x000000, 0.2), nx: 6, ny: 3, rnd, sill: false, lit: rnd() < 0.5 ? 1 : 0 });
    // a slim gold railing in front of the glass
    kit.box(gw + 0.004, 0.0008, 0.0008, { y: y + 0.0145, z: fz + 0.0046 }, GOLD, MAT.plain, null, { hull: false });
    for (let k = 0; k <= 8; k++) kit.box(0.0006, 0.0075, 0.0006, { x: -gw / 2 + (k / 8) * gw, y: y + 0.0108, z: fz + 0.0046 }, GOLD, MAT.plain, null, { hull: false });
    for (const s of [1, -1]) latticeWindow(kit, wallAt(s * W / 2, y + S.sill + S.win.h / 2, 0, s * Math.PI / 2), { w: S.win.w * 1.1, h: S.win.h * 0.9, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 3, rnd });
  }
  // the entrance: a porch on two red columns under an upturned eave, or a round moon-gate frame
  const frame = latticeDoor(kit, S, fz, mixHex(trim, 0x2a2420, 0.35), rnd);
  kit.box(dw + 0.012, 0.0014, 0.0068, { y: 0.0007, z: fz + 0.0034 }, STONE_D, MAT.stone, UV.stone, { hull: false });
  if (moon) moonFrame(kit, { r: dh * 0.62, y: dh * 0.55, z: fz, wallC });
  else porch(kit, { x0: dw / 2 + 0.0082, fz, dh, roofC, snow });
  const lan = [dw / 2 + (moon ? 0.0105 : 0.0082), dh * 0.86, fz + (moon ? 0.0048 : 0.0062)];
  for (const s of [-1, 1]) redLantern(kit, { x: s * lan[0], y: lan[1], z: lan[2] });
  // ground-floor lattice windows either side of the entrance, small high windows on the sides
  const ww = 0.0118, wh = q * 0.6;
  for (const s of [-1, 1]) latticeWindow(kit, wallAt(s * (W / 2 - 0.0028 - ww / 2), S.sill * 0.86 + wh / 2, fz, 0), { w: ww, h: wh, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 4, rnd });
  for (const s of [1, -1]) latticeWindow(kit, wallAt(s * W / 2, S.sill + S.win.h * 0.7, 0, s * Math.PI / 2), { w: S.win.w, h: S.win.h * 0.8, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 3, rnd });
  for (const s of [1, -1]) latticeWindow(kit, wallAt(s * W * 0.24, S.sill + S.win.h * 0.7, -fz, Math.PI), { w: S.win.w, h: S.win.h * 0.8, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 3, rnd });
  // soft light strips: under the eave and along the plinth
  strip(kit, W * 0.92, { y: H - 0.0016, z: fz + 0.001 });
  strip(kit, W * 0.36, { x: -(W * 0.32), y: 0.0026, z: fz + 0.0032 });
  strip(kit, W * 0.36, { x: W * 0.32, y: 0.0026, z: fz + 0.0032 });
  // a kitchen flue at the back, white with a little tiled cap
  const cx = (rnd() < 0.5 ? -1 : 1) * W * 0.18, cz = -D * 0.26;
  const yRoof = H + RH * (1 - Math.abs(cz) / (D / 2));
  kit.box(0.0062, 0.016, 0.0062, { x: cx, y: yRoof + 0.002, z: cz }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5) });
  kit.box(0.0088, 0.0018, 0.0088, { x: cx, y: yRoof + 0.0105, z: cz }, snow ? SNOW : roofC, MAT.plain, null, { ink: roofC, w: 0.6 });
  return {
    chimney: [cx, yRoof + 0.012, cz],
    glow: [lan[0], lan[1], lan[2]],
    door: { z: fz + 0.0016, w: dw, h: dh, color: frame },
    top: H + RH + 0.012,
  };
}

/** The stone plinth (open at the door), the white walls on a dark slate footing. */
function plinthAndWalls(kit, { W, D, H, wallC, dw, fz, roofC, y0 = 0 }) {
  const ph = 0.0042;
  const seg = (x0, x1, z0, z1) => kit.box(x1 - x0, ph, z1 - z0, { x: (x0 + x1) / 2, y: y0 + ph / 2, z: (z0 + z1) / 2 }, STONE_W, MAT.stone, UV.stone, { ink: 0x9a9ca6, w: 0.6 });
  const o = 0.003;
  seg(-W / 2 - o, -dw / 2 - 0.002, -D / 2 - o, D / 2 + o);
  seg(dw / 2 + 0.002, W / 2 + o, -D / 2 - o, D / 2 + o);
  seg(-dw / 2 - 0.002, dw / 2 + 0.002, -D / 2 - o, D / 2 - 0.004);
  kit.box(W, H, D, { y: y0 + H / 2 }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), lines: true });
  // the footing: dark slate, crisp
  for (const s of [-1, 1]) kit.box(W / 2 - dw / 2 - 0.002, 0.0052, 0.001, { x: s * (dw / 2 + 0.002 + (W / 2 - dw / 2 - 0.002) / 2), y: y0 + ph + 0.0026, z: fz + 0.0005 }, mixHex(roofC, SLATE, 0.5), MAT.stone, UV.stone, { hull: false });
  for (const s of [-1, 1]) kit.box(0.001, 0.0052, D, { x: s * (W / 2 + 0.0005), y: y0 + ph + 0.0026 }, mixHex(roofC, SLATE, 0.5), MAT.stone, UV.stone, { hull: false });
}

/** Stepped horse-head walls (马头墙) over both gable ends: each step capped with dark tile, its end turned up. */
function horseHeadWalls(kit, { W, D, H, RH, wallC, roofC, snow, ovr }) {
  const steps = [[0, D / 6], [D / 6, D / 3], [D / 3, D / 2 + ovr * 0.4]];
  const roofAt = (a) => H + RH * (1 - Math.min(1, a / (D / 2)));
  const capC = snow ? SNOW : mixHex(roofC, 0x000000, 0.15);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [a, b] of steps) {
    const top = roofAt(a) + 0.0062;
    const z0 = sz * a, z1 = sz * b, len = Math.abs(z1 - z0);
    const y0 = H - 0.002;
    kit.box(0.0046, top - y0, len + (a === 0 ? 0.0001 : 0.0028), { x: sx * (W / 2 - 0.0006), y: (top + y0) / 2, z: (z0 + z1) / 2 }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), w: 0.7 });
    // the coping: a little two-slope tile cap with a dark ridge
    kit.box(0.0082, 0.0016, len + 0.0036, { x: sx * (W / 2 - 0.0006), y: top + 0.0008, z: (z0 + z1) / 2 }, capC, MAT.plain, null, { ink: roofC, w: 0.6 });
    kit.box(0.0034, 0.0014, len + 0.0036, { x: sx * (W / 2 - 0.0006), y: top + 0.0022, z: (z0 + z1) / 2 }, mixHex(roofC, 0x000000, 0.3), MAT.plain, null, { hull: false });
    // the "horse head": the outer end of each step turned up
    kit.box(0.0074, 0.0016, 0.0052, { x: sx * (W / 2 - 0.0006), y: top + 0.0024, z: sz * (b + 0.0012), rx: -sz * 0.55 }, capC, MAT.plain, null, { hull: false });
  }
}

/** A porch: two red columns on stone bases, a gold lintel, an upturned eave over the door. */
function porch(kit, { x0, fz, dh, roofC, snow, z = 0.0062 }) {
  const ch = dh + 0.0115;
  for (const s of [-1, 1]) {
    kit.cyl(0.0016, 0.0017, ch, { x: s * x0, y: ch / 2, z: fz + z }, RED, 10, MAT.plain, null, { ink: 0x7a1e1a, w: 0.6 });
    kit.cyl(0.0026, 0.0028, 0.0022, { x: s * x0, y: 0.0011, z: fz + z }, STONE_D, 10, MAT.stone, null, { hull: false });
    kit.box(0.0034, 0.0016, 0.0034, { x: s * x0, y: ch - 0.0006, z: fz + z }, GOLD, MAT.plain, null, { hull: false });
  }
  kit.box(2 * x0 + 0.004, 0.0024, 0.0026, { y: ch - 0.0018, z: fz + z }, mixHex(roofC, 0x000000, 0.2), MAT.wood, UV.woodAlong, { hull: false });
  kit.box(2 * x0 + 0.004, 0.0007, 0.0028, { y: ch - 0.0033, z: fz + z }, GOLD, MAT.plain, null, { hull: false });
  const ex = x0 + 0.0075;
  roofFace(kit, { A: [-ex, fz + z + 0.0078], B: [ex, fz + z + 0.0078], A2: [-ex + 0.003, fz], B2: [ex - 0.003, fz], y0: ch, y1: ch + 0.0085, lift: 0.0042, col: roofC, fascia: GOLD, snow, nu: 6, nv: 3, th: 0.0018 });
  strip(kit, 2 * x0 - 0.004, { y: ch - 0.0045, z: fz + z + 0.0012 }, LAMP, 0.0007);
}

/** A round moon-gate frame round the door: a stone ring, a darker round inset, a little upturned eave over it. */
function moonFrame(kit, { r, y, z, wallC }) {
  const a = Math.asin(Math.min(0.99, y / r));
  const ring = new TorusGeometry(r, 0.0017, 6, 32, Math.PI + 2 * a);
  T(ring, { rz: -a, y, z: z + 0.0012 });
  kit.part(ring, STONE_D, MAT.stone, null, { hull: false });
  const ring2 = new TorusGeometry(r + 0.0026, 0.0006, 4, 32, Math.PI + 2 * a);
  T(ring2, { rz: -a, y, z: z + 0.0011 });
  kit.part(ring2, GOLD, MAT.plain, null, { hull: false });
  const disc = new CircleGeometry(r - 0.0004, 32);
  T(disc, { y, z: z + 0.0004 });
  kit.part(disc, mixHex(wallC, 0x9aa0aa, 0.35), MAT.wall, UV.wall, { hull: false });
}

/** 楼阁: storeys set back one above the other, an upturned eave ring between them, glass and gold above, a crowning roof. */
function chineseTower(kit, S, h) {
  const { floors, pal, rnd, snow } = h;
  const W = h.w, D = h.d, ST = S.storey, q = S.person;
  const wallC = vary(pal.wall, rnd, 0.012), roofC = vary(pal.roof, rnd, 0.025), trim = pal.trim;
  const fz = D / 2, dw = S.door.w, dh = S.door.h;
  const tiers = [];
  for (let f = 0; f < floors; f++) tiers.push({ w: W * (1 - 0.1 * f), d: D * (1 - 0.07 * f), y0: f * ST });
  // the ground floor: the common house's front
  plinthAndWalls(kit, { W, D, H: ST, wallC, dw, fz, roofC });
  for (let f = 1; f < floors; f++) {
    const t = tiers[f];
    // white piers at the corners, lattice glass between them (big panels), a gold band at the floor
    kit.box(t.w, ST, t.d, { y: t.y0 + ST / 2 }, mixHex(wallC, 0xdfe6ea, 0.25), MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), lines: true });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0042, ST, 0.0042, { x: sx * (t.w / 2 - 0.0012), y: t.y0 + ST / 2, z: sz * (t.d / 2 - 0.0012) }, wallC, MAT.wall, UV.wall, { hull: false });
    const gh = ST * 0.6;
    // two lattice glass panels a side with a white pier between, dark slim columns at the corners
    const fr = mixHex(trim, 0x000000, 0.2);
    for (const [len, yaw, off, ox] of [[t.w, 0, t.d / 2, 0], [t.w, Math.PI, t.d / 2, 0], [t.d, Math.PI / 2, t.w / 2, 0], [t.d, -Math.PI / 2, t.w / 2, 0]]) {
      const pw = (len - 0.02) / 2;
      for (const s of [-1, 1]) {
        const dx = s * (pw / 2 + 0.003);
        latticeWindow(kit, wallAt(Math.sin(yaw) * off + Math.cos(yaw) * dx + ox, t.y0 + ST * 0.54, Math.cos(yaw) * off - Math.sin(yaw) * dx, yaw), { w: pw, h: gh, frame: fr, nx: 4, ny: 3, rnd, sill: false, lit: rnd() < 0.38 ? 1 : 0 });
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.cyl(0.0013, 0.0013, ST, { x: sx * (t.w / 2 + 0.0004), y: t.y0 + ST / 2, z: sz * (t.d / 2 + 0.0004) }, mixHex(trim, 0x2a2420, 0.5), 8, MAT.wood, null, { hull: false });
    // a slim gold balcony rail on the eave below
    kit.box(t.w + 0.006, 0.0008, 0.0008, { y: t.y0 + 0.012, z: t.d / 2 + 0.0034 }, GOLD, MAT.plain, null, { hull: false });
    for (let k = 0; k <= 10; k++) kit.box(0.0006, 0.0064, 0.0006, { x: -(t.w + 0.006) / 2 + (k / 10) * (t.w + 0.006), y: t.y0 + 0.009, z: t.d / 2 + 0.0034 }, GOLD, MAT.plain, null, { hull: false });
  }
  // the eave rings between storeys
  for (let f = 1; f < floors; f++) {
    const lo = tiers[f - 1], up = tiers[f];
    eaveRing(kit, { ox: lo.w / 2 + 0.0085, oz: lo.d / 2 + 0.0085, ix: up.w / 2 - 0.0002, iz: up.d / 2 - 0.0002, y0: f * ST - 0.0014, y1: f * ST + 0.0058, lift: 0.0048, col: roofC, fascia: GOLD, snow });
    strip(kit, lo.w * 0.9, { y: f * ST - 0.0038, z: lo.d / 2 + 0.0012 });
  }
  // the crowning roof: a hip roof with a ridge (3 storeys) or a pyramid with a gold finial (4)
  const top = tiers[floors - 1], H = floors * ST;
  const ovr = 0.0105, RH = (floors >= 4 ? 1.15 : 0.9) * q;
  const rl = floors >= 4 ? 0 : Math.max(0.003, (top.w - top.d) / 2 + 0.004);
  hipFly(kit, { ex: top.w / 2 + ovr, ez: top.d / 2 + ovr, rl, y0: H - 0.0016, y1: H + RH, lift: 0.0068, col: roofC, fascia: GOLD, snow });
  strip(kit, top.w * 0.9, { y: H - 0.0034, z: top.d / 2 + 0.0012 });
  // the entrance as on the common house
  const frame = latticeDoor(kit, S, fz, mixHex(trim, 0x2a2420, 0.35), rnd);
  kit.box(dw + 0.012, 0.0014, 0.0068, { y: 0.0007, z: fz + 0.0034 }, STONE_D, MAT.stone, UV.stone, { hull: false });
  porch(kit, { x0: dw / 2 + 0.0082, fz, dh, roofC, snow });
  for (const s of [-1, 1]) redLantern(kit, { x: s * (dw / 2 + 0.0082), y: dh * 0.86, z: fz + 0.0062 });
  const ww = 0.0118, wh = q * 0.6;
  for (const s of [-1, 1]) latticeWindow(kit, wallAt(s * (W / 2 - 0.0028 - ww / 2), S.sill * 0.86 + wh / 2, fz, 0), { w: ww, h: wh, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 4, rnd });
  for (const s of [1, -1]) latticeWindow(kit, wallAt(s * W / 2, S.sill + S.win.h * 0.7, 0, s * Math.PI / 2), { w: S.win.w, h: S.win.h * 0.8, frame: mixHex(trim, 0x000000, 0.2), nx: 2, ny: 3, rnd });
  return {
    chimney: null,
    glow: [dw / 2 + 0.0082, dh * 0.86, fz + 0.0062],
    door: { z: fz + 0.0016, w: dw, h: dh, color: frame },
    top: H + RH + (rl ? 0.01 : 0.017),
  };
}

// ---------------------------------------------------------------- level 1: a thatched hut

/** Footprint of the level-1 hut. */
export const hutSize = (S) => ({ w: S.tent.w * 1.3, d: S.tent.w * 1.2, h: S.person * 2.25 });

/** 茅屋 in the same language: a stone plinth, white walls, a wood lattice window, a thatched roof with turned-up corners, a lantern. */
export function chineseHut(kit, S, h) {
  const { pal, rnd, snow } = h;
  const { w: W, d: D } = hutSize(S);
  const q = S.person, H = q * 1.5, fz = D / 2, dw = S.door.w, dh = S.door.h;
  const wallC = vary(pal.wall ?? 0xf3f1ea, rnd, 0.015);
  const ph = 0.003;
  kit.box(W + 0.005, ph, D + 0.005, { y: ph / 2 }, STONE_W, MAT.stone, UV.stone, { ink: 0x9a9ca6, w: 0.6 });
  kit.box(W, H, D, { y: H / 2 }, wallC, MAT.wall, UV.wall, { ink: mixHex(wallC, 0x8a84a8, 0.5), lines: true });
  // timber frame: corner posts, a sill beam, a head beam
  const wood = 0x6b4a36;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box(0.0028, H, 0.0028, { x: sx * (W / 2 - 0.0004), y: H / 2, z: sz * (D / 2 - 0.0004) }, wood, MAT.wood, UV.wood, { hull: false });
  kit.box(W + 0.0012, 0.0024, D + 0.0012, { y: H - 0.0012 }, wood, MAT.wood, UV.woodAlong, { hull: false });
  kit.box(W + 0.0012, 0.0034, D + 0.0012, { y: ph + 0.0017 }, mixHex(SLATE, wallC, 0.2), MAT.stone, UV.stone, { hull: false });
  // the doorway (dark) with a bamboo blind rolled up over it
  kit.box(dw + 0.003, dh + 0.002, 0.0012, { y: (dh + 0.002) / 2, z: fz + 0.0006 }, wood, MAT.wood, UV.wood, { hull: false });
  kit.box(dw, dh, 0.0012, { y: dh / 2, z: fz + 0.0012 }, 0x2e2a30, MAT.plain, null, { hull: false });
  kit.cyl(0.0016, 0.0016, dw + 0.002, { rz: Math.PI / 2, y: dh - 0.0006, z: fz + 0.0028 }, 0xd8c08a, 8, MAT.wood, null, { hull: false });
  // a round lattice window
  const wr = q * 0.26;
  const at = { y: S.sill + wr, z: fz };
  const rr = new TorusGeometry(wr, 0.0013, 5, 20);
  T(rr, { x: -(dw / 2 + 0.004 + wr), y: at.y, z: fz + 0.0008 });
  kit.part(rr, wood, MAT.wood, null, { hull: false });
  kit.glassGeo(new CircleGeometry(wr, 16), { x: -(dw / 2 + 0.004 + wr), y: at.y, z: fz + 0.0006 }, 0xf6e8c8, 1);
  for (const k of [-1, 0, 1]) kit.box(0.0006, wr * 2 * Math.cos(k * 0.5) * 0.92, 0.0008, { x: -(dw / 2 + 0.004 + wr) + k * wr * 0.5, y: at.y, z: fz + 0.0012 }, wood, MAT.plain, null, { hull: false });
  for (const k of [-1, 0, 1]) kit.box(wr * 2 * Math.cos(k * 0.5) * 0.92, 0.0006, 0.0008, { x: -(dw / 2 + 0.004 + wr), y: at.y + k * wr * 0.5, z: fz + 0.0012 }, wood, MAT.plain, null, { hull: false });
  // the thatched roof: thick straw, upturned corners, a ridge bound with rope
  const RH = q * 0.75, ovr = 0.0085;
  const straw = snow ? 0xe9eef5 : 0xc9a660;
  hipFly(kit, { ex: W / 2 + ovr, ez: D / 2 + ovr, rl: (W - D) / 2 + 0.006, y0: H - 0.002, y1: H + RH, lift: 0.0032, col: straw, fascia: 0xa8854a, snow: false, nu: 6, nv: 3, ridge: false });
  kit.box(W - D + 0.016, 0.0036, 0.0046, { y: H + RH + 0.0012 }, 0x9a7a44, MAT.wood, UV.woodAlong, { ink: 0x7a5a34, w: 0.7 });
  for (const s of [-1, 0, 1]) kit.box(0.0012, 0.004, 0.005, { x: s * (W - D + 0.01) / 2, y: H + RH + 0.0014 }, 0x6b4a36, MAT.plain, null, { hull: false });
  // a lantern on a bamboo pole by the door
  const lx = W / 2 + 0.005;
  kit.cyl(0.0007, 0.0008, 0.024, { x: lx, y: 0.012, z: fz + 0.002 }, 0x7f9a4a, 6, MAT.plain, null, { hull: false });
  kit.box(0.0052, 0.0006, 0.0006, { x: lx - 0.0022, y: 0.0236, z: fz + 0.002 }, 0x7f9a4a, MAT.plain, null, { hull: false });
  redLantern(kit, { x: lx - 0.0044, y: 0.0196, z: fz + 0.002 }, 0.0028);
  return { chimney: null, glow: [lx - 0.0044, 0.0196, fz + 0.002], door: { z: fz + 0.0012, w: dw, h: dh, color: 0x2e2a30, tent: true }, top: H + RH + 0.004 };
}

// ---------------------------------------------------------------- the overview models

/** Overview: white walls with a dark window band, the roof's silhouette (upturned eaves, horse-head walls, tiers). */
export function lowChinese(kit, S, h, pal, top, lowWalls, lowPanes) {
  const q = S.person, ST = S.storey;
  const roofC = h.snow ? SNOW : pal.roof;
  if (isTower(h)) {
    let w = h.w, d = h.d;
    for (let f = 0; f < h.floors; f++) {
      const wf = h.w * (1 - 0.1 * f), df = h.d * (1 - 0.07 * f);
      lowWalls(kit, S, wf, ST, df, 1, f ? mixHex(pal.wall, 0x8fb3c0, 0.3) : pal.wall, 0.5, { y: f * ST });
      if (f) eaveRing(kit, { ox: w / 2 + 0.0085, oz: d / 2 + 0.0085, ix: wf / 2, iz: df / 2, y0: f * ST - 0.0014, y1: f * ST + 0.0058, lift: 0.0048, col: roofC, nu: 2, nv: 1 });
      w = wf; d = df;
    }
    const H = h.floors * ST, RH = (h.floors >= 4 ? 1.15 : 0.9) * q;
    const rl = h.floors >= 4 ? 0 : Math.max(0.003, (w - d) / 2 + 0.004);
    hipFly(kit, { ex: w / 2 + 0.0105, ez: d / 2 + 0.0105, rl, y0: H - 0.0016, y1: H + RH, lift: 0.0068, col: roofC, nu: 2, nv: 2, ridge: false });
    if (!rl) kit.cyl(0.0008, 0.0022, 0.014, { y: H + RH + 0.006 }, GOLD, 5, MAT.plain);
  } else {
    const H = ST * h.floors, RH = CHINESE_SIZE.roof * q * 0.85, ovr = 0.0095;
    lowWalls(kit, S, h.w, H, h.d, h.floors, pal.wall, 0.42);
    const ey = H - ovr * (RH / (h.d / 2));
    for (const s of [1, -1]) roofFace(kit, { A: [-h.w / 2, s * (h.d / 2 + ovr)], B: [h.w / 2, s * (h.d / 2 + ovr)], A2: [-h.w / 2, 0], B2: [h.w / 2, 0], y0: ey, y1: H + RH, lift: 0.0012, col: roofC, nu: 2, nv: 2 });
    // the horse-head walls: three white steps a side, dark caps
    const steps = [[0, h.d / 6], [h.d / 6, h.d / 3], [h.d / 3, h.d / 2 + ovr * 0.4]];
    for (const sx of [-1, 1]) for (const [a, b] of steps) {
      const tp = H + RH * (1 - a / (h.d / 2)) + 0.0062;
      kit.box(0.005, tp - H + 0.002, 2 * b, { x: sx * h.w / 2, y: (tp + H - 0.002) / 2 }, pal.wall, MAT.wall);
      kit.box(0.0084, 0.0018, 2 * b + 0.003, { x: sx * h.w / 2, y: tp + 0.0009 }, mixHex(roofC, 0x000000, 0.2), MAT.plain);
    }
    // the porch eave
    roofFace(kit, { A: [-0.024, h.d / 2 + 0.014], B: [0.024, h.d / 2 + 0.014], A2: [-0.02, h.d / 2], B2: [0.02, h.d / 2], y0: S.door.h + 0.0115, y1: S.door.h + 0.02, lift: 0.0042, col: roofC, nu: 2, nv: 1 });
  }
  kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: h.d / 2 + 0.001 }, 0x3a3430, MAT.plain);
  for (const s of [-1, 1]) kit.glow(0.005, 0.006, 0.005, { x: s * (S.door.w / 2 + 0.0082), y: S.door.h * 0.86, z: h.d / 2 + 0.0062 }, 0xe24234, LIT_STRIP);
  lowPanes(kit, S, h, h.w, h.d, Math.min(2, h.floors));
}

/** Overview of the hut: walls and the straw roof with its corners up. */
export function lowHut(kit, S, h) {
  const { w: W, d: D } = hutSize(S);
  const H = S.person * 1.5, RH = S.person * 0.75;
  kit.box(W, H, D, { y: H / 2 }, 0xf1efe8, MAT.wall);
  hipFly(kit, { ex: W / 2 + 0.0085, ez: D / 2 + 0.0085, rl: (W - D) / 2 + 0.006, y0: H - 0.002, y1: H + RH, lift: 0.0032, col: h.snow ? SNOW : 0xc9a660, nu: 2, nv: 1, ridge: false });
  kit.box(S.door.w, S.door.h, 0.002, { y: S.door.h / 2, z: D / 2 + 0.001 }, 0x2e2a30, MAT.plain);
}

// ---------------------------------------------------------------- extras

/** 宝塔: an octagonal tower of `n` storeys (5–7): white walls, dark eaves turned up at every corner, gold trims, a spire. */
export function pagoda(kit, S, roofC, n = 5, { low = false, k = 1 } = {}) {
  const q = S.person * k;
  const R0 = q * 0.46, h0 = q * 0.66, oct = 8, rot = Math.PI / 8;
  // the stone platform with steps
  kit.cyl(R0 * 1.55, R0 * 1.62, 0.005, { y: 0.0025 }, STONE_W, oct, MAT.stone, UV.stone, { ink: 0x9a9ca6, w: 0.6 });
  kit.cyl(R0 * 1.32, R0 * 1.38, 0.0035, { y: 0.00675 }, STONE_D, oct, MAT.stone, UV.stone, { hull: false });
  let y = 0.0085;
  for (let k = 0; k < n; k++) {
    const r = R0 * (1 - 0.075 * k), hh = h0 * (1 - 0.035 * k);
    const body = new CylinderGeometry(r * 0.97, r, hh, oct);
    body.rotateY(rot);
    T(body, { y: y + hh / 2 });
    kit.part(body, 0xf2f1ec, MAT.wall, UV.wall, { ink: 0x8a8fa0, lines: !low });
    if (!low) {
      // gold band, arched windows on four faces (lit), red doors on the ground storey
      kit.cyl(r * 1.005, r * 1.005, 0.0009, { y: y + 0.0012 }, GOLD, oct, MAT.plain, null, { hull: false });
      for (let f = 0; f < 4; f++) {
        const a = (f / 4) * TAU + (k % 2 ? Math.PI / 4 : 0);
        const ap = r * Math.cos(Math.PI / oct) + 0.0004;
        if (k === 0 && f === 0) {
          kit.box(0.007, 0.012, 0.001, { x: Math.sin(a) * ap, y: y + 0.006, z: Math.cos(a) * ap, yaw: a }, RED, MAT.wood, UV.wood, { hull: false });
          continue;
        }
        kit.pane(0.0042, 0.0062, { x: Math.sin(a) * ap, y: y + hh * 0.5, z: Math.cos(a) * ap, yaw: a }, 0xbcdfe6, 1);
        const arch = new CircleGeometry(0.0021, 8, 0, Math.PI);
        kit.glassGeo(arch, { x: Math.sin(a) * ap, y: y + hh * 0.5 + 0.0031, z: Math.cos(a) * ap, yaw: a }, 0xbcdfe6, 1);
      }
    }
    y += hh;
    const rN = k + 1 < n ? R0 * (1 - 0.075 * (k + 1)) : r * 0.6;
    const ro = r + q * 0.2;
    polyFly(kit, { n: oct, R: ro, Ri: k + 1 < n ? rN * 0.98 : 0, y0: y - 0.001, y1: y + (k + 1 < n ? q * 0.13 : q * 0.42), lift: q * 0.13, col: roofC, fascia: low ? null : GOLD, rot, nu: low ? 1 : 3, nv: low ? 1 : 2 });
    if (!low && k + 1 < n) kit.glow(0.0006, 0.0006, 0.0006, { y: y - 0.004 }, LAMP, LIT_STRIP);
    y += k + 1 < n ? q * 0.1 : q * 0.42;
  }
  // the spire: rings and a pearl
  kit.cyl(0.0007, 0.0012, q * 0.6, { y: y + q * 0.3 }, GOLD, 6, MAT.plain, null, { hull: false });
  for (let i = 0; i < (low ? 0 : 5); i++) kit.cyl(0.0026 - i * 0.0003, 0.0026 - i * 0.0003, 0.0009, { y: y + 0.004 + i * 0.0032 }, GOLD, 8, MAT.plain, null, { hull: false });
  const s = new SphereGeometry(0.0024, 8, 6);
  T(s, { y: y + q * 0.62 });
  kit.part(s, GOLD, MAT.plain, null, { hull: false });
  return { top: y + q * 0.66, light: [0, 0.0085 + h0 * 0.5, 0] };
}

/** 六角亭: a hexagonal pavilion: a stone plinth with steps, six red columns, benches, an upturned hexagonal roof with a gold finial. */
export function pavilion(kit, S, roofC, { low = false, k = 1 } = {}) {
  const q = S.person * k, R = q * 0.58, H = S.person * 1.02;
  kit.cyl(R * 1.22, R * 1.28, 0.005, { y: 0.0025 }, STONE_W, 6, MAT.stone, UV.stone, { ink: 0x9a9ca6, w: 0.6 });
  kit.box(0.012, 0.0024, 0.006, { y: 0.0012, z: R * 1.22 + 0.002 }, STONE_D, MAT.stone, UV.stone, { hull: false });
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + Math.PI / 6;
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    kit.cyl(0.0015, 0.0016, H, { x, y: 0.005 + H / 2, z }, RED, low ? 5 : 10, MAT.plain, null, { ink: 0x7a1e1a, w: 0.6 });
    if (low) continue;
    kit.cyl(0.0024, 0.0026, 0.002, { x, y: 0.006, z }, STONE_D, 8, MAT.stone, null, { hull: false });
    // a bench between this column and the next (the front left open)
    if (k === 5) continue;
    const a2 = ((k + 1) / 6) * TAU + Math.PI / 6;
    const mx = (x + Math.sin(a2) * R) / 2, mz = (z + Math.cos(a2) * R) / 2, yaw = Math.atan2(mx, mz);
    kit.box(R * 0.92, 0.0016, 0.0042, { x: mx * 0.98, y: 0.0125, z: mz * 0.98, yaw }, mixHex(RED, 0x5a2a20, 0.5), MAT.wood, UV.woodAlong, { hull: false });
    kit.box(R * 0.92, 0.006, 0.0008, { x: mx * 1.04, y: 0.0165, z: mz * 1.04, yaw }, mixHex(RED, 0x5a2a20, 0.4), MAT.wood, null, { hull: false });
  }
  // the beam ring under the eaves, gold-trimmed, with a light strip
  if (!low) {
    for (let k = 0; k < 6; k++) {
      const a0 = (k / 6) * TAU + Math.PI / 6, a1 = ((k + 1) / 6) * TAU + Math.PI / 6;
      kit.beam([Math.sin(a0) * R, 0.005 + H - 0.002, Math.cos(a0) * R], [Math.sin(a1) * R, 0.005 + H - 0.002, Math.cos(a1) * R], 0.0026, 0x3e4a52, MAT.wood, { hull: false });
      kit.beam([Math.sin(a0) * R * 1.01, 0.005 + H - 0.0042, Math.cos(a0) * R * 1.01], [Math.sin(a1) * R * 1.01, 0.005 + H - 0.0042, Math.cos(a1) * R * 1.01], 0.0008, GOLD, MAT.plain, { hull: false });
    }
    kit.glow(R * 0.6, 0.0007, R * 0.6, { y: 0.005 + H - 0.0045 }, LAMP, LIT_STRIP);
  }
  const yE = 0.005 + H;
  polyFly(kit, { n: 6, R: R + q * 0.25, y0: yE - 0.001, y1: yE + q * 0.5, lift: q * 0.24, col: roofC, fascia: low ? null : GOLD, rot: Math.PI / 6 - Math.PI / 2, nu: low ? 1 : 4, nv: low ? 1 : 3 });
  if (low) kit.cyl(0.0006, 0.0018, 0.01, { y: yE + q * 0.5 + 0.005 }, GOLD, 5, MAT.plain);
  else finialAt(kit, yE + q * 0.5, GOLD, 0.9);
  return { light: [0, yE - 0.004, 0] };
}

/** 月洞门: a short white wall with a round opening, a dark tile coping turned up at the ends, a stone ring. */
export function moonGate(kit, S, roofC, { low = false } = {}) {
  const q = S.person, L = q * 1.8, H = q * 1.2, T0 = 0.0058, r = q * 0.47, yc = q * 0.56;
  const sh = new Shape();
  sh.moveTo(-L / 2, 0); sh.lineTo(L / 2, 0); sh.lineTo(L / 2, H); sh.lineTo(-L / 2, H); sh.lineTo(-L / 2, 0);
  const hole = new Path();
  hole.absarc(0, yc, r, 0, TAU, false);
  sh.holes.push(hole);
  const g = new ExtrudeGeometry(sh, { depth: T0, bevelEnabled: false, curveSegments: low ? 12 : 28 });
  g.translate(0, 0, -T0 / 2);
  kit.part(g, 0xf3f2ee, MAT.wall, UV.wall, { ink: 0x8a8fa0, w: 0.8 });
  const capC = mixHex(roofC, 0x000000, 0.1);
  kit.box(L + 0.006, 0.0026, T0 + 0.006, { y: H + 0.0013 }, capC, MAT.roof, (x, y, z) => [z * 2, x], { ink: roofC, w: 0.7 });
  kit.box(L + 0.004, 0.0018, 0.0026, { y: H + 0.0034 }, mixHex(roofC, 0x000000, 0.3), MAT.plain, null, { hull: false });
  for (const s of [-1, 1]) kit.box(0.007, 0.0018, T0 + 0.005, { x: s * (L / 2 + 0.003), y: H + 0.0032, rz: s * 0.5 }, capC, MAT.plain, null, { hull: false });
  if (low) return {};
  kit.box(L + 0.002, 0.0034, T0 + 0.0016, { y: 0.0017 }, STONE_D, MAT.stone, UV.stone, { hull: false });
  for (const z of [T0 / 2 + 0.0004, -T0 / 2 - 0.0004]) {
    const ring = new TorusGeometry(r + 0.0012, 0.0014, 6, 36);
    T(ring, { y: yc, z });
    kit.part(ring, STONE_D, MAT.stone, null, { hull: false });
    const g2 = new TorusGeometry(r + 0.0034, 0.0005, 4, 36);
    T(g2, { y: yc, z });
    kit.part(g2, GOLD, MAT.plain, null, { hull: false });
  }
  // the stone threshold through the opening, a light strip along the coping
  kit.box(r * 1.3, 0.0016, T0 + 0.004, { y: yc - r + 0.0004 }, STONE_D, MAT.stone, UV.stone, { hull: false });
  kit.glow(L * 0.9, 0.0007, 0.0008, { y: H - 0.0012, z: T0 / 2 + 0.0004 }, LAMP, LIT_STRIP);
  return {};
}

/** 红灯笼: two dark posts with gold caps and a string of red lanterns swinging low between them. Returns the light. */
export function redLanterns(kit, S, { low = false, n = 5 } = {}) {
  const q = S.person, span = q * 1.5, H = q * 1.42;
  for (const s of [-1, 1]) {
    kit.box(0.0026, H, 0.0026, { x: s * span / 2, y: H / 2 }, 0x3a3236, MAT.wood, UV.wood, { ink: 0x2a2226, w: 0.6 });
    kit.box(0.0052, 0.0022, 0.0052, { x: s * span / 2, y: 0.0011 }, STONE_D, MAT.stone, null, { hull: false });
    kit.box(0.0036, 0.0016, 0.0036, { x: s * span / 2, y: H + 0.0008 }, GOLD, MAT.plain, null, { hull: false });
  }
  const sag = q * 0.16;
  const yAt = (t) => H - 0.002 - sag * Math.sin(Math.PI * t);
  if (!low) for (let k = 0; k < 8; k++) {
    const t0 = k / 8, t1 = (k + 1) / 8;
    kit.beam([-span / 2 + span * t0, yAt(t0), 0], [-span / 2 + span * t1, yAt(t1), 0], 0.0005, 0x2a2226, MAT.plain, { hull: false });
  }
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const x = -span / 2 + span * t, y = yAt(t) - 0.0062;
    if (low) { kit.glow(0.0052, 0.006, 0.0052, { x, y }, 0xe24234, LIT_STRIP); continue; }
    kit.box(0.0004, 0.0024, 0.0004, { x, y: y + 0.0048 }, 0x2a2226, MAT.plain, null, { hull: false });
    redLantern(kit, { x, y, z: 0 }, 0.0031);
  }
  return [0, yAt(0.5) - 0.006, 0];
}

/** 红灯笼 on a single post: lines a path on 江南 islands (lit at night). */
export function lanternPost(kit, S) {
  const q = S.person, H = q * 1.15;
  kit.box(0.0044, 0.0022, 0.0044, { y: 0.0011 }, STONE_D, MAT.stone, null, { ink: 0x8a8fa0, w: 0.5 });
  kit.box(0.0022, H, 0.0022, { y: H / 2 }, 0x3a3236, MAT.wood, UV.wood, { ink: 0x2a2226, w: 0.5 });
  kit.box(0.0074, 0.0014, 0.0016, { x: 0.0026, y: H - 0.001 }, 0x3a3236, MAT.wood, null, { hull: false });
  redLantern(kit, { x: 0.0058, y: H - 0.0068, z: 0 }, 0.003);
  return [0.0058, H - 0.0068, 0];
}

/**
 * 石拱桥: a white stone arch bridge from a to b (island-local [x, z]) at deck level y, over water at
 * waterY: a hump-backed deck, a half-round arch underneath (its opening shows from the side), stone
 * balustrades with posts. Built in island coordinates (flush in place).
 */
export function archBridge(kit, a, b, { y, waterY, width = 0.02, rise = null, low = false }) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
  const hump = rise ?? Math.min(0.02, len * 0.26);
  const deckY = (t) => y + hump * Math.sin(Math.PI * t);
  // the side profile (along the span: x from 0 to len, y absolute), extruded across the width
  const sh = new Shape();
  const N = low ? 8 : 20, base = waterY - 0.003;
  sh.moveTo(0, base);
  for (let i = 0; i <= N; i++) { const t = i / N; sh.lineTo(t * len, deckY(t)); }
  sh.lineTo(len, base);
  sh.lineTo(0, base);
  const ar = Math.min(len * 0.34, deckY(0.5) - base - 0.006);
  if (ar > 0.004) {
    const hole = new Path();
    hole.moveTo(len / 2 + ar, base + 0.0012);
    hole.absarc(len / 2, base + 0.0012, ar, 0, Math.PI, false);
    hole.lineTo(len / 2 + ar, base + 0.0012);
    sh.holes.push(hole);
  }
  const g = new ExtrudeGeometry(sh, { depth: width, bevelEnabled: false, curveSegments: low ? 6 : 16 });
  // shape x → along the span (local +z before the yaw), extrusion → across
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  g.rotateY(yaw);
  g.translate(a[0], 0, a[1]);
  kit.part(g, 0xeeece6, MAT.stone, (x, yy, z) => [x + z, yy * 1.4], { ink: 0x8a8fa0, w: 0.8 });
  if (low) return;
  // balustrades: posts and a rail along both edges
  const ux = dx / len, uz = dz / len, px = uz, pz = -ux;
  for (const s of [-1, 1]) {
    const ox = px * s * (width / 2 - 0.0012), oz = pz * s * (width / 2 - 0.0012);
    const nP = Math.max(4, Math.round(len / 0.01));
    let prev = null;
    for (let k = 0; k <= nP; k++) {
      const t = k / nP;
      const p = [a[0] + dx * t + ox, deckY(t), a[1] + dz * t + oz];
      kit.box(0.0024, 0.0078, 0.0024, { x: p[0], y: p[1] + 0.0039, z: p[2], yaw }, STONE_W, MAT.stone, null, { hull: false });
      kit.box(0.003, 0.0014, 0.003, { x: p[0], y: p[1] + 0.0083, z: p[2], yaw }, STONE_D, MAT.stone, null, { hull: false });
      const top = [p[0], p[1] + 0.0062, p[2]];
      if (prev) kit.beam(prev, top, 0.0016, STONE_W, MAT.stone, { hull: false });
      prev = top;
    }
  }
}

/** A garden pool for the arch bridge on an island without a lake: a stone rim, still water, lotus leaves. */
export function gardenPool(kit, rnd, S, { rx, rz }) {
  const rim = new TorusGeometry(1, 0.08, 6, 36);
  rim.rotateX(Math.PI / 2);
  rim.scale(rx, 0.02, rz);
  T(rim, { y: 0.0016 });
  kit.part(rim, STONE_W, MAT.stone, null, { ink: 0x9a9ca6, w: 0.6 });
  const w = new CircleGeometry(1, 36);
  w.rotateX(-Math.PI / 2);
  w.scale(rx * 0.96, 1, rz * 0.96);
  T(w, { y: 0.0013 });
  kit.part(w, 0x4f9fb8, MAT.plain, null, { hull: false });
  lotus(kit, rnd, 5, (t, f) => [Math.cos(t) * rx * f, 0.0016, Math.sin(t) * rz * f]);
}

/** Lotus leaves and a few pink flowers on still water (positions from at(angle, fraction)). */
export function lotus(kit, rnd, n, at) {
  for (let i = 0; i < n; i++) {
    const t = rnd() * TAU, f = 0.35 + rnd() * 0.5;
    const [x, y, z] = at(t, f);
    const r = 0.0034 + rnd() * 0.0026;
    const leaf = new CircleGeometry(r, 10, 0.3, TAU - 0.3);
    leaf.rotateX(-Math.PI / 2);
    T(leaf, { x, y: y + 0.0004, z, yaw: rnd() * TAU });
    kit.part(leaf, rnd() < 0.5 ? 0x3f8f4a : 0x56a252, MAT.leaf, null, { hull: false });
    if (i % 3 === 0) {
      const fl = new CylinderGeometry(0.0022, 0.0006, 0.003, 6, 1, true);
      T(fl, { x: x + 0.002, y: y + 0.0024, z });
      kit.part(fl, 0xf2a0bc, MAT.plain, null, { hull: false });
      const c = new SphereGeometry(0.0009, 6, 4);
      T(c, { x: x + 0.002, y: y + 0.0034, z });
      kit.part(c, 0xffd86a, MAT.plain, null, { hull: false });
    }
  }
}

// ---------------------------------------------------------------- 江南 plants

/** 垂柳: a dark trunk forking into two, a low soft crown, many thin strands hanging down (both sides drawn). */
export function willow(kit, rnd, t, { S, low, strip: stripFn }) {
  const ts = (S.tree.h / 0.038) * t.s;
  const H = 0.021 * ts, la = rnd() * TAU;
  kit.cyl(0.0015 * ts, 0.0027 * ts, H, { y: H / 2 }, 0x55443c, low ? 5 : 8, MAT.bark, UV.bark, { ink: 0x3e322c, w: 0.9 });
  const top = [0, H, 0];
  if (!low) for (const k of [0, 1]) {
    const a = la + k * Math.PI;
    kit.beam([0, H * 0.8, 0], [Math.cos(a) * 0.006 * ts, H + 0.003 * ts, Math.sin(a) * 0.006 * ts], 0.0012 * ts, 0x55443c, MAT.bark, { hull: false });
  }
  const cb = C(0x4a8a3a), ct = C(0x95c45c);
  const lumps = low ? [[0, 0.003, 0, 0.0085]] : [[0, 0.004, 0, 0.0072], [0.0065, 0.0015, 0.002, 0.0058], [-0.006, 0.002, -0.0025, 0.006], [0.001, 0.0015, 0.0068, 0.0052]];
  for (const [bx, by, bz, br] of lumps) {
    const g = lumpy(rnd, br * ts, 1, 7, 0.22);
    g.scale(1.3, 0.62, 1.3);
    g.translate(top[0] + bx * ts, top[1] + by * ts, top[2] + bz * ts);
    paint(g, (x, y, z, o) => o.copy(cb).lerp(ct, clamp01(0.45 + (y - top[1]) / (0.014 * ts))));
    tag(g, MAT.leaf);
    kit.add(g, { ink: 0x3a6e30, w: 0.8 });
  }
  // the hanging strands, thin, from all over the underside of the crown
  const nS = low ? 8 : 38;
  for (let i = 0; i < nS; i++) {
    const a = rnd() * TAU, rr = (0.004 + 0.0105 * Math.sqrt(rnd())) * ts;
    const x = top[0] + Math.cos(a) * rr, z = top[2] + Math.sin(a) * rr, y0 = top[1] + (0.002 - rnd() * 0.002) * ts;
    const L = (0.011 + rnd() * 0.013) * ts * (rr > 0.009 * ts ? 1 : 0.7);
    const col = cb.clone().lerp(ct, 0.25 + rnd() * 0.55).getHex();
    const p0 = [x, y0, z], p1 = [x + Math.cos(a) * 0.0016 * ts, y0 - L, z + Math.sin(a) * 0.0016 * ts];
    if (low) kit.part(stripFn(p0, p1, 0.0022 * ts, 0.0007), col, MAT.leaf, null, { hull: false });
    else for (const s of [-1, 1]) kit.part(stripFn(p0, p1, 0.00085 * ts, 0.0004, s > 0 ? 0.5 : Math.PI - 0.5), col, MAT.leaf, null, { hull: false });
  }
}

/** 竹林: a clump of slender green culms with node rings and leaf sprays (cards near the tops). */
export function bamboo(kit, cards, rnd, t, { S, low, groundY }) {
  const ts = (S.tree.h / 0.038) * t.s;
  const n = low ? 3 : 6 + Math.floor(rnd() * 3);
  const green = C(0x5f9e48), light = C(0xa9d36a);
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = rnd() * 0.004 * ts;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const H = (0.04 + rnd() * 0.022) * ts, lean = (rnd() - 0.5) * 0.16, la = rnd() * TAU;
    const tip = [x + Math.cos(la) * Math.sin(lean) * H, H, z + Math.sin(la) * Math.sin(lean) * H];
    const g = new CylinderGeometry(0.0008 * ts, 0.0011 * ts, H, low ? 4 : 6, low ? 1 : 5);
    g.translate(0, H / 2, 0);
    // bend the culm toward its tip
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const f = p.getY(k) / H; p.setX(k, p.getX(k) + x + (tip[0] - x) * f * f); p.setZ(k, p.getZ(k) + z + (tip[2] - z) * f * f); }
    g.computeVertexNormals();
    kit.part(g, (px, py, pz, o) => o.copy(green).lerp(light, 0.2 + 0.25 * ((py / H * 7) % 1)), MAT.leaf, null, { ink: 0x3a6a30, w: 0.6, hull: low ? false : undefined });
    if (low) { const s = new SphereGeometry(0.004 * ts, 5, 3); T(s, { x: tip[0], y: tip[1] - 0.004 * ts, z: tip[2], sy: 1.6 }); kit.part(s, 0x6aa84e, MAT.leaf); continue; }
    if (!cards) continue;
    for (let k = 0; k < 9; k++) {
      const f = 0.55 + rnd() * 0.45;
      const px = x + (tip[0] - x) * f * f, py = H * f, pz = z + (tip[2] - z) * f * f;
      const th = rnd() * TAU, dy = rnd() * 0.6 - 0.1, ring = Math.sqrt(1 - dy * dy);
      const dd = [Math.cos(th) * ring, dy, Math.sin(th) * ring];
      cards.push({ p: [t.x + px + dd[0] * 0.004 * ts, groundY + py, t.z + pz + dd[2] * 0.004 * ts], size: (0.0075 + rnd() * 0.003) * ts, d: dd, roll: rnd() * TAU, col: green.clone().lerp(light, 0.3 + rnd() * 0.5), centre: [t.x + px, groundY + py - 0.002, t.z + pz] });
    }
  }
}

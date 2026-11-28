/**
 * Transit models face +Z. Builders use millimetres (an adult stands 36 mm high);
 * the returned Three groups, their child pivots and their seat anchors are in planet units.
 * getObjectByName(name).rotation[part.userData.axis] animates a rotor or axle in its local frame.
 * Vehicle triangle budgets are 600 close / 240 distant. Stops use 1500 / 450.
 * Pass the world's shared {toon, glass} materials for its time of day. The caller owns the group's
 * geometries; never dispose shared materials when retiring a single model.
 */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import { createLookUniforms } from "./characters/materials.js";
import { mergeParts } from "./geo.js";
import { makeKit } from "./kit.js";
import { workHelpers } from "./stations.js";
import { glassMaterial, toonMaterial, worldUniforms } from "./toon.js";

const MM = .001;
let daylight;
function defaultMaterials() {
  if (!daylight) {
    const uniforms = worldUniforms(createLookUniforms());
    daylight = { toon: toonMaterial(uniforms), glass: glassMaterial(uniforms) };
  }
  return daylight;
}

// Local geometry is merged once per material on the body and once per independently moving part.
function assemble(id, build, options) {
  const material = options.materials ?? defaultMaterials();
  const root = new Group();
  root.name = id;
  function fill(group, draw) {
    const out = { toon: [], glass: [] };
    const kit = makeKit(out);
    const put = (g, hex, mat, uv, opt) => kit.part(g.scale(MM, MM, MM), hex, mat, uv, opt);
    const glass = (g, hex, lit) => kit.glassGeo(g.scale(MM, MM, MM), {}, hex, lit);
    const P = workHelpers(put, glass, () => { }, 1);
    P.geometry = put;
    draw(P);
    kit.flush();
    for (const channel of ["toon", "glass"]) {
      const g = mergeParts(out[channel]);
      if (!g) continue;
      if (channel === "toon") g.setAttribute("aLocal", g.attributes.position);
      const mesh = new Mesh(g, material[channel]);
      mesh.castShadow = mesh.receiveShadow = channel === "toon";
      group.add(mesh);
    }
  }
  function part(name, pivot, axis, draw) {
    const group = new Group();
    group.name = name;
    group.position.fromArray(pivot).multiplyScalar(MM);
    group.userData.axis = axis;
    fill(group, draw);
    root.add(group);
  }
  const ctx = { ...options, id, low: !!options.low, cyber: options.look === "cyberpunk", part };
  fill(root, P => build(P, ctx));
  return root;
}

const rrTyre = 0x293039, rrTread = 0x393e43, rrGlass = 0x466574, rrSteel = 0x5b6870;
function rrQuad(P, a, b, c, d, color) {
  P.tri([a, b, c], color);
  P.tri([a, c, d], color);
}

// Sections are ordered stern to nose: Z, bottom half-width, top half-width, bottom Y, top Y.
// The roof, flanks and keel can carry separate paint without an overlaid solid mesh.
function rrHull(P, stations, roof, flank, keel, ends = flank) {
  const sections = stations.map(([z, wb, wt, low, high]) => [
    [-wb, low, z], [wb, low, z], [wt, high, z], [-wt, high, z],
  ]);
  const first = sections[0], last = sections[sections.length - 1];
  rrQuad(P, first[0], first[3], first[2], first[1], ends);
  rrQuad(P, last[0], last[1], last[2], last[3], ends);
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      rrQuad(P, a[j], a[k], b[k], b[j], j === 0 ? keel : j === 2 ? roof : flank);
    }
  }
}
function rrSide(P, s, x, y0, y1, z0, z1, col) {
  const pts = [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]];
  if (s < 0) pts.reverse();
  rrQuad(P, ...pts, col);
}
function rrStripe(P, ctx, s, x, y, z, w, h, color) {
  if (ctx.cyber) P.pane(w, h, x, y, z, s * Math.PI / 2, color, 4);
  else rrSide(P, s, x, y - h / 2, y + h / 2, z - w / 2, z + w / 2, color);
}

// Each axle's origin is the axle centre. Wheel vertices and the eccentric hub mark
// belong to that rotating local frame; the hubs are visible on both sides of the vehicle.
function rrWheel(P, x, r, width, s, n, accent, low, single = false, dished = false) {
  const at = (xx, i, radius, y = 0, z = 0) => [xx, y + radius * Math.cos(i * 2 * Math.PI / n), z + radius * Math.sin(i * 2 * Math.PI / n)];
  const bevel = (low || dished) && !single;
  const left = x - width / 2, right = x + width / 2, outer = bevel ? x : x + s * width / 2;
  if (bevel) {
    const inner = [x - s * width * .62, 0, 0];
    for (let i = 0; i < n; i++) {
      const a = at(outer, i, r), b = at(outer, i + 1, r);
      P.tri(s > 0 ? [inner, b, a] : [inner, a, b], rrTread);
    }
  } else for (let i = 0; i < n; i++) rrQuad(P, at(left, i, r), at(left, i + 1, r), at(right, i + 1, r), at(right, i, r), rrTread);
  for (const side of single ? [-1, 1] : [s]) {
    const face = single ? x + side * width / 2 : outer;
    const poly = (radius, col, relief, nSides, oy = 0, oz = 0) => {
      const pt = i => [face + side * relief, oy + radius * Math.cos(i * 2 * Math.PI / nSides), oz + radius * Math.sin(i * 2 * Math.PI / nSides)];
      for (let j = 1; j < nSides - 1; j++) P.tri(side > 0 ? [pt(0), pt(j), pt(j + 1)] : [pt(0), pt(j + 1), pt(j)], col);
    };
    poly(r, rrTyre, 0, n);
    if (!low) poly(r * .56, 0x879394, .065, dished ? 7 : 8);
    poly(r * (low ? .34 : .22), accent, .13, 3, r * .22, r * .13);
  }
}
function rrAxle(ctx, name, z, r, track, width, accent, road = false, dished = false) {
  ctx.part(name, [0, r, z], "x", P => {
    const n = ctx.low ? (road ? 8 : 6) : (road ? 12 : 8);
    for (const s of [-1, 1]) rrWheel(P, s * track, r, width, s, n, accent, ctx.low, false, dished);
  });
}
function rrSeat(P, [x, y, z], width, depth, color, low) {
  if (!low) {
    P.box(width, 1.7, depth, x, y - .85, z, color);
    P.box(width, 9.2, 1.55, x, y + 3.8, z - depth * .47, color, { rx: -.10 });
  } else {
    const w = width / 2, d = depth / 2;
    rrQuad(P, [x - w, y, z + d], [x + w, y, z + d], [x + w, y, z - d], [x - w, y, z - d], color);
    rrQuad(P, [x - w, y, z - d], [x + w, y, z - d], [x + w, y + 8, z - d - .8], [x - w, y + 8, z - d - .8], color);
  }
}

const taxiSeats = [[-5, 11.9, -12.5], [5, 11.9, 14]];
function taxi(P, ctx) {
  const body = ctx.cyber ? 0x62617e : 0xe3ae55, crown = ctx.cyber ? 0x53667b : 0xc5aa83;
  const line = ctx.cyber ? 0x78eff0 : 0x73544b, hub = ctx.cyber ? 0xf289bf : 0xe0ac69;
  rrAxle(ctx, "rearAxle", -23, 7.7, 17.2, 3.7, hub, true);
  rrAxle(ctx, "frontAxle", 23, 7.7, 17.2, 3.7, hub, true);
  rrHull(P, [[-39, 11, 14, 9.5, 12.1], [-31, 15.6, 20, 7.8, 9.7], [25, 15.6, 20, 7.8, 9.7], [39, 12.3, 14.1, 9.2, 12.1]], rrSteel, body, 0x586169);
  rrHull(P, [[-39, 14, 14, 12, 15.6], [-31, 19.9, 18.7, 9.6, 19.1]], body, body, rrSteel);
  rrHull(P, [[25, 19.9, 18.8, 9.6, 18.6], [39, 14.1, 14.1, 12, 14.8]], body, body, rrSteel);
  // The hood and rear deck stop at the hollow cabin; the seat tops clear the low floor.
  rrHull(P, [[-26, 15.9, 16.4, 43.8, 45.3], [-18, 16, 17, 46, 48.8], [16, 16, 17, 46, 48.8], [23, 15, 15.5, 43.7, 45.1]], crown, crown, rrSteel);
  for (const s of [-1, 1]) {
    const rear = [[s * 18.9, 18.7, -32.3], [s * 18.8, 18.7, -26.3], [s * 15.8, 46, -15.7], [s * 16.1, 44, -24]];
    const front = [[s * 18.9, 18.4, 24.3], [s * 18.1, 17.8, 30.7], [s * 15.2, 44.15, 21.8], [s * 15.8, 45.9, 16.6]];
    if (s > 0) {
      rear.reverse();
      front.reverse();
    }
    rrQuad(P, ...rear, body);
    rrQuad(P, ...front, crown);
    rrSide(P, s, s * 19.5, 9.6, 24.1, -30.9, 24.9, body);
    rrStripe(P, ctx, s, s * 19.56, 20.25, -1.3, 46, .98, line);
    if (!ctx.low) {
      rrSide(P, s, s * 18.65, 24.1, 29.2, -19.7, 18.2, rrGlass);
      rrSide(P, s, s * 18.58, 24, 45.5, -2.1, .3, rrSteel);
      rrSide(P, s, s * 19.66, 22.15, 22.9, 13, 16.5, 0xf0cf91);
      for (let i = 0; i < 5; i++) {
        const zz = -13.5 + i * 2.2, yy = 16.25 + i % 2 * 1.15;
        rrSide(P, s, s * 19.62, yy, yy + 1.15, zz, zz + 1.62, line);
      }
      P.box(2.35, 2.7, 4, s * 20.2, 26, 20.6, crown);
    }
  }
  // Low half-windscreens preserve a clear view through the cabin from the platform or street.
  rrQuad(P, [-17.9, 19, 29.1], [17.9, 19, 29.1], [16.85, 28.4, 25.55], [-16.85, 28.4, 25.55], rrGlass);
  rrQuad(P, [17.7, 19.1, -30.8], [-17.7, 19.1, -30.8], [-17.1, 28, -28.05], [17.1, 28, -28.05], rrGlass);
  for (const p of taxiSeats) rrSeat(P, p, 12, 9.2, 0x675d5b, ctx.low);
  // A roof scanner takes the place of a driver's cabin.
  P.cyl(3.6, 4.25, 2.4, 0, 50, 1, rrSteel, { seg: ctx.low ? 5 : 8 });
  P.cyl(2.8, 3.5, 1.4, 0, 51.87, 1, ctx.cyber ? 0x78e9e8 : 0xaac3bf, { seg: ctx.low ? 5 : 8 });
  rrQuad(P, [-12.8, 12, 39.025], [12.8, 12, 39.025], [12.8, 14.65, 39.025], [-12.8, 14.65, 39.025], rrSteel);
  for (const s of [-1, 1]) {
    P.pane(4.6, 1.3, s * 9.5, 13.6, 39.05, 0, ctx.cyber ? 0x8afff5 : 0xffdda0, 4);
    if (!ctx.low) P.pane(5.7, 1.45, s * 9.3, 13.4, -39.05, Math.PI, 0xe97968, 4);
  }
}

const motoSeats = [[0, 19.3, -5.3]];
function motorcycle(P, ctx) {
  const shell = ctx.cyber ? 0x656789 : 0xc46b54, trim = ctx.cyber ? 0x73e3e3 : 0xe0bd83, alloy = 0x859593;
  for (const [name, z, r] of [["rearWheel", -17.7, 9.3], ["frontWheel", 18.7, 10.1]]) {
    ctx.part(name, [0, r, z], "x", W => rrWheel(W, 0, r, 4.05, 1, ctx.low ? 8 : 12, trim, ctx.low, true));
  }
  // A step-through frame leaves room ahead of the saddle for both legs.
  rrHull(P, [[-26.1, 2.6, 3.3, 16.7, 18.5], [-17.2, 4, 5.55, 12.5, 18.4], [-6, 3.8, 4.7, 11.8, 18.6], [1.5, 2.35, 2.6, 6.4, 10.7], [9.5, 2.8, 3.1, 6.8, 10.5]], shell, shell, rrSteel);
  rrHull(P, [[-14.2, 4.5, 4.8, 18.0, 19], [-4.5, 4.6, 4.95, 18.1, 19.3], [.5, 3, 3.5, 17.6, 18.5]], 0x495158, 0x525a60, rrSteel);
  rrHull(P, [[7, 1.8, 2.6, 9.2, 11.5], [12.3, 2.75, 4.3, 10.4, 23.8], [15.5, 2.3, 4, 17, 25.3]], shell, shell, rrSteel);
  rrHull(P, [[12.4, 2.8, 2.75, 18.9, 19.7], [17.4, 3.1, 3.15, 20.6, 21.45], [21.6, 3.1, 3.05, 20.1, 21.1], [26.1, 2.4, 2.4, 17.65, 18.65]], shell, shell, rrSteel);
  for (const s of [-1, 1]) {
    P.beam([s * 2.6, 10.2, 18.7], [s * 2.7, 24.1, 12.8], 1.45, alloy, false);
    if (!ctx.low) {
      P.beam([s * 2.9, 9.3, -17.7], [s * 3.55, 12, -4], 1.45, rrSteel, false);
      P.box(3.1, .95, 5.5, s * 6.28, 13.975, -2.1, alloy);
      P.beam([s * 3, 10.5, -1.4], [s * 6.28, 13.7, -2.1], 1.05, rrSteel, false);
      P.beam([s * 2.1, 25.4, 13], [s * 7.2, 28.5, 4.4], .92, rrSteel, false);
    } else {
      const x = s * 6.28;
      rrQuad(P, [x - 1.55, 14.45, .65], [x + 1.55, 14.45, .65], [x + 1.55, 14.45, -4.85], [x - 1.55, 14.45, -4.85], alloy);
    }
    rrStripe(P, ctx, s, s * 5.15, 15.5, -13, 8, 1, trim);
  }
  P.beam([0, 24.25, 12.7], [0, 28.6, 4.4], 1.15, rrSteel, false);
  P.cyl(.72, .72, 17.1, 0, 28.6, 4.4, rrSteel, { seg: ctx.low ? 4 : 6, rz: Math.PI / 2 });
  if (!ctx.low) {
    for (const s of [-1, 1]) P.box(3.1, 1.15, 1.4, s * 7.03, 28.6, 4.4, 0x44474e);
    P.box(5.4, 1.6, 3.5, 0, 25.9, 12, rrGlass, { rx: -.2 });
    rrQuad(P, [-3.1, 24.1, 15.52], [3.1, 24.1, 15.52], [2.35, 28.75, 14.25], [-2.35, 28.75, 14.25], 0x95b4bc);
  }
  P.pane(4.7, 2.2, 0, 22.9, 15.56, 0, ctx.cyber ? 0x7ef4ef : 0xffcb7d, 4);
  P.pane(3.7, 1.05, 0, 17.8, -26.17, Math.PI, 0xf18c70, 4);
}

const tramSeats = [[-5, 25, -31], [5, 25, 32]];
const expressSeats = [[-5, 25.4, -52], [3, 25.4, 0], [6, 25.4, 50]];

function rrDeckFace(P, w, z0, z1, y, up, col) {
  const a = [-w, y, z1], b = [w, y, z1], c = [w, y, z0], d = [-w, y, z0];
  if (up) rrQuad(P, a, b, c, d, col);
  else rrQuad(P, d, c, b, a, col);
}

function rrCabin(P, ctx, z0, z1, w, roofY, paint, seat) {
  const len = z1 - z0, z = (z0 + z1) / 2, door = z0 + Math.min(16, len * .29), doorW = 6.1;
  // Slab top and door threshold coincide at 18 mm. Neither the window tunnels nor the aisle are solid.
  rrDeckFace(P, w, z0, z1, 18, true, paint.floor);
  if (ctx.low) {
    rrDeckFace(P, w - .7, z0, z1, roofY + 2.6, true, paint.roof);
    rrDeckFace(P, w - .7, z0, z1, roofY, false, paint.floor);
  } else {
    P.profile([[-w, 0], [w, 0], [w - 1.2, 1.65], [w - 3.2, 2.9], [-w + 3.2, 2.9], [-w + 1.2, 1.65]], len, 0, roofY, z, paint.roof);
    for (const end of [z0, z1]) {
      const fs = end === z1 ? 1 : -1;
      const face = [[-w, 13.2, end], [w, 13.2, end], [w, 18, end], [-w, 18, end]];
      if (fs < 0) face.reverse();
      rrQuad(P, ...face, paint.floor);
    }
  }
  for (const s of [-1, 1]) {
    const x = s * w;
    if (ctx.low) rrSide(P, s, x, 13.2, 29.1, z0, z1, paint.shell);
    else {
      rrSide(P, s, x, 13.2, 18, z0, z1, paint.skirt);
      rrSide(P, s, x, 18, 29.1, z0, door - doorW, paint.shell);
      rrSide(P, s, x, 18, 29.1, door + doorW, z1, paint.shell);
    }
    rrSide(P, s, x, roofY - (paint.ribbon ? 7.4 : 3.3), roofY + 2.6, z0, z1, paint.ribbon ?? paint.shell);
    for (const ze of [z0 + .69, z1 - .69]) rrSide(P, s, x, 28.9, roofY, ze - .7, ze + .7, paint.stile);
    if (!ctx.low) {
      // Sliding doors have a lower painted panel and a narrow glazed upper sash.
      rrSide(P, s, x - .1 * s, 18, 26.8, door - doorW, door + doorW, paint.door);
      for (const dz of [-doorW, 0, doorW]) rrSide(P, s, x + .08 * s, 26.65, roofY - 3, door + dz - .42, door + dz + .42, paint.door);
      const sill = paint.ribbon ? 34.6 : 32;
      if (paint.ribbon) {
        const xx = x + .09 * s, zz = z + len * .14;
        const post = [[xx, 29.1, zz], [xx, roofY - 7.2, zz + 3.2], [xx, roofY - 7.2, zz + 4.5], [xx, 29.1, zz + 1.3]];
        rrQuad(P, ...(s < 0 ? post.reverse() : post), paint.stile);
      } else rrSide(P, s, x + .09 * s, 29.1, roofY - 3, z + .14 * len, z + .14 * len + 1.2, paint.stile);
      rrSide(P, s, x + .08 * s, 29.1, sill, z0 + .75, door - doorW, paint.glass);
      rrSide(P, s, x + .08 * s, 29.1, sill, door + doorW, z1 - .75, paint.glass);
    }
    rrStripe(P, ctx, s, x + .13 * s, 18.35, door, doorW * 2, .7, paint.line);
    if (!ctx.low) rrStripe(P, ctx, s, x + .12 * s, 25.4, (door + doorW + z1) / 2, z1 - door - doorW, 1.05, paint.line);
  }
  rrSeat(P, seat, 14, 10, paint.seat, ctx.low);
}

function rrGangway(P, z, w, roofY, low) {
  for (const s of [-1, 1]) rrSide(P, s, s * (w - 2.7), 16, roofY, z - 2.55, z + 2.55, 0x39434b);
  rrDeckFace(P, w - 2.7, z - 2.55, z + 2.55, roofY, true, 0x49545a);
  if (!low) for (const s of [-1, 1]) rrSide(P, s, s * (w - 2.64), 18, roofY - .5, z - .3, z + .3, rrSteel);
}

function rrTrainAxles(P, ctx, pivots, r, hub, dished = false) {
  for (const [name, z] of pivots) {
    rrAxle(ctx, name, z, r, 15, 3.5, hub, false, dished);
    if (!ctx.low) rrQuad(P, [-14, r - 1, z + 2], [14, r - 1, z + 2], [14, r + 3.5, z + 2], [-14, r + 3.5, z + 2], rrSteel);
  }
}
function rrEndHull(P, sign, rings, top, side, skirt) {
  const points = rings.map(([z, ...rest]) => [sign * z, ...rest]);
  if (sign < 0) points.reverse();
  rrHull(P, points, top, side, skirt, side);
}
function rrNoseQuad(P, sign, points, color) {
  const v = points.map(([x, y, z]) => [x, y, sign * z]);
  if (sign < 0) v.reverse();
  rrQuad(P, ...v, color);
}

function lightRail(P, ctx) {
  const paint = ctx.cyber
    ? { shell: 0x576480, skirt: 0x344457, roof: 0x8995a7, stile: 0x394956, glass: 0x617e96, seat: 0x8c8497, door: 0xaf809f, floor: 0x68747b, line: 0x6ceada }
    : { shell: 0x77a8a0, skirt: 0x526e70, roof: 0xe3ded1, stile: 0x546b6b, glass: 0x8fadae, seat: 0xba8969, door: 0xc78d60, floor: 0x768081, line: 0xf2cd7e };
  rrTrainAxles(P, ctx, [["trailingAxle", -51], ["articulationAxle", 0], ["leadingAxle", 51]], 7.05, ctx.cyber ? 0xe88ebf : 0xe9bc75);
  rrCabin(P, ctx, -60, -2.2, 22.5, 61.5, paint, tramSeats[0]);
  rrCabin(P, ctx, 2.2, 60, 22.5, 61.5, paint, tramSeats[1]);
  rrGangway(P, 0, 22.5, 61.5, ctx.low);
  for (const s of [-1, 1]) {
    // The tram has a nearly upright, three-facet cab mask and a full-width route display.
    rrEndHull(P, s, [[60, 22.5, 19.1, 13.2, 64.2], [66, 18.8, 17.3, 14.1, 60.5], [69, 16.8, 16.1, 16, 55.6]], paint.roof, paint.shell, paint.skirt);
    rrNoseQuad(P, s, [[-12.4, 31.5, 69.025], [12.4, 31.5, 69.025], [15.3, 53.5, 69.025], [-15.3, 53.5, 69.025]], 0x394e55);
    rrNoseQuad(P, s, [[-12.5, 34, 69.07], [12.5, 34, 69.07], [13.65, 48.7, 69.07], [-13.65, 48.7, 69.07]], 0x75999e);
    P.pane(16.5, 2.5, 0, 51.8, s * 69.1, s < 0 ? Math.PI : 0, ctx.cyber ? 0x90f2e5 : 0xe2b96e, 4);
    for (const x of [-10.9, 10.9]) P.pane(4.3, 1.6, x, 26, s * 69.1, s < 0 ? Math.PI : 0, s > 0 ? 0xffdb98 : 0xe98d7c, 4);
  }
  if (!ctx.low) {
    P.box(13.4, 2.15, 18.7, 0, 65.3, -34, rrSteel);
    for (const x of [-4.6, 4.6]) {
      P.beam([x, 66.2, -39.9], [x, 70.4, -30.3], .82, rrSteel, false);
      P.beam([x, 70.4, -30.3], [x, 76.15, -36], .82, rrSteel, false);
    }
    P.box(15.4, .9, 1.55, 0, 76.3, -36, 0x7d7364);
  } else {
    rrSide(P, 1, 0, 64.2, 66.3, -41, -28, rrSteel);
    P.beam([0, 65.7, -39.8], [0, 70.4, -30.3], .82, rrSteel, false);
    P.beam([0, 70.4, -30.3], [0, 76.15, -36], .82, rrSteel, false);
  }
}

function rrBulletNose(P, ctx, s, paint) {
  // Six-point transverse sections give the cockpit a dark wraparound visor, rounded
  // shoulders and blue lower cheeks. Every panel meets at the low central point.
  const rings = [[59, 23, 20.3, 13.2, 30.7, 63.4], [76, 21.4, 15.1, 10.7, 24, 46.7]];
  if (!ctx.low) rings.push([92.7, 12.8, 5.3, 9.5, 17.5, 24.5]);
  const section = ([z, w, top, bottom, shoulder, h]) => [
    [-w * .80, bottom, z], [w * .80, bottom, z], [w, shoulder, z], [top, h, z], [-top, h, z], [-w, shoulder, z],
  ];
  const sections = rings.map(section);
  const color = (j, visor) => j === 0 || j === 1 || j === 5 ? paint.skirt : j === 3 ? (visor ? 0x345263 : paint.roof) : (visor ? 0x647d8b : paint.shell);
  for (let i = 1; i < sections.length; i++) for (let j = 0; j < 6; j++) {
    const a = sections[i - 1], b = sections[i], k = (j + 1) % 6;
    rrNoseQuad(P, s, [a[j], a[k], b[k], b[j]], color(j, i === 1));
  }
  const last = sections.at(-1), tip = [0, 12.7, s * 105];
  for (let j = 0; j < 6; j++) {
    const a = last[j], b = last[(j + 1) % 6], tri = [[a[0], a[1], s * a[2]], [b[0], b[1], s * b[2]], tip];
    P.tri(s > 0 ? tri : tri.reverse(), color(j, false));
  }
  const z = 94.5, lastRing = rings.at(-1);
  const y = lastRing[5] + (12.7 - lastRing[5]) * (z - lastRing[0]) / (105 - lastRing[0]);
  for (const x of [-2.9, 2.9]) P.pane(2.75, .9, x, y + .34, s * z, s < 0 ? Math.PI : 0, s > 0 ? 0xffdfad : 0xeb8a78, 4);
}

function highSpeedRail(P, ctx) {
  const paint = ctx.cyber
    ? { shell: 0x98a1af, skirt: 0x505c79, roof: 0xb7c1c6, ribbon: 0x53667b, stile: 0x46516b, glass: 0x667995, seat: 0x74718b, door: 0x7e839a, floor: 0x697481, line: 0xec8bc1 }
    : { shell: 0xc4d3d5, skirt: 0x486e82, roof: 0x99b6bd, ribbon: 0x587d90, stile: 0x405b70, glass: 0x698b99, seat: 0x68858b, door: 0x94a5ac, floor: 0x747e82, line: 0xc49b5d };
  rrTrainAxles(P, ctx, [["trailingAxle", -70], ["rearJointAxle", -28.5], ["frontJointAxle", 28.5], ["leadingAxle", 70]], 6.6, ctx.cyber ? 0x78e9e5 : 0x94b5c2, true);
  for (const [i, [z0, z1]] of [[-59, -30.7], [-26.3, 26.3], [30.7, 59]].entries()) rrCabin(P, ctx, z0, z1, 23, 60.5, paint, expressSeats[i]);
  for (const z of [-28.5, 28.5]) rrGangway(P, z, 23, 60.5, ctx.low);
  for (const s of [-1, 1]) rrBulletNose(P, ctx, s, paint);
}

const roadRailModels = {
  taxi: { build: taxi, size: [43, 53, 79], seats: taxiSeats },
  motorcycle: { build: motorcycle, size: [17.3, 29.4, 57.7], seats: motoSeats },
  lightRail: { build: lightRail, size: [45.4, 77, 138.3], seats: tramSeats },
  highSpeedRail: { build: highSpeedRail, size: [46.4, 63.5, 210.3], seats: expressSeats },
};

function seaAirQuad(P, a, b, c, d, colour) {
  P.tri([a, b, c], colour);
  P.tri([a, c, d], colour);
}

// Sections run from stern to bow. A separate deck colour keeps the open passenger wells legible.
function seaAirBody(P, rings, colours, caps) {
  const n = rings[0].length;
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1], b = rings[i];
    for (let j = 0; j < n; j++) {
      const next = (j + 1) % n;
      seaAirQuad(P, a[j], a[next], b[next], b[j], colours[j]);
    }
  }
  const front = rings[rings.length - 1], rear = rings[0];
  const triangles = caps ?? Array.from({ length: n - 2 }, (_, j) => [0, j + 1, j + 2]);
  for (const [a, b, c] of triangles) {
    P.tri([front[a], front[b], front[c]], colours[1]);
    P.tri([rear[c], rear[b], rear[a]], colours[1]);
  }
}

function ferryAwning(P, z0, z1, cloth, trim, low) {
  // An extruded, hollow arch. Both ends stay open, including at distant LOD.
  const arc = [[-18.4, 27], [-18, 44.9], [-12.8, 53.9], [0, 57.5], [12.8, 53.9], [18, 44.9], [18.4, 27]];
  for (let i = 1; i < arc.length; i++) {
    const [xa, ya] = arc[i - 1], [xb, yb] = arc[i];
    const a = [xa, ya, z0], b = [xb, yb, z0], c = [xb, yb, z1], d = [xa, ya, z1];
    const underside = ([x, y, z]) => [x * .96, y - .7, z];
    seaAirQuad(P, a, d, c, b, cloth);
    seaAirQuad(P, underside(a), underside(b), underside(c), underside(d), 0x806b55);
    if (!low) {
      seaAirQuad(P, a, b, underside(b), underside(a), trim);
      seaAirQuad(P, d, underside(d), underside(c), c, trim);
      for (const z of [z0 + 2.1, (z0 + z1) / 2, z1 - 2.1]) {
        const za = [xa * 1.012, ya + .38, z], zb = [xb * 1.012, yb + .38, z];
        seaAirQuad(P, za, [za[0], za[1], z + .88], [zb[0], zb[1], z + .88], zb, trim);
      }
    }
  }
  for (const x of [-16.4, 16.4]) {
    const out = Math.sign(x) * 1.65;
    if (low) P.box(1.7, 16.2, (z1 - z0) * .68, x + out / 2, 19.4, (z0 + z1) / 2, trim, { rz: -Math.sign(x) * .104 });
    else for (const z of [z0 + 1.6, z1 - 1.6]) P.beam([x, 11.6, z], [x + out, 27.4, z], 1.7, trim);
  }
}

function ferry(P, ctx) {
  const sampan = ctx.look === "chinese" || ctx.look === "jiangnan";
  const low = ctx.low, neon = ctx.cyber && !sampan, wood = 0x986e4b;
  const hull = sampan ? 0x78513a : neon ? 0x3a4561 : 0x37738a;
  const rail = sampan ? 0xc19a68 : neon ? 0x8c819d : 0xebd8ab;
  const deck = sampan ? 0xb88a5b : 0xc9b491;
  const ends = [[-46, sampan ? 4.5 : 9, 5.8, sampan ? 18.5 : 15], [-27, 18, 0, 12.4],
  [9, 18.1, 0, 12.4], [29, 13.8, 1.1, 13.25], [46, sampan ? 1.7 : 3.7, 7.2, sampan ? 19 : 17]];
  const rings = ends.map(([z, w, k, sheer]) => {
    const wi = Math.max(.62, w - 1.55), floor = Math.max(8.45, k + 1.7);
    return [[-w * .59, k, z], [w * .59, k, z], [w, sheer, z], [wi, sheer, z],
    [wi * .94, floor, z], [-wi * .94, floor, z], [-wi, sheer, z], [-w, sheer, z]];
  });
  seaAirBody(P, rings, [hull, hull, rail, deck, deck, deck, rail, hull],
    [[0, 1, 4], [0, 4, 5], [1, 2, 3], [1, 3, 4], [0, 5, 6], [0, 6, 7]]);
  for (const z of [-15, 12]) P.box(30.2, 4.05, 6.3, 0, 10.475, z, sampan ? wood : neon ? 0x786582 : 0x698e94);
  if (sampan) {
    ferryAwning(P, -31.6, -4.3, 0x4a4947, 0xb28a5e, low);
    if (!low) {
      for (const x of [-16.6, 16.6]) {
        P.box(1.1, 8.8, 12.6, x, 16.7, -24.7, 0x8c6a4a);
        P.box(1.4, 1, 13.1, x, 21.1, -24.7, rail);
      }
      for (const z of [-38.7, 24, 30.5, 35]) {
        const w = z < 0 ? 12 : z < 31 ? 16 : 10;
        P.box(w, 1.05, 2.65, 0, 9.55, z, 0xc59868);
      }
      P.beam([15.8, 14, -20], [10.2, 10.5, -42], 1.25, wood);
      P.beam([10.2, 10.5, -42], [8.35, 9.2, -47.8], 2.25, 0x73513e);
    }
    return;
  }
  const cabin = neon ? 0x566179 : 0xe7eddf;
  P.box(34, 1.8, 32.5, 0, 51.35, -16.9, cabin);
  for (const s of [-1, 1]) for (const z of [-31, -2.8]) P.box(1.7, 38.7, 1.7, s * 15.6, 31.6, z, cabin);
  if (neon) {
    for (const x of [-17, 17]) P.glow(.7, .95, 28.8, x, 51.6, -16.9, x < 0 ? 0xf789ce : 0x6cf3eb, 4);
  }
  if (low) return;
  for (const s of [-1, 1]) {
    // The narrow sheer stripe follows each hull panel all the way around the bow.
    const stripe = (section, f) => {
      const [z, w, k, top] = section;
      return [s * (w * (.59 + .41 * f) + .08), k + (top - k) * f, z];
    };
    for (let i = 1; i < ends.length; i++) {
      const a = ends[i - 1], b = ends[i];
      const corners = [stripe(a, .65), stripe(a, .87), stripe(b, .87), stripe(b, .65)];
      seaAirQuad(P, ...(s > 0 ? corners : corners.reverse()), cabin);
    }
    P.box(1.3, 18.2, 9.9, s * 15.5, 24.6, -26.2, cabin);
    P.box(1.15, 11.3, 8.8, s * 15.6, 40.3, -26.2, 0x90afb3);
    P.cyl(3.22, 3.22, .74, s * 16.5, 23.6, -26.2, 0xd9854d, { rz: Math.PI / 2, seg: 9 });
    P.cyl(1.7, 1.7, .79, s * 16.9, 23.6, -26.2, cabin, { rz: Math.PI / 2, seg: 8 });
  }
  P.box(26, 1.2, 23.6, 0, 52.5, -18.7, neon ? 0x394b68 : 0x94b4ba);
  for (const x of [-14.8, 14.8]) {
    P.box(1.45, 3.25, 29, x, 48.9, -16.8, cabin);
    for (const z of [8.5, 19.3]) P.box(.9, 6, .9, x, 15.3, z, rail);
    P.beam([x, 18.2, 6], [x, 18.2, 21.8], .95, rail);
  }
  P.box(11.3, 8, 8, 0, 12.6, -35, cabin);
  P.box(10, 1.4, 5, 0, 17.3, -35.8, hull);
  P.box(6.4, 1, 2.1, 0, 17.75, -34.5, 0x7fbdca);
}

function airSection(z, w, base, top) {
  const shoulder = base + (top - base) * .43;
  return [[-w * .58, base, z], [w * .58, base, z], [w, shoulder, z],
  [w * .9, top, z], [-w * .9, top, z], [-w, shoulder, z]];
}

// Thin stabilisers and wings have a closed edge and different upper and lower paint.
// The outline is counterclockwise as seen from the positive axis.
function airFoil(P, points, thickness, axis, colour, underside) {
  const n = points.length, d = thickness / 2;
  const offset = (p, s) => p.map((v, i) => v + (i === axis ? s * d : 0));
  const a = points.map(p => offset(p, -1)), b = points.map(p => offset(p, 1));
  for (let i = 1; i < n - 1; i++) {
    P.tri([b[0], b[i], b[i + 1]], colour);
    P.tri([a[0], a[i + 1], a[i]], underside);
  }
  for (let i = 0; i < n; i++) seaAirQuad(P, a[i], a[(i + 1) % n], b[(i + 1) % n], b[i], underside);
}

function helicopter(P, ctx) {
  const low = ctx.low, cyber = ctx.cyber, white = cyber ? 0x526079 : 0xf0ebd9;
  const trim = cyber ? 0x505274 : 0xc66a4d, dark = 0x455568, glass = cyber ? 0x8191ad : 0x99c5c9;
  const plan = [[-16.7, 3.7, 16.5, 24], ...(!low ? [[-10.8, 10.2, 11.3, 40.8]] : []),
  [-1.8, 14.8, 7.5, 54.2], [-1.55, 14.8, 7.5, 13.3],
  [20, 15, 7.45, 13.3], [35, 11.8, 10.5, 16.2], [43, 3.5, 14.5, 19.8]];
  seaAirBody(P, plan.map(s => airSection(...s)), [dark, trim, white, white, white, trim]);
  const tail = (z, x, lo, hi) => [[-x, lo, z], [x, lo, z], [x, hi, z], [-x, hi, z]];
  seaAirBody(P, [tail(-47.8, 1.45, 25, 29), tail(-14, 3.2, 17.4, 23.8)], [dark, trim, white, trim]);
  airFoil(P, [[0, 26, -48.5], [0, 39.6, -49], [0, 36.1, -44.7], [0, 25.6, -41.8]], 1.1, 0, trim, trim);
  P.box(19.6, 1, 4.5, 0, 26.8, -39, trim);
  P.box(23.5, 2.3, 21.3, 0, 55.5, 6.55, white);
  // Faceted windshield ahead of the pilot. The sides remain open to the seat.
  const base = [[-10.6, 16.5, 35], [-5, 18.8, 41.6], [5, 18.8, 41.6], [10.6, 16.5, 35]];
  const temple = [[-11.4, 40.8, 28.3], [-6.8, 43.1, 32.9], [6.8, 43.1, 32.9], [11.4, 40.8, 28.3]];
  const brow = [[-11, 54.1, 16.9], [-6.7, 54.9, 17.3], [6.7, 54.9, 17.3], [11, 54.1, 16.9]];
  const glassRows = [base, ...(!low ? [[[-11.5, 24, 34.5], [-6.1, 25.5, 41.9], [6.1, 25.5, 41.9], [11.5, 24, 34.5]]] : []), temple, brow];
  for (let k = 1; k < glassRows.length; k++) {
    const a = glassRows[k - 1], b = glassRows[k];
    for (let i = 1; i < b.length; i++) seaAirQuad(P, a[i - 1], a[i], b[i], b[i - 1], i === 2 ? glass : 0x7f9fae);
  }
  P.box(14, 3.1, 8.1, 0, 14.85, 12, cyber ? 0xa089aa : 0x718c90);
  for (const x of [-13.4, 13.4]) {
    P.box(1.8, 2.3, 46, x, 1.15, 11, dark);
    if (low) P.box(1.5, 6.7, 4.9, x, 5.4, 11, dark);
    else {
      for (const z of [-.6, 22.5]) P.beam([x, 2, z], [x * .57, 10, z + 1], 1.45, dark);
      P.beam([x, 1.3, 33.5], [x, 3.3, 36.5], 1.5, dark);
      const side = x < 0 ? 0 : 3;
      for (let i = 1; i < glassRows.length; i++) P.beam(glassRows[i - 1][side], glassRows[i][side], .8, white, false);
      const s = Math.sign(x);
      const rim = [[s * 14.1, 12.2, -1.6], [s * 14.4, 13.3, 20], [s * 13.1, 18.3, 24], [s * 14.4, 17.1, -1.6]];
      seaAirQuad(P, ...(s > 0 ? rim.reverse() : rim), white);
    }
  }
  if (!low) {
    P.box(14, 7.5, 1.7, 0, 19, 6.6, 0x59737c);
    P.box(9, 2.1, 8, 0, 57.2, 2.3, dark);
    for (const z of [-10, -7.7, -5.4]) for (const s of [-1, 1]) P.box(.85, 2.2, 1.28,
      s * (3.7 + (z + 16.7) / 14.9 * 11.1) * .94, 21.3, z, dark);
  }
  P.box(2.1, 4.7, 2.1, 0, 58.5, 4.2, dark);
  if (cyber) {
    P.glow(11.6, .9, .95, 0, 17.4, 41.35, 0x65eeeb, 4);
    for (const s of [-1, 1]) P.pane(38, 1.2, s * 14.34, 1.17, 11, s * Math.PI / 2, s > 0 ? 0x6ff3ee : 0xe898cf, 4);
  }
  ctx.part("spin", [0, 60.9, 4.2], "y", Q => {
    Q.box(85, .85, 3.5, 0, 0, 0, dark);
    if (!low) {
      for (const s of [-1, 1]) Q.box(4.1, .95, 3.7, s * 40.25, 0, 0, 0xf2ba50);
      Q.cyl(2.1, 2.3, 1.65, 0, .4, 0, trim, { seg: 6 });
    }
  });
  ctx.part("tailRotor", [2.1, 30, -46.5], "x", Q => {
    Q.box(.85, 13.2, 1.65, 0, 0, 0, dark, { rx: .57 });
    if (!low) for (const s of [-1, 1]) Q.box(.93, 1.65, 1.8, 0, s * 4.76, s * 3.05, 0xf2ba50, { rx: .57 });
  });
}

function plane(P, ctx) {
  const low = ctx.low, cyber = ctx.cyber, paint = cyber ? 0x536383 : 0xe5e4cc;
  const trim = cyber ? 0x80749e : 0xc5654b, dark = 0x465261, rubber = 0x3e454a;
  // The cockpit sits between the raised turtledeck and the cowling.
  const stations = [[-39, 1.6, 13, 16], ...(!low ? [[-19.4, 7.9, 10.3, 20.8]] : []), [-9.4, 10.6, 8.4, 23], [-9.1, 11, 8.4, 12.6],
  [14, 11.3, 8.4, 12.6], [14.3, 11.3, 8.4, 22.8], ...(!low ? [[23.8, 10.2, 10.3, 23.8]] : []), [27.8, 8.5, 12, 22.5]];
  seaAirBody(P, stations.map(s => airSection(...s)), [dark, trim, paint, paint, paint, trim]);
  P.box(13.8, 2.4, 7.3, 0, 13.8, .3, cyber ? 0xaa8eb4 : 0x728e86);
  if (!low) P.box(13.8, 6.6, 1.6, 0, 17.4, -4.65, 0x677a75);
  const wing = [[7.7, 11.1, 9.9], [48.5, 13.8, 5.4], [54, 13.9, 1.8], [50.2, 13.6, -4.4], [8, 11, -8.6]];
  const stabiliser = [[0, 16.5, -29.4], [17, 17.4, -31.7], [19.3, 17.5, -34.7], [17.4, 17.3, -37.1], [0, 16.5, -38.5]];
  for (const s of [-1, 1]) {
    const reflect = points => {
      const reflected = points.map(([x, y, z]) => [s * x, y, z]);
      return s < 0 ? reflected.reverse() : reflected;
    };
    airFoil(P, reflect(wing), 1.4, 1, paint, trim);
    if (low) {
      const t = reflect([stabiliser[0], stabiliser[1], stabiliser[3], stabiliser[4]]);
      seaAirQuad(P, t[0], t[1], t[2], t[3], trim);
      const back = t.slice().reverse().map(([x, y, z]) => [x, y - .45, z]);
      seaAirQuad(P, ...back, dark);
    } else {
      airFoil(P, reflect(stabiliser), .78, 1, trim, dark);
      const band = reflect([[40, 13.94, 5.92], [43.5, 14.17, 5.53], [43.5, 14.17, -5.04], [40, 13.94, -5.38]]);
      // Dihedral and the skin thickness put the wing marking above the upper face.
      seaAirQuad(P, ...band.map(([x, y, z]) => [x, y + .55, z]), trim);
    }
  }
  airFoil(P, [[0, 14.65, -39], [0, 31, -39.5], [0, 30.6, -35], [0, 15.1, -24.5]], 1.15, 0, trim, trim);
  const wind = [[-9.45, 21.5, 14.2], [-5.4, 26.7, 12.55], [5.4, 26.7, 12.55], [9.45, 21.5, 14.2]];
  if (!low) {
    const a = [wind[0][0], 18.6, 15], b = [wind[3][0], 18.6, 15];
    seaAirQuad(P, a, b, wind[2], wind[1], 0xa4cdd1);
    P.tri([a, wind[1], wind[0]], 0x87b5c1);
    P.tri([b, wind[3], wind[2]], 0x87b5c1);
    for (let i = 1; i < wind.length; i++) P.beam(wind[i - 1], wind[i], .65, dark, false);
    P.box(11.3, 4.6, 2.2, 0, 15.2, 12.8, dark);
  }
  if (cyber) {
    for (const s of [-1, 1]) P.glow(9, .86, 1.35, s * 45.5, 14.12, 5.15, s < 0 ? 0xf38dcf : 0x7ef4e8, 4);
  }
  for (const [name, x, y, z, r] of [["wheelLeft", -13.5, 3.8, -2.3, 3.8], ["wheelRight", 13.5, 3.8, -2.3, 3.8], ["noseWheel", 0, 2.85, 21.7, 2.85]]) {
    if (!low) P.beam([x * .74, 10.8, z - 1.2], [x, y, z], 1.05, dark);
    else {
      const triangle = (xx, yy, zz) => [[xx - .6, yy, zz - .45], [xx + .6, yy, zz - .45], [xx, yy, zz + .56]];
      const a = triangle(x, y, z), b = triangle(x * .72, 10.7, z - 1.1);
      for (let i = 0; i < 3; i++) seaAirQuad(P, a[i], b[i], b[(i + 1) % 3], a[(i + 1) % 3], dark);
    }
    ctx.part(name, [x, y, z], "x", Q => {
      // The first tyre vertex touches the ground at rest.
      const n = low ? 5 : 8, step = 2 * Math.PI / n;
      const yz = Array.from({ length: n }, (_, i) => [-r * Math.cos(i * step), r * Math.sin(i * step)]);
      const thick = name === "noseWheel" ? 1.8 : 2.35;
      const l = yz.map(([yy, zz]) => [-thick / 2, yy, zz]), rr = yz.map(([yy, zz]) => [thick / 2, yy, zz]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        seaAirQuad(Q, l[i], rr[i], rr[j], l[j], rubber);
        if (i > 0 && i < n - 1) {
          Q.tri([rr[0], rr[i + 1], rr[i]], rubber);
          Q.tri([l[0], l[i], l[i + 1]], rubber);
        }
      }
      if (!low) {
        for (const s of [-1, 1]) {
          const hub = (i, dx = 0) => [s * (thick / 2 + .1 + dx), yz[i][0] * .48, yz[i][1] * .48];
          for (let i = 1; i < n - 1; i++) Q.tri(s > 0 ? [hub(0), hub(i + 1), hub(i)] : [hub(0), hub(i), hub(i + 1)], 0xa6b1b2);
          Q.tri(s > 0 ? [hub(3, .06), hub(2, .06), hub(1, .06)] : [hub(1, .06), hub(2, .06), hub(3, .06)], trim);
        }
      }
    });
  }
  ctx.part("propeller", [0, 17.3, 29.4], "z", Q => {
    Q.box(2.4, 27.4, .95, 0, 0, .45, dark, { rz: .41 });
    if (!low) {
      for (const s of [-1, 1]) Q.box(2.5, 3, .99, -s * 4.8, s * 11.1, .45, 0xeab754, { rz: .41 });
      Q.cyl(.9, 2.85, 3.1, 0, 0, 1.7, trim, { rx: Math.PI / 2, seg: 8 });
    }
  });
}

const seaAirModels = {
  ferry: { build: ferry, size: [38, 58, 97], seats: [[0, 12.5, -15], [0, 12.5, 12]] },
  helicopter: { build: helicopter, size: [86, 63, 108], seats: [[0, 16.4, 12]] },
  plane: { build: plane, size: [109, 32, 80], seats: [[0, 15, .3]] },
};

// The rail centres are 30 mm apart. Both ends are cut perpendicular to the centreline.
const GAUGE = 30;
const DEFAULT_SPAN = 128;
const BEND_RADIUS = 150;
function railPath(length, radius) {
  if (!radius) return (t, across = 0) => [across, (t - .5) * length];
  return (t, across = 0) => {
    const a = t * Math.PI / 2;
    return [radius - (radius - across) * Math.cos(a), (radius - across) * Math.sin(a)];
  };
}

// A swept rectangular section keeps the deck and rail edges watertight round a bend.
function railStrip(P, point, steps, across, width, top, depth, color) {
  const pos = [], index = [];
  const section = (i) => {
    const left = point(i / steps, across - width / 2), right = point(i / steps, across + width / 2);
    return [[left[0], top, left[1]], [right[0], top, right[1]], [right[0], top - depth, right[1]], [left[0], top - depth, left[1]]];
  };
  function face(a, b, c, d) {
    const n = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  let first = section(0);
  face(first[0], first[1], first[2], first[3]);
  for (let i = 1; i <= steps; i++) {
    const next = section(i);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      face(first[k], next[k], next[j], first[j]);
    }
    first = next;
  }
  face(first[3], first[2], first[1], first[0]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  P.geometry(g, color);
}

function trackSpan(P, ctx, { length = DEFAULT_SPAN, radius = 0, height = 40, piers = true } = {}) {
  const point = railPath(length, radius), steps = radius ? (ctx.low ? 5 : 12) : 1;
  const deckTop = height - 2.5, deckDepth = Math.min(deckTop, 5);
  railStrip(P, point, steps, 0, 46, deckTop, deckDepth, ctx.cyber ? 0x41495e : 0x909ca4);
  for (const s of [-1, 1]) railStrip(P, point, steps, s * GAUGE / 2, 1.8, height, 2.5, 0x596675);
  const n = Math.max(2, Math.round((radius ? radius * Math.PI / 2 : length) / (ctx.low ? 28 : 14)));
  for (let i = 0; i < n; i++) {
    const t = (i + .5) / n, [x, z] = point(t);
    P.box(34, 1.1, 2.8, x, deckTop + .55, z, 0x586269, { ry: radius ? t * Math.PI / 2 : 0 });
  }
  const clear = deckTop - deckDepth;
  if (piers && clear > 2) for (const t of [.25, .75]) {
    const [x, z] = point(t), ry = radius ? t * Math.PI / 2 : 0;
    P.box(13, clear, 9, x, clear / 2, z, ctx.cyber ? 0x626879 : 0xa9b3b5, { ry });
    P.box(32, 3.6, 10, x, clear - 1.8, z, 0x75818b, { ry });
    if (!ctx.low) P.box(18, 2.5, 14, x, 1.25, z, 0x7c8489, { ry });
  }
}

// Z follows the track or road, X measures the distance from its centre line. Dimensions are mm.
function stopPalette(ctx) {
  return ctx.cyber
    ? { slab: 0x575967, edge: 0x323443, steel: 0x7a8293, roof: 0x47465e, wall: 0x92959e, trim: 0x54d8dc, lamp: 0xdf72bb, glass: 0x65859c }
    : { slab: 0xbabbb4, edge: 0x747d7c, steel: 0x62757b, roof: 0x4c7783, wall: 0xe2ded1, trim: 0xd3a148, lamp: 0xffdda2, glass: 0x82a6af };
}

function stopBand(P, ctx, w, h, d, x, y, z, color) {
  if (ctx.cyber) P.glow(w, h, d, x, y, z, color, 4);
  else P.box(w, h, d, x, y, z, color, { hull: false });
}

// Road paint only has an upper face. Successive layers use distinct heights.
function stopStripe(P, ax, az, bx, bz, width, y, color) {
  const length = Math.hypot(bx - ax, bz - az);
  const dx = (bz - az) * width / (2 * length), dz = (ax - bx) * width / (2 * length);
  const a = [ax - dx, y, az - dz], b = [bx - dx, y, bz - dz], c = [bx + dx, y, bz + dz], d = [ax + dx, y, az + dz];
  P.tri([a, b, c], color);
  P.tri([a, c, d], color);
}

function stopSeat(P, x, z, base, length, alongZ, colors, low) {
  const timber = 0xb58b63;
  if (alongZ) {
    P.box(5.8, 1.55, length, x, base + 8, z, timber);
    P.box(1.15, 5.4, length, x + 2.75, base + 10.3, z, timber);
    if (!low) for (const s of [-1, 1]) P.box(4.4, 7.2, 1.5, x, base + 3.6, z + s * length * .36, colors.steel);
    else P.box(3.8, 7.1, length * .62, x, base + 3.55, z, colors.steel);
  } else {
    P.box(length, 1.55, 5.8, x, base + 8, z, timber);
    P.box(length, 5.4, 1.15, x, base + 10.3, z - 2.75, timber);
    for (const s of [-1, 1]) P.box(1.6, 7.2, 4.4, x + s * length * .36, base + 3.6, z, colors.steel);
  }
}

// A supported stair flight rises toward -Z. The landing meets the adjoining platform at topY.
function stopStair(P, ctx, x, width, topZ, run, topY, count, c) {
  const angle = Math.atan2(topY - 1.2, run), length = Math.hypot(topY - 1.2, run);
  P.box(width, 1.7, length, x, (topY + 1.2) / 2, topZ + run / 2, c.edge, { rx: angle });
  if (!ctx.low) {
    const rise = topY / count, tread = run / count;
    for (let i = 0; i < count; i++) P.box(width + .3, rise, tread, x, topY - (i + .5) * rise, topZ + (i + .5) * tread, c.slab);
  }
  for (const s of [-1, 1]) {
    const side = x + s * (width / 2 - .8);
    P.beam([side, topY + 14, topZ], [side, 14, topZ + run], 1.15, c.steel, false);
    for (const t of ctx.low ? [0, 1] : [0, .5, 1]) P.box(.95, 14, 1, side, topY * (1 - t) + 7, topZ + run * t, c.steel);
  }
}

function roadStop(P, ctx) {
  const c = stopPalette(ctx), bike = ctx.id === "motorcycleStop", ink = 0x283640, taxi = 0xe9b84e;
  const paint = bike ? (ctx.cyber ? c.trim : 0x5a9b93) : taxi;
  P.box(114, 1, 103, 0, .5, 0, 0x61666b);
  P.box(20.5, 2.2, 88, 7.7, 2, 0, c.slab);
  stopStripe(P, -51, -43, -51, 43, 1.15, 1.03, 0xe4dfca);
  for (const z of [-43, 43]) stopStripe(P, -51, z, -10, z, 1.15, 1.03, bike ? 0xd4ccac : taxi);
  for (const x of [19.3, 37.3, 55.3]) stopStripe(P, x, -23, x, 23, 1.15, 1.03, bike ? paint : 0xe4dfca);
  stopStripe(P, 19.3, -23, 55.3, -23, 1.15, 1.04, 0xe4dfca);
  const platform = 3.1, eave = platform + 44;
  for (const z of [-26, 18]) {
    const postHeight = eave + 1 - platform;
    P.box(2, postHeight, 2.25, 14.8, platform + postHeight / 2, z, c.steel);
    if (!ctx.low) P.beam([14.8, eave - 2.6, z], [1.3, eave + .5, z], 1.5, c.steel, false);
  }
  // A glazed side screen and an asymmetric rain canopy face the taxi kerb at -X.
  P.profile([[-9, 0], [10, .9], [10, 3], [-9, 2]], 57, 6.7, eave, -4, c.roof);
  stopBand(P, ctx, 1.05, 1.35, 55, -2.14, eave + .95, -4, ctx.cyber ? c.lamp : paint);
  P.box(1.6, 1.5, 44, 14.8, 25, -4, c.steel);
  if (!ctx.low) P.pane(40.8, 22, 14.6, 21, -4, -Math.PI / 2, c.glass, 0);
  stopSeat(P, 9.4, -9, 3.1, 23, true, c, ctx.low);
  const signX = bike ? 15.2 : 2.1, signY = platform + 46;
  P.box(2, signY - platform, 2, signX, (platform + signY) / 2, 36, c.steel);
  P.box(13.5, 10.5, 2.7, signX, signY, 36, paint);
  const signZ = 37.44;
  if (bike) {
    for (const s of [-1, 1]) P.cyl(1.72, 1.72, .37, signX + s * 3.65, signY - 1.5, signZ, ink, { rx: Math.PI / 2, seg: 8 });
    P.profile([[-3.9, 0], [-.7, -.55], [2.3, .1], [3.5, 2.2], [.6, 2.4], [-1.4, 1.4]], .54, signX, signY - .3, signZ, ink);
    P.box(3.4, .9, .55, signX + 2.5, signY + 2, signZ, ink, { rz: -.45 });
    for (const x of [28.4, 46.2]) {
      P.box(6.4, 3.9, 3.5, x, 3, -20, c.edge);
      P.box(2.2, 9, 2, x + 2, 5.5, -22.2, c.steel);
      stopBand(P, ctx, 2.75, 1.45, 2.7, x + 2, 10, -22.2, paint);
    }
    // A large P can be read from the access lane and in the island overview.
    const bay = 28.4, white = 0xe0ded0;
    stopStripe(P, bay - 3.2, 17, bay - 3.2, 7.5, 1.35, 1.05, white);
    stopStripe(P, bay - 3.2, 7.8, bay + 2, 7.8, 1.35, 1.055, white);
    stopStripe(P, bay + 2, 7.8, bay + 2, 12, 1.35, 1.06, white);
    stopStripe(P, bay + 2, 12, bay - 3.2, 12, 1.35, 1.065, white);
  } else {
    P.profile([[-5, 0], [5, 0], [5, 2], [3.3, 2.45], [1.5, 4.3], [-2, 4.3], [-3.7, 2.3], [-5, 2]], .5, signX, signY - 1.5, signZ, ink);
    if (!ctx.low) for (let i = 0; i < 5; i++) P.box(1.25, 1, .4, signX - 4 + i * 2.1, signY - 3.5, signZ, ink);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) {
      const x = -43.5 + i * 3.25, z = 35.5 + j * 3.25;
      stopStripe(P, x - 1.6, z, x + 1.6, z, 3.2, 1.05, taxi);
    }
  }
}

function lightRailStation(P, ctx) {
  const c = stopPalette(ctx), top = 58, eave = top + 49;
  trackSpan(P, ctx, { length: 160, height: 40, piers: true });
  P.box(45, 5.5, 150, 48.5, top - 2.75, 0, c.slab);
  for (const z of [-50, 50]) {
    P.box(6.2, 52.5, 7.8, 56, 26.25, z, c.edge);
    P.profile([[-15, 0], [11, 0], [13, 5], [-18, 5]], 7.8, 56, 47.6, z, c.edge);
  }
  stopStripe(P, 28.4, -74, 28.4, 74, 1.65, 58.04, c.trim);
  // The whole roof and its supports clear a 48 mm car, including the decorative edging.
  for (const z of ctx.low ? [-43, 43] : [-43, 0, 43]) {
    const postHeight = eave + 3 - top;
    P.box(2.6, postHeight, 2.75, 66, top + postHeight / 2, z, c.steel);
    if (!ctx.low) P.beam([66, eave - 6.6, z], [39, eave + 1.4, z], 1.8, c.steel, false);
  }
  P.profile([[-18, 1.8], [-1, 0], [.5, 2.3], [-18, 4.5]], 107, 50, eave, 0, c.roof);
  P.profile([[-1, 0], [20, 3.6], [20, 6.1], [.5, 2.3]], 107, 50, eave, 0, c.roof);
  stopBand(P, ctx, 1.15, 1.5, 105, 32.5, eave + 3.4, 0, c.trim);
  P.box(6.5, 1.9, 20, 54, top + 8.4, -20, 0xae8968);
  P.box(3.9, 7.6, 14.7, 54, top + 3.8, -20, c.steel);
  P.box(1.4, 8.1, 77, 68.6, top + 10, -20, c.edge);
  if (!ctx.low) {
    for (const z of [-55, -20, 15]) P.box(1.6, 14, 1.85, 68.6, top + 7, z, c.steel);
    const signY = top + 44;
    P.box(16, 6.8, 2, 49, signY, 38, c.edge);
    P.box(2.4, 2.4, .55, 44.2, signY + .1, 39.26, c.trim);
    P.pane(8.3, 1.5, 51, signY + .1, 39.25, 0, 0xcfe8c3, 2);
    P.box(1.1, 2.7, 1.15, 49, eave - .8, 38, c.steel);
  }
  P.box(19, 4, 12, 80.4, top - 2, -1, c.slab);
  stopStair(P, ctx, 80.4, 17.4, 5, 68, top, 14, c);
}

function highSpeedStation(P, ctx) {
  const c = stopPalette(ctx), top = 22, eave = top + 45.5;
  trackSpan(P, ctx, { length: 224, height: 4, piers: false });
  P.box(50.5, top - 1.2, 208, 51.25, (top - 1.2) / 2, 0, c.edge);
  P.box(50.8, 1.2, 208.5, 51.4, top - .60, 0, c.slab);
  stopStripe(P, 28.5, -102, 28.5, 102, 1.7, top + .035, c.trim);
  // The vaulted booking hall and its lower train shed form a continuous platform frontage.
  P.box(47, 22.3, 101, 89.3, 11.15, -4, c.edge);
  P.box(45, 43, 98, 89.3, top + 21.5, -4, c.wall);
  P.profile([[-25, 0], [25, 0], [20, 7], [9, 11.4], [-4, 11.8], [-17, 7.8]], 108, 89.3, top + 42.7, -4, c.roof);
  P.box(16.5, 1.5, 81, 91.5, top + 54.6, -4, c.steel);
  P.box(20, 39.4, 1.2, 89, top + 19.7, 45.2, c.edge);
  P.pane(18.3, 37.7, 89, top + 19.7, 45.87, 0, c.glass, 1);
  P.box(1.2, 38, 1.4, 89, top + 19.7, 45.95, c.steel);
  const windowZs = ctx.low ? [-27, 17] : [-40, -23, -6, 11, 28];
  for (const z of windowZs) P.pane(ctx.low ? 37 : 15.8, 24, 66.73, top + 22.6, z, -Math.PI / 2, c.glass, 1);
  P.profile([[-19, .1], [17, 3.4], [17, 6], [-19, 2.4]], 135, 48.6, eave, -3, c.roof);
  stopBand(P, ctx, 1.05, 1.35, 132, 30, eave + 1.75, -3, ctx.cyber ? c.lamp : c.trim);
  for (const z of ctx.low ? [-53, 46] : [-53, -4, 46]) {
    const postHeight = eave + 2.8 - top;
    P.box(2.8, postHeight, 3.3, 56.4, top + postHeight / 2, z, c.steel);
    if (!ctx.low) {
      P.beam([56.4, eave - 3.5, z], [33.5, eave + .75, z], 1.8, c.steel, false);
      P.beam([56.4, eave - 3, z], [65, eave + 3.3, z], 1.55, c.steel, false);
    }
  }
  if (!ctx.low) {
    stopSeat(P, 56, -28, top, 24, true, c, false);
    P.box(2.2, 44, 2.2, 46, top + 22, 82, c.steel);
    P.box(17.5, 6.7, 2.2, 46, top + 44, 82, c.roof);
    stopBand(P, ctx, 9.7, 1.05, .36, 47.2, top + 44.6, 83.22, c.trim);
    P.box(21.5, 1.6, 5, 89, top + 41.8, 47.3, c.steel);
  }
  // Passengers approach the hall from the street on its outer side, clear of the boarding edge.
  P.box(30, top, 7.7, 95.6, top / 2, 49.5, c.slab);
  stopStair(P, ctx, 96.9, 24.3, 53.3, 34, top, 7, c);
}

function ferryPier(P, ctx) {
  const c = stopPalette(ctx), wood = ctx.cyber ? 0x737b7c : 0xa78a68, pile = ctx.cyber ? c.edge : 0x675646;
  // The straight port edge is the berth. All shelter posts and rails stay on the shoreward half.
  P.box(48, 3.5, 101, 0, 11.25, 8, wood);
  P.box(15, 3.5, 22, 31.4, 11.25, 47.5, wood);
  for (const x of [-19.8, 19.8]) for (const z of ctx.low ? [-35, 51] : [-35, 5, 51]) {
    P.cyl(2.3, 2.7, 10.7, x, 5.35, z, pile, { seg: ctx.low ? 5 : 8 });
  }
  if (!ctx.low) {
    P.box(3.1, 3, 99, -17, 9.1, 8, pile);
    P.box(3.1, 3, 99, 17, 9.1, 8, pile);
    P.cyl(2.3, 2.65, 10.8, 34.5, 5.4, 51, pile, { seg: 6 });
    for (let i = 0; i < 23; i++) stopStripe(P, -23.7, -40 + i * 4.2, 23.7, -40 + i * 4.2, .30, 13.035, 0x89725a);
  }
  // Mooring bollards and compressible black fenders face the vessel.
  for (const z of [-31, 23, 51]) {
    P.box(2.2, 8.4, 4.3, -24.6, 8.6, z, 0x414849);
    if (!ctx.low) {
      P.cyl(1.5, 1.85, 3.1, -19.7, 14.55, z, c.steel, { seg: 6 });
      P.box(5, 1.2, 2.1, -19.7, 16.2, z, c.edge);
    }
  }
  const shelterX = 5.1, deck = 13, eave = deck + 42;
  for (const z of [-25, 8]) for (const x of [-5.8, 16.3]) P.box(1.9, eave - deck, 2.2, x, (eave + deck) / 2, z, c.steel);
  P.profile([[-15.8, 0], [15.8, 0], [17, 2.1], [1, 8.5], [-17, 2.1]], 44, shelterX, eave, -8.6, c.roof);
  P.box(17, 1.3, 1.55, 5.3, eave - .3, -25.4, c.steel);
  if (!ctx.low) {
    P.pane(17.4, 33.6, 5.3, eave - 17.3, -25.45, Math.PI, c.glass, 0);
    stopSeat(P, 5, -20, 13, 15, false, c, false);
    for (const z of [18, 35, 53]) P.box(1.35, 13.6, 1.55, 21.4, 19.8, z, c.steel);
    P.box(1.65, 1.6, 36, 21.4, 26.5, 35.5, c.steel);
    // Eight alternating segments leave a real hole through the life ring.
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, b = (i + 1) * Math.PI / 4, r = 3.4;
      P.beam([17.7 + r * Math.cos(a), 24.6 + r * Math.sin(a), 8.1], [17.7 + r * Math.cos(b), 24.6 + r * Math.sin(b), 8.1],
        1.12, i % 2 ? 0xe5ddc8 : 0xc75d40, false);
    }
  }
  const run = 28, rise = 11.8;
  P.box(24, 1.65, Math.hypot(run, rise), 0, 6.7, -56.3, wood, { rx: -Math.atan2(rise, run) });
  for (const x of [-11.1, 11.1]) P.beam([x, 12.6, -69.9], [x, 24.2, -42.3], 1.1, c.steel, false);
  for (const z of [-69.2, -43]) {
    const base = z < -50 ? .5 : 12.3;
    for (const x of [-11.1, 11.1]) P.box(.95, 12, 1, x, base + 6, z, c.steel);
  }
  stopBand(P, ctx, 18, 1, .55, 5.3, eave - .2, 13.6, c.trim);
}

function helipad(P, ctx) {
  const c = stopPalette(ctx), roof = !!ctx.roof, deck = roof ? 8 : 2, segments = ctx.low ? 12 : 20;
  if (roof) {
    // A rooftop pad stands on four steel trestles. Its catch net extends beyond the deck.
    for (const x of [-36, 36]) {
      for (const z of [-36, 36]) P.box(4.8, 6.8, 4.8, x, 3.4, z, c.steel);
      P.box(5.2, 2, 84, x, 5.8, 0, c.edge);
    }
    P.cyl(83, 79, 1.6, 0, 5.65, 0, c.steel, { seg: 8, ry: Math.PI / 8 });
    // This access hatch is outside the swept rotor disc, even at its nearest corner.
    P.box(13, 1.6, 11, 61, 6.3, 50, c.edge);
    P.profile([[-5, 0], [5, 0], [5, 5.7], [-2.8, 7.1], [-5, 5.7]], 7.6, 61, 6.65, 50, c.roof);
    stopBand(P, ctx, 6.8, 1.15, .42, 61.1, 10.35, 53.9, ctx.cyber ? c.lamp : 0xd4b26f);
  }
  P.cyl(74.5, 74.5, roof ? 1.8 : 2, 0, deck - (roof ? .9 : 1), 0, roof ? c.edge : 0x696f71, { seg: segments });
  const paint = 0xf2e9d2, rim = ctx.cyber ? c.trim : 0xe1bf65;
  const point = (r, a, y) => [r * Math.sin(a), y, r * Math.cos(a)];
  for (let i = 0; i < segments; i++) {
    const a = i * 2 * Math.PI / segments, b = (i + 1) * 2 * Math.PI / segments, y = deck + .035;
    const p = point(49.2, a, y), q = point(51.2, a, y), r = point(51.2, b, y), s = point(49.2, b, y);
    P.tri([p, q, r], paint);
    P.tri([p, r, s], paint);
    if (!ctx.low && roof) {
      const start = point(74.7, a, 6.55), end = point(78.4, a, 6.55);
      stopStripe(P, start[0], start[2], end[0], end[2], .6, 6.55, 0x465961);
    }
  }
  for (const x of [-13, 13]) stopStripe(P, x, -23, x, 23, 5.8, deck + .045, paint);
  stopStripe(P, -13, 0, 13, 0, 5.8, deck + .052, paint);
  for (let i = 0; i < (ctx.low ? 4 : 8); i++) {
    const angle = 2 * Math.PI * i / (ctx.low ? 4 : 8) + Math.PI / 8;
    const [x, , z] = point(70, angle, deck), [dx, , dz] = point(3, angle + Math.PI / 2, deck);
    stopStripe(P, x - dx, z - dz, x + dx, z + dz, 1.15, deck + .04, rim);
    if (!ctx.low) {
      P.cyl(1.45, 1.95, 1.05, x, deck + .53, z, c.edge, { seg: 6 });
      P.glow(1.55, .8, 1.55, x, deck + 1.34, z, ctx.cyber ? c.trim : 0x8fd3a5, 4);
    }
  }
}

// The windsock's mouth stays open, and its cloth narrows and sags away from the pivot.
function airportWindsock(P, x, y, z, low) {
  const rings = low ? [[1.6, 0, 2.85], [8, -.6, 2.1], [16, -3.4, .85]] :
    [[1.6, 0, 2.85], [5.6, -.2, 2.55], [9.1, -.8, 2.05], [12.7, -1.9, 1.5], [16, -3.4, .85]];
  const sides = low ? 5 : 8;
  const point = ([dx, dy, r], a) => [x + dx, y + dy + r * Math.cos(a), z + r * Math.sin(a)];
  for (let j = 0; j < rings.length - 1; j++) {
    const col = j % 2 ? 0xf1e4c9 : 0xda7047;
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides, b = (i + 1) * 2 * Math.PI / sides;
      const p = point(rings[j], a), q = point(rings[j], b), r = point(rings[j + 1], b), s = point(rings[j + 1], a);
      P.tri([p, q, r], col);
      P.tri([p, r, s], col);
    }
  }
  P.beam([x, y, z], [x + 1.6, y + 2.8, z], .42, 0x8d928a, false);
  P.beam([x, y, z], [x + 1.6, y - 2.8, z], .42, 0x8d928a, false);
}

function airport(P, ctx) {
  const c = stopPalette(ctx), y = 1.4, chalk = 0xeeeada, runway = ctx.cyber ? 0x4d505d : 0x686b6c;
  P.box(60, y, 252, 0, y / 2, 0, runway);
  P.box(102, 1.35, 125, 81, .675, 0, ctx.cyber ? 0x646674 : 0xa2a29a);
  for (const x of [-27.4, 27.4]) stopStripe(P, x, -124, x, 124, .9, 1.435, chalk);
  for (const z of [-119, 119]) {
    for (const x of ctx.low ? [-14, -6, 6, 14] : [-18, -12, -6, 6, 12, 18]) stopStripe(P, x, z - 4.7, x, z + 4.7, 2.15, 1.435, chalk);
  }
  for (let z = -92; z <= 92; z += 23) stopStripe(P, 0, z - 5.4, 0, z + 5.4, 1.35, 1.435, chalk);
  if (!ctx.low) {
    for (const z of [-70, 70]) for (const x of [-11, 11]) stopStripe(P, x, z - 5.3, x, z + 5.3, 2.6, 1.435, chalk);
    for (const x of [-28.8, 28.8]) for (const z of [-102, -52, 0, 52, 102]) {
      P.glow(1.05, .75, 2.0, x, 1.78, z, ctx.cyber ? c.trim : 0xd7e9d8, 4);
    }
    // The taxi guide bends off the runway, then straightens into an aircraft stand.
    const guide = [[3, 40], [17, 40], [32, 35], [48, 23], [60, 17], [85, 17]];
    for (let i = 0; i < guide.length - 1; i++) stopStripe(P, ...guide[i], ...guide[i + 1], 1.1, 1.45, 0xedc46b);
    stopStripe(P, 85, 11, 85, 23, 1.2, 1.43, 0xedc46b);
  }
  // A low departures hall and a raised glazed control cab share the apron.
  P.box(48, 1.9, 32, 84, 2.28, -43, c.edge);
  P.box(45.7, 21.2, 26, 84, 13.8, -44, c.wall);
  P.profile([[-26, 0], [22.6, 0], [26, 2.3], [16, 6.6], [-16.5, 4.8], [-26, 2.1]], 34, 84, 24, -43, c.roof);
  P.box(42.8, 1.4, 8.3, 84, 17.3, -27.5, c.steel);
  for (const x of [72.6, 89.5, 99.8]) P.pane(x === 72.6 ? 12.8 : 7.9, 12.1, x, 11.9, -30.91, 0, c.glass, 1);
  for (const x of [65, 103]) P.box(1.35, 13.3, 1.35, x, 9.85, -24.4, c.steel);
  P.box(22, 1.2, 3.9, 83.8, 2.04, -24.8, c.slab);
  const tx = 118, tz = -43;
  P.box(12, 30, 12, tx, 16.35, tz, c.wall);
  P.box(3.6, 16, .65, tx + 1.8, 20.4, tz + 6.12, c.steel);
  P.profile([[-6, 0], [6, 0], [9, 4], [-9, 4]], 16, tx, 31.3, tz, c.edge);
  P.box(16.9, 9.1, 16, tx, 39.75, tz, c.steel);
  P.pane(13.8, 6.5, tx, 39.9, tz + 8.1, 0, c.glass, 1);
  P.pane(12.7, 6.5, tx - 8.53, 39.9, tz, -Math.PI / 2, c.glass, 1);
  P.pane(12.7, 6.5, tx + 8.53, 39.9, tz, Math.PI / 2, c.glass, 1);
  P.box(20.8, 2.4, 19.6, tx, 44.8, tz, c.roof);
  if (!ctx.low) {
    P.box(1.1, 9.6, 1.1, tx + 2, 50.2, tz, c.steel);
    P.glow(1.45, 1.35, 1.45, tx + 2, 55.4, tz, 0xec9779, 4);
    stopBand(P, ctx, 25.8, 1.15, .42, 84, 21.5, -30.76, c.trim);
    for (const x of [68, 93]) P.box(1, 12.4, 1.3, x, 12, -30.65, c.steel);
  }
  const poleX = 116, poleY = 31.5, poleZ = 43;
  P.cyl(1.7, 3, 2.75, poleX, 2.7, poleZ, c.edge, { seg: 6 });
  P.cyl(.68, .95, poleY - 3.4, poleX, (poleY + 3.4) / 2, poleZ, c.steel, { seg: ctx.low ? 5 : 7 });
  if (ctx.part) ctx.part("windsock", [poleX, poleY, poleZ], "y", local => airportWindsock(local, 0, 0, 0, ctx.low));
  else airportWindsock(P, poleX, poleY, poleZ, ctx.low);
}

const stopModels = {
  taxiStand: { build: roadStop, size: [114, 55, 103] },
  motorcycleStop: { build: roadStop, size: [114, 55, 103] },
  lightRailStation: { build: lightRailStation, size: [114, 114, 160] },
  highSpeedRailStation: { build: highSpeedStation, size: [138, 78, 224] },
  pier: { build: ferryPier, size: [66, 64, 131] },
  helipad: { build: helipad, size: [160, 14, 160] },
  airport: { build: airport, size: [164, 57, 252] },
};

export const VEHICLES = { ...roadRailModels, ...seaAirModels };
export const TRANSIT_STATIONS = stopModels;

// On the 36 mm chibi rig the shoes rest on the pegs below the saddle. The regular sit
// pose extends the legs horizontally. This frame puts both hands around the handlebars.
export const MOTORCYCLE_RIDER = {
  footY: 14.41 * MM,
  clip: {
    id: "motorcycle-rider", poses: {
      sit: {
        duration: 1, keys: [{
          t: 0, F: {
            LEAN: .21, ROLL: 0, TWIST: 0, HP: .07, HR: 0, HY: 0, BR: 0,
            LLP: .61, RLP: .61, LLS: .43, RLS: .43, LLY: .12, RLY: .12,
            LX: 8.9, LY: 10.6, LZ: 10.3, RX: -8.9, RY: 10.6, RZ: 10.3, EL: .45, ER: .45,
          }
        }]
      }
    }
  },
};

/** Model dimensions (descriptor.size) are [width, height, length] in mm. Seat anchors use [x,y,z]. */
export function buildVehicle(id, options = {}) {
  if (!Object.hasOwn(VEHICLES, id)) return null;
  const model = VEHICLES[id];
  const group = assemble(id, model.build, options);
  group.userData.seats = model.seats.map(seat => seat.map(n => n * MM));
  return group;
}

/** The helipad can stand on its roof structure (roof:true) or directly on the ground. */
export function buildTransitStation(id, options = {}) {
  if (!Object.hasOwn(TRANSIT_STATIONS, id)) return null;
  return assemble(id, TRANSIT_STATIONS[id].build, options);
}

/**
 * Straight spans run from -Z to +Z about their midpoint. A quarter turn starts at the origin
 * heading +Z and exits heading +X. For a ground line pass height:4, piers:false.
 * ports are [{position:[x,y,z], yaw}, …] in planet units, measured on the rail head;
 * align the next entrance to the previous exit to lay a continuous track in either direction.
 */
export function buildTrack(kind = "straight", options = {}) {
  if (kind !== "straight" && kind !== "curve") return null;
  const length = options.length ?? DEFAULT_SPAN, radius = kind === "curve" ? options.radius ?? BEND_RADIUS : 0;
  const height = options.height ?? 40;
  if (!Number.isFinite(height) || height < 3 || !Number.isFinite(length) || length < 1 ||
    (kind === "curve" && (!Number.isFinite(radius) || radius <= 23))) return null;
  const point = railPath(length, radius);
  const group = assemble(kind, (P, ctx) => trackSpan(P, ctx, { length, radius, height, piers: options.piers ?? true }), options);
  group.userData.ports = [0, 1].map(t => {
    const [x, z] = point(t);
    return { position: [x * MM, height * MM, z * MM], yaw: radius ? t * Math.PI / 2 : 0 };
  });
  return group;
}

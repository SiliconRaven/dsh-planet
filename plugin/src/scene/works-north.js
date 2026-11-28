/**
 * The specialty buildings (works.js) of four house styles, each in its own look (workLooks.js):
 *
 *            yard 工坊区          engine 机械区        library 图书馆      observatory 天文台    radioHut 电台          guild 公会大厅
 *   nordic   boathouse, a boat     sawmill on a         loft storehouse,   octagonal tower,      telegraph hut, a       longhouse: shields,
 *            on the stocks         waterwheel, a flume  giant books,       shingle cupola        timber mast with a     dragon barge boards,
 *                                                       a runestone        with a slit           signal-fire basket     banners
 *   mediter- pottery: a beehive    olive mill: an       domed library      white tower, blue     harbour signal mast    hall with a bell gable
 *   ranean   kiln, its stack,      edge-runner under    behind an arcade,  dome with a slit,     with flags, a          and bunting
 *            drying racks          a lean-to, a stack   a lectern          an armillary          blinking light
 *   steam-   iron assembly shop:   boiler house: a      archive with a     copper dome, brass    a Tesla-coil tower     hall with a clock
 *   punk     a boiler being        boiler, flywheel,    gear window and a  telescope, an orrery  sparking over a        pediment and a
 *            riveted, a jib crane  tall stack           book-lift tower                          brick hut              steam whistle
 *   mushroom a hollow-stump        a honey mill: a      a mushroom with a  a slender toadstool   a flower-stalk         a broad mushroom hall
 *            workshop, a leaf      waterwheel, skeps,   tower of giant     platform, fireflies   antenna hung with      with a bell, banners,
 *            awning, a log pile    a honey press        books              and a telescope       bells                  a fairy ring
 *
 * Same frame as works.js: millimetres, the worker at the origin facing +Z, the building behind them at
 * −Z, grown by WORK_K about z = WORK_Z (stations.js workHelpers). What stands below a person's height
 * stays inside the generic building's footprint (test/works-north.test.js); P.near pieces sit where the
 * generic ones do. The colours come from the island's palette (wall / roof / trim / accent); a snowy
 * island whitens the roofs and caps. No movers here: the station path does not animate anything.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, SphereGeometry, TorusGeometry } from "three";
import { MAT, TAU } from "./geo.js";
import { PALETTES } from "../shared/styles.js";

const PI = Math.PI;
const SNOW = 0xf4f8fd;
const hexOf = (c, d) => (c == null ? d : new Color(c).getHex());
const mix = (a, b, t) => new Color(a).lerp(new Color(b), t).getHex();
const uvWall = (x, y, z) => [x + z, y];
const uvBrick = (x, y, z) => [x + z, y * 1.2];
const uvRoof = (x, y, z) => [x + z, y * 1.6];
const uvBoard = (x, y, z) => [y * 0.25, (x + z) * 0.9];
const NO = { hull: false };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** a half disc (a door or window head) of half width r and rise h, standing on y = 0 */
const archTop = (r, h, n = 6) => {
  const pts = [[-r, 0], [r, 0]];
  for (let i = 1; i < n; i++) { const a = PI * i / n; pts.push([r * Math.cos(a), h * Math.sin(a)]); }
  return pts;
};
function geoOf(tris) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(tris.flat()), 3));
  g.computeVertexNormals();
  return g;
}

/** The modelling tools on top of workHelpers' P, and the palette (numbers, a style's first one by default). */
function tools(P, look, pal0, snow) {
  const base = PALETTES[look]?.[0] ?? {};
  const pc = (k, d) => hexOf(pal0?.[k], hexOf(base[k], d));
  const K = {
    roof: pc("roof", 0x6b6f78), wall: pc("wall", 0xf2ede4), trim: pc("trim", 0x5b4636), accent: pc("accent", 0xd0a040), snow: !!snow,
    sn: (col) => (snow ? SNOW : col),
    /** an ellipsoid (o.dome: its upper half), turned rx, rz, then ry; o.lit makes it a light */
    orb(rx, ry, rz, x, y, z, col, o = {}) {
      const g = new SphereGeometry(1, o.seg ?? 8, o.rows ?? 4, 0, TAU, 0, o.dome ? PI / 2 : PI);
      g.scale(rx, ry, rz);
      if (o.rx) g.rotateX(o.rx);
      if (o.rz) g.rotateZ(o.rz);
      if (o.ry) g.rotateY(o.ry);
      g.translate(x, y, z);
      if (o.lit) P.glass(g, col, o.lit);
      else P.put(g, col, o.mat ?? MAT.plain, o.mat ? uvWall : null, { hull: o.hull });
    },
    /** a torus of radius r and tube t, in the XY plane before rx / rz / ry; o.arc a part of it; o.ky squash */
    ring(r, t, x, y, z, col, o = {}) {
      const g = new TorusGeometry(r, t, o.tube ?? 3, o.seg ?? 12, o.arc ?? TAU);
      if (o.rx) g.rotateX(o.rx);
      if (o.rz) g.rotateZ(o.rz);
      if (o.ry) g.rotateY(o.ry);
      if (o.ky) g.scale(1, o.ky, 1);
      g.translate(x, y, z);
      if (o.lit) P.glass(g, col, o.lit);
      else P.put(g, col, MAT.plain, null, { hull: o.hull ?? false });
    },
    /** a cylinder squashed along z by kz (an oval stem) */
    ecyl(r0, r1, h, x, y, z, col, kz, o = {}) {
      const g = new CylinderGeometry(r0, r1, h, o.seg ?? 12);
      g.scale(1, 1, kz);
      g.translate(x, y, z);
      P.put(g, col, o.mat ?? MAT.plain, uvWall, { hull: o.hull, lines: o.lines });
    },
    /** triangles and quads, each turned to face `dir`, as one part */
    mesh() {
      const v = [];
      const m = {
        tri(a, b, c, dir) { if (dot(cross(sub(b, a), sub(c, a)), dir) < 0) v.push(a, c, b); else v.push(a, b, c); return m; },
        quad(a, b, c, d, dir) { return m.tri(a, b, c, dir).tri(a, c, d, dir); },
        put(col, mat = MAT.wall, opt = NO, at = {}) {
          if (!v.length) return;
          const g = geoOf(v);
          if (at.ry) g.rotateY(at.ry);
          g.translate(at.x ?? 0, at.y ?? 0, at.z ?? 0);
          P.put(g, col, mat, uvWall, opt);
        },
      };
      return m;
    },
    face(pts, col, dir, mat = MAT.wall) {
      const m = K.mesh();
      if (pts.length === 3) m.tri(...pts, dir); else m.quad(...pts, dir);
      m.put(col, mat);
    },
    /** a counter-clockwise outline in x / y pushed `depth` along z (o.fan: fanned from the origin, for stars and gears), then rx, ry */
    prism(pts, depth, x, y, z, col, o = {}) {
      const f = depth / 2, v = [], n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        if (o.fan) v.push([0, 0, f], [a[0], a[1], f], [b[0], b[1], f], [0, 0, -f], [b[0], b[1], -f], [a[0], a[1], -f]);
        else if (i >= 1 && i < n - 1) v.push([pts[0][0], pts[0][1], f], [a[0], a[1], f], [b[0], b[1], f], [pts[0][0], pts[0][1], -f], [b[0], b[1], -f], [a[0], a[1], -f]);
        v.push([a[0], a[1], f], [a[0], a[1], -f], [b[0], b[1], -f], [a[0], a[1], f], [b[0], b[1], -f], [b[0], b[1], f]);
      }
      const g = geoOf(v);
      if (o.rx) g.rotateX(o.rx);
      if (o.ry) g.rotateY(o.ry);
      g.translate(x, y, z);
      P.put(g, col, o.mat ?? MAT.plain, o.mat ? uvWall : null, { hull: o.hull ?? false });
    },
    /** an arch: a half ring of inner radius r, t thick, `depth` deep, its springing at y, facing +z turned by o.ry */
    arch(r, t, depth, x, y, z, col, o = {}) {
      const n = o.n ?? 6, f = depth / 2, R = r + t, m = K.mesh();
      const p = (rad, a, s) => [Math.cos(a) * rad, Math.sin(a) * rad, s];
      for (let k = 0; k < n; k++) {
        const a0 = PI * k / n, a1 = PI * (k + 1) / n, am = (a0 + a1) / 2, rd = [Math.cos(am), Math.sin(am), 0];
        m.quad(p(R, a0, f), p(R, a1, f), p(r, a1, f), p(r, a0, f), [0, 0, 1]);
        m.quad(p(R, a0, -f), p(R, a1, -f), p(r, a1, -f), p(r, a0, -f), [0, 0, -1]);
        m.quad(p(R, a0, f), p(R, a1, f), p(R, a1, -f), p(R, a0, -f), rd);
        m.quad(p(r, a0, f), p(r, a1, f), p(r, a1, -f), p(r, a0, -f), [-rd[0], -rd[1], 0]);
      }
      m.put(col, o.mat ?? MAT.wall, NO, { x, y, z, ry: o.ry });
    },
    /** a flat disc facing +z, turned rx then ry */
    disc(r, x, y, z, col, o = {}) {
      const g = new CircleGeometry(r, o.seg ?? 10);
      if (o.rx) g.rotateX(o.rx);
      if (o.ry) g.rotateY(o.ry);
      g.translate(x, y, z);
      if (o.lit) P.glass(g, col, o.lit);
      else P.put(g, col, MAT.plain, null, NO);
    },
    /** a beam of glass (a spark, a glowing filament) from a to b */
    glowBeam(a, b, t, col, lit = 4) {
      const len = Math.hypot(...sub(b, a)), g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, (b[1] - a[1]) / len))));
      g.rotateY(Math.atan2(b[0] - a[0], b[2] - a[2]));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      P.glass(g, col, lit);
    },
    /** a glass cylinder (a jar of honey, a lamp chimney) */
    glassCyl(r, h, x, y, z, col, lit = 1, seg = 8) {
      const g = new CylinderGeometry(r, r, h, seg);
      g.translate(x, y, z);
      P.glass(g, col, lit);
    },
    /** a window on a wall whose outward normal is `yaw` (0: +z), centred at (x, y, z) on the wall's face */
    win(x, y, z, w, h, yaw, frame, glass, lit = 1, o = {}) {
      const nx = Math.sin(yaw), nz = Math.cos(yaw), tx = Math.cos(yaw), tz = -Math.sin(yaw);
      const at = (out, along = 0) => [x + nx * out + tx * along, z + nz * out + tz * along];
      let [px, pz] = at(0.25);
      P.box(w + 1.5, h + 1.5, 0.5, px, y, pz, frame, { ry: yaw, hull: false });
      if (o.arch) K.prism(archTop(w / 2 + 0.75, (w / 2 + 0.75) * 0.75), 0.5, px, y + h / 2 + 0.74, pz, frame, { ry: yaw });
      [px, pz] = at(0.55);
      P.pane(w, h, px, y, pz, yaw, glass, lit);
      if (o.cross) {
        [px, pz] = at(0.7);
        P.box(0.45, h, 0.3, px, y, pz, frame, { ry: yaw, hull: false });
        P.box(w, 0.45, 0.3, px, y + (o.cross === "high" ? h * 0.2 : 0), pz, frame, { ry: yaw, hull: false });
      }
      if (o.shutters != null) for (const s of [-1, 1]) {
        [px, pz] = at(0.5, s * (w * 0.75 + 0.95));
        P.box(w / 2 + 0.2, h + 0.6, 0.4, px, y, pz, o.shutters, { ry: yaw, hull: false });
      }
      if (o.sill != null) { [px, pz] = at(0.7); P.box(w + 2.2, 0.6, 1.4, px, y - h / 2 - 0.9, pz, o.sill, { ry: yaw, hull: false }); }
    },
    /** a round window (a porthole) of radius r on a wall facing yaw; o.seg 6 makes it a honeycomb */
    round(x, y, z, r, yaw, frame, glass, lit = 1, seg = 10) {
      const nx = Math.sin(yaw), nz = Math.cos(yaw);
      P.cyl(r + 0.8, r + 0.8, 0.6, x + nx * 0.3, y, z + nz * 0.3, frame, { rx: PI / 2, ry: yaw, seg, hull: false });
      K.disc(r, x + nx * 0.65, y, z + nz * 0.65, glass, { ry: yaw, lit, seg });
    },
    /** a door of width w and height h standing at y0 on a wall facing yaw; o.arch: round head */
    door(x, z, w, h, yaw, leaf, frame, o = {}) {
      const nx = Math.sin(yaw), nz = Math.cos(yaw), y0 = o.y0 ?? 0, top = o.arch ? h - w / 2 : h;
      P.box(w + 1.4, top + 0.7, 0.4, x + nx * 0.2, y0 + (top + 0.7) / 2, z + nz * 0.2, frame, { ry: yaw, hull: false });
      P.box(w, top, 0.5, x + nx * 0.45, y0 + top / 2, z + nz * 0.45, leaf, { ry: yaw, hull: false, mat: MAT.wood, uv: uvWall });
      if (o.arch) {
        K.prism(archTop(w / 2 + 0.7, w / 2 + 0.7), 0.4, x + nx * 0.2, y0 + top, z + nz * 0.2, frame, { ry: yaw });
        K.prism(archTop(w / 2, w / 2), 0.5, x + nx * 0.45, y0 + top, z + nz * 0.45, leaf, { ry: yaw });
      }
      if (o.knob != null) P.box(0.6, 0.6, 0.5, x + nx * 0.8 + Math.cos(yaw) * w * 0.3, y0 + Math.min(top, h) * 0.5, z + nz * 0.8 - Math.sin(yaw) * w * 0.3, o.knob, NO);
    },
    /** a gabled roof, the ridge along x: w × d of walls, eaves at y0, the ridge rh higher; ends: gable triangles */
    gableX({ w, d, y0, rh, x = 0, z = 0, col, ovr = 2, side = 2, th = 1.5, ends = null, mat = MAT.roof }) {
      const t = Math.atan2(rh, d / 2), run = d / 2 + ovr, drop = ovr * Math.tan(t), len = Math.hypot(run, rh + drop) + 0.4;
      for (const s of [1, -1]) {
        const cy = y0 + (rh - drop) / 2 + th / 2 * Math.cos(t), cz = z + s * run / 2 + s * th / 2 * Math.sin(t);
        P.box(w + 2 * side, th, len, x, cy, cz, col, { rx: s * t, mat, uv: uvRoof });
      }
      if (ends != null) for (const s of [-1, 1]) K.face([[x + s * w / 2, y0, z - d / 2], [x + s * w / 2, y0, z + d / 2], [x + s * w / 2, y0 + rh, z]], ends, [s, 0, 0]);
      return drop;
    },
    /** the same with the ridge along z (the gable toward the front) */
    gableZ({ w, d, y0, rh, x = 0, z = 0, col, ovr = 2, side = 2, th = 1.5, ends = null, mat = MAT.roof }) {
      const t = Math.atan2(rh, w / 2), run = w / 2 + ovr, drop = ovr * Math.tan(t), len = Math.hypot(run, rh + drop) + 0.4;
      for (const s of [1, -1]) {
        const cy = y0 + (rh - drop) / 2 + th / 2 * Math.cos(t), cx = x + s * run / 2 + s * th / 2 * Math.sin(t);
        P.box(len, th, d + 2 * side, cx, cy, z, col, { rz: -s * t, mat, uv: uvRoof });
      }
      if (ends != null) for (const s of [-1, 1]) K.face([[x - w / 2, y0, z + s * d / 2], [x + w / 2, y0, z + s * d / 2], [x, y0 + rh, z + s * d / 2]], ends, [0, 0, s]);
      return drop;
    },
    /** a barrel vault along x (w long, radius r, squashed ky) springing at y; ends: its half-moon walls */
    barrelX(w, r, ky, x, y, z, col, ends = null, seg = 12) {
      const g = new CylinderGeometry(r, r, w, seg, 1, true, 0, PI);
      g.rotateZ(PI / 2);
      g.scale(1, ky, 1);
      g.translate(x, y, z);
      P.put(g, col, MAT.roof, uvRoof, {});
      if (ends != null) for (const s of [-1, 1]) {
        const e = new CircleGeometry(r, seg, 0, PI);
        e.rotateY(s * PI / 2);
        e.scale(1, ky, 1);
        e.translate(x + s * w / 2, y, z);
        P.put(e, ends, MAT.wall, uvWall, NO);
      }
    },
    /** a rib over a barrel vault, at x */
    ribX(r, ky, x, y, z, col, t = 0.45) {
      const g = new TorusGeometry(r, t, 3, 10, PI);
      g.rotateY(PI / 2);
      g.scale(1, ky, 1);
      g.translate(x, y, z);
      P.put(g, col, MAT.plain, null, NO);
    },
    /** a flat gear facing +z (o.ry turns it), n square teeth, radius r to their tips, t thick */
    gear(r, n, t, x, y, z, col, o = {}) {
      const root = r * 0.8, pts = [];
      for (let k = 0; k < n; k++) {
        const a0 = k * TAU / n, s = TAU / n;
        pts.push([root, a0], [r, a0 + s * 0.12], [r, a0 + s * 0.42], [root, a0 + s * 0.54]);
      }
      K.prism(pts.map(([rr, a]) => [Math.cos(a) * rr, Math.sin(a) * rr]), t, x, y, z, col, { fan: true, ry: o.ry });
      if (o.hub != null) P.cyl(r * 0.24, r * 0.24, t + 0.6, x, y, z, o.hub, { rx: PI / 2, ry: o.ry ?? 0, seg: 8, hull: false });
    },
    /** a flattened spot lying on the dome of radii (Rx, H, Rz) at (cx, cy, cz): azimuth a (0 = +z), elevation e */
    spot(cx, cy, cz, Rx, H, Rz, a, e, r, col) {
      const ce = Math.cos(e), se = Math.sin(e), sink = 1 - r * r / (2 * Rx * Rx);
      const x = cx + Rx * ce * Math.sin(a) * sink, y = cy + H * se * sink, z = cz + Rz * ce * Math.cos(a) * sink;
      K.orb(r, r * 0.3, r, x, y, z, col, { rx: Math.atan2(ce / Rx, se / H), ry: a, seg: 5, rows: 2, hull: false });
    },
    /** a toadstool cap: its rim at y, radius R (Rz along z), H tall, the gills under it down to the stem, dots */
    cap(x, y, z, R, H, o = {}) {
      const Rz = o.Rz ?? R, seg = o.seg ?? 12, gh = o.gillH ?? H * 0.3, sr = o.stemR ?? R * 0.3;
      K.orb(R, H, Rz, x, y, z, K.sn(o.cap ?? K.roof), { dome: true, seg, rows: o.rows ?? 4 });
      if (Rz === R) P.cyl(R * 0.97, sr, gh, x, y - gh / 2, z, o.gill ?? mix(K.wall, 0x8c535c, 0.3), { seg, hull: false });
      else K.ecyl(R * 0.97, sr, gh, x, y - gh / 2, z, o.gill ?? mix(K.wall, 0x8c535c, 0.3), Rz / R, { seg, hull: false });
      const n = o.spots ?? 5;
      for (let k = 0; k < n; k++) {
        const a = (o.phase ?? 0.6) + k * 2.39996, e = 0.3 + ((k * 3) % 5) * 0.13;
        K.spot(x, y, z, R, H, Rz, a, e, (o.spotR ?? R * 0.16) * (k % 3 === 1 ? 0.78 : 1), o.dot ?? K.accent);
      }
    },
    /** a giant book lying flat: w wide (x), d deep (z, the spine at +z), h thick, turned ry, standing on y */
    book(x, y, z, w, h, d, ry, jacket, o = {}) {
      const c = Math.cos(ry), s = Math.sin(ry);
      const b = (bw, bh, bd, lx, ly, lz, col) => P.box(bw, bh, bd, x + c * lx + s * lz, y + ly, z - s * lx + c * lz, col, { ry, hull: false });
      b(w - 0.9, h - 1.1, d - 1.0, 0, h / 2, -0.15, o.pages ?? 0xeee0c0);
      for (const cy of [0.3, h - 0.3]) b(w, 0.6, d, 0, cy, 0, jacket);
      b(w - 0.1, h, 1.0, 0, h / 2, d / 2 - 0.5, jacket);
      if (o.band != null) b(w * 0.3, h * 0.36, 0.3, 0, h / 2, d / 2 + 0.05, o.band);
    },
    /** an open book lying on y, its spine along z, turned ry */
    openBook(x, y, z, w, d, ry, cover, page) {
      const c = Math.cos(ry), s = Math.sin(ry);
      P.box(w + 0.6, 0.5, d + 0.6, x, y + 0.25, z, cover, { ry, hull: false });
      for (const k of [-1, 1]) P.box(w / 2, 0.7, d, x + c * k * w / 4, y + 0.85, z - s * k * w / 4, page, { rz: -k * 0.14, ry, hull: false });
    },
    /** a little toadstool: a stem h tall, a cap of radius r and a dot, standing at y */
    shroom(x, z, h, r, y = 0, o = {}) {
      P.cyl(r * 0.32, r * 0.42, h, x, y + h / 2, z, o.stem ?? K.wall, { seg: 6, hull: false });
      K.orb(r, r * 0.7, r, x, y + h, z, K.sn(o.cap ?? K.roof), { dome: true, seg: 7, rows: 2, hull: false });
      K.orb(r * 0.3, r * 0.12, r * 0.3, x + r * 0.2, y + h + r * 0.66, z + r * 0.1, o.dot ?? K.accent, { seg: 4, rows: 2, hull: false });
    },
    /** a beam from a running on `ext` past b (crossed barge boards, branches) */
    reach(a, b, ext, t, col, hull = false) {
      const d = sub(b, a), l = Math.hypot(...d);
      P.beam(a, [b[0] + d[0] / l * ext, b[1] + d[1] / l * ext, b[2] + d[2] / l * ext], t, col, hull);
    },
  };
  return K;
}

// ================================================================ 北欧木屋 nordic
// Boards in the palette's strong wall colour with white trim (pal.trim), dark shingle roofs (pal.roof),
// doors in the accent colour; turf, logs, granite.

const NC = {
  turf: 0x6f8f45, log: 0x9a7552, logD: 0x6e5238, tar: 0x3b312b, granite: 0x9c9a94, graniteL: 0xbab8b1, iron: 0x2f3338,
  gilt: 0xc9a24a, warm: 0xffd9a0, pane: 0xa4c6c8, water: 0x7fbfd0, dark: 0x2a2224, rope: 0xcfb38a, steel: 0x9aa3b4,
  plank: 0xd8b07a, fleece: 0xe9e3d6, rune: 0xb8433a, wire: 0x3e4554,
};
const board = (o = {}) => ({ mat: MAT.wood, uv: uvBoard, ...o });

/** crossed white barge boards over a gable whose ridge runs along x, at the end x = xe */
function bargeX(K, xe, zc, half, yEave, yRidge, col, ext = 3.2) {
  for (const s of [-1, 1]) K.reach([xe, yEave, zc + s * half], [xe, yRidge, zc], ext, 1.1, col);
}
/** the same for a ridge along z, at the end z = ze */
function bargeZ(K, ze, xc, half, yEave, yRidge, col, ext = 3.2) {
  for (const s of [-1, 1]) K.reach([xc + s * half, yEave, ze], [xc, yRidge, ze], ext, 1.1, col);
}

const nordic = {
  /** 造船棚: a boathouse (naust) with its doors folded back, a clinker boat half planked on the stocks under sheer legs */
  yard(P, K) {
    const { wall, roof, trim, accent } = K, inner = mix(wall, 0x000000, 0.55), zc = -25.5;
    P.box(30, 1.4, 24, -12, 0.7, zc, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.box(28, 15, 1.4, -12, 8.9, -35.8, wall, board({ lines: true }));
    for (const x of [-25.3, 1.3]) P.box(1.4, 15, 20.6, x, 8.9, zc, wall, board({ lines: true }));
    for (const x of [-22.5, -1.5]) P.box(7, 15, 1.4, x, 8.9, -15.2, wall, board());
    P.box(14, 2.2, 1.4, -12, 15.3, -15.2, wall, board({ hull: false }));
    for (const z of [-14.5, -36.5]) K.face([[-26, 16.4, z], [2, 16.4, z], [-12, 30, z]], wall, [0, 0, z > zc ? 1 : -1]);
    K.gableZ({ w: 28, d: 22, y0: 16.4, rh: 13.6, x: -12, z: zc, col: K.sn(roof), ovr: 2, side: 1.5 });
    bargeZ(K, -13.3, -12, 15.9, 15.5, 31.2, trim, 3.4);
    for (const x of [-25.6, 1.6]) for (const z of [-14.8, -36.2]) P.box(1.1, 15, 1.1, x, 8.9, z, trim, NO);
    // the doorway: a dark inside, the two leaves folded back against the front, a lamp over the bench
    P.box(25.4, 0.3, 20.2, -12, 1.55, zc, 0x4a3a2e, NO);
    P.box(25.4, 13.6, 0.3, -12, 8.4, -34.9, inner, NO);
    for (const x of [-22.5, -1.5]) {
      P.box(6.8, 12.6, 0.6, x, 7.8, -14.2, accent, { mat: MAT.wood, uv: uvBoard, hull: false });
      P.beam([x - 2.8, 3.2, -13.8], [x + 2.8, 12.4, -13.8], 0.7, trim, false);
    }
    P.box(14, 1.2, 4, -12, 7.6, -31.6, NC.plank, { mat: MAT.wood, uv: uvWall, hull: false });
    for (const x of [-18, -6]) P.box(1, 7, 3, x, 3.5, -31.6, NC.logD, NO);
    P.box(8, 0.5, 2.2, -13, 8.5, -31.4, NC.steel, { ry: 0.25, hull: false });
    for (const [x, h, c] of [[-17, 4, NC.steel], [-14.5, 3, NC.logD], [-9, 5, NC.steel], [-6.5, 3.4, NC.logD]]) P.box(1, h, 0.5, x, 11.5 + h / 2, -34.6, c, NO);
    P.glow(1.4, 2, 1.4, -12, 13.6, -27, 0xffc477, 4);
    K.win(-12, 21.6, -14.5, 4.2, 3.6, 0, trim, NC.warm, 1, { cross: true });
    for (const z of [-20.5, -30.5]) K.win(2, 10, z, 3.8, 4, PI / 2, trim, NC.pane, 1, { cross: true });
    // a pile of logs along the far side
    for (const [x, y] of [[-30.4, 1.4], [-27.6, 1.4], [-29, 3.9]]) P.cyl(1.4, 1.4, 16, x, y, zc, NC.log, { rx: PI / 2, seg: 7, mat: MAT.bark, uv: uvWall });
    if (K.snow) P.box(4.6, 0.6, 15, -29, 5.3, zc, SNOW, NO);
    // the boat on its stocks: a keel, stem and stern, ribs, two strakes a side
    const bx = 27.5, mid = -19.5, half = (z) => 6 * Math.sqrt(Math.max(0, 1 - ((z - mid) / 14) ** 2));
    for (const z of [-29, -20, -11]) P.box(9, 2.2, 2.4, bx, 1.1, z, NC.logD, { mat: MAT.wood, uv: uvWall, hull: false });
    P.box(1.6, 1.6, 26, bx, 3, mid, NC.logD, { mat: MAT.wood, uv: uvWall });
    P.beam([bx, 2.4, -6.8], [bx, 13.5, -3.8], 1.5, NC.logD);
    P.beam([bx, 2.4, -32.2], [bx, 12.5, -35.4], 1.5, NC.logD);
    for (const z of [-28, -23.5, -19, -14.5, -10]) {
      const w = half(z);
      for (const s of [-1, 1]) {
        P.beam([bx + s * 0.6, 3.4, z], [bx + s * w * 0.86, 5.8, z], 0.9, NC.log, false);
        P.beam([bx + s * w * 0.86, 5.8, z], [bx + s * w, 12, z], 0.9, NC.log, false);
      }
    }
    for (const s of [-1, 1]) {
      P.box(0.7, 2.4, 17, bx + s * 4.3, 5.3, mid, NC.plank, { rz: -s * 0.95, mat: MAT.wood, uv: uvWall, hull: false });
      P.box(0.7, 2.4, 15, bx + s * 5.6, 7.6, mid, mix(NC.plank, NC.log, 0.3), { rz: -s * 0.25, mat: MAT.wood, uv: uvWall, hull: false });
    }
    // sheer legs over it, a plank slung from the block, the back stay
    const apex = [bx, 50, -21];
    for (const s of [-1, 1]) P.beam([bx + s * 9, 0, -20], apex, 1.5, NC.logD);
    P.beam(apex, [bx + 3, 0, -36.6], 0.35, NC.rope, false);
    P.box(1.6, 2.2, 1.6, bx, 48.4, -21, NC.iron, NO);
    P.beam([bx, 47.4, -21], [bx, 23.4, -21], 0.35, NC.rope, false);
    for (const s of [-1, 1]) P.beam([bx, 23.6, -21], [bx, 21.6, -21 + s * 5], 0.3, NC.rope, false);
    P.box(2, 1.2, 14, bx, 21, -21, NC.plank, { mat: MAT.wood, uv: uvWall, hull: false });
    // spare planks behind, a tar pot
    for (let k = 0; k < 3; k++) for (const x of [35.6, 38.2]) P.box(2.4, 1.1, 10, x, 0.55 + k * 1.15, -31, (k + (x > 37 ? 1 : 0)) % 2 ? NC.plank : NC.log, { mat: MAT.wood, uv: uvWall, hull: false });
    if (K.snow) P.box(5.4, 0.5, 9.6, 36.9, 3.7, -31, SNOW, NO);
    P.cyl(1.3, 1.1, 2.2, 20.5, 1.1, -8, NC.tar, { seg: 7, hull: false });
  },

  /** 锯木水磨: a sawmill — a two-storey mill house, the waterwheel fed by a flume, a frame saw in the open bay */
  engine(P, K) {
    const { wall, roof, trim, accent } = K, zc = -30;
    P.box(35, 2, 26, -3.5, 1, zc, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.box(30, 22, 22, -5, 13, zc, wall, board({ lines: true }));
    for (const x of [-20, 10]) for (const z of [-19, -41]) P.box(1.2, 22, 1.2, x, 13, z, trim, NO);
    P.box(30.6, 0.9, 22.6, -5, 13.2, zc, trim, NO);
    K.gableX({ w: 30, d: 22, y0: 24, rh: 13, x: -5, z: zc, col: K.sn(roof), ovr: 2.2, side: 1.8, ends: wall });
    for (const xe of [-21.9, 11.9]) bargeX(K, xe, zc, 13.2, 23.2, 38.2, trim);
    K.door(-12, -19, 6, 10.4, 0, accent, trim, { y0: 2, knob: NC.gilt });
    for (const x of [-2.5, 4.5]) K.win(x, 8.4, -19, 4.2, 4.4, 0, trim, NC.pane, 1, { cross: true });
    for (const x of [-12, -2.5, 4.5]) K.win(x, 18.6, -19, 4, 3.8, 0, trim, NC.warm, 1);
    K.win(-5, 29.6, -19, 3.4, 3.4, 0, trim, NC.pane, 0);
    // the stone chimney through the roof
    P.box(4, 22, 4, -14, 31, -36, NC.graniteL, { mat: MAT.stone, uv: uvWall });
    P.box(5, 1, 5, -14, 42.5, -36, NC.granite, NO);
    P.smoke(-14, 43.4, -36);
    // the log store under a lean-to at the back; in front of it, in the open, the frame saw with its
    // blade in a log on the carriage, a crank up to the wheel shaft
    for (const z of [-29.5, -39.5]) P.box(1.6, 15, 1.6, 21.5, 9.5, z, NC.logD, { mat: MAT.wood, uv: uvWall });
    const lt = Math.atan2(4, 13.5);
    P.box(Math.hypot(13.5, 4) + 0.6, 1.2, 13, 16.75, 18.8, -35, K.sn(roof), { rz: -lt, mat: MAT.roof, uv: uvRoof });
    for (const [x, y] of [[14.6, 3.6], [17.8, 3.6], [21, 3.6], [16.2, 6.6], [19.4, 6.6]]) P.cyl(1.6, 1.6, 9, x, y, -35, NC.log, { rx: PI / 2, seg: 7, mat: MAT.bark, uv: uvWall, hull: false });
    const sz = -23;
    for (const x of [13.2, 19.8]) P.box(1.4, 17, 1.4, x, 10.5, sz, NC.logD, { mat: MAT.wood, uv: uvWall });
    for (const y of [4.4, 18.4]) P.box(8, 1.4, 1.6, 16.5, y, sz, NC.log, NO);
    P.box(5.2, 1, 1, 16.5, 13.6, sz, NC.log, NO);
    P.box(0.35, 9, 3, 16.5, 9.6, sz, NC.steel, NO);
    P.box(4, 1, 19, 16.5, 2.5, -23.5, NC.logD, NO);
    P.cyl(2.2, 2.2, 16, 16.5, 5.2, -25, NC.log, { rx: PI / 2, seg: 8, mat: MAT.bark, uv: uvWall });
    P.beam([16.5, 18.4, sz], [11, 21.6, sz], 0.9, NC.logD, false);
    P.box(1.6, 2.4, 2.4, 10.8, 21.6, sz, NC.iron, NO);
    K.orb(3, 0.9, 2.4, 16.5, 2, -16.2, 0xe3c493, { seg: 6, rows: 3, hull: false });
    // the waterwheel on the far side, its flume on a trestle from behind, the tailrace
    const wx = -22.6, wy = 12.5, R = 10;
    for (let i = 0; i < 10; i++) {
      const a0 = i * TAU / 10, a1 = (i + 1) * TAU / 10, am = a0 + TAU / 20;
      P.beam([wx, wy + Math.cos(a0) * R, zc + Math.sin(a0) * R], [wx, wy + Math.cos(a1) * R, zc + Math.sin(a1) * R], 1.3, NC.logD, false);
      P.box(2.8, 3, 0.9, wx, wy + Math.cos(am) * (R - 1.3), zc + Math.sin(am) * (R - 1.3), NC.log, { rx: am, hull: false });
    }
    for (let i = 0; i < 3; i++) P.box(1.2, 2 * R, 1.2, wx, wy, zc, NC.logD, { rx: i * PI / 3, hull: false });
    P.cyl(1.4, 1.4, 4.4, wx + 1.4, wy, zc, NC.iron, { rz: PI / 2, seg: 8, hull: false });
    P.box(3.6, 0.8, 12.5, wx, 23.8, -38.25, NC.log, { mat: MAT.wood, uv: uvWall, hull: false });
    for (const s of [-1, 1]) P.box(0.6, 1.8, 12.5, wx + s * 1.7, 24.9, -38.25, NC.logD, NO);
    P.box(2.6, 0.4, 12.5, wx, 24.4, -38.25, NC.water, NO);
    P.box(2.6, 3.2, 0.6, wx, 22.9, -31.8, NC.water, NO);
    P.beam([wx, 0, -44], [wx, 23.4, -43.6], 1.3, NC.logD);
    P.beam([wx + 1.8, 0, -44.2], [wx, 16, -43.8], 0.9, NC.logD, false);
    P.box(4, 0.5, 15, wx, 0.3, zc, NC.water, NO);
    // sawn boards stacked by the door
    for (let k = 0; k < 3; k++) P.box(9, 0.9, 2.4, -18.5, 0.45 + k * 0.95, -15.2 + (k % 2) * 0.3, k % 2 ? NC.plank : NC.log, { mat: MAT.wood, uv: uvWall, hull: false });
    for (let k = 0; k < 2; k++) P.box(9, 0.9, 2.4, -18.5, 0.45 + k * 0.95, -12.4, k % 2 ? NC.log : NC.plank, { mat: MAT.wood, uv: uvWall, hull: false });
  },

  /** 书阁: a loft storehouse turned library — the upper storey overhangs, lit for reading; giant books, a runestone */
  library(P, K) {
    const { wall, roof, trim, accent } = K, zc = -31, lower = mix(wall, 0x000000, 0.12);
    P.box(31, 2, 21, 0, 1, zc, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.box(28, 13, 18, 0, 8.5, zc, lower, board({ lines: true }));
    P.box(33, 12, 23, 0, 21, zc, wall, board({ lines: true }));
    P.box(33.6, 1, 23.6, 0, 15.3, zc, trim, NO);
    for (const x of [-16.2, 16.2]) for (const z of [-19.8, -42.2]) P.box(1.1, 12, 1.1, x, 21, z, trim, NO);
    for (const x of [-12, 0, 12]) P.beam([x, 10.5, -22], [x, 14.9, -19.9], 1.1, NC.logD, false);
    K.gableX({ w: 33, d: 23, y0: 27, rh: 13, x: 0, z: zc, col: K.sn(roof), ovr: 2, side: 1.8, ends: wall });
    for (const xe of [-18.5, 18.5]) bargeX(K, xe, zc, 13.5, 26.2, 41.2, trim);
    // the door with its step, windows below, the reading room above, an open-book sign
    K.door(0, -22, 6, 10, 0, accent, trim, { y0: 2, knob: NC.gilt });
    for (const x of [-8.5, 8.5]) K.win(x, 8.4, -22, 4, 4.4, 0, trim, NC.warm, 1, { cross: true });
    for (const x of [-10, 10]) K.win(x, 21, -19.5, 5, 5, 0, trim, NC.warm, 1, { cross: true });
    for (const s of [-1, 1]) K.win(s * 16.5, 21, zc, 4.4, 4.6, s * PI / 2, trim, NC.warm, 1, { cross: true });
    P.box(8, 5.4, 0.5, 0, 21.4, -19.2, trim, NO);
    for (const s of [-1, 1]) P.box(3.4, 4.2, 0.3, s * 1.8, 21.4, -18.85, 0xf6efe0, { rz: s * 0.12, hull: false });
    P.box(0.45, 4.6, 0.35, 0, 21.4, -18.75, accent, NO);
    P.box(3.6, 14, 3.6, 8, 37, -36, NC.graniteL, { mat: MAT.stone, uv: uvWall });
    P.box(4.4, 0.9, 4.4, 8, 44.4, -36, NC.granite, NO);
    P.smoke(8, 45.2, -36);
    // a stack of giant books on the right, one lying open on top
    const jackets = [accent, mix(wall, 0x000000, 0.08), 0x55724f, mix(roof, 0xffffff, 0.25)];
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const w = 16 - i * 0.9, d = 11.5 - i * 0.5, h = 4.4 + (i % 2) * 0.6;
      K.book(29.5, y, -23, w, h, d, [0.08, -0.12, 0.18, -0.05][i], jackets[i], { band: NC.gilt });
      y += h;
    }
    K.openBook(29.5, y, -23, 10, 8.4, 0.1, NC.logD, K.snow ? SNOW : 0xf6efe0);
    // a runestone with its serpent band at the corner of the path
    const rx = -18.6, rz = -16.5;
    K.prism([[-2.6, 0], [2.6, 0], [2.9, 6.5], [2.1, 11.2], [0.2, 13.6], [-2, 12.4], [-2.9, 6.2]], 2.4, rx, 0, rz, NC.graniteL, { mat: MAT.stone, hull: undefined });
    K.ring(2.2, 0.28, rx, 7, rz + 1.25, NC.rune, { arc: PI * 1.7, rx: 0, ry: 0, seg: 12, tube: 3 });
    for (const [dx, dy, a] of [[-0.6, 7.6, 0.3], [0.5, 6.6, -0.4], [0, 8.6, 0]]) P.box(0.3, 1.3, 0.3, rx + dx, dy, rz + 1.3, NC.rune, { rz: a, hull: false });
    // sheepskins where the readers sit
    P.near(() => { for (const x of [-11, 11]) K.orb(5.2, 0.9, 4.2, x, 0, -0.5, NC.fleece, { dome: true, seg: 8, rows: 2, hull: false }); });
  },

  /** 观星塔: an octagonal board tower, a shingled cupola with a slit, the telescope out through it, a star vane */
  observatory(P, K) {
    const { wall, roof, trim, accent } = K, cz = -30, o8 = { seg: 8, ry: PI / 8 };
    P.cyl(15, 16, 3, 0, 1.5, cz, NC.granite, { ...o8, mat: MAT.stone, uv: uvWall });
    P.cyl(12.4, 13.4, 24, 0, 15, cz, wall, { ...o8, mat: MAT.wood, uv: uvBoard, lines: true });
    for (let k = 0; k < 8; k++) {
      const a = PI / 8 + k * PI / 4, s = Math.sin(a), c = Math.cos(a);
      P.beam([13.5 * s, 3, cz + 13.5 * c], [12.5 * s, 27, cz + 12.5 * c], 1.1, trim, false);
    }
    P.cyl(14.6, 14.6, 1.6, 0, 27.6, cz, trim, { ...o8, hull: false });
    P.cyl(9.2, 14.2, 7, 0, 31.9, cz, K.sn(roof), { ...o8, mat: MAT.roof, uv: uvRoof });
    P.cyl(0.6, 9.2, 11, 0, 40.9, cz, K.sn(roof), { ...o8, mat: MAT.roof, uv: uvRoof });
    // the slit down the front of the cupola, the telescope out through it
    const ap = Math.cos(PI / 8);
    for (const [y0, r0, y1, r1] of [[28.4, 14.2, 35.4, 9.2], [35.4, 9.2, 43.2, 3.6]]) {
      const a0 = r0 * ap, a1 = r1 * ap, len = Math.hypot(y1 - y0, a0 - a1);
      P.box(3.4, len, 0.5, 0, (y0 + y1) / 2, cz + (a0 + a1) / 2 + 0.3, 0x2a2a33, { rx: Math.atan2(-(a0 - a1), y1 - y0), hull: false });
    }
    const tilt = 0.62, dir = [0, Math.cos(tilt), Math.sin(tilt)], from = [0, 33, cz + 2];
    const at = (t) => [from[0], from[1] + dir[1] * t, from[2] + dir[2] * t];
    P.cyl(2.3, 1.7, 18, ...at(9), NC.gilt, { rx: tilt, seg: 8 });
    P.cyl(2.7, 2.7, 1.3, ...at(17.4), NC.logD, { rx: tilt, seg: 8, hull: false });
    P.cyl(2.2, 2.2, 0.3, ...at(18.1), 0x9fd0e0, { rx: tilt, seg: 8, hull: false });
    // a door, tall windows, a gilt ball and a star on the top
    K.door(0, cz + 12.3, 5, 10, 0, accent, trim, { y0: 3, knob: NC.gilt });
    for (const a of [PI / 4, -PI / 4, PI / 2, -PI / 2]) K.win(Math.sin(a) * 11.85, 18, cz + Math.cos(a) * 11.85, 2.4, 5.4, a, trim, NC.warm, 1);
    K.win(0, 20.5, cz + 11.75, 2.6, 4, 0, trim, NC.warm, 1);
    K.orb(1, 1, 1, 0, 46.8, cz, NC.gilt, { seg: 6, rows: 3, hull: false });
    P.cyl(0.3, 0.3, 4, 0, 49.4, cz, NC.iron, { seg: 4, hull: false });
    P.star(2.2, 0, 52.4, cz, accent);
  },

  /** 电报屋: a turf-roofed telegraph hut, a timber mast with yards and wires, a signal fire in its basket on top */
  radioHut(P, K) {
    const { wall, trim, accent } = K, hz = -25.4;
    P.box(28, 1.2, 18, -4, 0.6, hz, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.box(26, 15, 16, -4, 8.7, hz, wall, board({ lines: true }));
    for (const x of [-17, 9]) for (const z of [hz + 8, hz - 8]) P.box(1.1, 15, 1.1, x, 8.7, z, trim, NO);
    K.gableX({ w: 26, d: 16, y0: 16.2, rh: 9, x: -4, z: hz, col: K.sn(NC.turf), ovr: 1.8, side: 1.6, ends: wall, mat: MAT.plain });
    for (const xe of [-18.8, 10.8]) bargeX(K, xe, hz, 9.8, 15.2, 26.3, trim, 2.4);
    K.door(4, hz + 8, 5, 10.4, 0, accent, trim, { y0: 1.2, knob: NC.gilt });
    K.win(-9.5, 9.6, hz + 8, 5.4, 4.6, 0, trim, NC.warm, 1, { cross: true, sill: trim });
    K.win(-17, 9.6, hz, 4, 4, -PI / 2, trim, NC.warm, 1, { cross: true });
    P.cyl(0.8, 0.8, 8, -11, 24, hz - 3.5, NC.iron, { seg: 6, hull: false });
    P.cyl(1.4, 0.8, 1, -11, 28.5, hz - 3.5, NC.iron, { seg: 6, hull: false });
    P.smoke(-11, 29.3, hz - 3.5);
    // the wire post on the gable end
    P.box(0.8, 11, 0.8, -17.9, 21.7, hz, NC.logD, NO);
    P.box(0.7, 0.7, 13, -17.9, 26.4, hz, NC.logD, NO);
    // the mast: a tapering pole, two yards, the wires down to the hut, guys to three stakes
    const mx = 22;
    P.box(5, 2, 5, mx, 1, hz, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.cyl(0.85, 1.7, 108, mx, 56, hz, NC.log, { seg: 6, mat: MAT.wood, uv: uvWall });
    P.beam([mx, 74, hz - 8], [mx, 74, hz + 8], 1, NC.logD);
    P.beam([mx, 96, hz - 5], [mx, 96, hz + 5], 0.8, NC.logD, false);
    for (const s of [-1, 1]) {
      P.beam([mx, 74, hz + s * 8], [-17.9, 26.4, hz + s * 6], 0.35, NC.wire, false);
      P.beam([mx, 74, hz + s * 8], [mx, 96, hz + s * 5], 0.3, NC.wire, false);
    }
    for (const [x, z] of [[31, -17.6], [31, -34.4], [13, -35]]) {
      P.beam([mx, 62, hz], [x, 0.5, z], 0.3, NC.rope, false);
      P.box(0.8, 1.4, 0.8, x, 0.7, z, NC.logD, NO);
    }
    P.box(0.3, 2.6, 6.6, mx, 103.6, hz + 3.7, accent, NO);
    P.cyl(2.4, 1.4, 2.6, mx, 111.3, hz, NC.iron, { seg: 6, hull: false });
    P.glow(2.2, 2.8, 2.2, mx, 113.8, hz, 0xffa548, 3);
  },

  /** 长屋: a longhouse — a steep shingle roof, crossed dragon heads, round shields along the wall, banners */
  guild(P, K) {
    const { wall, roof, trim, accent } = K, gz = -31;
    P.box(50, 1.2, 24, 0, 0.6, gz, NC.granite, { mat: MAT.stone, uv: uvWall });
    P.box(46, 11, 20, 0, 6.7, gz, wall, board({ lines: true }));
    for (const x of [-23, -15.5, -8, 8, 15.5, 23]) P.box(1.3, 11, 1.3, x, 6.7, -20.9, NC.logD, NO);
    const rh = 20, drop = K.gableX({ w: 46, d: 20, y0: 12.2, rh, x: 0, z: gz, col: K.sn(roof), ovr: 1.6, side: 2.4, ends: wall });
    // dragon heads on the crossed barge boards at both ends
    for (const s of [-1, 1]) {
      const xe = s * 25.6;
      for (const t of [-1, 1]) {
        const a = [xe, 12.2 - drop + 1.4, gz + t * 11.6], b = [xe, 12.2 + rh + 1.4, gz], d = sub(b, a), l = Math.hypot(...d);
        const end = [b[0], b[1] + d[1] / l * 4, b[2] + d[2] / l * 4];
        P.beam(a, end, 1.2, NC.logD, false);
        P.beam(end, [xe + s * 1.6, end[1] - 1.2, end[2] - t * 2.2], 1.3, NC.logD, false);
      }
    }
    P.box(4, 2, 3, 0, 32.6, gz, K.sn(roof), NO);
    P.smoke(0, 33.8, gz);
    // the porch over the door, lanterns, the door in the accent colour
    for (const x of [-4.2, 4.2]) P.box(1.2, 9.5, 1.2, x, 5.95, -16.8, trim, NO);
    K.gableZ({ w: 9.6, d: 5.6, y0: 10.7, rh: 4.2, x: 0, z: -18.6, col: K.sn(roof), ovr: 1, side: 0.8, ends: wall });
    K.door(0, -21, 6, 9, 0, accent, trim, { y0: 1.2, knob: NC.gilt });
    for (const x of [-4.2, 4.2]) P.glow(1.2, 1.8, 1.2, x, 8.6, -15.9, NC.warm, 1);
    // round shields between the posts
    const shields = [[-19.25, accent], [-11.75, trim], [11.75, mix(accent, NC.rune, 0.6)], [19.25, trim]];
    for (const [i, [x, c]] of shields.entries()) {
      P.cyl(2.7, 2.7, 0.6, x, 6, -20.55, c, { rx: PI / 2, seg: 10, hull: false });
      P.box(5.2, 0.8, 0.3, x, 6, -20.2, shields[(i + 1) % 4][1], { rz: 0.7, hull: false });
      K.orb(0.8, 0.8, 0.5, x, 6, -20.1, NC.iron, { seg: 6, rows: 3, hull: false });
    }
    // windows in the gables, a rune board by the door
    for (const s of [-1, 1]) K.win(s * 23, 16.2, gz, 3.4, 3, s * PI / 2, trim, NC.warm, 1);
    P.box(4.4, 5, 0.5, 6.4, 6, -20.5, NC.log, NO);
    for (const [x, y, c] of [[5.4, 7, 0xfff4d6], [7.2, 6.4, 0xffe07a], [6, 4.6, 0xfff4d6]]) P.box(1.6, 1.8, 0.3, x, y, -20.15, c, NO);
    // banners on poles at the front corners
    for (const s of [-1, 1]) {
      const x = s * 24.5;
      P.cyl(0.5, 0.6, 24, x, 12, -18, NC.logD, { seg: 5, hull: false });
      P.beam([x, 22.6, -18], [x, 22.6, -12.9], 0.5, NC.logD, false);
      P.box(0.35, 10, 4.4, x, 17.4, -15.4, accent, NO);
      for (const ss of [-1, 1]) K.face([[x + ss * 0.2, 12.4, -17.6], [x + ss * 0.2, 12.4, -13.2], [x + ss * 0.2, 10.4, -15.4]], accent, [ss, 0, 0]);
      for (const ss of [-1, 1]) P.box(0.3, 2.2, 2.2, x + ss * 0.2, 18.4, -15.4, trim, { rx: PI / 4, hull: false });
    }
  },
};

// ================================================================ 地中海 mediterranean
// Lime-white walls (pal.wall), blue domes and vaults (pal.roof), shutters and doors (pal.trim), the
// accent for awnings and flags; terracotta, sand limestone, olives, lemons, bougainvillea.

const MC = {
  stone: 0xe2d2b4, stoneD: 0xc9b48f, stoneL: 0xd8cfbf, clay: 0xbf6a40, clayL: 0xd88a5e, iron: 0x33383e, timber: 0x8a664b,
  timberD: 0x6a4c36, rope: 0xa58c66, leaf: 0x5e8a45, oliveD: 0x55623f, bloom: 0xd8478a, lemon: 0xf0cf47, gold: 0xe3b74e,
  glass: 0x95c0c7, lamp: 0xf6d48a, shade: 0x4d4340, wicker: 0xc9a066, paste: 0x6b6a3a, fire: 0xff8a3a, red: 0xe8473c,
  yellow: 0xf2c94c, cream: 0xf6efe0,
};
function flatRoof(P, K, w, d, x, y, z) {
  P.box(w + 0.8, 1.2, d + 0.8, x, y + 0.6, z, K.wall, { mat: MAT.wall, uv: uvWall, hull: false });
  if (K.snow) P.box(w, 0.4, d, x, y + 1.35, z, SNOW, NO);
}
function amphora(P, K, x, y, z, h = 7) {
  K.orb(h * 0.3, h * 0.38, h * 0.3, x, y + h * 0.4, z, MC.clay, { seg: 7, rows: 4, hull: false });
  P.cyl(h * 0.1, h * 0.14, h * 0.3, x, y + h * 0.82, z, MC.clayL, { seg: 5, hull: false });
}
function bougainvillea(P, K, x, z, h = 20) {
  P.beam([x, 0, z], [x + 0.6, h * 0.55, z], 0.8, 0x6c7752, false);
  P.beam([x + 0.6, h * 0.55, z], [x + 0.2, h, z], 0.7, 0x6c7752, false);
  for (const [t, r] of [[0.4, 2.4], [0.7, 2.8], [0.97, 2.2]]) K.orb(r, r * 0.9, r * 0.8, x + 0.4, h * t, z, MC.bloom, { seg: 5, rows: 3, hull: false });
}

const mediterranean = {
  /** 陶坊: a pottery — the whitewashed workshop under a vine pergola, a potter's wheel, a beehive kiln and its stack, racks of pots */
  yard(P, K) {
    const { wall: white, roof: dome, trim } = K, zc = -29;
    P.box(26, 1, 18, -18, 0.5, zc, MC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(24, 15, 16, -18, 8.5, zc, white, { mat: MAT.wall, uv: uvWall, lines: true });
    flatRoof(P, K, 24, 16, -18, 16, zc);
    P.box(12, 10, 10, -24, 22.2, -32, white, { mat: MAT.wall, uv: uvWall });
    flatRoof(P, K, 12, 10, -24, 27.2, -32);
    P.cyl(3.6, 3.6, 1.4, -24, 29.1, -32, white, { seg: 10, hull: false });
    K.orb(3.9, 3.8, 3.9, -24, 29.8, -32, K.sn(dome), { dome: true, seg: 10, rows: 3 });
    // the workshop door, shuttered windows
    P.box(8.6, 9.2, 0.3, -18, 5.6, -20.85, trim, NO);
    K.prism(archTop(4.3, 4.3), 0.3, -18, 10.2, -20.85, trim);
    P.box(7, 8, 0.4, -18, 5, -20.75, MC.shade, NO);
    K.prism(archTop(3.5, 3.5), 0.4, -18, 9, -20.75, MC.shade);
    K.win(-26.6, 9.6, -21, 3, 4, 0, trim, MC.glass, 1, { shutters: trim, sill: MC.stone });
    K.win(-24, 22.2, -27, 3, 3.4, 0, trim, MC.lamp, 1);
    K.win(-6, 9.4, zc, 3, 4, PI / 2, trim, MC.lamp, 1, { shutters: trim });
    // the vine pergola over the wheel
    for (const x of [-29, -18, -7]) P.box(1.2, 16, 1.2, x, 8, -15.4, MC.timber, { mat: MAT.wood, uv: uvWall, hull: false });
    P.box(24.4, 1, 1, -18, 16.4, -15.4, MC.timber, { mat: MAT.wood, uv: uvWall, hull: false });
    for (const x of [-27, -21, -15, -9]) P.box(0.8, 0.8, 6.4, x, 16.9, -18.2, MC.timber, NO);
    for (const [x, c] of [[-27, MC.leaf], [-21.5, MC.bloom], [-15, MC.leaf], [-9, MC.leaf]]) K.orb(3, 1.4, 2.6, x, 17.8, -17.6, c, { seg: 6, rows: 3, hull: false });
    P.cyl(1.4, 2.2, 4, -14, 2, -17.8, MC.timber, { seg: 8, hull: false });
    P.cyl(3, 3, 0.7, -14, 4.35, -17.8, MC.stoneL, { seg: 10, hull: false });
    P.cyl(1.2, 1.7, 2.6, -14, 6, -17.8, MC.clay, { seg: 8, hull: false });
    P.box(3, 2.6, 3, -20, 1.3, -17.8, MC.timber, NO);
    // the beehive kiln: a white drum, a clay dome, the fire in its mouth; the stack behind it
    const kx = 9, kz = -29;
    P.cyl(8.6, 9, 5, kx, 2.5, kz, white, { seg: 12, mat: MAT.wall, uv: uvWall });
    P.cyl(9.1, 9.1, 1, kx, 5.2, kz, trim, { seg: 12, hull: false });
    K.orb(8.6, 8, 8.6, kx, 5.6, kz, K.sn(MC.clayL), { dome: true, seg: 12, rows: 4 });
    P.box(4.4, 3.2, 0.5, kx, 2, kz + 8.9, MC.shade, NO);
    K.prism(archTop(2.2, 2.2), 0.5, kx, 3.6, kz + 8.9, MC.shade);
    P.glow(3.4, 2.2, 0.4, kx, 1.7, kz + 9.2, MC.fire, 3);
    P.box(4, 40, 4, 17, 20, -36, white, { mat: MAT.wall, uv: uvWall });
    P.box(4.4, 1.2, 4.4, 17, 30, -36, trim, NO);
    P.box(5, 1.2, 5, 17, 40.6, -36, white, NO);
    P.beam([12, 11, -32], [15.2, 14, -34.6], 1.8, MC.clay, false);
    P.smoke(17, 41.6, -36);
    // drying racks of pots, two amphorae waiting
    for (const x of [23, 37]) for (const z of [-18.5, -14.5]) P.box(0.9, 12.5, 0.9, x, 6.25, z, MC.timber, NO);
    const pots = [MC.clay, MC.clayL, trim];
    for (const [j, y] of [4.6, 9.8].entries()) {
      P.box(15.4, 0.7, 4.6, 30, y, -16.5, MC.timber, { mat: MAT.wood, uv: uvWall, hull: false });
      for (let i = 0; i < 4; i++) P.cyl(1.25, 0.9, 2.6, 24.4 + i * 3.8, y + 1.65, -16.5, pots[(i + j) % 3], { seg: 7, hull: false });
    }
    amphora(P, K, 26, 0, -9.5, 7);
    amphora(P, K, 31, 0, -10.5, 6.2);
    bougainvillea(P, K, -5.6, -20.4, 19);
  },

  /** 橄榄压榨坊: an olive mill — a blue-vaulted mill house, an edge-runner under a tiled lean-to, oil jars, a white stack */
  engine(P, K) {
    const { wall: white, roof: dome, trim } = K, zc = -30;
    P.box(31, 1, 23, -8, 0.5, zc, MC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(30, 14, 22, -8, 8, zc, white, { mat: MAT.wall, uv: uvWall, lines: true });
    K.barrelX(30.4, 11.2, 0.55, -8, 15, zc, K.sn(dome), white);
    P.box(30.8, 0.9, 22.8, -8, 15, zc, trim, NO);
    K.door(0.5, -19, 5.4, 10, 0, trim, MC.stone, { arch: true, y0: 1, knob: MC.gold });
    for (const x of [-7, -15]) K.win(x, 9, -19, 3.2, 4.4, 0, trim, MC.lamp, 1, { shutters: trim, sill: MC.stone });
    // the tall white stack of the press engine, smoking
    P.cyl(2.3, 3.4, 52, -18, 26, -37, white, { seg: 8, mat: MAT.wall, uv: uvWall });
    P.cyl(2.75, 2.75, 1.2, -18, 40, -37, trim, { seg: 8, hull: false });
    P.cyl(3, 2.5, 1.6, -18, 52.8, -37, white, { seg: 8, hull: false });
    P.smoke(-18, 53.8, -37);
    // the mill yard: a low white wall, the edge-runner — two upright millstones rolling in a stone
    // basin of olive paste round a post — and its sweep for the donkey, an olive tree behind
    P.box(1.6, 5, 22, 23.6, 2.5, zc, white, { mat: MAT.wall, uv: uvWall });
    P.box(14.6, 5, 1.6, 15.6, 2.5, -40.2, white, { mat: MAT.wall, uv: uvWall });
    for (const [w, d, x, z] of [[2, 22.4, 23.6, zc], [15, 2, 15.6, -40.2]]) P.box(w, 0.8, d, x, 5.3, z, MC.stone, NO);
    const mx = 14.2, mz = -28;
    P.cyl(7.8, 8.2, 3.6, mx, 1.8, mz, MC.stone, { seg: 12, mat: MAT.stone, uv: uvWall });
    P.cyl(8, 8, 0.8, mx, 3.6, mz, MC.stoneD, { seg: 12, hull: false });
    P.cyl(6.8, 6.8, 0.4, mx, 3.7, mz, MC.paste, { seg: 12, hull: false });
    P.cyl(0.9, 0.9, 12, mx, 9.6, mz, MC.timber, { seg: 6, hull: false });
    for (const s of [-1, 1]) {
      P.cyl(4.6, 4.6, 2.2, mx + s * 3.2, 8.4, mz, MC.stoneL, { rz: PI / 2, seg: 12 });
      P.cyl(1, 1, 2.4, mx + s * 3.2, 8.4, mz, MC.timberD, { rz: PI / 2, seg: 6, hull: false });
    }
    P.cyl(0.6, 0.6, 9.6, mx, 8.4, mz, MC.timber, { rz: PI / 2, seg: 6, hull: false });
    P.box(3, 1.2, 3, mx, 15.4, mz, MC.timberD, NO);
    P.beam([mx, 14.2, mz], [mx, 11.4, -12.6], 1.2, MC.timber);
    P.box(3, 1, 1, mx, 11, -13.2, MC.timberD, NO);
    P.beam([18.6, 0, -39.6], [18, 8.6, -39], 1.5, 0x7a6450, false);
    K.orb(4.2, 3, 3.6, 18.4, 11.2, -38.6, K.sn(0x8a9a6a), { seg: 7, rows: 4 });
    K.orb(2.8, 2.2, 2.6, 15.4, 9.6, -38.4, 0x7a8c5e, { seg: 7, rows: 4, hull: false });
    // oil jars by the wall, baskets of olives by the press
    for (const [x, z] of [[-21.5, -15], [-17.5, -14.2]]) {
      K.orb(2.4, 3, 2.4, x, 3.2, z, MC.clay, { seg: 8, rows: 4, hull: false });
      P.cyl(1, 1.4, 1.6, x, 6.6, z, MC.clayL, { seg: 6, hull: false });
    }
    for (const [x, z] of [[19.5, -15.5], [22.4, -12.6]]) {
      P.cyl(2, 1.6, 2.2, x, 1.1, z, MC.wicker, { seg: 8, hull: false });
      K.orb(1.7, 0.7, 1.7, x, 2.3, z, MC.oliveD, { seg: 6, rows: 2, hull: false });
    }
    bougainvillea(P, K, 6.4, -18.4, 17);
  },

  /** 圆顶书院: a domed library behind a three-arched loggia, shelves of books inside, a lectern, a stack of books under a lemon tree */
  library(P, K) {
    const { wall: white, roof: dome, trim, accent } = K, cz = -33;
    P.box(34, 1, 30, 0, 0.5, -29, MC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(32, 20, 20, 0, 10.5, cz, white, { mat: MAT.wall, uv: uvWall, lines: true });
    flatRoof(P, K, 32, 20, 0, 20.5, cz);
    P.cyl(8.4, 8.6, 4, 0, 23.7, cz, white, { seg: 12, mat: MAT.wall, uv: uvWall });
    K.orb(9, 9, 9, 0, 25.6, cz, K.sn(dome), { dome: true, seg: 12, rows: 4 });
    P.cyl(0.4, 0.5, 3, 0, 36, cz, MC.gold, { seg: 5, hull: false });
    K.orb(0.9, 0.9, 0.9, 0, 37.8, cz, MC.gold, { seg: 6, rows: 3, hull: false });
    for (const a of [-0.7, 0, 0.7]) K.round(Math.sin(a) * 8.5, 23.7, cz + Math.cos(a) * 8.5, 1.1, a, trim, MC.lamp, 1, 8);
    // the loggia: four piers, three arches, its roof
    for (const x of [-14.6, -5, 5, 14.6]) P.box(2.6, 14.5, 2.6, x, 8, -16.3, white, { mat: MAT.wall, uv: uvWall });
    P.box(32, 2.2, 8.6, 0, 16.4, -19.3, white, { mat: MAT.wall, uv: uvWall });
    if (K.snow) P.box(31.4, 0.4, 8, 0, 17.6, -19.3, SNOW, NO);
    for (const [x, r] of [[-9.8, 3.5], [0, 3.7], [9.8, 3.5]]) K.arch(r, 1.1, 2.6, x, 15.3 - r - 1.1, -16.3, white);
    // shelves of books behind it
    P.box(28, 9, 0.4, 0, 11, -22.7, MC.timberD, NO);
    const spines = [accent, trim, MC.clay, 0x7d8a5a, dome];
    for (const [j, y] of [8.4, 11.4, 14].entries()) for (let i = 0; i < 5; i++) P.box(5, 2.4, 0.6, -11 + i * 5.5, y, -22.35, spines[(i + j * 2) % 5], NO);
    // the lectern with a giant open book
    P.box(1, 7, 1, 0, 3.5, -13.4, MC.timber, NO);
    P.box(5, 0.6, 3.6, 0, 7.3, -13.4, MC.timber, { rx: 0.35, hull: false });
    K.openBook(0, 7.5, -13.2, 5, 3.2, 0, accent, MC.cream);
    for (const s of [-1, 1]) for (const z of [-28, -38]) K.win(s * 16, 11, z, 3, 5, s * PI / 2, trim, MC.lamp, 1, { shutters: trim, arch: true });
    // giant books stacked on the right, a lemon tree in a pot on top, scrolls in an amphora
    K.book(30, 1, -23, 15, 4.8, 11, 0.1, trim, { band: MC.gold });
    K.book(30, 5.8, -23, 13.6, 4.2, 10.2, -0.14, accent, { band: MC.gold });
    K.book(30, 10, -23, 12.4, 4.6, 9.4, 0.2, mix(dome, white, 0.2), { band: MC.gold });
    P.cyl(2, 1.6, 2.6, 30, 15.9, -23, MC.clay, { seg: 8, hull: false });
    P.cyl(0.4, 0.5, 3.4, 30, 18.6, -23, MC.timber, { seg: 5, hull: false });
    K.orb(3.2, 2.8, 3.2, 30, 21.6, -23, K.sn(MC.leaf), { seg: 7, rows: 4, hull: false });
    for (const [dx, dy, dz] of [[2.2, 21, 2], [-2, 22.6, 1.6], [0.6, 20.2, 2.8]]) K.orb(0.8, 0.7, 0.7, 30 + dx, dy, -23 + dz, MC.lemon, { seg: 5, rows: 3, hull: false });
    amphora(P, K, 37.5, 0, -13.5, 6.6);
    for (const [dx, dz] of [[-0.5, 0], [0.6, 0.4], [0, -0.6]]) P.cyl(0.45, 0.45, 4, 37.5 + dx, 7.4, -13.5 + dz, MC.cream, { seg: 5, hull: false });
    bougainvillea(P, K, -16.6, -15.4, 18);
    // striped cushions where the readers sit
    P.near(() => { for (const x of [-11, 11]) { P.box(10, 1.4, 8, x, 0.7, -0.5, trim, NO); P.box(10.2, 1.5, 1.6, x, 0.72, -0.5, white, NO); } });
  },

  /** 白塔天文台: a white tower under a blue dome split by its slit, a telescope through it; an annex with an armillary sphere */
  observatory(P, K) {
    const { wall: white, roof: dome, trim } = K, cz = -31;
    P.cyl(14.2, 15, 2, 0, 1, cz, MC.stoneD, { seg: 12, mat: MAT.stone, uv: uvWall });
    P.cyl(11.8, 12.8, 25, 0, 14.5, cz, white, { seg: 12, mat: MAT.wall, uv: uvWall, lines: true });
    P.cyl(12.15, 12.2, 1.2, 0, 24.6, cz, trim, { seg: 12, hull: false });
    P.cyl(13, 13, 1.2, 0, 27.6, cz, white, { seg: 12, hull: false });
    K.orb(12.4, 11.6, 12.4, 0, 28.1, cz, K.sn(dome), { dome: true, seg: 12, rows: 5 });
    K.ring(12.55, 1.3, 0, 28.1, cz, 0x2b3440, { arc: PI * 0.46, ry: -PI / 2, ky: 11.6 / 12.4, tube: 3, seg: 6 });
    const tilt = 0.78, dir = [0, Math.cos(tilt), Math.sin(tilt)], at = (t) => [0, 31 + dir[1] * t, cz + 3 + dir[2] * t];
    P.cyl(2.2, 1.6, 15, ...at(7.5), MC.gold, { rx: tilt, seg: 8 });
    P.cyl(2.6, 2.6, 1, ...at(14.6), MC.timberD, { rx: tilt, seg: 8, hull: false });
    K.orb(0.9, 0.9, 0.9, 0, 40.4, cz, MC.gold, { seg: 6, rows: 3, hull: false });
    P.cyl(0.3, 0.4, 2.6, 0, 42, cz, MC.gold, { seg: 4, hull: false });
    for (const a of [0.5, 1.35]) K.win(Math.sin(a) * 12.4, 15, cz + Math.cos(a) * 12.4, 2.4, 5, a, trim, MC.glass, 1, { arch: true });
    K.win(0, 19.5, cz + 12.15, 2.4, 4.4, 0, trim, MC.lamp, 1, { arch: true });
    // the annex with its blue door; on its roof an armillary sphere and a pot
    P.box(9, 11, 11, -13.5, 5.5, -22, white, { mat: MAT.wall, uv: uvWall });
    flatRoof(P, K, 9, 11, -13.5, 11, -22);
    K.door(-13.5, -16.5, 4.2, 8.4, 0, trim, MC.stone, { arch: true, knob: MC.gold });
    P.cyl(0.6, 0.9, 2.4, -13.5, 13.4, -22, MC.gold, { seg: 6, hull: false });
    for (const o of [{}, { rx: PI / 2 }, { rx: PI / 2 - 0.41, ry: 0.5 }]) K.ring(2.4, 0.22, -13.5, 17, -22, MC.gold, { ...o, tube: 3, seg: 10 });
    K.orb(0.7, 0.7, 0.7, -13.5, 17, -22, MC.lemon, { seg: 6, rows: 3, hull: false });
    P.cyl(1.6, 1.2, 2.2, -16.2, 13.3, -25, MC.clay, { seg: 7, hull: false });
    K.orb(1.8, 1.4, 1.8, -16.2, 15.2, -25, MC.bloom, { seg: 5, rows: 3, hull: false });
    bougainvillea(P, K, 9.6, -21.6, 16);
  },

  /** 港口信号站: a whitewashed signal house, a mast dressed with signal flags, a wire, a blinking light at the top */
  radioHut(P, K) {
    const { wall: white, roof: dome, trim, accent } = K, hz = -26;
    P.box(27, 1, 18, -4.5, 0.5, hz, MC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(25, 14, 16, -4.5, 8, hz, white, { mat: MAT.wall, uv: uvWall, lines: true });
    flatRoof(P, K, 25, 16, -4.5, 15, hz);
    P.cyl(4.4, 4.4, 1.6, -11, 17, -29, white, { seg: 10, hull: false });
    K.orb(4.7, 4.6, 4.7, -11, 17.8, -29, K.sn(dome), { dome: true, seg: 10, rows: 3 });
    K.door(3, -18, 4.8, 10, 0, trim, MC.stone, { arch: true, y0: 1, knob: MC.gold });
    K.win(-10, 8.6, -18, 3.6, 4.4, 0, trim, MC.lamp, 1, { shutters: trim, sill: MC.stone });
    K.win(-17, 8.6, hz, 3, 4.4, -PI / 2, trim, MC.lamp, 1, { shutters: trim });
    // a life ring on the wall
    K.ring(2, 0.6, -3.4, 8.8, -17.5, MC.red, { tube: 4, seg: 10 });
    for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; P.box(1, 1, 1.4, -3.4 + Math.cos(a) * 2, 8.8 + Math.sin(a) * 2, -17.5, 0xffffff, { rz: a, hull: false }); }
    // the mast: a white pole on a stone block, a yard, a blinking light and a gold ball
    const mx = 22;
    P.box(4.4, 2, 4.4, mx, 1, hz, MC.stoneD, { mat: MAT.stone, uv: uvWall });
    P.cyl(0.8, 1.5, 104, mx, 54, hz, white, { seg: 6, mat: MAT.wall, uv: uvWall });
    P.beam([mx, 76, hz - 10], [mx, 76, hz + 10], 0.9, MC.timber);
    P.glow(1.6, 1.6, 1.6, mx, 103.4, hz, 0xff4a3a, 5);
    K.orb(1.1, 1.1, 1.1, mx, 106.8, hz, MC.gold, { seg: 6, rows: 3, hull: false });
    // signal flags dressed down two halyards
    const flags = [accent, trim, MC.red, MC.yellow, 0xffffff, 0x2f6fb8];
    for (const [a, b] of [[[mx, 75.5, hz + 10], [8.2, 16.2, -18.2]], [[mx, 75.5, hz - 10], [31, 0.6, -35]]]) {
      P.beam(a, b, 0.25, MC.rope, false);
      const d = sub(b, a), n = [d[2], 0, -d[0]], ry = Math.atan2(n[0], n[2]);
      for (let k = 1; k <= 7; k++) { const p = lerp3(a, b, k / 8.4); P.box(2.6, 2.2, 0.25, p[0], p[1] - 1.4, p[2], flags[k % 6], { ry, hull: false }); }
    }
    P.beam([mx, 103, hz], [-11, 22.2, -29], 0.3, 0x3e4554, false);
    for (const [x, z] of [[31, -17.6], [13, -35.2]]) P.beam([mx, 60, hz], [x, 0.4, z], 0.3, MC.rope, false);
    P.cyl(1.4, 1.1, 2, -14.6, 1, -16.2, MC.clay, { seg: 7, hull: false });
    K.orb(1.6, 1.4, 1.6, -14.6, 2.8, -16.2, MC.bloom, { seg: 5, rows: 3, hull: false });
  },

  /** 钟楼会馆: a long white hall with three blue doors, a bell gable over them hung with bunting, a dome, a notice board */
  guild(P, K) {
    const { wall: white, roof: dome, trim, accent } = K, gz = -33;
    P.box(48, 1, 24, 0, 0.5, -32, MC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(46, 16, 20, 0, 9, gz, white, { mat: MAT.wall, uv: uvWall, lines: true });
    flatRoof(P, K, 46, 20, 0, 17, gz);
    for (const x of [-12, 0, 12]) K.door(x, -23, 5.6, 11, 0, trim, MC.stone, { arch: true, y0: 1, knob: MC.gold });
    for (const x of [-6, 6]) K.win(x, 12.4, -23, 2.4, 3.4, 0, trim, MC.lamp, 1);
    K.win(-19, 9, -23, 3.2, 4.4, 0, trim, MC.lamp, 1, { shutters: trim, sill: MC.stone });
    for (const s of [-1, 1]) P.glow(1.2, 1.8, 1.2, s * 3.9, 12.6, -22.2, MC.lamp, 1);
    // the bell gable: two arched openings with bells, an arched crest, a gold ball
    P.box(17, 13, 2.6, 0, 23.5, -23.6, white, { mat: MAT.wall, uv: uvWall });
    K.prism(archTop(8.5, 4, 7), 2.6, 0, 30, -23.6, white, { mat: MAT.wall });
    for (const s of [-1, 1]) {
      P.box(4.2, 5, 0.4, s * 4, 22.6, -22.2, MC.shade, NO);
      K.prism(archTop(2.1, 2.1), 0.4, s * 4, 25.1, -22.2, MC.shade);
      P.cyl(0.5, 1.7, 2.4, s * 4, 23.4, -21.7, 0xc98f3a, { seg: 8, hull: false });
      P.box(4.4, 0.5, 0.6, s * 4, 25.4, -21.8, MC.timberD, NO);
    }
    K.orb(1, 1, 1, 0, 35, -23.6, MC.gold, { seg: 6, rows: 3, hull: false });
    // a blue dome over the back room
    P.cyl(5.4, 5.4, 3, 14, 19.7, -36, white, { seg: 10, hull: false });
    K.orb(5.8, 5.6, 5.8, 14, 21.2, -36, K.sn(dome), { dome: true, seg: 10, rows: 3 });
    // bunting from the gable to the corners
    const flags = [accent, trim, MC.yellow, MC.red, 0xffffff];
    for (const s of [-1, 1]) {
      const a = [s * 8.3, 29.4, -22.2], b = [s * 22.8, 17.6, -22.6];
      P.beam(a, b, 0.2, MC.rope, false);
      for (let k = 1; k <= 6; k++) {
        const p = lerp3(a, b, k / 7), c = flags[(k + (s > 0 ? 2 : 0)) % 5];
        K.face([[p[0] - 1, p[1], p[2] + 0.1], [p[0] + 1, p[1], p[2] + 0.1], [p[0], p[1] - 2, p[2] + 0.1]], c, [0, 0, 1], MAT.plain);
      }
    }
    // the notice board, a lemon tree in a pot
    P.box(5.6, 6.4, 0.5, 19, 8.4, -22.7, trim, NO);
    P.box(4.8, 5.6, 0.3, 19, 8.4, -22.4, 0xd9c29a, NO);
    for (const [x, y, c] of [[17.8, 9.6, 0xfff4d6], [20.2, 9, MC.yellow], [18.8, 6.8, 0xfff4d6]]) P.box(1.8, 2, 0.3, x, y, -22.2, c, NO);
    P.cyl(2, 1.6, 2.8, -23.4 + 1.4, 1.4, -19.8, MC.clay, { seg: 8, hull: false });
    K.orb(2.8, 2.6, 2.8, -22, 6.6, -19.8, MC.leaf, { seg: 7, rows: 4, hull: false });
    for (const [dx, dy, dz] of [[1.8, 6, 1.6], [-1.6, 7.6, 1.4]]) K.orb(0.7, 0.6, 0.6, -22 + dx, dy, -19.8 + dz, MC.lemon, { seg: 5, rows: 3, hull: false });
  },
};

// ================================================================ 蒸汽工坊 steampunk
// Brick in the palette's wall colour, plate roofs in its roof colour, brass in its trim colour, paint in
// its accent; dark iron, copper, verdigris, cream gauges, gears, portholes, glowing fireboxes.

const SC = {
  iron: 0x3c4146, ironL: 0x5b6166, copper: 0xbb734a, verd: 0x5f9a86, cream: 0xeadcb8, soot: 0x2b2b2e, stoneD: 0x77716b,
  wood: 0x7a5a3e, fire: 0xff9a3c, lamp: 0xf6d48a, glass: 0x90bfc0, steel: 0xb9c2cc, spark: 0xbff4ff, leather: 0x7a3328,
  blue: 0x4f86c6, red: 0xc8553d,
};
const brickO = (o = {}) => ({ mat: MAT.stone, uv: uvBrick, ...o });
function gauge(P, K, x, y, z, r, yaw, brass) {
  const nx = Math.sin(yaw), nz = Math.cos(yaw);
  P.cyl(r, r, 0.7, x, y, z, brass, { rx: PI / 2, ry: yaw, seg: 10, hull: false });
  K.disc(r * 0.8, x + nx * 0.4, y, z + nz * 0.4, SC.cream, { ry: yaw, seg: 10 });
  P.box(r * 0.12, r * 0.7, 0.2, x + nx * 0.5, y + r * 0.2, z + nz * 0.5, SC.soot, { rz: -0.7, ry: yaw, hull: false });
}

const steampunk = {
  /** 装配车间: an iron-columned assembly shop under a plate vault, a boiler shell being riveted, a forge, a lattice jib crane lifting a gear */
  yard(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, zc = -28;
    P.box(37, 0.6, 19, -12, 0.3, zc, SC.stoneD, { mat: MAT.stone, uv: uvWall, hull: false });
    P.box(36, 16.8, 1.6, -12, 9, -36.2, brick, brickO({ lines: true }));
    for (const x of [-29.2, 5.2]) P.box(1.6, 16.8, 18, x, 9, zc, brick, brickO());
    for (const x of [-29.2, -17.4, -6.6, 5.2]) P.box(1.6, 16, 1.6, x, 8.6, -19.8, SC.iron, NO);
    P.box(36.4, 1.6, 1.8, -12, 16.6, -19.8, brass, NO);
    // a plate roof with a glazed monitor along its ridge, iron trusses showing at the open front
    K.gableX({ w: 36, d: 18, y0: 17.4, rh: 6.6, x: -12, z: zc, col: K.sn(plate), ovr: 0.5, side: 1, ends: brick });
    for (const x of [-23, -12, -1]) {
      for (const s of [-1, 1]) P.beam([x, 17.2, zc + s * 8.6], [x, 23.6, zc], 0.6, SC.iron, false);
      P.box(0.5, 6.4, 0.5, x, 20.4, zc + 0.01, SC.iron, NO);
    }
    P.box(22, 2.8, 4.4, -12, 24.6, zc, SC.iron, NO);
    for (const s of [-1, 1]) for (const x of [-17.5, -6.5]) P.pane(10, 1.9, x, 24.7, zc + s * 2.25, s > 0 ? 0 : PI, SC.glass, 1);
    P.box(23, 0.6, 5.4, -12, 26.3, zc, K.sn(plate), NO);
    P.box(23.4, 0.5, 1, -12, 26.8, zc, brass, NO);
    // the boiler shell on its cradles, one end still open; the hoist over it
    for (const x of [-19, -7]) P.box(2.4, 3.4, 8, x, 2.3, zc - 1, SC.iron, NO);
    P.cyl(5, 5, 17, -13, 9, zc - 1, SC.copper, { rz: PI / 2, seg: 12 });
    for (const x of [-19, -13, -7]) P.cyl(5.25, 5.25, 0.6, x, 9, zc - 1, brass, { rz: PI / 2, seg: 12, hull: false });
    K.disc(4.3, -4.42, 9, zc - 1, SC.soot, { ry: PI / 2, seg: 12 });
    P.box(30, 1, 1, -12, 18.4, zc - 1, SC.iron, NO);
    P.box(2.4, 1.6, 2.4, -13, 17.2, zc - 1, paint, NO);
    P.beam([-13, 16.4, zc - 1], [-13, 14.2, zc - 1], 0.3, SC.soot, false);
    for (const x of [-20, -4]) P.glow(1.4, 1.8, 1.4, x, 14.6, -21.4, SC.lamp, 4);
    // the forge, glowing, its stack through the vault
    P.box(6, 5, 5, -25, 2.5, -32.5, brick, brickO({ hull: false }));
    P.glow(4.4, 0.8, 3.4, -25, 5.3, -32.5, SC.fire, 3);
    P.cyl(1.2, 3.4, 3, -25, 8.5, -32.5, SC.iron, { seg: 4, ry: PI / 4, hull: false });
    P.cyl(1.6, 2, 25, -25, 22.5, -32.5, brick, brickO({ seg: 8 }));
    for (const y of [26, 31]) P.cyl(2.05, 2.05, 0.9, -25, y, -32.5, brass, { seg: 8, hull: false });
    P.cyl(2.6, 1.9, 1.8, -25, 35.9, -32.5, SC.iron, { seg: 8, hull: false });
    P.smoke(-25, 37, -32.5);
    K.round(-30, 9, zc, 2, -PI / 2, brass, SC.glass, 1);
    K.gear(5.5, 12, 1, 6.5, 9, zc, brass, { ry: PI / 2, hub: SC.iron });
    // the lattice jib crane on the right, a big gear on its hook over the shop
    const mx = 28, mz = -24, H = 56;
    P.box(9, 2, 9, mx, 1, mz, SC.stoneD, { mat: MAT.stone, uv: uvWall });
    const corner = (sx, sz, y) => { const w = 3.2 - 1.9 * (y - 2) / (H - 2); return [mx + sx * w, y, mz + sz * w]; };
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.beam(corner(sx, sz, 2), corner(sx, sz, H), 1.1, SC.iron);
    for (let k = 0; k < 3; k++) {
      const y0 = 2 + k * 18, y1 = y0 + 18, s = k % 2 ? 1 : -1;
      P.beam(corner(-s, 1, y0), corner(s, 1, y1), 0.6, SC.ironL, false);
      P.beam(corner(1, -s, y0), corner(1, s, y1), 0.6, SC.ironL, false);
    }
    P.box(5.6, 5, 5.6, mx, 9, mz, paint, NO);
    P.pane(3.6, 2.4, mx, 10, mz + 2.85, 0, SC.lamp, 1);
    P.cyl(2.6, 2.6, 1.2, mx, H + 0.6, mz, brass, { seg: 10, hull: false });
    const tip = -3;
    P.beam([mx, H + 4, mz], [tip, H + 4, mz], 0.9, SC.iron);
    P.beam([mx, H + 1.2, mz], [tip, H + 2.6, mz], 0.9, SC.iron, false);
    for (let i = 0; i < 4; i++) {
      const x0 = mx - (mx - tip) * i / 4, x1 = mx - (mx - tip) * (i + 1) / 4;
      P.beam([x0, H + 1.2 + 1.4 * i / 4, mz], [x1, H + 4, mz], 0.5, SC.ironL, false);
    }
    P.beam([mx, H + 4, mz], [mx + 8, H + 2.6, mz], 0.9, SC.iron, false);
    P.box(3, 3.4, 3, mx + 8, H + 0.6, mz, SC.iron, NO);
    P.beam([tip + 0.5, H + 2.4, mz], [tip + 0.5, 35, mz], 0.3, SC.soot, false);
    P.box(1.2, 1.6, 1.2, tip + 0.5, 34.6, mz, SC.iron, NO);
    K.gear(5, 12, 1.4, tip + 0.5, 28.6, mz, brass, { hub: SC.soot });
    // copper pipes stacked on chocks in front
    for (const x of [21, 31]) P.box(1.6, 1.2, 9, x, 0.6, -6.6, SC.wood, NO);
    for (const [y, z, c] of [[2.5, -8, SC.copper], [2.5, -5.2, SC.verd], [4.8, -6.6, SC.copper]]) P.cyl(1.3, 1.3, 14, 26, y, z, c, { rz: PI / 2, seg: 8, hull: false });
  },

  /** 锅炉动力房: a brick boiler house under a ribbed plate vault, a riveted boiler with a glowing firebox, a flywheel, a tall stack */
  engine(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, zc = -30;
    P.box(31, 1.6, 23, -8, 0.8, zc, SC.iron, NO);
    P.box(30, 18, 22, -8, 10.6, zc, brick, brickO({ lines: true }));
    P.box(30.6, 1.2, 22.6, -8, 19.4, zc, brass, NO);
    for (const x of [-23, -13, -3, 7]) P.box(1.4, 18, 1.4, x, 10.6, -18.9, SC.iron, NO);
    K.barrelX(30.8, 11.4, 0.55, -8, 20, zc, K.sn(plate), brick);
    for (const x of [-18, -8, 2]) K.ribX(11.7, 0.55, x, 20, zc, brass);
    for (const x of [-18, -8]) K.win(x, 11, -19, 4.4, 8, 0, brass, SC.lamp, 1, { arch: true, cross: "high" });
    K.door(2, -19, 5.4, 12, 0, mix(SC.iron, paint, 0.45), brass, { y0: 1.6, knob: brass });
    P.box(6, 2.6, 0.6, -8, 3.7, -18.7, SC.iron, NO);
    P.glow(4.8, 1.6, 0.4, -8, 3.7, -18.3, SC.fire, 3);
    // the boiler outside: brick saddles, a riveted drum, the firebox door, a gauge, the steam dome and whistle
    const bx = 16, by = 9.4;
    for (const z of [-37, -23]) P.box(9, 4, 2.6, bx, 2, z, brick, brickO({ hull: false }));
    P.cyl(6.6, 6.6, 21, bx, by, -30.5, SC.copper, { rx: PI / 2, seg: 12 });
    for (const z of [-38, -30.5, -23]) P.cyl(6.9, 6.9, 0.7, bx, by, z, brass, { rx: PI / 2, seg: 12, hull: false });
    P.box(4.6, 4, 0.8, bx, 6.4, -19.6, SC.iron, NO);
    P.glow(3.4, 2.4, 0.4, bx, 6.4, -19.1, SC.fire, 3);
    gauge(P, K, bx, 12.6, -19.7, 2.2, 0, brass);
    P.cyl(2.2, 2.8, 3.6, bx, 17.6, -32, brass, { seg: 10, hull: false });
    P.cyl(0.9, 0.9, 3, bx, 20.6, -32, SC.copper, { seg: 8, hull: false });
    P.cyl(0.9, 0.9, 9.4, 11.3, 22.4, -32, SC.copper, { rz: PI / 2, seg: 8, hull: false });
    P.box(2.2, 2.2, 2.2, bx, 22.4, -32, brass, NO);
    P.cyl(0.5, 0.5, 3, bx, 18.4, -27, brass, { seg: 6, hull: false });
    P.cyl(1.1, 0.8, 2, bx, 20.8, -27, brass, { seg: 8, hull: false });
    // the flywheel and its pinion on the far wall
    K.gear(10.5, 16, 1.8, -24.2, 12.5, zc, SC.iron, { ry: PI / 2, hub: brass });
    for (const a of [0, PI / 3, -PI / 3]) P.box(0.5, 13, 1, -25.25, 12.5, zc, brass, { rx: a, hull: false });
    K.gear(4.8, 10, 1.6, -24.2, 24.4, -21.5, brass, { ry: PI / 2, hub: SC.iron });
    // the tall stack and a steam vent
    P.cyl(3.2, 4.4, 70, -16, 35, -38, brick, brickO({ seg: 10 }));
    for (const [y, r] of [[40, 3.95], [58, 3.65]]) P.cyl(r, r, 1.4, -16, y, -38, brass, { seg: 10, hull: false });
    P.cyl(4.6, 3.4, 3, -16, 71.5, -38, SC.iron, { seg: 10 });
    P.smoke(-16, 73, -38);
    P.cyl(0.9, 0.9, 30, 24, 15, -40, SC.copper, { seg: 8, hull: false });
    P.cyl(1.8, 0.9, 2, 24, 31, -40, brass, { seg: 8, hull: false });
    P.smoke(24, 32, -40);
    // the steam line over the worker's right to the machine's boiler (overhead, as the generic one)
    P.beam([12.2, 13.2, -20], [10, 12.6, -16], 1.3, SC.copper);
    P.near(() => {
      const c = SC.copper;
      P.cyl(1.4, 1.4, 28, 15, 32, -17, c, { seg: 8 });
      P.cyl(1.4, 1.4, 38.4, 15, 46, 2.2, c, { seg: 8, rx: PI / 2 });
      P.cyl(1.4, 1.4, 34, 15, 29, 21.4, c, { seg: 8 });
      P.cyl(1.4, 1.4, 5.4, 12.3, 12, 21.4, c, { seg: 8, rz: PI / 2, hull: false });
      for (const [y, z] of [[46, -17], [46, 21.4], [12, 21.4]]) P.box(3.2, 3.2, 3.2, 15, y, z, brass, NO);
    });
  },

  /** 齿轮书库: a brick archive with a gear-ringed round window and a glass reading lantern; an iron book-lift tower of giant books */
  library(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, cz = -33;
    P.box(33, 1.6, 21, -2, 0.8, cz, SC.iron, NO);
    P.box(32, 19, 20, -2, 11.1, cz, brick, brickO({ lines: true }));
    P.box(32.6, 1.2, 20.6, -2, 20.4, cz, brass, NO);
    for (const x of [-18, -7, 3, 14]) P.box(1.4, 19, 1.4, x, 11.1, -22.9, SC.iron, NO);
    K.gableX({ w: 32, d: 20, y0: 21, rh: 8, x: -2, z: cz, col: K.sn(plate), ovr: 1.4, side: 1.2, ends: brick });
    P.box(34.4, 0.8, 1.2, -2, 29.3, cz, brass, NO);
    P.box(13, 3.4, 5, -2, 30.2, cz, SC.iron, NO);
    for (const s of [-1, 1]) for (const x of [-5.2, 1.2]) P.pane(5.6, 2.4, x, 30.4, cz + s * 2.55, s > 0 ? 0 : PI, SC.lamp, 1);
    P.box(14, 0.8, 6, -2, 32.2, cz, K.sn(plate), NO);
    P.box(14.4, 0.4, 0.8, -2, 32.7, cz, brass, NO);
    // the gear window, the riveted door, a tall window, a gas lamp
    K.gear(6.6, 14, 1, -2, 12, -22.5, brass);
    K.disc(4.7, -2, 12, -21.9, SC.lamp, { lit: 1, seg: 12 });
    for (const a of [0, PI / 3, -PI / 3]) P.box(0.5, 9.4, 0.3, -2, 12, -21.8, SC.iron, { rz: a, hull: false });
    K.door(-12.5, -23, 5, 10.5, 0, mix(SC.iron, paint, 0.5), brass, { y0: 1.6, knob: brass });
    K.win(8.5, 11.5, -23, 4, 8, 0, brass, SC.lamp, 1, { arch: true, cross: "high" });
    P.box(0.5, 0.5, 2, -16.4, 13, -22.2, SC.iron, NO);
    P.glow(1.6, 2.2, 1.6, -16.4, 12.2, -21.3, SC.lamp, 1);
    P.cyl(1.6, 2, 12, 7, 25, -39, brick, brickO({ seg: 8, hull: false }));
    P.cyl(2.4, 1.8, 1.4, 7, 31.6, -39, SC.iron, { seg: 8, hull: false });
    P.smoke(7, 32.6, -39);
    // the book tower: four iron posts, shelves, braces, giant books spine out, a brass lift cage, a pulley under a cap
    const tx = 29, tz = -25;
    for (const [dx, dz] of [[-7, -6], [7, -6], [-7, 6], [7, 6]]) P.box(1.4, 42, 1.4, tx + dx, 21, tz + dz, SC.iron);
    for (const y of [1, 14, 27, 40]) P.box(15.4, 0.8, 13.4, tx, y, tz, SC.ironL, NO);
    for (const y0 of [1, 14, 27]) {
      P.beam([tx - 7, y0, tz - 6], [tx + 7, y0 + 13, tz - 6], 0.7, SC.iron, false);
      P.beam([tx + 7, y0, tz - 6], [tx + 7, y0 + 13, tz + 6], 0.7, SC.iron, false);
    }
    const jackets = [paint, brass, mix(plate, 0xffffff, 0.2), SC.leather, SC.verd, SC.cream];
    for (const [j, y] of [1.4, 14.4, 27.4].entries()) {
      let x = tx - 6;
      for (let i = 0; i < 4; i++) {
        const w = 2.3 + ((i + j) % 3) * 0.4, h = 8.5 + ((i * 2 + j) % 3) * 1.3, col = jackets[(i + j * 2) % 6];
        P.box(w, h, 10, x + w / 2, y + h / 2, tz, col, NO);
        P.box(w * 0.8, 0.6, 0.2, x + w / 2, y + h * 0.75, tz + 5.05, brass, NO);
        x += w + 0.35;
      }
    }
    for (const y of [14.2, 21]) P.box(3, 0.6, 4, 38.6, y, tz, brass, NO);
    for (const x of [37.4, 39.8]) for (const s of [-1, 1]) P.box(0.4, 7, 0.4, x, 17.6, tz + s * 1.8, brass, NO);
    P.beam([38.6, 21, tz], [38.6, 43, tz], 0.25, SC.soot, false);
    K.ring(1.6, 0.4, 38.6, 43, tz, brass, { tube: 3, seg: 10 });
    P.cyl(0, 11, 5, tx, 43.3, tz, K.sn(plate), { seg: 4, ry: PI / 4, mat: MAT.roof, uv: uvRoof });
    // leather cushions where the readers sit
    P.near(() => { for (const x of [-11, 11]) { P.box(10, 1.4, 8, x, 0.9, -0.5, SC.leather, NO); P.box(10.4, 0.5, 8.4, x, 0.25, -0.5, brass, NO); } });
  },

  /** 铜顶天文台: a brick drum under a ribbed copper dome, a great brass telescope out of its slit, gears on the side, an orrery */
  observatory(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, cz = -31;
    P.cyl(15.6, 16, 1.6, 0, 0.8, cz, SC.iron, { seg: 12, ry: PI / 12 });
    P.cyl(14.2, 15, 21, 0, 12.1, cz, brick, brickO({ seg: 12, ry: PI / 12, lines: true }));
    P.cyl(15.3, 15.3, 1.4, 0, 22.4, cz, brass, { seg: 12, ry: PI / 12, hull: false });
    for (const a of [-1.2, -0.42, 0.42, 1.2]) P.box(1.4, 21, 1.2, Math.sin(a) * 14.5, 12.1, cz + Math.cos(a) * 14.5, SC.iron, { ry: a, hull: false });
    K.orb(14.4, 13, 14.4, 0, 23, cz, K.sn(mix(SC.copper, plate, 0.3)), { dome: true, seg: 14, rows: 5 });
    for (const ry of [0.55, -0.55]) K.ring(14.55, 0.45, 0, 23, cz, brass, { arc: PI, ry, ky: 13 / 14.4, tube: 3, seg: 12 });
    K.ring(14.55, 1.4, 0, 23, cz, SC.soot, { arc: PI * 0.45, ry: -PI / 2, ky: 13 / 14.4, tube: 3, seg: 6 });
    P.cyl(0.3, 0.5, 6, 0, 38.6, cz, brass, { seg: 5, hull: false });
    K.orb(0.9, 0.9, 0.9, 0, 42, cz, brass, { seg: 6, rows: 3, hull: false });
    // the telescope: a brass tube with iron rings and a lens
    const tilt = 0.8, dir = [0, Math.cos(tilt), Math.sin(tilt)], at = (t) => [0, 26 + dir[1] * t, cz + 3 + dir[2] * t];
    P.cyl(2.9, 2.2, 22, ...at(11), brass, { rx: tilt, seg: 10 });
    for (const t of [6, 13, 20.5]) P.cyl(3.25, 3.25, 0.9, ...at(t), SC.iron, { rx: tilt, seg: 10, hull: false });
    K.disc(2.5, ...at(22.05), 0x8fd0e8, { rx: -(PI / 2 - tilt), seg: 10 });
    // the door, portholes, gears on the side
    K.door(0, cz + 14.3, 5.6, 11, 0, mix(SC.iron, paint, 0.5), brass, { y0: 1.6, arch: true, knob: brass });
    for (const a of [0.8, -0.8]) K.round(Math.sin(a) * 14.4, 14, cz + Math.cos(a) * 14.4, 1.8, a, brass, SC.glass, 1);
    K.gear(4, 10, 1, -14.6, 12.6, cz, brass, { ry: -PI / 2, hub: SC.iron });
    K.gear(2.4, 8, 1, -14.4, 17, cz + 3.6, paint, { ry: -PI / 2, hub: SC.iron });
    // the orrery on its brick pillar: a lit sun, two planets on arms, an orbit ring
    const ox = -13.5, oz = -17;
    P.box(4, 10, 4, ox, 5, oz, brick, brickO());
    P.cyl(1.6, 2, 0.8, ox, 10.4, oz, brass, { seg: 8, hull: false });
    P.cyl(0.4, 0.4, 3, ox, 12.3, oz, brass, { seg: 5, hull: false });
    K.orb(1.5, 1.5, 1.5, ox, 14.2, oz, SC.lamp, { seg: 8, rows: 5, lit: 4 });
    for (const [a, r, c, s] of [[0.25, 4.6, SC.blue, 0.8], [3.9, 3, SC.red, 0.6]]) {
      const px = ox + Math.cos(a) * r, pz = oz + Math.sin(a) * r;
      P.beam([ox, 14.2, oz], [px, 14.2, pz], 0.25, brass, false);
      K.orb(s, s, s, px, 14.2, pz, c, { seg: 6, rows: 4, hull: false });
    }
    K.ring(4.6, 0.12, ox, 14.2, oz, brass, { rx: PI / 2, tube: 3, seg: 16 });
  },

  /** 特斯拉电报站: a brick telegraph hut with portholes and a horn, an iron lattice tower crowned by a sparking coil */
  radioHut(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, hz = -26;
    P.box(26, 1.4, 17, -4.5, 0.7, hz, SC.iron, NO);
    P.box(25, 14, 16, -4.5, 8.4, hz, brick, brickO({ lines: true }));
    P.box(25.6, 1, 16.6, -4.5, 15.2, hz, brass, NO);
    for (const x of [-17, 8]) P.box(1.3, 14, 1.3, x, 8.4, -18, SC.iron, NO);
    // a pitched iron roof with a brass ridge (a barrel roof with brass ribs on so small a hut read as a chest)
    K.gableX({ w: 25.4, d: 16, y0: 15.6, rh: 6.4, x: -4.5, z: hz, col: K.sn(plate), ovr: 1.4, side: 1.4, ends: brick });
    P.box(27, 0.9, 1.2, -4.5, 22.3, hz, brass, NO);
    for (const x of [-12, -5]) K.round(x, 9.4, -18, 2.3, 0, brass, SC.lamp, 1);
    K.door(3, -18, 4.8, 10.4, 0, mix(SC.iron, paint, 0.5), brass, { y0: 1.4, knob: brass });
    gauge(P, K, -8.5, 13.4, -18, 1.3, 0, brass);
    // a brass horn on the roof, pointed at the sky
    P.cyl(2.4, 0.5, 5, -12, 26.4, hz + 1.6, brass, { rx: 0.6, seg: 10, hull: false });
    P.cyl(0.5, 0.5, 3.6, -12, 23.8, hz, SC.iron, { seg: 5, hull: false });
    // the tower: brick foot, four tapering legs, zigzag braces, brass collars
    const tx = 22, tz = hz, half = (y) => 3.3 - 2.2 * (y - 3) / 77;
    P.box(8, 3, 8, tx, 1.5, tz, brick, brickO());
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.beam([tx + sx * 3.3, 3, tz + sz * 3.3], [tx + sx * 1.1, 80, tz + sz * 1.1], 1.1, SC.iron);
    for (let k = 0; k < 4; k++) {
      const y0 = 3 + k * 19.25, y1 = y0 + 19.25, w0 = half(y0), w1 = half(y1), s = k % 2 ? 1 : -1;
      P.beam([tx - s * w0, y0, tz + w0], [tx + s * w1, y1, tz + w1], 0.6, SC.ironL, false);
      P.beam([tx + w0, y0, tz - s * w0], [tx + w1, y1, tz + s * w1], 0.6, SC.ironL, false);
    }
    for (const y of [30, 55]) { const w = half(y) * 1.42 + 0.5; P.cyl(w, w, 0.8, tx, y, tz, brass, { seg: 4, ry: PI / 4, hull: false }); }
    // the coil and its windings, the toroid, the spark ball, sparks
    P.cyl(1.6, 1.6, 2, tx, 81, tz, brass, { seg: 8, hull: false });
    P.cyl(2.3, 2.3, 13, tx, 88.5, tz, SC.copper, { seg: 10 });
    for (let k = 0; k < 4; k++) P.cyl(2.55, 2.55, 0.7, tx, 84 + k * 3, tz, SC.soot, { seg: 10, hull: false });
    K.ring(3.8, 1.5, tx, 96.2, tz, SC.steel, { rx: PI / 2, tube: 6, seg: 14 });
    K.orb(1.6, 1.6, 1.6, tx, 97.6, tz, SC.spark, { seg: 8, rows: 5, lit: 4 });
    for (const [a, up] of [[0.6, 1], [2.5, -1], [4.3, 1]]) {
      const c = Math.cos(a), s = Math.sin(a), n = [-s, c];
      const p0 = [tx + c * 5.3, 96.2, tz + s * 5.3], p1 = [p0[0] + c * 2.2 + n[0] * up, p0[1] + 1.4, p0[2] + s * 2.2 + n[1] * up];
      const p2 = [p1[0] + c * 2 - n[0] * up * 1.4, p1[1] - 1.6, p1[2] + s * 2 - n[1] * up * 1.4], p3 = [p2[0] + c * 2, p2[1] + 1.2, p2[2] + s * 2];
      K.glowBeam(p0, p1, 0.35, SC.spark); K.glowBeam(p1, p2, 0.35, SC.spark); K.glowBeam(p2, p3, 0.3, SC.spark);
    }
    // the copper line down to an insulator on the hut
    P.beam([tx - 1.5, 60, tz], [6, 21.4, tz], 0.3, SC.copper, false);
    P.cyl(0.5, 0.7, 1.6, 6, 20.6, tz, SC.cream, { seg: 6, hull: false });
  },

  /** 汽笛会堂: a long brick hall with a clock pediment over its riveted door, banners, gas lamps, a steam whistle on the vault */
  guild(P, K) {
    const { wall: brick, roof: plate, trim: brass, accent: paint } = K, gz = -33;
    P.box(47, 1.6, 23, 0, 0.8, gz, SC.iron, NO);
    P.box(46, 18, 22, 0, 10.6, gz, brick, brickO({ lines: true }));
    P.box(46.6, 1.2, 22.6, 0, 19.4, gz, brass, NO);
    for (const x of [-23, -13.5, 13.5, 23]) P.box(1.4, 18, 1.4, x, 10.6, -21.9, SC.iron, NO);
    K.gableX({ w: 46, d: 22, y0: 20, rh: 9.4, x: 0, z: gz, col: K.sn(plate), ovr: 1.6, side: 1.2, ends: brick });
    P.box(48.6, 0.9, 1.4, 0, 29.6, gz, brass, NO);
    for (const x of [-16, 16]) {
      P.cyl(1.4, 1.6, 7, x, 28.6, -38, brick, brickO({ seg: 8, hull: false }));
      P.cyl(2, 1.5, 1.2, x, 32.6, -38, SC.iron, { seg: 8, hull: false });
    }
    // the pediment and its clock
    K.prism([[-11, 0], [11, 0], [0, 8.5]], 2, 0, 19.6, -22.4, brick, { mat: MAT.stone });
    for (const s of [-1, 1]) P.beam([s * 11.8, 19.4, -21.3], [0, 28.9, -21.3], 1.1, brass, false);
    P.cyl(4.6, 4.6, 0.7, 0, 21.4, -21.1, brass, { rx: PI / 2, seg: 14, hull: false });
    K.disc(4, 0, 21.4, -20.7, SC.cream, { seg: 14 });
    P.box(0.5, 3, 0.3, 0.5, 22.6, -20.5, SC.soot, { rz: -0.35, hull: false });
    P.box(0.45, 2.2, 0.3, -0.9, 20.9, -20.5, SC.soot, { rz: -2.1, hull: false });
    // the riveted double door, gas lamps, windows, the notice board
    K.door(0, -22, 8, 13, 0, mix(SC.iron, paint, 0.55), brass, { y0: 1.6 });
    P.box(0.4, 13, 0.3, 0, 8.1, -21.2, SC.soot, NO);
    for (const y of [4, 8.4, 12.4]) P.box(7.6, 0.5, 0.2, 0, y, -21.15, brass, NO);
    for (const s of [-1, 1]) {
      P.box(0.6, 0.6, 2.2, s * 6.4, 13, -21, SC.iron, NO);
      P.glow(1.6, 2.4, 1.6, s * 6.4, 12, -20, SC.lamp, 1);
    }
    K.win(10, 11, -22, 3.6, 8.5, 0, brass, SC.lamp, 1, { arch: true, cross: "high" });
    P.box(5.4, 7, 0.5, -10, 9.5, -21.7, SC.wood, NO);
    P.box(5.8, 7.4, 0.3, -10, 9.5, -21.95, brass, NO);
    for (const [x, y, c] of [[-11.2, 10.8, SC.cream], [-8.8, 10.2, 0xffe07a], [-10.2, 7.8, SC.cream]]) P.box(1.8, 2, 0.3, x, y, -21.35, c, NO);
    // banners in the accent colour with a brass boss
    for (const s of [-1, 1]) {
      const x = s * 18.3;
      P.box(6, 0.6, 0.6, x, 18.3, -21.4, brass, NO);
      P.box(5, 11.6, 0.5, x, 12.2, -21.6, paint, NO);
      K.face([[x - 2.5, 6.4, -21.3], [x, 6.4, -21.3], [x - 2.5, 4, -21.3]], paint, [0, 0, 1], MAT.plain);
      K.face([[x, 6.4, -21.3], [x + 2.5, 6.4, -21.3], [x + 2.5, 4, -21.3]], paint, [0, 0, 1], MAT.plain);
      P.cyl(1.8, 1.8, 0.4, x, 13, -21.2, brass, { rx: PI / 2, seg: 10, hull: false });
      P.cyl(0.8, 0.8, 0.5, x, 13, -21, SC.soot, { rx: PI / 2, seg: 8, hull: false });
    }
    // the steam whistle that calls everyone in, on a pipe up through the ridge
    P.cyl(0.9, 0.9, 12, 0, 30, -34, SC.copper, { seg: 8, hull: false });
    P.box(2.2, 1.4, 2.2, 0, 30.6, -34, brass, NO);
    P.cyl(1.3, 1.6, 4, 0, 38, -34, brass, { seg: 10, hull: false });
    P.cyl(1.9, 1.3, 1.2, 0, 40.6, -34, brass, { seg: 10, hull: false });
    P.smoke(0, 41.4, -34);
  },
};

// ================================================================ 童话蘑菇屋 mushroom
// Cream stems (pal.wall) under dotted caps (pal.roof, dots in pal.accent), twig and bark timber in
// pal.trim, moss, glowing berries and fireflies.

const MUC = {
  bark: 0x7a5a3e, barkD: 0x5e4430, moss: 0x7fb55e, mossD: 0x5f9a48, stone: 0xd6cdbd, leaf: 0x5f9e4a, glowW: 0xffc66e,
  glass: 0x9abab4, wicker: 0xc9a066, honey: 0xf0a830, water: 0x6fc3cf, straw: 0xd8b25a, fern: 0x6faa50, dark: 0x3a2a22,
  steel: 0xb5bcc4, cut: 0xd9b98a, firefly: 0xd8ff7a, silk: 0xe8f0f4, knob: 0xd9b04a, pink: 0xe9a8d8,
};

const mushroom = {
  /** 树桩木工坊: a hollow stump workshop under a dotted cap, a bench under a leaf awning with a wheel being made, logs, a branch derrick */
  yard(P, K) {
    const { wall: stem, trim: wood } = K, sx = -16, sz = -26;
    P.cyl(12.6, 12.8, 1.4, sx, 0.7, sz, MUC.moss, { seg: 11, hull: false });
    P.cyl(11, 12, 18, sx, 9, sz, MUC.bark, { seg: 11, mat: MAT.bark, uv: uvWall });
    P.cyl(11.4, 11.4, 1.4, sx, 18.2, sz, MUC.moss, { seg: 11, hull: false });
    P.cyl(8, 9, 5, sx, 21, sz, stem, { seg: 11, mat: MAT.wall, uv: uvWall });
    K.cap(sx, 24.5, sz, 15, 9, { stemR: 8, gillH: 1.5, spots: 6 });
    K.door(sx, sz + 11.7, 6, 11, 0, wood, MUC.barkD, { arch: true, knob: MUC.knob });
    for (const a of [-0.75, 0.75]) K.round(sx + Math.sin(a) * 11.5, 11, sz + Math.cos(a) * 11.5, 1.9, a, wood, MUC.glass, 1);
    P.cyl(1, 1.2, 8, sx + 8, 31, sz - 4, stem, { seg: 6, hull: false });
    K.orb(2.2, 1.4, 2.2, sx + 8, 35, sz - 4, K.sn(K.roof), { dome: true, seg: 8, rows: 2, hull: false });
    P.smoke(sx + 8, 35.4, sz - 4);
    // the bench under a leaf on twig posts: a cart wheel in the making, a saw, a mallet
    for (const [x, z] of [[1, -18], [15, -18], [1, -30], [15, -30]]) P.beam([x, 0, z], [x + (x < 8 ? 0.6 : -0.6), 15.4, z + (z > -24 ? -0.6 : 0.6)], 1, MUC.bark, false);
    const leafPts = [[-12, 0], [-8, -4.8], [-1, -7.4], [6, -6], [11.5, -1.2], [12.6, 0.4], [6, 6], [-1, 7.4], [-8, 4.8]];
    K.prism(leafPts, 0.9, 8, 16.4, -24, K.sn(MUC.leaf), { rx: -PI / 2 + 0.1, hull: undefined });
    P.beam([-4, 17.1, -24], [20.6, 16.4, -24], 0.55, MUC.mossD, false);
    for (const x of [0, 6, 12]) for (const s of [-1, 1]) P.beam([x, 17, -24], [x + 3.4, 16.8, -24 + s * 5], 0.3, MUC.mossD, false);
    P.beam([-4, 17.1, -24], [-6.2, 15.6, -24.6], 0.5, MUC.mossD, false);
    P.box(12, 1.2, 5, 8, 8, -23, wood, { mat: MAT.wood, uv: uvWall, hull: false });
    for (const x of [3.5, 12.5]) P.cyl(1.4, 1.7, 7.4, x, 3.7, -23, MUC.bark, { seg: 6, hull: false });
    K.ring(2.6, 0.45, 5, 11.7, -23, wood, { tube: 3, seg: 10 });
    for (const a of [0, PI / 3, -PI / 3]) P.box(0.4, 5, 0.4, 5, 11.7, -23, MUC.barkD, { rz: a, hull: false });
    P.box(5, 1.6, 0.2, 10.5, 9.2, -21.6, MUC.steel, { rz: 0.2, hull: false });
    P.box(1.6, 1.2, 0.8, 13.4, 9.6, -21.6, wood, NO);
    P.box(1.4, 1.4, 2.6, 11, 9.3, -24.4, MUC.barkD, NO);
    // the log pile with pale cut ends
    for (const [x, y] of [[24, 1.8], [27.8, 1.8], [31.6, 1.8], [25.9, 5], [29.7, 5], [27.8, 8.2]]) {
      P.cyl(1.8, 1.8, 16, x, y, -16, MUC.bark, { rx: PI / 2, seg: 7, mat: MAT.bark, uv: uvWall, hull: false });
      K.disc(1.6, x, y, -7.95, MUC.cut, { seg: 7 });
    }
    if (K.snow) P.box(6, 0.6, 15, 27.8, 10.2, -16, SNOW, NO);
    // a sawhorse with a log half sawn through, sawdust under it; a barrow of acorns
    for (const x of [25.5, 34.5]) for (const s of [-1, 1]) P.beam([x, 0, -28.5 + s * 2.6], [x, 8.4, -28.5 - s * 1.2], 0.9, MUC.barkD, false);
    P.cyl(2, 2, 14, 30, 8.8, -28.5, MUC.bark, { rz: PI / 2, seg: 7, mat: MAT.bark, uv: uvWall, hull: false });
    for (const s of [-1, 1]) K.disc(1.8, 30 + s * 7.02, 8.8, -28.5, MUC.cut, { ry: s * PI / 2, seg: 7 });
    P.box(0.3, 4.4, 7, 31.2, 11.4, -28.5, MUC.steel, { rx: 0.3, hull: false });
    P.box(1, 1.6, 2.2, 31.2, 13.8, -24.6, wood, { rx: 0.3, hull: false });
    K.orb(2.6, 0.7, 2.2, 31, 0.3, -28.5, MUC.cut, { seg: 6, rows: 2, hull: false });
    P.box(6, 2.2, 4.6, 36, 3, -36, wood, { rz: -0.12, hull: false });
    P.cyl(1.8, 1.8, 0.8, 32.6, 1.8, -36, MUC.barkD, { rx: PI / 2, seg: 8, hull: false });
    for (const s of [-1, 1]) P.beam([38.6, 3.6, -36 + s * 1.8], [39.4, 0, -36 + s * 1.8], 0.6, MUC.barkD, false);
    for (const [dx, dz] of [[-1.4, 0.6], [0.4, -0.8], [1.6, 0.8], [-0.2, 1]]) K.orb(0.9, 1.1, 0.9, 36 + dx, 4.6, -36 + dz, 0x9a6a3e, { seg: 5, rows: 3, hull: false });
  },

  /** 蜂蜜水车坊: a honey mill — a mushroom house turned by a waterwheel on a stalk flume, straw skeps on a log, a honey press */
  engine(P, K) {
    const { wall: stem, trim: wood } = K, mx = -6, mz = -30;
    P.cyl(13.6, 14, 1.4, mx, 0.7, mz, MUC.moss, { seg: 12, hull: false });
    P.cyl(11, 12.6, 22, mx, 11, mz, stem, { seg: 12, mat: MAT.wall, uv: uvWall, lines: true });
    K.cap(mx, 24.5, mz, 17.5, 11, { stemR: 10.5, gillH: 2.4, spots: 7, spotR: 2.6 });
    K.door(mx, mz + 12.2, 5.4, 11, 0, wood, MUC.barkD, { arch: true, knob: MUC.knob });
    K.round(mx + Math.sin(0.8) * 11.6, 14, mz + Math.cos(0.8) * 11.6, 2.4, 0.8, wood, MUC.honey, 1, 6);
    K.round(mx + Math.sin(-0.7) * 11.9, 9, mz + Math.cos(-0.7) * 11.9, 1.9, -0.7, wood, MUC.glass, 1);
    P.cyl(1.1, 1.3, 9, mx + 7, 34, mz - 5, stem, { seg: 6, hull: false });
    K.orb(2.4, 1.5, 2.4, mx + 7, 38.4, mz - 5, K.sn(K.roof), { dome: true, seg: 8, rows: 2, hull: false });
    P.smoke(mx + 7, 38.8, mz - 5);
    // the waterwheel on the right, its axle into the house through a wooden gear
    const wx = 12.5, wy = 11, R = 9.5;
    for (let i = 0; i < 10; i++) {
      const a0 = i * TAU / 10, a1 = (i + 1) * TAU / 10, am = a0 + TAU / 20;
      P.beam([wx, wy + Math.cos(a0) * R, mz + Math.sin(a0) * R], [wx, wy + Math.cos(a1) * R, mz + Math.sin(a1) * R], 1.2, wood, false);
      P.box(2.8, 2.8, 0.8, wx, wy + Math.cos(am) * (R - 1.2), mz + Math.sin(am) * (R - 1.2), MUC.bark, { rx: am, hull: false });
    }
    for (let i = 0; i < 3; i++) P.box(1.1, 2 * R, 1.1, wx, wy, mz, MUC.barkD, { rx: i * PI / 3, hull: false });
    P.cyl(1.1, 1.1, 8, 9, wy, mz, wood, { rz: PI / 2, seg: 8, hull: false });
    K.gear(3.6, 10, 0.9, 6.4, wy, mz, wood, { ry: PI / 2 });
    // the flume: a split green stalk on twig trestles, water spilling onto the paddles, the tailrace
    P.box(3.4, 0.8, 12.5, wx, 22, -38.25, MUC.fern, { hull: false });
    for (const s of [-1, 1]) P.box(0.5, 1.6, 12.5, wx + s * 1.6, 22.8, -38.25, MUC.fern, NO);
    P.box(2.4, 0.3, 12.5, wx, 22.5, -38.25, MUC.water, NO);
    P.box(2.4, 3, 0.5, wx, 21, -31.8, MUC.water, NO);
    P.beam([wx - 1, 0, -43.5], [wx, 21.6, -43.5], 1, MUC.bark, false);
    P.beam([wx + 2, 0, -43], [wx, 17, -43.5], 0.8, MUC.bark, false);
    P.box(4, 0.4, 13, wx, 0.3, mz, MUC.water, NO);
    // straw skeps on a log bench
    P.cyl(1.6, 1.6, 13, -16, 1.6, -13.5, MUC.bark, { rz: PI / 2, seg: 7, mat: MAT.bark, uv: uvWall, hull: false });
    for (const x of [-20, -16, -12]) {
      K.orb(2.3, 3, 2.3, x, 3.2, -13.5, MUC.straw, { dome: true, seg: 8, rows: 4, hull: false });
      P.cyl(2.25, 2.25, 0.5, x, 4.4, -13.5, mix(MUC.straw, 0x000000, 0.25), { seg: 8, hull: false });
      K.disc(0.55, x, 3.8, -11.25, MUC.dark, { seg: 6 });
    }
    // the honey press and jars of honey that glow at night
    for (const x of [17, 23]) P.box(1, 9, 1, x, 4.5, -13, wood, NO);
    P.box(7, 1.2, 1.4, 20, 9.2, -13, wood, NO);
    P.cyl(0.5, 0.5, 5, 20, 6.6, -13, MUC.barkD, { seg: 6, hull: false });
    P.box(4.4, 0.8, 4, 20, 4.2, -13, wood, NO);
    P.cyl(2.6, 2.4, 2.6, 20, 1.3, -13, MUC.bark, { seg: 8, hull: false });
    P.box(5, 0.4, 0.4, 20, 8.4, -13, MUC.barkD, NO);
    for (const x of [16.8, 19, 21.2]) {
      K.glassCyl(0.9, 2.4, x, 1.2, -9.8, MUC.honey, 1);
      P.cyl(1, 1, 0.5, x, 2.6, -9.8, wood, { seg: 8, hull: false });
    }
  },

  /** 书塔蘑菇屋: a mushroom house with lit round windows, a tower of giant books with a ladder, a toadstool and a lantern on top */
  library(P, K) {
    const { wall: stem, roof: cap, trim: wood, accent: dot } = K, lx = -3, lz = -30;
    P.cyl(14.5, 15, 1.2, lx, 0.6, lz, MUC.moss, { seg: 12, hull: false });
    P.cyl(12, 13.6, 22, lx, 11, lz, stem, { seg: 12, mat: MAT.wall, uv: uvWall, lines: true });
    K.cap(lx, 24.5, lz, 18, 12, { stemR: 11.5, gillH: 2.4, spots: 7, spotR: 2.6 });
    K.door(lx, lz + 13.2, 5.6, 11, 0, wood, MUC.barkD, { arch: true, knob: MUC.knob });
    for (const [a, y] of [[-0.75, 9], [0.75, 9], [0.35, 17.5]]) K.round(lx + Math.sin(a) * 12.6, y, lz + Math.cos(a) * 12.6, 1.9, a, wood, MUC.glowW, 1);
    // a signpost by the door: an open book painted on a board
    const sx = lx - 9.6, sz = lz + 14;
    P.beam([sx, 0, sz], [sx + 0.3, 12, sz], 0.8, MUC.bark, false);
    P.box(6, 4.4, 0.5, sx + 0.3, 10.4, sz + 0.6, wood, NO);
    for (const s of [-1, 1]) P.box(2.5, 3.2, 0.3, sx + 0.3 + s * 1.35, 10.4, sz + 0.95, 0xf6efe0, { rz: s * 0.12, hull: false });
    P.box(0.4, 3.6, 0.35, sx + 0.3, 10.4, sz + 1.05, dot, NO);
    // the book tower, a ladder against it, a toadstool and a lantern berry on the top book
    const jackets = [cap, wood, dot, MUC.moss, mix(stem, 0x6b4a35, 0.45)];
    let y = 0;
    for (let i = 0; i < 5; i++) {
      const w = 16 - i * 0.9, d = 11 - i * 0.55, h = 4.2 + ((i * 2) % 3) * 0.4;
      K.book(29, y, -23, w, h, d, [0.15, -0.08, 0.12, -0.14, 0.05][i], jackets[i], { band: MUC.knob });
      y += h;
    }
    if (K.snow) P.box(10, 0.5, 7.4, 29, y + 0.25, -23, SNOW, NO);
    K.shroom(31.5, -24, 3.4, 2.8, y);
    P.beam([26, y, -22], [25.4, y + 6, -21.4], 0.4, MUC.bark, false);
    K.orb(1.1, 1.4, 1.1, 25.4, y + 4.6, -21.4, MUC.glowW, { seg: 6, rows: 4, lit: 4 });
    for (const z of [-27, -21]) P.beam([19.8, 0, z], [21.6, 20, z + 0.3], 0.6, MUC.bark, false);
    for (let k = 1; k <= 4; k++) P.box(0.5, 0.5, 6, 19.8 + 1.8 * k / 5, 20 * k / 5, -23.85, MUC.barkD, NO);
    // moss cushions where the readers sit
    P.near(() => { for (const x of [-11, 11]) K.orb(5, 1.3, 4, x, 0, -0.5, MUC.moss, { dome: true, seg: 8, rows: 2, hull: false }); });
  },

  /** 萤火虫观星台: a slender toadstool whose flat cap is a railed platform with a telescope; fireflies on grass stems, lanterns, a spiral stair */
  observatory(P, K) {
    const { wall: stem, roof: cap, trim: wood, accent: dot } = K, cz = -30;
    P.cyl(13, 14, 1.2, 0, 0.6, cz, MUC.moss, { seg: 12, hull: false });
    P.cyl(5.5, 8, 30, 0, 15, cz, stem, { seg: 10, mat: MAT.wall, uv: uvWall, lines: true });
    P.cyl(15.5, 5.6, 3.5, 0, 28.25, cz, mix(stem, 0x8c535c, 0.3), { seg: 14, hull: false });
    K.orb(16, 3, 16, 0, 30, cz, K.sn(cap), { dome: true, seg: 14, rows: 3 });
    for (let k = 0; k < 6; k++) K.spot(0, 30, cz, 16, 3, 16, 0.4 + k * TAU / 6, 0.25, 2, dot);
    // the twig rail round the back of the platform
    const rail = [];
    for (let k = 0; k <= 6; k++) { const a = 0.9 + k * (TAU - 1.8) / 6; rail.push([Math.sin(a) * 13.6, Math.cos(a) * 13.6]); }
    for (const [i, [x, z]] of rail.entries()) {
      const y0 = 30 + 3 * Math.sqrt(Math.max(0, 1 - (13.6 / 16) ** 2));
      P.beam([x, y0 - 0.3, cz + z], [x, y0 + 4.4, cz + z], 0.6, MUC.bark, false);
      if (i) P.beam([rail[i - 1][0], y0 + 4, cz + rail[i - 1][1]], [x, y0 + 4, cz + z], 0.5, MUC.bark, false);
    }
    // the telescope on its tripod
    const head = [0, 39, cz + 5];
    for (const a of [0, TAU / 3, 2 * TAU / 3]) P.beam(head, [Math.sin(a) * 3, 32.8, cz + 5 + Math.cos(a) * 3], 0.6, wood, false);
    const tilt = 0.75, dir = [0, Math.cos(tilt), Math.sin(tilt)], at = (t) => [0, 39 + dir[1] * t, cz + 4 + dir[2] * t];
    P.cyl(1.7, 1.2, 12, ...at(4), wood, { rx: tilt, seg: 8, hull: false });
    P.cyl(2, 2, 0.8, ...at(9.8), MUC.knob, { rx: tilt, seg: 8, hull: false });
    P.beam([0, 33, cz - 12], [0, 45, cz - 12.6], 0.6, MUC.bark, false);
    P.star(2, 0, 46.4, cz - 12.6, dot);
    // the spiral stair up the stem, the little door
    for (let k = 0; k < 10; k++) {
      const a = -PI * 0.55 + k * 0.58, y = 2.4 + k * 2.6, r = 8 - 2.5 * y / 30 + 2;
      P.box(2.6, 0.8, 4, Math.sin(a) * r, y, cz + Math.cos(a) * r, wood, { ry: a, hull: false });
    }
    K.door(0, cz + 7.7, 4, 8, 0, wood, MUC.barkD, { arch: true });
    for (const a of [0.9, -1]) K.round(Math.sin(a) * 6.7, 18, cz + Math.cos(a) * 6.7, 1.3, a, wood, MUC.glowW, 1, 8);
    // fireflies on curling grass stems, lantern berries hanging from the cap
    for (const [x, z, h] of [[-12, cz + 8, 14], [12.5, cz + 7, 18], [-14, cz - 7, 20], [13.5, cz - 8, 13], [-6, cz - 14, 16]]) {
      const top = [x + 0.6, h, z + 1.2];
      P.beam([x, 0, z], [x + 1, h * 0.6, z + 0.4], 0.5, MUC.fern, false);
      P.beam([x + 1, h * 0.6, z + 0.4], top, 0.4, MUC.fern, false);
      K.orb(0.9, 0.9, 0.9, top[0], top[1] + 0.8, top[2], MUC.firefly, { seg: 6, rows: 4, lit: 4 });
    }
    for (const a of [0.9, -0.9, 2.7]) {
      const x = Math.sin(a) * 14.5, z = cz + Math.cos(a) * 14.5;
      P.beam([x, 29.8, z], [x, 25.6, z], 0.2, MUC.silk, false);
      K.orb(1.1, 1.4, 1.1, x, 24.4, z, MUC.glowW, { seg: 6, rows: 4, lit: 4 });
    }
    K.shroom(9, cz + 9, 2.4, 2, 0);
    K.shroom(-10, cz - 10, 3, 2.4, 0);
  },

  /** 花茎天线: a little mushroom hut with a trumpet-flower horn, a tall flower stalk arching over hung with bells, a blinking bud */
  radioHut(P, K) {
    const { wall: stem, roof: cap, trim: wood, accent: dot } = K, hx = -4, hz = -26;
    P.cyl(10.4, 10.5, 1, hx, 0.5, hz, MUC.moss, { seg: 12, hull: false });
    P.cyl(8.2, 9.2, 23, hx, 11.5, hz, stem, { seg: 12, mat: MAT.wall, uv: uvWall, lines: true });
    K.cap(hx, 24.4, hz, 13.4, 9.6, { stemR: 8.2, gillH: 1.4, spots: 6, spotR: 2 });
    K.door(hx - 1, hz + 8.9, 4.6, 9.6, 0, wood, MUC.barkD, { arch: true, knob: MUC.knob });
    for (const [a, y] of [[0.9, 9.5], [-0.5, 17]]) K.round(hx + Math.sin(a) * 8.6, y, hz + Math.cos(a) * 8.6, 1.9, a, wood, MUC.glowW, 1);
    // the trumpet-flower horn on the side
    P.beam([hx - 8.6, 3, hz + 1], [hx - 9.6, 9, hz + 1], 0.6, MUC.fern, false);
    P.cyl(2.6, 0.4, 4.2, hx - 10.6, 10.6, hz + 1, dot, { rz: 0.75, seg: 10, hull: false });
    P.cyl(1.2, 1.2, 0.3, hx - 12, 11.9, hz + 1, MUC.knob, { rz: 0.75, seg: 8, hull: false });
    // the flower stalk: a mossy mound, three bends, leaves, an arching top with bells, a blinking bud
    const fx = 21, fz = hz;
    K.orb(4.2, 2, 4.2, fx, 0, fz, MUC.moss, { dome: true, seg: 8, rows: 2, hull: false });
    const pts = [[fx, 1, fz], [fx - 1.2, 40, fz + 1], [fx + 0.8, 80, fz - 0.6], [fx - 0.5, 104, fz + 0.5]];
    for (let i = 0; i < 3; i++) P.beam(pts[i], pts[i + 1], 1.6 - i * 0.3, MUC.fern, i === 0);
    for (const [y, s] of [[18, 1], [36, -1], [60, 1]]) K.orb(4.4, 0.6, 1.8, fx + s * 3.6, y, fz, MUC.leaf, { rz: -s * 0.5, seg: 8, rows: 3, hull: false });
    const arc = [[fx - 0.5, 104, fz + 0.5], [fx - 5, 110, fz + 0.5], [fx - 10, 109.4, fz + 0.5], [fx - 13, 105.6, fz + 0.5]];
    for (let i = 0; i < 3; i++) P.beam(arc[i], arc[i + 1], 0.9 - i * 0.15, MUC.fern, false);
    for (const [i, t] of [0.35, 0.6, 0.85].entries()) {
      const seg = Math.min(2, Math.floor(t * 3)), p = lerp3(arc[seg], arc[seg + 1], t * 3 - seg), by = p[1] - 3;
      P.beam(p, [p[0], by + 1.9, p[2]], 0.25, MUC.fern, false);
      P.cyl(1, 3, 3.8, p[0], by, p[2], K.sn(cap), { seg: 8, hull: false });
      P.cyl(3.1, 3.1, 0.4, p[0], by - 1.9, p[2], 0xffffff, { seg: 8, hull: false });
      K.orb(0.8, 0.8, 0.8, p[0], by - 2.7, p[2], MUC.glowW, { seg: 5, rows: 3, lit: 4 });
      if (i === 1) K.orb(2.2, 0.5, 1.2, p[0] + 0.6, p[1] + 0.6, p[2], MUC.leaf, { rz: 0.4, seg: 6, rows: 2, hull: false });
    }
    K.orb(1.3, 1.8, 1.3, fx - 5, 111.6, fz + 0.5, 0xff6a5a, { seg: 6, rows: 4, lit: 5 });
    // spider-silk lines from the stalk to the hut
    for (const s of [-1, 1]) P.beam([fx - 0.6, 66, fz], [hx + s * 1.5, 33.6, hz], 0.2, MUC.silk, false);
    K.shroom(9, -16.4, 2.6, 2, 0);
  },

  /** 蘑菇会堂: a broad oval mushroom hall, a double arched door with a bell over it, banners from the cap, lanterns, a fairy ring */
  guild(P, K) {
    const { wall: stem, roof: cap, trim: wood, accent: dot } = K, gz = -30, kz = 0.74;
    K.ecyl(20.6, 21, 1.2, 0, 0.6, gz, MUC.moss, kz, { seg: 14, hull: false });
    K.ecyl(18.6, 20, 22, 0, 11, gz, stem, kz, { seg: 14, mat: MAT.wall, lines: true });
    K.cap(0, 24.5, gz, 25, 14, { Rz: 19, stemR: 18.6, gillH: 2.2, spots: 6, spotR: 3.2, seg: 14 });
    K.shroom(4, gz - 3, 3, 3, 38);
    P.cyl(1.2, 1.4, 6, -9, 37, gz - 6, stem, { seg: 6, hull: false });
    K.orb(2.4, 1.5, 2.4, -9, 40, gz - 6, K.sn(cap), { dome: true, seg: 8, rows: 2, hull: false });
    P.smoke(-9, 40.4, gz - 6);
    // the double door, the bell hung from a twig arch over it
    const fz = gz + 20 * kz - 0.4;
    K.door(0, fz, 8, 12, 0, wood, MUC.barkD, { arch: true });
    P.box(0.4, 8, 0.3, 0, 4, fz + 0.75, MUC.dark, NO);
    for (const s of [-1, 1]) P.box(0.6, 0.6, 0.5, s * 1, 5.6, fz + 0.85, MUC.knob, NO);
    P.beam([-6, 16, fz - 1.2], [0, 20.2, fz + 1.2], 0.6, MUC.bark, false);
    P.beam([0, 20.2, fz + 1.2], [6, 16, fz - 1.2], 0.6, MUC.bark, false);
    P.beam([0, 20, fz + 1.2], [0, 18.6, fz + 1.2], 0.2, MUC.barkD, false);
    P.cyl(0.8, 2, 2.6, 0, 17.4, fz + 1.2, MUC.knob, { seg: 8, hull: false });
    K.orb(0.5, 0.5, 0.5, 0, 15.9, fz + 1.2, MUC.dark, { seg: 5, rows: 3, hull: false });
    // banners from the cap rim, lanterns, round windows
    for (const s of [-1, 1]) {
      const x = s * 13, a = s * 0.62, z = gz + 14.4 * Math.sqrt(1 - (13 / 19.6) ** 2) + 0.6;
      P.box(4.2, 12, 0.4, x, 17.6, z, dot, { ry: a, hull: false });
      K.disc(1.3, x + Math.sin(a) * 0.25, 18.6, z + Math.cos(a) * 0.25, K.roof, { ry: a, seg: 8 });
      P.beam([s * 6.5, 23.6, gz + 16.6], [s * 6.5, 21.4, gz + 16.6], 0.2, MUC.barkD, false);
      K.orb(1.2, 1.5, 1.2, s * 6.5, 20.2, gz + 16.6, MUC.glowW, { seg: 6, rows: 4, lit: 4 });
      K.round(s * 9.4, 11, gz + 14.4 * Math.sqrt(1 - (9.4 / 19.4) ** 2), 1.8, s * 0.42, wood, MUC.glass, 1);
      // and round the back, so the hall is lived in from every side
      K.round(s * 12, 13, gz - 14.4 * Math.sqrt(1 - (12 / 19.4) ** 2), 1.8, PI - s * 0.75, wood, MUC.glowW, 1);
    }
    // the quest board: a leaf pinned on a twig stand, notes on it
    for (const x of [13.6, 18.4]) P.beam([x, 0, gz + 12.4], [x, 11, gz + 12.6], 0.6, MUC.bark, false);
    K.orb(3.4, 4.2, 0.4, 16, 8, gz + 13, MUC.leaf, { ry: -0.5, seg: 8, rows: 3, hull: false });
    for (const [dx, dy, c] of [[-1, 9, 0xfff4d6], [1, 8.4, 0xffe07a], [-0.2, 6.4, 0xfff4d6]]) P.box(1.6, 1.8, 0.3, 16 + dx * 0.88, dy, gz + 13.2 + dx * 0.48, c, { ry: -0.5, hull: false });
    // a fairy ring of toadstools round the sides
    for (const [x, z, h, r] of [[-22.4, gz + 3, 3, 2.4], [-21, gz - 9, 2.4, 2], [21.6, gz - 6, 3.4, 2.6], [-14, gz - 14.2, 2.6, 2.2]]) K.shroom(x, z, h, r, 0);
  },
};

const style = (look, models) => Object.fromEntries(Object.entries(models).map(([kind, fn]) => [kind, (P, o = {}) => fn(P, tools(P, look, o.pal, o.snow))]));

/** look → { kind → builder(P, { pal, snow, look }) } for workLooks.js */
export const NORTH_WORKS = {
  nordic: style("nordic", nordic),
  mediterranean: style("mediterranean", mediterranean),
  steampunk: style("steampunk", steampunk),
  mushroom: style("mushroom", mushroom),
};

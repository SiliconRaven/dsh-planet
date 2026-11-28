/**
 * A tiny modelling kit: parts are made in a local frame (+Z = front, y = 0 on the ground), then
 * `flush(x, y, z, yaw)` moves them onto the island and sorts them into the island's lists:
 *   toon   cel-shaded parts (one merged mesh per planet)
 *   hull   their inverted-hull outlines (ink from the part's colour)
 *   lines  crease lines along hard edges (walls, roofs)
 *   glass  windows and lamps: day glass, warm at night (aLit 1: when the island is lively, 2: always)
 * Nothing here knows about houses or props; houses.js and props.js use it.
 */
import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, EdgesGeometry, PlaneGeometry } from "three";
import { MAT, T, hullOf, mk, prep } from "./geo.js";

export const INK = 0x15132a;
const _a = new Color(), _b = new Color();
/** The outline colour for a part of colour `hex`: ink pulled a little toward the part's own hue. */
export const inkOf = (hex) => _a.set(INK).lerp(_b.set(hex).multiplyScalar(0.42), 0.36).clone();

export function makeKit(out) {
  let local = [];
  /** the next flush bends as one object based here (island-local [x, y, z]), see bend.js */
  let pinned = null;
  const kit = {
    out,
    /** a finished part in the local frame: { hull: bool|geometry, ink, w, lines } */
    add(g, opt = {}) { local.push({ g, opt, kind: "toon" }); return g; },
    part(geo, col, mat = MAT.plain, uv = null, opt = {}) {
      const g = mk(geo, col, mat, uv);
      return kit.add(g, { ink: typeof col === "number" ? col : 0x777777, ...opt });
    },
    box(w, h, d, at, col, mat = MAT.plain, uv = null, opt) { return kit.part(T(new BoxGeometry(w, h, d), at), col, mat, uv, opt); },
    cyl(r0, r1, h, at, col, seg = 8, mat = MAT.plain, uv = null, opt) { return kit.part(T(new CylinderGeometry(r0, r1, h, seg), at), col, mat, uv, opt); },
    cone(r, h, at, col, seg = 8, mat = MAT.plain, uv = null, opt) { return kit.part(T(new ConeGeometry(r, h, seg), at), col, mat, uv, opt); },
    /** a beam from a to b, square section t */
    beam(a, b, t, col, mat = MAT.wood, opt) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      const g = new BoxGeometry(t, len, t);
      g.rotateX(Math.acos(Math.max(-1, Math.min(1, dy / len))));
      g.rotateY(Math.atan2(dx, dz));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      return kit.part(g, col, mat, (x, y, z) => [x + z, y], { w: 0.8, ...opt });
    },
    /** a glass pane w × h facing +Z (rotate it with at.yaw), lit: 0 never, 1 lively islands at night, 2 always warm */
    pane(w, h, at, color, lit = 1) {
      const g = new PlaneGeometry(w, h);
      T(g, at);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      const n = g.attributes.position.count;
      const c = new Color(color), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new BufferAttribute(col, 3));
      g.setAttribute("aLit", new BufferAttribute(new Float32Array(n).fill(lit), 1));
      local.push({ g, kind: "glass" });
      return g;
    },
    /** any shape as glass (round windows, lantern globes): keeps its uv for the glints */
    glassGeo(g, at, color, lit = 1) {
      T(g, at);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute("uv", new BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(0.5), 2));
      const n = g.attributes.position.count;
      const c = new Color(color), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new BufferAttribute(col, 3));
      g.setAttribute("aLit", new BufferAttribute(new Float32Array(n).fill(lit), 1));
      if (!g.index) { const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new BufferAttribute(idx, 1)); }
      local.push({ g, kind: "glass" });
      return g;
    },
    /** a glowing box (lamp, lantern, flame): glass material, uv over each face */
    glow(w, h, d, at, color, lit = 2) {
      const g = new BoxGeometry(w, h, d);
      T(g, at);
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
      const n = g.attributes.position.count;
      const c = new Color(color), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new BufferAttribute(col, 3));
      g.setAttribute("aLit", new BufferAttribute(new Float32Array(n).fill(lit), 1));
      local.push({ g, kind: "glass" });
      return g;
    },
    /**
     * The next flush is one object standing at (x, y, z) (island-local): it is tilted with the planet as
     * a whole (bend.js). A flush at a place is that already; parts made in island coordinates and
     * flushed in place (flush() with no place) bend vertex by vertex unless pinned first.
     */
    pin(x, y, z) { pinned = [x, y, z]; return kit; },
    /** move everything made since the last flush onto the island */
    flush(x = 0, y = 0, z = 0, yaw = 0) {
      const anchor = pinned ?? (x || z ? [x, y, z] : null);
      pinned = null;
      for (const { g, opt, kind } of local) {
        if (yaw) g.rotateY(yaw);
        g.translate(x, y, z);
        if (anchor) g.userData = { ...g.userData, anchor };
        if (kind === "glass") { out.glass.push(g); continue; }
        out.toon.push(g);
        // (tiny parts get no outline: at any distance it would be a dark smudge, and it doubles their triangles)
        if (opt.hull !== false && out.hull && opt.hull === undefined) {
          if (!g.boundingSphere) g.computeBoundingSphere();
          if (g.boundingSphere.radius < (opt.minHull ?? 0.0045)) continue;
        }
        if (opt.hull !== false && out.hull) {
          let src = g;
          if (opt.hull && opt.hull !== true) { src = prep(opt.hull); if (yaw) src.rotateY(yaw); src.translate(x, y, z); }
          const h = hullOf(src, inkOf(opt.ink ?? 0x777777), opt.w ?? 1);
          if (anchor) h.userData = { ...h.userData, anchor };
          out.hull.push(h);
        }
        if (opt.lines && out.lines) { const l = new EdgesGeometry(g, 30); if (anchor) l.userData = { ...l.userData, anchor }; out.lines.push(l); }
      }
      local = [];
    },
    /** squash what was made since the last flush to k of its height (the overview of a tall house) */
    squash(k) { if (k !== 1) for (const { g } of local) g.scale(1, k, 1); return kit; },
    /** drop what was made since the last flush (it did not fit) */
    discard() { for (const { g } of local) g.dispose(); local = []; pinned = null; },
  };
  return kit;
}

/** uv helpers for the procedural paints */
export const UV = {
  wall: (x, y, z) => [x + z, y],
  wood: (x, y, z) => [x + z, y],
  woodAlong: (x, y, z) => [z * 3, x],
  stone: (x, y, z) => [x + z, y],
  bark: (x, y, z) => [Math.atan2(z, x), y],
};

/**
 * One BatchedMesh per world material whose islands can be swapped one at a time (M3b-2: a makeover or
 * a level-up rebuilds one island without touching the others, and nothing flickers). Each island
 * (and each bridge) is its own geometry + instance; `set(id, geometry)` replaces it in place when it
 * fits the room reserved for it, else frees it and appends the new one (compacting or growing the
 * buffers when the tail is full). Only the changed ranges are uploaded.
 */
import { BatchedMesh } from "three";

const HEAD = 1.15; // room reserved per geometry for a slightly bigger rebuild

export function createBatch(scene, material, { name = "", cast = false, receive = false, depth = null, lodKey = "detail" } = {}) {
  let bm = null;
  const ids = new Map(); // id → { gid, iid }
  let visibleWanted = true;
  function make(nv, ni, ninst) {
    const m = new BatchedMesh(ninst, nv, ni, material);
    m.perObjectFrustumCulled = true;
    m.sortObjects = false;
    m.frustumCulled = false;
    m.castShadow = cast;
    m.receiveShadow = receive;
    if (depth) m.customDepthMaterial = depth;
    m.name = name;
    m.userData.lodKey = lodKey;
    m.visible = visibleWanted;
    scene.add(m);
    return m;
  }
  function room(nv, ni) {
    if (!bm) return false;
    return bm.unusedVertexCount >= nv && bm.unusedIndexCount >= ni;
  }
  function grow(nv, ni) {
    bm.optimize();
    // three r170: optimize() moves its "next free" marks only while it walks the geometries still in
    // use, so with none left (the batch's one island replaced) they stay at the end of the old data;
    // the buffer resized below would then be smaller than that mark and addGeometry would overflow
    if (ids.size === 0 && "_nextVertexStart" in bm) { bm._nextVertexStart = 0; bm._nextIndexStart = 0; }
    if (room(nv, ni)) return;
    let usedV = 0, usedI = 0;
    for (const { gid } of ids.values()) { const r = bm.getGeometryRangeAt(gid); usedV = Math.max(usedV, r.vertexStart + r.reservedVertexCount); usedI = Math.max(usedI, r.indexStart + r.reservedIndexCount); }
    bm.setGeometrySize(Math.ceil((usedV + nv) * 1.4) + 1024, Math.ceil((usedI + ni) * 1.4) + 2048);
  }
  const api = {
    get mesh() { return bm; },
    /** Put island `id`'s geometry (in the world frame; ownership passes here, it is disposed) or remove it (null). */
    set(id, g) {
      const cur = ids.get(id);
      if (cur && g) {
        const r = bm.getGeometryRangeAt(cur.gid);
        if (g.attributes.position.count <= r.reservedVertexCount && g.index.count <= r.reservedIndexCount) {
          bm.setGeometryAt(cur.gid, g);
          g.dispose();
          return;
        }
      }
      if (cur) { bm.deleteInstance(cur.iid); bm.deleteGeometry(cur.gid); ids.delete(id); }
      if (!g) return;
      const nv = Math.ceil(g.attributes.position.count * HEAD) + 16, ni = Math.ceil(g.index.count * HEAD) + 48;
      if (!bm) bm = make(Math.max(65536, nv * 4), Math.max(131072, ni * 4), 64);
      if (!room(nv, ni)) grow(nv, ni);
      if (bm.instanceCount + 1 > bm.maxInstanceCount) bm.setInstanceCount(Math.max(64, bm.maxInstanceCount * 2));
      const gid = bm.addGeometry(g, nv, ni);
      const iid = bm.addInstance(gid);
      ids.set(id, { gid, iid });
      g.dispose();
    },
    has: (id) => ids.has(id),
    ids: () => ids.keys(),
    setVisibleAt(id, v) { const cur = ids.get(id); if (cur && bm.getVisibleAt(cur.iid) !== v) bm.setVisibleAt(cur.iid, v); },
    set visible(v) { visibleWanted = v; if (bm) bm.visible = v; },
    get visible() { return visibleWanted; },
    triangles() {
      if (!bm) return 0;
      let n = 0;
      for (const { gid } of ids.values()) n += bm.getGeometryRangeAt(gid).count / 3;
      return Math.round(n);
    },
    dispose() { if (bm) { scene.remove(bm); bm.dispose(); bm = null; } ids.clear(); },
  };
  return api;
}

// 3D overlays for Inspect mode (hover/selected building outline) and Build mode (translucent green/red
// placement preview + footprint frame). Independent of the world's BatchedMesh so zero batch rebuilds
// happen while hovering or moving a ghost preview.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, EdgesGeometry, Group,
  LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry,
  Quaternion, Vector3,
} from "three";
import { makeKit } from "./kit.js";
import { mergeParts } from "./geo.js";
import { workHelpers } from "./stations.js";
import { builtinModel } from "./blueprint.js";
import { emitAsset } from "./customAssets.js";
import { mulberry32 } from "./util.js";
import { PALETTES } from "../shared/styles.js";
import { sagAt, tiltAt } from "./bend.js";

const UP = new Vector3(0, 1, 0);

/** Make a unit-box outline group (1 × 1 × 1 resting on y = 0, centered at x = 0, z = 0). */
function makeBoxHighlight(colorHex, fillOpacity = 0.14) {
  const group = new Group();
  group.visible = false;
  group.renderOrder = 6;

  const boxGeo = new BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);

  const edgeGeo = new EdgesGeometry(boxGeo);
  const lineMat = new LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  const edges = new LineSegments(edgeGeo, lineMat);
  edges.renderOrder = 7;

  const fillMat = new MeshBasicMaterial({ color: colorHex, transparent: true, opacity: fillOpacity, depthWrite: false, side: DoubleSide });
  const fill = new Mesh(boxGeo, fillMat);
  fill.renderOrder = 6;

  // Crisp ground footprint ring slightly above the ground
  const footGeo = new BufferGeometry();
  const h = 0.52;
  footGeo.setAttribute("position", new BufferAttribute(new Float32Array([
    -h, 0.002, -h,  h, 0.002, -h,
     h, 0.002, -h,  h, 0.002,  h,
     h, 0.002,  h, -h, 0.002,  h,
    -h, 0.002,  h, -h, 0.002, -h,
  ]), 3));
  const footMat = new LineBasicMaterial({ color: colorHex, transparent: true, opacity: 1, depthTest: false, depthWrite: false });
  const foot = new LineSegments(footGeo, footMat);
  foot.renderOrder = 8;

  group.add(fill, edges, foot);
  return {
    group,
    setColor(hex) { lineMat.color.setHex(hex); fillMat.color.setHex(hex); footMat.color.setHex(hex); },
    setPose(entry, b, planetR, pad = 0.002) {
      const gY = entry.layout.groundY + (b.y ?? 0);
      const pos = new Vector3(b.x, gY - sagAt(entry.R ?? planetR, b.x, b.z), b.z).applyMatrix4(entry.matrix);
      const q = entry.quat.clone().multiply(tiltAt(entry.R ?? planetR, b.x, b.z)).multiply(new Quaternion().setFromAxisAngle(UP, b.yaw ?? 0));
      group.position.copy(pos);
      group.quaternion.copy(q);
      group.scale.set(Math.max(0.006, b.w + pad * 2), Math.max(0.008, b.h + pad), Math.max(0.006, b.d + pad * 2));
      group.visible = true;
    },
    hide() { group.visible = false; },
    dispose() {
      boxGeo.dispose(); edgeGeo.dispose(); footGeo.dispose();
      lineMat.dispose(); fillMat.dispose(); footMat.dispose();
    },
  };
}

/** Build a merged geometry (in planet units, resting at y=0) for a ghost preview of a builtin or loaded asset. */
function buildGhostGeometry(spec, assetStore) {
  try {
    const out = { toon: [], hull: [], lines: [], glass: [] };
    const kit = makeKit(out);
    const emit = (geo, hex = 0xffffff) => kit.part(geo, hex, 0, null, { hull: false, lines: false });
    const sc = new Matrix4().makeScale(0.001, 0.001, 0.001);
    const P = workHelpers(
      (geo, hex) => emit(geo.applyMatrix4(sc), hex),
      (geo, hex) => emit(geo.applyMatrix4(sc), hex),
      () => {}, 1,
    );
    if (spec.assetId) {
      const loaded = assetStore?.peek?.(spec.assetId);
      if (loaded?.state === "ok" && loaded.result?.ok !== false) {
        emitAsset(loaded.result, P.put, P.glass);
        kit.flush();
      }
    } else if (spec.builtinId) {
      const b = builtinModel(spec.builtinId);
      if (b && typeof b.build === "function") {
        const look = spec.look && Object.hasOwn(PALETTES, spec.look) ? spec.look : "cottage";
        b.build(P, { look, biome: "meadow", pal: PALETTES[look][0], level: 6, variant: 0, snow: false, rnd: mulberry32(1) });
        kit.flush();
      }
    }
    for (const g of [...out.hull, ...out.lines, ...out.glass]) g?.dispose?.();
    const merged = mergeParts(out.toon);
    if (merged) return merged;
  } catch { /* fallback to box */ }
  return null;
}

export function createBuildOverlay(scene) {
  const hoverBox = makeBoxHighlight(0x5be7ff, 0.14);
  const selectBox = makeBoxHighlight(0xffd166, 0.16);
  scene.add(hoverBox.group, selectBox.group);

  // Build ghost container
  const ghostGroup = new Group();
  ghostGroup.visible = false;
  ghostGroup.renderOrder = 5;
  scene.add(ghostGroup);

  const ghostMat = new MeshBasicMaterial({ color: 0x2de074, transparent: true, opacity: 0.68, depthWrite: false, side: DoubleSide });
  const ghostEdgeMat = new LineBasicMaterial({ color: 0xa6ffce, transparent: true, opacity: 0.9, depthWrite: false });
  const ghostWireMat = new LineBasicMaterial({ color: 0x9bffc6, transparent: true, opacity: 0.95, depthWrite: false });
  const ghostPadMat = new MeshBasicMaterial({ color: 0x2de074, transparent: true, opacity: 0.36, depthWrite: false, side: DoubleSide });

  const fallbackGeo = new BoxGeometry(1, 1, 1);
  fallbackGeo.translate(0, 0.5, 0);
  const fallbackMesh = new Mesh(fallbackGeo, ghostMat);
  fallbackMesh.renderOrder = 6;
  const fallbackEdgeGeo = new EdgesGeometry(fallbackGeo);
  const fallbackEdges = new LineSegments(fallbackEdgeGeo, ghostEdgeMat);
  fallbackEdges.renderOrder = 7;

  const padGeo = new PlaneGeometry(1, 1);
  padGeo.rotateX(-Math.PI / 2);
  const padMesh = new Mesh(padGeo, ghostPadMat);
  padMesh.position.y = 0.0014;
  padMesh.renderOrder = 5;

  // Footprint outline + front arrow (+Z)
  const frameGeo = new BufferGeometry();
  frameGeo.setAttribute("position", new BufferAttribute(new Float32Array([
    -0.5, 0.0024, -0.5,  0.5, 0.0024, -0.5,
     0.5, 0.0024, -0.5,  0.5, 0.0024,  0.5,
     0.5, 0.0024,  0.5, -0.5, 0.0024,  0.5,
    -0.5, 0.0024,  0.5, -0.5, 0.0024, -0.5,
    // Front direction arrow (+Z)
    -0.16, 0.0026, 0.52, 0, 0.0026, 0.72,
     0.16, 0.0026, 0.52, 0, 0.0026, 0.72,
  ]), 3));
  const frameLines = new LineSegments(frameGeo, ghostWireMat);
  frameLines.renderOrder = 7;

  ghostGroup.add(padMesh, frameLines, fallbackMesh, fallbackEdges);

  let modelMesh = null;
  let modelEdges = null;
  let cachedKey = null;
  const geoCache = new Map(); // key → { geo, edge } | null

  function ensureGhostModel(spec, assetStore) {
    const key = `${spec.assetId ?? ""}|${spec.builtinId ?? ""}|${spec.look ?? ""}|${spec.assetState ?? ""}`;
    if (key === cachedKey) return;
    cachedKey = key;
    if (modelMesh) { ghostGroup.remove(modelMesh); modelMesh = null; }
    if (modelEdges) { ghostGroup.remove(modelEdges); modelEdges = null; }
    let entry = geoCache.get(key);
    if (entry === undefined) {
      const geo = buildGhostGeometry(spec, assetStore);
      entry = geo ? { geo, edge: new EdgesGeometry(geo, 28) } : null;
      geoCache.set(key, entry);
      if (geoCache.size > 40) {
        const first = geoCache.keys().next().value;
        const old = geoCache.get(first);
        old?.geo?.dispose?.();
        old?.edge?.dispose?.();
        geoCache.delete(first);
      }
    }
    if (entry) {
      modelMesh = new Mesh(entry.geo, ghostMat);
      modelMesh.renderOrder = 6;
      modelEdges = new LineSegments(entry.edge, ghostEdgeMat);
      modelEdges.renderOrder = 7;
      ghostGroup.add(modelMesh, modelEdges);
      fallbackMesh.visible = false;
      fallbackEdges.visible = false;
    } else {
      fallbackMesh.visible = true;
      fallbackEdges.visible = true;
    }
  }

  return {
    setHover(entry, b, planetR, colorHex = 0x5be7ff) {
      if (!entry || !b) { hoverBox.hide(); return; }
      hoverBox.setColor(colorHex);
      hoverBox.setPose(entry, b, planetR, 0.002);
    },
    setSelected(entry, b, planetR, colorHex = 0xffd166) {
      if (!entry || !b) { selectBox.hide(); return; }
      selectBox.setColor(colorHex);
      selectBox.setPose(entry, b, planetR, 0.0025);
    },
    setGhost(entry, pose, valid, spec, assetStore, planetR) {
      if (!entry || !pose) { ghostGroup.visible = false; return; }
      ensureGhostModel(spec ?? {}, assetStore);
      const ok = valid !== false;
      ghostMat.color.setHex(ok ? 0x2de074 : 0xff4550);
      ghostMat.opacity = ok ? 0.68 : 0.48;
      ghostMat.depthTest = ok;
      ghostEdgeMat.color.setHex(ok ? 0xb4ffd6 : 0xffa6ad);
      ghostEdgeMat.depthTest = ok;
      ghostWireMat.color.setHex(ok ? 0x9bffc6 : 0xff9aa0);
      ghostWireMat.depthTest = ok;
      ghostPadMat.color.setHex(ok ? 0x2de074 : 0xff4550);
      ghostPadMat.opacity = ok ? 0.36 : 0.32;
      ghostPadMat.depthTest = ok;
      const gY = entry.layout.groundY + (pose.y ?? 0);
      const pos = new Vector3(pose.x, gY - sagAt(entry.R ?? planetR, pose.x, pose.z), pose.z).applyMatrix4(entry.matrix);
      const q = entry.quat.clone().multiply(tiltAt(entry.R ?? planetR, pose.x, pose.z)).multiply(new Quaternion().setFromAxisAngle(UP, pose.yaw ?? 0));
      ghostGroup.position.copy(pos);
      ghostGroup.quaternion.copy(q);
      const sc = Number.isFinite(pose.scale) && pose.scale > 0 ? pose.scale : 1;
      if (modelMesh) modelMesh.scale.setScalar(sc);
      if (modelEdges) modelEdges.scale.setScalar(sc);
      const fw = Math.max(0.006, pose.w), fh = Math.max(0.008, pose.h), fd = Math.max(0.006, pose.d);
      fallbackMesh.scale.set(fw, fh, fd);
      fallbackEdges.scale.set(fw, fh, fd);
      padMesh.scale.set(Math.max(0.008, pose.w + 0.004), 1, Math.max(0.008, pose.d + 0.004));
      frameLines.scale.set(Math.max(0.008, pose.w + 0.004), 1, Math.max(0.008, pose.d + 0.004));
      ghostGroup.visible = true;
    },
    hideGhost() { ghostGroup.visible = false; },
    hideAll() { hoverBox.hide(); selectBox.hide(); ghostGroup.visible = false; },
    dispose() {
      hoverBox.dispose();
      selectBox.dispose();
      scene.remove(hoverBox.group, selectBox.group, ghostGroup);
      for (const e of geoCache.values()) { e?.geo?.dispose?.(); e?.edge?.dispose?.(); }
      geoCache.clear();
      fallbackGeo.dispose(); fallbackEdgeGeo.dispose(); padGeo.dispose(); frameGeo.dispose();
      ghostMat.dispose(); ghostEdgeMat.dispose(); ghostWireMat.dispose(); ghostPadMat.dispose();
    },
  };
}

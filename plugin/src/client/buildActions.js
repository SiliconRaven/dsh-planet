// Inspect & Build client actions: toggling 查看 (I) / 建造 (B) modes, picking models to place,
// rotating (R), moving (drag or click-move), deleting (Del), and undoing (Ctrl+Z).
import { hud, setHud } from "./hudStore.js";
import { MANUAL_BUILD } from "./features.js";
import { editBlueprint } from "./bpEdit.js";
import { addPlacement, addRemovedPlot, costOf, moveAutogenToPlacement, removePlacement, updatePlacement } from "../shared/buildCost.js";
import { indexOf } from "./lookup.js";

const STEP_YAW = Math.PI / 4;

/** Pick the best island to build on: currently selected, zoomed-in, or busiest non-raft island. */
export function targetBuildIsland(rt, world = rt.world) {
  if (!world) return null;
  const ix = indexOf(world);
  const ok = (id) => { const isl = id ? ix.islandById.get(id) : null; return isl && isl.kind !== "raft" && isl.style ? isl : null; };
  const sel = rt.selection;
  const fromSel = sel?.islandId ? ok(sel.islandId) : sel?.kind === "person" ? ok(ix.personById?.get(sel.id)?.islandId) : null;
  if (fromSel) return fromSel;
  const zoomed = rt.call?.("isZoomed") ? ok(rt.call("focusedIslandId")) : null;
  if (zoomed) return zoomed;
  const fromHud = ok(hud(rt).buildIslandId);
  if (fromHud) return fromHud;
  const count = (id) => (world.people ?? []).filter((p) => p.islandId === id).length;
  return [...(world.islands ?? [])].filter((i) => ok(i.id)).sort((a, b) => (b.kind === "workspace") - (a.kind === "workspace") || count(b.id) - count(a.id))[0] ?? null;
}

/** Switch interaction mode: "normal" | "inspect" | "build". */
export function setInteractMode(rt, mode, { islandId = null } = {}) {
  const cur = hud(rt).interactMode ?? "normal";
  if (mode === "build" && !MANUAL_BUILD) return cur;
  const next = mode === "inspect" || mode === "build" ? mode : "normal";
  const target = next === "build" ? (islandId ?? targetBuildIsland(rt)?.id ?? null) : hud(rt).buildIslandId;
  if (next === "build" && !target) return cur;
  const patch = {
    interactMode: next,
    buildTool: null,
    buildGhost: null,
    buildNote: null,
    pop: null,
    ...(next === "build" ? { buildIslandId: target, makeover: null, drawer: false } : {}),
  };
  setHud(rt, patch);
  rt.call("setInteractMode", next);
  rt.call("setBuildTool", null);
  if (next === "normal" && rt.selection?.kind === "building") rt.select(null);
  if (next === "build" && target) {
    const focused = rt.call("isZoomed") ? rt.call("focusedIslandId") : null;
    if (focused !== target) requestAnimationFrame(() => rt.call("focusIsland", target));
  }
  return next;
}

/** Toggle a mode ("inspect" or "build") on or off. */
export function toggleInteractMode(rt, mode) {
  const cur = hud(rt).interactMode ?? "normal";
  return setInteractMode(rt, cur === mode ? "normal" : mode);
}

/** Select (or toggle off) a model item from the build palette for live ghost placement. */
export function selectBuildModel(rt, item) {
  if (!item) {
    setHud(rt, { buildTool: null, buildGhost: null });
    rt.call("setBuildTool", null);
    return null;
  }
  const cur = hud(rt).buildTool;
  if (cur && cur.kind === "place" && cur.key === item.key) {
    setHud(rt, { buildTool: null, buildGhost: null });
    rt.call("setBuildTool", null);
    return null;
  }
  const own = item.source !== "builtin";
  const size = Array.isArray(item.size) && item.size.length === 3 ? item.size : null;
  const tool = {
    kind: "place",
    key: item.key,
    name: item.name,
    assetId: own ? item.id : null,
    builtinId: own ? null : item.id,
    look: item.look ?? null,
    assetMeta: own ? item.asset ?? null : null,
    w: size ? Math.max(0.008, size[0] * 0.001) : null,
    h: size ? Math.max(0.008, size[1] * 0.001) : null,
    d: size ? Math.max(0.008, size[2] * 0.001) : null,
    yaw: 0,
    scale: 1,
    y: 0,
    cost: costOf(item),
  };
  if (hud(rt).interactMode !== "build") setInteractMode(rt, "build");
  rt.select(null);
  setHud(rt, { buildTool: tool, buildNote: null });
  rt.call("setBuildTool", tool);
  return tool;
}

/** Cancel the active placement / move ghost without exiting build mode. */
export function clearBuildTool(rt) {
  if (!hud(rt).buildTool) return false;
  setHud(rt, { buildTool: null, buildGhost: null });
  rt.call("setBuildTool", null);
  return true;
}

/** Enter move-cursor mode for an existing placement or auto-generated building. */
export function startMoveBuilding(rt, islandId, building) {
  if (!islandId || !building || !building.canMove) return false;
  if (hud(rt).interactMode !== "build") setInteractMode(rt, "build", { islandId });
  else setHud(rt, { buildIslandId: islandId });
  const assets = rt.blueprints?.assets ?? [];
  const assetMeta = building.assetId ? assets.find((a) => a.id === building.assetId) ?? null : null;
  const isPlacement = building.kind === "placement" && building.placementIndex != null;
  const tool = {
    kind: isPlacement ? "move-placement" : "move-autogen",
    key: `move:${building.id}`,
    name: building.name,
    assetId: building.assetId ?? null,
    builtinId: building.builtinId ?? null,
    look: building.style ?? null,
    assetMeta,
    w: building.w,
    d: building.d,
    h: building.h,
    yaw: building.yaw ?? 0,
    scale: isPlacement ? (building.scale ?? 1) : 1,
    y: building.y ?? 0,
    ...(isPlacement
      ? { placementIndex: building.placementIndex, ignorePlacementIndex: building.placementIndex }
      : { plotKey: building.plotKey, ignorePlotKey: building.plotKey }),
  };
  setHud(rt, { buildTool: tool, buildNote: { ok: true, text: `移动「${building.name}」：点击岛上空地放置，R 旋转，Esc 取消`, at: Date.now() } });
  rt.call("setBuildTool", tool);
  return true;
}

/** Rotate active ghost preview (by 45°), or rotate the selected free-placed building in place. */
export function rotateActive(rt, step = STEP_YAW) {
  const s = hud(rt);
  if (s.buildTool) {
    const yaw = ((s.buildTool.yaw ?? 0) + step) % (Math.PI * 2);
    const next = { ...s.buildTool, yaw };
    setHud(rt, { buildTool: next });
    rt.call("setBuildTool", next);
    return true;
  }
  const sel = rt.selection;
  if (sel?.kind === "building" && sel.building?.kind === "placement" && sel.building.placementIndex != null) {
    const b = sel.building;
    const yaw = ((b.yaw ?? 0) + step) % (Math.PI * 2);
    editBlueprint(rt, sel.islandId, (bp) => updatePlacement(bp, b.placementIndex, { yaw }), `旋转「${b.name}」`, { immediate: true });
    rt.select({ ...sel, building: { ...b, yaw } });
    setHud(rt, { buildNote: { ok: true, text: `已旋转「${b.name}」`, at: Date.now() } });
    return true;
  }
  return false;
}

/** Delete a free-placed building (from placements) or an auto-generated building (via blueprint.remove). */
export function deleteBuilding(rt, islandId, building) {
  if (!islandId || !building || !building.canDelete) return false;
  if (building.kind === "placement" && building.placementIndex != null) {
    editBlueprint(rt, islandId, (bp) => removePlacement(bp, building.placementIndex), `删除「${building.name}」`, { immediate: true });
  } else if (building.plotKey) {
    editBlueprint(rt, islandId, (bp) => addRemovedPlot(bp, building.plotKey), `删除「${building.name}」`, { immediate: true });
  } else {
    return false;
  }
  if (rt.selection?.kind === "building" && rt.selection.id === building.id) rt.select(null);
  setHud(rt, { buildNote: { ok: true, text: `已删除「${building.name}」（Ctrl+Z 可撤销）`, at: Date.now() } });
  return true;
}

/** Undo the latest blueprint change on the active makeover/build/selected island (Ctrl+Z). */
export async function undoActiveBlueprint(rt) {
  const id = hud(rt).makeover?.islandId ?? hud(rt).buildIslandId ?? rt.selection?.islandId ?? targetBuildIsland(rt)?.id ?? null;
  if (!id) return { ok: false, error: "没有可撤销的岛" };
  const r = await rt.undoBlueprint(id);
  setHud(rt, {
    buildNote: r.ok
      ? { ok: true, text: "已撤销上一步改动", at: Date.now() }
      : { ok: false, text: `没撤销成：${r.error}`, at: Date.now() },
  });
  return r;
}

/** Handle events emitted by the 3D scene during build mode (commit / blocked / ghost). */
export function handleBuildEngineEvent(rt, e) {
  if (!e || typeof e !== "object") return;
  if (e.type === "build-ghost") {
    const prev = hud(rt).buildGhost;
    const g = e.ghost ?? null;
    if (prev?.ok === g?.ok && prev?.reason === g?.reason && prev?.islandId === g?.islandId) return;
    setHud(rt, { buildGhost: g });
    return;
  }
  if (e.type === "build-blocked") {
    setHud(rt, { buildNote: { ok: false, text: `无法放置：${e.label ?? "位置不可用"}`, at: Date.now() } });
    return;
  }
  if (e.type === "build-commit") {
    const islandId = e.islandId;
    if (!islandId) return;
    if (e.mode === "place" && e.tool) {
      const p = {
        ...(e.tool.assetId ? { asset: e.tool.assetId } : { builtin: e.tool.builtinId }),
        x: e.x, z: e.z, y: e.y ?? 0, yaw: e.yaw ?? 0, scale: e.scale ?? 1,
      };
      editBlueprint(rt, islandId, (bp) => addPlacement(bp, p), `放置「${e.tool.name}」`, { immediate: true });
      setHud(rt, { buildIslandId: islandId, buildNote: { ok: true, text: `已放置「${e.tool.name}」（Ctrl+Z 可撤销）`, at: Date.now() } });
      return;
    }
    if ((e.mode === "move-placement" || e.mode === "drag-move")) {
      const idx = e.placementIndex ?? e.tool?.placementIndex;
      const name = e.building?.name ?? e.tool?.name ?? "建筑";
      if (idx == null) return;
      editBlueprint(rt, islandId, (bp) => updatePlacement(bp, idx, { x: e.x, z: e.z, yaw: e.yaw ?? 0 }), `移动「${name}」`, { immediate: true });
      setHud(rt, { buildTool: null, buildGhost: null, buildNote: { ok: true, text: `已移动「${name}」`, at: Date.now() } });
      rt.call("setBuildTool", null);
      if (rt.selection?.kind === "building" && rt.selection.building?.placementIndex === idx) {
        rt.select({ ...rt.selection, building: { ...rt.selection.building, x: e.x, z: e.z, yaw: e.yaw ?? 0 } });
      }
      return;
    }
    if (e.mode === "move-autogen" && e.tool?.plotKey) {
      const p = {
        ...(e.tool.assetId ? { asset: e.tool.assetId } : { builtin: e.tool.builtinId }),
        x: e.x, z: e.z, y: e.y ?? 0, yaw: e.yaw ?? 0, scale: e.scale ?? 1,
      };
      editBlueprint(rt, islandId, (bp) => moveAutogenToPlacement(bp, e.tool.plotKey, p), `移动「${e.tool.name}」`, { immediate: true });
      rt.select(null);
      setHud(rt, { buildTool: null, buildGhost: null, buildNote: { ok: true, text: `已移动「${e.tool.name}」（转为自由摆放，Ctrl+Z 可撤销）`, at: Date.now() } });
      rt.call("setBuildTool", null);
    }
  }
}

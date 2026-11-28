// Inspect & Build shared helpers (three-free: usable in both client UI and scene):
//   - stable plot keys for auto-generated buildings (`plotKey`)
//   - model pricing estimate (`costOf`, display only — never deducts)
//   - pure v2 blueprint mutation helpers for placements and removed plots

const isRecord = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/**
 * Stable plot key for an auto-generated building, determined by
 * kind + style look + model/slot id + quantized island-local mm position + island seed.
 * Immune to `placements` adding/removing extraLots before street lots.
 */
export function plotKey(kind, look, id, x, z, seed = 0) {
  const qx = Math.round((finite(x) ? x : 0) * 1000);
  const qz = Math.round((finite(z) ? z : 0) * 1000);
  const s = ((finite(seed) ? seed : 0) >>> 0).toString(36);
  const clean = (v, fb) => String(v ?? fb).trim().replace(/[^a-z0-9_-]+/gi, "_") || fb;
  return `${clean(kind, "lot")}:${clean(look, "default")}:${clean(id, "0")}:${qx}_${qz}:${s}`;
}

const DEFAULT_MM = {
  leisure: [22, 18, 22],
  station: [28, 22, 24],
  home: [42, 34, 34],
  house: [42, 34, 34],
  filler: [40, 36, 36],
  prop: [26, 32, 26],
  own: [32, 32, 32],
  placement: [32, 32, 32],
};

function dimsMm(model) {
  if (!isRecord(model)) return DEFAULT_MM.own;
  let w, h, d;
  if (Array.isArray(model.size) && model.size.length === 3 && model.size.every((n) => finite(n) && n > 0)) {
    [w, h, d] = model.size;
  } else if (finite(model.w) && model.w > 0 && finite(model.d) && model.d > 0) {
    w = model.w;
    d = model.d;
    h = finite(model.h) && model.h > 0 ? model.h : Math.min(w, d);
    // Planet units (< 2) → model mm
    if (Math.max(w, h, d) < 2) { w *= 1000; h *= 1000; d *= 1000; }
  } else {
    const def = DEFAULT_MM[model.cat ?? model.kind] ?? DEFAULT_MM.own;
    [w, h, d] = def;
  }
  const scale = finite(model.scale) && model.scale > 0 ? Math.min(10, Math.max(0.1, model.scale)) : 1;
  return [w * scale, h * scale, d * scale];
}

/**
 * Display-only price estimate (in Token) for a model or building, derived from its 3D volume
 * (in model millimetres) and triangle count. Never deducts currency.
 * Returns a positive integer (multiple of 10, minimum 20).
 */
export function costOf(model) {
  if (!model || typeof model !== "object") return 100;
  const [w, h, d] = dimsMm(model);
  const vol = Math.max(1, (w * h * d) / 1000);
  const volCost = Math.pow(vol, 0.72) * 18;
  const tris = finite(model.triangles) && model.triangles > 0 ? model.triangles : 0;
  const triCost = tris * 0.15;
  const raw = Math.max(20, volCost + triCost);
  return Math.max(20, Math.round(raw / 10) * 10);
}

/** Human-readable Token price tag. */
export const formatCost = (n) => `${Math.max(0, Math.round(Number(n) || 0)).toLocaleString()} Token`;

// ---------------------------------------------------------------- pure v2 blueprint mutations

function ensureV2(bp) {
  const out = isRecord(bp) ? clone(bp) : {};
  out.v = 2;
  return out;
}

function cleanPlacement(p) {
  const out = {
    ...(p.asset ? { asset: p.asset } : { builtin: p.builtin }),
    x: Math.round((finite(p.x) ? p.x : 0) * 10000) / 10000,
    z: Math.round((finite(p.z) ? p.z : 0) * 10000) / 10000,
    yaw: Math.round((finite(p.yaw) ? p.yaw : 0) * 10000) / 10000,
    scale: Math.round((finite(p.scale) && p.scale > 0 ? Math.min(10, Math.max(0.1, p.scale)) : 1) * 1000) / 1000,
  };
  if (finite(p.y) && p.y !== 0) out.y = Math.round(p.y * 10000) / 10000;
  return out;
}

/** Append one free placement to a blueprint (returns a new v2 blueprint). */
export function addPlacement(bp, placement) {
  const out = ensureV2(bp);
  const list = Array.isArray(out.placements) ? out.placements.slice() : [];
  list.push(cleanPlacement(placement));
  out.placements = list;
  return out;
}

/** Update placement at `index` with partial `{ x, z, y, yaw, scale }` (returns a new v2 blueprint). */
export function updatePlacement(bp, index, patch) {
  const out = ensureV2(bp);
  if (!Array.isArray(out.placements) || index < 0 || index >= out.placements.length) return out;
  out.placements = out.placements.map((p, i) => (i === index ? cleanPlacement({ ...p, ...patch }) : p));
  return out;
}

/** Remove placement at `index` (drops `placements` if empty; returns a new v2 blueprint). */
export function removePlacement(bp, index) {
  const out = ensureV2(bp);
  if (!Array.isArray(out.placements) || index < 0 || index >= out.placements.length) return out;
  const next = out.placements.filter((_, i) => i !== index);
  if (next.length) out.placements = next;
  else delete out.placements;
  return out;
}

/** Record an auto-generated building's stable plot key in `blueprint.remove` (deduped, capped at 200). */
export function addRemovedPlot(bp, key) {
  const out = ensureV2(bp);
  const k = typeof key === "string" ? key.trim() : "";
  if (!k) return out;
  const list = Array.isArray(out.remove) ? out.remove.filter((x) => typeof x === "string" && x.trim()) : [];
  if (!list.includes(k)) list.push(k);
  out.remove = list.slice(0, 200);
  return out;
}

/**
 * Convert an auto-generated building into a free placement at its new pose while hiding its original
 * plot in `remove` — atomically in one blueprint revision so a single undo reverts both.
 */
export function moveAutogenToPlacement(bp, plotKeyStr, placement) {
  return addPlacement(addRemovedPlot(bp, plotKeyStr), placement);
}

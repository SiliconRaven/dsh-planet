/**
 * Registry, planned model metadata, and strict schema validators for block templates & island skeletons.
 */
import { FILLERS } from "../fillers.js";
import { GROUND_SURFACES } from "../geo.js";
import { MEDIEVAL_PLANNED_MODELS, MEDIEVAL_SKELETONS, MEDIEVAL_TEMPLATES } from "./medieval.js";
import { OUTPOST_PLANNED_MODELS, OUTPOST_SKELETONS, OUTPOST_TEMPLATES } from "./outpost.js";
import { STEAMPUNK_PLANNED_MODELS, STEAMPUNK_SKELETONS, STEAMPUNK_TEMPLATES } from "./steampunk.js";

export const TEMPLATE_STYLES = Object.freeze(["medieval", "outpost", "steampunk"]);

export const PLANNED_MODELS = Object.freeze({
  medieval: MEDIEVAL_PLANNED_MODELS,
  outpost: OUTPOST_PLANNED_MODELS,
  steampunk: STEAMPUNK_PLANNED_MODELS,
});

export const SKELETONS = Object.freeze({
  medieval: MEDIEVAL_SKELETONS,
  outpost: OUTPOST_SKELETONS,
  steampunk: STEAMPUNK_SKELETONS,
});

export const TEMPLATES = Object.freeze({
  medieval: MEDIEVAL_TEMPLATES,
  outpost: OUTPOST_TEMPLATES,
  steampunk: STEAMPUNK_TEMPLATES,
});

export const VALID_SURFACES = new Set(GROUND_SURFACES);
export const VALID_ROAD_TIERS = new Set(["arterial", "street", "alley"]);
export const VALID_RAILS = new Set(["train", "tram"]);
export const VALID_INFRA_KINDS = new Set([
  "campfire", "well", "pen", "garden", "lamp", "stall",
  "fountain", "windmill", "clockTower", "tallTower", "crane", "lighthouse",
]);
export const VALID_TREES = new Set(["round", "pine", "tallPine", "palm", "cactus", "willow", "bamboo", "shrub"]);

/**
 * Look up a model strictly within the current style's FILLERS[look] (never cross-borrowing
 * e.g. outpost's `warehouse` for steampunk), falling back to PLANNED_MODELS[look] metadata.
 */
export function resolveTemplateModel(look, id) {
  const realList = FILLERS[look] ?? [];
  const real = realList.find((f) => f.id === id) ?? null;
  if (real) return { kind: "real", id, model: real, w: real.w, d: real.d, h: real.h, minLevel: real.minLevel ?? 1 };
  const planned = PLANNED_MODELS[look]?.[id] ?? null;
  if (planned) return { kind: "planned", id, meta: planned, w: planned.w, d: planned.d, h: planned.h, minLevel: planned.minLevel ?? 1 };
  return null;
}

export function isValidSlotSpec(slot) {
  if (slot === "works" || slot === "leisure" || slot === "station") return true;
  if (typeof slot === "string" && slot.startsWith("infra:")) {
    return VALID_INFRA_KINDS.has(slot.slice(6));
  }
  return false;
}

/** Validate a single block template; returns an array of error strings (empty = valid). */
export function validateTemplate(tpl) {
  const errs = [];
  const tag = tpl?.id ?? "<unnamed-template>";
  if (!tpl || typeof tpl !== "object") return ["template must be an object"];
  if (typeof tpl.id !== "string" || !tpl.id) errs.push(`${tag}: missing id`);
  if (!TEMPLATE_STYLES.includes(tpl.look)) errs.push(`${tag}: invalid look "${tpl.look}"`);
  if (typeof tpl.name !== "string" || !tpl.name) errs.push(`${tag}: missing name`);
  if (!Array.isArray(tpl.tags) || !tpl.tags.length || !tpl.tags.every((t) => typeof t === "string" && t)) {
    errs.push(`${tag}: tags must be a non-empty string array`);
  }
  if (!Array.isArray(tpl.size) || tpl.size.length !== 2 || !tpl.size.every((n) => Number.isFinite(n) && n > 0)) {
    errs.push(`${tag}: size must be [w, d] > 0`);
  }
  if (!VALID_SURFACES.has(tpl.ground)) {
    errs.push(`${tag}: invalid ground "${tpl.ground}"`);
  }
  const [hw, hd] = Array.isArray(tpl.size) && tpl.size.length === 2 ? [tpl.size[0] / 2, tpl.size[1] / 2] : [0, 0];
  if (!Array.isArray(tpl.items)) {
    errs.push(`${tag}: items must be an array`);
  } else {
    for (let i = 0; i < tpl.items.length; i++) {
      const it = tpl.items[i];
      const prefix = `${tag}.items[${i}]`;
      if (!it || typeof it !== "object") { errs.push(`${prefix}: must be object`); continue; }
      if (!Number.isFinite(it.x) || !Number.isFinite(it.z)) {
        errs.push(`${prefix}: x and z must be finite numbers`);
      } else if (hw > 0 && hd > 0 && (Math.abs(it.x) > hw + 1e-6 || Math.abs(it.z) > hd + 1e-6)) {
        errs.push(`${prefix}: (${it.x}, ${it.z}) out of bounds [${-hw}..${hw}, ${-hd}..${hd}]`);
      }
      if (it.yaw != null && !Number.isFinite(it.yaw)) errs.push(`${prefix}: invalid yaw`);
      if (it.minLevel != null && (!Number.isInteger(it.minLevel) || it.minLevel < 1 || it.minLevel > 6)) {
        errs.push(`${prefix}: minLevel must be integer 1..6`);
      }
      if (it.maxLevel != null && (!Number.isInteger(it.maxLevel) || it.maxLevel < 1 || it.maxLevel > 6)) {
        errs.push(`${prefix}: maxLevel must be integer 1..6`);
      }
      const kinds = ["model", "home", "slot", "tree", "prop"].filter((k) => it[k] != null);
      if (kinds.length !== 1) {
        errs.push(`${prefix}: must specify exactly one of model/home/slot/tree/prop`);
        continue;
      }
      if (it.model != null) {
        if (typeof it.model !== "string" || !resolveTemplateModel(tpl.look, it.model)) {
          errs.push(`${prefix}: unknown model "${it.model}" for look "${tpl.look}"`);
        }
      } else if (it.home != null) {
        if (it.home !== true) errs.push(`${prefix}: home must be true`);
      } else if (it.slot != null) {
        if (!isValidSlotSpec(it.slot)) errs.push(`${prefix}: invalid slot "${it.slot}"`);
      } else if (it.tree != null) {
        if (!VALID_TREES.has(it.tree)) errs.push(`${prefix}: unknown tree "${it.tree}"`);
      } else if (it.prop != null) {
        if (typeof it.prop !== "string" || !it.prop) errs.push(`${prefix}: invalid prop`);
      }
    }
  }
  if (tpl.paths != null) {
    if (!Array.isArray(tpl.paths)) {
      errs.push(`${tag}: paths must be an array`);
    } else {
      for (let i = 0; i < tpl.paths.length; i++) {
        const p = tpl.paths[i];
        const prefix = `${tag}.paths[${i}]`;
        if (!p || !Array.isArray(p.pts) || p.pts.length < 2) { errs.push(`${prefix}: pts must have >= 2 points`); continue; }
        if (!Number.isFinite(p.w) || p.w <= 0) errs.push(`${prefix}: w must be > 0`);
        if (!VALID_SURFACES.has(p.surface)) errs.push(`${prefix}: invalid surface "${p.surface}"`);
        for (const pt of p.pts) {
          if (!Array.isArray(pt) || pt.length !== 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
            errs.push(`${prefix}: invalid point`);
          } else if (hw > 0 && hd > 0 && (Math.abs(pt[0]) > hw + 1e-6 || Math.abs(pt[1]) > hd + 1e-6)) {
            errs.push(`${prefix}: point (${pt[0]}, ${pt[1]}) out of block bounds`);
          }
        }
      }
    }
  }
  return errs;
}

/** Validate a single island skeleton; returns an array of error strings (empty = valid). */
export function validateSkeleton(sk) {
  const errs = [];
  const tag = sk?.id ?? "<unnamed-skeleton>";
  if (!sk || typeof sk !== "object") return ["skeleton must be an object"];
  if (typeof sk.id !== "string" || !sk.id) errs.push(`${tag}: missing id`);
  if (!TEMPLATE_STYLES.includes(sk.look)) errs.push(`${tag}: invalid look "${sk.look}"`);
  if (typeof sk.name !== "string" || !sk.name) errs.push(`${tag}: missing name`);
  if (!VALID_SURFACES.has(sk.ground)) errs.push(`${tag}: invalid ground "${sk.ground}"`);
  if (sk.innerGround != null && !VALID_SURFACES.has(sk.innerGround)) errs.push(`${tag}: invalid innerGround "${sk.innerGround}"`);
  const inUnit = (pt) => Array.isArray(pt) && pt.length === 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]) && Math.hypot(pt[0], pt[1]) <= 1.05;
  if (sk.innerPoly != null && (!Array.isArray(sk.innerPoly) || sk.innerPoly.length < 3 || !sk.innerPoly.every(inUnit))) {
    errs.push(`${tag}.innerPoly: must have >= 3 valid points`);
  }
  if (!Array.isArray(sk.roads) || !sk.roads.length) {
    errs.push(`${tag}: roads must be a non-empty array`);
  } else {
    for (let i = 0; i < sk.roads.length; i++) {
      const r = sk.roads[i];
      const prefix = `${tag}.roads[${i}]`;
      if (!r || !Array.isArray(r.pts) || r.pts.length < 2) { errs.push(`${prefix}: pts must have >= 2 points`); continue; }
      if (!VALID_ROAD_TIERS.has(r.tier)) errs.push(`${prefix}: invalid tier "${r.tier}"`);
      if (!VALID_SURFACES.has(r.surface)) errs.push(`${prefix}: invalid surface "${r.surface}"`);
      if (r.rail != null && !VALID_RAILS.has(r.rail)) errs.push(`${prefix}: invalid rail "${r.rail}"`);
      for (const pt of r.pts) if (!inUnit(pt)) errs.push(`${prefix}: point ${JSON.stringify(pt)} out of unit radius`);
    }
  }
  if (!Array.isArray(sk.slots) || !sk.slots.length) {
    errs.push(`${tag}: slots must be a non-empty array`);
  } else {
    const tpls = TEMPLATES[sk.look] ?? [];
    for (let i = 0; i < sk.slots.length; i++) {
      const s = sk.slots[i];
      const prefix = `${tag}.slots[${i}]`;
      if (!s || !inUnit(s.at)) errs.push(`${prefix}: invalid at`);
      if (!Number.isFinite(s.yaw)) errs.push(`${prefix}: invalid yaw`);
      if (!Number.isInteger(s.minLevel) || s.minLevel < 1 || s.minLevel > 6) errs.push(`${prefix}: invalid minLevel`);
      if (!Array.isArray(s.accepts) || !s.accepts.length) {
        errs.push(`${prefix}: accepts must be non-empty`);
      } else if (tpls.length && !tpls.some((t) => s.accepts.some((a) => t.id === a || t.tags.includes(a)))) {
        errs.push(`${prefix}: no template matches accepts ${JSON.stringify(s.accepts)}`);
      }
    }
  }
  if (sk.plaza != null) {
    if (!inUnit(sk.plaza.at) || !Number.isFinite(sk.plaza.r) || sk.plaza.r <= 0 || sk.plaza.r > 0.5) {
      errs.push(`${tag}.plaza: invalid at or r`);
    }
    if (sk.plaza.surface != null && !VALID_SURFACES.has(sk.plaza.surface)) {
      errs.push(`${tag}.plaza: invalid surface "${sk.plaza.surface}"`);
    }
  }
  if (sk.walls != null) {
    if (!Array.isArray(sk.walls.pts) || sk.walls.pts.length < 3 || !sk.walls.pts.every(inUnit)) {
      errs.push(`${tag}.walls: pts must have >= 3 valid points`);
    }
    if (sk.walls.gates != null && (!Array.isArray(sk.walls.gates) || !sk.walls.gates.every(inUnit))) {
      errs.push(`${tag}.walls: invalid gates`);
    }
  }
  if (sk.canal != null) {
    if (!Array.isArray(sk.canal.pts) || sk.canal.pts.length < 2 || !sk.canal.pts.every(inUnit)) {
      errs.push(`${tag}.canal: pts must have >= 2 valid points`);
    }
    if (!Number.isFinite(sk.canal.w) || sk.canal.w <= 0) errs.push(`${tag}.canal: invalid w`);
    for (const b of sk.canal.bridges ?? []) {
      if (!inUnit(b.at) || !Number.isFinite(b.yaw)) errs.push(`${tag}.canal: invalid bridge`);
      if (b.model && !resolveTemplateModel(sk.look, b.model)) errs.push(`${tag}.canal: unknown bridge model "${b.model}"`);
    }
  }
  return errs;
}

/** Validate all registered skeletons and templates across all template styles. */
export function validateAllTemplates() {
  const errors = [];
  const skIds = new Set(), tplIds = new Set();
  for (const look of TEMPLATE_STYLES) {
    for (const sk of SKELETONS[look] ?? []) {
      if (skIds.has(sk.id)) errors.push(`duplicate skeleton id: ${sk.id}`);
      skIds.add(sk.id);
      errors.push(...validateSkeleton(sk));
    }
    for (const tpl of TEMPLATES[look] ?? []) {
      if (tplIds.has(tpl.id)) errors.push(`duplicate template id: ${tpl.id}`);
      tplIds.add(tpl.id);
      errors.push(...validateTemplate(tpl));
    }
  }
  return errors;
}

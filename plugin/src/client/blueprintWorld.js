// An island's blueprint over the model's world (docs/blueprint-api.md): its style fields replace the
// island's own (a makeover included) so the cards, the filters and the planet agree, and the island
// carries { rev, by, at, note, current } for the scene (scene/blueprint.js) and the island card. The
// host's asset list rides along as world.assets. Islands without a blueprint stay as they are.
import { BIOMES, EXTRAS, HOUSE_STYLES, TERRAINS } from "../shared/styles.js";
import { LAMP_STYLES, ROAD_MARKINGS, STYLE_GROUNDS } from "../shared/recipe.js";
import { levelAt } from "../shared/growth.js";

const has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
const GROUND_SET = new Set(STYLE_GROUNDS);
const ROAD_MARKING_SET = new Set(ROAD_MARKINGS);
const LAMP_STYLE_SET = new Set(LAMP_STYLES);

/** The blueprint's style over the island's: only names the client knows; palette 0–7; extras ≤ 6. */
export function bpStyle(style, bs) {
  if (!bs || typeof bs !== "object") return style;
  const out = { ...style };
  let changed = false, recolor = false;
  if (has(HOUSE_STYLES, bs.houseStyle) && bs.houseStyle !== out.houseStyle) { out.houseStyle = bs.houseStyle; changed = true; }
  if (has(BIOMES, bs.biome) && bs.biome !== out.biome) { out.biome = bs.biome; changed = true; }
  if (has(TERRAINS, bs.terrain) && bs.terrain !== out.terrain) { out.terrain = bs.terrain; changed = true; }
  if (Number.isInteger(bs.palette) && bs.palette >= 0 && bs.palette <= 7 && bs.palette !== out.palette) { out.palette = bs.palette; recolor = true; }
  if (Array.isArray(bs.extras)) {
    const ex = bs.extras.filter((x) => has(EXTRAS, x)).slice(0, 6);
    if (ex.join("+") !== (out.extras ?? []).join("+")) { out.extras = ex; changed = true; }
  }
  if (typeof bs.ground === "string" && GROUND_SET.has(bs.ground) && bs.ground !== out.ground) { out.ground = bs.ground; changed = true; }
  if (typeof bs.roadMarkings === "string" && ROAD_MARKING_SET.has(bs.roadMarkings) && bs.roadMarkings !== out.roadMarkings) { out.roadMarkings = bs.roadMarkings; changed = true; }
  if (typeof bs.lampStyle === "string" && LAMP_STYLE_SET.has(bs.lampStyle) && bs.lampStyle !== out.lampStyle) { out.lampStyle = bs.lampStyle; changed = true; }
  if (typeof bs.leisureStyle === "string" && (bs.leisureStyle === "auto" || bs.leisureStyle === "none" || has(HOUSE_STYLES, bs.leisureStyle)) && bs.leisureStyle !== out.leisureStyle) {
    out.leisureStyle = bs.leisureStyle;
    changed = true;
  }
  if (!changed && !recolor) return style;
  // (a new palette is only a recolour: the island stays its preset, its shape and plan with it.
  // 2026-11-28: a palette alone cleared the preset, and an oval 国风山城 turned round — its shape fell
  // back to the first preset of its house style.)
  if (!changed) return out;
  out.preset = null;
  out.custom = true;
  return out;
}

/**
 * world + the blueprint sync's state (blueprintSync.js) → the world the page and the planet draw.
 * An island the AI has a draft for is drawn as the draft (a preview: blueprint.preview, its rev the
 * negative step count, so a preview never counts as a saved version) unless `hidePreview` has its id.
 */
export function withBlueprints(world, state, { hidePreview = null } = {}) {
  if (!world || !state) return world;
  const map = state.blueprints ?? {};
  const drafts = state.drafts ?? {};
  const assets = Array.isArray(state.assets) && state.assets.length ? state.assets : null;
  let changed = false;
  const islands = world.islands.map((isl) => {
    const e = map[isl.id];
    const d = drafts[isl.id];
    // (a draft with blueprint null: the AI took the island back to before its first change — a preview of the default island)
    const hasDraft = !!d && typeof d === "object" && isl.kind !== "raft" && !!isl.style;
    if ((!e?.current || typeof e.current !== "object" || isl.kind === "raft" || !isl.style) && !hasDraft) return isl;
    changed = true;
    const saved = e?.current && typeof e.current === "object" ? e.current : null;
    const steps = hasDraft && Array.isArray(d.steps) ? d.steps : [];
    const draft = hasDraft ? {
      // (steps: the last 200 only; stepCount: all of them, what the preview's rev follows)
      steps, stepCount: Number.isSafeInteger(d.stepCount) && d.stepCount >= steps.length ? d.stepCount : steps.length,
      at: Number.isFinite(d.at) ? d.at : null, by: typeof d.by === "string" ? d.by : null,
      baseRev: Number.isSafeInteger(d.baseRev) ? d.baseRev : 0, blueprint: d.blueprint && typeof d.blueprint === "object" ? d.blueprint : null,
      // (the host's quality check of the AI's latest step, decision 154: shown on the card before 采用)
      quality: d.quality && typeof d.quality === "object" && typeof d.quality.pass === "boolean"
        ? { pass: d.quality.pass, problems: Array.isArray(d.quality.problems) ? d.quality.problems.filter((x) => typeof x === "string").slice(0, 10) : [], at: Number.isFinite(d.quality.at) ? d.quality.at : null }
        : null,
    } : null;
    const preview = !!draft && !hidePreview?.has?.(isl.id);
    const cur = preview ? draft.blueprint : saved;
    if (!cur) {
      return { ...isl, blueprint: {
        rev: preview ? -Math.max(1, draft.stepCount) : 0, by: preview ? draft.by : null, at: preview ? draft.at : null, note: null, v: 2,
        current: null, savedRev: Number.isSafeInteger(e?.rev) ? e.rev : 0, draft, preview,
      } };
    }
    return {
      ...isl,
      style: bpStyle(isl.style, cur.style),
      blueprint: {
        rev: preview ? -Math.max(1, draft.stepCount) : Number.isSafeInteger(e?.rev) ? e.rev : 0,
        by: preview ? draft.by : typeof e?.by === "string" ? e.by : null,
        at: preview ? draft.at : Number.isFinite(e?.at) ? e.at : null,
        note: typeof cur.note === "string" ? cur.note : null, v: cur.v === 2 ? 2 : 1, current: cur,
        savedRev: Number.isSafeInteger(e?.rev) ? e.rev : 0, draft, preview,
      },
    };
  });
  if (!changed && !assets) return world;
  return { ...world, islands: changed ? islands : world.islands, ...(assets ? { assets } : {}) };
}

/** Who changed it, in words: the player, or a DSH conversation (agent:<sessionId>). */
export function bpByText(by) {
  if (!by) return "";
  if (by === "user") return "你";
  if (by.startsWith("agent:")) return "DSH 对话";
  return by.slice(0, 20);
}

/**
 * Islands with an active AI draft that are not already shown in an open Makeover panel or
 * island UnitPanel, sorted newest first. Used by DraftDock so active AI edits stay visible
 * everywhere on the planet (overview, zoomed-in, or after closing 自定义).
 */
export function floatingDraftIslands(world, { mkIslandId = null, unitIslandId = null } = {}) {
  const list = world?.allIslands ?? world?.islands ?? [];
  const out = [];
  for (const isl of list) {
    if (!isl?.blueprint?.draft) continue;
    if (isl.id === mkIslandId || isl.id === unitIslandId) continue;
    out.push(isl);
  }
  out.sort((a, b) => (b.blueprint.draft.at ?? 0) - (a.blueprint.draft.at ?? 0));
  return out;
}

/**
 * Pure frontend-only growth level preview (Makeover slider Lv.1–Lv.6).
 * Overrides the target island's `growth.level`, `growth.levelName`, and house floor heights for
 * rendering without touching the island's blueprint, saved growth settings, or real session data.
 */
export function withGrowthPreview(world, preview) {
  if (!world || !preview || typeof preview.islandId !== "string" || !Number.isFinite(preview.level)) return world;
  const lv = Math.max(1, Math.min(6, Math.round(preview.level)));
  const info = levelAt(lv);
  let changed = false;
  const islands = (world.islands ?? []).map((isl) => {
    if (!isl || isl.id !== preview.islandId || isl.kind === "raft" || !isl.growth) return isl;
    changed = true;
    const realLevel = isl.growth.realLevel ?? isl.growth.level ?? 1;
    const realLevelName = isl.growth.realLevelName ?? isl.growth.levelName;
    const srcHouses = Array.isArray(isl.growth.houses) ? isl.growth.houses : [];
    const previewHouses = srcHouses.map((h) => {
      const base = Number.isFinite(h?.floors) ? h.floors : 1;
      let floors = base;
      if (lv === 1) floors = 1;
      else if (lv > realLevel) {
        const bonus = lv >= 6 ? 2 : lv >= 4 ? 1 : 0;
        floors = Math.min(lv >= 6 ? 4 : 3, Math.max(base, 1 + bonus));
      } else if (lv < realLevel) {
        const cap = lv >= 6 ? 4 : lv >= 4 ? 3 : 2;
        floors = Math.min(cap, Math.max(1, base));
      }
      return { ...h, floors };
    });
    return {
      ...isl,
      growth: {
        ...isl.growth,
        level: lv,
        levelName: info.name,
        houses: previewHouses,
        preview: true,
        realLevel,
        realLevelName,
      },
    };
  });
  return changed ? { ...world, islands } : world;
}

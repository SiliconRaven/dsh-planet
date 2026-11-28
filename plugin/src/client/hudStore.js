// HUD state that must outlive the planet panel (DSH unmounts it on every switch), kept per runtime
// so runtime.js stays as it is: the roster's search, filter and folds, the finder, open popovers,
// where Space last went, the 改造 panel and the level-up notices. A change re-renders through rt.emit().
import { readStored, writeStored } from "./runtime.js";

const ROSTER_KEY = "dsh-planet:roster:v1"; // { open: boolean, sort, desc, isles }
const PLANET_KEY = "dsh-planet:planet:v1"; // the planet looked at: "home" or a plugin's "from:key" (docs/mod-api.md 「多星球」)
const stores = new WeakMap();

export function hud(rt) {
  let s = stores.get(rt);
  if (!s) {
    const saved = readStored(ROSTER_KEY, {});
    const planet = readStored(PLANET_KEY, "home");
    s = {
      /** the planet looked at (kept even while its plugin is away: home is shown meanwhile) */
      planet: typeof planet === "string" && planet ? planet : "home",
      /** the planet is fading out for a switch (planetSwitch.js) */
      planetFade: false,
      /** 小人管理 shown as a panel (wide planet area); false: folded into its button */
      rosterOpen: saved?.open !== false,
      /** the islands' order in 小人管理: 'planet' | 'size' | 'tokens' | 'chats', biggest first unless !isleDesc */
      isleSort: ["planet", "recent", "size", "tokens", "chats"].includes(saved?.sort) ? saved.sort : "planet",
      isleDesc: saved?.desc !== false,
      /** the island filters (hud.js NO_ISLE_FILTER's shape) and whether their panel is open */
      isles: saved?.isles && typeof saved.isles === "object" ? { active: "all", place: "all", levels: [], styles: [], growth: "all", look: "all", ...saved.isles } : { active: "all", place: "all", levels: [], styles: [], growth: "all", look: "all" },
      islesOpen: false,
      /** the roster drawer (narrow planet area) */
      drawer: false,
      query: "",
      filter: "all",
      /** island groups the user opened / closed, and their 「在家 n 人」 folds */
      open: {},
      homeOpen: {},
      finder: false,
      /** the ? card (KeyHelp.jsx) */
      keys: false,
      /** which popover is open: 'day' | 'look' | null */
      pop: null,
      /** the alert Space went to last */
      lastAlert: null,
      /** the 改造 panel (docs/M3b-world.md §10): { islandId, at } or null */
      makeover: null,
      /** M5a: "normal" | "inspect" | "build" */
      interactMode: "normal",
      /** M5a: the island currently open in Build mode */
      buildIslandId: null,
      /** M5a: active placement or move ghost tool */
      buildTool: null,
      /** M5a: latest ghost validity status from the engine */
      buildGhost: null,
      /** M5a: feedback message in BuildPanel ({ ok, text, at }) */
      buildNote: null,
      /** level-up notices on screen: [{ key, islandId, title, level, levelName, from, at }] */
      toasts: [],
      /** the highest level seen per island (LEVELS_KEY), read on first use; undefined until then */
      levels: undefined,
      /** no notices before this time (the first run records quietly while projections load) */
      levelsQuietUntil: 0,
    };
    stores.set(rt, s);
  }
  return s;
}

export function setHud(rt, patch) {
  const s = hud(rt);
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (s[k] !== v) { s[k] = v; changed = true; }
  }
  if ("rosterOpen" in patch || "isleSort" in patch || "isleDesc" in patch || "isles" in patch) {
    writeStored(ROSTER_KEY, { open: s.rosterOpen, sort: s.isleSort, desc: s.isleDesc, isles: s.isles });
  }
  if ("planet" in patch) writeStored(PLANET_KEY, s.planet);
  if (changed) rt.emit();
}

/** Flip one key of a { [islandId]: boolean } map. */
export function toggleIn(rt, key, id, current) {
  setHud(rt, { [key]: { ...hud(rt)[key], [id]: !current } });
}

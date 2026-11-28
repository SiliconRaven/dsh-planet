// The planet's own small settings that are not anywhere else (省电 is power.js, the notices are
// notify.jsx): kept in localStorage, read through here.
const KEY = "dsh-planet:settings:v1";

export const SETTING_LIMITS = Object.freeze({
  freeAgentAfterMin: Object.freeze({ min: 1, max: 1440, def: 30 }),
  maxFreeAgents: Object.freeze({ min: 0, max: 32, def: 8 }),
  minOutdoor: Object.freeze({ min: 0, max: 24, def: 4 }),
  /** 大陆上限: the most continents in continent mode */
  continentCap: Object.freeze({ min: 1, max: 12, def: 4 }),
});
/** 星球布局 (docs/M5-proposal.md 「大陆模式」 7): 群岛 (one island per project) or 大陆 (continents). */
export const PLANET_LAYOUTS = Object.freeze(["islands", "continent"]);

const DEFAULTS = Object.freeze({
  /** 采用 an AI's draft also keeps it as a preset (the user: 「默认你建完就帮你保存起来」). */
  autoPreset: true,
  /** 子代理多久没被用到变成自由人（分钟，默认 30） */
  freeAgentAfterMin: SETTING_LIMITS.freeAgentAfterMin.def,
  /** 自由人最多几条（默认 8，0 = 关掉） */
  maxFreeAgents: SETTING_LIMITS.maxFreeAgents.def,
  /** 外面至少几个人（默认 4，0 = 关） */
  minOutdoor: SETTING_LIMITS.minOutdoor.def,
  /** 星球布局（默认群岛） */
  planetLayout: "islands",
  /** 大陆上限（默认 4） */
  continentCap: SETTING_LIMITS.continentCap.def,
  /** 自由视角：开着时点小人/岛/通报只平滑移过去，不锁定跟随 */
  freeCamera: false,
});

function clampInt(v, { min, max, def }) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normPlanetSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    autoPreset: s.autoPreset !== undefined ? Boolean(s.autoPreset) : DEFAULTS.autoPreset,
    freeAgentAfterMin: clampInt(s.freeAgentAfterMin, SETTING_LIMITS.freeAgentAfterMin),
    maxFreeAgents: clampInt(s.maxFreeAgents, SETTING_LIMITS.maxFreeAgents),
    minOutdoor: clampInt(s.minOutdoor, SETTING_LIMITS.minOutdoor),
    planetLayout: PLANET_LAYOUTS.includes(s.planetLayout) ? s.planetLayout : DEFAULTS.planetLayout,
    continentCap: clampInt(s.continentCap, SETTING_LIMITS.continentCap),
    freeCamera: s.freeCamera !== undefined ? Boolean(s.freeCamera) : DEFAULTS.freeCamera,
  };
}

export function planetSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return normPlanetSettings(raw);
  } catch { return { ...DEFAULTS }; }
}

export function setPlanetSettings(patch) {
  const next = normPlanetSettings({ ...planetSettings(), ...(patch && typeof patch === "object" ? patch : {}) });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: for this session only */ }
  return next;
}

// ---- continent mode's map (src/world/continentWorld.js state): which project is on which continent,
// each continent's blocks, where the continents sit — kept so the map is the same on every reload; and
// the player's pins beside it ({ continents: { projectId: continentId }, cells: { projectId: [x, y] } },
// for dragging regions later). One map per planet: home's under the old key, a plugin's planet
// (docs/mod-api.md 「多星球」) under the key with its id after it.
const MAP_KEY = "dsh-planet:continents:v1";
const mapKey = (planet) => (!planet || planet === "home" ? MAP_KEY : `${MAP_KEY}:${planet}`);
const mapMemo = new Map(); // (read once per page, not on every render)

export function continentMap(planet = "home") {
  const key = mapKey(planet);
  if (mapMemo.has(key)) return mapMemo.get(key);
  let m;
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    m = raw && typeof raw === "object" ? raw : { state: null, pins: {} };
  } catch { m = { state: null, pins: {} }; }
  mapMemo.set(key, m);
  return m;
}

export function setContinentMap(patch, planet = "home") {
  const key = mapKey(planet);
  const m = { ...continentMap(planet), ...patch };
  mapMemo.set(key, m);
  try { localStorage.setItem(key, JSON.stringify(m)); } catch { /* private mode: for this session only */ }
  return m;
}

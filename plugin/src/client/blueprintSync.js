import { BIOMES, EXTRAS, HOUSE_STYLES, TERRAINS } from "../shared/styles.js";
import { COAST_IDS, FILLER_IDS, LEISURE_IDS, PLAN_IDS } from "../scene/registryIds.js";

function catalogIds(registry) {
  if (!Array.isArray(registry)) return Object.keys(registry).sort();
  return [...new Set(registry.map((entry) => typeof entry === "string" ? entry : entry.id))].sort();
}

function catalogPools(registry) {
  return Object.fromEntries(Object.keys(registry).sort().map((look) => [look, catalogIds(registry[look])]));
}

function catalogStyle(style) {
  if (style == null || typeof style === "string") return style ?? null;
  const { houseStyle, biome, terrain, palette, extras, preset, custom } = style;
  const fields = { houseStyle, biome, terrain, palette, extras: extras && catalogIds(extras), preset, custom };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
}

export function catalogIslands(world) {
  // (every planet's islands: a world shown on one planet keeps the others in allIslands)
  return (world?.allIslands ?? world?.islands ?? []).map(({ id, title, kind, growth, style, seed }) => ({
    key: id, title, kind, level: growth.realLevel ?? growth.level, size: growth.size, style: catalogStyle(style),
    ...(Array.isArray(growth.houses) && { layout: {
      ...(Number.isSafeInteger(seed) && { seed }),
      floors: growth.houses.map(h => h.floors),
      specialty: growth.specialty?.slice(0, 8).map(({ kind, share }) => ({ kind, share })) ?? [],
      lively: Boolean(growth.lively),
    } }),
  })).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** Project the live world and registry IDs into the host's catalog shape. */
export function buildCatalog({ styles = HOUSE_STYLES, fillers = FILLER_IDS, leisure = LEISURE_IDS,
  coasts = COAST_IDS, plans = PLAN_IDS, landmarks, world } = {}) {
  const styleBundle = ["HOUSE_STYLES", "BIOMES", "TERRAINS", "EXTRAS", "houseStyles", "styles", "biomes", "terrains", "extras"]
    .some((name) => Object.hasOwn(styles, name));
  const houseStyles = styleBundle ? styles.HOUSE_STYLES ?? styles.houseStyles ?? styles.styles ?? HOUSE_STYLES : styles;
  const result = {
    styles: catalogIds(houseStyles),
    biomes: catalogIds(styles.BIOMES ?? styles.biomes ?? BIOMES),
    terrains: catalogIds(styles.TERRAINS ?? styles.terrains ?? TERRAINS),
    extras: catalogIds(styles.EXTRAS ?? styles.extras ?? EXTRAS),
    fillers: catalogPools(fillers), leisure: catalogPools(leisure),
    coasts: catalogIds(coasts), plans: catalogIds(plans),
    islands: catalogIslands(world),
    ...(world?.planet?.radius > 0 && { radius: world.planet.radius }),
  };
  if (landmarks !== undefined) result.landmarks = catalogIds(landmarks);
  return result;
}

const BASE = "/api/dsh-planet";
const CATALOG_INTERVAL = 30_000;
const RESTART_INTERVAL = 5 * 60_000;
const POLL_INTERVAL = 3000;
export const EMPTY_BLUEPRINT_STATE = Object.freeze({
  status: "off", rev: 0, blueprints: Object.freeze({}), assets: Object.freeze([]), catalogAt: null,
  // (null: the host has no such route yet — an older host, or DSH not restarted since the update)
  presets: null, drafts: null, outcomes: null, host: null,
});

const isRecord = value => !!value && typeof value === "object" && !Array.isArray(value);
const defaultFetch = (url, init) => globalThis.fetch(url, init);

// JSON object member order isn't part of the catalog or metadata. Arrays retain their wire order.
const jsonKey = value => JSON.stringify(value, (_key, v) => isRecord(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]))
  : v);

async function readHost(path, fetchImpl, signal) {
  const response = await fetchImpl(BASE + path, { credentials: "same-origin", signal });
  if (!response.ok) throw response;
  return response.json();
}

/** Poll for the lifetime of the client context. A null world is still loading; an empty islands
 * array in a real world is a directory in its own right. Keep the last good value of each route.
 * blueprints is the host's islands map; rev is its global revision. catalogAt is the time of
 * the most recent successful PUT. Stop cancels pending requests and suppresses late callbacks. */
export function startBlueprintSync({
  onState, fetchImpl = defaultFetch, now = Date.now, catalog = () => buildCatalog(), world = () => null, personHeight = () => null, ms = POLL_INTERVAL,
} = {}) {
  let state = EMPTY_BLUEPRINT_STATE;
  let gotBlueprints = false, assetsKey = "[]", presetsKey = null, draftsKey = null, hostKey = null;
  let sentCatalog, triedAt = -Infinity, catalogFailed = false;
  let stopped = false, timer, pending;

  async function uploadCatalog(signal) {
    const time = now();
    if (time >= triedAt && time - triedAt < CATALOG_INTERVAL) return null;
    const snapshot = world();
    if (snapshot == null) return null;
    const height = personHeight();
    const body = { ...catalog(), islands: catalogIslands(snapshot),
      ...(snapshot.planet?.radius > 0 && { radius: snapshot.planet.radius }),
      ...(Number.isFinite(height) && height >= 0.024 && height <= 0.07 && { personHeight: height }),
    };
    const signature = jsonKey(body);
    if (signature === sentCatalog) {
      catalogFailed = false; // A failed interim world reverted to the last successful upload.
      return null;
    }
    triedAt = time;
    const response = await fetchImpl(BASE + "/catalog", {
      method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: signature, signal,
    });
    if (!response.ok) throw response;
    return { signature, at: now() };
  }

  async function poll() {
    if (stopped) return;
    pending = new AbortController();
    const signal = pending.signal;
    const [blueprints, assets, upload, presets, drafts, hostInfo] = await Promise.allSettled([
      readHost("/blueprints", fetchImpl, signal), readHost("/assets", fetchImpl, signal), uploadCatalog(signal),
      readHost("/presets", fetchImpl, signal), readHost("/drafts", fetchImpl, signal), readHost("/host", fetchImpl, signal),
    ]);
    if (stopped) return;
    pending = null;
    const next = { ...state };
    let failed = false;
    if (blueprints.status === "fulfilled") {
      const doc = blueprints.value;
      if (isRecord(doc) && Number.isSafeInteger(doc.rev) && doc.rev >= 0 && isRecord(doc.islands)) {
        if (!gotBlueprints || doc.rev !== state.rev) {
          next.rev = doc.rev;
          next.blueprints = doc.islands;
          gotBlueprints = true;
        }
      } else failed = true;
    } else failed = true;
    if (assets.status === "fulfilled" && Array.isArray(assets.value?.assets)) {
      const list = assets.value.assets;
      const signature = jsonKey(list);
      if (signature !== assetsKey) {
        next.assets = list;
        assetsKey = signature;
      }
    } else failed = true;
    // the player's presets and the AI's drafts: optional routes (a host without them is not an error)
    if (presets.status === "fulfilled" && Array.isArray(presets.value?.presets)) {
      const signature = jsonKey(presets.value.presets);
      if (signature !== presetsKey) { next.presets = presets.value.presets; presetsKey = signature; }
    } else if (presets.status === "rejected" && presets.reason?.status === 404 && presetsKey !== null) { next.presets = null; presetsKey = null; }
    if (drafts.status === "fulfilled" && isRecord(drafts.value?.drafts)) {
      const signature = jsonKey([drafts.value.drafts, drafts.value.outcomes ?? null]);
      if (signature !== draftsKey) { next.drafts = drafts.value.drafts; next.outcomes = isRecord(drafts.value.outcomes) ? drafts.value.outcomes : {}; draftsKey = signature; }
    } else if (drafts.status === "rejected" && drafts.reason?.status === 404 && draftsKey !== null) { next.drafts = null; next.outcomes = null; draftsKey = null; }
    // what the running host can do (src/shared/hostFeatures.js): a host from before the route has none
    if (hostInfo.status === "fulfilled" && Array.isArray(hostInfo.value?.features)) {
      const signature = jsonKey(hostInfo.value.features);
      if (signature !== hostKey) { next.host = { features: [...hostInfo.value.features] }; hostKey = signature; }
    } else if (hostInfo.status === "rejected" && hostInfo.reason?.status === 404 && hostKey !== "old") { next.host = { features: [], old: true }; hostKey = "old"; }
    if (upload.status === "rejected") catalogFailed = true;
    else if (upload.value) {
      sentCatalog = upload.value.signature;
      next.catalogAt = upload.value.at;
      catalogFailed = false;
    }
    const restart = [blueprints, assets, upload].some(r => r.status === "rejected" && r.reason?.status === 404);
    if (restart) sentCatalog = undefined; // Re-register with the replacement host on recovery.
    next.status = restart ? "restart" : failed || catalogFailed ? "error" : "ok";
    const changed = next.status !== state.status || next.rev !== state.rev || next.blueprints !== state.blueprints ||
      next.assets !== state.assets || next.catalogAt !== state.catalogAt || next.presets !== state.presets || next.drafts !== state.drafts || next.host !== state.host;
    // Schedule before handing over to the renderer: it may stop this sync or throw while
    // applying a revision. In the latter case the next poll can still observe its rollback.
    const interval = restart ? RESTART_INTERVAL : typeof ms === "function" ? ms() : ms;
    timer = setTimeout(poll, Number.isFinite(interval) && interval > 0 ? interval : POLL_INTERVAL);
    if (changed) {
      state = next;
      onState?.(state);
    }
  }
  poll();
  function stop() {
    stopped = true;
    clearTimeout(timer);
    pending?.abort();
  }
  /** Poll again now (after the player changed something: the planet shows the host's answer sooner). */
  stop.poke = () => {
    if (stopped || pending) return;
    clearTimeout(timer);
    poll();
  };
  return stop;
}

/** Only report the revision that was being applied; the host checks its identity and age atomically. */
export async function reportCrash(key, rev, { fetchImpl = defaultFetch } = {}) {
  if (typeof key !== "string" || !key.trim() || !Number.isSafeInteger(rev) || rev <= 0) return false;
  try {
    const response = await fetchImpl(BASE + "/blueprints/mark-bad", {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, rev }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

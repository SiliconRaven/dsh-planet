/**
 * Planets other plugins declare (docs/mod-api.md 「多星球」): which islands each one claims, and the
 * world as one planet shows it. Islands nobody claims stay on the home planet (本机), and so do the raft
 * and the empty island. Pure.
 */
import { isUnder, isWslPath, normPath } from "./paths.js";

export const HOME_PLANET = "home";
export const HOME_NAME = "本机";

/** One key per folder: \\wsl$\ and \\wsl.localhost\ are the same place. */
const canon = (p) => normPath(p).replace(/^\/\/wsl\.localhost\//, "//wsl$/");
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The feed's planets (modFeed.js state.planets), well-formed ones only, in claim order: by `order`,
 * then by when they were declared. → [{ id: "from:key", from, key, name, icon, order, at, ids, posix, prefixes }]
 */
export function modPlanetList(list) {
  const out = [];
  const seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    if (!p || typeof p.from !== "string" || !p.from || typeof p.key !== "string" || !p.key) continue;
    const id = `${p.from}:${p.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const c = p.claim && typeof p.claim === "object" ? p.claim : {};
    const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : []);
    out.push({
      id, from: p.from, key: p.key,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : p.key,
      icon: typeof p.icon === "string" && p.icon ? p.icon : null,
      order: Number.isFinite(p.order) ? p.order : 0,
      at: Number.isFinite(p.at) ? p.at : 0,
      ids: new Set(texts(c.workspaceIds)),
      posix: c.posix === true,
      prefixes: texts(c.pathPrefixes).map(canon).filter(Boolean),
    });
  }
  return out.sort((a, b) => a.order - b.order || a.at - b.at || cmp(a.id, b.id));
}

/** Does this planet claim this island? (its workspace, a Linux path, or a folder prefix) */
export function claims(planet, island) {
  if (island.workspaceId && planet.ids.has(island.workspaceId)) return true;
  if (typeof island.path !== "string" || !island.path) return false;
  if (planet.posix && isWslPath(island.path)) return true;
  if (!planet.prefixes.length) return false;
  const p = canon(island.path);
  return planet.prefixes.some((pre) => isUnder(p, pre));
}

/** The planet an island is on: the first planet (in claim order) that claims it, else home. */
export function planetOfIsland(planets, island) {
  if (!island || island.kind === "raft" || island.kind === "empty") return HOME_PLANET;
  for (const p of planets) if (claims(p, island)) return p.id;
  return HOME_PLANET;
}

/**
 * The world as one planet shows it: that planet's islands and the people on them, its radius, and
 * where to look first there. Everything else (roster, inbox, counts, residents) stays the whole
 * world's; allIslands / allPeople keep every planet's for lookups. With no plugin planets this is the
 * very same world. An unknown planet id shows home.
 */
export function onPlanet(world, planetId) {
  const planets = world?.planets;
  if (!Array.isArray(planets) || planets.length < 2) return world;
  const pl = planets.find((p) => p.id === planetId) ?? planets[0];
  const islands = world.islands.filter((i) => (i.planet ?? HOME_PLANET) === pl.id);
  const ids = new Set(islands.map((i) => i.id));
  const people = world.people.filter((p) => ids.has(p.islandId));
  let attention = world.attention;
  if (attention && !ids.has(attention.islandId)) {
    // (who needs you most here, else the most recent island; never the raft before a project)
    const order = { waiting: 0, error: 1, working: 2 };
    const here = people.filter((p) => !p.sub && !p.free && order[p.state] != null)
      .sort((a, b) => order[a.state] - order[b.state] || b.updatedAt - a.updatedAt)[0];
    if (here) attention = { islandId: here.islandId, personId: here.id, reason: here.state };
    else {
      const best = [...islands].sort((a, b) => (b.kind !== "raft") - (a.kind !== "raft") || b.activeAt - a.activeAt)[0];
      attention = best ? { islandId: best.id, personId: null, reason: "recent" } : null;
    }
  }
  return {
    ...world, planetId: pl.id, islands, people, allIslands: world.islands, allPeople: world.people,
    planet: { radius: pl.radius, islandsArea: pl.islandsArea }, attention,
  };
}

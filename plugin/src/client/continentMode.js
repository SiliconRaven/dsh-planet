// 星球布局 (docs/M5-proposal.md 「大陆模式」 7): the world the planet shows — the model's own (群岛, one
// island per project), or the same world laid out on continents (大陆, src/world/continentWorld.js). Both
// carry the same islands, growth, styles and people; only the geography differs, so switching loses
// nothing. The continents' map is kept (settings.js continentMap) and fed back each time, so it is the same
// on every reload; it is only written once the world is complete (a half-loaded world would leave parks
// where the projects not read yet stand). Each planet (docs/mod-api.md 「多星球」) has its own continents
// and its own map: `world` is the one planet shown (model/planets.js onPlanet).
import { continentWorld } from "../world/continentWorld.js";
import { continentMap, setContinentMap } from "./settings.js";

export function laidOut(world, { mode = "islands", cap, save = true } = {}) {
  if (mode !== "continent" || !Array.isArray(world?.islands)) return world;
  const planet = world.planetId ?? "home";
  const m = continentMap(planet);
  const { world: w, state } = continentWorld(world, { cap, prev: m.state ?? null, pins: m.pins ?? {} });
  if (save && JSON.stringify(state) !== JSON.stringify(m.state ?? null)) setContinentMap({ state }, planet);
  return w;
}

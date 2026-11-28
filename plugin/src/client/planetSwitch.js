/**
 * Going from one planet to another (docs/mod-api.md 「多星球」): the stage fades out, the planet looked at
 * changes (hud.planet, kept in localStorage), useWorld hands the engine that planet's islands and people,
 * and once that world is in, the camera turns to where to look first (or to whatever we were flying
 * to) while the stage fades back in. The islands are built across frames as always.
 *
 * The roster, alerts, 找人 and the conversation windows are the whole world's: flying to someone or
 * something on another planet (rt.call's focus calls, so every caller) switches planets first.
 */
import { hud, setHud } from "./hudStore.js";
import { indexOf } from "./lookup.js";

export const HOME = "home";
export const FADE_OUT_MS = 180;

/** The planet the world on screen is (home when no plugin has a planet). */
export const shownPlanet = (world) => world?.planetId ?? HOME;
export const planetsOf = (world) => (Array.isArray(world?.planets) && world.planets.length ? world.planets : [{ id: HOME }]);

/** The planet an island is on; null for an island the world does not know. */
export function planetOfIsland(world, islandId) {
  if (!world || islandId == null) return null;
  const isl = indexOf(world).islandById.get(islandId);
  return isl ? isl.planet ?? HOME : null;
}

/** The planet a conversation is on (outside, at home, or only in the inbox); null when unknown. */
export function planetOfSession(world, id) {
  if (!world || id == null) return null;
  const ix = indexOf(world);
  const islandId = ix.personById.get(id)?.islandId ?? ix.residentById.get(id)?.islandId ?? ix.inboxBySession.get(id)?.islandId ?? null;
  return planetOfIsland(world, islandId);
}

/** Engine calls that look at something on the planet: which argument names it, an island or a person. */
const LOOKS = { focusIsland: "island", focusStation: "island", focusThing: "island", focusHouse: "island", turnTo: "island", focusPerson: "person" };

/** The planet an engine call has to be made on, when that is not the one shown; else null. */
export function planetFor(world, name, args) {
  const kind = LOOKS[name];
  if (!kind || !world) return null;
  const to = kind === "island" ? planetOfIsland(world, args[0]) : planetOfSession(world, args[0]);
  return to && to !== shownPlanet(world) ? to : null;
}

/**
 * Show another planet, then run `then` (a camera move there), or turn to where to look first. A
 * second call while one is under way replaces it. → false for a planet the world does not have.
 */
export function goPlanet(rt, id, then = null) {
  const world = rt.world;
  if (!planetsOf(world).some((p) => p.id === id)) return false;
  clearTimeout(rt.planetTimer);
  const h = hud(rt);
  if (id === shownPlanet(world) && h.planet === id) {
    rt.planetSwitch = null;
    if (h.planetFade) setHud(rt, { planetFade: false });
    then?.();
    return true;
  }
  rt.planetSwitch = { id, then };
  rt.log?.("planet", { to: id });
  // (nothing on screen to fade: change at once; the page finishes the switch when it shows the planet)
  if (!rt.attached) { setHud(rt, { planet: id, planetFade: false }); return true; }
  setHud(rt, { planetFade: true });
  rt.planetTimer = setTimeout(() => setHud(rt, { planet: id }), rt.planetFadeMs ?? FADE_OUT_MS);
  return true;
}

/**
 * After the page has handed the engine a world (PlanetPage's effect): when it is the planet we were
 * going to, make the camera move and fade back in. A planet that went away meanwhile: home is shown,
 * and that is where we stay.
 */
export function finishPlanetSwitch(rt, world) {
  const sw = rt.planetSwitch;
  if (!sw || hud(rt).planet !== sw.id) return false;
  const shown = shownPlanet(world);
  const gone = !planetsOf(world).some((p) => p.id === sw.id);
  if (shown !== sw.id && !gone) return false;
  rt.planetSwitch = null;
  if (!gone && sw.then) sw.then();
  else if (world?.attention?.islandId) rt.call("turnTo", world.attention.islandId, { ms: 700 });
  else rt.call("overview");
  if (hud(rt).planetFade) setHud(rt, { planetFade: false });
  return true;
}

/**
 * The player picked a planet (the switcher): what belongs to the planet left behind lets go — the
 * selection, 查看 / 建造 — and the planet is shown.
 */
export function choosePlanet(rt, id, { leaveModes } = {}) {
  const world = rt.world;
  const sel = rt.selection;
  const selPlanet = !sel ? null : sel.kind === "person" ? planetOfSession(world, sel.id) : planetOfIsland(world, sel.islandId ?? sel.id);
  if (sel && selPlanet !== id) rt.select(null);
  if (id !== shownPlanet(world)) leaveModes?.();
  return goPlanet(rt, id);
}

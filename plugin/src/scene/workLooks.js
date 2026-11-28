/**
 * Each house style's own specialty buildings (the works an island's main lines of work build at level 2:
 * docs/M3b-world.md §3.4). WORK_LOOKS[look][kind] is a builder like the ones in works.js —
 * (P, { pal, snow, look }) in the station frame, millimetres, the worker at the origin facing +Z, the
 * building behind them at −Z, grown by WORK_K about z = WORK_Z (stations.js workHelpers). A style that
 * has no table of its own, or no entry for a kind, builds the generic one in works.js.
 */
import { WORKS } from "./works.js";
import { cyberpunkWorks, outpostWorks, researchWorks } from "./works-tech.js";
import { NORTH_WORKS } from "./works-north.js";
import { VILLAGE_WORKS } from "./works-village.js";

export const WORK_KINDS = ["yard", "engine", "library", "observatory", "radioHut", "guild"];

/** look → { kind → builder }; each style group registers its file here */
export const WORK_LOOKS = {
  cyberpunk: cyberpunkWorks,
  outpost: outpostWorks,
  research: researchWorks,
  nordic: NORTH_WORKS.nordic,
  mediterranean: NORTH_WORKS.mediterranean,
  steampunk: NORTH_WORKS.steampunk,
  mushroom: NORTH_WORKS.mushroom,
  cottage: VILLAGE_WORKS.cottage, medieval: VILLAGE_WORKS.medieval, wafu: VILLAGE_WORKS.wafu, chinese: VILLAGE_WORKS.chinese,
};

export const workFor = (look, kind) => WORK_LOOKS[look]?.[kind] ?? WORKS[kind];

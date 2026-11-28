// A little picture of an island's look (docs/M3b-world.md §4, §10), drawn in SVG from the style alone:
// sky and ground from the environment, the coast from the terrain, two houses in the house style's
// shape and colours, trees of the environment. No image files. Used on the preset cards, in the
// island card and at the top of the 改造 panel.
import React, { useId } from "react";
import { paletteOf } from "../shared/styles.js";
import { BIOME_LOOK } from "./islandUi.js";

const INK = "#2B2545";
const SEA = ["#6DB4E2", "#2F74B5"];
const WINDOW = "#FFE7A3";
const CLIFF = "#A8957C";

/** Ground outline per terrain (viewBox 0 0 100 50, sea level ≈ 38). */
const GROUND = {
  plain: ["M10 39C10 33 14 30 22 30L78 30C86 30 90 33 90 39Z"],
  hills: ["M8 39C9 33 13 30 18 29C24 22 32 20 40 25C46 21 54 19 62 23C70 21 80 24 84 29C89 31 92 35 92 39Z"],
  cliffs: ["M13 40L15 25.5C15 24 16.4 23 18 23L82 23C83.6 23 85 24 85 25.5L87 40Z"],
  lake: ["M6 39C6 33 12 29.5 22 29.5L78 29.5C88 29.5 94 33 94 39Z"],
  archipelago: [
    "M4 39C5 34.5 8 32.5 13 32.5C18 32.5 22 34.5 24 39Z",
    "M28 39C30 30.5 35.5 26.5 46 26.5C56.5 26.5 62 30.5 64 39Z",
    "M68 39C70 34.5 74 32.5 80 32.5C86 32.5 90 34.5 92 39Z",
  ],
};
/** Where the houses and trees stand: [x, ground y, scale]. */
const LAYOUT = {
  plain: { houses: [[38, 30.4, 1], [60, 30.4, 1]], trees: [[24, 30.4, 0.95], [74, 30.4, 1]] },
  hills: { houses: [[34, 23.6, 1], [59, 23, 1]], trees: [[20, 29.2, 0.9], [77, 25.4, 1]] },
  cliffs: { houses: [[38, 23.4, 1], [62, 23.4, 1]], trees: [[23, 23.4, 0.95], [77, 23.4, 0.9]] },
  lake: { houses: [[24, 29.8, 1], [76, 29.8, 1]], trees: [[37, 29.8, 0.8], [63, 29.8, 0.85]] },
  archipelago: { houses: [[42, 27, 1], [80, 33, 0.8]], trees: [[13, 33, 0.8], [53, 27, 0.85]] },
};

/** One house, bottom centre at (x, y): the house style's outline in its palette (roof, wall, trim, accent). */
export function House({ kind, pal, x = 0, y = 0, s = 1 }) {
  let body;
  switch (kind) {
    case "wafu":
      body = (
        <>
          <rect x={-6} y={-6.5} width={12} height={6.5} fill={pal.wall} />
          <path d="M-4.2-6.5V0M4.2-6.5V0M-6-3.4h12" stroke={pal.trim} strokeWidth={0.7} fill="none" />
          <rect x={-1.2} y={-3.4} width={2.4} height={3.4} fill={pal.trim} stroke="none" />
          <path d="M-8.6-6.1C-6.2-6.5-5-8-4.3-10.6L4.3-10.6C5-8 6.2-6.5 8.6-6.1Z" fill={pal.roof} />
          <path d="M-3.8-11.6h7.6" stroke={pal.accent} strokeWidth={0.9} />
        </>
      );
      break;
    case "nordic":
      body = (
        <>
          <rect x={-5} y={-8} width={10} height={8} fill={pal.wall} />
          <path d="M-5-8V0M5-8V0" stroke={pal.trim} strokeWidth={0.8} />
          <rect x={-1.1} y={-4.2} width={2.2} height={4.2} fill={pal.accent} />
          <rect x={-1} y={-7.4} width={2} height={1.9} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <path d="M-6.8-7.4L0-14.2 6.8-7.4Z" fill={pal.roof} />
        </>
      );
      break;
    case "mediterranean":
      body = (
        <>
          <rect x={-5.6} y={-8} width={11.2} height={8} fill={pal.wall} />
          <rect x={-5.6} y={-8.6} width={11.2} height={0.9} fill={pal.trim} stroke="none" />
          <path d="M-3.7-8.6A3.7 3.7 0 0 1 3.7-8.6Z" fill={pal.roof} />
          <path d="M-1.1 0V-2.7A1.1 1.1 0 0 1 1.1-2.7V0Z" fill={pal.trim} />
          <rect x={2.2} y={-6.2} width={1.7} height={1.7} fill={pal.trim} stroke="none" />
          <circle cx={-3.6} cy={-1} r={0.9} fill={pal.accent} stroke="none" />
        </>
      );
      break;
    case "steampunk":
      body = (
        <>
          <rect x={3.2} y={-15} width={2} height={7} fill={pal.trim} />
          <circle cx={5.4} cy={-17} r={1.2} fill="#fff" fillOpacity={0.75} stroke="none" />
          <circle cx={7} cy={-19.2} r={1.6} fill="#fff" fillOpacity={0.6} stroke="none" />
          <rect x={-6} y={-8} width={12} height={8} fill={pal.wall} />
          <path d="M-6-8V-11.2L-2-8V-11.2L2-8V-11.2L6-8Z" fill={pal.roof} />
          <rect x={-1.2} y={-4.2} width={2.4} height={4.2} fill={pal.accent} />
          <circle cx={-3.6} cy={-4.6} r={1.2} fill={WINDOW} stroke={pal.trim} strokeWidth={0.6} />
        </>
      );
      break;
    case "cyberpunk":
      body = (
        <>
          <rect x={-5.5} y={-12} width={8} height={12} fill={pal.wall} />
          <rect x={2.5} y={-7} width={4.5} height={7} fill={pal.roof} />
          <path d="M-5.5-12h8M2.5-7H7" stroke={pal.trim} strokeWidth={0.8} />
          <rect x={-4.4} y={-10.6} width={5.8} height={1.4} fill={pal.accent} />
          <path d="M-4.2-7.4h5.4M-4.2-5h5.4M-4.2-2.6h5.4" stroke={WINDOW} strokeWidth={0.8} />
          <rect x={3.4} y={-5.6} width={2.6} height={1.2} fill={pal.accent} />
          <path d="M-1.5-12v-2.6M-2.6-14.6h2.2" stroke={pal.trim} strokeWidth={0.6} fill="none" />
        </>
      );
      break;
    case "medieval":
      body = (
        <>
          <rect x={-6} y={-6.5} width={8.5} height={6.5} fill={pal.wall} />
          <path d="M-7-6.5L-1.75-12 3.5-6.5Z" fill={pal.roof} />
          <rect x={2.5} y={-9} width={4} height={9} fill={pal.wall} />
          <path d="M2.2-9L4.5-12.2 6.8-9Z" fill={pal.roof} />
          <path d="M-6-3.6h8.5M-4-6.5l2 2.9M0.5-6.5l-2 2.9" stroke={pal.trim} strokeWidth={0.6} fill="none" />
          <rect x={-2.8} y={-2.8} width={2} height={2.8} fill={pal.trim} />
          <rect x={3.8} y={-6.6} width={1.4} height={1.8} fill={WINDOW} stroke={pal.trim} strokeWidth={0.4} />
        </>
      );
      break;
    case "research":
      body = (
        <>
          <rect x={-7} y={-5.5} width={7.5} height={5.5} fill={pal.wall} />
          <path d="M0.5 0V-3.2A3.5 3.5 0 017.5-3.2V0Z" fill={pal.roof} />
          <path d="M-7-5.5h7.5M0.5 0h7" stroke={pal.trim} strokeWidth={0.7} />
          <path d="M-6-3.4h5.5" stroke={WINDOW} strokeWidth={1.1} />
          <rect x={-4.6} y={-2} width={1.8} height={2} fill={pal.trim} />
          <path d="M4-6.7v-2.4M2.6-9.1h2.8" stroke={pal.trim} strokeWidth={0.6} />
          <circle cx={4} cy={-3.4} r={0.6} fill={pal.accent} />
        </>
      );
      break;
    case "outpost":
      body = (
        <>
          <rect x={-6.5} y={-7} width={9} height={7} fill={pal.wall} />
          <rect x={2.5} y={-4.6} width={4.5} height={4.6} fill={pal.wall} />
          <path d="M-6.5-7h9M2.5-4.6H7" stroke={pal.trim} strokeWidth={0.9} />
          <path d="M-6.5-2.2h2l1.2-1.2h1.6l-1.2 1.2h1.6l1.2-1.2h1.6l-1.2 1.2h1.4" stroke={pal.accent} strokeWidth={0.8} fill="none" />
          <rect x={-4.8} y={-5.6} width={2.4} height={1.6} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <rect x={-0.9} y={-5.6} width={2.4} height={1.6} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <rect x={3.6} y={-3.4} width={1.6} height={3.4} fill={pal.trim} />
          <path d="M-4-7v-3.2M-4-10.2l1.6-1.4" stroke={pal.trim} strokeWidth={0.6} fill="none" />
          <circle cx={6.3} cy={-5.4} r={0.6} fill={pal.accent} stroke="none" />
        </>
      );
      break;
    case "chinese":
      body = (
        <>
          <rect x={-6} y={-7} width={12} height={7} fill={pal.wall} />
          <path d="M-7-7.2h1.6V-9.4M7-7.2H5.4V-9.4" stroke={pal.roof} strokeWidth={1.1} fill="none" />
          <rect x={-1.3} y={-4} width={2.6} height={4} fill={pal.accent} />
          <rect x={-4.6} y={-5.4} width={2.2} height={2} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <rect x={2.4} y={-5.4} width={2.2} height={2} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <path d="M-9-7C-7.4-7-6.2-7.8-5.4-9.8H5.4C6.2-7.8 7.4-7 9-7L7.6-7.6H-7.6Z" fill={pal.roof} />
          <path d="M-5.4-9.8C-4.2-11.6 4.2-11.6 5.4-9.8Z" fill={pal.roof} />
          <path d="M-4.6-11.2h9.2" stroke={pal.trim} strokeWidth={0.6} />
        </>
      );
      break;
    case "mushroom":
      body = (
        <>
          <path d="M-3.6 0L-3.2-6H3.2L3.6 0Z" fill={pal.wall} />
          <path d="M-1 0V-2.4A1 1 0 0 1 1-2.4V0Z" fill={pal.trim} />
          <path d="M-7.6-5.6C-7.6-11.6-3.6-13.6 0-13.6C3.6-13.6 7.6-11.6 7.6-5.6Z" fill={pal.roof} />
          <circle cx={-3.6} cy={-9} r={1.1} fill={pal.accent} stroke="none" />
          <circle cx={0.8} cy={-11.4} r={1} fill={pal.accent} stroke="none" />
          <circle cx={4.2} cy={-8.2} r={1.1} fill={pal.accent} stroke="none" />
        </>
      );
      break;
    default: // cottage
      body = (
        <>
          <rect x={2.6} y={-12.6} width={1.8} height={3.4} fill={pal.trim} />
          <rect x={-5} y={-7} width={10} height={7} fill={pal.wall} />
          <rect x={-1} y={-4} width={2} height={4} fill={pal.accent} />
          <rect x={2} y={-5.6} width={1.9} height={1.9} fill={WINDOW} stroke={pal.trim} strokeWidth={0.5} />
          <path d="M-6.6-6.6L0-13 6.6-6.6Z" fill={pal.roof} />
        </>
      );
  }
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke={INK} strokeOpacity={0.6} strokeWidth={0.45} strokeLinejoin="round">
      {body}
    </g>
  );
}

function Tree({ look, snow, x, y, s }) {
  const trunk = <rect x={-0.6} y={-3} width={1.2} height={3} fill="#7A5A3A" stroke="none" />;
  let crown;
  if (look.treeKind === "pine") {
    crown = (
      <>
        <path d="M-3.8-2.4L0-11.4 3.8-2.4Z" fill={look.tree} />
        {snow ? <path d="M-1.5-8L0-11.4 1.5-8Z" fill="#fff" stroke="none" /> : null}
      </>
    );
  } else if (look.treeKind === "palm") {
    crown = (
      <>
        <path d="M0 0C.3-4 1-7 1.6-10" fill="none" stroke="#8B6A43" strokeWidth={1.1} strokeOpacity={1} />
        <path d="M1.6-10C-.6-11.6-2.8-10.8-4-8.6M1.6-10C3.8-11.6 6-10.8 7-8.4M1.6-10C.8-12.2-1-13-2.6-12.6M1.6-10C2.8-12 4.6-12.6 6-12" fill="none"
          stroke={look.tree} strokeWidth={1.3} strokeOpacity={1} strokeLinecap="round" />
      </>
    );
  } else {
    crown = (
      <>
        <circle cx={0} cy={-6.2} r={3.7} fill={look.tree} />
        <circle cx={-1.1} cy={-7.3} r={1.6} fill="#fff" fillOpacity={0.2} stroke="none" />
      </>
    );
  }
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke={INK} strokeOpacity={0.5} strokeWidth={0.45}>
      {look.treeKind === "palm" ? null : trunk}
      {crown}
    </g>
  );
}

/**
 * style: a resolved IslandStyle. round: crop to the middle for a round frame (the island card).
 */
export function IslandArt({ style, round = false, className = "" }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  if (!style) return null;
  const look = BIOME_LOOK[style.biome] ?? BIOME_LOOK.meadow;
  const pal = paletteOf(style);
  const terrain = GROUND[style.terrain] ? style.terrain : "plain";
  const lay = LAYOUT[terrain];
  const snow = style.biome === "snow";
  const sunny = style.biome === "tropical" || style.biome === "oasis";
  return (
    <svg className={`dpl-art ${className}`.trim()} viewBox={round ? "18 4 64 42" : "0 0 100 50"} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.sky[0]} />
          <stop offset="1" stopColor={look.sky[1]} />
        </linearGradient>
        <linearGradient id={`${uid}w`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SEA[0]} />
          <stop offset="1" stopColor={SEA[1]} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={100} height={50} fill={`url(#${uid}s)`} />
      {sunny ? <circle cx={84} cy={10} r={4.2} fill="#FFF1B8" /> : null}
      <ellipse cx={22} cy={10} rx={7.5} ry={2.4} fill="#fff" fillOpacity={0.75} />
      <ellipse cx={66} cy={7} rx={5.5} ry={1.8} fill="#fff" fillOpacity={0.6} />
      {snow ? <path d="M12 16h.1M34 6h.1M48 14h.1M58 18h.1M90 20h.1M76 14h.1" stroke="#fff" strokeWidth={1.4} strokeLinecap="round" /> : null}
      <rect x={0} y={35} width={100} height={15} fill={`url(#${uid}w)`} />
      {terrain === "cliffs" ? (
        <g stroke={INK} strokeOpacity={0.35} strokeWidth={0.45}>
          {/* a rock face with a grass cap, so cliffs read differently from a plain */}
          <path d={GROUND.cliffs[0]} fill={CLIFF} />
          <path d="M14.4 30H85.6M13.8 35H86.2M30 25.5V30M58 30V35M72 25.5V30M24 35V40M46 35V40" fill="none" strokeOpacity={0.22} strokeWidth={0.6} />
          <path d="M15 27.2V25.5C15 24 16.4 23 18 23L82 23C83.6 23 85 24 85 25.5V27.2C80 26 76 28 70 26.6C62 28 54 26 46 27.4C38 26 30 28 22 26.6C19 27.4 17 26.8 15 27.2Z" fill={look.ground} />
        </g>
      ) : GROUND[terrain].map((d, i) => (
        <g key={i}>
          <path d={d} transform="translate(0 4)" fill={look.earth} stroke={INK} strokeOpacity={0.35} strokeWidth={0.45} />
          <path d={d} fill={look.ground} stroke={INK} strokeOpacity={0.35} strokeWidth={0.45} />
        </g>
      ))}
      {terrain === "lake" ? <ellipse cx={50} cy={31.8} rx={9.5} ry={2.2} fill={SEA[0]} stroke={INK} strokeOpacity={0.3} strokeWidth={0.4} /> : null}
      {lay.trees.map(([x, y, s], i) => <Tree key={`t${i}`} look={look} snow={snow} x={x} y={y} s={s} />)}
      {lay.houses.map(([x, y, s], i) => <House key={`h${i}`} kind={style.houseStyle} pal={pal} x={x} y={y} s={s} />)}
      <rect x={0} y={40.5} width={100} height={9.5} fill={SEA[1]} fillOpacity={0.88} />
      <path d="M0 40.6H100" stroke="#CFEFFB" strokeOpacity={0.7} strokeWidth={0.6} />
    </svg>
  );
}

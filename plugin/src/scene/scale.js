/**
 * The size table (docs/M3b-world.md §2): everything people use is sized from one number, the height
 * of a person of the current character pack (pack scale included), in planet units. Change the
 * character model and only that base changes.
 *
 *   door ≥ 1.25 × person, one storey ≈ 1.6 × person, window sills at chest height.
 *
 * The whale maid (pack scale 0.75) stands about 36 character units = 0.036 planet units; M1's chibi
 * about 46. The engine builds islands for DEFAULT_PERSON_H and rebuilds them when a pack whose people
 * are more than REBUILD_K taller or shorter comes in.
 */

export const DEFAULT_PERSON_H = 0.036;
export const REBUILD_K = 0.12;
/** A person's body radius at scale 1 (sub-agents are 0.72×): clearance and personal space. */
export const BODY_R = 0.009;

/** Height (planet units) of a person of this pack, from layer.pack() (null → the default). */
export function personHeightOf(info) {
  if (!info || !Number.isFinite(info.height) || info.height <= 0) return DEFAULT_PERSON_H;
  return Math.min(0.07, Math.max(0.024, info.height * 0.001));
}

/**
 * Height (planet units) of the people of a pack description (pack.json + base, or "chibi" / builtin),
 * before it is loaded: (LEG + NECK + HEAD_TOP) × scale, the rig's defaults where pack.json says nothing.
 */
export function heightOfDesc(desc) {
  const builtin = desc == null || desc === "chibi" || desc.id === "chibi" || desc.kind === "builtin";
  if (builtin) return 0.0456;
  const d = desc.dims && typeof desc.dims === "object" ? desc.dims : {};
  const n = (v, def) => (Number.isFinite(v) ? v : def);
  const h = (n(d.LEG, 12) + n(d.NECK, 14.2) + n(d.HEAD_TOP, 19.4)) * n(desc.scale, 1) * 0.001;
  return Math.min(0.07, Math.max(0.024, h));
}

/** The size table for people `h` tall. Every length is in planet units. */
export function makeScale(h = DEFAULT_PERSON_H) {
  const q = Math.round(h * 2000) / 2000; // half-millimetre steps: the key stays stable
  return Object.freeze({
    person: q,
    body: BODY_R,
    // a house: storeys, the door people walk through, windows at chest height
    storey: 1.6 * q,
    door: Object.freeze({ w: 0.72 * q, h: 1.32 * q }),
    sill: 0.62 * q,
    win: Object.freeze({ w: 0.42 * q, h: 0.5 * q }),
    house: Object.freeze({ w: 2.05 * q, d: 1.75 * q, roof: 0.95 * q, eave: 0.11 * q, base: 0.09 * q }),
    // a level-1 home: a ridge tent whose door flap clears the head
    tent: Object.freeze({ w: 1.55 * q, d: 2.0 * q, h: 1.62 * q }),
    // outside
    tree: Object.freeze({ h: 2.4 * q, crown: 0.62 * q }),
    rail: 0.55 * q,           // fences, railings: waist high
    lamp: 2.2 * q,            // street lamps
    path: 0.3 * q,            // half width of a path
    plaza: 1.05 * q,          // plaza radius (level 4+: a fountain plaza, wider)
    dock: Object.freeze({ w: 1.05 * q, wBig: 1.55 * q }),
    step: 0.6 * BODY_R,       // the door point: this far in front of the wall (the doorway)
  });
}

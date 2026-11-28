/**
 * Mods on the planet (decision 64): what other plugins sent (modFeed.js state) laid over the world
 * the model built. Bubbles replace a person's bubble for their few seconds; badges are small chips
 * by the name (at most 2 per person); island notes are lines on the island card (projects only:
 * notes are keyed by DSH's workspaceId). Pure; the world is copied only where something changed.
 */
export const MOD_ICON_GLYPH = Object.freeze({
  flag: "⚑", check: "✓", warn: "!", work: "⚒", clock: "◷", bell: "♪", spark: "✦", gear: "⚙", book: "▤", radio: "◎",
});
const MAX_CHIPS = 2;

export function withMods(world, mods) {
  if (!world || !mods) return world;
  const bubbles = mods.bubbles ?? {};
  const badges = mods.badges ?? {};
  const notes = mods.notes ?? {};
  if (!Object.keys(bubbles).length && !Object.keys(badges).length && !Object.keys(notes).length) return world;
  let peopleChanged = false;
  const people = world.people.map((p) => {
    const b = bubbles[p.id];
    const chips = badges[p.id];
    if (!b && !chips?.length) return p;
    peopleChanged = true;
    const out = { ...p };
    if (b) out.bubble = { kind: "mod", text: b.text, sticky: true, from: b.from };
    if (chips?.length) {
      out.modBadges = chips.slice(-MAX_CHIPS).map((c) => ({ glyph: MOD_ICON_GLYPH[c.icon] ?? MOD_ICON_GLYPH.flag, text: c.text ?? "", tone: c.tone ?? "info", from: c.from }));
    }
    return out;
  });
  let islandsChanged = false;
  const islands = world.islands.map((isl) => {
    const list = isl.workspaceId ? notes[isl.workspaceId] : null;
    if (!list?.length) return isl;
    islandsChanged = true;
    return { ...isl, modNotes: list.map((n) => ({ key: `${n.from}|${n.key}`, text: n.text, icon: n.icon ?? null, from: n.from })) };
  });
  if (!peopleChanged && !islandsChanged) return world;
  return { ...world, people: peopleChanged ? people : world.people, islands: islandsChanged ? islands : world.islands };
}

/** The mod notices still to show (not dismissed), newest first. */
export function modNotices(mods, dismissed) {
  const list = mods?.notices ?? [];
  const out = [];
  for (let i = list.length - 1; i >= 0; i--) if (!dismissed?.has(list[i].seq)) out.push(list[i]);
  return out;
}

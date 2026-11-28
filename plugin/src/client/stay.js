/**
 * Stay on the planet (decision 74). DSH switches to its conversation page on its own in two cases:
 * - a hot reload of this plugin (every release): the planet's `main` entry is gone for a moment,
 *   and the layout drops an active panel that has no entry (dsh-client-ui-layout retainMainPanels);
 * - DSH clears its current conversation (one archived from here) or navigates while something of
 *   ours is in flight (the folder picker, a new project, archiving).
 * Across a reload, globalThis keeps whether the planet was in front and which conversation windows
 * were open; actions of ours that may make DSH navigate set rt.stayUntil, and a switch away from
 * the planet to the conversation page before then is undone. What the user asks for themselves
 * (在 DSH 里打开, a page from 总入口) clears rt.stayUntil first.
 */
export const RELOAD_KEY = "__dshPlanetReload";
export const RELOAD_FRESH_MS = 20000;

/** What a reload should bring back: null, or { chats: [{ id, min }] } when the planet was in front. */
export function reloadPlan(saved, now = Date.now()) {
  if (!saved || !saved.active || !(now - saved.at < RELOAD_FRESH_MS)) return null;
  return { chats: Array.isArray(saved.chats) ? saved.chats.filter((c) => c && typeof c.id === "string").slice(0, 4) : [] };
}

/** Was this switch DSH's doing while we asked to stay? (from the planet to the conversation page only) */
export function shouldReturn(before, after, stayUntil, now = Date.now()) {
  return before === "dsh-planet" && after === null && now < (stayUntil ?? 0);
}

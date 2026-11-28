/**
 * Mods, client side of the feed (docs/mod-api.md 「客户端拉取」): what other plugins sent to the
 * planet through the host's dshPlanet service, polled from GET /api/dsh-planet/mods/feed.
 *
 * Local state: { cursor, notices: [item…] (newest last, ≤ 50, unexpired), bubbles: { sessionId → item },
 * badges: { sessionId → [badge…] }, notes: { workspaceId → [note…] }, planets: [planet…] (the planets other
 * plugins declared, docs/mod-api.md 「多星球」), status: "off"|"ok"|"restart"|"error" }.
 * applyFeed is pure (tested); startModFeed polls and hands each new state to onState.
 */
export const EMPTY_MODS = Object.freeze({ cursor: 0, notices: [], bubbles: {}, badges: {}, notes: {}, planets: [], status: "off" });
const MAX_NOTICES = 50;

const live = (it, now) => it && (it.expiresAt == null || it.expiresAt > now);

/** One feed response on top of the previous state (the host's state replaces ours wholesale). */
export function applyFeed(prev, body, now = Date.now()) {
  const base = prev ?? EMPTY_MODS;
  if (!body || typeof body !== "object") return { ...base, status: "error" };
  const items = Array.isArray(body.items) ? body.items : [];
  const notices = [...base.notices.filter((n) => live(n, now))];
  const bubbles = {};
  for (const [sid, b] of Object.entries(base.bubbles)) if (live(b, now)) bubbles[sid] = b;
  for (const it of items) {
    if (!it || !live(it, now) || typeof it.text !== "string") continue;
    if (it.kind === "notify") notices.push(it);
    else if (it.kind === "bubble" && it.sessionId) bubbles[it.sessionId] = it;
  }
  const pick = (table) => {
    const out = {};
    for (const [id, list] of Object.entries(table ?? {})) {
      const ok = (Array.isArray(list) ? list : []).filter((x) => live(x, now));
      if (ok.length) out[id] = ok;
    }
    return out;
  };
  // (a host from before planets sends none; buildWorld checks each one's shape)
  const planets = Array.isArray(body.state?.planets) ? body.state.planets.filter((p) => p && typeof p === "object") : [];
  return {
    cursor: Number.isSafeInteger(body.cursor) && body.cursor >= 0 ? body.cursor : base.cursor,
    notices: notices.slice(-MAX_NOTICES), bubbles,
    badges: pick(body.state?.badges), notes: pick(body.state?.notes), planets, status: "ok",
  };
}

/** Drop what expired since the last poll (bubbles last seconds; called on every poll and tick). */
export function expireMods(state, now = Date.now()) {
  const bubbles = {};
  let changed = false;
  for (const [sid, b] of Object.entries(state.bubbles)) { if (live(b, now)) bubbles[sid] = b; else changed = true; }
  const notices = state.notices.filter((n) => live(n, now));
  if (notices.length !== state.notices.length) changed = true;
  return changed ? { ...state, bubbles, notices } : state;
}

/**
 * Poll the feed every `ms` (faster while the planet is open: pass a getter). 404 = the host half is
 * older (DSH not restarted since the mod API arrived): status "restart", polled again only every
 * 5 minutes. → stop()
 */
const sig = (s) => JSON.stringify([s.status, s.notices.map((n) => n.seq), s.bubbles, s.badges, s.notes, s.planets]);

export function startModFeed({ onState, ms = () => 3000, fetchImpl = (u, o) => fetch(u, o), now = () => Date.now() } = {}) {
  let state = EMPTY_MODS;
  let stopped = false;
  let timer = null;
  const tick = async () => {
    if (stopped) return;
    let next = state;
    try {
      const res = await fetchImpl(`/api/dsh-planet/mods/feed?since=${state.cursor}`, { credentials: "same-origin" });
      if (res.status === 404) next = { ...expireMods(state, now()), status: "restart" };
      else if (!res.ok) next = { ...expireMods(state, now()), status: "error" };
      else next = applyFeed(state, await res.json(), now());
    } catch {
      next = { ...expireMods(state, now()), status: "error" };
    }
    if (stopped) return;
    // (only a real change reaches onState: every new object would rebuild the planet's world)
    if (sig(next) === sig(state)) state = { ...state, cursor: next.cursor };
    else { state = next; onState?.(state); }
    if (stopped) return; // (onState may have stopped us)
    timer = setTimeout(tick, state.status === "restart" ? 5 * 60 * 1000 : Math.max(1000, ms()));
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}

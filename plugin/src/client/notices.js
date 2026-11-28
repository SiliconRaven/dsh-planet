/**
 * 星球外的通知 (decision 66): what changed in DSH's session status that the user should hear about
 * while another DSH page (or another app) is in front. Pure functions; notify.jsx draws them.
 *
 * status: Map(sessionId → { running, pendingInteraction?, completionUnread? }) (useSessionStatus).
 * Events: "ask" (an approval waits), "question" (a question waits), "done" (finished, not yet read).
 */

/** What one session's status says, reduced to the three things a notice is about. */
export function noticeState(st) {
  const pi = st?.pendingInteraction;
  return {
    ask: Boolean(pi) && pi.kind !== "question" ? (pi.kind ?? "approval") : null,
    question: Boolean(pi) && pi.kind === "question",
    done: st?.completionUnread === true,
  };
}

/**
 * The events between two status snapshots, oldest-first order of the next map. A session that is
 * new in `next` counts as changed from nothing; prev = null (the first snapshot) gives no events,
 * so opening DSH does not replay everything that was already waiting.
 * → [{ id, kind: "ask" | "question" | "done", toolName, reason }]
 */
export function noticeEvents(prev, next) {
  if (!prev || !next) return [];
  const out = [];
  for (const [id, st] of next) {
    const a = noticeState(prev.get(id));
    const b = noticeState(st);
    const pi = st?.pendingInteraction;
    if (b.ask && !a.ask) out.push({ id, kind: "ask", toolName: pi?.toolName ?? null, reason: pi?.reason ?? null });
    else if (b.question && !a.question) out.push({ id, kind: "question", toolName: null, reason: null });
    else if (b.done && !a.done && !b.ask && !b.question) out.push({ id, kind: "done", toolName: null, reason: null });
  }
  return out;
}

/** How many people need the user now (the number on the sidebar icon) and whether anyone finished. */
export function badgeCounts(status, hidden = null) {
  let need = 0, done = 0;
  if (!status) return { need, done };
  for (const [id, st] of status) {
    if (hidden?.has(id)) continue;
    const s = noticeState(st);
    if (s.ask || s.question) need++;
    else if (s.done) done++;
  }
  return { need, done };
}

const clip = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** The notice's words. who: the person's name (or null), title: the conversation's title. */
export function noticeText(ev, who, title) {
  const name = who ?? clip(title, 16) ?? "有人";
  const task = who && title ? `（${clip(title, 16)}）` : "";
  if (ev.kind === "ask") {
    const what = clip(ev.reason, 28) || (ev.toolName ? `要用 ${ev.toolName}` : "");
    return { tone: "warning", title: `${name}在请示`, text: `${name}${task}在请示${what ? `：${what}` : ""}` };
  }
  if (ev.kind === "question") return { tone: "warning", title: `${name}有话问你`, text: `${name}${task}有话问你` };
  return { tone: "success", title: `${name}交差了`, text: `${name}${task}交差了` };
}

/**
 * Which events become notices now. Skipped: everything while the planet is in front (its own alerts
 * show them), the conversation the user is looking at on DSH's conversation page, and repeats of
 * the same (session, kind) within `quietMs`.
 * ctx: { planetActive, viewingId, last: Map(key → at), now, quietMs }
 */
export function pickNotices(events, { planetActive = false, viewingId = null, last = new Map(), now = Date.now(), quietMs = 30000 } = {}) {
  if (planetActive) return [];
  const out = [];
  for (const ev of events) {
    if (ev.id === viewingId) continue;
    const key = `${ev.id}|${ev.kind}`;
    if (now - (last.get(key) ?? -Infinity) < quietMs) continue;
    last.set(key, now);
    out.push(ev);
  }
  return out;
}

// 找人 also searches what was said in conversations: DSH's session search (ctx.sessions.search, off
// in a stock DSH), the pure part. What to send, how to read the answer (hits, switched off, failed,
// superseded), which person each hit is, and where the query is in a snippet. Finder.jsx asks
// (debounced, stale calls aborted), runtime.js makes the call. test/content-search.test.js.
//
// DSH: sessions.search(query, signal) → { ok, value: { items: [{ sessionId, snippet }], hasMore } }
// or { ok: false, error: { code, message } }; at most 20 sessions, snippets up to 240 characters,
// queries up to 500 (dsh-api-session-controller client.js 3303-3314, 3916; index.js 1852, 2009-2090).
import { rosterById } from "./hud.js";

/** Shorter queries are not sent (one character matches nearly everything). */
export const SEARCH_MIN = 2;
/** DSH refuses longer ones (SESSION_SEARCH_QUERY_MAX_CHARS). */
export const SEARCH_MAX = 500;
/** Typing pauses this long before a search goes out. */
export const SEARCH_DEBOUNCE_MS = 300;

/** What to send for the typed text: trimmed, at most SEARCH_MAX characters; "" when too short. */
export function searchQuery(raw) {
  if (typeof raw !== "string") return "";
  const chars = [...raw.trim()];
  if (chars.length < SEARCH_MIN) return "";
  return chars.slice(0, SEARCH_MAX).join("").trim();
}

const textOf = (err) => {
  if (!err) return "";
  if (typeof err === "string") return err;
  return `${err.code ?? ""} ${err.name ?? ""} ${err.message ?? ""} ${err.rpcError?.code ?? ""}`;
};

/**
 * Search is switched off in this DSH (the stock config): the Host's SESSION_QUERY_SEARCH_DISABLED, or
 * the gateway/internal "session search failed" / "session search is unavailable" it is folded into.
 */
export function isSearchOff(err) {
  const s = textOf(err);
  if (/SESSION_QUERY_SEARCH_DISABLED|session search is disabled/i.test(s)) return true;
  const code = err?.code ?? err?.rpcError?.code;
  return code === "gateway/internal" && /session search (failed|is unavailable)/i.test(s);
}

/** A call that was superseded (its AbortSignal fired): nothing to show. */
export function isAborted(err) {
  const code = err?.code ?? err?.rpcError?.code;
  return code === "gateway/cancelled" || err?.name === "AbortError";
}

/**
 * Read what DSH answered (or threw): { kind: "hits", items, hasMore } · { kind: "off" } ·
 * { kind: "aborted" } · { kind: "error", message }. items: [{ sessionId, snippet }], one per session.
 */
export function searchOutcome(result, { aborted = false, thrown = null } = {}) {
  if (aborted) return { kind: "aborted" };
  const err = thrown ?? (result && result.ok === false ? result.error ?? { message: "没有结果" } : null);
  if (err) {
    if (isAborted(err)) return { kind: "aborted" };
    if (isSearchOff(err)) return { kind: "off" };
    return { kind: "error", message: String(err?.message ?? err).slice(0, 160) };
  }
  const value = result?.ok === true ? result.value : null;
  if (!value || !Array.isArray(value.items)) return { kind: "error", message: "DSH 回的结果看不懂" };
  const seen = new Set();
  const items = [];
  for (const it of value.items) {
    if (!it || typeof it.sessionId !== "string" || !it.sessionId || seen.has(it.sessionId)) continue;
    seen.add(it.sessionId);
    items.push({ sessionId: it.sessionId, snippet: typeof it.snippet === "string" ? it.snippet : "" });
  }
  return { kind: "hits", items, hasMore: value.hasMore === true };
}

/**
 * Who each hit is: { id, snippet, entry } with the roster entry (person or apprentice) when they are on
 * the planet, else { archived } (DSH cannot open those until restored), else neither.
 */
export function hitRows(world, items) {
  const roster = rosterById(world);
  const archived = new Map((world?.archived ?? []).map((a) => [a.id, a]));
  return (items ?? []).map((it) => ({
    id: it.sessionId, snippet: it.snippet,
    entry: roster.get(it.sessionId) ?? null,
    archived: roster.has(it.sessionId) ? null : archived.get(it.sessionId) ?? null,
  }));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A snippet cut where the query is, for <mark>: [{ text, hit }]. The whole phrase first (DSH searches
 * a literal phrase); when the snippet does not have it as typed, each word of it. Case-insensitive.
 * A first match further in than `lead` characters drops the start for "…", so it shows in two lines.
 */
export function markParts(snippet, query, { lead = 36 } = {}) {
  const s = typeof snippet === "string" ? snippet.replace(/\s+/g, " ").trim() : "";
  const q = typeof query === "string" ? query.trim() : "";
  if (!s) return [];
  if (!q) return [{ text: s, hit: false }];
  const lower = s.toLowerCase();
  const terms = lower.includes(q.toLowerCase()) ? [q] : q.split(/\s+/).filter((w) => w && lower.includes(w.toLowerCase()));
  if (!terms.length) return [{ text: s, hit: false }];
  const re = new RegExp(`(${terms.sort((a, b) => b.length - a.length).map(escapeRe).join("|")})`, "gi");
  const out = [];
  let at = 0;
  for (const m of s.matchAll(re)) {
    if (!m[0]) continue;
    if (m.index > at) out.push({ text: s.slice(at, m.index), hit: false });
    out.push({ text: m[0], hit: true });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at), hit: false });
  const first = out[0];
  if (first && !first.hit && out.length > 1 && [...first.text].length > lead) {
    out[0] = { text: `…${[...first.text].slice(-lead).join("").replace(/^[\s，。、；：！？,.;:!?]+/, "")}`, hit: false };
  }
  return out;
}

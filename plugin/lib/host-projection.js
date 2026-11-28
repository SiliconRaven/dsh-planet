/**
 * dsh-planet — Host session projection `dshPlanet` (docs/M3b-world.md §8.1).
 *
 * The same view and rules as dsh-agent-pulse's `agentPulse` (its docs/contract.md §2: running, turn,
 * openTools, openApprovals, live, lastEnd, model, turns[≤200]) plus lifetime totals that are not
 * limited by the 200-turn window:
 *
 *   totals: { turns, tools, files, outTokens, inTokens, cacheReadTokens, cacheWriteTokens, firstSeq, lastSeq }
 * `outTokens`: the model's output tokens over the session's life (each assistant/message's usage), how
 * much the conversation wrote: island growth counts it (docs/M3b-world.md §13).
 * DSH's `inputTokens` is uncached input. The wallet counts it and both cache buckets in addition to output.
 *
 * `files` counts distinct edited files: the state keeps up to 2000 file keys (8-char path hashes,
 * `fileKeys`); past that every edit of a file not in the set just adds one. The keys stay in the
 * Host's state and are left out of the wire view.
 *
 * `apply` is a pure synchronous fold of the session log (replay and checkpoints depend on it):
 * recency is the event's seq, never wall-clock time, and an ignored event returns the same state.
 * `totals.firstSeq` / `lastSeq` are the seqs of the first / latest event that changed the state.
 */
import { FAMILIES, fileKey, resultCallId, shortTarget, toolFamily } from "./host-rules.js";

export const PROJECTION_KEY = "dshPlanet";
export const MAX_TURNS = 200;
export const MAX_FILE_KEYS = 2000;

/** Duck-typed stand-in for a zod schema: a synchronous plain object (zod is not available). */
export const plainObjectSchema = {
  parse(value) {
    if (value === null || typeof value !== "object" || typeof value.then === "function" || Array.isArray(value)) {
      throw new TypeError("dshPlanet: expected a plain object");
    }
    return value;
  },
};

const zeroTools = () => Object.fromEntries(FAMILIES.map((f) => [f, 0]));
const reportedTokens = (value) => Number.isFinite(value) && value > 0 ? value : 0;

export const INITIAL = Object.freeze({
  v: 1,
  running: false,
  turn: null,
  openTools: Object.freeze([]),
  openApprovals: 0,
  live: null,
  lastEnd: null,
  model: null,
  turns: Object.freeze([]),
  totals: Object.freeze({
    turns: 0, tools: Object.freeze(zeroTools()), files: 0,
    outTokens: 0, inTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, firstSeq: null, lastSeq: null,
  }),
  fileKeys: Object.freeze([]),
});

/** Replace the last turn record (no-op when there is none). */
function patchLast(turns, patch) {
  if (turns.length === 0) return turns;
  const last = turns[turns.length - 1];
  return [...turns.slice(0, -1), { ...last, ...(typeof patch === "function" ? patch(last) : patch) }];
}

/** The agentPulse fold plus totals.turns / tools / files; seqs are stamped by apply(). */
function fold(state, event) {
  const data = event.data;
  const totals = state.totals ?? INITIAL.totals;
  switch (event.type) {
    case "turn/start": {
      const turnNum = typeof data?.turn === "number" ? data.turn : state.turn;
      const startSeq = typeof event.seq === "number" ? event.seq : 0;
      const record = {
        turn: turnNum ?? 0, startSeq, endSeq: null, endKind: null,
        tools: {}, targets: [], files: [], model: state.model, approvals: 0, text: "",
      };
      // A repeated start of the current turn replaces its record and is not a new turn.
      const repeat = typeof data?.turn === "number" && data.turn === state.turn;
      const turns = [...state.turns.filter((t) => t.turn !== turnNum), record].slice(-MAX_TURNS);
      return {
        ...state, running: true, turn: turnNum, openTools: [], openApprovals: 0, live: null, turns,
        totals: repeat ? totals : { ...totals, turns: totals.turns + 1 },
      };
    }

    case "tool/call": {
      const callId = data?.callId ? String(data.callId) : "";
      const name = data?.name ? String(data.name) : "unknown";
      const raw = shortTarget(data?.arguments);
      const target = raw ? raw.slice(0, 40) : null;
      const fam = toolFamily(name);
      const openTools = callId
        ? [...state.openTools.filter((t) => t.callId !== callId), { callId, name }].slice(-8)
        : state.openTools;
      const live = { tool: name, target, seq: typeof event.seq === "number" ? event.seq : null };
      const turns = patchLast(state.turns, (cur) => {
        const tools = { ...cur.tools };
        if (Object.prototype.hasOwnProperty.call(tools, name)) tools[name] += 1;
        else if (Object.keys(tools).length < 12) tools[name] = 1;
        const out = { tools };
        if (target && !cur.targets.includes(target) && cur.targets.length < 5) out.targets = [...cur.targets, target];
        const files = cur.files ?? [];
        if (target && fam === "edit" && !files.includes(target) && files.length < 5) out.files = [...files, target];
        return out;
      });
      let { files } = totals;
      let fileKeys = state.fileKeys ?? INITIAL.fileKeys;
      if (fam === "edit") {
        const key = fileKey(data?.arguments);
        if (key && !fileKeys.includes(key)) {
          files += 1;
          if (fileKeys.length < MAX_FILE_KEYS) fileKeys = [...fileKeys, key];
        }
      }
      return {
        ...state, openTools, live, turns, fileKeys,
        totals: { ...totals, tools: { ...totals.tools, [fam]: (totals.tools[fam] ?? 0) + 1 }, files },
      };
    }

    case "tool/result": {
      const callId = resultCallId(data);
      if (!callId) return state;
      const openTools = state.openTools.filter((t) => t.callId !== callId);
      return openTools.length === state.openTools.length ? state : { ...state, openTools };
    }

    case "request/header": {
      // Route of each model request: data.header.config.{provider, model}.
      const cfg = data?.header?.config;
      if (typeof cfg?.provider !== "string" || typeof cfg?.model !== "string") return state;
      const model = `${cfg.provider}/${cfg.model}`;
      const last = state.turns.at(-1);
      const turnNeedsIt = state.running && last !== undefined && last.model !== model;
      if (model === state.model && !turnNeedsIt) return state;
      return { ...state, model, turns: turnNeedsIt ? patchLast(state.turns, { model }) : state.turns };
    }

    case "approval/asked":
      return {
        ...state,
        openApprovals: state.openApprovals + 1,
        turns: patchLast(state.turns, (cur) => ({ approvals: (cur.approvals || 0) + 1 })),
      };

    case "approval/decided": {
      const openApprovals = Math.max(0, state.openApprovals - 1);
      return openApprovals === state.openApprovals ? state : { ...state, openApprovals };
    }

    case "assistant/message": {
      const usage = data?.usage;
      const out = reportedTokens(usage?.outputTokens), input = reportedTokens(usage?.inputTokens);
      const cacheRead = reportedTokens(usage?.cacheReadTokens), cacheWrite = reportedTokens(usage?.cacheWriteTokens);
      const withTokens = out || input || cacheRead || cacheWrite ? { ...state, totals: {
        ...totals,
        outTokens: (totals.outTokens ?? 0) + Math.round(out),
        inTokens: (totals.inTokens ?? 0) + Math.round(input),
        cacheReadTokens: (totals.cacheReadTokens ?? 0) + Math.round(cacheRead),
        cacheWriteTokens: (totals.cacheWriteTokens ?? 0) + Math.round(cacheWrite),
      } } : state;
      const blocks = data?.message?.content;
      if (!Array.isArray(blocks) || state.turns.length === 0) return withTokens;
      const pieces = blocks.filter((b) => b && b.type === "text" && typeof b.text === "string" && b.text.trim()).map((b) => b.text);
      if (pieces.length === 0) return withTokens;
      const text = pieces.join(" ").replace(/\s+/g, " ").trim().slice(0, 80);
      return { ...withTokens, turns: patchLast(state.turns, { text }) };
    }

    case "turn/end": {
      const turnNum = typeof data?.turn === "number" ? data.turn : state.turn;
      const rawKind = data?.reason?.kind;
      const kind = rawKind === "error" || rawKind === "aborted" ? rawKind : "completed";
      const seq = typeof event.seq === "number" ? event.seq : 0;
      return {
        ...state, running: false, openTools: [], live: null,
        lastEnd: { turn: turnNum ?? 0, kind, seq },
        turns: patchLast(state.turns, { endSeq: seq, endKind: kind }),
      };
    }

    default:
      return state;
  }
}

/**
 * Pure synchronous fold for the dshPlanet projection; the same reference for ignored events.
 * @param {typeof INITIAL} state
 * @param {{ type: string, seq?: number, data?: any }} event
 */
export function apply(state, event) {
  if (!event || typeof event !== "object" || typeof event.type !== "string") return state;
  const next = fold(state, event);
  if (next === state || typeof event.seq !== "number") return next;
  const totals = next.totals;
  return { ...next, totals: { ...totals, firstSeq: totals.firstSeq ?? event.seq, lastSeq: event.seq } };
}

/** The wire view: the state without the file keys (same view object for the same state). */
const views = new WeakMap();
export function view(state) {
  if (!state || typeof state !== "object") return state;
  let v = views.get(state);
  if (v === undefined) {
    const { fileKeys, ...rest } = state; // eslint-disable-line no-unused-vars
    v = rest;
    views.set(state, v);
  }
  return v;
}

/** Registration for ctx.sessionProjections.register(def). */
export const def = {
  key: PROJECTION_KEY,
  // v2 added outTokens for growth; v3 adds input and cache counters, replaying older checkpoints.
  stateVersion: 3,
  stateSchema: plainObjectSchema,
  init: () => INITIAL,
  apply,
  wire: {
    viewSchema: plainObjectSchema,
    view,
  },
};

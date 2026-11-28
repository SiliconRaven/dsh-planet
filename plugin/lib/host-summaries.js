/**
 * dsh-planet — the Host's summary pipeline (docs/M3b-world.md §8.1), ported from dsh-agent-pulse
 * lib/index.js + lib/host/accumulator.js (its docs/contract.md §7):
 *
 * - a per-session accumulator of the running turn (prompt head, tools, targets, edited files, last
 *   assistant text, route from request/header);
 * - on each tool/call (≤ 1 per second per session) a Chinese rule `live` record ("跑 npm test");
 * - on turn/end a Chinese rule `turn` record, then, when the optional `llm` service is present and
 *   the mode is "model", a one-line model summary (deepseek-flash by default, ≤ 30 chars, in the
 *   language of the user's prompt) that replaces it. Sub-agent sessions get rule records only.
 *
 * Read-only toward sessions: appends no events, registers no blocking hooks, logs no prompt or
 * summary text.
 */
import * as path from "node:path";
import { liveLine, shortTarget, toolFamily, turnLine } from "./host-rules.js";
import { generateModelSummary } from "./host-summarizer.js";
import { summaryRoute } from "./host-settings.js";
import { atomicWriteJson, loadSummarySettings, readSummaries, summaryRoutes, upsertSummary } from "./host-summary-store.js";

const textOf = (blocks, max) => {
  if (!Array.isArray(blocks)) return "";
  const pieces = blocks.filter((b) => b && b.type === "text" && typeof b.text === "string" && b.text.trim()).map((b) => b.text);
  return pieces.join(" ").replace(/\s+/g, " ").trim().slice(0, max);
};

/** Per-session state of the running turn plus its in-flight model calls. */
export class SessionAccumulator {
  constructor(clock = Date.now) {
    this.clock = clock;
    /** @type {Map<string, any>} */
    this.sessions = new Map();
  }

  getOrCreate(sessionId, turn = 0) {
    let e = this.sessions.get(sessionId);
    if (!e) {
      e = {
        turn, promptHead: "", tools: {}, targets: [], files: [], lastAssistantText: "", route: null,
        toolStepCount: 0, lastLiveRuleAt: 0,
        // Turn summaries are never cancelled by later activity; live ones are best-effort.
        turnCalls: new Set(), liveCall: null, lastActiveAt: this.clock(),
      };
      this.sessions.set(sessionId, e);
    }
    e.lastActiveAt = this.clock();
    return e;
  }

  startTurn(sessionId, turn) {
    const e = this.getOrCreate(sessionId, turn);
    e.liveCall?.abort(new Error("superseded by a new turn"));
    e.liveCall = null;
    Object.assign(e, { turn, tools: {}, targets: [], files: [], lastAssistantText: "", toolStepCount: 0, lastLiveRuleAt: 0 });
    return e;
  }

  /** Feed one session event; returns the session's entry. */
  handleEvent(sessionId, event) {
    if (!sessionId || !event || typeof event !== "object") return null;
    const e = this.getOrCreate(sessionId);
    const data = event.data;
    switch (event.type) {
      case "turn/start":
        return this.startTurn(sessionId, typeof data?.turn === "number" ? data.turn : e.turn + 1);
      case "user/message":
        if (data?.source?.kind === "user") {
          const head = textOf(data?.content, 400);
          if (head) e.promptHead = head;
        }
        break;
      case "request/header": {
        const cfg = data?.header?.config;
        if (cfg && (cfg.provider || cfg.model)) {
          e.route = { provider: cfg.provider ? String(cfg.provider) : undefined, model: cfg.model ? String(cfg.model) : undefined };
        }
        break;
      }
      case "tool/call": {
        const name = data?.name ? String(data.name) : "unknown";
        const target = shortTarget(data?.arguments);
        e.tools[name] = (e.tools[name] || 0) + 1;
        e.toolStepCount += 1;
        if (target && !e.targets.includes(target) && e.targets.length < 5) e.targets.push(target);
        if (target && toolFamily(name) === "edit" && !e.files.includes(target) && e.files.length < 5) e.files.push(target);
        break;
      }
      case "assistant/message": {
        const text = textOf(data?.message?.content, 1200);
        if (text) e.lastAssistantText = text;
        break;
      }
      default:
        break;
    }
    return e;
  }

  /** A synchronous copy of what a summary of the current turn needs (later events cannot change it). */
  snapshot(e) {
    return {
      turn: e.turn, promptHead: e.promptHead, tools: { ...e.tools }, targets: [...e.targets], files: [...e.files],
      text: e.lastAssistantText, route: e.route ? { ...e.route } : null,
    };
  }

  /** A live model call may start only when no call of any kind is in flight. */
  canStartLive(sessionId) {
    const e = this.sessions.get(sessionId);
    return e !== undefined && e.liveCall === null && e.turnCalls.size === 0;
  }

  beginCall(sessionId, kind, controller) {
    const e = this.getOrCreate(sessionId);
    if (kind === "turn") e.turnCalls.add(controller);
    else e.liveCall = controller;
  }

  endCall(sessionId, kind, controller) {
    const e = this.sessions.get(sessionId);
    if (!e) return;
    if (kind === "turn") e.turnCalls.delete(controller);
    else if (e.liveCall === controller) e.liveCall = null;
  }

  abortAll() {
    for (const e of this.sessions.values()) {
      e.liveCall?.abort(new Error("dsh-planet disposed"));
      for (const c of e.turnCalls) c.abort(new Error("dsh-planet disposed"));
    }
  }

  /** Forget sessions idle for > ttlMs (default 30 min), except while a turn summary is in flight. */
  sweep(ttlMs = 30 * 60 * 1000) {
    const now = this.clock();
    for (const [id, e] of this.sessions) {
      if (now - e.lastActiveAt <= ttlMs || e.turnCalls.size) continue;
      e.liveCall?.abort(new Error("session swept"));
      this.sessions.delete(id);
    }
  }
}

/**
 * The last 20 errors in memory, mirrored (debounced) to <storeDir>/debug/summary-errors-<platform>.json;
 * at most one log warning per minute. Error messages only, never session text.
 */
class ErrorRing {
  constructor(ctx, storeDir) {
    this.ctx = ctx;
    this.file = path.join(storeDir, "debug", `summary-errors-${process.platform}.json`);
    this.errors = [];
    this.lastWarnAt = 0;
    this.timer = null;
  }

  push(err) {
    const message = String(err?.message || err).slice(0, 500);
    const code = typeof err?.code === "string" ? err.code : undefined;
    this.errors.push({ message, ...(code ? { code } : {}), at: Date.now() });
    if (this.errors.length > 20) this.errors.shift();
    if (Date.now() - this.lastWarnAt >= 60000) {
      this.lastWarnAt = Date.now();
      this.ctx.logger?.warn?.(`[dsh-planet] summary: ${message}`);
    }
    if (this.timer === null) {
      this.timer = setTimeout(() => {
        this.timer = null;
        atomicWriteJson(this.file, { pid: process.pid, updatedAt: Date.now(), errors: this.errors }).catch(() => {});
      }, 2000);
      this.timer.unref?.();
    }
  }

  dispose() {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}

/**
 * Start the pipeline on the Host context. `ctx` needs `on`, `effect`, `inject` (for the optional
 * `llm`), and `sessions.get` (sub-agent check).
 * @param {any} ctx
 * @param {{ storeDir: string, configSummary?: object, clock?: () => number }} options
 * @returns {{ routes: object[], accumulator: SessionAccumulator, errors: ErrorRing, settle: () => Promise<void> }}
 */
export function startSummaries(ctx, { storeDir, configSummary, clock = Date.now }) {
  const errors = new ErrorRing(ctx, storeDir);
  const accumulator = new SessionAccumulator(clock);
  /** In-flight model calls (tests wait on them through settle()). */
  const inFlight = new Set();

  /** The optional LLM service, tracked through its availability. */
  let llm;
  ctx.inject(["llm"], (llmCtx) => {
    llm = llmCtx.llm;
    llmCtx.on?.("dispose", () => { if (llm === llmCtx.llm) llm = undefined; });
  });

  ctx.effect(() => {
    const sweep = setInterval(() => accumulator.sweep(), 10 * 60 * 1000);
    sweep.unref?.(); // housekeeping only: never keeps a process alive
    return () => {
      clearInterval(sweep);
      accumulator.abortAll();
      errors.dispose();
    };
  }, "dsh-planet: summaries");

  const isEligible = (sessionId, settings) =>
    settings.includeSubagents || ctx.sessions?.get?.(sessionId)?.header?.parentSession === undefined;

  ctx.on("session/event", async (session, event) => {
    try {
      const id = session?.id;
      if (typeof id !== "string" || !event || typeof event !== "object") return;
      const entry = accumulator.handleEvent(id, event);
      if (!entry || (event.type !== "tool/call" && event.type !== "turn/end")) return;
      // Everything the records need is taken now, before any await: a following turn/start may
      // reset the entry while the settings load.
      const snap = accumulator.snapshot(entry);

      if (event.type === "tool/call") {
        const t = clock();
        const writeRule = t - entry.lastLiveRuleAt >= 1000;
        if (writeRule) entry.lastLiveRuleAt = t;
        const step = entry.toolStepCount;
        const settings = await loadSummarySettings(storeDir, configSummary);
        if (writeRule) {
          const text = liveLine({ tool: event.data?.name, target: shortTarget(event.data?.arguments) }, settings.maxChars);
          await upsertSummary(storeDir, id, { turn: snap.turn, kind: "live", text, source: "rule", model: null, at: t, endSeq: null });
        }
        const every = settings.liveModelEverySteps;
        if (settings.mode === "model" && every > 0 && step % every === 0 && llm && isEligible(id, settings) && accumulator.canStartLive(id)) {
          requestModelSummary({ kind: "live", sessionId: id, snap, settings, endKind: null, endSeq: null });
        }
        return;
      }

      // turn/end: a rule record always, then a model record that replaces it.
      const rawKind = event.data?.reason?.kind;
      const endKind = rawKind === "error" || rawKind === "aborted" ? rawKind : "completed";
      const endSeq = typeof event.seq === "number" ? event.seq : null;
      if (typeof event.data?.turn === "number") snap.turn = event.data.turn;
      const settings = await loadSummarySettings(storeDir, configSummary);
      const text = turnLine({ tools: snap.tools, targets: snap.targets, files: snap.files, text: snap.text, endKind }, settings.maxChars);
      await upsertSummary(storeDir, id, { turn: snap.turn, kind: "turn", text, source: "rule", model: null, at: clock(), endSeq });
      if (settings.mode === "model" && llm && isEligible(id, settings)) {
        requestModelSummary({ kind: "turn", sessionId: id, snap, settings, endKind, endSeq });
      }
    } catch (err) {
      errors.push(err);
    }
  });

  /** One model call over a snapshot of the turn; never more than one live call per session. */
  function requestModelSummary({ kind, sessionId, snap, settings, endKind, endSeq }) {
    const service = llm;
    if (!service) return;
    const { provider, model } = summaryRoute(settings, snap.route);
    const framedData = {
      turn: snap.turn,
      status: kind === "live" ? "running" : endKind,
      userPrompt: snap.promptHead,
      tools: snap.tools,
      targets: snap.targets,
      assistantText: snap.text,
      isLive: kind === "live",
    };
    const controller = new AbortController();
    accumulator.beginCall(sessionId, kind, controller);
    const job = generateModelSummary({
      llm: service, provider, model, framedData,
      maxChars: settings.maxChars, language: settings.language, timeoutMs: settings.timeoutMs,
      sessionId, signal: controller.signal,
    })
      .then(async (text) => {
        if (controller.signal.aborted) return;
        if (kind === "live") {
          // A live result that arrives after its turn ended is obsolete.
          const { items } = await readSummaries(storeDir, sessionId);
          if (items.some((it) => it.kind === "turn" && it.turn >= snap.turn)) return;
        }
        await upsertSummary(storeDir, sessionId, {
          turn: snap.turn, kind, text, source: "model", model: `${provider}/${model}`, at: clock(), endSeq,
        });
      })
      .catch((err) => { if (!controller.signal.aborted) errors.push(err); })
      .finally(() => {
        accumulator.endCall(sessionId, kind, controller);
        inFlight.delete(job);
      });
    inFlight.add(job);
  }

  return {
    routes: summaryRoutes(storeDir),
    accumulator,
    errors,
    settle: async () => { while (inFlight.size) await Promise.all([...inFlight]); },
  };
}

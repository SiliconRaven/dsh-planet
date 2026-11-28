// Numeric usage only. The island projection keeps its existing message/output semantics.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { plainObjectSchema } from "./host-projection.js";
import { atomicWriteJson } from "./host-summary-store.js";

const fields = ["in", "out", "cacheRead", "cacheWrite"];
const zero = () => ({ in: 0, out: 0, cacheRead: 0, cacheWrite: 0 });
const number = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;

// DSH token-meter's settlement rule: a direct message sample wins, otherwise use
// the last usage chunk. No prompts, responses, tool arguments or credentials are accessed.
function usageOf(type, data) {
  if (type === "assistant/message" && data.usage != null) return data.usage;
  if (!Array.isArray(data.stream)) return null;
  for (let i = data.stream.length - 1; i >= 0; i--) {
    const record = data.stream[i];
    if (record?.type === "chunk" && record.chunk?.type === "usage") return record.chunk.usage;
  }
  return null;
}

export const walletUsageProjection = {
  key: "dshPlanetWallet", stateVersion: 1, stateSchema: plainObjectSchema,
  init: (_header, inherited = 0) => ({ inherited, totals: zero(), last: null }),
  apply(state, event) {
    if (event.seq < state.inherited) return state;
    const { type } = event;
    if (type !== "llm/retry-started" && type !== "assistant/message" && type !== "assistant/attempt") return state;
    const data = event.data;
    if (!data) return state;
    const { turn, step } = data;
    const previous = Number.isSafeInteger(turn) && Number.isSafeInteger(step) &&
      state.last?.turn === turn && state.last.step === step ? state.last : null;
    if (type === "llm/retry-started") return previous ? { ...state, last: null } : state;
    const usage = usageOf(type, data);
    if (!usage || typeof usage !== "object") return state;
    const buckets = {
      in: number(usage.inputTokens), out: number(usage.outputTokens),
      cacheRead: number(usage.cacheReadTokens), cacheWrite: number(usage.cacheWriteTokens),
    };
    if (previous && fields.every(k => buckets[k] === previous.buckets[k])) return state;
    const totals = {};
    for (const k of fields) totals[k] = state.totals[k] + buckets[k] - (previous?.buckets[k] ?? 0);
    return { inherited: state.inherited, totals, last: { turn, step, buckets } };
  },
};

const validTotals = totals => totals && fields.every(k => Number.isSafeInteger(totals[k]) && totals[k] >= 0);

// The DSH read handle can inspect a historical-format session without migrating or activating it.
async function coldUsage(persistence, id) {
  const handle = await persistence.open(id, "read");
  try {
    const inherited = handle.inheritedEventCount ?? 0;
    const { events } = await handle.read(inherited);
    let state = walletUsageProjection.init(null, inherited);
    for (const event of events) state = walletUsageProjection.apply(state, event);
    return state.totals;
  } finally { await handle.close(); }
}

// DSH's persisted revisions identify a specific log generation. Keep just its four totals;
// polling or restarting the sidebar should not decode every closed/archived session again.
export function createWalletUsageReader(ctx, storeDir) {
  const file = join(storeDir, "wallet-usage-cache.json");
  const cold = new Map();
  let loaded = false, dirty = false, inFlight, lastCorpus, lastScanAt = 0;
  const liveTotals = s => {
    const totals = ctx.sessionProjections.stateOf(s, walletUsageProjection.key)?.totals;
    if (!validTotals(totals)) throw new Error("wallet session projection unavailable");
    return totals;
  };
  async function readAll() {
    if (!loaded) {
      try {
        const saved = JSON.parse(await readFile(file, "utf8"));
        if (saved.version === walletUsageProjection.stateVersion && Array.isArray(saved.rows)) {
          for (const row of saved.rows) {
            if (typeof row?.id === "string" && typeof row.revision === "string" && validTotals(row.totals)) cold.set(row.id, row);
          }
        }
      } catch { /* A missing or damaged derived cache is rebuilt from DSH. */ }
      loaded = true;
    }
    const persistence = ctx.sessionPersistence;
    const stored = await persistence.list();
    const seen = new Set(), current = new Map();
    for (const { header: { id }, revision } of stored) {
      seen.add(id);
      const live = ctx.sessions.get(id);
      if (live) { current.set(id, liveTotals(live)); continue; }
      const cached = cold.get(id);
      if (typeof revision === "string" && cached?.revision === revision) {
        current.set(id, cached.totals);
        continue;
      }
      let totals;
      try { totals = await coldUsage(persistence, id); }
      catch (error) {
        if (error?.name === "SessionPersistenceNotFoundError" && !await persistence.stat(id)) { seen.delete(id); continue; }
        throw error;
      }
      current.set(id, totals);
      if (typeof revision === "string") {
        cold.set(id, { id, revision, totals });
        dirty = true;
      }
    }
    for (const id of cold.keys()) if (!seen.has(id)) { cold.delete(id); dirty = true; }
    if (dirty) {
      try {
        await atomicWriteJson(file, { version: walletUsageProjection.stateVersion, rows: [...cold.values()] });
        dirty = false;
      } catch { /* The ledger remains independent; retry caching on the next read. */ }
    }
    lastScanAt = Date.now();
    lastCorpus = current;
    return current;
  }
  return async ({ poll = false } = {}) => {
    // An old-format log's opaque DSH revision can change whenever any live session writes.
    // The HUD shares its closed-session scan for a minute. Direct reads and transactions
    // always obtain a fresh corpus. Live usage advances on every read in either case.
    const reusable = poll && lastCorpus && Date.now() - lastScanAt < 60_000;
    const current = inFlight || !reusable
      ? await (inFlight ??= readAll().finally(() => { inFlight = null; }))
      : lastCorpus;
    for (const s of ctx.sessions.list()) current.set(s.id, liveTotals(s));
    const earned = zero();
    for (const totals of current.values()) for (const k of fields) earned[k] += totals[k];
    return { ...earned, total: fields.reduce((n,k) => n + earned[k], 0) };
  };
}

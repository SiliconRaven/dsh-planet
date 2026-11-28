/**
 * Pure helpers over a session's projection view (docs/M3b-world.md §8.1) for src/model:
 *
 *   viewOf(row, projectionsBySession, id) → the dshPlanet view, else agent-pulse's agentPulse, else null
 *   totalsOf(view)                        → lifetime totals (from view.totals, or derived from view.turns)
 *   ruleLine(view)                        → a Chinese one-liner for the live tool or the last turn
 *
 * The phrases come from lib/host-rules.js, the same code the Host uses for its rule summaries, so a
 * bubble reads the same whether it came from the summaries route or from the projection.
 */
import { FAMILIES, familyCounts, liveLine, turnLine } from "../../lib/host-rules.js";

export { FAMILIES };

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The projection view of one session: `projectionsBySession[id].values.dshPlanet`, then `.agentPulse`
 * (before DSH restarts with the new Host), then the row's own `projectionValues` (dshPlanet, then
 * agentPulse); null when there is none.
 */
export function viewOf(row, projectionsBySession, id) {
  const values = projectionsBySession?.[id]?.values;
  const pv = row?.projectionValues;
  for (const v of [values?.dshPlanet, values?.agentPulse, pv?.dshPlanet, pv?.agentPulse]) if (isObj(v)) return v;
  return null;
}

const zeroTools = () => Object.fromEntries(FAMILIES.map((f) => [f, 0]));

/**
 * Lifetime totals of a view:
 *   { turns, tools: { edit, run, read, search, web, agent, ask, other }, files, firstSeq, lastSeq, calls }
 * `calls` = all tool calls. With `view.totals` (the dshPlanet projection) those numbers are used;
 * an agentPulse view (no totals) is counted from its last ≤ 200 turns: turns = the larger of
 * turns.length and the last turn number, tools per family via toolFamily, files = distinct edited
 * file names. A null view gives zeros.
 */
export function totalsOf(view) {
  const tools = zeroTools();
  if (!isObj(view)) return { turns: 0, tools, files: 0, firstSeq: null, lastSeq: null, calls: 0 };
  const t = view.totals;
  if (isObj(t)) {
    let calls = 0;
    for (const f of FAMILIES) {
      const n = Math.max(0, num(t.tools?.[f]) ?? 0);
      tools[f] = n;
      calls += n;
    }
    return {
      turns: Math.max(0, num(t.turns) ?? 0), tools, files: Math.max(0, num(t.files) ?? 0), outTokens: Math.max(0, num(t.outTokens) ?? 0),
      firstSeq: num(t.firstSeq), lastSeq: num(t.lastSeq), calls,
    };
  }
  const turns = Array.isArray(view.turns) ? view.turns.filter(isObj) : [];
  const files = new Set();
  let calls = 0;
  let lastSeq = null;
  for (const turn of turns) {
    const c = familyCounts(turn.tools);
    for (const f of FAMILIES) { tools[f] += c[f]; calls += c[f]; }
    if (Array.isArray(turn.files)) for (const name of turn.files) if (typeof name === "string" && name) files.add(name);
    for (const s of [num(turn.startSeq), num(turn.endSeq)]) if (s !== null && (lastSeq === null || s > lastSeq)) lastSeq = s;
  }
  for (const s of [num(view.lastEnd?.seq), num(view.live?.seq)]) if (s !== null && (lastSeq === null || s > lastSeq)) lastSeq = s;
  const count = Math.max(turns.length, num(view.lastEnd?.turn) ?? 0, view.running ? num(view.turn) ?? 0 : 0);
  return { turns: count, tools, files: files.size, firstSeq: num(turns[0]?.startSeq), lastSeq, calls };
}

/**
 * A Chinese one-liner from the projection alone: while running, the live tool ("改 app.ts",
 * "跑 npm test") or "思考中…"; otherwise the last turn ("改 app.ts 等 3 个文件，跑命令 2 次",
 * "出错：跑 npm test"). null without a view or without any turn.
 */
export function ruleLine(view, max) {
  if (!isObj(view)) return null;
  if (view.running) return liveLine(view.live, max) ?? "思考中…";
  const turns = Array.isArray(view.turns) ? view.turns : [];
  return turnLine(turns[turns.length - 1], max);
}

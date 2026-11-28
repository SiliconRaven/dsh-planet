/**
 * dsh-planet — pure rules shared by the Host (projection, summaries) and the client
 * (src/shared/pulse.js bundles this file). Zero imports, no Node APIs: it must load in both.
 *
 * toolFamily / shortTarget / resultCallId are ported from dsh-agent-pulse lib/shared/rules.js
 * (same families as src/shared/rules.js toolFamily). liveLine / turnLine are the planet's own
 * Chinese rule summaries ("改 app.ts 等 3 个文件", "跑 npm test"), in the same voice as the
 * model's work lines.
 */

/** Tool families, in the order totals list them and rule summaries name them. */
export const FAMILIES = Object.freeze(["edit", "run", "read", "search", "web", "agent", "think", "ask", "other"]);

/** Default length of a one-line summary (rule or model), in characters. */
export const RULE_MAX = 30;

/** @returns {"edit"|"run"|"read"|"search"|"web"|"agent"|"think"|"ask"|"other"} (same as src/shared/rules.js) */
export function toolFamily(name) {
  if (typeof name !== "string" || !name) return "other";
  const n = name.toLowerCase();
  // (DSH's own tools: ref/upstream dsh-tool-*; MCP tools are mcp__server__tool)
  if (/^(str_replace|write|edit|apply_patch|create_file|notebook|present)/.test(n)) return "edit";
  if (/^(read|view|cat|skill|load_workspace)/.test(n)) return "read";
  if (/^(grep|glob|search|find|session_(search|event|trace|read)|cordis_inspect|list_dir)/.test(n)) return "search";
  if (/^(bash|pwsh|shell|exec|run|terminal|job_|python|node|code|working_directory)/.test(n)) return "run";
  if (/^(web|fetch|browser|http|mcp__)/.test(n)) return "web";
  if (/^(subagent|agent_team|spawn|send_message|interrupt_agent|wait_agent|list_agents|list_subagent|team_task|ralph|workflow)/.test(n)) return "agent";
  if (/^(todo|plan|create_goal|update_goal|get_goal|schedule_)/.test(n)) return "think";
  if (/^ask_user/.test(n)) return "ask";
  return "other";
}

/** Tool arguments as an object (they may arrive as a JSON string), or the raw string, or null. */
function parseArgs(args) {
  if (args === null || args === undefined) return null;
  if (typeof args !== "string") return typeof args === "object" ? args : null;
  try {
    return JSON.parse(args);
  } catch {
    return args;
  }
}

/**
 * A short target (≤ 40 chars) from tool arguments: the basename of path | file_path | filePath,
 * else the first line of command | cmd | url | query | pattern.
 * @returns {string|null}
 */
export function shortTarget(args) {
  const parsed = parseArgs(args);
  if (typeof parsed === "string") {
    const line = parsed.trim().split(/\r?\n/)[0]?.trim();
    return line ? line.slice(0, 40) : null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const candidate = parsed.path ?? parsed.file_path ?? parsed.filePath ?? parsed.command ?? parsed.cmd
    ?? parsed.url ?? parsed.query ?? parsed.pattern ?? null;
  if (candidate === null || candidate === undefined) return null;
  const str = String(candidate).trim();
  if (!str) return null;
  if (parsed.path !== undefined || parsed.file_path !== undefined || parsed.filePath !== undefined) {
    const base = str.split(/[/\\]/).filter(Boolean).pop();
    return (base || str).slice(0, 40);
  }
  const line = str.split(/\r?\n/)[0]?.trim();
  return (line || str).slice(0, 40);
}

/**
 * The call id a `tool/result` answers: DSH logs it inside the tool-role message
 * (`message.toolCallId` / `message.source.callId`), not as a top-level `callId`.
 */
export function resultCallId(data) {
  const id = data?.message?.toolCallId ?? data?.message?.source?.callId ?? data?.callId;
  return id === undefined || id === null || id === "" ? null : String(id);
}

/** 32-bit FNV-1a as 8 hex digits. */
export function hash32(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Key of the file an edit-family call writes, for counting distinct files: a hash of the full
 * path (slashes normalized; Windows drive paths lower-cased), else of the short target; null when
 * the call names no file. Hashes keep the projection small (8 chars per file).
 */
export function fileKey(args) {
  const parsed = parseArgs(args);
  const raw = parsed && typeof parsed === "object" ? (parsed.path ?? parsed.file_path ?? parsed.filePath) : null;
  if (typeof raw === "string" && raw.trim()) {
    let p = raw.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/");
    if (/^[A-Za-z]:\//.test(p)) p = p.toLowerCase();
    return hash32(p);
  }
  const t = shortTarget(args);
  return t ? hash32(`~${t}`) : null;
}

/** Collapse whitespace; cut to `max` characters with an ellipsis. */
export function clampLine(str, max = RULE_MAX) {
  const s = String(str ?? "").replace(/\s+/g, " ").trim();
  return s.length <= max ? s : `${s.slice(0, Math.max(1, max - 1))}…`;
}

const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1)}…`);

/**
 * What someone is doing right now, from the projection's `live` ({ tool, target }):
 * "改 app.ts", "跑 npm test", "搜 useSessions". No live tool → null (the caller says "思考中…").
 * @returns {string|null}
 */
export function liveLine(live, max = RULE_MAX) {
  if (!live || typeof live !== "object") return null;
  const tool = live.tool ? String(live.tool) : "";
  const target = live.target ? clip(String(live.target).trim(), 20) : "";
  const t = target ? ` ${target}` : "";
  let s;
  switch (toolFamily(tool)) {
    case "edit": s = target ? `改${t}` : "改文件"; break;
    case "read": s = target ? `看${t}` : "看文件"; break;
    case "search": s = target ? `搜${t}` : "搜索"; break;
    case "run": s = target ? `跑${t}` : "跑命令"; break;
    case "web": s = target ? `访问${t}` : "上网查"; break;
    case "agent": s = `派子代理${t}`; break;
    case "ask": s = "在问你"; break;
    default: s = tool ? `用 ${clip(tool, 16)}${t}` : "干活中";
  }
  return clampLine(s, max);
}

/** Tool calls per family from a { toolName: count } map. */
export function familyCounts(tools) {
  const out = Object.fromEntries(FAMILIES.map((f) => [f, 0]));
  if (!tools || typeof tools !== "object") return out;
  for (const [name, count] of Object.entries(tools)) {
    const c = typeof count === "number" && Number.isFinite(count) ? Math.max(0, count) : 1;
    out[toolFamily(name)] += c;
  }
  return out;
}

/**
 * One finished (or running) turn in a line: "改 app.ts 等 3 个文件，跑命令 2 次", "跑 npm test",
 * the head of the assistant's text when no tool ran; "出错：" / "中止：" in front of a failed turn.
 * `turn` = a projection turn record or the Host accumulator: { tools, files?, targets?, text?, endKind? }.
 * @returns {string|null}
 */
export function turnLine(turn, max = RULE_MAX) {
  if (!turn || typeof turn !== "object") return null;
  const end = turn.endKind ?? null;
  const prefix = end === "error" ? "出错：" : end === "aborted" ? "中止：" : "";
  const counts = familyCounts(turn.tools);
  const fams = FAMILIES.filter((f) => counts[f] > 0);
  const files = Array.isArray(turn.files) ? turn.files.filter((x) => typeof x === "string" && x) : [];
  const targets = Array.isArray(turn.targets) ? turn.targets.filter((x) => typeof x === "string" && x) : [];
  // With one family and one distinct target, the target belongs to that family: name it.
  const only = fams.length === 1 && targets.length === 1 ? clip(targets[0], 20) : null;
  const parts = [];
  for (const f of fams) {
    const n = counts[f];
    switch (f) {
      case "edit":
        parts.push(files.length > 1 ? `改 ${clip(files[0], 16)} 等 ${files.length} 个文件`
          : files.length === 1 ? `改 ${clip(files[0], 20)}` : `改文件 ${n} 次`);
        break;
      case "run": parts.push(only ? `跑 ${only}` : `跑命令 ${n} 次`); break;
      case "read": parts.push(only ? `看 ${only}` : `看文件 ${n} 次`); break;
      case "search": parts.push(only ? `搜 ${only}` : `搜索 ${n} 次`); break;
      case "web": parts.push(only ? `访问 ${only}` : `上网 ${n} 次`); break;
      case "agent": parts.push(`派子代理 ${n} 次`); break;
      case "ask": parts.push(`问你 ${n} 次`); break;
      default: parts.push(`用工具 ${n} 次`); break;
    }
  }
  let body = parts.slice(0, 2).join("，");
  if (!body) body = typeof turn.text === "string" ? turn.text.replace(/\s+/g, " ").trim() : "";
  if (!body) return end === "error" ? "这一轮出错了" : end === "aborted" ? "这一轮中止了" : "聊了几句";
  return clampLine(`${prefix}${body}`, max);
}

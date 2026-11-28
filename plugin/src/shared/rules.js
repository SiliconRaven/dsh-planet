// Shared by the client bundle and the scene chunk: state colours, labels, tool families.

export const STATE_HEX = {
  working: "#4C9AFF",
  waiting: "#FF9F1C",
  error: "#FF5A5F",
  done: "#3CCB7F",
  idle: "#9AA5B8",
};

export const STATE_LABEL = { working: "工作中", waiting: "等你", error: "出错", done: "完成", idle: "空闲" };

export const KIND_LABEL = { approval: "等你批准", question: "等你回答", "plan-review": "等你审计划" };

/** Same families as dsh-agent-pulse lib/shared/rules.js toolFamily(). */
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

/** What a badge shows: colour + a short glyph (the scene draws the glyph as text). */
export const BADGE = {
  waiting: { hex: STATE_HEX.waiting, glyph: "!" },
  error: { hex: STATE_HEX.error, glyph: "✕" },
  done: { hex: STATE_HEX.done, glyph: "✓" },
  edit: { hex: STATE_HEX.working, glyph: "🔨" },
  read: { hex: STATE_HEX.working, glyph: "📖" },
  search: { hex: STATE_HEX.working, glyph: "🔍" },
  run: { hex: STATE_HEX.working, glyph: ">_" },
  web: { hex: STATE_HEX.working, glyph: "🌐" },
  agent: { hex: STATE_HEX.working, glyph: "👥" },
  other: { hex: STATE_HEX.working, glyph: "⚙" },
  think: { hex: STATE_HEX.working, glyph: "…" },
  doze: { hex: STATE_HEX.idle, glyph: "z" },
};

/** "3 分钟前" style relative time. */
export function ago(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} 天前`;
  if (d < 30) return `${Math.round(d / 7)} 周前`;
  if (d < 365) return `${Math.round(d / 30)} 个月前`;
  return `${Math.round(d / 365)} 年前`;
}

export function hashString(s) {
  let h = 2166136261;
  const str = String(s);
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

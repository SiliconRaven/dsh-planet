// DSH's own actions on the planet page (新建 in the top bar, the island card's and the person card's
// 更多 menus): the pure part, no React and no ctx. runtime.js calls DSH; this checks input and
// turns DSH's answers into game words.

/** Longest project name / conversation title we send (DSH normalises the rest). */
export const MAX_PROJECT_NAME = 80;
export const MAX_SESSION_TITLE = 200;

/** The workspace islands of a world, in planet order: what 新对话 can be started on. */
export const projectIslands = (world) => (world?.islands ?? []).filter((i) => i.kind === "workspace" && i.workspaceId);

/**
 * 改项目名, checked as DSH's sidebar does: trimmed, not empty, not another project's name.
 * projects: [{ workspaceId, title }] (the workspace islands).
 */
export function checkProjectName(raw, projects, workspaceId) {
  const title = String(raw ?? "").trim();
  if (!title) return { ok: false, error: "名字不能是空的" };
  if (title.length > MAX_PROJECT_NAME) return { ok: false, error: `名字太长了（最多 ${MAX_PROJECT_NAME} 个字）` };
  if ((projects ?? []).some((p) => p.workspaceId !== workspaceId && p.title === title)) return { ok: false, error: `已经有项目叫「${title}」了` };
  return { ok: true, title };
}

/** 改对话标题: trimmed, not empty (DSH normalises what it keeps). */
export function checkSessionTitle(raw) {
  const title = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!title) return { ok: false, error: "标题不能是空的" };
  if (title.length > MAX_SESSION_TITLE) return { ok: false, error: `标题太长了（最多 ${MAX_SESSION_TITLE} 个字）` };
  return { ok: true, title };
}

/**
 * 新对话: which islands to offer and which one first. The selected island, else the selected person's
 * island, if it is a project; otherwise the first project in planet order. The default leads the list.
 * Returns { choices: [{ islandId, workspaceId, title, path, people }], defaultId, fromSelection }
 * (defaultId: an islandId or null; fromSelection: the default is the selected island / person's).
 */
export function newChatChoices(world, selection) {
  const list = projectIslands(world);
  const people = (id) => (world?.residents?.[id] ?? []).length;
  let want = null;
  if (selection?.kind === "island" || selection?.kind === "house") want = selection.islandId;
  else if (selection?.kind === "person") {
    const p = (world?.people ?? []).find((x) => x.id === selection.id);
    want = p?.islandId ?? null;
    if (!want) for (const [isl, rs] of Object.entries(world?.residents ?? {})) if (rs.some((r) => r.id === selection.id)) { want = isl; break; }
  }
  const chosen = list.find((i) => i.id === want) ?? null;
  const first = chosen ?? list[0] ?? null;
  const ordered = first ? [first, ...list.filter((i) => i !== first)] : [];
  return {
    choices: ordered.map((i) => ({ islandId: i.id, workspaceId: i.workspaceId, title: i.title, path: i.path ?? null, people: people(i.id) })),
    defaultId: first?.id ?? null,
    fromSelection: Boolean(chosen),
  };
}

/** The last segment of a folder path ("C:\\a\\b\\" → "b"). */
export function folderName(path) {
  const parts = String(path ?? "").split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : String(path ?? "");
}

/** The island id the planet gives a DSH workspace (src/model). */
export const islandIdOf = (workspaceId) => `ws:${workspaceId}`;

/**
 * DSH refused to archive because the conversation still has work running (WorkspaceArchiveError
 * workspace/session-active): its activity list [{ kind, items }], else null.
 */
export function archiveRefusal(err) {
  if (!err || err.name !== "WorkspaceArchiveError") return null;
  const e = err.rpcError;
  if (e?.code !== "workspace/session-active") return null;
  return Array.isArray(e.details?.activity) ? e.details.activity : [];
}

/** What stopping would stop, one line per kind, in game words (DSH's archive.confirm.* lines). */
export function activityLines(activity) {
  return (Array.isArray(activity) ? activity : []).map((entry) => {
    const items = Array.isArray(entry?.items) ? entry.items : [];
    const n = items.length;
    const names = items.map((it) => it?.label ?? it?.id).filter(Boolean).join("、");
    const tail = names ? `：${names}` : "";
    switch (entry?.kind) {
      case "turn": return "手上这一轮活";
      case "subagent": return `${n} 个子代理${tail}`;
      case "job": return `${n} 个后台任务${tail}`;
      case "schedule": return `${n} 条定时提醒${tail}`;
      default: return `${n} 项其他工作（${entry?.kind ?? "?"}）`;
    }
  });
}

/** A short message for an error DSH threw (its rpc message when it has one). */
export function errorText(err) {
  const m = err?.rpcError?.message ?? err?.message ?? err;
  const s = String(m ?? "").trim();
  return s || "未知错误";
}

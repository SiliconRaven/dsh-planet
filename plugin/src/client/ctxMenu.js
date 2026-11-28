import { AI_ISLAND } from "./features.js";
/**
 * 右键菜单 (decision 71): what a right click on the planet offers, by what is under the cursor
 * (the engine's hitAt): a person, an island, or nothing in particular (the bare planet, space).
 * Pure: items are descriptors; ContextMenu.jsx runs them. A `kbd` is the key that does the same.
 *
 * Also from 小人管理 (right click on a row or an island's heading): people at home are in the roster,
 * archived conversations in world.archived (hit kind "archived").
 * ctx: { world, can (rt.can()), pinned (id → bool), chats (rt.chats), rosterOpen, dayMode, fullscreen }
 * → { title, sub, items: [{ id, label, icon, kbd?, danger?, step? } | { sep: true }] } | null
 *   step: "input" (asks for a text first) or "confirm" (asks first).
 */
const SEP = Object.freeze({ sep: true });

export function menuFor(hit, ctx = {}) {
  const world = ctx.world;
  if (!hit) return null;
  // (every planet's islands and people: 小人管理 lists the other planets too, docs/mod-api.md 「多星球」)
  const people = world?.allPeople ?? world?.people, islands = world?.allIslands ?? world?.islands;
  if (hit.kind === "person") return personMenu(people?.find((p) => p.id === hit.id) ?? world?.roster?.find((p) => p.id === hit.id), ctx);
  if (hit.kind === "archived") {
    const a = world?.archived?.find((x) => x.id === hit.id);
    if (!a) return null;
    return { title: a.name ?? a.title, sub: "已归档", items: [{ id: "restore", label: "恢复（回到岛上）", icon: "reset" }] };
  }
  if (hit.kind === "island") return islandMenu(islands?.find((i) => i.id === hit.islandId), ctx);
  return emptyMenu(ctx);
}

function personMenu(p, ctx) {
  if (!p) return null;
  const can = ctx.can ?? {};
  if (p.free) {
    return {
      title: p.name, sub: p.parentName ? `自由人 · 原来是 ${p.parentName} 的子代理` : "自由人",
      items: [
        { id: "talk", label: "看原来的对话", icon: "talk" },
        { id: "master", label: "找主代理", icon: "person" },
        { id: "fly", label: "飞过去", icon: "fly" },
      ],
    };
  }
  if (p.sub) {
    return {
      title: p.name, sub: "子代理",
      items: [
        { id: "talk", label: "看子代理的对话", icon: "talk" },
        { id: "master", label: "找主代理", icon: "person" },
        { id: "fly", label: "飞过去", icon: "fly" },
      ],
    };
  }
  const pinned = ctx.pinned?.(p.id) === true;
  const items = [
    { id: "talk", label: "交谈", icon: "talk", kbd: "双击" },
    { id: "fly", label: "飞过去", icon: "fly" },
    { id: "openDsh", label: "在 DSH 里打开", icon: "open" },
    SEP,
    { id: "renamePerson", label: "改名字…", icon: "pencil", step: "input" },
  ];
  if (can.renameSession) items.push({ id: "renameTitle", label: "改对话标题…", icon: "pencil", step: "input" });
  if (can.pin) items.push(pinned ? { id: "unpin", label: "取消置顶", icon: "pin" } : { id: "pin", label: "置顶", icon: "pin" });
  if (can.archive) items.push(SEP, { id: "archive", label: "归档…", icon: "archive", danger: true, step: "confirm" });
  return { title: p.name, sub: p.title, items };
}

function islandMenu(isl, ctx) {
  if (!isl) return null;
  const can = ctx.can ?? {};
  const raft = isl.kind === "raft";
  const project = isl.kind === "workspace" && Boolean(isl.workspaceId);
  const items = [{ id: "fly", label: "飞过去", icon: "fly" }];
  if (project) items.push({ id: "newChat", label: "在这里开新对话", icon: "recruit" });
  if (!raft && isl.style) items.push({ id: "makeover", label: "自定义这座岛", icon: "brush" }, ...(AI_ISLAND ? [{ id: "remodel", label: "让 AI 改这座岛", icon: "spark" }] : []));
  items.push({ id: "roster", label: "在小人管理里看这座岛", icon: "people" });
  if (isl.path) items.push({ id: "copyPath", label: "复制文件夹路径", icon: "folder" });
  if (isl.kind === "auto" && isl.path && can.newProject) items.push(SEP, { id: "makeProject", label: "建成 DSH 项目", icon: "island" });
  if (project && (can.renameProject || can.removeProject)) {
    items.push(SEP);
    if (can.renameProject) items.push({ id: "renameProject", label: "改项目名…", icon: "pencil", step: "input" });
    if (can.removeProject) items.push({ id: "removeProject", label: "移除项目…", icon: "close", danger: true, step: "confirm" });
  }
  const kind = raft ? "木筏" : project ? "项目岛" : "自动岛";
  return { title: isl.title, sub: kind, items };
}

function emptyMenu(ctx) {
  const chats = ctx.chats ?? [];
  const items = [
    { id: "new", label: "新建对话或项目…", icon: "plus", kbd: "N" },
    { id: "find", label: "找人…", icon: "search", kbd: "/" },
    { id: "overview", label: "回到全景", icon: "globe", kbd: "Esc" },
    { id: "roster", label: ctx.rosterOpen ? "收起小人管理" : "打开小人管理", icon: "people" },
  ];
  // the top bar's counters, by key (keys.js): only the kinds somebody is in now
  const by = ctx.world?.byState ?? {};
  const jumps = [["working", "下一个干活的", "work", "]"], ["waiting", "下一个请示的", "ask", "A"], ["error", "下一个出事的", "warn", "E"], ["done", "下一个交差的", "flag", "D"]]
    .filter(([k]) => by[k]?.length);
  if (jumps.length) {
    items.push(SEP);
    for (const [k, label, icon, kbd] of jumps) items.push({ id: `cycle:${k}`, label: `${label}（${by[k].length}）`, icon, kbd });
  }
  if (chats.length) {
    const allMin = chats.every((w) => w.min);
    items.push(SEP, { id: allMin ? "restoreAll" : "minAll", label: allMin ? "展开全部对话窗口" : "收起全部对话窗口", icon: "dash", kbd: "M" });
    items.push({ id: "closeAll", label: `关掉全部对话窗口（${chats.length}）`, icon: "close" });
  }
  items.push(SEP);
  for (const [mode, label, icon] of [["day", "一直白天", "sun"], ["night", "一直夜晚", "moon"], ["auto", "跟着现在的时间", "clock"]]) {
    if (ctx.dayMode !== mode) items.push({ id: `day:${mode}`, label, icon });
  }
  items.push({ id: "fullscreen", label: ctx.fullscreen ? "退出全屏" : "全屏", icon: "expand" });
  items.push({ id: "launcher", label: "总入口和星球设置…", icon: "gear" });
  items.push({ id: "keys", label: "快捷键说明", icon: "keys", kbd: "?" });
  return { title: "星球", sub: null, items };
}

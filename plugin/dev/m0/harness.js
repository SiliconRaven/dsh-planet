// Fake just enough of DSH to mount dsh-planet's client half in a plain browser tab:
// __ModuleLoader__ with require/require.async, the main/sidebar.panellist slots, layout.selectPanel
// (which unmounts the panel like the real keyed slot), and mock workspace/session/status stores.
// Query: ?n=<sessions> (default 28), ?open=0 to start on the conversation view.
/* global React, ReactDOM */
const h = React.createElement;
const q = new URLSearchParams(location.search);

// ---------- module loader ----------
const factories = new Map();
const chunkCache = new Map();
window.__ModuleLoader__ = { load(def) { factories.set(def.chunk ? `${def.id}#${def.chunk}` : def.id, def.factory); } };
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load failed " + src)); document.head.appendChild(s); });
}
function makeRequire(owner) {
  const req = (spec) => {
    if (spec === "react") return React;
    if (spec === "react-dom") return ReactDOM;
    throw new Error("harness: unexpected require " + spec);
  };
  req.async = async (spec) => {
    const file = spec.slice(2);
    const key = `${owner}#${file}`;
    if (chunkCache.has(key)) return chunkCache.get(key);
    if (!factories.has(key)) await loadScript(`../lib/${file}?rev=${Date.now()}`);
    const exp = factories.get(key)(req);
    chunkCache.set(key, exp);
    return exp;
  };
  return req;
}

// ---------- mock data ----------
const N = Number(q.get("n") ?? 28);
const now = Date.now();
const WS = [
  { workspaceId: "w1", path: "C:/Users/mu/Documents/workspace/dsh_plugins", title: "dsh_plugins" },
  { workspaceId: "w2", path: "C:/Users/mu/Documents/blog", title: "blog" },
  { workspaceId: "w3", path: "/home/mu/ai-smash", title: "ai-smash" },
  { workspaceId: "w4", path: "C:/Users/mu/Documents/notes", title: "notes" },
  { workspaceId: "w5", path: "/home/mu/dungeon-lab", title: "dungeon-lab" },
];
const TITLES = ["修复登录超时", "写周报", "整理依赖", "重构侧边栏", "加单元测试", "调查内存泄漏", "画架构图", "升级 three.js", "翻译 README", "优化首屏", "排查 CI", "写发布说明"];
const byId = {};
const ids = [];
const wsSessions = new Map(WS.map((w) => [w.workspaceId, []]));
for (let i = 0; i < N; i++) {
  const id = `s${String(i).padStart(3, "0")}-${Math.random().toString(36).slice(2, 8)}`;
  const w = i === N - 1 ? null : WS[i % WS.length];
  const row = { id, displayTitle: TITLES[i % TITLES.length] + (i >= TITLES.length ? ` ${Math.floor(i / TITLES.length) + 1}` : ""), running: false, retainedBy: {}, blank: false, updatedAt: now - i * 3600_000, cwd: w ? w.path : "C:/Users/mu" };
  byId[id] = row;
  ids.push(id);
  if (w) wsSessions.get(w.workspaceId).push(id);
}
// subagents of the first two sessions
for (let k = 0; k < 3; k++) {
  const parent = ids[k % 2];
  const id = `sub${k}-${Math.random().toString(36).slice(2, 6)}`;
  byId[id] = { id, displayTitle: `子任务 ${k + 1}`, running: true, retainedBy: {}, blank: false, updatedAt: now, cwd: byId[parent].cwd, parentId: parent, origin: "subagent" };
}
let wsState = { items: WS.map((w, i) => ({ ...w, sessionIds: wsSessions.get(w.workspaceId), createdAt: now - (10 - i) * 86400_000, updatedAt: now })), archivedSessionIds: [], pinnedSessionIds: [], state: "ready", phase: "ready" };
const projections = {};
const pulse = (extra) => ({ values: { agentPulse: { v: 1, running: false, live: null, lastEnd: null, turns: [], ...extra } }, state: "ready", error: null });
let ssState = { ids, byId, phase: "ready", projectionsBySession: projections };
let statusMap = new Map();

const answers = [];
function makePending(id, kind) {
  return {
    kind,
    answer(decision) {
      answers.push({ id, kind, decision, at: Date.now() });
      return new Promise((res) => setTimeout(() => {
        const st = statusMap.get(id) ?? {};
        statusMap = new Map(statusMap);
        statusMap.set(id, { ...st, pendingInteraction: undefined, running: decision === "allowed-once" });
        emit();
        res();
      }, 120));
    },
  };
}

function setStatus(id, st) { statusMap.set(id, { running: false, pendingInteraction: undefined, completionUnread: false, ...st }); }
function initStatus() {
  statusMap = new Map();
  ids.forEach((id, i) => {
    if (i % 7 === 0) setStatus(id, { running: true });
    else if (i % 11 === 3) setStatus(id, { completionUnread: true });
    else setStatus(id, {});
  });
  setStatus(ids[2], { pendingInteraction: makePending(ids[2], "approval") });
  setStatus(ids[5], { pendingInteraction: makePending(ids[5], "question") });
  for (const id of Object.keys(byId)) if (byId[id].origin === "subagent") setStatus(id, { running: true });
  ids.forEach((id, i) => {
    if (i % 3 === 0) projections[id] = pulse({ running: i % 7 === 0, live: i % 7 === 0 ? { tool: "Edit", target: "src/app.ts" } : null });
    if (i === 4) projections[id] = pulse({ lastEnd: { kind: "error", turn: 3 } });
  });
}
initStatus();

const subs = new Set();
function emit() {
  ssState = { ...ssState, projectionsBySession: { ...projections } };
  for (const l of subs) l();
}
const subscribe = (l) => { subs.add(l); return () => subs.delete(l); };
const hook = (get) => (sel) => React.useSyncExternalStore(subscribe, () => sel(get()));
const useWorkspaces = hook(() => wsState);
const useSessions = hook(() => ssState);
const useSessionStatus = hook(() => statusMap);

// churn a little so states move
setInterval(() => {
  const id = ids[Math.floor(Math.random() * (ids.length - 1))];
  const st = statusMap.get(id);
  if (st?.pendingInteraction) return;
  statusMap = new Map(statusMap);
  setStatus(id, st?.running ? { completionUnread: true } : { running: true });
  emit();
}, 2500);

// ---------- fake services ----------
let activePanel = q.get("open") === "0" ? null : "dsh-planet";
let openedSession = null;
const regs = {};
const reports = [];
window.__harness = { reports, answers, get activePanel() { return activePanel; } };
const realFetch = window.fetch.bind(window);
window.fetch = async (url, init) => {
  if (String(url).startsWith("/api/dsh-planet/probe/report")) { reports.push(JSON.parse(init.body)); if (reports.length > 5) reports.shift(); return new Response("{}"); }
  if (String(url).startsWith("/api/dsh-planet/probe/command")) return new Response("{}");
  return realFetch(url, init);
};
const ctx = {
  slots: {
    inject(name, fn) { fn(); },
    register(meta, Comp) { (regs[meta.name] ??= []).push({ meta, Comp }); return () => {}; },
  },
  layout: { selectPanel(id) { activePanel = id; render(); } },
  uiWorkspace: { openSession(id) { openedSession = id; activePanel = null; render(); } },
  sessions: {
    refreshProjections(id) {
      return new Promise((res) => setTimeout(() => { projections[id] = pulse({}); emit(); res(); }, 60 + Math.random() * 80));
    },
  },
  effect(fn) { fn(); },
};

function Side() {
  const icon = regs["sidebar.panellist"]?.[0];
  return h(React.Fragment, null,
    h("button", { className: activePanel === null ? "on" : "", onClick: () => ctx.layout.selectPanel(null) }, "💬 对话"),
    icon ? h("button", { className: activePanel === icon.meta.id ? "on" : "", onClick: () => ctx.layout.selectPanel(icon.meta.id) }, h(icon.Comp, { size: 16 }), icon.meta.label()) : null,
    h("div", { id: "sim" }, `模拟：${N} 个会话，5 个工作区（2 个 WSL），1 个审批，1 个问题`));
}
function Center() {
  const entry = (regs.main ?? []).find((e) => e.meta.key === activePanel);
  if (!entry) return h("div", { className: "conv" }, openedSession ? `对话页：${byId[openedSession]?.displayTitle ?? openedSession}` : "对话页");
  return h(entry.Comp, { key: entry.meta.key, useWorkspaces, useSessions, useSessionStatus });
}
const sideRoot = ReactDOM.createRoot(document.getElementById("side"));
const centerRoot = ReactDOM.createRoot(document.getElementById("center"));
function render() { sideRoot.render(h(Side)); centerRoot.render(h(Center)); }

(async () => {
  await loadScript(`../lib/client.js?rev=${Date.now()}`);
  const plugin = factories.get("dsh-planet")(makeRequire("dsh-planet"));
  plugin.apply(ctx);
  render();
})().catch((e) => { document.body.textContent = "harness error: " + e.message; console.error(e); });

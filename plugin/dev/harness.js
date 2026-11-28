// Fake just enough of DSH to mount dsh-planet's client half in a plain browser tab:
// __ModuleLoader__ with require/require.async, the main/sidebar.panellist slots, layout.selectPanel
// (which unmounts the panel like the real keyed slot), uiWorkspace.openSession/startSession,
// sessions.refreshProjections, locale.resolveText, and mock workspace/session/status stores.
//
// Query:
//   ?preset=real|busy|backside|empty|huge|swarm|freeagents|mass   data (default busy); see dev/presets.js
//   ?stub=1        load dev/stub-scene.js instead of the three.js chunk
//   ?lib=lib       load ../lib/ (the released build) instead of ../dist/
//   ?side=240      sidebar width in px (DSH's sidebar + window frame is ~290 px)
//   ?churn=1       keep changing states every 2.5 s
//   ?open=0        start on the conversation view
//   ?pulse=1       answer /api/agent-pulse/latest with one-line summaries
//   ?summaries=0   /api/dsh-planet/summaries answers 404 (DSH not restarted since the Host change);
//                  by default it answers model-like lines for finished turns, rule lines while running
//   ?keepSlots=1   keep the island slot memory in localStorage (otherwise reset per load)
//   ?modPlanets=1  a pretend WSL plugin declares the planet 「WSL · Ubuntu」 claiming the Linux-path
//                  islands (docs/mod-api.md 「多星球」); =2 also 「WSL · Debian」 by a folder prefix.
//                  &planet=dsh-wsl:ubuntu opens on that planet (else the one remembered)
//   ?theme=light   DSH's light theme variables (default dark)
//   ?aa=0          the planet's canvas without MSAA (tools/perf)
//   ?packs=fail    the character-pack list route fails (only the built-in 小人 / 动作 are offered)
//   ?answer=slow   approvals take 6 s (to see 正在准… / 准了，等他接着干…); ?answer=fail: they fail
//   ?embed=0       no session child slots (an older DSH): 打开对话 goes to the conversation view
//                  (default: a fake SessionProvider / renderSlot / sessions.retain, so conversation
//                  windows show a stand-in for DSH's embedded conversation, as many at once as are open)
//   ?embedFail=s004,s010  those sessions' embedded conversations throw while rendering (one window's
//                  error note); also __harness.failEmbed(id, on = true) at any time
//   ?pick=cancel   the folder picker (新项目) is cancelled; ?pick=fail: DSH has no native picker here
//                  (the panel then asks for a typed path); default: a fake folder path after 0.4 s
//   ?dsh=old       no workspaces service and no sessions.using (an older DSH): 新项目 and the cards'
//                  更多 items that need them are not offered
//   ?search=off    sessions.search answers like a stock DSH (search switched off: gateway/internal
//                  "session search failed: … SESSION_QUERY_SEARCH_DISABLED"); ?search=throw: it throws
//                  that; ?search=none: no sessions.search at all (an older DSH); ?search=slow: 1.5 s.
//                  Default: fake hits from fake message texts (searchCorpus), after 250 ms
//   ?unknownSubs=1 sessions.retain throws "unknown session" for apprentices DSH has no summary of yet
//                  (in ?preset=swarm: all five; the window shows its error note)
//   ?sidebar=0     no sidebarRight service (更多 has no 在 DSH 里看文件 / 开终端); default: a fake one
//                  that throws "no session surface is mounted" until the fake conversation page has
//                  been up for 400 ms, then shows the tab it was asked for beside it
// __harness.searches: every search call ({ query, aborted }); __harness.sidebarCalls: openTab calls.
// /api/dsh-planet/packs* is answered from ../packs/ (see packRoute); the island routes (blueprints,
// models, presets, drafts, sharing) by dev/fake-host.js (?host=old: no presets/drafts, ?host=off: none).
// __harness.bump(islandTitle, turns): more lifetime turns on that island (M3b level-up notice).
// DSH's own actions (新建, 更多): ctx.get("workspaces") create / rename / delete / pin / archive and
// sessions.using(…).binding.session.rename change the mock stores, so the planet follows; every call
// is logged in __harness.dshCalls. Archiving a running session is refused like DSH does
// (WorkspaceArchiveError workspace/session-active) unless it is asked to stop it first.
/* global React, ReactDOM */
import { makePreset, PRESETS } from "./presets.js";
import { createFakeHost, createFakeMods, fakeModPlanets } from "./fake-host.js";
import { ruleLine, viewOf } from "../src/shared/pulse.js";

const h = React.createElement;
const q = new URLSearchParams(location.search);
// ?aa=0: the planet's canvas without MSAA (tools/perf measures what it costs; DSH always has it)
if (q.get("aa") === "0") window.__dshPlanetDev = { ...(window.__dshPlanetDev ?? {}), antialias: false };
const PRESET = PRESETS.includes(q.get("preset")) ? q.get("preset") : "busy";
const LIB = q.get("lib") === "lib" ? "../lib" : "../dist";
const SLOT_KEY = "dsh-planet:slots:v1";
document.documentElement.style.setProperty("--side", `${Number(q.get("side") ?? 240)}px`);
document.documentElement.dataset.theme = q.get("theme") === "light" ? "light" : "dark";

// ---------- module loader ----------
const factories = new Map();
const chunkCache = new Map();
window.__ModuleLoader__ = { load(def) { factories.set(def.chunk ? `${def.id}#${def.chunk}` : def.id, def.factory); } };
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error("load failed " + src));
    document.head.appendChild(s);
  });
}
function makeRequire(owner) {
  const req = (spec) => {
    if (spec === "react") return React;
    if (spec === "react-dom") return ReactDOM;
    throw new Error("harness: unexpected require " + spec);
  };
  req.async = async (spec) => {
    const file = spec.replace(/^\.\//, "");
    const key = `${owner}#${file}`;
    if (chunkCache.has(key)) return chunkCache.get(key);
    if (!factories.has(key)) {
      const src = q.get("stub") === "1" && file === "client.three.js" ? `./stub-scene.js?rev=${Date.now()}` : `${LIB}/${file}?rev=${Date.now()}`;
      await loadScript(src);
    }
    const exp = factories.get(key)(req);
    chunkCache.set(key, exp);
    return exp;
  };
  return req;
}

// ---------- mock stores ----------
const preset = makePreset(PRESET, Date.now());
if (q.get("keepSlots") !== "1") {
  try {
    if (preset.slotMemory) localStorage.setItem(SLOT_KEY, JSON.stringify(preset.slotMemory));
    else localStorage.removeItem(SLOT_KEY);
  } catch { /* private mode */ }
}
// ?planet=<id>: the planet looked at (hudStore.js PLANET_KEY), e.g. home or dsh-wsl:ubuntu
if (q.has("planet")) {
  try { localStorage.setItem("dsh-planet:planet:v1", JSON.stringify(q.get("planet") || "home")); } catch { /* private mode */ }
}
let wsState = preset.workspaces;
const byId = preset.sessions.byId;
const projections = preset.sessions.projectionsBySession;
let ssState = { ...preset.sessions };
let statusMap = new Map();
const answers = [];
const opened = [];
const EMBED = q.get("embed") !== "0";
const retained = []; // { id, source, released, ref }
/** Sessions whose stand-in conversation throws while rendering (?embedFail, __harness.failEmbed). */
const failing = new Set((q.get("embedFail") ?? "").split(",").filter(Boolean));
let sideHidden = false;
let newCount = 0;
/** The session a fake SessionProvider binds (the real one is a scope binding). */
const FakeSession = React.createContext(null);
const started = [];
let lastNav = null; // what the fake conversation view shows
const OLD_DSH = q.get("dsh") === "old";
const dshCalls = []; // DSH actions the planet asked for: { name, args, at }
const logCall = (name, ...args) => { dshCalls.push({ name, args, at: Date.now() }); if (dshCalls.length > 40) dshCalls.shift(); };
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const baseName = (p) => String(p).split(/[\\/]+/).filter(Boolean).pop() ?? String(p);
let newWs = 0, picks = 0;
const FAKE_FOLDERS = ["lighthouse", "tide-notes", "coral-api", "kelp-ui"];
const SEARCH = q.get("search") ?? "on";
const searches = []; // { query, aborted, at }
const sidebarCalls = []; // { kind, sessionId, options, at }
/** DSH's conversation page in the fake center: which session, since when, and the right-hand tab it shows. */
const convPage = { id: null, at: 0, tab: null };

/** What each fake conversation "said" (for sessions.search): the task, a few made-up lines around it. */
const LINES = [
  (t) => `帮我${t}，顺便看看测试为什么一直超时。`,
  (t) => `好的，我先读一下 README 和 package.json，再动手${t}。`,
  (t) => `${t}：问题出在超时设得太短，改成 30 秒以后测试都过了。`,
  (t) => `我改了 src/client/runtime.js 里的重试逻辑，${t}这块现在不会卡住了。`,
  (t) => `${t}的进度：写完一半，剩下的列了清单，等你看一下再继续。`,
  (t) => `这次${t}没动数据库，只改了界面上的文字和暗色模式的变量。`,
  (t) => `复盘一下：${t}之前失败是因为 WSL 里的路径大小写不一致。`,
];
function searchCorpus(id) {
  const row = byId[id];
  const t = String(row?.displayTitle ?? row?.title ?? "这件事");
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [0, 1, 2].map((k) => LINES[(h + k * 3) % LINES.length](t));
}
/** sessions.search (dsh-api-session-controller): at most 20 sessions, snippets up to 240 characters. */
async function fakeSearch(query, signal) {
  const rec = { query, aborted: false, at: Date.now() };
  searches.push(rec);
  if (searches.length > 40) searches.shift();
  if (SEARCH === "throw") throw new Error("session search is disabled: this deployment configures the session-query index with openAt \"never\" (SESSION_QUERY_SEARCH_DISABLED)");
  await wait(SEARCH === "slow" ? 1500 : 250);
  if (signal?.aborted) { rec.aborted = true; return { ok: false, error: { code: "gateway/cancelled", message: "client api: Remote invocation \"session.search\" was aborted" } }; }
  if (SEARCH === "off") return { ok: false, error: { code: "gateway/internal", message: "session search failed: SessionQueryError: session search is disabled: this deployment configures the session-query index with openAt \"never\"" } };
  const needle = String(query).trim().toLowerCase();
  if (!needle) return { ok: false, error: { code: "session/bad-query", message: "query must not be blank" } };
  const items = [];
  for (const id of Object.keys(byId)) {
    const line = searchCorpus(id).find((l) => l.toLowerCase().includes(needle));
    if (!line) continue;
    const at = line.toLowerCase().indexOf(needle);
    items.push({ sessionId: id, snippet: [...line.slice(Math.max(0, at - 80))].slice(0, 240).join(""), updatedAt: byId[id].updatedAt ?? 0 });
  }
  items.sort((a, b) => b.updatedAt - a.updatedAt);
  return { ok: true, value: { items: items.slice(0, 20).map(({ sessionId, snippet }) => ({ sessionId, snippet })), hasMore: items.length > 20 } };
}

/** DSH's right-hand panels service (dsh-client-ui-sidebar-right): only beside its own conversation page. */
const sidebarRight = {
  mounted: {
    getSnapshot: () => (activePanel === null && convPage.id && Date.now() - convPage.at >= 400 ? convPage.id : undefined),
    subscribe: (l) => { subs.add(l); return () => subs.delete(l); },
  },
  openTab(kind, options) {
    const id = sidebarRight.mounted.getSnapshot();
    if (id === undefined) throw new Error("sidebarRight: no session surface is mounted");
    if (kind !== "files" && kind !== "terminal") throw new Error(`sidebarRight: no tab type is registered as "${kind}"`);
    sidebarCalls.push({ kind, sessionId: id, options: options ?? null, at: Date.now() });
    convPage.tab = kind;
    render();
  },
};
const sidebarRightTabs = { get: (kind) => (kind === "files" || kind === "terminal" ? { kind } : undefined) };

function makePending(id, p) {
  return {
    ...p,
    answer(decision) {
      answers.push({ id, kind: p.kind, decision, at: Date.now() });
      if (q.get("answer") === "fail") return new Promise((res, rej) => setTimeout(() => rej(new Error("模拟：连接断了")), 150));
      return new Promise((res) => setTimeout(() => {
        setStatus(id, { running: decision === "allowed-once", pendingInteraction: undefined });
        res();
      }, q.get("answer") === "slow" ? 6000 : 150));
    },
  };
}
for (const [id, st] of Object.entries(preset.status)) {
  const { pending, ...rest } = st;
  statusMap.set(id, pending ? { ...rest, pendingInteraction: makePending(id, pending) } : rest);
}

const subs = new Set();
function emit() {
  ssState = { ...ssState, byId: { ...byId }, projectionsBySession: { ...projections } };
  for (const l of subs) l();
}
function setStatus(id, patch) {
  statusMap = new Map(statusMap);
  statusMap.set(id, { running: false, completionUnread: false, ...(statusMap.get(id) ?? {}), ...patch });
  emit();
}
const subscribe = (l) => { subs.add(l); return () => subs.delete(l); };
const hook = (get) => (sel) => React.useSyncExternalStore(subscribe, () => sel(get()));
function setWs(patch) {
  wsState = { ...wsState, ...patch };
  emit();
}

/** DSH's workspaces service (dsh-api-workspace-controller client), on the mock stores. */
const workspacesSvc = {
  list: { getSnapshot: () => wsState, subscribe },
  async create({ path } = {}) {
    logCall("workspaces.create", path);
    await wait(250);
    const p = String(path ?? "").trim();
    if (!p) throw new Error("workspace create failed: workspace/bad-path: path is required");
    if (wsState.items.some((w) => w.path === p)) throw new Error(`workspace create failed: workspace/exists: 已存在路径为“${p}”的工作区`);
    newWs++;
    const now = Date.now();
    const w = { workspaceId: `w-new${newWs}`, title: baseName(p), path: p, sessionIds: [], createdAt: now, updatedAt: now };
    setWs({ items: [...wsState.items, w] });
    return w;
  },
  async rename(workspaceId, title) {
    logCall("workspaces.rename", workspaceId, title);
    await wait(150);
    if (!wsState.items.some((w) => w.workspaceId === workspaceId)) throw new Error(`workspace rename failed: workspace/not-found: ${workspaceId}`);
    setWs({ items: wsState.items.map((w) => (w.workspaceId === workspaceId ? { ...w, title } : w)) });
    return wsState.items.find((w) => w.workspaceId === workspaceId);
  },
  async delete(workspaceId) {
    logCall("workspaces.delete", workspaceId);
    await wait(200);
    setWs({ items: wsState.items.filter((w) => w.workspaceId !== workspaceId) });
  },
  async insertBefore(workspaceId, beforeWorkspaceId) { logCall("workspaces.insertBefore", workspaceId, beforeWorkspaceId); },
  async archiveSession(id, options = {}) {
    logCall("workspaces.archiveSession", id, options);
    await wait(200);
    const running = (sid) => statusMap.get(sid)?.running === true;
    const kids = Object.values(byId).filter((r) => r.parentId === id && running(r.id));
    if ((running(id) || kids.length) && !options.stopActivity) {
      const err = new Error("workspace session archive failed: workspace/session-active: session has running work");
      err.name = "WorkspaceArchiveError";
      const activity = [];
      if (running(id)) activity.push({ kind: "turn", items: [{ id: "turn" }] });
      if (kids.length) activity.push({ kind: "subagent", items: kids.map((r) => ({ id: r.id, label: r.displayTitle })) });
      err.rpcError = { code: "workspace/session-active", message: "session has running work", details: { activity } };
      throw err;
    }
    if (options.stopActivity) for (const sid of [id, ...kids.map((r) => r.id)]) setStatus(sid, { running: false, pendingInteraction: undefined });
    setWs({ archivedSessionIds: [...new Set([...wsState.archivedSessionIds, id])] });
  },
  async unarchiveSession(id) {
    logCall("workspaces.unarchiveSession", id);
    await wait(150);
    setWs({ archivedSessionIds: wsState.archivedSessionIds.filter((x) => x !== id) });
  },
  async pinSession(id) {
    logCall("workspaces.pinSession", id);
    await wait(120);
    setWs({ pinnedSessionIds: [...new Set([...wsState.pinnedSessionIds, id])] });
  },
  async unpinSession(id) {
    logCall("workspaces.unpinSession", id);
    await wait(120);
    setWs({ pinnedSessionIds: wsState.pinnedSessionIds.filter((x) => x !== id) });
  },
};
const useWorkspaces = hook(() => wsState);
const useSessions = hook(() => ssState);
const useSessionStatus = hook(() => statusMap);

if (q.get("churn") === "1") {
  setInterval(() => {
    const ids = ssState.ids;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const st = statusMap.get(id);
    if (st?.pendingInteraction) return;
    byId[id] = { ...byId[id], updatedAt: Date.now() };
    setStatus(id, st?.running ? { running: false, completionUnread: true } : { running: true, completionUnread: false });
  }, 2500);
}

// ---------- fake services ----------
let activePanel = q.get("open") === "0" ? null : "dsh-planet";
const panelSubs = new Set();
const regs = {};
const reports = [];
const realFetch = window.fetch.bind(window);

// Character packs (lib/host-packs.js does this in DSH): the list and the files, answered from the
// plugin's packs/ folder as the static server serves it. The folder list comes from the server's
// directory listing (python -m http.server), else the known ids. ?packs=fail makes the list fail.
const PACKS_DIR = new URL("../packs/", location.href).href;
const KNOWN_PACKS = ["lively", "maid", "whale-maid"];
/** Names in a directory listing (python -m http.server), or null when the server gives none. */
async function listing(url, dirs) {
  try {
    const res = await realFetch(url, { cache: "no-store" });
    if (!res.ok || !/text\/html/.test(res.headers.get("content-type") ?? "")) return null;
    const re = dirs ? /href="([^"/?.][^"/?]*)\/"/g : /href="([^"/?][^"/?]*)"/g;
    return [...(await res.text()).matchAll(re)].map((m) => decodeURIComponent(m[1]));
  } catch { return null; }
}
async function packList() {
  const ids = (await listing(PACKS_DIR, true)) ?? KNOWN_PACKS;
  const packs = [], anims = [], errors = [];
  for (const id of ids) {
    if (id === "chibi" || id === "default") continue;
    const dir = `${PACKS_DIR}${encodeURIComponent(id)}/`;
    const base = `/api/dsh-planet/packs/${encodeURIComponent(id)}/`;
    const files = await listing(dir, false); // null: no listing, probe the files instead
    const has = (f) => files === null || files.includes(f);
    const pj = has("pack.json") ? await realFetch(`${dir}pack.json`, { cache: "no-store" }).catch(() => null) : null;
    if (pj?.ok) {
      try {
        const pack = await pj.json();
        if (pack.kind !== "parts") throw new Error(`kind ${pack.kind}`);
        if (!has(pack.model ?? "model.glb")) throw new Error("model file missing");
        const prev = pack.preview ?? "preview.png";
        packs.push({ id, name: pack.name ?? id, kind: "parts", source: "builtin", base, preview: has(prev) ? dir + prev : null, pack: { ...pack, id } });
      } catch (err) { errors.push({ id, source: "builtin", file: "pack.json", error: String(err.message ?? err) }); }
    }
    const aj = has("anims.json") ? await realFetch(`${dir}anims.json`, { cache: "no-store" }).catch(() => null) : null;
    if (aj?.ok) {
      try {
        const a = await aj.json();
        anims.push({ id, name: a.name ?? id, kind: "anims", source: "builtin", base, url: `${base}anims.json`, poses: Object.keys(a.poses ?? {}) });
      } catch (err) { errors.push({ id, source: "builtin", file: "anims.json", error: String(err.message ?? err) }); }
    }
  }
  return { v: 1, packs, anims, errors };
}
const packRequests = [];
async function packRoute(u) {
  const url = new URL(u, location.href);
  packRequests.push(url.pathname + url.search);
  if (url.pathname === "/api/dsh-planet/packs" || url.pathname === "/api/dsh-planet/packs/") {
    if (q.get("packs") === "fail") return new Response("simulated failure", { status: 500 });
    return new Response(JSON.stringify(await packList()), { headers: { "content-type": "application/json" } });
  }
  let id, file;
  if (url.pathname === "/api/dsh-planet/packs/file") { id = url.searchParams.get("id"); file = url.searchParams.get("path"); }
  else { const rest = url.pathname.slice("/api/dsh-planet/packs/".length).split("/"); id = decodeURIComponent(rest[0]); file = rest.slice(1).map(decodeURIComponent).join("/"); }
  if (!id || !file || [id, ...file.split("/")].some((s) => !s || s === "." || s === "..")) return new Response("bad path", { status: 400 });
  return realFetch(`${PACKS_DIR}${encodeURIComponent(id)}/${file.split("/").map(encodeURIComponent).join("/")}`, { cache: "no-store" });
}

// One-line summaries (lib/host-summaries.js does this in DSH): model-like lines for finished turns,
// the rule line of the live tool while running. ?summaries=0 answers 404 like a Host without the route.
const MODEL_LINES = [
  (t) => `${t}：改好了，测试都过了`,
  (t) => `${t}：收尾了，等你验收`,
  (t) => `${t}：查清了原因，已经修好`,
  (t) => `${t}：做完一半，剩下的列了清单`,
  (t) => `${t}：写完了，顺手补了说明`,
];
const summaryRequests = [];
function fakeSummary(id) {
  const view = viewOf(byId[id], projections, id);
  const st = statusMap.get(id);
  const turn = view?.turn ?? view?.lastEnd?.turn ?? 1;
  if (st?.running && !st.pendingInteraction) {
    return { text: ruleLine(view) ?? "思考中…", turn, kind: "live", source: "rule", at: Date.now() };
  }
  if (!view) return null;
  const title = String(byId[id]?.displayTitle ?? "这件事").slice(0, 12);
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const text = view.lastEnd?.kind === "error" ? `${title}：卡住了，测试一直超时` : MODEL_LINES[h % MODEL_LINES.length](title);
  return { text: text.slice(0, 30), turn: view.lastEnd?.turn ?? turn, kind: "turn", source: "model", at: Date.now() - 60000 };
}

// The island routes and Token wallet: dev/fake-host.js; ?host=old|off hides the wallet.
const fakeHost = createFakeHost(q.get("host") ?? "on");
// ?modPlanets=1|2: a pretend WSL plugin's planets in the mod feed (dev/fake-host.js createFakeMods)
const MOD_PLANETS = Number(q.get("modPlanets") ?? 0) || 0;
const fakeMods = MOD_PLANETS > 0 ? createFakeMods({ planets: fakeModPlanets(MOD_PLANETS) }) : null;
window.fetch = async (url, init) => {
  const u = String(url instanceof Request ? url.url : url);
  const rel = u.startsWith(location.origin) ? u.slice(location.origin.length) : u;
  if (fakeMods?.handles(rel)) return fakeMods.fetch(rel, init);
  if (fakeHost.handles(rel)) return fakeHost.fetch(rel, init);
  if (u.startsWith("/api/dsh-planet/summaries") || u.startsWith(`${location.origin}/api/dsh-planet/summaries`)) {
    summaryRequests.push(u);
    if (summaryRequests.length > 20) summaryRequests.shift();
    if (q.get("summaries") === "0") return new Response("not found", { status: 404 });
    const ids = (new URL(u, location.href).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 100);
    const items = {};
    for (const id of ids) {
      const item = fakeSummary(id);
      if (item) items[id] = item;
    }
    return new Response(JSON.stringify({ items }), { headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("/api/dsh-planet/packs") || u.startsWith(`${location.origin}/api/dsh-planet/packs`)) return packRoute(u);
  if (u.startsWith("/api/dsh-planet/probe/report")) { reports.push(JSON.parse(init.body)); if (reports.length > 5) reports.shift(); return new Response("{}"); }
  if (u.startsWith("/api/dsh-planet/probe/command")) return new Response("{}");
  if (u.startsWith("/api/agent-pulse/latest")) {
    if (q.get("pulse") !== "1") return new Response("not found", { status: 404 });
    const ids = decodeURIComponent(u.split("ids=")[1] ?? "").split(",");
    const items = {};
    for (const id of ids) {
      const t = byId[id]?.title ?? "这件事";
      const text = statusMap.get(id)?.running ? `正在${t}` : `上一轮：${t}，改了 3 个文件，测试都过了`;
      items[id] = { summary: { turn: 3, kind: statusMap.get(id)?.running ? "live" : "turn", text, source: "model" }, live: null };
    }
    return new Response(JSON.stringify({ items }), { headers: { "content-type": "application/json" } });
  }
  return realFetch(url, init);
};
const fakeDrafts = new Map();
const fakeConversation = {
  input: {
    requestDraftInitialization(binding, options = {}) {
      const id = binding?.sessionId;
      if (!id) return "blocked";
      if (typeof options.prompt === "string") {
        fakeDrafts.set(id, options.prompt);
        emit();
        return "applied";
      }
      return "preserved";
    },
  },
};
const ctx = {
  slots: {
    inject(name, fn) { fn(); },
    register(meta, Comp) { (regs[meta.name] ??= []).push({ meta, Comp }); return () => {}; },
    // (总入口 lists these: the planet's own entry plus a few pretend pages, DSH's and other plugins')
    entriesOfSlot(name) {
      const own = (regs[name] ?? []).map((r) => ({ component: r.Comp, options: r.meta }));
      if (name !== "sidebar.panellist") return own;
      const icon = (d) => ({ size }) => h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6 }, h("path", { d }));
      return [
        { component: icon("M5 5h14v14H5z"), options: { id: "plugins", order: 0, label: "插件" } },
        { component: icon("M12 4v8l5 3"), options: { id: "schedules", order: 10, label: () => "自动化任务" } },
        ...own,
        { component: icon("M4 12h16M12 4v16"), options: { id: "context-insight", order: 40, label: "上下文洞察" } },
        { component: () => { throw new Error("needs injected props"); }, options: { id: "mnemon", order: 50, label: "记忆系统" } },
      ];
    },
    subscribe() { return () => {}; },
  },
  layout: {
    selectPanel(id) { activePanel = id; render(); for (const l of [...panelSubs]) l(); },
    // (like DSH's layout.panelInfo store: which main panel is in front)
    panelInfo: { getSnapshot: () => ({ activePanelId: activePanel }), subscribe(fn) { panelSubs.add(fn); return () => panelSubs.delete(fn); } },
    toggleSidebar() { sideHidden = !sideHidden; document.getElementById("side").style.display = sideHidden ? "none" : ""; },
  },
  uiWorkspace: {
    openSession(id) {
      opened.push(id);
      lastNav = `对话页：${byId[id]?.displayTitle ?? id}`;
      Object.assign(convPage, { id, at: Date.now(), tab: null });
      activePanel = null;
      render();
    },
    async connectWorkspace(workspaceId) {
      logCall("uiWorkspace.connectWorkspace", workspaceId);
      if (!wsState.items.some((w) => w.workspaceId === workspaceId)) throw new Error(`uiWorkspace.connectWorkspace: unknown workspace ${workspaceId}`);
      newCount++;
      return `new-${workspaceId}-${newCount}`;
    },
    startSession(workspaceId, options) { started.push({ workspaceId: workspaceId ?? null, options: options ?? null }); lastNav = `新对话（工作区 ${workspaceId ?? "默认"}）`; activePanel = null; render(); },
    ...(OLD_DSH ? {} : {
      /** The native folder chooser: a path, or null when cancelled (dsh-client-ui-workspace pickDirectory). */
      async pickDirectory() {
        logCall("uiWorkspace.pickDirectory");
        await wait(400);
        if (q.get("pick") === "cancel") return null;
        if (q.get("pick") === "fail") throw new Error("directory picker failed: directoryPicker.pick needs the native capability; the composed picker serves \"browse\" (directory-picker/unavailable)");
        return `C:\\Users\\dev\\projects\\${FAKE_FOLDERS[picks++ % FAKE_FOLDERS.length]}`;
      },
      archiveSession: (id, options) => workspacesSvc.archiveSession(id, options),
      unarchiveSession: (id) => workspacesSvc.unarchiveSession(id),
      pinSession: (id) => workspacesSvc.pinSession(id),
      unpinSession: (id) => workspacesSvc.unpinSession(id),
    }),
  },
  /** cordis ctx.get: services that are not injected (the planet asks for "workspaces" this way). */
  get(name) {
    if (name === "workspaces") return OLD_DSH ? undefined : workspacesSvc;
    if (name === "conversation") return EMBED ? fakeConversation : undefined;
    if (name === "sidebarRight") return q.get("sidebar") === "0" ? undefined : sidebarRight;
    if (name === "sidebarRightTabs") return q.get("sidebar") === "0" ? undefined : sidebarRightTabs;
    return ctx[name];
  },
  sessions: {
    ...(SEARCH === "none" ? {} : { search: fakeSearch }),
    // (a fresh session in a workspace, as DSH's ClientSessions.create: { ok, value: { sessionId } })
    async create(opts = {}) {
      logCall("sessions.create", opts.workspaceId ?? opts.cwd ?? null);
      if (opts.workspaceId && !wsState.items.some((w) => w.workspaceId === opts.workspaceId)) return { ok: false, error: { message: `unknown workspace ${opts.workspaceId}` } };
      newCount++;
      return { ok: true, value: { sessionId: `new-${opts.workspaceId ?? "home"}-${newCount}` } };
    },
    ...(EMBED ? {
      binding(id) {
        const rec = retained.find((r) => r.id === id && !r.released);
        return rec?.ref?.binding;
      },
      retain(id, opts) {
        // as DSH's resolveTarget: a session it has no summary and no sub-agent address for is unknown
        // (?unknownSubs=1: apprentices listed only from their master's catalog count as unknown)
        const row = byId[id];
        if ((!row && !String(id).startsWith("new-")) || (row && q.get("unknownSubs") === "1" && row.origin === "subagent" && !ssState.ids.includes(id))) throw new Error(`sessions.retain: unknown session ${id}`);
        const rec = { id, source: opts?.source ?? null, released: false, ref: null };
        retained.push(rec);
        // (as DSH's session status: what its conversation page holds is read)
        if (rec.source === "mainView" && statusMap.get(id)?.completionUnread) setTimeout(() => setStatus(id, { completionUnread: false }), 0);
        rec.ref = { sessionId: id, binding: { sessionId: id }, ready: Promise.resolve(), release() { if (rec.released) throw new Error("released twice"); rec.released = true; } };
        return rec.ref;
      },
    } : {}),
    ...(OLD_DSH ? {} : {
      /** Retain, run, release (dsh-api-session-controller using); the binding's session can be renamed. */
      async using(id, opts, operation) {
        logCall("sessions.using", id, opts?.source ?? null);
        const session = {
          async rename(title) {
            logCall("session.rename", id, title);
            await wait(150);
            const t = String(title ?? "").trim();
            if (!t) return { ok: false, error: { code: "session/bad-title", message: "标题不能为空" } };
            if (!byId[id]) return { ok: false, error: { code: "session/not-found", message: `session ${id} not found` } };
            byId[id] = { ...byId[id], title: t, displayTitle: t };
            emit();
            return { ok: true, value: { title: t, seq: 1 } };
          },
        };
        const ref = { sessionId: id, binding: { sessionId: id, session }, ready: Promise.resolve(), release() {} };
        await ref.ready;
        try { return await operation(ref); } finally { ref.release(); }
      },
    }),
    refreshProjections(id) {
      return new Promise((res) => setTimeout(() => {
        const pv = { v: 1, running: false, live: null, lastEnd: { turn: 1, kind: "completed" }, turns: [] };
        const zero = { edit: 0, run: 0, read: 0, search: 0, web: 0, agent: 0, ask: 0, other: 0 };
        const planet = { ...pv, turn: 1, openTools: [], openApprovals: 0, model: null, lastEnd: { turn: 1, kind: "completed", seq: 2 }, totals: { turns: 1, tools: zero, files: 0, firstSeq: 1, lastSeq: 2 } };
        projections[id] = { values: { agentPulse: pv, dshPlanet: planet }, state: "ready" };
        emit();
        res();
      }, 60 + Math.random() * 80));
    },
  },
  locale: { resolveText: (x) => (typeof x === "string" ? x : x?.text ?? null) },
  effect(fn) { fn(); },
};

window.__harness = {
  host: fakeHost,
  /** ?modPlanets=1|2: the pretend plugins' planets (planet({...}), clearPlanet(from, key)); else null */
  mods: fakeMods,
  /** a pretend DSH conversation reshaping that island step by step (a draft the planet previews) */
  aiDraft: (islandId, opts) => fakeHost.aiDraft(islandId, opts),
  preset: (name) => { const u = new URL(location.href); u.searchParams.set("preset", name); location.href = u.toString(); },
  presets: PRESETS,
  name: PRESET,
  label: preset.label,
  answers, opened, started, reports, packRequests, retained, summaryRequests, dshCalls, searches, sidebarCalls,
  /** The fake DSH conversation page: { id, at, tab } (tab: the right-hand panel sidebarRight opened). */
  get convPage() { return { ...convPage }; },
  /** References the planet holds now (not released): one per open conversation window. */
  get live() { return retained.filter((r) => !r.released).map((r) => r.id); },
  /** Make a session's embedded conversation throw while rendering (on = false: stop). */
  failEmbed(id, on = true) { if (on) failing.add(id); else failing.delete(id); emit(); return [...failing]; },
  setStatus,
  workspaces: workspacesSvc,
  get wsState() { return wsState; },
  /**
   * Island growth (M3b): add `turns` to the lifetime totals of a workspace's first session, as if a
   * long conversation had happened there; enough of them and the island levels up while you look.
   */
  bump(title, turns = 500) {
    const w = wsState.items.find((x) => x.title === title);
    const id = w?.sessionIds.find((s) => projections[s]?.values?.dshPlanet);
    if (!id) return null;
    const p = projections[id];
    const dp = p.values.dshPlanet;
    projections[id] = { ...p, values: { ...p.values, dshPlanet: { ...dp, totals: { ...dp.totals, turns: (dp.totals?.turns ?? 0) + turns } } } };
    emit();
    return id;
  },
  get activePanel() { return activePanel; },
  open: () => ctx.layout.selectPanel("dsh-planet"),
  /** DSH switching to its conversation page on its own (what stay.js undoes while an action of ours runs) */
  dshNavigate: () => ctx.layout.selectPanel(null),
  close: () => ctx.layout.selectPanel(null),
};

function Side() {
  const icon = regs["sidebar.panellist"]?.[0];
  return h(React.Fragment, null,
    h("button", { className: activePanel === null ? "on" : "", onClick: () => ctx.layout.selectPanel(null) }, "💬 对话"),
    icon ? h("button", { className: activePanel === icon.meta.id ? "on" : "", onClick: () => ctx.layout.selectPanel(icon.meta.id) }, h(icon.Comp, { size: 16, useSessionStatus }), icon.meta.label()) : null,
    h("div", { id: "sim" },
      h("select", { value: PRESET, onChange: (e) => window.__harness.preset(e.target.value) }, PRESETS.map((p) => h("option", { key: p, value: p }, p))),
      h("div", null, preset.label)));
}
function Center() {
  const entry = (regs.main ?? []).find((e) => e.meta.key === activePanel);
  if (!entry) {
    // DSH's conversation page, with the right-hand panel sidebarRight.openTab put there
    const tab = convPage.tab;
    return h("div", { className: "conv-page" },
      h("div", { className: "conv" }, lastNav ?? "对话页"),
      tab ? h("aside", { className: "fake-right", "data-tab": tab },
        h("header", null, tab === "files" ? "文件" : "终端"),
        tab === "files"
          ? h("ul", null, ["src/", "dev/", "test/", "package.json", "README.md"].map((f) => h("li", { key: f }, f)))
          : h("pre", null, "PS C:\\Users\\dev\\projects> _"),
        h("small", null, "（模拟）DSH 右侧栏")) : null);
  }
  const kit = EMBED && entry.meta.children ? { SessionProvider: FakeSessionProvider, renderSlot: fakeRenderSlot } : {};
  return h(entry.Comp, { key: entry.meta.key, useWorkspaces, useSessions, useSessionStatus, ...kit });
}
/** Like DSH's SessionProvider: throws on a reference that is not (or no longer) retained. */
function FakeSessionProvider({ session, children }) {
  const rec = retained.find((r) => r.ref === session);
  if (!rec || rec.released) throw new Error("ui-session: Session reference is not active in this Controller");
  return h(FakeSession.Provider, { value: session }, children);
}
function fakeRenderSlot(name, props) {
  const e = regs[name]?.[0];
  return e ? h(e.Comp, { ...props, renderFactorySlot: fakeFactory }) : null;
}
/** Stand-in for DSH's conversation.content (variant embedded): a transcript and a composer. */
function fakeFactory(name, props) {
  return h(FakeChat, { name, props });
}
function FakeChat({ name, props }) {
  const s = React.useContext(FakeSession);
  const id = s?.sessionId;
  const broken = React.useSyncExternalStore(subscribe, () => failing.has(id));
  const running = React.useSyncExternalStore(subscribe, () => statusMap.get(id)?.running === true);
  if (broken) throw new Error(`模拟：会话 ${id} 的对话界面渲染出错`);
  const title = byId[id]?.displayTitle ?? id;
  return h("div", { className: "fake-chat", "data-session": id, "data-factory": name, "data-variant": props.variant },
    h("div", { className: "fake-msgs" },
      h("p", { className: "u" }, `（模拟）${title}`),
      h("p", { className: "a" }, "好的，我先看一下相关的文件，再动手改。"),
      h("div", { className: "fake-tool" }, h("b", null, "读取"), " src/client/runtime.js"),
      h("div", { className: "fake-tool" }, h("b", null, "编辑"), " src/client/ChatWindows.jsx  +128 −4"),
      h("p", { className: "a" }, "这里在真 DSH 里是完整的对话记录：消息、工具卡片、审批……"),
      running ? h("p", { className: "a dim" }, "正在干活…") : null),
    h(FakeComposer, { sessionId: id }));
}
/** The composer with DSH's / menu: a listbox anchored above the input, its height from the screen (not the window). */
const FAKE_COMMANDS = [["compact", "压缩以上对话内容"], ["goal", "设定目标"], ["feedback", "反馈"], ["model", "切换模型"], ["clear", "清空"], ["help", "帮助"], ["skills", "技能"], ["agents", "子代理"]];
function FakeComposer({ sessionId }) {
  const seed = React.useSyncExternalStore(subscribe, () => fakeDrafts.get(sessionId) ?? "");
  const [text, setText] = React.useState(seed);
  React.useEffect(() => { if (seed && !text) setText(seed); }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = React.useRef(null);
  const [maxH, setMaxH] = React.useState(400);
  const open = text.startsWith("/");
  React.useLayoutEffect(() => { if (open && box.current) setMaxH(Math.max(80, Math.min(400, box.current.getBoundingClientRect().top - 84))); }, [open]);
  return h("div", { className: "fake-composer", ref: box },
    open ? h("div", { className: "fake-menu", role: "listbox", "aria-label": "命令", style: { maxHeight: maxH } },
      FAKE_COMMANDS.filter(([n]) => n.startsWith(text.slice(1))).map(([n, d]) => h("div", { key: n, role: "option" }, h("b", null, n), h("small", null, d)))) : null,
    h("textarea", { placeholder: "输入消息…（模拟）", rows: 2, value: text, onChange: (e) => setText(e.target.value) }));
}
const sideRoot = ReactDOM.createRoot(document.getElementById("side"));
const centerRoot = ReactDOM.createRoot(document.getElementById("center"));
function render() { sideRoot.render(h(Side)); centerRoot.render(h(Center)); }

(async () => {
  await loadScript(`${LIB}/client.js?rev=${Date.now()}`);
  const plugin = factories.get("dsh-planet")(makeRequire("dsh-planet"));
  plugin.apply(ctx);
  render();
})().catch((e) => { document.body.textContent = "harness error: " + e.message; console.error(e); });

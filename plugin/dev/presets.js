// Mock DSH data for the harness and the model tests. Deterministic for a given (name, now).
//   makePreset(name, now) → { label, workspaces, sessions, status, slotMemory? }
// status entries carry a plain `pending: { kind, toolName, reason }`; the harness turns it into a
// pendingInteraction with answer().
// Every session with a projection carries both values.agentPulse (agent-pulse's, as before) and
// values.dshPlanet (the plugin's own, docs/M3b-world.md §8.1: the same fields plus lifetime totals and
// a few recent turns), built by planetView() from its own per-session random stream so the presets'
// shared stream (and the worlds the tests expect) do not change.

export const PRESETS = ["real", "busy", "backside", "empty", "huge", "swarm", "freeagents", "mass", "showcase"];

const DAY = 86400000;
const H = 3600000;
const M = 60000;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TITLES = [
  "修复登录超时", "写周报", "整理依赖", "重构侧边栏", "加单元测试", "调查内存泄漏", "画架构图", "升级 three.js",
  "翻译 README", "优化首屏", "排查 CI", "写发布说明", "做 M0 探针", "调平衡参数", "录配音", "接 WSL 启动器",
  "整理笔记", "复盘第三届", "改字幕", "加暗色模式", "合并 PR", "迁移数据库", "写爬虫", "做海报",
];
const TOOLS = {
  edit: [["str_replace_editor", "app.ts"], ["write_file", "README.md"], ["apply_patch", "scene.js"], ["edit_file", "index.css"]],
  read: [["read_file", "package.json"], ["view", "client.js"], ["read_file", "design.md"]],
  search: [["grep", "useSessions"], ["glob", "**/*.test.js"], ["search", "pendingInteraction"]],
  run: [["bash", "npm test"], ["pwsh", "node tools/build.mjs"], ["bash", "git status"], ["shell", "cargo build"]],
  web: [["web_fetch", "threejs.org"], ["web_search", "KayKit characters"]],
  agent: [["subagent", "review"], ["spawn", "explore"]],
  other: [["image_generate", null]],
};

const FAMS = ["edit", "run", "read", "search", "web", "agent", "ask", "other"];
const TEXTS = ["改好了，测试都过了", "查到原因了，是超时设得太短", "加上了暗色模式的变量", "整理完依赖，删了 3 个没用的包", "写好了说明，等你看看", "修了两处边界情况"];

function hash32(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * values.dshPlanet for a session whose values.agentPulse is `pv`: same running / live / lastEnd kind,
 * plus lifetime totals (a few long conversations, most short) and the last ≤ 6 turns.
 */
function planetView(pv, id, seed, title) {
  const r = rng(hash32(`${seed}:${id}`));
  const pick = (list) => list[Math.floor(r() * list.length)];
  const turnsTotal = Math.max(1, Math.round(1 + Math.pow(r(), 2.4) * 320));
  // a family mix per conversation: some mostly edit, some mostly run or search
  const weights = { edit: 1 + r() * 4, run: 0.5 + r() * 3, read: 0.5 + r() * 2, search: 0.3 + r() * 2, web: r() * 0.8, agent: r() * 0.5, ask: r() * 0.2, other: r() * 0.6 };
  const wsum = Object.values(weights).reduce((a, b) => a + b, 0);
  const calls = Math.round(turnsTotal * (2 + r() * 7));
  const tools = Object.fromEntries(FAMS.map((f) => [f, Math.round((calls * weights[f]) / wsum)]));
  const files = Math.min(2000, Math.round(tools.edit * (0.15 + r() * 0.5)));
  const running = pv.running === true;
  const errorEnd = pv.lastEnd?.kind === "error";
  const shown = Math.min(turnsTotal, 6);
  const turns = [];
  let seq = Math.max(1, (turnsTotal - shown) * 24);
  for (let k = 0; k < shown; k++) {
    const turn = turnsTotal - shown + 1 + k;
    const last = k === shown - 1;
    const rec = { turn, startSeq: seq, endSeq: null, endKind: null, tools: {}, targets: [], files: [], model: "deepseek-account/deepseek-pro", approvals: 0, text: "" };
    const n = 1 + Math.floor(r() * 5);
    for (let j = 0; j < n; j++) {
      const fam = pick(["edit", "edit", "run", "run", "read", "search", "web", "other"]);
      const [tool, target] = pick(TOOLS[fam]);
      rec.tools[tool] = (rec.tools[tool] ?? 0) + 1;
      if (target && !rec.targets.includes(target) && rec.targets.length < 5) rec.targets.push(target);
      if (target && fam === "edit" && !rec.files.includes(target)) rec.files.push(target);
    }
    if (last && running && pv.live) {
      rec.tools[pv.live.tool] = (rec.tools[pv.live.tool] ?? 0) + 1;
      if (pv.live.target && !rec.targets.includes(pv.live.target) && rec.targets.length < 5) rec.targets.push(pv.live.target);
    }
    seq += 6 + Math.floor(r() * 30);
    if (!(last && running)) {
      rec.endSeq = seq;
      rec.endKind = last && errorEnd ? "error" : "completed";
      rec.text = (rec.endKind === "error" ? `${title}：测试没过，卡在超时上` : `${title}：${pick(TEXTS)}`).slice(0, 80);
      seq += 1;
    }
    turns.push(rec);
  }
  const ended = turns.filter((t) => t.endSeq !== null).at(-1);
  return {
    v: 1,
    running,
    turn: turnsTotal,
    openTools: running && pv.live ? [{ callId: `c${seq}`, name: pv.live.tool }] : [],
    openApprovals: 0,
    live: running && pv.live ? { ...pv.live, seq } : null,
    lastEnd: ended ? { turn: ended.turn, kind: ended.endKind, seq: ended.endSeq } : null,
    model: "deepseek-account/deepseek-pro",
    turns,
    totals: { turns: turnsTotal, tools, files, firstSeq: 1, lastSeq: seq },
  };
}

function builder(now, seed) {
  const r = rng(seed);
  const items = [];
  const byId = {};
  const ids = [];
  const status = {};
  const projections = {};
  let n = 0;
  const api = {
    r,
    ws(title, path, createdDaysAgo) {
      const w = { workspaceId: `w-${title}`, title, path, sessionIds: [], createdAt: now - createdDaysAgo * DAY, updatedAt: now - createdDaysAgo * DAY / 2 };
      items.push(w);
      return w;
    },
    /** A top-level session. opts: { ws, cwd, age, state, family, pulse:false, title, lastError } */
    s(opts = {}) {
      const id = `s${String(n++).padStart(3, "0")}`;
      const title = opts.title ?? TITLES[(n * 7) % TITLES.length] + (n > TITLES.length ? ` ${Math.ceil(n / TITLES.length)}` : "");
      const cwd = opts.cwd ?? opts.ws?.path ?? "C:/Users/mu";
      byId[id] = { id, title, displayTitle: title, cwd, updatedAt: now - (opts.age ?? 20 * DAY), running: false, blank: false, retainedBy: {} };
      ids.push(id);
      if (opts.ws) opts.ws.sessionIds.push(id);
      const st = { running: false, completionUnread: false };
      const pv = { v: 1, running: false, turn: 3, live: null, lastEnd: { turn: 3, kind: opts.lastError ? "error" : "completed" }, turns: [] };
      switch (opts.state) {
        case "working": {
          st.running = true;
          pv.running = true;
          if (opts.family && opts.family !== "think") {
            const list = TOOLS[opts.family];
            const [tool, target] = list[n % list.length];
            pv.live = { tool, target, seq: 10 };
          }
          break;
        }
        case "waiting":
          st.running = true;
          st.pending = opts.pending ?? { kind: "approval", toolName: "write_file", reason: "写入 test/planet-probe.txt" };
          break;
        case "error": pv.lastEnd = { turn: 3, kind: "error" }; st.completionUnread = true; break;
        case "done": st.completionUnread = true; break;
        default: break;
      }
      status[id] = st;
      if (opts.pulse !== false) projections[id] = { values: { agentPulse: pv, dshPlanet: planetView(pv, id, seed, title) }, state: "ready" };
      return id;
    },
    sub(parent, running, opts = {}) {
      const id = `sub${String(n++).padStart(3, "0")}`;
      const updatedAt = opts.age !== undefined ? now - opts.age : byId[parent].updatedAt;
      const createdAt = opts.createdAge !== undefined ? now - opts.createdAge : updatedAt - 60000;
      const title = opts.title ?? `子任务 ${n}`;
      byId[id] = { id, title, displayTitle: title, cwd: byId[parent].cwd, createdAt, updatedAt, running, blank: false, retainedBy: {}, origin: "subagent", parentId: parent };
      status[id] = { running, completionUnread: false };
      return id;
    },
    done(label, extra = {}) {
      return {
        label,
        workspaces: { items, archivedSessionIds: [], pinnedSessionIds: [], phase: "ready", state: "ready" },
        sessions: { ids, byId, phase: "ready", projectionsBySession: projections },
        status,
        ...extra,
      };
    },
  };
  return api;
}

/** Shape of the user's real DSH as measured in M0: 7 workspaces, 59 top-level, 70 sub-agents, 18 WSL sessions in no workspace. */
function real(now) {
  const b = builder(now, 11);
  const W = [
    b.ws("dsh_plugins", "C:/Users/mu/Documents/workspace/dsh_plugins", 40),
    b.ws("blog", "C:/Users/mu/Documents/blog", 60),
    b.ws("notes", "C:/Users/mu/Documents/notes", 55),
    b.ws("video", "D:/video/ep3", 30),
    b.ws("scripts", "C:/Users/mu/scripts", 50),
    b.ws("homework", "C:/Users/mu/Documents/homework", 45),
    b.ws("agent-village", "C:/Users/mu/Documents/workspace/dsh_plugins/agent-village", 20),
  ];
  const wsCounts = [7, 3, 3, 2, 3, 2, 3];
  W.forEach((w, i) => { for (let k = 0; k < wsCounts[i]; k++) b.s({ ws: w, age: (8 + b.r() * 50) * DAY, pulse: b.r() > 0.1 }); });
  // the one recent conversation (3 days ago)
  b.s({ ws: W[0], age: 3 * DAY, title: "做 M1 设计" });
  // 18 WSL sessions in 14 cwd groups
  const wsl = [["ai-smash", 3], ["dungeon-lab", 2], ["tower-defense", 2], ["knockback", 1], ["recap-video", 1], ["dotfiles", 1], ["bench", 1], ["llm-eval", 1], ["crawler", 1], ["sandbox", 1], ["harness", 1], ["mcp-server", 1], ["arena", 1], ["notes-wsl", 1]];
  for (const [dir, k] of wsl) for (let i = 0; i < k; i++) b.s({ cwd: `/home/mu/${dir}`, age: (9 + b.r() * 40) * DAY, pulse: b.r() > 0.15 });
  // 18 Windows sessions in no workspace: home directory and scattered folders
  for (let i = 0; i < 7; i++) b.s({ cwd: "C:/Users/mu", age: (10 + b.r() * 60) * DAY });
  const scattered = ["C:/Users/mu/Downloads/report", "C:/Users/mu/Desktop/tmp", "D:/games/mod", "C:/Users/mu/Documents/resume", "D:/photos", "C:/Users/mu/Documents/taxes"];
  scattered.forEach((cwd, i) => b.s({ cwd, age: (12 + i * 5) * DAY, lastError: i === 2 }));
  for (let i = 0; i < 4; i++) b.s({ cwd: "C:/Users/mu/Documents/sandbox", age: (15 + i * 3) * DAY });
  // 70 sub-agents, all finished
  const tops = Object.keys(b.done("").sessions.byId);
  for (let i = 0; i < 70; i++) b.sub(tops[(i * 13) % tops.length], false);
  return b.done("真实形状：7 个工作区、59 个主对话、70 个子代理、18 个 WSL 对话，只有 1 个 7 天内用过");
}

/** Lots happening: every tool family, people waiting, an error, finished work, sub-agents helping. */
function busy(now) {
  const b = builder(now, 22);
  const W = [
    b.ws("dsh_plugins", "C:/Users/mu/Documents/workspace/dsh_plugins", 40),
    b.ws("blog", "C:/Users/mu/Documents/blog", 60),
    b.ws("notes", "C:/Users/mu/Documents/notes", 55),
    b.ws("video", "D:/video/ep3", 30),
    b.ws("agent-village", "C:/Users/mu/Documents/workspace/agent-village", 20),
    b.ws("scripts", "C:/Users/mu/scripts", 50),
  ];
  const fams = ["edit", "edit", "edit", "read", "read", "search", "search", "run", "run", "run", "web", "web", "agent", "agent", "other", "think", "edit", "run", "search", "read"];
  const places = [W[0], W[0], W[0], W[0], W[1], W[1], W[2], W[3], W[3], W[4], W[4], W[4], null, null, W[5], W[5], null, W[0], W[1], W[2]];
  const wslDirs = ["/home/mu/ai-smash", "/home/mu/dungeon-lab", "/home/mu/tower-defense"];
  const agents = [];
  fams.forEach((family, i) => {
    const ws = places[i];
    const id = b.s({ ws, cwd: ws ? undefined : wslDirs[i % 3], age: (i * 3) * M, state: "working", family });
    if (family === "agent") agents.push(id);
  });
  for (const a of agents) { b.sub(a, true); b.sub(a, true); }
  b.s({ ws: W[0], age: 2 * M, state: "waiting", pending: { kind: "approval", toolName: "write_file", reason: "写入 src/scene/index.js" }, title: "修复登录超时" });
  b.s({ ws: W[3], age: 5 * M, state: "waiting", pending: { kind: "approval", toolName: "bash", reason: "运行 rm -rf dist && npm run build" } });
  b.s({ cwd: wslDirs[0], age: 9 * M, state: "waiting", pending: { kind: "question", toolName: null, reason: null } });
  b.s({ ws: W[1], age: 40 * M, state: "error", title: "排查 CI" });
  b.s({ ws: W[2], age: 20 * M, state: "done" });
  b.s({ ws: W[4], age: 50 * M, state: "done" });
  b.s({ cwd: wslDirs[1], age: 70 * M, state: "done" });
  for (let i = 0; i < 6; i++) b.s({ ws: W[i % W.length], age: (2 + i * 3) * H });
  for (let i = 0; i < 6; i++) b.s({ ws: W[(i + 2) % W.length], age: (1.5 + i * 0.8) * DAY });
  for (let i = 0; i < 12; i++) b.s({ ws: W[i % W.length], age: (10 + i * 4) * DAY });
  for (let i = 0; i < 4; i++) b.s({ cwd: wslDirs[i % 3], age: (12 + i) * DAY });
  return b.done("热闹：20 人在忙（6 种工具都有）、3 人等你、1 人出错、3 人完成未读、4 个子代理在帮忙");
}

/** Two people waiting on opposite sides: the camera turns to the more recent one, the other is on the back. */
function backside(now) {
  const b = builder(now, 33);
  const W = [];
  for (let i = 0; i < 10; i++) W.push(b.ws(`项目${i + 1}`, `C:/Users/mu/Documents/p${i + 1}`, 60 - i * 3));
  W.forEach((w, i) => { for (let k = 0; k < 2 + (i % 3); k++) b.s({ ws: w, age: (2 + i + k) * DAY }); });
  b.s({ ws: W[0], age: 1 * M, state: "waiting", pending: { kind: "approval", toolName: "bash", reason: "运行 npm test" }, title: "正面等你" });
  b.s({ ws: W[9], age: 30 * M, state: "waiting", pending: { kind: "approval", toolName: "write_file", reason: "写入 notes.md" }, title: "背面等你" });
  b.s({ ws: W[8], age: 20 * M, state: "error", title: "背面出错" });
  // pin the two waiting islands to the two poles of the slot layout
  const slotMemory = { "ws:w-项目1": 0, "ws:w-项目10": 31, "ws:w-项目9": 30 };
  return b.done("背面：正面一个等你；背面一个等你、一个出错", { slotMemory });
}

function empty(now) {
  return builder(now, 44).done("空：一个对话都没有");
}

/** 300 conversations, more cwd groups than islands allowed (folded into the raft). */
function huge(now) {
  const b = builder(now, 55);
  const W = [];
  for (let i = 0; i < 10; i++) W.push(b.ws(`ws-${i + 1}`, `C:/Users/mu/work/ws${i + 1}`, 200 - i * 10));
  const groups = [];
  for (let i = 0; i < 30; i++) groups.push(i % 2 ? `/home/mu/repo-${i}` : `D:/code/repo-${i}`);
  const states = [];
  for (let i = 0; i < 300; i++) {
    let state = "idle";
    if (i < 30) state = "working";
    else if (i < 35) state = "waiting";
    else if (i < 38) state = "error";
    else if (i < 48) state = "done";
    states.push(state);
  }
  const famList = ["edit", "read", "search", "run", "web", "agent", "other", "think"];
  states.forEach((state, i) => {
    const inWs = i % 2 === 0;
    const age = state !== "idle" ? (i % 50) * M : i < 90 ? (2 + (i % 20)) * H : i < 140 ? (1.2 + (i % 5)) * DAY : (8 + (i % 60)) * DAY;
    b.s({ ws: inWs ? W[i % W.length] : null, cwd: inWs ? undefined : groups[i % groups.length], age, state, family: famList[i % famList.length] });
  });
  return b.done("超多：300 个对话、10 个工作区、30 个目录分组（超过 23 座的并进木筏）");
}

/**
 * 500 conversations in the shape of the user's real DSH, about four times over (perf checks):
 * 15 workspaces of very different sizes, 24 WSL folders and a few scattered Windows ones,
 * 420 top-level conversations (most of them weeks old) and 80 sub-agents.
 */
function mass(now) {
  const b = builder(now, 88);
  const W = [];
  const sizes = [70, 48, 36, 30, 26, 22, 18, 15, 12, 10, 8, 6, 5, 4, 3];
  sizes.forEach((_, i) => W.push(b.ws(`proj-${i + 1}`, `C:/Users/mu/Documents/workspace/proj-${i + 1}`, 120 - i * 6)));
  const wsl = Array.from({ length: 24 }, (_, i) => `/home/mu/wsl-${i + 1}`);
  const fams = ["edit", "read", "search", "run", "web", "agent", "other", "think"];
  const tops = [];
  let k = 0;
  const stateOf = () => {
    const i = k++;
    return i < 36 ? "working" : i < 44 ? "waiting" : i < 49 ? "error" : i < 64 ? "done" : "idle";
  };
  const ageOf = (state, i) => (state !== "idle" ? (i % 50) * M : i % 7 === 0 ? (2 + (i % 20)) * H : i % 5 === 0 ? (1.2 + (i % 5)) * DAY : (8 + (i % 80)) * DAY);
  // round-robin over the workspaces so the active ones are spread out
  const pending = sizes.map((n) => n);
  for (let round = 0; pending.some((n) => n > 0); round++) {
    W.forEach((w, i) => {
      if (pending[i] <= 0) return;
      pending[i]--;
      const state = stateOf();
      tops.push(b.s({ ws: w, age: ageOf(state, k), state, family: fams[k % fams.length] }));
    });
  }
  while (tops.length < 400) {
    const state = stateOf();
    tops.push(b.s({ cwd: wsl[tops.length % wsl.length], age: ageOf(state, k), state, family: fams[k % fams.length] }));
  }
  const scattered = ["C:/Users/mu", "C:/Users/mu/Downloads/x", "D:/games/mod", "C:/Users/mu/Desktop/tmp"];
  for (let i = 0; tops.length < 420; i++) tops.push(b.s({ cwd: scattered[i % scattered.length], age: (10 + i) * DAY }));
  for (let i = 0; i < 80; i++) b.sub(tops[(i * 17) % tops.length], i < 12);
  return b.done("海量：500 个对话（420 主对话 + 80 子代理）、15 个工作区、24 个 WSL 目录");
}

/**
 * A conversation that just started five sub-agents (the user's report 2026-11-25: the planet went
 * blank when DeepSeek spawned sub-agents in the small "test" workspace).
 */
function swarm(now) {
  const b = builder(now, 66);
  const test = b.ws("test", "C:/Users/mu/Documents/workspace/test", 30);
  const other = b.ws("subagent-test", "C:/Users/mu/Documents/workspace/subagent-test", 20);
  b.s({ ws: other, age: 3 * DAY });
  b.s({ ws: test, age: 17 * DAY, title: "Activity observer acceptance" });
  const parent = b.s({ ws: test, age: 0.5 * M, state: "working", family: "agent", title: "在 test 目录创建 planet-m" });
  const kids = [];
  for (let i = 0; i < 5; i++) kids.push(b.sub(parent, true));
  const out = b.done("子代理：test 里一个对话刚开了 5 个子代理");
  // (as DSH lists a sub-agent that has just started: from the parent's subagentCatalog, before its own
  // summary exists — no cwd, no title, updatedAt 0, not in ids; dsh-api-session-controller projectList)
  const titles = ["星球建筑风格调研", "海岸线与地形生成", "小人动作与寻路", "昼夜光影调优", "性能指标整理"];
  kids.forEach((id, i) => {
    const row = out.sessions.byId[id];
    out.sessions.byId[id] = { id, displayTitle: titles[i], parentId: row.parentId, origin: "subagent", running: true, blank: false, updatedAt: 0, retainedBy: {} };
  });
  // two of them ask for approval (writing their articles), one has finished unread
  const ask = (id, reason) => ({ running: true, completionUnread: false, pending: { kind: "approval", toolName: "write_file", reason } });
  out.status[kids[0]] = ask(kids[0], "写入 style-notes.md");
  out.status[kids[1]] = ask(kids[1], "写入 coast-plan.md");
  out.status[kids[4]] = { running: false, completionUnread: true };
  out.sessions.byId[kids[4]].running = false;
  return out;
}

/** Two bridged sibling islands with active sub-agent (steel bowl), home-resting sub-agent, and 5 free agents («大肥鱼»). */
function freeagents(now) {
  const b = builder(now, 77);
  const main = b.ws("dsh-planet", "C:/Users/mu/Documents/workspace/dsh_plugins/dsh-planet", 40);
  const sib = b.ws("agent-village", "C:/Users/mu/Documents/workspace/dsh_plugins/agent-village", 30);
  // main island: an active master with a working sub-agent, plus an idle master with recent + old sub-agents
  const activeMaster = b.s({ ws: main, age: 1 * M, state: "working", family: "edit", title: "开发自由人漫游" });
  b.sub(activeMaster, true, { age: 0.5 * M, createdAge: 5 * M, title: "打磨不锈钢碗模型" });
  const idleMaster = b.s({ ws: main, age: 12 * M, state: "idle", title: "重构子代理状态机" });
  b.sub(idleMaster, false, { age: 10 * M, createdAge: 20 * M, title: "刚收工的子代理" });
  const freeAges = [180, 140, 110, 75, 45];
  const freeTitles = ["排查历史日志", "整理测试夹具", "扫描代码结构", "检查样式变量", "核对构建产物"];
  freeAges.forEach((m, i) => b.sub(idleMaster, false, { age: m * M, createdAge: (m + 10) * M, title: freeTitles[i] }));
  // extra residents on main so the island has level/houses/leisure spots
  for (let i = 0; i < 6; i++) b.s({ ws: main, age: (10 + i * 3) * DAY });
  // sibling island in the same parent folder (connected by a bridge!)
  b.s({ ws: sib, age: 4 * H, title: "村口巡逻" });
  for (let i = 0; i < 5; i++) b.s({ ws: sib, age: (9 + i * 2) * DAY });
  return b.done("自由人：两座带桥的兄弟岛，1 个在干活子代理、1 个刚闲下子代理、5 条大肥鱼在逛");
}

/** Clean public showcase data (no real paths or project names): mix of crowded big cities, mid islands and quiet small camps. */
function showcase(now) {
  const b = builder(now, 99);
  const web = b.ws("web-studio", "C:/Projects/web-studio", 90);
  const neon = b.ws("neon-core", "C:/Projects/neon-core", 80);
  const game = b.ws("pixel-world", "C:/Projects/pixel-world", 70);
  const api = b.ws("cloud-api", "C:/Projects/cloud-api", 60);
  const kit = b.ws("design-kit", "C:/Projects/design-kit", 50);
  const cli = b.ws("cli-tools", "C:/Projects/cli-tools", 25);
  const tiny = b.ws("tiny-notes", "C:/Projects/tiny-notes", 10);

  // Big crowded city: web-studio (lots of active residents, sub-agents, waiting, done)
  const webFams = ["edit", "edit", "run", "read", "search", "web", "agent", "edit", "run", "think"];
  const webAgents = [];
  webFams.forEach((family, i) => {
    const id = b.s({ ws: web, age: (i + 1) * 2 * M, state: "working", family });
    if (family === "agent") webAgents.push(id);
  });
  for (const a of webAgents) { b.sub(a, true, { title: "审查样式重构" }); b.sub(a, true, { title: "补充组件测试" }); }
  b.s({ ws: web, age: 1 * M, state: "waiting", pending: { kind: "approval", toolName: "write_file", reason: "写入 src/components/Header.tsx" }, title: "升级导航栏样式" });
  b.s({ ws: web, age: 14 * M, state: "done", title: "优化首屏资源加载" });
  for (let i = 0; i < 4; i++) b.s({ ws: web, age: (2 + i * 2) * H });
  for (let i = 0; i < 12; i++) b.s({ ws: web, age: (8 + i * 3) * DAY });

  // Big cyberpunk city: neon-core
  const neonFams = ["run", "edit", "search", "web", "read", "agent"];
  neonFams.forEach((family, i) => {
    const id = b.s({ ws: neon, age: (i + 2) * 3 * M, state: "working", family });
    if (family === "agent") b.sub(id, true, { title: "压测网关吞吐" });
  });
  b.s({ ws: neon, age: 4 * M, state: "waiting", pending: { kind: "approval", toolName: "bash", reason: "运行 npm run test:e2e" }, title: "验证实时推送服务" });
  b.s({ ws: neon, age: 25 * M, state: "done", title: "完善限流策略" });
  for (let i = 0; i < 3; i++) b.s({ ws: neon, age: (3 + i * 3) * H });
  for (let i = 0; i < 10; i++) b.s({ ws: neon, age: (9 + i * 3) * DAY });

  // Medium-large medieval / storybook island: pixel-world
  ["edit", "read", "run", "other"].forEach((family, i) => b.s({ ws: game, age: (i + 3) * 4 * M, state: "working", family }));
  b.s({ ws: game, age: 30 * M, state: "done", title: "调整角色寻路权重" });
  for (let i = 0; i < 3; i++) b.s({ ws: game, age: (4 + i * 2) * H });
  for (let i = 0; i < 7; i++) b.s({ ws: game, age: (10 + i * 4) * DAY });

  // Medium island: cloud-api
  ["run", "search", "edit"].forEach((family, i) => b.s({ ws: api, age: (i + 4) * 5 * M, state: "working", family }));
  b.s({ ws: api, age: 8 * M, state: "waiting", pending: { kind: "question", toolName: null, reason: null }, title: "确认缓存过期时间" });
  b.s({ ws: api, age: 35 * M, state: "error", title: "排查集成测试超时" });
  for (let i = 0; i < 5; i++) b.s({ ws: api, age: (12 + i * 3) * DAY });

  // Medium island: design-kit
  ["edit", "read"].forEach((family, i) => b.s({ ws: kit, age: (i + 5) * 6 * M, state: "working", family }));
  b.s({ ws: kit, age: 45 * M, state: "done", title: "统一图标描边宽度" });
  for (let i = 0; i < 5; i++) b.s({ ws: kit, age: (10 + i * 2) * DAY });

  // WSL auto island: shader-lab
  b.s({ cwd: "/home/dev/shader-lab", age: 6 * M, state: "working", family: "run", title: "编译着色器测试" });
  b.s({ cwd: "/home/dev/shader-lab", age: 3 * H, title: "整理光照参数" });
  for (let i = 0; i < 3; i++) b.s({ cwd: "/home/dev/shader-lab", age: (11 + i * 4) * DAY });

  // Small quiet island: cli-tools (just 3 conversations)
  b.s({ ws: cli, age: 2 * H, title: "补充命令行帮助" });
  b.s({ ws: cli, age: 5 * H, title: "清理过期依赖" });
  b.s({ ws: cli, age: 2 * DAY, title: "配置发布脚本" });

  // Tiny quiet camp island: tiny-notes (only 2 conversations, very low turns -> Lv.1-2)
  const t1 = b.s({ ws: tiny, age: 1.5 * H, title: "整理读书摘录", pulse: false });
  const t2 = b.s({ ws: tiny, age: 4 * H, title: "写周末待办清单", pulse: false });
  const out = b.done("展示：大岛密集、中岛多彩、小岛宁静（全模拟项目名）");
  // Keep tiny-notes & cli-tools genuinely small (few turns) and web-studio/neon-core large (high level)
  for (const id of [t1, t2]) {
    out.sessions.projectionsBySession[id] = {
      state: "ready",
      values: { dshPlanet: { v: 1, running: false, turn: 3, openTools: [], openApprovals: 0, live: null, lastEnd: { turn: 3, kind: "completed", seq: 10 }, turns: [], totals: { turns: 3, tools: { edit: 2, read: 2 }, files: 2, outTokens: 1200, firstSeq: 1, lastSeq: 10 } } },
    };
  }
  return out;
}

const MAKERS = { real, busy, backside, empty, huge, swarm, freeagents, mass, showcase };

export function makePreset(name, now = Date.now()) {
  const make = MAKERS[name] ?? MAKERS.busy;
  return make(now);
}

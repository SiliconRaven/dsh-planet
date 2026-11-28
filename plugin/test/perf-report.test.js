// tools/perf/report.mjs: the markdown report survives partial runs and names the problems it sees.
import test from "node:test";
import assert from "node:assert/strict";
import { toMarkdown, compareMarkdown, allScenarios } from "../tools/perf/report.mjs";

// (fps here is what the machine can draw: the synchronous bench takes 1000 / fps ms)
const sc = (name, fps, extra = {}) => ({
  name,
  frames: { n: 300, fps, p50: 16.7, p95: 1000 / fps, p99: 20, max: 30, over25: fps < 50 ? 20 : 0, over50: 0, stalled: false },
  engine: { fps, cpuMs: 3, gpuMs: 4, quality: "full", qualityAuto: true, calls: 80, triangles: 900000 },
  main: { busyPct: 30 }, cpu: { renderer: 40, GPU: 30 }, bench: { avgMs: 1000 / fps }, settle: { worstGap: 20 },
  ...extra,
});

const full = {
  at: "2026-11-28T12:00:00Z",
  machine: { cpu: "Test CPU", threads: 8, memoryGB: 16, os: "win32 10", gpus: [{ name: "Intel Iris Xe", driver: "31" }], onBattery: true, powerMode: { ac: "平衡", dc: "最佳能效" } },
  lab: {
    browser: "Edg/1", presets: [{ preset: "busy", loadMs: 5000, ready: { islands: 9, people: 44 }, viewport: [1200, 800], dpr: 1.5,
      scenarios: [sc("lab-busy-overview", 60), sc("lab-busy-island", 31, { settle: { worstGap: 15000 }, engine: { fps: 31, cpuMs: 9, quality: "dpr-1", qualityAuto: true } })] }],
    sweep: [0, 1, 2, 3, 4].map((level) => ({ level, ...sc(`lab-quality-${level}`, [30, 38, 45, 58, 60][level]) })),
  },
  dsh: {
    build: "x", ready: { islands: 10, people: 27 }, openMs: 1200, meta: { viewport: [1279, 820], dpr: 2 }, powerModeBefore: "auto",
    scenarios: [sc("dsh-idle-overview", 60), sc("dsh-idle-tour", 60, { hidden: true })],
    agents: { requested: 3, started: 3, startMs: 800, lines: 200, doneMs: 90000, finalStates: ["done", "done", "done"], project: "C:/x",
      scenarios: [sc("dsh-agents-overview", 52, { main: { busyPct: 70 } }), sc("dsh-agents-chat", 45)] },
  },
};

test("perf report: findings name slow views, stalls, the quality level that holds, battery and hidden windows", () => {
  const md = toMarkdown(full);
  assert.match(md, /30–55 帧的镜头：busy · 岛屿近景 31，agent 干活中 · 全景 52，agent 干活中 · 开着对话窗 45。/);
  assert.doesNotMatch(md, /画不到 30 帧/);
  assert.match(md, /换镜头时整个页面卡住：busy · 岛屿近景 15 s/);
  assert.match(md, /自动画质降档了：busy · 岛屿近景 → dpr-1/);
  assert.match(md, /要降到「dpr-1」才够 55 帧（能跑到 58 帧/);
  assert.match(md, /空闲时能跑到 60 帧，3 个 agent 干活时 52 帧（主线程忙 30% → 70%）/);
  assert.match(md, /没把省电模式设成「流畅」（旧版脚本）/);
  assert.doesNotMatch(toMarkdown({ ...full, lab: { ...full.lab, powerSmooth: true } }), /旧版脚本/);
  assert.match(md, /在用电池/);
  assert.match(md, /1 个场景测的时候窗口不可见/);
  assert.match(md, /agent 干活中 · 开着对话窗/);
  assert.equal(allScenarios(full).length, 11);
});

test("perf report: what the machine can draw, not the page's refresh rate (a 240 Hz screen idles at 240)", () => {
  // the page ticked at 235 fps, the planet drew 22 (idle), the GPU can do 21: the finding says 21
  const weak = { machine: {}, lab: { powerSmooth: true, presets: [{ preset: "mass", scenarios: [
    sc("lab-mass-island", 21, { frames: { n: 900, fps: 235, p95: 42, over25: 30, over50: 3, stalled: false }, engine: { fps: 22, gpuMs: 39.6, quality: "lean", qualityAuto: true } }),
  ] }], sweep: [] } };
  const md = toMarkdown(weak);
  assert.match(md, /画不到 30 帧的镜头（按同步渲染算）：mass · 岛屿近景 21/);
  assert.match(md, /\| mass · 岛屿近景 \| 22 \| \*\*21\*\* \| 39\.6 ms/);
  assert.doesNotMatch(md, /235/);
});

test("perf report: a run that skipped or failed a part still renders", () => {
  const md = toMarkdown({ at: "t", machine: { gpus: [] }, lab: { skipped: "no browser" }, dsh: { skipped: "dsh-planet is not loaded in DSH", scenarios: [] }, notes: ["中止: boom"] });
  assert.match(md, /跳过：no browser/);
  assert.match(md, /跳过：dsh-planet is not loaded in DSH/);
  assert.match(md, /中止: boom/);
  assert.match(toMarkdown({ machine: {} }), /没有可用的数据/);
  const row = toMarkdown({ machine: {}, dsh: { scenarios: [{ name: "dsh-idle-island", error: "page gone" }, { name: "dsh-idle-person", skipped: "nothing" }] } });
  assert.match(row, /出错：page gone/);
  assert.match(row, /跳过：nothing/);
});

test("perf compare: one row per scenario of either run", () => {
  const other = { ...full, machine: { ...full.machine, gpus: [{ name: "Radeon 8060S" }] }, dsh: null };
  const md = compareMarkdown(full, other);
  assert.match(md, /A：Intel Iris Xe/);
  assert.match(md, /B：Radeon 8060S/);
  assert.equal(md.split("\n").filter((l) => l.startsWith("| busy · 岛屿近景")).length, 1);
  assert.match(md, /\| 空闲 · 全景 \| 60 \| – \|/);
  assert.match(md, /\| busy · 岛屿近景 \| 31 \| 31 \|/);
});

test("perf report: the breakdown, a page that stopped answering, a run stopped halfway", () => {
  const r = {
    partial: true, machine: {},
    lab: { powerSmooth: true, presets: [], sweep: [], breakdown: { level: "low", rows: [
      { name: "base", gpuMs: 17.6, benchMs: 23 }, { name: "no-sea", gpuMs: 16.9, benchMs: 22 },
      { name: "no-msaa", gpuMs: 11.2, benchMs: 16 }, { name: "half-res", gpuMs: 9.1, benchMs: 14 }, { name: "no-sky", error: "page gone" },
    ] } },
    dsh: { scenarios: [], agents: { requested: 3, started: 3, startMs: 100, lines: 300, doneMs: 150000, stillWorking: 2, finalStates: ["working", "working", "done"], project: "~/x",
      responsiveness: { samples: 120, maxMs: 65000, over1s: 4, over5s: 1, worst: [{ at: "14:10:05", ms: 65000 }] }, profile: "dsh-agents.cpuprofile", unanswered: 3, scenarios: [] } },
  };
  const md = toMarkdown(r);
  assert.match(md, /这次没跑完/);
  assert.match(md, /省得最多的是：半分辨率 −8\.5 ms，关掉 MSAA 抗锯齿 −6\.4 ms。/);
  assert.match(md, /\| 不画海 \| 16\.9 ms \| 0\.7 ms \| 22 ms \|/);
  assert.match(md, /\| 不画天空 \| 出错：page gone/);
  assert.match(md, /DSH 页面最长 65 秒没响应（超过 1 秒 4 次，超过 5 秒 1 次）；那段时间主线程在做什么记在 dsh-agents\.cpuprofile/);
  assert.match(md, /还有 2 个在干活，归档时停掉了/);
  assert.match(md, /查询对话状态时 3 次 20 秒没回/);
});

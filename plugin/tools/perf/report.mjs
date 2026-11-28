// report.json → report.md (Chinese, for people), and two reports side by side.

const n = (x, d = 1) => (Number.isFinite(x) ? (Math.round(x * 10 ** d) / 10 ** d).toString() : "–");
const k = (x) => (Number.isFinite(x) ? (x >= 1e6 ? `${n(x / 1e6)}M` : x >= 1e3 ? `${n(x / 1e3, 0)}k` : `${x}`) : "–");

const VIEW_NAMES = { overview: "全景", island: "岛屿近景", person: "跟着一个人", night: "夜景", tour: "镜头一直转" };
const POWER_NAMES = { auto: "自动", smooth: "流畅", saver: "省电" };
const PARTS = { base: "基准（什么都不拿掉）", "no-sea": "不画海", "no-sky": "不画天空", "no-people": "不画小人", "no-outlines": "不画描边（小人的）", "no-trees": "不画树叶卡片", "no-shadows": "不画阴影", "half-res": "半分辨率", "no-msaa": "关掉 MSAA 抗锯齿" };
const QUALITY_NAMES = ["full（满画质）", "no-bloom（关泛光）", "dpr-1.5", "dpr-1", "lean（邻岛粗）", "lite（简化地面）", "low（最省）"];

function label(name) {
  let m = name.match(/^lab-([a-z]+)-([a-z]+)$/);
  if (m && m[1] !== "quality") return `${m[1]} · ${VIEW_NAMES[m[2]] ?? m[2]}`;
  m = name.match(/^lab-quality-(\d)$/);
  if (m) return QUALITY_NAMES[m[1]] ?? name;
  m = name.match(/^dsh-([a-z]+)-([a-z]+)$/);
  if (m) {
    const when = { idle: "空闲", agents: "agent 干活中", after: "干完后" }[m[1]] ?? m[1];
    const what = { chat: "开着对话窗", ...VIEW_NAMES }[m[2]] ?? m[2];
    return m[2] === "island" && m[1] === "agents" ? `${when} · 它们的岛` : `${when} · ${what}`;
  }
  return name;
}

// (columns: what the planet really drew, what this machine can draw, then how smooth the page itself was)
const HEAD = "| 场景 | 实际帧率 | 能跑到 | GPU | 引擎 CPU | 画质 | 页面 p95 | 慢帧(>25ms) | 卡顿(>50ms) | 进入时卡 | 调用 / 三角形 | 主线程忙 | 渲染 / GPU 进程 CPU |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n";

/** Frames per second this machine can draw in this view: 1000 / the synchronous bench (refresh rate and 省电 do not limit it). */
export const capOf = (s) => (s?.bench?.avgMs > 0 ? 1000 / s.bench.avgMs : null);

function row(s) {
  if (s.skipped) return `| ${label(s.name)} | 跳过：${s.skipped} ||||||||||||\n`;
  if (s.error) return `| ${label(s.name)} | 出错：${s.error} ||||||||||||\n`;
  const f = s.frames ?? {}, e = s.engine ?? {}, m = s.main ?? {}, c = s.cpu ?? {};
  const bad = s.hidden ? " ⚠窗口不可见" : f.stalled ? " ⚠几乎没画" : "";
  return `| ${label(s.name)}${bad} | ${n(e.fps, 0)} | **${n(capOf(s), 0)}** | ${e.gpuMs == null ? "–" : `${n(e.gpuMs, 2)} ms`} | ${n(e.cpuMs, 2)} ms | ${e.quality ?? "–"} | ${n(f.p95)} ms | ${n(f.over25)}% | ${f.over50 ?? "–"} | ${s.settle?.worstGap >= 200 ? `${n(s.settle.worstGap / 1000, 1)} s` : "–"} | ${k(s.bench?.calls ?? e.calls)} / ${k(s.bench?.triangles ?? e.triangles)} | ${n(m.busyPct, 0)}% | ${n(c.renderer, 0)}% / ${n(c.GPU, 0)}% |\n`;
}

export function allScenarios(r) {
  return [
    ...(r.lab?.presets ?? []).flatMap((p) => p.scenarios),
    ...(r.lab?.sweep ?? []),
    ...(r.dsh?.scenarios ?? []),
    ...(r.dsh?.agents?.scenarios ?? []),
  ];
}

function findings(r) {
  const out = [];
  const valid = allScenarios(r).filter((s) => s.frames && !s.hidden && !s.frames.stalled);
  const views = valid.filter((s) => !/^lab-quality-/.test(s.name) && capOf(s) != null);
  const list = (xs) => xs.map((s) => `${label(s.name)} ${n(capOf(s), 0)}`).join("，");
  const under30 = views.filter((s) => capOf(s) < 30), under55 = views.filter((s) => capOf(s) >= 30 && capOf(s) < 55);
  if (under30.length) out.push(`这台机器画不到 30 帧的镜头（按同步渲染算）：${list(under30)}。`);
  if (under55.length) out.push(`30–55 帧的镜头：${list(under55)}。`);
  if (views.length && !under30.length && !under55.length) out.push(`所有镜头都能画到 55 帧以上（按同步渲染算，最低 ${n(Math.min(...views.map(capOf)), 0)}）。`);
  const hitch = valid.filter((s) => s.frames.over50 >= 3);
  if (hitch.length) out.push(`页面明显一卡一卡（一个窗口里 ≥3 次超过 50 ms）的场景：${hitch.map((s) => `${label(s.name)} ×${s.frames.over50}`).join("，")}。`);
  const stalls = allScenarios(r).filter((s) => s.settle?.worstGap >= 1000);
  if (stalls.length) out.push(`换镜头时整个页面卡住：${stalls.map((s) => `${label(s.name)} ${n(s.settle.worstGap / 1000)} s`).join("，")}。实验台用的是全新的浏览器配置，第一次进某种画面时显卡要现编着色器，之后有缓存就不卡了；真实 DSH 第一次用、或更新插件后第一次也会这样。`);
  const auto = valid.filter((s) => !/^lab-quality-/.test(s.name) && s.engine?.qualityAuto !== false && s.engine?.quality && s.engine.quality !== "full");
  if (auto.length) out.push(`自动画质降档了：${auto.map((s) => `${label(s.name)} → ${s.engine.quality}`).join("，")}。`);
  const sweep = (r.lab?.sweep ?? []).filter((s) => s.frames && !s.hidden && capOf(s) != null);
  if (sweep.length) {
    const good = sweep.find((s) => capOf(s) >= 55);
    const how = good && `（能跑到 ${n(capOf(good), 0)} 帧，同步渲染 ${n(good.bench.avgMs, 2)} ms）`;
    out.push(!good ? `画质档位：busy 岛屿近景连最省的一档也只能画到 ${n(Math.max(...sweep.map(capOf)), 0)} 帧。`
      : good.level === 0 ? `画质档位：busy 岛屿近景满画质就够 55 帧${how}。` : `画质档位：busy 岛屿近景要降到「${QUALITY_NAMES[good.level]}」才够 55 帧${how}。`);
  }
  const parts = r.lab?.breakdown?.rows ?? [];
  const base = parts.find((x) => x.name === "base")?.gpuMs;
  if (Number.isFinite(base)) {
    const saved = parts.filter((x) => x.name !== "base" && Number.isFinite(x.gpuMs)).map((x) => ({ x, d: base - x.gpuMs })).filter((y) => y.d > base * 0.08).sort((a, b) => b.d - a.d);
    if (saved.length) out.push(`最低一档的岛屿近景（GPU ${n(base, 1)} ms），省得最多的是：${saved.map((y) => `${PARTS[y.x.name] ?? y.x.name} −${n(y.d, 1)} ms`).join("，")}。`);
  }
  const resp = r.dsh?.agents?.responsiveness;
  if (resp?.maxMs > 1000) out.push(`agent 干活时 DSH 页面最长 ${n(resp.maxMs / 1000, 1)} 秒没响应（超过 1 秒 ${resp.over1s} 次，超过 5 秒 ${resp.over5s} 次）${r.dsh.agents.profile ? `；那段时间主线程在做什么记在 ${r.dsh.agents.profile}` : ""}。`);
  const idle = r.dsh?.scenarios?.find((s) => s.name === "dsh-idle-overview");
  const busy = r.dsh?.agents?.scenarios?.find((s) => s.name === "dsh-agents-overview");
  if (idle?.frames && busy?.frames) out.push(`真实 DSH 全景：空闲时能跑到 ${n(capOf(idle), 0)} 帧，${r.dsh.agents.started} 个 agent 干活时 ${n(capOf(busy), 0)} 帧（主线程忙 ${n(idle.main?.busyPct, 0)}% → ${n(busy.main?.busyPct, 0)}%）。`);
  const chat = r.dsh?.agents?.scenarios?.find((s) => s.name === "dsh-agents-chat");
  if (chat?.frames) out.push(`开着一个正在输出的对话窗：能跑到 ${n(capOf(chat), 0)} 帧，页面 p95 ${n(chat.frames.p95)} ms（慢帧 ${n(chat.frames.over25)}%）。`);
  if (/能效/.test(r.machine?.powerMode?.[r.machine?.onBattery ? "dc" : "ac"] ?? "")) out.push("Windows 电源模式是「最佳能效」：CPU 和显卡会被压着跑，想看这台机器的上限，改成「平衡」或「最佳性能」再测一次。");
  if (r.machine?.onBattery) out.push("测试时在用电池：系统可能降频，插电再测一次更准。");
  const hidden = allScenarios(r).filter((s) => s.hidden);
  if (hidden.length) out.push(`${hidden.length} 个场景测的时候窗口不可见（被挡住或最小化），那几行不算数。`);
  if (r.lab?.presets?.length && !r.lab.powerSmooth) out.push("这份报告的实验台没把省电模式设成「流畅」（旧版脚本）：窗口不在前台时镜头移动最多画 30 帧，「实际帧率」会偏低；「能跑到」不受影响。");
  return out;
}

export function toMarkdown(r) {
  const m = r.machine ?? {};
  let s = `# dsh-planet 性能测试\n\n${r.at}${r.quick ? "（--quick）" : ""}\n\n${r.partial ? "> 这次没跑完：下面是停下之前测到的。\n\n" : ""}`;
  s += `## 机器\n\n- CPU：${m.cpu}（${m.threads} 线程），内存 ${m.memoryGB} GB，${m.os}\n`;
  for (const g of m.gpus ?? []) s += `- 显卡：${g.name}，驱动 ${g.driver ?? "?"}${g.driverDate ? `（${String(g.driverDate).slice(0, 10)}）` : ""}${g.w ? `，屏幕 ${g.w}×${g.h} ${g.hz ?? "?"} Hz` : ""}\n`;
  s += `- 电源：${m.onBattery ? "用电池" : "插电"}${m.battery?.charge != null ? `（电量 ${m.battery.charge}%）` : ""}${m.powerMode?.ac || m.powerMode?.dc ? `，Windows 电源模式 插电「${m.powerMode.ac ?? "?"}」/ 电池「${m.powerMode.dc ?? "?"}」` : ""}${m.powerPlan ? `，电源计划 ${m.powerPlan}` : ""}\n`;
  const angle = r.dsh?.gpu?.angle ?? r.lab?.gpu?.angle;
  if (angle) s += `- 浏览器里用的 GPU：${angle}\n`;
  s += `\n## 结论\n\n${findings(r).map((x) => `- ${x}`).join("\n") || "- （没有可用的数据）"}\n`;
  s += `\n「实际帧率」是星球每秒真正画了几帧：什么都不动时它故意只画 20 帧左右，镜头在动或近处有人走动时才全速画。「能跑到」= 1000 ÷ 同步渲染（连画 60 帧、每帧等显卡画完的平均用时），不受屏幕刷新率和省电限制，最适合比较两台机器。「GPU」是显卡每帧用时（浏览器给计时器时才有），「引擎 CPU」是每帧 JS 用时（中位数）。「页面 p95」「慢帧」「卡顿」看页面本身刷新得匀不匀，「进入时卡」是换到这个镜头后最长的一次停顿。主线程忙、进程 CPU 按一个核算百分比。\n`;

  if (r.lab) {
    s += `\n## 1. 实验台（模拟数据，每台机器一样）\n\n`;
    if (r.lab.skipped || r.lab.error) s += `${r.lab.skipped ? `跳过：${r.lab.skipped}` : `出错：${r.lab.error}`}\n`;
    if (r.lab.browser) s += `${r.lab.browser}\n`;
    for (const p of r.lab.presets ?? []) {
      s += `\n### ${p.preset}：${p.ready?.islands ?? "?"} 岛、${p.ready?.people ?? "?"} 人，载入到建完 ${n(p.loadMs / 1000)} s，窗口 ${p.viewport?.join("×") ?? "?"} @${p.dpr ?? "?"}x\n\n${HEAD}`;
      for (const x of p.scenarios) s += row(x);
    }
    if (r.lab.sweep?.length) {
      s += `\n### 画质档位（busy · 岛屿近景，每档强制）\n\n${HEAD}`;
      for (const x of r.lab.sweep) s += row(x);
    }
    const bd = r.lab.breakdown;
    if (bd?.rows?.length) {
      const b0 = bd.rows.find((x) => x.name === "base")?.gpuMs;
      s += `\n### 拆解（busy · 岛屿近景，${bd.level} 档，一次拿掉一样）\n\n| 拿掉 | GPU | 比基准少 | 同步渲染 |\n|---|---|---|---|\n`;
      for (const x of bd.rows) s += x.error ? `| ${PARTS[x.name] ?? x.name} | 出错：${x.error} |||\n` : `| ${PARTS[x.name] ?? x.name} | ${n(x.gpuMs, 2)} ms | ${x.name === "base" || !Number.isFinite(b0) || !Number.isFinite(x.gpuMs) ? "–" : `${n(b0 - x.gpuMs, 2)} ms`} | ${n(x.benchMs, 2)} ms |\n`;
      if (bd.skipped || bd.error) s += `\n${bd.skipped ? `跳过：${bd.skipped}` : `出错：${bd.error}`}\n`;
    }
    if (r.lab.errors?.length || r.lab.pageErrors?.length) s += `\n页面错误：\n${[...(r.lab.errors ?? []), ...(r.lab.pageErrors ?? [])].map((e) => `- \`${e}\``).join("\n")}\n`;
  }
  if (r.dsh) {
    const d = r.dsh;
    s += `\n## 2. 真实 DSH\n\n`;
    if (d.skipped) s += `跳过：${d.skipped}\n`;
    if (d.error) s += `出错：${d.error}\n`;
    if (d.ready) s += `${d.electron ? `${d.electron}，` : ""}星球插件 ${d.build ?? "?"}。${d.ready.islands} 岛、${d.ready.people} 人，打开星球到建完 ${n(d.openMs / 1000)} s，窗口 ${d.meta?.viewport?.join("×")} @${d.meta?.dpr}x。测试时省电模式临时设成「流畅」（原来是「${POWER_NAMES[d.powerModeBefore] ?? d.powerModeBefore ?? "?"}」，测完已改回）。\n\n`;
    if (d.scenarios?.length || d.agents?.scenarios?.length) {
      s += HEAD;
      for (const x of d.scenarios ?? []) s += row(x);
      for (const x of d.agents?.scenarios ?? []) s += row(x);
    }
    const a = d.agents;
    if (a) {
      s += `\nagent：开了 ${a.requested} 个对话（测试项目 \`${a.project}\`），${a.started} 个在 ${n(a.startMs / 1000)} s 内开始干活，各照抄 ${a.lines} 行；${a.doneMs ? `${n(a.doneMs / 1000, 0)} s 后${a.stillWorking ? `还有 ${a.stillWorking} 个在干活，归档时停掉了` : `都结束了（${(a.finalStates ?? []).join(" ")}）`}` : ""}${a.note ? `。${a.note}` : ""}。测完已归档。\n`;
      const rp = a.responsiveness;
      if (rp) s += `\nDSH 页面响应（每秒问一次）：${rp.samples} 次，最长 ${n(rp.maxMs / 1000, 1)} 秒，超过 1 秒 ${rp.over1s} 次${rp.worst?.length ? `（最长的几次：${rp.worst.map((w) => `${w.at} ${n(w.ms / 1000, 1)} s`).join("，")}）` : ""}${a.unanswered ? `；查询对话状态时 ${a.unanswered} 次 20 秒没回` : ""}。\n`;
    }
    if (d.notes?.length) s += `\n${d.notes.map((x) => `- ${x}`).join("\n")}\n`;
    if (d.errors?.length || d.pageErrors?.length) s += `\n页面错误：\n${[...(d.errors ?? []), ...(d.pageErrors ?? [])].map((e) => `- \`${e}\``).join("\n")}\n`;
  }
  if (r.notes?.length) s += `\n## 备注\n\n${r.notes.map((x) => `- ${x}`).join("\n")}\n`;
  return s;
}

export function compareMarkdown(a, b) {
  const name = (r) => `${(r.machine?.gpus ?? []).map((g) => g.name).join("/") || "?"}`;
  let s = `# 对比\n\n- A：${name(a)} · ${a.machine?.cpu} · ${a.at}\n- B：${name(b)} · ${b.machine?.cpu} · ${b.at}\n\n`;
  s += "| 场景 | 能跑到 A | 能跑到 B | GPU A | GPU B | 同步渲染 A | 同步渲染 B | 页面 p95 A | 页面 p95 B | 画质 A | 画质 B |\n|---|---|---|---|---|---|---|---|---|---|---|\n";
  const bs = new Map(allScenarios(b).map((x) => [x.name, x]));
  const seen = new Set();
  for (const x of [...allScenarios(a), ...allScenarios(b)]) {
    if (seen.has(x.name)) continue;
    seen.add(x.name);
    const ax = allScenarios(a).find((y) => y.name === x.name) ?? {}, bx = bs.get(x.name) ?? {};
    s += `| ${label(x.name)} | ${n(capOf(ax), 0)} | ${n(capOf(bx), 0)} | ${n(ax.engine?.gpuMs, 2)} | ${n(bx.engine?.gpuMs, 2)} | ${n(ax.bench?.avgMs, 2)} | ${n(bx.bench?.avgMs, 2)} | ${n(ax.frames?.p95)} | ${n(bx.frames?.p95)} | ${ax.engine?.quality ?? "–"} | ${bx.engine?.quality ?? "–"} |\n`;
  }
  return s;
}

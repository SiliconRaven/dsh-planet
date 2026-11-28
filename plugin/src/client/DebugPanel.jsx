// Debug panel (Alt+D): engine stats, bench, model stats, BUILD ids. While it is open the runtime
// also POSTs reports and polls the command file (see runtime.js startDebugLoops).
import React, { useEffect, useState } from "react";
import { CLIENT_BUILD } from "./runtime.js";
import { Btn, Icon } from "./ui.jsx";

function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function fmt(v) {
  if (v == null) return "—";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === "boolean") return v ? "是" : "否";
  if (Array.isArray(v)) return v.map(fmt).join("×");
  if (typeof v === "object") return Object.entries(v).map(([k, x]) => `${k} ${fmt(x)}`).join(" · ");
  return String(v);
}
const since = (at) => (at ? `${Math.max(0, Math.round((Date.now() - at) / 1000))} 秒前` : "—");

function Row({ k, children, bad }) {
  return (
    <div className={`dpl-dbg-row${bad ? " bad" : ""}`}>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function DebugPanel({ rt, world, size, compact }) {
  useTick(500);
  const d = rt.debug;
  const c = rt.chunk;
  const st = rt.call("stats");
  const s = world.stats;
  const lastAnswer = d.answers[d.answers.length - 1];
  const lastErr = d.errors[d.errors.length - 1];
  return (
    <section className="dpl-card dpl-debug" aria-label="调试面板">
      <div className="dpl-debug-h">
        <b>调试</b>
        <span className="dpl-muted">Alt+D 关闭 · 打开时每 3 秒上报、读命令文件</span>
        <button type="button" className="dpl-icon-btn" aria-label="关闭调试面板" onClick={() => rt.setDebug(false)}><Icon name="close" /></button>
      </div>
      <dl>
        <Row k="构建" bad={c.state === "ready" && !c.matches}>
          主文件 {CLIENT_BUILD} · 分块 {c.buildId ?? "—"} {c.state === "ready" ? (c.matches ? "✓ 一致" : "✕ 不一致") : ""}
        </Row>
        <Row k="分块" bad={c.state === "error"}>
          {c.state === "ready" ? `加载 ${c.loadMs} ms · 创建 ${c.createMs} ms` : c.state === "error" ? c.error : c.state}
        </Row>
        <Row k="引擎">{st ? fmt(st) : "未加载"}</Row>
        <Row k="面板">{size.w}×{size.h}{compact ? " · 窄面板" : ""} · 挂载 {d.mounts} 次 · 选中 {rt.selection ? fmt(rt.selection) : "—"}</Row>
        <Row k="模型">
          主对话 {s.topLevel} · 子代理 {s.subagentsOut}/{s.subagents} · 在外面 {s.outdoor} · 屋里 {s.indoor} · 超上限 {s.cut} ·
          岛 {fmt(s.islands)} · 木筏 {s.raftResidents} · 并进木筏 {s.mergedToRaft} · 有投影 {s.withPulse} · 冷 {s.cold} ·
          收件箱外的等待 {s.pendingNotShown}
        </Row>
        <Row k="打开时">
          转向 {d.turned ? `${d.turned.islandId}（${since(d.turned.at)}）` : "—"} · 冷投影 {d.refresh ? (d.refresh.error ?? (d.refresh.running ? `${d.refresh.requested} 个读取中…` : `${d.refresh.requested} 个，成功 ${d.refresh.ok ?? 0}，失败 ${d.refresh.failed ?? 0}，${d.refresh.ms ?? 0} ms`)) : "—"}
        </Row>
        <Row k="摘要">agent-pulse {rt.pulse === "missing" ? "没装（404，已停）" : rt.pulse} · {Object.keys(rt.summaries).length} 条</Row>
        <Row k="审批" bad={lastAnswer?.result?.startsWith("error")}>
          {lastAnswer ? `${lastAnswer.decision} → ${lastAnswer.result}${lastAnswer.ms != null ? `（${lastAnswer.ms} ms）` : ""} · 共 ${d.answers.length} 次` : "—"}
        </Row>
        <Row k="基准">{d.bench ? `${fmt((({ at, ...rest }) => rest)(d.bench))}（${since(d.bench.at)}）` : "—"}</Row>
        <Row k="断言" bad={d.invariants && !d.invariants.ok}>
          {d.invariants ? (d.invariants.ok ? "全部通过" : d.invariants.bad.slice(0, 4).join("；")) : "—"}
        </Row>
        <Row k="上报">{d.reports} 次 · 上次 {since(d.lastReportAt)} · 命令 {d.commands.length ? `${d.commands[d.commands.length - 1].action}（${since(d.commands[d.commands.length - 1].at)}）` : "—"}</Row>
        {lastErr ? <Row k="错误" bad>{lastErr.where} · {lastErr.message}（共 {d.errors.length}）</Row> : null}
      </dl>
      <div className="dpl-actions">
        <Btn disabled={!rt.engine} onClick={() => rt.bench(120)}>跑 120 帧</Btn>
        <Btn disabled={!rt.engine} onClick={() => rt.checkInvariants()}>检查断言</Btn>
        <Btn onClick={() => rt.report(true)}>立即上报</Btn>
      </div>
    </section>
  );
}

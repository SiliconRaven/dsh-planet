/**
 * The planet page's own safety net. DSH takes a panel away for good when it throws once (the slot
 * host "abdicates" the entry: an empty main area until the plugin is reloaded), so the whole page
 * sits inside this boundary instead: a crash shows what went wrong, is written to the probe report
 * (~/.dsh/dsh-planet/probe-report.json, field `crash`) and the planet tries again by itself twice
 * (a crash from data that was only half there a moment ago goes away); after that, a button.
 *
 * Styles are inline: this has to draw even when the page's own stylesheet never got mounted.
 */
import React from "react";
import { hud } from "./hudStore.js";

/** What was open when it broke (no names, titles or contents): for the probe report. */
function hudSnapshot(rt) {
  try {
    const h = hud(rt);
    return {
      rosterOpen: h.rosterOpen, isleSort: h.isleSort, isleDesc: h.isleDesc, filter: h.filter, query: Boolean(h.query),
      pop: h.pop ?? null, finder: Boolean(h.finder), keys: Boolean(h.keys), drawer: Boolean(h.drawer), makeover: Boolean(h.makeover),
      toasts: h.toasts?.length ?? 0, ctxMenu: rt.ctxMenu?.hit?.kind ?? null,
      windows: (rt.chats ?? []).map((w) => ({ min: Boolean(w.min), max: Boolean(w.max), error: Boolean(w.error) })),
      quality: rt.call?.("stats")?.quality?.name ?? null,
    };
  } catch { return null; }
}

const AUTO_RETRIES = 2;
const RETRY_MS = 2500;

export class PageGuard extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, gen: 0, tries: 0, copied: false };
    this.timer = null;
  }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) {
    this.props.rt.crash?.(error, info?.componentStack ?? "", hudSnapshot(this.props.rt));
    if (this.state.tries < AUTO_RETRIES) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.retry(true), RETRY_MS);
    }
  }
  componentWillUnmount() { clearTimeout(this.timer); }
  retry(auto = false) {
    clearTimeout(this.timer);
    this.setState((s) => ({ error: null, gen: s.gen + 1, tries: auto ? s.tries + 1 : 0, copied: false }));
  }
  copy() {
    const text = this.props.rt.crashText?.() ?? String(this.state.error?.stack ?? this.state.error);
    navigator.clipboard?.writeText(text).then(() => this.setState({ copied: true }), () => {});
  }
  render() {
    const { error, gen, tries } = this.state;
    if (!error) return <React.Fragment key={gen}>{this.props.children}</React.Fragment>;
    const auto = tries < AUTO_RETRIES;
    const message = String(error?.message ?? error).slice(0, 300);
    return (
      <div role="alert" style={S.wrap}>
        <div style={S.card}>
          <strong style={S.title}>星球出错了</strong>
          <p style={S.p}>{auto ? "马上自动重试……" : "自动重试了两次还是不行。"}错误已经记进诊断文件，把下面这行发给开发者就能查：</p>
          <code style={S.code}>{message}</code>
          <div style={S.row}>
            <button type="button" style={S.primary} onClick={() => this.retry(false)}>重新加载星球</button>
            <button type="button" style={S.btn} onClick={() => this.copy()}>{this.state.copied ? "已复制" : "复制错误详情"}</button>
          </div>
        </div>
      </div>
    );
  }
}

const S = {
  wrap: { position: "relative", width: "100%", height: "100%", minHeight: 360, display: "grid", placeItems: "center", background: "#0d1024", color: "#e8e9f5", font: "14px/1.6 system-ui, 'Microsoft YaHei', sans-serif" },
  card: { maxWidth: 520, margin: 16, padding: "20px 22px", borderRadius: 14, background: "#1b1f3d", border: "1px solid #3a4070", boxShadow: "0 12px 40px rgba(0,0,0,.45)" },
  title: { display: "block", fontSize: 17, marginBottom: 6, color: "#ffd77a" },
  p: { margin: "0 0 10px", color: "#c3c6de" },
  code: { display: "block", padding: "8px 10px", borderRadius: 8, background: "#0d1024", color: "#ff9d9d", font: "12px/1.5 Consolas, monospace", whiteSpace: "pre-wrap", wordBreak: "break-all", userSelect: "text" },
  row: { display: "flex", gap: 8, marginTop: 14 },
  primary: { height: 32, padding: "0 14px", borderRadius: 8, border: "none", background: "#ffd77a", color: "#1b1d33", font: "inherit", fontWeight: 700, cursor: "pointer" },
  btn: { height: 32, padding: "0 14px", borderRadius: 8, border: "1px solid #3a4070", background: "none", color: "#e8e9f5", font: "inherit", cursor: "pointer" },
};

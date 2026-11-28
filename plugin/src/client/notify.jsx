/**
 * 星球外的通知 (decision 66). Two always-mounted pieces outside the planet panel:
 *
 * - PlanetNotices on `shell.overlay` (mounted whatever page is in front): when someone starts asking
 *   (请示 / 有话问你) or finishes (交差) while another DSH page is in front, DSH's own toast
 *   (the `workspace.toast.content` factory, so it looks like DSH's notices) with 去看看; while DSH is
 *   not the focused window at all, a system notification instead. On the planet page its own alerts
 *   show these, so no toast there.
 * - PlanetSideIcon on `sidebar.panellist`: the planet icon with the number of people waiting for you
 *   (orange), or a small green dot when someone finished and nobody waits.
 *
 * Settings (localStorage dsh-planet:notify:v1): { toast, system }, both on by default. The words and
 * the choice of what to show are in notices.js (tested there).
 */
import React, { useEffect, useRef, useState } from "react";
import { PANEL_ID } from "./runtime.js";
import { PlanetIcon } from "./ui.jsx";
import { badgeCounts, noticeEvents, noticeText, pickNotices } from "./notices.js";

const all = (s) => s;
const SETTINGS_KEY = "dsh-planet:notify:v1";
const HOLD_MS = 7000;

const toMap = (s) => (s instanceof Map ? s : s && typeof s === "object" ? new Map(Object.entries(s)) : null);

export function noticeSettings() {
  try {
    const v = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null");
    return { toast: v?.toast !== false, system: v?.system !== false };
  } catch { return { toast: true, system: true }; }
}
export function setNoticeSettings(patch) {
  const next = { ...noticeSettings(), ...patch };
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  return next;
}

/** The planet in front, then that person: fly there, and with talk open their conversation (once the page can embed). */
export function goToPerson(rt, ctx, id, talk = false) {
  try { ctx.layout?.selectPanel(PANEL_ID); } catch (err) { rt.fail?.("notice-go", err); }
  let tries = 0;
  const open = () => {
    if (!rt.canEmbed?.() && tries++ < 20) { setTimeout(open, 60); return; }
    try { rt.flyTo?.(id); } catch { /* not on the planet (an apprentice, archived) */ }
    if (talk) rt.openSession?.(id);
  };
  setTimeout(open, 30);
}

/** Who and what: the person's planet name (an apprentice: their master's), the conversation's title. */
function whoOf(rt, row) {
  if (!row) return { who: null, title: null };
  const title = row.displayTitle ?? (typeof row.title === "string" ? row.title : null);
  if (row.origin === "subagent") {
    const master = row.parentId ? rt.names?.[row.parentId] : null;
    return { who: master ? `${master}的子代理` : null, title };
  }
  return { who: rt.names?.[row.id] ?? null, title };
}

/** The session DSH's conversation page shows now (retained by mainView), if any. */
function viewingOf(ss) {
  for (const row of Object.values(ss?.byId ?? {})) if (row?.retainedBy?.mainView) return row.id;
  return null;
}

function systemNotice(rt, ctx, ev, words) {
  if (typeof Notification !== "function") return;
  const show = () => {
    try {
      const n = new Notification(words.title, { body: words.text, tag: `dsh-planet:${ev.id}:${ev.kind}` });
      n.onclick = () => { try { window.focus(); } catch { /* ignore */ } goToPerson(rt, ctx, ev.id); n.close(); };
    } catch (err) { rt.fail?.("notice-system", err); }
  };
  if (Notification.permission === "granted") show();
  else if (Notification.permission === "default") Notification.requestPermission?.().then((p) => { if (p === "granted") show(); }, () => {});
}

/** A plain toast for a DSH without the shared toast (inline styles: our stylesheet lives with the panel). */
function OwnToast({ text, tone, actions, onDone }) {
  useEffect(() => { const t = setTimeout(onDone, HOLD_MS); return () => clearTimeout(t); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="status" style={{ position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 1000, display: "flex", gap: 10, alignItems: "center", padding: "9px 14px", borderRadius: 10, background: "#1b1f3d", color: "#e8e9f5", border: `1px solid ${tone === "warning" ? "#f0a64a" : "#5cc28a"}`, boxShadow: "0 8px 28px rgba(0,0,0,.35)", font: "13px/1.5 system-ui, 'Microsoft YaHei', sans-serif" }}>
      <span>{text}</span>
      {actions.map((a) => <button key={a.label} type="button" onClick={a.onClick} style={{ border: "none", background: "none", color: "#ffd77a", font: "inherit", fontWeight: 700, cursor: "pointer" }}>{a.label}</button>)}
    </div>
  );
}

export function makeNotices(rt, ctx) {
  return function PlanetNotices({ useSessionStatus, useSessions, usePanelInfo, renderFactorySlot }) {
    const status = toMap(useSessionStatus ? useSessionStatus(all) : null);
    const ss = useSessions ? useSessions(all) : null;
    const active = usePanelInfo ? usePanelInfo((i) => i.activePanelId) : undefined;
    const prev = useRef(null);
    const lastToast = useRef(new Map());
    const lastSystem = useRef(new Map());
    const seq = useRef(0);
    const [queue, setQueue] = useState([]);
    const live = useRef({ ss, active });
    live.current = { ss, active };

    useEffect(() => {
      if (!status) return;
      const events = noticeEvents(prev.current, status);
      prev.current = status;
      if (!events.length) return;
      const settings = noticeSettings();
      const { ss: rows, active: panel } = live.current;
      const away = typeof document !== "undefined" && (document.hidden || !document.hasFocus());
      if (away) {
        if (!settings.system) return;
        for (const ev of pickNotices(events, { last: lastSystem.current })) {
          const { who, title } = whoOf(rt, rows?.byId?.[ev.id]);
          systemNotice(rt, ctx, ev, noticeText(ev, who, title));
        }
        return;
      }
      if (!settings.toast) return;
      const picked = pickNotices(events, { planetActive: panel === PANEL_ID, viewingId: panel === null ? viewingOf(rows) : null, last: lastToast.current });
      if (!picked.length) return;
      setQueue((q) => [...q, ...picked.map((ev) => {
        const { who, title } = whoOf(rt, rows?.byId?.[ev.id]);
        return { ev, words: noticeText(ev, who, title), seq: ++seq.current };
      })].slice(-6));
    }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

    // (on the planet page its own alerts take over: drop what is queued)
    useEffect(() => { if (active === PANEL_ID && queue.length) setQueue([]); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

    const head = queue[0];
    if (!head) return null;
    const pop = () => setQueue((q) => q.filter((x) => x.seq !== head.seq));
    const more = queue.length > 1 ? `（还有 ${queue.length - 1} 条）` : "";
    const props = {
      seq: head.seq, text: `${head.words.text}${more}`, tone: head.words.tone, holdMs: HOLD_MS,
      actions: [
        { label: "去看看", onClick: () => { pop(); goToPerson(rt, ctx, head.ev.id); } },
        { label: "交谈", onClick: () => { pop(); goToPerson(rt, ctx, head.ev.id, true); } },
      ],
      onDone: pop,
    };
    const own = <OwnToast {...props} />;
    if (typeof renderFactorySlot !== "function") return own;
    try { return renderFactorySlot("workspace.toast.content", props, { fallback: own }); } catch { return own; }
  };
}

const BADGE = { position: "absolute", top: -5, right: -8, minWidth: 14, height: 14, padding: "0 3px", borderRadius: 7, background: "#f0a64a", color: "#1b1d33", font: "700 9.5px/14px system-ui, sans-serif", textAlign: "center", boxSizing: "border-box" };
const DOT = { position: "absolute", top: -2, right: -3, width: 7, height: 7, borderRadius: 4, background: "#5cc28a" };

export function makeSideIcon() {
  return function PlanetSideIcon(props) {
    const status = toMap(props.useSessionStatus ? props.useSessionStatus(all) : null);
    const { need, done } = badgeCounts(status);
    return (
      <span style={{ position: "relative", display: "inline-flex" }}>
        <PlanetIcon size={props.size} />
        {need ? <b style={BADGE}>{need > 9 ? "9+" : need}</b> : done ? <i style={DOT} /> : null}
      </span>
    );
  };
}

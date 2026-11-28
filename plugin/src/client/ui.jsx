// Small shared pieces: buttons, line icons, portraits, state tags, a scroll area that fades where
// content is hidden.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { hashString } from "../shared/rules.js";
import { LOOK_HEX } from "./hud.js";

/**
 * Scrollable box whose top / bottom edge fades out while there is more content that way
 * (classes .up / .down on the wrapper; a mask, so it works on translucent panels).
 */
export function ScrollArea({ as: Tag = "div", className = "", wrapClassName = "", moreHint = null, children, ...rest }) {
  const ref = useRef(null);
  const [edges, setEdges] = useState({ up: false, down: false });
  // (compared here, not in a setState updater: a no-op update scheduled from a layout effect still
  // counts towards React's update-depth limit when something else re-renders the page in a loop)
  const shown = useRef(edges);
  shown.current = edges;
  const update = () => {
    const el = ref.current;
    if (!el) return;
    const up = el.scrollTop > 2;
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    if (shown.current.up === up && shown.current.down === down) return;
    shown.current = { up, down };
    setEdges(shown.current);
  };
  useLayoutEffect(update); // content may have changed on any render
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", update); ro?.disconnect(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`dpl-fade${edges.up ? " up" : ""}${edges.down ? " down" : ""} ${wrapClassName}`.trim()}>
      <Tag ref={ref} className={className} {...rest}>{children}</Tag>
      {edges.down && moreHint ? (
        <button type="button" className="dpl-more" onClick={() => ref.current?.scrollBy({ top: ref.current.clientHeight * 0.8, behavior: "smooth" })}>
          {moreHint}
        </button>
      ) : null}
    </div>
  );
}

export function Btn({ kind = "", className = "", children, ...rest }) {
  return <button type="button" className={`dpl-btn ${kind} ${className}`.trim()} {...rest}>{children}</button>;
}

const PATHS = {
  close: "M6 6l12 12M18 6L6 18",
  chevron: "M6 9l6 6 6-6",
  open: "M9 6h9v9M18 6L7 17",
  plus: "M12 5v14M5 12h14",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18zM3.5 9h17M3.5 15h17M12 3c2.6 2.5 3.8 5.6 3.8 9s-1.2 6.5-3.8 9c-2.6-2.5-3.8-5.6-3.8-9S9.4 5.5 12 3z",
  person: "M12 3.5a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2zM5.5 20.5c.4-3.9 3.1-6.4 6.5-6.4s6.1 2.5 6.5 6.4",
  chibi: "M12 2.8a5.1 5.1 0 100 10.2 5.1 5.1 0 000-10.2zM7.2 8.2c1.2-.2 2.6-1.1 3.4-2.4 1 1.3 3.2 2.3 6.2 2.3M8.2 21.2c.3-3.4 1.8-5.6 3.8-5.6s3.5 2.2 3.8 5.6",
  sidebar: "M4 5h16v14H4zM9 5v14",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  // states
  work: "M13 4.5l6.5 6.5-2.6 2.6-6.5-6.5zM12.2 9.6l-8 8a1.5 1.5 0 002.1 2.1l8-8",
  ask: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5v6M12 16.6v.2",
  warn: "M12 3.5L21.5 20h-19zM12 10v4.5M12 17.3v.2",
  flag: "M5.5 21V4M5.5 4.5h11.5l-2.5 4 2.5 4H5.5",
  cup: "M4.5 9.5h11v4a4.5 4.5 0 01-4.5 4.5H9a4.5 4.5 0 01-4.5-4.5zM15.5 10.5h1.8a2.2 2.2 0 010 4.4h-1.8M8 3.5c-.8 1 .8 2-.1 3M12 3.5c-.8 1 .8 2-.1 3",
  moon: "M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z",
  home: "M3.5 11.5L12 4l8.5 7.5M6 9.8V20h12V9.8M10 20v-5h4v5",
  // actions and things
  search: "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM20 20l-4.8-4.8",
  talk: "M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5zM8.5 10.5h.1M12 10.5h.1M15.5 10.5h.1",
  fly: "M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M12 7a5 5 0 100 10 5 5 0 000-10z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  filter: "M4 5h16l-6.2 7.6V19l-3.6 1.6v-8z",
  recruit: "M10 4a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM3.5 20c.4-3.9 3-6.2 6.5-6.2 1.5 0 2.8.4 3.9 1.2M18 13v7M14.5 16.5h7",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  pencil: "M4 20h4.5L19.5 9a2.1 2.1 0 00-3-3L5.5 17zM14.5 7.5l2.5 2.5",
  island: "M3 19.5c2.5-1.5 15.5-1.5 18 0M12.5 19V9.5M12.5 9.5c-1.5-3-5.5-3.5-7.5-1.5M12.5 9.5c1.5-3 5.5-3.5 7.5-1.5M12.5 9.5c-.5-3.5-3-5-5.5-4.5M12.5 9.5c.5-3.5 3-5 5.5-4.5",
  people: "M9 4.5a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4zM3 19.5c.4-3.6 2.8-5.6 6-5.6s5.6 2 6 5.6M16 5a3 3 0 010 6M17.5 14.2c2 .6 3.3 2.4 3.5 5.3",
  clock: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 7.5V12l3 2",
  token: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM8.5 8.5h7M12 8.5v7",
  collapse: "M15 6l-6 6 6 6",
  bell: "M6 16.5V11a6 6 0 0112 0v5.5l1.5 1.5h-15zM10 20.5a2 2 0 004 0",
  // island growth and 改造 (M3b)
  brush: "M19.5 3.5c-3.6 1.6-7 4.6-9.3 8l2.3 2.3c3.4-2.3 6.4-5.7 8-9.3zM9.6 12.6c-2.2.2-3.6 1.6-3.8 3.8-.1 1.6-1 2.6-2.3 3.1 2.6 1.3 6.2 1 7.7-.9.9-1.1 1-2.6.7-3.7",
  reset: "M4.5 12a7.5 7.5 0 107.5-7.5c-2.2 0-4.1.9-5.5 2.4L4.5 9M4.5 4.5V9H9",
  up: "M12 3.2l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.2l-5.1 2.7 1-5.7-4.1-4 5.7-.8z",
  spark: "M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4L18 18M6 18l2.6-2.6M15.4 8.6L18 6",
  gear: "M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8",
  book: "M4 5.5c2.5-1 5.5-1 8 .8 2.5-1.8 5.5-1.8 8-.8V19c-2.5-1-5.5-1-8 .8-2.5-1.8-5.5-1.8-8-.8zM12 6.3v13.5",
  scope: "M4 13.5l11.5-6 2 4-11.5 6zM15.5 7.5l2.3-1.2 2 4-2.3 1.2M10 16.5l-2.5 4.5M11.5 15.8l2.5 5.2",
  radio: "M12 9.5a1.2 1.2 0 100 2.4 1.2 1.2 0 000-2.4zM12 12v9M9 21h6M8.8 7.6a4.5 4.5 0 000 6.2M15.2 7.6a4.5 4.5 0 010 6.2M6 4.8a8.5 8.5 0 000 11.8M18 4.8a8.5 8.5 0 010 11.8",
  // DSH's own actions (新建, 更多): projects and conversations
  more: "M5.8 12h.4M11.8 12h.4M17.8 12h.4",
  folder: "M3.5 6.5a1 1 0 011-1h4.6l2 2.2h8.4a1 1 0 011 1V18a1 1 0 01-1 1h-15a1 1 0 01-1-1z",
  pin: "M9.5 3.5h5l-.8 5.2 3.3 3.3v1.5H7V12l3.3-3.3zM12 13.5V20.5",
  archive: "M3.8 4.5h16.4v4H3.8zM5.3 8.5v10.5h13.4V8.5M10 12.5h4",
  minus: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM8 12h8",
  back: "M10 6l-6 6 6 6M4.5 12H20",
  // conversation windows: minimize
  dash: "M6.5 12.5h11",
  // DSH's terminal panel (更多 → 在 DSH 里开终端), the ? card (keys)
  terminal: "M3.5 5.5h17v13h-17zM7.5 10l3 2.5-3 2.5M12.5 15.5h4",
  keys: "M3.5 7h17v10h-17zM7 10.5h.1M10.3 10.5h.1M13.6 10.5h.1M17 10.5h.1M8 13.8h8",
  // M5a: inspect & build
  eye: "M2.5 12s3.8-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.8 6.5-9.5 6.5S2.5 12 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  build: "M3.5 10.5h17v9h-17zM3.5 15h17M9 10.5V15M15 10.5V15M12 15v4.5M6.5 10.5V5.5h11v5",
  rotate: "M19.5 12a7.5 7.5 0 11-2.2-5.3L19.5 9M19.5 4.5V9H15",
  trash: "M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13M10 10.5v5.5M14 10.5v5.5",
  move: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
  compass: "M12 3a9 9 0 100 18 9 9 0 000-18zM15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z",
};
const THIN = new Set(["globe", "island", "people", "clock", "sun", "moon", "cup", "home", "bell", "book", "radio", "gear", "compass"]);

export function Icon({ name, size = 16, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === "more" ? 3.2 : THIN.has(name) ? 1.7 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? PATHS.person} />
      {name === "moon" ? <path d={PATHS.moon} fill="currentColor" fillOpacity={0.25} stroke="none" /> : null}
    </svg>
  );
}

/** The icon for each look (lookOf in hud.js). */
export const LOOK_ICON = { working: "work", waiting: "ask", error: "warn", done: "flag", idle: "cup", sleep: "moon", home: "home" };

/** State word with its icon, in the state colour (never colour alone). */
export function StateTag({ look, word, className = "" }) {
  return (
    <span className={`dpl-tag ${className}`.trim()} style={{ "--c": LOOK_HEX[look] ?? LOOK_HEX.idle }}>
      <Icon name={LOOK_ICON[look] ?? "cup"} size={12} />
      {word}
    </span>
  );
}

/** The current model's preview picture (what the people wear), or null for the built-in 小人. */
export function portraitSrc(rt) {
  const L = rt.look;
  return rt.packs.models.find((m) => m.id === L.shownPack)?.preview ?? null;
}

/**
 * Round portrait: the model's preview cropped to the head, in a gold frame with a ring in the state
 * colour; the first character of the name on a coloured disc when the model has no picture.
 * badge: a small state icon on the frame.
 */
export function Portrait({ src, name = "", look = "idle", size = 32, badge = false, className = "" }) {
  const hex = LOOK_HEX[look] ?? LOOK_HEX.idle;
  const dim = look === "home" || look === "sleep";
  const hue = hashString(name) % 360;
  return (
    <span className={`dpl-pt${src ? "" : " none"}${dim ? " dim" : ""} ${className}`.trim()}
      style={{ "--pt": `${size}px`, "--c": hex, "--h": hue }} aria-hidden="true">
      <span className="dpl-pt-in">
        {src ? <span className="dpl-pt-img" style={{ backgroundImage: `url("${src}")` }} />
          : <span className="dpl-pt-ch">{[...name.replace(/^[\s·]+/, "")][0] ?? "?"}</span>}
      </span>
      {badge ? <span className="dpl-pt-b"><Icon name={LOOK_ICON[look] ?? "cup"} size={Math.max(9, Math.round(size * 0.3))} /></span> : null}
    </span>
  );
}

export function Kbd({ children, className = "" }) {
  return <kbd className={`dpl-kbd ${className}`.trim()}>{children}</kbd>;
}

/** Sidebar icon (sidebar.panellist): a planet with a ring. */
export function PlanetIcon({ size }) {
  const px = typeof size === "number" ? size : 16;
  return (
    <svg width={px} height={px} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
      <circle cx={12} cy={12} r={6.5} />
      <path d="M3.2 15.6c-1.4 1.6-1.6 2.9-.6 3.4 1.9 1 8.2-1.5 13.9-5.6 5-3.6 7.9-7.4 6.4-8.4-.8-.5-2.3-.1-4.1.9" />
      <path d="M9.2 9.6c.9-.4 1.9-.2 2.5.5" />
    </svg>
  );
}

/** An inline text field with save / cancel (Enter / Esc); onSave(text) → { ok } or { error }. */
/** alwaysSave: a new thing named (save even when the text is the suggested one), not a rename. */
export function EditField({ value, label, saveText, maxLength, className = "dpl-name-edit", alwaysSave = false, onSave, onDone }) {
  const [val, setVal] = useState(value);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const errId = useId();
  const save = async () => {
    if (busy) return;
    if (!val.trim()) { setErr("名字不能是空的"); return; }
    if (!alwaysSave && val.trim() === value) { onDone(); return; }
    setBusy(true);
    setErr(null);
    const r = await onSave(val);
    setBusy(false);
    if (r?.ok) onDone(); else setErr(r?.error ?? "没改成");
  };
  return (
    <span className={className}>
      <input autoFocus value={val} maxLength={maxLength} aria-label={label} aria-invalid={err ? true : undefined} aria-describedby={err ? errId : undefined}
        spellCheck={false} readOnly={busy} onChange={(e) => { setVal(e.target.value); setErr(null); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") { e.preventDefault(); save(); }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (!busy) onDone(); }
        }} />
      <Btn kind="primary small" disabled={busy} aria-busy={busy} onClick={save}>{busy ? "正在改…" : saveText}</Btn>
      <Btn kind="small" disabled={busy} onClick={onDone}>算了</Btn>
      {err ? <span className="dpl-name-err" id={errId} role="alert">{err}</span> : null}
    </span>
  );
}

/**
 * Asks before something that cannot simply be undone, in place of the card's buttons. onYes() →
 * { ok } closes it (onNo), { error } shows the error, anything else (the caller moved on) nothing.
 */
export function Confirm({ title, yes, busyText, onYes, onNo, children }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const id = useId();
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    const r = await onYes();
    setBusy(false);
    if (r?.ok) onNo();
    else if (r?.error) setErr(r.error);
  };
  return (
    <div className="dpl-confirm" role="alertdialog" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`}
      onKeyDown={(e) => { if (e.key === "Escape" && !busy) { e.preventDefault(); e.stopPropagation(); onNo(); } }}>
      <b id={`${id}-t`} className="dpl-confirm-t"><Icon name="warn" size={14} />{title}</b>
      <div id={`${id}-d`} className="dpl-confirm-d">{children}</div>
      <div className="dpl-answer">
        <Btn kind="no" disabled={busy} aria-busy={busy} onClick={run}>{busy ? busyText : yes}</Btn>
        <Btn autoFocus disabled={busy} onClick={onNo}>算了</Btn>
      </div>
      {err ? <p className="dpl-note bad" role="alert">没成功：{err}</p> : null}
    </div>
  );
}


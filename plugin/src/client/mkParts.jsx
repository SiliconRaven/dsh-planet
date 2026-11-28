// Small pieces the 自定义 panel's tabs share: chip rows with one Tab stop (arrows move), radio rows,
// toggle rows (several on at once), a slider row.
import React from "react";

/**
 * Chips in a row: one Tab stop, arrows move between them (Home / End too). selectOnMove: a radio
 * group, the arrow also picks.
 */
export function Roving({ role, label, className, selectOnMove = false, children, ...rest }) {
  const onKeyDown = (e) => {
    const k = e.key;
    const d = k === "ArrowRight" || k === "ArrowDown" ? 1 : k === "ArrowLeft" || k === "ArrowUp" ? -1 : 0;
    if (!d && k !== "Home" && k !== "End") return;
    const list = [...e.currentTarget.querySelectorAll("[data-roving]:not(:disabled)")];
    if (!list.length) return;
    const i = list.indexOf(document.activeElement);
    const j = k === "Home" ? 0 : k === "End" ? list.length - 1 : (Math.max(0, i) + d + list.length) % list.length;
    e.preventDefault();
    list[j].focus();
    if (selectOnMove && list[j].getAttribute("aria-checked") !== "true") list[j].click();
  };
  return <div role={role} aria-label={label} className={className} onKeyDown={onKeyDown} {...rest}>{children}</div>;
}

export function StyleIcon({ d, color }) {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" className="dpl-chip-ic" style={color ? { color } : undefined}>
      <path d={d} />
    </svg>
  );
}

/** A row of radio chips: items [{ id, label, title? }]. */
export function Radios({ labelId, label, small, items, value, onPick, disabled = false }) {
  const checked = Math.max(0, items.findIndex((it) => it.id === value));
  return (
    <div className="dpl-mk-sub">
      <h4 className="dpl-mk-l2" id={labelId}>{label}{small ? <small>{small}</small> : null}</h4>
      <Roving role="radiogroup" aria-labelledby={labelId} className="dpl-chips" selectOnMove>
        {items.map((it, i) => (
          <button key={it.id} type="button" role="radio" data-roving aria-checked={it.id === value} tabIndex={i === checked ? 0 : -1} disabled={disabled}
            className="dpl-chip" title={it.title ?? it.label} onClick={() => { if (!disabled && it.id !== value) onPick(it.id); }}>
            <span>{it.label}</span>
          </button>
        ))}
      </Roving>
    </div>
  );
}

/** A row of on/off chips: items [{ id, label, title? }]; on: a Set of the ids that are on. */
export function Toggles({ labelId, label, small, items, on, onToggle, disabled = false }) {
  return (
    <div className="dpl-mk-sub">
      <h4 className="dpl-mk-l2" id={labelId}>{label}{small ? <small>{small}</small> : null}</h4>
      <Roving role="group" aria-labelledby={labelId} className="dpl-chips">
        {items.map((it, i) => (
          <button key={it.id} type="button" data-roving aria-pressed={on.has(it.id)} tabIndex={i === 0 ? 0 : -1} disabled={disabled}
            className="dpl-chip" title={it.title ?? it.label} onClick={() => onToggle(it.id, !on.has(it.id))}>
            <span>{it.label}</span>
          </button>
        ))}
      </Roving>
    </div>
  );
}

/** A slider with its value shown; value null: "follow" (the slider sits at `def`, dimmed). */
export function RangeRow({ id, label, small, min, max, step, value, def, fmt, onChange, onClear, clearText, disabled = false }) {
  const v = value ?? def;
  return (
    <div className="dpl-mk-sub">
      <h4 className="dpl-mk-l2" id={`${id}-l`}>{label}{small ? <small>{small}</small> : null}</h4>
      <div className={`dpl-mk-range${value == null ? " follow" : ""}`}>
        <input id={id} type="range" min={min} max={max} step={step} value={v} disabled={disabled} aria-labelledby={`${id}-l`}
          onChange={(e) => onChange(Number(e.target.value))} />
        <output htmlFor={id}>{value == null ? clearText : fmt(v)}</output>
        {value != null && onClear ? <button type="button" className="dpl-link" onClick={onClear}>{clearText}</button> : null}
      </div>
    </div>
  );
}

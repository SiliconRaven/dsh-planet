// The AI's draft of an island (docs/blueprint-api.md 草稿与预览): the planet shows it as it grows,
// step by step; the player watches, looks at the island as it was (看原样), then 采用 (it becomes the
// island's next version, kept as a preset too) or 丢弃. Shown in the island card, on top of 自定义,
// and as a floating HUD dock (DraftDock) whenever an active draft is not already shown in either place.
import React, { useEffect, useId, useMemo, useState } from "react";
import { ago } from "../shared/rules.js";
import { floatingDraftIslands } from "./blueprintWorld.js";
import { commitDraft, discardDraft, discardDraftNote, fetchDraftCreatedAssets } from "./bpEdit.js";
import { assetItem, sizeText } from "./modelLibrary.js";
import { peekThumb, thumbKey, thumbSpec, wantThumb } from "./modelThumbs.js";
import { Btn, Icon } from "./ui.jsx";
import { planetSettings } from "./settings.js";

export { floatingDraftIslands };

const LIVE_MS = 90_000;

let cachedCreatePortal;
function getCreatePortal() {
  if (cachedCreatePortal !== undefined) return cachedCreatePortal;
  cachedCreatePortal = null;
  try {
    const mod = ["react", "dom"].join("-");
    // eslint-disable-next-line no-undef
    const rd = typeof require === "function" ? require(mod) : null;
    if (typeof rd?.createPortal === "function") cachedCreatePortal = rd.createPortal;
  } catch { /* fallback below */ }
  if (!cachedCreatePortal && typeof globalThis?.ReactDOM?.createPortal === "function") {
    cachedCreatePortal = globalThis.ReactDOM.createPortal;
  }
  return cachedCreatePortal;
}

function AssetThumb({ rt, asset }) {
  const item = useMemo(() => assetItem(asset), [asset]);
  const key = thumbKey(item, "s");
  const [entry, setEntry] = useState(() => peekThumb(key));
  const ready = rt?.chunk?.state === "ready";
  useEffect(() => {
    const had = peekThumb(key);
    if (had) { setEntry(had); return undefined; }
    if (!rt) return undefined;
    return wantThumb(rt, key, thumbSpec(item, "s"), { persist: true }, setEntry);
  }, [key, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  if (entry?.url) {
    return <span className="dpl-modal-thumb"><img src={entry.url} alt="" draggable={false} /></span>;
  }
  return <span className="dpl-modal-thumb" aria-hidden="true">{asset.type === "glb" ? "GLB" : "积木"}</span>;
}

function DiscardDraftModal({ rt, assets, busy, error, onConfirm, onCancel }) {
  const [checked, setChecked] = useState(() => new Set(assets.map((a) => a.id)));
  const titleId = useId();
  const descId = useId();
  const allChecked = assets.length > 0 && checked.size === assets.length;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (!busy) onCancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);

  const toggle = (id, on) => setChecked((prev) => {
    const next = new Set(prev);
    if (on) next.add(id); else next.delete(id);
    return next;
  });
  const toggleAll = () => {
    if (allChecked) setChecked(new Set());
    else setChecked(new Set(assets.map((a) => a.id)));
  };

  const dialog = (
    <div className="dpl-modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div className="dpl-modal dpl-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId}>
        <div className="dpl-modal-h">
          <span className="dpl-modal-ic" aria-hidden="true"><Icon name="trash" size={16} /></span>
          <div className="dpl-modal-tt">
            <h3 id={titleId}>丢弃草稿并删除本次新造的模型？</h3>
            <p id={descId} className="dpl-modal-desc">
              这次改岛新造了 {assets.length} 个模型（不含复用的旧模型）。默认全部勾选，取消勾选的模型会保留在模型库。
            </p>
          </div>
          <button type="button" className="dpl-icon-btn small" aria-label="取消" title="取消（Esc）" disabled={busy} onClick={onCancel}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="dpl-modal-bar">
          <span className="dpl-modal-bar-l">
            <button type="button" className="dpl-link" disabled={busy} onClick={toggleAll}>
              {allChecked ? "全不选" : "全选"}
            </button>
          </span>
          <span className="dpl-modal-cnt">已勾选 {checked.size} / {assets.length} 个</span>
        </div>

        <ul className="dpl-modal-list" aria-label="本次改岛新造的模型">
          {assets.map((a) => {
            const on = checked.has(a.id);
            const dim = sizeText(a.size);
            return (
              <li key={a.id}>
                <label className={`dpl-modal-item${on ? " on" : ""}`}>
                  <input type="checkbox" checked={on} disabled={busy} onChange={(e) => toggle(a.id, e.target.checked)} />
                  <AssetThumb rt={rt} asset={a} />
                  <span className="dpl-modal-meta">
                    <span className="dpl-modal-name" title={a.id}>{a.name || a.id}</span>
                    <span className="dpl-modal-sub">
                      <span className="dpl-modal-badge">{a.type === "glb" ? "glb" : "积木"}</span>
                      {dim ? <span>{dim}</span> : null}
                      {Number.isFinite(a.triangles) ? <span>{a.triangles.toLocaleString()} 面</span> : null}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>

        {error ? <p className="dpl-note bad" role="alert">{error}</p> : null}

        <div className="dpl-modal-foot">
          <Btn kind="small" disabled={busy} onClick={onCancel}>取消</Btn>
          <Btn kind="small" disabled={busy} aria-busy={busy} onClick={() => onConfirm([])}>仅丢弃草稿</Btn>
          <Btn kind={checked.size > 0 ? "danger small" : "primary small"} disabled={busy} aria-busy={busy}
            onClick={() => onConfirm([...checked])}>
            {busy ? "正在丢弃…" : checked.size > 0 ? `丢弃并删除所选 (${checked.size})` : "仅丢弃草稿（保留全部模型）"}
          </Btn>
        </div>
      </div>
    </div>
  );

  const portal = getCreatePortal();
  const hostEl = typeof document !== "undefined" ? (document.querySelector(".dpl-shell") ?? document.body) : null;
  return portal && hostEl ? portal(dialog, hostEl) : dialog;
}

/** 看原样 / 看预览: the island drawn as it is, or as the draft. */
export function togglePreview(rt, id, show) {
  const next = new Set(rt.hidePreview ?? []);
  if (show) next.delete(id); else next.add(id);
  rt.hidePreview = next;
  rt.emit?.();
}

export function DraftBar({ rt, island, compact = false, floating = false, onFocus = null }) {
  const d = island.blueprint?.draft;
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const [open, setOpen] = useState(false);
  const [qOpen, setQOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // (a draft with problems: 采用 asks once more; the key is the draft's step, so a new step asks again)
  const [sure, setSure] = useState(null);
  const [discardModal, setDiscardModal] = useState(null); // null | { assets, error }
  if (!d) return null;
  const q = d.quality ?? null;
  const problems = q && !q.pass ? q.problems ?? [] : [];
  const mustConfirm = problems.length > 0 && sure !== d.stepCount;
  const steps = d.steps ?? [];
  const last = steps.at(-1);
  const live = d.at && Date.now() - d.at < LIVE_MS;
  const previewing = island.blueprint?.preview;
  const titleText = floating
    ? (live ? `AI 正在改「${island.title}」` : `AI 改好了「${island.title}」，等你看`)
    : (live ? "AI 正在改这座岛" : "AI 改好了，等你看");
  const run = async (key, fn, ok) => {
    setBusy(key); setNote(null);
    try { const r = await fn(); setNote({ ok: true, text: ok(r) }); } catch (err) { setNote({ ok: false, text: String(err?.message ?? err).slice(0, 160) }); } finally { setBusy(null); }
  };

  const startDiscard = async () => {
    setBusy("check");
    setNote(null);
    try {
      const created = await fetchDraftCreatedAssets(island.id);
      if (created.length > 0) {
        setDiscardModal({ assets: created, error: null });
        return;
      }
      setBusy("discard");
      const r = await discardDraft(rt, island);
      setNote({ ok: true, text: discardDraftNote(r) });
    } catch (err) {
      setNote({ ok: false, text: String(err?.message ?? err).slice(0, 160) });
    } finally {
      setBusy(null);
    }
  };

  const confirmDiscard = async (deleteAssets) => {
    setBusy("discard");
    setDiscardModal((m) => (m ? { ...m, error: null } : m));
    try {
      const r = await discardDraft(rt, island, { deleteAssets });
      setDiscardModal(null);
      const skipped = Array.isArray(r?.skippedAssets) ? r.skippedAssets.length : 0;
      setNote({ ok: skipped === 0, text: discardDraftNote(r) });
    } catch (err) {
      setDiscardModal((m) => (m ? { ...m, error: String(err?.message ?? err).slice(0, 160) } : m));
    } finally {
      setBusy(null);
    }
  };

  if (floating && collapsed) {
    return (
      <div className={`dpl-draft-pill dpl-hud dpl-panel${live ? " live" : ""}`} role="region" aria-label={`AI 草稿：${island.title}`}>
        <button type="button" className="dpl-draft-pill-b" onClick={() => setCollapsed(false)} title="展开草稿预览操作（采用 / 看原样 / 丢弃）">
          <span className="dpl-draft-dot" aria-hidden="true" />
          <b>{titleText}</b>
          <small>第 {d.stepCount ?? steps.length} 步</small>
          <span className="dpl-draft-pill-k">展开</span>
        </button>
        {onFocus ? (
          <button type="button" className="dpl-icon-btn small" title={`飞到「${island.title}」`} aria-label={`飞到「${island.title}」`} onClick={onFocus}>
            <Icon name="fly" size={13} />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`dpl-draft${live ? " live" : ""}${compact ? " compact" : ""}${floating ? " floating dpl-hud dpl-panel" : ""}`} role="region" aria-label={`AI 的草稿：${island.title}`}>
      <div className="dpl-draft-h">
        <span className="dpl-draft-dot" aria-hidden="true" />
        <span className="dpl-draft-t">
          <b>{titleText}</b>
          <small>第 {d.stepCount ?? steps.length} 步{last?.note ? `：${last.note}` : ""}{d.blueprint === null ? "（预览：回到最初的样子）" : ""}{d.at ? ` · ${ago(Date.now() - d.at)}` : ""}</small>
        </span>
        <button type="button" className="dpl-link" aria-expanded={open} onClick={() => setOpen(!open)} title="每一步改了什么">
          {open ? "收起" : "步骤"}
        </button>
        {floating ? (
          <button type="button" className="dpl-icon-btn small" title="收成小条" aria-label="收成小条" onClick={() => setCollapsed(true)}>
            <Icon name="dash" size={13} />
          </button>
        ) : null}
      </div>
      {q ? (
        <div className={`dpl-draft-q${problems.length ? " bad" : " ok"}`} role="status">
          <span>
            <Icon name={problems.length ? "warn" : "check"} size={13} />
            {problems.length ? `质量检查发现 ${problems.length} 个问题` : "质量检查通过（1/3/6 级，和内置预设同一套）"}
          </span>
          {problems.length ? (
            <button type="button" className="dpl-link" aria-expanded={qOpen} onClick={() => setQOpen(!qOpen)}>{qOpen ? "收起" : "看看"}</button>
          ) : null}
        </div>
      ) : null}
      {qOpen && problems.length ? (
        <ul className="dpl-draft-steps dpl-draft-qs">{problems.map((p, i) => <li key={i}><span>{p}</span></li>)}</ul>
      ) : null}
      {open && steps.length ? (
        <ol className="dpl-draft-steps">
          {steps.map((s, i) => <li key={i}><span>{s.note || (s.changed ?? []).join("、") || "改了一下"}</span>{s.at ? <small>{ago(Date.now() - s.at)}</small> : null}</li>)}
        </ol>
      ) : null}
      <div className="dpl-draft-b">
        <Btn kind="primary small" disabled={!!busy} aria-busy={busy === "commit"}
          title={mustConfirm ? "质量检查有问题：再点一次才采用（之前的版本留着，可以撤销）" : "草稿成为这座岛的新版本（之前的版本留着，可以撤销）；顺手存成一个预设"}
          onClick={() => {
            if (mustConfirm) { setSure(d.stepCount); setQOpen(true); setNote({ ok: false, text: `有 ${problems.length} 个问题，确定要采用就再点一次「仍然采用」。也可以让 AI 先改好。` }); return; }
            run("commit", () => commitDraft(rt, island, { autoPreset: planetSettings().autoPreset !== false }), (r) => `采用了，第 ${r.rev ?? "?"} 版${r.preset ? "，也存成了预设" : ""}${r.presetError ? `（预设没存上：${r.presetError}）` : ""}`);
          }}>
          <Icon name="check" size={13} />{busy === "commit" ? "正在采用…" : problems.length && !mustConfirm ? "仍然采用" : "采用"}
        </Btn>
        <Btn kind="small" disabled={!!busy} onClick={() => togglePreview(rt, island.id, !previewing)} title={previewing ? "先看看这座岛原来的样子" : "回到 AI 的预览"}>
          <Icon name={previewing ? "back" : "spark"} size={13} />{previewing ? "看原样" : "看预览"}
        </Btn>
        <Btn kind="no small" disabled={!!busy} aria-busy={busy === "check" || busy === "discard"} title="不要这份草稿，岛保持原样"
          onClick={startDiscard}>
          {busy === "check" ? "检查模型…" : busy === "discard" ? "正在丢…" : "丢弃"}
        </Btn>
        {onFocus ? (
          <Btn kind="small" disabled={!!busy} onClick={onFocus} title={`飞到「${island.title}」并选中`}>
            <Icon name="fly" size={13} />看这座岛
          </Btn>
        ) : null}
      </div>
      {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
      {discardModal ? (
        <DiscardDraftModal rt={rt} assets={discardModal.assets} busy={busy === "discard"} error={discardModal.error}
          onConfirm={confirmDiscard} onCancel={() => { if (busy !== "discard") setDiscardModal(null); }} />
      ) : null}
    </div>
  );
}

/**
 * Floating AI draft bar(s) docked under the top bar whenever an island has an active AI draft that
 * is not already visible in an open island card or the 自定义 panel.
 */
export function DraftDock({ rt, world, mkIslandId = null, unitIslandId = null }) {
  const islands = floatingDraftIslands(world, { mkIslandId, unitIslandId });
  if (!islands.length) return null;
  return (
    <div className="dpl-draft-dock" aria-label="AI 改岛草稿">
      {islands.slice(0, 2).map((isl) => (
        <DraftBar key={`float:${isl.id}`} rt={rt} island={isl} floating
          onFocus={() => { rt.select({ kind: "island", islandId: isl.id }); rt.call("focusIsland", isl.id); }} />
      ))}
    </div>
  );
}

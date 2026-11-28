// 右键菜单 (decision 71): right click on the planet — a person, an island or empty space — opens a
// menu of what can be done there (ctxMenu.js decides the items). Renames and confirmations happen
// inside the menu, so it never has to reach into the cards. rt.ctxMenu = { x, y, hit } (px in the
// planet area) is set by index.jsx; this closes it on Esc, a click elsewhere, or after an action.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { menuFor } from "./ctxMenu.js";
import { indexOf } from "./lookup.js";
import { setHud, hud } from "./hudStore.js";
import { openMakeover } from "./Makeover.jsx";
import { Icon } from "./ui.jsx";

/** Open the menu for `hit` where the right click was (any element inside the planet panel). */
export function openCtxMenu(rt, e, hit) {
  const shell = e.currentTarget?.closest?.(".dpl-shell");
  if (!shell || !hit) return;
  e.preventDefault();
  e.stopPropagation();
  const r = shell.getBoundingClientRect();
  rt.ctxMenu = { x: e.clientX - r.left, y: e.clientY - r.top, hit, at: Date.now() };
  rt.emit();
}

export function closeCtxMenu(rt) {
  if (!rt.ctxMenu) return;
  rt.ctxMenu = null;
  rt.emit();
}

// (every planet's: 小人管理 lists the other planets' islands and people too)
const personOf = (rt, id) => (rt.world ? indexOf(rt.world).personById.get(id) ?? null : null);
const islandOf = (rt, id) => (rt.world ? indexOf(rt.world).islandById.get(id) ?? null : null);

export function ContextMenu({ rt, area }) {
  const m = rt.ctxMenu;
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const [step, setStep] = useState(null); // { id, kind: "input"|"confirm", value?, error?, busy?, activity? }
  const [note, setNote] = useState(null);
  const menu = m ? menuFor(m.hit, {
    world: rt.world, can: rt.can?.() ?? {}, pinned: (id) => rt.isPinned?.(id) === true, chats: rt.chats ?? [],
    rosterOpen: hud(rt).rosterOpen, dayMode: rt.dayMode, fullscreen: Boolean(document.fullscreenElement),
  }) : null;

  // a new menu starts fresh
  useEffect(() => { setStep(null); setNote(null); setPos(null); }, [m]);
  // keep it inside the planet area (measured after the first paint; a few tries at most: its width
  // may depend on where it stands)
  const tries = useRef(0);
  useEffect(() => { tries.current = 0; }, [m]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!m || !el || tries.current > 3) return;
    tries.current++;
    const w = el.offsetWidth, h = el.offsetHeight;
    const x = Math.max(8, Math.min(m.x, (area.w || window.innerWidth) - w - 8));
    const y = Math.max(8, Math.min(m.y, (area.h || window.innerHeight) - h - 8));
    if (!pos || pos.x !== x || pos.y !== y) setPos({ x, y });
  });
  // close on a click elsewhere, Esc, or the window losing focus
  useEffect(() => {
    if (!m) return undefined;
    const down = (e) => { if (!ref.current?.contains(e.target)) closeCtxMenu(rt); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); closeCtxMenu(rt); } };
    const blur = () => closeCtxMenu(rt);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", blur);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", blur);
    };
  }, [m]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!m || !menu) return null;
  const hit = m.hit;
  const done = () => closeCtxMenu(rt);

  const run = async (item) => {
    const id = item.id;
    if (item.step && !step) {
      const p = hit.kind === "person" ? personOf(rt, hit.id) : null;
      const isl = hit.kind === "island" ? islandOf(rt, hit.islandId) : null;
      const value = id === "renamePerson" ? p?.name : id === "renameTitle" ? p?.title : id === "renameProject" ? isl?.title : "";
      setStep({ id, kind: item.step, value: value ?? "", label: item.label.replace(/…$/, "") });
      return;
    }
    try {
      switch (id) {
        case "talk": rt.openSession(hit.id); break;
        case "master": { const p = personOf(rt, hit.id); if (p?.parentId) rt.flyTo(p.parentId); break; }
        case "fly": if (hit.kind === "person") rt.flyTo(hit.id); else rt.call("focusIsland", hit.islandId); break;
        case "openDsh": rt.openInDsh(hit.id); break;
        case "pin": rt.pinSession(hit.id); break;
        case "unpin": rt.unpinSession(hit.id); break;
        case "newChat": rt.startSession(islandOf(rt, hit.islandId)?.workspaceId); break;
        case "makeover": openMakeover(rt, hit.islandId); break;
        case "remodel": openMakeover(rt, hit.islandId, "ai"); break;
        case "roster": {
          if (hit.kind === "island") setHud(rt, { rosterOpen: true, query: islandOf(rt, hit.islandId)?.title ?? "", filter: "all" });
          else setHud(rt, { rosterOpen: !hud(rt).rosterOpen });
          break;
        }
        case "copyPath": {
          const path = islandOf(rt, hit.islandId)?.path ?? "";
          await navigator.clipboard?.writeText(path);
          setNote("已复制");
          setTimeout(done, 700);
          return;
        }
        case "makeProject": {
          setNote("正在建成项目…");
          const r = await rt.newProject(islandOf(rt, hit.islandId)?.path);
          if (!r?.ok) { setNote(r?.error ?? "没建成"); return; }
          break;
        }
        case "new": setHud(rt, { pop: "new" }); break;
        case "find": setHud(rt, { finder: true, pop: null }); break;
        case "overview": rt.select(null); rt.overview(); break;
        case "minAll": case "restoreAll": rt.toggleAllChats(); break;
        case "keys": setHud(rt, { keys: true, pop: null }); break;
        case "closeAll": for (const w of [...(rt.chats ?? [])]) rt.closeChat(w.id); break;
        case "fullscreen": rt.toggleFullscreen(); break;
        case "launcher": setHud(rt, { pop: "launcher" }); break;
        case "restore": {
          setNote("正在恢复…");
          await rt.ctx?.uiWorkspace?.unarchiveSession?.(hit.id);
          break;
        }
        default:
          if (id.startsWith("day:")) rt.setDayMode(id.slice(4));
          else if (id.startsWith("cycle:")) rt.cycleState(id.slice(6));
      }
      rt.log?.("ctx-menu", { action: id });
    } catch (err) {
      rt.fail?.(`ctx-menu.${id}`, err);
      setNote(`没做成：${String(err?.message ?? err).slice(0, 50)}`);
      return;
    }
    done();
  };

  const finish = async (stop = false) => {
    const s = step;
    setStep({ ...s, busy: true, error: null });
    let r;
    if (s.id === "renamePerson") r = rt.renamePerson(hit.id, s.value);
    else if (s.id === "renameTitle") r = await rt.renameSession(hit.id, s.value);
    else if (s.id === "renameProject") r = await rt.renameProject(islandOf(rt, hit.islandId)?.workspaceId, s.value);
    else if (s.id === "removeProject") r = await rt.removeProject(islandOf(rt, hit.islandId)?.workspaceId);
    else if (s.id === "archive") r = await rt.archiveSession(hit.id, { stop });
    if (r?.ok) { done(); return; }
    if (r?.busy) { setStep({ ...s, busy: false, activity: r.activity ?? [], stopAsk: true }); return; }
    setStep({ ...s, busy: false, error: r?.error ?? "没做成" });
  };

  const style = pos ? { left: pos.x, top: pos.y } : { left: m.x, top: m.y, visibility: "hidden" };
  return (
    <div ref={ref} className="dpl-ctx dpl-panel" style={style} role="menu" aria-label={`${menu.title}：右键菜单`}
      onContextMenu={(e) => e.preventDefault()}>
      <div className="dpl-ctx-h">
        <b>{menu.title}</b>
        {menu.sub ? <small>{menu.sub}</small> : null}
      </div>
      {step ? <Step step={step} setStep={setStep} hit={hit} rt={rt} onOk={finish} onCancel={() => setStep(null)} /> : (
        <div className="dpl-ctx-l">
          {menu.items.map((it, i) => (it.sep ? <hr key={`s${i}`} /> : (
            <button key={it.id} type="button" role="menuitem" className={it.danger ? "bad" : ""} autoFocus={i === 0} onClick={() => run(it)}>
              <Icon name={it.icon} size={14} />
              <span>{it.label}</span>
              {it.kbd ? <kbd>{it.kbd}</kbd> : null}
            </button>
          )))}
        </div>
      )}
      {note ? <p className="dpl-ctx-note" role="status">{note}</p> : null}
    </div>
  );
}

const CONFIRM_TEXT = {
  archive: (name) => `归档后${name}离开星球，对话留在 DSH 的「已归档」里，随时能在小人管理最下面恢复。`,
  removeProject: () => "只从 DSH 的项目列表里拿掉：文件夹、文件和对话记录都留着（对话进 DSH 侧栏的「未分组」），岛上的人搬到自动岛或木筏上。",
};

function Step({ step, setStep, hit, rt, onOk, onCancel }) {
  const p = hit.kind === "person" ? personOf(rt, hit.id) : null;
  if (step.kind === "input") {
    return (
      <form className="dpl-ctx-step" onSubmit={(e) => { e.preventDefault(); onOk(); }}>
        <label>{step.label}
          <input autoFocus value={step.value} maxLength={step.id === "renamePerson" ? 12 : 80} disabled={step.busy}
            onChange={(e) => setStep({ ...step, value: e.target.value, error: null })}
            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onCancel(); } }} />
        </label>
        {step.error ? <p className="dpl-ctx-err">{step.error}</p> : null}
        <div className="dpl-ctx-btns">
          <button type="submit" className="ok" disabled={step.busy || !step.value.trim()}>改好了</button>
          <button type="button" onClick={onCancel}>算了</button>
        </div>
      </form>
    );
  }
  const name = p?.name ?? "";
  if (step.stopAsk) {
    return (
      <div className="dpl-ctx-step">
        <p>{name}还在干活。归档会让他停下，停下的活不会自己接着干：</p>
        {step.activity?.length ? <ul>{step.activity.slice(0, 4).map((a, i) => <li key={i}>{typeof a === "string" ? a : a?.label ?? a?.kind ?? "一件活"}</li>)}</ul> : null}
        {step.error ? <p className="dpl-ctx-err">{step.error}</p> : null}
        <div className="dpl-ctx-btns">
          <button type="button" className="bad" disabled={step.busy} onClick={() => onOk(true)}>停下并归档</button>
          <button type="button" onClick={onCancel}>算了</button>
        </div>
      </div>
    );
  }
  return (
    <div className="dpl-ctx-step">
      <p>{CONFIRM_TEXT[step.id]?.(name) ?? "确定吗？"}</p>
      {step.error ? <p className="dpl-ctx-err">{step.error}</p> : null}
      <div className="dpl-ctx-btns">
        <button type="button" className="bad" autoFocus disabled={step.busy} onClick={() => onOk(false)}>{step.label}</button>
        <button type="button" onClick={onCancel}>算了</button>
      </div>
    </div>
  );
}

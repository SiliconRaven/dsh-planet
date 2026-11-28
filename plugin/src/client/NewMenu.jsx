// 新建 (top bar, always there): 新对话 on an island of your choice (it opens in a conversation window) and 新项目
// from a folder (DSH's folder picker, then the new island is selected and flown to, with an offer to
// recruit its first person). DSH's own actions go through runtime.js (rt.startSession, rt.pickFolder,
// rt.newProject). No shortcut: Ctrl+K is DSH's search and / is 找人.
import React, { useState } from "react";
import { hud, setHud } from "./hudStore.js";
import { Popover } from "./Popover.jsx";
import { Btn, Icon, ScrollArea } from "./ui.jsx";
import { newChatChoices } from "./dshActions.js";
import { shortPath } from "./lookup.js";

export function NewButton({ rt, world, tight }) {
  const open = hud(rt).pop === "new";
  return (
    <span className="dpl-popw" data-pop="new">
      <button type="button" className="dpl-hud dpl-panel dpl-new-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-label="新建" title="新建：新对话，或者新项目（星球上多一座岛）" onClick={() => setHud(rt, { pop: open ? null : "new" })}>
        <Icon name="plus" size={15} />
        {tight ? null : <span>新建</span>}
        {tight ? null : <Icon name="chevron" size={12} className="dpl-chev" />}
      </button>
      {open ? (
        <Popover rt={rt} id="new" className="dpl-pop-new" label="新建">
          <NewMenu rt={rt} world={world} />
        </Popover>
      ) : null}
    </span>
  );
}

const close = (rt) => setHud(rt, { pop: null });

function NewMenu({ rt, world }) {
  const [step, setStep] = useState("menu");
  const can = rt.can();
  const { choices, fromSelection } = newChatChoices(world, rt.selection);
  if (step === "chat") return <ChatStep rt={rt} choices={choices} fromSelection={fromSelection} onBack={() => setStep("menu")} />;
  if (step === "project") return <ProjectStep rt={rt} onBack={() => setStep("menu")} />;
  return (
    <>
      <div className="dpl-pop-h">新建</div>
      <div className="dpl-menu" role="menu" aria-label="新建">
        <button type="button" role="menuitem" autoFocus disabled={!choices.length} onClick={() => setStep("chat")}>
          <Icon name="talk" size={15} />
          <span>新对话</span>
          <small>{choices.length ? "在一座岛上招一个人" : "还没有项目岛"}</small>
        </button>
        {can.newProject ? (
          <button type="button" role="menuitem" onClick={() => setStep("project")}>
            <Icon name="island" size={15} />
            <span>新项目</span>
            <small>选个文件夹，长出一座岛</small>
          </button>
        ) : null}
      </div>
    </>
  );
}

function StepHead({ title, onBack }) {
  return (
    <div className="dpl-pop-hr">
      <button type="button" className="dpl-icon-btn small" aria-label="返回" title="返回" onClick={onBack}><Icon name="back" size={14} /></button>
      <div className="dpl-pop-h">{title}</div>
    </div>
  );
}

/** 新对话: the islands that are projects, the selected one (or the first) on top and focused. */
function ChatStep({ rt, choices, fromSelection, onBack }) {
  const go = (c) => { close(rt); rt.startSession(c.workspaceId); };
  return (
    <>
      <StepHead title="新对话：在哪座岛上？" onBack={onBack} />
      <ScrollArea className="dpl-isle-pick" wrapClassName="dpl-isle-pickw" role="menu" aria-label="选一座岛">
        {choices.map((c, i) => (
          <button key={c.islandId} type="button" role="menuitem" className="dpl-isle-opt" autoFocus={i === 0}
            title={c.path ? `${c.title} · ${c.path}` : c.title} onClick={() => go(c)}>
            <Icon name="island" size={15} />
            <span className="dpl-isle-opt-m">
              <span className="dpl-isle-opt-t">{c.title}</span>
              {c.path ? <span className="dpl-isle-opt-p">{shortPath(c.path, 34)}</span> : null}
            </span>
            {i === 0 && fromSelection ? <em className="dpl-isle-opt-sel">选中的</em> : null}
            <small>{c.people ? `${c.people} 人` : "空岛"}</small>
          </button>
        ))}
      </ScrollArea>
      <p className="dpl-pop-note">{rt.canEmbed() ? "对话在星球上的交谈窗口里打开。第一句话发出去，他就从房子里走出来。" : "会切到 DSH 的对话页。第一句话发出去，他就出现在岛上。"}</p>
    </>
  );
}

/** 新项目: pick a folder (or type its path when DSH cannot open a picker here), DSH adds it, an island grows. */
function ProjectStep({ rt, onBack }) {
  const [phase, setPhase] = useState("idle"); // idle | picking | creating | done
  const [typing, setTyping] = useState(false);
  const [path, setPath] = useState("");
  const [error, setError] = useState(null);
  const [made, setMade] = useState(null);
  const busy = phase === "picking" || phase === "creating";
  const create = async (p) => {
    setPhase("creating");
    setError(null);
    const r = await rt.newProject(p);
    if (r.ok) { setMade(r); setPhase("done"); } else { setError(r.error); setPhase("idle"); }
  };
  const pick = async () => {
    setPhase("picking");
    setError(null);
    const r = await rt.pickFolder();
    if (r.ok) { setPath(r.path); await create(r.path); return; }
    setPhase("idle");
    if (r.cancelled) return;
    setError(r.unavailable ? "这里打不开选文件夹的窗口，直接输入文件夹路径吧。" : `没选成：${r.error}`);
    if (r.unavailable) setTyping(true);
  };
  if (phase === "done" && made) {
    return (
      <>
        <div className="dpl-pop-h">新项目</div>
        <p className="dpl-pop-p good" role="status"><Icon name="check" size={14} />「{made.title}」岛建好了，已经飞过去。</p>
        <p className="dpl-pop-p">岛上还没有人。招第一个人，新对话就在这座岛上开始。</p>
        <div className="dpl-answer">
          <Btn kind="primary" autoFocus onClick={() => { close(rt); rt.startSession(made.workspaceId); }}><Icon name="recruit" size={14} />招第一个人</Btn>
          <Btn onClick={() => close(rt)}>先不用</Btn>
        </div>
      </>
    );
  }
  return (
    <>
      <StepHead title="新项目" onBack={onBack} />
      <p className="dpl-pop-p">选一个文件夹，它就成了 DSH 里的一个项目，星球上长出一座新岛。</p>
      <div className="dpl-answer">
        <Btn kind="primary" autoFocus={!typing} disabled={busy} aria-busy={busy} onClick={pick}>
          <Icon name="folder" size={14} />{phase === "picking" ? "正在等你选…" : phase === "creating" ? "正在建岛…" : "选文件夹…"}
        </Btn>
        {!typing ? <button type="button" className="dpl-link dpl-pop-alt" disabled={busy} onClick={() => setTyping(true)}>或者输入路径</button> : null}
      </div>
      {typing ? (
        <form className="dpl-edit-row dpl-path-f" onSubmit={(e) => { e.preventDefault(); if (!busy && path.trim()) create(path); }}>
          <input autoFocus value={path} placeholder="文件夹的完整路径" aria-label="文件夹路径" spellCheck={false} disabled={busy}
            onChange={(e) => { setPath(e.target.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTyping(false); } }} />
          <Btn kind="small" type="submit" disabled={busy || !path.trim()}>建岛</Btn>
        </form>
      ) : null}
      {error ? <p className="dpl-note bad" role="alert">{error}</p> : null}
    </>
  );
}

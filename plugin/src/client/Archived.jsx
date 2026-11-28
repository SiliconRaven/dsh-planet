// 已归档 (decision 66): the bottom of 小人管理 lists archived conversations (world.archived), folded
// by default, each with 恢复 (DSH's uiWorkspace.unarchiveSession; the person comes back to their
// island). DSH cannot open an archived conversation, so there is no 交谈 until it is restored.
import React, { useState } from "react";
import { hud, toggleIn } from "./hudStore.js";
import { Icon, Portrait } from "./ui.jsx";
import { ago } from "../shared/rules.js";
import { openCtxMenu } from "./ContextMenu.jsx";

const KEY = "archived";
const PAGE = 30;

const matches = (a, q) => !q || [a.name, a.title, a.place].some((s) => typeof s === "string" && s.toLowerCase().includes(q));

export function ArchivedGroup({ rt, world, src, query = "", now = Date.now() }) {
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState({}); // id → "busy" | error text
  const q = query.trim().toLowerCase();
  const list = (world?.archived ?? []).filter((a) => matches(a, q));
  const canRestore = typeof rt.ctx?.uiWorkspace?.unarchiveSession === "function";
  if (!list.length) return null;
  const open = q ? true : hud(rt).open?.[KEY] === true;
  const restore = async (a) => {
    setBusy((b) => ({ ...b, [a.id]: "busy" }));
    try {
      await rt.ctx.uiWorkspace.unarchiveSession(a.id);
      rt.log?.("unarchive");
      setBusy((b) => { const n = { ...b }; delete n[a.id]; return n; });
    } catch (err) {
      rt.fail?.("unarchive", err);
      setBusy((b) => ({ ...b, [a.id]: `没恢复成：${String(err?.message ?? err).slice(0, 60)}` }));
    }
  };
  const label = `已归档 ${list.length} 个对话，不在星球上`;
  return (
    <div className="dpl-grp dpl-arch">
      <button type="button" className="dpl-grp-h" aria-expanded={open} aria-label={label} title={label}
        onClick={() => toggleIn(rt, "open", KEY, open)}>
        <Icon name="chevron" size={12} className="dpl-chev" />
        <Icon name="archive" size={14} className="dpl-grp-ic" />
        <span className="dpl-grp-t">已归档</span>
        <span className="dpl-grp-k">不在星球上</span>
        <span className="dpl-grp-n"><b>{list.length}</b></span>
      </button>
      {open ? (
        <ul className="dpl-rows">
          {list.slice(0, shown).map((a) => {
            const state = busy[a.id];
            const name = a.name ?? "没起名";
            const tip = `${name}\n任务：${a.title}${a.place ? `\n在：${a.place}` : ""}\n归档的对话打不开，恢复后回到岛上`;
            return (
              <li key={a.id} className="dpl-rli">
                <div className="dpl-rrow-w" onContextMenu={(ev) => openCtxMenu(rt, ev, { kind: "archived", id: a.id })}>
                  <div className="dpl-rrow" title={tip}>
                    <Portrait src={src} name={name} look="idle" size={30} />
                    <span className="dpl-rrow-m">
                      <span className="dpl-rrow-1">
                        <b className="dpl-rrow-n">{name}</b>
                        <span className="dpl-rrow-t">{a.title}</span>
                      </span>
                      <span className="dpl-rrow-2">
                        {state && state !== "busy" ? state : `${a.place ? `${a.place} · ` : ""}${a.updatedAt ? `上次动 ${ago(now - a.updatedAt)}` : "归档了"}`}
                      </span>
                    </span>
                  </div>
                  {canRestore ? (
                    <button type="button" className="dpl-rrow-talk" disabled={state === "busy"} aria-label={`恢复 ${name}`}
                      title="恢复：取消归档，回到岛上" onClick={() => restore(a)}>
                      <Icon name="reset" size={15} />
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
          {list.length > shown ? (
            <li className="dpl-rli">
              <button type="button" className="dpl-link" onClick={() => setShown((n) => n + PAGE)}>再显示 {Math.min(PAGE, list.length - shown)} 个</button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

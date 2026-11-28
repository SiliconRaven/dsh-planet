// 请示: what is asked and the 准了 / 不准 buttons, with their in-flight, failed (retry) and done
// states (rt.answer / rt.answerState). Used by the alert cards and the unit panel. Plus 交谈.
import React from "react";
import { Btn, Icon } from "./ui.jsx";
import { setHud } from "./hudStore.js";

const HANDLE_HINT = { question: "有话问你，要在交谈里回答", "plan-review": "交了计划，要在交谈里看" };

/**
 * 交谈: fly there and open the conversation window, or bring it to the front. An apprentice's is its
 * own conversation (a sub-agent's session, as DSH shows it beside its master's: the composer may be
 * read-only, that is DSH's call); talkToMaster goes to the master. A narrow panel docks the
 * conversation where the 改造 panel is: that panel gives the place back (also when it is the
 * conversation already open). Floating windows and the 改造 panel are both shown.
 */
export function talkTo(rt, e) {
  if (!e) return;
  if (rt.chatMode === "dock") setHud(rt, { makeover: null });
  rt.flyTo(e.id);
  rt.openSession(e.id);
}

/** 找主代理: an apprentice's master (e.parentId), flown to and talked to. */
export function talkToMaster(rt, e) {
  if (!e?.parentId) return;
  talkTo(rt, { id: e.parentId });
}

/** What the 请示 is about: the tool and DSH's reason. */
export function AskBox({ toolName, reason, className = "" }) {
  if (!toolName && !reason) return null;
  return (
    <div className={`dpl-ask ${className}`.trim()}>
      {toolName ? <code className="dpl-tool">{toolName}</code> : null}
      {reason ? <span className="dpl-reason">{reason}</span> : null}
    </div>
  );
}

/**
 * 准了 / 不准 for an answerable approval; a note for the ones that are answered in the conversation.
 * small: the alert card's compact buttons.
 */
export function AnswerButtons({ rt, item, small = false, lead = null, children = null }) {
  if (!item) return null;
  const st = rt.answerState(item);
  const pending = st?.state === "pending";
  const done = st?.state === "done";
  const busy = pending || done;
  const size = small ? " small" : "";
  return (
    <>
      <div className={`dpl-answer${size}`}>
        {lead}
        {item.answerable ? (
          <>
            <Btn kind={`ok${size}`} disabled={busy} aria-busy={pending && st.decision === "allowed-once"}
              title="准了（这一次）" onClick={() => rt.answer(item, "allowed-once")}>
              <Icon name="check" size={small ? 13 : 14} />
              {pending && st.decision === "allowed-once" ? "正在准…" : "准了"}
            </Btn>
            <Btn kind={`no${size}`} disabled={busy} aria-busy={pending && st.decision === "rejected"}
              title="不准" onClick={() => rt.answer(item, "rejected")}>
              <Icon name="close" size={small ? 13 : 14} />
              {pending && st.decision === "rejected" ? "正在驳回…" : "不准"}
            </Btn>
          </>
        ) : null}
        {children}
      </div>
      {!item.answerable ? <p className="dpl-note">{HANDLE_HINT[item.kind] ?? "要在交谈里处理"}</p> : null}
      {st?.state === "error" ? <p className="dpl-note bad" role="alert">没成功：{st.error}。再点一次试试。</p> : null}
      {done ? <p className="dpl-note good" role="status">{st.decision === "allowed-once" ? "准了，等他接着干…" : "不准，已经告诉他了"}</p> : null}
    </>
  );
}

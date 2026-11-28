// 通报栏 (docs/M3a-game.md §5): one card per thing that needs you, 请示 > 出事 > 交差, with how long
// it has waited. A card flies there and opens the conversation dock; 请示 cards answer inline.
// 1–9 press the nth card, Space visits them in turn (PlanetPage). Tiny planet areas: icons only.
import React from "react";
import { LOOK_HEX, alertsOf, waitText } from "./hud.js";
import { hud } from "./hudStore.js";
import { AnswerButtons, talkTo } from "./Approvals.jsx";
import { Icon, Kbd, LOOK_ICON, Portrait, ScrollArea, portraitSrc } from "./ui.jsx";
import { modNotices } from "./modWorld.js";
import { ago } from "../shared/rules.js";

/** Open an alert: fly there (the 1–9 keys do the same); 交谈 is the card's own button. */
export function openAlert(rt, a) {
  rt.flyTo(a.id);
}

export function Alerts({ rt, world, now, tiny }) {
  const alerts = alertsOf(world);
  // (other plugins' 通报 come after the people who need you: decision 64)
  const notices = modNotices(rt.mods, rt.modDismissed);
  if (!alerts.length && !notices.length) return null;
  const src = portraitSrc(rt);
  const selId = rt.selection?.kind === "person" ? rt.selection.id : null;
  const last = hud(rt).lastAlert;
  return (
    <section className={`dpl-alerts dpl-hud${tiny ? " tiny" : ""}`} data-tour="alerts" aria-label={`通报：${alerts.length} 件事等你${notices.length ? `，插件发来 ${notices.length} 条` : ""}`}>
      <div className="dpl-alerts-h dpl-panel" title="空格：轮流飞到要你处理的人；1–9：打开第几张">
        <Icon name="bell" size={14} />
        {tiny ? null : <span>通报</span>}
        <b>{alerts.length + notices.length}</b>
        {tiny ? null : <span className="dpl-alerts-hint"><Kbd>空格</Kbd>轮流看</span>}
      </div>
      <ScrollArea as="ol" className="dpl-alerts-list" wrapClassName="dpl-alerts-lw">
        {alerts.map((a, i) => (
          <AlertCard key={a.key} rt={rt} a={a} n={i + 1} now={now} src={src} tiny={tiny}
            active={selId === a.id || last === a.key} />
        ))}
        {notices.map((m) => <ModNotice key={`mod:${m.seq}`} rt={rt} m={m} now={now} tiny={tiny} />)}
      </ScrollArea>
    </section>
  );
}

function AlertCard({ rt, a, n, now, src, tiny, active }) {
  const wait = a.since ? waitText(now - a.since) : "";
  const label = `${a.name} ${a.word}：${a.text}${wait ? `，等了 ${wait}` : ""}`;
  return (
    <li className={`dpl-alert dpl-panel k-${a.kind}${active ? " active" : ""}`} style={{ "--c": LOOK_HEX[a.state] }}>
      <button type="button" className="dpl-alert-main" aria-label={`${label}。点一下飞过去`}
        title={`${label}\n任务：${a.title}${a.islandTitle ? ` · ${a.islandTitle}` : ""}\n点一下飞过去${n <= 9 ? `（${n}）` : ""}，右上角交谈`}
        onClick={() => openAlert(rt, a)}>
        <span className="dpl-alert-pt">
          <Portrait src={src} name={a.name} look={a.state} size={tiny ? 34 : 32} badge={tiny} />
          {n <= 9 ? <Kbd className="dpl-alert-k">{n}</Kbd> : null}
        </span>
        {tiny ? null : (
          <span className="dpl-alert-m">
            <span className="dpl-alert-1">
              <b className="dpl-alert-n">{a.name}</b>
              <span className="dpl-alert-w"><Icon name={LOOK_ICON[a.state]} size={12} />{a.word}</span>
              {wait ? <span className="dpl-alert-t" title={`等了 ${wait}`}>{wait}</span> : null}
            </span>
            <span className="dpl-alert-2">
              {a.item?.toolName ? <code className="dpl-tool">{a.item.toolName}</code> : null}
              {a.text}
            </span>
          </span>
        )}
      </button>
      {tiny ? null : (
        <button type="button" className="dpl-icon-btn small dpl-alert-talk" aria-label={`和${a.name}交谈`} title="交谈"
          onClick={() => talkTo(rt, { id: a.id, sub: false })}>
          <Icon name="talk" size={13} />
        </button>
      )}
      {a.kind === "ask" && !tiny && a.item?.answerable ? (
        <div className="dpl-alert-f"><AnswerButtons rt={rt} item={a.item} small /></div>
      ) : null}
    </li>
  );
}

const MOD_LEVEL = { info: ["bell", "#7B61FF"], good: ["check", "#2f9e6a"], warn: ["warn", "#d9822b"] };

/** A 通报 from another plugin: who sent it, what, when; it can point at a person or an island. */
function ModNotice({ rt, m, now, tiny }) {
  const [icon, color] = MOD_LEVEL[m.level] ?? MOD_LEVEL.info;
  const go = () => {
    if (m.sessionId) rt.flyTo(m.sessionId);
    else if (m.workspaceId) rt.focus?.(`ws:${m.workspaceId}`);
  };
  const dismiss = () => {
    rt.modDismissed ??= new Set();
    rt.modDismissed.add(m.seq);
    rt.emit();
  };
  const when = m.at ? ago(now - m.at) : "";
  const label = `插件 ${m.from}：${m.text}`;
  return (
    <li className="dpl-alert dpl-panel k-mod" style={{ "--c": color }}>
      <button type="button" className="dpl-alert-main" aria-label={label}
        title={[label, when, m.sessionId || m.workspaceId ? "点一下过去看看" : ""].filter(Boolean).join("\n")} onClick={go}>
        <span className="dpl-mod-ic" style={{ color }}><Icon name={icon} size={tiny ? 16 : 15} /></span>
        {tiny ? null : (
          <span className="dpl-alert-m">
            <span className="dpl-alert-1">
              <b className="dpl-alert-n">{m.from}</b>
              <span className="dpl-alert-w">插件</span>
              {when ? <span className="dpl-alert-t">{when}</span> : null}
            </span>
            <span className="dpl-alert-2">{m.text}</span>
          </span>
        )}
      </button>
      <button type="button" className="dpl-icon-btn small dpl-mod-x" aria-label="收起这条" title="收起这条" onClick={dismiss}>
        <Icon name="close" size={12} />
      </button>
    </li>
  );
}

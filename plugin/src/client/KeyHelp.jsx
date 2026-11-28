// The ? card: every key the planet page answers to (keys.js SHORTCUTS), old and new. Opened with ? or
// the bottom row's keyboard button; ? again, Esc or a press outside closes it.
import React from "react";
import { setHud } from "./hudStore.js";
import { CAMERA_SHORTCUTS, SHORTCUTS } from "./keys.js";
import { Icon, Kbd } from "./ui.jsx";

export function KeyHelp({ rt }) {
  const close = () => setHud(rt, { keys: false });
  const groups = [...SHORTCUTS, ...CAMERA_SHORTCUTS];
  return (
    <div className="dpl-keys-back" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <section className="dpl-keys dpl-hud dpl-panel" role="dialog" aria-label="快捷键">
        <header className="dpl-keys-h">
          <Icon name="keys" size={17} className="dpl-keys-ic" />
          <h2>快捷键</h2>
          <button type="button" className="dpl-icon-btn" aria-label="关闭" title="关闭（Esc）" onClick={close}><Icon name="close" /></button>
        </header>
        <div className="dpl-keys-g">
          {groups.map((g) => (
            <div key={g.group} className="dpl-keys-col">
              <h3>{g.group}</h3>
              <dl>
                {g.items.map((x) => (
                  <div key={x.action} className="dpl-keys-r">
                    <dt>{x.keys.map((k, i) => (k === "–" ? <span key={i} className="dpl-keys-to">–</span> : <Kbd key={i}>{k}</Kbd>))}</dt>
                    <dd>{x.label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <p className="dpl-keys-f">在星球上按就行；正在打字、或者在交谈窗口里时不算。看岛时 WASD / Q E / R F 用于控制视角，全景下 A E D 跳到对应状态的小人。带 Ctrl 的留给 DSH（比如 Ctrl+K 搜索）。</p>
      </section>
    </div>
  );
}

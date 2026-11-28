// Bottom-left dock (回到全景 · 星球（有插件的星球时）· 小人: 模型 + 动作 · 侧栏 · 全屏 · 快捷键) and the
// empty-state sign. Day and night moved to the clock in the top bar (TopBar.jsx). children: what follows
// the buttons in the bottom row (the chips of minimized conversations, ChatWindows.jsx ChatTray).
import React, { useEffect } from "react";
import { hud, setHud } from "./hudStore.js";
import { Popover } from "./Popover.jsx";
import { PlanetSwitch } from "./PlanetSwitch.jsx";
import { Btn, Icon } from "./ui.jsx";

export function Controls({ rt, compact, world = null, children = null }) {
  const freeCam = Boolean(rt.settings?.freeCamera);
  return (
    <div className={`dpl-dock${compact ? " compact" : ""}`}>
      <button type="button" className="dpl-hud dpl-panel dpl-dock-b" title="回到全景（Esc，或双击空白处）" aria-label="回到全景" onClick={() => rt.overview()}>
        <Icon name="globe" /><span className="dpl-dock-t">回到全景</span>
      </button>
      <PlanetSwitch rt={rt} world={world} compact={compact} />
      <button type="button" className={`dpl-hud dpl-panel dpl-dock-b dpl-freecam-b${freeCam ? " on" : ""}`}
        data-tour="freecam" aria-pressed={freeCam} aria-label="自由视角"
        title={freeCam ? "自由视角已开：点小人、岛、通报只平滑移过去，不锁定跟随（看岛时右键/中键或 WASD 平移）" : "自由视角已关：点小人会跟随移动；点一下开启自由视角"}
        onClick={() => rt.toggleFreeCamera()}>
        <Icon name="compass" /><span className="dpl-dock-t">自由视角</span><i className="dpl-freecam-dot" aria-hidden="true" />
      </button>
      <LookButton rt={rt} compact={compact} />
      <button type="button" className="dpl-hud dpl-panel dpl-dock-b icon" title="收起或展开 DSH 左侧栏（Ctrl+B 也可以）" aria-label="收起或展开左侧栏" onClick={() => rt.toggleSidebar()}>
        <Icon name="sidebar" />
      </button>
      <button type="button" className="dpl-hud dpl-panel dpl-dock-b icon" title="全屏（再按一次退出）" aria-label="全屏" onClick={() => rt.toggleFullscreen()}>
        <Icon name="expand" />
      </button>
      <button type="button" className="dpl-hud dpl-panel dpl-dock-b icon" title="快捷键（?）" aria-label="快捷键" aria-keyshortcuts="?" aria-expanded={hud(rt).keys}
        onClick={() => setHud(rt, { keys: !hud(rt).keys, pop: null })}>
        <Icon name="keys" />
      </button>
      {children}
    </div>
  );
}

/**
 * 小人: which model (character pack, with its preview picture) and which moves (animation set).
 * Picking one switches the planet's people at once and is remembered.
 */
function LookButton({ rt, compact }) {
  const L = rt.look;
  const { models, anims } = rt.packs;
  const model = models.find((m) => m.id === L.pack) ?? models[0];
  const busy = L.packState === "loading" || L.animsState === "loading";
  const open = hud(rt).pop === "look";
  const label = (x) => (x.source === "user" ? `${x.name}（我的）` : x.name);
  // an error note stays for a few seconds
  useEffect(() => {
    if (!L.error) return undefined;
    const t = setTimeout(() => rt.clearLookError(), 6000);
    return () => clearTimeout(t);
  }, [L.error, L.errorAt]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className="dpl-popw" data-pop="look">
      <button type="button" className={`dpl-hud dpl-panel dpl-dock-b dpl-look-b${busy ? " busy" : ""}`} aria-haspopup="dialog" aria-expanded={open}
        title={rt.packs.state === "error" ? `没读到模型和动作列表（${rt.packs.error ?? "出错"}），只能用内置的` : `小人：${model.name}，点一下换模型和动作`}
        onClick={() => setHud(rt, { pop: open ? null : "look" })}>
        <span className={`dpl-thumb${model.preview ? "" : " none"}`} aria-hidden="true">
          {model.preview ? <img src={model.preview} alt="" draggable={false} /> : <Icon name="chibi" size={18} />}
          {busy ? <i className="dpl-spin" /> : null}
        </span>
        {compact ? null : <span className="dpl-dock-t">小人</span>}
        <Icon name="chevron" size={12} className="dpl-chev up" />
      </button>
      {open ? (
        <Popover rt={rt} id="look" className="dpl-pop-look" label="小人">
          <div className="dpl-pop-h">小人</div>
          <label className="dpl-pick">
            <span className="dpl-pick-l">模型</span>
            <span className={`dpl-thumb big${model.preview ? "" : " none"}`} aria-hidden="true">
              {model.preview ? <img src={model.preview} alt="" draggable={false} /> : <Icon name="chibi" size={22} />}
              {L.packState === "loading" ? <i className="dpl-spin" /> : null}
            </span>
            <span className="dpl-select">
              <select aria-label="模型" value={models.some((m) => m.id === L.pack) ? L.pack : model.id} onChange={(e) => rt.choosePack(e.target.value)}>
                {models.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
              </select>
              <Icon name="chevron" size={12} className="dpl-pick-v" />
            </span>
          </label>
          <label className="dpl-pick">
            <span className="dpl-pick-l">动作</span>
            <span className="dpl-select">
              <select aria-label="动作" value={anims.some((a) => a.id === L.anims) ? L.anims : "default"} onChange={(e) => rt.chooseAnims(e.target.value)}>
                {anims.map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}
              </select>
              <Icon name="chevron" size={12} className="dpl-pick-v" />
            </span>
            {L.animsState === "loading" ? <i className="dpl-spin small" /> : null}
          </label>
          <p className="dpl-pop-note">换一套，岛上所有人都跟着变。</p>
        </Popover>
      ) : null}
      {L.error ? <div className="dpl-look-err" role="alert">{L.error}</div> : null}
    </span>
  );
}

export function EmptyState({ rt }) {
  return (
    <div className="dpl-empty dpl-hud" role="region" aria-label="星球上还没有岛">
      <div className="dpl-sign-board">
        <strong>第一座岛还没升起</strong>
        <span>每座岛对应一个项目。先新建一个对话，你的第一座岛就会浮出海面。</span>
        <Btn kind="big" onClick={() => rt.startSession()}><Icon name="plus" size={15} />新建对话</Btn>
      </div>
      <div className="dpl-sign-posts" aria-hidden="true"><i /><i /></div>
    </div>
  );
}

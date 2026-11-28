// Top bar (docs/M3a-game.md §5): the counts in game words (干活 · 请示 · 出事 · 交差), 新建 (新对话 /
// 新项目, NewMenu.jsx), the 找人 button and the world's clock, which also switches day and night. A
// count is a jump button: each click flies to the next person in that state, most recent first and
// round again, and selects them; 干活 also opens their conversation window (rt.cycleState). The
// tooltip says who is next and where in the round that is.
import React, { useEffect, useId, useState } from "react";
import { LOOK_HEX, WORD, clockOf, rosterById } from "./hud.js";
import { hud, setHud } from "./hudStore.js";
import { Icon, Kbd, LOOK_ICON } from "./ui.jsx";
import { Popover } from "./Popover.jsx";
import { NewButton } from "./NewMenu.jsx";
import { LauncherButton, SettingsButton } from "./Launcher.jsx";
import { openMakeover } from "./Makeover.jsx";
import { toggleInteractMode } from "./buildActions.js";
import { MANUAL_BUILD } from "./features.js";
import { indexOf } from "./lookup.js";
import { formatToken } from "./wallet.js";

const COUNTS = ["working", "waiting", "error", "done"];
const DAY_MODES = [["auto", "自动", "跟着本地时间"], ["day", "白天", "一直是白天"], ["night", "夜晚", "一直是夜里"]];
export const FIND_KEY = "/";

function useTick(ms) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export function TopBar({ rt, world, tight }) {
  return (
    <div className="dpl-topbar">
      {world.empty ? null : (
        <div className="dpl-res dpl-hud dpl-panel" role="toolbar" aria-label="小人在干什么">
          {COUNTS.map((s) => {
            const ids = world.byState[s] ?? [];
            const n = world.counts[s] ?? ids.length;
            const word = WORD[s];
            const next = rt.peekCycle(s);
            const who = next ? rosterById(world).get(next.id)?.name : null;
            const tip = next
              ? `下一个：${next.index + 1}/${next.total}${who ? ` · ${who}` : ""}\n点一下飞过去（最近的在前，轮着来）`
              : `没有人在${word}`;
            return (
              <button key={s} type="button" className={`dpl-res-i${n ? "" : " zero"}`} style={{ "--c": LOOK_HEX[s] }}
                disabled={!ids.length} aria-label={`${word} ${n} 人${next ? `，点一下飞到下一个（${next.index + 1}/${next.total}）` : ""}`}
                title={tip} onClick={() => rt.cycleState(s)}>
                <Icon name={LOOK_ICON[s]} size={15} className="dpl-res-ic" />
                {tight ? null : <span className="dpl-res-l">{word}</span>}
                <b className="dpl-res-n">{n}</b>
              </button>
            );
          })}
        </div>
      )}
      <div className="dpl-topbar-r">
        {world.empty ? null : (
          <span className="dpl-tour-group" data-tour="inspect-build">
            <InspectButton rt={rt} tight={tight} />
            {MANUAL_BUILD ? <BuildButton rt={rt} world={world} tight={tight} /> : null}
          </span>
        )}
        {world.empty ? null : <CustomButton rt={rt} world={world} tight={tight} />}
        <LauncherButton rt={rt} tight={tight} />
        <NewButton rt={rt} world={world} tight={tight} />
        {world.empty ? null : (
          <button type="button" className="dpl-hud dpl-panel dpl-find-btn" aria-haspopup="dialog" aria-keyshortcuts={FIND_KEY}
            title={`找人（${FIND_KEY}）：输入名字、任务或岛名`} onClick={() => setHud(rt, { finder: true, pop: null })}>
            <Icon name="search" size={15} />
            {tight ? null : <span>找人</span>}
            {tight ? null : <Kbd>{FIND_KEY}</Kbd>}
          </button>
        )}
        <Clock rt={rt} tight={tight} />
        <WalletButton rt={rt} />
        <SettingsButton rt={rt} tight={tight} />
      </div>
    </div>
  );
}

function WalletDetails({ wallet, id }) {
  const { earned } = wallet;
  const rows = [
    ["余额", wallet.infinite ? "∞" : formatToken(wallet.balance)],
    ["未缓存输入", formatToken(earned.in)],
    ["输出", formatToken(earned.out)],
    ["缓存读取", formatToken(earned.cacheRead)],
    ["缓存写入", formatToken(earned.cacheWrite)],
    ["累计用量", formatToken(earned.total)],
    ["倍率", `${wallet.multiplier}×`],
    ["已花", formatToken(wallet.spent)],
  ];
  return (
    <div id={id} data-wallet-details>
      <div className="dpl-pop-h">Token 钱包</div>
      <dl className="dpl-wallet-rows">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
  );
}

function WalletButton({ rt }) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const { wallet } = rt;
  const pop = hud(rt).pop;
  const open = pop === "wallet";
  if (!wallet) return null;
  const balance = wallet.infinite ? "∞" : formatToken(wallet.balance, true);
  const preview = !pop && !dismissed && (hovered || focused);
  return (
    <span className="dpl-popw dpl-wallet" data-pop="wallet"
      onMouseEnter={() => { setHovered(true); setDismissed(false); }} onMouseLeave={() => setHovered(false)}>
      <button type="button" className="dpl-hud dpl-panel dpl-wallet-button" data-wallet-trigger
        aria-label={`Token 余额 ${wallet.infinite ? "无限" : formatToken(wallet.balance)}，查看明细`}
        aria-haspopup="dialog" aria-expanded={open} aria-describedby={open ? undefined : id}
        onFocus={() => { setFocused(true); setDismissed(false); }} onBlur={() => setFocused(false)}
        onClick={() => { setDismissed(open); setHud(rt, { pop: open ? null : "wallet" }); }}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !open && !preview) return;
          setDismissed(true);
          if (open) setHud(rt, { pop: null });
          event.stopPropagation();
        }}>
        <Icon name="token" size={16} />
        <b>{balance}</b>
      </button>
      {open ? (
        <Popover rt={rt} id="wallet" className="dpl-wallet-pop" label="Token 钱包">
          <WalletDetails wallet={wallet} />
        </Popover>
      ) : (
        <div className="dpl-pop dpl-hud dpl-panel dpl-wallet-pop" role="tooltip" hidden={!preview}>
          <WalletDetails wallet={wallet} id={id} />
        </div>
      )}
    </span>
  );
}

/**
 * The island 自定义 is for: the selected one (or the selected person's), the one zoomed in on, else
 * the busiest project. Never the raft.
 */
export function islandToCustomize(rt, world) {
  const ix = indexOf(world);
  const ok = (id) => { const isl = id ? ix.islandById.get(id) : null; return isl && isl.kind !== "raft" && isl.style ? isl : null; };
  const sel = rt.selection;
  const fromSel = sel?.kind === "island" ? ok(sel.islandId) : sel?.kind === "person" ? ok(ix.personById?.get(sel.id)?.islandId ?? world.people.find((p) => p.id === sel.id)?.islandId) : null;
  if (fromSel) return fromSel;
  const zoomed = rt.call?.("isZoomed") ? ok(rt.call("focusedIslandId")) : null;
  if (zoomed) return zoomed;
  const count = (id) => world.people.filter((p) => p.islandId === id).length;
  return [...world.islands].filter((i) => ok(i.id)).sort((a, b) => (b.kind === "workspace") - (a.kind === "workspace") || count(b.id) - count(a.id))[0] ?? null;
}

/** 查看模式 (I): 悬停建筑描边高亮，点击查看建筑详情。 */
function InspectButton({ rt, tight }) {
  const on = hud(rt).interactMode === "inspect";
  return (
    <button type="button" className={`dpl-hud dpl-panel dpl-new-btn dpl-mode-btn${on ? " on" : ""}`} aria-pressed={on} aria-keyshortcuts="I"
      title={on ? "退出查看模式（I / Esc）" : "查看模式（I）：悬停高亮任意建筑，点击查看详情"}
      onClick={() => toggleInteractMode(rt, "inspect")}>
      <Icon name="eye" size={15} />
      {tight ? null : <span>查看</span>}
      {tight ? null : <Kbd>I</Kbd>}
    </button>
  );
}

/** 建造模式 (B): 打开模型列表摆放模型，移动/旋转/删除已有建筑。 */
function BuildButton({ rt, world, tight }) {
  const on = hud(rt).interactMode === "build";
  const target = islandToCustomize(rt, world);
  return (
    <button type="button" className={`dpl-hud dpl-panel dpl-new-btn dpl-mode-btn${on ? " on" : ""}`} aria-pressed={on} aria-keyshortcuts="B" disabled={!target && !on}
      title={on ? "退出建造模式（B / Esc）" : target ? `建造模式（B）：在「${target.title}」上摆放、移动或删除建筑` : "没有能建造的岛"}
      onClick={() => toggleInteractMode(rt, "build")}>
      <Icon name="build" size={15} />
      {tight ? null : <span>建造</span>}
      {tight ? null : <Kbd>B</Kbd>}
    </button>
  );
}

/** 自定义: the island's look, plan, presets, models, or hand it to the AI (Makeover.jsx). */
function CustomButton({ rt, world, tight }) {
  const mk = hud(rt).makeover;
  const target = islandToCustomize(rt, world);
  const draftIsland = (world.allIslands ?? world.islands ?? []).find((i) => i?.blueprint?.draft) ?? null;
  const pick = target?.blueprint?.draft ? target : (mk ? target : (draftIsland ?? target));
  const hasDraft = Boolean(draftIsland);
  return (
    <button type="button" className={`dpl-hud dpl-panel dpl-new-btn dpl-custom-btn${mk ? " on" : ""}${hasDraft ? " has-draft" : ""}`} data-tour="custom" aria-expanded={!!mk} disabled={!pick && !mk}
      title={mk ? "关上自定义" : hasDraft ? `「${draftIsland.title}」有 AI 改岛草稿，点一下打开查看` : pick ? `自定义「${pick.title}」：换预设、配色、版本（先选中一座岛就改那座）` : "没有能自定义的岛"}
      onClick={() => (mk ? setHud(rt, { makeover: null }) : openMakeover(rt, pick.id))}>
      <Icon name="brush" size={15} />
      {tight ? null : <span>自定义</span>}
      {hasDraft ? <span className="dpl-custom-dot" aria-hidden="true" /> : null}
    </button>
  );
}

/** The scene's hour: the local time, or noon / late evening when day or night is fixed. */
const hourOf = (mode) => {
  if (mode === "day") return 12;
  if (mode === "night") return 22.5;
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

function Clock({ rt, tight }) {
  useTick(15000);
  const mode = rt.dayMode;
  const c = clockOf(hourOf(mode));
  const open = hud(rt).pop === "day";
  const fixed = mode !== "auto";
  return (
    <span className="dpl-popw" data-pop="day">
      <button type="button" className="dpl-hud dpl-panel dpl-clock" aria-haspopup="true" aria-expanded={open}
        title={`${c.text} ${c.phase}${fixed ? `（固定为${mode === "day" ? "白天" : "夜晚"}）` : "（跟着本地时间）"}，点一下换昼夜`}
        onClick={() => setHud(rt, { pop: open ? null : "day" })}>
        <Icon name={c.night ? "moon" : "sun"} size={16} className="dpl-clock-ic" />
        <b className="dpl-clock-t">{c.text}</b>
        {tight ? null : <span className="dpl-clock-p">{c.phase}</span>}
        {fixed && !tight ? <span className="dpl-clock-fix">固定</span> : null}
        {tight ? null : <Icon name="chevron" size={12} className="dpl-chev" />}
      </button>
      {open ? (
        <Popover rt={rt} id="day" className="dpl-pop-day" label="昼夜">
          <div className="dpl-pop-h">昼夜</div>
          <div role="radiogroup" aria-label="昼夜" className="dpl-radios">
            {DAY_MODES.map(([k, label, hint]) => (
              <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => { rt.setDayMode(k); setHud(rt, { pop: null }); }}>
                <Icon name={k === "night" ? "moon" : k === "day" ? "sun" : "clock"} size={15} />
                <span>{label}</span>
                <small>{hint}</small>
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </span>
  );
}

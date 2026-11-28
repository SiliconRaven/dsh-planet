// 改造 (docs/M3b-world.md §4.4, §10): change an island's look. Docked on the right of the planet;
// conversation windows keep floating over what is left of it. Only a narrow panel, where the front
// conversation is docked on the right too, gives it the place while open (the conversation stays
// mounted, hidden, as a chip; 「回到交谈」 or Esc brings it back). Presets on top, then one row of
// chips per dimension; every pick goes straight to rt.setIslandStyle, so the planet changes as you
// pick. The look shown is resolved here from rt.islandStyles (the World pushed to the engine may
// still be the one from before the pick).
import React, { useEffect, useRef, useState } from "react";
import { AI_ISLAND, ISLAND_KNOBS, MODEL_LIBRARY } from "./features.js";
import { EXTRAS, PALETTES, PRESETS, defaultStyle, resolveStyle } from "../shared/styles.js";
import { GROWTH_MULTS, LEVELS, SIZE_K_MAX, TOKENS_PER_POINT, normGrowth, sizeKFloor } from "../shared/growth.js";
import { BIOME_LOOK, DIMS, MAX_EXTRAS, STYLE_ICONS, levelText, lookLabel, presetOf, styleSummary, toggleExtra, tokenText } from "./islandUi.js";
import { hud, setHud } from "./hudStore.js";
import { rosterById } from "./hud.js";
import { indexOf } from "./lookup.js";
import { House, IslandArt } from "./IslandArt.jsx";
import { Btn, Icon, ScrollArea } from "./ui.jsx";
import { Radios, RangeRow, Roving, StyleIcon } from "./mkParts.jsx";
import { PlanTab } from "./CustomPlan.jsx";
import { PresetsTab } from "./CustomPresets.jsx";
import { AiTab, ModelsTab } from "./CustomModels.jsx";
import { HistoryTab } from "./CustomHistory.jsx";
import { DraftBar } from "./DraftBar.jsx";
import { islandBp, setIslandLook } from "./bpEdit.js";

/** The 自定义 panel's tabs. */
export const MK_TABS = [
  ...(ISLAND_KNOBS ? [] : [{ id: "presets", label: "预设", icon: "book" }]),
  { id: "look", label: ISLAND_KNOBS ? "外观" : "配色", icon: "brush" },
  ...(ISLAND_KNOBS ? [{ id: "plan", label: "规划", icon: "island" }, { id: "presets", label: "预设", icon: "book" }] : []),
  ...(ISLAND_KNOBS || MODEL_LIBRARY ? [{ id: "models", label: "模型", icon: "folder" }] : []),
  ...(AI_ISLAND ? [{ id: "ai", label: "让 AI 改", icon: "spark" }] : []),
  { id: "history", label: "版本", icon: "clock" },
];

const after2Frames = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

/** Open the panel for an island (on a tab) and bring the island into view once the panel has made room. */
export function openMakeover(rt, islandId, tab) {
  if (hud(rt).interactMode === "build") {
    rt.call("setInteractMode", "normal");
    rt.call("setBuildTool", null);
  }
  setHud(rt, {
    makeover: { islandId, at: Date.now() },
    ...(hud(rt).interactMode === "build" ? { interactMode: "normal", buildTool: null, buildGhost: null } : {}),
    ...(tab ? { mkTab: tab } : {}), pop: null, drawer: false,
  });
  after2Frames(() => rt.call("focusIsland", islandId));
}

/** Close the panel; focus goes back to the island card's 改造 button when there is one. */
export function closeMakeover(rt, { refocus = true } = {}) {
  rt.setGrowthPreview?.(null, null);
  if (!hud(rt).makeover) return;
  setHud(rt, { makeover: null });
  if (refocus) after2Frames(() => document.querySelector(".dpl-mk-open")?.focus({ preventScroll: true }));
}

/** The open makeover, if its island is still there (and is not the raft: it stays a raft). */
export function activeMakeover(rt, world) {
  const mk = hud(rt).makeover;
  if (!mk || !world) return null;
  const isl = indexOf(world).islandById.get(mk.islandId);
  return isl && isl.style !== null && isl.kind !== "raft" ? mk : null;
}

/**
 * Keep the panel honest, every render of the page: a docked conversation (narrow panel) opened or
 * brought to the front after it takes the place back; its island gone closes it; selecting another
 * island moves it there.
 */
export function useMakeoverRules(rt) {
  useEffect(() => {
    const mk = hud(rt).makeover;
    const w = rt.world;
    if (!mk || !w) {
      if (rt.growthPreview) rt.setGrowthPreview?.(null, null);
      return;
    }
    if (rt.chatMode === "dock" && rt.chat && rt.chat.at > mk.at) {
      rt.setGrowthPreview?.(null, null);
      setHud(rt, { makeover: null });
      return;
    }
    if (!activeMakeover(rt, w)) {
      rt.setGrowthPreview?.(null, null);
      setHud(rt, { makeover: null });
      return;
    }
    if (rt.growthPreview && rt.growthPreview.islandId !== mk.islandId) {
      rt.setGrowthPreview?.(null, null);
    }
    const sel = rt.selection;
    if (sel?.kind === "island" && sel.islandId !== mk.islandId) {
      const isl = indexOf(w).islandById.get(sel.islandId);
      if (isl && isl.kind !== "raft" && isl.style) {
        rt.setGrowthPreview?.(null, null);
        setHud(rt, { makeover: { islandId: sel.islandId, at: mk.at } });
      }
    }
  });
}

function DimRow({ dim, value, def, set }) {
  const ids = Object.keys(dim.table);
  const checked = Math.max(0, ids.indexOf(value));
  const labelId = `dpl-mk-${dim.key}`;
  return (
    <section className="dpl-mk-sec">
      <h3 className="dpl-mk-l" id={labelId}>{dim.label}</h3>
      <Roving role="radiogroup" aria-labelledby={labelId} className="dpl-chips" selectOnMove>
        {ids.map((id, i) => {
          const name = dim.table[id].name;
          return (
            <button key={id} type="button" role="radio" data-roving aria-checked={id === value} tabIndex={i === checked ? 0 : -1}
              className="dpl-chip" title={id === def ? `${name}（这座岛默认的）` : name} onClick={() => { if (id !== value) set({ [dim.key]: id }); }}>
              <StyleIcon d={STYLE_ICONS[dim.key][id]} color={dim.key === "biome" ? BIOME_LOOK[id]?.ic : null} />
              <span>{name}</span>
            </button>
          );
        })}
      </Roving>
    </section>
  );
}

const MULT_NAMES = { 0.5: "慢", 1: "标准", 2: "快", 4: "很快", 8: "极快" };
const SIZE_TROUBLE = {
  restart: "读项目大小要先重启一次 DSH",
  unreachable: "WSL 里的项目读不到大小",
  "not-a-folder": "这座岛没有项目文件夹",
  failed: "没读到项目大小",
  pending: "正在数项目里的文件",
};
/**
 * 发展 (docs/M3b-world.md §13). Three things grow an island: the tokens its conversations wrote set
 * its level (automatically, times a growth multiplier — higher needs fewer — or by hand, any level),
 * its project's files its size, its conversations its homes. The style stays whatever the level: each
 * style builds its own infrastructure.
 */
function GrowthRow({ rt, island }) {
  const raw = rt.islandGrowth[island.id] ?? null;
  const set = normGrowth(raw);
  const g = island.growth, dev = g?.dev;
  const realLv = g?.realLevel ?? g?.level ?? 1;
  const realLvName = g?.realLevelName ?? g?.levelName ?? "";
  const change = (partial) => rt.setIslandGrowth(island.id, partial);
  const nextName = g && realLv < LEVELS.length ? LEVELS[realLv].name : null;
  let level = null, size = null;
  if (g && dev) {
    const wrote = `对话共写了 ${tokenText(dev.tokens)} token${dev.estimated ? "（按回合估算，DSH 重启后按实数）" : ""}`;
    if (set.mode === "manual") level = `手动定在 ${realLv} 级 ${realLvName}。${wrote}，本来是 ${dev.work} 点。`;
    else {
      const now = `${wrote} → ${dev.work} 点${set.mult !== 1 ? ` × ${set.mult} = ${g.points} 点` : ""}`;
      const more = g.next !== null && nextName ? `再写 ${tokenText((g.next / set.mult) * TOKENS_PER_POINT)} token 升到 ${nextName}` : "已经是最高级";
      level = `${now}，${more}。`;
    }
    const homes = `${island.residents ?? 0} 个对话，${g.houses?.length ?? 0} 栋房子`;
    size = Number.isFinite(dev.projectFiles)
      ? `岛的大小：项目 ${dev.projectFiles} 个文件${dev.projectSource === "git" ? "（git 跟踪的）" : ""}；${homes}。`
      : `岛的大小：${SIZE_TROUBLE[dev.projectError] ?? SIZE_TROUBLE.failed}，先按对话数；${homes}。`;
  }
  return (
    <section className="dpl-mk-sec">
      <h3 className="dpl-mk-l" id="dpl-mk-dev">发展<small>等级看对话写了多少，岛的大小看项目，房子看对话数</small></h3>
      <Radios labelId="dpl-mk-dev-m" label="等级" value={set.mode} onPick={(mode) => change(mode === "manual" ? { mode, level: realLv } : { mode })}
        items={[{ id: "auto", label: "自动成长", title: "对话写得越多，基建越发达" }, { id: "manual", label: "手动设定", title: "自己定等级，不再自动变" }]} />
      {set.mode === "manual" ? (
        <Radios labelId="dpl-mk-dev-l" label="定在" value={set.level} onPick={(lv) => change({ level: lv })}
          items={LEVELS.map((l) => ({ id: l.level, label: `${l.level} ${l.name}` }))} />
      ) : (
        <Radios labelId="dpl-mk-dev-x" label="成长倍率" small="越高，升级需要写的越少" value={set.mult} onPick={(mult) => change({ mult })}
          items={GROWTH_MULTS.map((m) => ({ id: m, label: `×${m} ${MULT_NAMES[m]}` }))} />
      )}
      <RangeRow id="dpl-mk-size" label="岛的大小" small={`默认跟着岛上的房子走；往小调更紧凑（房子越多能缩得越少，要放得下每一栋），往大调更空旷`}
        min={Math.round(sizeKFloor(g?.houses?.length ?? 2) * 100)} max={Math.round(SIZE_K_MAX * 100)} step={5} value={set.sizeK !== 1 ? Math.round(set.sizeK * 100) : null} def={100}
        fmt={(v) => `${v}%`} clearText="跟着内容" onChange={(v) => change({ sizeK: v / 100 })} onClear={() => change({ sizeK: 1 })} />
      {level ? <p className="dpl-note dpl-mk-dev-s" role="status">{level}</p> : null}
      {size ? <p className="dpl-note dpl-mk-dev-s">{size}</p> : null}
      {raw ? (
        <button type="button" className="dpl-link" onClick={() => change(null)}>恢复默认（自动 · ×1 · 大小跟着内容）</button>
      ) : null}
    </section>
  );
}

function PaletteRow({ style, def, set }) {
  const pals = PALETTES[style.houseStyle] ?? [];
  const defPal = def.palette % pals.length; // what resolveStyle keeps when the palette is not picked
  return (
    <section className="dpl-mk-sec">
      <h3 className="dpl-mk-l" id="dpl-mk-pal">配色<small>屋顶 · 墙 · 门窗</small></h3>
      <Roving role="radiogroup" aria-labelledby="dpl-mk-pal" className="dpl-chips" selectOnMove>
        {pals.map((p, i) => (
          <button key={p.name} type="button" role="radio" data-roving aria-checked={i === style.palette} tabIndex={i === style.palette ? 0 : -1}
            className="dpl-chip pal" title={i === defPal ? `${p.name}（这座岛默认的）` : p.name} onClick={() => { if (i !== style.palette) set({ palette: i }); }}>
            <svg className="dpl-sw" viewBox="-9.5 -16.5 19 17.5" aria-hidden="true"><House kind={style.houseStyle} pal={p} /></svg>
            <span>{p.name}</span>
          </button>
        ))}
      </Roving>
    </section>
  );
}

function ExtrasRow({ style, def, set }) {
  const ids = Object.keys(EXTRAS);
  const [stop, setStop] = useState(0);
  const list = style.extras ?? [];
  const full = list.length >= MAX_EXTRAS;
  return (
    <section className="dpl-mk-sec">
      <h3 className="dpl-mk-l" id="dpl-mk-ex">点缀<small>可多选，最多 {MAX_EXTRAS} 个</small><b className={`dpl-mk-n${full ? " full" : ""}`}>{list.length}/{MAX_EXTRAS}</b></h3>
      <Roving role="group" aria-labelledby="dpl-mk-ex" className="dpl-chips">
        {ids.map((id, i) => {
          const on = list.includes(id);
          const off = !on && full;
          const name = EXTRAS[id].name;
          return (
            <button key={id} type="button" role="checkbox" data-roving aria-checked={on} aria-disabled={off || undefined} tabIndex={i === stop ? 0 : -1}
              className="dpl-chip ex" title={off ? `${name}：已经有 ${MAX_EXTRAS} 个了，先去掉一个` : def.extras.includes(id) ? `${name}（这座岛默认有）` : name}
              onFocus={() => setStop(i)} onClick={() => set((cur) => (!cur.extras.includes(id) && cur.extras.length >= MAX_EXTRAS ? null : { extras: toggleExtra(cur.extras, id) }))}>
              <StyleIcon d={STYLE_ICONS.extras[id]} />
              <span>{name}</span>
              {on ? <Icon name="check" size={11} className="dpl-chip-ck" /> : null}
            </button>
          );
        })}
      </Roving>
      {full ? <p className="dpl-note dpl-mk-full" role="status">最多 {MAX_EXTRAS} 个点缀：先去掉一个，再加别的。</p> : null}
    </section>
  );
}

/**
 * Frontend-only Lv.1–Lv.6 growth preview slider. Never writes to blueprint or saved growth settings;
 * closing the panel or clicking 「恢复真实等级」 restores the island's true level immediately.
 */
export function GrowthPreviewBar({ rt, island }) {
  const g = island.growth;
  if (!g) return null;
  const realLv = g.realLevel ?? g.level ?? 1;
  const active = rt.growthPreview?.islandId === island.id ? rt.growthPreview.level : null;
  const shown = active ?? realLv;
  const shownInfo = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, shown - 1))];
  return (
    <div className={`dpl-mk-prev${active != null ? " on" : ""}`} role="region" aria-label="成长预览">
      <div className="dpl-mk-prev-h">
        <label htmlFor="dpl-mk-prev-lv">
          <b>成长预览</b>
          <small>{active != null ? `预览中（真实 Lv.${realLv}）· 不写进蓝图` : "仅预览各等级，不改蓝图"}</small>
        </label>
        {active != null ? (
          <button type="button" className="dpl-link" onClick={() => rt.setGrowthPreview?.(null, null)}>恢复真实等级</button>
        ) : null}
      </div>
      <div className="dpl-mk-range">
        <input id="dpl-mk-prev-lv" type="range" min={1} max={LEVELS.length} step={1} value={shown}
          aria-label="成长预览等级"
          onChange={(e) => {
            const lv = Number(e.target.value);
            rt.setGrowthPreview?.(island.id, lv);
          }} />
        <output htmlFor="dpl-mk-prev-lv">{`Lv.${shownInfo.level} ${shownInfo.name}`}</output>
      </div>
    </div>
  );
}

export function Makeover({ rt, world, mk }) {
  const ref = useRef(null);
  const island = indexOf(world).islandById.get(mk.islandId);
  // focus the panel when it opens or moves to another island (Tab goes on from there)
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [mk.islandId]);
  // re-render with each new world while open (the 发展 line shows the level the world has now)
  useEffect(() => { rt.worldWatchers = (rt.worldWatchers ?? 0) + 1; return () => { rt.worldWatchers -= 1; }; }, [rt]);
  // always clear growth preview when the makeover panel unmounts
  useEffect(() => () => { rt.setGrowthPreview?.(null, null); }, [rt]);
  if (!island) return null;
  const override = rt.islandStyles[island.id] ?? null;
  // (a blueprint that sets the style decides the look: the world has it already; else the island's own setting)
  const bpLook = !!islandBp(rt, island.id)?.style && !island.blueprint?.preview;
  const style = bpLook || island.blueprint?.preview ? island.style : resolveStyle(island, override);
  const def = defaultStyle(island);
  /**
   * Apply a change: an object, null (back to the default), or a function of the look as stored right
   * now (two quick clicks must not both start from the look of the last render). Into the island's
   * blueprint when that decides the style (bpEdit.setIslandLook), else the island's own setting.
   */
  const set = (change) => {
    if (typeof change !== "function") { setIslandLook(rt, island, change); return; }
    const now = bpLook ? island.style : resolveStyle(island, rt.islandStyles[island.id]);
    const partial = change(now);
    if (partial) setIslandLook(rt, island, partial);
  };
  const tab = MK_TABS.some((t) => t.id === hud(rt).mkTab) ? hud(rt).mkTab : MK_TABS[0].id;
  const st = rt.blueprints?.status;
  const hostOk = !!rt.blueprints && st !== "restart" && st !== "off";
  const save = rt.bpEditStatus?.[island.id];
  const g = island.growth;
  // 「回到交谈」 only where the conversation gave this panel its place (narrow panel: docked)
  const back = rt.chatMode === "dock" && rt.embedKit ? rt.chat : null;
  const chatName = back ? (rosterById(world).get(back.id)?.name ?? null) : null;
  return (
    <aside ref={ref} tabIndex={-1} className="dpl-mk" aria-label={`自定义：${island.title}`}>
      <header className="dpl-mk-h">
        <span className="dpl-mk-art" aria-hidden="true"><IslandArt style={style} round /></span>
        <div className="dpl-mk-tt">
          <h2><Icon name="brush" size={14} />自定义<b title={island.title}>{island.title}</b></h2>
          <span className="dpl-mk-s" title={styleSummary(style)}>{g ? `${levelText(g)} · ` : ""}{lookLabel(style)}</span>
        </div>
        <button type="button" className="dpl-icon-btn" aria-label="关闭自定义" title="关闭（Esc）" onClick={() => closeMakeover(rt)}>
          <Icon name="close" />
        </button>
      </header>
      {back ? (
        <button type="button" className="dpl-mk-back" onClick={() => closeMakeover(rt, { refocus: false })}>
          <Icon name="talk" size={14} />
          <span>回到交谈{chatName ? <> · <b>{chatName}</b></> : null}</span>
          <Icon name="chevron" size={12} className="dpl-chev side" />
        </button>
      ) : null}
      <DraftBar key={`draft:${island.id}`} rt={rt} island={island} />
      <GrowthPreviewBar rt={rt} island={island} />
      <Roving role="tablist" label="自定义的几部分" className="dpl-mk-tabs" selectOnMove>
        {MK_TABS.map((t) => (
          <button key={t.id} type="button" role="tab" data-roving aria-selected={t.id === tab} tabIndex={t.id === tab ? 0 : -1}
            className="dpl-mk-tab" onClick={() => setHud(rt, { mkTab: t.id })}>
            <Icon name={t.icon} size={13} /><span>{t.label}</span>
          </button>
        ))}
      </Roving>
      <ScrollArea className="dpl-mk-body" wrapClassName="dpl-mk-bw" role="tabpanel" aria-label={MK_TABS.find((t) => t.id === tab).label}>
        {tab === "look" ? (
          <>
            <GrowthRow rt={rt} island={island} />
            {ISLAND_KNOBS ? DIMS.map((d) => <DimRow key={d.key} dim={d} value={style[d.key]} def={def[d.key]} set={set} />) : null}
            <PaletteRow style={style} def={def} set={set} />
            {ISLAND_KNOBS ? <ExtrasRow key={`ex:${island.id}`} style={style} def={def} set={set} /> : null}
          </>
        ) : tab === "plan" ? <PlanTab key={`plan:${island.id}`} rt={rt} island={island} style={style} hostOk={hostOk} />
          : tab === "presets" ? <PresetsTab key={`pre:${island.id}`} rt={rt} island={island} style={style} />
            : tab === "models" ? <ModelsTab rt={rt} />
              : tab === "history" ? <HistoryTab key={`ver:${island.id}`} rt={rt} island={island} />
                : <AiTab key={`ai:${island.id}`} rt={rt} island={island} />}
      </ScrollArea>
      <footer className="dpl-mk-f">
        {tab === "look" && ISLAND_KNOBS ? (
          <Btn onClick={() => set(null)} disabled={!override && !bpLook} title={override || bpLook ? "回到这座岛按 id 随机的那一套" : "现在就是默认的样子"}>
            <Icon name="reset" size={14} />外观恢复默认
          </Btn>
        ) : null}
        <p className={`dpl-mk-note${save?.state === "error" ? " bad" : ""}`} role="status">
          {save?.state === "saving" ? "正在保存…"
            : save?.state === "saved" ? `已保存，第 ${save.rev ?? "?"} 版${save.warnings?.length ? `（${save.warnings[0]}）` : ""}`
              : save?.state === "error" ? `没存上：${save.error}`
                : tab === "look" ? (ISLAND_KNOBS ? "外观随便改；等级、大小和房子数看「发展」。" : "配色随便换；等级、大小和房子数看「发展」。")
                  : tab === "presets" && !ISLAND_KNOBS ? "每个预设是一整套设计好的岛：风格、形状、街道和海岸一起换。"
                    : "改了马上就能在星球上看到；每次改动都留一版，岛卡片上能撤销。"}
        </p>
      </footer>
    </aside>
  );
}

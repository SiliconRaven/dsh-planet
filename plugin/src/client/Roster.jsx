// 小人管理 (docs/M3a-game.md §5): everyone, grouped by island, with search and filters. Apprentices
// hang under their master; 在家 people fold into 「在家 n 人」. Click a row: fly there and select;
// double-click or the speech button: 交谈. Wide planet area: a panel on the left (foldable into a
// button); narrow: the button opens it as a drawer. Island headers carry the level, 「blog · 小镇」
// (M3b; hover: how the points are made).
import React from "react";
import { FILTERS, ISLE_SORTS, filterCounts, gameText, isleFilterCount, lookOf, rosterGroups, wordOf } from "./hud.js";
import { hud, setHud, toggleIn } from "./hudStore.js";
import { indexOf } from "./lookup.js";
import { talkTo } from "./Approvals.jsx";
import { ArchivedGroup } from "./Archived.jsx";
import { openCtxMenu } from "./ContextMenu.jsx";
import { Icon, Portrait, ScrollArea, StateTag, portraitSrc } from "./ui.jsx";
import { levelText, pointsFormula, progressOf, tokenText } from "./islandUi.js";
import { HOUSE_STYLES } from "../shared/styles.js";
import { LEVELS } from "../shared/growth.js";
import { ago } from "../shared/rules.js";

const KIND_NOTE = { raft: "漂流木筏", auto: "自动岛" };

/** The folded roster: a button with the head count and how many need you. */
export function RosterButton({ rt, world, drawer }) {
  const h = hud(rt);
  const n = world.roster.length;
  const need = (world.byState.waiting?.length ?? 0) + (world.byState.error?.length ?? 0) + (world.byState.done?.length ?? 0);
  const expanded = drawer ? h.drawer : h.rosterOpen;
  return (
    <button type="button" className="dpl-hud dpl-panel dpl-roster-btn" data-tour="roster" aria-expanded={expanded} aria-haspopup={drawer ? "dialog" : undefined}
      title={drawer ? "打开小人管理" : "展开小人管理"} onClick={() => setHud(rt, drawer ? { drawer: !h.drawer, pop: null } : { rosterOpen: true })}>
      <Icon name="people" size={16} />
      <span>小人管理</span>
      <b className="dpl-roster-btn-n">{n}</b>
      {need ? <span className="dpl-need" title={`${need} 人要你处理`}>{need}</span> : null}
      <Icon name="chevron" size={12} className="dpl-chev side" />
    </button>
  );
}

export function Roster({ rt, world, now, drawer }) {
  const h = hud(rt);
  const groups = rosterGroups(world, { query: h.query, filter: h.filter, open: h.open, homeOpen: h.homeOpen, sort: h.isleSort, desc: h.isleDesc, isles: h.isles });
  const counts = filterCounts(world);
  const src = portraitSrc(rt);
  const selId = rt.selection?.kind === "person" ? rt.selection.id : null;
  const inbox = indexOf(world).inboxBySession;
  const close = () => setHud(rt, drawer ? { drawer: false } : { rosterOpen: false });
  const ctx = { rt, src, selId, inbox, now, drawer, islands: indexOf(world).islandById, sort: h.isleSort };
  return (
    <section className={`dpl-hud dpl-panel dpl-roster${drawer ? " drawer" : ""}`} data-tour="roster" role={drawer ? "dialog" : "region"} aria-label="小人管理">
      <header className="dpl-ph">
        <Icon name="people" size={16} className="dpl-ph-ic" />
        <h2>小人管理</h2>
        <span className="dpl-ph-n">{world.roster.length} 人</span>
        <button type="button" className="dpl-icon-btn" aria-label={drawer ? "关闭小人管理" : "收起小人管理"} title={drawer ? "关闭（Esc）" : "收起"} onClick={close}>
          <Icon name={drawer ? "close" : "collapse"} />
        </button>
      </header>
      <div className="dpl-search">
        <Icon name="search" size={14} />
        <input type="search" value={h.query} placeholder="搜名字、任务、岛" aria-label="搜名字、任务、岛" spellCheck={false}
          onChange={(e) => setHud(rt, { query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            if (h.query) setHud(rt, { query: "" });
            else e.currentTarget.blur();
          }} />
        {h.query ? (
          <button type="button" className="dpl-icon-btn small" aria-label="清空" title="清空" onClick={() => setHud(rt, { query: "" })}>
            <Icon name="close" size={13} />
          </button>
        ) : null}
      </div>
      <div className="dpl-filters" role="radiogroup" aria-label="筛选">
        {FILTERS.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={h.filter === k} onClick={() => setHud(rt, { filter: k })}>
            {label}<span className="dpl-filters-n">{counts[k]}</span>
          </button>
        ))}
      </div>
      <IsleBar rt={rt} world={world} h={h} />
      <ScrollArea className="dpl-roster-list" wrapClassName="dpl-roster-lw">
        {groups.length ? groups.map((g) => <Group key={g.id} g={g} ctx={ctx} />) : (
          <p className="dpl-roster-none">{h.query ? `没找到「${h.query}」` : isleFilterCount(h.isles) ? "没有符合筛选的岛" : "这一类没有人"}</p>
        )}
        {h.filter === "all" && !isleFilterCount(h.isles) ? <ArchivedGroup rt={rt} world={world} src={src} query={h.query} now={now} /> : null}
      </ScrollArea>
    </section>
  );
}

/** A row of chips: one choice (radio) or several (checkbox). items: [[value, label]] */
function Chips({ label, items, value, multi = false, onPick }) {
  const on = (v) => (multi ? value.includes(v) : value === v);
  return (
    <div className="dpl-isle-row" role={multi ? "group" : "radiogroup"} aria-label={label}>
      <span className="dpl-isle-k">{label}</span>
      <span className="dpl-isle-cs">
        {items.map(([v, l]) => (
          <button key={String(v)} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on(v)} onClick={() => onPick(v)}>{l}</button>
        ))}
      </span>
    </div>
  );
}

/**
 * The islands' order and filters (above the groups): sort by the planet's order, size, tokens or
 * conversations (biggest first; the arrow turns it round), and a fold-out panel of island filters.
 */
function IsleBar({ rt, world, h }) {
  const f = h.isles;
  const n = isleFilterCount(f);
  const setF = (patch) => setHud(rt, { isles: { ...f, ...patch } });
  const flip = (key, v) => setF({ [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] });
  // (only the styles that are on the planet now, in the editor's order)
  const used = new Set((world.allIslands ?? world.islands).filter((i) => i.kind !== "raft" && i.style).map((i) => i.style.houseStyle));
  const styles = Object.keys(HOUSE_STYLES).filter((k) => used.has(k) || f.styles.includes(k));
  const sortName = ISLE_SORTS.find(([k]) => k === h.isleSort)?.[1] ?? "";
  return (
    <div className="dpl-isle">
      <div className="dpl-isle-bar">
        <span className="dpl-isle-l">岛</span>
        <span className="dpl-isle-sort" role="radiogroup" aria-label="岛的排序">
          {ISLE_SORTS.map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={h.isleSort === k} title={k === "planet" ? "按星球上的顺序" : `按${l}排`}
              onClick={() => setHud(rt, { isleSort: k })}>{l}</button>
          ))}
        </span>
        {h.isleSort !== "planet" ? (
          <button type="button" className="dpl-icon-btn small" aria-label={`${sortName}${dirWord(h.isleSort, h.isleDesc)}，点一下反过来`}
            title={`${dirWord(h.isleSort, h.isleDesc)}（点一下反过来）`} onClick={() => setHud(rt, { isleDesc: !h.isleDesc })}>
            <Icon name="chevron" size={13} className={h.isleDesc ? "dpl-chev" : "dpl-chev up"} />
          </button>
        ) : null}
        <button type="button" className={`dpl-isle-fb${n ? " on" : ""}`} aria-expanded={h.islesOpen} title={n ? `筛选岛（已设 ${n} 项）` : "筛选岛"} aria-label={n ? `筛选岛，已设 ${n} 项` : "筛选岛"}
          onClick={() => setHud(rt, { islesOpen: !h.islesOpen })}>
          <Icon name="filter" size={13} />{n ? <b className="dpl-isle-n">{n}</b> : null}
        </button>
      </div>
      {h.islesOpen ? (
        <div className="dpl-isle-p">
          <Chips label="活跃" value={f.active} onPick={(v) => setF({ active: v })} items={[["all", "全部"], ["active", "7 天内有动静"], ["quiet", "很久没动"]]} />
          <Chips label="位置" value={f.place} onPick={(v) => setF({ place: v })} items={[["all", "全部"], ["win", "Windows"], ["wsl", "WSL"]]} />
          <Chips label="等级" multi value={f.levels} onPick={(v) => flip("levels", v)} items={LEVELS.map((l) => [l.level, `${l.level} ${l.name}`])} />
          {styles.length ? <Chips label="风格" multi value={f.styles} onPick={(v) => flip("styles", v)} items={styles.map((k) => [k, HOUSE_STYLES[k].name])} /> : null}
          <Chips label="发展" value={f.growth} onPick={(v) => setF({ growth: v })} items={[["all", "全部"], ["auto", "自动成长"], ["manual", "手动设定"]]} />
          <Chips label="外观" value={f.look} onPick={(v) => setF({ look: v })} items={[["all", "全部"], ["custom", "改造过"], ["default", "默认样子"]]} />
          {n ? (
            <button type="button" className="dpl-link dpl-isle-clear" onClick={() => setHud(rt, { isles: { active: "all", place: "all", levels: [], styles: [], growth: "all", look: "all" } })}>
              清除筛选
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** What a group is sorted by, shown on its header. */
/** Which way the islands go: biggest first, or for 最近 the latest first. */
function dirWord(sort, desc) {
  if (sort === "recent") return desc ? "最近动过的在前" : "最久没动的在前";
  return desc ? "从大到小" : "从小到大";
}

function metricText(g, sort, isl, now) {
  if (sort === "recent") return g.metric ? ago(now - g.metric) : "很久没动";
  if (sort === "tokens") return `${tokenText(g.metric)} token`;
  if (sort === "chats") return `${g.metric} 个对话`;
  if (sort === "size") {
    const files = isl?.growth?.dev?.projectFiles;
    return Number.isFinite(files) ? `${files} 个文件` : `大小 ${g.metric.toFixed(1)}`;
  }
  return null;
}

function Group({ g, ctx }) {
  const { rt, islands } = ctx;
  const isFree = g.kind === "free";
  // the island's level (M3b §3.2): 「blog · 小镇」; the raft stays a raft
  const isl = isFree ? null : islands.get(g.id);
  const growth = isl && isl.kind !== "raft" ? isl.growth : null;
  const label = isFree
    ? `自由人，共 ${g.total} 条`
    : `${g.title}${growth ? `，${levelText(growth)}` : ""}，在外面 ${g.outside} 人，共 ${g.total} 人`;
  return (
    <div className="dpl-grp">
      <button type="button" className="dpl-grp-h" aria-expanded={g.expanded} aria-label={label} title={isFree ? label : `${label}\n右键：这座岛的快捷操作`}
        onClick={() => toggleIn(rt, "open", g.id, g.expanded)} onContextMenu={isFree ? undefined : (ev) => openCtxMenu(rt, ev, { kind: "island", islandId: g.id })}>
        <Icon name="chevron" size={12} className="dpl-chev" />
        <Icon name={isFree ? "spark" : "island"} size={14} className="dpl-grp-ic" />
        <span className="dpl-grp-t">{g.title}</span>
        {growth ? (
          <span className="dpl-grp-lv" title={`${levelText(growth)}\n发展点：${pointsFormula(growth.totals)}\n${progressOf(growth).text}`}>
            · {growth.levelName}
          </span>
        ) : null}
        {KIND_NOTE[g.kind] && g.title !== KIND_NOTE[g.kind] ? <span className="dpl-grp-k">{KIND_NOTE[g.kind]}</span> : null}
        {g.planetName ? <span className="dpl-grp-pl" title={`在「${g.planetName}」星球上：点里面的人会先飞过去`}>{g.planetName}</span> : null}
        {ctx.sort !== "planet" && g.kind !== "raft" && !isFree ? <span className="dpl-grp-m">{metricText(g, ctx.sort, isl, ctx.now)}</span> : null}
        {g.need ? <span className="dpl-need" title={`${g.need} 人要你处理`}>{g.need}</span> : null}
        <span className="dpl-grp-n">{isFree ? <b>{g.total}</b> : <><b>{g.outside}</b>/{g.total}</>}</span>
      </button>
      {g.expanded ? (
        <ul className="dpl-rows">
          {g.rows.map((r) => <Row key={r.entry.id} row={r} ctx={ctx} />)}
          {g.home.length ? (
            <li className="dpl-home">
              <button type="button" className="dpl-home-t" aria-expanded={g.homeOpen} onClick={() => toggleIn(rt, "homeOpen", g.id, g.homeOpen)}>
                <Icon name="chevron" size={12} className="dpl-chev" />
                <Icon name="home" size={13} />
                <span>在家 {g.home.length} 人</span>
              </button>
              {g.homeOpen ? <ul className="dpl-rows">{g.home.map((r) => <Row key={r.entry.id} row={r} ctx={ctx} />)}</ul> : null}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function Row({ row, ctx }) {
  const { entry: e, subs, context } = row;
  return (
    <li className={`dpl-rli${context ? " context" : ""}`}>
      <PersonRow e={e} ctx={ctx} />
      {subs.length ? <ul className="dpl-rows dpl-subs">{subs.map((s) => <li key={s.id} className="dpl-rli"><PersonRow e={s} ctx={ctx} sub /></li>)}</ul> : null}
    </li>
  );
}

function PersonRow({ e, ctx, sub = false }) {
  const { rt, src, selId, inbox, drawer } = ctx;
  const look = lookOf(e);
  const item = inbox.get(e.id) ?? null;
  const word = wordOf(e, item);
  const bubble = gameText(e.bubble?.kind === "sleep" ? e.line : (e.bubble?.text ?? e.line));
  const selected = selId === e.id;
  const fly = () => { rt.flyTo(e.id); if (drawer) setHud(rt, { drawer: false }); };
  const talk = () => { talkTo(rt, e); if (drawer) setHud(rt, { drawer: false }); };
  const tip = e.free
    ? `${e.name}（自由人 · 原来是 ${e.parentName ?? "主代理"} 的子代理）\n任务：${e.title}\n点一下飞过去，双击看原来的对话`
    : `${e.name}\n任务：${e.title}\n点一下飞过去，双击${sub ? "看他的对话" : "交谈"}`;
  return (
    <div className={`dpl-rrow-w${selected ? " on" : ""}`} onContextMenu={(ev) => openCtxMenu(rt, ev, { kind: "person", id: e.id })}>
      <button type="button" className="dpl-rrow" aria-current={selected || undefined} title={tip} onClick={fly} onDoubleClick={talk}>
        <Portrait src={src} name={e.name} look={look} size={sub ? 26 : 34} />
        <span className="dpl-rrow-m">
          <span className="dpl-rrow-1">
            <b className="dpl-rrow-n">{e.name}</b>
            {e.free ? <span className="dpl-free-tag sm">自由人</span> : null}
            <span className="dpl-rrow-t">{e.title}</span>
          </span>
          {bubble ? <span className="dpl-rrow-2">{bubble}</span> : null}
        </span>
        <StateTag look={look} word={word} />
      </button>
      <button type="button" className="dpl-rrow-talk" aria-label={e.free ? `看${e.name}原来的对话` : sub ? `看${e.name}的对话` : `和${e.name}交谈`}
        title={e.free ? "看原来的对话" : sub ? "看子代理自己的对话" : "交谈"} onClick={talk}>
        <Icon name="talk" size={15} />
      </button>
    </div>
  );
}

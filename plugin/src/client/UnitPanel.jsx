// 选中的小人 / 选中的岛 / 房子 (docs/M3a-game.md §5): the unit panel at the bottom centre, for what
// the engine's onSelect (or the roster, alerts, finder) picked. The name is edited in place.
// 更多 on a project island (改项目名 · 移除项目) and on a person (改对话标题 · 置顶 · 归档) are DSH's own
// actions (runtime.js); what cannot be undone asks first, in the card.
import React, { useId, useState } from "react";
import { ago } from "../shared/rules.js";
import { LOOK_HEX, WORD, doingText, gameText, lookOf, rosterById, wordOf } from "./hud.js";
import { indexOf, shortPath } from "./lookup.js";
import { AnswerButtons, AskBox, talkTo, talkToMaster } from "./Approvals.jsx";
import { Btn, Confirm, EditField, Icon, Portrait, ScrollArea, StateTag, portraitSrc } from "./ui.jsx";
import { hud, setHud } from "./hudStore.js";
import { Popover } from "./Popover.jsx";
import { MAX_PROJECT_NAME, MAX_SESSION_TITLE, activityLines } from "./dshActions.js";
import { SPECIALTY_ICON, housesInfo, levelText, livelyOf, pointsParts, progressOf, styleSummary, topSpecialties } from "./islandUi.js";
import { IslandArt } from "./IslandArt.jsx";
import { closeMakeover, openMakeover } from "./Makeover.jsx";
import { bpByText } from "./blueprintWorld.js";
import { emptyBlueprint } from "./bpEdit.js";
import { DraftBar } from "./DraftBar.jsx";
import { lookName } from "./modelLibrary.js";
import { LEVELS } from "../shared/growth.js";
import { costOf, formatCost } from "../shared/buildCost.js";
import { deleteBuilding, rotateActive, startMoveBuilding } from "./buildActions.js";
import { AI_ISLAND, ISLAND_KNOBS, MANUAL_BUILD, MODEL_LIBRARY } from "./features.js";

const KIND_KICKER = { workspace: "岛", auto: "自动岛 · 按目录分出来的", raft: "漂流木筏", empty: "空岛" };
const ISLAND_ORDER = ["waiting", "error", "done", "working", "idle", "sleep", "home"];
const BUBBLE_KIND = { work: "working", ask: "waiting", error: "error", report: "done", idle: "idle", sleep: "sleep" };

function Shell({ label, className = "", onClose, children }) {
  return (
    <div className="dpl-unit-wrap">
      <section className={`dpl-unit dpl-hud dpl-panel ${className}`.trim()} aria-label={label}>
        {children}
        <button type="button" className="dpl-icon-btn dpl-unit-x" aria-label="关闭" title="关闭（Esc）" onClick={onClose}>
          <Icon name="close" />
        </button>
      </section>
    </div>
  );
}

/** The name, click to rename (rt.renamePerson; its error shows below); hover: where the name came from. */
function NameField({ rt, id, name, editable, free = false }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(name);
  const [err, setErr] = useState(null);
  const tipId = useId();
  const info = rt.nameInfo(name);
  const start = () => { if (!editable) return; setVal(name); setErr(null); setEdit(true); };
  const save = () => {
    if (val.trim() === name) { setEdit(false); setErr(null); return; }
    const r = rt.renamePerson(id, val);
    if (r?.ok) { setEdit(false); setErr(null); } else setErr(r?.error ?? "没改成");
  };
  if (edit) {
    return (
      <span className="dpl-name-edit">
        <input autoFocus value={val} maxLength={12} aria-label="新名字" aria-invalid={err ? true : undefined} aria-describedby={err ? `${tipId}-e` : undefined}
          spellCheck={false} onChange={(e) => { setVal(e.target.value); setErr(null); }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") { e.preventDefault(); save(); }
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEdit(false); setErr(null); }
          }} />
        <Btn kind="primary small" onClick={save}>改名</Btn>
        <Btn kind="small" onClick={() => { setEdit(false); setErr(null); }}>算了</Btn>
        {err ? <span className="dpl-name-err" id={`${tipId}-e`} role="alert">{err}</span> : null}
      </span>
    );
  }
  return (
    <span className="dpl-name">
      <button type="button" className="dpl-name-b" aria-describedby={tipId} disabled={!editable} onClick={start}>
        <span className="dpl-name-t">{name}</span>
        {editable ? <Icon name="pencil" size={13} className="dpl-name-ic" /> : null}
      </button>
      <span className="dpl-tip" role="tooltip" id={tipId}>
        {info
          ? <><b>{name}</b><span className="dpl-tip-f">{info.source === "custom" ? "自定义名单" : `${info.group}名字`}</span></>
          : <b>{editable ? "自己起的名字" : free ? "自由人（大肥鱼）" : "子代理跟着主代理的名字"}</b>}
        {editable ? <em>点名字可以改名</em> : null}
      </span>
    </span>
  );
}

/**
 * A title edited in place and saved through DSH (async): onSave(text) → { ok } | { ok: false, error }.
 * className: dpl-name-edit (in the name row) or dpl-edit-row (a full-width row).
 */
/**
 * 更多: a small menu above the card's buttons. items: [{ key, icon, label, hint?, bad?, run }].
 * Its popover id (hud.pop) is per card kind, so Esc and a press elsewhere close it like the others.
 */
function MoreMenu({ rt, id, label, items }) {
  if (!items.length) return null;
  const open = hud(rt).pop === id;
  return (
    <span className="dpl-popw" data-pop={id}>
      <Btn className="dpl-more-b" aria-haspopup="menu" aria-expanded={open} title={items.map((x) => x.label).join(" · ")}
        onClick={() => setHud(rt, { pop: open ? null : id })}>
        <Icon name="more" size={14} />更多
      </Btn>
      {open ? (
        <Popover rt={rt} id={id} className="dpl-pop-more" label={label}>
          <div className="dpl-menu" role="menu" aria-label={label}>
            {items.map((x, i) => (
              <button key={x.key} type="button" role="menuitem" className={x.bad ? "bad" : undefined} autoFocus={i === 0}
                onClick={() => { setHud(rt, { pop: null }); x.run(); }}>
                <Icon name={x.icon} size={14} />
                <span>{x.label}</span>
                {x.hint ? <small>{x.hint}</small> : null}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </span>
  );
}

function PersonUnit({ rt, world, v, now }) {
  const e = rosterById(world).get(v.id) ?? null;
  const person = indexOf(world).personById.get(v.id) ?? null;
  const name = e?.name ?? person?.name ?? v.title;
  const look = lookOf({ state: v.state, place: e?.place ?? (v.outdoor ? "outside" : "indoors") });
  const item = v.inbox;
  const waiting = v.state === "waiting" && item;
  const bubble = person?.bubble ?? e?.bubble ?? null;
  const talk = () => talkTo(rt, v);
  const subLike = v.sub || v.free;
  // an apprentice's (or free agent's) 交谈 is its own conversation; 找主代理 goes to its master's
  const master = subLike && v.parentId ? rosterById(world).get(v.parentId) ?? { id: v.parentId, name: v.parentName ?? null } : null;
  const talkTip = v.free ? "打开这个自由人原来作为子代理的对话" : v.sub ? "打开子代理自己的对话（能不能接着说，DSH 说了算）" : undefined;
  const islandName = v.island ? `${v.island.title}${v.island.wsl ? " · WSL" : ""}` : "—";
  // DSH's own actions on the conversation (apprentices / free agents: only DSH's panels; title, pin and archive are their master's)
  const [mode, setMode] = useState(null); // null | "title" | "archive" | "archive-busy"
  const [activity, setActivity] = useState(null);
  const [note, setNote] = useState(null);
  const can = rt.can();
  const pinned = !subLike && rt.isPinned(v.id);
  const togglePin = async () => {
    setNote(null);
    const r = await (pinned ? rt.unpinSession(v.id) : rt.pinSession(v.id));
    if (!r.ok) setNote(`${pinned ? "取消置顶" : "置顶"}没成功：${r.error}`);
  };
  // DSH's files and terminal panels only sit beside its own conversation page: these leave the planet
  const dshTab = (kind) => { setNote(null); rt.openInDshTab(v.id, kind); };
  const menu = [
    !subLike && can.renameSession && { key: "title", icon: "pencil", label: "改对话标题", hint: "DSH 里的标题", run: () => { setNote(null); setMode("title"); } },
    !subLike && can.pin && { key: "pin", icon: "pin", label: pinned ? "取消置顶" : "置顶", hint: pinned ? null : "DSH 侧栏排最前", run: togglePin },
    rt.canOpenDshTab("files") && { key: "files", icon: "folder", label: "在 DSH 里看文件", hint: "离开星球", run: () => dshTab("files") },
    rt.canOpenDshTab("terminal") && { key: "terminal", icon: "terminal", label: "在 DSH 里开终端", hint: "离开星球", run: () => dshTab("terminal") },
    !subLike && can.archive && { key: "archive", icon: "archive", label: "归档", bad: true, run: () => { setNote(null); setMode("archive"); } },
  ].filter(Boolean);
  const more = <MoreMenu rt={rt} id="person-more" label={`${name} 的对话`} items={menu} />;
  const archive = async (stop) => {
    const r = await rt.archiveSession(v.id, { stop });
    if (r.busy) { setActivity(r.activity); setMode("archive-busy"); return null; }
    return r;
  };
  return (
    <Shell label={`选中的小人：${name}`} className="person" onClose={() => rt.select(null)}>
      <Portrait src={portraitSrc(rt)} name={name} look={look} size={64} className="dpl-unit-pt" />
      <div className="dpl-unit-m">
        <div className="dpl-unit-1">
          <NameField key={`${v.id}:${name}`} rt={rt} id={v.id} name={name} editable={!subLike} free={v.free} />
          {v.free ? <span className="dpl-free-tag" title={`自由人 · 原来是 ${master?.name ?? "主代理"} 的子代理`}>自由人</span> : null}
          <StateTag look={look} word={wordOf({ state: v.state, place: e?.place }, item)} />
          {pinned ? <span className="dpl-pin-tag" title="这个对话在 DSH 侧栏里置顶了"><Icon name="pin" size={11} />置顶</span> : null}
          <span className="dpl-unit-ago">{ago(now - v.updatedAt)}</span>
        </div>
        <dl className="dpl-unit-dl">
          {v.free ? (
            <>
              <dt>身份</dt>
              <dd className="dpl-master">
                <span className="dpl-master-n">自由人 · 原来是 {master?.name ?? "主代理"} 的子代理</span>
                {master ? (
                  <button type="button" className="dpl-link" title={`飞到主代理${master.name ? ` ${master.name} ` : ""}那里，和他交谈`} onClick={() => talkToMaster(rt, v)}>
                    <Icon name="talk" size={12} />找主代理
                  </button>
                ) : null}
              </dd>
            </>
          ) : null}
          <dt>任务</dt>
          {mode === "title" ? (
            <dd className="dpl-unit-task editing">
              <EditField className="dpl-edit-row" value={v.title} label="新的对话标题" saveText="改标题" maxLength={MAX_SESSION_TITLE}
                onSave={(t) => rt.renameSession(v.id, t)} onDone={() => setMode(null)} />
            </dd>
          ) : <dd className="dpl-unit-task" title={v.title}>{v.title}</dd>}
          <dt>{v.free ? "老家" : "岛"}</dt>
          <dd>
            {v.island ? (
              <button type="button" className="dpl-link" title="选中这座岛" onClick={() => { rt.select({ kind: "island", islandId: v.islandId }); rt.call("focusIsland", v.islandId); }}>
                {islandName}
              </button>
            ) : islandName}
            {v.cwd ? <span className="dpl-unit-path" title={v.cwd}> · {shortPath(v.cwd, 30)}</span> : null}
          </dd>
          {!v.free && master ? (
            <>
              <dt>主代理</dt>
              <dd className="dpl-master">
                {master.name ? <span className="dpl-master-n">{master.name}</span> : null}
                <button type="button" className="dpl-link" title={`飞到主代理${master.name ? ` ${master.name} ` : ""}那里，和他交谈`} onClick={() => talkToMaster(rt, v)}>
                  <Icon name="talk" size={12} />找主代理
                </button>
              </dd>
            </>
          ) : null}
          <dt>在干</dt><dd title={doingText(v, person, item)}>{doingText(v, person, item)}</dd>
        </dl>
        {waiting ? <AskBox toolName={item.toolName} reason={item.reason} className="dpl-unit-ask" /> : null}
        {!waiting && bubble && bubble.kind !== "sleep" ? (
          <ScrollArea className="dpl-bubble-s" wrapClassName="dpl-bubble-w">
            <p className="dpl-bubble" style={{ "--c": LOOK_HEX[BUBBLE_KIND[bubble.kind]] ?? LOOK_HEX.idle }}>{gameText(bubble.text)}</p>
          </ScrollArea>
        ) : null}
        <div className="dpl-unit-act">
          {mode === "archive" ? (
            <Confirm key="archive" title={`归档「${v.title}」？`} yes="归档" busyText="正在归档…" onYes={() => archive(false)} onNo={() => setMode(null)}>
              {name}会离开星球。对话记录都留着：DSH 侧栏选「全部对话（显示已归档）」还能找到，取消归档他就回来。
            </Confirm>
          ) : mode === "archive-busy" ? (
            <Confirm key="archive-busy" title={`${name}还在干活`} yes="停下并归档" busyText="正在停下并归档…" onYes={() => archive(true)} onNo={() => setMode(null)}>
              要归档，得先让他停下这些活，停下的活不会自己接着干：
              <ul className="dpl-confirm-l">{activityLines(activity).map((l, i) => <li key={i}>{l}</li>)}</ul>
            </Confirm>
          ) : waiting ? (
            <AnswerButtons rt={rt} item={item}
              lead={<Btn kind="primary" title={talkTip} onClick={talk}><Icon name="talk" size={14} />{v.free ? "看原来的对话" : "交谈"}</Btn>}>
              <Btn onClick={() => rt.focusPerson(v.id)}><Icon name="fly" size={14} />飞过去</Btn>
              {more}
            </AnswerButtons>
          ) : (
            <div className="dpl-answer">
              <Btn kind="primary" title={talkTip} onClick={talk}><Icon name="talk" size={14} />{v.free ? "看原来的对话" : "交谈"}</Btn>
              <Btn onClick={() => rt.focusPerson(v.id)}><Icon name="fly" size={14} />飞过去</Btn>
              {more}
            </div>
          )}
          {note ? <p className="dpl-note bad" role="alert">{note}</p> : null}
        </div>
      </div>
    </Shell>
  );
}

/** 「Lv.4 小镇」; hover or focus: how the points are made, with this island's totals. */
export function LevelBadge({ g, className = "" }) {
  const tipId = useId();
  const { parts, total } = pointsParts(g.totals, g.dev?.mode === "manual" ? 1 : g.dev?.mult ?? 1);
  const p = progressOf(g);
  return (
    <span className={`dpl-lv-w ${className}`.trim()}>
      <span className="dpl-lv" tabIndex={0} aria-describedby={tipId}>
        <Icon name="up" size={12} />{levelText(g)}
      </span>
      <span className="dpl-tip dpl-lv-tip" role="tooltip" id={tipId}>
        <b>发展点 {total}</b><span className="dpl-tip-f">{levelText(g)}</span>
        <span className="dpl-pts">
          {parts.map((x, i) => (
            <span key={x.key} className="dpl-pts-r">
              <span className="dpl-pts-op">{i ? "+" : ""}</span>
              <span>{x.label} <b>{x.n}</b>{x.op ? ` ${x.op}` : ""}</span>
              <span className="dpl-pts-v">{x.pts}</span>
            </span>
          ))}
          <span className="dpl-pts-r sum"><span className="dpl-pts-op">=</span><span>发展点</span><span className="dpl-pts-v">{total}</span></span>
        </span>
        <em>{g.dev?.mode === "manual" ? `等级是手动定的（${levelText(g)}）。` : p.top ? "已经是最高等级。" : `${p.text}。`}对话写得越多，岛越发达。</em>
      </span>
    </span>
  );
}

/** Progress to the next level and the top two specialties. */
function GrowthLine({ g }) {
  const p = progressOf(g);
  const spec = topSpecialties(g);
  const pct = Math.round(p.pct * 100);
  return (
    <div className="dpl-grow">
      <span className="dpl-grow-p">
        <span className={`dpl-bar${p.top ? " top" : ""}`} role="progressbar" aria-label={p.top ? "已经是最高等级" : `升到${p.nextName}的进度`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={p.text}>
          <i style={{ width: `${Math.max(p.top ? 100 : 3, pct)}%` }} />
        </span>
        <span className="dpl-grow-t">{p.top ? <>已经是最高等级</> : <>再 <b>{p.need}</b> 点升到 {p.nextName}</>}</span>
      </span>
      {spec.length ? (
        <span className="dpl-grow-s" title="发展方向：按工具次数的占比，干得多的活长出对应的建筑">
          {spec.map((s) => (
            <span key={s.kind} className="dpl-spec"><Icon name={SPECIALTY_ICON[s.kind]} size={12} />{s.name}<small>{s.pct}%</small></span>
          ))}
        </span>
      ) : <span className="dpl-grow-s dpl-muted">还看不出发展方向</span>}
    </div>
  );
}

/**
 * The island's blueprint (docs/blueprint-api.md): which version, from whom, how it went on the planet
 * (models still loading, ones that did not load, ones drawn as boxes), and 撤销 to the one before.
 */
function BlueprintLine({ rt, island }) {
  const bp = island.blueprint;
  const st = rt.bpStatus?.[island.id];
  const [undo, setUndo] = useState(null); // null | "busy" | error text
  const mine = st && st.rev === bp.rev ? st : null;
  const by = bpByText(bp.by);
  const head = `按蓝图改造 · 第 ${bp.rev} 版${by ? ` · ${by}改的` : ""}${bp.at ? ` · ${ago(Date.now() - bp.at)}` : ""}`;
  const lines = [];
  if (mine && !mine.ok) lines.push({ bad: true, text: `这一版让岛建不起来，先按原样画：${mine.error ?? "出错了"}（已经告诉宿主退回上一版）` });
  if (mine?.loading) lines.push({ text: `还有 ${mine.loading} 个模型在加载` });
  for (const t of (mine?.errors ?? []).slice(0, 4)) lines.push({ bad: true, text: t });
  for (const t of (mine?.warnings ?? []).slice(0, 3)) lines.push({ text: t });
  const run = async () => {
    setUndo("busy");
    const r = await rt.undoBlueprint(island.id);
    setUndo(r.ok ? null : `没撤销成：${r.error}`);
  };
  return (
    <div className="dpl-unit-bp" aria-label="岛的蓝图">
      <div className="dpl-unit-bp-h">
        <Icon name="brush" size={12} />
        <span title={bp.note ? `${head}
说明：${bp.note}` : head}>{head}</span>
        <button type="button" className="dpl-link" disabled={undo === "busy"} title="撤销这一版，回到上一版（每一版宿主都留着，可以再恢复）" onClick={run}>
          {undo === "busy" ? "撤销中…" : "撤销"}
        </button>
      </div>
      {bp.note ? <p className="dpl-unit-bp-note">{bp.note}</p> : null}
      {lines.length || (undo && undo !== "busy") ? (
        <ul className="dpl-unit-bp-l">
          {lines.map((l, i) => <li key={i} className={l.bad ? "bad" : ""}>{l.text}</li>)}
          {undo && undo !== "busy" ? <li className="bad">{undo}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

function IslandUnit({ rt, world, v, makeover }) {
  const { island, residents } = v;
  const ix = rosterById(world);
  const outside = residents.filter((r) => r.place !== "indoors").length;
  const home = residents.length - outside;
  const groups = new Map(ISLAND_ORDER.map((k) => [k, []]));
  for (const r of residents) groups.get(lookOf(r))?.push(r);
  // apprentices and free agents whose home is this island
  const subs = world.roster.filter((x) => x.sub && x.islandId === island.id);
  const frees = world.roster.filter((x) => x.free && (x.homeIslandId ?? x.islandId) === island.id);
  for (const s of [...subs, ...frees]) groups.get(lookOf(s))?.push(s);
  const canRecruit = island.kind === "workspace" && island.workspaceId;
  const src = portraitSrc(rt);
  const kicker = `${KIND_KICKER[island.kind] ?? "岛"}${island.wsl ? " · WSL" : ""}`;
  // the raft stays a raft: no level, no makeover
  const g = island.kind !== "raft" && island.growth ? island.growth : null;
  const canMakeover = island.kind !== "raft" && Boolean(island.style);
  const houses = g ? housesInfo(g) : null;
  const lively = g ? livelyOf(g) : null;
  // a project (DSH workspace): 改项目名 · 移除项目; auto islands and the raft are not DSH's projects
  const [mode, setMode] = useState(null); // null | "rename" | "remove"
  const can = rt.can();
  const menu = canRecruit ? [
    can.renameProject && { key: "rename", icon: "pencil", label: "改项目名", hint: "文件夹不改名", run: () => setMode("rename") },
    can.removeProject && { key: "remove", icon: "minus", label: "移除项目", hint: "文件不删", bad: true, run: () => setMode("remove") },
  ].filter(Boolean) : [];
  // (自定义's other doors, for every island that can be customized)
  if (canMakeover) {
    menu.unshift(
      ...(AI_ISLAND ? [{ key: "ai", icon: "spark", label: "让 AI 改这座岛", hint: "开一个对话", run: () => openMakeover(rt, island.id, "ai") }] : []),
      ...(ISLAND_KNOBS ? [{ key: "plan", icon: "island", label: "规划街道和建筑", run: () => openMakeover(rt, island.id, "plan") }] : []),
      { key: "presets", icon: "book", label: "换预设", hint: ISLAND_KNOBS ? "存 / 换 / 分享" : "一整套设计好的岛", run: () => openMakeover(rt, island.id, "presets") },
      ...(MODEL_LIBRARY ? [{ key: "models", icon: "folder", label: "模型库", hint: "AI 造的模型，各岛共用", run: () => openMakeover(rt, island.id, "models") }] : []),
    );
  }
  return (
    <Shell label={`选中的岛：${island.title}`} className="island" onClose={() => rt.select(null)}>
      {island.style ? (
        <span className="dpl-unit-isl art" aria-hidden="true" title={styleSummary(island.style)}><IslandArt style={island.style} round /></span>
      ) : <span className="dpl-unit-isl" aria-hidden="true"><Icon name="island" size={30} /></span>}
      <div className="dpl-unit-m">
        <div className="dpl-unit-1">
          {mode === "rename" ? (
            <EditField value={island.title} label="新的项目名" saveText="改名" maxLength={MAX_PROJECT_NAME}
              onSave={(t) => rt.renameProject(island.workspaceId, t)} onDone={() => setMode(null)} />
          ) : <h3 className="dpl-unit-title" title={island.title}>{island.title}</h3>}
          {g ? <LevelBadge g={g} /> : null}
          <span className="dpl-unit-kick">{kicker}{island.path ? <span className="dpl-unit-path" title={island.path}> · {shortPath(island.path, 28)}</span> : null}</span>
        </div>
        {g ? <GrowthLine g={g} /> : null}
        <div className="dpl-unit-stats">
          <span><b>{outside}</b> 人在外面</span>
          <span><Icon name="home" size={13} /><b>{home}</b> 人在家</span>
          {houses && houses.count ? (
            <span title="三个人合住一栋；最长的对话超过 50 回合加一层，超过 200 回合再加一层">
              <b>{houses.count}</b> 栋房子{houses.tallest > 1 ? <>，最高 <b>{houses.tallest}</b> 层</> : "，都是 1 层"}
            </span>
          ) : !g && island.houses ? <span><b>{island.houses}</b> 栋房子</span> : null}
          {lively ? (
            <span className={`dpl-lively${lively.lively ? " on" : ""}`} title={lively.hint}>
              <Icon name={lively.lively ? "spark" : "moon"} size={13} />{lively.word}
            </span>
          ) : null}
          {subs.length ? <span><b>{subs.length}</b> 个子代理</span> : null}
          {frees.length ? <span><b>{frees.length}</b> 条自由人</span> : null}
        </div>
        {island.modNotes?.length ? (
          <ul className="dpl-unit-notes" aria-label="插件加的注记">
            {island.modNotes.map((n) => (
              <li key={n.key} title={`插件 ${n.from} 加的注记`}>
                <Icon name={n.icon ?? "flag"} size={12} />
                <span>{n.text}</span>
                <small>{n.from}</small>
              </li>
            ))}
          </ul>
        ) : null}
        {island.blueprint?.draft ? <DraftBar key={`draft:${island.id}`} rt={rt} island={island} compact /> : null}
        {island.blueprint?.current && !island.blueprint.preview && !emptyBlueprint(island.blueprint.current) ? <BlueprintLine rt={rt} island={island} /> : null}
        {residents.length ? (
          <ScrollArea className="dpl-unit-faces" wrapClassName="dpl-unit-facesw">
            {ISLAND_ORDER.filter((k) => groups.get(k).length).map((k) => {
              const list = groups.get(k);
              const shown = list.slice(0, k === "home" ? 6 : 10);
              return (
                <div key={k} className="dpl-faces">
                  <StateTag look={k} word={WORD[k]} />
                  <span className="dpl-faces-n">{list.length}</span>
                  <span className="dpl-faces-l">
                    {shown.map((r) => {
                      const name = ix.get(r.id)?.name ?? r.name;
                      return (
                        <button key={r.id} type="button" className="dpl-face" title={`${name} · ${r.title}（点一下飞过去）`} onClick={() => rt.flyTo(r.id)}>
                          <Portrait src={src} name={name} look={k} size={30} />
                          <span>{name}</span>
                        </button>
                      );
                    })}
                    {list.length > shown.length ? <span className="dpl-faces-more">+{list.length - shown.length}</span> : null}
                  </span>
                </div>
              );
            })}
          </ScrollArea>
        ) : <p className="dpl-note">岛上还没有人。</p>}
        {island.kind === "raft" ? <p className="dpl-note">零散的居民：只有一个、很久没动，或者住在主目录里。</p> : null}
        <div className="dpl-unit-act">
          {mode === "remove" ? (
            <Confirm title={`从 DSH 移除「${island.title}」这个项目？`} yes="移除项目" busyText="正在移除…"
              onYes={() => rt.removeProject(island.workspaceId)} onNo={() => setMode(null)}>
              只是从 DSH 的项目列表里拿掉：<b>文件夹和里面的文件都不会删</b>，对话记录也都留着（DSH 侧栏的「未分组」里）。星球上这座岛会消失，岛上的人按目录搬到自动岛或木筏上。
            </Confirm>
          ) : (
            <div className="dpl-answer">
              {canRecruit ? (
                <Btn kind="primary" title="在这座岛上招一个新居民，他从房子里走出来" onClick={() => rt.startSession(island.workspaceId)}>
                  <Icon name="recruit" size={15} />招人
                </Btn>
              ) : null}
              {canMakeover ? (
                <Btn kind={canRecruit ? "" : "primary"} className="dpl-mk-open accent" aria-expanded={makeover} title={ISLAND_KNOBS ? "自定义这座岛：外观、规划、预设、模型，或者让 AI 来改" : `自定义这座岛：换预设、配色、${AI_ISLAND ? "让 AI 来改、" : ""}回到以前的版本`}
                  onClick={() => (makeover ? closeMakeover(rt) : openMakeover(rt, island.id))}>
                  <Icon name="brush" size={14} />自定义
                </Btn>
              ) : null}
              <Btn onClick={() => rt.call("focusIsland", island.id)}><Icon name="fly" size={14} />飞过去</Btn>
              <MoreMenu rt={rt} id="isl-more" label={`项目「${island.title}」`} items={menu} />
              {!canRecruit ? <span className="dpl-unit-note">{island.kind === "raft" ? "木筏上招不了人，也不改造：木筏一直是木筏" : "这座岛上招不了人"}</span> : null}
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}

function HouseUnit({ rt, world, v, now }) {
  const ix = rosterById(world);
  const src = portraitSrc(rt);
  const n = v.residents.length;
  return (
    <Shell label="选中的房子" className="house" onClose={() => rt.select(null)}>
      <span className="dpl-unit-isl" aria-hidden="true"><Icon name="home" size={30} /></span>
      <div className="dpl-unit-m">
        <div className="dpl-unit-1">
          <h3 className="dpl-unit-title">{v.house + 1} 号房</h3>
          <span className="dpl-unit-kick">{v.island.title} · {n ? `住着 ${n} 人，最近干过活的在前` : "还空着"}</span>
        </div>
        {n ? (
          <ScrollArea as="ul" className="dpl-unit-rows" wrapClassName="dpl-unit-rowsw">
            {v.residents.map((r) => {
              const e = ix.get(r.id);
              const look = lookOf(r);
              const name = e?.name ?? r.name;
              return (
                <li key={r.id}>
                  <button type="button" className="dpl-hrow" title={`${name} · ${r.title}（点一下飞过去）`} onClick={() => rt.flyTo(r.id)}>
                    <Portrait src={src} name={name} look={look} size={26} />
                    <b>{name}</b>
                    <span className="dpl-hrow-t">{r.title}</span>
                    <span className="dpl-hrow-a">{ago(now - r.updatedAt)}</span>
                    <StateTag look={look} word={wordOf(r, indexOf(world).inboxBySession.get(r.id))} />
                  </button>
                </li>
              );
            })}
          </ScrollArea>
        ) : null}
      </div>
    </Shell>
  );
}

function BuildingUnit({ rt, world, v }) {
  const b = v.building;
  const ix = rosterById(world);
  const src = portraitSrc(rt);
  const dimText = `${Math.round((b.w ?? 0) * 1000)} × ${Math.round((b.h ?? 0) * 1000)} × ${Math.round((b.d ?? 0) * 1000)} mm`;
  const styleText = b.isAsset ? b.style : lookName(b.style);
  const lvInfo = LEVELS[(b.minLevel ?? 1) - 1];
  const lvText = `Lv.${b.minLevel ?? 1}${lvInfo ? ` ${lvInfo.name}` : ""}`;
  // Who lives / works / plays here
  let peopleLabel = null;
  let peopleList = [];
  if (b.kind === "house") {
    peopleLabel = "住在这";
    peopleList = v.residents ?? [];
  } else if (b.kind === "station" && b.stationKind) {
    peopleLabel = "在这干活";
    const ids = rt.call("stationWorkers", v.islandId, b.stationKind) ?? [];
    peopleList = ids.map((id) => ix.get(id)).filter(Boolean);
  } else if (b.kind === "leisure" && b.leisureId) {
    peopleLabel = "在这休息";
    const ids = rt.call("leisureUsers", v.islandId, b.leisureId) ?? [];
    peopleList = ids.map((id) => ix.get(id)).filter(Boolean);
  }
  const iconName = b.kind === "house" ? "home" : b.kind === "station" ? "work" : b.kind === "leisure" ? "cup" : "build";
  return (
    <Shell label={`选中的建筑：${b.name}`} className="building" onClose={() => rt.select(null)}>
      <span className="dpl-unit-isl" aria-hidden="true"><Icon name={iconName} size={28} /></span>
      <div className="dpl-unit-m">
        <div className="dpl-unit-1">
          <h3 className="dpl-unit-title" title={b.name}>{b.name}</h3>
          <span className="dpl-bld-type">{b.typeLabel}</span>
          <span className="dpl-bld-price-tag" title="参考造价（不扣费）">{formatCost(costOf(b))}</span>
        </div>
        <dl className="dpl-unit-dl dpl-bld-dl">
          <dt>稳定 ID</dt><dd><code className="dpl-bld-id" title={b.id}>{b.id}</code></dd>
          <dt>所在岛</dt>
          <dd>
            <button type="button" className="dpl-link" onClick={() => { rt.select({ kind: "island", islandId: v.islandId }); rt.call("focusIsland", v.islandId); }}>
              {v.island?.title ?? v.islandId}
            </button>
          </dd>
          <dt>风格</dt><dd>{styleText}</dd>
          <dt>尺寸</dt><dd>{dimText}</dd>
          <dt>三角面数</dt><dd>{(b.triangles ?? 0).toLocaleString()} 面</dd>
          <dt>解锁</dt><dd>{lvText}</dd>
          <dt>来源</dt><dd>{b.sourceLabel}</dd>
          {peopleLabel ? (
            <>
              <dt>{peopleLabel}</dt>
              <dd className="dpl-bld-ppl">
                {peopleList.length ? peopleList.slice(0, 8).map((r) => {
                  const name = ix.get(r.id)?.name ?? r.name ?? r.title;
                  const look = lookOf(r);
                  return (
                    <button key={r.id} type="button" className="dpl-face" title={`${name}（点一下飞过去）`} onClick={() => rt.flyTo(r.id)}>
                      <Portrait src={src} name={name} look={look} size={24} />
                      <span>{name}</span>
                    </button>
                  );
                }) : <span className="dpl-muted">当前无人</span>}
              </dd>
            </>
          ) : null}
        </dl>
        <div className="dpl-unit-act">
          <div className="dpl-answer">
            {MANUAL_BUILD && b.canMove ? (
              <Btn kind="primary small" onClick={() => startMoveBuilding(rt, v.islandId, b)}>
                <Icon name="move" size={13} />移动
              </Btn>
            ) : null}
            {MANUAL_BUILD && b.kind === "placement" ? (
              <Btn kind="small" onClick={() => rotateActive(rt)}>
                <Icon name="rotate" size={13} />旋转
              </Btn>
            ) : null}
            {MANUAL_BUILD && b.canDelete ? (
              <Btn kind="no small" onClick={() => deleteBuilding(rt, v.islandId, b)}>
                <Icon name="trash" size={13} />删除
              </Btn>
            ) : null}
            <Btn kind="small" onClick={() => rt.call("focusIsland", v.islandId)}>
              <Icon name="fly" size={13} />看这座岛
            </Btn>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export function UnitPanel({ rt, world, view, now, makeover = false }) {
  if (view.kind === "person") return <PersonUnit rt={rt} world={world} v={view} now={now} />;
  if (view.kind === "island") return <IslandUnit rt={rt} world={world} v={view} makeover={makeover} />;
  if (view.kind === "house") return <HouseUnit rt={rt} world={world} v={view} now={now} />;
  if (view.kind === "building") return <BuildingUnit rt={rt} world={world} v={view} />;
  return null;
}

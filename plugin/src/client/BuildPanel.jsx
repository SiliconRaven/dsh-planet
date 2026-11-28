// 建造模式侧边栏 (M5a): model palette docked on the right of the planet, reusing modelLibrary +
// modelThumbs thumbnails and displaying costOf(model) prices (display-only, no deduction).
// Selecting a model activates the live green/red placement ghost; clicking an existing building on
// the island shows quick move / rotate / delete controls.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { catalog, filterModels, lookName, subText } from "./modelLibrary.js";
import { peekThumb, thumbKey, thumbSpec, wantThumb, watchVisible } from "./modelThumbs.js";
import { costOf, formatCost } from "../shared/buildCost.js";
import { hud } from "./hudStore.js";
import { indexOf } from "./lookup.js";
import {
  clearBuildTool, deleteBuilding, rotateActive, selectBuildModel, setInteractMode,
  startMoveBuilding, undoActiveBlueprint,
} from "./buildActions.js";
import { Btn, Icon, Kbd, ScrollArea } from "./ui.jsx";

let cachedSizes = null;
function builtinSizes(rt) {
  if (!cachedSizes && rt.chunk?.state === "ready") {
    const s = rt.call("modelSizes");
    if (s && typeof s === "object") cachedSizes = s;
  }
  return cachedSizes;
}

function useVisible(ref) {
  const [on, setOn] = useState(false);
  useEffect(() => watchVisible(ref.current, setOn), []);
  return on;
}

function useThumb(rt, item, want) {
  const key = thumbKey(item, "s");
  const [got, setGot] = useState(() => ({ key, entry: peekThumb(key) }));
  const ready = rt.chunk?.state === "ready";
  useEffect(() => {
    const had = peekThumb(key);
    if (had) { setGot({ key, entry: had }); return undefined; }
    if (!want) return undefined;
    return wantThumb(rt, key, thumbSpec(item, "s"), { persist: true }, (entry) => setGot({ key, entry }));
  }, [key, want, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got.entry : peekThumb(key);
}

function BuildCard({ rt, item, active, onSelect }) {
  const ref = useRef(null);
  const visible = useVisible(ref);
  const entry = useThumb(rt, item, visible);
  const price = costOf(item);
  const sub = subText(item);
  return (
    <li ref={ref} className={`dpl-ml-card dpl-bld-card${active ? " on" : ""}`}>
      <button type="button" className="dpl-ml-b" aria-pressed={active} onClick={() => onSelect(item)}
        title={`${item.name}（${sub}）· ${formatCost(price)}：点击选中放到岛上`}>
        <span className="dpl-ml-art">
          {entry?.url ? <img className="dpl-ml-img" src={entry.url} alt="" draggable={false} />
            : entry?.error ? <span className="dpl-ml-q" aria-label="画不出来">?</span>
              : <span className="dpl-ml-ph" aria-hidden="true" />}
        </span>
        <span className="dpl-ml-n">{item.name}</span>
        <span className="dpl-bld-meta">
          <span className="dpl-ml-s">{sub}</span>
          <span className="dpl-bld-price" title="参考造价（不扣费）">{price} T</span>
        </span>
      </button>
    </li>
  );
}

const BUILD_CATS = [
  ["all", "全部"],
  ["own", "我的模型"],
  ["filler", "自带建筑"],
  ["leisure", "休闲设施"],
];

export function BuildPanel({ rt, world }) {
  const h = hud(rt);
  const islandId = h.buildIslandId;
  const island = islandId && world ? indexOf(world).islandById.get(islandId) ?? null : null;
  const assets = rt.blueprints?.assets ?? [];
  const sz = builtinSizes(rt);
  // Only placeable items: own assets (mine / ai) + built-in fillers & leisure models
  const placeable = useMemo(() => catalog(assets, sz).filter((x) => x.source !== "builtin" || x.cat === "filler" || x.cat === "leisure"), [assets, sz]);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [undoBusy, setUndoBusy] = useState(false);

  const items = useMemo(() => {
    const base = cat === "own"
      ? placeable.filter((x) => x.source !== "builtin")
      : cat === "all"
        ? placeable
        : placeable.filter((x) => x.cat === cat);
    const filtered = filterModels(base, { q, source: "all", cat: "all", look: "all", sort: "new" });
    // Put current island's style first among built-ins for quick access
    const look = island?.style?.houseStyle;
    if (!look) return filtered;
    return filtered.slice().sort((a, b) => {
      const ao = a.source !== "builtin" ? 0 : a.look === look ? 1 : 2;
      const bo = b.source !== "builtin" ? 0 : b.look === look ? 1 : 2;
      return ao - bo;
    });
  }, [placeable, cat, q, island?.style?.houseStyle]);

  const tool = h.buildTool;
  const ghost = h.buildGhost;
  const note = h.buildNote;
  const sel = rt.selection?.kind === "building" ? rt.selection : null;
  const selB = sel?.building ?? null;

  const doUndo = async () => {
    if (undoBusy) return;
    setUndoBusy(true);
    try { await undoActiveBlueprint(rt); } finally { setUndoBusy(false); }
  };

  return (
    <aside className="dpl-mk dpl-bld" aria-label="建造面板">
      <header className="dpl-mk-h">
        <span className="dpl-bld-av" aria-hidden="true"><Icon name="build" size={18} /></span>
        <div className="dpl-mk-tt">
          <h2>建造{island ? <b>{island.title}</b> : null}</h2>
          <span className="dpl-mk-s">{island?.style ? `${lookName(island.style.houseStyle)} · 仅显示参考价，不扣费` : "选一个模型放到岛上"}</span>
        </div>
        <div className="dpl-bld-hact">
          <button type="button" className="dpl-icon-btn" title="撤销上一步（Ctrl+Z）" aria-label="撤销" disabled={undoBusy} onClick={doUndo}>
            <Icon name="reset" size={15} />
          </button>
          <button type="button" className="dpl-icon-btn" title="退出建造（Esc）" aria-label="退出建造" onClick={() => setInteractMode(rt, "normal")}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </header>

      {/* Active ghost status or shortcut bar */}
      <div className={`dpl-bld-bar${tool ? (ghost ? (ghost.ok ? " ok" : " bad") : " active") : ""}`}>
        {tool ? (
          <>
            <div className="dpl-bld-bar-t">
              <b>{tool.kind === "place" ? `放置：${tool.name}` : `移动：${tool.name}`}</b>
              <small>
                {ghost ? (ghost.ok ? "绿色可放 · 左键放下" : `不可放：${ghost.label}`) : "移动鼠标到岛上选择位置"}
                {tool.cost ? ` · ${formatCost(tool.cost)}` : ""}
              </small>
            </div>
            <div className="dpl-bld-bar-b">
              <Btn kind="small" title="旋转 45°（R）" onClick={() => rotateActive(rt)}><Icon name="rotate" size={13} />旋转</Btn>
              <Btn kind="small" title="取消当前选中（Esc）" onClick={() => clearBuildTool(rt)}>取消</Btn>
            </div>
          </>
        ) : (
          <div className="dpl-bld-hints">
            <span><Kbd>R</Kbd> 旋转</span>
            <span>左键放置 / 选建筑</span>
            <span><Kbd>Del</Kbd> 删除</span>
            <span><Kbd>Ctrl</Kbd>+<Kbd>Z</Kbd> 撤销</span>
          </div>
        )}
      </div>

      {/* Quick actions for a clicked existing building on the island */}
      {selB && !tool ? (
        <div className="dpl-bld-sel">
          <div className="dpl-bld-sel-h">
            <b>{selB.name}</b>
            <span className="dpl-bld-sel-tag">{selB.typeLabel}</span>
            <span className="dpl-bld-price">{formatCost(costOf(selB))}</span>
          </div>
          <small className="dpl-bld-sel-sub">
            {selB.kind === "placement" ? "自由摆放：可直接在岛上拖动移动、按 R 旋转或删除" : "自动生成建筑：可删除或移动转为自由摆放"}
          </small>
          <div className="dpl-bld-sel-act">
            {selB.canMove ? (
              <Btn kind="small" onClick={() => startMoveBuilding(rt, sel.islandId, selB)}>
                <Icon name="move" size={13} />移动
              </Btn>
            ) : null}
            {selB.kind === "placement" ? (
              <Btn kind="small" onClick={() => rotateActive(rt)}>
                <Icon name="rotate" size={13} />旋转 <Kbd>R</Kbd>
              </Btn>
            ) : null}
            {selB.canDelete ? (
              <Btn kind="no small" onClick={() => deleteBuilding(rt, sel.islandId, selB)}>
                <Icon name="trash" size={13} />删除 <Kbd>Del</Kbd>
              </Btn>
            ) : null}
          </div>
        </div>
      ) : null}

      {note ? (
        <p className={`dpl-bld-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p>
      ) : null}

      <div className="dpl-bld-tools">
        <label className="dpl-search dpl-ml-search">
          <Icon name="search" size={14} />
          <input type="search" value={q} placeholder="搜模型：名字、风格" aria-label="搜模型" maxLength={50}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape" && q) { e.preventDefault(); e.stopPropagation(); setQ(""); } }} />
          {q ? <button type="button" className="dpl-icon-btn small" aria-label="清空" onClick={() => setQ("")}><Icon name="close" size={12} /></button> : null}
        </label>
        <div className="dpl-ml-cs dpl-bld-cats" role="radiogroup" aria-label="模型分类">
          {BUILD_CATS.map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={cat === id} onClick={() => setCat(id)}>{label}</button>
          ))}
        </div>
      </div>

      <ScrollArea className="dpl-mk-body dpl-bld-body">
        {items.length ? (
          <ul className="dpl-ml-grid dpl-bld-grid">
            {items.map((item) => (
              <BuildCard key={item.key} rt={rt} item={item} active={tool?.kind === "place" && tool.key === item.key}
                onSelect={(it) => selectBuildModel(rt, it)} />
            ))}
          </ul>
        ) : (
          <p className="dpl-note">没有找到可摆放的模型。</p>
        )}
      </ScrollArea>
    </aside>
  );
}

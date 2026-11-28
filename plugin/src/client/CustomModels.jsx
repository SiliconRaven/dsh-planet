// 自定义 → 模型: the model library (modelLibrary.js). Every model with its picture (drawn by the
// engine from the same build functions the planet uses: modelThumbs.js, scene/thumbs.js): the
// player's and the AI's own (glb or blocks: rename, categories, delete, 「AI 可用」, sharing) and the
// built-in ones, read only, by category (each style's buildings, leisure places, work stations,
// homes). Search, filters (source, category / tag, style) and sorting; a card opens a detail view.
// 自定义 → 让 AI 改: say what you want, pick models, and a DSH conversation opens with the request
// filled in; the AI builds a draft step by step, the planet previews it.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  batchDeleteNote, deleteAsset, deleteAssetsBatch, exportBundle, importBundle, pruneSelection,
  removeIdsFromSelection, renameAsset, selectAllIds, setAssetAi, setAssetTags, startRemodel,
} from "./bpEdit.js";
import {
  CATS, CAT_NAMES, DEFAULT_FILTER, LOOKS, SORTS, SOURCES, TAG_LEN, TAG_MAX, byText, catalog, facets, filterModels, groupModels,
  lookName, looksApply, normTags, sizeText, subText, tidyFilter, placeText, usesOf, whenText,
} from "./modelLibrary.js";
import { peekThumb, thumbKey, thumbSpec, wantThumb, watchVisible } from "./modelThumbs.js";
import { Btn, Confirm, EditField, Icon } from "./ui.jsx";

const msg = (err) => String(err?.message ?? err).slice(0, 160);

// ---------------------------------------------------------------- pictures

let sizes = null;
/** The built-in buildings' sizes, once the engine can say (scene/thumbs.js modelSizes). */
function builtinSizes(rt) {
  if (!sizes && rt.chunk?.state === "ready") { const s = rt.call("modelSizes"); if (s && typeof s === "object") sizes = s; }
  return sizes;
}

/** Whether el is on screen (a little ahead of the scroll). */
function useVisible(ref) {
  const [on, setOn] = useState(false);
  useEffect(() => watchVisible(ref.current, setOn), []);
  return on;
}

/** An item's picture ({ url } | { error } | null while it is drawn), asked for only while `want`. */
function useThumb(rt, item, size, want) {
  const key = thumbKey(item, size);
  const [got, setGot] = useState(() => ({ key, entry: peekThumb(key) }));
  const ready = rt.chunk?.state === "ready";
  useEffect(() => {
    const had = peekThumb(key);
    if (had) { setGot({ key, entry: had }); return undefined; }
    if (!want) return undefined;
    return wantThumb(rt, key, thumbSpec(item, size), { persist: size === "s" }, (entry) => setGot({ key, entry }));
  }, [key, want, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got.entry : peekThumb(key);
}

function ThumbImg({ entry, alt = "" }) {
  if (entry?.url) return <img className="dpl-ml-img" src={entry.url} alt={alt} draggable={false} />;
  if (entry?.error) return <span className="dpl-ml-q" role="img" aria-label="画不出来" title={`画不出来：${entry.error}`}>?</span>;
  return <span className="dpl-ml-ph" aria-hidden="true" />;
}

function ModelCard({ rt, item, aiOk, picked, onPick, onOpen }) {
  const ref = useRef(null);
  const visible = useVisible(ref);
  const entry = useThumb(rt, item, "s", visible);
  const own = item.source !== "builtin";
  const sub = subText(item);
  return (
    <li ref={ref} className={`dpl-ml-card${picked ? " on" : ""}`}>
      <button type="button" className="dpl-ml-b" onClick={() => onOpen(item.key)} title={`${item.name}（${sub}）：看大图和详情`}>
        <span className="dpl-ml-art"><ThumbImg entry={entry} /></span>
        <span className="dpl-ml-n">{item.name}</span>
        <span className="dpl-ml-s">{sub}</span>
      </button>
      {own ? (
        <label className="dpl-ml-sel" title="选中，用于导出或批量删除">
          <input type="checkbox" checked={picked} onChange={(e) => onPick(item.id, e.target.checked)} aria-label={`选中「${item.name}」`} />
        </label>
      ) : null}
      {own && aiOk && !item.ai ? <span className="dpl-ml-flag" title="AI 改岛时不会用它">AI 不用</span> : null}
    </li>
  );
}

// ---------------------------------------------------------------- filters

function ChipRow({ label, items, value, onPick }) {
  return (
    <div className="dpl-ml-row" role="radiogroup" aria-label={label}>
      <span className="dpl-ml-k">{label}</span>
      <span className="dpl-ml-cs">
        {items.map(([v, l, n]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)}>
            {l}{n != null ? <small>{n}</small> : null}
          </button>
        ))}
      </span>
    </div>
  );
}

function Tools({ f, fc, setF }) {
  const pickSource = (v) => {
    const patch = { source: v };
    if ((v === "mine" || v === "ai") && CAT_NAMES[f.cat]) patch.cat = "all";
    if (v === "builtin" && f.cat.startsWith("tag:")) patch.cat = "all";
    setF(patch);
  };
  const pickCat = (v) => {
    const patch = { cat: v };
    if (CAT_NAMES[v] && (f.source === "mine" || f.source === "ai")) patch.source = "all";
    if (v.startsWith("tag:") && f.source === "builtin") patch.source = "all";
    setF(patch);
  };
  const cats = [["all", "全部"], ...CATS.map((c) => [c.id, c.name, fc.cat[c.id] ?? 0]), ...fc.tags.slice(0, 12).map((t) => [`tag:${t.name}`, `#${t.name}`, t.n])];
  return (
    <div className="dpl-ml-tools">
      <label className="dpl-search dpl-ml-search">
        <Icon name="search" size={14} />
        <input type="search" value={f.q} placeholder="找模型：名字、分类、风格" aria-label="找模型" maxLength={60}
          onChange={(e) => setF({ q: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Escape" && f.q) { e.preventDefault(); e.stopPropagation(); setF({ q: "" }); } }} />
        {f.q ? <button type="button" className="dpl-icon-btn small" aria-label="清空搜索" onClick={() => setF({ q: "" })}><Icon name="close" size={12} /></button> : null}
      </label>
      <ChipRow label="来源" value={f.source} onPick={pickSource} items={SOURCES.map(([v, l]) => [v, l, fc.source[v] ?? 0])} />
      <ChipRow label="分类" value={f.cat} onPick={pickCat} items={cats} />
      <div className="dpl-ml-row dpl-ml-sort">
        <span className="dpl-ml-k">排序</span>
        <span className="dpl-ml-cs" role="radiogroup" aria-label="排序">
          {SORTS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={f.sort === v} onClick={() => setF({ sort: v })}>{l}</button>)}
        </span>
        {looksApply(f) ? (
          <select className="dpl-ml-look" value={f.look} aria-label="自带模型的风格" title="只看某个风格的自带模型" onChange={(e) => setF({ look: e.target.value })}>
            <option value="all">全部风格</option>
            {LOOKS.map((k) => <option key={k} value={k}>{lookName(k)}{fc.look[k] ? `（${fc.look[k]}）` : ""}</option>)}
          </select>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the detail view

const BUILTIN_NOTE = {
  filler: "星球按风格自己画的，只能看。AI 改岛时可以按 id 摆放它、拿它当地标，或者用别的模型换掉它。",
  leisure: "星球按风格自己画的，只能看。AI 改岛时可以按 id 摆放它。",
  station: "星球按风格自己画的，只能看。工位跟着岛的风格换样子。",
  home: "星球按风格自己画的，只能看。房子跟着岛的风格换样子；AI 也可以用你的模型换掉全岛的房子。",
};

function ModelDetail({ rt, item, aiOk, allTags, islands, onBack, onDeleted }) {
  const big = useThumb(rt, item, "l", true);
  const small = useThumb(rt, item, "s", true);
  const own = item.source !== "builtin";
  const [note, setNote] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(null); // { usedBy: null | [] }
  const [tagText, setTagText] = useState("");
  const uses = own ? usesOf(item.id, rt.blueprints, islands) : [];
  const run = async (key, fn, ok) => {
    setBusy(key); setNote(null);
    try { const r = await fn(); setNote({ ok: true, text: typeof ok === "function" ? ok(r) : ok }); return { ok: true }; }
    catch (err) { setNote({ ok: false, text: msg(err) }); return { error: msg(err) }; }
    finally { setBusy(null); }
  };
  const saveTags = (next) => run("tags", () => setAssetTags(rt, item.id, normTags(next)), "分类改好了");
  const addTag = (t) => {
    const s = normTags([t])[0];
    if (!s || item.tags.some((x) => x.toLowerCase() === s.toLowerCase())) return;
    saveTags([...item.tags, s]);
  };
  const del = async (force) => {
    try {
      const r = await deleteAsset(rt, item.id, { force });
      if (r.inUse) { setDeleting({ usedBy: r.usedBy }); return {}; }
      onDeleted(item.name);
      return {};
    } catch (err) { return { error: msg(err) }; }
  };
  const when = whenText(item.at);
  const sugg = allTags.filter((t) => !item.tags.some((x) => x.toLowerCase() === t.toLowerCase())).slice(0, 6);
  const shown = big?.url ? big : small?.url || small?.error ? small : big;
  return (
    <div className="dpl-ml-dt" onKeyDown={(e) => {
      if (e.key !== "Escape" || e.defaultPrevented || renaming || deleting) return;
      e.preventDefault(); e.stopPropagation(); onBack();
    }}>
      <button type="button" className="dpl-mk-back dpl-ml-back" onClick={onBack} autoFocus>
        <Icon name="back" size={14} /><span>回到模型库</span>
      </button>
      <div className="dpl-ml-big"><ThumbImg entry={shown} alt={`${item.name}的样子`} /></div>
      <div className="dpl-ml-title">
        {renaming ? (
          <EditField value={item.name} label="模型的新名字" saveText="改名" maxLength={40}
            onSave={(t) => run("rename", () => renameAsset(rt, item.id, t), `改名叫「${t.trim()}」了`)} onDone={() => setRenaming(false)} />
        ) : (
          <>
            <h3 title={item.id}>{item.name}</h3>
            {own ? <button type="button" className="dpl-icon-btn small" title="改名" aria-label="改名" onClick={() => setRenaming(true)}><Icon name="pencil" size={13} /></button> : null}
          </>
        )}
      </div>
      <dl className="dpl-ml-meta">
        {own ? <><dt>类型</dt><dd>{item.type === "glb" ? "glb 模型" : "积木模型"}</dd></> : <><dt>分类</dt><dd>{CAT_NAMES[item.cat]} · {lookName(item.look)}</dd></>}
        <dt>大小</dt><dd>{sizeText(item.size) || "跟着岛的比例"}</dd>
        {item.triangles != null ? <><dt>面数</dt><dd>{item.triangles.toLocaleString()} 个三角形</dd></> : null}
        {own ? <><dt>谁做的</dt><dd>{byText(item.by)}{when ? ` · ${when}` : ""}</dd></> : null}
        <dt>id</dt><dd><code>{item.id}</code></dd>
      </dl>
      {own ? (
        <>
          {aiOk ? (
            <label className="dpl-ml-ai">
              <input type="checkbox" checked={item.ai} disabled={busy === "ai"}
                onChange={(e) => run("ai", () => setAssetAi(rt, item.id, e.target.checked), e.target.checked ? "AI 可以用它了" : "AI 不会再用它")} />
              <span>AI 可用<small>{item.ai ? "AI 改岛时可以用它" : "AI 改岛时不会用它"}</small></span>
            </label>
          ) : null}
          <div className="dpl-ml-sub">
            <h4 className="dpl-mk-l2">分类<small>自己起名字，最多 {TAG_MAX} 个</small></h4>
            <div className="dpl-ml-tags">
              {item.tags.map((t) => (
                <span key={t} className="dpl-ml-tag">#{t}
                  <button type="button" aria-label={`去掉分类「${t}」`} title="去掉" disabled={busy === "tags"} onClick={() => saveTags(item.tags.filter((x) => x !== t))}><Icon name="close" size={10} /></button>
                </span>
              ))}
              {item.tags.length < TAG_MAX ? (
                <input className="dpl-ml-tagin" value={tagText} maxLength={TAG_LEN} placeholder={item.tags.length ? "再加一个" : "加一个分类，回车"} aria-label="加一个分类" disabled={busy === "tags"}
                  onChange={(e) => setTagText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") { e.preventDefault(); addTag(tagText); setTagText(""); }
                    if (e.key === "Escape" && tagText) { e.preventDefault(); e.stopPropagation(); setTagText(""); }
                  }} />
              ) : null}
            </div>
            {sugg.length && item.tags.length < TAG_MAX ? (
              <div className="dpl-ml-sugg"><span>常用：</span>{sugg.map((t) => <button key={t} type="button" className="dpl-link" disabled={busy === "tags"} onClick={() => addTag(t)}>#{t}</button>)}</div>
            ) : null}
          </div>
          <div className="dpl-ml-sub">
            <h4 className="dpl-mk-l2">用在哪</h4>
            <p className="dpl-ml-uses">{uses.length ? uses.map((u) => placeText(u, islands)).join("、") : "现在没有岛、草稿或预设在用它。"}</p>
          </div>
          {deleting ? (deleting.usedBy ? (
            <Confirm key="force" title={`「${item.name}」还有地方在用`} yes="仍然删除" busyText="正在删…" onYes={() => del(true)} onNo={() => setDeleting(null)}>
              <ul className="dpl-confirm-l">
                {deleting.usedBy.slice(0, 8).map((u, i) => <li key={i}>{placeText(u, islands)}</li>)}
                {deleting.usedBy.length > 8 ? <li>…还有 {deleting.usedBy.length - 8} 处</li> : null}
              </ul>
              仍然删除的话，这些地方会画成一个问号，直到换上别的模型。
            </Confirm>
          ) : (
            <Confirm key="ask" title={`删掉模型「${item.name}」？`} yes="删除" busyText="正在删…" onYes={() => del(false)} onNo={() => setDeleting(null)}>
              {uses.length ? <>这些地方在用它：{uses.map((u) => placeText(u, islands)).join("、")}。</> : null}
              删掉就找不回来了；想留一份的话先导出。
            </Confirm>
          )) : (
            <div className="dpl-mk-row">
              <Btn disabled={busy === "export"} title="把这个模型打成一个文件分享"
                onClick={() => run("export", () => exportBundle({ assets: [item.id], name: item.name }), (r) => `导出了（${Math.round((r.bytes ?? 0) / 1024)} KB）`)}>
                <Icon name="up" size={14} />导出
              </Btn>
              <Btn kind="no" onClick={() => setDeleting({ usedBy: null })}><Icon name="minus" size={14} />删除</Btn>
            </div>
          )}
        </>
      ) : <p className="dpl-note">{BUILTIN_NOTE[item.cat]}</p>}
      {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------- the tab

export function ModelsTab({ rt }) {
  const assets = rt.blueprints?.assets ?? [];
  // (the host knows which models the AI may use once it keeps drafts: docs/blueprint-api.md)
  const aiOk = rt.blueprints?.drafts != null;
  const islands = rt.world?.islands ?? [];
  const sz = builtinSizes(rt);
  const items = useMemo(() => catalog(assets, sz), [assets, sz]);
  const fc = useMemo(() => facets(items), [items]);
  const [fRaw, setFRaw] = useState(() => rt.modelFilter ?? DEFAULT_FILTER);
  const f = tidyFilter(fRaw, fc);
  const setF = (patch) => setFRaw((old) => { const n = { ...old, ...patch }; rt.modelFilter = n; return n; });
  const shown = useMemo(() => filterModels(items, f), [items, f.q, f.source, f.cat, f.look, f.sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = groupModels(shown);
  const [openKey, setOpenKey] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [batchDel, setBatchDel] = useState(null); // null | { mode: "ask", ids } | { mode: "force", inUse, deletedCount, failed }
  const rootRef = useRef(null);
  const scroll = useRef(0);
  const scroller = () => rootRef.current?.closest(".dpl-mk-body") ?? null;
  const open = (key) => { scroll.current = scroller()?.scrollTop ?? 0; setNote(null); setBatchDel(null); setOpenKey(key); };
  const back = () => setOpenKey(null);
  useLayoutEffect(() => { const s = scroller(); if (s) s.scrollTop = openKey ? 0 : scroll.current; }, [openKey]);
  const run = async (key, fn, ok) => {
    setBusy(key); setNote(null);
    try { const r = await fn(); setNote({ ok: true, text: typeof ok === "function" ? ok(r) : ok }); } catch (err) { setNote({ ok: false, text: msg(err) }); } finally { setBusy(null); }
  };
  const pick = (id, on) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const ownById = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const pickedNow = pruneSelection(picked, ownById);

  const item = openKey ? items.find((x) => x.key === openKey) : null;
  if (openKey && item) {
    return (
      <div className="dpl-mk-tabp" ref={rootRef}>
        <ModelDetail key={item.key} rt={rt} item={item} aiOk={aiOk} islands={islands} allTags={fc.tags.map((t) => t.name)} onBack={back}
          onDeleted={(name) => { setOpenKey(null); setPicked((s) => removeIdsFromSelection(s, [item.id])); setNote({ ok: true, text: `删掉了「${name}」` }); }} />
      </div>
    );
  }
  // (a style picked: only built-ins can match, the own models step aside)
  const ownShown = f.source !== "builtin" && !CAT_NAMES[f.cat] && f.look === "all";
  const ownGroup = groups.find((g) => g.id === "own");
  const visibleOwnIds = (ownGroup?.items ?? []).map((x) => x.id);
  const allVisiblePicked = visibleOwnIds.length > 0 && visibleOwnIds.every((id) => picked.has(id));
  const builtinGroups = groups.filter((g) => g.id !== "own");
  const filtered = f.q.trim() || f.source !== "all" || f.cat !== "all" || f.look !== "all";
  const nameOf = (id) => ownById.get(id)?.name || id;

  const runBatchDelete = async (ids, force, priorDeleted = 0, priorFailed = []) => {
    setBusy("delete");
    try {
      const r = await deleteAssetsBatch(rt, ids, { force });
      if (r.deleted.length) setPicked((s) => removeIdsFromSelection(s, r.deleted));
      const totalDeleted = priorDeleted + r.deleted.length;
      const allFailed = [...priorFailed, ...r.failed];
      if (!force && r.inUse.length) {
        setBatchDel({ mode: "force", inUse: r.inUse, deletedCount: totalDeleted, failed: allFailed });
        return {};
      }
      setBatchDel(null);
      setNote({
        ok: allFailed.length === 0 && r.inUse.length === 0,
        text: batchDeleteNote({ deleted: totalDeleted, inUse: r.inUse, failed: allFailed }),
      });
      return { ok: true };
    } catch (err) {
      return { error: msg(err) };
    } finally {
      setBusy(null);
    }
  };

  const grid = (list) => (
    <ul className="dpl-ml-grid">
      {list.map((x) => <ModelCard key={x.key} rt={rt} item={x} aiOk={aiOk} picked={picked.has(x.id)} onPick={pick} onOpen={open} />)}
    </ul>
  );
  return (
    <div className="dpl-mk-tabp dpl-ml" ref={rootRef}>
      <Tools f={f} fc={fc} setF={setF} />
      {ownShown ? (
        <section className="dpl-mk-sec">
          <h3 className="dpl-mk-l">我的和 AI 做的<small>点开能改名、分类、删除</small><span className="dpl-mk-n">{ownGroup?.items.length ?? 0}</span></h3>
          {ownGroup?.items.length ? (
            <div className={`dpl-ml-selbar${pickedNow.length ? " on" : ""}`}>
              <span>
                {pickedNow.length
                  ? (ownGroup.items.length === assets.length
                    ? `已选 ${pickedNow.length} / ${assets.length} 个`
                    : `已选 ${pickedNow.length} 个（当前显示 ${ownGroup.items.length} 个）`)
                  : "勾选左上角可批量导出或删除"}
              </span>
              <span className="dpl-ml-selacts">
                <button type="button" className="dpl-link" disabled={allVisiblePicked || !!busy}
                  onClick={() => { setBatchDel(null); setPicked((s) => selectAllIds(s, visibleOwnIds)); }}>
                  全选自定义
                </button>
                {pickedNow.length ? (
                  <button type="button" className="dpl-link" disabled={!!busy}
                    onClick={() => { setBatchDel(null); setPicked(new Set()); }}>
                    取消选择
                  </button>
                ) : null}
              </span>
            </div>
          ) : null}
          {ownGroup ? grid(ownGroup.items)
            : assets.length ? <p className="dpl-note">没有对得上的。</p>
              : <p className="dpl-note">还没有自己的模型。DSH 对话里的 AI 可以用 Blender 或脚本做 glb，也可以直接写积木 JSON，导入后就在这里。</p>}
          {batchDel ? (batchDel.mode === "force" ? (
            <Confirm key="batch-force" title={`${batchDel.inUse.length} 个模型还有地方在用`} yes={`仍然删除 (${batchDel.inUse.length})`} busyText="正在删…"
              onYes={() => runBatchDelete(batchDel.inUse.map((x) => x.id), true, batchDel.deletedCount, batchDel.failed)}
              onNo={() => {
                setNote({
                  ok: batchDel.failed.length === 0,
                  text: batchDeleteNote({ deleted: batchDel.deletedCount, inUse: batchDel.inUse, failed: batchDel.failed }),
                });
                setBatchDel(null);
              }}>
              {batchDel.deletedCount ? <>已先删除 {batchDel.deletedCount} 个未使用的模型。以下模型仍被引用：</> : <>以下模型仍被岛屿、草稿或预设引用：</>}
              <ul className="dpl-ml-del-list">
                {batchDel.inUse.map((x) => (
                  <li key={x.id}>
                    <span className="dpl-ml-del-name" title={x.id}>{nameOf(x.id)}</span>
                    <span className="dpl-ml-del-use" title={x.usedBy.map((u) => placeText(u, islands)).join("、")}>
                      {x.usedBy.slice(0, 2).map((u) => placeText(u, islands)).join("、")}{x.usedBy.length > 2 ? ` 等 ${x.usedBy.length} 处` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              仍然删除的话，这些地方会画成一个问号，直到换上别的模型；点「算了」会保留它们。
            </Confirm>
          ) : (
            <Confirm key="batch-ask" title={`删掉选中的 ${batchDel.ids.length} 个模型？`} yes={`删除 (${batchDel.ids.length})`} busyText="正在删…"
              onYes={() => runBatchDelete(batchDel.ids, false)} onNo={() => setBatchDel(null)}>
              <ul className="dpl-ml-del-list">
                {batchDel.ids.map((id) => {
                  const u = usesOf(id, rt.blueprints, islands);
                  return (
                    <li key={id}>
                      <span className="dpl-ml-del-name" title={id}>{nameOf(id)}</span>
                      {u.length ? <span className="dpl-ml-del-use">使用中（{u.length} 处）</span> : null}
                    </li>
                  );
                })}
              </ul>
              删掉就找不回来了；仍被使用的模型会先跳过并再次确认。
            </Confirm>
          )) : (
            <div className="dpl-mk-row">
              <Btn disabled={!pickedNow.length || !!busy} title={pickedNow.length ? "选中的模型打成一个文件分享" : "先在模型左上角勾选要分享的"}
                onClick={() => run("export", () => exportBundle({ assets: pickedNow, name: `星球模型-${pickedNow.length}个` }), (r) => `导出了（${Math.round((r.bytes ?? 0) / 1024)} KB）`)}>
                <Icon name="up" size={14} />导出{pickedNow.length ? ` ${pickedNow.length} 个` : ""}
              </Btn>
              {pickedNow.length ? (
                <Btn kind="no" disabled={!!busy} title="批量删除选中的自定义模型"
                  onClick={() => { setNote(null); setBatchDel({ mode: "ask", ids: pickedNow }); }}>
                  <Icon name="trash" size={14} />删除已选 ({pickedNow.length})
                </Btn>
              ) : null}
              <label className="dpl-btn dpl-file" title="导入别人分享的模型和预设（.dshplanet.json）">
                <Icon name="folder" size={14} />导入
                <input type="file" accept=".json,application/json" onChange={(e) => {
                  const fl = e.target.files?.[0];
                  e.target.value = "";
                  if (fl) run("import", () => importBundle(rt, fl), (r) => `导入了 ${r.assets?.length ?? 0} 个模型、${r.presets?.length ?? 0} 个预设`);
                }} />
              </label>
            </div>
          )}
          {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
        </section>
      ) : null}
      {builtinGroups.map((g, i) => (
        <section key={g.id} className="dpl-mk-sec">
          <h3 className="dpl-mk-l">{g.title}{i === 0 ? <small>自带的，只能看</small> : null}<span className="dpl-mk-n">{g.items.length}</span></h3>
          {grid(g.items)}
        </section>
      ))}
      {!shown.length && filtered ? (
        <div className="dpl-ml-none">
          <p className="dpl-note">没有找到。换个词，或者把筛选放宽一点。</p>
          <Btn kind="small" onClick={() => setF({ ...DEFAULT_FILTER, sort: f.sort })}>清空筛选</Btn>
        </div>
      ) : null}
      {!ownShown && note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
    </div>
  );
}

export function AiTab({ rt, island }) {
  const usable = (rt.blueprints?.assets ?? []).filter((a) => a.ai !== false);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const canStart = typeof rt.startSession === "function" || typeof rt.ctx?.uiWorkspace?.startSession === "function";
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await startRemodel(rt, island, text, usable.filter((a) => picked.has(a.id)));
      setNote({ ok: true, text: "对话已在星球上开好，要求填在输入框里：看一眼再发出去。" });
    } catch (err) {
      setNote({ ok: false, text: msg(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="dpl-mk-tabp">
      <section className="dpl-mk-sec">
        <h3 className="dpl-mk-l">让 AI 改这座岛<small>在星球里开一个对话，把你的要求填好；你看一眼再发</small></h3>
        <textarea className="dpl-mk-ask" rows={4} value={text} maxLength={1000} placeholder="比如：改成赛博朋克的城市，加一座符合风格的摩天大楼，广场边放几盏紫色灯箱"
          onChange={(e) => setText(e.target.value)} aria-label="想把岛改成什么样" />
        {usable.length ? (
          <div className="dpl-mk-sub">
            <h4 className="dpl-mk-l2">可以用这些模型<small>不选也行，AI 也能自己做新的</small></h4>
            <div className="dpl-chips">
              {usable.map((a) => (
                <button key={a.id} type="button" className="dpl-chip" aria-pressed={picked.has(a.id)} title={a.id}
                  onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}>
                  <span>{a.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <ul className="dpl-mk-how">
          <li>AI 的改动先进<b>草稿</b>：星球上一步步把预览建起来，你随时能看。</li>
          <li>满意了在岛卡片或这里点<b>采用</b>才生效，不满意就<b>丢弃</b>；采用时会顺手存成一个预设。</li>
          {!island.workspaceId ? <li>这座岛不是 DSH 的项目，对话会开在最近用的项目里，要求里写了岛的 key，AI 找得到。</li> : null}
        </ul>
        <div className="dpl-mk-row">
          <Btn kind="primary" disabled={!canStart || busy} onClick={start} title={canStart ? "在星球里开一个新对话，要求填在输入框里" : "这里开不了新对话"}>
            <Icon name="talk" size={14} />{busy ? "正在开对话…" : "开一个对话去改"}
          </Btn>
        </div>
        {note ? <p className={`dpl-note${note.ok ? "" : " bad"}`} role="status">{note.text}</p> : null}
      </section>
    </div>
  );
}

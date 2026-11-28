// 找人 (docs/M3a-game.md §5): a search box in the middle of the planet. Type to filter, ↑↓ to move,
// Enter flies there, Shift+Enter (or the row's talk button) opens 交谈, Esc closes. Opened with / or the top bar's 找人 button.
// Below the people: what was said in conversations (DSH's session search, contentSearch.js), from 2
// characters on, 300 ms after typing stops, stale calls aborted. A hit is the person, their task and
// the line with the words marked; picking it is the same as picking the person. Search is off in a
// stock DSH: one quiet line says so; a DSH without sessions.search shows no such section at all.
import React, { useEffect, useRef, useState } from "react";
import { finderResults, gameText, lookOf, wordOf } from "./hud.js";
import { setHud } from "./hudStore.js";
import { indexOf } from "./lookup.js";
import { talkTo } from "./Approvals.jsx";
import { Icon, Kbd, Portrait, StateTag, portraitSrc } from "./ui.jsx";
import { SEARCH_DEBOUNCE_MS, hitRows, markParts, searchQuery } from "./contentSearch.js";

/**
 * The content search for the typed text: null when this DSH cannot search, else
 * { state: "idle" | "loading" | "hits" | "off" | "error", query, items, hasMore, message }.
 * While a new search runs, the last hits stay (marked with the query they were found for).
 */
function useContentSearch(rt, text) {
  const can = rt.canSearch();
  const query = searchQuery(text);
  const [res, setRes] = useState(() => ({ state: rt.searchOff ? "off" : "idle", query: "", items: [], hasMore: false }));
  useEffect(() => {
    if (!can) return undefined;
    if (!query) {
      setRes((r) => (r.state === "idle" || r.state === "off" ? r : { state: "idle", query: "", items: [], hasMore: false }));
      return undefined;
    }
    setRes((r) => (r.state === "off" ? r : { ...r, state: "loading" }));
    const ac = new AbortController();
    const t = setTimeout(() => {
      rt.searchContent(query, ac.signal).then((out) => {
        if (ac.signal.aborted || out.kind === "aborted") return;
        if (out.kind === "hits") setRes({ state: "hits", query, items: out.items, hasMore: out.hasMore });
        else if (out.kind === "off") setRes({ state: "off", query, items: [], hasMore: false });
        else setRes({ state: "error", query, items: [], hasMore: false, message: out.message });
      }, () => {});
    }, SEARCH_DEBOUNCE_MS);
    return () => { clearTimeout(t); ac.abort(); };
  }, [can, query]); // eslint-disable-line react-hooks/exhaustive-deps
  return can ? { ...res, typed: query } : null;
}

export function Finder({ rt, world }) {
  const [q, setQ] = useState("");
  const [k, setK] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const people = finderResults(world, q, 60);
  const search = useContentSearch(rt, q);
  const hits = search && search.typed && search.items.length ? hitRows(world, search.items) : [];
  // one list for ↑↓ and Enter: the people, then the conversations
  const rows = [...people.map((e) => ({ kind: "person", key: `p:${e.id}`, e })), ...hits.map((h) => ({ kind: "hit", key: `h:${h.id}`, h }))];
  const src = portraitSrc(rt);
  const inbox = indexOf(world).inboxBySession;
  const cur = Math.min(k, Math.max(0, rows.length - 1));

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    list.current?.querySelector(`[data-i="${cur}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cur]);

  const close = () => setHud(rt, { finder: false });
  // (fly there; talking is separate: Shift+Enter or the row's talk button — decision 76)
  const pick = (r, talk = false) => {
    if (!r) return;
    if (r.kind === "person") { close(); if (talk) talkTo(rt, r.e); else rt.flyTo(r.e.id); return; }
    const h = r.h;
    if (h.archived) return; // DSH cannot open an archived conversation (restore it in 小人管理)
    close();
    if (h.entry) { if (talk) talkTo(rt, h.entry); else rt.flyTo(h.entry.id); } else rt.openInDsh(h.id);
  };
  const onKey = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      const d = e.key === "ArrowDown" ? 1 : -1;
      setK((cur + d + rows.length) % rows.length);
      return;
    }
    if (e.key === "Enter") { e.preventDefault(); pick(rows[cur], e.shiftKey); }
  };
  const rowId = (r) => (r.kind === "person" ? `dpl-fi-${r.e.id}` : `dpl-fh-${r.h.id}`);
  const active = rows.length ? rowId(rows[cur]) : undefined;
  const showSearch = Boolean(search && search.typed);
  return (
    <div className="dpl-finder-back" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="dpl-finder dpl-hud dpl-panel" role="dialog" aria-modal="true" aria-label="找人">
        <div className="dpl-finder-in">
          <Icon name="search" size={18} className="dpl-finder-ic" />
          <input ref={input} type="text" value={q} placeholder={search ? "找人：名字、任务、岛名，或对话里说过的话" : "找人：名字、任务或岛名"}
            spellCheck={false} autoComplete="off"
            role="combobox" aria-expanded="true" aria-controls="dpl-finder-list" aria-activedescendant={active} aria-autocomplete="list"
            onChange={(e) => { setQ(e.target.value); setK(0); }} onKeyDown={onKey} />
          <Kbd>Esc</Kbd>
        </div>
        <ul ref={list} id="dpl-finder-list" role="listbox" aria-label="找到的人和对话" className="dpl-finder-list">
          {showSearch && people.length ? <li role="presentation" className="dpl-fi-h">人<span>{people.length}</span></li> : null}
          {people.map((e, i) => {
            const look = lookOf(e);
            return (
              <li key={e.id} id={`dpl-fi-${e.id}`} data-i={i} role="option" aria-selected={i === cur}
                className={`dpl-fi${e.sub ? " sub" : ""}`} onPointerMove={() => { if (i !== cur) setK(i); }} onClick={() => pick(rows[i])}>
                <Portrait src={src} name={e.name} look={look} size={30} />
                <span className="dpl-fi-m">
                  <span className="dpl-fi-1"><b>{e.name}</b><span className="dpl-fi-t">{e.title}</span></span>
                  <span className="dpl-fi-2"><Icon name="island" size={12} />{e.islandTitle ?? "—"}{e.bubble?.text && e.bubble.kind !== "sleep" ? ` · ${gameText(e.bubble.text)}` : ""}</span>
                </span>
                <StateTag look={look} word={wordOf(e, inbox.get(e.id))} />
                <button type="button" className="dpl-icon-btn small dpl-fi-talk" aria-label={`和${e.name}交谈`} title="交谈（Shift+回车）"
                  onClick={(ev) => { ev.stopPropagation(); pick(rows[i], true); }}>
                  <Icon name="talk" size={13} />
                </button>
              </li>
            );
          })}
          {people.length || hits.length ? null : <li className="dpl-fi-none">没找到「{q}」</li>}
          {showSearch ? (
            <ContentHits search={search} hits={hits} base={people.length} cur={cur} src={src} inbox={inbox}
              onHover={(i) => { if (i !== cur) setK(i); }} onPick={(i) => pick(rows[i])} />
          ) : null}
        </ul>
        <footer className="dpl-finder-f">
          <span><Kbd>↑</Kbd><Kbd>↓</Kbd> 选</span>
          <span><Kbd>回车</Kbd> 飞过去</span>
          <span><Kbd>Shift</Kbd><Kbd>回车</Kbd> 交谈</span>
          <span><Kbd>Esc</Kbd> 关</span>
        </footer>
      </div>
    </div>
  );
}

/** The conversations section: its heading or one quiet line, then a row per hit. */
function ContentHits({ search, hits, base, cur, src, inbox, onHover, onPick }) {
  const s = search.state;
  if (s === "off") return <li role="presentation" className="dpl-fi-quiet"><Icon name="search" size={13} />对话内容搜索没打开（DSH 默认关着）</li>;
  if (s === "error") return <li role="presentation" className="dpl-fi-quiet bad">对话内容没搜成：{search.message}</li>;
  if (!hits.length) {
    return (
      <li role="presentation" className="dpl-fi-quiet">
        <Icon name="search" size={13} />{s === "loading" || s === "idle" ? "正在搜对话内容…" : base ? `对话里没找到「${search.typed}」` : "对话里也没有"}
      </li>
    );
  }
  return (
    <>
      <li role="presentation" className="dpl-fi-h">
        对话里说过<span>{hits.length}{search.hasMore ? "+" : ""}</span>
        {s === "loading" ? <em>正在搜…</em> : search.hasMore ? <em>只列前 20 个对话</em> : null}
      </li>
      {hits.map((h, j) => {
        const i = base + j;
        const e = h.entry;
        const name = e?.name ?? h.archived?.name ?? "不在星球上";
        const title = e?.title ?? h.archived?.title ?? "";
        const look = e ? lookOf(e) : "home";
        const parts = markParts(h.snippet, search.query);
        const tip = h.archived ? "这个对话归档了：在小人管理最下面恢复，才能打开" : e ? `${name} · ${title}\n点一下飞过去${e.sub ? "，看他的对话" : "并交谈"}` : "不在星球上：在 DSH 里打开";
        return (
          <li key={h.id} id={`dpl-fh-${h.id}`} data-i={i} role="option" aria-selected={i === cur} aria-disabled={h.archived ? true : undefined}
            className={`dpl-fi dpl-fh${h.archived ? " off" : ""}`} title={tip} onPointerMove={() => onHover(i)} onClick={() => onPick(i)}>
            <Portrait src={src} name={name} look={look} size={30} />
            <span className="dpl-fi-m">
              <span className="dpl-fi-1"><b>{name}</b><span className="dpl-fi-t">{title}</span></span>
              <span className="dpl-fh-s">{parts.length ? parts.map((p, n) => (p.hit ? <mark key={n}>{p.text}</mark> : <React.Fragment key={n}>{p.text}</React.Fragment>)) : "（没有摘录）"}</span>
            </span>
            {e ? <StateTag look={look} word={wordOf(e, inbox.get(e.id))} /> : <span className="dpl-fh-k">{h.archived ? "已归档" : "不在星球上"}</span>}
          </li>
        );
      })}
    </>
  );
}

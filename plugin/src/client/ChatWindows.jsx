// Conversation windows (they replace the M3a dock; docs/research/R3-in-game-chat.md): DSH's own
// conversation UI (messages, composer, approvals, stop) for up to four sessions at once, each in a
// window over the planet. Drag a window by its header, resize it from any edge or corner, click to
// bring it to the front, minimize it to a chip in the bottom row (ChatTray), double-click the header
// to maximize or restore, close it. A narrow panel (chatWindows.js NARROW_PX) shows one docked
// window at a time, the way the dock did, with the others as chips.
//
// runtime.js owns the open list and the session references (DSH unmounts the panel on every switch);
// chatWindows.js does the arithmetic; this file only draws. Every window has its own ChatBoundary:
// an embed that throws shows its error in that window only.
import React, { useLayoutEffect, useRef, useState } from "react";
import { personView } from "./lookup.js";
import { lookOf, rosterById, wordOf } from "./hud.js";
import { Btn, Icon, Portrait, StateTag, portraitSrc } from "./ui.jsx";
import { setHud } from "./hudStore.js";
import { talkTo } from "./Approvals.jsx";
import { boundsOf, cascadeRect, clampRect, maxRect, moveRect, resizeRect, stackOrder, topWin } from "./chatWindows.js";

/** Our session-scoped child slot of `main` (declared in index.jsx). */
export const CHAT_SLOT = "dsh-planet.chat";

/** Inside the embedded Conversation: just the chat view (an embedded occurrence has no header). */
const ChatOnly = (p) => p.renderSlot("conversation.session", { view: "chat" });

/** The CHAT_SLOT entry (session scope): DSH's shared Conversation content, embedded. */
export function makeChatSlot(rt) {
  return function ChatSlot({ renderFactorySlot, sessionId }) {
    return renderFactorySlot(
      "conversation.content",
      { variant: "embedded", phase: "active", hero: false },
      { slots: { views: ChatOnly }, fallback: <NoEmbed rt={rt} id={sessionId ?? rt.chat?.id ?? null} /> },
    );
  };
}

/** This DSH has no shared Conversation content to embed: offer its own page instead. */
function NoEmbed({ rt, id }) {
  return (
    <div className="dpl-chat-note">
      <span>这个版本的 DSH 不能在星球上交谈。</span>
      {id ? <Btn kind="primary" onClick={() => rt.openInDsh(id)}>在 DSH 里打开</Btn> : null}
    </div>
  );
}

/** A window's error box: what went wrong, 在 DSH 里打开 and 再试一次 (retry). */
function ChatError({ rt, id, error, retry }) {
  return (
    <div className="dpl-chat-note" role="alert">
      <Icon name="warn" size={22} className="dpl-chat-note-ic" />
      <span>这段交谈没显示出来：{String(error?.message ?? error).slice(0, 200)}</span>
      <span className="dpl-chat-note-b">
        {id ? <Btn kind="primary" onClick={() => rt.openInDsh(id)}>在 DSH 里打开</Btn> : null}
        <Btn onClick={retry}>再试一次</Btn>
      </span>
    </div>
  );
}

/** A broken embed must not take the planet (or the other windows) down with it. */
class ChatBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null, gen: 0 }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    try { this.props.rt.fail("chat", error); this.props.rt.emit(); } catch { /* the note below is what matters */ }
  }
  render() {
    const { error, gen } = this.state;
    if (!error) return <React.Fragment key={gen}>{this.props.children}</React.Fragment>;
    const { rt, id } = this.props;
    return <ChatError rt={rt} id={id} error={error} retry={() => this.setState((s) => ({ error: null, gen: s.gen + 1 }))} />;
  }
}

/**
 * Who a window is with: name, task, island, state (null fields while the world does not know them:
 * a conversation just made with 新建 → 新对话 is on the planet only after its first message).
 */
function chatInfo(world, id) {
  const v = world ? personView(world, id) : null;
  const e = world ? rosterById(world).get(id) : null;
  const look = v ? lookOf({ state: v.state, place: e?.place ?? (v.outdoor ? "outside" : "indoors") }) : "idle";
  const name = e?.name ?? null;
  const sub = v?.sub === true;
  const free = v?.free === true;
  // an apprentice's (or free agent's) own conversation
  const who = !name ? (v ? v.title || "任务" : "新对话")
    : free ? `看自由人 ${name} 的对话`
      : sub ? `看${/子代理/.test(name) ? "" : "子代理 "}${name} 的对话`
        : `和${name}交谈`;
  return {
    v, name, sub: sub || free, who, title: v ? v.title || "任务" : "新对话", look,
    word: v ? wordOf({ state: v.state, place: e?.place }, v.inbox) : null, island: v?.island?.title ?? null,
    master: (sub || free) && v.parentId ? { id: v.parentId, name: rosterById(world).get(v.parentId)?.name ?? v.parentName ?? null } : null,
  };
}

/**
 * Which window shows where. Floating: every window that is not minimized; the minimized ones are
 * chips. Docked (narrow panel): only the front one, none while the 改造 panel has the place; every
 * other open window is a chip.
 */
export function chatLayout(rt, makeover) {
  const list = rt.chats;
  if (rt.chatMode === "dock") {
    const top = makeover ? null : topWin(list);
    return { docked: top?.id ?? null, tray: list.filter((w) => w !== top) };
  }
  return { docked: null, tray: list.filter((w) => w.min) };
}

/** Planet-area size (the panel minus the 改造 panel and the docked window), followed as it changes. */
function useAreaOf(layerRef) {
  const [area, setArea] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const shell = layerRef.current?.parentElement;
    const root = shell?.querySelector(":scope > .dpl-root");
    if (!root) return undefined;
    const measure = () => {
      const r = root.getBoundingClientRect();
      const w = Math.round(r.width), h = Math.round(r.height);
      setArea((a) => (a.w === w && a.h === h ? a : { w, h }));
    };
    measure();
    if (typeof ResizeObserver !== "function") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return area;
}

/** The layer over the planet area that holds the windows (index.jsx, beside the planet page). */
export function ChatWindows({ rt, world, makeover }) {
  const layerRef = useRef(null);
  const area = useAreaOf(layerRef);
  const bounds = boundsOf(area.w, area.h);
  const measured = area.w > 0 && area.h > 0;
  const list = rt.chats;
  // where each one is drawn: its own rect kept inside the area (windows opened before the area was
  // measured have none yet: they cascade in the order they were opened, and keep that place)
  const own = new Map();
  const rects = new Map();
  if (measured) {
    const taken = [];
    for (const w of [...list].sort((a, b) => a.openedAt - b.openedAt)) {
      const r = clampRect(w.rect ?? cascadeRect(bounds, taken), bounds);
      own.set(w.id, r);
      rects.set(w.id, w.max ? maxRect(bounds) : r);
      if (!w.min && !w.max) taken.push(r);
    }
  }
  useLayoutEffect(() => {
    rt.chatBounds = measured ? bounds : null;
    // (no emit: they are drawn there already)
    if (measured && rt.chats.some((w) => !w.rect && own.has(w.id))) rt.chats = rt.chats.map((w) => (w.rect || !own.has(w.id) ? w : { ...w, rect: own.get(w.id) }));
  });
  const kit = rt.embedKit;
  const dock = rt.chatMode === "dock";
  if (!kit || !list.length || !measured) return <div ref={layerRef} className="dpl-wins" />;

  const lay = chatLayout(rt, makeover);
  const order = stackOrder(list);
  const front = topWin(list);
  const src = portraitSrc(rt);
  return (
    <div ref={layerRef} className={`dpl-wins${dock ? " dock" : ""}`}>
      {list.map((w) => (
        <ChatWindow key={w.id} rt={rt} world={world} kit={kit} win={w} rect={rects.get(w.id)} bounds={bounds} src={src}
          z={order.indexOf(w.id) + 1} docked={dock} hidden={dock ? lay.docked !== w.id : w.min} front={front?.id === w.id} layerRef={layerRef} />
      ))}
    </div>
  );
}

const EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** 飞到他身边 (the header's fly button, or the portrait): a maximized window steps aside first. */
function flyToWin(rt, win) {
  if (win.max) rt.toggleMaxChat(win.id);
  rt.flyTo(win.id);
}

/**
 * Follow the pointer from a press on the header (edge null: move) or an edge / corner (resize). The
 * window's style is written directly while dragging; the result goes to runtime.js when let go.
 */
function follow(e, { node, layer, rect: given, bounds, edge, done }) {
  const sx = e.clientX, sy = e.clientY;
  // start from what is on screen (a drag that just ended may not have been rendered yet)
  const st = node.style;
  const now = { x: parseFloat(st.left), y: parseFloat(st.top), w: parseFloat(st.width), h: parseFloat(st.height) };
  const rect = Object.values(now).every(Number.isFinite) ? now : given;
  let last = rect, moved = false;
  layer?.classList.add("dragging", edge ? `rz-${edge}` : "moving");
  const move = (ev) => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    moved = true;
    last = edge ? resizeRect(rect, edge, dx, dy, bounds) : moveRect(rect, dx, dy, bounds);
    const s = node.style;
    s.left = `${last.x}px`; s.top = `${last.y}px`; s.width = `${last.w}px`; s.height = `${last.h}px`;
  };
  const end = () => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", end, true);
    window.removeEventListener("pointercancel", end, true);
    window.removeEventListener("blur", end);
    layer?.classList.remove("dragging", edge ? `rz-${edge}` : "moving");
    if (moved) done(last);
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);
  window.addEventListener("blur", end);
}

function ChatWindow({ rt, world, kit, win, rect, bounds, src, z, docked, hidden, front, layerRef }) {
  const ref = useRef(null);
  const i = chatInfo(world, win.id);
  const floating = !docked;
  const who = i.who;
  const grab = (e, edge) => {
    if (!floating || win.max || e.button !== 0 || !ref.current) return;
    if (!edge && e.target.closest?.("button, a, input, textarea, select")) return;
    e.preventDefault(); // no text selection while dragging
    try {
      follow(e, {
        node: ref.current, layer: layerRef.current, rect, bounds, edge,
        done: (r) => { try { rt.setChatRect(win.id, r); } catch (err) { rt.fail("chat-move", err); } },
      });
    } catch (err) { rt.fail("chat-move", err); }
  };
  const style = docked ? { zIndex: z } : { left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: z };
  return (
    <section ref={ref} className={`dpl-chat dpl-cw${docked ? " docked" : ""}${win.max ? " max" : ""}${front ? " front" : ""}`}
      style={style} hidden={hidden} aria-label={`交谈：${i.name ?? i.title}`} data-session={win.id}
      onPointerDownCapture={() => { if (!front) rt.focusChat(win.id); }}
      onFocusCapture={() => { if (!front) rt.focusChat(win.id); }}>
      <header className="dpl-chat-h" onPointerDown={(e) => grab(e, null)}
        onDoubleClick={(e) => { if (floating && !e.target.closest?.("button")) rt.toggleMaxChat(win.id); }}>
        {i.name ? (
          <button type="button" className="dpl-chat-pt" title={i.v ? `飞到${i.name}身边` : `${i.name}还在房子里`} aria-label={`飞到${i.name}身边`}
            disabled={!i.v} onClick={() => flyToWin(rt, win)}>
            <Portrait src={src} name={i.name} look={i.look} size={36} />
          </button>
        ) : null}
        <div className="dpl-chat-tt" title={floating ? `${who}\n拖动标题栏移动，双击${win.max ? "还原" : "放大"}` : who}>
          <span className="dpl-chat-1">
            <strong className="dpl-chat-t">{who}</strong>
            {i.word ? <StateTag look={i.look} word={i.word} /> : null}
          </span>
          <span className="dpl-chat-s">
            {!i.v ? "第一句话发出去，他就从房子里走出来" : null}
            {i.master ? (
              <button type="button" className="dpl-chat-master" title={`飞到主代理${i.master.name ? ` ${i.master.name} ` : ""}那里，和他交谈`}
                onClick={() => talkTo(rt, { id: i.master.id })}>找主代理{i.master.name ? ` ${i.master.name}` : ""}</button>
            ) : null}
            {i.master ? " · " : null}
            {i.name ? `任务：${i.title}` : null}{i.island ? `${i.name ? " · " : ""}${i.island}` : ""}
          </span>
        </div>
        {i.v ? (
          <button type="button" className="dpl-icon-btn" title={`飞到${i.name ?? "他"}身边`} aria-label={`飞到${i.name ?? "他"}身边`} onClick={() => flyToWin(rt, win)}>
            <Icon name="fly" />
          </button>
        ) : null}
        <button type="button" className="dpl-icon-btn" title="在 DSH 里打开" aria-label="在 DSH 里打开" onClick={() => rt.openInDsh(win.id)}>
          <Icon name="open" />
        </button>
        <button type="button" className="dpl-icon-btn" title="收起（到下面一排）" aria-label="收起交谈" onClick={() => rt.minimizeChat(win.id)}>
          <Icon name="dash" />
        </button>
        <button type="button" className="dpl-icon-btn" title="关闭交谈" aria-label="关闭交谈" onClick={() => rt.closeChat(win.id)}>
          <Icon name="close" />
        </button>
      </header>
      <div className="dpl-chat-body">
        {win.ref ? (
          <ChatBoundary rt={rt} id={win.id}>
            <kit.SessionProvider session={win.ref}>{kit.renderSlot(CHAT_SLOT, { sessionId: win.id })}</kit.SessionProvider>
          </ChatBoundary>
        ) : (
          // DSH would not retain the session (an apprentice it does not know yet: "unknown session")
          <ChatError key={win.tries ?? 0} rt={rt} id={win.id} error={win.error ?? "打不开"} retry={() => rt.retryChat(win.id)} />
        )}
      </div>
      {floating && !win.max ? EDGES.map((d) => <i key={d} className={`dpl-cw-rz ${d}`} aria-hidden="true" onPointerDown={(e) => grab(e, d)} />) : null}
    </section>
  );
}

/**
 * The chips of conversations that are open but not shown (minimized; in a narrow panel, all but
 * the docked one), in the bottom row right of the dock buttons. A chip brings its window back.
 */
export function ChatTray({ rt, world, makeover }) {
  const { tray } = chatLayout(rt, makeover);
  if (!tray.length || !rt.embedKit) return null;
  const src = portraitSrc(rt);
  return (
    <div className="dpl-cw-tray" role="toolbar" aria-label={`收起的交谈：${tray.length} 个`}>
      {[...tray].sort((a, b) => a.openedAt - b.openedAt).map((w) => {
        const i = chatInfo(world, w.id);
        const who = i.who;
        return (
          <span key={w.id} className="dpl-cw-chip dpl-hud dpl-panel">
            <button type="button" className="dpl-cw-chip-b" onClick={() => {
              if (rt.chatMode === "dock") setHud(rt, { makeover: null }); // docked: the 改造 panel gives the place back
              rt.focusChat(w.id);
            }}
              title={`${who}${i.name ? `\n任务：${i.title}` : ""}${i.word ? `\n${i.word}` : ""}\n点一下打开`}>
              {i.name ? <Portrait src={src} name={i.name} look={i.look} size={26} /> : <Icon name="talk" size={15} />}
              <span className="dpl-cw-chip-t">{i.name ?? i.title}</span>
            </button>
            <button type="button" className="dpl-cw-chip-x" title="关闭交谈" aria-label={`关闭${who}`} onClick={() => rt.closeChat(w.id)}>
              <Icon name="close" size={12} />
            </button>
          </span>
        );
      })}
    </div>
  );
}

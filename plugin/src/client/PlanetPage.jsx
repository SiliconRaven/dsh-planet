// The planet page (DSH `main` panel). The engine lives outside React (runtime.js): attach on
// mount, detach on unmount. The game HUD per docs/M3a-game.md §5 (§8 for what is where).
import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { resolveSelection } from "./lookup.js";
import { usePanelSize, usePlanetWorld } from "./useWorld.js";
import { CSS } from "./styles.js";
import { alertsOf, nextAlertIndex } from "./hud.js";
import { hud, setHud } from "./hudStore.js";
import { TopBar } from "./TopBar.jsx";
import { Roster, RosterButton } from "./Roster.jsx";
import { Alerts, openAlert } from "./Alerts.jsx";
import { Finder } from "./Finder.jsx";
import { UnitPanel } from "./UnitPanel.jsx";
import { Controls, EmptyState } from "./Controls.jsx";
import { DebugPanel } from "./DebugPanel.jsx";
import { Btn } from "./ui.jsx";
import { LevelToasts, useLevelUps } from "./LevelUp.jsx";
import { DraftDock } from "./DraftBar.jsx";
import { activeMakeover, closeMakeover } from "./Makeover.jsx";
import { ChatTray, chatLayout } from "./ChatWindows.jsx";
import { sideCover } from "./chatWindows.js";
import { cameraKeyControl, cameraKeyFromRelease, keyAction } from "./keys.js";
import { KeyHelp } from "./KeyHelp.jsx";
import { HostRestartNotice } from "./HostNotice.jsx";
import { Onboarding } from "./Onboarding.jsx";
import { initOnboarding, onboardingStep, skipOnboarding } from "./onboarding.js";
import {
  clearBuildTool, deleteBuilding, rotateActive, setInteractMode, toggleInteractMode, undoActiveBlueprint,
} from "./buildActions.js";
import { MANUAL_BUILD } from "./features.js";
import { finishPlanetSwitch, shownPlanet } from "./planetSwitch.js";

/**
 * How much room the planet area has (DSH's sidebar, the 改造 panel and a docked conversation take the rest):
 *   wide    — roster panel left, alert cards right, unit panel bottom centre;
 *   compact — the roster is a button + drawer, the unit panel a bottom sheet above the dock;
 *   tiny    — also: alert cards shrink to portraits, the top bar drops its words.
 */
export function layoutOf({ w, h }) {
  if (!(w > 0)) return { compact: false, tiny: false };
  const compact = w < 960 || h < 600;
  return { compact, tiny: w < 620 };
}

const TYPING = "input, select, textarea, [contenteditable=''], [contenteditable='true']";
/** Keys we act on: on the page itself or on our own panel, never inside a conversation window. */
const ours = (t) => !t || t === document.body || t === document.documentElement || Boolean(t.closest?.(".dpl-shell"));

export function PlanetPage(props) {
  const { rt } = props;
  useSyncExternalStore(rt.subscribe, rt.version);
  const { world, now, ready } = usePlanetWorld(props, rt);
  const rootRef = useRef(null);
  const stageRef = useRef(null);
  const size = usePanelSize(rootRef);
  const { compact, tiny } = layoutOf(size);
  const latest = useRef(null);
  latest.current = { world, ready };
  const open = useRef({ refreshed: false, turned: false });
  const h = hud(rt);

  // Once per open, after the first real world reaches the attached engine: turn to what needs you.
  const tryTurn = () => {
    const o = open.current;
    const { world: w, ready: r } = latest.current;
    if (o.turned || !r || !rt.attached) return;
    o.turned = true;
    if (w.attention?.islandId) rt.turnTo(w.attention.islandId);
  };

  useEffect(() => {
    let alive = true;
    rt.onMount();
    setHud(rt, { drawer: false, finder: false, pop: null, makeover: null, keys: false, interactMode: "normal", buildTool: null, buildGhost: null, buildNote: null });
    initOnboarding(rt);
    rt.loadEngine().then(() => {
      if (!alive || !stageRef.current) return;
      rt.attach(stageRef.current);
      tryTurn();
      // (a fly to another planet asked for while the page was away: now that the engine is here)
      finishPlanetSwitch(rt, latest.current.world);
    }, () => {});
    return () => {
      alive = false;
      rt.onUnmount();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    rt.pushWorld(world);
    tryTurn();
  }, [world]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another planet (planetSwitch.js): once its world is in the engine, the camera moves and it fades in.
  // The planet shown can also change by itself (a plugin's planet arrives with the mod feed, or goes
  // away): then turn to where to look first there, as on opening.
  const shownRef = useRef(null);
  useEffect(() => {
    const was = shownRef.current;
    shownRef.current = shownPlanet(world);
    if (!rt.attached || finishPlanetSwitch(rt, world)) return;
    if (was !== null && was !== shownRef.current && !rt.planetSwitch && world.attention?.islandId) rt.turnTo(world.attention.islandId);
  }, [world, h.planet]); // eslint-disable-line react-hooks/exhaustive-deps

  // Island levels: a notice when one goes up (M3b §3.2, docs/M3b-world.md §10).
  useLevelUps(rt, world, ready);

  // Once per open: read the agent-pulse projections of recently used sessions that have none.
  useEffect(() => {
    if (!ready || open.current.refreshed) return;
    open.current.refreshed = true;
    rt.refreshCold(world.coldIds.slice(0, 20));
  }, [ready, world]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hotkeys (docs/M3a-game.md §5; which key is what: keys.js, listed on the ? card): / 找人 · Space next
  // who needs you · 1–9 the nth alert · ] A E D the top bar's counters (干活 · 请示 · 出事 · 交差) ·
  // N 新建 · M all conversation windows down / back · ? the card · Esc closes layer by layer (a
  // conversation window: the front one), then back to the overview · Alt+D debug. Only while the
  // planet page has focus; not while typing or in a conversation window.
  useEffect(() => {
    /** Esc: the top-most thing that is open; false when there was nothing left to close. */
    const escape = () => {
      if (onboardingStep(rt) !== null) { skipOnboarding(rt); return true; }
      const s = hud(rt);
      if (s.keys) { setHud(rt, { keys: false }); return true; }
      if (s.finder) { setHud(rt, { finder: false }); return true; }
      if (s.pop) { setHud(rt, { pop: null }); return true; }
      if (s.drawer) { setHud(rt, { drawer: false }); return true; }
      if (s.buildTool) { clearBuildTool(rt); return true; }
      if (s.interactMode === "build" || s.interactMode === "inspect") { setInteractMode(rt, "normal"); return true; }
      if (s.makeover) { closeMakeover(rt); return true; }
      if (rt.selection) { rt.select(null); return true; }
      if (rt.chat) { rt.closeChat(); return true; }
      if (rt.call("isZoomed")) { rt.overview(); return true; }
      return false;
    };
    const onKey = (e) => {
      if (e.defaultPrevented || e.isComposing) return;
      const t = e.target;
      if (t?.closest?.(".dpl-chat")) return; // the conversation's own keys (Esc Esc stops a run)
      const s = hud(rt);
      // Free-camera continuous keys in island mode (WASD/Arrows pan, Q/E yaw, R/F pitch; R yields in build mode)
      if (ours(t) && !t?.closest?.(TYPING) && !t?.isContentEditable && !t?.closest?.(".dpl-mk:not(.dpl-bld)") && !s.finder && !s.keys && onboardingStep(rt) === null) {
        const camCtrl = cameraKeyControl(e, {
          mode: rt.call("isZoomed") ? "island" : "overview",
          buildingRotate: s.interactMode === "build" || rt.selection?.kind === "building",
        });
        if (camCtrl) {
          e.preventDefault();
          rt.call("setCameraKey", camCtrl, true);
          return;
        }
      }
      const k = keyAction(e);
      if (!k) return;
      if (k.action === "debug") {
        e.preventDefault();
        rt.setDebug(!rt.debugOpen);
        return;
      }
      if (!ours(t) || t?.closest?.(TYPING) || t?.isContentEditable) return;
      if (k.action === "escape") {
        if (escape()) e.preventDefault();
        return;
      }
      if (k.action === "undo") {
        const w = rt.world;
        if (!w || w.empty) return;
        e.preventDefault();
        if (e.repeat) return;
        undoActiveBlueprint(rt);
        return;
      }
      if (t?.closest?.(".dpl-mk:not(.dpl-bld)")) return; // the 改造 panel: arrows and Space are its own, only Esc/Ctrl+Z are ours
      // ? N M: also on an empty planet
      if (k.action === "help" || k.action === "new" || k.action === "windows") {
        e.preventDefault();
        if (e.repeat) return;
        if (k.action === "help") setHud(rt, { keys: !s.keys, pop: null });
        else if (k.action === "new") setHud(rt, { pop: s.pop === "new" ? null : "new", keys: false, finder: false, drawer: false });
        else { setHud(rt, { keys: false }); rt.toggleAllChats(); }
        return;
      }
      const w = rt.world;
      if (!w || w.empty) return;
      if (k.action === "inspect") {
        e.preventDefault();
        if (e.repeat) return;
        toggleInteractMode(rt, "inspect");
        return;
      }
      if (k.action === "build") {
        if (!MANUAL_BUILD) return;
        e.preventDefault();
        if (e.repeat) return;
        toggleInteractMode(rt, "build");
        return;
      }
      if (k.action === "rotate") {
        if (!MANUAL_BUILD) return;
        if (s.interactMode !== "build" && rt.selection?.kind !== "building") return;
        if (rotateActive(rt)) e.preventDefault();
        return;
      }
      if (k.action === "delete") {
        if (!MANUAL_BUILD) return;
        if (s.interactMode !== "build" && s.interactMode !== "inspect") return;
        if (rt.selection?.kind === "building" && rt.selection.building?.canDelete) {
          e.preventDefault();
          if (!e.repeat) deleteBuilding(rt, rt.selection.islandId, rt.selection.building);
        }
        return;
      }
      if (k.action === "find") {
        e.preventDefault();
        setHud(rt, { finder: true, pop: null, drawer: false, keys: false });
        return;
      }
      if (s.finder) return;
      if (k.action === "next-alert") {
        // a keyboard user pressing a focused button gets the button; after a mouse click Space is ours
        if (t?.matches?.("button:focus-visible, [role='radio']:focus-visible, [role='option']:focus-visible, [role='menuitem']:focus-visible")) return;
        e.preventDefault();
        if (e.repeat) return;
        const alerts = alertsOf(w);
        const i = nextAlertIndex(alerts, s.lastAlert);
        if (i < 0) return;
        setHud(rt, { lastAlert: alerts[i].key, keys: false });
        rt.flyTo(alerts[i].id);
        return;
      }
      if (k.action === "alert") {
        const a = alertsOf(w)[k.n - 1];
        if (!a) return;
        e.preventDefault();
        setHud(rt, { lastAlert: a.key, keys: false });
        openAlert(rt, a);
        return;
      }
      if (k.action === "cycle") {
        // the same as clicking that counter in the top bar (rt.cycleState: 干活 also opens the conversation)
        e.preventDefault();
        if (e.repeat) return;
        setHud(rt, { keys: false, pop: null });
        rt.cycleState(k.state);
      }
    };
    const onKeyUp = (e) => {
      const camCtrl = cameraKeyFromRelease(e);
      if (camCtrl) rt.call("setCameraKey", camCtrl, false);
    };
    const onBlur = () => { rt.call("clearCameraKeys"); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      rt.call("clearCameraKeys");
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the engine which part of the panel the HUD covers, so a focused island or person is centred
  // in what is left (setInsets), and every HUD rect so labels and rim markers keep out (setAvoid).
  // M3b: the level-up notices are .dpl-hud (avoided, but no inset: they come and go); the 改造 panel
  // docks beside .dpl-root, so the planet area itself shrinks, and the island card it replaces is not
  // rendered, so the bottom inset drops to 0 while it is open. Conversation windows float over the
  // planet (a sibling layer, ChatWindows.jsx): avoided, and those against the left or right edge
  // count as that side covered (chatWindows.js sideCover), so what the camera flies to stays in view.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const r = root.getBoundingClientRect();
    const box = (sel) => {
      const el = root.querySelector(sel);
      if (!el) return null;
      const c = el.getBoundingClientRect();
      return c.width > 0 && c.height > 0 ? c : null;
    };
    const ins = { top: 0, right: 0, bottom: 0, left: 0 };
    const top = box(".dpl-res") ?? box(".dpl-clock");
    if (top) ins.top = Math.max(0, Math.round(top.bottom - r.top));
    const roster = box(".dpl-roster");
    if (roster) ins.left = Math.max(0, Math.round(roster.right - r.left));
    const alerts = box(".dpl-alerts");
    if (alerts) ins.right = Math.max(0, Math.round(r.right - alerts.left));
    const unit = box(".dpl-unit");
    if (unit) ins.bottom = Math.max(0, Math.round(r.bottom - unit.top));
    const rel = (c) => ({ x: Math.round(c.left - r.left), y: Math.round(c.top - r.top), w: Math.round(c.width), h: Math.round(c.height) });
    const wins = [];
    for (const el of root.parentElement?.querySelectorAll(".dpl-cw:not([hidden]):not(.docked)") ?? []) {
      const c = el.getBoundingClientRect();
      if (c.width > 0 && c.height > 0 && c.left < r.right && c.right > r.left) wins.push(rel(c));
    }
    const cover = sideCover(wins.filter((w) => w.w < r.width * 0.9), Math.round(r.width));
    ins.left = Math.max(ins.left, cover.left);
    ins.right = Math.max(ins.right, cover.right);
    rt.setInsets(ins);
    const rects = [...wins];
    for (const el of root.querySelectorAll(".dpl-hud, .dpl-debug")) {
      const c = el.getBoundingClientRect();
      if (c.width > 0 && c.height > 0) rects.push(rel(c));
    }
    rt.setAvoid(rects);
  });

  const view = resolveSelection(world, rt.selection);
  // while an island is in the 改造 panel its card steps aside: the panel shows the same, the planet the rest
  const mk = activeMakeover(rt, world);
  const showUnit = view && !(mk && view.kind === "island" && view.island.id === mk.islandId);
  const chunk = rt.chunk;
  const people = !world.empty && world.roster.length > 0;
  const rosterPanel = people && !compact && h.rosterOpen;
  const tray = chatLayout(rt, Boolean(mk)).tray.length > 0 && Boolean(rt.embedKit);
  /** Pressing on the planet drops a text selection (the canvas swallows the press, so the browser would not). */
  const clearSelection = () => {
    const s = window.getSelection?.();
    if (s && !s.isCollapsed) s.removeAllRanges();
  };

  return (
    <div ref={rootRef} className={`dpl-root${compact ? " dpl-compact" : ""}${tiny ? " dpl-tiny" : ""}${rosterPanel ? " dpl-has-roster" : ""}${world.inbox.length || world.byState.error.length || world.byState.done.length ? " dpl-has-alerts" : ""}${tray ? " dpl-has-tray" : ""}`}>
      <style>{CSS}</style>
      <div ref={stageRef} className={`dpl-stage${h.planetFade ? " dpl-stage-out" : ""}`} onPointerDown={clearSelection} />
      {chunk.state !== "ready" ? (
        <div className="dpl-boot" role="status">
          {chunk.state === "error" ? (
            <>
              <span>星球没加载出来：{chunk.error}</span>
              <Btn onClick={() => rt.loadEngine().then(() => { if (stageRef.current) { rt.attach(stageRef.current); tryTurn(); } }, () => {})}>再试一次</Btn>
            </>
          ) : <span>正在加载星球…</span>}
        </div>
      ) : null}
      {/* Three layers: the top bar (and its popovers) and the bottom row stay above the conversation
          windows (z 3, ChatWindows.jsx), the cards they can cover are in between. */}
      <div className="dpl-ui dpl-ui-top">
        <TopBar rt={rt} world={world} tight={tiny} />
        <HostRestartNotice rt={rt} />
        {world.empty ? null : <DraftDock rt={rt} world={world} mkIslandId={mk?.islandId ?? null} unitIslandId={showUnit && view?.kind === "island" ? view.island?.id ?? null : null} />}
        {world.empty ? null : <LevelToasts rt={rt} />}
      </div>
      <div className="dpl-ui">
        {people && !rosterPanel ? <RosterButton rt={rt} world={world} drawer={compact} /> : null}
        {rosterPanel ? <Roster rt={rt} world={world} now={now} drawer={false} /> : null}
        {world.empty ? null : <Alerts rt={rt} world={world} now={now} tiny={tiny} />}
        {showUnit ? <UnitPanel key={`${view.kind}:${view.id ?? view.island?.id}:${view.house ?? ""}`} rt={rt} world={world} view={view} now={now} makeover={Boolean(mk) && view.kind === "island" && view.island.id === mk.islandId} /> : null}
        {world.empty ? <EmptyState rt={rt} /> : null}
      </div>
      <div className="dpl-ui dpl-ui-top">
        <Controls rt={rt} compact={compact} world={world}>{tray ? <ChatTray rt={rt} world={world} makeover={Boolean(mk)} /> : null}</Controls>
        {people && compact && h.drawer ? <Roster rt={rt} world={world} now={now} drawer /> : null}
        {h.finder && !world.empty ? <Finder rt={rt} world={world} /> : null}
        {h.keys ? <KeyHelp rt={rt} /> : null}
        {rt.debugOpen ? <DebugPanel rt={rt} world={world} size={size} compact={compact} /> : null}
        <Onboarding rt={rt} rootRef={rootRef} size={size} empty={world.empty} />
      </div>
    </div>
  );
}

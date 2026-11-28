/**
 * dsh-planet — client half (bundled into lib/client.js by tools/build.mjs).
 *
 * - `main` keyed panel + `sidebar.panellist` icon (label 星球). DSH unmounts the panel on every
 *   switch, so the engine and all state that must survive live in runtime.js, created here once.
 * - three.js and the scene are the chunk ./client.three.js, loaded with require.async the first
 *   time the panel opens (require is the factory's argument; esbuild leaves it alone).
 * - The panel declares a session-scoped child slot (CHAT_SLOT), so it receives SessionProvider and
 *   renderSlot and can embed DSH's own conversation UI on the planet: floating windows, up to four
 *   at once (ChatWindows.jsx); a narrow panel docks one at a time on the right.
 * - Outside the panel (always mounted): the sidebar icon with how many people wait for you, and
 *   notices while another page is in front (notify.jsx, `shell.overlay`).
 * - Also kept here: the sidebar's pages for 总入口 (launcher.js), what other plugins send through the
 *   host's dshPlanet service (modFeed.js → rt.mods, modWorld.js), and 省电 (power.js).
 * - docs/M1-design.md §4–5 for the overlays and actions, docs/M1-contracts.md §1–3 for the data.
 */
import React, { useEffect, useRef, useSyncExternalStore } from "react";
import { createRuntime, PANEL_ID } from "./runtime.js";
import { PlanetPage } from "./PlanetPage.jsx";
import { ChatWindows, CHAT_SLOT, makeChatSlot } from "./ChatWindows.jsx";
import { isNarrow, topWin } from "./chatWindows.js";
import { usePanelSize } from "./useWorld.js";
import { Makeover, activeMakeover, useMakeoverRules } from "./Makeover.jsx";
import { BuildPanel } from "./BuildPanel.jsx";
import { hud } from "./hudStore.js";
import { PageGuard } from "./Crash.jsx";
import { ContextMenu } from "./ContextMenu.jsx";
import { RELOAD_KEY, reloadPlan, shouldReturn } from "./stay.js";
import { makeNotices, makeSideIcon } from "./notify.jsx";
import { watchPages } from "./launcher.js";
import { EMPTY_MODS, startModFeed } from "./modFeed.js";
import { startBlueprintSync } from "./blueprintSync.js";
import { startWalletSync } from "./wallet.js";
import { pruneLocalEdits } from "./bpEdit.js";
import { COVERED_AT, coverage, readPowerMode, writePowerMode } from "./power.js";

export const inject = ["slots", "layout", "uiWorkspace", "sessions", "locale"];

export function apply(ctx) {
  // eslint-disable-next-line no-undef
  const rt = createRuntime({ ctx, loadChunk: () => require.async("./client.three.js") });
  rt.mods = EMPTY_MODS; // what other plugins sent (modFeed.js)
  rt.wallet = null;
  rt.pages = { own: [], others: [] }; // the sidebar's pages, for 总入口
  rt.powerMode = readPowerMode();
  rt.setPowerMode = (mode) => { rt.powerMode = mode; writePowerMode(mode); rt.call("setPower", { mode }); rt.emit(); };
  rt.api.stayFor = (ms) => { rt.stayUntil = Date.now() + ms; return rt.stayUntil; }; // (dev pages)
  // (dev pages: a blueprint state as the sync would give it — { blueprints: { [islandId]: { current, rev, at, by } }, assets })
  rt.api.setBlueprints = (state) => { rt.blueprints = { status: "ok", rev: 0, blueprints: {}, assets: [], catalogAt: null, ...state }; rt.emit(); return rt.blueprints; };
  rt.api.setMods = (state) => { rt.mods = { ...EMPTY_MODS, ...state, status: "ok" }; rt.emit(); return rt.mods; }; // (dev pages)

  // (everything inside the guard: one throw must not make DSH take the panel away, Crash.jsx)
  function Page(props) {
    return <PageGuard rt={rt}><PageInner {...props} /></PageGuard>;
  }

  function PageInner(props) {
    useSyncExternalStore(rt.subscribe, rt.version);
    const shellRef = useRef(null);
    const shell = usePanelSize(shellRef);
    if (rt.crashUntil > Date.now()) throw new Error("测试：故意让星球出错（__dshPlanet.crashTest）");
    useMakeoverRules(rt);
    // what the slot system hands a panel with a session child: needed to embed a conversation
    rt.embedKit = typeof props.SessionProvider === "function" && typeof props.renderSlot === "function"
      ? { SessionProvider: props.SessionProvider, renderSlot: props.renderSlot } : null;
    // conversations float over the planet; a narrow panel docks the front one on the right instead
    rt.chatMode = isNarrow(shell.w) ? "dock" : "float";
    // the 改造 panel (M3b) docks on the right; windows stay over what is left of the planet. Docked
    // conversations give it their place while it is open (they become chips in the bottom row).
    const mk = activeMakeover(rt, rt.world);
    const building = !mk && hud(rt).interactMode === "build" && Boolean(rt.world) && !rt.world.empty;
    const docked = rt.chatMode === "dock" && !mk && !building && rt.embedKit && topWin(rt.chats);
    // 省电: windows that hide (nearly) all of the planet stop its drawing (power.js, setPower)
    const covered = coverage(rt.chatMode === "float" ? rt.chats : [], shell.w, shell.h, docked ? Math.min(460, shell.w * 0.45) : 0) >= COVERED_AT;
    useEffect(() => { rt.call("setPower", { mode: rt.powerMode, covered }); });
    // 右键菜单 (ContextMenu.jsx): on the planet itself (the canvas), by what is under the cursor
    const onContextMenu = (e) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      if (e.defaultPrevented || rt.call("consumeRightDrag")) { e.preventDefault(); return; }
      e.preventDefault();
      if (hud(rt).interactMode === "build" && hud(rt).buildTool) {
        rt.call("setBuildTool", null);
        hud(rt).buildTool = null;
        hud(rt).buildGhost = null;
        rt.emit();
        return;
      }
      const cr = e.target.getBoundingClientRect();
      const sr = shellRef.current?.getBoundingClientRect() ?? cr;
      const hit = rt.call("hitAt", e.clientX - cr.left, e.clientY - cr.top) ?? { kind: "space" };
      rt.ctxMenu = { x: e.clientX - sr.left, y: e.clientY - sr.top, hit, at: Date.now() };
      rt.emit();
    };
    return (
      <div ref={shellRef} className="dpl-shell" onContextMenu={onContextMenu}>
        <PlanetPage {...props} rt={rt} />
        {docked ? <div className="dpl-chat-space" aria-hidden="true" /> : null}
        {mk ? <Makeover rt={rt} world={rt.world} mk={mk} /> : null}
        {building ? <BuildPanel rt={rt} world={rt.world} /> : null}
        <ChatWindows rt={rt} world={rt.world} makeover={Boolean(mk || building)} />
        <ContextMenu rt={rt} area={shell} />
      </div>
    );
  }

  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main", key: PANEL_ID,
    children: { [CHAT_SLOT]: { kind: "single", scope: "session" } },
  }, Page));
  ctx.slots.inject(CHAT_SLOT, () => ctx.slots.register({ name: CHAT_SLOT }, makeChatSlot(rt)));
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist", id: PANEL_ID, order: 30, label: () => "星球",
  }, makeSideIcon()));
  ctx.slots.inject("shell.overlay", () => ctx.slots.register({ name: "shell.overlay", id: "dsh-planet.notices" }, makeNotices(rt, ctx)));

  ctx.effect(() => () => rt.dispose(), "dsh-planet: engine");
  ctx.effect(() => watchPages(ctx, (pages) => { rt.pages = pages; rt.emit(); }), "dsh-planet: launcher pages");
  ctx.effect(() => startModFeed({
    onState: (state) => { rt.mods = state; rt.emit(); },
    ms: () => (rt.mounted ? 3000 : 20000),
  }), "dsh-planet: mod feed");
  ctx.effect(() => {
    const sync = startWalletSync({
      onState: (wallet) => { rt.wallet = wallet; rt.emit(); },
      ms: () => (rt.mounted ? 3000 : 20000),
    });
    rt.updateWalletSettings = sync.updateSettings;
    return sync.stop;
  }, "dsh-planet: Token wallet");
  // island blueprints and own models (docs/blueprint-api.md): the catalog goes up so the host (and
  // the agent tools in DSH conversations) can check names; blueprints and assets come down (the
  // planner applies them: docs/M4-style-character.md §7)
  rt.blueprints = null;
  rt.bpLocal = {}; // the player's edits not yet confirmed by the host (bpEdit.js)
  rt.hidePreview = new Set(); // islands whose AI draft is not shown (看原样)
  ctx.effect(() => {
    const stop = startBlueprintSync({
      world: () => rt.world,
      personHeight: () => rt.engine?.__scale?.()?.person,
      onState: (state) => {
        rt.blueprints = state;
        rt.bpLocal = pruneLocalEdits(rt.bpLocal, state);
        rt.log("blueprints", { status: state.status, rev: state.rev });
        rt.emit();
      },
      ms: () => (rt.mounted ? 3000 : 20000),
    });
    rt.blueprintPoke = stop.poke;
    return stop;
  }, "dsh-planet: blueprints");
  ctx.effect(() => {
    rt.startDebugLoops(); // no-op unless the debug panel was left open (Alt+D) before a hot reload
    return () => rt.stopDebugLoops();
  }, "dsh-planet: debug loops");
  ctx.effect(() => {
    window.__dshPlanet = rt.api;
    return () => { if (window.__dshPlanet === rt.api) delete window.__dshPlanet; };
  }, "dsh-planet: console hooks");

  // ---- stay on the planet (stay.js, decision 74) ----
  const info = ctx.layout?.panelInfo;
  const activeNow = () => { try { return info?.getSnapshot?.()?.activePanelId; } catch { return undefined; } };
  // DSH navigating on its own while an action of ours is in flight: back to the planet
  ctx.effect(() => {
    if (typeof info?.subscribe !== "function") return () => {};
    let before = activeNow();
    return info.subscribe(() => {
      const after = activeNow();
      if (shouldReturn(before, after, rt.stayUntil)) {
        rt.log("stay", { reason: "dsh-navigated" });
        try { ctx.layout.selectPanel(PANEL_ID); } catch (err) { rt.fail("stay", err); }
      }
      before = activeNow();
    });
  }, "dsh-planet: stay on the planet");
  // a hot reload (a new release): the planet comes back if it was in front, with its windows
  const plan = reloadPlan(globalThis[RELOAD_KEY]);
  delete globalThis[RELOAD_KEY];
  if (plan) {
    let tries = 0;
    const back = () => {
      const now = activeNow();
      if (now !== PANEL_ID) {
        if (now !== null && now !== undefined) return; // the user went to another page meanwhile
        try { ctx.layout?.selectPanel(PANEL_ID); } catch { /* the main entry is not in yet */ }
      }
      if (activeNow() !== PANEL_ID || !rt.canEmbed()) { if (++tries < 40) setTimeout(back, 100); return; }
      rt.log("stay", { reason: "reload", windows: plan.chats.length });
      for (const c of plan.chats) { rt.openChat(c.id); if (c.min) rt.minimizeChat(c.id); }
    };
    setTimeout(back, 0);
  }
  // (last, so it is disposed first, while the planet is still in front)
  ctx.effect(() => () => {
    globalThis[RELOAD_KEY] = {
      active: activeNow() === PANEL_ID || rt.mounted === true, at: Date.now(),
      chats: (rt.chats ?? []).map((w) => ({ id: w.id, min: Boolean(w.min) })),
    };
  }, "dsh-planet: remember the planet across a reload");
}
